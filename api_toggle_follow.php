<?php
// ===================================================================
// api_toggle_follow.php — suivre / ne plus suivre un artiste, et compter ses abonnés
//
//   GET  ?action=status&artist_name=…  (ou artist_id=…) → { followers, following }   (following : si connecté)
//   GET  ?action=mine                                    → artistes suivis par le compte connecté
//   POST { action: 'follow' | 'unfollow' | 'toggle', artist_name | artist_id }      (compte connecté)
//
// Avant, le bouton « Suivre » n'enregistrait l'abonnement que dans le téléphone de la personne :
// l'artiste ne le savait pas, et personne n'était prévenu de ses nouvelles publications.
// ===================================================================
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/notify_helpers.php';

header('Cache-Control: no-store');

/** Artiste par identifiant ou par nom (insensible à la casse). */
function arkylFollowFindArtist(PDO $db, string $id, string $name): ?array {
    if ($id !== '') {
        $st = $db->prepare("SELECT id, COALESCE(NULLIF(artist_name, ''), name) AS name FROM artists WHERE id::text = :id LIMIT 1");
        $st->execute([':id' => $id]);
    } elseif ($name !== '') {
        $st = $db->prepare("SELECT id, COALESCE(NULLIF(artist_name, ''), name) AS name FROM artists
                            WHERE LOWER(TRIM(artist_name)) = LOWER(TRIM(:n)) OR LOWER(TRIM(name)) = LOWER(TRIM(:n)) LIMIT 1");
        $st->execute([':n' => $name]);
    } else {
        return null;
    }
    $a = $st->fetch(PDO::FETCH_ASSOC);
    return $a ? ['id' => (string) $a['id'], 'name' => (string) $a['name']] : null;
}

function arkylFollowersCount(PDO $db, string $artistId): int {
    $st = $db->prepare('SELECT COUNT(*) FROM followers WHERE artist_id = :a');
    $st->execute([':a' => $artistId]);
    return (int) $st->fetchColumn();
}

/** Tous les identifiants du compte connecté (un abonnement peut avoir été pris sous l'un d'eux). */
function arkylFollowIds(array $auth): array {
    $ids = array_map('strval', $auth['ids'] ?? []);
    $ids[] = (string) ($auth['sub'] ?? '');
    return array_values(array_unique(array_filter($ids, fn($x) => $x !== '')));
}

function arkylFollowIsFollowing(PDO $db, string $artistId, array $ids): bool {
    if (!$ids) {
        return false;
    }
    $in = implode(',', array_fill(0, count($ids), '?'));
    $st = $db->prepare("SELECT 1 FROM followers WHERE artist_id = ? AND user_id IN ($in) LIMIT 1");
    $st->execute(array_merge([$artistId], $ids));
    return (bool) $st->fetchColumn();
}

try {
    $db = getDatabase();
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if ($method === 'GET') {
        $action = $_GET['action'] ?? 'status';

        if ($action === 'mine') {
            $ids = arkylFollowIds(arkylRequireAuth());
            $in = implode(',', array_fill(0, count($ids), '?'));
            $st = $db->prepare("
                SELECT DISTINCT ON (f.artist_id) f.artist_id, COALESCE(NULLIF(a.artist_name, ''), a.name) AS name,
                       a.specialty, a.avatar_style, f.created_at,
                       CASE WHEN a.avatar LIKE 'http%' THEN a.avatar ELSE NULL END AS avatar_url
                FROM followers f JOIN artists a ON a.id::text = f.artist_id
                WHERE f.user_id IN ($in)
                ORDER BY f.artist_id, f.created_at
            ");
            $st->execute($ids);
            echo json_encode(['success' => true, 'artists' => $st->fetchAll(PDO::FETCH_ASSOC)], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // status : nombre d'abonnés (public) + « je le suis » (si connecté)
        $artist = arkylFollowFindArtist($db, trim((string) ($_GET['artist_id'] ?? '')), trim((string) ($_GET['artist_name'] ?? '')));
        if (!$artist) {
            echo json_encode(['success' => false, 'error' => 'Artiste introuvable', 'followers' => 0, 'following' => false]);
            exit;
        }
        $auth = arkylAuth();
        echo json_encode([
            'success'   => true,
            'artist_id' => $artist['id'],
            'followers' => arkylFollowersCount($db, $artist['id']),
            'following' => $auth ? arkylFollowIsFollowing($db, $artist['id'], arkylFollowIds($auth)) : false,
        ]);
        exit;
    }

    // ── POST : suivre / ne plus suivre ─────────────────────────────────
    $auth   = arkylRequireAuth();
    $data   = arkylJsonBody();
    $action = $data['action'] ?? 'toggle';
    $artist = arkylFollowFindArtist($db, trim((string) ($data['artist_id'] ?? '')), trim((string) ($data['artist_name'] ?? '')));
    if (!$artist) {
        arkylJsonError(404, 'Artiste introuvable.');
    }
    $ids = arkylFollowIds($auth);
    if (in_array($artist['id'], $ids, true)) {
        arkylJsonError(400, 'Vous ne pouvez pas vous suivre vous-même.');
    }
    $userId    = (string) $auth['sub'];
    $following = arkylFollowIsFollowing($db, $artist['id'], $ids);
    if ($action === 'toggle') {
        $action = $following ? 'unfollow' : 'follow';
    }

    if ($action === 'unfollow') {
        $in = implode(',', array_fill(0, count($ids), '?'));
        $db->prepare("DELETE FROM followers WHERE artist_id = ? AND user_id IN ($in)")->execute(array_merge([$artist['id']], $ids));
        $following = false;
    } elseif ($action === 'follow') {
        $ins = $db->prepare('INSERT INTO followers (user_id, artist_id) VALUES (:u, :a) ON CONFLICT DO NOTHING');
        $ins->execute([':u' => $userId, ':a' => $artist['id']]);
        $nouveau = $ins->rowCount() > 0 && !$following;
        $following = true;
        if ($nouveau) {
            // L'artiste est prévenu (appli + téléphone) de son nouvel abonné
            $count = arkylFollowersCount($db, $artist['id']);
            $who = trim((string) ($auth['name'] ?? '')) ?: 'Quelqu\'un';
            $title = '👤 Nouvel abonné';
            $msg = $who . ' vous suit maintenant. Vous avez ' . $count . ' abonné' . ($count > 1 ? 's' : '') . '.';
            try {
                ensureNotificationsTable($db);
                $db->prepare("INSERT INTO artist_notifications (artist_id, artist_name, type, title, message)
                              VALUES (:a, :n, 'new_follower', :t, :m)")
                   ->execute([':a' => $artist['id'], ':n' => $artist['name'], ':t' => $title, ':m' => $msg]);
            } catch (Throwable $e) {
                error_log('ARKYL nouvel abonné : ' . $e->getMessage());
            }
            arkylPushToKeys($db, [$artist['id']], $title, $msg, '/', 'follower-' . $artist['id']);
        }
    } else {
        arkylJsonError(400, 'Action inconnue.');
    }

    echo json_encode([
        'success'   => true,
        'action'    => $following ? 'followed' : 'unfollowed',
        'following' => $following,
        'followers' => arkylFollowersCount($db, $artist['id']),
        'artist'    => $artist,
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    arkylJsonError(500, arkylSafeError($e));
}
