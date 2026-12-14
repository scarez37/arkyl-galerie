<?php
// ===================================================================
// partage_helper.php — œuvre partagée (lien arkyl.site/oeuvre/<id>)
// Utilisé par partage.php (page lue par WhatsApp, Facebook…) et api_partage_image.php
// (image d'aperçu : l'œuvre floutée, pour qu'on la découvre sans pouvoir la récupérer).
// ===================================================================
require_once __DIR__ . '/image_ref_helper.php';

/** Adresse publique du site (https://arkyl.site). */
function arkylPartageSite(): string {
    return rtrim(getenv('APP_URL') ?: 'https://arkyl.site', '/');
}

/** Œuvre publiée (titre, artiste…) ou null. Les photos ne sont pas lues ici (empreinte seulement). */
function arkylPartageOeuvre(PDO $db, int $id): ?array {
    if ($id <= 0) {
        return null;
    }
    $st = $db->prepare("SELECT id, title, price, category, artist_name, artist_country, is_sold, "
        . ARKYL_SQL_IMAGE_URL_LIGHT . " AS image_url, " . ARKYL_SQL_PHOTOS_LIGHT . " AS photos
        FROM artworks WHERE id = :id AND status = 'publiée' LIMIT 1");
    $st->execute([':id' => $id]);
    $o = $st->fetch(PDO::FETCH_ASSOC);
    return $o ?: null;
}

/** Empreinte courte de la première photo : une nouvelle photo = une nouvelle adresse d'aperçu. */
function arkylPartageEmpreinte(array $o): string {
    $liste = arkylArtworkPhotoList($o['image_url'] ?? null, $o['photos'] ?? null);
    return substr(md5((string) ($liste[0] ?? '')), 0, 10);
}

/** Octets de la première photo d'une œuvre (photo de la base ou Cloudinary), ou null. */
function arkylPartagePhoto(PDO $db, int $id): ?string {
    $photo = arkylArtworkFullPhotos($db, $id)[0] ?? null;
    if (!is_string($photo) || $photo === '') {
        return null;
    }
    if (preg_match('#^data:image/[a-z0-9.+-]+(?:;[^,;]*)*;base64,#i', $photo, $m)) {
        $bin = base64_decode(substr($photo, strlen($m[0])), true);
        return ($bin === false || $bin === '') ? null : $bin;
    }
    // Seulement Cloudinary (adresse enregistrée par le site) : jamais un autre serveur
    if (preg_match('#^https://res\.cloudinary\.com/[^\s?#]+$#i', $photo)) {
        // Petite version suffisante : l'image sera floutée
        $petite = preg_replace('#/image/upload/#', '/image/upload/w_480,c_limit,q_auto,f_jpg/', $photo, 1);
        $ctx = stream_context_create(['http' => ['timeout' => 8, 'follow_location' => 0, 'ignore_errors' => false]]);
        $bin = @file_get_contents($petite, false, $ctx, 0, 8 * 1024 * 1024);
        return ($bin === false || $bin === '') ? null : $bin;
    }
    return null;
}

/**
 * Aperçu 1200×630 : l'œuvre entière au centre, floutée, sur un fond fait de la même œuvre
 * encore plus floutée et assombrie, avec la pastille « Voir l'œuvre sur ARKYL ».
 * Renvoie le JPEG, ou null (photo illisible, module image absent).
 */
function arkylPartageImageFloue(string $octets): ?string {
    if (!function_exists('imagecreatefromstring')) {
        return null;
    }
    $taille = @getimagesizefromstring($octets);
    if (!$taille || $taille[0] < 8 || $taille[1] < 8 || $taille[0] * $taille[1] > 40000000) {
        return null;
    }
    $src = @imagecreatefromstring($octets);
    if (!$src) {
        return null;
    }
    $W = 1200; $H = 630;
    $sw = imagesx($src); $sh = imagesy($src);

    $flou = function ($img, int $w, int $h, int $petitW, int $passes) {
        // Réduire beaucoup, flouter, puis agrandir en douceur : un flou fort et rapide
        $pw = $petitW;
        $ph = max(2, (int) round($petitW * $h / $w));
        $p = imagecreatetruecolor($pw, $ph);
        imagecopyresampled($p, $img, 0, 0, 0, 0, $pw, $ph, imagesx($img), imagesy($img));
        imagefilter($p, IMG_FILTER_GAUSSIAN_BLUR);
        // Agrandir par étapes (×2), en floutant à chaque fois : un dégradé doux, sans marches
        while ($pw * 2 < $w) {
            $n = imagecreatetruecolor($pw * 2, $ph * 2);
            imagecopyresampled($n, $p, 0, 0, 0, 0, $pw * 2, $ph * 2, $pw, $ph);
            imagedestroy($p);
            $p = $n;
            $pw *= 2;
            $ph *= 2;
            imagefilter($p, IMG_FILTER_GAUSSIAN_BLUR);
            imagefilter($p, IMG_FILTER_GAUSSIAN_BLUR);
        }
        $g = imagecreatetruecolor($w, $h);
        imagecopyresampled($g, $p, 0, 0, 0, 0, $w, $h, $pw, $ph);
        imagedestroy($p);
        for ($i = 0; $i < $passes; $i++) {
            imagefilter($g, IMG_FILTER_GAUSSIAN_BLUR);
        }
        return $g;
    };

    // Fond : l'œuvre recadrée au format de l'aperçu, très floutée et assombrie
    $r = max($W / $sw, $H / $sh);
    $cw = min($sw, (int) round($W / $r)); $ch = min($sh, (int) round($H / $r));
    $crop = imagecreatetruecolor($cw, $ch);
    imagecopy($crop, $src, 0, 0, (int) (($sw - $cw) / 2), (int) (($sh - $ch) / 2), $cw, $ch);
    $out = $flou($crop, $W, $H, 24, 2);
    imagedestroy($crop);
    imagefilter($out, IMG_FILTER_BRIGHTNESS, -55);

    // Au centre : l'œuvre entière, floutée (on devine l'œuvre, sans ses détails)
    $r2 = min(($W - 80) / $sw, ($H - 40) / $sh);
    $fw = max(8, (int) round($sw * $r2)); $fh = max(8, (int) round($sh * $r2));
    $avant = $flou($src, $fw, $fh, max(8, (int) round($fw / 9)), 2);
    imagecopy($out, $avant, (int) (($W - $fw) / 2), (int) (($H - $fh) / 2), 0, 0, $fw, $fh);
    imagedestroy($avant);
    imagedestroy($src);

    $voile = @imagecreatefrompng(__DIR__ . '/images/partage-voile.png');
    if ($voile) {
        imagealphablending($out, true);
        imagecopy($out, $voile, 0, 0, 0, 0, $W, $H);
        imagedestroy($voile);
    }
    ob_start();
    imagejpeg($out, null, 82);
    imagedestroy($out);
    return ob_get_clean() ?: null;
}
