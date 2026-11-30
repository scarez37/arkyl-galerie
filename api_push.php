<?php
// ===================================================================
// api_push.php — abonnement d'un appareil aux notifications (téléphone / ordinateur)
//
//   GET  ?action=public_key            → clé publique VAPID (nécessaire au navigateur)
//   POST ?action=subscribe   (connecté) → enregistre / rattache cet appareil à la personne connectée
//   POST ?action=unsubscribe (connecté) → détache cet appareil (déconnexion, désactivation)
//   POST ?action=test        (connecté) → envoie une notification d'essai à ses propres appareils
// ===================================================================

require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/push_helper.php';

header('Cache-Control: no-store');

try {
    $db = getDatabase();
    arkylPushEnsureTables($db);
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $body   = json_decode(file_get_contents('php://input'), true) ?: [];
    $action = $_GET['action'] ?? ($body['action'] ?? '');

    if ($method === 'GET' && $action === 'public_key') {
        echo json_encode(['success' => true, 'key' => arkylVapidKeys($db)['public']]);
        exit;
    }

    if ($method !== 'POST') {
        arkylJsonError(405, 'Méthode non autorisée.');
    }
    $auth = arkylRequireAuth();

    // Identifiants sous lesquels cette personne reçoit des notifications
    $keys = array_map('strval', $auth['ids'] ?? []);
    $keys[] = (string) ($auth['sub'] ?? '');
    if (!empty($auth['aid'])) {
        $keys[] = (string) $auth['aid'];
    }
    if (arkylIsAdmin($auth)) {
        $keys[] = 'admin';
    }
    $keys = array_values(array_unique(array_filter($keys, fn($k) => $k !== '')));
    $keysLit = '{' . implode(',', array_map(fn($k) => '"' . str_replace(['\\', '"'], ['\\\\', '\\"'], $k) . '"', $keys)) . '}';

    if ($action === 'subscribe') {
        $sub      = $body['subscription'] ?? [];
        $endpoint = trim((string) ($sub['endpoint'] ?? ''));
        $p256dh   = trim((string) ($sub['keys']['p256dh'] ?? ''));
        $authKey  = trim((string) ($sub['keys']['auth'] ?? ''));
        if ($endpoint === '' || $p256dh === '' || $authKey === '' || strlen($endpoint) > 2000) {
            arkylJsonError(400, 'Abonnement incomplet.');
        }
        if (!arkylPushEndpointAllowed($endpoint)) {
            arkylJsonError(400, 'Service de notification non reconnu.');
        }
        if (strlen(arkylB64uDecode($p256dh)) !== 65 || strlen(arkylB64uDecode($authKey)) < 16) {
            arkylJsonError(400, 'Clés d\'abonnement invalides.');
        }
        // Un appareil = la personne connectée dessus (si quelqu'un d'autre s'y connecte, il le reprend)
        $db->prepare("
            INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_keys, user_agent)
            VALUES (:e, :p, :a, CAST(:k AS text[]), :ua)
            ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
                user_keys = EXCLUDED.user_keys, user_agent = EXCLUDED.user_agent
        ")->execute([':e' => $endpoint, ':p' => $p256dh, ':a' => $authKey, ':k' => $keysLit,
                     ':ua' => mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 300)]);
        echo json_encode(['success' => true]);
        exit;
    }

    if ($action === 'unsubscribe') {
        $endpoint = trim((string) ($body['endpoint'] ?? ''));
        if ($endpoint !== '') {
            // Seulement si l'appareil appartient bien à la personne connectée
            $db->prepare('DELETE FROM push_subscriptions WHERE endpoint = :e AND user_keys && CAST(:k AS text[])')
               ->execute([':e' => $endpoint, ':k' => $keysLit]);
        }
        echo json_encode(['success' => true]);
        exit;
    }

    if ($action === 'test') {
        $n = arkylPushToKeys($db, $keys, '🔔 Notifications activées',
            'Vous serez prévenu(e) ici des commandes, expéditions et livraisons ARKYL.', '/', 'test');
        echo json_encode(['success' => $n > 0, 'appareils' => $n,
                          'error' => $n > 0 ? null : 'Aucun appareil n\'a reçu la notification.']);
        exit;
    }

    arkylJsonError(400, 'Action inconnue.');
} catch (Throwable $e) {
    arkylJsonError(500, arkylSafeError($e));
}
