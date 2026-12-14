<?php
// ===================================================================
// api_bolia.php — Galerie BOLIA : vitrine d'œuvres et de créations choisies par l'admin
// (même déjà vendues), que les visiteurs parcourent comme un mur d'images.
//
//   GET  ?limit=30&offset=0                         → éléments, du plus récent au plus ancien (public)
//   POST { action: 'add', artwork_id? , image_url, title, artist_name, description, width, height }  (admin)
//   POST { action: 'remove', id }                                                                     (admin)
// ===================================================================
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/image_ref_helper.php';

header('Cache-Control: no-store');

function arkylBoliaEnsureTable(PDO $db): void {
    if (arkylOnceDone('bolia_table')) {
        return;
    }
    $db->exec("
        CREATE TABLE IF NOT EXISTS bolia_items (
            id          SERIAL PRIMARY KEY,
            artwork_id  INTEGER,
            image_url   TEXT NOT NULL,
            title       TEXT,
            artist_name TEXT,
            description TEXT,
            width       INTEGER,
            height      INTEGER,
            created_by  TEXT,
            created_at  TIMESTAMPTZ DEFAULT NOW()
        )
    ");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_bolia_created ON bolia_items (created_at DESC)");
    arkylOnceMark('bolia_table');
}

try {
    $db = getDatabase();
    arkylBoliaEnsureTable($db);

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
        $limit  = max(1, min(60, (int) ($_GET['limit'] ?? 30)));
        $offset = max(0, (int) ($_GET['offset'] ?? 0));
        $st = $db->prepare("
            SELECT b.id, b.artwork_id, b.image_url, b.title, b.artist_name, b.description, b.width, b.height, b.created_at,
                   (a.id IS NOT NULL AND COALESCE(a.is_sold, FALSE) = FALSE AND a.status = 'publiée') AS disponible
            FROM bolia_items b
            LEFT JOIN artworks a ON a.id = b.artwork_id
            ORDER BY b.created_at DESC, b.id DESC
            LIMIT :lim OFFSET :off
        ");
        $st->bindValue(':lim', $limit, PDO::PARAM_INT);
        $st->bindValue(':off', $offset, PDO::PARAM_INT);
        $st->execute();
        $items = $st->fetchAll(PDO::FETCH_ASSOC);
        $total = (int) $db->query('SELECT COUNT(*) FROM bolia_items')->fetchColumn();
        echo json_encode(['success' => true, 'items' => $items, 'total' => $total,
                          'hasMore' => $offset + count($items) < $total], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $auth   = arkylRequireAdmin();   // ajouter / retirer : administrateur uniquement
    $body   = arkylJsonBody();
    $action = $body['action'] ?? '';

    if ($action === 'add') {
        $artworkId = (int) ($body['artwork_id'] ?? 0) ?: null;
        $image     = trim((string) ($body['image_url'] ?? ''));
        $title     = trim(mb_substr((string) ($body['title'] ?? ''), 0, 200));
        $artist    = trim(mb_substr((string) ($body['artist_name'] ?? ''), 0, 200));
        $desc      = trim(mb_substr((string) ($body['description'] ?? ''), 0, 1000));
        $w         = max(0, min(20000, (int) ($body['width'] ?? 0))) ?: null;
        $h         = max(0, min(20000, (int) ($body['height'] ?? 0))) ?: null;

        if ($artworkId) {
            // Œuvre du site (vendue ou non) : on reprend ce qui manque depuis sa fiche
            $a = $db->prepare('SELECT title, artist_name, image_url FROM artworks WHERE id = :id');
            $a->execute([':id' => $artworkId]);
            $art = $a->fetch(PDO::FETCH_ASSOC);
            if (!$art) {
                arkylJsonError(404, 'Œuvre introuvable.');
            }
            $dup = $db->prepare('SELECT 1 FROM bolia_items WHERE artwork_id = :id');
            $dup->execute([':id' => $artworkId]);
            if ($dup->fetchColumn()) {
                arkylJsonError(409, 'Cette œuvre est déjà dans la Galerie BOLIA.');
            }
            $title  = $title  ?: (string) $art['title'];
            $artist = $artist ?: (string) $art['artist_name'];
            $image  = $image  ?: (string) $art['image_url'];
        }
        // Photo choisie dans la liste du site (adresse /api_image.php) : on garde la vraie photo
        $image = (string) arkylResolveImageRefs($db, $image);
        if ($image === '' || (strpos($image, 'https://') !== 0 && strpos($image, 'data:image/') !== 0)) {
            arkylJsonError(400, 'Image manquante ou invalide.');
        }
        arkylCheckImage($image, ARKYL_MAX_IMG_ARTWORK, 'L\'image');

        $ins = $db->prepare("
            INSERT INTO bolia_items (artwork_id, image_url, title, artist_name, description, width, height, created_by)
            VALUES (:aid, :img, :t, :ar, :d, :w, :h, :by) RETURNING id
        ");
        $ins->execute([':aid' => $artworkId, ':img' => $image, ':t' => $title ?: null, ':ar' => $artist ?: null,
                       ':d' => $desc ?: null, ':w' => $w, ':h' => $h, ':by' => (string) ($auth['email'] ?? $auth['sub'])]);
        echo json_encode(['success' => true, 'id' => (int) $ins->fetchColumn()]);
        exit;
    }

    if ($action === 'remove') {
        $id = (int) ($body['id'] ?? 0);
        $del = $db->prepare('DELETE FROM bolia_items WHERE id = :id');
        $del->execute([':id' => $id]);
        echo json_encode(['success' => $del->rowCount() > 0]);
        exit;
    }

    arkylJsonError(400, 'Action inconnue.');
} catch (Throwable $e) {
    arkylJsonError(500, arkylSafeError($e));
}
