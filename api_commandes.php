<?php
require_once __DIR__ . '/auth_helper.php';
// ==================== API COMMANDES — ROUTER ====================

// CORS, erreurs génériques et authentification : voir bootstrap.php / auth_helper.php
function sendCorsHeaders() { arkylSendCors(); } // conservé pour compatibilité

// ── REQUIRES ─────────────────────────────────────────────────────
require_once __DIR__ . '/db_config.php';
if (file_exists(__DIR__ . '/vendor/autoload.php')) {
    require_once __DIR__ . '/vendor/autoload.php';
}
require_once __DIR__ . '/notify_helpers.php';
require_once __DIR__ . '/stripe_order_helper.php';
require_once __DIR__ . '/livraison_helper.php';

// Protection de l'acheteur : sans réclamation, la réception est confirmée automatiquement
// 5 jours après l'envoi (ou après le rendez-vous « main propre »).
const ARKYL_DELAI_RECEPTION_JOURS = 5;

// États du séquestre (voir « Cycle de vie d'une commande » en bas du fichier).
// Déclarés ICI : en PHP, une constante n'existe qu'une fois sa ligne exécutée, et le routeur ci-dessous s'arrête avant la fin du fichier.
const ARKYL_ESCROW_ANNULABLE    = ['payée_en_attente', 'expédiée', 'litige'];
const ARKYL_ESCROW_A_REMBOURSER = ['annulée_a_rembourser', 'refusée', 'litige'];
const ARKYL_ESCROW_CLOTURE      = ['fonds_libérés', 'remboursée', 'annulée_a_rembourser', 'refusée'];

$method = $_SERVER['REQUEST_METHOD'];

// ─── ROUTER ──────────────────────────────────────────────────────
if ($method === 'GET') {
    header('Content-Type: application/json');
    handleApiGet();
    exit();
}

if ($method === 'POST') {
    // Webhook Stripe = présence du header de signature
    if (!empty($_SERVER['HTTP_STRIPE_SIGNATURE'])) {
        handleStripeWebhook();
        exit();
    }
    // Sinon → appel depuis l'app
    header('Content-Type: application/json');
    handleApiPost();
    exit();
}

http_response_code(405);
echo json_encode(['error' => 'Method not allowed']);
exit();

// ═══════════════════════════════════════════════════════════════════
// GET — API REST
// ═══════════════════════════════════════════════════════════════════
function handleApiGet() {
    // ✅ FIX CORS : envoyer Content-Type immédiatement — AVANT tout appel DB
    // Ainsi même si getDatabase() plante, le navigateur reçoit les headers CORS
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
    }
    $action = $_GET['action'] ?? '';

    try {
        $db = getDatabase();

        // ── action=list ──────────────────────────────────────────
        if ($action === 'list') {
            $isAdmin     = !empty($_GET['admin']);
            $artist_id   = trim($_GET['artist_id']   ?? '');
            $artist_name = trim($_GET['artist_name'] ?? '');
            $user_id     = trim($_GET['user_id']     ?? ''); // ✅ filtre acheteur

            // ── Contrôle d'accès SERVEUR : ?admin=1 n'est honoré que pour un vrai administrateur,
            //    et chaque filtre doit correspondre au compte connecté.
            $auth    = arkylRequireAuth();
            $isAdmin = $isAdmin && arkylIsAdmin($auth);
            if (!$isAdmin) {
                if (($user_id !== '' && !arkylOwnsId($auth, $user_id))
                 || ($artist_id !== '' && !arkylOwnsId($auth, $artist_id))
                 || ($artist_name !== '' && !arkylOwnsArtistName($auth, $artist_name))) {
                    http_response_code(403);
                    echo json_encode(['success' => false, 'error' => 'Accès non autorisé']);
                    return;
                }
            }

            // ── Contrôle d'accès : refuser si aucun contexte valide ────
            // Un appel sans admin=1, sans user_id et sans artist_id/name n'a pas de sens
            if (!$isAdmin && $user_id === '' && $artist_id === '' && $artist_name === '') {
                echo json_encode(['success' => false, 'error' => 'Accès non autorisé']);
                return;
            }

            // ── Migration de sécurité : s'assurer que les colonnes existent ──
            // (au cas où fix_orders_table.php n'a pas encore été exécuté en production)
            try {
              if (!arkylOnceDone('orders_list_cols')) {
                $db->exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS artist_id VARCHAR(255)");
                $db->exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_name VARCHAR(255)");
                $db->exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_email VARCHAR(255)");
                $db->exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_address TEXT");
                $db->exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_name VARCHAR(255)");
                $db->exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_number VARCHAR(255)");
                $db->exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS carrier VARCHAR(100)");
                $db->exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_proof_url TEXT");
                $db->exec("ALTER TABLE order_items ADD COLUMN IF NOT EXISTS artist_id VARCHAR(255)");
                arkylEnsureOrderColumns($db);
                arkylLivEnsureTables($db);
                arkylOnceMark('orders_list_cols');
              }
            } catch (Exception $migEx) {
                error_log('Migration auto orders: ' . $migEx->getMessage());
            }

            // 5 jours après l'envoi (ou le rendez-vous) sans réclamation → réception confirmée automatiquement
            arkylAutoReleaseExpired($db);

            // ── Construction de la requête SQL avec filtrage direct en BDD ──
            // Pour éviter de tout charger puis filtrer en PHP (fuite de données)
            $whereClauses = [];
            $sqlParams    = [];

            if (!$isAdmin) {
                if ($user_id !== '') {
                    // Acheteur : uniquement SES commandes
                    $whereClauses[] = 'o.user_id = :user_id';
                    $sqlParams[':user_id'] = $user_id;
                } elseif ($artist_id !== '' || $artist_name !== '') {
                    // Artiste : uniquement les commandes qui contiennent SES œuvres
                    // On filtre via une sous-requête sur order_items
                    $artistSub = [];
                    if ($artist_id !== '') {
                        $artistSub[] = 'oi2.artist_id = :artist_id';
                        $sqlParams[':artist_id'] = $artist_id;
                    }
                    if ($artist_name !== '') {
                        $artistSub[] = 'LOWER(oi2.artist_name) = LOWER(:artist_name)';
                        $sqlParams[':artist_name'] = $artist_name;
                    }
                    $artistSubSQL = implode(' OR ', $artistSub);
                    $whereClauses[] = "EXISTS (
                        SELECT 1 FROM order_items oi2
                        WHERE oi2.order_id = o.id AND ($artistSubSQL)
                    )";
                }
            }

            $whereSQL = $whereClauses ? 'WHERE ' . implode(' AND ', $whereClauses) : '';

            $cols = "
                SELECT
                    o.id, o.order_number, o.user_id, o.user_name, o.user_email,
                    o.status, o.escrow_status, o.escrow_auto_release_date,
                    o.subtotal, o.tax, o.shipping_cost, o.shipping_name,
                    o.shipping_address, o.payment_method, o.total,
                    o.commission_amount, o.artist_payout,
                    o.tracking_number, o.carrier, o.shipping_proof_url,
                    o.created_at, o.updated_at,
                    o.shipped_at, o.delivered_at,
                    o.cancel_reason, o.cancelled_by, o.cancelled_at,
                    o.refund_method, o.refund_reference, o.refund_amount, o.refunded_at,
                    o.shipping_mode, o.shipping_details, o.handover_code, COALESCE(o.handover_attempts, 0) AS handover_attempts,
                    COALESCE(
                        (SELECT json_agg(json_build_object(
                                    'id', r.id, 'lieu', r.lieu, 'gps', r.gps, 'rdv_at', r.rdv_at, 'statut', r.statut,
                                    'message', r.message, 'created_at', r.created_at, 'answered_at', r.answered_at
                                ) ORDER BY r.created_at ASC)
                         FROM order_rdv r WHERE r.order_id = o.id),
                        '[]'
                    ) AS rendez_vous,
                    EXISTS (SELECT 1 FROM artist_payments ap WHERE ap.order_id = o.id) AS payout_done,
                    COALESCE(
                        json_agg(
                            json_build_object(
                                'id',           oi.id,
                                'artwork_id',   oi.artwork_id,
                                'title',        oi.title,
                                'artist',       oi.artist_name,
                                'artist_name',  oi.artist_name,
                                'artist_id',    oi.artist_id,
                                'price',        oi.price,
                                'quantity',     oi.quantity,
                                'image',        oi.image_url,
                                'image_url',    oi.image_url,
                                'artist_email', a.email,
                                'artist_phone', a.phone
                            )
                        ) FILTER (WHERE oi.id IS NOT NULL),
                        '[]'
                    ) AS items,
                    COALESCE(
                        (
                            SELECT json_agg(
                                json_build_object(
                                    'status',          tl.status,
                                    'note',            tl.note,
                                    'updated_by_role', tl.updated_by_role,
                                    'created_at',      tl.created_at
                                ) ORDER BY tl.created_at ASC
                            )
                            FROM order_timeline tl
                            WHERE tl.order_id = o.id
                        ),
                        '[]'
                    ) AS timeline
                FROM orders o
                LEFT JOIN order_items oi ON oi.order_id = o.id
                LEFT JOIN artists a ON a.id::text = oi.artist_id
                $whereSQL
                GROUP BY o.id
                ORDER BY o.created_at DESC
            ";

            $stmt = $db->prepare($cols);
            $stmt->execute($sqlParams);
            $allOrders = $stmt->fetchAll(PDO::FETCH_ASSOC);

            // Décoder les items JSON
            foreach ($allOrders as &$order) {
                $order['items']    = json_decode($order['items']    ?? '[]', true) ?: [];
                $order['timeline'] = json_decode($order['timeline'] ?? '[]', true) ?: [];
                $order['rendez_vous'] = json_decode($order['rendez_vous'] ?? '[]', true) ?: [];
                $order['shipping_details'] = json_decode((string) ($order['shipping_details'] ?? ''), true) ?: null;
                $order['shipping_mode'] = arkylLivModeCommande($order);
                // Le code de remise « main propre » est donné à l'ARTISTE : jamais envoyé à l'acheteur
                if (!$isAdmin && $user_id !== '') {
                    unset($order['handover_code']);
                }
                // ── Pour un artiste : masquer l'adresse de livraison complète si pas admin
                // L'artiste voit l'adresse de livraison (il doit expédier)
                // Mais on retire les infos de paiement sensibles
                if (!$isAdmin && $user_id !== '') {
                    // Acheteur : masquer les infos artiste/commission
                    unset($order['commission_amount'], $order['artist_payout']);
                }
            }
            unset($order);

            echo json_encode(['success' => true, 'orders' => $allOrders]);
            return;
        }

        // ── action=admin_alerts : ce que l'administrateur doit traiter (badges du menu) ──
        if ($action === 'admin_alerts') {
            arkylRequireAdmin();
            arkylEnsureOrderColumns($db);
            arkylAutoReleaseExpired($db);
            $r = $db->query("
                SELECT
                    COUNT(*) FILTER (WHERE escrow_status IN ('annulée_a_rembourser', 'refusée', 'litige')) AS a_rembourser,
                    COUNT(*) FILTER (WHERE escrow_status = 'livrée_confirmée'
                                       AND NOT EXISTS (SELECT 1 FROM artist_payments ap WHERE ap.order_id = orders.id)) AS a_payer
                FROM orders
            ")->fetch(PDO::FETCH_ASSOC);
            echo json_encode(['success' => true, 'a_rembourser' => (int) $r['a_rembourser'], 'a_payer' => (int) $r['a_payer']]);
            return;
        }

        // ── action=get_notifications ─────────────────────────────
        if ($action === 'get_notifications') {
            $artist_id   = trim($_GET['artist_id']   ?? '');
            $artist_name = trim($_GET['artist_name'] ?? '');
            $auth = arkylRequireAuth();
            if (!arkylIsAdmin($auth)
                && (($artist_id !== '' && !arkylOwnsId($auth, $artist_id))
                 || ($artist_name !== '' && !arkylOwnsArtistName($auth, $artist_name)))) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Accès non autorisé']);
                return;
            }

            // Créer la table notifications si elle n'existe pas encore (une fois par démarrage)
            if (!arkylOnceDone('artist_notifications')) {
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
                    is_read      BOOLEAN DEFAULT FALSE,
                    created_at   TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                )
            ");
            // Migration: ajouter colonne type si absente (tables créées avant ce fix)
            try { $db->exec("ALTER TABLE artist_notifications ADD COLUMN IF NOT EXISTS type VARCHAR(100) DEFAULT 'new_order'"); } catch (Exception $e) {}
            arkylOnceMark('artist_notifications');
            }

            // ✅ FIX : chercher par artist_id OU artist_name
            $where  = [];
            $params = [];
            if ($artist_id !== '') {
                $where[]  = 'artist_id = :artist_id';
                $params[':artist_id'] = $artist_id;
            }
            if ($artist_name !== '') {
                $where[]  = 'LOWER(artist_name) = LOWER(:artist_name)';
                $params[':artist_name'] = $artist_name;
            }
            $whereSQL = $where ? 'WHERE (' . implode(' OR ', $where) . ')' : 'WHERE 1=0';

            $stmt = $db->prepare("
                SELECT id, order_id, order_number, title, message, is_read, created_at
                FROM artist_notifications
                $whereSQL
                ORDER BY created_at DESC
                LIMIT 50
            ");
            $stmt->execute($params);
            $notifs = $stmt->fetchAll(PDO::FETCH_ASSOC);

            $unread = count(array_filter($notifs, fn($n) => !$n['is_read']));

            echo json_encode([
                'success'      => true,
                'notifications' => $notifs,
                'unread_count' => $unread
            ]);
            return;
        }

        // ── action=get_timeline ──────────────────────────────
        // Retourne la timeline d'une commande : accessible uniquement à
        // l'acheteur (user_id) OU à l'artiste concerné (artist_id/name) OU admin
        if ($action === 'get_timeline') {
            $order_number = trim($_GET['order_number'] ?? '');
            $order_id_q   = trim($_GET['order_id']     ?? '');
            $req_user_id  = trim($_GET['user_id']      ?? '');
            $req_artist_id = trim($_GET['artist_id']   ?? '');
            $req_artist_name = trim($_GET['artist_name'] ?? '');
            $authTl       = arkylRequireAuth();
            $isAdminTl    = !empty($_GET['admin']) && arkylIsAdmin($authTl);

            if (!$order_number && !$order_id_q) {
                echo json_encode(['success' => false, 'error' => 'order_number ou order_id requis']);
                return;
            }

            // Récupérer la commande
            $q = $db->prepare("
                SELECT o.id, o.order_number, o.user_id, o.artist_id, o.status, o.escrow_status,
                       o.tracking_number, o.carrier, o.shipping_address, o.shipping_name
                FROM orders o
                WHERE o.order_number = :on OR o.id::text = :oid
                LIMIT 1
            ");
            $q->execute([':on' => $order_number, ':oid' => $order_id_q ?: '-1']);
            $order = $q->fetch(PDO::FETCH_ASSOC);

            if (!$order) {
                echo json_encode(['success' => false, 'error' => 'Commande introuvable']);
                return;
            }

            // ── Vérification accès ──────────────────────────────────────
            $isOwner     = arkylOwnsId($authTl, $order['user_id']);
            // On n'accepte que les identités artiste qui appartiennent au compte connecté
            if ($req_artist_id !== '' && !arkylOwnsId($authTl, $req_artist_id)) { $req_artist_id = ''; }
            if ($req_artist_name !== '' && !arkylOwnsArtistName($authTl, $req_artist_name)) { $req_artist_name = ''; }
            $isArtistTl  = false;
            if ($req_artist_id !== '' || $req_artist_name !== '') {
                // Vérifier qu'un item de la commande appartient bien à cet artiste
                $aCheck = $db->prepare("
                    SELECT 1 FROM order_items oi
                    WHERE oi.order_id = :oid
                      AND (oi.artist_id = NULLIF(:aid, '') OR LOWER(oi.artist_name) = LOWER(NULLIF(:aname, '')))
                    LIMIT 1
                ");
                $aCheck->execute([':oid' => $order['id'], ':aid' => $req_artist_id, ':aname' => $req_artist_name]);
                $isArtistTl = (bool)$aCheck->fetch();
            }

            if (!$isAdminTl && !$isOwner && !$isArtistTl) {
                echo json_encode(['success' => false, 'error' => 'Accès non autorisé à cette commande']);
                return;
            }

            // Récupérer la timeline
            $tlStmt = $db->prepare("
                SELECT status, note, updated_by_role, created_at
                FROM order_timeline
                WHERE order_id = :oid
                ORDER BY created_at ASC
            ");
            $tlStmt->execute([':oid' => $order['id']]);
            $timeline = $tlStmt->fetchAll(PDO::FETCH_ASSOC);

            echo json_encode([
                'success'  => true,
                'timeline' => $timeline,
                'order'    => [
                    'id'              => $order['id'],
                    'order_number'    => $order['order_number'],
                    'status'          => $order['status'],
                    'escrow_status'   => $order['escrow_status'],
                    'tracking_number' => $order['tracking_number'],
                    'carrier'         => $order['carrier'],
                    // Adresse visible uniquement par artiste et admin (pas client)
                    'shipping_address' => ($isArtistTl || $isAdminTl) ? $order['shipping_address'] : null,
                    'shipping_name'    => $order['shipping_name'],
                ],
            ]);
            return;
        }

        // ── action=list_transactions ──────────────────────────────
        if ($action === 'list_transactions') {
            arkylRequireAdmin();
            $limit = intval($_GET['limit'] ?? 50);
            try {
                $db->exec("
                    CREATE TABLE IF NOT EXISTS artist_payouts (
                        id SERIAL PRIMARY KEY, order_id INTEGER, order_number VARCHAR(255),
                        artist_id VARCHAR(255), artist_name VARCHAR(255),
                        amount_artwork NUMERIC(12,2) DEFAULT 0, amount_shipping NUMERIC(12,2) DEFAULT 0,
                        amount_total NUMERIC(12,2) DEFAULT 0, payment_method VARCHAR(100),
                        payment_reference VARCHAR(255), payment_note TEXT, paid_by VARCHAR(255),
                        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                    )
                ");
                $stmt = $db->prepare('SELECT * FROM artist_payouts ORDER BY created_at DESC LIMIT :lim');
                $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
                $stmt->execute();
                echo json_encode(['success' => true, 'transactions' => $stmt->fetchAll(PDO::FETCH_ASSOC)]);
            } catch (Exception $e2) {
                echo json_encode(['success' => true, 'transactions' => []]);
            }
            return;
        }

        // ── action=get_client_notifications ──────────────────────
        // Notifs pour l'acheteur (expédition, fonds libérés)
        if ($action === 'get_client_notifications') {
            $req_uid = arkylActorId(trim($_GET['user_id'] ?? ''), false);
            try {
                $db->exec("
                    CREATE TABLE IF NOT EXISTS client_notifications (
                        id SERIAL PRIMARY KEY, user_id VARCHAR(255),
                        type VARCHAR(100) DEFAULT 'shipped',
                        order_id INTEGER, order_number VARCHAR(255),
                        title VARCHAR(255), message TEXT,
                        is_read BOOLEAN DEFAULT FALSE,
                        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                    )
                ");
                $cn = $db->prepare("
                    SELECT * FROM client_notifications
                    WHERE user_id::text = :uid
                    ORDER BY created_at DESC LIMIT 20
                ");
                $cn->execute([':uid' => $req_uid]);
                $notifs = $cn->fetchAll(PDO::FETCH_ASSOC);
                $unread = count(array_filter($notifs, fn($n) => !$n['is_read']));
                echo json_encode(['success' => true, 'notifications' => $notifs, 'unread_count' => $unread]);
            } catch (Exception $cnEx) {
                echo json_encode(['success' => true, 'notifications' => [], 'unread_count' => 0]);
            }
            return;
        }

        // ── action=mark_client_notifications_read ─────────────────
        if ($action === 'mark_client_notifications_read') {
            $req_uid = arkylActorId(trim($_GET['user_id'] ?? ''), false);
            if ($req_uid) {
                try {
                    $db->prepare("UPDATE client_notifications SET is_read = TRUE WHERE user_id::text = :uid")
                       ->execute([':uid' => $req_uid]);
                } catch (Exception $e) {}
            }
            echo json_encode(['success' => true]);
            return;
        }

        echo json_encode(['success' => false, 'error' => "Action '$action' inconnue"]);

    } catch (Exception $e) {
        error_log('❌ api_commandes GET : ' . $e->getMessage());
        // Garantir les headers CORS même en cas d'exception DB
        if (!headers_sent()) {
            sendCorsHeaders();
            header('Content-Type: application/json; charset=utf-8');
        }
        if (ob_get_level() > 0) ob_end_clean();
        echo json_encode(['success' => false, 'error' => arkylSafeError($e)]);
    }
}

// ═══════════════════════════════════════════════════════════════════
// POST — Actions depuis l'app (non-webhook)
// ═══════════════════════════════════════════════════════════════════
function handleApiPost() {
    // ✅ FIX CORS : Content-Type immédiatement avant tout traitement
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
    }
    $raw    = file_get_contents('php://input');
    $body   = json_decode($raw, true) ?: [];
    $action = $body['action'] ?? '';
    $auth   = arkylRequireAuth();   // toute action POST exige un jeton valide

    try {
        $db = getDatabase();

        // ── Création des tables (si BDD vierge après perte Render) — une fois par démarrage ────
        if (!arkylOnceDone('orders_schema_post')) {
        $db->exec("
            CREATE TABLE IF NOT EXISTS orders (
                id                  SERIAL PRIMARY KEY,
                order_number        VARCHAR(255) UNIQUE,
                user_id             VARCHAR(255),
                user_name           VARCHAR(255),
                user_email          VARCHAR(255),
                artist_id           VARCHAR(255),
                status              VARCHAR(100) DEFAULT 'En préparation',
                escrow_status       VARCHAR(50)  DEFAULT 'payée_en_attente',
                escrow_auto_release_date TIMESTAMPTZ,
                subtotal            NUMERIC(12,2) DEFAULT 0,
                tax                 NUMERIC(12,2) DEFAULT 0,
                shipping_cost       NUMERIC(12,2) DEFAULT 0,
                shipping_name       VARCHAR(255),
                shipping_address    TEXT,
                payment_method      VARCHAR(100),
                total               NUMERIC(12,2) DEFAULT 0,
                commission_amount   NUMERIC(12,2) DEFAULT 0,
                artist_payout       NUMERIC(12,2) DEFAULT 0,
                stripe_session_id   VARCHAR(255),
                tracking_number     VARCHAR(255),
                carrier             VARCHAR(100),
                shipping_proof_url  TEXT,
                updated_by          VARCHAR(255),
                updated_at          TIMESTAMPTZ,
                created_at          TIMESTAMPTZ  DEFAULT CURRENT_TIMESTAMP
            )
        ");
        $db->exec("
            CREATE TABLE IF NOT EXISTS order_items (
                id          SERIAL PRIMARY KEY,
                order_id    INTEGER REFERENCES orders(id) ON DELETE CASCADE,
                artwork_id  INTEGER,
                title       VARCHAR(255),
                artist_name VARCHAR(255),
                artist_id   VARCHAR(255),
                price       NUMERIC(12,2) DEFAULT 0,
                quantity    INTEGER DEFAULT 1,
                image_url   TEXT,
                created_at  TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
            )
        ");
        $db->exec("
            CREATE TABLE IF NOT EXISTS cart (
                id         SERIAL PRIMARY KEY,
                user_id    VARCHAR(255),
                artwork_id INTEGER,
                quantity   INTEGER DEFAULT 1,
                created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, artwork_id)
            )
        ");
        $db->exec("
            CREATE TABLE IF NOT EXISTS artworks (
                id               SERIAL PRIMARY KEY,
                title            VARCHAR(255),
                price            NUMERIC(12,2),
                category         VARCHAR(100),
                technique        VARCHAR(100),
                technique_custom VARCHAR(100),
                width            NUMERIC(8,2),
                height           NUMERIC(8,2),
                depth            NUMERIC(8,2),
                dimensions       TEXT,
                description      TEXT,
                artist_id        VARCHAR(255),
                artist_name      VARCHAR(255),
                artist_country   VARCHAR(100),
                badge            VARCHAR(100) DEFAULT 'Disponible',
                status           VARCHAR(50)  DEFAULT 'publiée',
                image_url        TEXT,
                photos           TEXT,
                weight_g         INTEGER DEFAULT 0,
                is_sold          BOOLEAN DEFAULT FALSE,
                sold_at          TIMESTAMPTZ,
                created_at       TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
            )
        ");

        // ── Migrations additionnelles (colonnes ajoutées après création initiale) ─
        $migrations = [
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS escrow_status VARCHAR(50) DEFAULT 'payée_en_attente'",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_number VARCHAR(255)",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS carrier VARCHAR(100)",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_proof_url TEXT",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_by VARCHAR(255)",
            "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS artist_id VARCHAR(255)",
            "ALTER TABLE artworks ADD COLUMN IF NOT EXISTS is_sold BOOLEAN DEFAULT FALSE",
            "ALTER TABLE artworks ADD COLUMN IF NOT EXISTS sold_at TIMESTAMPTZ",
            "ALTER TABLE artworks ADD COLUMN IF NOT EXISTS weight_g INTEGER DEFAULT 0",
            "CREATE TABLE IF NOT EXISTS order_timeline (
                id SERIAL PRIMARY KEY, order_id INTEGER, status VARCHAR(100),
                note TEXT, updated_by_role VARCHAR(50), created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
            )",
            "CREATE TABLE IF NOT EXISTS artist_notifications (
                id SERIAL PRIMARY KEY, artist_id VARCHAR(255), artist_name VARCHAR(255),
                type VARCHAR(100) DEFAULT 'new_order',
                order_id INTEGER, order_number VARCHAR(255), title VARCHAR(255),
                message TEXT, is_read BOOLEAN DEFAULT FALSE, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
            )",
            "ALTER TABLE artist_notifications ADD COLUMN IF NOT EXISTS type VARCHAR(100) DEFAULT 'new_order'",
        ];
        $migOk = true;
        foreach ($migrations as $sql) {
            try { $db->exec($sql); } catch (Exception $e) { $migOk = false; }
        }
        arkylEnsureOrderColumns($db);
        arkylLivEnsureTables($db);
        if ($migOk) {
            arkylOnceMark('orders_schema_post');
        }
        }

        // ── update_status (admin ; artiste : libellé de suivi seulement) ──
        if ($action === 'update_status') {
            $order = arkylFindOrder($db, $body['order_id'] ?? '');
            if (!$order) {
                echo json_encode(['success' => false, 'error' => 'Commande introuvable']);
                return;
            }
            $isAdm = arkylIsAdmin($auth);
            if (!$isAdm && !arkylArtistOwnsOrder($db, $order['id'], $auth)) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Accès non autorisé à cette commande']);
                return;
            }
            if (in_array($order['escrow_status'], ARKYL_ESCROW_CLOTURE, true)) {
                echo json_encode(['success' => false, 'error' => 'Commande clôturée (' . arkylEscrowLabel($order['escrow_status']) . ') : son statut ne peut plus être modifié.']);
                return;
            }
            $status = trim((string) ($body['status'] ?? ''));
            if ($status === '') {
                echo json_encode(['success' => false, 'error' => 'status requis']);
                return;
            }
            // L'état des fonds ne change ici que pour les étapes logistiques, et seulement par l'admin.
            // Paiement de l'artiste, annulation et remboursement ont leurs propres actions contrôlées.
            $escrow = $isAdm ? ($body['escrow_status'] ?? null) : null;
            if (!in_array($escrow, ['payée_en_attente', 'expédiée', 'livrée_confirmée', 'litige'], true)) {
                $escrow = null;
            }
            $tracking  = $body['tracking_number'] ?? null;
            $carrier   = $body['carrier'] ?? null;
            $note      = $body['note'] ?? null;
            $proof_url = $body['shipping_proof_url'] ?? null;
            if (is_string($proof_url) && strlen($proof_url) > ARKYL_MAX_IMG_PROOF) {
                echo json_encode(['success' => false, 'error' => "La preuve d'expédition est trop lourde. Rechargez la page puis réessayez."]);
                return;
            }
            // Le rôle et l'auteur inscrits dans l'historique viennent du jeton, pas du navigateur
            $role = $isAdm ? 'admin' : 'artist';
            $by   = $auth['name'] ?? $auth['email'] ?? $role;

            $db->prepare("
                UPDATE orders SET
                    status = :status,
                    escrow_status = COALESCE(:escrow, escrow_status),
                    tracking_number = COALESCE(:tracking, tracking_number),
                    carrier = COALESCE(:carrier, carrier),
                    shipping_proof_url = COALESCE(:proof, shipping_proof_url),
                    updated_by = :updated_by,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :id
            ")->execute([
                ':status' => $status, ':escrow' => $escrow, ':tracking' => $tracking, ':carrier' => $carrier,
                ':proof' => $proof_url, ':updated_by' => $by, ':id' => (int) $order['id'],
            ]);
            if ($note) {
                arkylAddTimeline($db, (int) $order['id'], $status, (string) $note, $role);
            }
            echo json_encode(['success' => true]);
            return;
        }

        // ── update_shipping (artiste confirme expédition) ─────────
        if ($action === 'update_shipping') {
            $order = arkylFindOrder($db, $body['order_id'] ?? '');
            if (!$order) {
                echo json_encode(['success' => false, 'error' => 'Commande introuvable']);
                return;
            }
            if (!arkylIsAdmin($auth) && !arkylArtistOwnsOrder($db, $order['id'], $auth)) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Accès non autorisé à cette commande']);
                return;
            }
            // Expédier n'a de sens que pour une commande payée (ou déjà expédiée : mise à jour du suivi)
            $es = $order['escrow_status'] ?: 'payée_en_attente';
            if (!in_array($es, ['payée_en_attente', 'expédiée'], true)) {
                echo json_encode(['success' => false, 'error' => 'Cette commande ne peut pas être expédiée (état : ' . arkylEscrowLabel($es) . ').']);
                return;
            }
            $mode     = arkylLivModeCommande($order);
            $liv      = json_decode((string) ($order['shipping_details'] ?? ''), true) ?: [];
            $tracking = arkylLivTexte($body['tracking_number'] ?? '', 60) ?: null;
            $carrier  = $body['carrier'] ?? null;
            $note     = arkylLivTexte($body['note'] ?? '', 300);
            $proof    = $body['shipping_proof_url'] ?? null;
            if (is_string($proof) && strlen($proof) > ARKYL_MAX_IMG_PROOF) {
                echo json_encode(['success' => false, 'error' => "La preuve d'expédition est trop lourde. Rechargez la page puis réessayez."]);
                return;
            }
            $first = ($es === 'payée_en_attente');
            // Règles de chaque mode de livraison
            if ($mode === 'mainpropre') {
                echo json_encode(['success' => false, 'error' => 'Main propre : acceptez le rendez-vous proposé par le client (pas d\'expédition).']);
                return;
            }
            $aDejaPreuve = !empty($order['shipping_proof_url']);
            if ($first && in_array($mode, ['poste', 'transport'], true) && empty($proof) && !$aDejaPreuve) {
                echo json_encode(['success' => false, 'error' => 'Ajoutez la photo du reçu de dépôt du colis (obligatoire pour ' . arkylLivLibelle($mode) . ').']);
                return;
            }
            if ($first && $mode === 'poste' && !$tracking && empty($order['tracking_number'])) {
                echo json_encode(['success' => false, 'error' => 'Indiquez le numéro de suivi La Poste.']);
                return;
            }
            if ($mode === 'poste') {
                $carrier = 'LAPOSTE_CI';
            } elseif ($mode === 'transport') {
                $carrier = mb_substr((string) ($liv['compagnie'] ?? 'Transport'), 0, 100);
            } elseif ($mode === 'yango') {
                $carrier = 'YANGO';
            }
            $etape = $mode === 'yango' ? 'Remise au livreur Yango' : ($mode === 'transport' ? 'Colis déposé en gare' : 'Expédiée');
            if ($note === '') {
                $note = ['poste' => 'Colis déposé à La Poste par l\'artiste',
                         'transport' => 'Colis déposé chez ' . ($liv['compagnie'] ?? 'la compagnie') . ' par l\'artiste',
                         'yango' => 'Œuvre remise au livreur Yango par l\'artiste'][$mode];
            }
            // Les 5 jours de protection de l'acheteur courent à partir de l'ENVOI
            $releaseSql = $first ? "NOW() + INTERVAL '" . ARKYL_DELAI_RECEPTION_JOURS . " days'" : 'escrow_auto_release_date';

            $stmt = $db->prepare("
                UPDATE orders SET
                    status = :etape,
                    escrow_status = 'expédiée',
                    tracking_number = COALESCE(:tracking, tracking_number),
                    carrier = COALESCE(:carrier, carrier),
                    shipping_proof_url = COALESCE(:proof, shipping_proof_url),
                    shipped_at = COALESCE(shipped_at, NOW()),
                    escrow_auto_release_date = $releaseSql,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :id
                RETURNING id, order_number, user_id
            ");
            $stmt->execute([':tracking' => $tracking, ':carrier' => $carrier, ':proof' => $proof, ':id' => (int) $order['id'], ':etape' => $etape]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);

            if ($row) {
                arkylAddTimeline($db, (int) $row['id'], $etape,
                    $first ? (string) $note : 'Informations de suivi mises à jour' . ($tracking ? ' — n° ' . $tracking : ''), 'artist');
                if ($first) {
                    $msg = [
                        'poste'     => 'Bonne nouvelle ! Votre commande ' . ($row['order_number'] ?? '') . ' a été déposée à La Poste.'
                                       . ($tracking ? ' N° de suivi : ' . $tracking . '.' : ''),
                        'transport' => 'Bonne nouvelle ! Votre colis ' . ($row['order_number'] ?? '') . ' a été déposé chez ' . ($liv['compagnie'] ?? 'la compagnie')
                                       . '. Retirez-le à : ' . ($liv['gare'] ?? 'votre gare') . '.' . ($tracking ? ' N° du reçu : ' . $tracking . '.' : ''),
                        'yango'     => 'Votre œuvre (' . ($row['order_number'] ?? '') . ') est partie avec un livreur Yango. Payez la course au livreur à l\'arrivée.',
                    ][$mode];
                    arkylNotifyClient($db, $row, 'shipped', $mode === 'yango' ? '🛵 Votre œuvre arrive !' : '🚚 Votre commande est en route !',
                        $msg . ' Confirmez la réception dès que vous l\'avez. Sans réclamation sous ' . ARKYL_DELAI_RECEPTION_JOURS
                        . ' jours, la réception sera considérée comme confirmée.');
                    arkylNotifyAdmins($db, '🚚 Commande expédiée — ' . $row['order_number'],
                        'L\'artiste a envoyé la commande ' . $row['order_number'] . ' (' . arkylLivLibelle($mode) . ')' . ($tracking ? ' — suivi : ' . $tracking : '') . '.',
                        false, 'shipped-' . $row['order_number']);
                }
                $fullStmt = $db->prepare("
                    SELECT o.*, COALESCE(
                        (SELECT json_agg(json_build_object('status',tl.status,'note',tl.note,'updated_by_role',tl.updated_by_role,'created_at',tl.created_at) ORDER BY tl.created_at ASC)
                         FROM order_timeline tl WHERE tl.order_id = o.id), '[]'
                    ) AS timeline
                    FROM orders o WHERE o.id = :oid
                ");
                $fullStmt->execute([':oid' => $row['id']]);
                $fullOrder = $fullStmt->fetch(PDO::FETCH_ASSOC);
                if ($fullOrder) $fullOrder['timeline'] = json_decode($fullOrder['timeline'] ?? '[]', true) ?: [];
            }

            echo json_encode(['success' => (bool) $row, 'order' => $fullOrder ?? $row]);
            return;
        }

        // ── confirm_reception (client confirme réception) ─────────
        if ($action === 'confirm_reception') {
            $order = arkylFindOrder($db, $body['order_id'] ?? '');
            if (!$order) {
                echo json_encode(['success' => false, 'error' => 'Commande introuvable']);
                return;
            }
            $isAdm = arkylIsAdmin($auth);
            if (!$isAdm && !arkylBuyerOwnsOrder($db, $order['id'], $auth)) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Seul l\'acheteur peut confirmer la réception']);
                return;
            }
            $es = $order['escrow_status'] ?? '';
            if (in_array($es, ['livrée_confirmée', 'fonds_libérés'], true)) {
                echo json_encode(['success' => true, 'order_number' => $order['order_number'], 'info' => 'already_confirmed']);
                return;
            }
            // Le client confirme un colis EXPÉDIÉ ; l'admin peut aussi clore un litige en faveur de l'artiste
            $allowed = $isAdm ? ['expédiée', 'litige'] : ['expédiée'];
            $modeLiv = arkylLivModeCommande($order);
            if (!in_array($es, $allowed, true)) {
                echo json_encode(['success' => false, 'error' => $modeLiv === 'mainpropre'
                    ? 'Le rendez-vous n\'est pas encore accepté par l\'artiste.'
                    : 'La réception ne peut être confirmée que pour une commande expédiée (état actuel : ' . arkylEscrowLabel($es) . ').']);
                return;
            }
            // Main propre : l'artiste donne le code au client au moment de la remise ; le client le tape ici
            if ($modeLiv === 'mainpropre' && !$isAdm) {
                if ((int) ($order['handover_attempts'] ?? 0) >= 5) {
                    echo json_encode(['success' => false, 'error' => 'Trop de codes erronés : contactez ARKYL pour confirmer la remise.']);
                    return;
                }
                $code = preg_replace('/\D/', '', (string) ($body['code'] ?? ''));
                if ($code === '') {
                    echo json_encode(['success' => false, 'error' => 'Tapez le code que l\'artiste vous donne au moment de la remise.']);
                    return;
                }
                if (empty($order['handover_code']) || !hash_equals((string) $order['handover_code'], $code)) {
                    $db->prepare('UPDATE orders SET handover_attempts = COALESCE(handover_attempts, 0) + 1 WHERE id = :id')
                       ->execute([':id' => (int) $order['id']]);
                    $reste = 4 - (int) ($order['handover_attempts'] ?? 0);
                    echo json_encode(['success' => false, 'error' => 'Code incorrect.'
                        . ($reste > 0 ? ' Encore ' . $reste . ' essai' . ($reste > 1 ? 's' : '') . '.' : ' Contactez ARKYL.')]);
                    return;
                }
            }
            $stmt = $db->prepare("
                UPDATE orders SET status = 'Livrée', escrow_status = 'livrée_confirmée',
                       delivered_at = NOW(), updated_at = CURRENT_TIMESTAMP
                WHERE id = :id AND escrow_status = :es
                RETURNING id, order_number, user_id
            ");
            $stmt->execute([':id' => (int) $order['id'], ':es' => $es]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if ($row) {
                arkylAddTimeline($db, (int) $row['id'], 'Livrée',
                    ($isAdm ? 'Réception confirmée par l\'administrateur' : ($modeLiv === 'mainpropre' ? 'Remise en main propre confirmée par le client (code vérifié)' : 'Réception confirmée par le client'))
                    . ' — l\'artiste peut maintenant être payé',
                    $isAdm ? 'admin' : 'client');
                arkylNotifyOrderArtists($db, $row, 'reception_confirmed', '🎉 Réception confirmée !',
                    'Le client a bien reçu la commande #' . $row['order_number'] . '. L\'administrateur ARKYL va vous verser vos fonds. Merci pour cette belle vente !');
                arkylNotifyAdmins($db, '💰 Artiste à payer — ' . $row['order_number'],
                    'Réception confirmée pour la commande ' . $row['order_number'] . ' : versez sa part à l\'artiste depuis la trésorerie.',
                    true, 'a_payer-' . $row['order_number']);
            }
            echo json_encode(['success' => (bool) $row, 'order_number' => $row['order_number'] ?? $order['order_number'],
                              'error' => $row ? null : 'La commande a changé entre-temps, rechargez la page.']);
            return;
        }

        // ── annuler_commande (artiste ou admin) — « refuser_commande » conservé pour compatibilité ──
        // En cas de problème (œuvre abîmée, indisponible, colis perdu…), l'artiste annule ; la commande
        // passe « à rembourser » et apparaît chez l'admin, qui rembourse ensuite le client.
        if ($action === 'annuler_commande' || $action === 'refuser_commande') {
            $order = arkylFindOrder($db, $body['order_id'] ?? '');
            if (!$order) {
                echo json_encode(['success' => false, 'error' => 'Commande introuvable']);
                return;
            }
            $isAdm = arkylIsAdmin($auth);
            if (!$isAdm && !arkylArtistOwnsOrder($db, $order['id'], $auth)) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Accès non autorisé à cette commande']);
                return;
            }
            $raison = trim(mb_substr((string) ($body['raison'] ?? ''), 0, 500));
            if ($raison === '') {
                echo json_encode(['success' => false, 'error' => 'Indiquez le motif de l\'annulation.']);
                return;
            }
            $by = $isAdm ? 'admin' : 'artist';

            $db->beginTransaction();
            try {
                $o  = arkylFindOrder($db, $order['id'], true);   // verrou : pas de double traitement
                $es = $o['escrow_status'] ?: 'payée_en_attente';
                if (!in_array($es, ARKYL_ESCROW_ANNULABLE, true)) {
                    $db->rollBack();
                    $msg = 'Cette commande ne peut plus être annulée (état : ' . arkylEscrowLabel($es) . ').';
                    if (in_array($es, ['livrée_confirmée', 'fonds_libérés'], true)) {
                        $msg .= ' Le client a déjà confirmé la réception : contactez l\'administrateur pour organiser un retour.';
                    }
                    echo json_encode(['success' => false, 'error' => $msg]);
                    return;
                }
                // Œuvre remise en vente : par défaut seulement si elle n'a pas été expédiée
                $relist = array_key_exists('remettre_en_vente', $body) ? !empty($body['remettre_en_vente']) : ($es === 'payée_en_attente');

                $db->prepare("
                    UPDATE orders SET status = 'Annulée', escrow_status = 'annulée_a_rembourser',
                           cancel_reason = :r, cancelled_by = :by, cancelled_at = NOW(), updated_at = NOW()
                    WHERE id = :id
                ")->execute([':r' => $raison, ':by' => $by, ':id' => (int) $o['id']]);

                if ($relist) {
                    $db->prepare("
                        UPDATE artworks SET is_sold = FALSE, sold_at = NULL, badge = 'Disponible', status = 'publiée'
                        WHERE id IN (SELECT artwork_id FROM order_items WHERE order_id = :id)
                    ")->execute([':id' => (int) $o['id']]);
                }
                arkylAddTimeline($db, (int) $o['id'], 'Annulée',
                    ($by === 'admin' ? 'Annulée par l\'administrateur' : 'Annulée par l\'artiste') . ' : ' . $raison
                    . ' — remboursement du client à effectuer par l\'administrateur'
                    . ($relist ? ' (œuvre remise en vente)' : ''), $by);
                $db->commit();
            } catch (Throwable $e) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                throw $e;
            }

            arkylNotifyClient($db, $o, 'cancelled', '❌ Commande annulée — vous serez remboursé(e)',
                'Votre commande ' . $o['order_number'] . ' a été annulée (motif : ' . $raison . '). '
                . 'Vous serez remboursé(e) intégralement : l\'administrateur ARKYL s\'en occupe.');
            arkylNotifyOrderArtists($db, $o, 'cancelled', '❌ Commande annulée — #' . $o['order_number'],
                'La commande #' . $o['order_number'] . ' a été annulée (motif : ' . $raison . '). L\'administrateur rembourse le client.',
                $by === 'admin');
            if ($by !== 'admin') {
                arkylNotifyAdmins($db, '💸 Remboursement à faire — ' . $o['order_number'],
                    'L\'artiste a annulé la commande ' . $o['order_number'] . ' (motif : ' . $raison . '). Remboursez le client ('
                    . number_format((float) $o['total'], 0, ',', ' ') . ' FCFA) depuis « Gestion des commandes ».',
                    true, 'a_rembourser-' . $o['order_number']);
            }

            echo json_encode(['success' => true, 'escrow_status' => 'annulée_a_rembourser', 'remise_en_vente' => $relist]);
            return;
        }

        // ── rembourser_commande (admin) — Stripe automatiquement, ou manuel avec une référence ──
        if ($action === 'rembourser_commande') {
            arkylRequireAdmin();
            $mode      = (($body['mode'] ?? 'stripe') === 'manuel') ? 'manuel' : 'stripe';
            $reference = trim(mb_substr((string) ($body['reference'] ?? ''), 0, 255));
            $note      = trim(mb_substr((string) ($body['note'] ?? ''), 0, 500));
            if ($mode === 'manuel' && $reference === '') {
                echo json_encode(['success' => false, 'error' => 'Indiquez la référence du remboursement (ex. n° de transaction Wave ou Orange Money).']);
                return;
            }
            $order = arkylFindOrder($db, $body['order_id'] ?? '');
            if (!$order) {
                echo json_encode(['success' => false, 'error' => 'Commande introuvable']);
                return;
            }

            $db->beginTransaction();
            try {
                $o  = arkylFindOrder($db, $order['id'], true);   // verrou : un seul remboursement possible
                $es = $o['escrow_status'] ?? '';
                if ($es === 'remboursée') {
                    $db->rollBack();
                    echo json_encode(['success' => false, 'error' => 'Ce client a déjà été remboursé'
                        . (!empty($o['refunded_at']) ? ' (le ' . date('d/m/Y', strtotime($o['refunded_at'])) . ')' : '') . '.']);
                    return;
                }
                if (!in_array($es, ARKYL_ESCROW_A_REMBOURSER, true)) {
                    $db->rollBack();
                    echo json_encode(['success' => false, 'error' => 'Remboursement impossible : la commande est « ' . arkylEscrowLabel($es) . ' ». Elle doit d\'abord être annulée (ou en litige).']);
                    return;
                }

                $refundId = null;
                if ($mode === 'stripe') {
                    if (!class_exists('\\Stripe\\Stripe') || empty($o['stripe_session_id'])) {
                        $db->rollBack();
                        echo json_encode(['success' => false, 'error' => 'Paiement Stripe introuvable pour cette commande : remboursez le client manuellement, puis indiquez la référence.']);
                        return;
                    }
                    arkylConfigureStripe();
                    try {
                        $cs = \Stripe\Checkout\Session::retrieve($o['stripe_session_id']);
                        $pi = is_string($cs->payment_intent ?? null) ? $cs->payment_intent : ($cs->payment_intent->id ?? null);
                        if (!$pi) {
                            throw new Exception('paiement introuvable dans la session Stripe');
                        }
                        // Clé d'idempotence : même en cas de double clic, Stripe ne rembourse qu'une fois
                        $refund = \Stripe\Refund::create(
                            ['payment_intent' => $pi, 'reason' => 'requested_by_customer', 'metadata' => ['order_number' => (string) $o['order_number']]],
                            ['idempotency_key' => 'arkyl-refund-' . $o['id']]
                        );
                        $refundId = $refund->id ?? null;
                    } catch (Throwable $se) {
                        $db->rollBack();
                        error_log('ARKYL remboursement Stripe — commande ' . $o['order_number'] . ' : ' . $se->getMessage());
                        echo json_encode(['success' => false, 'error' => 'Stripe n\'a pas effectué le remboursement : ' . rtrim($se->getMessage(), '. ')
                            . '. Vous pouvez rembourser manuellement puis indiquer la référence.']);
                        return;
                    }
                }

                $db->prepare("
                    UPDATE orders SET status = 'Remboursée', escrow_status = 'remboursée',
                           refund_method = :m, refund_reference = :ref, refund_id = :rid,
                           refund_amount = total, refunded_at = NOW(), updated_at = NOW()
                    WHERE id = :id
                ")->execute([':m' => $mode, ':ref' => $mode === 'manuel' ? $reference : $refundId, ':rid' => $refundId, ':id' => (int) $o['id']]);
                arkylAddTimeline($db, (int) $o['id'], 'Remboursée',
                    'Client remboursé par l\'administrateur — ' . ($mode === 'stripe' ? 'Stripe (réf. ' . $refundId . ')' : 'manuel (réf. ' . $reference . ')')
                    . ($note !== '' ? ' — ' . $note : ''), 'admin');
                $db->commit();
            } catch (Throwable $e) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                throw $e;
            }

            $montant = number_format((float) $o['total'], 0, ',', ' ');
            arkylNotifyClient($db, $o, 'refunded', '💸 Remboursement effectué',
                'Votre commande ' . $o['order_number'] . ' a été remboursée (' . $montant . ' FCFA). '
                . ($mode === 'stripe' ? 'Le montant réapparaît sur votre carte sous 5 à 10 jours ouvrés.' : 'Référence : ' . $reference . '.'));
            arkylNotifyOrderArtists($db, $o, 'refunded', '↩️ Client remboursé — #' . $o['order_number'],
                'Le client de la commande #' . $o['order_number'] . ' a été remboursé par l\'administrateur.', false);

            echo json_encode(['success' => true, 'mode' => $mode, 'refund_id' => $refundId, 'amount' => (float) $o['total']]);
            return;
        }

        // ── mark_notifications_read ───────────────────────────────
        if ($action === 'mark_notifications_read') {
            $artist_id   = $body['artist_id']   ?? '';
            $artist_name = $body['artist_name'] ?? '';
            if (!arkylIsAdmin($auth)
                && (($artist_id !== '' && !arkylOwnsId($auth, $artist_id))
                 || ($artist_name !== '' && !arkylOwnsArtistName($auth, $artist_name)))) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Accès non autorisé']);
                return;
            }
            if ($artist_id === '' && $artist_name === '') {
                echo json_encode(['success' => true]);
                return;
            }

            $db->prepare("
                UPDATE artist_notifications
                SET is_read = TRUE
                WHERE artist_id = :aid OR LOWER(artist_name) = LOWER(:aname)
            ")->execute([':aid' => $artist_id, ':aname' => $artist_name]);

            echo json_encode(['success' => true]);
            return;
        }


        // ── liberer_fonds (admin confirme le virement à l'artiste) ───
        // Seulement après la confirmation de réception, et UNE SEULE FOIS par commande.
        if ($action === 'liberer_fonds') {
            arkylRequireAdmin();
            $payment_method    = $body['payment_method']    ?? 'Virement manuel';
            $payment_reference = $body['payment_reference'] ?? null;
            $payment_note      = $body['payment_note']      ?? null;
            $paid_by           = $auth['name'] ?? $auth['email'] ?? ($body['paid_by'] ?? 'admin');

            $order = arkylFindOrder($db, $body['order_id'] ?? '');
            if (!$order) {
                echo json_encode(['success' => false, 'error' => 'Commande introuvable']);
                return;
            }

            $db->beginTransaction();
            try {
                $o  = arkylFindOrder($db, $order['id'], true);   // verrou : pas de double virement
                $es = $o['escrow_status'] ?? '';
                $paid = $db->prepare('SELECT created_at FROM artist_payments WHERE order_id = :oid ORDER BY created_at LIMIT 1');
                $paid->execute([':oid' => (int) $o['id']]);
                $paidAt = $paid->fetchColumn();
                if ($es === 'fonds_libérés' || $paidAt) {
                    $db->rollBack();
                    echo json_encode(['success' => false, 'error' => 'L\'artiste a déjà été payé pour cette commande'
                        . ($paidAt ? ' (le ' . date('d/m/Y', strtotime($paidAt)) . ')' : '') . '.']);
                    return;
                }
                if ($es !== 'livrée_confirmée') {
                    $db->rollBack();
                    echo json_encode(['success' => false, 'error' => 'Paiement de l\'artiste impossible : la commande est « ' . arkylEscrowLabel($es)
                        . ' ». Il faut d\'abord que la réception soit confirmée (par le client, ou automatiquement 5 jours après l\'envoi ou le rendez-vous).']);
                    return;
                }

                $dbOrderId = (int) $o['id'];
                $orderNum  = $o['order_number'];
                $payout    = floatval($o['artist_payout'] ?? 0);
                $shipping  = floatval($o['shipping_cost'] ?? 0);

                // Tous les artistes de la commande + leur part (au prorata de leurs œuvres)
                $artistsStmt = $db->prepare("
                    SELECT oi.artist_id, oi.artist_name, SUM(oi.price * oi.quantity) AS items_total
                    FROM order_items oi
                    WHERE oi.order_id = :oid
                    GROUP BY oi.artist_id, oi.artist_name
                ");
                $artistsStmt->execute([':oid' => $dbOrderId]);
                $allArtists = $artistsStmt->fetchAll(PDO::FETCH_ASSOC);
                if (!$allArtists) {   // ancienne commande sans lignes : un seul versement, à l'artiste de la commande
                    $allArtists = [['artist_id' => $o['artist_id'] ?? null, 'artist_name' => null, 'items_total' => 1]];
                }
                $nb       = count($allArtists);
                $sumItems = array_sum(array_map(fn($a) => floatval($a['items_total'] ?? 0), $allArtists)) ?: 1;

                $db->prepare("UPDATE orders SET escrow_status = 'fonds_libérés', status = 'Livrée', updated_at = NOW() WHERE id = :id")
                   ->execute([':id' => $dbOrderId]);
                arkylAddTimeline($db, $dbOrderId, 'Fonds libérés', "Fonds versés à l'artiste par l'admin ($paid_by)"
                    . ($payment_method ? " via $payment_method" : '') . ($payment_reference ? " — Réf: $payment_reference" : ''), 'admin');

                $insPay = $db->prepare("
                    INSERT INTO artist_payments
                        (order_id, order_number, artist_id, artist_name, amount_artwork, amount_shipping, amount_total,
                         payment_method, payment_reference, payment_note, paid_by)
                    VALUES (:oid, :onum, :aid, :aname, :amt_art, :amt_ship, :amt_total, :method, :ref, :note, :by)
                ");
                $versements = [];
                foreach ($allArtists as $art) {
                    $share     = $nb > 1 ? floatval($art['items_total'] ?? 0) / $sumItems : 1;
                    $artPayout = round($payout * $share);
                    $artShip   = $nb > 1 ? round($shipping / $nb) : $shipping;
                    $insPay->execute([
                        ':oid' => $dbOrderId, ':onum' => $orderNum, ':aid' => $art['artist_id'], ':aname' => $art['artist_name'],
                        ':amt_art' => $artPayout, ':amt_ship' => $artShip, ':amt_total' => $artPayout + $artShip,
                        ':method' => $payment_method, ':ref' => $payment_reference, ':note' => $payment_note, ':by' => $paid_by,
                    ]);
                    $versements[] = ['artist_id' => $art['artist_id'], 'artist_name' => $art['artist_name'], 'total' => $artPayout + $artShip];
                }
                $db->commit();
            } catch (Throwable $e) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                throw $e;
            }

            // Notifier chaque artiste de SON montant
            try {
                ensureNotificationsTable($db);
                $notif = $db->prepare("
                    INSERT INTO artist_notifications (artist_id, artist_name, type, order_id, order_number, title, message)
                    VALUES (:aid, :aname, 'fonds_liberes', :oid, :onum, :title, :message)
                ");
                $methodLabel = $payment_method ?: 'virement';
                $refLabel    = $payment_reference ? " (Réf: $payment_reference)" : '';
                $emailOf = $db->prepare('SELECT email FROM artists WHERE id::text = :id LIMIT 1');
                foreach ($versements as $v) {
                    $titre = '💰 Fonds virés — ' . number_format($v['total'], 0, ',', ' ') . ' FCFA';
                    $texte = "L'admin a confirmé le virement de " . number_format($v['total'], 0, ',', ' ')
                        . " FCFA pour la commande #{$orderNum} via {$methodLabel}{$refLabel}.";
                    $notif->execute([
                        ':aid' => $v['artist_id'], ':aname' => $v['artist_name'], ':oid' => $dbOrderId, ':onum' => $orderNum,
                        ':title' => $titre, ':message' => $texte,
                    ]);
                    $emailOf->execute([':id' => (string) $v['artist_id']]);
                    arkylDeliver($db, [(string) $v['artist_id']], $emailOf->fetchColumn() ?: null, $titre, $texte,
                                 true, 'fonds-' . $orderNum, (string) ($v['artist_name'] ?? ''));
                }
            } catch (Throwable $e) {
                error_log('ARKYL notification versement : ' . $e->getMessage());
            }

            echo json_encode(['success' => true, 'order_number' => $orderNum, 'amount' => array_sum(array_column($versements, 'total'))]);
            return;
        }

        // ── list_transactions (historique des virements admin) ───────
        if ($action === 'list_transactions') {
            arkylRequireAdmin();
            $limit = max(1, min(100, intval($_GET['limit'] ?? 30)));
            try {
                $db->exec("
                    CREATE TABLE IF NOT EXISTS artist_payments (
                        id SERIAL PRIMARY KEY, order_id INTEGER, order_number VARCHAR(255),
                        artist_id VARCHAR(255), artist_name VARCHAR(255),
                        amount_artwork NUMERIC(12,2) DEFAULT 0, amount_shipping NUMERIC(12,2) DEFAULT 0,
                        amount_total NUMERIC(12,2) DEFAULT 0, payment_method VARCHAR(255),
                        payment_reference VARCHAR(255), payment_note TEXT, paid_by VARCHAR(255),
                        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                    )
                ");
                $stmt = $db->prepare("
                    SELECT ap.*, o.order_number AS ord_num
                    FROM artist_payments ap
                    LEFT JOIN orders o ON o.id = ap.order_id
                    ORDER BY ap.created_at DESC
                    LIMIT :lim
                ");
                $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
                $stmt->execute();
                $txs = $stmt->fetchAll(PDO::FETCH_ASSOC);
                echo json_encode(['success' => true, 'transactions' => $txs]);
            } catch (Exception $e) {
                echo json_encode(['success' => false, 'transactions' => [], 'error' => arkylSafeError($e)]);
            }
            return;
        }

        // ── proposer_rdv (acheteur, livraison « main propre ») ───────────────
        // Le client propose un lieu + un jour/heure ; l'artiste accepte ou refuse.
        // Une nouvelle proposition après acceptation annule le code et le rendez-vous précédent.
        if ($action === 'proposer_rdv') {
            $db->beginTransaction();
            try {
                $order = arkylFindOrder($db, $body['order_id'] ?? '', true);
                if (!$order) {
                    throw new RuntimeException('Commande introuvable');
                }
                if (!arkylIsAdmin($auth) && !arkylBuyerOwnsOrder($db, $order['id'], $auth)) {
                    $db->rollBack();
                    http_response_code(403);
                    echo json_encode(['success' => false, 'error' => 'Seul l\'acheteur peut proposer un rendez-vous']);
                    return;
                }
                if (arkylLivModeCommande($order) !== 'mainpropre') {
                    throw new RuntimeException('Cette commande n\'est pas en remise en main propre.');
                }
                $es = $order['escrow_status'] ?: 'payée_en_attente';
                if (!in_array($es, ['payée_en_attente', 'expédiée'], true)) {
                    throw new RuntimeException('Impossible de proposer un rendez-vous : la commande est « ' . arkylEscrowLabel($es) . ' ».');
                }
                $lieu = arkylLivTexte($body['lieu'] ?? '', 200);
                if (mb_strlen($lieu) < 3) {
                    throw new RuntimeException('Indiquez le lieu du rendez-vous.');
                }
                $date = arkylLivDateRdv($body['date'] ?? '');
                $gps  = arkylLivGps($body['gps'] ?? '');
                $nb = $db->prepare("SELECT COUNT(*) FROM order_rdv WHERE order_id = :o AND statut = 'proposé'");
                $nb->execute([':o' => (int) $order['id']]);
                if ((int) $nb->fetchColumn() > 0) {
                    // Une seule proposition en attente : la nouvelle remplace l'ancienne
                    $db->prepare("UPDATE order_rdv SET statut = 'remplacé', answered_at = NOW() WHERE order_id = :o AND statut = 'proposé'")
                       ->execute([':o' => (int) $order['id']]);
                }
                $avaitAccepte = ($es === 'expédiée');
                if ($avaitAccepte) {
                    $db->prepare("UPDATE order_rdv SET statut = 'remplacé', answered_at = COALESCE(answered_at, NOW()) WHERE order_id = :o AND statut = 'accepté'")
                       ->execute([':o' => (int) $order['id']]);
                }
                $ins = $db->prepare("INSERT INTO order_rdv (order_id, lieu, gps, rdv_at, statut) VALUES (:o, :l, :g, :d, 'proposé') RETURNING id");
                $ins->execute([':o' => (int) $order['id'], ':l' => $lieu, ':g' => $gps ?: null, ':d' => $date]);
                $rdvId = (int) $ins->fetchColumn();
                $db->prepare("
                    UPDATE orders SET status = 'Rendez-vous proposé', escrow_status = 'payée_en_attente',
                           handover_code = NULL, handover_attempts = 0,
                           escrow_auto_release_date = NULL, shipped_at = NULL, updated_at = NOW()
                    WHERE id = :id
                ")->execute([':id' => (int) $order['id']]);
                arkylAddTimeline($db, (int) $order['id'], 'Rendez-vous proposé',
                    'Le client propose : ' . $lieu . ' — le ' . arkylLivDateLisible($date)
                    . ($avaitAccepte ? ' (remplace le rendez-vous accepté)' : ''), 'client');
                $db->commit();
            } catch (Throwable $e) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                echo json_encode(['success' => false, 'error' => arkylSafeError($e)]);
                return;
            }
            arkylNotifyOrderArtists($db, $order, 'rdv_propose', '🤝 Rendez-vous proposé — Commande #' . $order['order_number'],
                'Le client propose de récupérer son œuvre à « ' . $lieu . ' » le ' . arkylLivDateLisible($date)
                . ($gps ? ' (position : ' . arkylLivLienCarte($gps) . ')' : '')
                . '. Acceptez ou refusez dans « Mes commandes ».');
            echo json_encode(['success' => true, 'rdv_id' => $rdvId, 'order_number' => $order['order_number']]);
            return;
        }

        // ── repondre_rdv (artiste) : accepter → code de remise ; refuser → le client repropose ──
        if ($action === 'repondre_rdv') {
            $accepter = filter_var($body['accepter'] ?? false, FILTER_VALIDATE_BOOLEAN);
            $message  = arkylLivTexte($body['message'] ?? '', 300);
            $db->beginTransaction();
            try {
                $order = arkylFindOrder($db, $body['order_id'] ?? '', true);
                if (!$order) {
                    throw new RuntimeException('Commande introuvable');
                }
                if (!arkylIsAdmin($auth) && !arkylArtistOwnsOrder($db, $order['id'], $auth)) {
                    $db->rollBack();
                    http_response_code(403);
                    echo json_encode(['success' => false, 'error' => 'Accès non autorisé à cette commande']);
                    return;
                }
                if (($order['escrow_status'] ?: 'payée_en_attente') !== 'payée_en_attente') {
                    throw new RuntimeException('Cette commande n\'attend pas de réponse (état : ' . arkylEscrowLabel($order['escrow_status']) . ').');
                }
                $st = $db->prepare("SELECT * FROM order_rdv WHERE id = :r AND order_id = :o AND statut = 'proposé' FOR UPDATE");
                $st->execute([':r' => (int) ($body['rdv_id'] ?? 0), ':o' => (int) $order['id']]);
                $rdv = $st->fetch(PDO::FETCH_ASSOC);
                if (!$rdv) {
                    throw new RuntimeException('Cette proposition n\'est plus en attente (le client en a peut-être fait une nouvelle). Rechargez la page.');
                }
                $code = null;
                if ($accepter) {
                    if (strtotime((string) $rdv['rdv_at']) < time() - 3600) {
                        throw new RuntimeException('Ce rendez-vous est déjà passé : demandez au client d\'en proposer un autre.');
                    }
                    $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
                    $db->prepare("UPDATE order_rdv SET statut = 'accepté', message = :m, answered_at = NOW() WHERE id = :r")
                       ->execute([':m' => $message ?: null, ':r' => (int) $rdv['id']]);
                    $db->prepare("
                        UPDATE orders SET status = 'Rendez-vous confirmé', escrow_status = 'expédiée',
                               handover_code = :c, handover_attempts = 0, shipped_at = NOW(),
                               escrow_auto_release_date = (:d)::timestamptz + INTERVAL '" . ARKYL_DELAI_RECEPTION_JOURS . " days',
                               updated_at = NOW()
                        WHERE id = :id
                    ")->execute([':c' => $code, ':d' => $rdv['rdv_at'], ':id' => (int) $order['id']]);
                    arkylAddTimeline($db, (int) $order['id'], 'Rendez-vous confirmé',
                        'L\'artiste accepte le rendez-vous : ' . $rdv['lieu'] . ' — le ' . arkylLivDateLisible($rdv['rdv_at'])
                        . ($message ? ' — « ' . $message . ' »' : ''), 'artist');
                } else {
                    $db->prepare("UPDATE order_rdv SET statut = 'refusé', message = :m, answered_at = NOW() WHERE id = :r")
                       ->execute([':m' => $message ?: null, ':r' => (int) $rdv['id']]);
                    $db->prepare("UPDATE orders SET status = 'Rendez-vous à fixer', updated_at = NOW() WHERE id = :id")
                       ->execute([':id' => (int) $order['id']]);
                    arkylAddTimeline($db, (int) $order['id'], 'Rendez-vous refusé',
                        'L\'artiste ne peut pas à ce moment-là' . ($message ? ' — « ' . $message . ' »' : '') . '. Le client peut proposer un autre rendez-vous.', 'artist');
                }
                $db->commit();
            } catch (Throwable $e) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                echo json_encode(['success' => false, 'error' => arkylSafeError($e)]);
                return;
            }
            $quand = arkylLivDateLisible($rdv['rdv_at']);
            if ($accepter) {
                arkylNotifyClient($db, $order, 'rdv_accepte', '🤝 Rendez-vous confirmé',
                    'L\'artiste vous attend à « ' . $rdv['lieu'] . ' » le ' . $quand . ($message ? ' (« ' . $message . ' »)' : '')
                    . '. Au moment de la remise, l\'artiste vous donnera un code à 6 chiffres : tapez-le dans « Mes commandes » pour confirmer la réception.');
                arkylNotifyOrderArtists($db, $order, 'rdv_code', '🔑 Code de remise — Commande #' . $order['order_number'],
                    'Rendez-vous confirmé le ' . $quand . ' à « ' . $rdv['lieu'] . ' ». Votre code de remise : ' . $code
                    . '. Donnez-le au client seulement quand il a l\'œuvre en main.');
                arkylNotifyAdmins($db, '🤝 Remise en main propre fixée — ' . $order['order_number'],
                    'Rendez-vous accepté par l\'artiste : ' . $rdv['lieu'] . ', le ' . $quand . '.', false, 'rdv-' . $order['order_number']);
            } else {
                arkylNotifyClient($db, $order, 'rdv_refuse', '📅 Proposez un autre rendez-vous',
                    'L\'artiste ne peut pas le ' . $quand . ' à « ' . $rdv['lieu'] . ' »' . ($message ? ' : « ' . $message . ' »' : '')
                    . '. Proposez un autre lieu ou une autre heure dans « Mes commandes ».');
            }
            echo json_encode(['success' => true, 'accepte' => $accepter, 'code' => $code, 'order_number' => $order['order_number']]);
            return;
        }

        // ── interrompre_livraison (admin bloque la procédure : litige) ───────
        if ($action === 'interrompre_livraison') {
            arkylRequireAdmin();
            $raison = trim((string) ($body['raison'] ?? '')) ?: "Litige en cours — procédure bloquée par l'admin";
            $order  = arkylFindOrder($db, $body['order_id'] ?? '');
            if (!$order) {
                echo json_encode(['success' => false, 'error' => 'Commande introuvable']);
                return;
            }
            $es = $order['escrow_status'] ?? '';
            if (!in_array($es, ['payée_en_attente', 'expédiée', 'livrée_confirmée'], true)) {
                echo json_encode(['success' => false, 'error' => 'Litige impossible : la commande est « ' . arkylEscrowLabel($es) . ' ».']);
                return;
            }
            $db->prepare("UPDATE orders SET escrow_status = 'litige', status = 'En litige', updated_at = NOW() WHERE id = :id")
               ->execute([':id' => (int) $order['id']]);
            arkylAddTimeline($db, (int) $order['id'], 'En litige', "Procédure interrompue par l'admin : $raison", 'admin');
            arkylNotifyOrderArtists($db, $order, 'litige', '⚠️ Livraison interrompue — Commande #' . $order['order_number'],
                "L'admin a interrompu la procédure de la commande #{$order['order_number']}. Raison : {$raison}. Les fonds restent bloqués jusqu'à résolution.");
            arkylNotifyClient($db, $order, 'litige', '⚠️ Commande en cours d\'examen',
                "Votre commande {$order['order_number']} est en cours d'examen par ARKYL. Raison : {$raison}. Les fonds restent sécurisés.");
            echo json_encode(['success' => true, 'order_number' => $order['order_number']]);
            return;
        }

        // ── create : rattrapage APRÈS paiement (le webhook Stripe est la voie principale) ──
        // Une commande n'est créée que si Stripe confirme que la session est PAYÉE.
        if ($action === 'create') {
            $sid = trim((string) ($body['stripe_session_id'] ?? ''));
            if ($sid === '' || strpos($sid, 'cs_') !== 0) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Commande impossible sans paiement Stripe confirmé (stripe_session_id requis).']);
                return;
            }
            if (!class_exists('\\Stripe\\Stripe')) {
                throw new Exception('Service de paiement indisponible.');
            }
            arkylConfigureStripe();
            try {
                $cs = \Stripe\Checkout\Session::retrieve($sid);
            } catch (\Throwable $se) {
                error_log('ARKYL create — session Stripe introuvable : ' . $se->getMessage());
                http_response_code(404);
                echo json_encode(['success' => false, 'error' => 'Session de paiement introuvable.']);
                return;
            }
            if (($cs->payment_status ?? '') !== 'paid') {
                http_response_code(402);
                echo json_encode(['success' => false, 'error' => 'Paiement non confirmé.']);
                return;
            }
            $buyer = (string) ($cs->metadata->user_id ?? $cs->client_reference_id ?? '');
            if (!arkylIsAdmin($auth) && !arkylOwnsId($auth, $buyer)) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Cette commande ne vous appartient pas.']);
                return;
            }
            $res = arkylCreateOrderFromSession($db, $cs);
            if ($res['status'] === 'skipped') {
                echo json_encode(['success' => false, 'error' => 'Commande non créée (' . ($res['reason'] ?? 'inconnu') . ').']);
                return;
            }
            echo json_encode([
                'success'      => true,
                'order_id'     => $res['order_id'],
                'order_number' => $res['order_number'],
                'info'         => $res['status'] === 'exists' ? 'already_exists' : 'created',
            ]);
            return;
        }

        echo json_encode(['success' => false, 'error' => "Action '$action' inconnue"]);

    } catch (Exception $e) {
        error_log('❌ api_commandes POST : ' . $e->getMessage());
        echo json_encode(['success' => false, 'error' => arkylSafeError($e)]);
    }
}

// ═══════════════════════════════════════════════════════════════════
// POST — Webhook Stripe (signature vérifiée)
// ═══════════════════════════════════════════════════════════════════
function handleStripeWebhook() {
    arkylConfigureStripe();
    $endpoint_secret = getenv('STRIPE_WEBHOOK_SECRET') ?: 'whsec_yjPEMxUgwPmuDWvS48z4fFQz7PpqcLaP';

    $payload    = @file_get_contents('php://input');
    $sig_header = $_SERVER['HTTP_STRIPE_SIGNATURE'] ?? '';

    try {
        $event = \Stripe\Webhook::constructEvent($payload, $sig_header, $endpoint_secret);
    } catch (\UnexpectedValueException $e) {
        http_response_code(400); exit();
    } catch (\Stripe\Exception\SignatureVerificationException $e) {
        http_response_code(400); exit();
    }

    if ($event->type !== 'checkout.session.completed') {
        http_response_code(200);
        echo json_encode(['received' => true]);
        exit();
    }

    $session = $event->data->object;

    try {
        $db  = getDatabase();
        $res = arkylCreateOrderFromSession($db, $session);
        error_log('ARKYL webhook (api_commandes) : ' . json_encode($res));
    } catch (Throwable $e) {
        error_log('❌ Webhook ARKYL — erreur : ' . $e->getMessage());
    }
    // Toujours répondre 200 à Stripe (sinon il rejoue l'événement en boucle)
    http_response_code(200);
    echo json_encode(['received' => true]);
}

// ═══════════════════════════════════════════════════════════════════
// Cycle de vie d'une commande (séquestre) — règles communes
//
//   payée_en_attente ──(artiste expédie / rendez-vous accepté)──▶ expédiée ──(client confirme, ou 5 j sans réclamation)──▶
//   livrée_confirmée ──(admin verse l'artiste, une seule fois)──▶ fonds_libérés
//
//   payée_en_attente / expédiée / litige ──(artiste ou admin annule)──▶ annulée_a_rembourser
//   annulée_a_rembourser / refusée (ancien) / litige ──(admin rembourse le client)──▶ remboursée
// ═══════════════════════════════════════════════════════════════════

/** Libellé lisible d'un état de séquestre (messages d'erreur). */
function arkylEscrowLabel(?string $es): string {
    $labels = [
        'payée_en_attente'     => 'payée, en attente d\'expédition',
        'expédiée'             => 'expédiée',
        'livrée_confirmée'     => 'réception confirmée',
        'fonds_libérés'        => 'artiste déjà payé',
        'litige'               => 'en litige',
        'annulée_a_rembourser' => 'annulée, remboursement à faire',
        'refusée'              => 'annulée, remboursement à faire',
        'remboursée'           => 'client remboursé',
    ];
    return $labels[$es ?? ''] ?? (string) $es;
}

/** Colonnes ajoutées pour l'annulation, le remboursement et les dates d'étapes (contrôle en une requête). */
function arkylEnsureOrderColumns(PDO $db): void {
    static $done = false;
    if ($done || arkylOnceDone('order_columns')) {
        return;
    }
    $wanted = [
        'cancel_reason'    => 'TEXT',
        'cancelled_by'     => 'VARCHAR(20)',
        'cancelled_at'     => 'TIMESTAMPTZ',
        'refund_method'    => 'VARCHAR(30)',
        'refund_reference' => 'VARCHAR(255)',
        'refund_id'        => 'VARCHAR(255)',
        'refund_amount'    => 'NUMERIC(12,2)',
        'refunded_at'      => 'TIMESTAMPTZ',
        'shipped_at'       => 'TIMESTAMPTZ',
        'delivered_at'     => 'TIMESTAMPTZ',
    ];
    $have = $db->query("SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'orders'")
               ->fetchAll(PDO::FETCH_COLUMN);
    foreach ($wanted as $col => $ddl) {
        if (!in_array($col, $have, true)) {
            $db->exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS $col $ddl");
        }
    }
    $db->exec("
        CREATE TABLE IF NOT EXISTS artist_payments (
            id SERIAL PRIMARY KEY, order_id INTEGER, order_number VARCHAR(255),
            artist_id VARCHAR(255), artist_name VARCHAR(255),
            amount_artwork NUMERIC(12,2) DEFAULT 0, amount_shipping NUMERIC(12,2) DEFAULT 0,
            amount_total NUMERIC(12,2) DEFAULT 0, payment_method VARCHAR(255),
            payment_reference VARCHAR(255), payment_note TEXT, paid_by VARCHAR(255),
            created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        )
    ");
    $done = true;
    arkylOnceMark('order_columns');
}

/** Commande par identifiant numérique OU numéro (ARKYL-…). $forUpdate : verrou pendant une transaction. */
function arkylFindOrder(PDO $db, $ref, bool $forUpdate = false): ?array {
    $ref = trim((string) $ref);
    if ($ref === '') {
        return null;
    }
    $st = $db->prepare('SELECT * FROM orders WHERE id::text = :r1 OR order_number = :r2 LIMIT 1' . ($forUpdate ? ' FOR UPDATE' : ''));
    $st->execute([':r1' => $ref, ':r2' => $ref]);
    $o = $st->fetch(PDO::FETCH_ASSOC);
    return $o ?: null;
}

function arkylAddTimeline(PDO $db, int $orderId, string $status, string $note, string $role): void {
    $db->prepare("INSERT INTO order_timeline (order_id, status, note, updated_by_role) VALUES (:oid, :st, :note, :role)")
       ->execute([':oid' => $orderId, ':st' => $status, ':note' => $note, ':role' => $role]);
}

/**
 * Libération automatique promise aux clients et aux artistes : 5 jours après l'envoi (ou le rendez-vous) sans
 * réclamation, la réception est considérée comme confirmée (l'artiste peut alors être payé).
 * Appelée à chaque consultation de la liste des commandes (pas de tâche planifiée sur l'hébergement).
 */
function arkylAutoReleaseExpired(PDO $db): void {
    try {
        $st = $db->query("
            UPDATE orders SET escrow_status = 'livrée_confirmée', status = 'Livrée',
                   delivered_at = NOW(), updated_at = NOW()
            WHERE escrow_status = 'expédiée'
              AND escrow_auto_release_date IS NOT NULL AND escrow_auto_release_date < NOW()
            RETURNING id, order_number, user_id, shipping_mode, shipping_name
        ");
        $j = ARKYL_DELAI_RECEPTION_JOURS;
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $o) {
            $apres = arkylLivModeCommande($o) === 'mainpropre' ? 'le rendez-vous' : 'l\'envoi';
            arkylAddTimeline($db, (int) $o['id'], 'Livrée',
                "Réception confirmée automatiquement : $j jours après $apres sans réclamation du client", 'system');
            arkylNotifyOrderArtists($db, $o, 'reception_confirmed', '📬 Réception confirmée (automatique)',
                "Aucune réclamation $j jours après $apres de la commande #" . $o['order_number'] . ' : l\'administrateur va vous verser vos fonds.');
            arkylNotifyClient($db, $o, 'delivered', '📬 Commande ' . $o['order_number'] . ' clôturée',
                "Sans réclamation de votre part $j jours après $apres, la réception de votre commande est considérée comme confirmée. Merci pour votre achat !");
            arkylNotifyAdmins($db, '💰 Artiste à payer — ' . $o['order_number'],
                "Réception confirmée automatiquement ($j jours sans réclamation) : versez sa part à l'artiste depuis la trésorerie.",
                true, 'a_payer-' . $o['order_number']);
        }
    } catch (Throwable $e) {
        error_log('ARKYL libération automatique : ' . $e->getMessage());
    }
}

// ═══════════════════════════════════════════════════════════════════
// Configuration Stripe + contrôles d'appartenance d'une commande
// ═══════════════════════════════════════════════════════════════════
function arkylConfigureStripe() {
    \Stripe\Stripe::setApiKey(getenv('STRIPE_SECRET_KEY') ?: 'sk_test_51T2gpFF55lBdracChUzrVSa166Skh4ob49dtF3j0pa27zcWMk1YLnvt5Wz788K7O0CpIMJPMZcaKDqG241vgQ8tj00EY87nxyZ');
    // Tests automatiques uniquement : serveur Stripe simulé (variable jamais définie en production)
    if (getenv('STRIPE_API_BASE')) {
        \Stripe\Stripe::$apiBase = getenv('STRIPE_API_BASE');
    }
}

/** L'utilisateur connecté est-il l'un des artistes de cette commande ? */
function arkylArtistOwnsOrder(PDO $db, $orderRef, array $auth): bool {
    $orderRef = (string) $orderRef;
    if ($orderRef === '') {
        return false;
    }
    $conds  = [];
    $params = [':ref1' => $orderRef, ':ref2' => $orderRef];
    foreach (array_values($auth['ids']) as $i => $id) {
        $conds[] = "oi.artist_id = :a$i";
        $params[":a$i"] = (string) $id;
    }
    foreach (array_values($auth['names']) as $i => $n) {
        $conds[] = "LOWER(oi.artist_name) = LOWER(:n$i)";
        $params[":n$i"] = (string) $n;
    }
    if (!$conds) {
        return false;
    }
    $st = $db->prepare("SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                        WHERE (o.id::text = :ref1 OR o.order_number = :ref2) AND (" . implode(' OR ', $conds) . ") LIMIT 1");
    $st->execute($params);
    return (bool) $st->fetchColumn();
}

/** L'utilisateur connecté est-il l'acheteur de cette commande ? */
function arkylBuyerOwnsOrder(PDO $db, $orderRef, array $auth): bool {
    $orderRef = (string) $orderRef;
    if ($orderRef === '') {
        return false;
    }
    $st = $db->prepare('SELECT user_id FROM orders WHERE id::text = :ref1 OR order_number = :ref2 LIMIT 1');
    $st->execute([':ref1' => $orderRef, ':ref2' => $orderRef]);
    $uid = $st->fetchColumn();
    return $uid !== false && arkylOwnsId($auth, $uid);
}
