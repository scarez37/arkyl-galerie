<?php
// ===================================================================
// api_partage_image.php — image d'aperçu d'une œuvre partagée (WhatsApp, Facebook…)
//   GET /api_partage_image.php?id=<œuvre>&v=<empreinte>
// L'œuvre est floutée : on la reconnaît, on a envie de l'ouvrir, mais on ne peut pas
// récupérer l'image nette. Si l'image ne peut pas être préparée : image d'aperçu du site.
// ===================================================================
require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/partage_helper.php';

function arkylPartageImageSecours(): void {
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    header('Cache-Control: public, max-age=600');
    header('Location: /images/og-arkyl-v2.jpg', true, 302);
    exit;
}

$id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
$jpeg = null;
try {
    $db = getDatabase();
    if (arkylPartageOeuvre($db, $id)) {
        @ini_set('memory_limit', '256M');
        $octets = arkylPartagePhoto($db, $id);
        $jpeg = $octets ? arkylPartageImageFloue($octets) : null;
    }
} catch (Throwable $e) {
    error_log('ARKYL partage image — ' . get_class($e) . ' : ' . $e->getMessage());
}
if (!$jpeg) {
    arkylPartageImageSecours();
}

while (ob_get_level() > 0) {
    ob_end_clean();
}
header('Content-Type: image/jpeg');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: public, max-age=86400');
header('Content-Length: ' . strlen($jpeg));
echo $jpeg;
