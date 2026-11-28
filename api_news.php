<?php
require_once __DIR__ . '/auth_helper.php';
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/db_config.php';

// Les actualités doivent être les mêmes pour tout le monde, tout de suite :
// aucun navigateur ni CDN (Vercel) ne doit en garder une copie.
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

function getAllNews($db) {
    $stmt = $db->query("SELECT * FROM news ORDER BY id ASC");
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}

/**
 * « Empreinte » de la liste des actualités, calculée par la base elle-même
 * (rien n'est transféré : même avec de grosses images, la réponse reste minuscule).
 * Elle change dès qu'une actualité est ajoutée, modifiée ou supprimée.
 */
function getNewsVersion($db) {
    $v = $db->query(
        "SELECT COALESCE(md5(string_agg(id::text || '|' || icon || '|' || gradient || '|' || \"text\" || '|' || is_image::text, ',' ORDER BY id)), 'vide') FROM news"
    )->fetchColumn();
    return (string) $v;
}

try {
    $db = getDatabase();
    $method = $_SERVER['REQUEST_METHOD'];
    $action = $_GET['action'] ?? 'get';
    $body   = json_decode(file_get_contents('php://input'), true) ?? [];

    // VERSION (légère) : permet aux navigateurs de savoir s'il y a du nouveau
    if ($method === 'GET' && $action === 'version') {
        echo json_encode(['success' => true, 'version' => getNewsVersion($db)]);
        exit;
    }

    // RÉCUPÉRER LES NEWS
    if ($method === 'GET' || $action === 'get') {
        echo json_encode(['success' => true, 'news' => getAllNews($db), 'version' => getNewsVersion($db)]);
        exit;
    }

    // AJOUTER UNE NEWS
    if ($method === 'POST' && $action === 'add') {
        arkylRequireAdmin();
        arkylCheckImage($body['icon'] ?? '', ARKYL_MAX_IMG_NEWS, "L'image de l'actualité");
        $stmt = $db->prepare(
            "INSERT INTO news (icon, gradient, text, is_image) VALUES (:icon, :gradient, :text, :is_image)"
        );
        $stmt->execute([
            ':icon'     => $body['icon']     ?? '📢',
            ':gradient' => $body['gradient'] ?? 'gradient-1',
            ':text'     => $body['text']     ?? '',
            ':is_image' => !empty($body['isImage']) ? 1 : 0,
        ]);
        echo json_encode(['success' => true, 'news' => getAllNews($db)]);
        exit;
    }

    // MODIFIER UNE NEWS
    if ($method === 'POST' && $action === 'update') {
        arkylRequireAdmin();
        arkylCheckImage($body['icon'] ?? '', ARKYL_MAX_IMG_NEWS, "L'image de l'actualité");
        $id = intval($body['id'] ?? 0);
        if (!$id) {
            echo json_encode(['success' => false, 'error' => 'ID manquant']);
            exit;
        }
        $stmt = $db->prepare(
            "UPDATE news SET icon = :icon, gradient = :gradient, text = :text, is_image = :is_image WHERE id = :id"
        );
        $stmt->execute([
            ':icon'     => $body['icon']     ?? '📢',
            ':gradient' => $body['gradient'] ?? 'gradient-1',
            ':text'     => $body['text']     ?? '',
            ':is_image' => !empty($body['isImage']) ? 1 : 0,
            ':id'       => $id,
        ]);
        echo json_encode(['success' => true, 'news' => getAllNews($db)]);
        exit;
    }

    // SUPPRIMER UNE NEWS
    if ($method === 'POST' && $action === 'delete') {
        arkylRequireAdmin();
        $id = intval($body['id'] ?? 0);
        if (!$id) {
            echo json_encode(['success' => false, 'error' => 'ID manquant']);
            exit;
        }
        $stmt = $db->prepare("DELETE FROM news WHERE id = :id");
        $stmt->execute([':id' => $id]);
        echo json_encode(['success' => true, 'news' => getAllNews($db)]);
        exit;
    }

    echo json_encode(['success' => false, 'error' => 'Action inconnue: ' . $action]);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => arkylSafeError($e)]);
}
