<?php
// ===================================================================
// image_ref_helper.php — photos d'œuvres servies comme de vraies images
//
// Les anciennes photos sont rangées dans la base sous forme de texte (« data:image/…;base64,… »,
// des centaines de Ko chacune). Les mettre dans la liste de la galerie obligeait le téléphone à
// tout télécharger avant d'afficher la moindre œuvre. Désormais, la liste ne contient qu'une
// adresse courte par photo (/api_image.php?id=…&n=…&v=…) : les œuvres s'affichent tout de suite
// et chaque image arrive à son rythme, puis reste en mémoire du navigateur.
// ===================================================================

/** Préfixe des adresses d'image servies par api_image.php. */
const ARKYL_IMG_ENDPOINT = '/api_image.php';

/**
 * Expressions SQL « légères » : une photo base64 est remplacée par « data: » + une empreinte
 * calculée par la base elle-même (rien de lourd ne transite jusqu'au serveur PHP).
 * hashtextextended (64 bits) est environ 3 fois plus rapide que md5 sur des photos de plusieurs centaines de Ko.
 */
const ARKYL_SQL_IMAGE_URL_LIGHT = "CASE WHEN image_url LIKE 'data:%' THEN 'data:' || to_hex(hashtextextended(image_url, 0)) ELSE image_url END";
const ARKYL_SQL_PHOTOS_LIGHT = "CASE
        WHEN photos IS NULL OR position('data:' in photos) = 0 THEN photos
        WHEN ltrim(photos) LIKE '[%' THEN (
            SELECT COALESCE(json_agg(CASE WHEN e LIKE 'data:%' THEN 'data:' || to_hex(hashtextextended(e, 0)) ELSE e END ORDER BY i), '[]'::json)::text
            FROM json_array_elements_text(photos::json) WITH ORDINALITY AS t(e, i))
        ELSE 'data:' || to_hex(hashtextextended(photos, 0))
    END";
/** Secours si un tableau de photos est illisible : les photos base64 sont laissées de côté (NULL). */
const ARKYL_SQL_PHOTOS_SAFE = "CASE WHEN position('data:' in photos) = 0 THEN photos END";

/**
 * Liste ordonnée des photos d'une œuvre : la photo principale d'abord (si elle n'est pas déjà
 * dans le tableau), puis les autres. Même règle partout (liste, fiche, api_image.php).
 * Les valeurs vides et le texte « [] » d'un tableau vide ne sont jamais des photos.
 */
function arkylArtworkPhotoList($imageUrl, $photos): array {
    $list = [];
    if (is_string($photos) && trim($photos) !== '') {
        $decoded = json_decode($photos, true);
        if (is_array($decoded)) {
            $list = $decoded;
        } elseif ($decoded === null) {
            $list = [$photos];              // ancienne valeur : une seule adresse brute
        } elseif (is_string($decoded)) {
            $list = [$decoded];
        }
    } elseif (is_array($photos)) {
        $list = $photos;
    }
    $list = array_values(array_filter($list, function ($p) {
        return is_string($p) && trim($p) !== '' && trim($p) !== '[]';
    }));
    if (is_string($imageUrl) && $imageUrl !== '' && !in_array($imageUrl, $list, true)) {
        array_unshift($list, $imageUrl);
    }
    return $list;
}

/** Une valeur « légère » (data:<md5>) ou une vraie photo base64 ? */
function arkylIsDataPhoto($p): bool {
    return is_string($p) && strncmp($p, 'data:', 5) === 0;
}

/** Adresse courte d'une photo base64 : n = rang dans arkylArtworkPhotoList, v = empreinte (le navigateur garde l'image tant qu'elle ne change pas). */
function arkylImageRefUrl(int $artworkId, int $n, string $placeholder): string {
    $v = substr(preg_replace('/[^a-f0-9]/', '', strtolower(substr($placeholder, 5))), 0, 12);
    return ARKYL_IMG_ENDPOINT . '?id=' . $artworkId . '&n=' . $n . ($v !== '' ? '&v=' . $v : '');
}

/** « /api_image.php?id=12&n=0&v=… » (avec ou sans domaine) → [12, 0] ; sinon null. */
function arkylParseImageRef($value): ?array {
    if (!is_string($value) || strpos($value, ARKYL_IMG_ENDPOINT . '?') === false) {
        return null;
    }
    $path = parse_url($value, PHP_URL_PATH);
    if ($path !== ARKYL_IMG_ENDPOINT) {
        return null;
    }
    parse_str((string) parse_url($value, PHP_URL_QUERY), $q);
    $id = isset($q['id']) ? (int) $q['id'] : 0;
    $n  = isset($q['n']) ? (int) $q['n'] : -1;
    return ($id > 0 && $n >= 0) ? [$id, $n] : null;
}

/** Photos complètes (texte base64 compris) d'une œuvre, dans l'ordre de arkylArtworkPhotoList. */
function arkylArtworkFullPhotos(PDO $db, int $artworkId): array {
    static $memo = [];
    if (!isset($memo[$artworkId])) {
        $st = $db->prepare('SELECT image_url, photos FROM artworks WHERE id = :id');
        $st->execute([':id' => $artworkId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        $memo[$artworkId] = $row ? arkylArtworkPhotoList($row['image_url'], $row['photos']) : [];
    }
    return $memo[$artworkId];
}

/**
 * Avant d'enregistrer : une adresse /api_image.php renvoyée par le navigateur est remplacée par
 * la vraie photo qu'elle désigne (aucune photo n'est perdue ni remplacée par un lien vers elle-même).
 * Accepte une valeur seule ou un tableau. Une référence introuvable devient '' (puis ignorée).
 */
function arkylResolveImageRefs(PDO $db, $value) {
    if (is_array($value)) {
        $out = [];
        foreach ($value as $v) {
            $r = arkylResolveImageRefs($db, $v);
            if ($r !== '' && $r !== null) {
                $out[] = $r;
            }
        }
        return $out;
    }
    $ref = arkylParseImageRef($value);
    if ($ref === null) {
        return $value;
    }
    [$id, $n] = $ref;
    $photos = arkylArtworkFullPhotos($db, $id);
    return $photos[$n] ?? '';
}
