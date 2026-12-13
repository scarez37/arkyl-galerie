<?php
// ===================================================================
// api_image.php — une photo d'œuvre, servie comme un vrai fichier image.
//   GET /api_image.php?id=<œuvre>&n=<rang de la photo>&v=<empreinte>
// La liste de la galerie ne contient plus le texte des photos (des centaines de Ko chacune),
// seulement ces adresses : chaque image se télécharge à part, s'affiche dès qu'elle arrive,
// puis reste en mémoire du navigateur (une nouvelle photo = une nouvelle empreinte v).
// Seule la photo demandée est lue dans la base (pas toutes les photos de l'œuvre).
// ===================================================================
require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/image_ref_helper.php';

function arkylImageFin(int $status, int $cacheSeconds = 0): void {
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    http_response_code($status);
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: ' . ($cacheSeconds > 0 ? 'public, max-age=' . $cacheSeconds : 'no-store'));
    exit;
}

$id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
$n  = isset($_GET['n']) ? (int) $_GET['n'] : 0;
$versionnee = isset($_GET['v']) && preg_match('/^[a-f0-9]{6,32}$/', (string) $_GET['v']);
if ($id <= 0 || $n < 0 || $n > 50) {
    arkylImageFin(404, 300);
}

try {
    $db = getDatabase();
    $photo = null;
    try {
        // 1. Version légère (empreintes à la place du texte des photos) pour savoir où est la photo n
        $st = $db->prepare('SELECT ' . ARKYL_SQL_IMAGE_URL_LIGHT . ' AS image_url, ' . ARKYL_SQL_PHOTOS_LIGHT . ' AS photos FROM artworks WHERE id = :id');
        $st->execute([':id' => $id]);
        $leger = $st->fetch(PDO::FETCH_ASSOC);
        if (!$leger) {
            arkylImageFin(404, 300);
        }
        $liste = arkylArtworkPhotoList($leger['image_url'], $leger['photos']);
        $cible = $liste[$n] ?? null;
        if ($cible === null) {
            arkylImageFin(404, 300);
        }
        if (!arkylIsDataPhoto($cible)) {
            $photo = $cible;                                   // adresse (Cloudinary…) : redirection
        } elseif ($leger['image_url'] === $cible) {
            $q = $db->prepare('SELECT image_url FROM artworks WHERE id = :id');
            $q->execute([':id' => $id]);
            $photo = $q->fetchColumn();
        } else {
            $tab = json_decode((string) $leger['photos'], true);
            $k = is_array($tab) ? array_search($cible, $tab, true) : false;
            if ($k !== false && is_int($k)) {
                // 2. Seulement la photo voulue (le reste du tableau ne quitte pas la base)
                $q = $db->prepare('SELECT (photos::json)->>(CAST(:k AS integer)) FROM artworks WHERE id = :id');
                $q->execute([':id' => $id, ':k' => $k]);
            } else {
                $q = $db->prepare('SELECT photos FROM artworks WHERE id = :id');   // ancienne valeur brute
                $q->execute([':id' => $id]);
            }
            $photo = $q->fetchColumn();
        }
    } catch (PDOException $e) {
        // Tableau de photos illisible par la base : on relit tout, à l'ancienne
        error_log('ARKYL image — lecture légère impossible (œuvre ' . $id . ') : ' . $e->getMessage());
        $photo = arkylArtworkFullPhotos($db, $id)[$n] ?? null;
    }
} catch (Throwable $e) {
    error_log('ARKYL image — ' . get_class($e) . ' : ' . $e->getMessage());
    header('Retry-After: 5');
    arkylImageFin(503);
}

if (!is_string($photo) || $photo === '') {
    arkylImageFin(404, 300);
}

// Photo déjà en ligne sur Cloudinary : le navigateur va la chercher directement.
// (Seulement vers Cloudinary : cette adresse ne doit pas pouvoir renvoyer vers un autre site.)
if (preg_match('#^https://res\.cloudinary\.com/[^\s]+$#i', $photo)) {
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    header('Cache-Control: public, max-age=86400');
    header('Location: ' . $photo, true, 302);
    exit;
}

if (!preg_match('#^data:(image/(?:jpeg|jpg|pjpeg|png|webp|gif|avif|svg\+xml))(?:;[^,;]*)*;base64,#i', $photo, $m)) {
    arkylImageFin(404, 300);
}
$binaire = base64_decode(substr($photo, strlen($m[0])), true);
if ($binaire === false || $binaire === '') {
    arkylImageFin(404, 300);
}

$type = strtolower($m[1]);
$type = ($type === 'image/jpg' || $type === 'image/pjpeg') ? 'image/jpeg' : $type;
$etag = '"' . substr(md5($photo), 0, 20) . '"';

while (ob_get_level() > 0) {
    ob_end_clean();
}
header('Content-Type: ' . $type);
header('X-Content-Type-Options: nosniff');
header('Cache-Control: ' . ($versionnee ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'));
header('ETag: ' . $etag);
if ($type === 'image/svg+xml') {
    // Une image SVG peut contenir du code : on l'interdit d'exécution
    header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
}
$demande = trim((string) ($_SERVER['HTTP_IF_NONE_MATCH'] ?? ''));
if ($demande !== '' && ($demande === $etag || $demande === 'W/' . $etag)) {
    http_response_code(304);
    exit;
}
header('Content-Length: ' . strlen($binaire));
echo $binaire;
