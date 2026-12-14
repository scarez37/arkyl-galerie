<?php
// ===================================================================
// push_helper.php — notifications sur le téléphone / l'ordinateur (Web Push)
//
// Fonctionne sans bibliothèque externe, avec openssl :
//   • RFC 8291 : chiffrement du message (aes128gcm) — seul le téléphone peut le lire ;
//   • RFC 8292 : identification du site auprès du service de notification (VAPID, ES256).
//
// Clés VAPID : variables d'environnement VAPID_PUBLIC_KEY (base64url) + VAPID_PRIVATE_KEY (PEM)
// si elles sont définies ; sinon une paire est créée UNE fois et gardée en base (table app_settings).
// Les abonnements (un par appareil) sont dans push_subscriptions, rattachés aux identifiants
// de la personne connectée (user_keys) et au mot « admin » pour les administrateurs.
// ===================================================================

require_once __DIR__ . '/auth_helper.php';

/** Services de notification reconnus (l'adresse d'envoi vient du navigateur : on n'accepte qu'eux). */
const ARKYL_PUSH_HOSTS = [
    'fcm.googleapis.com', 'android.googleapis.com',             // Chrome, Edge, Android
    'updates.push.services.mozilla.com', 'push.services.mozilla.com', // Firefox
    'push.apple.com',                                          // Safari / iPhone (web.push.apple.com…)
    'notify.windows.com',                                      // Windows (wns2-…notify.windows.com)
];

function arkylPushEnsureTables(PDO $db): void {
    static $done = false;
    if ($done || arkylOnceDone('push_tables')) {
        return;
    }
    $db->exec("CREATE TABLE IF NOT EXISTS app_settings (
        key VARCHAR(100) PRIMARY KEY, value TEXT NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())");
    $db->exec("CREATE TABLE IF NOT EXISTS push_subscriptions (
        id SERIAL PRIMARY KEY,
        endpoint TEXT UNIQUE NOT NULL,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_keys TEXT[] NOT NULL DEFAULT '{}',
        user_agent TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        last_success_at TIMESTAMPTZ)");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_push_user_keys ON push_subscriptions USING GIN (user_keys)");
    $done = true;
    arkylOnceMark('push_tables');
}

/** Clé publique EC P-256 brute (65 octets, 0x04‖x‖y) → PEM utilisable par openssl. */
function arkylEcPublicPem(string $raw): string {
    $der = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $raw;
    return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PUBLIC KEY-----\n";
}

/** Nouvelle paire EC P-256 : [ressource openssl, clé publique brute 65 octets]. */
function arkylEcNewKey(): array {
    $key = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
    if (!$key) {
        throw new RuntimeException('openssl : création de clé EC impossible');
    }
    $ec = openssl_pkey_get_details($key)['ec'];
    $raw = "\x04" . str_pad($ec['x'], 32, "\0", STR_PAD_LEFT) . str_pad($ec['y'], 32, "\0", STR_PAD_LEFT);
    return [$key, $raw];
}

/** Clés VAPID du site : ['public' => base64url, 'private_pem' => PEM]. */
function arkylVapidKeys(PDO $db): array {
    static $cache = null;
    if ($cache) {
        return $cache;
    }
    $envPub = getenv('VAPID_PUBLIC_KEY');
    $envPriv = getenv('VAPID_PRIVATE_KEY');
    if ($envPub && $envPriv) {
        return $cache = ['public' => trim($envPub), 'private_pem' => str_replace('\n', "\n", $envPriv)];
    }
    arkylPushEnsureTables($db);
    $read = $db->prepare("SELECT value FROM app_settings WHERE key = 'vapid'");
    $read->execute();
    $val = $read->fetchColumn();
    if (!$val) {
        [$key, $raw] = arkylEcNewKey();
        openssl_pkey_export($key, $pem);
        $new = json_encode(['public' => arkylB64uEncode($raw), 'private_pem' => $pem]);
        // Deux requêtes simultanées : la première écrit, l'autre relit la même paire
        $db->prepare("INSERT INTO app_settings (key, value) VALUES ('vapid', :v) ON CONFLICT (key) DO NOTHING")->execute([':v' => $new]);
        $read->execute();
        $val = $read->fetchColumn();
    }
    $k = json_decode((string) $val, true);
    if (empty($k['public']) || empty($k['private_pem'])) {
        throw new RuntimeException('Clés VAPID illisibles');
    }
    return $cache = $k;
}

/** Signature ECDSA DER (openssl) → format JWT ES256 (r‖s, 64 octets). */
function arkylEcdsaDerToRaw(string $der): string {
    $pos = 2;
    if (ord($der[1]) & 0x80) {
        $pos += ord($der[1]) & 0x7f;
    }
    $out = '';
    for ($i = 0; $i < 2; $i++) {
        $pos++;                      // 0x02 (INTEGER)
        $len = ord($der[$pos++]);
        $int = ltrim(substr($der, $pos, $len), "\0");
        $pos += $len;
        $out .= str_pad($int, 32, "\0", STR_PAD_LEFT);
    }
    return $out;
}

/** En-tête Authorization VAPID pour un service de notification donné (RFC 8292). */
function arkylVapidAuthorization(PDO $db, string $endpoint): string {
    static $memo = [];
    $k = arkylVapidKeys($db);
    $p = parse_url($endpoint);
    $aud = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '');
    if (isset($memo[$aud]) && $memo[$aud]['until'] > time()) {
        return $memo[$aud]['header'];
    }
    $sub = getenv('VAPID_SUBJECT') ?: (getenv('APP_URL') ?: 'https://arkyl.site');
    if (strpos($sub, 'mailto:') !== 0 && strpos($sub, 'https://') !== 0) {
        $sub = 'https://arkyl.site';
    }
    $h = arkylB64uEncode(json_encode(['typ' => 'JWT', 'alg' => 'ES256']));
    $c = arkylB64uEncode(json_encode(['aud' => $aud, 'exp' => time() + 12 * 3600, 'sub' => $sub]));
    if (!openssl_sign("$h.$c", $der, $k['private_pem'], OPENSSL_ALGO_SHA256)) {
        throw new RuntimeException('Signature VAPID impossible');
    }
    $header = 'vapid t=' . "$h.$c." . arkylB64uEncode(arkylEcdsaDerToRaw($der)) . ', k=' . $k['public'];
    $memo[$aud] = ['header' => $header, 'until' => time() + 3600];
    return $header;
}

/**
 * Chiffre un message pour UN appareil (RFC 8291, aes128gcm, un seul enregistrement).
 * $p256dh et $auth : clés fournies par le navigateur lors de l'abonnement (base64url).
 */
function arkylPushEncrypt(string $payload, string $p256dh, string $auth): string {
    $uaPub = arkylB64uDecode($p256dh);
    $authSecret = arkylB64uDecode($auth);
    if (strlen($uaPub) !== 65 || $uaPub[0] !== "\x04" || strlen($authSecret) < 16) {
        throw new InvalidArgumentException('Clés d\'abonnement invalides');
    }
    [$eph, $asPub] = arkylEcNewKey();                                   // clé éphémère du serveur
    $ecdh = openssl_pkey_derive(openssl_pkey_get_public(arkylEcPublicPem($uaPub)), $eph, 32);
    if ($ecdh === false || strlen($ecdh) !== 32) {
        throw new RuntimeException('Échange de clés ECDH impossible');
    }
    // IKM = HKDF(sel = auth, ECDH, "WebPush: info" ‖ 0 ‖ clé navigateur ‖ clé serveur, 32)
    $prkKey = hash_hmac('sha256', $ecdh, $authSecret, true);
    $ikm = hash_hmac('sha256', "WebPush: info\0" . $uaPub . $asPub . "\x01", $prkKey, true);
    // Clé de contenu et nonce (RFC 8188)
    $salt = random_bytes(16);
    $prk = hash_hmac('sha256', $ikm, $salt, true);
    $cek = substr(hash_hmac('sha256', "Content-Encoding: aes128gcm\0\x01", $prk, true), 0, 16);
    $nonce = substr(hash_hmac('sha256', "Content-Encoding: nonce\0\x01", $prk, true), 0, 12);
    $tag = '';
    $ct = openssl_encrypt($payload . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag, '', 16);
    if ($ct === false) {
        throw new RuntimeException('Chiffrement AES-GCM impossible');
    }
    // En-tête : sel (16) ‖ taille d'enregistrement (4) ‖ longueur de la clé (1) ‖ clé serveur (65)
    return $salt . pack('N', 4096) . chr(65) . $asPub . $ct . $tag;
}

/** L'adresse d'envoi fournie par le navigateur est-elle un vrai service de notification ? */
function arkylPushEndpointAllowed(string $endpoint): bool {
    $p = parse_url($endpoint);
    if (!$p || empty($p['host']) || empty($p['scheme'])) {
        return false;
    }
    $host = strtolower($p['host']);
    // Tests automatiques uniquement (jamais défini en production)
    $extra = array_filter(array_map('trim', explode(',', (string) getenv('PUSH_TEST_HOSTS'))));
    if ($extra && in_array($host, $extra, true)) {
        return true;
    }
    if ($p['scheme'] !== 'https') {
        return false;
    }
    foreach (ARKYL_PUSH_HOSTS as $h) {
        if ($host === $h || substr($host, -strlen('.' . $h)) === '.' . $h) {
            return true;
        }
    }
    return false;
}

/** Prépare la requête (chiffrée et signée) vers un appareil. */
function arkylPushRequest(PDO $db, array $sub, array $message) {
    $body = arkylPushEncrypt(json_encode($message, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $sub['p256dh'], $sub['auth']);
    $ch = curl_init($sub['endpoint']);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $body,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 4,
        CURLOPT_TIMEOUT => 6,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/octet-stream',
            'Content-Encoding: aes128gcm',
            'TTL: 172800',                 // le service garde le message 2 jours si le téléphone est éteint
            'Urgency: high',
            'Authorization: ' . arkylVapidAuthorization($db, $sub['endpoint']),
        ],
    ]);
    return $ch;
}

/** Envoie un message chiffré à un appareil. Retourne le code HTTP du service (0 = injoignable). */
function arkylPushSend(PDO $db, array $sub, array $message): int {
    $ch = arkylPushRequest($db, $sub, $message);
    curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    return $code;
}

/**
 * Envoie une notification à tous les appareils des personnes indiquées.
 * $keys : identifiants (id artiste, id Google…) ou « admin ». Ne lève jamais d'exception.
 * Retourne le nombre d'appareils atteints.
 */
function arkylPushToKeys(PDO $db, array $keys, string $title, string $body, string $url = '/', string $tag = ''): int {
    $keys = array_values(array_unique(array_filter(array_map('strval', $keys), fn($k) => $k !== '')));
    if (!$keys) {
        return 0;
    }
    return arkylPushWhere($db, 'user_keys && CAST(:k AS text[])', [':k' => arkylPgTextArray($keys)], $title, $body, $url, $tag);
}

/** Littéral PostgreSQL text[] à partir d'une liste de chaînes. */
function arkylPgTextArray(array $values): string {
    return '{' . implode(',', array_map(fn($k) => '"' . str_replace(['\\', '"'], ['\\\\', '\\"'], (string) $k) . '"', $values)) . '}';
}

/**
 * Envoie une notification aux appareils choisis par une condition SQL écrite dans le code
 * (jamais par l'utilisateur), ex. 'TRUE' = tous les appareils abonnés. Retourne le nombre d'appareils atteints.
 */
function arkylPushWhere(PDO $db, string $where, array $params, string $title, string $body, string $url = '/', string $tag = ''): int {
    try {
        arkylPushEnsureTables($db);
        $st = $db->prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE ' . $where);
        $st->execute($params);
        $message = [
            'title' => mb_substr($title, 0, 120),
            'body'  => mb_substr($body, 0, 400),
            'url'   => $url ?: '/',
            'tag'   => $tag,
        ];
        $sent = 0;
        // Envoi EN PARALLÈLE (par paquets de 50) : un artiste suivi par des centaines de personnes
        // ne doit pas faire attendre sa publication.
        foreach (array_chunk($st->fetchAll(PDO::FETCH_ASSOC), 50) as $batch) {
          $mh = curl_multi_init();
          $handles = [];
          foreach ($batch as $sub) {
              try {
                  $ch = arkylPushRequest($db, $sub, $message);
              } catch (Throwable $e) {
                  error_log('ARKYL push : ' . $e->getMessage());
                  continue;
              }
              curl_multi_add_handle($mh, $ch);
              $handles[] = [$ch, $sub];
          }
          do {
              $status = curl_multi_exec($mh, $running);
              if ($running) {
                  curl_multi_select($mh, 1.0);
              }
          } while ($running && $status === CURLM_OK);
          foreach ($handles as [$ch, $sub]) {
            $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            curl_multi_remove_handle($mh, $ch);
            curl_close($ch);
            if ($code >= 200 && $code < 300) {
                $sent++;
                $db->prepare('UPDATE push_subscriptions SET last_success_at = NOW() WHERE id = :id')->execute([':id' => $sub['id']]);
            } elseif ($code === 404 || $code === 410) {
                // L'appareil s'est désabonné (application supprimée, notifications coupées…)
                $db->prepare('DELETE FROM push_subscriptions WHERE id = :id')->execute([':id' => $sub['id']]);
            } else {
                error_log("ARKYL push : réponse $code du service de notification");
            }
          }
          curl_multi_close($mh);
        }
        return $sent;
    } catch (Throwable $e) {
        error_log('ARKYL push : ' . $e->getMessage());
        return 0;
    }
}
