<?php
// ===================================================================
// mail_helper.php — envoi d'e-mails par le service Brevo (gratuit : 300 e-mails/jour)
//
// Le serveur (image Docker PHP) ne sait pas envoyer d'e-mails tout seul : mail() échoue
// (« sendmail: not found »). On passe donc par l'API web de Brevo.
//
// Variables d'environnement (Render) :
//   BREVO_API_KEY   clé API Brevo (obligatoire pour envoyer ; sans elle, aucun e-mail n'est envoyé)
//   MAIL_FROM       adresse d'expéditeur VALIDÉE dans Brevo (par défaut : 1er e-mail de ADMIN_EMAILS)
//   MAIL_FROM_NAME  nom affiché (par défaut : « ARKYL Galerie »)
// ===================================================================

require_once __DIR__ . '/auth_helper.php';

function arkylMailEnabled(): bool {
    return (bool) getenv('BREVO_API_KEY');
}

/** Envoie un e-mail HTML. Ne lève jamais d'exception ; retourne true si Brevo l'a accepté. */
function arkylSendEmail(string $to, string $subject, string $html, string $toName = ''): bool {
    $key = getenv('BREVO_API_KEY');
    $to = trim($to);
    if (!$key || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    $from = getenv('MAIL_FROM') ?: (arkylAdminEmails()[0] ?? '');
    if (!filter_var($from, FILTER_VALIDATE_EMAIL)) {
        error_log('ARKYL e-mail : MAIL_FROM manquant ou invalide');
        return false;
    }
    $recipient = ['email' => $to];
    if ($toName !== '') {
        $recipient['name'] = mb_substr($toName, 0, 70);
    }
    $payload = [
        'sender'      => ['name' => getenv('MAIL_FROM_NAME') ?: 'ARKYL Galerie', 'email' => $from],
        'to'          => [$recipient],
        'subject'     => mb_substr($subject, 0, 150),
        'htmlContent' => $html,
    ];
    try {
        $ch = curl_init(getenv('BREVO_API_URL') ?: 'https://api.brevo.com/v3/smtp/email');
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_HTTPHEADER => ['api-key: ' . $key, 'Content-Type: application/json', 'Accept: application/json'],
        ]);
        $resp = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if ($code >= 200 && $code < 300) {
            return true;
        }
        error_log("ARKYL e-mail : Brevo a répondu $code — " . mb_substr((string) $resp, 0, 200));
    } catch (Throwable $e) {
        error_log('ARKYL e-mail : ' . $e->getMessage());
    }
    return false;
}

/** Gabarit HTML simple aux couleurs d'ARKYL. $message est du texte (échappé ici). */
function arkylEmailTemplate(string $title, string $message, string $url = '', string $label = 'Ouvrir ARKYL'): string {
    $t = htmlspecialchars($title, ENT_QUOTES, 'UTF-8');
    $m = nl2br(htmlspecialchars($message, ENT_QUOTES, 'UTF-8'));
    $button = $url !== ''
        ? '<p style="margin:28px 0 0;text-align:center;"><a href="' . htmlspecialchars($url, ENT_QUOTES, 'UTF-8') . '" '
          . 'style="display:inline-block;background:#c46a4b;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 26px;border-radius:24px;">'
          . htmlspecialchars($label, ENT_QUOTES, 'UTF-8') . '</a></p>'
        : '';
    return '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>'
        . '<body style="margin:0;padding:0;background:#f4ede4;font-family:Arial,Helvetica,sans-serif;">'
        . '<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4ede4;padding:28px 12px;"><tr><td align="center">'
        . '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">'
        . '<tr><td style="background:#c46a4b;padding:22px;text-align:center;color:#ffffff;font-size:22px;font-weight:bold;letter-spacing:3px;">ARKYL</td></tr>'
        . '<tr><td style="padding:28px 26px;color:#2b211b;">'
        . '<h1 style="margin:0 0 14px;font-size:20px;color:#2b211b;">' . $t . '</h1>'
        . '<p style="margin:0;font-size:15px;line-height:1.6;color:#4a3f37;">' . $m . '</p>'
        . $button
        . '</td></tr>'
        . '<tr><td style="padding:16px;text-align:center;font-size:12px;color:#8a7d72;border-top:1px solid #eee;">ARKYL — Galerie d\'art africaine</td></tr>'
        . '</table></td></tr></table></body></html>';
}
