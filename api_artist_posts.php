<?php
require_once __DIR__ . '/auth_helper.php';
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/notify_helpers.php';   // abonnés prévenus des nouvelles publications

function getAllPosts($db) {
    $stmt = $db->query("SELECT * FROM artist_posts ORDER BY created_at DESC");
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as &$row) {
        $row['comments'] = json_decode($row['comments'] ?? '[]', true) ?? [];
        $row['photos']   = json_decode($row['photos']   ?? '[]', true) ?? [];
        // Compat : si photos vide, utiliser media_url
        if (empty($row['photos']) && !empty($row['media_url'])) {
            $row['photos'] = [$row['media_url']];
        }
        $row['likes']    = intval($row['likes'] ?? 0);
    }
    return $rows;
}

try {
    $db = getDatabase();

    // Créer la table si elle n'existe pas encore
    $db->exec("
        CREATE TABLE IF NOT EXISTS artist_posts (
            id            VARCHAR(64)  PRIMARY KEY,
            artist_id     TEXT         NOT NULL,
            artist_name   TEXT         NOT NULL,
            artist_avatar TEXT         DEFAULT '',
            media_url     TEXT         NOT NULL,
            media_type    VARCHAR(10)  DEFAULT 'image',
            photos        TEXT         DEFAULT '[]',
            caption       TEXT         DEFAULT '',
            likes         INTEGER      DEFAULT 0,
            comments      TEXT         DEFAULT '[]',
            created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
        )
    ");

    $method = $_SERVER['REQUEST_METHOD'];
    $action = $_GET['action'] ?? 'get';
    $body   = json_decode(file_get_contents('php://input'), true) ?? [];

    // GET — récupérer tous les posts
    if ($method === 'GET' || $action === 'get') {
        echo json_encode(['success' => true, 'posts' => getAllPosts($db)]);
        exit;
    }

    // POST add — publier un nouveau post
    if ($method === 'POST' && $action === 'add') {
        $authP = arkylRequireAuth();
        if (!arkylIsAdmin($authP) && arkylArtistId($authP) === null) {
            http_response_code(403);
            echo json_encode(['success' => false, 'error' => 'Réservé aux artistes']); exit;
        }
        $id = $body['id'] ?? ('post_' . time() . '_' . bin2hex(random_bytes(4)));
        $photosArr = $body['photos'] ?? [];
        if (empty($photosArr) && !empty($body['media_url'])) {
            $photosArr = [$body['media_url']];
        }
        // 🛡️ Les médias d'une publication sont des adresses (Cloudinary), jamais de gros fichiers en base
        if (!is_array($photosArr) || count($photosArr) > 12) {
            echo json_encode(['success' => false, 'error' => 'Trop de médias (12 maximum par publication).']); exit;
        }
        foreach (array_merge($photosArr, [$body['media_url'] ?? '']) as $m) {
            if (is_string($m) && strlen($m) > ARKYL_MAX_IMG_ARTWORK) {
                echo json_encode(['success' => false, 'error' => 'Un média est trop lourd pour être enregistré. Rechargez la page puis réessayez.']); exit;
            }
        }
        // La photo de profil n'est recopiée dans la publication que si elle est légère
        // (avant, une photo de plusieurs Mo était dupliquée dans chaque publication).
        $postAvatar = (string) ($body['artist_avatar'] ?? '');
        if (strlen($postAvatar) > ARKYL_MAX_IMG_AVATAR) {
            $postAvatar = '';
        }
        $stmt = $db->prepare("
            INSERT INTO artist_posts
                (id, artist_id, artist_name, artist_avatar, media_url, media_type, photos, caption, likes, comments, created_at)
            VALUES
                (:id, :artist_id, :artist_name, :artist_avatar, :media_url, :media_type, :photos, :caption, 0, '[]', :created_at)
            ON CONFLICT(id) DO NOTHING
        ");
        $stmt->execute([
            ':id'            => $id,
            ':artist_id'     => !empty($body['artist_id']) ? arkylActorId($body['artist_id'], false) : (arkylArtistId($authP) ?? (string) $authP['sub']),   // doit appartenir au compte connecté
            ':artist_name'   => $body['artist_name']   ?? 'Artiste',
            ':artist_avatar' => $postAvatar,
            ':media_url'     => $body['media_url']     ?? '',
            ':media_type'    => $body['media_type']    ?? 'image',
            ':photos'        => json_encode($photosArr, JSON_UNESCAPED_UNICODE),
            ':caption'       => $body['caption']       ?? '',
            ':created_at'    => $body['created_at']    ?? date('Y-m-d H:i:s'),
        ]);
        if ($stmt->rowCount() > 0) {
            // Les abonnés de l'artiste sont prévenus (appli + téléphone)
            $postArtistId = !empty($body['artist_id']) ? arkylActorId($body['artist_id'], false) : (arkylArtistId($authP) ?? (string) $authP['sub']);
            $caption = trim((string) ($body['caption'] ?? ''));
            arkylNotifyFollowers($db, (string) $postArtistId, 'new_post',
                '📸 ' . ($body['artist_name'] ?? 'Un artiste') . ' a partagé une publication',
                $caption !== '' ? mb_substr($caption, 0, 140) : 'Découvrez sa nouvelle publication sur ARKYL.',
                '/?ouvrir=artistes');
        }
        echo json_encode(['success' => true, 'posts' => getAllPosts($db)]);
        exit;
    }

    // POST like — incrémenter/décrémenter les likes
    if ($method === 'POST' && $action === 'like') {
        arkylRequireAuth();
        $id    = $body['id']    ?? '';
        $delta = (intval($body['delta'] ?? 1) >= 0) ? 1 : -1; // +1 like, -1 unlike (jamais plus)
        if (!$id) { echo json_encode(['success' => false, 'error' => 'ID manquant']); exit; }
        $stmt = $db->prepare("UPDATE artist_posts SET likes = GREATEST(0, likes + :delta) WHERE id = :id");
        $stmt->execute([':delta' => $delta, ':id' => $id]);
        echo json_encode(['success' => true, 'posts' => getAllPosts($db)]);
        exit;
    }

    // POST comment — ajouter un commentaire
    if ($method === 'POST' && $action === 'comment') {
        $authC = arkylRequireAuth();
        $id     = $body['id']     ?? '';
        $author = $authC['name'] ?? 'Membre';   // auteur = compte connecté, pas une valeur du navigateur
        $text   = mb_substr(trim($body['text'] ?? ''), 0, 1000);
        if (!$id || !$text) { echo json_encode(['success' => false, 'error' => 'ID ou texte manquant']); exit; }
        $stmt = $db->prepare("SELECT comments FROM artist_posts WHERE id = :id");
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) { echo json_encode(['success' => false, 'error' => 'Post introuvable']); exit; }
        $comments   = json_decode($row['comments'] ?? '[]', true) ?? [];
        $comments[] = ['author' => $author, 'text' => $text, 'at' => date('Y-m-d H:i:s')];
        $stmt = $db->prepare("UPDATE artist_posts SET comments = :comments WHERE id = :id");
        $stmt->execute([':comments' => json_encode($comments, JSON_UNESCAPED_UNICODE), ':id' => $id]);
        echo json_encode(['success' => true, 'posts' => getAllPosts($db)]);
        exit;
    }

    // POST delete — supprimer (propriétaire uniquement)
    if ($method === 'POST' && $action === 'delete') {
        $authD = arkylRequireAuth();
        $id        = $body['id']        ?? '';
        $artist_id = $body['artist_id'] ?? '';
        if (!$id) { echo json_encode(['success' => false, 'error' => 'ID manquant']); exit; }
        $stmt = $db->prepare("SELECT artist_id FROM artist_posts WHERE id = :id");
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($row && !arkylIsAdmin($authD) && !arkylOwnsId($authD, $row['artist_id'])) {
            echo json_encode(['success' => false, 'error' => 'Non autorisé']); exit;
        }
        $stmt = $db->prepare("DELETE FROM artist_posts WHERE id = :id");
        $stmt->execute([':id' => $id]);
        echo json_encode(['success' => true, 'posts' => getAllPosts($db)]);
        exit;
    }

    echo json_encode(['success' => false, 'error' => 'Action inconnue : ' . $action]);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => arkylSafeError($e)]);
}
