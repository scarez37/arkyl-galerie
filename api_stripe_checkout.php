<?php
require_once __DIR__ . '/auth_helper.php';
// ==================== API STRIPE CHECKOUT ====================
// FIX : clés Stripe lues depuis variables d'environnement Render
// FIX : success_url utilise l'URL absolue du serveur (pas de chemin relatif)
// FIX : adresse de livraison ajoutée dans les metadata Stripe

header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// Gestion des erreurs : voir bootstrap.php (rien de technique n'est renvoyé au navigateur)

require_once __DIR__ . '/db_config.php';

arkylRequireAuth();   // identité d'abord : aucun paiement sans compte connecté

// 🔒 Commandes fermées pour tout le monde jusqu'au 20 décembre 2026 à 23h59 (heure d'Abidjan = UTC).
// Variable ORDERS_OPEN_AT (ex. 2026-12-21T00:00:00Z) pour changer la date ; 0 = commandes ouvertes.
$ouvertureEnv = getenv('ORDERS_OPEN_AT');
$ouvertureCommandes = ($ouvertureEnv !== false && $ouvertureEnv !== '')
    ? (is_numeric($ouvertureEnv) ? (int) $ouvertureEnv : (int) strtotime($ouvertureEnv))
    : strtotime('2026-12-21T00:00:00Z');
if ($ouvertureCommandes > 0 && time() < $ouvertureCommandes) {
    arkylJsonError(403, 'Les commandes ouvrent le 21 décembre à 00h00. Merci de votre patience !');
}

if (file_exists(__DIR__ . '/vendor/autoload.php')) {
    require_once __DIR__ . '/vendor/autoload.php';
} else {
    echo json_encode(['success' => false, 'message' => 'vendor/autoload.php manquant — lancez: composer require stripe/stripe-php']);
    exit;
}

// 🔑 Clé secrète Stripe depuis variable d'environnement (fallback clé de test)
$stripeKey = getenv('STRIPE_SECRET_KEY') ?: 'sk_test_51T2gpFF55lBdracChUzrVSa166Skh4ob49dtF3j0pa27zcWMk1YLnvt5Wz788K7O0CpIMJPMZcaKDqG241vgQ8tj00EY87nxyZ';
\Stripe\Stripe::setApiKey($stripeKey);
// Tests automatiques uniquement : serveur Stripe simulé (variable jamais définie en production)
if (getenv('STRIPE_API_BASE')) {
    \Stripe\Stripe::$apiBase = getenv('STRIPE_API_BASE');
}

require_once __DIR__ . '/livraison_helper.php';

// 🌐 Retour après paiement : sur le site d'où vient le client (arkyl.site, ancienne adresse…),
// sinon APP_URL, sinon l'adresse publique. Même site = même session (connexion conservée).
$origine = rtrim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''), '/');
$baseUrl = ($origine !== '' && arkylOriginAllowed($origine))
    ? $origine
    : rtrim(getenv('APP_URL') ?: 'https://arkyl.site', '/');

try {
    $db = getDatabase();
    arkylLivEnsureTables($db);

    $input = file_get_contents('php://input');
    $data  = json_decode($input, true) ?: [];

    $user_id       = arkylActorId($data['user_id'] ?? '', false);   // compte connecté vérifié (pas de visiteur anonyme)
    $cart_fallback = is_array($data['cart_items'] ?? null) ? array_slice($data['cart_items'], 0, 50) : [];
    // Un panier = les œuvres d'UN artiste (le client commande ses paniers un par un)
    $artist_key    = trim((string) ($data['artist_key'] ?? ''));
    $shipping_mode = (string) ($data['shipping_mode'] ?? '');
    $adresse       = is_array($data['adresse'] ?? null) ? $data['adresse'] : [];
    $choix         = is_array($data['livraison'] ?? null) ? $data['livraison'] : [];

    if (empty($user_id)) {
        throw new Exception("Identifiant utilisateur manquant.");
    }

    // ÉTAPE 1 — Panier depuis PostgreSQL
    $stmt = $db->prepare("SELECT c.artwork_id, c.quantity FROM cart c WHERE c.user_id = :user_id");
    $stmt->execute([':user_id' => $user_id]);
    $lignes = $stmt->fetchAll(PDO::FETCH_ASSOC);

    // ÉTAPE 2 — Panier du navigateur (si la base n'était pas encore à jour) : enregistré en base
    $enBase = array_map(fn($l) => (int) $l['artwork_id'], $lignes);
    if ($cart_fallback) {
        $upsertStmt = $db->prepare("
            INSERT INTO cart (user_id, artwork_id, quantity)
            VALUES (:user_id, :artwork_id, :quantity)
            ON CONFLICT (user_id, artwork_id)
            DO UPDATE SET quantity = EXCLUDED.quantity
        ");
        foreach ($cart_fallback as $fbItem) {
            $artwork_id = intval($fbItem['id'] ?? 0);
            $quantity   = max(1, min(10, intval($fbItem['quantity'] ?? 1)));
            if ($artwork_id <= 0 || in_array($artwork_id, $enBase, true)) continue;
            $exists = $db->prepare("SELECT 1 FROM artworks WHERE id = :id");
            $exists->execute([':id' => $artwork_id]);
            if (!$exists->fetchColumn()) continue;
            $upsertStmt->execute([':user_id' => $user_id, ':artwork_id' => $artwork_id, ':quantity' => $quantity]);
            $lignes[] = ['artwork_id' => $artwork_id, 'quantity' => $quantity];
        }
    }

    $oeuvres = arkylLivOeuvres($db, $lignes);
    if (empty($oeuvres)) {
        throw new Exception("Le panier est vide. Ajoutez des œuvres avant de passer commande.");
    }

    // ÉTAPE 2b — Seulement le panier affiché au client (les œuvres d'un artiste)
    $idsPanier = array_values(array_filter(array_map(fn($l) => (int) ($l['id'] ?? 0), $cart_fallback)));
    if ($idsPanier) {
        $oeuvres = array_values(array_filter($oeuvres, fn($o) => in_array((int) $o['artwork_id'], $idsPanier, true)));
        if (!$oeuvres) {
            throw new Exception("Ces œuvres ne sont plus dans votre panier. Rechargez la page.");
        }
    }
    if ($artist_key !== '') {
        $oeuvres = array_values(array_filter($oeuvres, fn($o) => (string) $o['artist_id'] === $artist_key));
        if (!$oeuvres) {
            throw new Exception("Ce panier ne contient plus d'œuvre de cet artiste. Rechargez la page.");
        }
    } elseif (count(array_unique(array_map(fn($o) => (string) $o['artist_id'], $oeuvres))) > 1) {
        throw new Exception("Votre panier contient des œuvres de plusieurs artistes : commandez-les un artiste à la fois.");
    }

    // Une œuvre unique déjà vendue ne peut plus être achetée (évite la double vente)
    foreach ($oeuvres as $item) {
        if (!empty($item['is_sold'])) {
            throw new Exception('L\'œuvre « ' . ($item['title'] ?? '') . ' » n\'est plus disponible.');
        }
    }

    // ÉTAPE 2c — Livraison : prix recalculé ici (jamais celui envoyé par le navigateur)
    $devis = arkylLivDevis($oeuvres, $adresse);
    [$shipping_cost, $shipping_label, $details] = arkylLivValiderChoix($shipping_mode, $choix, $adresse, $devis);
    $c = $details['client'];
    $shipping_address = implode(', ', array_filter([$c['nom'], $c['tel'], $c['quartier'], $c['ville'], $c['pays']]))
                      . ($c['detail'] !== '' ? ' — ' . $c['detail'] : '');

    // ÉTAPE 3 — Construire les line_items Stripe
    define('FCFA_TO_EUR', 655.957);

    $line_items = [];
    foreach ($oeuvres as $item) {
        $price_fcfa      = floatval($item['price']);
        $price_eur_cents = intval(round(($price_fcfa / FCFA_TO_EUR) * 100));
        if ($price_eur_cents < 50) $price_eur_cents = 50;

        $line_items[] = [
            'price_data' => [
                'currency'     => 'eur',
                'product_data' => [
                    'name'        => $item['title'],
                    'description' => 'Galerie ARKYL — Prix original : ' . number_format($price_fcfa, 0, ',', ' ') . ' FCFA',
                ],
                'unit_amount'  => $price_eur_cents,
            ],
            'quantity' => intval($item['quantity']),
        ];
    }

    // ÉTAPE 3b — Frais de livraison (Yango et main propre : rien à payer ici)
    if ($shipping_cost > 0) {
        $shipping_eur_cents = intval(round(($shipping_cost / FCFA_TO_EUR) * 100));
        if ($shipping_eur_cents < 1) $shipping_eur_cents = 1;

        $line_items[] = [
            'price_data' => [
                'currency'     => 'eur',
                'product_data' => [
                    'name'        => $shipping_label,
                    'description' => 'Frais de livraison — ' . number_format($shipping_cost, 0, ',', ' ') . ' FCFA',
                ],
                'unit_amount'  => $shipping_eur_cents,
            ],
            'quantity' => 1,
        ];
    }

    // ÉTAPE 3.5 — Calcul commission
    $total_artworks_fcfa = 0;
    $first_artist_id     = null;

    foreach ($oeuvres as $item) {
        $total_artworks_fcfa += (floatval($item['price']) * intval($item['quantity']));
        if (!$first_artist_id && isset($item['artist_id'])) {
            $first_artist_id = $item['artist_id'];
        }
    }

    $commission_amount = $total_artworks_fcfa * 0.35;
    $artist_payout     = $total_artworks_fcfa * 0.65;

    // ÉTAPE 4 — Créer la session Stripe
    $order_id = 'ARKYL-' . strtoupper(substr(md5($user_id . microtime()), 0, 8));

    // Choix de livraison complet (adresse, compagnie, gare, rendez-vous…) gardé pour la création de la commande
    $db->prepare("INSERT INTO checkout_livraison (order_number, details) VALUES (:n, :d)
                  ON CONFLICT (order_number) DO UPDATE SET details = EXCLUDED.details")
       ->execute([':n' => $order_id, ':d' => json_encode($details, JSON_UNESCAPED_UNICODE)]);

    $checkout_session = \Stripe\Checkout\Session::create([
        'payment_method_types' => ['card'],
        'line_items'           => $line_items,
        'mode'                 => 'payment',
        'client_reference_id'  => $user_id,
        'metadata'             => [
            'order_id'          => $order_id,
            'user_id'           => $user_id,
            'artist_id'         => $first_artist_id,
            // Œuvres payées « id:quantité » : la commande ne reprend QUE ce panier
            'items'             => mb_substr(implode(',', array_map(fn($o) => $o['artwork_id'] . ':' . $o['quantity'], $oeuvres)), 0, 500),
            'shipping_cost'     => $shipping_cost,
            'shipping_mode'     => $shipping_mode,
            'shipping_address'  => mb_substr($shipping_address, 0, 500), // Stripe limite à 500 chars
            'commission_amount' => $commission_amount,
            'artist_payout'     => $artist_payout,
        ],
        // ✅ FIX : URL absolue (plus de chemin relatif)
        'success_url' => $baseUrl . '/index.php?order_id=' . $order_id . '&session_id={CHECKOUT_SESSION_ID}',
        'cancel_url'  => $baseUrl . '/index.php',
    ]);

    echo json_encode([
        'success'    => true,
        'url'        => $checkout_session->url,
        'order_id'   => $order_id,
        'session_id' => $checkout_session->id,
        'shipping_cost' => $shipping_cost,
        'shipping_label' => $shipping_label,
        'subtotal'   => (int) round($total_artworks_fcfa),
        'artwork_ids' => array_map(fn($o) => $o['artwork_id'], $oeuvres),
    ]);

} catch (Throwable $e) {
    http_response_code($e instanceof \Stripe\Exception\ApiErrorException || $e instanceof PDOException ? 500 : 400);
    echo json_encode([
        'success' => false,
        'message' => arkylSafeError($e)
    ]);
}
?>
