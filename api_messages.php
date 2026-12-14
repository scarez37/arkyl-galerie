<?php
// ===================================================================
// api_messages.php — messages de l'équipe ARKYL (seul l'administrateur peut en envoyer)
//
// Pour tout le monde :
//   GET  ?action=inbox                     → messages reçus (cloche) : messages ARKYL + avis du compte
//   POST { action: 'mark_read', message_ids: [], account_ids: [] }  (connecté)
//   POST { action: 'mark_read', all: true }                         (connecté)
//
// Administrateur uniquement :
//   GET  ?action=people&q=…                → personnes à qui écrire (comptes connus) + nombre d'appareils
//   GET  ?action=sent                      → messages déjà envoyés (avec nombre de lectures)
//   POST { action: 'send', title, body, audience, people: [{keys:[], name, email}], link, push }
//        audience : all (tout le monde, visiteurs compris) | clients | artists | selected
//   POST { action: 'delete', id }          → retire un message de toutes les cloches
// ===================================================================
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/push_helper.php';

header('Cache-Control: no-store');

const ARKYL_MSG_AUDIENCES = ['all', 'clients', 'artists', 'selected'];
/** Bouton facultatif sous le message : pages internes uniquement (pas de lien vers d'autres sites). */
const ARKYL_MSG_LINKS = ['galerie' => '/', 'bolia' => '/?ouvrir=bolia', 'commandes' => '/?ouvrir=commandes', 'artistes' => '/?ouvrir=artistes'];
/** Durée pendant laquelle un message reste dans la cloche. */
const ARKYL_MSG_DAYS = 60;

function arkylMessagesEnsureTables(PDO $db): void {
    if (arkylOnceDone('messages_tables')) {
        return;
    }
    $db->exec("
        CREATE TABLE IF NOT EXISTS admin_messages (
            id               SERIAL PRIMARY KEY,
            title            VARCHAR(160) NOT NULL,
            body             TEXT NOT NULL,
            audience         VARCHAR(20) NOT NULL DEFAULT 'all',
            link             VARCHAR(30),
            recipients       TEXT,
            recipients_count INTEGER DEFAULT 0,
            push_sent        INTEGER DEFAULT 0,
            created_by       VARCHAR(255),
            created_at       TIMESTAMPTZ DEFAULT NOW()
        )
    ");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_admin_messages_created ON admin_messages (created_at DESC)");
    $db->exec("
        CREATE TABLE IF NOT EXISTS admin_message_recipients (
            message_id INTEGER NOT NULL REFERENCES admin_messages(id) ON DELETE CASCADE,
            user_key   VARCHAR(255) NOT NULL,
            PRIMARY KEY (message_id, user_key)
        )
    ");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_admin_msg_recipients_key ON admin_message_recipients (user_key)");
    $db->exec("
        CREATE TABLE IF NOT EXISTS admin_message_reads (
            message_id INTEGER NOT NULL REFERENCES admin_messages(id) ON DELETE CASCADE,
            user_key   VARCHAR(255) NOT NULL,
            read_at    TIMESTAMPTZ DEFAULT NOW(),
            PRIMARY KEY (message_id, user_key)
        )
    ");
    // Annuaire : chaque personne qui ouvre l'application connectée (pour pouvoir lui écrire)
    $db->exec("
        CREATE TABLE IF NOT EXISTS arkyl_members (
            user_key   VARCHAR(255) PRIMARY KEY,
            keys       TEXT,
            name       VARCHAR(255),
            email      VARCHAR(255),
            role       VARCHAR(20),
            first_seen TIMESTAMPTZ DEFAULT NOW(),
            last_seen  TIMESTAMPTZ DEFAULT NOW()
        )
    ");
    arkylOnceMark('messages_tables');
}

/** Tous les identifiants de la personne connectée (Google, compte artiste…). */
function arkylMessagesKeys(array $auth): array {
    $keys = array_map('strval', $auth['ids'] ?? []);
    $keys[] = (string) ($auth['sub'] ?? '');
    if (!empty($auth['aid'])) {
        $keys[] = (string) $auth['aid'];
    }
    return array_values(array_unique(array_filter($keys, fn($k) => $k !== '')));
}

/** Rôle de la personne connectée pour le choix des destinataires. */
function arkylMessagesRole(array $auth): string {
    if (!empty($auth['adm'])) {
        return 'admin';
    }
    return (!empty($auth['aid']) || ($auth['role'] ?? '') === 'artist') ? 'artist' : 'client';
}

/** Note la personne dans l'annuaire (au plus une écriture toutes les 10 minutes). */
function arkylMessagesTouchMember(PDO $db, array $auth): void {
    $sub = (string) ($auth['sub'] ?? '');
    if ($sub === '') {
        return;
    }
    try {
        $db->prepare("
            INSERT INTO arkyl_members (user_key, keys, name, email, role)
            VALUES (:k, :ks, :n, :e, :r)
            ON CONFLICT (user_key) DO UPDATE SET keys = EXCLUDED.keys, name = EXCLUDED.name, email = EXCLUDED.email,
                role = EXCLUDED.role, last_seen = NOW()
            WHERE arkyl_members.last_seen < NOW() - INTERVAL '10 minutes'
               OR arkyl_members.keys IS DISTINCT FROM EXCLUDED.keys
               OR arkyl_members.role IS DISTINCT FROM EXCLUDED.role
               OR arkyl_members.name IS DISTINCT FROM EXCLUDED.name
        ")->execute([
            ':k' => $sub, ':ks' => json_encode(arkylMessagesKeys($auth)),
            ':n' => mb_substr((string) ($auth['name'] ?? ''), 0, 255),
            ':e' => mb_substr(mb_strtolower((string) ($auth['email'] ?? '')), 0, 255),
            ':r' => arkylMessagesRole($auth),
        ]);
    } catch (Throwable $e) {
        error_log('ARKYL annuaire : ' . $e->getMessage());
    }
}

/**
 * Annuaire des personnes à qui l'administrateur peut écrire : personnes déjà connectées à l'appli,
 * artistes inscrits et acheteurs. Une même personne (même e-mail) est regroupée avec tous ses identifiants.
 */
function arkylMessagesPeople(PDO $db): array {
    $rows = [];
    $rows = array_merge($rows, $db->query("SELECT user_key, keys, name, email, role, last_seen FROM arkyl_members ORDER BY last_seen DESC LIMIT 2000")->fetchAll(PDO::FETCH_ASSOC));
    try {
        foreach ($db->query("SELECT id, google_id, COALESCE(NULLIF(artist_name, ''), name) AS name, email, role, created_at FROM artists LIMIT 2000")->fetchAll(PDO::FETCH_ASSOC) as $a) {
            $rows[] = ['user_key' => (string) $a['id'], 'keys' => json_encode(array_values(array_filter([(string) $a['id'], (string) ($a['google_id'] ?? '')]))),
                       'name' => $a['name'], 'email' => $a['email'], 'role' => ($a['role'] ?? '') === 'admin' ? 'admin' : 'artist', 'last_seen' => $a['created_at']];
        }
    } catch (Throwable $e) { /* table absente */ }
    try {
        foreach ($db->query("SELECT user_id, MAX(user_name) AS name, MAX(user_email) AS email, MAX(created_at) AS last_seen
                             FROM orders WHERE COALESCE(user_id, '') <> '' AND user_id !~ '^(user|guest)_' GROUP BY user_id LIMIT 2000")->fetchAll(PDO::FETCH_ASSOC) as $o) {
            $rows[] = ['user_key' => (string) $o['user_id'], 'keys' => json_encode([(string) $o['user_id']]), 'name' => $o['name'],
                       'email' => $o['email'], 'role' => 'client', 'last_seen' => $o['last_seen']];
        }
    } catch (Throwable $e) { /* table absente */ }

    $rank = ['client' => 0, 'artist' => 1, 'admin' => 2];
    $people = [];
    foreach ($rows as $r) {
        $email = mb_strtolower(trim((string) ($r['email'] ?? '')));
        $id = $email !== '' ? 'e:' . $email : 'k:' . $r['user_key'];
        $keys = json_decode((string) ($r['keys'] ?? '[]'), true) ?: [];
        $keys[] = (string) $r['user_key'];
        if (!isset($people[$id])) {
            $people[$id] = ['id' => $id, 'name' => '', 'email' => $email, 'role' => 'client', 'keys' => [], 'last_seen' => null];
        }
        $p = &$people[$id];
        if ($p['name'] === '' && trim((string) ($r['name'] ?? '')) !== '') {
            $p['name'] = trim((string) $r['name']);
        }
        if (($rank[$r['role']] ?? 0) > ($rank[$p['role']] ?? 0)) {
            $p['role'] = $r['role'];
        }
        $p['keys'] = array_values(array_unique(array_merge($p['keys'], array_map('strval', array_filter($keys)))));
        if ($r['last_seen'] && (!$p['last_seen'] || $r['last_seen'] > $p['last_seen'])) {
            $p['last_seen'] = $r['last_seen'];
        }
        unset($p);
    }
    $list = array_values($people);
    foreach ($list as &$p) {
        if ($p['name'] === '') {
            $p['name'] = $p['email'] !== '' ? explode('@', $p['email'])[0] : 'Sans nom';
        }
    }
    unset($p);
    usort($list, fn($a, $b) => strcasecmp($a['name'], $b['name']));
    return $list;
}

/**
 * Condition SQL « messages adressés à cette personne et encore affichés » (alias m).
 * Le SQL est écrit ici selon le rôle ; les identifiants de la personne passent en paramètre.
 */
function arkylMessagesVisibleSql(string $role, array $keys, array &$params): string {
    $who = ["m.audience = 'all'"];
    if ($role === 'client') {
        $who[] = "m.audience = 'clients'";
    }
    if ($role === 'artist') {
        $who[] = "m.audience = 'artists'";
    }
    if ($keys) {
        $who[] = "(m.audience = 'selected' AND EXISTS (SELECT 1 FROM admin_message_recipients x
                   WHERE x.message_id = m.id AND x.user_key = ANY(CAST(:vkeys AS text[]))))";
        $params[':vkeys'] = arkylPgTextArray($keys);
    }
    return "m.created_at > NOW() - INTERVAL '" . ARKYL_MSG_DAYS . " days' AND (" . implode(' OR ', $who) . ')';
}

/** Condition SQL (sans donnée de l'utilisateur) sur les appareils abonnés pour un public donné. */
function arkylMessagesPushWhere(string $audience): string {
    $artistKeys = "(SELECT COALESCE(array_agg(id::text) || array_agg(google_id::text) FILTER (WHERE google_id IS NOT NULL), '{}') FROM artists)";
    switch ($audience) {
        case 'artists':
            return "user_keys && $artistKeys";
        case 'clients':
            return "NOT (user_keys && $artistKeys) AND NOT ('admin' = ANY(user_keys))";
        default:
            return 'TRUE';
    }
}

/** Texte court en évitant les caractères de contrôle. */
function arkylMessagesClean(string $s, int $max): string {
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $s) ?? '';
    return mb_substr(trim($s), 0, $max);
}

try {
    $db = getDatabase();
    arkylMessagesEnsureTables($db);
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    // ─────────────────────────── Lecture ───────────────────────────
    if ($method === 'GET') {
        $action = $_GET['action'] ?? 'inbox';

        if ($action === 'inbox') {
            $auth = arkylAuth();
            $keys = $auth ? arkylMessagesKeys($auth) : [];
            $role = $auth ? arkylMessagesRole($auth) : 'visitor';
            if ($auth) {
                arkylMessagesTouchMember($db, $auth);
            }
            $params = [];
            $visible = arkylMessagesVisibleSql($role, $keys, $params);
            $readSql = $keys
                ? "EXISTS (SELECT 1 FROM admin_message_reads r WHERE r.message_id = m.id AND r.user_key = ANY(CAST(:keys2 AS text[])))"
                : 'FALSE';
            if ($keys) {
                $params[':keys2'] = arkylPgTextArray($keys);
            }
            $st = $db->prepare("
                SELECT m.id, m.title, m.body, m.link, m.audience, m.created_at, $readSql AS is_read
                FROM admin_messages m
                WHERE $visible
                ORDER BY m.created_at DESC, m.id DESC
                LIMIT 30
            ");
            $st->execute($params);
            $messages = array_map(function ($m) {
                $m['id'] = (int) $m['id'];
                $m['is_read'] = (bool) $m['is_read'];
                $m['link_url'] = ARKYL_MSG_LINKS[$m['link'] ?? ''] ?? null;
                return $m;
            }, $st->fetchAll(PDO::FETCH_ASSOC));

            // Avis du compte (commandes, artistes suivis) : écrits automatiquement par le site
            $account = [];
            if ($keys) {
                try {
                    $st = $db->prepare("
                        SELECT id, type, title, message, order_number, is_read, created_at
                        FROM client_notifications WHERE user_id::text = ANY(CAST(:k AS text[]))
                        ORDER BY created_at DESC LIMIT 20
                    ");
                    $st->execute([':k' => arkylPgTextArray($keys)]);
                    $account = array_map(function ($n) {
                        $n['id'] = (int) $n['id'];
                        $n['is_read'] = (bool) $n['is_read'];
                        return $n;
                    }, $st->fetchAll(PDO::FETCH_ASSOC));
                } catch (Throwable $e) { /* table pas encore créée */ }
            }
            echo json_encode(['success' => true, 'messages' => $messages, 'account' => $account,
                              'unread' => count(array_filter($messages, fn($m) => !$m['is_read'])) + count(array_filter($account, fn($n) => !$n['is_read']))],
                             JSON_UNESCAPED_UNICODE);
            exit;
        }

        arkylRequireAdmin();

        if ($action === 'people') {
            $all = arkylMessagesPeople($db);
            $people = $all;
            $q = mb_strtolower(trim((string) ($_GET['q'] ?? '')));
            if ($q !== '') {
                $people = array_values(array_filter($people, fn($p) => str_contains(mb_strtolower($p['name']), $q) || str_contains($p['email'], $q)));
            }
            $devices = ['all' => 0, 'clients' => 0, 'artists' => 0];
            try {
                arkylPushEnsureTables($db);
                foreach (array_keys($devices) as $aud) {
                    $devices[$aud] = (int) $db->query('SELECT COUNT(*) FROM push_subscriptions WHERE ' . arkylMessagesPushWhere($aud))->fetchColumn();
                }
            } catch (Throwable $e) {
                error_log('ARKYL messages (appareils) : ' . $e->getMessage());
            }
            echo json_encode([
                'success' => true,
                'people'  => array_slice($people, 0, 300),
                'counts'  => [
                    'people'  => count($all),
                    'clients' => count(array_filter($all, fn($p) => $p['role'] === 'client')),
                    'artists' => count(array_filter($all, fn($p) => $p['role'] === 'artist')),
                ],
                'devices' => $devices,
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if ($action === 'sent') {
            $rows = $db->query("
                SELECT m.id, m.title, m.body, m.audience, m.link, m.recipients, m.recipients_count, m.push_sent, m.created_at,
                       (SELECT COUNT(*) FROM admin_message_reads r WHERE r.message_id = m.id) AS reads
                FROM admin_messages m ORDER BY m.created_at DESC, m.id DESC LIMIT 50
            ")->fetchAll(PDO::FETCH_ASSOC);
            foreach ($rows as &$r) {
                $r['id'] = (int) $r['id'];
                $r['reads'] = (int) $r['reads'];
                $r['push_sent'] = (int) $r['push_sent'];
                $r['recipients_count'] = (int) $r['recipients_count'];
                $r['recipients'] = json_decode((string) ($r['recipients'] ?? ''), true) ?: [];
                $r['in_bell'] = strtotime((string) $r['created_at']) > time() - ARKYL_MSG_DAYS * 86400;
            }
            unset($r);
            echo json_encode(['success' => true, 'messages' => $rows, 'days' => ARKYL_MSG_DAYS], JSON_UNESCAPED_UNICODE);
            exit;
        }

        arkylJsonError(400, 'Action inconnue.');
    }

    if ($method !== 'POST') {
        arkylJsonError(405, 'Méthode non autorisée.');
    }
    $body   = arkylJsonBody();
    $action = $body['action'] ?? '';

    // ─────────────────────────── Lu / non lu ───────────────────────────
    if ($action === 'mark_read') {
        $auth = arkylRequireAuth();
        $keys = arkylMessagesKeys($auth);
        $me = (string) ($auth['sub'] ?? ($keys[0] ?? ''));
        if (!empty($body['all'])) {
            // Tous les messages adressés à cette personne et encore affichés
            $params = [':me' => $me];
            $visible = arkylMessagesVisibleSql(arkylMessagesRole($auth), $keys, $params);
            $db->prepare("
                INSERT INTO admin_message_reads (message_id, user_key)
                SELECT m.id, :me FROM admin_messages m WHERE $visible
                ON CONFLICT DO NOTHING
            ")->execute($params);
            try {
                $db->prepare("UPDATE client_notifications SET is_read = TRUE WHERE user_id::text = ANY(CAST(:k AS text[])) AND is_read = FALSE")
                   ->execute([':k' => arkylPgTextArray($keys)]);
            } catch (Throwable $e) { /* table absente */ }
        } else {
            $ids = array_values(array_filter(array_map('intval', (array) ($body['message_ids'] ?? [])), fn($i) => $i > 0));
            $acc = array_values(array_filter(array_map('intval', (array) ($body['account_ids'] ?? [])), fn($i) => $i > 0));
            if ($ids) {
                $db->prepare("
                    INSERT INTO admin_message_reads (message_id, user_key)
                    SELECT id, :me FROM admin_messages WHERE id = ANY(CAST(:ids AS int[]))
                    ON CONFLICT DO NOTHING
                ")->execute([':me' => $me, ':ids' => '{' . implode(',', array_slice($ids, 0, 100)) . '}']);
            }
            if ($acc) {
                try {
                    $db->prepare("UPDATE client_notifications SET is_read = TRUE
                                  WHERE id = ANY(CAST(:ids AS int[])) AND user_id::text = ANY(CAST(:k AS text[]))")
                       ->execute([':ids' => '{' . implode(',', array_slice($acc, 0, 100)) . '}', ':k' => arkylPgTextArray($keys)]);
                } catch (Throwable $e) { /* table absente */ }
            }
        }
        echo json_encode(['success' => true]);
        exit;
    }

    // ─────────────────────────── Administrateur ───────────────────────────
    $auth = arkylRequireAdmin();

    if ($action === 'send') {
        $title    = arkylMessagesClean((string) ($body['title'] ?? ''), 120);
        $text     = arkylMessagesClean((string) ($body['body'] ?? ''), 2000);
        $audience = (string) ($body['audience'] ?? 'all');
        $link     = (string) ($body['link'] ?? '');
        $push     = !array_key_exists('push', $body) || !empty($body['push']);
        if ($title === '' || $text === '') {
            arkylJsonError(400, 'Écrivez un titre et un message.');
        }
        if (!in_array($audience, ARKYL_MSG_AUDIENCES, true)) {
            arkylJsonError(400, 'Destinataires inconnus.');
        }
        if ($link !== '' && !isset(ARKYL_MSG_LINKS[$link])) {
            arkylJsonError(400, 'Bouton de lien inconnu.');
        }

        // Personnes choisies : leurs identifiants + nom (pour l'historique)
        $keys = [];
        $names = [];
        if ($audience === 'selected') {
            foreach (array_slice((array) ($body['people'] ?? []), 0, 500) as $p) {
                if (!is_array($p)) {
                    continue;
                }
                $pk = array_values(array_filter(array_map(fn($k) => mb_substr(trim((string) $k), 0, 255), (array) ($p['keys'] ?? [])), fn($k) => $k !== ''));
                if (!$pk) {
                    continue;
                }
                $keys = array_merge($keys, array_slice($pk, 0, 10));
                $names[] = arkylMessagesClean((string) ($p['name'] ?? ($p['email'] ?? '')), 80) ?: 'Sans nom';
            }
            $keys = array_values(array_unique($keys));
            if (!$keys) {
                arkylJsonError(400, 'Choisissez au moins une personne.');
            }
        }

        $db->beginTransaction();
        $st = $db->prepare("
            INSERT INTO admin_messages (title, body, audience, link, recipients, recipients_count, created_by)
            VALUES (:t, :b, :a, :l, :r, :c, :by) RETURNING id, created_at
        ");
        $st->execute([':t' => $title, ':b' => $text, ':a' => $audience, ':l' => $link !== '' ? $link : null,
                      ':r' => $names ? json_encode($names, JSON_UNESCAPED_UNICODE) : null, ':c' => count($names),
                      ':by' => (string) ($auth['email'] ?? $auth['sub'] ?? '')]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        $id = (int) $row['id'];
        if ($keys) {
            $ins = $db->prepare('INSERT INTO admin_message_recipients (message_id, user_key) VALUES (:m, :k) ON CONFLICT DO NOTHING');
            foreach ($keys as $k) {
                $ins->execute([':m' => $id, ':k' => $k]);
            }
        }
        $db->commit();

        // Notification sur les téléphones : le toucher ouvre directement ce message dans l'appli
        $sent = 0;
        if ($push) {
            $url = '/?ouvrir=message&id=' . $id;
            $tag = 'arkyl-message-' . $id;
            $sent = $audience === 'selected'
                ? arkylPushToKeys($db, $keys, $title, $text, $url, $tag)
                : arkylPushWhere($db, arkylMessagesPushWhere($audience), [], $title, $text, $url, $tag);
            $db->prepare('UPDATE admin_messages SET push_sent = :n WHERE id = :id')->execute([':n' => $sent, ':id' => $id]);
        }
        echo json_encode(['success' => true, 'id' => $id, 'push_sent' => $sent, 'recipients_count' => count($names)], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'delete') {
        $id = (int) ($body['id'] ?? 0);
        $st = $db->prepare('DELETE FROM admin_messages WHERE id = :id');
        $st->execute([':id' => $id]);
        echo json_encode(['success' => $st->rowCount() > 0, 'error' => $st->rowCount() > 0 ? null : 'Message introuvable.']);
        exit;
    }

    arkylJsonError(400, 'Action inconnue.');
} catch (Throwable $e) {
    if ($db ?? null) {
        try { if ($db->inTransaction()) { $db->rollBack(); } } catch (Throwable $e2) { /* ignoré */ }
    }
    arkylJsonError(500, arkylSafeError($e));
}
