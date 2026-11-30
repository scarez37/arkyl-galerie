<?php
require_once __DIR__ . '/auth_helper.php';
// ==================== TRÉSORERIE ARKYL ====================
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit(); }

require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/notify_helpers.php';

// Tout ce fichier manipule l'argent : administrateur authentifié uniquement.
arkylRequireAdmin();

function ensurePayoutsTable($db) {
    $db->exec("
        CREATE TABLE IF NOT EXISTS artist_payouts (
            id               SERIAL PRIMARY KEY,
            order_id         INTEGER,
            order_number     VARCHAR(255),
            artist_id        VARCHAR(255),
            artist_name      VARCHAR(255),
            amount_artwork   NUMERIC(12,2) DEFAULT 0,
            amount_shipping  NUMERIC(12,2) DEFAULT 0,
            amount_total     NUMERIC(12,2) DEFAULT 0,
            payment_method   VARCHAR(100),
            payment_reference VARCHAR(255),
            payment_note     TEXT,
            paid_by          VARCHAR(255),
            created_at       TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        )
    ");
}

try {
    $db = getDatabase();
    ensurePayoutsTable($db);

    $method = $_SERVER['REQUEST_METHOD'];

    // ── POST : désactivé ──────────────────────────────────────────────
    // Le paiement des artistes passe uniquement par api_commandes.php (action liberer_fonds), qui vérifie
    // que la réception est confirmée et qu'aucun virement n'a déjà été fait. Ce second circuit, sans
    // contrôle, aurait permis de payer deux fois la même commande.
    if ($method === 'POST') {
        http_response_code(410);
        echo json_encode(['success' => false, 'error' => "Action retirée : utilisez la trésorerie du panneau admin (« Virer l'artiste »)."]);
        exit();
    }

    // ── GET : statistiques + paiements urgents + historique ─────────
    $stmtOrders = $db->prepare("
        SELECT order_number, total, commission_amount, artist_payout, shipping_cost, escrow_status, created_at, artist_id,
               COALESCE(
                   (SELECT json_agg(json_build_object(
                       'artist_id',   oi.artist_id,
                       'artist_name', oi.artist_name,
                       'title',       oi.title,
                       'price',       oi.price,
                       'quantity',    oi.quantity,
                       'image_url',   oi.image_url
                   )) FROM order_items oi WHERE oi.order_id = orders.id),
                   '[]'
               ) AS items_json,
               id, user_name, user_email
        FROM orders
        WHERE status NOT IN ('Annulée','Refusée','Remboursée')
          AND escrow_status NOT IN ('refusée','interrompue','annulée_a_rembourser','remboursée')
        ORDER BY created_at DESC
    ");
    $stmtOrders->execute();
    $commandes = $stmtOrders->fetchAll(PDO::FETCH_ASSOC);

    $total_commission_arkyl      = 0;
    $total_a_payer_artistes      = 0;
    $total_verses_artistes       = 0;
    $total_encaisse              = 0;
    $liste_paiements_en_attente  = [];
    $liste_paiements_verses      = [];

    foreach ($commandes as &$cmd) {
        $cmd['items'] = json_decode($cmd['items_json'] ?? '[]', true) ?: [];

        $total      = floatval($cmd['total']             ?? 0);
        $payout     = floatval($cmd['artist_payout']     ?? 0) ?: $total * 0.65;
        $commission = floatval($cmd['commission_amount'] ?? 0) ?: $total * 0.35;
        $shipping   = floatval($cmd['shipping_cost']     ?? 0);

        $total_encaisse          += $total;
        $total_commission_arkyl  += $commission;

        $montant_artiste = $payout + $shipping;

        if (in_array($cmd['escrow_status'], ['fonds_libérés', 'fonds_déversés'], true)) {   // déjà versé
            $total_verses_artistes          += $montant_artiste;
            $cmd['payout_total_with_shipping'] = $montant_artiste;
            $liste_paiements_verses[]          = $cmd;
        } elseif ($cmd['escrow_status'] === 'livrée_confirmée') {   // réception confirmée : à verser
            $total_a_payer_artistes            += $montant_artiste;
            $cmd['payout_total_with_shipping']  = $montant_artiste;
            $liste_paiements_en_attente[]       = $cmd;
        }
    }
    unset($cmd);

    // Historique des transactions
    $stmtTx = $db->prepare("SELECT * FROM artist_payouts ORDER BY created_at DESC LIMIT 50");
    $stmtTx->execute();
    $transactions = $stmtTx->fetchAll(PDO::FETCH_ASSOC);

    echo json_encode([
        'success' => true,
        'stats' => [
            'total_encaisse'              => $total_encaisse,
            'chiffre_affaire_arkyl'       => $total_commission_arkyl,
            'argent_a_verser_wave_orange' => $total_a_payer_artistes,
            'total_verses_artistes'       => $total_verses_artistes,
        ],
        'paiements_urgents'   => $liste_paiements_en_attente,
        'paiements_verses'    => $liste_paiements_verses,
        'transactions'        => $transactions,
    ]);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => arkylSafeError($e)]);
}
?>
