<?php
// ===================================================================
// partage.php — page d'une œuvre partagée, lue par WhatsApp, Facebook, Telegram…
//   arkyl.site/oeuvre/<id>  (vercel.json : les robots d'aperçu arrivent ici,
//   les personnes vont directement sur /?ouvrir=oeuvre&id=<id>)
// Donne le titre, l'artiste et l'image floutée de l'œuvre pour l'aperçu du lien.
// Une personne qui arriverait quand même ici est renvoyée tout de suite vers l'œuvre.
// ===================================================================
require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/partage_helper.php';

$id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
$site = arkylPartageSite();
$o = null;
try {
    $o = arkylPartageOeuvre(getDatabase(), $id);
} catch (Throwable $e) {
    error_log('ARKYL partage — ' . get_class($e) . ' : ' . $e->getMessage());
}

$h = function ($t) { return htmlspecialchars((string) $t, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); };
if ($o) {
    $titre = trim((string) $o['title']) !== '' ? trim((string) $o['title']) : 'Œuvre';
    $artiste = trim((string) ($o['artist_name'] ?? ''));
    $ogTitre = '« ' . $titre . ' »' . ($artiste !== '' ? ' — ' . $artiste : '');
    $infos = [];
    if (!empty($o['category'])) {
        $infos[] = $o['category'];
    }
    if (!empty($o['is_sold']) && $o['is_sold'] !== 'f') {
        $infos[] = 'Vendue';
    } elseif (is_numeric($o['price'] ?? null) && (float) $o['price'] > 0) {
        $infos[] = number_format((float) $o['price'], 0, ',', ' ') . ' FCFA';
    }
    if (!empty($o['artist_country'])) {
        $infos[] = $o['artist_country'];
    }
    $ogDesc = ($infos ? implode(' · ', $infos) . ' — ' : '') . "Découvrez l'œuvre sur ARKYL, la Galerie d'Art Africaine.";
    $ogImage = $site . '/api_partage_image.php?id=' . $id . '&v=' . arkylPartageEmpreinte($o);
    $page = $site . '/oeuvre/' . $id;
    $cible = '/?ouvrir=oeuvre&id=' . $id;
} else {
    $ogTitre = "ARKYL - La Galerie d'Art Africaine";
    $ogDesc = "Achetez des œuvres originales d'artistes de Côte d'Ivoire, livrées chez vous.";
    $ogImage = $site . '/images/og-arkyl-v2.jpg';
    $page = $site . '/';
    $cible = '/';
}

while (ob_get_level() > 0) {
    ob_end_clean();
}
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
header('Vary: User-Agent');
?><!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= $h($ogTitre) ?> | ARKYL</title>
<meta name="description" content="<?= $h($ogDesc) ?>">
<link rel="canonical" href="<?= $h($page) ?>">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ARKYL">
<meta property="og:locale" content="fr_FR">
<meta property="og:url" content="<?= $h($page) ?>">
<meta property="og:title" content="<?= $h($ogTitre) ?>">
<meta property="og:description" content="<?= $h($ogDesc) ?>">
<meta property="og:image" content="<?= $h($ogImage) ?>">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="<?= $h($ogTitre) ?> — aperçu flouté, à découvrir sur ARKYL">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="<?= $h($ogTitre) ?>">
<meta name="twitter:description" content="<?= $h($ogDesc) ?>">
<meta name="twitter:image" content="<?= $h($ogImage) ?>">
<script>location.replace(<?= json_encode($cible, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>);</script>
</head>
<body style="background:#0a0a0a;color:#f6ead6;font-family:Arial,sans-serif;text-align:center;padding:40px 16px">
<p><a href="<?= $h($cible) ?>" style="color:#e2bc5c">Voir l'œuvre sur ARKYL</a></p>
</body>
</html>
