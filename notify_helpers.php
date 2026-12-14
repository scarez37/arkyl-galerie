<?php
/**
 * notify_helpers.php
 * Fonctions partagées de notification artiste.
 * Inclus par api_commandes.php ET webhook_stripe.php
 *
 * FIX : colonne 'type' ajoutée dans artist_notifications (était absente du schéma)
 */

require_once __DIR__ . '/push_helper.php';   // notifications sur le téléphone
require_once __DIR__ . '/mail_helper.php';   // e-mails (Brevo)

if (!function_exists('COALESCE_str')) {
    function COALESCE_str($val) {
        return $val === null ? '' : (string)$val;
    }
}

/**
 * S'assure que la table artist_notifications existe avec toutes ses colonnes.
 * Appelée avant chaque INSERT pour éviter les erreurs de colonne manquante.
 */
function ensureNotificationsTable($db) {
    if (function_exists('arkylOnceDone') && arkylOnceDone('artist_notifications')) {
        return;
    }
    // Création complète (avec colonne 'type')
    $db->exec("
        CREATE TABLE IF NOT EXISTS artist_notifications (
            id           SERIAL PRIMARY KEY,
            artist_id    VARCHAR(255),
            artist_name  VARCHAR(255),
            type         VARCHAR(100) DEFAULT 'new_order',
            order_id     INTEGER,
            order_number VARCHAR(255),
            title        VARCHAR(255),
            message      TEXT,
            is_read      BOOLEAN      DEFAULT FALSE,
            created_at   TIMESTAMPTZ  DEFAULT CURRENT_TIMESTAMP
        )
    ");
    // Migration : ajouter 'type' sur les tables créées avant ce fix
    try {
        $db->exec("ALTER TABLE artist_notifications ADD COLUMN IF NOT EXISTS type VARCHAR(100) DEFAULT 'new_order'");
    } catch (Exception $e) { /* colonne déjà présente */ }
    if (function_exists('arkylOnceMark')) {
        arkylOnceMark('artist_notifications');
    }
}

// ═══════════════════════════════════════════════════════════════════
// Centre de notifications : chaque message part à la fois
//   • dans l'application (cloche),  • sur le téléphone (Web Push),  • par e-mail (si demandé).
// Aucune de ces fonctions ne lève d'exception : une notification ratée ne bloque jamais une commande.
// ═══════════════════════════════════════════════════════════════════

/** Adresse publique du site (liens des e-mails). */
function arkylSiteUrl(): string {
    return rtrim(getenv('APP_URL') ?: 'https://arkyl.site', '/');
}

/** Lien qui ouvre directement la bonne page des commandes (client, artiste ou admin). */
const ARKYL_LIEN_COMMANDES = '/?ouvrir=commandes';

/** Téléphone + e-mail pour une personne. */
function arkylDeliver(PDO $db, array $pushKeys, ?string $email, string $title, string $message,
                      bool $sendEmail = true, string $tag = '', string $toName = ''): void {
    try {
        arkylPushToKeys($db, $pushKeys, $title, $message, ARKYL_LIEN_COMMANDES, $tag);
    } catch (Throwable $e) {
        error_log('ARKYL notification téléphone : ' . $e->getMessage());
    }
    if ($sendEmail && $email) {
        try {
            arkylSendEmail($email, $title, arkylEmailTemplate($title, $message, arkylSiteUrl() . ARKYL_LIEN_COMMANDES, 'Voir ma commande'), $toName);
        } catch (Throwable $e) {
            error_log('ARKYL notification e-mail : ' . $e->getMessage());
        }
    }
}

/** Acheteur d'une commande : appli + téléphone + e-mail. */
function arkylNotifyClient(PDO $db, array $order, string $type, string $title, string $message, bool $email = true): void {
    try {
        $db->exec("
            CREATE TABLE IF NOT EXISTS client_notifications (
                id SERIAL PRIMARY KEY, user_id VARCHAR(255), type VARCHAR(100) DEFAULT 'shipped',
                order_id INTEGER, order_number VARCHAR(255), title VARCHAR(255), message TEXT,
                is_read BOOLEAN DEFAULT FALSE, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
            )
        ");
        // Compléter la commande si l'appelant n'a qu'une partie des colonnes
        if (!array_key_exists('user_email', $order) || !array_key_exists('user_id', $order)) {
            $st = $db->prepare('SELECT id, order_number, user_id, user_email, user_name FROM orders WHERE id = :id');
            $st->execute([':id' => (int) $order['id']]);
            $order = ($st->fetch(PDO::FETCH_ASSOC) ?: []) + $order;
        }
        $db->prepare("
            INSERT INTO client_notifications (user_id, type, order_id, order_number, title, message)
            VALUES (:uid, :type, :oid, :onum, :title, :msg)
        ")->execute([
            ':uid' => (string) ($order['user_id'] ?? ''), ':type' => $type,
            ':oid' => (int) $order['id'], ':onum' => (string) ($order['order_number'] ?? ''),
            ':title' => $title, ':msg' => $message,
        ]);
        arkylDeliver($db, [(string) ($order['user_id'] ?? '')], $order['user_email'] ?? null, $title, $message,
                     $email, $type . '-' . ($order['order_number'] ?? ''), (string) ($order['user_name'] ?? ''));
    } catch (Throwable $e) {
        error_log('ARKYL notification client : ' . $e->getMessage());
    }
}

/** TOUS les artistes d'une commande : appli + téléphone + e-mail. */
function arkylNotifyOrderArtists(PDO $db, array $order, string $type, string $title, string $message, bool $email = true): void {
    try {
        ensureNotificationsTable($db);
        $st = $db->prepare("
            SELECT DISTINCT oi.artist_id, oi.artist_name, a.email
            FROM order_items oi LEFT JOIN artists a ON a.id::text = oi.artist_id
            WHERE oi.order_id = :oid AND (oi.artist_id IS NOT NULL OR oi.artist_name IS NOT NULL)
        ");
        $st->execute([':oid' => (int) $order['id']]);
        $ins = $db->prepare("
            INSERT INTO artist_notifications (artist_id, artist_name, type, order_id, order_number, title, message)
            VALUES (:aid, :aname, :type, :oid, :onum, :title, :msg)
        ");
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $a) {
            $ins->execute([
                ':aid' => $a['artist_id'], ':aname' => $a['artist_name'], ':type' => $type,
                ':oid' => (int) $order['id'], ':onum' => (string) ($order['order_number'] ?? ''),
                ':title' => $title, ':msg' => $message,
            ]);
            arkylDeliver($db, [(string) $a['artist_id']], $a['email'] ?? null, $title, $message,
                         $email, $type . '-' . ($order['order_number'] ?? ''), (string) ($a['artist_name'] ?? ''));
        }
    } catch (Throwable $e) {
        error_log('ARKYL notification artistes : ' . $e->getMessage());
    }
}

/** Administrateurs : téléphone (tous leurs appareils) + e-mail (ADMIN_EMAILS). */
function arkylNotifyAdmins(PDO $db, string $title, string $message, bool $email = true, string $tag = ''): void {
    try {
        arkylPushToKeys($db, ['admin'], $title, $message, ARKYL_LIEN_COMMANDES, $tag);
        if ($email) {
            foreach (arkylAdminEmails() as $adminEmail) {
                arkylSendEmail($adminEmail, $title, arkylEmailTemplate($title, $message, arkylSiteUrl() . ARKYL_LIEN_COMMANDES, 'Ouvrir la gestion des commandes'));
            }
        }
    } catch (Throwable $e) {
        error_log('ARKYL notification admin : ' . $e->getMessage());
    }
}

/**
 * Abonnés d'un artiste : notification dans l'appli + sur le téléphone quand il publie.
 * (Pas d'e-mail : un artiste suivi par beaucoup de monde épuiserait vite le quota d'e-mails.)
 * Retourne le nombre d'abonnés prévenus.
 */
function arkylNotifyFollowers(PDO $db, string $artistId, string $type, string $title, string $message, string $url = '/'): int {
    if ($artistId === '') {
        return 0;
    }
    try {
        $st = $db->prepare('SELECT DISTINCT user_id FROM followers WHERE artist_id = :a');
        $st->execute([':a' => $artistId]);
        $users = array_values(array_filter($st->fetchAll(PDO::FETCH_COLUMN)));
        if (!$users) {
            return 0;
        }
        $db->exec("
            CREATE TABLE IF NOT EXISTS client_notifications (
                id SERIAL PRIMARY KEY, user_id VARCHAR(255), type VARCHAR(100) DEFAULT 'shipped',
                order_id INTEGER, order_number VARCHAR(255), title VARCHAR(255), message TEXT,
                is_read BOOLEAN DEFAULT FALSE, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
            )
        ");
        $ins = $db->prepare("INSERT INTO client_notifications (user_id, type, order_id, order_number, title, message)
                             VALUES (:u, :type, NULL, '', :t, :m)");
        foreach ($users as $u) {
            $ins->execute([':u' => (string) $u, ':type' => $type, ':t' => $title, ':m' => $message]);
        }
        arkylPushToKeys($db, $users, $title, $message, $url, $type . '-' . $artistId);
        return count($users);
    } catch (Throwable $e) {
        error_log('ARKYL notification abonnés : ' . $e->getMessage());
        return 0;
    }
}

function notifyArtists($db, $orderId, $orderNumber, $items, $buyerName, $total, $shippingAddress = '', $shippingName = '', array $livraison = []) {

    // S'assurer que la table est à jour
    ensureNotificationsTable($db);

    // Regrouper les items par artist_id
    $byArtist = [];
    foreach ($items as $item) {
        $aid = COALESCE_str($item['artist_id'] ?? '');
        if (!$aid) continue;
        if (!isset($byArtist[$aid])) $byArtist[$aid] = [];
        $byArtist[$aid][] = $item;
    }

    foreach ($byArtist as $artistId => $artistItems) {

        // 1. Récupérer email + nom de l'artiste depuis la table artists
        $stmt = $db->prepare("SELECT email, artist_name, name FROM artists WHERE id::text = ? LIMIT 1");
        $stmt->execute([$artistId]);
        $artist = $stmt->fetch(PDO::FETCH_ASSOC);
        $artistEmail = $artist['email'] ?? null;
        $artistName  = $artist['artist_name'] ?? $artist['name'] ?? 'Artiste';

        // Construire le résumé des œuvres vendues
        $titlesArr = array_map(fn($i) => '"' . ($i['title'] ?? 'Œuvre') . '"', $artistItems);
        $titlesStr = implode(', ', $titlesArr);
        $itemsTotal = array_sum(array_map(fn($i) => ($i['price'] ?? 0) * ($i['quantity'] ?? 1), $artistItems));

        $notifTitle   = "🎉 Nouvelle commande — {$orderNumber}";
        $adresseStr   = $shippingAddress ? " | 📍 Adresse : {$shippingAddress}" : '';
        // Ce que l'artiste doit faire selon le mode de livraison choisi par le client
        $consigne     = ($livraison && function_exists('arkylLivConsigneArtiste')) ? arkylLivConsigneArtiste($livraison) : '';
        $notifMessage = "Bonne nouvelle {$artistName} ! {$buyerName} vient de commander {$titlesStr} pour un montant de " . number_format($itemsTotal, 0, ',', ' ') . " FCFA.{$adresseStr}"
                      . ($consigne ? "\n{$consigne}" : '');

        // ── 2. Notification en base de données (avec colonne 'type') ──
        try {
            $db->prepare("
                INSERT INTO artist_notifications (artist_id, type, title, message, order_id, order_number)
                VALUES (?, 'new_order', ?, ?, ?, ?)
            ")->execute([$artistId, $notifTitle, $notifMessage, $orderId, $orderNumber]);
        } catch (Exception $e) {
            error_log("⚠️ Notification BDD artiste {$artistId} : " . $e->getMessage());
        }

        // ── 2 bis. Notification sur le téléphone de l'artiste ──
        arkylPushToKeys($db, [$artistId], "🛒 Nouvelle commande — {$orderNumber}",
            "{$buyerName} a commandé {$titlesStr} (" . number_format($itemsTotal, 0, ',', ' ') . " FCFA). "
            . (($livraison['mode'] ?? '') === 'mainpropre' ? 'Répondez à sa proposition de rendez-vous.' : 'Préparez l\'expédition (' . ($shippingName ?: 'livraison') . ').'),
            ARKYL_LIEN_COMMANDES, 'new_order-' . $orderNumber);

        // ── 3. Email à l'artiste ──────────────────────────────────────
        if ($artistEmail) {
            try {
                $subject = "🎉 ARKYL — Nouvelle commande {$orderNumber}";

                $itemsHtml = '';
                foreach ($artistItems as $item) {
                    $itemsHtml .= '<tr>
                        <td style="padding:8px;border-bottom:1px solid #2a2a2a;">' . htmlspecialchars($item['title'] ?? '') . '</td>
                        <td style="padding:8px;border-bottom:1px solid #2a2a2a;text-align:right;">' . number_format($item['price'] ?? 0, 0, ',', ' ') . ' FCFA</td>
                    </tr>';
                }

                $htmlBody = '<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#0f0f0f;font-family:Montserrat,Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#0f0f0f;padding:40px 20px;">
  <tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="background:#1a1a1a;border-radius:16px;overflow:hidden;border:1px solid #d4af3744;">
      <tr><td style="background:linear-gradient(135deg,#c46a4b,#8b3a20);padding:32px;text-align:center;">
        <h1 style="margin:0;color:#fff;font-size:28px;letter-spacing:2px;">ARKYL</h1>
        <p style="margin:8px 0 0;color:#fff;opacity:.85;font-size:14px;">Galerie d\'Art Africaine</p>
      </td></tr>
      <tr><td style="padding:32px;">
        <h2 style="color:#d4af37;margin:0 0 8px;">🎉 Nouvelle commande !</h2>
        <p style="color:#ccc;font-size:15px;line-height:1.6;">
          Bonjour <strong style="color:#fff;">' . htmlspecialchars($artistName) . '</strong>,<br>
          Excellente nouvelle ! Une de vos œuvres vient d\'être commandée.
        </p>
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#111;border-radius:12px;padding:20px;margin:20px 0;">
          <tr>
            <td style="color:#888;font-size:13px;padding:4px 0;">Numéro de commande</td>
            <td style="color:#d4af37;font-size:13px;text-align:right;font-weight:700;">' . htmlspecialchars($orderNumber) . '</td>
          </tr>
          <tr>
            <td style="color:#888;font-size:13px;padding:4px 0;">Acheteur</td>
            <td style="color:#fff;font-size:13px;text-align:right;">' . htmlspecialchars($buyerName) . '</td>
          </tr>
          ' . ($shippingName ? '<tr>
            <td style="color:#888;font-size:13px;padding:4px 0;">Mode de livraison</td>
            <td style="color:#fff;font-size:13px;text-align:right;">' . htmlspecialchars($shippingName) . '</td>
          </tr>' : '') . '
        </table>
        ' . ($shippingAddress ? '
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#1a0a2e;border:1.5px solid #d4af3766;border-radius:12px;padding:20px;margin:0 0 20px;">
          <tr><td>
            <p style="color:#d4af37;font-size:12px;font-weight:700;letter-spacing:1px;margin:0 0 10px;text-transform:uppercase;">📍 Adresse de livraison du client</p>
            <p style="color:#fff;font-size:14px;font-weight:600;line-height:1.8;margin:0;">' . nl2br(htmlspecialchars(str_replace(', ', "\n", $shippingAddress))) . '</p>
            <p style="color:#aaa;font-size:12px;margin:10px 0 0;">Utilisez cette adresse pour préparer et expédier votre œuvre.</p>
          </td></tr>
        </table>' : '') . '
        ' . ($consigne ? '<p style="color:#fff;background:#2a1f12;border-left:3px solid #d4af37;border-radius:8px;padding:12px 14px;font-size:14px;line-height:1.6;margin:0 0 20px;">' . htmlspecialchars($consigne) . '</p>' : '') . '
        <p style="color:#aaa;font-size:13px;margin:0 0 8px;">Œuvres commandées :</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#111;border-radius:12px;overflow:hidden;">
          <tr style="background:#1f1f1f;">
            <th style="padding:10px 8px;color:#888;font-size:12px;text-align:left;">Titre</th>
            <th style="padding:10px 8px;color:#888;font-size:12px;text-align:right;">Prix</th>
          </tr>
          ' . $itemsHtml . '
          <tr>
            <td style="padding:10px 8px;color:#fff;font-weight:700;">Total artiste (65%)</td>
            <td style="padding:10px 8px;color:#d4af37;font-weight:700;text-align:right;">' . number_format($itemsTotal * 0.65, 0, ',', ' ') . ' FCFA</td>
          </tr>
        </table>
        <p style="color:#aaa;font-size:13px;margin:24px 0 0;line-height:1.6;">
          Connectez-vous à votre espace artiste (« Mes ventes ») pour la suite de la livraison.
        </p>
      </td></tr>
      <tr><td style="background:#111;padding:20px;text-align:center;border-top:1px solid #222;">
        <p style="color:#555;font-size:12px;margin:0;">© ARKYL — Galerie d\'Art Africaine</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>';

                // Avant : mail(), qui échouait sur le serveur (« sendmail: not found ») tout en écrivant « envoyé »
                if (arkylSendEmail($artistEmail, $subject, $htmlBody, $artistName)) {
                    error_log("ARKYL e-mail de nouvelle commande envoyé à l'artiste {$artistId} ({$orderNumber})");
                }

            } catch (Exception $e) {
                error_log("❌ Email artiste {$artistEmail} : " . $e->getMessage());
            }
        }
    }
}
?>
