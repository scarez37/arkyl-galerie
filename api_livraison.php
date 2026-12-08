<?php
// ===================================================================
// api_livraison.php — devis de livraison affiché dans le panier
//
// POST { items: [{id, quantity}], adresse: {ville, pays} }
//   → sous-total + pour chaque mode (La Poste, transport, Yango, main propre) : disponible ?, prix, raison
// Les mêmes calculs sont refaits au paiement (api_stripe_checkout.php) : ce devis sert à l'affichage.
// ===================================================================
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/livraison_helper.php';

header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Méthode non autorisée']);
    exit;
}

try {
    $body = json_decode(file_get_contents('php://input'), true) ?: [];
    $items = array_slice(is_array($body['items'] ?? null) ? $body['items'] : [], 0, 50);
    $adresse = is_array($body['adresse'] ?? null) ? $body['adresse'] : [];
    $db = getDatabase();
    $oeuvres = arkylLivOeuvres($db, $items);
    if (!$oeuvres) {
        echo json_encode(['success' => false, 'message' => 'Panier vide']);
        exit;
    }
    $artistes = array_unique(array_map(fn($o) => (string) $o['artist_id'], $oeuvres));
    if (count($artistes) > 1) {
        echo json_encode(['success' => false, 'message' => 'Un devis concerne les œuvres d\'un seul artiste.']);
        exit;
    }
    $devis = arkylLivDevis($oeuvres, [
        'ville' => arkylLivTexte($adresse['ville'] ?? '', 60),
        'pays'  => arkylLivTexte($adresse['pays'] ?? '', 40),
    ]);
    echo json_encode(['success' => true] + $devis, JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    echo json_encode(['success' => false, 'message' => arkylSafeError($e)]);
}
