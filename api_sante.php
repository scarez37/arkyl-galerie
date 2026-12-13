<?php
// ===================================================================
// api_sante.php — état du serveur, lisible par une personne :
//   https://arkyl.site/api_sante.php
//  • version du code réellement en ligne sur Render
//  • base de données : jointe ou non, et POURQUOI (sans jamais afficher
//    d'adresse, d'identifiant ni de mot de passe)
//  • réglages présents ou manquants (noms seulement, jamais les valeurs)
// ===================================================================
require_once __DIR__ . '/bootstrap.php';

header('Cache-Control: no-store');

const ARKYL_CODE_DATE = '2026-12-13';   // date de cette version du code (change à chaque mise à jour notable)

function arkylSanteTypeBase(string $host, int $port): string {
    $h = strtolower($host);
    if (preg_match('/\.pooler\.supabase\.com$/', $h)) {
        return $port === 6543 ? 'Supabase — Transaction pooler (port 6543)' : 'Supabase — Session pooler (recommandé)';
    }
    if (preg_match('/^db\.[a-z0-9]+\.supabase\.co$/', $h)) {
        return 'Supabase — Direct connection (adresse IPv6 : ne fonctionne pas depuis Render, prenez le « Session pooler »)';
    }
    if (strpos($h, 'render.com') !== false || strpos($h, 'dpg-') === 0) {
        return 'Base de données Render';
    }
    if (in_array($h, ['localhost', '127.0.0.1', '::1'], true)) {
        return 'Base locale';
    }
    return 'Autre hébergeur';
}

/** Traduit l'erreur technique de connexion en cause compréhensible (sans rien révéler). */
function arkylSanteCause(string $msg): string {
    $m = strtolower($msg);
    $regles = [
        'password authentication failed'   => 'Mot de passe refusé : le mot de passe de la base dans SUPABASE_DB_URL n\'est pas le bon (ou il a été changé dans Supabase).',
        'tenant or user not found'         => 'Identifiant refusé par Supabase : recopiez la chaîne « Session pooler » telle quelle (l\'utilisateur doit être postgres.<référence du projet>). Vérifiez aussi que le projet Supabase n\'est pas en pause.',
        'could not translate host name'    => 'Adresse du serveur de base introuvable : adresse mal recopiée, ou projet supprimé.',
        'name or service not known'        => 'Adresse du serveur de base introuvable : adresse mal recopiée, ou projet supprimé.',
        'temporary failure in name'        => 'Adresse du serveur de base introuvable pour le moment (DNS).',
        'network is unreachable'           => 'Réseau injoignable : c\'est l\'adresse « Direct connection » (IPv6) de Supabase, inutilisable depuis Render. Prenez la chaîne « Session pooler ».',
        'cannot assign requested address'  => 'Réseau injoignable : c\'est l\'adresse « Direct connection » (IPv6) de Supabase, inutilisable depuis Render. Prenez la chaîne « Session pooler ».',
        'timeout expired'                  => 'Délai dépassé : la base ne répond pas (projet Supabase en pause, ou mauvaise adresse / mauvais port).',
        'timed out'                        => 'Délai dépassé : la base ne répond pas (projet Supabase en pause, ou mauvaise adresse / mauvais port).',
        'connection refused'               => 'Connexion refusée : mauvais port, ou base arrêtée / supprimée.',
        'does not exist'                   => 'La base ou l\'utilisateur indiqué n\'existe pas (fin de l\'adresse mal recopiée).',
        'too many connections'             => 'Trop de connexions ouvertes sur la base : réessayez dans une minute.',
        'max client connections'           => 'Trop de connexions ouvertes sur la base : réessayez dans une minute.',
        'ssl'                              => 'Problème de connexion sécurisée (SSL) avec la base.',
    ];
    foreach ($regles as $cle => $texte) {
        if (strpos($m, $cle) !== false) {
            return $texte;
        }
    }
    return 'Erreur inattendue : le détail est dans Render → Logs (ligne « ARKYL db_config »).';
}

$reponse = [
    'serveur' => 'en ligne',
    'code' => [
        'date' => ARKYL_CODE_DATE,
        'commit' => getenv('RENDER_GIT_COMMIT') ? substr((string) getenv('RENDER_GIT_COMMIT'), 0, 7) : null,
    ],
];

// ── Base de données ──
$variable = null;
foreach (['SUPABASE_DB_URL', 'DATABASE_URL', 'DATABASE_PUBLIC_URL'] as $v) {
    if (getenv($v)) { $variable = $v; break; }
}
$base = ['variable_utilisee' => $variable ?? (getenv('PGHOST') ? 'PGHOST…' : null)];

if ($variable) {
    $p = parse_url((string) getenv($variable));
    if ($p === false || empty($p['host'])) {
        $base['etat'] = 'erreur';
        $base['cause'] = "L'adresse dans $variable est illisible : un caractère spécial du mot de passe (@ : / ? # %) doit être encodé (ex. @ → %40).";
    } else {
        $base['type'] = arkylSanteTypeBase($p['host'], (int) ($p['port'] ?? 5432));
    }
} elseif (!getenv('PGHOST')) {
    $base['etat'] = 'erreur';
    $base['cause'] = 'Aucune base configurée : ajoutez SUPABASE_DB_URL dans Render → Environment.';
}

if (!isset($base['etat'])) {
    require_once __DIR__ . '/db_config.php';
    $debut = microtime(true);
    try {
        $db = getDatabase();
        $base['etat'] = 'ok';
        $base['oeuvres'] = (int) $db->query('SELECT COUNT(*) FROM artworks')->fetchColumn();
    } catch (Throwable $e) {
        $base['etat'] = 'erreur';
        // Message technique (gardé par db_config.php) : seulement classé, jamais renvoyé tel quel
        $technique = $e instanceof PDOException ? $e->getMessage() : (string) ($GLOBALS['ARKYL_DB_ERREUR'] ?? '');
        $base['cause'] = $technique !== '' ? arkylSanteCause($technique) : 'Connexion impossible (détail dans Render → Logs).';
        if (strpos(strtolower($technique), 'relation "artworks" does not exist') !== false) {
            $base['cause'] = 'Base jointe, mais vide : ce n\'est pas la base Supabase d\'ARKYL (tables absentes).';
        }
    }
    $base['duree_ms'] = (int) round((microtime(true) - $debut) * 1000);
}
$reponse['base_de_donnees'] = $base;

// ── Réglages (noms seulement) ──
$reglages = [
    'AUTH_SECRET' => 'connexions',
    'ADMIN_EMAILS' => 'accès administrateur',
    'APP_URL' => 'adresse du site (https://arkyl.site)',
    'STRIPE_SECRET_KEY' => 'paiements',
    'STRIPE_WEBHOOK_SECRET' => 'confirmation des paiements',
    'BREVO_API_KEY' => 'e-mails',
    'MAIL_FROM' => 'expéditeur des e-mails',
    'VAPID_PUBLIC_KEY' => 'notifications (clé publique)',
    'VAPID_PRIVATE_KEY' => 'notifications (clé privée)',
];
$manquants = [];
foreach ($reglages as $nom => $role) {
    if (!getenv($nom)) {
        $manquants[] = "$nom ($role)";
    }
}
$reponse['reglages_manquants'] = $manquants;
$reponse['app_url'] = getenv('APP_URL') ?: null;

echo json_encode($reponse, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
