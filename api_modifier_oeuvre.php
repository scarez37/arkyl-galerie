<?php
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/cors_helper.php';
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit; }

require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/image_ref_helper.php';

try {
    $db = getDatabase();
    $data = json_decode(file_get_contents('php://input'), true);

    $artwork_id  = intval($data['artwork_id']  ?? 0);
    $artist_id   = trim($data['artist_id']     ?? '');
    $title       = trim($data['title']         ?? '');
    $category    = trim($data['category']      ?? '');
    $price       = floatval($data['price']     ?? 0);
    $description = trim($data['description']   ?? '');
    $image_url   = $data['image_url']          ?? null;
    $photos      = $data['photos']             ?? [];
    $technique   = trim($data['technique']     ?? '');
    $dimensions  = $data['dimensions']         ?? null;
    $country     = trim($data['country']       ?? '');
    $city        = trim($data['city']          ?? '');
    $poids       = isset($data['poids'])       ? floatval($data['poids']) : null;
    // Poids en grammes : mis à jour seulement s'il est fourni (sinon on ne touche pas à la valeur existante)
    $weight_g    = (isset($data['weight_g']) && $data['weight_g'] !== '' && $data['weight_g'] !== null)
                   ? max(0, intval($data['weight_g'])) : null;

    if (!$artwork_id || !$artist_id || !$title || !$category) {
        throw new Exception("Champs obligatoires manquants (artwork_id, artist_id, title, category).");
    }

    // Le compte connecté doit être cet artiste (ou l'administrateur)
    $authM = arkylRequireAuth();
    if (!arkylIsAdmin($authM) && !arkylOwnsId($authM, $artist_id)) {
        throw new Exception("Accès refusé : cette œuvre n'est pas la vôtre.");
    }

    // Les photos déjà enregistrées reviennent du site sous forme d'adresse /api_image.php :
    // on remet la vraie photo à leur place (sinon l'œuvre pointerait vers elle-même).
    $photos    = arkylResolveImageRefs($db, $photos);
    $image_url = arkylResolveImageRefs($db, $image_url);

    // 🛡️ Garde-fous : nombre et poids des images (le site les réduit déjà avant l'envoi)
    if (is_array($photos)) {
        if (count($photos) > ARKYL_MAX_PHOTOS) {
            throw new Exception('Trop de photos (' . ARKYL_MAX_PHOTOS . ' maximum par œuvre).');
        }
        foreach ($photos as $ph) {
            arkylCheckImage($ph, ARKYL_MAX_IMG_ARTWORK, 'Une photo');
        }
    }
    arkylCheckImage($image_url, ARKYL_MAX_IMG_ARTWORK, 'La photo principale');

    // Vérifier que l'œuvre appartient bien à cet artiste
    // ⭐ FIX : artist_id::text pour compatibilité avec Google IDs (chaînes longues)
    $check = $db->prepare("SELECT id FROM artworks WHERE id = :id AND artist_id::text = :artist_id");
    $check->execute([':id' => $artwork_id, ':artist_id' => (string)$artist_id]);
    if (!$check->fetch()) {
        throw new Exception("Œuvre introuvable ou accès refusé (artwork_id=$artwork_id, artist_id=$artist_id).");
    }

    // Construire le UPDATE dynamiquement selon si on a une nouvelle image
    $setClause = "title = :title, category = :category, price = :price, description = :description,
                  technique = :technique, dimensions = :dimensions, photos = :photos,
                  country = :country, city = :city, poids = :poids";
    $params = [
        ':title'       => $title,
        ':category'    => $category,
        ':price'       => $price,
        ':description' => $description,
        ':technique'   => $technique,
        ':dimensions'  => $dimensions ? json_encode($dimensions) : null,
        ':photos'      => !empty($photos) ? json_encode($photos) : null,
        ':country'     => $country,
        ':city'        => $city,
        ':poids'       => $poids,
        ':id'          => $artwork_id,
        ':artist_id'   => (string)$artist_id,
    ];

    if ($image_url) {
        $setClause .= ", image_url = :image_url";
        $params[':image_url'] = $image_url;
    }
    if ($weight_g !== null) {
        arkylEnsureColumn($db, 'artworks', 'weight_g', 'INTEGER DEFAULT 0');
        $setClause .= ", weight_g = :weight_g";
        $params[':weight_g'] = $weight_g;
    }

    $stmt = $db->prepare("UPDATE artworks SET $setClause WHERE id = :id AND artist_id::text = :artist_id");
    $stmt->execute($params);

    echo json_encode([
        'success' => true,
        'message' => 'Œuvre mise à jour avec succès.',
        'artwork_id' => $artwork_id
    ]);

} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => arkylSafeError($e),
        'debug'   => [
            'artwork_id' => $artwork_id ?? null,
            'artist_id'  => $artist_id ?? null,
        ]
    ]);
}
