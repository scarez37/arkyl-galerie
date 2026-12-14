
ARKYL — galerie d'art africaine
Galerie en ligne : les artistes publient leurs œuvres, les acheteurs commandent (paiement par carte via Stripe, fonds conservés en séquestre jusqu'à la réception).

Architecture
Élément	Technologie
Site (front)	HTML / CSS / JavaScript (index.html, app.js, style.css), PWA installable
API	PHP 8 (api_*.php, auth.php, webhook_stripe.php)
Base de données	PostgreSQL hébergé chez Supabase (supabase/schema.sql)
Paiement	Stripe Checkout + webhook
Connexion	Google Sign-In vérifié par le serveur + mot de passe artiste, jeton signé (auth_helper.php)
Hébergement	API : Render / Railway (Docker) · Front : Vercel (réécrit les .php vers l'API)
Variables d'environnement
Voir .env.example. Les principales : SUPABASE_DB_URL, AUTH_SECRET, ADMIN_EMAILS, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, APP_URL, ALLOWED_ORIGINS.

Ne mettez jamais de mot de passe, de clé ou de jeton dans le code ni sur GitHub.

Images
Les images sont réduites dans le navigateur avant tout envoi (ArkylImages dans app.js : 2000 px maximum pour les œuvres, WebP ou JPEG de bonne qualité, jusqu'à 60 Mo en entrée), puis envoyées sur Cloudinary : la base ne garde qu'une adresse. Si Cloudinary est injoignable, l'image déjà réduite est enregistrée en base. Le serveur refuse toute image trop lourde (constantes ARKYL_MAX_IMG_* de bootstrap.php). Dans les listes, la galerie utilise des miniatures Cloudinary ; l'API ne renvoie plus toutes les photos de toutes les œuvres (?full=1 ou ?artwork_id= pour tout obtenir).
Publication
Rien n'est annoncé « publié » avant que le serveur l'ait accepté (œuvres, profil, publications, actualités) ; en cas d'échec, un message clair s'affiche et la fenêtre reste ouverte.
Notifications
À chaque étape d'une commande (paiement, expédition, réception, paiement de l'artiste, annulation, remboursement), le client, l'artiste et l'admin sont prévenus dans l'application (cloche), sur leur téléphone (Web Push, après « 🔔 Activer les notifications » ; sur iPhone, l'application doit d'abord être ajoutée à l'écran d'accueil) et par e-mail (service Brevo : BREVO_API_KEY + MAIL_FROM). Code : push_helper.php, mail_helper.php, notify_helpers.php, api_push.php.
Mettre en route
Migrer / créer la base : docs/MIGRATION_SUPABASE.md
Local (avec PHP installé) :
composer install
export SUPABASE_DB_URL='postgresql://…'  AUTH_SECRET="$(openssl rand -hex 32)"  ARKYL_DEV=1
php -S 127.0.0.1:8000 router.php
Docker : docker build -t arkyl . && docker run -p 8080:80 -e SUPABASE_DB_URL=… -e AUTH_SECRET=… arkyl
Sécurité (résumé)
Les droits (administrateur, artiste, propriétaire d'une commande/œuvre) sont décidés par le serveur à partir d'un jeton signé — jamais par ce qu'envoie le navigateur.
Les administrateurs sont les e-mails Google vérifiés listés dans ADMIN_EMAILS.
Tous les textes saisis par les utilisateurs sont échappés avant affichage (escapeHtml dans app.js).
CORS limité aux origines autorisées ; aucune erreur technique n'est renvoyée au navigateur.
Les tables Supabase sont verrouillées (RLS) : seul le serveur PHP y accède.
Détail des corrections : docs/CORRECTIONS_SECURITE.md.

