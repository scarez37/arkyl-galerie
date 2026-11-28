<?php
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/cors_helper.php';
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// Utiliser la configuration centralisée
require_once __DIR__ . '/db_config.php';

// 🔍 Log de débogage

try {
    $db = getDatabase();
    
    // Vérifier si on demande UNE œuvre spécifique ou TOUTES
    if (isset($_GET['artwork_id']) && !empty($_GET['artwork_id'])) {
        // ===== MODE : UNE SEULE ŒUVRE =====
        $artworkId = intval($_GET['artwork_id']);
        
        $stmt = $db->prepare("SELECT id, title, price, category, technique, technique_custom,
                                     width, height, depth, dimensions, description,
                                     artist_id, artist_name, artist_country,
                                     badge, status, image_url, photos, created_at, weight_g,
                                     COALESCE(is_sold, FALSE) AS is_sold
                              FROM artworks WHERE id = :id LIMIT 1");
        $stmt->execute([':id' => $artworkId]);
        $oeuvre = $stmt->fetch(PDO::FETCH_ASSOC);
        
        if (!$oeuvre) {
            echo json_encode([
                'success' => false,
                'message' => "Œuvre #$artworkId introuvable"
            ]);
            exit;
        }
        
        // Formater les données
        $formatted = formatArtwork($oeuvre);
        
        echo json_encode([
            'success' => true,
            'data' => $formatted
        ], JSON_UNESCAPED_UNICODE);
        
    } else {
        // ===== MODE : TOUTES LES ŒUVRES =====

        // ⭐ FIX : admin=1 → aucun filtre sur le statut ni is_sold
        //          (le panneau admin doit voir TOUTES les œuvres)
        $isAdmin = isset($_GET['admin']) && $_GET['admin'] === '1' && arkylIsAdmin();   // vue admin : réservée à l'administrateur connecté

        $includeSold = isset($_GET['include_sold']) && $_GET['include_sold'] === '1';

        // Liste allégée par défaut : une seule photo « base64 » par œuvre (la couverture).
        // Avant, chaque liste renvoyait TOUTES les photos de TOUTES les œuvres (des dizaines de Mo).
        // Le détail d'une œuvre (?artwork_id=) et la modification (?full=1) renvoient tout.
        $full = isset($_GET['full']) && $_GET['full'] === '1';

        // ?ids=1,2,3 : seulement ces œuvres (ex. vérifier le panier), vendues comprises
        $ids = [];
        if (!empty($_GET['ids'])) {
            $ids = array_slice(array_values(array_unique(array_filter(array_map('intval', explode(',', (string) $_GET['ids']))))), 0, 100);
            $includeSold = true;
        }
        $idsSql = $ids ? ' AND id IN (' . implode(',', $ids) . ')' : '';

        // ==================== PAGINATION ====================
        // Paramètres de pagination pour le chargement progressif
        $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 9999; // Par défaut : tout charger
        $offset = isset($_GET['offset']) ? (int)$_GET['offset'] : 0;
        
        // Validation et sécurisation
        $limit = max(1, min($limit, 200)); // Entre 1 et 200 œuvres max par requête
        $offset = max(0, $offset); // Minimum 0
        // ====================================================

        // Colonnes strictement nécessaires — pas de SELECT * pour éviter les données lourdes inutiles
        $cols = "id, title, price, category, technique, technique_custom,
                 width, height, depth, dimensions, description,
                 artist_id, artist_name, artist_country, city, country,
                 badge, status, image_url, photos, created_at, weight_g,
                 COALESCE(is_sold, FALSE) AS is_sold";

        if ($isAdmin) {
            $sql = "SELECT $cols FROM artworks WHERE 1=1";
        } elseif ($includeSold) {
            // Page artiste ou mes artistes : montrer toutes les œuvres publiées (vendues incluses)
            $sql = "SELECT $cols FROM artworks WHERE status = 'publiée'";
        } else {
            // Galerie publique : uniquement les œuvres disponibles
            $sql = "SELECT $cols FROM artworks WHERE status = 'publiée' AND (is_sold IS NULL OR is_sold = FALSE)";
        }

        $sql .= $idsSql;
        $params = [];
        
        // 🔐 Filtrer par artist_id si fourni
        if (isset($_GET['artist_id']) && !empty($_GET['artist_id'])) {
            $artistId = $_GET['artist_id']; // Peut être un ID interne, Google ID, ou email

            // ⭐ FIX : Google ID = chaîne numérique > 10 chiffres (ex: 115436233287965666535)
            // intval() déborde sur ces valeurs → comparer en TEXT
            if (is_numeric($artistId)) {
                // Comparer en TEXT pour éviter l'overflow int sur les Google IDs
                $sql .= " AND artist_id::text = :artist_id";
                $params[':artist_id'] = $artistId;
            } else {
                // C'est un email ou nom d'artiste (fallback)
                $sql .= " AND (artist_name = :artist_name OR artist_email = :artist_email)";
                $params[':artist_name'] = $artistId;
                $params[':artist_email'] = $artistId;
            }
        }
        
        $sql .= " ORDER BY id DESC LIMIT :limit OFFSET :offset";
        
        $stmt = $db->prepare($sql);
        
        // Lier les paramètres de pagination
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        
        // Lier les autres paramètres si présents
        foreach ($params as $key => $value) {
            $stmt->bindValue($key, $value);
        }
        
        $stmt->execute();
        $oeuvres = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        // Formater chaque œuvre
        $formatted = array_map(function ($o) use ($full) { return formatArtwork($o, $full); }, $oeuvres);
        
        // Compter le nombre total d'œuvres (pour savoir s'il reste des données)
        // Reconstruire la requête COUNT avec les mêmes conditions
        if ($isAdmin) {
            $countSql = "SELECT COUNT(*) as total FROM artworks WHERE 1=1";
        } elseif ($includeSold) {
            $countSql = "SELECT COUNT(*) as total FROM artworks WHERE status = 'publiée'";
        } else {
            $countSql = "SELECT COUNT(*) as total FROM artworks WHERE status = 'publiée' AND (is_sold IS NULL OR is_sold = FALSE)";
        }
        
        $countSql .= $idsSql;

        // Ajouter le même filtre artist_id si présent
        if (isset($_GET['artist_id']) && !empty($_GET['artist_id'])) {
            $artistId = $_GET['artist_id'];
            if (is_numeric($artistId)) {
                $countSql .= " AND artist_id::text = :artist_id";
            } else {
                $countSql .= " AND (artist_name = :artist_name OR artist_email = :artist_email)";
            }
        }
        
        $countStmt = $db->prepare($countSql);
        foreach ($params as $key => $value) {
            $countStmt->bindValue($key, $value);
        }
        $countStmt->execute();
        $totalCount = $countStmt->fetch(PDO::FETCH_ASSOC)['total'];
        
        // Ajouter info de filtrage à la réponse
        $response = [
            'success' => true,
            'data' => $formatted,
            'count' => count($formatted),
            'pagination' => [
                'limit' => $limit,
                'offset' => $offset,
                'total' => (int)$totalCount,
                'hasMore' => ($offset + count($formatted)) < $totalCount,
                'nextOffset' => ($offset + count($formatted)) < $totalCount ? $offset + count($formatted) : null
            ]
        ];
        
        // 🔍 Debug: Ajouter info si filtrage appliqué
        if (isset($_GET['artist_id']) && !empty($_GET['artist_id'])) {
            $response['filtered_by'] = 'artist_id: ' . $_GET['artist_id'];
        }
        if ($ids) {
            $response['artworks'] = $formatted;   // alias attendu par la vérification du panier
        }
        if ($isAdmin) {
            $response['mode'] = 'admin (tous statuts)';
        }
        
        echo json_encode($response, JSON_UNESCAPED_UNICODE);
    }

} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'message' => "Erreur : " . arkylSafeError($e)
    ], JSON_UNESCAPED_UNICODE);
}

// Fonction de formatage des œuvres
function formatArtwork($oeuvre, $full = true) {
    // Gérer les dimensions
    $dimensions = null;
    if (!empty($oeuvre['width']) || !empty($oeuvre['height']) || !empty($oeuvre['depth'])) {
        $dimensions = json_encode([
            'width' => !empty($oeuvre['width']) ? floatval($oeuvre['width']) : null,
            'height' => !empty($oeuvre['height']) ? floatval($oeuvre['height']) : null,
            'depth' => !empty($oeuvre['depth']) ? floatval($oeuvre['depth']) : null
        ], JSON_UNESCAPED_UNICODE);
    } elseif (!empty($oeuvre['dimensions'])) {
        // Si dimensions existe déjà comme JSON string
        $dimensions = $oeuvre['dimensions'];
    }
    
    // Gérer les photos — retourner TOUTES les photos pour le carrousel front
    $allPhotos = [];
    if (!empty($oeuvre['photos'])) {
        $decoded = json_decode($oeuvre['photos'], true);
        if (is_array($decoded) && !empty($decoded)) {
            $allPhotos = $decoded;
        } else {
            $allPhotos = [$oeuvre['photos']]; // Fallback URL brute
        }
    }
    // Ajouter image_url en tête si absente du tableau
    if (!empty($oeuvre['image_url']) && !in_array($oeuvre['image_url'], $allPhotos)) {
        array_unshift($allPhotos, $oeuvre['image_url']);
    }
    // Nettoyer les entrées vides
    $allPhotos = array_values(array_filter($allPhotos));
    $photosCount = count($allPhotos);
    if (!$full) {
        // Mode liste : on garde la couverture et les photos « adresse » (courtes), mais pas les
        // autres photos base64 (chacune pèse des centaines de Ko).
        $light = [];
        foreach ($allPhotos as $i => $ph) {
            if ($i === 0 || !is_string($ph) || strncmp($ph, 'data:', 5) !== 0) {
                $light[] = $ph;
            }
        }
        $allPhotos = $light;
    }
    $firstPhoto = $allPhotos[0] ?? null;
    
    // Construire l'objet formaté
    return [
        'id' => intval($oeuvre['id'] ?? 0),
        'title' => $oeuvre['title'] ?? 'Sans titre',
        'price' => !empty($oeuvre['price']) ? floatval($oeuvre['price']) : 0,
        'category' => $oeuvre['category'] ?? null,
        'technique' => $oeuvre['technique'] ?? null,
        'techniqueCustom' => $oeuvre['technique_custom'] ?? null,
        'dimensions' => $dimensions,
        'description' => $oeuvre['description'] ?? null,
        // ⭐ FIX : artist_id retourné en String brut (pas intval → overflow sur Google IDs)
        'artist_id' => !empty($oeuvre['artist_id']) ? (string) $oeuvre['artist_id'] : null,
        'artist' => $oeuvre['artist_name'] ?? null,
        'artist_name' => $oeuvre['artist_name'] ?? null,
        'artist_country' => $oeuvre['artist_country'] ?? null,
        'city'           => $oeuvre['city']           ?? null,
        'country'        => $oeuvre['country']        ?? $oeuvre['artist_country'] ?? null,
        'badge' => $oeuvre['badge'] ?? 'Disponible',
        'status' => $oeuvre['status'] ?? 'active',
        'image' => $firstPhoto,
        'image_url' => $firstPhoto,
        'photos' => $allPhotos,  // ✅ FIX : tableau complet pour le carrousel (allégé en mode liste)
        'photos_count' => $photosCount,
        'created_at' => $oeuvre['created_at'] ?? null,
        'weight_g'   => isset($oeuvre['weight_g']) ? intval($oeuvre['weight_g']) : 0,
        // ✅ FIX : retourner is_sold pour que le front puisse filtrer la galerie correctement
        'is_sold'    => !empty($oeuvre['is_sold']) && $oeuvre['is_sold'] !== 'f' && $oeuvre['is_sold'] !== '0',
    ];
}
?>
