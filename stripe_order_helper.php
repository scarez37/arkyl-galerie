<?php
// ===================================================================
// stripe_order_helper.php — création d'une commande à partir d'une session
// Stripe Checkout PAYÉE. Logique unique, partagée par :
//   • webhook_stripe.php            (appel serveur-à-serveur de Stripe)
//   • api_commandes.php (webhook)   (même rôle, ancienne URL)
//   • api_commandes.php action=create (rattrapage depuis le navigateur,
//     après vérification du paiement auprès de Stripe)
// ===================================================================

require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/notify_helpers.php';
require_once __DIR__ . '/livraison_helper.php';

/**
 * Crée la commande (lignes, œuvres vendues, timeline, panier vidé) si elle n'existe pas encore.
 * Idempotent : un second appel pour la même session ne recrée rien.
 *
 * @param PDO    $db
 * @param object $session  objet Stripe\Checkout\Session (payé)
 * @return array ['status' => 'created'|'exists'|'skipped', 'order_id' => ?int, 'order_number' => string, 'reason' => ?string]
 */
function arkylCreateOrderFromSession(PDO $db, $session): array {
    $meta = $session->metadata ?? null;

    $order_id          = (string) ($meta->order_id ?? '');
    $user_id           = (string) ($meta->user_id ?? $session->client_reference_id ?? '');
    $user_name         = (string) ($meta->user_name ?? ($session->customer_details->name ?? ''));
    $user_email        = (string) ($meta->user_email ?? ($session->customer_details->email ?? $session->customer_email ?? ''));
    $artist_id         = $meta->artist_id ?? null;
    $shipping_cost     = floatval($meta->shipping_cost ?? 3000);
    $shipping_mode     = (string) ($meta->shipping_mode ?? 'La Poste');
    $shipping_address  = (string) ($meta->shipping_address ?? '');
    $commission_amount = floatval($meta->commission_amount ?? 0); // part ARKYL (35 %)
    $artist_payout     = floatval($meta->artist_payout ?? 0);     // part artiste (65 %)
    $payment_method    = 'Carte bancaire (Stripe)';

    // Ne jamais créer de commande pour une session non payée (paiement différé, échoué…)
    if (($session->payment_status ?? '') !== 'paid') {
        error_log('ARKYL commande — session ' . ($session->id ?? '?') . ' non payée (' . ($session->payment_status ?? '?') . ')');
        return ['status' => 'skipped', 'order_id' => null, 'order_number' => $order_id, 'reason' => 'not_paid'];
    }

    if ($order_id === '' || $user_id === '') {
        error_log('ARKYL commande — order_id ou user_id manquant, session ' . ($session->id ?? '?'));
        return ['status' => 'skipped', 'order_id' => null, 'order_number' => $order_id, 'reason' => 'metadata_incomplete'];
    }

    // Colonnes ajoutées après la création initiale (contrôle avant ALTER : pas de verrou inutile)
    foreach ([
        ['orders', 'commission_amount', 'NUMERIC(12,2) DEFAULT 0'],
        ['orders', 'artist_payout', 'NUMERIC(12,2) DEFAULT 0'],
        ['orders', 'stripe_session_id', 'VARCHAR(255)'],
        ['orders', 'shipping_address', 'TEXT'],
        ['orders', 'user_name', 'VARCHAR(255)'],
        ['orders', 'user_email', 'VARCHAR(255)'],
        ['orders', 'artist_id', 'VARCHAR(255)'],
        ['artworks', 'is_sold', 'BOOLEAN DEFAULT FALSE'],
        ['artworks', 'sold_at', 'TIMESTAMPTZ'],
        ['order_items', 'artist_id', 'VARCHAR(255)'],
    ] as [$t, $c, $ddl]) {
        try { arkylEnsureColumn($db, $t, $c, $ddl); } catch (Throwable $e) { /* déjà présente */ }
    }

    // Idempotence : par numéro de commande OU par session Stripe
    $chk = $db->prepare('SELECT id, order_number FROM orders WHERE order_number = :n OR stripe_session_id = :s LIMIT 1');
    $chk->execute([':n' => $order_id, ':s' => (string) ($session->id ?? '')]);
    if ($row = $chk->fetch(PDO::FETCH_ASSOC)) {
        return ['status' => 'exists', 'order_id' => (int) $row['id'], 'order_number' => $row['order_number'], 'reason' => null];
    }

    arkylLivEnsureTables($db);

    // Œuvres payées : celles du panier choisi (« id:quantité » dans la session Stripe).
    // Anciennes sessions sans cette liste : tout le panier du client, comme avant.
    $payees = [];
    foreach (array_filter(explode(',', (string) ($meta->items ?? ''))) as $part) {
        [$aid, $q] = array_pad(explode(':', $part, 2), 2, 1);
        if ((int) $aid > 0) {
            $payees[] = ['artwork_id' => (int) $aid, 'quantity' => max(1, (int) $q)];
        }
    }
    if ($payees) {
        $cartItems = arkylLivOeuvres($db, $payees);
    } else {
        $cartStmt = $db->prepare("
            SELECT c.quantity, c.artwork_id, a.title, a.price, a.image_url, a.artist_name, a.artist_id
            FROM cart c
            INNER JOIN artworks a ON c.artwork_id = a.id
            WHERE c.user_id = :user_id
        ");
        $cartStmt->execute([':user_id' => $user_id]);
        $cartItems = $cartStmt->fetchAll(PDO::FETCH_ASSOC);
    }

    // Choix de livraison enregistré au moment du paiement (adresse, compagnie, gare, rendez-vous…)
    $details = [];
    $dStmt = $db->prepare('SELECT details FROM checkout_livraison WHERE order_number = :n');
    $dStmt->execute([':n' => $order_id]);
    if ($raw = $dStmt->fetchColumn()) {
        $details = json_decode((string) $raw, true) ?: [];
    }
    $mode = in_array($details['mode'] ?? $shipping_mode, ARKYL_LIV_MODES, true) ? ($details['mode'] ?? $shipping_mode) : 'poste';
    $shipping_label = arkylLivLibelle($mode) . (!empty($details['compagnie']) ? ' — ' . $details['compagnie'] : '');
    $rdv = ($mode === 'mainpropre' && !empty($details['rdv']['lieu']) && !empty($details['rdv']['date'])) ? $details['rdv'] : null;
    $statutDepart = $mode === 'mainpropre' ? ($rdv ? 'Rendez-vous proposé' : 'Rendez-vous à fixer') : 'En préparation';

    if (empty($cartItems)) {
        error_log("ARKYL commande — panier vide pour user_id=$user_id, order_id=$order_id");
        return ['status' => 'skipped', 'order_id' => null, 'order_number' => $order_id, 'reason' => 'empty_cart'];
    }

    $subtotal_fcfa = 0;
    foreach ($cartItems as $item) {
        $subtotal_fcfa += floatval($item['price']) * intval($item['quantity']);
    }
    $tax_fcfa          = round($subtotal_fcfa * 0.18);
    $total_fcfa        = $subtotal_fcfa + $shipping_cost;
    $auto_release_date = (new DateTime())->modify('+5 days')->format('Y-m-d H:i:s');

    $db->beginTransaction();
    try {
        $insertOrder = $db->prepare("
            INSERT INTO orders (
                order_number, user_id, user_name, user_email,
                artist_id, status, escrow_status, escrow_auto_release_date,
                subtotal, tax, shipping_cost, shipping_name, shipping_address,
                payment_method, total, commission_amount, artist_payout,
                stripe_session_id, created_at, shipping_mode, shipping_details
            ) VALUES (
                :order_number, :user_id, :user_name, :user_email,
                :artist_id, :statut, 'payée_en_attente', :auto_release_date,
                :subtotal, :tax, :shipping_cost, :shipping_name, :shipping_address,
                :payment_method, :total, :commission_amount, :artist_payout,
                :stripe_session_id, CURRENT_TIMESTAMP, :shipping_mode, :shipping_details
            ) RETURNING id
        ");
        $insertOrder->execute([
            ':order_number'      => $order_id,
            ':user_id'           => $user_id,
            ':user_name'         => $user_name,
            ':user_email'        => $user_email,
            ':artist_id'         => $artist_id,
            ':auto_release_date' => $auto_release_date,
            ':subtotal'          => $subtotal_fcfa,
            ':tax'               => $tax_fcfa,
            ':shipping_cost'     => $shipping_cost,
            ':shipping_name'     => $shipping_label,
            ':shipping_mode'     => $mode,
            ':shipping_details'  => $details ? json_encode($details, JSON_UNESCAPED_UNICODE) : null,
            ':statut'            => $statutDepart,
            ':shipping_address'  => $shipping_address,
            ':payment_method'    => $payment_method,
            ':total'             => $total_fcfa,
            ':commission_amount' => $commission_amount,
            ':artist_payout'     => $artist_payout,
            ':stripe_session_id' => (string) ($session->id ?? ''),
        ]);
        $newId = (int) $insertOrder->fetchColumn();

        $insertItem = $db->prepare("
            INSERT INTO order_items (order_id, artwork_id, title, artist_name, artist_id, price, quantity, image_url)
            VALUES (:order_id, :artwork_id, :title, :artist_name, :artist_id, :price, :quantity, :image_url)
        ");
        $markSold = $db->prepare("
            UPDATE artworks SET is_sold = TRUE, sold_at = NOW(), badge = 'Vendu', status = 'vendue' WHERE id = :artwork_id
        ");
        foreach ($cartItems as $item) {
            $insertItem->execute([
                ':order_id'    => $newId,
                ':artwork_id'  => $item['artwork_id'],
                ':title'       => $item['title'],
                ':artist_name' => $item['artist_name'] ?? '',
                ':artist_id'   => (string) ($item['artist_id'] ?? ''),
                ':price'       => $item['price'],
                ':quantity'    => $item['quantity'],
                ':image_url'   => $item['image_url'] ?? '',
            ]);
            $markSold->execute([':artwork_id' => $item['artwork_id']]);
        }

        $db->prepare("
            INSERT INTO order_timeline (order_id, status, note, updated_by_role)
            VALUES (:order_id, :statut, :note, 'system')
        ")->execute([':order_id' => $newId, ':statut' => $statutDepart,
                     ':note' => 'Commande créée — paiement Stripe validé · ' . $shipping_label]);

        // Main propre : le lieu et l'heure proposés au paiement deviennent la 1re proposition de rendez-vous
        if ($rdv) {
            $db->prepare("INSERT INTO order_rdv (order_id, lieu, gps, rdv_at) VALUES (:o, :l, :g, :d)")
               ->execute([':o' => $newId, ':l' => $rdv['lieu'], ':g' => $rdv['gps'] ?? '', ':d' => $rdv['date']]);
        }

        // Panier : on retire seulement les œuvres payées (les paniers des autres artistes restent)
        if ($payees) {
            $ids = implode(',', array_map(fn($p) => (int) $p['artwork_id'], $payees));
            $db->prepare("DELETE FROM cart WHERE user_id = :user_id AND artwork_id IN ($ids)")->execute([':user_id' => $user_id]);
        } else {
            $db->prepare('DELETE FROM cart WHERE user_id = :user_id')->execute([':user_id' => $user_id]);
        }
        $db->prepare('DELETE FROM checkout_livraison WHERE order_number = :n')->execute([':n' => $order_id]);

        $db->commit();
    } catch (PDOException $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        // Course entre webhook et rattrapage : l'autre a déjà créé la commande
        if ($e->getCode() === '23505') {
            $chk->execute([':n' => $order_id, ':s' => (string) ($session->id ?? '')]);
            if ($row = $chk->fetch(PDO::FETCH_ASSOC)) {
                return ['status' => 'exists', 'order_id' => (int) $row['id'], 'order_number' => $row['order_number'], 'reason' => null];
            }
        }
        throw $e;
    }

    try {
        notifyArtists($db, $newId, $order_id, $cartItems, $user_name ?: $user_email,
                      $subtotal_fcfa + $shipping_cost, $shipping_address, $shipping_label, $details);
    } catch (Throwable $e) {
        error_log('ARKYL notifyArtists : ' . $e->getMessage());
    }

    // Client : confirmation de paiement ; administrateurs : nouvelle commande (appli, téléphone, e-mail)
    $montant = number_format($subtotal_fcfa + $shipping_cost, 0, ',', ' ');
    arkylNotifyClient($db, ['id' => $newId, 'order_number' => $order_id, 'user_id' => $user_id, 'user_email' => $user_email, 'user_name' => $user_name],
        'paid', '✅ Commande confirmée — ' . $order_id,
        'Merci ! Votre paiement de ' . $montant . ' FCFA est bien reçu. Il reste sécurisé par ARKYL jusqu\'à la réception de votre œuvre. '
        . [
            'poste'      => 'L\'artiste prépare l\'envoi par La Poste : vous serez prévenu(e) à chaque étape.',
            'transport'  => 'L\'artiste dépose le colis chez ' . ($details['compagnie'] ?? 'la compagnie') . ' : vous serez prévenu(e) dès le dépôt.',
            'yango'      => 'L\'artiste vous envoie l\'œuvre par Yango : vous paierez la course directement au livreur à l\'arrivée.',
            'mainpropre' => 'L\'artiste va répondre à votre proposition de rendez-vous : suivez-la dans « Mes commandes ».',
        ][$mode]);
    arkylNotifyAdmins($db, '🛒 Nouvelle commande — ' . $order_id,
        ($user_name ?: 'Un client') . ' a payé ' . $montant . ' FCFA (' . count($cartItems) . ' œuvre(s)). Les fonds sont en séquestre jusqu\'à la réception.',
        true, 'new_order-' . $order_id);

    error_log("ARKYL commande $order_id créée (id $newId) — " . count($cartItems) . ' article(s)');
    return ['status' => 'created', 'order_id' => $newId, 'order_number' => $order_id, 'reason' => null];
}
