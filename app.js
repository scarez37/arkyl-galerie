// ============ SÉCURITÉ : échappement des textes saisis par les utilisateurs ============
// Tout texte venant d'un utilisateur (titre d'œuvre, nom d'artiste, bio, commentaire…) doit
// passer par escapeHtml() avant d'être inséré dans du HTML (innerHTML, gabarits `...`),
// sinon un visiteur malveillant peut y glisser du code qui s'exécute chez les autres.
function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}
// Valeur placée dans un gestionnaire HTML : onclick="fonction('${escapeJsAttr(x)}')"
function escapeJsAttr(value) {
    return escapeHtml(String(value ?? '').replace(/[\\'"<>&\n\r\u2028\u2029]/g, function (c) {
        return '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0');
    }));
}
// Adresse (href) : seuls http(s), mailto, tel et les chemins relatifs sont acceptés
function safeUrl(value) {
    const v = String(value ?? '').trim();
    return /^(https?:\/\/|mailto:|tel:|\/|\.\/|#|data:image\/|data:application\/pdf)/i.test(v) ? v : (v === '' ? '' : 'https://' + v.replace(/^[a-z][a-z0-9+.-]*:/i, ''));
}

// enterGallery définie dans index.html (inline) pour être disponible immédiatement
        // app.js enrichit la fonction après son chargement (defer)
        (function() {
            const _origEnter = window.enterGallery;
            window.enterGallery = function() {
                const introPage = document.getElementById('intro-page');
                const mainContent = document.getElementById('main-content');
                if (!introPage || !mainContent) return;
                introPage.classList.add('fade-out');
                setTimeout(function() {
                    introPage.style.display = 'none';
                    mainContent.classList.add('visible');
                    if (typeof init === 'function') init();
                }, 600);
            };
        })();

        // ======================== SERVICE WORKER (SIMPLE) ========================
        // Enregistrement basique du SW pour la PWA
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('/service-worker.js', { scope: '/' })
                .then(reg => {
                    console.log('✅ Service Worker enregistré');
                    // Vérifier les updates toutes les heures
                    setInterval(() => reg.update(), 3600000);
                })
                .catch(err => console.warn('⚠️ Service Worker échoué:', err));
        }

        // INSTALLER L'APPLICATION : voir pwa-install.js (chargé en tête de page, avant ce fichier)

        // ======================== HORS CONNEXION ========================
        // Sans réseau, l'appli s'ouvre quand même (pages gardées par le service worker) ; un bandeau l'explique
        // et la galerie se recharge toute seule quand la connexion revient.
        (function () {
            function render() {
                let el = document.getElementById('arkylOfflineBar');
                if (navigator.onLine !== false) { if (el) el.remove(); return; }
                if (el) return;
                el = document.createElement('div');
                el.id = 'arkylOfflineBar';
                el.className = 'arkyl-offline-bar';
                el.setAttribute('role', 'status');
                el.textContent = '📡 Pas de connexion internet. Les œuvres s\'afficheront dès le retour du réseau.';
                document.body.appendChild(el);
            }
            window.addEventListener('offline', render);
            window.addEventListener('online', () => {
                render();
                if (typeof showToast === 'function') showToast('✅ Connexion rétablie');
                if (!(window.toutesLesOeuvres && window.toutesLesOeuvres.length) && typeof chargerLaVraieGalerie === 'function') {
                    window._galerieEnCours = false;
                    chargerLaVraieGalerie();
                }
            });
            if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
            else render();
        })();

        // ======================== NOTIFICATIONS SUR LE TÉLÉPHONE (Web Push) ========================
        // Une fois activées sur un appareil, l'artiste, le client et l'admin y reçoivent les étapes des
        // commandes (même application fermée), en plus de la cloche de l'application et des e-mails.
        window.ArkylPush = (function () {
            const API = '/api_push.php';
            const KEY_STORE = 'arkyl_push_key';
            const LATER_STORE = 'arkyl_push_banner_later';
            const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
            const isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

            function supported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
            /** 'default' | 'granted' | 'denied' | 'ios-install' (iPhone : installer l'appli d'abord) | 'unsupported' */
            function state() {
                if (!supported()) return (isIOS && !isStandalone) ? 'ios-install' : 'unsupported';
                return Notification.permission;
            }
            function ls(k, v) {
                try {
                    if (v === undefined) return localStorage.getItem(k);
                    if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
                } catch (e) { return null; }
            }
            function b64ToBytes(b64u) {
                const raw = atob((b64u + '='.repeat((4 - b64u.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
                return Uint8Array.from(raw, c => c.charCodeAt(0));
            }
            // Le serveur (offre gratuite) s'endort après 15 min sans visite et met jusqu'à une minute
            // à repartir : pendant ce temps, on reçoit une page d'attente (HTML) au lieu de données.
            // On patiente (jusqu'à 90 s) au lieu d'afficher une erreur technique incompréhensible.
            async function appel(url, opts) {
                const debut = Date.now();
                let prevenu = false, essai = 0;
                for (;;) {
                    try {
                        const r = await fetch(url, opts);
                        const texte = await r.text();
                        let d = null;
                        try { d = JSON.parse(texte); } catch (e) { /* page d'attente, pas des données */ }
                        if (d && typeof d === 'object') return d;
                    } catch (e) { /* réseau coupé ou serveur injoignable */ }
                    if (navigator.onLine === false) throw new Error('pas de connexion internet');
                    if (Date.now() - debut > 90000) throw new Error('connexion impossible pour le moment. Réessayez dans une minute');
                    if (!prevenu) { prevenu = true; showToast('⏳ Chargement en cours… Merci de patienter.'); }
                    essai++;
                    await new Promise(res => setTimeout(res, Math.min(2000 * essai, 8000)));
                }
            }
            async function serverKey() {
                const d = await appel(API + '?action=public_key');
                if (!d.success || !d.key) throw new Error('clé du serveur indisponible');
                return d.key;
            }
            async function registration() {
                const reg = (await navigator.serviceWorker.getRegistration('/')) || (await navigator.serviceWorker.register('/service-worker.js', { scope: '/' }));
                await navigator.serviceWorker.ready;
                return reg;
            }
            async function subscription(reg, key) {
                let sub = await reg.pushManager.getSubscription();
                // Clé du serveur changée : l'ancien abonnement ne fonctionne plus, on le refait
                if (sub && ls(KEY_STORE) && ls(KEY_STORE) !== key) { try { await sub.unsubscribe(); } catch (e) {} sub = null; }
                if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
                ls(KEY_STORE, key);
                return sub;
            }
            async function save(sub) {
                const d = await appel(API + '?action=subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON() }) });
                if (!d.success) throw new Error(d.error || d.message || 'enregistrement refusé');
            }

            /** « Activer » : autorisation du téléphone puis abonnement de cet appareil. */
            async function enable() {
                const s = state();
                if (s === 'ios-install') { showToast('📱 Sur iPhone : touchez Partager ⬆️ puis « Sur l\'écran d\'accueil », ouvrez ARKYL depuis l\'icône, puis activez les notifications.'); return false; }
                if (s === 'unsupported') { showToast('⚠️ Ce navigateur ne gère pas les notifications. Utilisez Chrome, ou installez l\'application.'); return false; }
                if (!currentUser) { showToast('🔐 Connectez-vous d\'abord pour recevoir vos notifications.'); return false; }
                try {
                    const perm = await Notification.requestPermission();
                    if (perm !== 'granted') {
                        showToast(perm === 'denied' ? '🔕 Notifications bloquées : autorisez-les dans les réglages du navigateur pour ce site.' : '🔕 Notifications non activées.');
                        refreshUI();
                        return false;
                    }
                    await save(await subscription(await registration(), await serverKey()));
                    hideBanner();
                    refreshUI();
                    showToast('🔔 Notifications activées sur cet appareil !');
                    fetch(API + '?action=test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
                    return true;
                } catch (e) {
                    console.warn('Notifications :', e);
                    showToast('❌ Activation impossible : ' + (e.message || e));
                    return false;
                }
            }

            async function disable() {
                try {
                    const reg = await navigator.serviceWorker.getRegistration('/');
                    const sub = reg && await reg.pushManager.getSubscription();
                    if (sub) {
                        await fetch(API + '?action=unsubscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
                        await sub.unsubscribe();
                    }
                } catch (e) { /* rien à faire */ }
                refreshUI();
                showToast('🔕 Notifications désactivées sur cet appareil.');
            }

            /** Connexion : rattache l'appareil à la personne (déjà autorisé) ou propose d'activer. */
            async function onLogin() {
                refreshUI();
                const s = state();
                if (s === 'granted') {
                    try { await save(await subscription(await registration(), await serverKey())); }
                    catch (e) { console.warn('Notifications (rattachement) :', e); }
                } else if (s === 'default' || s === 'ios-install') {
                    maybeShowBanner();
                }
            }

            /** Déconnexion : cet appareil ne reçoit plus les messages de cette personne. */
            function onLogout() {
                try {
                    hideBanner();
                    if (!supported() || Notification.permission !== 'granted') return;
                    const token = window.ArkylAPI && window.ArkylAPI.getToken();   // lu AVANT que la session soit effacée
                    if (!token) return;
                    navigator.serviceWorker.getRegistration('/')
                        .then(reg => reg && reg.pushManager.getSubscription())
                        .then(sub => sub && fetch(API + '?action=unsubscribe', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                            body: JSON.stringify({ endpoint: sub.endpoint })
                        }))
                        .catch(() => {});
                } catch (e) { /* rien à faire */ }
            }

            function hideBanner() { const b = document.getElementById('arkylPushBanner'); if (b) b.remove(); }

            function maybeShowBanner() {
                if (!currentUser || document.getElementById('arkylPushBanner')) return;
                const later = parseInt(ls(LATER_STORE) || '0', 10);
                if (later && Date.now() - later < 7 * 86400000) return;   // « Plus tard » : reproposé dans 7 jours
                const s = state();
                if (s !== 'default' && s !== 'ios-install') return;
                const msg = s === 'ios-install'
                    ? 'Sur iPhone : touchez Partager ⬆️ puis « Sur l\'écran d\'accueil », ouvrez ARKYL depuis l\'icône et activez les notifications.'
                    : currentUser.isAdmin ? 'Soyez prévenu(e) ici des nouvelles commandes, des remboursements et des paiements d\'artistes à faire.'
                    : currentUser.isArtist ? 'Soyez prévenu(e) ici dès qu\'un client commande une de vos œuvres, puis à chaque étape jusqu\'à la livraison.'
                    : 'Suivez vos commandes ici : paiement confirmé, expédition, livraison, remboursement.';
                const el = document.createElement('div');
                el.id = 'arkylPushBanner';
                el.setAttribute('role', 'dialog');
                el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(16px + env(safe-area-inset-bottom, 0px));z-index:9998;max-width:520px;margin:0 auto;background:#241c17;color:#fff;border:1px solid rgba(212,175,55,0.5);border-radius:16px;padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,0.35);font-size:14px;line-height:1.5;';
                el.innerHTML = '<div style="font-weight:700;margin-bottom:6px;">🔔 Notifications sur ce téléphone</div>'
                    + '<div style="opacity:0.88;">' + escapeHtml(msg) + '</div>'
                    + '<div style="display:flex;gap:10px;margin-top:12px;justify-content:flex-end;">'
                    + '<button type="button" data-later style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:8px 14px;cursor:pointer;">Plus tard</button>'
                    + (s === 'ios-install' ? '' : '<button type="button" data-ok style="background:#c46a4b;color:#fff;border:none;border-radius:10px;padding:8px 16px;font-weight:700;cursor:pointer;">Activer</button>')
                    + '</div>';
                el.querySelector('[data-later]').onclick = () => { ls(LATER_STORE, String(Date.now())); hideBanner(); };
                const ok = el.querySelector('[data-ok]');
                if (ok) ok.onclick = () => enable();
                document.body.appendChild(el);
            }

            /** Entrée « Notifications » du menu utilisateur. */
            function refreshUI() {
                const item = document.getElementById('pushMenuBtn');
                const label = document.getElementById('pushMenuLabel');
                if (!item || !label) return;
                item.style.display = currentUser ? 'flex' : 'none';
                const s = state();
                label.textContent = s === 'granted' ? 'Notifications activées ✓' : s === 'denied' ? 'Notifications bloquées' : 'Activer les notifications';
            }

            async function menuClick() {
                const dd = document.getElementById('userMenuDropdown');
                if (dd) dd.classList.remove('show');
                const s = state();
                if (s === 'granted') {
                    const reg = await navigator.serviceWorker.getRegistration('/');
                    const sub = reg && await reg.pushManager.getSubscription();
                    if (sub) {
                        if (confirm('Les notifications sont activées sur cet appareil.\n\nVoulez-vous les désactiver ?')) await disable();
                        return;
                    }
                }
                if (s === 'denied') {
                    showToast('🔕 Notifications bloquées : autorisez-les dans les réglages du navigateur (cadenas 🔒 à côté de l\'adresse), puis réessayez.');
                    return;
                }
                await enable();
            }

            /** Propose les notifications (après un abonnement à un artiste, par exemple). */
            function suggest() { try { localStorage.removeItem(LATER_STORE); } catch (e) {} maybeShowBanner(); }

            return { supported, state, enable, disable, onLogin, onLogout, refreshUI, menuClick, suggest };
        })();

        // Clic sur une notification ou un e-mail : /?ouvrir=commandes → la page des commandes de la personne
        (function () {
            let params;
            try { params = new URLSearchParams(window.location.search); } catch (e) { return; }
            const ouvrir = params.get('ouvrir');
            if (!ouvrir) return;
            try { history.replaceState(null, '', window.location.pathname); } catch (e) { /* ignoré */ }
            // Venu d'une notification ou d'un raccourci de l'icône : on passe l'écran d'accueil animé
            if (['oeuvre', 'artistes', 'bolia', 'commandes', 'message'].indexOf(ouvrir) !== -1) {
                const intro = document.getElementById('intro-page');
                const main = document.getElementById('main-content');
                if (intro) intro.style.display = 'none';
                if (main) main.classList.add('visible');
            }
            // Nouvelle œuvre / publication d'un artiste suivi, Galerie BOLIA
            if (ouvrir === 'oeuvre' || ouvrir === 'artistes' || ouvrir === 'bolia') {
                const id = parseInt(params.get('id') || '0', 10);
                window.addEventListener('load', () => setTimeout(() => {
                    if (ouvrir === 'oeuvre' && id) viewProductDetailFromAPI(id);
                    else navigateTo(ouvrir === 'bolia' ? 'bolia' : 'myArtists');
                }, 1500));
                return;
            }
            // Message de l'équipe ARKYL (notification envoyée par l'administrateur)
            if (ouvrir === 'message') {
                const id = parseInt(params.get('id') || '0', 10);
                window.addEventListener('load', () => setTimeout(() => {
                    if (window.ArkylMessages && id) window.ArkylMessages.openById(id);
                }, 1200));
                return;
            }
            if (ouvrir !== 'commandes') return;
            window.addEventListener('load', () => setTimeout(() => {
                if (!currentUser) { showToast('🔐 Connectez-vous pour voir vos commandes.'); return; }
                if (currentUser.isAdmin) navigateTo('adminOrders');
                else if (currentUser.isArtist && typeof goToArtistSpace === 'function') {
                    Promise.resolve(goToArtistSpace()).then(() => setTimeout(() => showArtistSection('sales'), 500));
                } else navigateTo('orders');
            }, 1500));
        })();

        // ── FIX : Favicon dynamique — évite le 404 serveur ──
        (function injectFavicon() {
            if (document.querySelector('link[rel="icon"]')) return;
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 64;
            const ctx = canvas.getContext('2d');
            // Fond doré
            const g = ctx.createLinearGradient(0,0,64,64);
            g.addColorStop(0, '#d4af37');
            g.addColorStop(1, '#b8962e');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.roundRect(0,0,64,64,14);
            ctx.fill();
            // Lettre A
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 42px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('A', 32, 35);
            const link = document.createElement('link');
            link.rel = 'icon';
            link.href = canvas.toDataURL();
            document.head.appendChild(link);
        })();

        document.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && document.getElementById('intro-page').style.display !== 'none') {
                enterGallery();
            }
        });

        // ==================== SKELETON LOADER ====================
        (function injectSkeletonStyles() {
            const style = document.createElement('style');
            style.textContent = `
                @keyframes skeleton-shimmer {
                    0%   { background-position: -600px 0; }
                    100% { background-position:  600px 0; }
                }
                .skeleton-base {
                    background: linear-gradient(90deg,
                        rgba(255,255,255,0.06) 25%,
                        rgba(255,255,255,0.14) 50%,
                        rgba(255,255,255,0.06) 75%);
                    background-size: 600px 100%;
                    animation: skeleton-shimmer 1.5s infinite linear;
                    border-radius: 8px;
                }
                /* Carte grille (dashboard artiste / galerie artiste) */
                .skeleton-card {
                    background: rgba(255,255,255,0.04);
                    border-radius: 16px;
                    overflow: hidden;
                    border: 1px solid rgba(255,255,255,0.08);
                }
                .skeleton-card .sk-img {
                    width: 100%; aspect-ratio: 1/1;
                }
                .skeleton-card .sk-body {
                    padding: 12px;
                    display: flex; flex-direction: column; gap: 8px;
                }
                .skeleton-card .sk-title  { height: 14px; width: 70%; }
                .skeleton-card .sk-sub    { height: 11px; width: 45%; }
                .skeleton-card .sk-price  { height: 16px; width: 35%; margin-top: 4px; }
                /* Ligne liste (admin) */
                .skeleton-row {
                    display: flex; align-items: center; gap: 14px;
                    background: rgba(255,255,255,0.04);
                    border-radius: 14px; padding: 14px;
                    border: 1px solid rgba(255,255,255,0.07);
                }
                .skeleton-row .sk-thumb { width: 60px; height: 60px; flex-shrink: 0; border-radius: 10px; }
                .skeleton-row .sk-info  { flex: 1; display: flex; flex-direction: column; gap: 8px; }
                .skeleton-row .sk-line1 { height: 13px; width: 55%; }
                .skeleton-row .sk-line2 { height: 11px; width: 35%; }

                /* Bouton mode de livraison */
                .shipping-mode-btn {
                    width: 100%;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    padding: 13px 16px;
                    background: rgba(255,255,255,0.06);
                    border: 1.5px solid rgba(255,255,255,0.15);
                    border-radius: 14px;
                    color: white;
                    font-size: 14px;
                    font-family: inherit;
                    cursor: pointer;
                    transition: all 0.2s;
                    text-align: left;
                    margin-top: 6px;
                }
                .shipping-mode-btn:hover {
                    background: rgba(255,255,255,0.1);
                    border-color: rgba(212,175,55,0.4);
                }

                /* ===== GALERIE : garantit la largeur pleine des colonnes ===== */
                /* style.css gère display:block et column-count — ne pas overrider */
                #productsContainer,
                #favoritesContainer {
                    width: 100%;
                    box-sizing: border-box;
                }
                /* galerie-live est vide et inutilisé (productsContainer le remplace) */
                #galerie-live { display: none !important; }
                /* .page box-sizing pour que padding ne réduise pas la largeur utile */
                .page.active { box-sizing: border-box; }

                /* ===== LAZY-LOAD : image fade-in ===== */
                .product-card .lazy-img {
                    opacity: 0;
                    transition: opacity 0.45s ease;
                }
                .product-card .lazy-img.lazy-loaded {
                    opacity: 1;
                }
                /* Les cartes arrivent l'une après l'autre (titre et prix tout de suite, photo dès qu'elle est là) */
                @keyframes carte-arrivee {
                    from { opacity: 0; transform: translateY(10px); }
                    to   { transform: none; }   /* opacité finale : celle de la carte (œuvre vendue = 0,8) */
                }
                .product-card.carte-arrivee {
                    animation: carte-arrivee 0.4s ease both;
                    animation-delay: var(--arrivee, 0ms);
                }
                @media (prefers-reduced-motion: reduce) {
                    .product-card.carte-arrivee { animation: none; }
                }

                /* ===== BULLES DE TÉLÉCHARGEMENT ===== */
                @keyframes bubble-rise {
                    0%   { transform: translateY(0)    scale(1);   opacity: 0.8; }
                    80%  { transform: translateY(-28px) scale(0.6); opacity: 0.4; }
                    100% { transform: translateY(-40px) scale(0.2); opacity: 0; }
                }
                @keyframes bubble-pop-in {
                    0%   { transform: scale(0); opacity: 0; }
                    60%  { transform: scale(1.2); }
                    100% { transform: scale(1);   opacity: 0.8; }
                }
                .img-bubble-loader {
                    position: absolute;
                    inset: 0;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 7px;
                    background: rgba(15,15,15,0.82);
                    backdrop-filter: blur(3px);
                    border-radius: inherit;
                    z-index: 4;
                    pointer-events: none;
                }
                .img-bubble-loader .bbl {
                    width: 10px; height: 10px;
                    border-radius: 50%;
                    animation: bubble-pop-in 0.3s ease forwards, bubble-rise 1.1s 0.3s ease-in infinite;
                }
                .img-bubble-loader .bbl:nth-child(1) { background: rgba(212,175,55,0.85); animation-delay: 0s,   0.3s; }
                .img-bubble-loader .bbl:nth-child(2) { background: rgba(255,255,255,0.6); animation-delay: 0.15s, 0.45s; }
                .img-bubble-loader .bbl:nth-child(3) { background: rgba(212,175,55,0.5);  animation-delay: 0.3s,  0.6s; }
                .img-bubble-loader .bbl:nth-child(4) { background: rgba(180,120,40,0.7);  animation-delay: 0.45s, 0.75s; }

            `;
            document.head.appendChild(style);
        })();

        /**
         * Affiche un skeleton loader dans un conteneur.
         * @param {string} containerId  - id du conteneur cible
         * @param {number} count        - nombre de placeholders (défaut 6)
         * @param {'grid'|'list'} type  - style grille ou liste (défaut 'grid')
         */
        function showSkeletonLoader(containerId, count = 6, type = 'grid') {
            const c = document.getElementById(containerId);
            if (!c) return;
            if (type === 'list') {
                c.innerHTML = Array.from({ length: count }, () => `
                    <div class="skeleton-row">
                        <div class="sk-thumb skeleton-base"></div>
                        <div class="sk-info">
                            <div class="sk-line1 skeleton-base"></div>
                            <div class="sk-line2 skeleton-base"></div>
                        </div>
                    </div>`).join('');
            } else {
                c.innerHTML = Array.from({ length: count }, () => `
                    <div class="skeleton-card">
                        <div class="sk-img skeleton-base"></div>
                        <div class="sk-body">
                            <div class="sk-title skeleton-base"></div>
                            <div class="sk-sub   skeleton-base"></div>
                            <div class="sk-price skeleton-base"></div>
                        </div>
                    </div>`).join('');
            }
        }

        // Variables pour optimisation — var évite "already declared" si le script est chargé deux fois
        if (typeof window._appVarsInitialized === 'undefined') {
            window._appVarsInitialized  = true;
            window._productsCache       = null;
            window._favoritesCache      = null;
            window._lastRenderTime      = {};
            window._autoRefreshInterval = null;
            window._currentAdminFilter  = 'all';
        }
        var productsCache      = window._productsCache;
        var favoritesCache     = window._favoritesCache;
        var lastRenderTime     = window._lastRenderTime;
        var autoRefreshInterval= window._autoRefreshInterval;
        var currentAdminFilter = window._currentAdminFilter;

        function debounce(func, wait) {
            let timeout;
            return function executedFunction(...args) {
                const later = () => {
                    clearTimeout(timeout);
                    func(...args);
                };
                clearTimeout(timeout);
                timeout = setTimeout(later, wait);
            };
        }

        function startAutoRefresh() {
            if (autoRefreshInterval) return;
            autoRefreshInterval = setInterval(() => {
                const currentPage = document.querySelector('.page.active');
                if (!currentPage) return;
                const pageId = currentPage.id;
                const now = Date.now();
                const lastRender = lastRenderTime[pageId] || 0;
                if (now - lastRender > 30000) {
                    if (pageId === 'homePage') {
                        // Galerie déjà affichée : on n'y touche pas (la redessiner toutes les 30 s
                        // ramenait la page en haut et rechargeait les images). Vide : on réessaie.
                        if (!(window.toutesLesOeuvres?.length > 0) && typeof chargerLaVraieGalerie === 'function') {
                            chargerLaVraieGalerie();
                        }
                    } else if (pageId === 'favoritesPage' && typeof renderFavorites === 'function') {
                        renderFavorites();
                    } else if (pageId === 'cartPage' && typeof renderCart === 'function') {
                        renderCart();
                    }
                    lastRenderTime[pageId] = now;
                }
            }, 30000);
        }

        function stopAutoRefresh() {
            if (autoRefreshInterval) {
                clearInterval(autoRefreshInterval);
                autoRefreshInterval = null;
            }
        }

        function showUpdateIndicator() {
            const indicator = document.getElementById('autoUpdateIndicator');
            if (indicator) {
                indicator.classList.add('show');
                setTimeout(() => indicator.classList.remove('show'), 3000);
            }
        }

        function triggerManualRefresh() {
            const currentPage = document.querySelector('.page.active');
            if (!currentPage) return;
            const pageId = currentPage.id;
            if (pageId === 'homePage') {
                if (typeof afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) {
                    afficherOeuvresFiltrees();
                } else if (typeof chargerLaVraieGalerie === 'function') {
                    chargerLaVraieGalerie();
                }
            } else if (pageId === 'favoritesPage' && typeof renderFavorites === 'function') {
                renderFavorites();
            } else if (pageId === 'cartPage' && typeof renderCart === 'function') {
                renderCart();
            }
            if (typeof updateBadges === 'function') updateBadges();
            if (typeof renderNotifications === 'function') renderNotifications();
            showUpdateIndicator();
            if (typeof showToast === 'function') showToast('✅ Page actualisée');
            lastRenderTime[pageId] = Date.now();
        }

        window.addEventListener('storage', (e) => {
            if (e.key === 'favorites') {
                const currentPage = document.querySelector('.page.active');
                if (currentPage) {
                    const pageId = currentPage.id;
                    if (pageId === 'favoritesPage' && typeof renderFavorites === 'function') renderFavorites();
                }
                if (typeof updateBadges === 'function') updateBadges();
            }
        });

        // ===== PROTECTION DES ŒUVRES =====
        // Aucun site ne peut empêcher une capture d'écran (c'est le téléphone qui la fait).
        // On la décourage : filigrane ARKYL sur les œuvres (visible sur toute capture),
        // pas de « Télécharger l'image » à l'appui long, œuvres floutées quand l'appli passe
        // en arrière-plan ou perd la main (volet de notifications, outil de capture sur ordinateur),
        // impression bloquée. Pour partager : bouton « Partager » (lien vers l'œuvre sur ARKYL).
        (function protegerOeuvres() {
            const SYM = (k) => "<g fill='none'><circle cx='299.5' cy='249.5' r='56' stroke-width='" + (10 * k) + "'/>"
                + "<path d='M273 161.5H294M289.5 157V194M326 161.5H305M309.5 157V194M238 157L267 186M361 157L332 186' stroke-width='" + (9 * k) + "'/>"
                + "<path d='M195 243.5H229M371 243.5H405M240 321.5H361' stroke-width='" + (9.5 * k) + "'/></g>";
            const svgUrl = (svg) => 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
            const TXT = "font-family='Arial,Helvetica,sans-serif' font-weight='700' paint-order='stroke'";
            const tuile = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' width='220' height='170' viewBox='0 0 220 170'><g transform='rotate(-24 110 85)'>"
                + "<g transform='translate(22 52) scale(.15) translate(-185 -140)' stroke='rgba(0,0,0,.4)'>" + SYM(1.5) + "</g>"
                + "<g transform='translate(22 52) scale(.15) translate(-185 -140)' stroke='rgba(255,255,255,.8)'>" + SYM(1) + "</g>"
                + "<text x='66' y='92' font-size='21' letter-spacing='5' fill='rgba(255,255,255,.8)' stroke='rgba(0,0,0,.4)' stroke-width='.9' " + TXT + ">ARKYL</text></g></svg>");
            const marque = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'>"
                + "<g transform='translate(60 44) scale(.2) translate(-299.5 -240)' stroke='rgba(0,0,0,.4)'>" + SYM(1.4) + "</g>"
                + "<g transform='translate(60 44) scale(.2) translate(-299.5 -240)' stroke='rgba(255,255,255,.85)'>" + SYM(1) + "</g>"
                + "<text x='60' y='100' text-anchor='middle' font-size='17' letter-spacing='4' fill='rgba(255,255,255,.85)' stroke='rgba(0,0,0,.4)' stroke-width='.9' " + TXT + ">ARKYL</text></svg>");
            const IMGS = '.product-image img,.jm-main-img-wrap img,.jm-thumb img,.product-detail-image img,.bolia-pin-img img,.bolia-dt-img,#imageLightboxImg,.artwork-card img';
            const ZONES = '.product-image,.jm-main-img-wrap,.jm-thumb,.product-detail-image,.bolia-pin-img,.bolia-dt-media,#imageLightboxOverlay,.artwork-card';
            const st = document.createElement('style');
            st.id = 'arkylProtectionStyle';
            st.textContent = [
                'img{-webkit-touch-callout:none;-webkit-user-drag:none;user-drag:none;}',
                IMGS + '{-webkit-user-select:none;user-select:none;}',
                // Cartes et vignettes : marque ARKYL au centre
                '.product-image::after,.bolia-pin-img::before{content:"";position:absolute;inset:0;pointer-events:none;z-index:4;',
                'background:' + marque + ' center/34% no-repeat;opacity:.55;}',
                // Grandes images (page de l'œuvre, zoom, BOLIA) : filigrane répété
                '.jm-main-img-wrap::after,.product-detail-image::after,.bolia-dt-media::before,#imageLightboxOverlay::after{content:"";position:absolute;inset:0;',
                'pointer-events:none;z-index:3;background:' + tuile + ' 0 0/200px auto repeat;opacity:.4;}',
                '.bolia-dt-media,.product-detail-image{position:relative;}',
                // Appli en arrière-plan / fenêtre qui perd la main : œuvres floutées
                'html.arkyl-voile :is(' + IMGS + '){filter:blur(26px) saturate(.6)!important;transition:filter .15s;}',
                // Bouton Partager de la page d'une œuvre
                '.jm-btn-share{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:0 16px;min-height:52px;',
                'border-radius:14px;border:1.5px solid rgba(242,194,92,.7);background:rgba(36,22,14,.3);color:#fff;',
                'font:700 14px/1 Poppins,"Helvetica Neue",Arial,sans-serif;cursor:pointer;white-space:nowrap;}',
                '.jm-btn-share svg{width:18px;height:18px;color:#f2c25c;}',
                '.jm-btn-share:active{transform:scale(.96);}',
                '@media (max-width:600px){.jm-actions{flex-wrap:wrap;}.jm-actions .jm-btn-cart{flex:1 1 100%;}.jm-actions .jm-btn-share{flex:1;}}',
                // Impression : rien à imprimer
                '@media print{body>*{display:none!important;}body::before{content:"Impression désactivée : les œuvres ARKYL sont protégées. Partagez le lien de l\'œuvre depuis arkyl.site.";',
                'display:block;padding:40px;font:600 18px/1.5 Arial,sans-serif;color:#000;}}'
            ].join('');
            (document.head || document.documentElement).appendChild(st);

            const html = document.documentElement;
            let voileTimer = null;
            const voiler = (ms) => {
                html.classList.add('arkyl-voile');
                clearTimeout(voileTimer);
                if (ms) voileTimer = setTimeout(() => html.classList.remove('arkyl-voile'), ms);
            };
            const devoiler = () => { clearTimeout(voileTimer); html.classList.remove('arkyl-voile'); };
            document.addEventListener('visibilitychange', () => { if (document.hidden) voiler(); else devoiler(); });
            window.addEventListener('pagehide', () => voiler());
            window.addEventListener('blur', () => {
                // Pas de flou quand on clique simplement dans un cadre de la page (connexion Google, paiement)
                setTimeout(() => {
                    const a = document.activeElement;
                    if (a && a.tagName === 'IFRAME') return;
                    if (!document.hasFocus()) voiler();
                }, 0);
            });
            window.addEventListener('focus', devoiler);
            window.addEventListener('pageshow', devoiler);

            let dernierAvis = 0;
            const avis = () => {
                if (Date.now() - dernierAvis < 20000) return;
                dernierAvis = Date.now();
                if (typeof showToast === 'function') showToast('🔒 Œuvre protégée : touchez « Partager » pour envoyer le lien de l\'œuvre.');
            };
            // Appui long / clic droit sur une œuvre : pas de menu « Enregistrer l'image »
            document.addEventListener('contextmenu', (e) => {
                const t = e.target;
                if (t && t.closest && (t.tagName === 'IMG' || t.closest(ZONES))) { e.preventDefault(); avis(); }
            }, true);
            document.addEventListener('dragstart', (e) => {
                if (e.target && e.target.tagName === 'IMG') e.preventDefault();
            }, true);
            // Ordinateur : Enregistrer (Ctrl+S), Imprimer (Ctrl+P), touche Impr. écran
            document.addEventListener('keydown', (e) => {
                const k = (e.key || '').toLowerCase();
                if ((e.ctrlKey || e.metaKey) && (k === 's' || k === 'p')) { e.preventDefault(); avis(); }
            }, true);
            document.addEventListener('keyup', (e) => {
                if (e.key === 'PrintScreen') {
                    voiler(2000);
                    try { navigator.clipboard && navigator.clipboard.writeText('Œuvre protégée — arkyl.site'); } catch (err) { /* ignoré */ }
                    avis();
                }
            }, true);
        })();

        // ===== GLASS EFFECT GLOBAL APPLICATION =====
        (function applyGlass() {
            const selectors = [
                '.product-card', '.filter-btn', '.stat-card', '.orders-stat-card',
                '.benefit-card', '.back-button', '.action-btn', '.btn-large',
                '.admin-tab-btn', '.quick-action-btn', '.news-ticker-container',
                '.notifications-panel', '.notification-modal', '.news-lightbox',
                '.modal-content', '.reg-modal-content', '.chat-window', '.toast',
                '.nav-menu', '.ticker-nav-btn', '.like-button', '.product-price',
                '.cart-items', '.empty-orders', '.search-bar', '.artist-edit-modal',
                '.orders-stat-card', '.stat-card', '.overview-section', '.quick-action-btn',
            ];
            function apply() {
                selectors.forEach(sel => {
                    document.querySelectorAll(sel + ':not(.glass)').forEach(el => el.classList.add('glass'));
                });
            }
            document.addEventListener('DOMContentLoaded', apply);
            new MutationObserver(apply).observe(document.documentElement, { childList: true, subtree: true });
        })();

        if (typeof currentUser === 'undefined') var currentUser = null; // Déclaré globalement — restauré par restoreSession (guard: évite l'erreur si app.js est chargé en double)
        var _memStore = window._memStore || {};
        window._memStore = _memStore;

        // Polyfill lazy loading pour Edge/anciens navigateurs
        if ('loading' in HTMLImageElement.prototype === false) {
            const lazyImages = document.querySelectorAll('img[loading="lazy"]');
            if ('IntersectionObserver' in window) {
                const io = new IntersectionObserver((entries, obs) => {
                    entries.forEach(e => {
                        if (e.isIntersecting) {
                            const img = e.target;
                            if (img.dataset.src) img.src = img.dataset.src;
                            obs.unobserve(img);
                        }
                    });
                });
                lazyImages.forEach(img => io.observe(img));
            } else {
                lazyImages.forEach(img => { if (img.dataset.src) img.src = img.dataset.src; });
            }
        }
        var safeStorage = window.safeStorage || {
            get: (key, defaultValue = null) => {
                try {
                    const raw = localStorage.getItem(key);
                    if (raw !== null) return JSON.parse(raw);
                } catch(e) {}
                return (key in _memStore) ? _memStore[key] : defaultValue;
            },
            set: (key, value) => {
                try {
                    localStorage.setItem(key, JSON.stringify(value));
                } catch(e) {}
                _memStore[key] = value;
                return true;
            },
            remove: (key) => {
                try { localStorage.removeItem(key); } catch(e) {}
                delete _memStore[key];
                return true;
            }
        };        window.safeStorage = safeStorage;


        // ==================== DATA ====================
        // Retourne le compte artiste de l'utilisateur connecté (cherche par Google ID puis par email)
        function getArtistAccount() {
            if (!currentUser) return null;
            const uid = currentUser.id || currentUser.googleId;

            // 1. Clé par ID utilisateur (principale)
            if (uid) {
                const byId = safeStorage.get(`arkyl_artist_account_${uid}`, null);
                if (byId) return byId;
            }
            // 2. Clé par email (fallback connexion.html)
            if (currentUser.email) {
                const byEmail = safeStorage.get(`arkyl_artist_account_email_${currentUser.email.toLowerCase()}`, null);
                if (byEmail) {
                    if (uid) safeStorage.set(`arkyl_artist_account_${uid}`, byEmail);
                    return byEmail;
                }
            }
            // 3. Ancienne clé fixe (comptes créés avant la migration)
            const legacy = safeStorage.get('arkyl_artist_account', null);
            if (legacy && (
                legacy.email?.toLowerCase() === currentUser.email?.toLowerCase() ||
                legacy.id === uid
            )) {
                // Migrer vers les nouvelles clés
                if (uid) safeStorage.set(`arkyl_artist_account_${uid}`, legacy);
                if (currentUser.email) safeStorage.set(`arkyl_artist_account_email_${currentUser.email.toLowerCase()}`, legacy);
                console.log('✅ Migration ancienne clé artiste vers nouvelles clés');
                return legacy;
            }
            return null;
        }

        // Clé de stockage principale pour le compte artiste courant
        function artistAccountKey() {
            const uid = currentUser?.id || currentUser?.googleId || currentUser?.email || 'default';
            return `arkyl_artist_account_${uid}`;
        }

        /**
         * Profil artiste reçu du SERVEUR (connexion à l'Espace Artiste, inscription) : il remplace
         * la copie gardée dans ce téléphone, qui pouvait dater d'un ancien compte ou d'une ancienne base.
         */
        function _arkylEnregistrerProfilServeur(d) {
            if (!currentUser || !d) return null;
            const prev = getArtistAccount() || {};
            const spec = Array.isArray(d.specialty) ? d.specialty
                : String(d.specialty || '').split(',').map(x => x.trim()).filter(Boolean);
            const acc = {
                id:          d.user_id ? String(d.user_id) : (prev.id || ''),
                name:        d.artist_name || d.user_name || currentUser.name || 'Artiste',
                email:       d.user_email || currentUser.email || '',
                phone:       d.phone || '',
                country:     d.country || '',
                bio:         d.bio || '',
                specialty:   spec,
                website:     d.website || '',
                social:      d.social || '',
                avatar:      d.avatar || '',
                avatarStyle: d.avatar_style || prev.avatarStyle || 'slices',
                syncedAt:    Date.now()
            };
            safeStorage.set(artistAccountKey(), acc);
            const uid = currentUser.id || currentUser.googleId;
            if (uid) safeStorage.set(`arkyl_artist_account_${uid}`, acc);
            [acc.email, currentUser.email].forEach(em => {
                if (em) safeStorage.set(`arkyl_artist_account_email_${String(em).toLowerCase()}`, acc);
            });
            return acc;
        }

        /** Aucun compte artiste sur le serveur pour ce compte : l'ancienne copie du téléphone est oubliée. */
        function _arkylOublierProfilLocal() {
            if (!currentUser) return;
            const uid = currentUser.id || currentUser.googleId;
            if (uid) safeStorage.remove(`arkyl_artist_account_${uid}`);
            safeStorage.remove(artistAccountKey());
            if (currentUser.email) safeStorage.remove(`arkyl_artist_account_email_${currentUser.email.toLowerCase()}`);
            const legacy = safeStorage.get('arkyl_artist_account', null);
            if (legacy && ((legacy.email && currentUser.email && legacy.email.toLowerCase() === currentUser.email.toLowerCase()) || (uid && legacy.id === uid))) {
                safeStorage.remove('arkyl_artist_account');
            }
        }

        /** Relit le profil sur le serveur si la copie locale n'a pas été mise à jour récemment. */
        async function _arkylRafraichirProfilArtiste() {
            const acc = getArtistAccount();
            if (acc && acc.syncedAt && Date.now() - acc.syncedAt < 120000) return;
            const aid = currentUser && (currentUser.artist_id || currentUser.user_id);
            if (!aid) return;
            try {
                const r = await fetch('/api_modifier_profil.php?artist_id=' + encodeURIComponent(aid), { cache: 'no-store' });
                const d = await r.json();
                const a = d && d.success && d.artist;
                // E-mail vide = le serveur ne reconnaît pas le propriétaire : on garde ce qu'on a
                if (!a || !a.email || !currentUser) return;
                _arkylEnregistrerProfilServeur({
                    user_id: a.id, artist_name: a.name, user_email: a.email, phone: a.phone, country: a.country,
                    bio: a.bio, specialty: a.specialty, website: a.website, social: a.social,
                    avatar: a.avatar, avatar_style: a.avatar_style
                });
                currentUser.artistName = a.name || currentUser.artistName;
                safeStorage.set('arkyl_current_user', currentUser);
                const space = document.getElementById('artistSpace');
                if (space && getComputedStyle(space).display !== 'none') hydrateProfile(true);
            } catch (e) { /* réseau : le profil affiché reste celui de la connexion */ }
        }
        document.addEventListener('DOMContentLoaded', () => {

            // ── DÉTECTION RETOUR STRIPE — EN PREMIER AVANT TOUT ─────────
            // Capturer les params avant que navigateTo() ne nettoie l'URL
            const _rawParams = new URLSearchParams(window.location.search);
            const _stripeSession = _rawParams.get('session_id');
            const _stripeOrderId = _rawParams.get('order_id');
            const _isStripeReturn = !!(_stripeSession || _stripeOrderId);
            if (_isStripeReturn) {
                // Stocker en mémoire pour traitement après chargement complet
                window._isStripeReturn = true;
                window._pendingStripeSession = _stripeSession;
                window._pendingStripeOrderId = _stripeOrderId;
                // Nettoyer l'URL immédiatement pour éviter re-trigger au refresh
                window.history.replaceState({}, document.title, window.location.pathname);
                // Retour du paiement : pas d'écran d'accueil animé, on montre directement la commande
                const _intro = document.getElementById('intro-page');
                const _main = document.getElementById('main-content');
                if (_intro) _intro.style.display = 'none';
                if (_main) _main.classList.add('visible');
                console.log('💳 Retour Stripe détecté — session:', _stripeSession, 'order:', _stripeOrderId);
                // Traitement dès que la session est restaurée (sans attendre un clic sur « Entrer »)
                setTimeout(() => {
                    if (typeof _showStripeLoadingOverlay === 'function') _showStripeLoadingOverlay();
                    processStripeReturn(_stripeSession, _stripeOrderId);
                }, 150);
            }

            // ── RESTAURATION DE SESSION (auto-login) ────────────────────
            (function restoreSession() {
                try {
                    const raw = localStorage.getItem('arkyl_arkyl_current_user')
                             || localStorage.getItem('arkyl_current_user');

                    if (raw) {
                        const savedUser = JSON.parse(raw);
                        if (savedUser && savedUser.email) {
                            currentUser = savedUser;
                            console.log('✅ Session restaurée :', savedUser.name || savedUser.email);
                        }
                    }

                    // ⭐ FIX — Nouvel appareil : arkyl_current_user est vide mais connexion.html
                    // a écrit user_id / user_name / user_email dans le localStorage.
                    // On reconstruit currentUser depuis ces clés simples.
                    if (!currentUser) {
                        const uid   = localStorage.getItem('user_id');
                        const name  = localStorage.getItem('user_name');
                        const email = localStorage.getItem('user_email');
                        if (uid && email) {
                            currentUser = {
                                id:         String(uid),
                                googleId:   String(uid),
                                email:      email,
                                name:       name || email,
                                picture:    '',
                                isArtist:   true,
                                artistName: name || email,
                                isAdmin:    false
                            };
                            // Persister pour les prochains chargements
                            safeStorage.set('arkyl_current_user', currentUser);
                            console.log('✅ Session reconstruite depuis user_id/user_email (nouvel appareil) :', email);
                        }
                    }

                    if (!currentUser) return;

                    // Re-vérifier si compte artiste existe (au cas où isArtist manquant)
                    if (!currentUser.isArtist) {
                        const acc = getArtistAccount();
                        if (acc) {
                            currentUser.isArtist = true;
                            currentUser.artistName = currentUser.artistName || acc.name;
                            safeStorage.set('arkyl_current_user', currentUser);
                            console.log('✅ Statut artiste restauré pour:', acc.name);
                        }
                    }

                    // Mettre à jour l'interface (avatar, nom, menus)
                    if (typeof updateAuthUI === 'function') updateAuthUI();
                    // Charger le panier depuis la BDD
                    const uid = currentUser.id || currentUser.googleId || currentUser.email;
                    if (typeof chargerPanierUtilisateur === 'function') chargerPanierUtilisateur(uid);
                    if (typeof chargerAdresseUtilisateur === 'function') chargerAdresseUtilisateur(uid);
                    // Choix de livraison de chaque panier (gardés sur cet appareil)
                    if (typeof chargerChoixLivraison === 'function') chargerChoixLivraison(uid);
                } catch(e) {
                    console.warn('Impossible de restaurer la session :', e);
                }
            })();

            // 🧹 Nettoyer localStorage pour éviter les QuotaExceededError
            (function cleanupLocalStorage() {
                try {
                    const keysToRemove = [];
                    for (let i = 0; i < localStorage.length; i++) {
                        const key = localStorage.key(i);
                        // Nettoyer les clés inutiles ou trop lourdes
                        if (key && (
                            key.includes('_products_cache_') ||  // Cache produits
                            key.includes('_artworks_') ||        // Anciennes œuvres cachées
                            key.includes('_temp_') ||            // Données temporaires
                            (key.startsWith('arkyl_') && key.includes('_photos_'))  // Photos base64
                        )) {
                            keysToRemove.push(key);
                        }
                    }
                    keysToRemove.forEach(key => {
                        try { localStorage.removeItem(key); } catch(_) {}
                    });
                    if (keysToRemove.length > 0) {
                        console.log('🧹 Nettoyage localStorage:', keysToRemove.length, 'clés supprimées');
                    }
                } catch(e) {
                    console.warn('Erreur cleanup localStorage:', e);
                }
            })();

            const urlParams = new URLSearchParams(window.location.search);

            if (urlParams.get('mode') === 'artist') {
                // ⭐ FIX — Sur nouvel appareil, getArtistAccount() retourne null car le localStorage
                // est vide. On accepte aussi currentUser.isArtist ou la présence de user_id.
                const hasArtistSession = getArtistAccount()
                    || (currentUser && currentUser.isArtist)
                    || localStorage.getItem('user_id');
                if (hasArtistSession) {
                    console.log('🎨 Mode artiste détecté via URL - Activation automatique...');
                    setTimeout(() => {
                        // Connecté : le serveur confirme d'abord le compte artiste (écran d'attente visible)
                        if (currentUser) handleArtistSpace(); else switchToArtistMode();
                    }, 500);
                }
            }
            
            setTimeout(() => {
                startAutoRefresh();
                showUpdateIndicator();
            }, 2000);
        });

        window.addEventListener('beforeunload', () => {
            stopAutoRefresh();
            
            // Sauvegarder la page active et son contexte avant le rechargement
            const activePage = document.querySelector('.page.active');
            if (activePage) {
                const pageState = {
                    pageId: activePage.id,
                    timestamp: Date.now()
                };
                
                // Si on est sur un profil artiste, sauvegarder le nom de l'artiste
                if (activePage.id === 'artistDetailPage') {
                    const artistNameElement = document.querySelector('.artist-detail-name');
                    if (artistNameElement) {
                        pageState.artistName = artistNameElement.textContent.trim();
                    }
                }
                
                // Si on est sur un détail de produit, sauvegarder l'ID
                if (activePage.id === 'productDetailPage') {
                    const productTitleElement = document.querySelector('.product-detail-title');
                    if (productTitleElement && window.currentProductId) {
                        pageState.productId = window.currentProductId;
                    }
                }
                
                safeStorage.set('arkyl_last_page', pageState);
            }
        });

        if (!window._logoContainerBound) {
            window._logoContainerBound = true;
            const logoContainer = document.querySelector('.logo-container');
            if (logoContainer) {
                let lastLogoTap = 0;
                logoContainer.addEventListener('click', (e) => {
                    const now = Date.now();
                    const timeSinceLastTap = now - lastLogoTap;
                    if (timeSinceLastTap < 300 && timeSinceLastTap > 0) {
                        e.preventDefault();
                        triggerManualRefresh();
                    }
                    lastLogoTap = now;
                });
            }
        }

        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'r') {
                e.preventDefault();
                triggerManualRefresh();
            }
            
            // Shortcut Ctrl+H to go back to home/gallery
            if ((e.ctrlKey || e.metaKey) && e.key === 'h') {
                e.preventDefault();
                if (currentUser && currentUser.isAdmin) {
                    backToClientMode();
                } else {
                    navigateTo('home');
                    showToast('🏠 Page d\'accueil');
                }
            }
        });


        // ==================== SAFE STORAGE HELPERS ====================
        // Persiste dans localStorage avec fallback mémoire
        // ✅ FIX double-chargement : toutes les variables globales passent par window.*
        // pour éviter "Identifier already declared" si le script s'exécute deux fois.
        if (typeof window.currentCategory === 'undefined') window.currentCategory = 'all';
        var currentCategory = window.currentCategory;

        if (typeof window._favoritesInit === 'undefined') {
            window._favoritesInit = true;
            window.favorites = safeStorage.get('arkyl_favorites', []);
        }
        var favorites = window.favorites;

        if (typeof window._cartItemsInit === 'undefined') {
            window._cartItemsInit = true;
            window.cartItems = [];
        }
        var cartItems = window.cartItems;

        if (typeof window._orderHistoryInit === 'undefined') {
            window._orderHistoryInit = true;
            window.orderHistory = safeStorage.get('arkyl_orders', []);
        }
        var orderHistory = window.orderHistory;

        // FIX Bug 3: window.notifications évite le TDZ quand updateBadges est appelé avant initialisation
        if (!window._notificationsInit) {
            window._notificationsInit = true;
            // Plus de faux messages de démonstration (« Bienvenue! », « Promotion -20% », « Kofi Mensah ») :
            // ils s'affichaient chez chaque nouveau visiteur sans que personne ne les ait envoyés.
            // On les retire aussi des téléphones qui les avaient déjà enregistrés.
            const _demoNotifs = { 1: 'Bienvenue!', 2: 'Promotion', 3: 'Nouvel artiste' };
            const _storedNotifs = safeStorage.get('arkyl_notifications', []);
            window.notifications = (Array.isArray(_storedNotifs) ? _storedNotifs : []).filter(n => !(n && _demoNotifs[n.id] === n.title));
            if (Array.isArray(_storedNotifs) && window.notifications.length !== _storedNotifs.length) safeStorage.set('arkyl_notifications', window.notifications);
        }
        var notifications = window.notifications;

        if (typeof window._sampleProductsInit === 'undefined') { window._sampleProductsInit = true; window.sampleProducts = []; }
        var sampleProducts = window.sampleProducts;

        // Cache des données
        if (typeof window._appDataInit === 'undefined') {
            window._appDataInit = true;
            window.appData = { artworks: [], artists: {}, news: [], orders: [], users: [], interactions: { likes: [], comments: [] }, settings: {}, metadata: {} };
        }
        var appData = window.appData;

        // ==================== GOOGLE AUTHENTICATION ====================
        if (typeof window.ADMIN_EMAILS === 'undefined') window.ADMIN_EMAILS = []; // l'administrateur est désormais déterminé par le SERVEUR (variable ADMIN_EMAILS de l'hébergeur)
        var ADMIN_EMAILS = window.ADMIN_EMAILS;
        
        // ==================== ARTISTS DATA ====================
        if (typeof window.artistsData === 'undefined') window.artistsData = {};
        var artistsData = window.artistsData;

        // ⭐ FIX : saveArtistsData était appelée partout mais jamais définie → crash silencieux
        function saveArtistsData() {
            safeStorage.set('arkyl_artists_data', artistsData);
        }

        // ⭐ FIX : Charger artistes ET œuvres depuis le serveur pour le panneau admin
        async function loadAdminDataFromServer() {
            try {
                safeStorage.remove("arkyl_products"); safeStorage.remove("arkyl_artists_data"); artistsData = {};
                // 1. Charger TOUTES les œuvres (sans filtre artist_id)
                const resp = await fetch(`/api_galerie_publique.php?admin=1&t=${Date.now()}`);
                const result = await resp.json();

                if (!result.success || !result.data) return;

                const artworks = result.data;

                // 2. Mettre à jour getProducts() avec les vraies données serveur
                const products = artworks.map(art => ({
                    id:          art.id,
                    title:       art.title,
                    artist:      art.artist_name || art.artist || 'Inconnu',
                    artist_id:   String(art.artist_id || ''),
                    category:    art.category || '',
                    price:       art.price || 0,
                    image:       art.image_url || art.image || '',
                    badge:       art.badge || 'Disponible',
                    status:      art.status || 'publiée',
                    description: art.description || '',
                    photos:      art.photos || []
                }));
                saveProducts(products);

                // 3. Reconstruire artistsData depuis les œuvres + profils serveur
                const artistNames = [...new Set(artworks.map(a => a.artist_name || a.artist).filter(Boolean))];

                for (const name of artistNames) {
                    // (rebuilt each time) // Déjà chargé
                    const works = artworks.filter(a => (a.artist_name || a.artist) === name);

                    // Essayer de charger le profil complet depuis l'API
                    let serverProfile = null;
                    try {
                        const pResp = await fetch(`/api_modifier_profil.php?artist_name=${encodeURIComponent(name)}&t=${Date.now()}`);
                        if (pResp.ok) {
                            const pResult = await pResp.json();
                            if (pResult.success && pResult.artist) serverProfile = pResult.artist;
                        }
                    } catch(e) {}

                    artistsData[name] = {
                        email:        serverProfile?.email    || works[0]?.artist_email || '',
                        avatar:       serverProfile?.avatar   || '👨🏿‍🎨',
                        profileImage: serverProfile?.avatar && (serverProfile.avatar.startsWith('http') || serverProfile.avatar.startsWith('data:'))
                                      ? serverProfile.avatar : null,
                        specialty:    serverProfile?.specialty
                                      ? (Array.isArray(serverProfile.specialty) ? serverProfile.specialty.join(', ') : serverProfile.specialty)
                                      : (works[0]?.category || 'Artiste'),
                        bio:          serverProfile?.bio     || `Artiste spécialisé en ${works[0]?.category || 'art'}`,
                        country:      serverProfile?.country || works[0]?.artist_country || '',
                        website:      serverProfile?.website || '',
                        followers:    0,
                        works:        works.length,
                        rating:       0
                    };
                }

                console.log(`✅ Admin data chargé : ${products.length} œuvres, ${artistNames.length} artistes`);

            } catch(e) {
                console.error('❌ Erreur loadAdminDataFromServer:', e);
            }
        }

        // ==================== FONCTIONS DE GESTION DES DONNÉES ====================

        // saveAppData — données en mémoire uniquement, pas de persistence
        async function saveAppData() {
            return true;
        }
        
        

        // ============ SYSTÈME DE CONNEXION GOOGLE AUTHENTIQUE ============
        
        // Configuration Google Sign-In
       
        if (typeof window.GOOGLE_CLIENT_ID === 'undefined') window.GOOGLE_CLIENT_ID = '814095132615-nug0r3e9cgdc5kv4uj2du10e7dkas88b.apps.googleusercontent.com';
        var GOOGLE_CLIENT_ID = window.GOOGLE_CLIENT_ID;
        
        // Initialiser Google Sign-In
        function initializeGoogleSignIn() {
            // Guard : n'initialiser qu'une seule fois
            if (window._googleSignInInitialized) return;

            if (typeof google !== 'undefined' && google.accounts && google.accounts.id) {
                try {
                    window._googleSignInInitialized = true;
                    google.accounts.id.initialize({
                        client_id: GOOGLE_CLIENT_ID,
                        callback: handleGoogleCredentialResponse,
                        auto_select: false,
                        cancel_on_tap_outside: true
                    });
                    
                    // Rendre le bouton Google Sign-In
                    const loginBtn = document.getElementById('googleLoginBtn');
                    if (loginBtn) {
                        google.accounts.id.renderButton(
                            loginBtn,
                            {
                                theme: 'outline',
                                size: 'medium',
                                text: 'signin',
                                shape: 'pill',
                                logo_alignment: 'left',
                                width: 150
                            }
                        );
                        console.log('✅ Google Sign-In initialisé avec succès!');
                    } else {
                        console.error('❌ Élément googleLoginBtn non trouvé');
                    }
                } catch (error) {
                    console.error('❌ Erreur lors de l\'initialisation Google Sign-In:', error);
                    showGoogleSignInError();
                }
            } else {
                console.error('❌ Bibliothèque Google Sign-In non chargée');
                // Réessayer après un délai
                setTimeout(() => {
                    if (typeof google !== 'undefined' && google.accounts && google.accounts.id) {
                        initializeGoogleSignIn();
                    } else {
                        showGoogleSignInError();
                    }
                }, 2000);
            }
        }
        
        // Gérer la réponse d'authentification Google
        async function handleGoogleCredentialResponse(response) {
            try {
                // 🔐 Le SERVEUR vérifie le jeton Google et délivre le jeton de session ARKYL.
                //    Les droits (admin, artiste) viennent de sa réponse, plus du navigateur.
                let session = null;
                try {
                    const r = await fetch('/auth.php?action=google_session', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ credential: response.credential })
                    });
                    session = await r.json();
                } catch (netErr) {
                    console.warn('⚠️ google_session — erreur réseau:', netErr);
                }
                if (!session || !session.success) {
                    showToast('❌ ' + ((session && session.message) || 'Connexion Google impossible. Réessayez.'));
                    return;
                }
                window.ArkylAPI.setToken(session.token, session.expires_in);

                // Décoder le JWT Google (affichage uniquement : nom, photo)
                const payload = parseJwt(response.credential);
                
                // Vérifier s'il existe un compte artiste pour CET utilisateur spécifique
                // On utilise payload.sub (Google ID) car currentUser n'est pas encore défini
                // Chercher le compte artiste par Google ID puis par email
                const userKey = `arkyl_artist_account_${payload.sub}`;
                const emailKey = `arkyl_artist_account_email_${payload.email.toLowerCase()}`;
                let existingArtistAccount = safeStorage.get(userKey, null)
                    || safeStorage.get(emailKey, null);
                let isArtist = false;
                let artistName = null;

                // Compte artiste trouvé sous la clé Google ID ou la clé e-mail de CET utilisateur
                // (l'ancienne comparaison d'e-mail était toujours vraie : supprimée)
                if (existingArtistAccount) {
                    isArtist = true;
                    artistName = existingArtistAccount.name;
                    // Toujours migrer/synchroniser vers la clé Google ID
                    safeStorage.set(userKey, existingArtistAccount);
                    console.log('✅ Compte artiste existant détecté:', artistName);
                }
                // Le serveur fait foi : compte artiste lié à ce compte Google en base.
                // Un ancien profil gardé dans ce navigateur (ancienne base de données) ne suffit plus.
                isArtist = !!(session.user && session.user.isArtist);
                artistName = isArtist ? (session.user.artist_name || artistName) : null;
                if (!isArtist && session.user) {
                    // Pas de compte artiste en base : l'ancien profil gardé dans ce téléphone est oublié
                    safeStorage.remove(userKey);
                    safeStorage.remove(emailKey);
                }
                
                // Créer les données utilisateur à partir du profil Google
                const userData = {
                    id: payload.sub,
                    email: payload.email,
                    name: payload.name || payload.email.split('@')[0],
                    picture: payload.picture || `https://ui-avatars.com/api/?name=${encodeURIComponent(payload.name)}&background=random`,
                    googleId: payload.sub,
                    emailVerified: payload.email_verified,
                    isAdmin: !!(session.user && session.user.isAdmin),   // décidé par le serveur
                    isArtist: isArtist,
                    artistName: artistName,
                    ...(session.user && session.user.artist_id ? { user_id: session.user.artist_id, artist_id: session.user.artist_id } : {})
                };
                
                console.log('✅ Authentification Google réussie:', userData.email);
                
                // Sauvegarder et mettre à jour l'interface
                if (isArtist) {
                    loginUser(userData, `✅ Bienvenue ${artistName} ! Compte artiste connecté.`);
                } else {
                    loginUser(userData, '✅ Connexion Google réussie!');
                }
                
            } catch (error) {
                console.error('❌ Erreur lors de l\'authentification Google:', error);
                showToast('❌ Erreur de connexion. Veuillez réessayer.');
            }
        }
        
        // Décoder le JWT token
        function parseJwt(token) {
            const base64Url = token.split('.')[1];
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
            const jsonPayload = decodeURIComponent(atob(base64).split('').map(function(c) {
                return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
            }).join(''));
            return JSON.parse(jsonPayload);
        }
        
        // Connexion Google indisponible (réseau faible ou coupé, bloqueur…) : message simple pour la personne,
        // avec « Réessayer » — et nouvel essai automatique au retour du réseau.
        function showGoogleSignInError() {
            const loginBtn = document.getElementById('googleLoginBtn');
            if (!loginBtn) return;
            loginBtn.innerHTML = `
                <div class="arkyl-google-unavailable" style="box-sizing:border-box;max-width:210px;white-space:normal;text-align:left;padding:12px 14px;background:rgba(36,28,23,0.92);border:1px solid rgba(212,175,55,0.45);border-radius:12px;color:#fff;font-size:13px;line-height:1.45;">
                    <div style="font-weight:700;margin-bottom:4px;">Connexion Google momentanément indisponible</div>
                    <div style="opacity:0.85;">Vérifiez votre connexion internet, puis réessayez.</div>
                    <button type="button" onclick="retryGoogleSignIn()" style="margin-top:10px;background:#c46a4b;color:#fff;border:none;border-radius:10px;padding:8px 14px;font-weight:700;cursor:pointer;">Réessayer</button>
                </div>`;
            loginBtn.style.display = 'block';
        }

        function retryGoogleSignIn() {
            const loginBtn = document.getElementById('googleLoginBtn');
            const ready = () => typeof google !== 'undefined' && google.accounts && google.accounts.id;
            const start = () => { if (loginBtn) loginBtn.innerHTML = ''; window._googleSignInInitialized = false; initializeGoogleSignIn(); };
            if (ready()) { start(); return; }
            const s = document.createElement('script');
            s.src = 'https://accounts.google.com/gsi/client';
            s.async = true;
            s.onload = () => (ready() ? start() : showGoogleSignInError());
            s.onerror = () => { s.remove(); showGoogleSignInError(); };
            document.head.appendChild(s);
        }
        window.addEventListener('online', () => {
            if (document.querySelector('.arkyl-google-unavailable')) retryGoogleSignIn();
        });
        

        // ==================== ANIMATION DE CHARGEMENT DES BOUTONS ====================
        // Quand on appuie sur un bouton qui interroge le serveur : petite roue qui tourne dans le bouton
        // et fine barre dorée en haut de la page, jusqu'à la réponse. Les appels automatiques
        // (rafraîchissements, notifications) n'affichent rien.
        (function arkylAnimationChargement() {
            if (window._arkylChargementPret) return;
            window._arkylChargementPret = true;
            const BOUTONS = 'button, .btn, .hamburger-menu-item';
            let dernierClic = 0, derniereFin = 0, enCours = 0, minuteur = null, barre = null;
            const boutons = new Map();   // bouton -> nombre d'appels en cours

            function style() {
                if (document.getElementById('arkylChargeStyle')) return;
                const st = document.createElement('style');
                st.id = 'arkylChargeStyle';
                st.textContent = `
#arkylChargeBarre{position:fixed;top:0;left:0;right:0;height:3px;z-index:10060;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .2s;}
#arkylChargeBarre.on{opacity:1;}
#arkylChargeBarre span{position:absolute;top:0;bottom:0;left:-40%;width:40%;border-radius:3px;background:linear-gradient(90deg,#d4af37,#c46a4b);animation:arkylBarre 1.1s ease-in-out infinite;}
.arkyl-btn-occupe{cursor:progress!important;opacity:.85;}
.arkyl-btn-occupe::after{content:'';display:inline-block;box-sizing:border-box;width:.95em;height:.95em;margin-left:.45em;vertical-align:-.15em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:arkylRoue .7s linear infinite;flex:0 0 auto;}
html.arkyl-occupe,html.arkyl-occupe *{cursor:progress;}
@keyframes arkylBarre{0%{left:-40%}100%{left:100%}}
@keyframes arkylRoue{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){#arkylChargeBarre span{animation-duration:2.6s}.arkyl-btn-occupe::after{animation-duration:1.8s}}`;
                document.head.appendChild(st);
            }

            let boutonClique = null;
            document.addEventListener('click', e => {
                const cible = e.target && e.target.closest ? e.target.closest(BOUTONS) : null;
                dernierClic = Date.now();
                boutonClique = cible && cible.tagName !== 'INPUT' ? cible : null;
            }, true);
            // Après une question « Êtes-vous sûr ? », l'appel part plus tard : il reste lié au clic
            ['confirm', 'prompt'].forEach(nom => {
                const orig = window[nom];
                if (typeof orig !== 'function') return;
                window[nom] = function () { const r = orig.apply(this, arguments); dernierClic = Date.now(); return r; };
            });

            function afficher() {
                style();
                if (!barre) {
                    barre = document.createElement('div');
                    barre.id = 'arkylChargeBarre';
                    barre.setAttribute('aria-hidden', 'true');
                    barre.innerHTML = '<span></span>';
                    document.body.appendChild(barre);
                }
                barre.classList.add('on');
                document.documentElement.classList.add('arkyl-occupe');
                boutons.forEach((n, b) => {
                    if (!b.isConnected) return;
                    b.classList.add('arkyl-btn-occupe');
                    b.setAttribute('aria-busy', 'true');
                });
            }
            function retirerBouton(b) {
                b.classList.remove('arkyl-btn-occupe');
                b.removeAttribute('aria-busy');
            }
            function debut(bouton) {
                enCours++;
                if (bouton) {
                    boutons.set(bouton, (boutons.get(bouton) || 0) + 1);
                    if (barre && barre.classList.contains('on')) afficher();
                }
                if (enCours === 1) {
                    clearTimeout(minuteur);
                    minuteur = setTimeout(afficher, 180);   // réponses rapides : aucun clignotement
                }
            }
            function fin(bouton) {
                enCours = Math.max(0, enCours - 1);
                derniereFin = Date.now();
                if (bouton && boutons.has(bouton)) {
                    const n = boutons.get(bouton) - 1;
                    if (n <= 0) { boutons.delete(bouton); retirerBouton(bouton); } else boutons.set(bouton, n);
                }
                if (enCours === 0) {
                    clearTimeout(minuteur);
                    boutons.forEach((n, b) => retirerBouton(b));
                    boutons.clear();
                    if (barre) barre.classList.remove('on');
                    document.documentElement.classList.remove('arkyl-occupe');
                }
            }

            const fetchPrecedent = window.fetch;
            if (typeof fetchPrecedent !== 'function') return;
            window.fetch = function (input, init) {
                let suivi = false, bouton = null;
                try {
                    const url = new URL(typeof input === 'string' ? input : (input && input.url), window.location.href);
                    const apiDuSite = url.origin === window.location.origin && /\.php$/i.test(url.pathname) && !/api_ping\.php$/i.test(url.pathname);
                    const now = Date.now();
                    // suite directe d'un clic, ou appel enchaîné juste après (même action)
                    const lieAuClic = now - dernierClic < 1200;
                    suivi = apiDuSite && (lieAuClic || enCours > 0 || now - derniereFin < 250);
                    if (suivi && lieAuClic && boutonClique && boutonClique.isConnected) bouton = boutonClique;
                } catch (_) { /* en cas de doute : pas d'animation */ }
                const p = fetchPrecedent.apply(this, arguments);
                if (suivi) {
                    debut(bouton);
                    p.then(() => fin(bouton), () => fin(bouton));
                }
                return p;
            };
        })();

        // ==================== OUVERTURE DE L'ESPACE ARTISTE ====================
        // Écran d'attente visible dès le clic (animation + « Chargement… », sans détail technique),
        // tant que le serveur n'a pas confirmé le compte artiste.
        const ArkylAttenteArtiste = (() => {
            let el = null;
            let timers = [];
            function ensure() {
                if (el) return el;
                if (!document.getElementById('arkylAwStyle')) {
                    const st = document.createElement('style');
                    st.id = 'arkylAwStyle';
                    st.textContent = `
#arkylArtistWait{position:fixed;inset:0;z-index:10050;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(20,14,10,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);}
#arkylArtistWait.show{display:flex;}
#arkylArtistWait .aw-card{box-sizing:border-box;width:100%;max-width:380px;background:#241c17;color:#fff;border:1px solid rgba(212,175,55,.45);border-radius:18px;padding:24px 22px;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.4);}
#arkylArtistWait .aw-spin{width:42px;height:42px;margin:0 auto 14px;border-radius:50%;border:3px solid rgba(255,255,255,.18);border-top-color:#d4af37;animation:awSpin .9s linear infinite;}
#arkylArtistWait.fail .aw-spin{display:none;}
#arkylArtistWait .aw-msg{font-weight:700;font-size:1.02rem;line-height:1.4;}
#arkylArtistWait .aw-sub{opacity:.82;font-size:.9rem;line-height:1.5;margin-top:8px;}
#arkylArtistWait .aw-sub:empty,#arkylArtistWait .aw-actions:empty{display:none;}
#arkylArtistWait .aw-actions{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px;}
#arkylArtistWait button{border-radius:10px;padding:9px 16px;font-weight:700;font-size:.92rem;cursor:pointer;}
#arkylArtistWait .aw-retry{background:#c46a4b;color:#fff;border:none;}
#arkylArtistWait .aw-close{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.3);}
@keyframes awSpin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){#arkylArtistWait .aw-spin{animation-duration:2.4s}}`;
                    document.head.appendChild(st);
                }
                el = document.createElement('div');
                el.id = 'arkylArtistWait';
                el.setAttribute('role', 'status');
                el.setAttribute('aria-live', 'polite');
                el.innerHTML = '<div class="aw-card"><div class="aw-spin" aria-hidden="true"></div><div class="aw-msg"></div><div class="aw-sub"></div><div class="aw-actions"></div></div>';
                document.body.appendChild(el);
                return el;
            }
            function text(msg, sub) {
                ensure();
                el.querySelector('.aw-msg').textContent = msg;
                el.querySelector('.aw-sub').textContent = sub || '';
            }
            function clear() { timers.forEach(clearTimeout); timers = []; }
            function show() {
                ensure(); clear();
                el.classList.remove('fail');
                el.querySelector('.aw-actions').innerHTML = '';
                text('Chargement de votre espace artiste…');
                el.classList.add('show');
            }
            function hide() { clear(); if (el) el.classList.remove('show'); }
            function fail(msg, sub, onRetry) {
                ensure(); clear();
                el.classList.add('fail', 'show');
                text(msg, sub);
                const actions = el.querySelector('.aw-actions');
                actions.innerHTML = '';
                if (onRetry) {
                    const b = document.createElement('button');
                    b.type = 'button'; b.className = 'aw-retry'; b.textContent = 'Réessayer';
                    b.onclick = () => { hide(); onRetry(); };
                    actions.appendChild(b);
                }
                const c = document.createElement('button');
                c.type = 'button'; c.className = 'aw-close'; c.textContent = 'Fermer';
                c.onclick = hide;
                actions.appendChild(c);
            }
            return { show, hide, fail };
        })();
        window.ArkylAttenteArtiste = ArkylAttenteArtiste;

        /**
         * Demande au serveur le compte artiste lié au compte Google connecté.
         * Si le serveur tarde (erreur réseau, 502/503/504, réponse illisible), on réessaie
         * toutes les 3 s pendant 90 s au plus. Résultat : ok | not_found | expired | refused | down.
         */
        async function _arkylVerifierCompteArtiste() {
            const body = JSON.stringify({
                google_id: String(currentUser.id || currentUser.googleId || ''),
                email: currentUser.email || ''
            });
            const deadline = Date.now() + 90000;
            let lastErr = '';
            for (;;) {
                const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const timer = ctrl ? setTimeout(() => ctrl.abort(), 45000) : null;
                try {
                    const resp = await fetch('/auth.php?action=login_google', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body,
                        signal: ctrl ? ctrl.signal : undefined
                    });
                    if (resp.status === 401) return { kind: 'expired' };
                    let data = null;
                    try { data = await resp.json(); } catch (_) { /* page d'erreur du réveil */ }
                    if (data && data.success) return { kind: 'ok', data };
                    if (data && data.not_found) return { kind: 'not_found', data };
                    if (data && resp.status === 403) return { kind: 'refused', data };
                    lastErr = (data && (data.message || data.error)) || ('HTTP ' + resp.status);
                } catch (err) {
                    lastErr = err && err.name === 'AbortError' ? 'délai dépassé' : 'réseau';
                } finally {
                    if (timer) clearTimeout(timer);
                }
                if (Date.now() + 3000 > deadline) return { kind: 'down', message: lastErr };
                await new Promise(r => setTimeout(r, 3000));
            }
        }

        // Gestion de l'Espace Artiste (bouton 🎨)
        let _artistSpaceOpening = false;
        async function handleArtistSpace() {
            // Si pas connecté Google → impossible de créer/accéder au compte artiste
            if (!currentUser) {
                showToast('⚠️ Connectez-vous avec Google pour accéder à l\'espace artiste.', 'error');
                return;
            }
            if (_artistSpaceOpening) return;   // double clic : la première demande est en cours
            _artistSpaceOpening = true;
            ArkylAttenteArtiste.show();

            let res;
            try {
                // Le serveur fait foi : plus d'entrée « au jugé » avec des données gardées dans le navigateur
                res = await _arkylVerifierCompteArtiste();
            } finally {
                _artistSpaceOpening = false;
            }
            if (res.kind === 'expired') {
                // Session refusée : on la ferme sur cet appareil (si l'évènement ne l'a pas déjà fait)
                if (currentUser) {
                    try { _arkylFinSessionLocale(); updateAuthUI(); } catch (e) { console.warn('Fin de session :', e); }
                }
                ArkylAttenteArtiste.fail('Merci de vous reconnecter',
                    'Pour protéger votre compte, reconnectez-vous avec Google (bouton en haut de la page), puis rouvrez l’Espace Artiste.');
                return;
            }
            if (!currentUser) { ArkylAttenteArtiste.hide(); return; }   // déconnecté entre-temps

            if (res.kind === 'ok') {
                const data = res.data;
                if (data.token) window.ArkylAPI.setToken(data.token, data.expires_in);
                currentUser.isArtist    = true;
                currentUser.user_id     = data.user_id;
                currentUser.artist_id   = data.user_id;
                currentUser.artistName  = data.artist_name;
                currentUser.role        = 'artist';
                safeStorage.set('arkyl_current_user', currentUser);
                // Profil affiché = celui du serveur (plus jamais une ancienne copie gardée dans le téléphone)
                _arkylEnregistrerProfilServeur(data);
                ArkylAttenteArtiste.hide();
                switchToArtistMode();
                return;
            }

            if (res.kind === 'not_found') {
                // Aucun compte artiste en base pour ce compte Google : le statut « artiste » gardé
                // dans ce navigateur (ancienne base de données) n'est plus valable.
                if (currentUser.isArtist || currentUser.artist_id) {
                    currentUser.isArtist = false;
                    delete currentUser.artist_id;
                    delete currentUser.user_id;
                    delete currentUser.artistName;
                    if (currentUser.role === 'artist') delete currentUser.role;
                    safeStorage.set('arkyl_current_user', currentUser);
                }
                _arkylOublierProfilLocal();
                ArkylAttenteArtiste.hide();
                openArtistRegistration();
                return;
            }

            if (res.kind === 'refused') {
                // Session artiste ouverte par e-mail + mot de passe : déjà vérifiée par le serveur
                if (currentUser.isArtist && window.ArkylAPI && window.ArkylAPI.getToken()) {
                    ArkylAttenteArtiste.hide();
                    switchToArtistMode();
                    return;
                }
                ArkylAttenteArtiste.fail('Accès impossible', (res.data && res.data.message) || 'Connectez-vous avec Google.');
                return;
            }

            console.warn('handleArtistSpace — serveur indisponible :', res.message);
            ArkylAttenteArtiste.fail('Impossible d’ouvrir votre espace pour le moment',
                'Vérifiez votre connexion internet, puis réessayez.', handleArtistSpace);
        }

        // Connexion rapide pour les artistes existants
        function handleQuickArtistLogin() {
            const email = prompt('🎨 CONNEXION ARTISTE\n\n' +
                'Entrez votre email artiste:\n\n' +
                'Exemple: artiste@exemple.com'
            );
            
            if (!email || !email.trim()) return;

            const cleanEmail = email.trim();
            
            // Vérifier si l'email correspond à un artiste dans artistsData
            let artistName = null;
            for (const [name, data] of Object.entries(artistsData)) {
                if (data.email.toLowerCase() === cleanEmail.toLowerCase()) {
                    artistName = name;
                    break;
                }
            }

            if (!artistName) {
                alert('❌ Cet email ne correspond à aucun artiste enregistré.\n\nUtilisez "Devenir Artiste" pour créer un nouveau profil.');
                return;
            }

            // Mettre à jour l'utilisateur actuel en artiste
            currentUser.isArtist = true;
            currentUser.artistName = artistName;
            currentUser.name = artistName;
            currentUser.email = cleanEmail;
            currentUser.picture = (artistsData[artistName] && artistsData[artistName].profileImage) ? artistsData[artistName].profileImage : currentUser.picture;

            // Sauvegarder
            safeStorage.set('arkyl_current_user', currentUser);
            updateAuthUI();

            showToast('🎨 Espace Artiste activé avec succès!');
            addNotification('Espace Artiste Activé', `Bienvenue ${artistName}! Vous pouvez maintenant gérer votre profil et vos œuvres.`);
            
            // Ouvrir directement le profil artiste
            setTimeout(() => {
                openArtistEditModal();
            }, 1000);
        }

        function loginUser(userData, successMessage) {
            currentUser = userData;
            safeStorage.set('arkyl_current_user', userData);
            updateAuthUI();

           
            const _loginUid = userData.id || userData.googleId || userData.email;
            chargerPanierUtilisateur(_loginUid);
            chargerAdresseUtilisateur(_loginUid); // charger l'adresse liée à ce compte
            chargerChoixLivraison(_loginUid); // choix de livraison de chaque panier

            if (userData.isAdmin) {
                showToast(`🎉 Bienvenue Admin ${userData.name}!`);
                setTimeout(() => { goToAdmin(); }, 1500);
            } else {
                showToast(successMessage);
                // ✅ FIX Bug 5b : démarrer le polling notifs selon le rôle
                if (!userData.isArtist) {
                    // Client acheteur → poll notifications d'expédition
                    startClientNotifPolling();
                }
            }
        }

        // Charge le panier depuis la BDD et enrichit avec les données produits
        async function chargerPanierUtilisateur(userId) {
            if (!userId) return;
            try {
                const response = await fetch(
                    `/api_get_panier.php?user_id=${encodeURIComponent(userId)}`
                );
                const data = await response.json();
                if (!data.success) return;

                // Utiliser la vraie galerie API en priorité
                const allProducts = (window.toutesLesOeuvres && window.toutesLesOeuvres.length > 0)
                    ? window.toutesLesOeuvres
                    : getProducts();

                // Enrichir chaque item BDD avec les données complètes du produit (emoji, price, etc.)
                // PHP retourne data.data (pas data.items)
                cartItems = (data.data || data.items || []).map(item => {
                    const pid = item.artwork_id || item.id;
                    const product = allProducts.find(p => String(p.id) === String(pid));
                    // poids en BDD = kg (ex: 0.5) → convertir en grammes
                    const poidsKg = parseFloat(item.poids || (product && product.poids) || 0);
                    const weight_g = poidsKg > 0 ? Math.round(poidsKg * 1000) : 500;
                    // Pays/ville de l'œuvre : priorité item BDD > product galerie > vide
                    const origin_country = item.country || item.artist_country
                                        || (product && (product.country || product.artist_country)) || '';
                    const origin_city    = item.city || (product && product.city) || '';
                    if (product) {
                        return {
                            ...product,
                            id: String(product.id),
                            image: product.image || product.image_url || (product.photos && product.photos[0]) || '',
                            quantity: item.quantity || 1,
                            weight_g,
                            origin_country,
                            origin_city
                        };
                    }
                    return {
                        ...item,
                        id: String(pid),
                        quantity: item.quantity || 1,
                        weight_g,
                        origin_country,
                        origin_city
                    };
                }).filter(item => item.id) // enlever les items sans id valide
                  // Œuvres qui viennent d'être payées : le serveur ne les a peut-être pas encore retirées
                  .filter(item => !(window._oeuvresPayees && window._oeuvresPayees.has(String(item.id))));

                updateBadges();

                // Si la page panier est déjà ouverte, la rafraîchir
                const cartPage = document.getElementById('cartPage');
                if (cartPage && cartPage.classList.contains('active')) renderCart();

                console.log(`🛒 Panier chargé : ${cartItems.length} article(s)`);
            } catch (e) {
                console.warn('Panier BDD inaccessible :', e.message);
            }
        }

        function handleLogout() {
            const userName = currentUser ? currentUser.name : 'utilisateur';
            const userType = currentUser && currentUser.isArtist ? 'Artiste' : currentUser && currentUser.isAdmin ? 'Admin' : 'Utilisateur';
            
            // Capturer la clé artiste AVANT de nullifier currentUser
            const artistKey = artistAccountKey();
            const hasArtistAccount = safeStorage.get(artistKey, null);
            const confirmMessage = hasArtistAccount 
                ? `🚪 Se déconnecter?\n\nVous êtes actuellement connecté comme ${userType}: ${userName}\n\n⚠️ Votre compte artiste sera également déconnecté.\n\nCliquez OK pour vous déconnecter.`
                : `🚪 Se déconnecter?\n\nVous êtes actuellement connecté comme ${userType}: ${userName}\n\nCliquez OK pour vous déconnecter.`;
            
            if (!confirm(confirmMessage)) return;

            _arkylFinSessionLocale();
            updateAuthUI();
            showToast('👋 Déconnecté avec succès - À bientôt!');

            // Hide user menu
            document.getElementById('userMenuDropdown').classList.remove('show');

            // Navigate to home page
            navigateTo('home');
        }

        /** Ferme la session sur cet appareil (sans question) : jeton, compte, caches, mode artiste. */
        function _arkylFinSessionLocale() {
            // Déconnecter de Google
            if (typeof google !== 'undefined' && google.accounts && google.accounts.id) {
                google.accounts.id.disableAutoSelect();
                console.log('✅ Déconnexion Google effectuée');
            }
            
            // Cet appareil ne doit plus recevoir les notifications de ce compte
            if (window.ArkylPush) window.ArkylPush.onLogout();
            window._arkylPushUser = null;
            safeStorage.remove('arkyl_followed_artists');   // abonnements : propres à chaque compte

            // Déconnecter le compte utilisateur
            if (window.ArkylAPI) window.ArkylAPI.clearToken();   // supprime le jeton de session
            currentUser = null;
            safeStorage.remove('arkyl_current_user');
            
            // 🧹 Nettoyer AUSSI les clés simples utilisées par artist_dashboard.html
            // (Fix pour éviter les sessions fantômes après logout)
            try {
                localStorage.removeItem('user_id');
                localStorage.removeItem('user_name');
                localStorage.removeItem('user_email');
                console.log('✅ Clés simples supprimées (user_id, user_name, user_email)');
            } catch (e) {
                console.warn('⚠️ Erreur lors du nettoyage des clés simples:', e);
            }

            // Vider le panier et l'adresse en mémoire au logout (localStorage conservé par compte)
            cartItems = [];
            clientAddress = null;
            oublierChoixLivraison();

            // ── Réinitialiser tous les caches liés au compte ────────────
            productsCache = null;
            favoritesCache = null;
            lastRenderTime = {};
            window.toutesLesOeuvres = [];
            notifications = []; window.notifications = notifications;
            // Réinitialiser le db artiste pour ne pas laisser les données d'un compte sur l'autre
            db.switchArtist('default');
            db.artworks = [];
            db.sales = [];
            // 🔔 Arrêter le polling des notifications
            stopNotifPolling();

            updateBadges();
            
            // NE PAS supprimer le compte artiste du localStorage — il doit persister entre sessions
            // On efface seulement la mémoire active (db), pas le compte enregistré
            console.log('✅ Session artiste terminée (compte conservé pour reconnexion)');
            
            // Retour au mode client si on était VRAIMENT en mode artiste (style calculé : la valeur
            // en ligne est vide tant que l'espace n'a jamais été ouvert)
            const artistSpace = document.getElementById('artistSpace');
            if (artistSpace && getComputedStyle(artistSpace).display !== 'none') {
                switchToClientMode();
            }

            // Galerie BOLIA : retirer les outils d'administration encore affichés
            if (typeof window.boliaRefreshRights === 'function') {
                try { window.boliaRefreshRights(); } catch (e) { console.warn('BOLIA :', e); }
            }
        }

        // Session refusée par le serveur (jeton expiré, ou signé avant une mise à jour du serveur) :
        // on ferme la session sur cet appareil et on propose de se reconnecter avec Google,
        // au lieu de laisser la personne « connectée » avec des appels qui échouent tous.
        window.addEventListener('arkyl-session-expired', () => {
            if (!currentUser) return;
            try {
                _arkylFinSessionLocale();
                updateAuthUI();
                const dd = document.getElementById('userMenuDropdown');
                if (dd) dd.classList.remove('show');
            } catch (e) {
                console.warn('Fin de session :', e);
            }
            // Proposition « Continuer avec Google » (One Tap) quand le navigateur le permet
            try {
                if (typeof google !== 'undefined' && google.accounts && google.accounts.id) google.accounts.id.prompt();
            } catch (_) { /* le bouton Google reste affiché en haut */ }
        });

        function updateAuthUI() {
            if (window.ArkylMessages) setTimeout(() => window.ArkylMessages.refresh(), 300);   // messages du compte connecté
            const loginBtn = document.getElementById('googleLoginBtn');
            const profileBtn = document.getElementById('userProfileBtn');
            const userAvatar = document.getElementById('userAvatar');
            const userName = document.getElementById('userName');
            const adminBadge = document.getElementById('adminBadge');
            const adminMenuBtn = document.getElementById('adminMenuBtn');
            const adminNewsMenuBtn = document.getElementById('adminNewsMenuBtn');
            const adminOrdersMenuBtn = document.getElementById('adminOrdersMenuBtn');

            // Injecter le bouton Trésorerie s'il n'existe pas encore
            if (!document.getElementById('adminTresoMenuBtn') && adminOrdersMenuBtn) {
                const tresoBtn = document.createElement('div');
                tresoBtn.id = 'adminTresoMenuBtn';
                tresoBtn.style.cssText = adminOrdersMenuBtn.style.cssText;
                tresoBtn.style.display = 'none';
                tresoBtn.innerHTML = `<span style="font-size:1.1rem;">💰</span><span>Trésorerie</span>`;
                tresoBtn.style.cursor = 'pointer';
                tresoBtn.setAttribute('onclick', 'goToAdminTreso()');
                // Copier les styles hover du bouton voisin
                tresoBtn.onmouseover = function() { this.style.background = 'rgba(212,175,55,0.15)'; };
                tresoBtn.onmouseout  = function() { this.style.background = ''; };
                adminOrdersMenuBtn.insertAdjacentElement('afterend', tresoBtn);
            }
            const artistMenuBtn = document.getElementById('artistMenuBtn');
            const backToClientBtn = document.getElementById('backToClientBtn');
            const floatingGalleryBtn = document.getElementById('floatingGalleryBtn');
            
            // Update user menu header
            const userMenuName = document.getElementById('userMenuName');
            const userMenuType = document.getElementById('userMenuType');

            if (currentUser) {
                // Notifications sur le téléphone : rattacher cet appareil, ou proposer de les activer
                const pushId = String(currentUser.id || currentUser.googleId || currentUser.email || '');
                if (window.ArkylPush && window._arkylPushUser !== pushId) {
                    window._arkylPushUser = pushId;
                    setTimeout(() => window.ArkylPush.onLogin(), 2000);
                    setTimeout(() => syncFollowedArtists(), 2500);   // abonnements aux artistes (serveur)
                }
                if (window.ArkylPush) window.ArkylPush.refreshUI();
                // Show profile, hide login
                loginBtn.style.display = 'none';
                profileBtn.style.display = 'flex';
                
                // Update user menu header
                if (userMenuName) userMenuName.textContent = currentUser.name;
                if (userMenuType) {
                    if (currentUser.isAdmin) {
                        userMenuType.textContent = '👑 Administrateur';
                        userMenuType.style.background = 'linear-gradient(135deg, #ff4757, #c23616)';
                        userMenuType.style.color = 'white';
                    } else if (currentUser.isArtist) {
                        userMenuType.textContent = '🎨 Artiste';
                        userMenuType.style.background = 'linear-gradient(135deg, var(--or), var(--bronze))';
                        userMenuType.style.color = '#1a1a1a';
                    } else {
                        userMenuType.textContent = '👤 Visiteur';
                        userMenuType.style.background = 'rgba(255,255,255,0.15)';
                        userMenuType.style.color = 'white';
                    }
                }
                
                // Handle artist profile image or regular avatar
                if (currentUser.isArtist && currentUser.artistName) {
                    const artistData = artistsData[currentUser.artistName];
                    if (artistData && artistData.profileImage) {
                        userAvatar.src = artistData.profileImage;
                    } else {
                        userAvatar.src = currentUser.picture || '';
                    }
                    // Add artist badge to username display
                    userName.innerHTML = `${escapeHtml(currentUser.name)} <span class="artist-badge-nav">Artiste</span>`;
                } else {
                    userAvatar.src = currentUser.picture;
                    userName.textContent = currentUser.name;
                }
                
                // Show admin badge and buttons if admin
                if (currentUser.isAdmin) {
                    adminBadge.style.display = 'block';
                    // Signal admin : commandes à rembourser / artistes à payer (badges du menu)
                    setTimeout(refreshAdminAlerts, 500);
                    if (!window._arkylAdminAlertsTimer) window._arkylAdminAlertsTimer = setInterval(refreshAdminAlerts, 180000);
                    
                    // Check if we're on admin page or client page
                    const isAdminPage = window.location.pathname.includes('arkyl_admin.html');
                    
                    if (isAdminPage) {
                        // On admin page: hide "Panneau Admin", show "Retour Galerie"
                        adminMenuBtn.style.display = 'none';
                        adminNewsMenuBtn.style.display = 'none';
                        if (adminOrdersMenuBtn) adminOrdersMenuBtn.style.display = 'none';
                        const m1 = document.getElementById('adminMessagesMenuBtn'); if (m1) m1.style.display = 'none';
                        const t1 = document.getElementById('adminTresoMenuBtn'); if (t1) t1.style.display = 'none';
                        backToClientBtn.style.display = 'flex';
                        floatingGalleryBtn.classList.add('show');
                    } else {
                        // On client page: show "Panneau Admin" and "Gérer Actualités"
                        adminMenuBtn.style.display = 'flex';
                        adminNewsMenuBtn.style.display = 'flex';
                        if (adminOrdersMenuBtn) adminOrdersMenuBtn.style.display = 'flex';
                        const m2 = document.getElementById('adminMessagesMenuBtn'); if (m2) m2.style.display = 'flex';
                        const t2 = document.getElementById('adminTresoMenuBtn'); if (t2) t2.style.display = 'flex';
                        backToClientBtn.style.display = 'none';
                        floatingGalleryBtn.classList.remove('show');
                    }
                } else {
                    adminBadge.style.display = 'none';
                    adminMenuBtn.style.display = 'none';
                    adminNewsMenuBtn.style.display = 'none';
                    if (adminOrdersMenuBtn) adminOrdersMenuBtn.style.display = 'none';
                    const m3 = document.getElementById('adminMessagesMenuBtn'); if (m3) m3.style.display = 'none';
                    backToClientBtn.style.display = 'none';
                    floatingGalleryBtn.classList.remove('show');
                }
                
                // Show artist menu button if user is an artist
                if (currentUser.isArtist) {
                    artistMenuBtn.style.display = 'flex';
                } else {
                    artistMenuBtn.style.display = 'none';
                }
            } else {
                // Show login, hide profile
                loginBtn.style.display = 'flex';
                profileBtn.style.display = 'none';
                floatingGalleryBtn.classList.remove('show');
            }
        }

        // === SYSTÈME ORBITAL HAMBURGER ===
        if (typeof window.orbitalOpen === 'undefined') window.orbitalOpen = false;
        var orbitalOpen = window.orbitalOpen;

        function positionOrbitalItems() {
            // Système orbital remplacé par panneau latéral — rien à positionner
            const authItem = document.getElementById('authContainer');
            if (authItem) {
                if (orbitalOpen) {
                    authItem.classList.add('orbital-visible');
                } else {
                    authItem.classList.remove('orbital-visible');
                }
            }
        }

        function _clearHamburgerInlineStyles() {
            // Supprimer uniquement les styles inline résiduels de l'ancien système orbital
            document.querySelectorAll('#hamburgerDropdown .hamburger-menu-item').forEach(el => {
                el.style.removeProperty('top');
                el.style.removeProperty('left');
                el.style.removeProperty('position');
                el.style.removeProperty('transition-delay');
                el.style.removeProperty('width');
            });
        }

        function toggleHamburgerMenu() {
            const btn = document.getElementById('hamburgerBtn');
            const dropdown = document.getElementById('hamburgerDropdown');
            const overlay = document.getElementById('hamburgerOverlay');
            orbitalOpen = !orbitalOpen;
            _clearHamburgerInlineStyles();
            btn.classList.toggle('active', orbitalOpen);
            dropdown.classList.toggle('open', orbitalOpen);
            if (overlay) overlay.classList.toggle('active', orbitalOpen);
            // Délai d'animation échelonné pour chaque item
            if (orbitalOpen) {
                document.querySelectorAll('#hamburgerDropdown .hamburger-menu-item').forEach((el, i) => {
                    el.style.transitionDelay = (i * 50) + 'ms';
                });
            } else {
                document.querySelectorAll('#hamburgerDropdown .hamburger-menu-item').forEach(el => {
                    el.style.transitionDelay = '0ms';
                });
            }
            positionOrbitalItems();
            if (orbitalOpen) updateHamburgerOrderBadges();
        }

        function closeHamburgerMenu() {
            const btn = document.getElementById('hamburgerBtn');
            const dropdown = document.getElementById('hamburgerDropdown');
            const overlay = document.getElementById('hamburgerOverlay');
            orbitalOpen = false;
            btn.classList.remove('active');
            dropdown.classList.remove('open');
            if (overlay) overlay.classList.remove('active');
            positionOrbitalItems();
        }

        function createHamburgerOverlay() {
            return document.getElementById('hamburgerOverlay');
        }

        // Fermer le menu hamburger en cliquant ailleurs
        document.addEventListener('click', function(e) {
            const btn = document.getElementById('hamburgerBtn');
            const dropdown = document.getElementById('hamburgerDropdown');
            if (btn && dropdown && !btn.contains(e.target) && !dropdown.contains(e.target)) {
                closeHamburgerMenu();
            }
        });

        // Repositionner si fenêtre redimensionnée
        window.addEventListener('resize', function() {
            positionOrbitalItems();
        });

        function toggleUserMenu() {
            const dropdown = document.getElementById('userMenuDropdown');
            dropdown.classList.toggle('show');
        }

        function goToAdmin() {
            if (!currentUser || !currentUser.isAdmin) {
                showToast('⚠️ Accès réservé aux administrateurs');
                return;
            }
            
            // Close menu and navigate to admin page
            document.getElementById('userMenuDropdown').classList.remove('show');
            navigateTo('admin');
            // ⭐ FIX : Charger les vraies données depuis le serveur avant d'afficher le panneau
            switchAdminTab('overview'); // renderAdminOverview reloads itself
        }

        function goToAdminNews() {
            if (!currentUser || !currentUser.isAdmin) {
                showToast('⚠️ Accès réservé aux administrateurs');
                return;
            }
            
            // Close menu and navigate to admin news page
            document.getElementById('userMenuDropdown').classList.remove('show');
            navigateTo('adminNews');
            renderNewsList();
        }

        function goToAdminMessages() {
            document.getElementById('userMenuDropdown').classList.remove('show');
            if (!currentUser || !currentUser.isAdmin) {
                showToast('⚠️ Accès réservé aux administrateurs');
                return;
            }
            navigateTo('adminMessages');
        }

        // ==================== ADMIN MANAGEMENT FUNCTIONS ====================
        
        // Get products from memory cache or use default
        function getProducts() {
            return safeStorage.get('arkyl_products', sampleProducts);
        }

        // Save products to memory cache
        function saveProducts(products) {
            safeStorage.set('arkyl_products', products);
        }

        // Switch between admin tabs
        function switchAdminTab(tab) {
            // Update tab buttons
            document.querySelectorAll('.admin-tab-btn').forEach(btn => btn.classList.remove('active'));
            document.querySelectorAll('.admin-section').forEach(section => section.classList.remove('active'));
            
            if (tab === 'overview') {
                document.getElementById('adminTabOverview').classList.add('active');
                document.getElementById('adminOverviewSection').classList.add('active');
                renderAdminOverview();
            } else if (tab === 'artworks') {
                document.getElementById('adminTabArtworks').classList.add('active');
                document.getElementById('adminArtworksSection').classList.add('active');
                renderAdminArtworks();
            } else if (tab === 'artists') {
                document.getElementById('adminTabArtists').classList.add('active');
                document.getElementById('adminArtistsSection').classList.add('active');
                renderAdminArtists();
            } else if (tab === 'tresorerie') {
                // Injecter le bouton onglet si absent
                if (!document.getElementById('adminTabTresorerie')) {
                    const tabBar = document.querySelector('.admin-tabs') || document.getElementById('adminTabArtists')?.parentElement;
                    if (tabBar) {
                        const btn = document.createElement('button');
                        btn.id = 'adminTabTresorerie';
                        btn.className = 'admin-tab-btn';
                        btn.textContent = '💰 Trésorerie';
                        btn.onclick = () => switchAdminTab('tresorerie');
                        tabBar.appendChild(btn);
                    }
                }
                // Injecter la section si absente
                if (!document.getElementById('adminTresorerieSection')) {
                    const container = document.getElementById('adminOverviewSection')?.parentElement;
                    if (container) {
                        const section = document.createElement('div');
                        section.id = 'adminTresorerieSection';
                        section.className = 'admin-section';
                        section.innerHTML = `
                            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; margin-bottom: 28px;">

                                <div style="background: #1e1e1e; padding: 18px; border-radius: 12px; text-align: center; border: 1px solid rgba(212,175,55,0.2);">
                                    <div style="color: #888; font-size: 0.8rem; margin-bottom: 6px; letter-spacing: 0.5px;">TOTAL ENCAISSÉ</div>
                                    <div id="treso-total" style="color: #d4af37; font-size: 1.5rem; font-weight: 800;">—</div>
                                    <div style="color:#555;font-size:11px;margin-top:4px;">Toutes commandes confondues</div>
                                </div>

                                <div style="background: #1e1e1e; padding: 18px; border-radius: 12px; text-align: center; border: 1px solid rgba(40,167,69,0.2);">
                                    <div style="color: #888; font-size: 0.8rem; margin-bottom: 6px; letter-spacing: 0.5px;">BÉNÉFICES ARKYL (35%)</div>
                                    <div id="treso-arkyl" style="color: #28a745; font-size: 1.5rem; font-weight: 800;">—</div>
                                    <div style="color:#555;font-size:11px;margin-top:4px;">Commission sur ventes</div>
                                </div>

                                <div style="background: #1e1e1e; padding: 18px; border-radius: 12px; text-align: center; border: 1px solid rgba(255,193,7,0.25);">
                                    <div style="color: #888; font-size: 0.8rem; margin-bottom: 6px; letter-spacing: 0.5px;">⏳ EN ATTENTE DE VERSEMENT</div>
                                    <div id="treso-artistes" style="color: #ffc107; font-size: 1.5rem; font-weight: 800;">—</div>
                                    <div style="color:#555;font-size:11px;margin-top:4px;">Commandes livrées non virées</div>
                                </div>

                                <div style="background: #1e1e1e; padding: 18px; border-radius: 12px; text-align: center; border: 1px solid rgba(76,175,80,0.2);">
                                    <div style="color: #888; font-size: 0.8rem; margin-bottom: 6px; letter-spacing: 0.5px;">✅ DÉJÀ VERSÉ AUX ARTISTES</div>
                                    <div id="treso-artistes-verses" style="color: #4caf50; font-size: 1.5rem; font-weight: 800;">—</div>
                                    <div style="color:#555;font-size:11px;margin-top:4px;">Fonds libérés confirmés</div>
                                </div>

                            </div>
                            <h4 style="color: #d4af37; margin: 0 0 12px 0;">⚡ Paiements urgents</h4>
                            <div id="liste-paiements-urgents" style="color: #aaa; font-style: italic;">Chargement…</div>
                            <h4 style="color: #a0a0b0; margin: 30px 0 12px 0; border-top: 1px solid #333; padding-top: 20px;">
                                🧾 Historique des virements effectués
                            </h4>
                            <div id="liste-transactions-historique" style="color: #aaa; font-style: italic;">Chargement…</div>

                            <h4 style="color: #a0a0b0; margin: 30px 0 12px 0; border-top: 1px solid #333; padding-top: 20px;">
                                🧾 Historique des virements effectués
                            </h4>
                            <div id="liste-transactions-historique" style="color: #aaa; font-style: italic;">Chargement…</div>
                        `;
                        container.appendChild(section);
                    }
                }
                document.getElementById('adminTabTresorerie')?.classList.add('active');
                document.getElementById('adminTresorerieSection')?.classList.add('active');
                chargerTresorerieAdmin();
            }
        }

        // ========== ADMIN SEARCH FUNCTIONS ==========
        
        function performAdminSearch() {
            const query = document.getElementById('adminSearchInput').value.trim().toLowerCase();
            
            if (!query) {
                showToast('⚠️ Veuillez entrer un terme de recherche');
                return;
            }

            const products = getProducts();
            // Utilise la variable globale newsItems (chargée depuis le serveur)
            
            // Search in artworks
            const artworkResults = products.filter(p => 
                p.title.toLowerCase().includes(query) || 
                p.artist.toLowerCase().includes(query) ||
                p.category.toLowerCase().includes(query) ||
                (p.badge && p.badge.toLowerCase().includes(query))
            );

            // Search in artists
            const artistResults = Object.keys(artistsData).filter(artistName =>
                artistName.toLowerCase().includes(query) ||
                (artistsData[artistName].bio && artistsData[artistName].bio.toLowerCase().includes(query)) ||
                (artistsData[artistName].specialty && artistsData[artistName].specialty.toLowerCase().includes(query))
            );

            // Search in news
            const newsResults = newsItems.filter(news =>
                (news.text && news.text.toLowerCase().includes(query)) ||
                (news.gradient && news.gradient.toLowerCase().includes(query))
            );

            // Display results
            displayAdminSearchResults(artworkResults, artistResults, newsResults, query);
        }

        function displayAdminSearchResults(artworks, artists, news, query) {
            const resultsContainer = document.getElementById('adminSearchResults');
            const resultsTitle = document.getElementById('adminSearchResultsTitle');
            const resultsContent = document.getElementById('adminSearchResultsContent');

            const totalResults = artworks.length + artists.length + news.length;

            if (totalResults === 0) {
                resultsTitle.textContent = `Aucun résultat pour "${query}"`;
                resultsContent.innerHTML = `
                    <p style="color: rgba(255,255,255,0.7); text-align: center; padding: 20px;">
                        Aucune œuvre, artiste ou actualité ne correspond à votre recherche.
                    </p>
                `;
                resultsContainer.style.display = 'block';
                return;
            }

            resultsTitle.textContent = `${totalResults} résultat(s) trouvé(s) pour "${query}"`;
            
            let html = '<div style="display: flex; flex-direction: column; gap: 20px;">';

            // Artworks Results
            if (artworks.length > 0) {
                html += `
                    <div>
                        <h4 style="font-family: 'Inter', sans-serif; font-size: 16px; font-weight: 600; color: #c026d3; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
                            <span>🖼️</span>
                            <span>Œuvres (${artworks.length})</span>
                        </h4>
                        <div style="display: grid; gap: 10px;">
                `;
                
                artworks.forEach(artwork => {
                    html += `
                        <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 15px; display: flex; align-items: center; gap: 15px; transition: all 0.3s ease; cursor: pointer; border: 1px solid rgba(255,255,255,0.1);" onmouseover="this.style.background='rgba(255,255,255,0.08)'" onmouseout="this.style.background='rgba(255,255,255,0.05)'" onclick="switchAdminTab('artworks'); setTimeout(() => document.getElementById('artwork-${artwork.id}')?.scrollIntoView({behavior: 'smooth', block: 'center'}), 300);">
                            <img loading="lazy" src="${escapeHtml(artwork.image)}" alt="${escapeHtml(artwork.title)}" style="width: 60px; height: 60px; border-radius: 8px; object-fit: cover;">
                            <div style="flex: 1;">
                                <div style="font-family: 'Inter', sans-serif; font-size: 15px; font-weight: 600; color: white; margin-bottom: 3px;">${escapeHtml(artwork.title)}</div>
                                <div style="font-family: 'Inter', sans-serif; font-size: 13px; color: rgba(255,255,255,0.6);">par ${escapeHtml(artwork.artist)} • ${escapeHtml(artwork.category)}</div>
                            </div>
                            <div style="font-family: 'Inter', sans-serif; font-size: 14px; font-weight: 600; color: #9333ea;">${formatPrice(artwork.price)}</div>
                        </div>
                    `;
                });
                
                html += '</div></div>';
            }

            // Artists Results
            if (artists.length > 0) {
                html += `
                    <div>
                        <h4 style="font-family: 'Inter', sans-serif; font-size: 16px; font-weight: 600; color: #c026d3; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
                            <span>👨‍🎨</span>
                            <span>Artistes (${artists.length})</span>
                        </h4>
                        <div style="display: grid; gap: 10px;">
                `;
                
                artists.forEach(artistName => {
                    const artist = artistsData[artistName] || {};
                    html += `
                        <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 15px; display: flex; align-items: center; gap: 15px; transition: all 0.3s ease; cursor: pointer; border: 1px solid rgba(255,255,255,0.1);" onmouseover="this.style.background='rgba(255,255,255,0.08)'" onmouseout="this.style.background='rgba(255,255,255,0.05)'" onclick="switchAdminTab('artists'); setTimeout(() => [...document.querySelectorAll('[data-artist-name]')].find(e => e.dataset.artistName === '${escapeJsAttr(artistName)}')?.scrollIntoView({behavior: 'smooth', block: 'center'}), 300);">
                            <div style="width: 60px; height: 60px; border-radius: 50%; background: ${artist.avatarGradient || 'linear-gradient(135deg, #667eea, #764ba2)'}; display: flex; align-items: center; justify-content: center; font-size: 28px;">
                                ${escapeHtml(artist.avatar) || '👤'}
                            </div>
                            <div style="flex: 1;">
                                <div style="font-family: 'Inter', sans-serif; font-size: 15px; font-weight: 600; color: white; margin-bottom: 3px;">${escapeHtml(artistName)}</div>
                                <div style="font-family: 'Inter', sans-serif; font-size: 13px; color: rgba(255,255,255,0.6);">${escapeHtml(artist.specialty) || 'Artiste'}</div>
                            </div>
                        </div>
                    `;
                });
                
                html += '</div></div>';
            }

            // News Results
            if (news.length > 0) {
                html += `
                    <div>
                        <h4 style="font-family: 'Inter', sans-serif; font-size: 16px; font-weight: 600; color: #c026d3; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
                            <span>📰</span>
                            <span>Actualités (${news.length})</span>
                        </h4>
                        <div style="display: grid; gap: 10px;">
                `;
                
                news.forEach((item, index) => {
                    html += `
                        <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 15px; display: flex; align-items: center; gap: 15px; transition: all 0.3s ease; cursor: pointer; border: 1px solid rgba(255,255,255,0.1);" onmouseover="this.style.background='rgba(255,255,255,0.08)'" onmouseout="this.style.background='rgba(255,255,255,0.05)'" onclick="goToAdminNews();">
                            <div style="font-size: 32px;">${item.icon || '📢'}</div>
                            <div style="flex: 1;">
                                <div style="font-family: 'Inter', sans-serif; font-size: 14px; color: white;">${escapeHtml(item.text)}</div>
                            </div>
                        </div>
                    `;
                });
                
                html += '</div></div>';
            }

            html += '</div>';
            
            resultsContent.innerHTML = html;
            resultsContainer.style.display = 'block';
            
            showToast(`✅ ${totalResults} résultat(s) trouvé(s)`);
        }

        function clearAdminSearch() {
            document.getElementById('adminSearchInput').value = '';
            document.getElementById('adminSearchResults').style.display = 'none';
            showToast('🔄 Recherche effacée');
        }

        // ========== ARTWORKS FILTER FUNCTIONS ==========
        
        function filterArtworks() {
            const query = document.getElementById('artworksSearchInput').value.trim().toLowerCase();
            const container = document.getElementById('adminArtworksList');
            const products = getProducts();
            
            if (!query) {
                // Show all artworks if search is empty
                renderAdminArtworks();
                return;
            }
            
            const filteredProducts = products.filter(p => 
                p.title.toLowerCase().includes(query) || 
                p.artist.toLowerCase().includes(query) ||
                p.category.toLowerCase().includes(query) ||
                (p.badge && p.badge.toLowerCase().includes(query))
            );
            
            if (filteredProducts.length === 0) {
                container.innerHTML = `
                    <div style="text-align: center; padding: 60px 20px; opacity: 0.7;">
                        <div style="font-size: 60px; margin-bottom: 20px;">🔍</div>
                        <h3>Aucun résultat</h3>
                        <p>Aucune œuvre ne correspond à "${query}"</p>
                    </div>
                `;
                return;
            }
            
            container.innerHTML = filteredProducts.map(product => `
                <div class="admin-item-card" id="artwork-${product.id}">
                    <div class="admin-item-image">
                        <img loading="lazy" src="${escapeHtml(product.image)}" alt="${escapeHtml(product.title)}" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22100%22 height=%22100%22%3E%3Crect fill=%22%23ddd%22 width=%22100%22 height=%22100%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2240%22%3E🎨%3C/text%3E%3C/svg%3E'">
                    </div>
                    <div class="admin-item-info">
                        <div class="admin-item-title">${escapeHtml(product.title)}</div>
                        <div class="admin-item-subtitle">par ${escapeHtml(product.artist)}</div>
                        <div class="admin-item-meta">
                            <span>💰 ${formatPrice(product.price)}</span>
                            <span>🏷️ ${escapeHtml(product.category)}</span>
                            <span>🏆 ${escapeHtml(product.badge)}</span>
                        </div>
                    </div>
                    <div class="admin-item-actions">
                        <button class="admin-btn-edit" onclick="editArtwork(${product.id})">✏️ Modifier</button>
                        <button class="admin-btn-delete" onclick="deleteAdminArtwork(${product.id})">🗑️ Supprimer</button>
                    </div>
                </div>
            `).join('');
        }
        
        function clearArtworksSearch() {
            document.getElementById('artworksSearchInput').value = '';
            renderAdminArtworks();
            showToast('🔄 Recherche effacée');
        }

        // ========== ARTISTS FILTER FUNCTIONS ==========
        
        function filterArtists() {
            const query = document.getElementById('artistsSearchInput').value.trim().toLowerCase();
            const container = document.getElementById('adminArtistsList');
            const artists = Object.entries(artistsData);
            
            if (!query) {
                // Show all artists if search is empty
                renderAdminArtists();
                return;
            }
            
            const filteredArtists = artists.filter(([name, data]) =>
                name.toLowerCase().includes(query) ||
                (data.email && data.email.toLowerCase().includes(query)) ||
                (data.specialty && data.specialty.toLowerCase().includes(query)) ||
                (data.bio && data.bio.toLowerCase().includes(query))
            );
            
            if (filteredArtists.length === 0) {
                container.innerHTML = `
                    <div style="text-align: center; padding: 60px 20px; opacity: 0.7;">
                        <div style="font-size: 60px; margin-bottom: 20px;">🔍</div>
                        <h3>Aucun résultat</h3>
                        <p>Aucun artiste ne correspond à "${query}"</p>
                    </div>
                `;
                return;
            }
            
            container.innerHTML = filteredArtists.map(([name, data]) => `
                <div class="admin-item-card" data-artist-name="${escapeHtml(name)}">
                    <div class="admin-item-image admin-artist-avatar">
                        ${escapeHtml(data.avatar)}
                    </div>
                    <div class="admin-item-info">
                        <div class="admin-item-title">${escapeHtml(name)}</div>
                        <div class="admin-item-subtitle">${escapeHtml(data.specialty)}</div>
                        <div class="admin-item-meta">
                            <span>📧 ${escapeHtml(data.email)}</span>
                            <span>👥 ${data.followers} followers</span>
                            <span>🖼️ ${data.works} œuvres</span>
                            <span>⭐ ${data.rating}/5</span>
                        </div>
                    </div>
                    <div class="admin-item-actions">
                        <button class="admin-btn-secondary" style="background:rgba(212,175,55,0.15);color:#d4af37;border:1px solid rgba(212,175,55,0.3);padding:6px 12px;border-radius:8px;cursor:pointer;font-size:13px;" onclick="adminVoirProfilArtiste('${escapeJsAttr(name)}')">👁️ Voir profil</button>
                        <button class="admin-btn-edit" onclick="editArtist('${escapeJsAttr(name)}')">✏️ Modifier</button>
                        <button class="admin-btn-delete" onclick="deleteArtist('${escapeJsAttr(name)}')">🗑️ Supprimer</button>
                    </div>
                </div>
            `).join('');
        }

        // ===== MODALE PROFIL COMPLET ARTISTE (ADMIN) =====
        async function adminVoirProfilArtiste(name) {
            const data = artistsData[name] || {};

            // Créer ou réutiliser la modale
            let modal = document.getElementById('adminProfilArtisteModal');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'adminProfilArtisteModal';
                modal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:9999;align-items:center;justify-content:center;';
                modal.onclick = function(e){ if(e.target===this) this.style.display='none'; };
                document.body.appendChild(modal);
            }

            modal.innerHTML = '<div style="text-align:center;color:#d4af37;padding:60px;font-size:18px;">⏳ Chargement du profil...</div>';
            modal.style.display = 'flex';

            // Charger les données fraîches depuis l'API
            let artist = null;
            try {
                const resp = await fetch(`/api_modifier_profil.php?artist_name=${encodeURIComponent(name)}&t=${Date.now()}`);
                const result = await resp.json();
                if (result.success && result.artist) artist = result.artist;
            } catch(e) {}

            // Fusionner avec données locales si API échoue
            if (!artist) artist = { name, ...data };

            const avatarHtml = (artist.avatar && (artist.avatar.startsWith('http') || artist.avatar.startsWith('data:')))
                ? `<img src="${escapeHtml(artist.avatar)}" style="width:90px;height:90px;border-radius:50%;object-fit:cover;border:3px solid #d4af37;">`
                : `<div style="font-size:70px;line-height:90px;">${escapeHtml(artist.avatar) || '👨🏿‍🎨'}</div>`;

            const specialty = Array.isArray(artist.specialty) ? artist.specialty.join(', ') : (artist.specialty || '—');
            const dateInscription = artist.created_at ? new Date(artist.created_at).toLocaleDateString('fr-FR', {day:'2-digit',month:'long',year:'numeric'}) : '—';
            const revenus = typeof artist.total_revenus === 'number' ? artist.total_revenus.toLocaleString('fr-FR', {minimumFractionDigits:0}) + ' FCFA' : '—';

            let social = {};
            try { social = typeof artist.social === 'string' ? JSON.parse(artist.social) : (artist.social || {}); } catch(e) {}

            const socialHtml = Object.entries(social).filter(([k,v])=>v).map(([k,v]) => `
                <a href="${escapeHtml(safeUrl(v))}" target="_blank" style="display:inline-flex;align-items:center;gap:6px;color:#d4af37;text-decoration:none;background:rgba(212,175,55,0.1);padding:5px 12px;border-radius:20px;font-size:13px;border:1px solid rgba(212,175,55,0.2);">
                    ${k==='instagram'?'📸':k==='facebook'?'📘':k==='twitter'?'🐦':k==='tiktok'?'🎵':'🔗'} ${k}
                </a>`).join('') || '<span style="opacity:0.5;font-size:13px;">Aucun réseau social</span>';

            modal.innerHTML = `
            <div style="background:#1a1a0e;border:1px solid rgba(212,175,55,0.3);border-radius:20px;width:90%;max-width:600px;max-height:90vh;overflow-y:auto;padding:0;">
                <!-- Header -->
                <div style="background:linear-gradient(135deg,rgba(212,175,55,0.15),rgba(139,90,43,0.2));padding:30px;border-radius:20px 20px 0 0;text-align:center;position:relative;">
                    <button onclick="document.getElementById('adminProfilArtisteModal').style.display='none'" style="position:absolute;top:15px;right:15px;background:rgba(255,255,255,0.1);border:none;color:#fff;width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:18px;">×</button>
                    <div style="margin-bottom:12px;">${avatarHtml}</div>
                    <h2 style="color:#d4af37;margin:0 0 4px;font-size:22px;">${escapeHtml(artist.name) || escapeHtml(name)}</h2>
                    <div style="color:rgba(255,255,255,0.6);font-size:14px;">${escapeHtml(specialty)}</div>
                    ${artist.country ? `<div style="margin-top:6px;font-size:13px;opacity:0.7;">📍 ${escapeHtml(artist.country)}</div>` : ''}
                </div>

                <!-- Stats rapides -->
                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:rgba(212,175,55,0.1);">
                    <div style="background:#1a1a0e;text-align:center;padding:16px 8px;">
                        <div style="color:#d4af37;font-size:22px;font-weight:700;">${artist.artworks_count ?? data.works ?? 0}</div>
                        <div style="color:rgba(255,255,255,0.5);font-size:11px;">Œuvres</div>
                    </div>
                    <div style="background:#1a1a0e;text-align:center;padding:16px 8px;">
                        <div style="color:#d4af37;font-size:22px;font-weight:700;">${artist.total_ventes ?? 0}</div>
                        <div style="color:rgba(255,255,255,0.5);font-size:11px;">Ventes</div>
                    </div>
                    <div style="background:#1a1a0e;text-align:center;padding:16px 8px;">
                        <div style="color:#d4af37;font-size:15px;font-weight:700;">${revenus}</div>
                        <div style="color:rgba(255,255,255,0.5);font-size:11px;">Revenus</div>
                    </div>
                </div>

                <!-- Détails -->
                <div style="padding:24px;">
                    <!-- Coordonnées -->
                    <div style="margin-bottom:20px;">
                        <div style="color:#d4af37;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:1px;margin-bottom:12px;border-bottom:1px solid rgba(212,175,55,0.2);padding-bottom:6px;">📋 Coordonnées</div>
                        <div style="display:grid;gap:10px;">
                            <div style="display:flex;align-items:center;gap:10px;">
                                <span style="opacity:0.5;min-width:20px;">📧</span>
                                <span style="color:rgba(255,255,255,0.9);font-size:14px;">${escapeHtml(artist.email) || '—'}</span>
                            </div>
                            <div style="display:flex;align-items:center;gap:10px;">
                                <span style="opacity:0.5;min-width:20px;">📞</span>
                                <span style="color:rgba(255,255,255,0.9);font-size:14px;">${escapeHtml(artist.phone) || '—'}</span>
                            </div>
                            ${artist.website ? `<div style="display:flex;align-items:center;gap:10px;">
                                <span style="opacity:0.5;min-width:20px;">🌐</span>
                                <a href="${escapeHtml(safeUrl(artist.website))}" target="_blank" style="color:#d4af37;font-size:14px;text-decoration:none;">${escapeHtml(artist.website)}</a>
                            </div>` : ''}
                            <div style="display:flex;align-items:center;gap:10px;">
                                <span style="opacity:0.5;min-width:20px;">📅</span>
                                <span style="color:rgba(255,255,255,0.9);font-size:14px;">Inscrit le ${dateInscription}</span>
                            </div>
                        </div>
                    </div>

                    <!-- Bio -->
                    ${artist.bio ? `<div style="margin-bottom:20px;">
                        <div style="color:#d4af37;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px;border-bottom:1px solid rgba(212,175,55,0.2);padding-bottom:6px;">📝 Biographie</div>
                        <p style="color:rgba(255,255,255,0.75);font-size:14px;line-height:1.6;margin:0;">${escapeHtml(artist.bio)}</p>
                    </div>` : ''}

                    <!-- Réseaux sociaux -->
                    <div style="margin-bottom:20px;">
                        <div style="color:#d4af37;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px;border-bottom:1px solid rgba(212,175,55,0.2);padding-bottom:6px;">🔗 Réseaux sociaux</div>
                        <div style="display:flex;flex-wrap:wrap;gap:8px;">${socialHtml}</div>
                    </div>

                    <!-- Actions -->
                    <div style="display:flex;gap:10px;justify-content:center;margin-top:24px;">
                        <button onclick="document.getElementById('adminProfilArtisteModal').style.display='none';editArtist('${escapeJsAttr(name)}')" style="background:rgba(212,175,55,0.15);color:#d4af37;border:1px solid rgba(212,175,55,0.4);padding:10px 20px;border-radius:10px;cursor:pointer;font-size:14px;">✏️ Modifier</button>
                        <button onclick="document.getElementById('adminProfilArtisteModal').style.display='none'" style="background:rgba(255,255,255,0.05);color:rgba(255,255,255,0.6);border:1px solid rgba(255,255,255,0.1);padding:10px 20px;border-radius:10px;cursor:pointer;font-size:14px;">Fermer</button>
                    </div>
                </div>
            </div>`;
        }
        
        function clearArtistsSearch() {
            document.getElementById('artistsSearchInput').value = '';
            renderAdminArtists();
            showToast('🔄 Recherche effacée');
        }

        // ========== ADMIN OVERVIEW DASHBOARD ==========
        
        async function renderAdminOverview() {
            // ⭐ FIX : S'assurer que les données sont chargées avant d'afficher
            await loadAdminDataFromServer(); // always reload
            const products = getProducts();
            const artists = Object.keys(artistsData);
            // Utilise la variable globale newsItems (chargée depuis le serveur)
            
            // Update statistics (catalogue)
            var _x=document.getElementById('overviewArtworksCount'); if(_x) _x.textContent=products.length;
            var _y=document.getElementById('overviewArtistsCount'); if(_y) _y.textContent=artists.length;
            document.getElementById('overviewNewsCount').textContent = newsItems.length;
            
            // ⭐ FIX : Chiffre d'affaires RÉEL depuis le serveur (pas les prix du catalogue)
            try {
                const resp = await fetch('/api_commandes.php?action=list&admin=1');
                const json = await resp.json();
                if (json.success && json.orders) {
                    const commandes = json.orders.filter(o => o.status !== 'annulée');
                    const totalCA = commandes.reduce((sum, o) => sum + parseFloat(o.total || 0), 0);
                    const nbVentes = commandes.length;
                    document.getElementById('overviewTotalValue').textContent = totalCA.toLocaleString('fr-FR');
                    // Mettre à jour le compteur de ventes si l'élément existe
                    const elVentes = document.getElementById('overviewSalesCount');
                    if (elVentes) elVentes.textContent = nbVentes;
                }
            } catch(e) {
                // Fallback : somme des prix catalogue
                const totalValue = products.reduce((sum, p) => sum + (p.price || 0), 0);
                document.getElementById('overviewTotalValue').textContent = formatPrice(totalValue).replace(' FCFA', '');
            }
            
            // Render top artists
            renderTopArtists();
            
            // Render recent activity
            renderRecentActivity();
            
            // Trésorerie disponible via l'onglet dédié (switchAdminTab('tresorerie'))
        }
        

        async function clearAdminCache() { Object.keys(localStorage).filter(function(k){return k.startsWith("arkyl_products")||k.startsWith("arkyl_artists");}).forEach(function(k){localStorage.removeItem(k);}); artistsData={}; showToast("Cache vide!"); await renderAdminOverview(); }
        window.clearAdminCache = clearAdminCache;

        function renderTopArtists() {
            const container = document.getElementById('topArtistsList');
            const products = getProducts();
            
            // Count artworks per artist
            const artistCounts = {};
            products.forEach(p => {
                artistCounts[p.artist] = (artistCounts[p.artist] || 0) + 1;
            });
            
            // Sort by count
            const sortedArtists = Object.entries(artistCounts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5);
            
            if (sortedArtists.length === 0) {
                container.innerHTML = `
                    <div style="text-align: center; padding: 20px; opacity: 0.6;">
                        <div style="font-size: 2em; margin-bottom: 10px;">👨‍🎨</div>
                        <p>Aucun artiste pour le moment</p>
                    </div>
                `;
                return;
            }
            
            container.innerHTML = sortedArtists.map(([name, count], index) => {
                const artistData = artistsData[name] || {};
                const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}`;
                
                return `
                    <div class="top-artist-item">
                        <div class="top-artist-rank">${medal}</div>
                        <div class="top-artist-avatar" style="overflow:hidden;">
                            ${artistData.avatar && (artistData.avatar.startsWith('http') || artistData.avatar.startsWith('data:'))
                                ? buildMiniAvatar({ profile_image: artistData.avatar, avatar: '🎨', avatar_style: artistData.avatarStyle || 'slices', name }, 60, null)
                                : '<div style="font-size:24px;display:flex;align-items:center;justify-content:center;width:100%;height:100%;">👤</div>'
                            }
                        </div>
                        <div class="top-artist-info">
                            <div class="top-artist-name">${escapeHtml(name)}</div>
                            <div class="top-artist-count">${count} œuvre${count > 1 ? 's' : ''}</div>
                        </div>
                    </div>
                `;
            }).join('');
        }
        
        function renderRecentActivity() {
            const container = document.getElementById('recentActivityList');
            const activities = safeStorage.get('arkyl_admin_activity', []);
            
            if (activities.length === 0) {
                container.innerHTML = `
                    <div style="text-align: center; padding: 20px; opacity: 0.6;">
                        <div style="font-size: 2em; margin-bottom: 10px;">⏱️</div>
                        <p>Aucune activité récente</p>
                    </div>
                `;
                return;
            }
            
            const recentActivities = activities.slice(0, 5);
            
            container.innerHTML = recentActivities.map(activity => `
                <div class="recent-activity-item">
                    <div class="activity-icon">${activity.icon}</div>
                    <div class="activity-details">
                        <div class="activity-title">${escapeHtml(activity.title)}</div>
                        <div class="activity-time">${formatActivityTime(activity.timestamp)}</div>
                    </div>
                </div>
            `).join('');
        }
        
        function logAdminActivity(icon, title) {
            const activities = safeStorage.get('arkyl_admin_activity', []);
            activities.unshift({
                icon,
                title,
                timestamp: Date.now()
            });
            
            // Keep only last 20 activities
            if (activities.length > 20) {
                activities.length = 20;
            }
            
            safeStorage.set('arkyl_admin_activity', activities);
        }
        
        function formatActivityTime(timestamp) {
            const now = Date.now();
            const diff = now - timestamp;
            const minutes = Math.floor(diff / 60000);
            const hours = Math.floor(diff / 3600000);
            const days = Math.floor(diff / 86400000);
            
            if (minutes < 1) return 'À l\'instant';
            if (minutes < 60) return `Il y a ${minutes} min`;
            if (hours < 24) return `Il y a ${hours}h`;
            if (days < 7) return `Il y a ${days}j`;
            
            return new Date(timestamp).toLocaleDateString('fr-FR');
        }

        // ========== ARTWORKS MANAGEMENT ==========
        
        function renderAdminArtworks() {
            const container = document.getElementById('adminArtworksList');
            const products = getProducts();
            
            if (products.length === 0) {
                showSkeletonLoader('adminArtworksList', 5, 'list');
                // ⭐ FIX : Recharger depuis le serveur si vide (au lieu d'attendre 2s puis abandonner)
                loadAdminDataFromServer().then(() => {
                    const fresh = getProducts();
                    if (fresh.length === 0) {
                        container.innerHTML = `
                            <div style="text-align: center; padding: 60px 20px; opacity: 0.7;">
                                <div style="font-size: 60px; margin-bottom: 20px;">🖼️</div>
                                <h3>Aucune œuvre</h3>
                                <p>Aucune œuvre publiée pour le moment</p>
                            </div>
                        `;
                    } else {
                        renderAdminArtworks(); // Réafficher avec les données fraîches
                    }
                });
                return;
            }
            
            container.innerHTML = products.map(product => `
                <div class="admin-item-card" id="artwork-${product.id}">
                    <div class="admin-item-image">
                        <img loading="lazy" src="${escapeHtml(product.image)}" alt="${escapeHtml(product.title)}" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22100%22 height=%22100%22%3E%3Crect fill=%22%23ddd%22 width=%22100%22 height=%22100%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2240%22%3E🎨%3C/text%3E%3C/svg%3E'">
                    </div>
                    <div class="admin-item-info">
                        <div class="admin-item-title">${escapeHtml(product.title)}</div>
                        <div class="admin-item-subtitle">par ${escapeHtml(product.artist)}</div>
                        <div class="admin-item-meta">
                            <span>💰 ${formatPrice(product.price)}</span>
                            <span>🏷️ ${escapeHtml(product.category)}</span>
                            <span>🏆 ${escapeHtml(product.badge)}</span>
                        </div>
                    </div>
                    <div class="admin-item-actions">
                        <button class="admin-btn-edit" onclick="editArtwork(${product.id})">✏️ Modifier</button>
                        <button class="admin-btn-delete" onclick="deleteAdminArtwork(${product.id})">🗑️ Supprimer</button>
                    </div>
                </div>
            `).join('');
        }

        function openAddArtworkModal() {
            document.getElementById('artworkModalTitle').textContent = '➕ Nouvelle Œuvre';
            document.getElementById('artworkTitle').value = '';
            document.getElementById('artworkArtist').value = '';
            document.getElementById('artworkCategory').value = 'Peinture';
            document.getElementById('artworkPrice').value = '';
            document.getElementById('artworkImage').value = '';
            document.getElementById('artworkBadge').value = 'Nouveau';
            document.getElementById('artworkEditId').value = '';
            
            // Populate artist dropdown
            populateArtistDropdown();
            
            document.getElementById('adminArtworkModal').style.display = 'flex';
        }

        function populateArtistDropdown() {
            const select = document.getElementById('artworkArtist');
            const artistNames = Object.keys(artistsData);
            
            select.innerHTML = '<option value="">-- Sélectionner un artiste --</option>' + 
                artistNames.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
        }

        function editArtwork(id) {
            const products = getProducts();
            const product = products.find(p => p.id === id);
            
            if (!product) return;
            
            document.getElementById('artworkModalTitle').textContent = '✏️ Modifier l\'œuvre';
            document.getElementById('artworkTitle').value = product.title;
            document.getElementById('artworkArtist').value = product.artist;
            document.getElementById('artworkCategory').value = product.category;
            document.getElementById('artworkPrice').value = product.price;
            document.getElementById('artworkImage').value = product.image;
            document.getElementById('artworkBadge').value = product.badge;
            document.getElementById('artworkEditId').value = id;
            
            populateArtistDropdown();
            
            document.getElementById('adminArtworkModal').style.display = 'flex';
        }

        function saveAdminArtwork() {
            const title = document.getElementById('artworkTitle').value.trim();
            const artist = document.getElementById('artworkArtist').value;
            const category = document.getElementById('artworkCategory').value;
            const price = parseInt(document.getElementById('artworkPrice').value);
            const image = document.getElementById('artworkImage').value.trim();
            const badge = document.getElementById('artworkBadge').value;
            const editId = document.getElementById('artworkEditId').value;
            
            if (!title || !artist || !price || !image) {
                showToast('⚠️ Veuillez remplir tous les champs');
                return;
            }
            
            const products = getProducts();
            
            if (editId) {
                // Update existing artwork
                const index = products.findIndex(p => p.id === parseInt(editId));
                if (index !== -1) {
                    products[index] = {
                        ...products[index],
                        title, artist, category, price, image, badge
                    };
                    showToast('✅ Œuvre mise à jour avec succès');
                    logAdminActivity('✏️', `Œuvre modifiée: ${title}`);
                }
            } else {
                // Add new artwork
                const newId = Math.max(...products.map(p => p.id), 0) + 1;
                products.push({
                    id: newId,
                    title, artist, category, price, image, badge
                });
                showToast('✅ Nouvelle œuvre ajoutée');
                logAdminActivity('➕', `Nouvelle œuvre: ${title}`);
            }
            
            saveProducts(products);
            closeArtworkModal();
            renderAdminArtworks();
            
            // Update the main gallery if it's visible
            if (document.getElementById('homePage').classList.contains('active')) {
                (typeof afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) ? afficherOeuvresFiltrees() : (typeof chargerLaVraieGalerie === 'function' ? chargerLaVraieGalerie() : null);
            }
        }

        async function deleteAdminArtwork(id) {
            if (!confirm('Êtes-vous sûr de vouloir supprimer cette œuvre ?')) return;
            
            try {
                // Appel API pour supprimer de la base de données PostgreSQL
                const resp = await fetch('/api_supprimer_oeuvre.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: id })
                });
                const data = await resp.json();
                if (!data.success) {
                    showToast('❌ Erreur serveur : ' + (data.message || 'Suppression impossible'));
                    return;
                }

                let products = getProducts();
                const artwork = products.find(p => p.id === id);
                const artworkTitle = artwork ? artwork.title : 'Œuvre';
                
                products = products.filter(p => p.id !== id);
                saveProducts(products);
                
                showToast('🗑️ Œuvre supprimée');
                logAdminActivity('🗑️', `Œuvre supprimée: ${artworkTitle}`);
                renderAdminArtworks();
                
                // Update the main gallery if it's visible
                if (document.getElementById('homePage').classList.contains('active')) {
                    (typeof afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) ? afficherOeuvresFiltrees() : (typeof chargerLaVraieGalerie === 'function' ? chargerLaVraieGalerie() : null);
                }
            } catch (error) {
                showToast('❌ Erreur réseau : ' + error.message);
                console.error('Erreur suppression admin:', error);
            }
        }

        function closeArtworkModal() {
            document.getElementById('adminArtworkModal').style.display = 'none';
        }

        // ========== ARTISTS MANAGEMENT ==========
        
        function renderAdminArtists() {
            const container = document.getElementById('adminArtistsList');
            const artists = Object.entries(artistsData);
            
            if (artists.length === 0) {
                // ⭐ FIX : Recharger depuis le serveur si artistsData vide
                container.innerHTML = '<div style="text-align:center;padding:40px;opacity:0.6;">⏳ Chargement des artistes...</div>';
                loadAdminDataFromServer().then(() => {
                    if (Object.keys(artistsData).length === 0) {
                        container.innerHTML = `
                            <div style="text-align: center; padding: 60px 20px; opacity: 0.7;">
                                <div style="font-size: 60px; margin-bottom: 20px;">👨‍🎨</div>
                                <h3>Aucun artiste</h3>
                                <p>Aucun artiste enregistré pour le moment</p>
                            </div>
                        `;
                    } else {
                        renderAdminArtists(); // Réafficher avec les données fraîches
                    }
                });
                return;
            }
            
            container.innerHTML = artists.map(([name, data]) => `
                <div class="admin-item-card" data-artist-name="${escapeHtml(name)}">
                    <div class="admin-item-image admin-artist-avatar">
                        ${escapeHtml(data.avatar)}
                    </div>
                    <div class="admin-item-info">
                        <div class="admin-item-title">${escapeHtml(name)}</div>
                        <div class="admin-item-subtitle">${escapeHtml(data.specialty)}</div>
                        <div class="admin-item-meta">
                            <span>📧 ${escapeHtml(data.email)}</span>
                            <span>👥 ${data.followers} followers</span>
                            <span>🖼️ ${data.works} œuvres</span>
                            <span>⭐ ${data.rating}/5</span>
                        </div>
                    </div>
                    <div class="admin-item-actions">
                        <button class="admin-btn-secondary" style="background:rgba(212,175,55,0.15);color:#d4af37;border:1px solid rgba(212,175,55,0.3);padding:6px 12px;border-radius:8px;cursor:pointer;font-size:13px;" onclick="adminVoirProfilArtiste('${escapeJsAttr(name)}')">👁️ Voir profil</button>
                        <button class="admin-btn-edit" onclick="editArtist('${escapeJsAttr(name)}')">✏️ Modifier</button>
                        <button class="admin-btn-delete" onclick="deleteArtist('${escapeJsAttr(name)}')">🗑️ Supprimer</button>
                    </div>
                </div>
            `).join('');
        }

        // ===== MODALE PROFIL COMPLET ARTISTE (ADMIN) =====
        function openAddArtistModal() {
            document.getElementById('artistModalTitle').textContent = '➕ Nouvel Artiste';
            document.getElementById('artistName').value = '';
            document.getElementById('artistEmail').value = '';
            document.getElementById('artistAvatar').value = '👨🏿‍🎨';
            document.getElementById('artistSpecialty').value = '';
            document.getElementById('artistBio').value = '';
            document.getElementById('artistEditName').value = '';
            
            document.getElementById('adminArtistModal').style.display = 'flex';
        }

        function editArtist(name) {
            const artist = artistsData[name];
            if (!artist) return;
            
            document.getElementById('artistModalTitle').textContent = '✏️ Modifier l\'artiste';
            document.getElementById('artistName').value = name;
            document.getElementById('artistEmail').value = artist.email;
            document.getElementById('artistAvatar').value = artist.avatar;
            document.getElementById('artistSpecialty').value = artist.specialty;
            document.getElementById('artistBio').value = artist.bio;
            document.getElementById('artistEditName').value = name;
            
            document.getElementById('adminArtistModal').style.display = 'flex';
        }

        function saveArtist() {
            const name = document.getElementById('artistName').value.trim();
            const email = document.getElementById('artistEmail').value.trim();
            const avatar = document.getElementById('artistAvatar').value;
            const specialty = document.getElementById('artistSpecialty').value.trim();
            const bio = document.getElementById('artistBio').value.trim();
            const editName = document.getElementById('artistEditName').value;
            
            if (!name || !email || !specialty || !bio) {
                showToast('⚠️ Veuillez remplir tous les champs');
                return;
            }
            
            if (editName && editName !== name) {
                // Rename artist - delete old and create new
                delete artistsData[editName];
                
                // Update artworks with the new artist name
                let products = getProducts();
                products = products.map(p => {
                    if (p.artist === editName) {
                        return { ...p, artist: name };
                    }
                    return p;
                });
                saveProducts(products);
            }
            
            artistsData[name] = {
                email,
                avatar,
                profileImage: artistsData[editName]?.profileImage || null,
                specialty,
                bio,
                followers: artistsData[editName]?.followers || 0,
                works: artistsData[editName]?.works || 0,
                rating: artistsData[editName]?.rating || 0
            };
            
            saveArtistsData();
            closeArtistModal();
            renderAdminArtists();
            
            logAdminActivity(editName ? '✏️' : '➕', editName ? `Artiste modifié: ${name}` : `Nouvel artiste: ${name}`);
            showToast(editName ? '✅ Artiste mis à jour' : '✅ Nouvel artiste ajouté');
        }

        function deleteArtist(name) {
            // Check if artist has artworks
            const products = getProducts();
            const hasArtworks = products.some(p => p.artist === name);
            
            if (hasArtworks) {
                if (!confirm(`⚠️ L'artiste "${name}" a des œuvres associées. Voulez-vous vraiment le supprimer ? Les œuvres seront conservées.`)) {
                    return;
                }
            } else {
                if (!confirm(`Êtes-vous sûr de vouloir supprimer l'artiste "${name}" ?`)) {
                    return;
                }
            }
            
            delete artistsData[name];
            saveArtistsData();
            
            logAdminActivity('🗑️', `Artiste supprimé: ${name}`);
            showToast('🗑️ Artiste supprimé');
            renderAdminArtists();
        }

        function closeArtistModal() {
            document.getElementById('adminArtistModal').style.display = 'none';
        }

        // Close modals when clicking outside
        window.onclick = function(event) {
            if (event.target.classList.contains('artist-edit-modal')) {
                event.target.style.display = 'none';
            }
        };

        function backToClientMode() {
            // Close user menu
            document.getElementById('userMenuDropdown').classList.remove('show');
            
            // If we're on admin page, go back to main gallery
            if (window.location.pathname.includes('arkyl_admin.html')) {
                window.location.href = 'arkyl_fixed_v3.html';
            } else {
                // If already on main page, just navigate to home
                navigateTo('home');
                showToast('🏪 Retour à la galerie');
            }
        }

        function goToOrders() {
            // Close user menu
            document.getElementById('userMenuDropdown').classList.remove('show');
            
            // Navigate to orders page
            navigateTo('orders');
        }

        function goToAdminTreso() {
            document.getElementById('userMenuDropdown').classList.remove('show');
            if (!currentUser || !currentUser.isAdmin) {
                showToast('⚠️ Accès réservé aux administrateurs');
                return;
            }
            navigateTo('admin');
            loadAdminDataFromServer().then(() => {
                // Désactiver tous les onglets, n'afficher que la trésorerie
                // ⭐ FIX : utiliser '.admin-section' (cohérent avec switchAdminTab)
                document.querySelectorAll('.admin-tab-btn').forEach(b => b.classList.remove('active'));
                document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
                switchAdminTab('tresorerie');
            });
        }

        function goToAdminOrders() {
            // Close user menu
            document.getElementById('userMenuDropdown').classList.remove('show');
            
            // Navigate to admin orders page
            navigateTo('adminOrders');
        }

        // Close user menu when clicking outside
        document.addEventListener('click', function(event) {
            const dropdown = document.getElementById('userMenuDropdown');
            const profileBtn = document.getElementById('userProfileBtn');
            
            if (dropdown && profileBtn) {
                if (!dropdown.contains(event.target) && !profileBtn.contains(event.target)) {
                    dropdown.classList.remove('show');
                }
            }
        });

        // ==================== NAVIGATION ====================
        function navigateTo(page) {
            const targetPage = document.getElementById(page + 'Page');
            if (!targetPage) {
                console.warn('navigateTo: page introuvable →', page + 'Page');
                return;
            }
            document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
            targetPage.classList.add('active');
            document.body.classList.toggle('light-page', page === 'bolia' || page === 'myArtists');
            
            if (page === 'favorites') renderFavorites();
            else if (page === 'cart') { renderCart(); verifierPanierVsVendus(); }
            else if (page === 'orders') renderOrders();
            else if (page === 'adminOrders') renderAdminOrders();
            else if (page === 'home') {
                if (window.toutesLesOeuvres && window.toutesLesOeuvres.length > 0) {
                    if (typeof afficherOeuvresFiltrees === 'function') afficherOeuvresFiltrees();
                } else if (typeof chargerLaVraieGalerie === 'function') {
                    chargerLaVraieGalerie();
                }
            }
            else if (page === 'myArtists') renderMyArtistsPage();
            else if (page === 'bolia' && typeof renderBoliaPage === 'function') renderBoliaPage();
            else if (page === 'adminMessages' && window.ArkylAdminMessages) window.ArkylAdminMessages.render();
            
            // Historique de navigation (fusionné ici, plus besoin du wrapper)
            if (typeof updateNavigationHistory === 'function') updateNavigationHistory(page);
            
            window.scrollTo(0, 0);
        }

        // ==================== PRODUCTS ====================
        // Galerie gérée par chargerLaVraieGalerie() dans galerie.js

        // ============ GESTION DES LIKES AVEC DONNÉES CENTRALISÉES ============
        async function toggleLikeDB(event, artworkId) {
            event.stopPropagation();
            
            // Vérifier si l'utilisateur est connecté
            if (!currentUser) {
                alert("⚠️ Connectez-vous pour aimer une œuvre !");
                return;
            }
            
            const btnElement = event.target;
            
            try {
                // Chercher si le like existe déjà
                const likeIndex = appData.interactions.likes.findIndex(
                    like => like.artwork_id === artworkId && like.user_email === currentUser.email
                );
                
                if (likeIndex !== -1) {
                    // Supprimer le like
                    appData.interactions.likes.splice(likeIndex, 1);
                    btnElement.innerHTML = '🤍';
                    showToast('Retiré des favoris');
                } else {
                    // Ajouter le like
                    appData.interactions.likes.push({
                        artwork_id: artworkId,
                        user_email: currentUser.email,
                        created_at: new Date().toISOString()
                    });
                    btnElement.innerHTML = '❤️';
                    showToast('Ajouté aux favoris ❤️');
                }
                
                // Sauvegarder les modifications
                await saveAppData();
                
            } catch (error) {
                console.error('❌ Erreur lors du like:', error);
            }
        }

        // Charger les likes de l'utilisateur
        async function loadUserLikes() {
            if (!currentUser) return;
            
            try {
                const response = await fetch(`api_interactions.php?action=get_user_likes&user_email=${encodeURIComponent(currentUser.email)}`);
                const result = await response.json();
                
                if (result.success && result.data) {
                    // Mettre à jour les cœurs dans l'interface
                    result.data.forEach(artworkId => {
                        const likeBtn = document.querySelector(`.like-button[onclick*="${artworkId}"]`);
                        if (likeBtn) {
                            likeBtn.innerHTML = '❤️';
                        }
                    });
                }
            } catch (error) {
                console.log('⚠️ Impossible de charger les likes');
            }
        }

        

        // Multi-sélection catégories

        // Init opacity boutons catégorie
        document.addEventListener('DOMContentLoaded', function() {
            const cats = document.getElementById('categoryBtns');
            if (cats) {
                cats.querySelectorAll('.filter-btn').forEach(b => b.style.opacity = '0');
                cats.dataset.open = '0';
            }
        });
        function selectCategory(btn) {
            const cats = document.getElementById('categoryBtns');
            const allBtns = cats ? cats.querySelectorAll('.filter-btn[data-cat]') : [];
            const cat = btn.dataset.cat;
            // Sélection unique : désactiver tous puis activer celui-ci
            // Si déjà actif et pas "all" => désélectionner (= tout afficher)
            if (btn.classList.contains('active') && cat !== 'all') {
                btn.classList.remove('active');
                window.currentCategory = 'all';
                currentCategory = 'all';
            } else {
                allBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                window.currentCategory = cat;
                currentCategory = cat;
            }
            if (typeof window.afficherOeuvresFiltrees === 'function') {
                window.afficherOeuvresFiltrees();
            } else {
                (typeof afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) ? afficherOeuvresFiltrees() : (typeof chargerLaVraieGalerie === 'function' ? chargerLaVraieGalerie() : null);
            }
        }

        function toggleCategoryBtns(e) {
            if (e) e.stopPropagation();
            const cats = document.getElementById('categoryBtns');
            const btns = Array.from(cats.querySelectorAll('.filter-btn'));
            const isOpen = cats.dataset.open === '1';
            const n = btns.length;
            // Directions douces en arc horizontal
            const directions = [
                { tx: '-80px', ty: '-8px'  },
                { tx: '-60px', ty: '-25px' },
                { tx: '-35px', ty: '-38px' },
                { tx: '0px',   ty: '-45px' },
                { tx: '35px',  ty: '-38px' },
                { tx: '60px',  ty: '-25px' },
                { tx: '80px',  ty: '-8px'  },
                { tx: '80px',  ty: '18px'  },
                { tx: '55px',  ty: '35px'  },
                { tx: '20px',  ty: '45px'  },
                { tx: '-20px', ty: '45px'  },
                { tx: '-55px', ty: '35px'  },
            ];
            if (isOpen) {
                // Fermeture : blur + scale + glissement
                cats.dataset.open = '0';
                btns.forEach((btn, i) => {
                    const ri = n - 1 - i; // ordre inverse
                    const d = directions[ri % directions.length];
                    btn.style.setProperty('--tx', d.tx);
                    btn.style.setProperty('--ty', d.ty);
                    btn.style.pointerEvents = 'none';
                    btn.style.animationDelay = (i * 0.025) + 's';
                    btn.style.animation = 'none';
                    requestAnimationFrame(() => {
                        btn.style.animation = `btnEclate 0.4s cubic-bezier(0.4,0,0.6,1) forwards`;
                        btn.style.animationDelay = (i * 0.025) + 's';
                    });
                });
                setTimeout(() => {
                    btns.forEach(btn => {
                        btn.style.animation = '';
                        btn.style.opacity = '0';
                        btn.style.pointerEvents = '';
                    });
                    cats.inert = true; // ⭐ Remettre inert après fermeture
                }, 500);
            } else {
                // Ouverture : depuis la direction avec spring
                cats.dataset.open = '1';
                cats.inert = false; // ⭐ Retirer inert avant l'animation
                btns.forEach((btn, i) => {
                    const d = directions[i % directions.length];
                    btn.style.setProperty('--tx', d.tx);
                    btn.style.setProperty('--ty', d.ty);
                    btn.style.opacity = '0';
                    btn.style.animation = 'none';
                    btn.style.pointerEvents = 'auto';
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => {
                            btn.style.animation = `btnEntre 0.5s cubic-bezier(0.34,1.4,0.64,1) forwards`;
                            btn.style.animationDelay = (i * 0.04) + 's';
                        });
                    });
                });
            }
        }
        function closeFilterPanel() {
            const cats = document.getElementById('categoryBtns');
            if (cats && cats.dataset.open === '1') toggleCategoryBtns(null);
        }

        function filterProducts(category, btn) {
            const cats = document.getElementById('categoryBtns');
            const allBtns = cats ? cats.querySelectorAll('.filter-btn') : [];
            if (category === 'all') {
                allBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                window.currentCategory = 'all';
            } else if (btn.classList.contains('active')) {
                btn.classList.remove('active');
                window.currentCategory = 'all';
            } else {
                allBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                window.currentCategory = category;
            }
            currentCategory = window.currentCategory;
            if (typeof window.afficherOeuvresFiltrees === 'function') {
                window.afficherOeuvresFiltrees();
            } else {
                (typeof afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) ? afficherOeuvresFiltrees() : (typeof chargerLaVraieGalerie === 'function' ? chargerLaVraieGalerie() : null);
            }
        }

        // ==================== FONCTION RAFRAÎCHIR LA GALERIE ====================

        // ===== ANIMATION CANVAS CROIX =====
        (function() {
            const SHAPES = ['cross', 'square', 'triangle', 'circle', 'x', 'star', 'diamond', 'cross'];
            const SHAPE_LABELS = ['✝', '■', '▲', '●', '✕', '★', '◆', '✝'];
            const DURATION = 400; // ms par forme
            let animFrame = null;
            let animStartTime = null;
            let isAnimating = false;
            let shapeIndex = 0;
            let morphProgress = 0; // 0→1 entre deux formes

            function getGold(alpha) {
                return `rgba(212,175,55,${alpha})`;
            }

            // Retourne les points d'une forme en coordonnées [-1,1]
            function getShapePoints(shape, t) {
                const pts = [];
                switch(shape) {
                    case 'cross': {
                        // Croix latine : 12 points
                        const w=0.28, h=0.85, arm=0.28, armY=-0.12;
                        return [
                            [-w, -h],[w,-h],[w,armY-arm],[1-0.1,armY-arm],
                            [1-0.1,armY+arm],[w,armY+arm],[w,h],[-w,h],
                            [-w,armY+arm],[-1+0.1,armY+arm],[-1+0.1,armY-arm],[-w,armY-arm]
                        ];
                    }
                    case 'square': {
                        return [[-0.8,-0.8],[0.8,-0.8],[0.8,0.8],[-0.8,0.8]];
                    }
                    case 'triangle': {
                        return [[0,-0.9],[0.85,0.75],[-0.85,0.75]];
                    }
                    case 'circle': {
                        const n=12;
                        for(let i=0;i<n;i++){
                            const a=Math.PI*2*i/n - Math.PI/2;
                            pts.push([Math.cos(a)*0.82, Math.sin(a)*0.82]);
                        }
                        return pts;
                    }
                    case 'x': {
                        const s=0.28;
                        return [
                            [0,-s],[0.7-s,-0.85],[0.85,-0.7],[s,0],
                            [0.85,0.7],[0.7-s,0.85],[0,s],[-(0.7-s),0.85],
                            [-0.85,0.7],[-s,0],[-0.85,-0.7],[-(0.7-s),-0.85]
                        ];
                    }
                    case 'star': {
                        const n=5, r1=0.85, r2=0.38;
                        for(let i=0;i<n*2;i++){
                            const a=Math.PI*i/n - Math.PI/2;
                            const r=i%2===0?r1:r2;
                            pts.push([Math.cos(a)*r, Math.sin(a)*r]);
                        }
                        return pts;
                    }
                    case 'diamond': {
                        return [[0,-0.9],[0.65,0],[0,0.9],[-0.65,0]];
                    }
                }
                return [[0,0]];
            }

            function normalizePoints(pts, n) {
                // Interpoler pour avoir exactement n points
                if(pts.length === n) return pts;
                const result = [];
                for(let i=0;i<n;i++){
                    const t = i/n * pts.length;
                    const i0 = Math.floor(t) % pts.length;
                    const i1 = (i0+1) % pts.length;
                    const f = t - Math.floor(t);
                    result.push([
                        pts[i0][0]*(1-f) + pts[i1][0]*f,
                        pts[i0][1]*(1-f) + pts[i1][1]*f
                    ]);
                }
                return result;
            }

            function lerpPts(a, b, t) {
                const n = Math.max(a.length, b.length);
                const an = normalizePoints(a, n);
                const bn = normalizePoints(b, n);
                // easeInOutCubic
                const e = t < 0.5 ? 4*t*t*t : 1-Math.pow(-2*t+2,3)/2;
                return an.map((p,i) => [
                    p[0]*(1-e)+bn[i][0]*e,
                    p[1]*(1-e)+bn[i][1]*e
                ]);
            }

            function drawJesusCross(ctx, size, glow) {
                ctx.clearRect(0,0,size,size);
                const s = size;
                const grad = ctx.createLinearGradient(0,0,s,s);
                grad.addColorStop(0, '#f5e6c8');
                grad.addColorStop(0.4, '#d4af37');
                grad.addColorStop(1, '#8B6914');
                if(glow>0){ ctx.shadowColor='#ffe066'; ctx.shadowBlur=8*glow; }
                // Montant vertical (légèrement arrondi)
                const vx=s*0.38, vw=s*0.24;
                const vy=s*0.04, vh=s*0.76;
                // Bras horizontal
                const hx=s*0.12, hw=s*0.76;
                const hy=s*0.24, hh=s*0.22;
                // Pied effilé
                // Dessin
                ctx.beginPath();
                // montant haut
                ctx.moveTo(vx, vy);
                ctx.lineTo(vx+vw, vy);
                // bras droit haut
                ctx.lineTo(vx+vw, hy);
                ctx.lineTo(hx+hw, hy);
                ctx.lineTo(hx+hw, hy+hh);
                // retour montant droit bas
                ctx.lineTo(vx+vw, hy+hh);
                // bas montant → pied effilé
                ctx.lineTo(vx+vw, vy+vh);
                // pointe du pied
                ctx.lineTo(s/2, s*0.97);
                ctx.lineTo(vx, vy+vh);
                // bras gauche bas
                ctx.lineTo(vx, hy+hh);
                ctx.lineTo(hx, hy+hh);
                ctx.lineTo(hx, hy);
                ctx.lineTo(vx, hy);
                ctx.closePath();
                ctx.fillStyle = grad;
                ctx.fill();
                // Reflet lumineux
                ctx.fillStyle = 'rgba(255,255,255,0.28)';
                ctx.fillRect(s/2+s*0.02, vy+2, s*0.06, s*0.18);
                if(glow>0) ctx.shadowBlur=0;
            }

            function drawShape(ctx, pts, size, glow, isJesusCross) {
                if(isJesusCross) { drawJesusCross(ctx, size, glow); return; }
                const cx=size/2, cy=size/2, r=size/2*0.82;
                ctx.clearRect(0,0,size,size);
                if(glow>0) {
                    ctx.save();
                    ctx.shadowColor = '#ffe066';
                    ctx.shadowBlur = 8*glow;
                }
                const grad = ctx.createLinearGradient(0,0,size,size);
                grad.addColorStop(0, '#f5e6c8');
                grad.addColorStop(0.4, '#d4af37');
                grad.addColorStop(1, '#8B6914');
                ctx.beginPath();
                pts.forEach(([x,y],i)=>{
                    const px=cx+x*r, py=cy+y*r;
                    i===0?ctx.moveTo(px,py):ctx.lineTo(px,py);
                });
                ctx.closePath();
                ctx.fillStyle=grad;
                ctx.fill();
                ctx.strokeStyle='rgba(255,240,180,0.5)';
                ctx.lineWidth=0.8;
                ctx.stroke();
                if(glow>0) ctx.restore();
            }

            function animate(now) {
                const canvas = document.getElementById('crossCanvas');
                if(!canvas) return;
                const ctx = canvas.getContext('2d');
                const size = canvas.width;

                if(!animStartTime) animStartTime = now;
                const elapsed = now - animStartTime;
                const totalShapes = SHAPES.length;
                const totalDuration = DURATION * (totalShapes - 1);

                if(elapsed >= totalDuration) {
                    // Dessiner la croix finale
                    drawJesusCross(ctx, size, 0);
                    isAnimating = false;
                    return;
                }

                const progress = elapsed / DURATION;
                const si = Math.min(Math.floor(progress), totalShapes - 2);
                const t = progress - si;

                const shapeA = SHAPES[si];
                const shapeB = SHAPES[si+1];
                const ptsA = getShapePoints(shapeA);
                const ptsB = getShapePoints(shapeB);
                const morphed = lerpPts(ptsA, ptsB, t);
                const glow = Math.sin(t * Math.PI) * 0.8;
                // Si on repart/arrive sur cross → dessiner Jésus cross en fin
                const isJesusCross = (shapeA === 'cross' && t < 0.15) || (shapeB === 'cross' && t > 0.85);
                drawShape(ctx, morphed, size, glow, isJesusCross);

                animFrame = requestAnimationFrame(animate);
            }

            window.startCrossAnimation = function() {
                if(isAnimating) return;
                isAnimating = true;
                animStartTime = null;
                if(animFrame) cancelAnimationFrame(animFrame);
                animFrame = requestAnimationFrame(animate);
            };

            // Dessiner la croix par défaut au chargement
            document.addEventListener('DOMContentLoaded', function() {
                const canvas = document.getElementById('crossCanvas');
                if(!canvas) return;
                const ctx = canvas.getContext('2d');
                drawJesusCross(ctx, canvas.width, 0);
            });
        })();
        // ===== FIN ANIMATION CANVAS =====

        async function rafraichirGalerie(event) {
            const btn = document.getElementById('rafraichirBtn');
            if (btn) btn.disabled = true;

            // Lancer l'animation canvas
            if (typeof window.startCrossAnimation === 'function') {
                window.startCrossAnimation();
            }

            try {
                console.log('🔄 Rafraîchissement de la galerie...');
                if (typeof chargerLaVraieGalerie === 'function') {
                    await chargerLaVraieGalerie();
                    showToast('✅ Galerie rafraîchie !');
                } else {
                    location.reload();
                }
            } catch (error) {
                console.error('❌ Erreur rafraîchissement:', error);
                showToast('❌ Erreur lors du rafraîchissement');
            } finally {
                if (btn) btn.disabled = false;
            }
        }

        // Alias pour compatibilité avec les appels onclick="rafraichir()" dans le HTML
        function rafraichir(event) { return rafraichirGalerie(event); }

        async function toggleFavorite(event, productId) {
            event.stopPropagation();

            // Cibler le bouton parent correct (pas un enfant SVG/span)
            const btn = event.currentTarget || event.target.closest('button') || event.target;

           
            const wasAlreadyFav = favorites.includes(productId);
            const adding = !wasAlreadyFav;

            btn.textContent = adding ? '❤️' : '🤍';
            btn.classList.remove('fav-btn-pop', 'fav-btn-unpop');
            void btn.offsetWidth; // reset animation
            btn.classList.add(adding ? 'fav-btn-pop' : 'fav-btn-unpop');
            if (adding) spawnHeartParticles(btn, true);
            setTimeout(() => btn.classList.remove('fav-btn-pop', 'fav-btn-unpop'), 700);

            // Mise à jour locale immédiate
            if (adding) {
                if (!favorites.includes(productId)) favorites.push(productId);
            } else {
                const idx = favorites.indexOf(productId);
                if (idx > -1) favorites.splice(idx, 1);
            }
            safeStorage.set('arkyl_favorites', favorites);
            updateBadges();

            // Appel API en arrière-plan (sans bloquer l'UI)
            try {
                const userId = currentUser?.id || createGuestSession();
                const response = await fetch('/api_ajouter_favoris.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ artwork_id: productId, user_id: userId })
                });
                const responseText = await response.text();
                const result = JSON.parse(responseText);

                if (result.success) {
                    // Synchro avec le serveur (au cas où il diverge du local)
                    const serverFav = result.is_favorite;
                    if (serverFav !== adding) {
                        if (serverFav && !favorites.includes(productId)) favorites.push(productId);
                        else if (!serverFav) { const i = favorites.indexOf(productId); if (i > -1) favorites.splice(i, 1); }
                        safeStorage.set('arkyl_favorites', favorites);
                        updateBadges();
                    }
                    showToast(result.message || (adding ? '❤️ Ajouté aux favoris' : '🤍 Retiré des favoris'));
                    if (adding) {
                        const product = getProducts().find(p => p.id === productId);
                        if (product) addNotification('Favori ajouté', `"${product.title}" ajouté aux favoris`);
                    }
                } else {
                    showToast(adding ? '❤️ Ajouté aux favoris' : '🤍 Retiré des favoris');
                }
            } catch (error) {
                // API down → on garde le state local, toast discret
                console.warn('API favoris indisponible, état local conservé');
                showToast(adding ? '❤️ Ajouté aux favoris' : '🤍 Retiré des favoris');
            }

            // Refresh UI APRÈS l'animation (délai 400ms pour qu'on la voie)
            setTimeout(() => {
                if (typeof afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) {
                    afficherOeuvresFiltrees();
                } else if (typeof chargerLaVraieGalerie === 'function') {
                    chargerLaVraieGalerie();
                }
            }, 400);
        }

        // ===== UTILITAIRES D'ANIMATION =====

        function spawnCartParticles(btn) {
            const rect = btn.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            const items = ['🛒', '✨', '⭐', '🛍️'];
            for (let i = 0; i < 6; i++) {
                const el = document.createElement('span');
                el.className = 'cart-particle';
                el.textContent = items[i % items.length];
                const angle = (i / 6) * Math.PI * 2;
                const dist = 55 + Math.random() * 40;
                el.style.cssText = `left:${cx}px; top:${cy}px; --tx:${Math.cos(angle)*dist}px; --ty:${Math.sin(angle)*dist - 30}px; animation-delay:${i * 40}ms;`;
                document.body.appendChild(el);
                setTimeout(() => el.remove(), 1100);
            }
        }

        function spawnHeartParticles(btn, adding) {
            if (!adding) return;
            const rect = btn.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            for (let i = 0; i < 7; i++) {
                const el = document.createElement('span');
                el.className = 'heart-particle';
                el.textContent = ['❤️','💖','💗','💕'][i % 4];
                const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
                const dist = 40 + Math.random() * 50;
                el.style.cssText = `left:${cx}px; top:${cy}px; --tx:${Math.cos(angle)*dist}px; --ty:${Math.sin(angle)*dist}px; --rot:${(Math.random()-0.5)*60}deg; animation-delay:${i * 50}ms; font-size:${10+Math.random()*10}px;`;
                document.body.appendChild(el);
                setTimeout(() => el.remove(), 1200);
            }
        }

        async function addToCart(event, productId) {
            event.stopPropagation();

            // Utilisateur non connecté → impossible de sauvegarder le panier
            if (!currentUser?.id && !currentUser?.googleId && !currentUser?.email) {
                showToast('🔒 Connectez-vous pour ajouter au panier');
                setTimeout(() => {
                    const googleBtn = document.getElementById('googleLoginBtn');
                    if (googleBtn) googleBtn.click();
                }, 800);
                return;
            }

            const btn = event.currentTarget || event.target.closest('button') || event.target;
            const originalHTML = btn.innerHTML;
            btn.innerHTML = '⏳';
            btn.disabled = true;

            try {
                const response = await fetch('/api_ajouter_panier.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ artwork_id: productId, user_id: currentUser.id || currentUser.googleId || currentUser.email, quantity: 1 })
                });

                const result = await response.json();

                if (result.success) {
                    // Chercher d'abord dans la vraie galerie API, puis fallback sur getProducts()
                    const allProducts = (window.toutesLesOeuvres && window.toutesLesOeuvres.length > 0)
                        ? window.toutesLesOeuvres
                        : getProducts();
                    const product = allProducts.find(p => String(p.id) === String(productId));
                    const existing = cartItems.find(i => String(i.id) === String(productId));
                    if (existing) {
                        if (existing.quantity >= 10) { showToast('⚠️ Maximum 10 articles par œuvre'); return; }
                        existing.quantity++;
                    } else if (product) {
                        // Normaliser les champs (l'API utilise image_url, le panier utilise image)
                        cartItems.push({
                            ...product,
                            id: String(product.id),
                            image: product.image || product.image_url || (product.photos && product.photos[0]) || '',
                            weight_g: parseInt(product.weight_g) || 0,
                            quantity: 1
                        });
                        console.log('🛒 Produit ajouté au panier — artist_id:', product.artist_id, '| id:', product.id, '| title:', product.title);
                    } else {
                        // Produit introuvable localement — on l'ajoute avec les infos minimales
                        cartItems.push({ id: String(productId), title: 'Œuvre', price: 0, quantity: 1 });
                    }
                    updateBadges();

                    btn.innerHTML = '✓';
                    btn.classList.add('cart-added');
                    spawnCartParticles(btn);
                    setTimeout(() => btn.classList.remove('cart-added'), 700);
                    showToast(result.message || `✅ "${product?.title || 'Œuvre'}" ajouté au panier`);
                    if (product) addNotification('Panier mis à jour', `"${product.title}" ajouté au panier`);
                } else {
                    showToast('❌ ' + (result.message || "Impossible d'ajouter au panier"));
                }

            } catch (error) {
                console.warn('Erreur addToCart :', error.message);
                showToast('❌ Erreur de connexion. Réessayez.');
            } finally {
                setTimeout(() => { btn.innerHTML = originalHTML; btn.disabled = false; }, 700);
            }
        }


        // Fonction pour créer une session guest si pas connecté
        function createGuestSession() {
            const guestId = 'guest_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            _memStore['guest_session_id'] = guestId;
            console.log('🆔 Session guest créée:', guestId);
            return guestId;
        }

        // ==================== FAVORITES ====================
        async function renderFavorites() {
            const container = document.getElementById('favoritesContainer');
            const emptyState = document.getElementById('emptyFavorites');

            // Loader
            container.style.display = 'grid';
            emptyState.style.display = 'none';
            container.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:60px 20px;opacity:0.7;">
                <div style="font-size:40px;margin-bottom:12px;">⏳</div>
                <div>Chargement de vos favoris...</div>
            </div>`;

            const userId = currentUser?.id || createGuestSession();

            try {
                const resp = await fetch(
                    `/api_get_favoris.php?user_id=${encodeURIComponent(userId)}&t=${Date.now()}`
                );
                const data = await resp.json();

                if (!data.success || !data.data || data.data.length === 0) {
                    // Fallback local
                    const allProducts = getProducts();
                    const localFavs = allProducts.filter(p => favorites.includes(p.id));
                    if (localFavs.length === 0) {
                        container.style.display = 'none';
                        emptyState.style.display = 'block';
                        return;
                    }
                    _renderFavoritesCards(container, localFavs.map(p => ({
                        id: p.id,
                        title: p.title,
                        price: p.price,
                        artist_name: p.artist,
                        badge: p.badge || 'Disponible',
                        image_url: p.image || p.photo,
                        photos: p.photos || (p.image ? [p.image] : [])
                    })));
                    return;
                }

                // Sync local favorites list avec le serveur
                favorites = data.data.map(f => f.id);
                safeStorage.set('arkyl_favorites', favorites);
                updateBadges();

                _renderFavoritesCards(container, data.data);

            } catch(e) {
                // Fallback local si réseau indisponible
                const allProducts = getProducts();
                const localFavs = allProducts.filter(p => favorites.includes(p.id));
                if (localFavs.length === 0) {
                    container.style.display = 'none';
                    emptyState.style.display = 'block';
                    return;
                }
                _renderFavoritesCards(container, localFavs.map(p => ({
                    id: p.id,
                    title: p.title,
                    price: p.price,
                    artist_name: p.artist,
                    badge: p.badge || 'Disponible',
                    image_url: p.image || p.photo,
                    photos: p.photos || (p.image ? [p.image] : [])
                })));
            }
        }

        function _renderFavoritesCards(container, products) {
            if (!products || products.length === 0) {
                container.style.display = 'none';
                document.getElementById('emptyFavorites').style.display = 'block';
                return;
            }
            container.style.display = 'grid';
            document.getElementById('emptyFavorites').style.display = 'none';

            container.innerHTML = products.map(renderProductCard).join('');
        }

        // ==================== TEMPLATES HTML ====================

        /**
         * Génère le HTML d'une carte produit pour la galerie.
         * @param {Object} product
         * @returns {string}
         */
        function renderProductCard(product) {
            const photos = product.photos && product.photos.length > 0
                ? product.photos
                : (product.image_url ? [product.image_url] : []);
            const mainImg    = photos[0] || null;
            const artistName = product.artist_name || product.artist || 'Artiste inconnu';
            const imageHTML  = mainImg
                ? `<img src="${escapeHtml(ArkylImages.thumb(mainImg, 640))}" alt="${escapeHtml(product.title)}"
                        style="width:100%;height:100%;object-fit:contain;background:rgba(0,0,0,0.2);border-radius:20px;"
                        loading="lazy"
                        onerror="this.style.display='none'">`
                : `<div style="font-size:60px;display:flex;align-items:center;justify-content:center;height:100%;">🎨</div>`;

            return `
            <div class="product-card" onclick="viewProductDetailFromAPI(${product.id})">
                <div class="product-image" style="position:relative;">
                    <span class="product-badge">${escapeHtml(product.badge) || 'Disponible'}</span>
                    <button class="like-button" onclick="toggleFavorite(event, ${product.id})">❤️</button>
                    ${imageHTML}
                </div>
                <div class="product-info">
                    <div class="product-title">${escapeHtml(product.title)}</div>
                    <div class="product-artist">${arkylArtistChip(artistName)}</div>
                    <div class="product-footer">
                        <div class="product-price">${formatPrice(product.price)}</div>
                        <button class="add-cart-btn" onclick="addToCart(event, ${product.id})">+ Panier</button>
                    </div>
                </div>
            </div>`;
        }

        /**
         * Génère le HTML d'une ligne article dans une commande (partagé entre vue user et vue admin).
         * @param {Object} item
         * @returns {string}
         */
        function renderOrderItemRow(item) {
            const thumb = (item.image || item.image_url)
                ? `<img src="${escapeHtml(item.image) || escapeHtml(item.image_url)}" style="width:48px;height:48px;border-radius:8px;object-fit:cover;">`
                : `<div style="width:48px;height:48px;border-radius:8px;background:rgba(255,255,255,0.1);display:flex;align-items:center;justify-content:center;">🎨</div>`;
            return `
            <div style="display:flex;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.08);">
                ${thumb}
                <div style="flex:1;">
                    <div style="font-weight:600;font-size:14px;">${escapeHtml(item.title)}</div>
                    <div style="font-size:12px;opacity:0.6;">par ${escapeHtml(item.artist) || escapeHtml(item.artist_name)}</div>
                </div>
                <div style="font-weight:700;color:var(--ocre);">${formatPrice((item.price || 0) * (item.quantity || 1))}</div>
            </div>`;
        }

        // ==================== COMMANDES : ÉTATS DU SÉQUESTRE ====================
        // payée_en_attente → expédiée → livrée_confirmée → fonds_libérés (artiste payé)
        // annulée_a_rembourser / refusée (ancien) / litige → remboursée (client remboursé)
        var ESCROW_A_REMBOURSER = ['annulée_a_rembourser', 'refusée', 'litige'];
        var ESCROW_ANNULEE      = ['annulée_a_rembourser', 'refusée', 'remboursée'];

        function _dateFR(d) { return d ? new Date(d).toLocaleDateString('fr-FR') : ''; }

        /** Badge « état de l'argent » vu par l'acheteur. */
        function clientFundsBadge(es) {
            const map = {
                'annulée_a_rembourser': ['funds-locked-badge',   '↩️ Remboursement en cours'],
                'refusée':              ['funds-locked-badge',   '↩️ Remboursement en cours'],
                'remboursée':           ['funds-released-badge', '✅ Remboursée'],
                'litige':               ['funds-locked-badge',   '⚠️ En cours d\'examen'],
                'livrée_confirmée':     ['funds-released-badge', '✅ Réception confirmée'],
                'fonds_libérés':        ['funds-released-badge', '✅ Transaction terminée'],
            };
            const [cls, txt] = map[es] || ['funds-locked-badge', '🔒 Fonds sécurisés'];
            return `<span class="${cls}">${txt}</span>`;
        }

        /** Bloc annulation / remboursement vu par l'acheteur. */
        function clientCancelBlock(order, es) {
            if (es === 'remboursée') {
                return `<div style="background:rgba(76,175,80,0.12);border:1px solid rgba(76,175,80,0.35);border-radius:12px;padding:14px 16px;margin:12px 0;font-size:13px;line-height:1.6;">
                    <div style="font-weight:700;color:#a5d6a7;">💸 Commande remboursée${order.refunded_at ? ' le ' + _dateFR(order.refunded_at) : ''}</div>
                    <div style="opacity:0.8;">${order.refund_method === 'stripe'
                        ? 'Le montant réapparaît sur votre carte bancaire sous 5 à 10 jours ouvrés.'
                        : (order.refund_reference ? 'Référence du remboursement : ' + escapeHtml(order.refund_reference) : '')}</div>
                </div>`;
            }
            if (es === 'annulée_a_rembourser' || es === 'refusée') {
                return `<div style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.3);border-radius:12px;padding:14px 16px;margin:12px 0;font-size:13px;line-height:1.6;">
                    <div style="font-weight:700;color:#f87171;">❌ Commande annulée${order.cancelled_by === 'artist' ? ' par l\'artiste' : ''}</div>
                    ${order.cancel_reason ? `<div style="opacity:0.8;">Motif : ${escapeHtml(order.cancel_reason)}</div>` : ''}
                    <div style="opacity:0.8;margin-top:4px;">Vous serez remboursé(e) intégralement : l'équipe ARKYL s'en occupe.</div>
                </div>`;
            }
            if (es === 'litige') {
                return `<div style="background:rgba(255,152,0,0.1);border:1px solid rgba(255,152,0,0.35);border-radius:12px;padding:14px 16px;margin:12px 0;font-size:13px;">
                    ⚠️ Votre commande est en cours d'examen par l'équipe ARKYL. Les fonds restent sécurisés.
                </div>`;
            }
            return '';
        }

        /** Bloc « argent » de la carte commande admin : remboursement à faire, artiste à payer… */
        function adminMoneyBlock(order, es) {
            const id = order.server_id || order.id;
            const total = formatPrice(parseFloat(order.total) || 0);
            if (ESCROW_A_REMBOURSER.includes(es)) {
                const who = order.cancelled_by === 'admin' ? 'l\'administrateur' : (order.cancelled_by === 'artist' ? 'l\'artiste' : '');
                return `<div style="background:rgba(239,68,68,0.1);border:1.5px solid rgba(239,68,68,0.45);border-radius:14px;padding:16px 18px;margin-bottom:12px;">
                    <div style="font-weight:800;font-size:15px;color:#f87171;margin-bottom:6px;">💸 Remboursement à faire : ${total}</div>
                    <div style="font-size:13px;opacity:0.85;line-height:1.6;">
                        ${es === 'litige' ? 'Commande en litige.' : `Annulée${who ? ' par ' + who : ''}${order.cancelled_at ? ' le ' + _dateFR(order.cancelled_at) : ''}.`}
                        ${order.cancel_reason ? `<br>Motif : <strong>${escapeHtml(order.cancel_reason)}</strong>` : ''}
                    </div>
                    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;">
                        <button onclick="adminRembourser('${id}','stripe')" style="flex:1;min-width:180px;padding:11px;border:none;border-radius:10px;font-weight:700;cursor:pointer;background:linear-gradient(135deg,#dc2626,#991b1b);color:white;">↩️ Rembourser par Stripe</button>
                        <button onclick="adminRembourser('${id}','manuel')" style="flex:1;min-width:180px;padding:11px;border:1px solid rgba(255,255,255,0.25);border-radius:10px;font-weight:600;cursor:pointer;background:transparent;color:white;">✍️ Remboursé autrement</button>
                    </div>
                    <p style="font-size:11px;opacity:0.55;margin:10px 0 0;">« Stripe » recrédite automatiquement la carte du client. « Autrement » (Wave, Orange Money…) : vous indiquerez la référence de la transaction.</p>
                </div>`;
            }
            if (es === 'remboursée') {
                return `<div style="background:rgba(76,175,80,0.1);border:1px solid rgba(76,175,80,0.35);border-radius:14px;padding:14px 18px;margin-bottom:12px;font-size:13px;">
                    ✅ <strong>Client remboursé</strong>${order.refunded_at ? ' le ' + _dateFR(order.refunded_at) : ''}
                    — ${order.refund_method === 'stripe' ? 'Stripe' : 'manuel'}${order.refund_reference ? ' · réf. ' + escapeHtml(order.refund_reference) : ''}
                    ${order.cancel_reason ? `<br><span style="opacity:0.7;">Motif de l'annulation : ${escapeHtml(order.cancel_reason)}</span>` : ''}
                </div>`;
            }
            if (es === 'livrée_confirmée' && !order.payout_done) {
                return `<div style="background:rgba(212,175,55,0.1);border:1.5px solid rgba(212,175,55,0.45);border-radius:14px;padding:14px 18px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                    <div style="font-size:13px;"><strong style="color:#d4af37;">💰 Réception confirmée : l'artiste est à payer.</strong></div>
                    <button onclick="goToAdminTreso()" style="padding:9px 16px;border:none;border-radius:10px;font-weight:700;cursor:pointer;background:#d4af37;color:#1a1a1a;">💸 Aller à la trésorerie</button>
                </div>`;
            }
            if (es === 'fonds_libérés' || order.payout_done) {
                return `<div style="background:rgba(76,175,80,0.08);border:1px solid rgba(76,175,80,0.3);border-radius:14px;padding:12px 18px;margin-bottom:12px;font-size:13px;">✅ <strong>Artiste payé</strong> — transaction terminée.</div>`;
            }
            return '';
        }

        /** Admin : rembourser le client (Stripe automatique, ou manuel avec référence). */
        async function adminRembourser(orderId, mode) {
            let reference = null;
            if (mode === 'manuel') {
                reference = prompt('Référence du remboursement (n° de transaction Wave, Orange Money, virement…) :');
                if (reference === null) return;
                reference = reference.trim();
                if (!reference) { showToast('⚠️ La référence est obligatoire'); return; }
            } else if (!confirm('Rembourser intégralement le client par Stripe ?\n\nLe montant sera recrédité sur sa carte bancaire. Cette action est définitive.')) {
                return;
            }
            try {
                const resp = await fetch(ORDERS_API, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'rembourser_commande', order_id: orderId, mode, reference })
                });
                const data = await resp.json().catch(() => null);
                if (data && data.success) {
                    showToast(mode === 'stripe' ? '✅ Client remboursé par Stripe — il est prévenu' : '✅ Remboursement enregistré — le client est prévenu');
                } else {
                    showToast('❌ ' + ((data && (data.error || data.message)) || 'Erreur du serveur'));
                }
            } catch (e) {
                showToast('❌ Erreur réseau : remboursement non effectué');
            }
            if (document.getElementById('adminOrdersContainer') && typeof renderAdminOrders === 'function') await renderAdminOrders();
            if (document.getElementById('liste-paiements-urgents') && typeof chargerTresorerieAdmin === 'function') chargerTresorerieAdmin();
            refreshAdminAlerts();
        }

        /** Badges du menu admin : commandes à rembourser / artistes à payer (le « signal » pour l'admin). */
        async function refreshAdminAlerts() {
            if (!currentUser || !currentUser.isAdmin) return;
            try {
                const resp = await fetch(`${ORDERS_API}?action=admin_alerts&t=${Date.now()}`);
                const data = await resp.json();
                if (!data.success) return;
                const setBadge = (el, n, title) => {
                    if (!el) return;
                    let b = el.querySelector('.arkyl-admin-alert');
                    if (!b) {
                        b = document.createElement('span');
                        b.className = 'arkyl-admin-alert';
                        b.style.cssText = 'margin-left:auto;background:#dc2626;color:#fff;font-size:11px;font-weight:800;border-radius:10px;padding:1px 7px;';
                        el.appendChild(b);
                    }
                    b.textContent = n;
                    b.title = title;
                    b.style.display = n > 0 ? 'inline-block' : 'none';
                };
                setBadge(document.getElementById('adminOrdersMenuBtn'), data.a_rembourser, data.a_rembourser + ' commande(s) à rembourser');
                setBadge(document.getElementById('adminTresoMenuBtn'), data.a_payer, data.a_payer + ' artiste(s) à payer');
                window._arkylAdminAlerts = data;
            } catch (e) { /* pas bloquant */ }
        }

        /**
         * Génère le HTML d'une carte commande pour la vue utilisateur.
         * @param {Object} order
         * @returns {string}
         */
        function renderUserOrderCard(order) {
            const es = order.escrow_status || 'payée_en_attente';
            const { escrowSteps, serverTimeline } = buildOrderTimeline(order);
            const trackUrl = order.tracking_url || getTrackingUrl(order.carrier, order.tracking_number);

            const modeLiv = _livModeDeCommande(order);
            const trackingBlock = (order.tracking_number || order.shipping_proof_url) ? `
                <div style="background:rgba(33,150,243,0.12);border:1px solid rgba(33,150,243,0.35);border-radius:12px;padding:14px 18px;margin:12px 0;">
                    <div style="font-weight:700;font-size:13px;margin-bottom:6px;color:#90caf9;">📦 Suivi de livraison</div>
                    ${order.tracking_number ? `<div style="font-size:14px;">
                        <span style="opacity:0.7;">${modeLiv === 'transport' ? 'N° du reçu' : 'N° de suivi'} · </span>
                        <strong>${escapeHtml(order.tracking_number)}</strong>
                    </div>` : ''}
                    ${trackUrl ? `<a href="${trackUrl}" target="_blank" rel="noopener" style="display:inline-block;margin-top:10px;padding:8px 18px;background:linear-gradient(135deg,#2196f3,#1976d2);color:white;border-radius:8px;font-size:13px;font-weight:600;text-decoration:none;">🔍 Suivre mon colis</a>` : ''}
                    ${_livRecuHtml(order)}
                </div>` : '';

            const confirmBtn = (es === 'expédiée' && modeLiv !== 'mainpropre') ? `
                <button class="confirm-reception-btn" onclick="confirmerReception('${order.server_id || order.id}')">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                    📦 ${modeLiv === 'yango' ? 'Œuvre bien reçue' : 'Colis bien reçu'}
                </button>` : '';

            const countdownHtml = (es === 'expédiée' && order.escrow_auto_release_date) ? (() => {
                const daysLeft = Math.max(0, Math.ceil((new Date(order.escrow_auto_release_date) - Date.now()) / 86400000));
                return `<div class="escrow-countdown">⏱ Sans réclamation, réception confirmée automatiquement dans ${daysLeft} jour${daysLeft > 1 ? 's' : ''}</div>`;
            })() : '';

            const timelineBlock = serverTimeline ? `
                <details style="margin-top:12px;">
                    <summary style="cursor:pointer;font-size:13px;font-weight:600;opacity:0.8;padding:8px 0;">🕐 Historique détaillé</summary>
                    <div style="margin-top:10px;padding:10px;background:rgba(0,0,0,0.2);border-radius:10px;">${serverTimeline}</div>
                </details>` : '';

            return `
            <div class="order-card">
                <div class="order-header">
                    <div>
                        <div class="order-id">Commande ${escapeHtml(order.order_number) || '#' + (order.server_id || order.id)}</div>
                        <div class="order-date">📅 ${order.date || new Date(order.created_at).toLocaleDateString('fr-FR')}</div>
                    </div>
                    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;">
                        <span class="order-status" style="background:${statusColor(order.status)}22;color:${statusColor(order.status)};border:1px solid ${statusColor(order.status)}44;padding:5px 14px;border-radius:20px;font-size:12px;font-weight:700;">
                            ${statusIcon(order.status)} ${escapeHtml(order.status)}
                        </span>
                        ${clientFundsBadge(es)}
                    </div>
                </div>

                <div class="escrow-progress">${escrowSteps}</div>

                ${clientCancelBlock(order, es)}
                ${_livResumeCommande(order, 'client')}
                ${_livRdvHtml(order, 'client')}
                ${_livCodeHtml(order, 'client')}
                ${trackingBlock}
                ${countdownHtml}
                ${confirmBtn}

                <div style="background:rgba(0,0,0,0.2);border-radius:12px;padding:15px;margin:12px 0;">
                    ${(order.items || []).map(renderOrderItemRow).join('')}
                    <div style="display:flex;justify-content:space-between;padding-top:12px;font-size:15px;font-weight:700;">
                        <span>Total</span><span style="color:var(--ocre);">${formatPrice(parseFloat(order.total) || 0)}</span>
                    </div>
                </div>

                ${timelineBlock}
            </div>`;
        }

        /**
         * Génère le HTML d'une carte commande pour le panneau admin.
         * @param {Object} order
         * @returns {string}
         */
        function renderAdminOrderCard(order) {
            const orderId = order.server_id || order.id;
            const trackUrl = order.tracking_url || getTrackingUrl(order.carrier, order.tracking_number);
            const { serverTimeline } = buildOrderTimeline(order);
            const es = order.escrow_status || 'payée_en_attente';

            const carrierOptions = CARRIERS.map(c =>
                `<option value="${c.id}" ${order.carrier === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
            ).join('');

            const statusOptions = DELIVERY_STATUSES.map(s =>
                `<option value="${s.key}" ${order.status === s.key ? 'selected' : ''}>${s.icon} ${escapeHtml(s.label)}</option>`
            ).join('');

            // ── Barre de progression escrow ──────────────────────────────────
            // ✅ FIX BUG 4 : normaliser escrow_status avant affichage
            const esNorm = es === 'fonds_libérés' ? 'livrée_confirmée' : es;
            const escrowSteps = [
                { key: 'payée_en_attente', icon: '💳', label: 'Payée'        },
                { key: 'expédiée',         icon: '🚚', label: 'Expédiée'     },
                { key: 'livrée_confirmée', icon: '📬', label: 'Reçue'        },
                { key: 'fonds_libérés',    icon: '✅', label: 'Fonds libérés' },
            ];
            const stepIdx = escrowSteps.map(s => s.key).indexOf(es);
            const escrowBar = `
                <div style="display:flex;align-items:flex-start;gap:0;padding:14px 16px;background:rgba(0,0,0,0.25);border-radius:12px;margin-bottom:16px;">
                    ${escrowSteps.map((s, i) => `
                        ${i > 0 ? `<div style="flex:1;height:2px;background:${i <= stepIdx ? 'var(--terre-cuite)' : 'rgba(255,255,255,0.12)'};margin-top:17px;"></div>` : ''}
                        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;min-width:56px;">
                            <div style="width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:15px;
                                background:${i < stepIdx ? 'rgba(76,175,80,0.3)' : i === stepIdx ? 'rgba(196,106,75,0.35)' : 'rgba(255,255,255,0.07)'};
                                border:2px solid ${i < stepIdx ? '#4caf50' : i === stepIdx ? 'var(--terre-cuite)' : 'rgba(255,255,255,0.18)'};
                                transition:all 0.3s;">
                                ${i < stepIdx ? '✓' : s.icon}
                            </div>
                            <div style="font-size:10px;opacity:${i <= stepIdx ? '1' : '0.35'};font-weight:${i === stepIdx ? '700' : '400'};text-align:center;white-space:nowrap;">${escapeHtml(s.label)}</div>
                        </div>
                    `).join('')}
                </div>`;

            const shippingBlock = `
                <div style="background:rgba(255,255,255,0.06);border-radius:10px;padding:4px 6px;margin-bottom:15px;font-size:13px;">
                    ${_livResumeCommande(order, 'admin')}
                    ${!order.shipping_details && order.shipping_address ? `<div class="liv-cmd-ligne" style="padding:0 10px 10px;">📍 ${escapeHtml(order.shipping_address)}</div>` : ''}
                </div>
                ${_livRdvHtml(order, 'admin')}
                ${_livModeDeCommande(order) === 'mainpropre' && order.handover_code && es === 'expédiée'
                    ? `<div class="liv-note" style="margin-bottom:15px;">🔑 Code de remise (connu de l'artiste) : <strong>${escapeHtml(order.handover_code)}</strong>${order.handover_attempts > 0 ? ` · ${parseInt(order.handover_attempts, 10)} code(s) erroné(s) tapé(s) par le client` : ''}</div>` : ''}`;

            const trackingBlock = order.tracking_number ? `
                <div style="background:rgba(33,150,243,0.1);border:1px solid rgba(33,150,243,0.3);border-radius:10px;padding:12px 16px;margin-bottom:15px;font-size:13px;">
                    📦 Tracking : <strong>${escapeHtml(order.tracking_number)}</strong>
                    ${order.carrier ? ` (${escapeHtml(order.carrier.toUpperCase())})` : ''}
                    ${trackUrl ? ` · <a href="${trackUrl}" target="_blank" style="color:#90caf9;">Suivre</a>` : ''}
                </div>` : '';

            const historyBlock = serverTimeline ? `
                <details style="margin-top:8px;">
                    <summary style="cursor:pointer;font-size:13px;font-weight:600;opacity:0.7;padding:8px 0;">🕐 Historique de la commande</summary>
                    <div style="margin-top:8px;padding:10px;background:rgba(0,0,0,0.2);border-radius:10px;">${serverTimeline}</div>
                </details>` : '';

            return `
            <div class="admin-order-card" id="order-card-${orderId}">
                <div style="display:flex;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap;gap:15px;">
                    <div>
                        <div style="font-size:18px;font-weight:700;color:var(--ocre);">📦 ${escapeHtml(order.order_number) || '#' + orderId}</div>
                        <div style="font-size:14px;opacity:0.8;margin-top:4px;">👤 ${order.user || escapeHtml(order.user_name)}${order.userEmail ? ` (${escapeHtml(order.userEmail)})` : ''}</div>
                        <div style="font-size:13px;opacity:0.6;margin-top:2px;">📅 ${order.date}</div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-size:22px;font-weight:800;color:var(--ocre);margin-bottom:8px;">${formatPrice(parseFloat(order.total) || 0)}</div>
                        <span style="padding:6px 16px;border-radius:20px;font-size:12px;font-weight:600;background:${statusColor(order.status)}33;color:${statusColor(order.status)};border:1px solid ${statusColor(order.status)}66;">
                            ${statusIcon(order.status)} ${escapeHtml(order.status)}
                        </span>
                    </div>
                </div>

                <!-- Progression escrow -->
                ${escrowBar}

                <!-- Articles -->
                <div style="background:rgba(0,0,0,0.2);border-radius:12px;padding:15px;margin-bottom:15px;">
                    ${(order.items || []).map(renderOrderItemRow).join('')}
                </div>

                ${shippingBlock}
                ${trackingBlock}

                <!-- Zone mise à jour statut (Admin : lecture seule — l'artiste gère l'expédition) -->
                <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);border-radius:14px;padding:18px;margin-bottom:12px;">
                    <div style="font-weight:700;margin-bottom:14px;font-size:14px;">ℹ️ Informations d'expédition</div>
                    <div style="font-size:13px;opacity:0.75;line-height:1.8;">
                        <div>📦 <strong>Statut :</strong> ${escapeHtml(order.status)}</div>
                        ${order.carrier ? `<div>🚚 <strong>Transporteur :</strong> ${escapeHtml(order.carrier)}</div>` : ''}
                        ${order.tracking_number ? `<div>🔢 <strong>Numéro de suivi :</strong> ${escapeHtml(order.tracking_number)}${trackUrl ? ` · <a href="${trackUrl}" target="_blank" style="color:#90caf9;">Suivre →</a>` : ''}</div>` : ''}
                        ${order.shipping_proof_url ? `<div style="margin-top:6px;">${_livRecuHtml(order)}</div>` : ''}
                    </div>
                    <p style="font-size:11px;opacity:0.45;margin-top:14px;border-top:1px solid rgba(255,255,255,0.08);padding-top:10px;">
                        ⚙️ L'expédition est gérée directement par l'artiste depuis son espace ventes.
                    </p>
                </div>

                ${adminMoneyBlock(order, es)}
                ${historyBlock}
            </div>`;
        }

        // ==================== UTILITAIRES IMAGE ====================
        function getDefaultEmoji(item) {
            // Retourner l'emoji du produit ou un emoji par défaut selon la catégorie
            if (item.emoji) return item.emoji;
            
            const categoryEmojis = {
                'Peinture': '🎨',
                'Sculpture': '🗿',
                'Abstrait': '🌈',
                'Plastique': '🎭',
                'Céramique': '🏺',
                'Textile': '🧵',
                'Photo': '📸',
                'Poster': '🪧'
            };
            
            return categoryEmojis[item.category] || '🎨';
        }

        function getItemImageHtml(item) {
            const emoji = getDefaultEmoji(item);
            // Utiliser l'image réelle du produit si elle existe, sinon afficher l'emoji
            if (item.image) {
                return `
                    <div class="item-image">
                        <img loading="lazy" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" onerror="this.style.display='none'; this.parentElement.innerHTML='<div style=\\'font-size:50px;\\'>${emoji}</div>';">
                        <div class="emoji-overlay">${emoji}</div>
                    </div>
                `;
            } else {
                return `
                    <div class="item-image">
                        <div style="font-size: 50px;">${emoji}</div>
                    </div>
                `;
            }
        }

        function getOrderItemImageHtml(item) {
            const emoji = getDefaultEmoji(item);
            // Utiliser l'image réelle du produit si elle existe, sinon afficher l'emoji
            if (item.image) {
                return `
                    <div class="order-item-image">
                        <img loading="lazy" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" onerror="this.style.display='none'; this.parentElement.innerHTML='<div style=\\'font-size:1.5rem;\\'>${emoji}</div>';">
                        <div class="emoji-small">${emoji}</div>
                    </div>
                `;
            } else {
                return `
                    <div class="order-item-image">
                        <div style="font-size: 1.5rem;">${emoji}</div>
                    </div>
                `;
            }
        }

        // ==================== PANIER — STYLE JUMIA ARKYL ====================

        // ── Adresse client (liée au compte utilisateur) ──────────────────
        if (typeof window.clientAddress === 'undefined') window.clientAddress = null; // chargée au login via chargerAdresseUtilisateur()
        var clientAddress = window.clientAddress;

        function _addressKey(userId) {
            return 'arkyl_address_' + (userId || 'guest');
        }

        function chargerAdresseUtilisateur(userId) {
            try {
                const raw = localStorage.getItem(_addressKey(userId));
                clientAddress = raw ? JSON.parse(raw) : null;
            } catch(e) { clientAddress = null; }
        }

        function saveClientAddress() {
            const nom      = document.getElementById('addr-nom')?.value.trim();
            const tel      = document.getElementById('addr-tel')?.value.trim();
            const quartier = document.getElementById('addr-quartier')?.value.trim();
            const ville    = document.getElementById('addr-ville')?.value.trim();
            const pays     = document.getElementById('addr-pays')?.value.trim();
            const detail   = document.getElementById('addr-detail')?.value.trim();

            if (!nom || !tel || !ville) {
                showToast('⚠️ Nom, téléphone et ville sont obligatoires');
                return;
            }

            clientAddress = { nom, tel, quartier, ville, pays: pays || "Côte d'Ivoire", detail };
            const _uid = currentUser?.id || currentUser?.googleId || currentUser?.email;
            try { localStorage.setItem(_addressKey(_uid), JSON.stringify(clientAddress)); } catch(e) {}
            showToast('✅ Adresse enregistrée');
            renderCart();
        }

        function editAddress() {
            const card = document.getElementById('address-card');
            if (!card) return;
            card.innerHTML = renderAddressForm(true);
        }

        function cancelAddressEdit() {
            renderCart();
        }

        function renderAddressContent() {
            if (clientAddress && clientAddress.nom) {
                return `<div class="address-display">
                    <div class="address-display-text">
                        <strong>${escapeHtml(clientAddress.nom)}</strong>
                        📞 ${escapeHtml(clientAddress.tel)}<br>
                        📌 ${[clientAddress.quartier, clientAddress.ville, clientAddress.pays].filter(Boolean).join(', ')}
                        ${clientAddress.detail ? '<br>ℹ️ ' + escapeHtml(clientAddress.detail) : ''}
                    </div>
                    <button class="address-edit-btn" onclick="editAddress()">✏️ Modifier</button>
                </div>`;
            }
            return `<div class="address-missing-msg">
                        ⚠️ Aucune adresse renseignée — obligatoire pour commander
                    </div>
                    ${renderAddressForm(false)}`;
        }

        /** Pays proposés dans l'adresse (même liste que les zones de La Poste). */
        function _optionsPays() {
            if (window._optionsPaysHtml) return window._optionsPaysHtml;
            try {
                window._optionsPaysHtml = Object.values(PAYS_PAR_ZONE).flat()
                    .map(p => String(p.nom).replace(/^[^A-Za-zÀ-ÿ]+/, '').trim())
                    .map(n => `<option value="${escapeHtml(n)}"></option>`).join('');
            } catch (e) { window._optionsPaysHtml = ''; }
            return window._optionsPaysHtml;
        }

        function renderAddressForm(withCancel) {
            const a = clientAddress || {};
            return `<div class="address-form">
                <div class="address-form-row">
                    <input class="address-input" id="addr-nom"      placeholder="Nom complet *"       value="${escapeHtml(a.nom)      || ''}">
                    <input class="address-input" id="addr-tel"      placeholder="Téléphone *"          value="${escapeHtml(a.tel)      || ''}" type="tel">
                </div>
                <div class="address-form-row">
                    <input class="address-input" id="addr-quartier" placeholder="Quartier / Zone"      value="${escapeHtml(a.quartier) || ''}">
                    <input class="address-input" id="addr-ville"    placeholder="Ville *"              value="${escapeHtml(a.ville)    || ''}">
                </div>
                <input class="address-input full-width" id="addr-pays"   placeholder="Pays"            value="${escapeHtml(a.pays)    || "Côte d'Ivoire"}" list="arkyl-liste-pays" autocomplete="country-name">
                <datalist id="arkyl-liste-pays">${_optionsPays()}</datalist>
                <input class="address-input full-width" id="addr-detail" placeholder="Précisions (immeuble, point de repère...)" value="${escapeHtml(a.detail)  || ''}">
                <div style="display:grid;grid-template-columns:${withCancel ? '1fr 1fr' : '1fr'};gap:8px;">
                    ${withCancel ? '<button class="address-cancel-btn" onclick="cancelAddressEdit()">Annuler</button>' : ''}
                    <button class="address-save-btn" onclick="saveClientAddress()">💾 Enregistrer l'adresse</button>
                </div>
            </div>`;
        }

        // ── Vérification serveur des œuvres vendues dans le panier ────────
        async function verifierPanierVsVendus() {
            if (cartItems.length === 0) return;
            const ids = cartItems.map(i => i.id || i.artwork_id).filter(Boolean);
            try {
                const resp = await fetch(`/api_galerie_publique.php?ids=${ids.join(',')}`);
                const data = await resp.json();
                if (!data.artworks && !data.oeuvres) return;
                const artworks = data.artworks || data.oeuvres || [];

                // Marquer les items vendus dans cartItems
                let changed = false;
                cartItems.forEach(item => {
                    const itemId = String(item.id || item.artwork_id);
                    const fromServer = artworks.find(a => String(a.id) === itemId);
                    // Vendu si : serveur le dit, ou artwork absent de la réponse (supprimé)
                    const isSold = fromServer ? (fromServer.is_sold || fromServer.badge === 'Vendu') : false;
                    if (isSold && !item.is_sold) {
                        item.is_sold = true;
                        changed = true;
                    }
                });

                if (changed) {
                    renderCart(); // Re-render avec les items grisés
                    showToast('⚠️ Certaines œuvres de votre panier ont été achetées entre temps');
                }
            } catch(e) {
                // Silencieux — pas critique
            }
        }

        // ==================== LIVRAISON : UN PANIER PAR ARTISTE ====================
        // Le client commande les œuvres d'UN artiste à la fois. Pour chaque panier, il choisit :
        //   📮 La Poste (tarif selon le poids indiqué par l'artiste, 30 kg max)
        //   🚌 Transport en commun (compagnie de car, 10 % du prix des œuvres, versés à l'artiste)
        //   🛵 Yango (même ville seulement : la course se paie au livreur à l'arrivée)
        //   🤝 Main propre (rendez-vous proposé par le client, accepté ou non par l'artiste)
        // Les prix viennent du serveur (api_livraison.php) ; le même calcul est refait au paiement.
        var LIV_MODES = {
            poste:      { icone: '📮', nom: 'La Poste',            sous: 'Colis suivi, livré à votre adresse' },
            transport:  { icone: '🚌', nom: 'Transport en commun', sous: 'Compagnie de car · retrait en gare' },
            yango:      { icone: '🛵', nom: 'Yango',               sous: 'Même ville · course payée au livreur' },
            mainpropre: { icone: '🤝', nom: 'Main propre',         sous: 'Rendez-vous avec l\'artiste' },
        };
        if (typeof window._livChoix === 'undefined') window._livChoix = {};     // { cléPanier: {mode, compagnie, gare, …} }
        if (typeof window._livDevis === 'undefined') window._livDevis = {};     // { cléPanier: {sig, data, err, enCours} }
        if (typeof window._panierActif === 'undefined') window._panierActif = '';

        function _livUid() {
            return currentUser?.id || currentUser?.googleId || currentUser?.email || 'guest';
        }

        /** Choix de livraison du compte (gardés sur cet appareil, un par panier d'artiste). */
        function chargerChoixLivraison(uid) {
            try { window._livChoix = JSON.parse(localStorage.getItem('arkyl_livraison_' + (uid || _livUid())) || '{}') || {}; }
            catch (e) { window._livChoix = {}; }
            window._livDevis = {};
        }
        function _livSauver() {
            try { localStorage.setItem('arkyl_livraison_' + _livUid(), JSON.stringify(window._livChoix)); } catch (e) {}
        }
        function oublierChoixLivraison() {
            window._livChoix = {};
            window._livDevis = {};
            window._panierActif = '';
        }

        function _cleArtiste(item) {
            const id = String(item.artist_id || item.artistId || '').trim();
            return id || ('nom:' + (item.artist_name || item.artist || 'ARKYL'));
        }

        /** Le panier découpé en un panier par artiste (dans l'ordre d'ajout). */
        function panierParArtiste() {
            const groupes = [];
            const index = {};
            cartItems.forEach(item => {
                const cle = _cleArtiste(item);
                if (!index[cle]) {
                    index[cle] = { cle, artiste: item.artist_name || item.artist || 'Artiste ARKYL', items: [] };
                    groupes.push(index[cle]);
                }
                index[cle].items.push(item);
            });
            return groupes;
        }
        function _panierCourant() {
            const groupes = panierParArtiste();
            return groupes.find(g => g.cle === window._panierActif) || groupes[0] || null;
        }
        function choisirPanier(i) {
            const g = panierParArtiste()[i];
            if (!g) return;
            window._panierActif = g.cle;
            renderCart();
            document.getElementById('cartContainer')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        function _idsVendus() {
            const soldIds = new Set(
                (window.toutesLesOeuvres || [])
                    .filter(o => o.is_sold || o.badge === 'Vendu')
                    .map(o => String(o.id))
            );
            cartItems.forEach(i => { if (i.is_sold) soldIds.add(String(i.id || i.artwork_id)); });
            return soldIds;
        }
        function _sousTotal(groupe, soldIds) {
            return groupe.items.reduce((s, i) => s + (soldIds.has(String(i.id || i.artwork_id)) ? 0 : (i.price || 0) * (i.quantity || 1)), 0);
        }

        // ── Devis du serveur ────────────────────────────────────────────
        function _livSignature(groupe) {
            const a = clientAddress || {};
            return groupe.items.map(i => (i.id || i.artwork_id) + 'x' + (i.quantity || 1)).join(',') + '|' + (a.ville || '') + '|' + (a.pays || '');
        }
        function chargerDevisLivraison(groupe) {
            const sig = _livSignature(groupe);
            const deja = window._livDevis[groupe.cle];
            if (deja && deja.sig === sig && (deja.data || deja.enCours)) return;
            const entree = { sig, data: null, err: '', enCours: true };
            window._livDevis[groupe.cle] = entree;
            fetch('/api_livraison.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    items: groupe.items.map(i => ({ id: i.id || i.artwork_id, quantity: i.quantity || 1 })),
                    adresse: { ville: clientAddress?.ville || '', pays: clientAddress?.pays || '' }
                })
            })
                .then(r => r.json())
                .then(d => { if (d.success) entree.data = d; else entree.err = d.message || 'Tarifs de livraison indisponibles'; })
                .catch(() => { entree.err = 'Connexion impossible pour calculer la livraison.'; })
                .finally(() => {
                    entree.enCours = false;
                    if (window._livDevis[groupe.cle] !== entree) return;   // remplacé entre-temps
                    _rafraichirResume();
                    if (document.getElementById('modaleLivraison')?.dataset.cle === groupe.cle) _livDessinerModale();
                });
        }

        function _livManque(mode, c) {
            if (mode === 'transport') {
                if (!c.compagnie) return 'Choisissez la compagnie de transport';
                if (c.compagnie === 'Autre' && !String(c.compagnie_autre || '').trim()) return 'Indiquez le nom de la compagnie';
                if (!String(c.gare || '').trim()) return 'Indiquez la gare où vous retirerez le colis';
            }
            if (mode === 'mainpropre') {
                if (String(c.rdv_lieu || '').trim().length < 3) return 'Indiquez le lieu du rendez-vous';
                if (!c.rdv_date) return 'Indiquez le jour et l\'heure du rendez-vous';
                const t = new Date(c.rdv_date).getTime();
                if (!t || t < Date.now() + 15 * 60000) return 'Le rendez-vous doit être dans le futur';
                if (t > Date.now() + 60 * 86400000) return 'Choisissez un rendez-vous dans les 60 prochains jours';
            }
            return '';
        }

        /** État de la livraison d'un panier : mode choisi, prix, prêt à payer ou non. */
        function _livEtat(groupe) {
            const choix = window._livChoix[groupe.cle] || {};
            const devis = window._livDevis[groupe.cle];
            const d = devis?.data || null;
            const mode = choix.mode || '';
            const res = { mode, choix, devis: d, enCours: !!devis?.enCours, err: devis?.err || '', cout: 0, prixTexte: '', pret: false, alerte: '' };
            if (!mode) { res.alerte = 'Choisissez un mode de livraison'; return res; }
            if (!d) { if (res.err) res.alerte = res.err; return res; }
            const info = d.modes?.[mode];
            if (!info || !info.dispo) {
                res.alerte = LIV_MODES[mode].nom + ' : ' + (info?.raison || 'indisponible pour ce panier') + '. Choisissez un autre mode.';
                return res;
            }
            res.cout = (mode === 'poste' || mode === 'transport') ? (parseInt(info.cout, 10) || 0) : 0;
            res.prixTexte = mode === 'yango' ? 'Au livreur' : mode === 'mainpropre' ? 'Gratuit' : formatPrice(res.cout);
            res.alerte = _livManque(mode, choix);
            res.pret = !res.alerte;
            return res;
        }

        function _livLibelleChoix(mode, c) {
            if (mode === 'transport') return 'Transport · ' + (c.compagnie === 'Autre' ? (c.compagnie_autre || 'autre compagnie') : (c.compagnie || 'compagnie à choisir'));
            if (mode === 'mainpropre') return 'Main propre · ' + (c.rdv_lieu || 'rendez-vous à fixer');
            if (mode === 'yango') return 'Yango · même ville';
            if (mode === 'poste') return 'La Poste · à votre adresse';
            return 'Choisir le mode de livraison';
        }

        function _livDateLisible(iso) {
            const d = new Date(iso);
            if (!iso || isNaN(d)) return '';
            return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
                + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        }

        // ── Écran du panier ─────────────────────────────────────────────
        function _htmlArticlePanier(item, isSold) {
            const itemTotal = (item.price || 0) * (item.quantity || 1);
            const imgHtml = item.image
                ? `<img loading="lazy" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" style="width:100%;height:100%;object-fit:contain;${isSold ? 'filter:grayscale(100%);opacity:0.5;' : ''}" onerror="this.style.display='none'">`
                : `<span style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:48px;${isSold ? 'filter:grayscale(100%);opacity:0.5;' : ''}">${item.emoji || '🎨'}</span>`;
            if (isSold) {
                return `
                <div class="cart-item" id="cart-item-${item.id}" style="opacity:0.6;position:relative;">
                    <div class="cart-item-img" style="position:relative;">
                        ${imgHtml}
                        <div style="position:absolute;inset:0;background:rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center;border-radius:inherit;">
                            <span style="background:rgba(200,30,30,0.9);color:#fff;font-size:11px;font-weight:800;padding:4px 10px;border-radius:20px;letter-spacing:0.5px;">VENDU</span>
                        </div>
                    </div>
                    <div class="cart-item-body">
                        <div class="cart-item-title" style="text-decoration:line-through;opacity:0.6;">${escapeHtml(item.title)}</div>
                        <div class="cart-item-artist" style="opacity:0.5;">par ${escapeHtml(item.artist || item.artist_name) || 'Artiste ARKYL'}</div>
                        <div style="font-size:12px;color:#f87171;font-weight:600;margin:6px 0;">⚠️ Cette œuvre a déjà été achetée par quelqu'un d'autre</div>
                        <div class="cart-item-actions">
                            <button class="cart-remove-btn" id="remove-btn-${item.id}" onclick="confirmRemoveFromCart('${item.id}', this)" style="background:rgba(239,68,68,0.15);border-color:rgba(239,68,68,0.4);color:#f87171;">
                                🗑️ Retirer du panier
                            </button>
                        </div>
                    </div>
                </div>`;
            }
            return `
                <div class="cart-item" id="cart-item-${item.id}">
                    <div class="cart-item-img">${imgHtml}</div>
                    <div class="cart-item-body">
                        <div class="cart-item-title">${escapeHtml(item.title)}</div>
                        <div class="cart-item-artist">par ${escapeHtml(item.artist || item.artist_name) || 'Artiste ARKYL'}</div>
                        <div class="cart-item-price-row">
                            <span class="cart-item-price">${formatPrice(item.price)}</span>
                            <span class="cart-item-unit">/ unité</span>
                        </div>
                        <div class="cart-item-actions">
                            <div class="qty-control">
                                <button onclick="changeQuantity('${item.id}', -1)" ${item.quantity <= 1 ? 'disabled' : ''}>−</button>
                                <span class="qty-val">${item.quantity}</span>
                                <button onclick="changeQuantity('${item.id}', 1)" ${item.quantity >= 10 ? 'disabled' : ''}>+</button>
                            </div>
                            <button class="cart-remove-btn" id="remove-btn-${item.id}" onclick="confirmRemoveFromCart('${item.id}', this)">
                                🗑️ Supprimer
                            </button>
                            ${item.quantity > 1 ? `<span class="cart-item-subtotal">= ${formatPrice(itemTotal)}</span>` : ''}
                        </div>
                    </div>
                </div>`;
        }

        function _htmlResumeHaut(groupe, soldIds) {
            const sousTotal = _sousTotal(groupe, soldIds);
            const etat = _livEtat(groupe);
            const nb = groupe.items.reduce((s, i) => s + (i.quantity || 1), 0);
            const prixLivraison = !etat.mode ? '—' : (etat.enCours && !etat.devis) ? '…' : (etat.prixTexte || '—');
            const m = LIV_MODES[etat.mode];
            let note = '';
            if (etat.mode === 'yango' && etat.devis?.modes?.yango?.dispo) {
                note = '🛵 Vous payez seulement l\'œuvre maintenant. La course Yango se paie directement au livreur à l\'arrivée.';
            } else if (etat.mode === 'mainpropre' && etat.choix.rdv_date) {
                note = '🤝 Proposition : ' + escapeHtml(etat.choix.rdv_lieu || '') + ', ' + escapeHtml(_livDateLisible(etat.choix.rdv_date))
                     + '. L\'artiste l\'accepte ou non après votre paiement.';
            } else if (etat.mode === 'transport' && etat.devis?.modes?.transport?.dispo) {
                note = '🚌 10 % du prix des œuvres. Retrait : ' + escapeHtml(etat.choix.gare || '—') + '.';
            } else if (etat.mode === 'poste' && etat.devis?.modes?.poste?.dispo) {
                const p = etat.devis.modes.poste;
                note = '📦 Colis de ' + (p.poids_g / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' kg · ' + escapeHtml(p.zone_nom) + '.';
            }
            return `
                <div class="summary-title">Panier de ${escapeHtml(groupe.artiste)}</div>
                <div class="summary-row"><span>Sous-total (${nb} œuvre${nb > 1 ? 's' : ''})</span><span>${formatPrice(sousTotal)}</span></div>
                <div class="summary-row"><span>Livraison</span><span id="shippingCost">${prixLivraison}</span></div>
                <div class="summary-row total"><span>Total à payer</span><span id="totalCost">${formatPrice(sousTotal + etat.cout)}</span></div>
                <div class="cart-guarantees">
                    <div class="guarantee-item"><span>🔒</span><span>Paiement 100% sécurisé</span></div>
                    <div class="guarantee-item"><span>✅</span><span>L'artiste est payé après votre confirmation de réception</span></div>
                    <div class="guarantee-item"><span>⏱️</span><span>Sans réclamation 5 jours après la livraison, la réception est confirmée automatiquement</span></div>
                </div>
                <div class="shipping-section">
                    <div class="shipping-label">🚚 Livraison</div>
                    <button class="shipping-mode-btn" onclick="ouvrirModeLivraison()" id="shipping-mode-btn">
                        <span id="shipping-mode-icon">${m ? m.icone : '🚚'}</span>
                        <span id="shipping-mode-label">${escapeHtml(_livLibelleChoix(etat.mode, etat.choix))}</span>
                        <span id="shipping-mode-price" style="margin-left:auto;font-weight:700;color:var(--ocre);">${etat.mode ? prixLivraison : ''}</span>
                        <span style="opacity:0.5;font-size:12px;">›</span>
                    </button>
                    ${etat.alerte && etat.mode ? `<div class="liv-alerte">⚠️ ${escapeHtml(etat.alerte)}</div>` : ''}
                    ${note ? `<div class="liv-note-resume">${note}</div>` : ''}
                </div>`;
        }

        function _htmlResumeBas(groupe, soldIds) {
            const sousTotal = _sousTotal(groupe, soldIds);
            const etat = _livEtat(groupe);
            const vendus = groupe.items.some(i => soldIds.has(String(i.id || i.artwork_id)));
            return `
                <button id="checkout-btn" class="checkout-btn" onclick="validerPaiementStripe()" ${vendus ? 'disabled style="opacity:0.4;cursor:not-allowed;"' : ''}>COMMANDER CE PANIER — ${formatPrice(sousTotal + etat.cout)}</button>
                ${vendus ? `<div style="background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.4);border-radius:12px;padding:12px 16px;margin-top:10px;font-size:13px;color:#f87171;font-weight:600;text-align:center;">⚠️ Retirez les œuvres déjà vendues pour pouvoir commander</div>` : ''}
                <div class="security-badge">🔒 Paiement sécurisé — Tiers de Confiance ARKYL</div>`;
        }

        /** Met à jour le récapitulatif (prix, livraison) sans toucher à l'adresse en cours de saisie. */
        function _rafraichirResume() {
            const haut = document.getElementById('cart-resume-haut');
            const bas = document.getElementById('cart-resume-bas');
            const groupe = _panierCourant();
            if (!haut || !bas || !groupe) return;
            const soldIds = _idsVendus();
            haut.innerHTML = _htmlResumeHaut(groupe, soldIds);
            bas.innerHTML = _htmlResumeBas(groupe, soldIds);
        }

        function renderCart() {
            const container = document.getElementById('cartContainer');
            if (!container) return;

            if (cartItems.length === 0) {
                container.innerHTML = `
                    <div style="text-align:center;padding:80px 20px;">
                        <div style="font-size:70px;margin-bottom:16px;">🛒</div>
                        <h3 style="font-size:20px;margin-bottom:8px;">Votre panier est vide</h3>
                        <p style="opacity:0.6;margin-bottom:24px;">Découvrez nos magnifiques œuvres d'art</p>
                        <button class="modal-btn" onclick="navigateTo('home')">Parcourir les œuvres</button>
                    </div>
                `;
                return;
            }

            const soldIds = _idsVendus();
            const groupes = panierParArtiste();
            const groupe = _panierCourant();
            window._panierActif = groupe.cle;
            const totalArticles = cartItems.reduce((s, i) => s + (i.quantity || 1), 0);

            const onglets = groupes.length > 1 ? `
                <div class="paniers-info">🧺 Vos œuvres viennent de <strong>${groupes.length} artistes</strong> : chaque artiste a son panier et sa livraison. Commandez un panier à la fois.</div>
                <div class="paniers-onglets" role="tablist">
                    ${groupes.map((g, i) => {
                        const nb = g.items.reduce((s, it) => s + (it.quantity || 1), 0);
                        return `<button class="panier-onglet ${g.cle === groupe.cle ? 'actif' : ''}" role="tab" aria-selected="${g.cle === groupe.cle}" onclick="choisirPanier(${i})">
                            <span class="panier-onglet-nom">🎨 ${escapeHtml(g.artiste)}</span>
                            <span class="panier-onglet-info">${nb} œuvre${nb > 1 ? 's' : ''} · ${formatPrice(_sousTotal(g, soldIds))}</span>
                        </button>`;
                    }).join('')}
                </div>` : '';

            container.innerHTML = `
                <div class="cart-page-wrapper">
                    <div class="cart-header-bar">
                        <h1>🛒 Mon Panier</h1>
                        <span class="cart-count-tag">${totalArticles} article${totalArticles > 1 ? 's' : ''}</span>
                    </div>
                    ${onglets}
                    <div class="cart-grid">
                        <div class="cart-items-col">${groupe.items.map(item => _htmlArticlePanier(item, soldIds.has(String(item.id || item.artwork_id)))).join('')}</div>
                        <div class="summary-card">
                            <div id="cart-resume-haut">${_htmlResumeHaut(groupe, soldIds)}</div>
                            <div class="address-section">
                                <div class="shipping-label">📍 Vos coordonnées</div>
                                <div class="address-card ${clientAddress && clientAddress.nom ? 'filled' : 'missing'}" id="address-card">
                                    ${renderAddressContent()}
                                </div>
                            </div>
                            <div class="payment-section">
                                <div class="shipping-label">💳 Paiement</div>
                                <div class="stripe-payment-info">
                                    <div class="stripe-logo-row">
                                        <span class="stripe-lock-icon">🔒</span>
                                        <span class="stripe-label">Paiement sécurisé par <strong>Stripe</strong></span>
                                    </div>
                                    <div class="stripe-cards-row">
                                        <span class="stripe-card-chip">Visa</span>
                                        <span class="stripe-card-chip">Mastercard</span>
                                        <span class="stripe-card-chip">American Express</span>
                                    </div>
                                    <p class="stripe-info-text">Vous serez redirigé vers la page de paiement sécurisée Stripe. Vos données bancaires ne transitent jamais par nos serveurs.</p>
                                </div>
                            </div>
                            <div id="cart-resume-bas">${_htmlResumeBas(groupe, soldIds)}</div>
                        </div>
                    </div>
                </div>
            `;
            chargerDevisLivraison(groupe);
        }

        // ── Fenêtre « Mode de livraison » ───────────────────────────────
        function ouvrirModeLivraison() {
            const groupe = _panierCourant();
            if (!groupe) return;
            let modal = document.getElementById('modaleLivraison');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'modaleLivraison';
                modal.className = 'liv-fond';
                modal.onclick = e => { if (e.target === modal) fermerModeLivraison(); };
                document.body.appendChild(modal);
            }
            modal.dataset.cle = groupe.cle;
            window._livBrouillon = { ...(window._livChoix[groupe.cle] || {}) };
            chargerDevisLivraison(groupe);
            _livDessinerModale();
        }

        function fermerModeLivraison() {
            document.getElementById('modaleLivraison')?.remove();
            window._livBrouillon = null;
        }

        function _livDessinerModale() {
            const modal = document.getElementById('modaleLivraison');
            const groupe = _panierCourant();
            if (!modal || !groupe) return;
            const b = window._livBrouillon || {};
            const devis = window._livDevis[groupe.cle];
            const d = devis?.data;
            const options = Object.entries(LIV_MODES).map(([mode, m]) => {
                const info = d?.modes?.[mode];
                const dispo = !d || !!info?.dispo;   // pendant le calcul : tout est cliquable
                const prix = !info ? '' : !info.dispo ? '' : mode === 'poste' ? formatPrice(info.cout)
                           : mode === 'transport' ? formatPrice(info.cout) + ' <small>(10 %)</small>'
                           : mode === 'yango' ? '<small>payé au livreur</small>' : 'Gratuit';
                return `
                    <label class="liv-opt ${b.mode === mode ? 'choisi' : ''} ${dispo ? '' : 'indispo'}">
                        <input type="radio" name="liv-mode" value="${mode}" ${b.mode === mode ? 'checked' : ''} ${dispo ? '' : 'disabled'} onchange="_livChoisirMode('${mode}')">
                        <span class="liv-opt-icone">${m.icone}</span>
                        <span class="liv-opt-texte">
                            <strong>${m.nom}</strong>
                            <small>${info && !info.dispo ? '⛔ ' + escapeHtml(info.raison || 'Indisponible') : m.sous}</small>
                        </span>
                        <span class="liv-opt-prix">${prix}</span>
                    </label>`;
            }).join('');
            modal.innerHTML = `
                <div class="liv-feuille" role="dialog" aria-modal="true" aria-label="Mode de livraison">
                    <div class="liv-entete">
                        <h3>🚚 Livraison — panier de ${escapeHtml(groupe.artiste)}</h3>
                        <button class="liv-fermer" onclick="fermerModeLivraison()" aria-label="Fermer">×</button>
                    </div>
                    ${devis?.enCours && !d ? '<div class="liv-chargement">⏳ Calcul des tarifs…</div>' : ''}
                    ${devis?.err && !d ? `<div class="liv-alerte">⚠️ ${escapeHtml(devis.err)}</div>` : ''}
                    ${!clientAddress?.ville ? '<div class="liv-note">📍 Renseignez d\'abord vos coordonnées (ville) dans le panier : certains modes en dépendent.</div>' : ''}
                    <div class="liv-options">${options}</div>
                    <div id="liv-details">${_livFormulaire(b.mode, d, groupe)}</div>
                    <div id="liv-erreur" class="liv-alerte" style="display:none;"></div>
                    <button class="checkout-btn liv-valider" onclick="confirmerModeLivraison()">Valider ce mode de livraison</button>
                </div>`;
        }

        function _livChoisirMode(mode) {
            if (!window._livBrouillon) return;
            _livLireFormulaire();
            window._livBrouillon.mode = mode;
            _livDessinerModale();
        }

        function _livMinDate() {
            const d = new Date(Date.now() + 60 * 60000);
            d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
            return d.toISOString().slice(0, 16);
        }
        function _livVersLocal(iso) {
            const d = new Date(iso);
            if (!iso || isNaN(d)) return '';
            d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
            return d.toISOString().slice(0, 16);
        }

        function _livFormulaire(mode, d, groupe) {
            const b = window._livBrouillon || {};
            const gps = (cle) => `
                <button type="button" class="liv-gps-btn" onclick="_livPosition('${cle}')">📍 ${b[cle] ? 'Position ajoutée ✓ (mettre à jour)' : 'Ajouter ma position (facultatif)'}</button>`;
            if (mode === 'poste') {
                const p = d?.modes?.poste;
                return `<div class="liv-note">📦 ${p?.poids_g ? 'Colis de ' + (p.poids_g / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' kg (poids indiqué par l\'artiste) · ' + escapeHtml(p.zone_nom) + '. ' : ''}`
                     + `L'artiste dépose le colis à La Poste puis vous envoie le numéro de suivi et la photo du reçu. Livraison à l'adresse de vos coordonnées.</div>`;
            }
            if (mode === 'transport') {
                const cies = (d?.compagnies || ['UTB', 'STIF', 'AVS', 'CTE', 'SBTA', 'UTRACO']);
                const t = d?.modes?.transport;
                return `
                    <label class="liv-champ">Compagnie de transport *
                        <select id="liv-cie" class="liv-input" onchange="_livLireFormulaire(); _livDessinerModale();">
                            <option value="">— Choisir la compagnie —</option>
                            ${cies.map(c => `<option value="${escapeHtml(c)}" ${b.compagnie === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                            <option value="Autre" ${b.compagnie === 'Autre' ? 'selected' : ''}>Autre compagnie…</option>
                        </select>
                    </label>
                    ${b.compagnie === 'Autre' ? `<label class="liv-champ">Nom de la compagnie *
                        <input id="liv-cie-autre" class="liv-input" maxlength="60" value="${escapeHtml(b.compagnie_autre || '')}" placeholder="Ex. : Massa Transport">
                    </label>` : ''}
                    <label class="liv-champ">Gare ou agence de retrait *
                        <input id="liv-gare" class="liv-input" maxlength="120" value="${escapeHtml(b.gare || '')}" placeholder="Ex. : gare UTB de Bouaké">
                    </label>
                    <div class="liv-note">🚌 Frais : 10 % du prix des œuvres${t?.cout ? ' (' + formatPrice(t.cout) + ')' : ''}, versés à l'artiste qui dépose le colis à la compagnie et vous envoie la photo du reçu de dépôt. Vous retirez le colis à la gare avec vos coordonnées.</div>`;
            }
            if (mode === 'yango') {
                return `
                    <div class="liv-note">🛵 L'artiste commande une course Yango vers votre adresse${clientAddress?.ville ? ' (' + escapeHtml(clientAddress.ville) + ')' : ''}. <strong>Vous payez seulement l'œuvre maintenant</strong> : la course se paie directement au livreur à l'arrivée. Possible uniquement si vous êtes dans la même ville que l'œuvre${d?.ville_oeuvre ? ' (' + escapeHtml(d.ville_oeuvre) + ')' : ''}.</div>
                    ${gps('gps')}`;
            }
            if (mode === 'mainpropre') {
                return `
                    <label class="liv-champ">Lieu du rendez-vous (lieu public de préférence) *
                        <input id="liv-rdv-lieu" class="liv-input" maxlength="200" value="${escapeHtml(b.rdv_lieu || '')}" placeholder="Ex. : Cap Sud, Marcory — entrée principale">
                    </label>
                    <label class="liv-champ">Jour et heure *
                        <input id="liv-rdv-date" class="liv-input" type="datetime-local" min="${_livMinDate()}" value="${_livVersLocal(b.rdv_date)}">
                    </label>
                    ${gps('rdv_gps')}
                    <div class="liv-note">🤝 Après votre paiement, l'artiste accepte ou refuse ce rendez-vous (vous pourrez en proposer un autre). Au moment de la remise, l'artiste vous donne un <strong>code à 6 chiffres</strong> : tapez-le dans « Mes commandes » pour confirmer la réception.</div>`;
            }
            return '<div class="liv-note">Choisissez comment recevoir les œuvres de ce panier.</div>';
        }

        function _livLireFormulaire() {
            const b = window._livBrouillon;
            if (!b) return;
            const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : undefined; };
            const set = (cle, v) => { if (v !== undefined) b[cle] = v; };
            set('compagnie', val('liv-cie'));
            set('compagnie_autre', val('liv-cie-autre'));
            set('gare', val('liv-gare'));
            set('rdv_lieu', val('liv-rdv-lieu'));
            const date = val('liv-rdv-date');
            if (date !== undefined) b.rdv_date = date ? new Date(date).toISOString() : '';
        }

        function _livPosition(cle) {
            if (!navigator.geolocation) { showToast('📍 Position indisponible sur cet appareil'); return; }
            _livLireFormulaire();
            showToast('📍 Recherche de votre position…');
            navigator.geolocation.getCurrentPosition(pos => {
                if (!window._livBrouillon) return;
                window._livBrouillon[cle] = pos.coords.latitude.toFixed(5) + ',' + pos.coords.longitude.toFixed(5);
                _livDessinerModale();
                showToast('✅ Position ajoutée');
            }, () => showToast('📍 Position refusée ou introuvable (facultatif)'), { enableHighAccuracy: true, timeout: 10000 });
        }

        function confirmerModeLivraison() {
            const groupe = _panierCourant();
            const b = window._livBrouillon;
            if (!groupe || !b) return;
            _livLireFormulaire();
            const err = document.getElementById('liv-erreur');
            const montrer = msg => { if (err) { err.textContent = '⚠️ ' + msg; err.style.display = 'block'; } };
            if (!b.mode) return montrer('Choisissez un mode de livraison.');
            const info = window._livDevis[groupe.cle]?.data?.modes?.[b.mode];
            if (info && !info.dispo) return montrer(info.raison || 'Ce mode est indisponible pour ce panier.');
            const manque = _livManque(b.mode, b);
            if (manque) return montrer(manque + '.');
            window._livChoix[groupe.cle] = { ...b };
            _livSauver();
            fermerModeLivraison();
            _rafraichirResume();
            showToast(LIV_MODES[b.mode].icone + ' ' + LIV_MODES[b.mode].nom + ' choisi pour ce panier');
        }

        /** Retire du panier local les œuvres payées (les autres paniers restent). */
        function _retirerDuPanierLocal(ids) {
            const payes = new Set((ids || []).map(String));
            if (!payes.size) return;
            window._oeuvresPayees = window._oeuvresPayees || new Set();
            payes.forEach(id => window._oeuvresPayees.add(id));
            cartItems = cartItems.filter(i => !payes.has(String(i.id || i.artwork_id)));
            window.cartItems = cartItems;
            try { safeStorage.set('arkyl_cart', cartItems); } catch (e) {}
            updateBadges();
        }

        function getDeliveryDate(maxWorkDays) {
            const jours = ['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'];
            const mois  = ['jan','fév','mars','avr','mai','juin','juil','août','sep','oct','nov','déc'];
            const d = new Date();
            if (!maxWorkDays) return `${jours[d.getDay()]} ${d.getDate()} ${mois[d.getMonth()]}`;
            let added = 0;
            while (added < maxWorkDays) {
                d.setDate(d.getDate() + 1);
                if (d.getDay() !== 0 && d.getDay() !== 6) added++;
            }
            return `${jours[d.getDay()]} ${d.getDate()} ${mois[d.getMonth()]}`;
        }

        // ─── 180 PAYS PAR ZONE TARIFAIRE ─────────────────────────────────────
        // Zone : ci | uemoa | afrique | europe | international
        const PAYS_PAR_ZONE = {
            ci: [
                { code: "CI", nom: "🇨🇮 Côte d'Ivoire" }
            ],
            uemoa: [
                { code: "BJ", nom: "🇧🇯 Bénin" },
                { code: "BF", nom: "🇧🇫 Burkina Faso" },
                { code: "GW", nom: "🇬🇼 Guinée-Bissau" },
                { code: "ML", nom: "🇲🇱 Mali" },
                { code: "NE", nom: "🇳🇪 Niger" },
                { code: "SN", nom: "🇸🇳 Sénégal" },
                { code: "TG", nom: "🇹🇬 Togo" }
            ],
            afrique: [
                { code: "DZ", nom: "🇩🇿 Algérie" },
                { code: "AO", nom: "🇦🇴 Angola" },
                { code: "BW", nom: "🇧🇼 Botswana" },
                { code: "BI", nom: "🇧🇮 Burundi" },
                { code: "CV", nom: "🇨🇻 Cap-Vert" },
                { code: "CM", nom: "🇨🇲 Cameroun" },
                { code: "CF", nom: "🇨🇫 Centrafrique" },
                { code: "KM", nom: "🇰🇲 Comores" },
                { code: "CG", nom: "🇨🇬 Congo" },
                { code: "CD", nom: "🇨🇩 Congo (RDC)" },
                { code: "DJ", nom: "🇩🇯 Djibouti" },
                { code: "EG", nom: "🇪🇬 Égypte" },
                { code: "ER", nom: "🇪🇷 Érythrée" },
                { code: "ET", nom: "🇪🇹 Éthiopie" },
                { code: "GA", nom: "🇬🇦 Gabon" },
                { code: "GM", nom: "🇬🇲 Gambie" },
                { code: "GH", nom: "🇬🇭 Ghana" },
                { code: "GN", nom: "🇬🇳 Guinée" },
                { code: "GQ", nom: "🇬🇶 Guinée Équatoriale" },
                { code: "KE", nom: "🇰🇪 Kenya" },
                { code: "LS", nom: "🇱🇸 Lesotho" },
                { code: "LR", nom: "🇱🇷 Libéria" },
                { code: "LY", nom: "🇱🇾 Libye" },
                { code: "MG", nom: "🇲🇬 Madagascar" },
                { code: "MW", nom: "🇲🇼 Malawi" },
                { code: "MR", nom: "🇲🇷 Mauritanie" },
                { code: "MU", nom: "🇲🇺 Maurice" },
                { code: "YT", nom: "🇾🇹 Mayotte" },
                { code: "MA", nom: "🇲🇦 Maroc" },
                { code: "MZ", nom: "🇲🇿 Mozambique" },
                { code: "NA", nom: "🇳🇦 Namibie" },
                { code: "NG", nom: "🇳🇬 Nigéria" },
                { code: "UG", nom: "🇺🇬 Ouganda" },
                { code: "RW", nom: "🇷🇼 Rwanda" },
                { code: "ST", nom: "🇸🇹 São Tomé-et-Príncipe" },
                { code: "SC", nom: "🇸🇨 Seychelles" },
                { code: "SL", nom: "🇸🇱 Sierra Leone" },
                { code: "SO", nom: "🇸🇴 Somalie" },
                { code: "SD", nom: "🇸🇩 Soudan" },
                { code: "SS", nom: "🇸🇸 Soudan du Sud" },
                { code: "SZ", nom: "🇸🇿 Eswatini" },
                { code: "TZ", nom: "🇹🇿 Tanzanie" },
                { code: "TD", nom: "🇹🇩 Tchad" },
                { code: "TN", nom: "🇹🇳 Tunisie" },
                { code: "ZM", nom: "🇿🇲 Zambie" },
                { code: "ZW", nom: "🇿🇼 Zimbabwe" },
                { code: "ZA", nom: "🇿🇦 Afrique du Sud" }
            ],
            europe: [
                { code: "DE", nom: "🇩🇪 Allemagne" },
                { code: "AT", nom: "🇦🇹 Autriche" },
                { code: "BE", nom: "🇧🇪 Belgique" },
                { code: "BY", nom: "🇧🇾 Biélorussie" },
                { code: "BA", nom: "🇧🇦 Bosnie-Herzégovine" },
                { code: "BG", nom: "🇧🇬 Bulgarie" },
                { code: "HR", nom: "🇭🇷 Croatie" },
                { code: "CY", nom: "🇨🇾 Chypre" },
                { code: "DK", nom: "🇩🇰 Danemark" },
                { code: "ES", nom: "🇪🇸 Espagne" },
                { code: "EE", nom: "🇪🇪 Estonie" },
                { code: "FI", nom: "🇫🇮 Finlande" },
                { code: "FR", nom: "🇫🇷 France" },
                { code: "GR", nom: "🇬🇷 Grèce" },
                { code: "HU", nom: "🇭🇺 Hongrie" },
                { code: "IE", nom: "🇮🇪 Irlande" },
                { code: "IS", nom: "🇮🇸 Islande" },
                { code: "IT", nom: "🇮🇹 Italie" },
                { code: "LV", nom: "🇱🇻 Lettonie" },
                { code: "LI", nom: "🇱🇮 Liechtenstein" },
                { code: "LT", nom: "🇱🇹 Lituanie" },
                { code: "LU", nom: "🇱🇺 Luxembourg" },
                { code: "MK", nom: "🇲🇰 Macédoine du Nord" },
                { code: "MT", nom: "🇲🇹 Malte" },
                { code: "MD", nom: "🇲🇩 Moldavie" },
                { code: "MC", nom: "🇲🇨 Monaco" },
                { code: "ME", nom: "🇲🇪 Monténégro" },
                { code: "NO", nom: "🇳🇴 Norvège" },
                { code: "NL", nom: "🇳🇱 Pays-Bas" },
                { code: "PL", nom: "🇵🇱 Pologne" },
                { code: "PT", nom: "🇵🇹 Portugal" },
                { code: "RO", nom: "🇷🇴 Roumanie" },
                { code: "GB", nom: "🇬🇧 Royaume-Uni" },
                { code: "RS", nom: "🇷🇸 Serbie" },
                { code: "SK", nom: "🇸🇰 Slovaquie" },
                { code: "SI", nom: "🇸🇮 Slovénie" },
                { code: "SE", nom: "🇸🇪 Suède" },
                { code: "CH", nom: "🇨🇭 Suisse" },
                { code: "CZ", nom: "🇨🇿 Tchéquie" },
                { code: "TR", nom: "🇹🇷 Turquie" },
                { code: "UA", nom: "🇺🇦 Ukraine" }
            ],
            international: [
                { code: "AF", nom: "🇦🇫 Afghanistan" },
                { code: "SA", nom: "🇸🇦 Arabie Saoudite" },
                { code: "AR", nom: "🇦🇷 Argentine" },
                { code: "AM", nom: "🇦🇲 Arménie" },
                { code: "AU", nom: "🇦🇺 Australie" },
                { code: "AZ", nom: "🇦🇿 Azerbaïdjan" },
                { code: "BD", nom: "🇧🇩 Bangladesh" },
                { code: "BO", nom: "🇧🇴 Bolivie" },
                { code: "BR", nom: "🇧🇷 Brésil" },
                { code: "KH", nom: "🇰🇭 Cambodge" },
                { code: "CA", nom: "🇨🇦 Canada" },
                { code: "CL", nom: "🇨🇱 Chili" },
                { code: "CN", nom: "🇨🇳 Chine" },
                { code: "CO", nom: "🇨🇴 Colombie" },
                { code: "KP", nom: "🇰🇵 Corée du Nord" },
                { code: "KR", nom: "🇰🇷 Corée du Sud" },
                { code: "CR", nom: "🇨🇷 Costa Rica" },
                { code: "CU", nom: "🇨🇺 Cuba" },
                { code: "EC", nom: "🇪🇨 Équateur" },
                { code: "AE", nom: "🇦🇪 Émirats Arabes Unis" },
                { code: "US", nom: "🇺🇸 États-Unis" },
                { code: "GE", nom: "🇬🇪 Géorgie" },
                { code: "GT", nom: "🇬🇹 Guatemala" },
                { code: "HT", nom: "🇭🇹 Haïti" },
                { code: "HN", nom: "🇭🇳 Honduras" },
                { code: "HK", nom: "🇭🇰 Hong Kong" },
                { code: "IN", nom: "🇮🇳 Inde" },
                { code: "ID", nom: "🇮🇩 Indonésie" },
                { code: "IQ", nom: "🇮🇶 Irak" },
                { code: "IR", nom: "🇮🇷 Iran" },
                { code: "IL", nom: "🇮🇱 Israël" },
                { code: "JM", nom: "🇯🇲 Jamaïque" },
                { code: "JP", nom: "🇯🇵 Japon" },
                { code: "JO", nom: "🇯🇴 Jordanie" },
                { code: "KZ", nom: "🇰🇿 Kazakhstan" },
                { code: "KG", nom: "🇰🇬 Kirghizistan" },
                { code: "KW", nom: "🇰🇼 Koweït" },
                { code: "LA", nom: "🇱🇦 Laos" },
                { code: "LB", nom: "🇱🇧 Liban" },
                { code: "MY", nom: "🇲🇾 Malaisie" },
                { code: "MV", nom: "🇲🇻 Maldives" },
                { code: "MX", nom: "🇲🇽 Mexique" },
                { code: "MN", nom: "🇲🇳 Mongolie" },
                { code: "MM", nom: "🇲🇲 Myanmar" },
                { code: "NP", nom: "🇳🇵 Népal" },
                { code: "NZ", nom: "🇳🇿 Nouvelle-Zélande" },
                { code: "OM", nom: "🇴🇲 Oman" },
                { code: "UZ", nom: "🇺🇿 Ouzbékistan" },
                { code: "PK", nom: "🇵🇰 Pakistan" },
                { code: "PA", nom: "🇵🇦 Panama" },
                { code: "PY", nom: "🇵🇾 Paraguay" },
                { code: "PE", nom: "🇵🇪 Pérou" },
                { code: "PH", nom: "🇵🇭 Philippines" },
                { code: "QA", nom: "🇶🇦 Qatar" },
                { code: "RU", nom: "🇷🇺 Russie" },
                { code: "DO", nom: "🇩🇴 Rép. Dominicaine" },
                { code: "SG", nom: "🇸🇬 Singapour" },
                { code: "LK", nom: "🇱🇰 Sri Lanka" },
                { code: "SY", nom: "🇸🇾 Syrie" },
                { code: "TW", nom: "🇹🇼 Taïwan" },
                { code: "TJ", nom: "🇹🇯 Tadjikistan" },
                { code: "TH", nom: "🇹🇭 Thaïlande" },
                { code: "TM", nom: "🇹🇲 Turkménistan" },
                { code: "UY", nom: "🇺🇾 Uruguay" },
                { code: "VE", nom: "🇻🇪 Venezuela" },
                { code: "VN", nom: "🇻🇳 Viêt Nam" },
                { code: "YE", nom: "🇾🇪 Yémen" }
            ]
        };

        // Tous les pays à plat avec leur zone
        const TOUS_PAYS = Object.entries(PAYS_PAR_ZONE).flatMap(([zone, liste]) =>
            liste.map(p => ({ ...p, zone }))
        );

        // ═══════════════════════════════════════════════════════════════════
        // FORMULAIRE OEUVRE — Chargement dynamique des villes selon le pays
        // Accessible globalement (appelé depuis onchange dans 2-pages-content.html)
        // ═══════════════════════════════════════════════════════════════════
        window.ARTWORK_PAYS_ISO = window.ARTWORK_PAYS_ISO || {
            "Côte d'Ivoire":"CI","Sénégal":"SN","Mali":"ML","Burkina Faso":"BF",
            "Niger":"NE","Bénin":"BJ","Togo":"TG","Guinée-Bissau":"GW",
            "Ghana":"GH","Nigéria":"NG","Cameroun":"CM","Guinée":"GN",
            "Libéria":"LR","Sierra Leone":"SL","Mauritanie":"MR","Maroc":"MA",
            "Algérie":"DZ","Tunisie":"TN","Libye":"LY","Égypte":"EG",
            "Soudan":"SD","Éthiopie":"ET","Kenya":"KE","Tanzanie":"TZ",
            "Ouganda":"UG","Rwanda":"RW","RD Congo":"CD","Congo Brazzaville":"CG",
            "Gabon":"GA","Tchad":"TD","Centrafrique":"CF","Angola":"AO",
            "Mozambique":"MZ","Madagascar":"MG","Afrique du Sud":"ZA","Namibie":"NA",
            "Zimbabwe":"ZW","Zambie":"ZM","Cap-Vert":"CV","Gambie":"GM",
            "Djibouti":"DJ","Somalie":"SO",
            "France":"FR","Belgique":"BE","Suisse":"CH","Luxembourg":"LU",
            "Allemagne":"DE","Autriche":"AT","Pays-Bas":"NL","Italie":"IT",
            "Espagne":"ES","Portugal":"PT","Royaume-Uni":"GB","Irlande":"IE",
            "Danemark":"DK","Suède":"SE","Norvège":"NO","Finlande":"FI",
            "Pologne":"PL","Russie":"RU","Ukraine":"UA","Roumanie":"RO",
            "Grèce":"GR","Turquie":"TR","Hongrie":"HU","Serbie":"RS","Croatie":"HR",
            "États-Unis":"US","Canada":"CA","Brésil":"BR","Argentine":"AR",
            "Mexique":"MX","Chine":"CN","Japon":"JP","Corée du Sud":"KR",
            "Inde":"IN","Arabie Saoudite":"SA","Émirats Arabes Unis":"AE",
            "Qatar":"QA","Australie":"AU","Nouvelle-Zélande":"NZ","Singapour":"SG",
            "Thaïlande":"TH","Vietnam":"VN","Indonésie":"ID","Malaisie":"MY",
            "Philippines":"PH","Israël":"IL","Liban":"LB","Iran":"IR","Pakistan":"PK",
            "Cuba":"CU","Haïti":"HT","Martinique":"MQ","Guadeloupe":"GP"
        };
        const _artworkVillesCache = {};

        window.artworkOnPaysChange = async function(valPays) {
            const citySelect = document.getElementById('artwork-city');
            const hint       = document.getElementById('artwork-city-hint');
            if (!citySelect) return;

            // Pays non choisi → réinitialiser
            if (!valPays) {
                citySelect.innerHTML = "<option value=\"\">⬅️ Choisir le pays d'abord</option>";
                citySelect.disabled = true;
                citySelect.style.opacity = '0.5';
                return;
            }

            // État chargement
            citySelect.innerHTML = "<option value=''>⏳ Chargement des villes…</option>";
            citySelect.disabled = true;
            citySelect.style.opacity = '0.6';

            const iso2 = (window.ARTWORK_PAYS_ISO || {})[valPays];
            if (!iso2) {
                citySelect.innerHTML = "<option value=''>— Pays non supporté —</option>";
                return;
            }

            // Cache
            let villes = _artworkVillesCache[iso2];
            if (!villes) {
                try {
                    const resp = await fetch('https://countriesnow.space/api/v0.1/countries/cities', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ iso2 })
                    });
                    const data = await resp.json();
                    villes = (data?.data || []).sort();
                    _artworkVillesCache[iso2] = villes;
                } catch(e) {
                    citySelect.innerHTML = "<option value=''>⚠️ Erreur réseau — réessayez</option>";
                    citySelect.disabled = true;
                    if (hint) hint.textContent = 'Vérifiez votre connexion internet';
                    return;
                }
            }

            if (!villes.length) {
                citySelect.innerHTML = "<option value=''>— Aucune ville disponible —</option>";
                citySelect.disabled = true;
                return;
            }

            // Remplir le select
            citySelect.innerHTML = "<option value=''>— Choisir une ville —</option>" +
                villes.map(v => `<option value="${v}">${v}</option>`).join('');
            citySelect.disabled = false;
            citySelect.style.opacity = '1';
            if (hint) hint.textContent = "Ville où se trouve l'œuvre";
        };

        function changeQuantity(itemId, change) {
            const idx = cartItems.findIndex(i => String(i.id) === String(itemId));
            if (idx === -1) return;
            const newQty = cartItems[idx].quantity + change;
            if (newQty < 1 || newQty > 10) return;
            cartItems[idx].quantity = newQty;
            updateBadges();
            renderCart();

            // Sync BDD en arrière-plan (si connecté)
            const _userId = currentUser?.id || currentUser?.googleId || currentUser?.email;
            if (_userId) {
                fetch('/api_supprimer_panier.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'quantite', user_id: _userId, artwork_id: itemId, quantity: newQty })
                }).catch(e => console.warn('Sync quantité BDD échouée :', e.message));
            }
        }

        if (typeof window._removeTimers === 'undefined') window._removeTimers = {};
        var _removeTimers = window._removeTimers;

        function confirmRemoveFromCart(itemId, btn) {
            if (btn.classList.contains('confirming')) {
                clearTimeout(_removeTimers[itemId]);
                delete _removeTimers[itemId];
                const cartItem = document.getElementById(`cart-item-${itemId}`);
                if (cartItem) { cartItem.classList.add('removing'); setTimeout(() => removeFromCart(itemId), 350); }
                else removeFromCart(itemId);
                return;
            }
            btn.classList.add('confirming');
            btn.textContent = '⚠️ Confirmer ?';
            _removeTimers[itemId] = setTimeout(() => {
                if (btn && btn.classList.contains('confirming')) {
                    btn.classList.remove('confirming');
                    btn.textContent = '🗑️ Supprimer';
                }
                delete _removeTimers[itemId];
            }, 3000);
        }

        function removeFromCart(itemId) {
            const idx = cartItems.findIndex(i => String(i.id) === String(itemId));
            if (idx === -1) return;
            const item = cartItems[idx];
            cartItems.splice(idx, 1);
            updateBadges();
            renderCart();
            showToast(`✅ "${item.title}" retiré du panier`);
            const _userId = currentUser?.id || currentUser?.googleId || currentUser?.email;
            if (_userId) {
                fetch('/api_supprimer_panier.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'supprimer', user_id: _userId, artwork_id: itemId })
                }).catch(e => console.warn('Sync BDD échouée :', e.message));
            }
        }


        // ==================== STRIPE CHECKOUT ====================
        async function validerPaiementStripe() {
            const btn = document.getElementById('checkout-btn');
            if (!btn) return;
            const groupe = _panierCourant();
            if (!groupe) {
                showToast('⚠️ Votre panier est vide');
                return;
            }

            const userId = currentUser?.id || currentUser?.googleId || currentUser?.email;
            if (!userId) {
                showToast('🔒 Connectez-vous pour finaliser la commande');
                setTimeout(() => {
                    const googleBtn = document.getElementById('googleLoginBtn');
                    if (googleBtn) googleBtn.click();
                }, 800);
                return;
            }

            // Coordonnées obligatoires (nom, téléphone, ville) : transmises à l'artiste
            if (!clientAddress || !clientAddress.nom || !clientAddress.tel || !clientAddress.ville) {
                showToast('📍 Renseignez vos coordonnées (nom, téléphone, ville)');
                const card = document.getElementById('address-card');
                if (card) { card.classList.add('missing'); card.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
                return;
            }

            const etat = _livEtat(groupe);
            if (!etat.pret) {
                if (etat.mode && etat.enCours) {
                    showToast('⏳ Calcul des frais de livraison… réessayez dans un instant');
                    return;
                }
                showToast('🚚 ' + (etat.alerte || 'Choisissez un mode de livraison'));
                ouvrirModeLivraison();
                return;
            }

            const texteBouton = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '🔒 Connexion sécurisée en cours...';
            const c = etat.choix;
            let redirige = false;
            try {
                const response = await fetch('/api_stripe_checkout.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        user_id:       userId,
                        // Ce panier seulement (les œuvres d'un artiste)
                        cart_items:    groupe.items.map(i => ({ id: i.id || i.artwork_id, quantity: i.quantity || 1 })),
                        artist_key:    groupe.cle.indexOf('nom:') === 0 ? '' : groupe.cle,
                        shipping_mode: etat.mode,
                        adresse:       clientAddress,
                        livraison: {
                            compagnie: c.compagnie || '', compagnie_autre: c.compagnie_autre || '', gare: c.gare || '',
                            gps: c.gps || '', rdv_lieu: c.rdv_lieu || '', rdv_date: c.rdv_date || '', rdv_gps: c.rdv_gps || ''
                        }
                    })
                });
                let data;
                try {
                    data = await response.json();
                } catch (parseError) {
                    throw new Error('Réponse illisible du serveur. Réessayez dans un instant.');
                }

                if (!data.success || !data.url) {
                    showToast('❌ ' + (data.message || 'Paiement impossible pour le moment'));
                    // Les tarifs ont peut-être changé (poids, ville…) : on les recalcule
                    delete window._livDevis[groupe.cle];
                    renderCart();
                    return;
                }

                const payes = (data.artwork_ids || groupe.items.map(i => i.id || i.artwork_id)).map(String);
                const lignes = groupe.items.filter(i => payes.includes(String(i.id || i.artwork_id)));
                const subtotal = parseInt(data.subtotal, 10) || lignes.reduce((s, i) => s + (i.price || 0) * (i.quantity || 1), 0);
                const shippingCost = parseInt(data.shipping_cost, 10) || 0;
                // Commande gardée AVANT la redirection : affichée au retour de Stripe
                safeStorage.set('arkyl_pending_order', {
                    stripe_session_id: data.session_id || null,
                    order_number: data.order_id || null,
                    user_id:    userId,
                    user_name:  currentUser?.name || '',
                    user_email: currentUser?.email || '',
                    panier_cle: groupe.cle,
                    artwork_ids: payes,
                    items: lignes.map(i => ({
                        id: i.id || i.artwork_id,
                        artwork_id: i.id || i.artwork_id,
                        title: i.title,
                        artist: i.artist || i.artist_name,
                        artist_name: i.artist_name || i.artist,
                        artist_id: i.artist_id || i.artistId || '',
                        price: i.price,
                        quantity: i.quantity || 1,
                        image: i.image_url || i.image || '',
                        image_url: i.image_url || i.image || ''
                    })),
                    subtotal,
                    tax: 0,
                    shippingCost,
                    shippingMode: etat.mode,
                    shippingName: data.shipping_label || LIV_MODES[etat.mode].nom,
                    shippingAddress: [clientAddress.nom, clientAddress.tel, clientAddress.quartier, clientAddress.ville, clientAddress.pays].filter(Boolean).join(', '),
                    paymentMethod: 'Stripe',
                    total: subtotal + shippingCost,
                    status: etat.mode === 'mainpropre' ? 'Rendez-vous proposé' : 'En préparation',
                    escrow_status: 'payée_en_attente',
                    date: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }),
                    id: Date.now(),
                    savedAt: Date.now()
                });
                redirige = true;
                window.location.href = data.url;
            } catch (error) {
                console.error('❌ Paiement :', error);
                showToast('❌ ' + (error.message && error.message.indexOf('Réponse') === 0 ? error.message : 'Impossible de joindre le serveur. Vérifiez votre connexion.'));
            } finally {
                // Bouton réactivé si on n'est pas parti vers Stripe
                const b = document.getElementById('checkout-btn');
                if (!redirige && b && b.disabled) { b.disabled = false; b.innerHTML = texteBouton; }
            }
        }
        // ==================== NETTOYAGE CACHE APP ====================
        function clearAppCache() {
            const keysToKeep = ['arkyl_current_user', 'arkyl_orders', 'guest_session_id', 'arkyl_pending_order'];
            const allKeys = Object.keys(_memStore).filter(k => k.startsWith('arkyl_') || k.startsWith('guest_'));
            const removed = [];

            allKeys.forEach(key => {
                if (!keysToKeep.includes(key)) {
                    delete _memStore[key];
                    removed.push(key);
                }
            });

            // Réinitialiser les variables en mémoire
            cartItems     = [];
            favorites     = [];
            notifications = []; window.notifications = notifications;
            updateBadges();

            console.log('🧹 Cache nettoyé :', removed);

            if (removed.length === 0) {
                showToast('✅ Cache déjà propre — aucune donnée fantôme trouvée');
            } else {
                showToast(`🧹 Cache vidé ! ${removed.length} donnée${removed.length > 1 ? 's' : ''} fantôme${removed.length > 1 ? 's' : ''} supprimée${removed.length > 1 ? 's' : ''}`);
            }
        }


        // ==================== ORDERS PAGE ====================

        // ===== RETOUR STRIPE : traiter commande en attente =====
        /** Écran d'attente pendant la confirmation du paiement (retour de Stripe). */
        function _showStripeLoadingOverlay() {
            if (document.getElementById('stripeRetourAttente')) return;
            const el = document.createElement('div');
            el.id = 'stripeRetourAttente';
            el.setAttribute('role', 'status');
            el.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(10,8,6,0.88);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#fff;font-size:16px;font-weight:700;text-align:center;padding:24px;';
            el.innerHTML = '<div style="font-size:42px;">💳</div><div>Confirmation de votre paiement…</div><div style="font-size:13px;font-weight:400;opacity:0.7;">Ne fermez pas la page.</div>';
            document.body.appendChild(el);
            setTimeout(_hideStripeLoadingOverlay, 15000);   // jamais bloquant
        }
        function _hideStripeLoadingOverlay() {
            document.getElementById('stripeRetourAttente')?.remove();
        }

        async function processStripeReturn(sessionId, arkylOrderId) {
            // Une seule fois par retour de paiement (appelé au chargement et, avant, depuis init())
            const _cleRetour = String(sessionId || arkylOrderId || '');
            if (window._stripeRetourTraite === _cleRetour) return;
            window._stripeRetourTraite = _cleRetour;
            console.log('🔄 processStripeReturn appelé — session:', sessionId, 'order:', arkylOrderId);

            // ✅ FIX : si currentUser est encore null (session Google pas encore restaurée),
            // on attend jusqu'à 5 secondes avant d'abandonner.
            if (!currentUser) {
                let waited = 0;
                await new Promise(resolve => {
                    const poll = setInterval(() => {
                        waited += 50;
                        if (currentUser || waited >= 2000) {  // max 2s au lieu de 5s
                            clearInterval(poll);
                            resolve();
                        }
                    }, 50);  // check toutes les 50ms au lieu de 200ms
                });
                if (!currentUser) {
                    // Dernier recours : reconstruire depuis localStorage brut
                    const rawUser = localStorage.getItem('arkyl_current_user')
                                 || localStorage.getItem('arkyl_arkyl_current_user');
                    if (rawUser) {
                        try { currentUser = JSON.parse(rawUser); } catch(e) {}
                    }
                    if (!currentUser) {
                        const uid   = localStorage.getItem('user_id');
                        const email = localStorage.getItem('user_email');
                        const name  = localStorage.getItem('user_name');
                        if (uid || email) {
                            currentUser = { id: uid||email, googleId: uid||email, email: email||'', name: name||'' };
                        }
                    }
                }
            }

            // ✅ FIX : si la pending order est absente (localStorage perdu pendant la redirection),
            // essayer de la retrouver dans l'historique local via l'order_number Stripe
            let pending = safeStorage.get('arkyl_pending_order', null);
            if (!pending && arkylOrderId) {
                const history = safeStorage.get('arkyl_orders', []);
                const found = history.find(o =>
                    o.order_number === arkylOrderId ||
                    o.stripe_session_id === sessionId
                );
                if (found) {
                    console.log('\u2139\ufe0f Commande retrouvée dans l\'historique via order_number');
                    pending = { ...found, processed: false };
                }
            }

            if (!pending) {
                // Paiement confirmé par Stripe mais aucune donnée locale disponible.
                // Le webhook a déjà créé la commande en BDD — on récupère les items depuis le serveur.
                console.log('\u26a0\ufe0f Pas de commande en attente \u2014 r\u00e9cup\u00e9ration depuis la BDD (webhook d\u00e9j\u00e0 effectu\u00e9)');
                const userId = currentUser?.id || currentUser?.googleId || currentUser?.email
                             || localStorage.getItem('user_id') || '';

                // ✅ FIX CRITIQUE : récupérer la commande + ses items depuis la BDD
                // Chercher par order_number ARKYL (plus fiable que user_id qui peut avoir des formats différents)
                let serverItems = [];
                let serverOrder = null;
                try {
                    // Commandes du compte connecté (le serveur n'accepte que les siennes)
                    const params = new URLSearchParams({ action: 'list', user_id: userId, t: Date.now() });
                    const resp = await fetch(`${ORDERS_API}?${params.toString()}`);
                    const data = await resp.json();
                    if (data.success && data.orders?.length > 0) {
                        serverOrder = data.orders.find(o =>
                            o.order_number === arkylOrderId ||
                            o.stripe_session_id === sessionId
                        );
                        if (!serverOrder && userId) {
                            // Fallback : première commande qui correspond au user_id (plusieurs formats)
                            serverOrder = data.orders.find(o =>
                                String(o.user_id) === String(userId) ||
                                o.user_email === (currentUser?.email || localStorage.getItem('user_email'))
                            );
                        }
                        if (serverOrder) serverItems = serverOrder.items || [];
                    }
                } catch(e) {
                    console.warn('\u26a0\ufe0f Impossible de r\u00e9cup\u00e9rer la commande depuis le serveur:', e.message);
                }

                const minOrder = {
                    id: serverOrder?.id || Date.now(),
                    order_number: serverOrder?.order_number || arkylOrderId || ('ARK-' + Date.now().toString(36).toUpperCase()),
                    stripe_session_id: sessionId,
                    user_id:    userId,
                    user_name:  currentUser?.name  || localStorage.getItem('user_name')  || serverOrder?.user_name  || '',
                    user_email: currentUser?.email || localStorage.getItem('user_email') || serverOrder?.user_email || '',
                    // Seulement les œuvres de CETTE commande (les autres paniers restent au panier)
                    items: serverItems,
                    subtotal: serverOrder?.subtotal || 0,
                    tax: serverOrder?.tax || 0,
                    shippingCost: serverOrder?.shipping_cost || 0,
                    total: serverOrder?.total || 0,
                    shippingName: serverOrder?.shipping_name || 'À confirmer',
                    paymentMethod: 'Stripe',
                    status: serverOrder?.status || 'En préparation',
                    escrow_status: serverOrder?.escrow_status || 'payée_en_attente',
                    date: new Date().toLocaleDateString('fr-FR', {day:'2-digit',month:'long',year:'numeric'}),
                };

                // ✅ Retirer du panier les œuvres payées (les paniers des autres artistes restent)
                if (serverItems.length) {
                    _retirerDuPanierLocal(serverItems.map(i => i.artwork_id || i.id));
                } else if (userId && typeof chargerPanierUtilisateur === 'function') {
                    setTimeout(() => chargerPanierUtilisateur(userId), 1500);   // le serveur a déjà retiré les œuvres payées
                }

                // ✅ Invalider le cache galerie pour forcer le rechargement depuis le serveur
                try { localStorage.removeItem('arkyl_galerie_v4'); } catch(e) {}
                window.toutesLesOeuvres = [];

                // ✅ Marquer les œuvres achetées comme vendues (supprime de la galerie)
                if (minOrder.items.length > 0) {
                    await marquerOeuvresVendues(minOrder.items);
                } else {
                    // Aucun item récupéré — recharger quand même la galerie depuis le serveur
                    window._galerieEnCours = false;
                    if (typeof chargerLaVraieGalerie === 'function') chargerLaVraieGalerie();
                }

                orderHistory = safeStorage.get('arkyl_orders', []);
                const alreadyMin = orderHistory.some(o =>
                    o.order_number === minOrder.order_number ||
                    (sessionId && o.stripe_session_id === sessionId)
                );
                if (!alreadyMin) {
                    orderHistory.unshift(minOrder);
                    safeStorage.set('arkyl_orders', orderHistory);
                }

                // Notifier les artistes côté front (BDD déjà notifiée par le webhook)
                if (minOrder.items.length > 0) sendOrderNotifications(minOrder);

                // ✅ FIX PERF : affichage immédiat — 0ms de délai artificiel
                _hideStripeLoadingOverlay();
                showToast('🎉 Paiement confirmé ! Commande ' + minOrder.order_number + ' créée.');
                navigateTo('orders');
                showOrderSuccessModal(minOrder);
                return;
            }

            // Éviter le double traitement (si page rechargée)
            if (pending.processed) {
                console.log('ℹ️ Commande déjà traitée');
                safeStorage.remove('arkyl_pending_order');
                return;
            }

            console.log('✅ Traitement du retour Stripe — commande:', pending.id);

            // Marquer comme traitée immédiatement
            pending.processed = true;
            safeStorage.set('arkyl_pending_order', pending);

            // Construire l'objet commande final
            const order = {
                ...pending,
                // ✅ FIX : conserver l'order_number ARKYL original au lieu d'en générer un nouveau
                order_number: pending.order_number || arkylOrderId || ('ARKYL-' + Date.now().toString(36).toUpperCase()),
                stripe_session_id: sessionId || pending.stripe_session_id,
            };

            // Ajouter à l'historique local
            orderHistory = safeStorage.get('arkyl_orders', []);
            // Éviter les doublons
            const alreadyExists = orderHistory.some(o =>
                o.id === order.id ||
                (o.stripe_session_id && o.stripe_session_id === sessionId)
            );

            if (!alreadyExists) {
                orderHistory.unshift(order);
                safeStorage.set('arkyl_orders', orderHistory);
                console.log('💾 Commande ajoutée à l\'historique local');

                // Retirer du panier les œuvres payées (les paniers des autres artistes restent)
                _retirerDuPanierLocal(order.artwork_ids || (order.items || []).map(i => i.artwork_id || i.id));
                if (order.panier_cle && window._livChoix) { delete window._livChoix[order.panier_cle]; _livSauver(); }

                // ✅ FIX : invalider le cache galerie pour forcer rechargement depuis le serveur
                try { localStorage.removeItem('arkyl_galerie_v4'); } catch(e) {}
                window.toutesLesOeuvres = [];
                window._galerieEnCours = false;

                // ⭐ Marquer les œuvres achetées comme vendues → les retirer de la galerie
                marquerOeuvresVendues(order.items || []);

                // Sync avec le serveur — résultat visible dans la console
                syncOrderToServer(order).then(success => {
                    if (success) {
                        console.log('✅ Commande synchronisée avec la base de données');
                    } else {
                        console.error('❌ Sync BDD échouée — commande uniquement en localStorage');
                    }
                });

                // Envoyer les notifications
                sendOrderNotifications(order);

                // Nettoyer l'URL sans recharger la page
                const cleanUrl = window.location.pathname;
                window.history.replaceState(window.history.state, document.title, cleanUrl);

                // ✅ FIX PERF : affichage immédiat — 0ms de délai artificiel
                _hideStripeLoadingOverlay();
                showToast('🎉 Paiement confirmé ! Commande ' + order.order_number + ' créée.');
                navigateTo('orders');
                showOrderSuccessModal(order);

            } else {
                console.log('ℹ️ Commande déjà dans l\'historique');
            }

            // Nettoyer la commande en attente
            safeStorage.remove('arkyl_pending_order');
        }

        function showOrderSuccessModal(order) {
            const existing = document.getElementById('orderSuccessModal');
            if (existing) existing.remove();

            const total = order.total || 0;
            const itemsCount = (order.items || []).reduce((s, i) => s + (i.quantity || 1), 0);

            const etapeSuivante = ({
                yango: '🛵 La course Yango se paie directement au livreur, à l\'arrivée de l\'œuvre.',
                mainpropre: '🤝 L\'artiste va accepter ou refuser votre rendez-vous : suivez sa réponse dans « Mes commandes ».',
                transport: '🚌 L\'artiste dépose le colis à la compagnie et vous envoie la photo du reçu.',
                poste: '📮 L\'artiste dépose le colis à La Poste et vous envoie le numéro de suivi.'
            })[order.shippingMode || order.shipping_mode] || '';

            const modal = document.createElement('div');
            modal.id = 'orderSuccessModal';
            modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;';
            modal.innerHTML = `
                <div style="background:linear-gradient(135deg,#1a1a2e,#16213e);border:1px solid rgba(212,175,55,0.4);border-radius:24px;padding:40px;max-width:460px;width:100%;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,0.6);">
                    <div style="font-size:70px;margin-bottom:16px;">🎉</div>
                    <h2 style="font-size:26px;font-weight:900;color:var(--or);margin-bottom:8px;">Paiement confirmé !</h2>
                    <p style="opacity:0.8;margin-bottom:6px;">Commande <strong style="color:var(--ocre);">${escapeHtml(order.order_number)}</strong></p>
                    <p style="opacity:0.6;font-size:14px;margin-bottom:24px;">${itemsCount} œuvre${itemsCount > 1 ? 's' : ''} · ${formatPrice(total)}</p>

                    <div style="background:rgba(76,175,80,0.15);border:1px solid rgba(76,175,80,0.4);border-radius:14px;padding:16px;margin-bottom:24px;font-size:14px;text-align:left;">
                        <div style="font-weight:700;margin-bottom:8px;color:#a5d6a7;">🔒 Fonds sécurisés</div>
                        <div style="opacity:0.8;line-height:1.6;">Votre paiement est bloqué sur le compte ARKYL. Il sera libéré à l'artiste uniquement après que vous ayez confirmé la réception de votre œuvre.</div>
                    </div>
                    ${etapeSuivante ? `<p style="font-size:13.5px;line-height:1.55;opacity:0.85;margin:-10px 0 20px;text-align:left;">${etapeSuivante}</p>` : ''}

                    <div style="display:flex;flex-direction:column;gap:12px;">
                        <button onclick="document.getElementById('orderSuccessModal').remove(); navigateTo('orders');"
                            style="padding:14px;border:none;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;background:linear-gradient(135deg,var(--terre-cuite),var(--terre-sombre));color:white;">
                            📦 Suivre ma commande
                        </button>
                        ${cartItems.length ? `<button onclick="document.getElementById('orderSuccessModal').remove(); navigateTo('cart');"
                            style="padding:14px;border:1px solid rgba(212,175,55,0.5);border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;background:rgba(212,175,55,0.12);color:#ffe082;">
                            🛒 Commander mon autre panier (${cartItems.length} œuvre${cartItems.length > 1 ? 's' : ''})
                        </button>` : ''}
                        <button onclick="document.getElementById('orderSuccessModal').remove(); navigateTo('home');"
                            style="padding:14px;border:none;border-radius:12px;font-size:15px;font-weight:600;cursor:pointer;background:rgba(255,255,255,0.08);color:white;">
                            Retour à la galerie
                        </button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        if (typeof window.API_BASE === 'undefined') window.API_BASE = '';
        var API_BASE = window.API_BASE;
        if (typeof window.ORDERS_API === 'undefined') window.ORDERS_API = `${API_BASE}/api_commandes.php`;
        var ORDERS_API = window.ORDERS_API;
        // ⭐ POSTS_API déclaré tôt pour éviter undefined dans fetchArtistPostsFromServer
        window.POSTS_API = `${API_BASE}/api_artist_posts.php`;

        if (typeof window.DELIVERY_STATUSES === 'undefined') window.DELIVERY_STATUSES = [
            { key: 'En préparation', icon: '📦', label: 'En préparation', color: '#ff9800' },
            { key: 'Préparée',       icon: '✅', label: 'Préparée',       color: '#ff9800' },
            { key: 'Expédiée',       icon: '🚚', label: 'Expédiée',       color: '#2196f3' },
            { key: 'En transit',     icon: '🛵', label: 'En transit',     color: '#2196f3' },
            { key: 'Livrée',         icon: '📬', label: 'Livrée',         color: '#4caf50' },
        ];
        var DELIVERY_STATUSES = window.DELIVERY_STATUSES;

        if (typeof window.CARRIERS === 'undefined') window.CARRIERS = [
            { id: 'laposte_ci',  name: '🇨🇮 La Poste CI',     url: 'https://www.laposte.ci/suivi-de-colis?num=' },
            { id: 'dhl',         name: 'DHL',                  url: 'https://www.dhl.com/fr-fr/home/tracking.html?tracking-id=' },
            { id: 'chronopost',  name: 'Chronopost',           url: 'https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=' },
            { id: 'colissimo',   name: 'Colissimo',            url: 'https://www.laposte.fr/outils/suivre-vos-envois?code=' },
            { id: 'fedex',       name: 'FedEx',                url: 'https://www.fedex.com/fr-fr/tracking.html?tracknumbers=' },
            { id: 'ups',         name: 'UPS',                  url: 'https://www.ups.com/track?tracknum=' },
            { id: 'gls',         name: 'GLS',                  url: 'https://gls-group.com/track/' },
            { id: 'bolloré',     name: 'Bolloré Logistics',    url: '' },
            { id: 'nsia',        name: 'NSIA Transport',        url: '' },
            { id: 'other',       name: 'Autre transporteur',   url: '' },
        ];
        var CARRIERS = window.CARRIERS;

        function getTrackingUrl(carrier, trackingNumber) {
            if (!trackingNumber) return null;
            const c = CARRIERS.find(x => x.id === carrier);
            if (!c || !c.url) return null;
            return c.url + encodeURIComponent(trackingNumber);
        }

        function statusColor(status) {
            const s = DELIVERY_STATUSES.find(x => x.key === status);
            return s ? s.color : '#aaa';
        }

        function statusIcon(status) {
            const s = DELIVERY_STATUSES.find(x => x.key === status);
            return s ? s.icon : '📦';
        }

        async function syncOrderToServer(order) {
            // ✅ FIX : utiliser user_id de la commande elle-même si currentUser n'est pas encore chargé
            // (retour Stripe avant que la session Google soit restaurée)
            const userId = currentUser?.id || currentUser?.googleId || currentUser?.email
                        || order?.user_id || order?.userId
                        || localStorage.getItem('user_id') || '';
            if (!userId) {
                console.error('\u274c syncOrderToServer \u2014 user_id introuvable (currentUser + order + localStorage vides)');
                return false;
            }

            const items = order.items.map(i => ({
                artwork_id: i.id || i.artwork_id,
                title:      i.title,
                artist:     i.artist || i.artist_name || '',
                artist_name: i.artist_name || i.artist || '',
                artist_id:  i.artist_id || i.artistId || '',
                price:      i.price,
                quantity:   i.quantity || 1,
                image:      i.image || i.image_url || '',
                image_url:  i.image_url || i.image || ''
            }));

            const payload = {
                action:           'create',
                stripe_session_id: order.stripe_session_id || order.stripeSessionId || '',   // vérifié auprès de Stripe côté serveur
                user_id:          userId,
                user_name:        order.user_name || order.user || currentUser?.name || '',
                user_email:       order.user_email || order.userEmail || currentUser?.email || '',
                subtotal:         order.subtotal  || 0,
                tax:              order.tax       || 0,
                shipping_cost:    order.shippingCost || order.shipping_cost || 0,
                total:            order.total     || 0,
                shipping_name:    order.shippingName  || order.shipping_name  || '',
                shipping_mode:    order.shippingMode  || order.shipping_mode  || '',
                shipping_address: order.shippingAddress || order.shipping_address || '',
                payment_method:   order.paymentMethod || order.payment_method || 'Stripe',
                items
            };

            console.log('📤 syncOrderToServer → envoi vers:', ORDERS_API);
            console.log('📤 payload items:', items.map(i => ({ title: i.title, artwork_id: i.artwork_id, artist_id: i.artist_id })));

            try {
                const resp = await fetch(ORDERS_API, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });

                const rawText = await resp.text();
                console.log('📥 syncOrderToServer — réponse brute:', rawText);

                let r;
                try { r = JSON.parse(rawText); }
                catch(e) {
                    console.error('❌ syncOrderToServer — réponse non-JSON:', rawText);
                    showToast('⚠️ Erreur serveur commande — voir console F12');
                    return false;
                }

                if (r.success) {
                    order.server_id    = r.order_id;
                    order.order_number = r.order_number || order.order_number;
                    safeStorage.set('arkyl_orders', orderHistory);
                    console.log('✅ syncOrderToServer — commande créée en BDD, id:', r.order_id, 'num:', r.order_number);
                    return true;
                } else {
                    console.error('❌ syncOrderToServer — échec API:', r.error || r.message);
                    showToast('⚠️ Sync commande échouée : ' + (r.error || r.message || 'erreur inconnue'));
                    return false;
                }
            } catch(e) {
                console.error('❌ syncOrderToServer — erreur réseau:', e.message);
                showToast('⚠️ Serveur injoignable — commande sauvegardée localement');
                return false;
            }
        }

        async function loadOrdersFromServer() {
            const userId = currentUser?.id || currentUser?.googleId || currentUser?.email;
            if (!userId) return false;
            try {
                const resp = await fetch(`${ORDERS_API}?action=list&user_id=${encodeURIComponent(userId)}&t=${Date.now()}`);
                const data = await resp.json();
                if (data.success && data.orders.length > 0) {
                    // Fusionner avec localStorage — server prioritaire
                    const serverIds = data.orders.map(o => String(o.id));
                    const localOnly = orderHistory.filter(o => !o.server_id || !serverIds.includes(String(o.server_id)));
                    orderHistory = [...data.orders.map(o => ({
                        ...o,
                        server_id: o.id,
                        items: o.items || [],
                        date: o.created_at ? new Date(o.created_at).toLocaleDateString('fr-FR', { day:'2-digit', month:'long', year:'numeric' }) : o.date,
                        shippedDate: o.shipped_at ? new Date(o.shipped_at).toLocaleDateString('fr-FR') : null,
                        deliveredDate: o.delivered_at ? new Date(o.delivered_at).toLocaleDateString('fr-FR') : null,
                        tracking_number: o.tracking_number,
                        tracking_url: o.tracking_url,
                        carrier: o.carrier,
                        escrow_status: o.escrow_status || 'payée_en_attente',
                        escrow_auto_release_date: o.escrow_auto_release_date,
                    })), ...localOnly];
                    safeStorage.set('arkyl_orders', orderHistory);
                    return true;
                }
            } catch(e) {}
            return false;
        }

        /** Libellé de l'étape « envoi » selon le mode de livraison. */
        function _livEtapeEnvoi(order) {
            return { poste: ['📮', 'Déposée à La Poste'], transport: ['🚌', 'Déposée en gare'],
                     yango: ['🛵', 'Remise au livreur'], mainpropre: ['🤝', 'Rendez-vous fixé'] }[_livModeDeCommande(order)] || ['🚚', 'Expédiée'];
        }

        function buildOrderTimeline(order) {
            const es = order.escrow_status || 'payée_en_attente';
            const esNorm = es;
            const envoi = _livEtapeEnvoi(order);
            const steps = [
                { key: 'payée_en_attente', icon: '💳', label: 'Commande validée' },
                { key: 'expédiée',         icon: envoi[0], label: envoi[1] },
                { key: 'livrée_confirmée', icon: '📬', label: 'Réception confirmée' },
                { key: 'fonds_libérés',    icon: '✅', label: 'Transaction complète' },
            ];
            const escrowOrder = ['payée_en_attente','expédiée','livrée_confirmée','fonds_libérés'];
            const stepIdx = escrowOrder.indexOf(esNorm);

            // Timeline détaillée depuis le serveur
            const serverTimeline = (order.timeline || []).map(t => `
                <div style="display:flex; gap:12px; align-items:flex-start; padding:8px 0; border-bottom:1px solid rgba(255,255,255,0.06);">
                    <div style="width:32px;height:32px;border-radius:50%;background:rgba(255,255,255,0.1);display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;">
                        ${statusIcon(t.status)}
                    </div>
                    <div style="flex:1;">
                        <div style="font-weight:600;font-size:13px;color:${statusColor(t.status)};">${escapeHtml(t.status)}</div>
                        <div style="font-size:12px;opacity:0.7;margin-top:2px;">${escapeHtml(t.note) || ''}</div>
                        <div style="font-size:11px;opacity:0.5;margin-top:2px;">${t.created_at ? new Date(t.created_at).toLocaleString('fr-FR') : ''} ${t.updated_by_role === 'artist' ? '· Artiste' : t.updated_by_role === 'admin' ? '· Admin' : ''}</div>
                    </div>
                </div>
            `).join('');

            const escrowSteps = steps.map((s, i) => `
                ${i > 0 ? `<div class="escrow-connector ${i <= stepIdx ? 'done' : ''}"></div>` : ''}
                <div class="escrow-step ${i < stepIdx ? 'done' : i === stepIdx ? 'active' : ''}">
                    <div class="escrow-step-dot">${i < stepIdx ? '✓' : s.icon}</div>
                    <div class="escrow-step-label">${escapeHtml(s.label)}</div>
                </div>
            `).join('');

            return { escrowSteps, serverTimeline };
        }

        async function renderOrders() {
            const container = document.getElementById('ordersContainer');
            container.innerHTML = '<div style="text-align:center;padding:60px;opacity:0.6;">⏳ Chargement de vos commandes...</div>';

            await loadOrdersFromServer();

            if (orderHistory.length === 0) {
                container.innerHTML = `
                    <div class="empty-orders">
                        <div class="empty-orders-icon">📦</div>
                        <div class="empty-orders-text">Aucune commande pour le moment</div>
                        <div class="empty-orders-subtext">Vos commandes apparaîtront ici une fois validées</div>
                        <button class="btn" onclick="navigateTo('home')" style="background:linear-gradient(135deg,var(--terre-cuite),var(--terre-sombre));border:none;color:white;padding:14px 28px;border-radius:12px;font-size:15px;font-weight:600;cursor:pointer;">
                            🛍️ Découvrir la galerie
                        </button>
                    </div>`;
                return;
            }

            const totalOrders = orderHistory.length;
            const totalSpent  = orderHistory.reduce((s, o) => s + (parseFloat(o.total) || 0), 0);
            const totalItems  = orderHistory.reduce((s, o) => s + (o.items || []).reduce((ss, i) => ss + (i.quantity || 1), 0), 0);

            const statsHtml = `
                <div class="orders-stats">
                    <div class="orders-stat-card"><div class="orders-stat-icon">📦</div><div class="orders-stat-value">${totalOrders}</div><div class="orders-stat-label">Commandes</div></div>
                    <div class="orders-stat-card"><div class="orders-stat-icon">💰</div><div class="orders-stat-value">${formatPrice(totalSpent)}</div><div class="orders-stat-label">Total dépensé</div></div>
                    <div class="orders-stat-card"><div class="orders-stat-icon">🎨</div><div class="orders-stat-value">${totalItems}</div><div class="orders-stat-label">Œuvres achetées</div></div>
                </div>`;

            const ordersHtml = orderHistory.map(renderUserOrderCard).join('');

            container.innerHTML = statsHtml + ordersHtml;
        }


        function updateAdminOrderCounts(orders) {
            document.getElementById('countAll').textContent = orders.length;
            document.getElementById('countPending').textContent = orders.filter(o => o.status === 'En préparation').length;
            document.getElementById('countShipped').textContent = orders.filter(o => o.status === 'Expédiée').length;
            document.getElementById('countDelivered').textContent = orders.filter(o => o.status === 'Livrée').length;
            const cr = document.getElementById('countRefund');
            if (cr) cr.textContent = orders.filter(o => ESCROW_A_REMBOURSER.includes(o.escrow_status)).length;
        }

        function filterAdminOrders(status) {
            currentAdminFilter = status;
            
            // Update active button
            document.querySelectorAll('.filter-btn').forEach(btn => {
                btn.classList.remove('active');
            });
            const activeBtn = document.querySelector(`[data-filter="${status}"]`);
            if (activeBtn) activeBtn.classList.add('active');
            
            // Re-render orders
            renderAdminOrders();
        }

        function changeOrderStatus(orderId, newStatus) {
            const orders = safeStorage.get('arkyl_orders', []);
            const order = orders.find(o => o.id == orderId);
            
            if (order) {
                const oldStatus = order.status;
                order.status = newStatus;
                
                // Add timestamp for status change
                const now = new Date();
                const formattedDate = now.toLocaleDateString('fr-FR', {
                    day: '2-digit',
                    month: 'long',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                });
                
                if (newStatus === 'Expédiée') {
                    order.shippedDate = formattedDate;
                    order.escrow_status = 'expédiée';
                    order.escrow_shipped_at = new Date().toISOString();
                } else if (newStatus === 'Livrée') {
                    order.deliveredDate = formattedDate;
                    order.escrow_status = 'fonds_libérés';
                    order.escrow_confirmed_at = new Date().toISOString();
                    order.escrow_released_at  = new Date().toISOString();
                }
                
                safeStorage.set('arkyl_orders', orders);
                orderHistory = orders;
                
                // 🔔 ENVOYER DES NOTIFICATIONS À TOUS LES CONCERNÉS
                sendStatusChangeNotifications(order, oldStatus, newStatus);
                
                const emoji = newStatus === 'Expédiée' ? '🚚' : '✅';
                const message = newStatus === 'Expédiée' 
                    ? `${emoji} Commande #${orderId} expédiée !` 
                    : `${emoji} Commande #${orderId} livrée avec succès !`;
                
                showToast(message);
                
                // Change filter to show the new status section
                setTimeout(() => {
                    filterAdminOrders(newStatus);
                }, 300);
            }
        }

        // ===== TIERS DE CONFIANCE — ACHETEUR =====
        async function confirmReception(orderId) {
            const btn = event?.target?.closest('.confirm-reception-btn');
            if (btn) { btn.disabled = true; btn.textContent = '⏳ Confirmation en cours...'; }

            try {
                const resp = await fetch(ORDERS_API, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'confirm_reception', order_id: orderId })
                });
                const data = await resp.json();
                if (data.success) {
                    showToast('✅ Réception confirmée ! Fonds en cours de libération...');
                    addNotification('Œuvre reçue', 'Merci d\'avoir confirmé la réception. Les fonds sont transférés à l\'artiste.');
                    setTimeout(async () => {
                        showToast('💰 Fonds libérés — l\'artiste a été payé !');
                        await renderOrders();
                    }, 2000);
                }
            } catch(e) {
                // Fallback local
                const orders = safeStorage.get('arkyl_orders', []);
                const order  = orders.find(o => o.id == orderId || o.server_id == orderId);
                if (order) {
                    order.escrow_status = 'fonds_libérés';
                    order.status = 'Livrée';
                    safeStorage.set('arkyl_orders', orders);
                    orderHistory = orders;
                }
                showToast('✅ Réception confirmée (hors ligne)');
                await renderOrders();
            }
        }

        // ===== TIERS DE CONFIANCE — ADMIN : marquer expédiée avec preuve =====
        function markAsShippedWithProof(orderId) {
            const tracking = document.getElementById(`tracking-${orderId}`)?.value?.trim();
            const proofInput = document.getElementById(`proof-${orderId}`);
            const proofFile  = proofInput?.files?.[0];

            if (!tracking && !proofFile) {
                showToast('⚠️ Ajoutez au moins un numéro de suivi ou une photo de reçu');
                return;
            }

            const orders = safeStorage.get('arkyl_orders', []);
            const order  = orders.find(o => o.id == orderId);
            if (!order) return;

            order.escrow_status    = 'expédiée';
            order.escrow_shipped_at = new Date().toISOString();
            order.status = 'Expédiée';
            if (tracking) order.tracking_number = tracking;

            // Si photo uploadée, lire en base64 (simulation locale)
            if (proofFile) {
                const reader = new FileReader();
                reader.onload = (e) => {
                    order.shipping_proof_url = e.target.result;
                    safeStorage.set('arkyl_orders', orders);
                    orderHistory = orders;
                    renderAdminOrders();
                    showToast('🚚 Commande marquée expédiée avec preuve !');
                    addNotification('Preuve d\'expédition', `Commande ${order.order_number || '#'+orderId} : preuve d'expédition enregistrée`);
                };
                reader.readAsDataURL(proofFile);
            } else {
                safeStorage.set('arkyl_orders', orders);
                orderHistory = orders;
                renderAdminOrders();
                showToast('🚚 Commande marquée expédiée !');
            }

            // Auto-libération après 5 jours (simulé ici via flag)
            order.escrow_auto_release_date = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
            safeStorage.set('arkyl_orders', orders);

            // Envoyer notification à l'acheteur
            sendStatusChangeNotifications(order, 'En préparation', 'Expédiée');
        }



        // ===== VUE ARTISTE : ses ventes + mise à jour statut =====
        async function renderArtistOrders() {
            const container = document.getElementById('artistOrdersContainer');
            if (!container) return;

            // ✅ FIX mismatch artist_id :
            // currentUser.id = Google Sub (ex: "115827349...") ≠ art.artist_id BDD (ex: "3")
            // On utilise artist_name comme filtre principal, + le DB artist_id récupéré
            // depuis les produits déjà chargés comme filtre secondaire.
            const artistName = currentUser?.artistName || '';
            if (!artistName) return;

            // Chercher le DB artist_id depuis les produits déjà en cache
            let dbArtistId = '';
            const myProduct = getProducts().find(p =>
                ((p.artist_name || p.artist) === artistName) && p.artist_id
            );
            if (myProduct) dbArtistId = String(myProduct.artist_id);

            container.innerHTML = '<div style="text-align:center;padding:40px;opacity:0.6;">⏳ Chargement de vos ventes...</div>';

            let orders = [];
            try {
                const params = new URLSearchParams({ action: 'list', artist_name: artistName, t: Date.now() });
                if (dbArtistId) params.set('artist_id', dbArtistId);
                const resp = await fetch(`${ORDERS_API}?${params.toString()}`);
                const data = await resp.json();
                if (data.success) orders = data.orders;
            } catch(e) {}

            if (orders.length === 0) {
                container.innerHTML = `
                    <div style="text-align:center;padding:60px;opacity:0.7;">
                        <div style="font-size:60px;margin-bottom:16px;">🎨</div>
                        <div style="font-size:18px;font-weight:600;">Aucune vente pour le moment</div>
                        <div style="font-size:14px;opacity:0.6;margin-top:8px;">Vos ventes apparaîtront ici dès qu'une commande inclut vos œuvres.</div>
                    </div>`;
                return;
            }

            const totalRevenue = orders.reduce((s, o) => {
                const myItems = (o.items||[]).filter(i =>
                    (dbArtistId && String(i.artist_id) === dbArtistId) ||
                    (i.artist_name || i.artist) === artistName
                );
                return s + myItems.reduce((ss, i) => ss + (parseFloat(i.price)||0) * (i.quantity||1), 0);
            }, 0);

            container.innerHTML = `
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:16px;margin-bottom:28px;">
                    <div class="orders-stat-card"><div class="orders-stat-icon">🛒</div><div class="orders-stat-value">${orders.length}</div><div class="orders-stat-label">Ventes</div></div>
                    <div class="orders-stat-card"><div class="orders-stat-icon">💰</div><div class="orders-stat-value">${formatPrice(totalRevenue)}</div><div class="orders-stat-label">Revenus</div></div>
                </div>
                ${orders.map(order => renderArtistOrderCard(order, dbArtistId)).join('')}
            `;
        }

        // ==================== LIVRAISON DANS LES COMMANDES ====================
        // Mode choisi au panier → ce que voient le client, l'artiste et l'admin :
        //   📮 La Poste / 🚌 Transport : l'artiste envoie la photo du reçu de dépôt (obligatoire)
        //   🛵 Yango : l'artiste indique « remis au livreur » ; le client paie la course à l'arrivée
        //   🤝 Main propre : le client propose lieu + heure, l'artiste accepte ou refuse ;
        //      accepté → l'artiste reçoit un code à 6 chiffres, que le client tape à la remise.
        function _livModeDeCommande(order) {
            const m = String(order.shipping_mode || order.shippingMode || '').toLowerCase();
            if (LIV_MODES[m]) return m;
            const n = String(order.shipping_name || order.shippingName || '').toLowerCase();
            if (n.includes('main')) return 'mainpropre';
            if (n.includes('transport')) return 'transport';
            if (n.includes('yango')) return 'yango';
            return 'poste';
        }
        function _livDetails(order) {
            const d = order.shipping_details;
            if (d && typeof d === 'object') return d;
            try { return d ? JSON.parse(d) : {}; } catch (e) { return {}; }
        }
        function _livLienCarte(gps) {
            return /^-?\d{1,2}(\.\d+)?,-?\d{1,3}(\.\d+)?$/.test(String(gps || '')) ? 'https://maps.google.com/?q=' + encodeURIComponent(gps) : '';
        }
        function _livHeure(iso) {
            const d = new Date(iso);
            return isNaN(d) ? '' : d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        }

        /** Photo du reçu de dépôt (image ou PDF enregistré avec la commande). */
        function _livRecuHtml(order) {
            const url = order.shipping_proof_url;
            if (!url) return '';
            const sur = safeUrl(url);
            if (/^data:application\/pdf/i.test(sur)) {
                return `<a class="liv-recu-pdf" href="${escapeHtml(sur)}" download="recu-${escapeHtml(order.order_number || 'depot')}.pdf">📄 Télécharger le reçu de dépôt (PDF)</a>`;
            }
            return `<button type="button" class="liv-recu" onclick="_livVoirRecu(this)" aria-label="Agrandir le reçu de dépôt">
                        <img src="${escapeHtml(sur)}" alt="Reçu de dépôt du colis" loading="lazy">
                        <span>🧾 Reçu de dépôt — toucher pour agrandir</span>
                    </button>`;
        }
        function _livVoirRecu(btn) {
            const src = btn.querySelector('img')?.src;
            if (!src) return;
            const fond = document.createElement('div');
            fond.className = 'liv-fond liv-recu-plein';
            fond.innerHTML = `<img src="${escapeHtml(src)}" alt="Reçu de dépôt du colis"><button class="liv-fermer" aria-label="Fermer">×</button>`;
            fond.onclick = () => fond.remove();
            document.body.appendChild(fond);
        }

        /** Résumé du mode de livraison (client, artiste, admin). */
        function _livResumeCommande(order, role) {
            const mode = _livModeDeCommande(order);
            const d = _livDetails(order);
            const c = d.client || {};
            const m = LIV_MODES[mode];
            const lignes = [];
            if (mode === 'transport') {
                lignes.push('Compagnie : <strong>' + escapeHtml(d.compagnie || order.carrier || '—') + '</strong>');
                lignes.push('Retrait du colis : <strong>' + escapeHtml(d.gare || '—') + '</strong>');
            } else if (mode === 'poste' && d.poids_g) {
                lignes.push('Colis de ' + (d.poids_g / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' kg');
            } else if (mode === 'yango') {
                lignes.push(role === 'client' ? 'Vous payez la course au livreur Yango à l\'arrivée.' : 'Le client paie la course au livreur à l\'arrivée.');
                const lien = _livLienCarte(d.gps);
                if (lien) lignes.push(`<a href="${lien}" target="_blank" rel="noopener">📍 Position du client sur la carte</a>`);
            }
            if (role !== 'client' && (c.nom || c.tel)) {
                const tel = String(c.tel || '').replace(/[^\d+]/g, '');
                lignes.push('Client : <strong>' + escapeHtml(c.nom || '') + '</strong>'
                    + (c.tel ? ` · <a href="tel:${escapeHtml(tel)}">📞 ${escapeHtml(c.tel)}</a>` : ''));
                const adr = [c.quartier, c.ville, c.pays].filter(Boolean).join(', ');
                if (adr) lignes.push('📍 ' + escapeHtml(adr) + (c.detail ? ' — ' + escapeHtml(c.detail) : ''));
            }
            return `
                <div class="liv-cmd-mode">
                    <div class="liv-cmd-titre">${m.icone} ${m.nom}</div>
                    ${lignes.map(l => `<div class="liv-cmd-ligne">${l}</div>`).join('')}
                </div>`;
        }

        /** Mini-discussion « main propre » : propositions du client, réponses de l'artiste. */
        function _livRdvHtml(order, role) {
            if (_livModeDeCommande(order) !== 'mainpropre') return '';
            const oid = order.server_id || order.id;
            const es = order.escrow_status || 'payée_en_attente';
            const rdvs = Array.isArray(order.rendez_vous) ? order.rendez_vous : [];
            const dernier = rdvs[rdvs.length - 1];
            const bulles = rdvs.map(r => {
                const lien = _livLienCarte(r.gps);
                const proposition = `
                    <div class="liv-bulle client">
                        <div class="liv-bulle-qui">${role === 'client' ? 'Vous' : 'Le client'} · ${escapeHtml(_livHeure(r.created_at))}</div>
                        📍 <strong>${escapeHtml(r.lieu)}</strong><br>🗓️ ${escapeHtml(_livDateLisible(r.rdv_at))}
                        ${lien ? `<br><a href="${lien}" target="_blank" rel="noopener">Voir sur la carte</a>` : ''}
                    </div>`;
                const etiquette = { 'accepté': '✅ Rendez-vous accepté', 'refusé': '❌ Pas possible', 'remplacé': '↩️ Remplacé par une nouvelle proposition' }[r.statut];
                const reponse = etiquette ? `
                    <div class="liv-bulle artiste ${r.statut === 'refusé' ? 'non' : r.statut === 'accepté' ? 'oui' : ''}">
                        <div class="liv-bulle-qui">${r.statut === 'remplacé' ? '' : (role === 'artist' ? 'Vous' : 'L\'artiste') + ' · ' + escapeHtml(_livHeure(r.answered_at))}</div>
                        ${etiquette}${r.message ? '<br>« ' + escapeHtml(r.message) + ' »' : ''}
                    </div>` : (r.statut === 'proposé' ? `<div class="liv-bulle-attente">⏳ En attente de la réponse de ${role === 'artist' ? 'votre part' : 'l\'artiste'}</div>` : '');
                return proposition + reponse;
            }).join('') || '<div class="liv-bulle-attente">Aucun rendez-vous proposé pour l\'instant.</div>';

            let actions = '';
            const ouvert = ['payée_en_attente', 'expédiée'].includes(es);
            if (role === 'artist' && es === 'payée_en_attente' && dernier && dernier.statut === 'proposé') {
                actions = `
                    <input id="rdv-msg-${oid}" class="liv-input" maxlength="300" placeholder="Message au client (facultatif) : ex. « Je serai en chemise bleue »">
                    <div class="liv-rdv-boutons">
                        <button class="liv-btn oui" onclick="repondreRdv('${oid}', ${parseInt(dernier.id, 10)}, true)">✅ Accepter</button>
                        <button class="liv-btn non" onclick="repondreRdv('${oid}', ${parseInt(dernier.id, 10)}, false)">❌ Pas possible</button>
                    </div>
                    <p class="liv-petit">En acceptant, vous recevez un code à 6 chiffres. Donnez-le au client seulement quand il a l'œuvre en main.</p>`;
            } else if (role === 'client' && ouvert) {
                const attente = dernier && dernier.statut === 'proposé';
                const accepte = es === 'expédiée';
                actions = `
                    <details class="liv-rdv-nouveau" ${(!dernier || dernier.statut === 'refusé') ? 'open' : ''}>
                        <summary>${accepte ? '📅 Changer de rendez-vous' : attente ? '✏️ Modifier ma proposition' : '📅 Proposer un autre rendez-vous'}</summary>
                        <input id="rdv-lieu-${oid}" class="liv-input" maxlength="200" placeholder="Lieu (lieu public de préférence)" value="${escapeHtml(dernier?.lieu || '')}">
                        <input id="rdv-date-${oid}" class="liv-input" type="datetime-local" min="${_livMinDate()}">
                        <button type="button" class="liv-gps-btn" onclick="_rdvPosition('${oid}', this)">📍 Ajouter ma position (facultatif)</button>
                        ${accepte ? '<p class="liv-petit">⚠️ Le rendez-vous accepté et son code seront annulés : l\'artiste devra accepter la nouvelle proposition.</p>' : ''}
                        <button class="liv-btn oui" onclick="proposerRdv('${oid}')">📨 Envoyer la proposition</button>
                    </details>`;
            }
            return `
                <div class="liv-rdv">
                    <div class="liv-cmd-titre">🤝 Rendez-vous de remise</div>
                    <div class="liv-fil">${bulles}</div>
                    ${actions}
                </div>`;
        }

        /** Code de remise : l'artiste le voit, le client le tape. */
        function _livCodeHtml(order, role) {
            if (_livModeDeCommande(order) !== 'mainpropre' || (order.escrow_status || '') !== 'expédiée') return '';
            const oid = order.server_id || order.id;
            const rdv = (order.rendez_vous || []).filter(r => r.statut === 'accepté').pop();
            if (role === 'artist') {
                const code = String(order.handover_code || '');
                return `
                    <div class="liv-code-artiste">
                        <div class="liv-cmd-titre">🔑 Code de remise</div>
                        <div class="liv-code">${code ? escapeHtml(code.slice(0, 3) + ' ' + code.slice(3)) : '—'}</div>
                        <p class="liv-petit">${rdv ? 'Rendez-vous : ' + escapeHtml(rdv.lieu) + ', ' + escapeHtml(_livDateLisible(rdv.rdv_at)) + '. ' : ''}Donnez ce code au client <strong>au moment où il a l'œuvre en main</strong>. Il le tape dans son application pour confirmer la réception.</p>
                    </div>`;
            }
            if (role === 'client') {
                return `
                    <div class="liv-code-client">
                        <div class="liv-cmd-titre">🔑 Confirmer la remise</div>
                        <p class="liv-petit">${rdv ? 'Rendez-vous : <strong>' + escapeHtml(rdv.lieu) + '</strong>, ' + escapeHtml(_livDateLisible(rdv.rdv_at)) + '. ' : ''}Quand vous avez l'œuvre en main, tapez le code à 6 chiffres que l'artiste vous donne.</p>
                        <input id="code-remise-${oid}" class="liv-input liv-code-saisie" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="••• •••">
                        <button class="liv-btn oui" onclick="confirmerRemiseCode('${oid}')">✅ J'ai reçu l'œuvre</button>
                    </div>`;
            }
            return '';
        }

        // ── Actions ─────────────────────────────────────────────────────
        if (typeof window._rdvGps === 'undefined') window._rdvGps = {};
        function _rdvPosition(oid, btn) {
            if (!navigator.geolocation) { showToast('📍 Position indisponible sur cet appareil'); return; }
            navigator.geolocation.getCurrentPosition(pos => {
                window._rdvGps[oid] = pos.coords.latitude.toFixed(5) + ',' + pos.coords.longitude.toFixed(5);
                if (btn) btn.textContent = '📍 Position ajoutée ✓';
            }, () => showToast('📍 Position refusée ou introuvable (facultatif)'), { enableHighAccuracy: true, timeout: 10000 });
        }

        async function _actionCommande(corps) {
            try {
                const r = await fetch(ORDERS_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
                const d = await r.json();
                if (!d.success) showToast('❌ ' + (d.error || d.message || 'Action impossible'));
                return d;
            } catch (e) {
                showToast('❌ Connexion impossible. Réessayez.');
                return { success: false };
            }
        }

        async function proposerRdv(oid) {
            const lieu = document.getElementById('rdv-lieu-' + oid)?.value.trim() || '';
            const local = document.getElementById('rdv-date-' + oid)?.value || '';
            if (lieu.length < 3) { showToast('📍 Indiquez le lieu du rendez-vous'); return; }
            if (!local) { showToast('🗓️ Indiquez le jour et l\'heure'); return; }
            const date = new Date(local);
            if (isNaN(date) || date.getTime() < Date.now() + 15 * 60000) { showToast('🗓️ Le rendez-vous doit être dans le futur'); return; }
            const d = await _actionCommande({ action: 'proposer_rdv', order_id: oid, lieu, date: date.toISOString(), gps: window._rdvGps[oid] || '' });
            if (d.success) {
                showToast('📨 Proposition envoyée à l\'artiste');
                await renderOrders();
            }
        }

        async function repondreRdv(oid, rdvId, accepter) {
            const message = document.getElementById('rdv-msg-' + oid)?.value.trim() || '';
            if (!accepter && !confirm('Refuser ce rendez-vous ? Le client pourra en proposer un autre.')) return;
            const d = await _actionCommande({ action: 'repondre_rdv', order_id: oid, rdv_id: rdvId, accepter, message });
            if (d.success) {
                showToast(accepter ? '✅ Rendez-vous accepté — votre code de remise est affiché' : '📨 Réponse envoyée au client');
                await renderArtistOrders();
            }
        }

        async function confirmerRemiseCode(oid) {
            const champ = document.getElementById('code-remise-' + oid);
            const code = (champ?.value || '').replace(/\D/g, '');
            if (code.length !== 6) { showToast('🔑 Le code contient 6 chiffres'); champ?.focus(); return; }
            const d = await _actionCommande({ action: 'confirm_reception', order_id: oid, code });
            if (d.success) {
                showToast('🎉 Remise confirmée ! L\'artiste va recevoir son paiement.');
                const ordre = orderHistory.find(o => String(o.server_id || o.id) === String(oid));
                if (ordre) marquerOeuvresVendues(ordre.items || []);
                await renderOrders();
            } else if (champ) {
                champ.value = '';
                champ.focus();
            }
        }

        function renderArtistOrderCard(order, artistId) {
            const orderId = order.id || order.server_id;
            const es = order.escrow_status || 'payée_en_attente';

            const myItems = (order.items||[]).filter(i =>
                !i.artist_id ||
                String(i.artist_id) === String(artistId) ||
                (i.artist_name||i.artist) === currentUser?.artistName
            );
            const myRevenue = myItems.reduce((s,i) => s + (parseFloat(i.price)||0)*(i.quantity||1), 0);

            // ── Étapes visuelles ──────────────────────────────────────────
            const esNorm = es;
            const envoi = _livEtapeEnvoi(order);
            const escrowSteps = [
                { key: 'payée_en_attente', icon: '💳', label: 'Payée'        },
                { key: 'expédiée',         icon: envoi[0], label: envoi[1]   },
                { key: 'livrée_confirmée', icon: '📬', label: 'Reçue'        },
                { key: 'fonds_libérés',    icon: '✅', label: 'Fonds versés' },
            ];
            const escrowOrder = escrowSteps.map(s => s.key);
            const stepIdx = escrowOrder.indexOf(esNorm);

            const stepsHTML = escrowSteps.map((s, i) => `
                ${i > 0 ? `<div style="flex:1;height:2px;background:${i <= stepIdx ? 'var(--terre-cuite)' : 'rgba(255,255,255,0.15)'};margin-top:18px;"></div>` : ''}
                <div style="display:flex;flex-direction:column;align-items:center;gap:4px;min-width:60px;">
                    <div style="width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:16px;
                        background:${i < stepIdx ? 'rgba(76,175,80,0.3)' : i === stepIdx ? 'rgba(var(--terre-cuite-rgb, 196,106,75),0.4)' : 'rgba(255,255,255,0.08)'};
                        border:2px solid ${i < stepIdx ? '#4caf50' : i === stepIdx ? 'var(--terre-cuite)' : 'rgba(255,255,255,0.2)'};
                        transition:all 0.3s;">
                        ${i < stepIdx ? '✓' : s.icon}
                    </div>
                    <div style="font-size:10px;opacity:${i <= stepIdx ? '1' : '0.4'};font-weight:${i === stepIdx ? '700' : '400'};text-align:center;">${escapeHtml(s.label)}</div>
                </div>
            `).join('');

            // ── Bouton d'action artiste selon l'étape courante ────────────
            let actionBtn = '';
            const myPayout = Math.round(myRevenue * 0.65);
            // En cas de problème (avant ou après l'expédition) : annuler ; l'admin rembourse le client
            const cancelBtn = (dejaExpediee) => `
                        <button onclick="ouvrirModaleRefus('${orderId}', '${(order.order_number||'').replace(/'/g,'')}', ${dejaExpediee})"
                            style="width:100%;padding:11px;border:1px solid rgba(239,68,68,0.4);border-radius:10px;font-size:13px;font-weight:600;cursor:pointer;margin-top:10px;
                            background:rgba(239,68,68,0.08);color:#f87171;transition:all 0.2s;"
                            onmouseover="this.style.background='rgba(239,68,68,0.18)'" onmouseout="this.style.background='rgba(239,68,68,0.08)'">
                            ⚠️ Un problème ? Annuler la commande
                        </button>`;

            const modeLiv = _livModeDeCommande(order);
            if (es === 'payée_en_attente' && modeLiv === 'mainpropre') {
                // Main propre : pas d'expédition, l'artiste répond au rendez-vous proposé par le client
                actionBtn = `<div style="margin-top:16px;">${_livRdvHtml(order, 'artist')}${cancelBtn(false)}</div>`;
            } else if (es === 'payée_en_attente') {
                const d = _livDetails(order);
                const consignes = {
                    poste: '📮 Déposez le colis à La Poste, puis indiquez le numéro de suivi et prenez en photo le reçu de dépôt.',
                    transport: `🚌 Déposez le colis chez <strong>${escapeHtml(d.compagnie || 'la compagnie')}</strong> à destination de <strong>${escapeHtml(d.gare || 'la gare du client')}</strong>, puis prenez en photo le reçu de dépôt.`,
                    yango: '🛵 Commandez une course Yango vers l\'adresse du client (le client paie le livreur à l\'arrivée), puis confirmez la remise au livreur.',
                }[modeLiv];
                const recuObligatoire = modeLiv === 'poste' || modeLiv === 'transport';
                actionBtn = `
                    <div style="margin-top:16px;display:flex;flex-direction:column;gap:10px;">
                        <div style="background:rgba(33,150,243,0.08);border:1px solid rgba(33,150,243,0.3);border-radius:14px;padding:16px;">
                            <div style="font-weight:700;font-size:14px;margin-bottom:8px;color:#90caf9;">${modeLiv === 'yango' ? '🛵 Remise au livreur Yango' : '📦 Dépôt du colis'}</div>
                            <p style="font-size:12.5px;line-height:1.55;opacity:0.85;margin:0 0 12px;">${consignes}</p>

                            ${modeLiv !== 'yango' ? `
                            <div style="margin-bottom:10px;">
                                <label for="art-tracking-${orderId}" style="font-size:12px;color:#fbbf24;font-weight:600;display:block;margin-bottom:5px;">
                                    ${modeLiv === 'poste' ? '📮 N° de suivi La Poste <span style="color:#ef4444;">*</span>' : '🧾 N° du reçu (facultatif)'}
                                </label>
                                <input id="art-tracking-${orderId}" type="text" maxlength="60" placeholder="${modeLiv === 'poste' ? 'Ex : CP123456CI' : 'Ex : 004512'}"
                                    style="width:100%;padding:10px 12px;background:rgba(251,191,36,0.07);border:1.5px solid rgba(251,191,36,0.4);border-radius:8px;color:white;font-size:13px;box-sizing:border-box;">
                            </div>` : ''}

                            <input id="art-note-${orderId}" type="text" maxlength="300" placeholder="${modeLiv === 'yango' ? 'Note pour le client (ex : livreur Konan, 07 00 00 00 00)' : 'Note pour le client (facultatif)'}"
                                style="width:100%;padding:10px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.15);border-radius:8px;color:white;font-size:13px;margin-bottom:10px;box-sizing:border-box;">

                            <div class="proof-upload-zone" onclick="document.getElementById('art-proof-${orderId}').click()" id="art-proof-zone-${orderId}"
                                style="margin-bottom:12px;border:1.5px dashed ${recuObligatoire ? 'rgba(251,191,36,0.6)' : 'rgba(33,150,243,0.35)'};border-radius:10px;padding:12px;text-align:center;cursor:pointer;">
                                <input type="file" id="art-proof-${orderId}" accept="image/*,.pdf" capture="environment" style="display:none"
                                    onchange="_artPreuveChoisie(this, '${orderId}')">
                                <div style="font-size:18px;margin-bottom:3px;">📸</div>
                                <div class="proof-txt" style="font-size:12px;font-weight:600;">${recuObligatoire ? 'Photo du reçu de dépôt <span style="color:#ef4444;">*</span>' : 'Photo (facultatif)'}</div>
                                <div style="font-size:11px;opacity:0.45;margin-top:2px;">Photo ou PDF</div>
                            </div>

                            <button id="art-ship-btn-${orderId}" onclick="artistMarquerExpediee('${orderId}', '${modeLiv}')"
                                style="width:100%;padding:13px;border:none;border-radius:10px;font-size:14px;font-weight:700;cursor:pointer;
                                background:linear-gradient(135deg,#2196f3,#1565c0);color:white;transition:opacity 0.2s;">
                                ${modeLiv === 'yango' ? '🛵 Œuvre remise au livreur' : '📦 Colis déposé — envoyer le reçu'}
                            </button>
                        </div>

                        <!-- Problème : annuler la commande (le client sera remboursé par l'admin) -->
                        ${cancelBtn(false)}
                    </div>`;

            } else if (es === 'expédiée') {
                // Étape 2 → en attente de confirmation client
                const trackUrl = order.tracking_number
                    ? getTrackingUrl(order.carrier, order.tracking_number) : null;
                actionBtn = _livCodeHtml(order, 'artist') + `
                    <div style="background:rgba(255,193,7,0.1);border:1px solid rgba(255,193,7,0.35);border-radius:14px;padding:18px;margin-top:16px;">
                        <div style="font-weight:700;font-size:14px;margin-bottom:8px;color:#ffe082;">⏳ En attente de confirmation du client</div>
                        <div style="font-size:13px;opacity:0.75;line-height:1.6;">
                            L'acheteur doit confirmer la réception pour que les fonds vous soient versés.<br>
                            Sans réclamation, la réception est confirmée automatiquement ${modeLiv === 'mainpropre' ? '5 jours après le rendez-vous' : '5 jours après l\'envoi'}.
                        </div>
                        ${order.shipping_proof_url ? `<div style="margin-top:12px;">${_livRecuHtml(order)}</div>` : ''}
                        ${order.tracking_number ? `
                        <div style="margin-top:12px;font-size:13px;opacity:0.8;">
                            📦 ${order.carrier ? escapeHtml(order.carrier.toUpperCase()) + ' · ' : ''}${escapeHtml(order.tracking_number)}
                            ${trackUrl ? `<a href="${trackUrl}" target="_blank" style="color:#90caf9;margin-left:8px;">Suivre →</a>` : ''}
                        </div>` : ''}
                    </div>`;

                actionBtn += cancelBtn(true);   // colis perdu, abîmé… : annulation possible jusqu'à la réception

            } else if (es === 'livrée_confirmée' || es === 'livree_confirmee') {
                actionBtn = `
                    <div style="background:rgba(212,175,55,0.1);border:1px solid rgba(212,175,55,0.4);border-radius:14px;padding:18px;margin-top:16px;text-align:center;">
                        <div style="font-size:30px;margin-bottom:8px;">📬</div>
                        <div style="font-weight:700;font-size:15px;color:#ffe082;">Réception confirmée</div>
                        <div style="font-size:13px;opacity:0.75;margin-top:6px;">L'administrateur ARKYL va vous verser environ ${formatPrice(myPayout)} (+ frais de port). Vous serez notifié(e) dès le virement.</div>
                    </div>`;
            } else if (es === 'fonds_libérés') {
                actionBtn = `
                    <div style="background:rgba(76,175,80,0.12);border:1px solid rgba(76,175,80,0.35);border-radius:14px;padding:18px;margin-top:16px;text-align:center;">
                        <div style="font-size:32px;margin-bottom:8px;">🎉</div>
                        <div style="font-weight:700;font-size:15px;color:#a5d6a7;">Transaction complète !</div>
                        <div style="font-size:13px;opacity:0.7;margin-top:6px;">Vos fonds vous ont été versés. Merci pour cette belle vente !</div>
                    </div>`;
            } else if (es === 'refusée' || es === 'annulée_a_rembourser' || es === 'remboursée') {
                actionBtn = `
                    <div style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.3);border-radius:14px;padding:18px;margin-top:16px;text-align:center;">
                        <div style="font-size:30px;margin-bottom:8px;">❌</div>
                        <div style="font-weight:700;font-size:15px;color:#f87171;">Commande annulée</div>
                        ${order.cancel_reason ? `<div style="font-size:13px;opacity:0.75;margin-top:6px;">Motif : ${escapeHtml(order.cancel_reason)}</div>` : ''}
                        <div style="font-size:13px;opacity:0.6;margin-top:6px;">${es === 'remboursée' ? 'Le client a été remboursé.' : 'L\'administrateur rembourse le client.'}</div>
                    </div>`;
            } else if (es === 'litige') {
                actionBtn = `
                    <div style="background:rgba(255,152,0,0.1);border:1px solid rgba(255,152,0,0.35);border-radius:14px;padding:18px;margin-top:16px;">
                        <div style="font-weight:700;font-size:14px;color:#ffb74d;">⚠️ Commande en litige</div>
                        <div style="font-size:13px;opacity:0.75;margin-top:6px;">L'administrateur examine la commande ; les fonds restent bloqués jusqu'à sa décision. Contactez ARKYL pour plus d'informations.</div>
                    </div>` + cancelBtn(true);
            }

            // ── Livraison : mode, coordonnées du client, compagnie / gare / position ──
            const rawAddr = order.shipping_address || order.shippingAddress || '';
            const addressBlock = (order.shipping_details || rawAddr) ? `
                <div style="background:rgba(212,175,55,0.1);border:1.5px solid rgba(212,175,55,0.4);border-radius:12px;padding:4px 6px;margin-bottom:14px;">
                    ${_livResumeCommande(order, 'artist')}
                    ${!order.shipping_details && rawAddr ? `<div class="liv-cmd-ligne" style="padding:0 10px 10px;">📍 ${escapeHtml(rawAddr)}</div>` : ''}
                </div>` : `
                <div style="background:rgba(239,68,68,0.07);border:1px solid rgba(239,68,68,0.25);border-radius:12px;padding:12px 16px;margin-bottom:14px;">
                    <div style="font-size:13px;color:#f87171;">⚠️ Coordonnées du client non renseignées — contactez l'admin</div>
                </div>`;

            // ── Badge "Nouvelle" si commande < 24h ────────────────────
            const isNew = order.created_at && (Date.now() - new Date(order.created_at).getTime()) < 86400000;
            const newBadge = isNew ? `<span style="background:linear-gradient(135deg,#c46a4b,#8b3a20);color:white;font-size:10px;font-weight:800;padding:3px 8px;border-radius:20px;letter-spacing:0.5px;margin-left:8px;animation:pulse 2s infinite;">NOUVELLE</span>` : '';
            const cardBorder = isNew ? 'border:1.5px solid rgba(196,106,75,0.6);box-shadow:0 0 18px rgba(196,106,75,0.18);' : '';

            return `
                <div class="admin-order-card" style="margin-bottom:20px;${cardBorder}">

                    <!-- En-tête commande -->
                    <div style="display:flex;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap;gap:12px;">
                        <div>
                            <div style="font-size:16px;font-weight:700;color:var(--ocre);">📦 ${escapeHtml(order.order_number) || '#' + orderId}${newBadge}</div>
                            <div style="font-size:13px;opacity:0.7;margin-top:3px;">👤 ${escapeHtml(order.user_name) || 'Acheteur'}</div>
                            <div style="font-size:12px;opacity:0.5;">📅 ${order.created_at ? new Date(order.created_at).toLocaleDateString('fr-FR') : ''}</div>
                        </div>
                        <div style="text-align:right;">
                            <div style="font-size:20px;font-weight:800;color:var(--ocre);">${formatPrice(myRevenue)}</div>
                        </div>
                    </div>

                    <!-- Adresse de livraison -->
                    ${addressBlock}

                    <!-- Progression escrow -->
                    <div style="display:flex;align-items:flex-start;gap:0;margin-bottom:20px;padding:16px;background:rgba(0,0,0,0.2);border-radius:12px;">
                        ${stepsHTML}
                    </div>

                    <!-- Mes œuvres dans cette commande -->
                    <div style="background:rgba(0,0,0,0.2);border-radius:10px;padding:12px;margin-bottom:4px;">
                        ${myItems.map(item => `
                            <div style="display:flex;gap:10px;align-items:center;padding:6px 0;">
                                ${item.image_url||item.image
                                    ? `<img src="${escapeHtml(item.image_url)||escapeHtml(item.image)}" style="width:44px;height:44px;border-radius:6px;object-fit:cover;">`
                                    : '<div style="width:44px;height:44px;border-radius:6px;background:rgba(255,255,255,0.1);display:flex;align-items:center;justify-content:center;">🎨</div>'}
                                <div style="flex:1;font-size:13px;font-weight:600;">${escapeHtml(item.title)}</div>
                                <div style="font-weight:700;color:var(--ocre);font-size:13px;">${formatPrice((item.price||0)*(item.quantity||1))}</div>
                            </div>`).join('')}
                    </div>

                    <!-- Bouton d'action artiste -->
                    ${actionBtn}
                </div>
            `;
        }

        // artistUpdateOrderStatus — remplacé par artistMarquerExpediee

        // ── Modale de refus de commande (artiste) ───────────────────────
        function ouvrirModaleRefus(orderId, orderNumber, dejaExpediee) {
            let modal = document.getElementById('modaleRefusCommande');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'modaleRefusCommande';
                modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.8);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
                modal.onclick = e => { if (e.target === modal) modal.remove(); };
                document.body.appendChild(modal);
            }
            modal.innerHTML = `
                <div style="background:#1a1a2e;border:1px solid rgba(239,68,68,0.35);border-radius:20px;padding:28px;max-width:440px;width:100%;color:white;font-family:'Inter',sans-serif;">
                    <div style="text-align:center;margin-bottom:18px;">
                        <div style="font-size:40px;margin-bottom:8px;">⚠️</div>
                        <h3 style="margin:0 0 6px;font-size:18px;font-weight:700;color:#f87171;">Annuler la commande</h3>
                        <p style="margin:0;opacity:0.65;font-size:13px;">Commande <strong style="color:white;">${orderNumber}</strong></p>
                    </div>

                    <div style="margin-bottom:16px;">
                        <label style="font-size:12px;opacity:0.7;display:block;margin-bottom:6px;">Motif de l'annulation <span style="color:#f87171;">*</span></label>
                        <select id="refus-motif" style="width:100%;padding:11px 14px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.15);border-radius:10px;color:white;font-size:14px;margin-bottom:10px;">
                            <option value="">-- Choisir un motif --</option>
                            <option value="Œuvre endommagée ou indisponible">Œuvre endommagée ou indisponible</option>
                            <option value="Erreur de prix ou de description">Erreur de prix ou de description</option>
                            <option value="Rupture de stock">Rupture de stock</option>
                            <option value="Délai de livraison impossible">Délai de livraison impossible</option>
                            <option value="Colis perdu ou abîmé pendant le transport">Colis perdu ou abîmé pendant le transport</option>
                            <option value="Autre">Autre (préciser ci-dessous)</option>
                        </select>
                        <input id="refus-detail" type="text" placeholder="Détail supplémentaire (optionnel)"
                            style="width:100%;padding:11px 14px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.15);border-radius:10px;color:white;font-size:13px;box-sizing:border-box;">
                    </div>

                    <label style="display:flex;gap:10px;align-items:flex-start;font-size:13px;margin:0 0 14px;cursor:pointer;">
                        <input type="checkbox" id="refus-remettre" ${dejaExpediee ? '' : 'checked'} style="margin-top:3px;">
                        <span>Remettre l'œuvre en vente sur la galerie
                            <span style="display:block;font-size:11px;opacity:0.55;">${dejaExpediee ? 'Le colis est parti : cochez seulement si l\'œuvre vous est revenue intacte.' : 'L\'œuvre n\'a pas été expédiée : elle peut redevenir disponible.'}</span>
                        </span>
                    </label>

                    <p style="font-size:12px;color:#fbbf24;background:rgba(251,191,36,0.1);border-radius:8px;padding:10px 12px;margin:0 0 18px;">
                        📣 Le client et l'administrateur seront notifiés immédiatement. Le remboursement sera déclenché par l'admin.
                    </p>

                    <div style="display:flex;gap:10px;">
                        <button onclick="document.getElementById('modaleRefusCommande').remove()"
                            style="flex:1;padding:12px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.15);border-radius:10px;color:white;font-size:14px;cursor:pointer;">
                            Annuler
                        </button>
                        <button onclick="artistRefuserCommande('${orderId}')"
                            style="flex:2;padding:12px;background:linear-gradient(135deg,#dc2626,#991b1b);border:none;border-radius:10px;color:white;font-size:14px;font-weight:700;cursor:pointer;">
                            ✕ Confirmer l'annulation
                        </button>
                    </div>
                </div>
            `;
            modal.style.display = 'flex';
        }

        async function artistRefuserCommande(orderId) {
            const motif  = document.getElementById('refus-motif')?.value?.trim();
            const detail = document.getElementById('refus-detail')?.value?.trim();
            const remettre = !!document.getElementById('refus-remettre')?.checked;

            if (!motif) { showToast('⚠️ Veuillez choisir le motif de l\'annulation'); return; }

            const raison = detail ? `${motif} — ${detail}` : motif;
            document.getElementById('modaleRefusCommande')?.remove();

            try {
                const resp = await fetch(ORDERS_API, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'annuler_commande', order_id: orderId, raison, remettre_en_vente: remettre })
                });
                const data = await resp.json().catch(() => null);
                if (data && data.success) {
                    showToast('✅ Commande annulée. Le client est prévenu et l\'administrateur va le rembourser.');
                    await renderArtistOrders();
                } else {
                    showToast('❌ ' + ((data && (data.error || data.message)) || 'Erreur du serveur'));
                }
            } catch(e) {
                showToast('❌ Erreur réseau : commande non annulée');
            }
        }

        function _artPreuveChoisie(input, orderId) {
            const zone = document.querySelector('#art-proof-zone-' + orderId + ' .proof-txt');
            const f = input.files && input.files[0];
            if (zone && f) zone.innerHTML = '✅ ' + escapeHtml(f.name) + '<br><span style="font-size:11px;opacity:0.5;">Toucher pour changer</span>';
        }

        async function artistMarquerExpediee(orderId, mode = 'poste') {
            if (mode === true) mode = 'poste';
            if (!mode || mode === false) mode = 'poste';
            const note     = document.getElementById(`art-note-${orderId}`)?.value?.trim() || '';
            const trackEl  = document.getElementById(`art-tracking-${orderId}`);
            const tracking = trackEl?.value?.trim() || '';
            const proofFile = document.getElementById(`art-proof-${orderId}`)?.files?.[0] || null;

            // Règles de chaque mode : La Poste = n° de suivi + photo du reçu ; transport = photo du reçu
            if (mode === 'poste' && !tracking) {
                showToast('⚠️ Le numéro de suivi La Poste est obligatoire');
                if (trackEl) { trackEl.focus(); trackEl.style.borderColor = 'rgba(239,68,68,0.8)'; }
                return;
            }
            if ((mode === 'poste' || mode === 'transport') && !proofFile) {
                showToast('📸 Ajoutez la photo du reçu de dépôt du colis');
                const zone = document.getElementById(`art-proof-zone-${orderId}`);
                if (zone) { zone.style.borderColor = 'rgba(239,68,68,0.8)'; zone.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
                return;
            }

            const btn = document.getElementById(`art-ship-btn-${orderId}`);
            const texteBtn = btn ? btn.innerHTML : '';
            if (btn) { btn.disabled = true; btn.innerHTML = '⏳ Envoi en cours...'; }
            const rendre = () => { if (btn) { btn.disabled = false; btn.innerHTML = texteBtn; } };

            let proofUrl = null;
            if (proofFile) {
                try {
                    proofUrl = await ArkylImages.toDataURL(proofFile, 'proof'); // réduite avant l'envoi
                } catch (err) {
                    showToast('⚠️ Photo non lisible : ' + err.message);
                    rendre();
                    return;
                }
            }

            try {
                const resp = await fetch(ORDERS_API, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'update_shipping',
                        order_id: orderId,
                        tracking_number: tracking || null,
                        note: note,
                        shipping_proof_url: proofUrl,
                    })
                });
                const data = await resp.json();
                if (!data.success) {
                    showToast('❌ ' + (data.error || 'Envoi impossible'));
                    rendre();
                    return;
                }
                showToast(mode === 'yango' ? '🛵 Remise au livreur confirmée — le client est prévenu.' : '📦 Dépôt confirmé — le client a reçu le reçu.');
            } catch (e) {
                showToast('❌ Erreur réseau lors de l\'envoi');
                rendre();
                return;
            }

            await renderArtistOrders();
        }

        // ===== BADGES HAMBURGER — commandes en cours =====
        function updateHamburgerOrderBadges() {
            const orders = safeStorage.get('arkyl_orders', []);
            const shippingBadge = document.getElementById('hamburgerShippingBadge');
            const confirmBtn    = document.getElementById('hamburgerConfirmBtn');
            const hasShipped    = orders.some(o => o.escrow_status === 'expédiée');
            if (shippingBadge)  shippingBadge.style.display = hasShipped ? 'inline-block' : 'none';
            if (confirmBtn) {
                confirmBtn.style.display = hasShipped ? 'flex' : 'none';
                // Recalculer les positions après changement de visibilité
                setTimeout(() => _clearHamburgerInlineStyles(), 10);
            }
        }

        function toggleNotifications() {
            const panel = document.getElementById('notificationsPanel');
            panel.classList.toggle('show');
            renderNotifications();
            if (panel.classList.contains('show') && window.ArkylMessages) window.ArkylMessages.refresh();
        }

        // Fermer les notifications en cliquant ailleurs
        document.addEventListener('click', function(e) {
            const panel = document.getElementById('notificationsPanel');
            const btn = document.querySelector('[onclick="toggleNotifications()"]');
            if (panel && panel.classList.contains('show') && !panel.contains(e.target) && btn && !btn.contains(e.target)) {
                panel.classList.remove('show');
            }
        });

        function renderNotifications() {
            const container = document.getElementById('notificationsList');
            if (!container) return;
            const M = window.ArkylMessages;
            const serverHtml = M ? M.renderBellSections() : '';
            if (notifications.length === 0 && !serverHtml) {
                container.innerHTML = '<p style="text-align:center;opacity:0.7;">Aucune notification</p>';
                return;
            }

            const localHtml = notifications.map(notif => {
                // Ajouter une mini-image si disponible
                const miniImage = notif.packageImage ? `
                    <div style="width: 50px; height: 50px; border-radius: 8px; overflow: hidden; margin-right: 12px; flex-shrink: 0;">
                        <img loading="lazy" src="${escapeHtml(notif.packageImage)}" 
                             alt="Colis" 
                             style="width: 100%; height: 100%; object-fit: cover;"
                             onerror="this.parentElement.style.display='none'">
                    </div>
                ` : '';
                
                return `
                <div class="notif-item ${notif.unread ? 'unread' : ''}" 
                     ${notif.type ? `data-type="${escapeHtml(String(notif.type))}"` : ''} 
                     onclick="openNotificationDetail(${Number(notif.id)})"
                     style="display: flex; align-items: center;">
                    ${miniImage}
                    <div style="flex: 1; min-width: 0;">
                        <div class="notif-title">${escapeHtml(notif.title)}</div>
                        <div class="notif-text" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(notif.text)}</div>
                        <div class="notif-time">${escapeHtml(String(notif.time || ''))}</div>
                    </div>
                </div>
            `;
            }).join('');

            // Chaque groupe indique clairement d'où viennent les messages
            container.innerHTML = serverHtml + (localHtml
                ? '<div class="notif-source"><span class="notif-source-chip notif-source-device">📱 Sur cet appareil</span>'
                  + '<span class="notif-source-hint">Vos actions sur ARKYL (favoris, panier…)</span></div>' + localHtml
                : '');
        }

        function markAsRead(id) {
            const notif = notifications.find(n => n.id === id);
            if (notif) notif.unread = false;
            safeStorage.set('arkyl_notifications', notifications);
            renderNotifications();
            updateBadges();
        }

        function markAllAsRead() {
            if (notifications.length === 0 && !(window.ArkylMessages && window.ArkylMessages.count())) {
                showToast('📭 Aucune notification à marquer');
                return;
            }
            
            const M = window.ArkylMessages;
            const unreadCount = notifications.filter(n => n.unread).length + (M ? M.unreadCount() : 0);
            
            if (unreadCount === 0) {
                showToast('✓ Toutes les notifications sont déjà lues');
                return;
            }
            
            // Marquer toutes les notifications comme lues (sur cet appareil + messages ARKYL du serveur)
            notifications.forEach(notif => {
                notif.unread = false;
            });
            if (M) M.markAllRead();
            
            safeStorage.set('arkyl_notifications', notifications);
            renderNotifications();
            updateBadges();
            
            showToast(`✓ ${unreadCount} notification${unreadCount > 1 ? 's' : ''} marquée${unreadCount > 1 ? 's' : ''} comme lue${unreadCount > 1 ? 's' : ''}`);
        }

        // ==================== NOTIFICATION DETAIL MODAL ====================
        function openNotificationDetail(id) {
            const notif = notifications.find(n => n.id === id);
            if (!notif) return;

            // Marquer comme lu
            markAsRead(id);

            // Fermer le panneau de notifications
            document.getElementById('notificationsPanel').classList.remove('show');

            // Remplir le modal avec les détails
            const modal = document.getElementById('notificationModal');
            
            // Icône selon le type
            let icon = '🔔';
            let typeName = 'Notification';
            
            if (notif.type === 'order-client') {
                icon = '🎉';
                typeName = 'Commande Client';
            } else if (notif.type === 'order-admin') {
                icon = '💰';
                typeName = 'Nouvelle Vente';
            } else if (notif.type === 'order-status') {
                icon = '📦';
                typeName = 'Mise à jour';
            } else if (notif.type === 'order-artist') {
                icon = '🎨';
                typeName = 'Vente Artiste';
            }

            document.getElementById('notificationModalIcon').textContent = icon;
            document.getElementById('notificationModalType').textContent = typeName;
            document.getElementById('notificationModalTitle').textContent = notif.title;
            document.getElementById('notificationModalTime').textContent = notif.time;

            // Afficher l'image du colis si disponible
            const packageImageContainer = document.getElementById('notificationModalPackageImage');
            if (notif.packageImage) {
                packageImageContainer.innerHTML = `
                    <div style="width: 100%; height: 200px; border-radius: 16px; overflow: hidden; margin-bottom: 20px; box-shadow: 0 8px 24px rgba(0,0,0,0.3);">
                        <img loading="lazy" src="${escapeHtml(notif.packageImage)}" 
                             alt="Colis" 
                             style="width: 100%; height: 100%; object-fit: cover;"
                             onerror="this.parentElement.style.display='none'">
                    </div>
                `;
            } else {
                packageImageContainer.innerHTML = '';
            }

            // Parser les détails du texte
            const details = parseNotificationDetails(notif);
            const detailsHTML = details.map(detail => `
                <div class="notification-modal-detail-item">
                    <span class="notification-modal-detail-label">${escapeHtml(detail.label)}</span>
                    <span class="notification-modal-detail-value">${escapeHtml(detail.value)}</span>
                </div>
            `).join('');

            document.getElementById('notificationModalDetails').innerHTML = detailsHTML;

            // Afficher la galerie d'articles si disponible
            const itemsGalleryContainer = document.getElementById('notificationModalItemsGallery');
            if (notif.orderDetails && notif.orderDetails.items && notif.orderDetails.items.length > 0) {
                const itemsGalleryHTML = `
                    <div style="margin: 20px 0;">
                        <div style="font-size: 16px; font-weight: 600; margin-bottom: 15px; color: var(--ocre);">
                            🎨 Articles commandés
                        </div>
                        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 12px;">
                            ${notif.orderDetails.items.map(item => {
                                const emoji = getDefaultEmoji(item);
                                const imageHtml = item.image 
                                    ? `<img loading="lazy" src="${escapeHtml(item.image)}" 
                                            alt="${escapeHtml(item.title)}" 
                                            style="width: 100%; height: 100%; object-fit: cover;"
                                            onerror="this.style.display='none'; this.parentElement.innerHTML='<div style=\\'font-size:3rem;display:flex;align-items:center;justify-content:center;height:100%;\\'>${emoji}</div>';">`
                                    : `<div style="font-size: 3rem; display: flex; align-items: center; justify-content: center; height: 100%;">${emoji}</div>`;
                                
                                return `
                                    <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 10px; text-align: center; transition: transform 0.2s, box-shadow 0.2s; cursor: pointer;" 
                                         onmouseover="this.style.transform='translateY(-3px)'; this.style.boxShadow='0 8px 20px rgba(0,0,0,0.3)';" 
                                         onmouseout="this.style.transform=''; this.style.boxShadow='';">
                                        <div style="width: 100%; height: 100px; border-radius: 8px; overflow: hidden; margin-bottom: 8px; position: relative; background: linear-gradient(135deg, rgba(212, 165, 116, 0.2), rgba(196, 106, 75, 0.2));">
                                            ${imageHtml}
                                            ${item.image ? `<div style="position: absolute; bottom: 4px; right: 4px; background: rgba(255,255,255,0.95); border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; font-size: 1rem; box-shadow: 0 2px 6px rgba(0,0,0,0.15);">
                                                ${emoji}
                                            </div>` : ''}
                                        </div>
                                        <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(item.title)}">
                                            ${escapeHtml(item.title)}
                                        </div>
                                        <div style="font-size: 11px; opacity: 0.7; margin-bottom: 4px;">
                                            ${escapeHtml(item.artist)}
                                        </div>
                                        <div style="font-size: 12px; font-weight: 700; color: var(--ocre);">
                                            ${item.quantity > 1 ? `${item.quantity}× ` : ''}${formatPrice(item.price * item.quantity)}
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                `;
                itemsGalleryContainer.innerHTML = itemsGalleryHTML;
            } else if (notif.artistDetails && notif.artistDetails.items && notif.artistDetails.items.length > 0) {
                // Pour les notifications artistes
                const itemsGalleryHTML = `
                    <div style="margin: 20px 0;">
                        <div style="font-size: 16px; font-weight: 600; margin-bottom: 15px; color: var(--ocre);">
                            🎨 Vos œuvres vendues
                        </div>
                        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 12px;">
                            ${notif.artistDetails.items.map(item => {
                                const emoji = getDefaultEmoji(item);
                                const imageHtml = item.image 
                                    ? `<img loading="lazy" src="${escapeHtml(item.image)}" 
                                            alt="${escapeHtml(item.title)}" 
                                            style="width: 100%; height: 100%; object-fit: cover;"
                                            onerror="this.style.display='none'; this.parentElement.innerHTML='<div style=\\'font-size:3rem;display:flex;align-items:center;justify-content:center;height:100%;\\'>${emoji}</div>';">`
                                    : `<div style="font-size: 3rem; display: flex; align-items: center; justify-content: center; height: 100%;">${emoji}</div>`;
                                
                                return `
                                    <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 10px; text-align: center; cursor: pointer;" 
                                         onmouseover="this.style.transform='translateY(-3px)'; this.style.boxShadow='0 8px 20px rgba(0,0,0,0.3)';" 
                                         onmouseout="this.style.transform=''; this.style.boxShadow='';">
                                        <div style="width: 100%; height: 100px; border-radius: 8px; overflow: hidden; margin-bottom: 8px; position: relative; background: linear-gradient(135deg, rgba(212, 165, 116, 0.2), rgba(196, 106, 75, 0.2));">
                                            ${imageHtml}
                                            ${item.image ? `<div style="position: absolute; bottom: 4px; right: 4px; background: rgba(255,255,255,0.95); border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; font-size: 1rem; box-shadow: 0 2px 6px rgba(0,0,0,0.15);">
                                                ${emoji}
                                            </div>` : ''}
                                        </div>
                                        <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(item.title)}">
                                            ${escapeHtml(item.title)}
                                        </div>
                                        <div style="font-size: 12px; font-weight: 700; color: var(--ocre);">
                                            ${item.quantity > 1 ? `${item.quantity}× ` : ''}${formatPrice(item.price * item.quantity)}
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                `;
                itemsGalleryContainer.innerHTML = itemsGalleryHTML;
            } else {
                itemsGalleryContainer.innerHTML = '';
            }

            // Gérer les actions selon le type
            const actionsContainer = document.getElementById('notificationModalActions');
            if (notif.orderId) {
                actionsContainer.innerHTML = `
                    <button class="notification-modal-btn notification-modal-btn-primary" onclick="viewOrder(${notif.orderId})">
                        📋 Voir la commande
                    </button>
                    <button class="notification-modal-btn notification-modal-btn-secondary" onclick="closeNotificationModal()">
                        Fermer
                    </button>
                `;
            } else {
                actionsContainer.innerHTML = `
                    <button class="notification-modal-btn notification-modal-btn-primary" onclick="closeNotificationModal()">
                        OK, compris
                    </button>
                `;
            }

            modal.classList.add('show');
        }

        function parseNotificationDetails(notif) {
            const details = [];
            const text = notif.text;

            // Parser selon le type
            if (notif.type === 'order-client' || notif.type === 'order-admin' || notif.type === 'order-artist') {
                // Extraire les informations de la commande
                const commandeMatch = text.match(/Commande #(\d+)/);
                const articlesMatch = text.match(/(\d+) article[s]?/);
                const oeuvresMatch = text.match(/(\d+) œuvre[s]?/);
                const montantMatch = text.match(/Montant total:\s*([\d\s]+)\s*(?:CFA|FCFA)/);
                const revenuMatch = text.match(/Revenu:\s*([\d\s]+)\s*(?:CFA|FCFA)/);
                const totalMatch = !montantMatch && !revenuMatch ? text.match(/(\d[\d\s]*\d+)\s*(?:CFA|FCFA)/) : null;
                const paiementMatch = text.match(/Paiement:\s*([^•]+)/);
                const modeMatch = text.match(/Mode de paiement:\s*([^•]+)/);
                const livraisonMatch = text.match(/Livraison:\s*([^•]+)/);
                const adresseMatch = text.match(/Adresse:\s*([^•]+)/);
                const statutMatch = text.match(/Statut:\s*([^•]+?)(?:•|$)/);
                const clientMatch = text.match(/Client:\s*([^•(]+)/);
                const emailMatch = text.match(/\(([^)]+@[^)]+)\)/);
                const taxesMatch = text.match(/(?:dont|TVA[^:]*:)\s*([\d\s]+)\s*(?:CFA|FCFA)/);
                const sousTotalMatch = text.match(/Sous-total:\s*([\d\s]+)\s*(?:CFA|FCFA)/);
                const articlesListMatch = text.match(/Articles:\s*([^•]+)/);
                const oeuvresListMatch = text.match(/Vos œuvres:\s*([^•(]+)/);

                if (commandeMatch) details.push({ label: '📋 Numéro', value: `#${commandeMatch[1]}` });
                
                if (notif.type === 'order-artist' && notif.artistName) {
                    details.push({ label: '🎨 Artiste', value: notif.artistName });
                }
                
                if (clientMatch) {
                    let clientValue = clientMatch[1].trim();
                    if (emailMatch) clientValue += ` (${emailMatch[1]})`;
                    details.push({ label: '👤 Client', value: clientValue });
                }
                
                if (oeuvresMatch && notif.type === 'order-artist') {
                    details.push({ label: '🖼️ Nombre d\'œuvres', value: oeuvresMatch[1] });
                } else if (articlesMatch) {
                    details.push({ label: '🛍️ Nombre d\'articles', value: articlesMatch[1] });
                }
                
                if (oeuvresListMatch) {
                    details.push({ label: '🎨 Vos œuvres', value: oeuvresListMatch[1].trim() });
                } else if (articlesListMatch) {
                    details.push({ label: '📦 Articles', value: articlesListMatch[1].trim() });
                }
                
                if (sousTotalMatch) details.push({ label: '💵 Sous-total', value: `${sousTotalMatch[1].trim()} FCFA` });
                
                if (revenuMatch) {
                    details.push({ label: '💰 Votre revenu', value: `${revenuMatch[1].trim()} FCFA` });
                } else if (montantMatch || totalMatch) {
                    const amount = montantMatch ? montantMatch[1] : totalMatch[1];
                    details.push({ label: '💰 Montant total', value: `${amount.trim()} FCFA` });
                }
                
                if (modeMatch) {
                    details.push({ label: '💳 Mode de paiement', value: modeMatch[1].trim() });
                } else if (paiementMatch) {
                    details.push({ label: '💳 Paiement', value: paiementMatch[1].trim() });
                }
                
                if (livraisonMatch) details.push({ label: '🚚 Type de livraison', value: livraisonMatch[1].trim() });
                if (adresseMatch && adresseMatch[1].trim() !== 'À définir') {
                    details.push({ label: '📍 Adresse de livraison', value: adresseMatch[1].trim() });
                }
                if (statutMatch) details.push({ label: '📦 Statut', value: statutMatch[1].trim() });
                
            } else if (notif.type === 'order-status') {
                // Extraire les informations de mise à jour
                const commandeMatch = text.match(/Commande #(\d+)/);
                const articlesMatch = text.match(/(\d+) article[s]?/);
                const montantMatch = text.match(/(\d[\d\s]*\d+)\s*(?:CFA|FCFA)/);
                const changeMatch = text.match(/Statut:\s*(.+?)\s*→\s*(.+?)(?:$|•)/);
                const clientMatch = text.match(/Client:\s*([^•(]+)/);
                const emailMatch = text.match(/\(([^)]+@[^)]+)\)/);
                const articlesListMatch = text.match(/Articles:\s*([^•]+)/);
                const livraisonMatch = text.match(/Livraison:\s*([^•]+)/);
                const paiementMatch = text.match(/Paiement:\s*([^•]+)/);

                if (commandeMatch) details.push({ label: '📋 Numéro', value: `#${commandeMatch[1]}` });
                if (clientMatch) {
                    let clientValue = clientMatch[1].trim();
                    if (emailMatch) clientValue += ` (${emailMatch[1]})`;
                    details.push({ label: '👤 Client', value: clientValue });
                }
                if (articlesMatch) details.push({ label: '🛍️ Nombre d\'articles', value: articlesMatch[1] });
                if (articlesListMatch) details.push({ label: '📦 Articles', value: articlesListMatch[1].trim() });
                if (montantMatch) details.push({ label: '💰 Montant', value: montantMatch[0] });
                if (paiementMatch) details.push({ label: '💳 Paiement', value: paiementMatch[1].trim() });
                if (livraisonMatch) details.push({ label: '🚚 Livraison', value: livraisonMatch[1].trim() });
                
                if (changeMatch) {
                    details.push({ label: '📦 Ancien statut', value: changeMatch[1].trim() });
                    details.push({ label: '✅ Nouveau statut', value: changeMatch[2].trim() });
                }
                
                // Ajouter la date de changement si disponible
                if (notif.statusChange && notif.statusChange.date) {
                    details.push({ label: '📅 Date de mise à jour', value: notif.statusChange.date });
                }
            } else {
                // Notification générique
                details.push({ label: '📝 Message', value: text });
            }

            return details;
        }

        function closeNotificationModal() {
            document.getElementById('notificationModal').classList.remove('show');
        }

        function viewOrder(orderId) {
            closeNotificationModal();
            // Naviguer vers la page des commandes ou afficher les détails
            navigateTo('orders');
            showToast(`📋 Affichage de la commande #${orderId}`);
        }

        function addNotification(title, text) {
            const newNotif = {
                id: Date.now(),
                title: title,
                text: text,
                time: 'À l\'instant',
                unread: true
            };
            notifications.unshift(newNotif);
            safeStorage.set('arkyl_notifications', notifications);
            updateBadges();
        }

        // 📦 FONCTION: Générer une image visuelle de colis selon le statut et le nombre d'articles
        function generatePackageImage(itemCount, status) {
            // Sélectionner l'image selon le statut
            const statusImages = {
                'new': 'https://images.unsplash.com/photo-1607166452427-7e4477079cb9?w=400&h=400&fit=crop&q=80', // Colis emballé neuf
                'En préparation': 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=400&h=400&fit=crop&q=80', // Colis en préparation
                'Expédiée': 'https://images.unsplash.com/photo-1566576721346-d4a3b4eaeb55?w=400&h=400&fit=crop&q=80', // Camion de livraison
                'En livraison': 'https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=400&h=400&fit=crop&q=80', // Livreur
                'Livrée': 'https://images.unsplash.com/photo-1600880292203-757bb62b4baf?w=400&h=400&fit=crop&q=80', // Colis livré
                'Annulée': 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=400&h=400&fit=crop&q=80' // Colis annulé
            };
            
            // Images alternatives selon le nombre d'articles (pour variété visuelle)
            const sizeVariations = [
                'https://images.unsplash.com/photo-1607166452427-7e4477079cb9?w=400&h=400&fit=crop&q=80', // Petit colis
                'https://images.unsplash.com/photo-1609081844754-5d9caa01e0e0?w=400&h=400&fit=crop&q=80', // Colis moyen
                'https://images.unsplash.com/photo-1605902711834-8b11c3e3ef2f?w=400&h=400&fit=crop&q=80'  // Grand colis
            ];
            
            // Choisir l'image selon le statut ou le nombre d'articles
            let imageUrl = statusImages[status] || statusImages['new'];
            
            // Pour les nouvelles commandes, varier selon la taille
            if (status === 'new' && itemCount > 0) {
                if (itemCount <= 2) {
                    imageUrl = sizeVariations[0]; // Petit
                } else if (itemCount <= 5) {
                    imageUrl = sizeVariations[1]; // Moyen
                } else {
                    imageUrl = sizeVariations[2]; // Grand
                }
            }
            
            return imageUrl;
        }

        // 🎯 NOUVELLE FONCTION: Envoyer des notifications détaillées pour les commandes
        function sendOrderNotifications(order) {
            const itemsCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
            const itemsList = order.items.map(item => `${item.quantity}x ${item.title}`).join(', ');
            
            // Récupérer les artistes concernés par cette commande
            const artistsInOrder = [...new Set(order.items.map(item => item.artist).filter(Boolean))];
            
            // 📦 Générer une image de colis selon le nombre d'articles
            const packageImage = generatePackageImage(itemsCount, 'new');
            
            // 📦 NOTIFICATION CLIENT - Détaillée et informative
            const clientNotification = {
                id: Date.now(),
                title: '🎉 Commande confirmée !',
                text: `Merci pour votre achat ! Votre commande a été confirmée avec succès • Commande #${order.id} • ${itemsCount} article${itemsCount > 1 ? 's' : ''} • Montant total: ${formatPrice(order.total)} • Articles: ${itemsList} • Paiement: ${order.paymentMethod} • Livraison: ${order.shippingName} • Adresse: ${order.shippingAddress || 'À définir'} • Statut: ${order.status}`,
                time: 'À l\'instant',
                unread: true,
                type: 'order-client',
                orderId: order.id,
                packageImage: packageImage,
                orderDetails: {
                    items: order.items,
                    total: order.total,
                    subtotal: order.subtotal,
                    tax: order.tax,
                    shipping: order.shippingName,
                    payment: order.paymentMethod,
                    date: order.date
                }
            };
            
            // 💼 NOTIFICATION ADMIN - Informations de gestion
            if (currentUser && currentUser.isAdmin) {
                const adminNotification = {
                    id: Date.now() + 1, // ID unique différent
                    title: '💰 Nouvelle vente !',
                    text: `Une nouvelle commande vient d'être passée • Client: ${order.user}${order.userEmail ? ` (${order.userEmail})` : ''} • Commande #${order.id} • ${itemsCount} article${itemsCount > 1 ? 's' : ''} • Montant total: ${formatPrice(order.total)} (Sous-total: ${formatPrice(order.subtotal)} + Livraison: ${formatPrice(order.shippingCost || 0)}) • Articles: ${itemsList} • Paiement: ${order.paymentMethod} • Livraison: ${order.shippingName} • Adresse: ${order.shippingAddress || 'À définir'} • Statut: ${order.status}`,
                    time: 'À l\'instant',
                    unread: true,
                    type: 'order-admin',
                    orderId: order.id,
                    packageImage: packageImage,
                    orderDetails: {
                        customer: order.user,
                        customerEmail: order.userEmail,
                        items: order.items,
                        total: order.total,
                        subtotal: order.subtotal,
                        tax: order.tax,
                        shipping: order.shippingName,
                        payment: order.paymentMethod,
                        date: order.date
                    }
                };
                
                // Ajouter la notification admin
                notifications.unshift(adminNotification);
            }
            
            // 🎨 NOTIFICATIONS ARTISTES - Pour chaque artiste dont l'œuvre a été vendue
            artistsInOrder.forEach((artistName, index) => {
                const artistItems = order.items.filter(item => item.artist === artistName);
                const artistItemsCount = artistItems.reduce((sum, item) => sum + item.quantity, 0);
                const artistItemsList = artistItems.map(item => `${item.quantity}x ${item.title}`).join(', ');
                const artistRevenue = artistItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
                const artistPackageImage = generatePackageImage(artistItemsCount, 'new');
                
                const artistNotification = {
                    id: Date.now() + 2 + index, // ID unique
                    title: '🎨 Vente de votre œuvre !',
                    text: `Félicitations ! Vos œuvres ont été vendues • Commande #${order.id} • Client: ${order.user} • ${artistItemsCount} œuvre${artistItemsCount > 1 ? 's' : ''} vendue${artistItemsCount > 1 ? 's' : ''} • Vos œuvres: ${artistItemsList} • Revenu: ${formatPrice(artistRevenue)} • Mode de paiement: ${order.paymentMethod} • Livraison: ${order.shippingName} • 📍 Adresse de livraison: ${order.shippingAddress || 'Non renseignée'} • Statut: ${order.status}`,
                    time: 'À l\'instant',
                    unread: true,
                    type: 'order-artist',
                    orderId: order.id,
                    artistName: artistName,
                    packageImage: artistPackageImage,
                    artistDetails: {
                        items: artistItems,
                        revenue: artistRevenue,
                        itemsCount: artistItemsCount,
                        customer: order.user,
                        shippingAddress: order.shippingAddress || order.shipping_address || '',
                        shippingName: order.shippingName || '',
                        date: order.date
                    }
                };
                
                notifications.unshift(artistNotification);
            });
            
            // Ajouter la notification client
            notifications.unshift(clientNotification);
            
            // Sauvegarder et mettre à jour
            safeStorage.set('arkyl_notifications', notifications);
            updateBadges();
            
            // 📧 Simuler un email de confirmation (en production, appeler une API)
            console.log('📧 ═══════════════════════════════════════════════');
            console.log('📨 Email de confirmation envoyé à:', order.userEmail || order.user);
            console.log('📋 Détails de la commande:');
            console.log('   • Commande #:', order.id);
            console.log('   • Client:', order.user);
            console.log('   • Articles:', itemsList);
            console.log('   • Sous-total:', formatPrice(order.subtotal));
            console.log('   • TVA (18%):', formatPrice(order.tax));
            console.log('   • Total:', formatPrice(order.total));
            console.log('   • Paiement:', order.paymentMethod);
            console.log('   • Livraison:', order.shippingName);
            console.log('   • Adresse:', order.shippingAddress || 'À définir');
            console.log('   • Statut:', order.status);
            console.log('   • Date:', order.date);
            console.log('');
            console.log('🎨 Notifications envoyées aux artistes:');
            artistsInOrder.forEach(artistName => {
                console.log(`   • ${artistName}`);
            });
            console.log('═══════════════════════════════════════════════');
            
            // Afficher une notification de confirmation
            showToast('🎉 Commande confirmée ! Notifications envoyées.');
        }

        // 🚚 NOUVELLE FONCTION: Mettre à jour le statut d'une commande
        // 🔔 NOUVELLE FONCTION: Envoyer des notifications lors des changements de statut
        function sendStatusChangeNotifications(order, oldStatus, newStatus) {
            const itemsCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
            const itemsList = order.items.map(item => `${item.quantity}x ${item.title}`).join(', ');
            
            // Récupérer les artistes concernés par cette commande
            const artistsInOrder = [...new Set(order.items.map(item => item.artist).filter(Boolean))];
            
            // 📦 Générer l'image de colis selon le statut
            const packageImage = generatePackageImage(itemsCount, newStatus);
            
            // Configuration des messages selon le statut
            const statusConfig = {
                'En préparation': {
                    icon: '📦',
                    clientTitle: '📦 Commande en préparation',
                    clientMessage: 'Votre commande est actuellement en cours de préparation par notre équipe',
                    adminTitle: '📦 Commande en cours de préparation',
                    adminMessage: 'La commande est maintenant en préparation',
                    artistTitle: '📦 Préparation de votre œuvre',
                    artistMessage: 'Votre œuvre est en cours de préparation pour livraison'
                },
                'Expédiée': {
                    icon: '🚚',
                    clientTitle: '🚚 Commande expédiée !',
                    clientMessage: 'Bonne nouvelle ! Votre commande a été expédiée et est en route vers vous',
                    adminTitle: '🚚 Commande expédiée avec succès',
                    adminMessage: 'La commande a été expédiée au client',
                    artistTitle: '🚚 Votre œuvre a été expédiée !',
                    artistMessage: 'Votre œuvre est en route vers le client'
                },
                'En livraison': {
                    icon: '🛵',
                    clientTitle: '🛵 Commande en cours de livraison',
                    clientMessage: 'Votre commande est actuellement en cours de livraison et arrivera bientôt',
                    adminTitle: '🛵 Commande en cours de livraison',
                    adminMessage: 'La commande est en livraison chez le client',
                    artistTitle: '🛵 Livraison en cours',
                    artistMessage: 'Votre œuvre est actuellement en cours de livraison'
                },
                'Livrée': {
                    icon: '✅',
                    clientTitle: '✅ Commande livrée !',
                    clientMessage: 'Votre commande a été livrée avec succès ! Merci pour votre confiance',
                    adminTitle: '✅ Livraison confirmée',
                    adminMessage: 'La commande a été livrée au client avec succès',
                    artistTitle: '✅ Œuvre livrée avec succès !',
                    artistMessage: 'Félicitations ! Votre œuvre a été livrée au client'
                },
                'Annulée': {
                    icon: '❌',
                    clientTitle: '❌ Commande annulée',
                    clientMessage: 'Votre commande a été annulée. Contactez-nous pour plus d\'informations',
                    adminTitle: '❌ Commande annulée',
                    adminMessage: 'La commande a été annulée',
                    artistTitle: '❌ Commande annulée',
                    artistMessage: 'La commande de votre œuvre a été annulée'
                }
            };
            
            const config = statusConfig[newStatus] || statusConfig['En préparation'];
            
            // 📧 NOTIFICATION CLIENT - Détaillée et informative
            const clientNotification = {
                id: Date.now(),
                title: config.clientTitle,
                text: `${config.clientMessage} • Commande #${order.id} • ${itemsCount} article${itemsCount > 1 ? 's' : ''} • ${formatPrice(order.total)} • Articles: ${itemsList} • Livraison: ${order.shippingName} • Paiement: ${order.paymentMethod} • Statut: ${oldStatus} → ${newStatus}`,
                time: 'À l\'instant',
                unread: true,
                type: 'order-status',
                orderId: order.id,
                packageImage: packageImage,
                statusChange: {
                    from: oldStatus,
                    to: newStatus,
                    date: order.shippedDate || order.deliveredDate || new Date().toLocaleDateString('fr-FR')
                }
            };
            
            // 💼 NOTIFICATION ADMIN - Informations de gestion
            const adminNotification = {
                id: Date.now() + 1, // ID unique différent
                title: config.adminTitle,
                text: `${config.adminMessage} • Commande #${order.id} • Client: ${order.user}${order.userEmail ? ` (${order.userEmail})` : ''} • ${itemsCount} article${itemsCount > 1 ? 's' : ''} • Montant: ${formatPrice(order.total)} • Mode: ${order.paymentMethod} • Livraison: ${order.shippingName} • Statut: ${oldStatus} → ${newStatus}`,
                time: 'À l\'instant',
                unread: true,
                type: 'order-admin',
                orderId: order.id,
                packageImage: packageImage,
                statusChange: {
                    from: oldStatus,
                    to: newStatus,
                    date: order.shippedDate || order.deliveredDate || new Date().toLocaleDateString('fr-FR')
                }
            };
            
            // 🎨 NOTIFICATIONS ARTISTES - Pour chaque artiste concerné
            artistsInOrder.forEach((artistName, index) => {
                const artistItems = order.items.filter(item => item.artist === artistName);
                const artistItemsCount = artistItems.reduce((sum, item) => sum + item.quantity, 0);
                const artistItemsList = artistItems.map(item => `${item.quantity}x ${item.title}`).join(', ');
                const artistRevenue = artistItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
                const artistPackageImage = generatePackageImage(artistItemsCount, newStatus);
                
                const artistNotification = {
                    id: Date.now() + 2 + index, // ID unique
                    title: config.artistTitle,
                    text: `${config.artistMessage} • Commande #${order.id} • Client: ${order.user} • Vos œuvres: ${artistItemsList} (${artistItemsCount} œuvre${artistItemsCount > 1 ? 's' : ''}) • Revenu: ${formatPrice(artistRevenue)} • Livraison: ${order.shippingName} • Statut: ${oldStatus} → ${newStatus}`,
                    time: 'À l\'instant',
                    unread: true,
                    type: 'order-artist',
                    orderId: order.id,
                    artistName: artistName,
                    packageImage: artistPackageImage,
                    statusChange: {
                        from: oldStatus,
                        to: newStatus,
                        date: order.shippedDate || order.deliveredDate || new Date().toLocaleDateString('fr-FR')
                    },
                    artistDetails: {
                        items: artistItems,
                        revenue: artistRevenue,
                        itemsCount: artistItemsCount
                    }
                };
                
                notifications.unshift(artistNotification);
            });
            
            // Ajouter les notifications
            notifications.unshift(clientNotification);
            
            // Ajouter la notification admin si l'utilisateur est admin
            if (currentUser && currentUser.isAdmin) {
                notifications.unshift(adminNotification);
            }
            
            // Sauvegarder et mettre à jour l'interface
            safeStorage.set('arkyl_notifications', notifications);
            updateBadges();
            renderNotifications();
            
            // 📧 Log console pour simuler l'envoi d'emails/SMS
            console.log('📧 ═══════════════════════════════════════════════');
            console.log('📨 Notification envoyée au client:', order.user);
            console.log('📋 Commande:', `#${order.id}`);
            console.log('📦 Nouveau statut:', `${oldStatus} → ${newStatus}`);
            console.log('💰 Montant:', formatPrice(order.total));
            console.log('📧 Email client:', order.userEmail || 'Non fourni');
            console.log('🔔 Message client:', config.clientMessage);
            console.log('');
            console.log('🎨 Notifications envoyées aux artistes:');
            artistsInOrder.forEach(artistName => {
                const artistItems = order.items.filter(item => item.artist === artistName);
                const artistRevenue = artistItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
                console.log(`   • ${artistName} - ${artistItems.length} œuvre(s) - ${formatPrice(artistRevenue)}`);
            });
            console.log('═══════════════════════════════════════════════');
            
            // Afficher une notification toast pour confirmer l'envoi
            showToast(`${config.icon} Notifications envoyées avec succès !`);
        }

        // ==================== CHAT ====================

        // ==================== PRODUCT DETAIL ====================
        function viewProductDetail(productId) {
            showLoading();
            
            setTimeout(() => {
                const allProducts = getProducts();
                const product = allProducts.find(p => String(p.id) === String(productId));
                if (!product) {
                    // Pas dans le cache local (cas normal d'un visiteur) : on charge l'œuvre depuis le serveur
                    hideLoading();
                    viewProductDetailFromAPI(productId);
                    return;
                }

                // Récupérer toutes les photos (tableau ou photo unique)
                const photos = product.photos && product.photos.length > 0 
                    ? product.photos 
                    : (product.image ? [product.image] : []);
                
                // Créer le carrousel d'images si plusieurs photos
                let imageSection = '';
                if (photos.length > 1) {
                    imageSection = `
                        <div class="product-detail-image" style="position: relative;">
                            <!-- Image principale -->
                            <img id="mainProductImage" src="${escapeHtml(photos[0])}" alt="${escapeHtml(product.title)}" style="width:100%;height:100%;object-fit:cover;border-radius:20px;cursor:pointer;" loading="lazy" onclick="openImageLightbox('${escapeJsAttr(photos[0])}')" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22400%22%3E%3Crect fill=%22%23ddd%22 width=%22400%22 height=%22400%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2248%22%3E🎨%3C/text%3E%3C/svg%3E'">
                            
                            <!-- Indicateur de photo (1/5) -->
                            <div style="position: absolute; top: 15px; left: 15px; background: rgba(0,0,0,0.7); color: white; padding: 6px 12px; border-radius: 20px; font-size: 13px; font-weight: 600;">
                                <span id="currentPhotoIndex">1</span>/${photos.length}
                            </div>
                            
                            <!-- Bouton like -->
                            <button class="like-button" onclick="toggleFavorite(event, ${product.id})" style="position:absolute;top:15px;right:15px;">
                                ${favorites.includes(product.id) ? '❤️' : '🤍'}
                            </button>
                            
                            <!-- Boutons navigation -->
                            ${photos.length > 1 ? `
                                <button onclick="previousPhoto()" style="position: absolute; left: 15px; top: 50%; transform: translateY(-50%); background: rgba(0,0,0,0.7); color: white; border: none; width: 45px; height: 45px; border-radius: 50%; cursor: pointer; font-size: 20px; display: flex; align-items: center; justify-content: center; transition: all 0.3s ease; box-shadow: 0 4px 15px rgba(0,0,0,0.3);" onmouseover="this.style.background='rgba(0,0,0,0.9)'; this.style.transform='translateY(-50%) scale(1.1)'" onmouseout="this.style.background='rgba(0,0,0,0.7)'; this.style.transform='translateY(-50%) scale(1)'">
                                    ‹
                                </button>
                                <button onclick="nextPhoto()" style="position: absolute; right: 15px; top: 50%; transform: translateY(-50%); background: rgba(0,0,0,0.7); color: white; border: none; width: 45px; height: 45px; border-radius: 50%; cursor: pointer; font-size: 20px; display: flex; align-items: center; justify-content: center; transition: all 0.3s ease; box-shadow: 0 4px 15px rgba(0,0,0,0.3);" onmouseover="this.style.background='rgba(0,0,0,0.9)'; this.style.transform='translateY(-50%) scale(1.1)'" onmouseout="this.style.background='rgba(0,0,0,0.7)'; this.style.transform='translateY(-50%) scale(1)'">
                                    ›
                                </button>
                            ` : ''}
                            
                            <!-- Miniatures des photos -->
                            <div style="display: flex; gap: 10px; margin-top: 15px; overflow-x: auto; padding: 5px 0;">
                                ${photos.map((photo, index) => `
                                    <div onclick="changeMainPhoto(${index})" style="width: 80px; height: 80px; border-radius: 12px; overflow: hidden; cursor: pointer; border: 3px solid ${index === 0 ? 'rgba(212, 165, 116, 0.8)' : 'rgba(255,255,255,0.3)'}; transition: all 0.3s ease; flex-shrink: 0;" class="thumbnail-photo" data-index="${index}" onmouseover="this.style.transform='scale(1.05)'" onmouseout="this.style.transform='scale(1)'">
                                        <img loading="lazy" src="${escapeHtml(photo)}" alt="Photo ${index + 1}" style="width: 100%; height: 100%; object-fit: cover;">
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    `;
                } else {
                    // Une seule photo - affichage classique
                    imageSection = `
                        <div class="product-detail-image">
                            <img src="${escapeHtml(photos[0]) || escapeHtml(product.image)}" alt="${escapeHtml(product.title)}" style="width:100%;height:100%;object-fit:cover;border-radius:20px;cursor:pointer;" loading="lazy" onclick="openImageLightbox('${escapeJsAttr(photos[0]) || escapeJsAttr(product.image)}')" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22400%22%3E%3Crect fill=%22%23ddd%22 width=%22400%22 height=%22400%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2248%22%3E🎨%3C/text%3E%3C/svg%3E'">
                            <button class="like-button" onclick="toggleFavorite(event, ${product.id})" style="position:absolute;top:20px;right:20px;">
                                ${favorites.includes(product.id) ? '❤️' : '🤍'}
                            </button>
                        </div>
                    `;
                }
                
                // Créer les métadonnées avec les vraies données
                let dimensionsText = 'Non spécifiées';
                let dims2 = product.dimensions;
                if (dims2 && typeof dims2 === 'string') {
                    try { dims2 = JSON.parse(dims2); } catch(e) { dims2 = null; }
                }
                if (dims2 && (dims2.width || dims2.height)) {
                    const parts = [];
                    if (dims2.width) parts.push(`L ${dims2.width} cm`);
                    if (dims2.height) parts.push(`H ${dims2.height} cm`);
                    dimensionsText = parts.join(' × ');
                }
                
                let techniqueText = product.technique || product.techniqueCustom || 'Non spécifiée';
                if (product.technique && product.techniqueCustom && product.technique !== product.techniqueCustom) {
                    techniqueText = `${product.technique} (${product.techniqueCustom})`;
                }
                
                // Gérer les valeurs undefined
                const title = product.title || 'Sans titre';
                const artist = product.artist || 'Artiste inconnu';
                const category = product.category || 'Non spécifiée';
                const description = product.description || `Cette magnifique œuvre capture l'essence de l'art africain contemporain. 
                                    Créée avec passion et savoir-faire, elle représente ${title.toLowerCase()} 
                                    à travers le regard unique de ${artist}. Les couleurs vibrantes et 
                                    la composition harmonieuse en font une pièce exceptionnelle pour tout collectionneur 
                                    d'art africain.`;

                const container = document.getElementById('productDetailContainer');
                container.innerHTML = `
                    <div class="product-detail">
                        <div class="product-detail-grid">
                            ${imageSection}
                            <div class="product-detail-info">
                                <div class="product-detail-title">${escapeHtml(title)}</div>
                                <div class="product-detail-artist" onclick="viewArtistDetail(event, '${escapeJsAttr(artist)}')">
                                    👨‍🎨 par ${escapeHtml(artist)}
                                </div>
                                <div class="product-detail-price">${formatPrice(product.price)}</div>
                            
                            <div class="product-detail-meta">
                                <div class="meta-item">
                                    <div class="meta-label">Catégorie</div>
                                    <div class="meta-value">${escapeHtml(category)}</div>
                                </div>
                                <div class="meta-item">
                                    <div class="meta-label">Statut</div>
                                    <div class="meta-value">${escapeHtml(product.badge) || 'Disponible'}</div>
                                </div>
                                <div class="meta-item">
                                    <div class="meta-label">Dimensions</div>
                                    <div class="meta-value">${dimensionsText}</div>
                                </div>
                                <div class="meta-item">
                                    <div class="meta-label">Technique</div>
                                    <div class="meta-value">${techniqueText}</div>
                                </div>
                            </div>

                            <div class="product-detail-description">
                                <h3 style="margin-bottom:10px;">Description</h3>
                                <p>${escapeHtml(description)}</p>
                            </div>

                            <div class="product-detail-actions">
                                <button class="btn-large btn-primary" onclick="addToCartFromDetail(${product.id})">
                                    🛒 Ajouter au panier
                                </button>
                                <button class="btn-large btn-secondary" onclick="toggleFavorite(event, ${product.id})">
                                    ${favorites.includes(product.id) ? '❤️ Dans les favoris' : '🤍 Ajouter aux favoris'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            
            // Stocker les photos pour la navigation
            window.currentProductPhotos = photos;
            window.currentPhotoIndex = 0;

            navigateTo('productDetail');
            hideLoading();
            }, 400);
        }

        function addToCartFromDetail(productId) {
            const btn = document.getElementById('detail-cart-btn') || document.querySelector('.detail-add-cart-btn');
            const fakeEvent = { stopPropagation: () => {}, currentTarget: btn, target: btn };
            addToCart(fakeEvent, productId);
        }

        // ==================== CARROUSEL DE PHOTOS ====================
        function changeMainPhoto(index) {
            if (!window.currentProductPhotos || index < 0 || index >= window.currentProductPhotos.length) return;
            
            window.currentPhotoIndex = index;
            const mainImage = document.getElementById('mainProductImage');
            const indexDisplay = document.getElementById('currentPhotoIndex');
            
            if (mainImage) {
                mainImage.style.opacity = '0';
                setTimeout(() => {
                    mainImage.src = window.currentProductPhotos[index];
                    mainImage.onclick = () => openImageLightbox(window.currentProductPhotos[index]);
                    mainImage.style.opacity = '1';
                }, 150);
            }
            
            if (indexDisplay) {
                indexDisplay.textContent = index + 1;
            }
            
            // Mettre à jour les bordures des miniatures
            document.querySelectorAll('.thumbnail-photo').forEach((thumb, i) => {
                thumb.style.border = i === index 
                    ? '3px solid rgba(212, 165, 116, 0.8)' 
                    : '3px solid rgba(255,255,255,0.3)';
            });
        }

        function nextPhoto() {
            if (!window.currentProductPhotos) return;
            const nextIndex = (window.currentPhotoIndex + 1) % window.currentProductPhotos.length;
            changeMainPhoto(nextIndex);
        }

        function previousPhoto() {
            if (!window.currentProductPhotos) return;
            const prevIndex = (window.currentPhotoIndex - 1 + window.currentProductPhotos.length) % window.currentProductPhotos.length;
            changeMainPhoto(prevIndex);
        }

        // ==================== NAVIGATION JUMIA (jm) ====================
        function jmGoTo(index) {
            if (!window.currentProductPhotos || index < 0 || index >= window.currentProductPhotos.length) return;
            window.currentPhotoIndex = index;
            const mainImg = document.getElementById('mainProductImage');
            if (mainImg) {
                mainImg.style.opacity = '0';
                setTimeout(() => {
                    mainImg.src = window.currentProductPhotos[index];
                    mainImg.style.opacity = '1';
                }, 150);
            }
            // Mettre à jour le compteur
            const counter = document.getElementById('jmCurrent');
            if (counter) counter.textContent = index + 1;
            // Mettre à jour les miniatures
            document.querySelectorAll('.jm-thumb').forEach((t, i) => {
                t.classList.toggle('active', i === index);
            });
        }

        function jmNext() {
            if (!window.currentProductPhotos) return;
            jmGoTo((window.currentPhotoIndex + 1) % window.currentProductPhotos.length);
        }

        function jmPrev() {
            if (!window.currentProductPhotos) return;
            jmGoTo((window.currentPhotoIndex - 1 + window.currentProductPhotos.length) % window.currentProductPhotos.length);
        }

        // Navigation clavier pour le carrousel
        document.addEventListener('keydown', (e) => {
            const isProductDetailPage = document.getElementById('productDetailPage').classList.contains('active');
            if (!isProductDetailPage || !window.currentProductPhotos || window.currentProductPhotos.length <= 1) return;
            
            if (e.key === 'ArrowLeft') {
                e.preventDefault();
                previousPhoto();
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                nextPhoto();
            }
        });

        // ==================== ARTIST DETAIL ====================
        // Load artists data from storage or use defaults
        /**
         * Nom de l'artiste sur une carte : une pastille bien visible qui ouvre son profil
         * (le simple « par X » en petit ne se voyait pas comme un bouton).
         */
        function arkylArtistChip(artistName) {
            _arkylArtistUiStyle();
            const name = String(artistName || 'Artiste inconnu');
            const initiale = (Array.from(name.trim())[0] || '?').toUpperCase();
            return `<button type="button" class="artist-chip" onclick="viewArtistDetail(event, '${escapeJsAttr(name)}')" aria-label="Voir le profil de ${escapeHtml(name)}">`
                + `<span class="artist-chip-ico" aria-hidden="true">${escapeHtml(initiale)}</span>`
                + `<span class="artist-chip-name">${escapeHtml(name)}</span>`
                + `<svg class="artist-chip-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
        }

        /** Styles des cartes (nom d'artiste, prix, panier) et du profil (injectés : style.css peut être en cache). */
        function _arkylArtistUiStyle() {
            if (document.getElementById('arkylArtistUiStyle')) return;
            const st = document.createElement('style');
            st.id = 'arkylArtistUiStyle';
            st.textContent = [
                '.product-artist{opacity:1!important;font-size:inherit!important;margin:3px 0 7px!important;cursor:default!important;min-width:0;}',
                '.artist-chip{display:inline-flex;align-items:center;gap:6px;max-width:100%;box-sizing:border-box;padding:3px 9px 3px 3px;',
                'border-radius:999px;border:1px solid rgba(242,194,92,.55);background:rgba(36,22,14,.28);color:#fff;',
                'font:600 11.5px/1.2 Poppins,"Helvetica Neue",Arial,sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent;',
                'transition:background .2s,border-color .2s,transform .15s;}',
                '.artist-chip:hover{background:rgba(36,22,14,.45);border-color:#f2c25c;}',
                '.artist-chip:active{transform:scale(.96);}',
                '.artist-chip-ico{flex:0 0 auto;width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;',
                'background:linear-gradient(135deg,#f6d27a,#d4a055);color:#3a2210;font-size:11px;font-weight:800;}',
                '.artist-chip-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
                '.artist-chip-go{flex:0 0 auto;width:12px;height:12px;color:#f2c25c;}',
                '.jm-artist{opacity:1!important;}',
                '.jm-artist-go{display:inline-flex;align-items:center;padding:4px 12px;border-radius:999px;border:1px solid rgba(242,194,92,.6);',
                'background:rgba(36,22,14,.28);color:#f2c25c;font-size:13px;font-weight:700;white-space:nowrap;}',
                '.jm-artist:hover{text-decoration:none!important;}',
                '.jm-artist:hover .jm-artist-go{background:rgba(36,22,14,.45);}',
                '.product-footer{flex-wrap:wrap;gap:6px;}',
                '.product-price{font:800 14px/1.1 Poppins,"Helvetica Neue",Arial,sans-serif!important;color:#3a1c0b!important;white-space:nowrap;}',
                '.add-cart-btn{background:linear-gradient(135deg,#f6d27a,#d4a055)!important;border:none!important;color:#2e1a0c!important;',
                'font:800 11.5px/1 Poppins,"Helvetica Neue",Arial,sans-serif!important;padding:6px 11px!important;border-radius:999px!important;',
                'box-shadow:0 3px 10px rgba(90,40,10,.28)!important;}',
                '.add-cart-btn.cart-added{background:#3a1c0b!important;color:#f6d27a!important;}',
                '.follow-artist-btn{min-width:190px;padding:13px 28px!important;border-radius:999px!important;border:none!important;',
                'background:linear-gradient(135deg,#f6d27a,#d4a055)!important;color:#2e1a0c!important;',
                'font:800 16px/1 Poppins,"Helvetica Neue",Arial,sans-serif!important;letter-spacing:.02em;',
                'box-shadow:0 6px 20px rgba(90,40,10,.3)!important;cursor:pointer;transition:transform .15s,box-shadow .2s;}',
                '.follow-artist-btn:active{transform:scale(.96);}',
                '.follow-artist-btn[data-following]{background:rgba(255,255,255,.14)!important;color:#fff!important;',
                'border:2px solid rgba(255,255,255,.65)!important;box-shadow:none!important;}',
                '.follow-hint{max-width:420px;margin:12px auto 0;font-size:13px;line-height:1.5;opacity:.85;text-align:center;}',
                '.artist-stats{grid-template-columns:repeat(2,1fr)!important;gap:14px!important;}',
                '@media (max-width:480px){.artist-stat{padding:16px 10px!important;}.artist-stat-value{font-size:28px!important;}}'
            ].join('');
            document.head.appendChild(st);
        }

        async function viewArtistDetail(event, artistName) {
            if (event) event.stopPropagation();
            if (!artistName || artistName === 'Artiste inconnu') return;

            const container = document.getElementById('artistDetailContainer');
            if (!container) return;

            // Afficher un loader pendant le chargement
            container.innerHTML = `
                <div style="text-align:center; padding:80px 20px; opacity:0.7;">
                    <div style="font-size:50px; margin-bottom:20px; animation: floatEmoji 1.5s ease-in-out infinite;">⏳</div>
                    <p style="font-size:18px;">Chargement du profil...</p>
                </div>
            `;
            navigateTo('artistDetail');

            // Récupérer les œuvres : depuis l'API et depuis getProducts()
            let artistWorks = [];
            try {
                const response = await fetch(`/api_galerie_publique.php?t=${Date.now()}`);
                const result = await response.json();
                if (result.success && result.data) {
                    artistWorks = result.data.filter(a =>
                        a.artist_name && a.artist_name.trim().toLowerCase() === artistName.trim().toLowerCase()
                        && !a.is_sold && a.badge !== 'Vendu'
                    );
                }
            } catch(e) {}

            // Compléter avec les produits locaux (non vendus uniquement)
            const localWorks = getProducts().filter(p =>
                p.artist && p.artist.toLowerCase() === artistName.toLowerCase()
                && !p.is_sold && p.badge !== 'Vendu'
            );
            localWorks.forEach(p => {
                if (!artistWorks.find(o => String(o.id) === String(p.id))) {
                    artistWorks.push({ id: p.id, title: p.title, artist_name: p.artist, price: p.price, image_url: p.image, badge: p.badge, category: p.category });
                }
            });

            // ⭐ Récupérer le profil artiste depuis l'API (avatar, bio, spécialité)
            let serverArtistProfile = null;
            try {
                const profileResp = await fetch(`/api_modifier_profil.php?artist_name=${encodeURIComponent(artistName)}&t=${Date.now()}`);
                if (profileResp.ok) {
                    const profileResult = await profileResp.json();
                    if (profileResult.success && profileResult.artist) {
                        serverArtistProfile = profileResult.artist;
                    }
                }
            } catch(e) {}

            // Récupérer les données artiste depuis artistsData local (fallback)
            let artist = artistsData[artistName] || null;
            
            // Fusionner avec le profil serveur si disponible
            if (serverArtistProfile) {
                const serverAvatar = serverArtistProfile.avatar;
                const isImageUrl = serverAvatar && (serverAvatar.startsWith('data:') || serverAvatar.startsWith('http'));
                artist = {
                    profileImage: isImageUrl ? serverAvatar : (artist ? artist.profileImage : null),
                    avatar: isImageUrl ? null : (serverAvatar || (artist ? artist.avatar : '👨🏿‍🎨')),
                    specialty: serverArtistProfile.specialty || (artist ? artist.specialty : null) || (artistWorks[0] ? artistWorks[0].category : 'Artiste'),
                    bio: serverArtistProfile.bio || (artist ? artist.bio : null) || `Artiste spécialisé en ${(artistWorks[0] && artistWorks[0].category) || 'art'}`,
                    country: serverArtistProfile.country || (artist ? artist.country : null),
                    website: serverArtistProfile.website || (artist ? artist.website : null),
                    followers: artist ? artist.followers : 0,
                    works: artistWorks.length,
                    rating: artist ? artist.rating : 0,
                };
            } else if (!artist && artistWorks.length > 0) {
                // Fallback : profil basique depuis les œuvres
                artist = {
                    avatar: '👨🏿‍🎨',
                    specialty: artistWorks[0].category || 'Artiste',
                    bio: `Artiste talentueux spécialisé en ${artistWorks[0].category || 'art'}`,
                    followers: 0,
                    works: artistWorks.length,
                    rating: 0,
                    profileImage: null
                };
            }

            // Construire l'avatar
            const isOwnProfile = currentUser && currentUser.isArtist && currentUser.artistName === artistName;
            const avatarStyle = (serverArtistProfile && serverArtistProfile.avatar_style) || 'slices';
            const avatarDisplay = (artist && artist.profileImage)
                ? buildAvatarDisplay(artist.profileImage, avatarStyle, artistName)
                : `<div class="artist-detail-avatar">${artist ? (escapeHtml(artist.avatar) || '👤') : '👤'}</div>`;

            // Construire les cartes d'œuvres
            const worksHTML = artistWorks.length > 0
                ? `<div class="products-grid">
                    ${artistWorks.map(art => `
                        <div class="product-card" onclick="viewProductDetail(${art.id})">
                            <div class="product-image">
                                <span class="product-badge">${escapeHtml(art.badge) || escapeHtml(art.category) || '🎨'}</span>
                                <button class="like-button" onclick="toggleFavorite(event, ${art.id})">
                                    ${(typeof favorites !== 'undefined' && favorites.includes(art.id)) ? '❤️' : '🤍'}
                                </button>
                                <img src="${escapeHtml(art.image_url) || escapeHtml(art.image) || ''}" alt="${escapeHtml(art.title)}"
                                     style="width:100%;height:100%;object-fit:contain;background:rgba(0,0,0,0.2);border-radius:20px;" loading="lazy"
                                     onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22400%22%3E%3Crect fill=%22%23ddd%22 width=%22400%22 height=%22400%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2248%22%3E🎨%3C/text%3E%3C/svg%3E'">
                            </div>
                            <div class="product-info">
                                <div class="product-title">${escapeHtml(art.title)}</div>
                                <div class="product-artist">par ${escapeHtml(art.artist_name) || escapeHtml(artistName)}</div>
                                <div class="product-footer">
                                    <div class="product-price">${formatPrice(art.price || 0)}</div>
                                    <button class="add-cart-btn" onclick="addToCart(event, ${art.id})">+ Panier</button>
                                </div>
                            </div>
                        </div>
                    `).join('')}
                   </div>`
                : `<div style="text-align:center;padding:50px;background:rgba(255,255,255,0.08);border-radius:20px;border:2px dashed rgba(255,255,255,0.2);">
                       <div style="font-size:60px;margin-bottom:15px;">🎨</div>
                       <p style="font-size:18px;font-weight:600;margin-bottom:8px;">Aucune œuvre disponible</p>
                       <p style="opacity:0.7;">Cet artiste n'a pas encore publié d'œuvres.</p>
                   </div>`;

            _arkylArtistUiStyle();
            container.innerHTML = `
                <div class="artist-detail">
                    <div class="artist-detail-header">
                        ${avatarDisplay}
                        <h1 class="artist-detail-name">${escapeHtml(artistName)}</h1>
                        <p class="artist-detail-specialty">${artist ? (escapeHtml(artist.specialty) || 'Artiste') : 'Artiste'}</p>
                        <div style="display:flex;gap:10px;justify-content:center;margin-top:15px;">
                            ${!isOwnProfile ? `<button class="btn follow-artist-btn" id="followBtn-${artistName.replace(/\s+/g, '-')}" onclick="toggleFollowArtist('${escapeJsAttr(artistName)}')" ${isFollowingArtist(artistName) ? 'data-following="true"' : ''}>
                                ${isFollowingArtist(artistName) ? '✓ Abonné' : '+ Suivre'}
                            </button>` : ''}
                            ${isOwnProfile ? `<button class="btn-edit-artist-profile" onclick="openArtistEditModal()">✏️ Modifier mon profil</button>` : ''}
                        </div>
                        ${isOwnProfile
                            ? `<p class="follow-hint">👥 Les visiteurs voient ici un bouton « Suivre ». Vos abonnés reçoivent une notification à chaque nouvelle œuvre que vous publiez.</p>`
                            : `<p class="follow-hint" id="followHint-${artistName.replace(/\s+/g, '-')}">${_arkylFollowHint(isFollowingArtist(artistName))}</p>`}
                    </div>

                    <div class="artist-stats">
                        <div class="artist-stat">
                            <div class="artist-stat-value">${artistWorks.length}</div>
                            <div class="artist-stat-label">Œuvres</div>
                        </div>
                        <div class="artist-stat">
                            <div class="artist-stat-value" data-followers-of="${escapeHtml(artistName)}">…</div>
                            <div class="artist-stat-label">Abonnés</div>
                        </div>
                    </div>

                    ${artist && artist.bio ? `
                    <div class="artist-bio">
                        <h3 style="margin-bottom:15px;">📖 Biographie</h3>
                        <p>${escapeHtml(artist.bio)}</p>
                    </div>` : ''}

                    <div class="artist-artworks-section">
                        <h2 class="section-heading">🎨 ${isOwnProfile ? 'Mes œuvres disponibles' : 'Œuvres disponibles'} (${artistWorks.length})</h2>
                        ${worksHTML}
                    </div>
                </div>
            `;

            // Nombre réel d'abonnés + état du bouton, depuis le serveur
            fetch(`${FOLLOW_API}?action=status&artist_name=${encodeURIComponent(artistName)}&t=${Date.now()}`)
                .then(r => r.json())
                .then(d => setFollowUI(artistName, !!(d.success && d.following), d.success ? d.followers : 0))
                .catch(() => setFollowUI(artistName, isFollowingArtist(artistName), 0));
        }

        // ==================== ARTISTS FOLLOWING SYSTEM ====================
        // Le SERVEUR fait foi (api_toggle_follow.php) : l'artiste voit ses abonnés et ceux-ci sont
        // prévenus de ses nouvelles œuvres. La liste locale sert seulement à l'affichage rapide.
        var FOLLOW_API = '/api_toggle_follow.php';

        function getFollowedArtists() {
            return safeStorage.get('arkyl_followed_artists', []);
        }

        function saveFollowedArtists(artists) {
            safeStorage.set('arkyl_followed_artists', artists);
        }

        function isFollowingArtist(artistName) {
            const followed = getFollowedArtists();
            return followed.some(a => a.name === artistName);
        }

        async function followApi(action, artistName) {
            const r = await fetch(FOLLOW_API, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, artist_name: artistName })
            });
            const d = await r.json().catch(() => null);
            if (!d || !d.success) throw new Error((d && (d.error || d.message)) || 'erreur du serveur');
            return d;
        }

        /** Texte sous le bouton « Suivre » du profil d'un artiste. */
        function _arkylFollowHint(following) {
            return following
                ? '🔔 Vous recevrez une notification à chaque nouvelle œuvre de cet artiste.'
                : '🔔 Suivez cet artiste : vous recevrez une notification à chaque nouvelle œuvre.';
        }

        /** Met à jour le bouton « Suivre » et le compteur d'abonnés affichés pour cet artiste. */
        function setFollowUI(artistName, following, followers) {
            const hint = document.getElementById('followHint-' + artistName.replace(/\s+/g, '-'));
            if (hint) hint.textContent = _arkylFollowHint(following);
            const btn = document.getElementById('followBtn-' + artistName.replace(/\s+/g, '-'));
            if (btn) {
                btn.disabled = false;
                btn.style.transform = '';
                btn.innerHTML = following ? '✓ Abonné' : '+ Suivre';
                if (following) btn.setAttribute('data-following', 'true'); else btn.removeAttribute('data-following');
            }
            updateFollowButton(artistName, following);
            if (typeof followers === 'number') {
                document.querySelectorAll('[data-followers-of]').forEach(el => {
                    if (el.getAttribute('data-followers-of') === artistName) el.textContent = followers.toLocaleString('fr-FR');
                });
            }
        }

        function _specialtyText(sp) {
            if (Array.isArray(sp)) return sp.join(', ');
            if (typeof sp === 'string' && sp.trim().startsWith('[')) { try { return JSON.parse(sp).join(', '); } catch (e) {} }
            return sp || '';
        }

        /** Fiche locale d'un artiste suivi (affichage de « Mes artistes »). */
        async function _followedProfile(artistName) {
            const data = artistsData[artistName] || {};
            let prof = null;
            try {
                const r = await fetch(`/api_modifier_profil.php?artist_name=${encodeURIComponent(artistName)}&t=${Date.now()}`);
                const j = await r.json();
                if (j.success && j.artist) prof = j.artist;
            } catch (e) { /* profil minimal */ }
            const av = prof && prof.avatar;
            return {
                name: artistName,
                avatar: (av && !/^(data:|http)/.test(av)) ? av : (data.avatar || '👨🏿‍🎨'),
                specialty: _specialtyText(prof && prof.specialty) || data.specialty || 'Artiste',
                artworksCount: (prof && prof.artworks_count) || 0,
                followedAt: new Date().toISOString(),
                bio: (prof && prof.bio) || data.bio || '',
                profile_image: (av && /^(data:|http)/.test(av)) ? av : (data.profileImage || null),
                avatar_style: (prof && prof.avatar_style) || 'slices'
            };
        }

        async function toggleFollowArtist(artistName) {
            if (isFollowingArtist(artistName)) {
                await unfollowArtistWithAnimation(artistName);
            } else {
                await followArtist(artistName);
            }
        }

        async function followArtist(artistName) {
            if (!currentUser) {
                showToast('🔐 Connectez-vous pour suivre un artiste');
                setTimeout(() => {
                    const googleBtn = document.getElementById('googleLoginBtn');
                    if (googleBtn) googleBtn.click();
                }, 800);
                return;
            }
            const btn = document.getElementById('followBtn-' + artistName.replace(/\s+/g, '-'));
            if (btn) { btn.disabled = true; btn.style.transform = 'scale(0.95)'; btn.innerHTML = '⏳ Abonnement...'; }
            let d;
            try {
                d = await followApi('follow', artistName);
            } catch (e) {
                showToast('❌ Abonnement impossible : ' + e.message);
                setFollowUI(artistName, isFollowingArtist(artistName));
                return;
            }
            const followed = getFollowedArtists().filter(a => a.name !== artistName);
            followed.push(await _followedProfile(artistName));
            saveFollowedArtists(followed);
            setFollowUI(artistName, true, d.followers);
            showToast(`✅ Vous suivez ${artistName} : vous serez prévenu(e) de ses nouvelles œuvres.`);
            addNotification('Nouvel abonnement', `Vous suivez maintenant ${artistName}`);
            // Pour être prévenu même l'application fermée : proposer les notifications sur ce téléphone
            if (window.ArkylPush && window.ArkylPush.state() === 'default') window.ArkylPush.suggest();
        }

        async function unfollowArtistWithAnimation(artistName) {
            const btn = document.getElementById('followBtn-' + artistName.replace(/\s+/g, '-'));
            if (btn) { btn.disabled = true; btn.style.transform = 'scale(0.95)'; btn.innerHTML = '⏳ Désabonnement...'; }
            await unfollowArtist(artistName);
        }

        async function unfollowArtist(artistName) {
            let d;
            try {
                d = await followApi('unfollow', artistName);
            } catch (e) {
                showToast('❌ Désabonnement impossible : ' + e.message);
                setFollowUI(artistName, isFollowingArtist(artistName));
                return;
            }
            saveFollowedArtists(getFollowedArtists().filter(a => a.name !== artistName));
            setFollowUI(artistName, false, d.followers);
            showToast(`❌ Vous ne suivez plus ${artistName}`);
            addNotification('Désabonnement', `Vous ne suivez plus ${artistName}`);
            window._allCards = null;
            window._currentPage = 0;
            const currentPage = document.querySelector('.page.active');
            if (currentPage && currentPage.id === 'myArtistsPage') renderMyArtistsPage();
        }

        /**
         * À la connexion : la liste locale reprend les abonnements du serveur, et les anciens
         * abonnements gardés seulement sur ce téléphone sont enregistrés sur le serveur.
         */
        async function syncFollowedArtists() {
            if (!currentUser) return;
            try {
                const d = await (await fetch(`${FOLLOW_API}?action=mine&t=${Date.now()}`)).json();
                if (!d.success) return;
                const server = d.artists || [];
                const local = getFollowedArtists();
                const onServer = new Set(server.map(a => (a.name || '').toLowerCase()));
                const migrated = [];
                for (const a of local) {
                    if (a && a.name && !onServer.has(a.name.toLowerCase())) {
                        try { await followApi('follow', a.name); migrated.push(a); } catch (e) { /* artiste introuvable : ignoré */ }
                    }
                }
                const byName = new Map(local.filter(a => a && a.name).map(a => [a.name.toLowerCase(), a]));
                const merged = server.map(a => byName.get((a.name || '').toLowerCase()) || {
                    name: a.name, avatar: '👨🏿‍🎨', specialty: _specialtyText(a.specialty) || 'Artiste', artworksCount: 0,
                    followedAt: a.created_at, bio: '', profile_image: a.avatar_url || null, avatar_style: a.avatar_style || 'slices'
                });
                saveFollowedArtists(merged.concat(migrated));
            } catch (e) { /* hors ligne : on garde la liste locale */ }
        }

        function updateFollowButton(artistName, isFollowing) {
            // Find all follow buttons for this artist and update them
            const buttons = document.querySelectorAll(`[data-artist="${artistName}"]`);
            buttons.forEach(btn => {
                if (isFollowing) {
                    btn.textContent = '✓ Abonné';
                    btn.style.background = 'rgba(76, 175, 80, 0.2)';
                    btn.style.borderColor = '#4CAF50';
                    btn.onclick = () => unfollowArtist(artistName);
                } else {
                    btn.textContent = '+ Suivre';
                    btn.style.background = 'linear-gradient(135deg,var(--terre-cuite),var(--terre-sombre))';
                    btn.style.borderColor = 'transparent';
                    btn.onclick = () => followArtist(artistName);
                }
            });
        }


        function buildMiniAvatar(artist, size, shape) {
            // shape: 'circle' pour les petits formats, sinon utilise le style de l'artiste
            const img = artist.profile_image;
            const style = artist.avatar_style || 'slices';
            const fallback = `<div style="font-size:${Math.round(size*0.45)}px;display:flex;align-items:center;justify-content:center;width:100%;height:100%;">${escapeHtml(artist.avatar) || '🎨'}</div>`;

            if (!img || img === 'undefined') return fallback;

            if (shape === 'circle' || style === 'circle') {
                return `<img loading="lazy" src="${escapeHtml(img)}" alt="${escapeHtml(artist.name)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" onerror="this.parentElement.innerHTML='${escapeJsAttr(artist.avatar) || '🎨'}'">`;
            }

            if (style === 'slices') {
                const cfg = SLICE_CONFIG.slices;
                const slices = cfg.map((s, i) => {
                    const h = s.hPct + '%';
                    const alignSelf = s.hPct === 100 ? 'stretch' : s.vAlign;
                    return `<div style="flex:1;border-radius:2px;background-image:url('${escapeHtml(img)}');background-position:${s.xPos}% center;background-size:${cfg.length * 110}% auto;height:${h};align-self:${alignSelf};"></div>`;
                }).join('');
                return `<div style="display:flex;flex-direction:row;gap:2px;align-items:stretch;width:100%;height:100%;">${slices}</div>`;
            }
            if (style === 'hslices') {
                const cfg = SLICE_CONFIG.hslices;
                const slices = cfg.map(s => {
                    const alignSelf = s.wPct === 100 ? 'stretch' : s.hAlign;
                    return `<div style="border-radius:2px;background-image:url('${escapeHtml(img)}');background-position:center ${s.yPos}%;background-size:auto ${cfg.length * 110}%;width:${s.wPct}%;align-self:${alignSelf};flex:1;"></div>`;
                }).join('');
                return `<div style="display:flex;flex-direction:column;gap:2px;align-items:stretch;width:100%;height:100%;">${slices}</div>`;
            }
            if (style === 'diamond') {
                const s2 = Math.round(size * 0.55);
                return `<div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;">
                    <div style="width:${s2}px;height:${s2}px;transform:rotate(45deg);border-radius:4px;overflow:hidden;">
                        <img src="${escapeHtml(img)}" style="width:100%;height:100%;object-fit:cover;transform:rotate(-45deg) scale(1.45);">
                    </div>
                </div>`;
            }
            // square / fallback
            return `<img loading="lazy" src="${escapeHtml(img)}" alt="${escapeHtml(artist.name)}" style="width:100%;height:100%;object-fit:cover;" onerror="this.parentElement.innerHTML='${escapeJsAttr(artist.avatar) || '🎨'}'">`;
        }
        // ═══════════════════════════════════════════════════════
        // SYSTÈME DE POSTS ARTISTE (images/vidéos hors galerie)
        // ═══════════════════════════════════════════════════════

        // Stocker les posts en local + sync serveur
        function getArtistPosts() {
            return safeStorage.get('arkyl_artist_posts', []);
        }
        function saveArtistPostsLocal(posts) {
            safeStorage.set('arkyl_artist_posts', posts);
        }

        async function fetchArtistPostsFromServer() {
            try {
                const _postsUrl = window.POSTS_API || POSTS_API;
                const res = await fetch(_postsUrl + '?action=get&t=' + Date.now());
                if (!res.ok) return null;
                const data = await res.json();
                if (data.success && Array.isArray(data.posts)) {
                    saveArtistPostsLocal(data.posts);
                    return data.posts;
                }
            } catch(e) {
                console.warn('⚠️ Posts: utilisation du cache local');
            }
            return getArtistPosts();
        }

        async function savePostToServer(post) {
            const _postsUrl = window.POSTS_API || POSTS_API;
            try {
                const res = await fetch(_postsUrl + '?action=add', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(post)
                });
                const data = await res.json();
                if (data.success) {
                    // Invalider le cache posts pour forcer un vrai rechargement
                    window._artistPostsCache = null;
                    await fetchArtistPostsFromServer();
                    return data;
                } else {
                    // Erreur serveur explicite — pas de fallback silencieux
                    console.error('❌ Erreur serveur savePostToServer:', data.message);
                    showToast('❌ Erreur serveur : ' + (data.message || 'Publication échouée'));
                    return { success: false, message: data.message };
                }
            } catch(e) {
                console.error('❌ savePostToServer exception:', e);
                showToast('❌ Serveur inaccessible — publication non enregistrée');
                return { success: false, local: true };
            }
        }

        async function deletePostFromServer(postId) {
            // SERVEUR D'ABORD : la publication n'est retirée de cet appareil que si le serveur l'a supprimée
            try {
                const res = await fetch(POSTS_API + '?action=delete', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: postId, artist_id: currentUser?.id || currentUser?.email })
                });
                const data = await res.json().catch(() => null);
                if (!data || !data.success) {
                    showToast('❌ Publication NON supprimée : ' + ((data && (data.error || data.message)) || 'erreur du serveur'));
                    return false;
                }
            } catch(e) {
                showToast('❌ Serveur inaccessible — publication non supprimée');
                return false;
            }
            const posts = getArtistPosts().filter(p => p.id !== postId);
            saveArtistPostsLocal(posts);
            return true;
        }

        async function togglePostLike(postId, btn) {
            const key = 'arkyl_post_likes';
            const liked = safeStorage.get(key, []);
            const isLiked = liked.includes(String(postId));
            const delta = isLiked ? -1 : 1;

            // Mise à jour locale immédiate (feedback instantané)
            const newLiked = isLiked
                ? liked.filter(id => id !== String(postId))
                : [...liked, String(postId)];
            safeStorage.set(key, newLiked);

            const posts = getArtistPosts();
            const post = posts.find(p => String(p.id) === String(postId));
            if (post) {
                post.likes = Math.max(0, (post.likes || 0) + delta);
                saveArtistPostsLocal(posts);
                if (window._allPosts && window._allPosts[String(postId)]) {
                    window._allPosts[String(postId)].likes = post.likes;
                }
            }
            if (btn) {
                const count = post?.likes || 0;
                btn.innerHTML = (!isLiked ? '❤️' : '🤍') +
                    (count > 0 ? `<span style="font-size:11px;color:rgba(255,255,255,0.6);margin-left:2px;">${count}</span>` : '');
            }

            // Sync serveur — like réel partagé entre tous les clients
            try {
                const res = await fetch(POSTS_API + '?action=like', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: postId, delta })
                });
                const data = await res.json();
                if (data.success && Array.isArray(data.posts)) {
                    saveArtistPostsLocal(data.posts);
                    const serverPost = data.posts.find(p => String(p.id) === String(postId));
                    if (serverPost && btn) {
                        const realCount = serverPost.likes || 0;
                        btn.innerHTML = (!isLiked ? '❤️' : '🤍') +
                            (realCount > 0 ? `<span style="font-size:11px;color:rgba(255,255,255,0.6);margin-left:2px;">${realCount}</span>` : '');
                        if (window._allPosts && window._allPosts[String(postId)]) {
                            window._allPosts[String(postId)].likes = realCount;
                        }
                    }
                }
            } catch(e) {
                console.warn('Like non synchronisé avec le serveur:', e);
            }
        }

        function isPostLiked(postId) {
            return safeStorage.get('arkyl_post_likes', []).includes(postId);
        }

        // Ouvre la modale de création de post
        function openCreatePostModal() {
            window._postSelectedFiles = []; // tableau des fichiers sélectionnés
            let modal = document.getElementById('createPostModal');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'createPostModal';
                modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.8);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
                document.body.appendChild(modal);
            }
            modal.innerHTML = `
                <div style="background:#1a1a2e;border:1px solid rgba(212,175,55,0.35);border-radius:20px;padding:24px;max-width:480px;width:100%;color:white;font-family:'Inter',sans-serif;max-height:92vh;overflow-y:auto;">
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;">
                        <h3 style="margin:0;font-size:18px;color:#d4af37;">📸 Nouvelle publication</h3>
                        <button onclick="document.getElementById('createPostModal').remove()"
                            style="background:none;border:none;color:rgba(255,255,255,0.5);font-size:22px;cursor:pointer;line-height:1;">×</button>
                    </div>

                    <!-- Zone de drop -->
                    <div id="postDropZone"
                         style="width:100%;min-height:130px;background:rgba(255,255,255,0.04);border:2px dashed rgba(255,255,255,0.2);border-radius:14px;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;margin-bottom:12px;cursor:pointer;transition:border-color 0.2s;box-sizing:border-box;"
                         onclick="document.getElementById('postFileInput').click()"
                         ondragover="event.preventDefault();this.style.borderColor='#d4af37'"
                         ondragleave="this.style.borderColor='rgba(255,255,255,0.2)'"
                         ondrop="handlePostFileDrop(event)">
                        <div style="font-size:32px;">📁</div>
                        <div style="font-size:13px;color:rgba(255,255,255,0.5);">Clique ou glisse tes images / vidéos</div>
                        <div style="font-size:11px;color:rgba(255,255,255,0.3);">Jusqu'à 10 fichiers — JPG, PNG, GIF, MP4, MOV</div>
                    </div>
                    <input type="file" id="postFileInput" accept="image/*,video/*" multiple style="display:none;" onchange="previewPostFiles(this)">

                    <!-- Miniatures des fichiers sélectionnés -->
                    <div id="postThumbsRow" style="display:none;flex-wrap:wrap;gap:8px;margin-bottom:14px;padding:10px;background:rgba(255,255,255,0.04);border-radius:12px;border:1px solid rgba(255,255,255,0.1);"></div>

                    <!-- Légende -->
                    <div style="margin-bottom:14px;">
                        <label style="font-size:12px;opacity:0.6;display:block;margin-bottom:5px;">✍️ Légende (optionnelle)</label>
                        <textarea id="postCaption" rows="3" placeholder="Parlez de cette création..."
                            style="width:100%;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.15);border-radius:10px;padding:10px 14px;color:white;font-size:13px;resize:none;box-sizing:border-box;font-family:inherit;outline:none;"
                            onfocus="this.style.borderColor='rgba(212,175,55,0.5)'"
                            onblur="this.style.borderColor='rgba(255,255,255,0.15)'"></textarea>
                    </div>

                    <!-- Boutons -->
                    <div style="display:flex;gap:10px;">
                        <button onclick="document.getElementById('createPostModal').remove()"
                            style="flex:1;padding:11px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.15);border-radius:10px;color:white;font-size:13px;cursor:pointer;">
                            Annuler
                        </button>
                        <button id="postSubmitBtn" onclick="submitArtistPost()"
                            style="flex:2;padding:11px;background:linear-gradient(135deg,#d4af37,#a07820);border:none;border-radius:10px;color:#000;font-size:13px;font-weight:700;cursor:pointer;">
                            📤 Publier
                        </button>
                    </div>
                </div>`;
            modal.style.display = 'flex';
        }

        function previewPostFile(input) { previewPostFiles(input); } // compat

        function previewPostFiles(input) {
            const files = Array.from(input.files || []).slice(0, 10);
            if (!files.length) return;
            if (!window._postSelectedFiles) window._postSelectedFiles = [];
            // Ajouter sans doublons (par nom+taille)
            files.forEach(f => {
                const key = f.name + f.size;
                if (!window._postSelectedFiles.find(x => x.name + x.size === key)) {
                    window._postSelectedFiles.push(f);
                }
            });
            window._postSelectedFiles = window._postSelectedFiles.slice(0, 10);
            renderPostThumbs();
        }

        function renderPostThumbs() {
            const row = document.getElementById('postThumbsRow');
            const zone = document.getElementById('postDropZone');
            if (!row) return;
            const files = window._postSelectedFiles || [];
            if (!files.length) { row.style.display = 'none'; return; }
            row.style.display = 'flex';
            row.innerHTML = files.map((f, i) => {
                const url = URL.createObjectURL(f);
                const isVid = f.type.startsWith('video/');
                return `<div style="position:relative;width:72px;height:72px;border-radius:10px;overflow:hidden;border:2px solid ${i===0?'#d4af37':'rgba(255,255,255,0.2)'};">
                    ${isVid
                        ? `<video src="${escapeHtml(url)}" style="width:100%;height:100%;object-fit:cover;" muted></video><div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:20px;">🎬</div>`
                        : `<img src="${escapeHtml(url)}" style="width:100%;height:100%;object-fit:cover;">`}
                    ${i===0 ? '<div style="position:absolute;bottom:2px;left:2px;background:#d4af37;color:#000;font-size:8px;font-weight:800;padding:1px 5px;border-radius:6px;">1ère</div>' : ''}
                    <button onclick="event.stopPropagation();removePostFile(${i})"
                        style="position:absolute;top:2px;right:2px;background:rgba(220,53,69,0.85);border:none;border-radius:50%;width:18px;height:18px;color:white;font-size:10px;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;line-height:1;">×</button>
                </div>`;
            }).join('');
            // Bouton ajouter si < 10
            if (files.length < 10) {
                row.innerHTML += `<div onclick="document.getElementById('postFileInput').click()"
                    style="width:72px;height:72px;border-radius:10px;border:2px dashed rgba(255,255,255,0.25);display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer;gap:4px;">
                    <div style="font-size:22px;">+</div>
                    <div style="font-size:9px;color:rgba(255,255,255,0.4);">${files.length}/10</div>
                </div>`;
            }
            // Cacher la zone de drop si au moins 1 fichier
            if (zone) zone.style.display = files.length ? 'none' : 'flex';
        }

        function removePostFile(idx) {
            if (!window._postSelectedFiles) return;
            window._postSelectedFiles.splice(idx, 1);
            renderPostThumbs();
            const zone = document.getElementById('postDropZone');
            if (zone && !window._postSelectedFiles.length) zone.style.display = 'flex';
        }

        function handlePostFileDrop(event) {
            event.preventDefault();
            const files = Array.from(event.dataTransfer.files);
            if (!files.length) return;
            const dt = new DataTransfer();
            files.forEach(f => dt.items.add(f));
            const input = document.getElementById('postFileInput');
            input.files = dt.files;
            previewPostFiles(input);
            const zone = document.getElementById('postDropZone');
            if (zone) zone.style.borderColor = 'rgba(255,255,255,0.2)';
        }

        async function submitArtistPost() {
            const files = window._postSelectedFiles || [];
            const caption = document.getElementById('postCaption')?.value?.trim() || '';

            if (!files.length) {
                showToast('⚠️ Ajoutez au moins une image ou vidéo avant de publier');
                return;
            }

            const btn = document.getElementById('postSubmitBtn');
            if (btn) { btn.disabled = true; btn.textContent = '⏳ Upload en cours...'; }

            // Uploader chaque fichier sur Cloudinary
            const uploadedUrls = [];
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                const isVid = file.type.startsWith('video/');
                if (btn) btn.textContent = `⏳ Upload ${i+1}/${files.length}...`;
                try {
                    // Les photos sont réduites avant l'envoi (plus rapide, et moins de quota Cloudinary) ; les vidéos partent telles quelles
                    const toSend = isVid ? file : await ArkylImages.compress(file, 'post').catch(() => file);
                    const fd = new FormData();
                    fd.append('file', toSend, isVid ? file.name : ('photo.' + (toSend.type === 'image/webp' ? 'webp' : 'jpg')));
                    fd.append('upload_preset', 'arkyl_preset');
                    fd.append('folder', 'arkyl/posts');
                    if (isVid) {
                        fd.append('quality', 'auto:low');
                        fd.append('eager', 'f_mp4,q_auto:low,vc_h264');
                    }
                    const resource = isVid ? 'video' : 'image';
                    const res = await fetch(`https://api.cloudinary.com/v1_1/ddah64j2a/${resource}/upload`, { method: 'POST', body: fd });
                    const data = await res.json();
                    if (data.secure_url) uploadedUrls.push(data.secure_url);
                    else showToast(`⚠️ Fichier ${i+1} non uploadé`);
                } catch(e) {
                    showToast(`⚠️ Erreur upload fichier ${i+1}`);
                }
            }

            if (!uploadedUrls.length) {
                showToast('❌ Aucun fichier uploadé');
                if (btn) { btn.disabled = false; btn.textContent = '📤 Publier'; }
                return;
            }

            const firstFile = files[0];
            const mediaType = firstFile.type.startsWith('video/') ? 'video' : 'image';

            const post = {
                id: 'post_' + Date.now() + '_' + Math.random().toString(36).slice(2,7),
                artist_id: currentUser?.id || currentUser?.googleId || currentUser?.email,
                artist_name: currentUser?.artistName || currentUser?.name || 'Artiste',
                // Recopiée dans la publication seulement si c'est une adresse (jamais une image en base64)
                artist_avatar: /^https?:\/\//.test(currentUser?.avatar || '') ? currentUser.avatar : '',
                media_url: uploadedUrls[0],      // première image (compat)
                media_type: mediaType,
                photos: uploadedUrls,             // toutes les images
                caption: caption,
                likes: 0,
                comments: [],
                created_at: new Date().toISOString()
            };

            const saveResult = await savePostToServer(post);
            if (!saveResult || saveResult.success === false) {
                if (btn) { btn.disabled = false; btn.textContent = '📤 Publier'; }
                return; // toast d'erreur déjà affiché dans savePostToServer
            }
            window._postSelectedFiles = [];
            window._artistPostsCache = null; // invalider le cache
            document.getElementById('createPostModal')?.remove();
            showToast('✅ Publication partagée avec succès !');
            await renderMyArtistsPage();
        }

        async function deleteArtistPost(postId) {
            if (!confirm('Supprimer cette publication ?')) return;
            if (!(await deletePostFromServer(postId))) return;
            showToast('🗑️ Publication supprimée');
            await renderMyArtistsPage();
        }

        async function submitPostComment(postId) {
            // Cherche le champ dans la carte ET dans l'overlay
            const input = document.getElementById('post-comment-' + postId)
                       || document.getElementById('post-detail-comment-' + postId);
            const text = input?.value?.trim();
            if (!text) return;

            const author = currentUser?.name || currentUser?.displayName || 'Visiteur';
            input.value = '';

            // Sync serveur — commentaire visible par tous les clients
            try {
                const res = await fetch(POSTS_API + '?action=comment', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: postId, author, text })
                });
                const data = await res.json();
                if (data.success && Array.isArray(data.posts)) {
                    saveArtistPostsLocal(data.posts);
                    // Mettre à jour window._allPosts
                    data.posts.forEach(p => {
                        if (window._allPosts) window._allPosts[String(p.id)] = p;
                    });
                    showToast('💬 Commentaire publié');

                    // Rafraîchir l'overlay si ouvert
                    const overlay = document.getElementById('postDetailOverlay');
                    if (overlay) {
                        overlay.remove();
                        openPostDetail(postId);
                    } else {
                        await renderMyArtistsPage();
                    }
                    return;
                }
            } catch(e) {
                console.warn('Commentaire non synchronisé avec le serveur:', e);
            }

            // Fallback local si serveur KO
            const posts = getArtistPosts();
            const post = posts.find(p => String(p.id) === String(postId));
            if (post) {
                if (!post.comments) post.comments = [];
                post.comments.push({ author, text, at: new Date().toISOString() });
                saveArtistPostsLocal(posts);
                if (window._allPosts && window._allPosts[String(postId)]) {
                    window._allPosts[String(postId)].comments = post.comments;
                }
            }
            showToast('💬 Commentaire ajouté (hors ligne)');
            const overlay = document.getElementById('postDetailOverlay');
            if (overlay) { overlay.remove(); openPostDetail(postId); }
            else await renderMyArtistsPage();
        }

        // Construit une pin-card pour un POST artiste (pas d'achat)
        function buildPostPinCard(post) {
            // Stocker le post globalement pour openPostDetail
            if (!window._allPosts) window._allPosts = {};
            window._allPosts[String(post.id)] = post;

            const liked = isPostLiked(post.id);
            const isOwner = currentUser?.isArtist &&
                (currentUser?.id === post.artist_id ||
                 currentUser?.googleId === post.artist_id ||
                 currentUser?.email === post.artist_id);

            // Génère un poster depuis Cloudinary (première frame, évite le chargement complet)
            const videoPoster = (post.media_url||'').includes('cloudinary.com')
                ? post.media_url.replace('/video/upload/', '/video/upload/so_0,w_600,f_jpg/').replace(/\.mp4$/, '.jpg')
                : '';
            const postPhotos = (post.photos && Array.isArray(post.photos) && post.photos.length > 0)
                ? post.photos : (post.media_url ? [post.media_url] : []);
            const hasMultiPhotos = postPhotos.length > 1;
            const dotsPost = hasMultiPhotos
                ? `<div style="position:absolute;bottom:8px;left:50%;transform:translateX(-50%);display:flex;gap:4px;z-index:3;">
                    ${postPhotos.map((_,i) => `<div style="width:6px;height:6px;border-radius:50%;background:${i===0?'rgba(255,255,255,0.95)':'rgba(255,255,255,0.4)'};box-shadow:0 1px 3px rgba(0,0,0,0.5);"></div>`).join('')}
                   </div>` : '';
            const mediaBlock = post.media_type === 'video'
                ? `<video src="${escapeHtml(post.media_url)}" poster="${escapeHtml(videoPoster)}" preload="none" style="width:100%;display:block;border-radius:16px 16px 0 0;max-height:340px;object-fit:cover;" controls muted playsinline></video>`
                : `<img loading="lazy" src="${escapeHtml(postPhotos[0])}" alt="Post"
                        style="width:100%;display:block;border-radius:16px 16px 0 0;"
                        onerror="this.parentElement.innerHTML='<div style=&quot;min-height:160px;display:flex;align-items:center;justify-content:center;font-size:60px;background:rgba(255,255,255,0.06);border-radius:16px 16px 0 0;&quot;>🎨</div>'">`;

            return `
            <div style="break-inside:avoid;margin-bottom:14px;background:rgba(212,175,55,0.06);border-radius:16px;border:1.5px solid rgba(212,175,55,0.2);overflow:hidden;transition:transform 0.2s,box-shadow 0.2s;cursor:pointer;"
                 onclick="openPostDetail('${post.id}')"
                 onmouseover="this.style.transform='translateY(-3px)';this.style.boxShadow='0 12px 32px rgba(0,0,0,0.4)'"
                 onmouseout="this.style.transform='';this.style.boxShadow=''">

                <!-- Média + like en haut droite + commentaire en bas -->
                <div style="position:relative;">
                    ${mediaBlock}
                    ${dotsPost}
                    <!-- Like haut droite -->
                    <button id="post-like-btn-${post.id}" onclick="event.stopPropagation();togglePostLike('${post.id}', this)"
                        style="position:absolute;top:10px;right:10px;background:rgba(0,0,0,0.45);backdrop-filter:blur(4px);border:none;border-radius:50%;width:34px;height:34px;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:17px;transition:transform 0.15s;"
                        onmouseover="this.style.transform='scale(1.2)'" onmouseout="this.style.transform=''">
                        ${liked ? '❤️' : '🤍'}${(post.likes||0) > 0 ? `<span style="font-size:10px;color:#fff;margin-left:1px;">${post.likes}</span>` : ''}
                    </button>
                    <!-- Commentaire bas image -->
                    <button onclick="event.stopPropagation();openPostDetail('${post.id}')"
                        style="position:absolute;bottom:10px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.45);backdrop-filter:blur(4px);border:none;border-radius:20px;padding:5px 14px;display:flex;align-items:center;gap:5px;cursor:pointer;font-size:15px;color:white;transition:transform 0.15s;"
                        onmouseover="this.style.transform='translateX(-50%) scale(1.08)'" onmouseout="this.style.transform='translateX(-50%)'">
                        💬 <span style="font-size:11px;color:rgba(255,255,255,0.8);">${(post.comments||[]).length > 0 ? post.comments.length : ''}</span>
                    </button>
                </div>

                <div style="padding:10px 12px 12px;">
                    <!-- Artiste -->
                    <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                        <div style="width:26px;height:26px;border-radius:50%;background:rgba(212,175,55,0.2);display:flex;align-items:center;justify-content:center;font-size:14px;overflow:hidden;flex-shrink:0;">
                            ${post.artist_avatar ? `<img src="${escapeHtml(post.artist_avatar)}" style="width:100%;height:100%;object-fit:cover;">` : '🎨'}
                        </div>
                        <span style="font-size:12px;font-weight:600;color:rgba(255,255,255,0.85);">${escapeHtml(post.artist_name)}</span>
                        <span style="font-size:11px;color:rgba(255,255,255,0.3);margin-left:auto;">${new Date(post.created_at).toLocaleDateString('fr-FR')}</span>
                    </div>

                    ${post.caption ? `<div style="font-size:13px;color:rgba(255,255,255,0.8);margin-bottom:8px;line-height:1.4;">${escapeHtml(post.caption)}</div>` : ''}


                </div>
            </div>`;
        }


        // ==================== OVERLAY DETAIL POST  ====================
        window.openPostDetail = function(postId) {
            const post = (window._allPosts || {})[String(postId)];
            if (!post) return;

            const existing = document.getElementById('postDetailOverlay');
            if (existing) existing.remove();

            const liked = isPostLiked(post.id);
            const likesCount = post.likes || 0;

            const videoPoster = (post.media_url||'').includes('cloudinary.com')
                ? post.media_url.replace('/video/upload/', '/video/upload/so_0,w_800,f_jpg/').replace(/\.mp4$/, '.jpg')
                : '';

            const detailPhotos = (post.photos && Array.isArray(post.photos) && post.photos.length > 0)
                ? post.photos : (post.media_url ? [post.media_url] : []);
            const detailHasMany = detailPhotos.length > 1;
            const detailCarId = 'pdCar_' + post.id;

            const mediaBlock = post.media_type === 'video'
                ? `<video src="${escapeHtml(post.media_url)}" poster="${escapeHtml(videoPoster)}" preload="metadata"
                        style="width:100%;max-height:70vh;object-fit:contain;border-radius:16px;display:block;background:#000;"
                        controls playsinline></video>`
                : `<div id="${detailCarId}" style="position:relative;overflow:hidden;border-radius:16px;background:#111;">
                    <div id="${detailCarId}_track" style="display:flex;transition:transform 0.3s ease;">
                        ${detailPhotos.map(p => `<div style="flex:0 0 100%;"><img src="${p}" alt="Post" style="width:100%;max-height:70vh;object-fit:contain;display:block;" onerror="this.style.minHeight='200px'"></div>`).join('')}
                    </div>
                    ${detailHasMany ? `
                        <button onclick="pdCarPrev_${post.id}()" style="position:absolute;left:8px;top:50%;transform:translateY(-50%);background:rgba(0,0,0,0.5);border:none;color:white;width:34px;height:34px;border-radius:50%;font-size:20px;cursor:pointer;display:flex;align-items:center;justify-content:center;">‹</button>
                        <button onclick="pdCarNext_${post.id}()" style="position:absolute;right:8px;top:50%;transform:translateY(-50%);background:rgba(0,0,0,0.5);border:none;color:white;width:34px;height:34px;border-radius:50%;font-size:20px;cursor:pointer;display:flex;align-items:center;justify-content:center;">›</button>
                        <div id="${detailCarId}_counter" style="position:absolute;bottom:8px;right:10px;background:rgba(0,0,0,0.55);color:white;font-size:11px;font-weight:700;padding:2px 8px;border-radius:10px;">1 / ${detailPhotos.length}</div>
                    ` : ''}
                   </div>`;

            const commentsHTML = (post.comments && post.comments.length > 0)
                ? post.comments.map(c => `
                    <div style="padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.06);font-size:13px;color:rgba(255,255,255,0.75);">
                        <span style="font-weight:700;color:#d4af37;margin-right:6px;">${escapeHtml(c.author) || 'Anonyme'}</span>${escapeHtml(c.text) || ''}
                    </div>`).join('')
                : `<div style="font-size:13px;color:rgba(255,255,255,0.3);padding:8px 0;">Aucun commentaire pour l'instant.</div>`;

            const overlay = document.createElement('div');
            overlay.id = 'postDetailOverlay';
            overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.88);display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;padding:20px 16px 40px;';
            overlay.innerHTML = `
                <div style="background:linear-gradient(135deg,#1a1a2e 0%,#16213e 100%);border-radius:20px;border:1.5px solid rgba(212,175,55,0.25);width:100%;max-width:560px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.7);margin:auto;">

                    <!-- Header artiste -->
                    <div style="display:flex;align-items:center;gap:12px;padding:16px;border-bottom:1px solid rgba(255,255,255,0.08);">
                        <div style="width:42px;height:42px;border-radius:50%;background:rgba(212,175,55,0.2);border:2px solid rgba(212,175,55,0.4);display:flex;align-items:center;justify-content:center;font-size:20px;overflow:hidden;flex-shrink:0;">
                            ${post.artist_avatar ? `<img src="${escapeHtml(post.artist_avatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">` : '🎨'}
                        </div>
                        <div>
                            <div style="font-weight:700;font-size:15px;color:#fff;">${escapeHtml(post.artist_name) || 'Artiste'}</div>
                            <div style="font-size:11px;color:rgba(255,255,255,0.4);">${new Date(post.created_at).toLocaleDateString('fr-FR', {day:'numeric',month:'long',year:'numeric'})}</div>
                        </div>
                        <button onclick="document.getElementById('postDetailOverlay').remove()"
                            style="margin-left:auto;background:rgba(255,255,255,0.08);border:none;border-radius:50%;width:36px;height:36px;color:white;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;">✕</button>
                    </div>

                    <!-- Média -->
                    <div style="padding:16px;background:#0f0f1e;">${mediaBlock}</div>

                    <!-- Contenu -->
                    <div style="padding:16px;">
                        ${post.caption ? `<p style="font-size:15px;color:rgba(255,255,255,0.9);line-height:1.6;margin:0 0 16px;">${escapeHtml(post.caption)}</p>` : ''}

                        <!-- Actions like/comment -->
                        <div style="display:flex;align-items:center;gap:16px;padding:12px 0;border-top:1px solid rgba(255,255,255,0.08);border-bottom:1px solid rgba(255,255,255,0.08);">
                            <button id="post-detail-like-${post.id}"
                                onclick="togglePostLike('${post.id}', this); const c=document.getElementById('post-like-btn-${post.id}'); if(c){c.innerHTML=this.innerHTML;}"
                                style="background:none;border:none;cursor:pointer;font-size:22px;display:flex;align-items:center;gap:6px;transition:transform 0.15s;"
                                onmouseover="this.style.transform='scale(1.2)'" onmouseout="this.style.transform=''">
                                ${liked ? '❤️' : '🤍'}<span style="font-size:14px;color:rgba(255,255,255,0.6);">${likesCount > 0 ? likesCount : ''}</span>
                            </button>
                            <span style="font-size:14px;color:rgba(255,255,255,0.5);">💬 ${(post.comments||[]).length} commentaire${(post.comments||[]).length !== 1 ? 's' : ''}</span>
                        </div>

                        <!-- Commentaires -->
                        <div style="margin-top:14px;max-height:180px;overflow-y:auto;">${commentsHTML}</div>

                        <!-- Saisir commentaire -->
                        <div style="display:flex;gap:8px;align-items:center;margin-top:14px;">
                            <input type="text" id="post-detail-comment-${post.id}" placeholder="Ajouter un commentaire..."
                                style="flex:1;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.15);border-radius:24px;padding:10px 16px;color:white;font-size:13px;outline:none;"
                                onkeydown="if(event.key==='Enter'){submitPostComment('${post.id}');}" onclick="event.stopPropagation()">
                            <button onclick="submitPostComment('${post.id}')"
                                style="background:rgba(212,175,55,0.2);border:1px solid rgba(212,175,55,0.4);border-radius:24px;padding:10px 16px;color:#d4af37;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;">Envoyer</button>
                        </div>
                    </div>
                </div>
            `;

            // Fermer en cliquant hors du contenu
            overlay.addEventListener('click', function(e) {
                if (e.target === overlay) overlay.remove();
            });

            document.body.appendChild(overlay);

            // Carousel post-détail
            if (post.media_type !== 'video' && detailHasMany) {
                let _pdIdx = 0;
                const goTo = (idx) => {
                    _pdIdx = Math.max(0, Math.min(detailPhotos.length - 1, idx));
                    const track = document.getElementById(detailCarId + '_track');
                    if (track) track.style.transform = 'translateX(-' + (_pdIdx * 100) + '%)';
                    const ctr = document.getElementById(detailCarId + '_counter');
                    if (ctr) ctr.textContent = (_pdIdx + 1) + ' / ' + detailPhotos.length;
                };
                window['pdCarPrev_' + post.id] = () => goTo(_pdIdx - 1);
                window['pdCarNext_' + post.id] = () => goTo(_pdIdx + 1);
                // Swipe tactile
                let _tx = null;
                overlay.addEventListener('touchstart', e => { _tx = e.touches[0].clientX; }, { passive: true });
                overlay.addEventListener('touchend', e => {
                    if (_tx === null) return;
                    const dx = e.changedTouches[0].clientX - _tx;
                    if (Math.abs(dx) > 40) dx < 0 ? goTo(_pdIdx + 1) : goTo(_pdIdx - 1);
                    _tx = null;
                });
            }
        };

        // ==================== OVERLAY IMAGE PINTEREST  ====================
        window._artistOverlayWorks = [];

        function openArtistImageOverlay(workId) {
            const allWorks = window._artistOverlayWorks;
            const work = allWorks.find(w => String(w.id) === String(workId));
            if (!work) return;

            const similar = (window.toutesLesOeuvres || allWorks)
                .filter(w => String(w.id) !== String(workId) && !w.is_sold)
                .filter(w => {
                    const sameArtist = (w.artist_name||w.artist||'') === (work.artist_name||work.artist||'');
                    const sameCat = (w.category||w.categorie||'') === (work.category||work.categorie||'');
                    return sameArtist || sameCat;
                }).slice(0, 12);

            const existing = document.getElementById('artistPinOverlay');
            if (existing) existing.remove();

            const overlay = document.createElement('div');
            overlay.id = 'artistPinOverlay';
            overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:linear-gradient(160deg,#fafaf8 0%,#f4f1ec 40%,#eee8df 100%);overflow-y:auto;-webkit-overflow-scrolling:touch;';

            const imgSrc = work.image_url || work.image || '';
            const artistName = work.artist_name || work.artist || 'Artiste';
            const isSL = typeof isSociallyLiked === 'function' && isSociallyLiked(work.id);

            // Fonction pour télécharger l'image
            const downloadImage = () => {
                const link = document.createElement('a');
                link.href = imgSrc;
                link.download = `${work.title || 'oeuvre'}_${artistName}.jpg`;
                link.target = '_blank';
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                showToast('📥 Téléchargement démarré');
            };

            const simHTML = similar.length > 0 ? `
                <div style="padding:0 0 40px;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:2px;color:rgba(0,0,0,0.3);margin-bottom:12px;padding:0 16px;">Similaires</div>
                    <div style="column-count:2;column-gap:6px;padding:0 16px;">
                        ${similar.map(s => {
                            const si = s.image_url||s.image||'';
                            return si ? `<div style="break-inside:avoid;margin-bottom:6px;border-radius:10px;overflow:hidden;cursor:pointer;" onclick="openArtistImageOverlay(${s.id})">
                                <img loading="lazy" src="${si}" alt="${escapeHtml(s.title)||''}" style="width:100%;height:auto;display:block;border-radius:10px;" onerror="this.style.minHeight='80px'">
                            </div>` : '';
                        }).join('')}
                    </div>
                </div>` : '';

            // Carousel multi-photos
            const photos = (work.photos && Array.isArray(work.photos) && work.photos.length > 0)
                ? work.photos.filter(Boolean)
                : (imgSrc ? [imgSrc] : []);
            const hasMany = photos.length > 1;

            const carouselId = 'pinCarousel_' + work.id;

            const thumbsHTML = hasMany ? `
                <div style="display:flex;gap:8px;overflow-x:auto;padding:10px 16px 4px;scrollbar-width:none;">
                    ${photos.map((p, i) => `
                        <div onclick="pinGoTo_${work.id}(${i})"
                             id="pinThumb_${work.id}_${i}"
                             style="flex-shrink:0;width:60px;height:60px;border-radius:8px;overflow:hidden;cursor:pointer;border:2px solid ${i===0?'#d4af37':'rgba(0,0,0,0.15)'};transition:border-color 0.2s;">
                            <img src="${p}" style="width:100%;height:100%;object-fit:cover;" loading="lazy">
                        </div>`).join('')}
                </div>` : '';

            overlay.innerHTML = `
                <div style="position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 16px;background:rgba(255,255,255,0.88);backdrop-filter:blur(20px);border-bottom:1px solid rgba(0,0,0,0.07);box-shadow:0 1px 8px rgba(0,0,0,0.06);">
                    <button onclick="document.getElementById('artistPinOverlay').remove()"
                        style="background:rgba(0,0,0,0.07);border:none;color:#333;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:all 0.2s;"
                        onmouseover="this.style.background='rgba(0,0,0,0.13)'"
                        onmouseout="this.style.background='rgba(0,0,0,0.07)'">←</button>
                    <button onclick="document.getElementById('artistPinOverlay').remove();navigateTo('home');setTimeout(()=>{ if(typeof afficherOeuvresFiltrees==='function'){ window.currentArtistFilter='${escapeHtml(artistName)}'; afficherOeuvresFiltrees(); } if(typeof showToast==='function') showToast('🎨 Galerie de ${escapeHtml(artistName)}'); },100);"
                        style="background:transparent;border:none;font-size:13px;font-weight:600;color:#2a2a2a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;text-align:center;cursor:pointer;padding:8px 12px;border-radius:20px;transition:all 0.2s;"
                        onmouseover="this.style.background='rgba(0,0,0,0.06)';this.style.color='#b8962e'"
                        onmouseout="this.style.background='transparent';this.style.color='#2a2a2a'"
                        title="Voir la galerie de ${escapeHtml(artistName)}">${escapeHtml(artistName)}</button>
                    <button onclick="toggleSocialLike(event,${work.id},this)"
                        style="background:rgba(0,0,0,0.07);border:none;border-radius:50%;width:36px;height:36px;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:all 0.2s;"
                        onmouseover="this.style.background='rgba(0,0,0,0.13)'"
                        onmouseout="this.style.background='rgba(0,0,0,0.07)'">
                        ${isSL ? '❤️' : '🤍'}
                    </button>
                </div>

                <!-- Carousel principal -->
                <div id="${carouselId}" style="position:relative;background:#f0ede8;overflow:hidden;">
                    <div id="${carouselId}_track" style="display:flex;transition:transform 0.3s ease;will-change:transform;">
                        ${photos.map(p => `
                            <div style="flex:0 0 100%;width:100%;">
                                <img src="${p}" alt="${escapeHtml(work.title)||''}"
                                     style="width:100%;max-height:72vh;object-fit:contain;display:block;"
                                     onerror="this.style.minHeight='200px'">
                            </div>`).join('')}
                    </div>
                    ${hasMany ? `
                        <button onclick="pinPrev_${work.id}()"
                            style="position:absolute;left:10px;top:50%;transform:translateY(-50%);background:rgba(0,0,0,0.45);border:none;color:white;width:38px;height:38px;border-radius:50%;font-size:22px;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2;">‹</button>
                        <button onclick="pinNext_${work.id}()"
                            style="position:absolute;right:10px;top:50%;transform:translateY(-50%);background:rgba(0,0,0,0.45);border:none;color:white;width:38px;height:38px;border-radius:50%;font-size:22px;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2;">›</button>
                        <div id="${carouselId}_counter" style="position:absolute;bottom:10px;right:12px;background:rgba(0,0,0,0.5);color:white;font-size:11px;font-weight:700;padding:3px 9px;border-radius:12px;">1 / ${photos.length}</div>
                    ` : ''}
                </div>

                <!-- Miniatures -->
                ${thumbsHTML}

                <div style="padding:14px 16px 18px;display:flex;gap:10px;align-items:center;">
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:15px;font-weight:700;color:#1a1a1a;margin-bottom:3px;line-height:1.3;">${escapeHtml(work.title)||'Sans titre'}</div>
                        <div style="font-size:12px;color:rgba(0,0,0,0.45);">par ${escapeHtml(artistName)}</div>
                    </div>
                    <button onclick="document.getElementById('artistPinOverlay').remove();viewProductDetailFromAPI(${work.id});"
                        style="flex-shrink:0;background:linear-gradient(135deg,#d4af37,#b8962e);border:none;color:#1a1a1a;padding:10px 16px;border-radius:22px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;transition:all 0.2s;"
                        onmouseover="this.style.transform='translateY(-2px)';this.style.boxShadow='0 6px 20px rgba(212,175,55,0.4)'"
                        onmouseout="this.style.transform='';this.style.boxShadow=''">
                        💳 Procédure d'achat
                    </button>
                </div>
                ${simHTML}
            `;

            // Fonctions carousel
            let _pinIdx = 0;
            window['pinGoTo_' + work.id] = function(idx) {
                _pinIdx = Math.max(0, Math.min(photos.length - 1, idx));
                const track = document.getElementById(carouselId + '_track');
                if (track) track.style.transform = 'translateX(-' + (_pinIdx * 100) + '%)';
                const counter = document.getElementById(carouselId + '_counter');
                if (counter) counter.textContent = (_pinIdx + 1) + ' / ' + photos.length;
                // Highlight miniature active
                photos.forEach((_, i) => {
                    const th = document.getElementById('pinThumb_' + work.id + '_' + i);
                    if (th) th.style.borderColor = i === _pinIdx ? '#d4af37' : 'rgba(0,0,0,0.15)';
                });
            };
            window['pinPrev_' + work.id] = function() { window['pinGoTo_' + work.id](_pinIdx - 1); };
            window['pinNext_' + work.id] = function() { window['pinGoTo_' + work.id](_pinIdx + 1); };

            // Swipe tactile
            let _pinTouchX = null;
            overlay.addEventListener('touchstart', e => { _pinTouchX = e.touches[0].clientX; }, { passive: true });
            overlay.addEventListener('touchend', e => {
                if (_pinTouchX === null) return;
                const dx = e.changedTouches[0].clientX - _pinTouchX;
                if (Math.abs(dx) > 40) dx < 0 ? window['pinNext_' + work.id]() : window['pinPrev_' + work.id]();
                _pinTouchX = null;
            });
            document.body.appendChild(overlay);
            const esc = (e) => { if(e.key==='Escape') { overlay.remove(); document.removeEventListener('keydown',esc); } };
            document.addEventListener('keydown', esc);
        }

        // ── Injection dynamique de l'onglet "Mon Espace Artiste" dans la barre de tabs ──
        function _injectMonEspaceTab() {
            if (document.getElementById('tab-mon-espace')) return; // déjà injecté

            // Trouver la barre de tabs (cherche les boutons artist-tab existants)
            const existingTabs = document.querySelectorAll('.artist-tab');
            if (!existingTabs.length) return;

            const tabBar = existingTabs[existingTabs.length - 1].parentElement;
            if (!tabBar) return;

            // Séparateur vertical
            const sep = document.createElement('span');
            sep.style.cssText = 'display:inline-block;width:1px;height:18px;background:rgba(255,255,255,0.2);margin:0 2px;vertical-align:middle;';
            tabBar.appendChild(sep);

            // Onglet Mon Espace
            const btn = document.createElement('button');
            btn.id = 'tab-mon-espace';
            btn.className = 'artist-tab';
            btn.setAttribute('data-tab', 'myspace');
            btn.onclick = function() { switchArtistTab('myspace'); };

            if (currentUser && currentUser.isArtist) {
                btn.innerHTML = '🎭 Mon Espace';
                btn.style.cssText = 'background:linear-gradient(135deg,rgba(212,175,55,0.25),rgba(184,150,46,0.15));' +
                    'border:none;border-bottom:2.5px solid #d4af37;' +
                    'color:#ffe066;font-size:14px;font-weight:700;cursor:pointer;padding:10px 16px;' +
                    'border-radius:0;letter-spacing:0.3px;transition:all 0.2s;white-space:nowrap;' +
                    'text-shadow:0 0 8px rgba(255,215,0,0.4);';
                btn.onmouseover = function() { this.style.color = '#fff'; };
                btn.onmouseout  = function() { this.style.color = '#ffe066'; };
                tabBar.appendChild(btn);
            }
            // Si non-artiste : pas d'onglet visible
        }

                async function renderMyArtistsPage() {
            // ── Injecter l'onglet "Mon Espace" si artiste connecté ──
            _injectMonEspaceTab();

            const followed = getFollowedArtists();
            const emptyState = document.getElementById('emptyArtistsState');
            const carousel = document.getElementById('followedArtistsCarousel');
            const loopsFeed = document.getElementById('artistsLoopsFeed');


            // Show/hide empty state
            if (followed.length === 0) {
                emptyState.style.display = 'block';
                (document.getElementById('followedArtistsSection')||{style:{display:''}}).style.display='none';
                document.getElementById('artistsLoopsSection').style.display = 'none';
                return;
            }

            emptyState.style.display = 'none';
            (document.getElementById('followedArtistsSection')||{style:{display:''}}).style.display='block';
            document.getElementById('artistsLoopsSection').style.display = 'block';

            // ── Cache TTL 90s pour éviter les double-fetch à chaque navigation ──
            const ARTWORKS_CACHE_TTL = 90_000;
            const now = Date.now();
            let allProducts = [];

            if (window._artworksCache && (now - window._artworksCache.ts) < ARTWORKS_CACHE_TTL) {
                allProducts = window._artworksCache.products;
            } else {
                try {
                    const response = await fetch('/api_galerie_publique.php?include_sold=1');
                    const contentType = response.headers.get('content-type');
                    if (response.ok && contentType && contentType.includes('application/json')) {
                        const result = await response.json();
                        if (result.success && result.data && result.data.length > 0) {
                            allProducts = result.data.map(art => ({
                                id: art.id,
                                title: art.title,
                                artist: art.artist_name,
                                category: art.category,
                                price: art.price,
                                image_url: art.image_url,
                                photos: art.photos || [art.image_url],
                                emoji: '🎨',
                                description: art.description || '',
                                created_at: art.created_at || '',
                                is_sold: art.is_sold || art.badge === 'Vendu' || false,
                                badge: art.badge || ''
                            }));
                            window._artworksCache = { ts: now, products: allProducts };
                        }
                    }
                } catch (error) {
                    console.log('⚠️ Utilisation des données locales:', error);
                }
                if (allProducts.length === 0) {
                    allProducts = window._artworksCache?.products || getProducts();
                }
            }

            // Render carousel d'avatars (Your Loop)
            // Inject styles once
            if (!document.getElementById('avatar-story-styles')) {
                const s = document.createElement('style');
                s.id = 'avatar-story-styles';
                s.textContent = `
                    .avatar-story-item{display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;flex-shrink:0;transition:transform 0.2s;}
                    .avatar-story-item:hover{transform:scale(1.08);}
                    .avatar-story-ring{width:72px;height:72px;border-radius:50%;padding:3px;background:linear-gradient(135deg,#d4af37,#a07820,#d4af37);box-shadow:0 0 12px rgba(212,175,55,0.4);}
                    .avatar-story-inner{width:100%;height:100%;border-radius:50%;overflow:hidden;background:#1a1a2e;border:2px solid #0f0f1e;display:flex;align-items:center;justify-content:center;font-size:32px;}
                    .avatar-story-inner img{width:100%;height:100%;object-fit:cover;border-radius:50%;}
                    .avatar-story-name{font-size:11px;font-weight:600;color:#fff;max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;text-shadow:0 1px 4px rgba(0,0,0,0.5);}
                `;
                document.head.appendChild(s);
            }
            if(carousel) carousel.innerHTML = followed.map(artist => `
                <div class="avatar-story-item" onclick="scrollToArtistLoops('${escapeJsAttr(artist.name)}')">
                    <div class="avatar-story-ring">
                        <div class="avatar-story-inner">
                            ${buildMiniAvatar(artist, 66, null)}
                        </div>
                    </div>
                    <div class="avatar-story-name">${escapeHtml(artist.name.split(' ')[0])}</div>
                </div>
            `).join('');

            // Afficher un indicateur de chargement pendant le chargement du feed
            loopsFeed.innerHTML = `
                <div style="text-align: center; padding: 60px 20px;">
                    <div style="font-size: 48px; margin-bottom: 20px; animation: pulse 1.5s ease-in-out infinite;">⏳</div>
                    <div style="color: rgba(255, 255, 255, 0.9); font-size: 16px; font-weight: 600;">Chargement des créations...</div>
                </div>
            `;

            // Render feed — grille Pinterest (masonry columns)
            const favorites = safeStorage.get('arkyl_favorites', []);
            const allSocialLikes = getSocialLikes();

            // Aplatir toutes les oeuvres des artistes suivis
            const allFollowedWorks = [];
            followed.forEach(artist => {
                const artistWorks = allProducts.filter(p =>
                    p.artist && artist.name &&
                    p.artist.trim().toLowerCase() === artist.name.trim().toLowerCase()
                );
                artistWorks.forEach(work => allFollowedWorks.push({ work, artist }));
            });

            if (allFollowedWorks.length === 0) {
                loopsFeed.innerHTML = `
                    <div style="text-align:center;padding:60px 20px;">
                        <div style="font-size:48px;margin-bottom:16px;">🎨</div>
                        <div style="color:rgba(255,255,255,0.9);font-weight:700;font-size:16px;">Aucune oeuvre publiée pour le moment</div>
                        <div style="color:rgba(255,255,255,0.5);font-size:13px;margin-top:8px;">Les artistes que vous suivez n'ont pas encore publié d'oeuvres.</div>
                    </div>`;
                return;
            }

            window._artistOverlayWorks = allFollowedWorks.map(x => ({...x.work, artist_name: x.artist?.name}));

            // Cache posts TTL 90s
            let artistPostsRaw;
            if (window._artistPostsCache && (Date.now() - window._artistPostsCache.ts) < ARTWORKS_CACHE_TTL) {
                artistPostsRaw = window._artistPostsCache.posts;
            } else {
                artistPostsRaw = await fetchArtistPostsFromServer();
                window._artistPostsCache = { ts: Date.now(), posts: artistPostsRaw };
            }
            const followedNames = followed.map(a => a.name.trim().toLowerCase());
            const relevantPosts = artistPostsRaw.filter(p =>
                followedNames.includes((p.artist_name || '').trim().toLowerCase()) ||
                (currentUser?.isArtist && (
                    p.artist_id === currentUser?.id ||
                    p.artist_id === currentUser?.googleId ||
                    p.artist_id === currentUser?.email
                ))
            );

            // ── Construire une seule fois les cartes (sans doublon) ──
            function buildWorkCard({ work }) {
                const isSL = typeof isSociallyLiked === 'function' && isSociallyLiked(work.id);
                const cnt = (window.allSocialLikes||[]).filter(id => id === work.id).length;
                const imgSrc = (work.image_url && work.image_url !== 'undefined') ? work.image_url : '';
                return `<div style="break-inside:avoid;margin-bottom:6px;border-radius:10px;overflow:hidden;cursor:pointer;position:relative;"
                             onclick="openArtistImageOverlay(${work.id})">
                    ${imgSrc ? `<img loading="lazy" src="${escapeHtml(imgSrc)}" alt="${escapeHtml(work.title)||''}" style="width:100%;height:auto;display:block;border-radius:10px;" onerror="this.style.minHeight='80px'">` : `<div style="width:100%;min-height:120px;display:flex;align-items:center;justify-content:center;font-size:48px;background:rgba(255,255,255,0.06);border-radius:10px;">🎨</div>`}
                    ${work.is_sold ? '<div style="position:absolute;top:6px;left:6px;background:rgba(0,0,0,0.65);color:#fff;font-size:10px;font-weight:700;padding:2px 8px;border-radius:8px;">🔴 Vendu</div>' : ''}
                    <button onclick="event.stopPropagation();toggleSocialLike(event,${work.id},this)"
                        style="position:absolute;top:6px;right:6px;background:rgba(0,0,0,0.5);border:none;border-radius:50%;width:28px;height:28px;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:14px;">
                        ${isSL ? '❤️' : '🤍'}${cnt > 0 ? `<span style="position:absolute;bottom:-3px;right:-3px;background:#d4af37;color:#000;font-size:9px;font-weight:700;border-radius:8px;padding:0 3px;min-width:14px;text-align:center;">${cnt}</span>` : ''}
                    </button>
                </div>`;
            }

            // Intercaler: 1 post toutes les 4 oeuvres
            const allMixedCards = [];
            let postIdx = 0;
            allFollowedWorks.forEach((item, i) => {
                if (postIdx < relevantPosts.length && i % 4 === 0) {
                    allMixedCards.push(buildPostPinCard(relevantPosts[postIdx++]));
                }
                allMixedCards.push(buildWorkCard(item));
            });
            while (postIdx < relevantPosts.length) {
                allMixedCards.push(buildPostPinCard(relevantPosts[postIdx++]));
            }

            // ── Pagination : afficher par lots de 20 ──
            const ITEMS_PER_PAGE = 20;
            let currentPageIndex = 0;
            window._allCards = allMixedCards;
            window._currentPage = 0;
            window.renderBatch = renderBatch; // exposer immédiatement

            function renderBatch() {
                const start = window._currentPage * ITEMS_PER_PAGE;
                const batch = window._allCards.slice(start, start + ITEMS_PER_PAGE);
                if (!batch.length) return;
                const feed = document.getElementById('artistsLoopsFeed');
                if (!feed) return;
                const grid = feed.querySelector('.art-grid');
                if (grid) {
                    grid.insertAdjacentHTML('beforeend', batch.join(''));
                } else {
                    feed.insertAdjacentHTML('beforeend', `<div class="art-grid">${batch.join('')}</div>`);
                }
                window._currentPage++;

                // Sentinel pour infinite scroll
                const oldSentinel = document.getElementById('infiniteSentinel');
                if (oldSentinel) oldSentinel.remove();

                if (window._currentPage * ITEMS_PER_PAGE < window._allCards.length) {
                    const sentinel = document.createElement('div');
                    sentinel.id = 'infiniteSentinel';
                    sentinel.style.cssText = 'height:1px;width:100%;';
                    feed.appendChild(sentinel);

                    if (window._infiniteObserver) window._infiniteObserver.disconnect();
                    window._infiniteObserver = new IntersectionObserver((entries) => {
                        if (entries[0].isIntersecting) {
                            window._infiniteObserver.disconnect();
                            renderBatch();
                        }
                    }, { rootMargin: '200px' });
                    window._infiniteObserver.observe(sentinel);
                }
            }
            window.renderBatch = renderBatch;

            const mixedCards = allMixedCards; // compat ligne suivante

            // ── Onglet "Mon Espace" visible uniquement aux artistes connectés ──
            const mySpaceTab = currentUser?.isArtist ? `
                <div id="artistMySpaceTab" style="margin-bottom:16px;">
                    <button onclick="switchArtistTab('myspace')"
                        style="display:flex;align-items:center;gap:8px;width:100%;padding:13px 16px;
                               background:linear-gradient(135deg,rgba(212,175,55,0.15),rgba(184,150,46,0.08));
                               border:1.5px solid rgba(212,175,55,0.5);border-radius:14px;
                               color:#ffe066;font-size:14px;font-weight:700;cursor:pointer;
                               box-shadow:0 0 14px rgba(212,175,55,0.15);transition:all 0.2s;"
                        onmouseover="this.style.background='rgba(212,175,55,0.25)'"
                        onmouseout="this.style.background='linear-gradient(135deg,rgba(212,175,55,0.15),rgba(184,150,46,0.08))'">
                        <span style="font-size:20px;">🎭</span>
                        <div style="text-align:left;">
                            <div>Mon Espace Artiste</div>
                            <div style="font-size:11px;color:rgba(255,224,102,0.6);font-weight:400;">Gérer mes publications</div>
                        </div>
                        <span style="margin-left:auto;font-size:18px;opacity:0.7;">›</span>
                    </button>
                </div>` : '';

            // Bouton "Publier" visible uniquement pour les artistes connectés
            const publishBtn = currentUser?.isArtist ? `
                <div style="margin-bottom:18px;">
                    <button onclick="openCreatePostModal()"
                        style="display:flex;align-items:center;gap:10px;width:100%;padding:14px 18px;background:rgba(212,175,55,0.1);border:1.5px dashed rgba(212,175,55,0.45);border-radius:16px;color:#d4af37;font-size:14px;font-weight:600;cursor:pointer;transition:background 0.2s;"
                        onmouseover="this.style.background='rgba(212,175,55,0.18)'"
                        onmouseout="this.style.background='rgba(212,175,55,0.1)'">
                        <span style="font-size:22px;">📸</span>
                        <div style="text-align:left;">
                            <div>Partager une création</div>
                            <div style="font-size:11px;opacity:0.6;font-weight:400;">Image ou vidéo visible ici, pas dans la galerie</div>
                        </div>
                        <span style="margin-left:auto;font-size:20px;">＋</span>
                    </button>
                </div>` : '';

            // Injecter le layout + les blocs fixes, puis charger le 1er lot
            loopsFeed.innerHTML = `
                <style>
                    .art-grid { column-count:2; column-gap:6px; }
                    @media(min-width:600px){ .art-grid{ column-count:3; } }
                    @media(min-width:900px){ .art-grid{ column-count:4; } }
                </style>
                ${mySpaceTab}
                ${publishBtn}`;
            renderBatch();
        }

        async function switchArtistTab(tab) {
            document.querySelectorAll('.artist-tab').forEach(t => t.classList.remove('active'));
            const tabEl = document.querySelector(`[data-tab="${tab}"]`);
            if (tabEl) tabEl.classList.add('active');

            // Scroll vers le haut de la page à chaque changement d'onglet
            const myArtistsPage = document.getElementById('myArtistsPage');
            if (myArtistsPage) myArtistsPage.scrollTo({ top: 0, behavior: 'smooth' });
            window.scrollTo({ top: 0, behavior: 'smooth' });

            if (tab === 'all') {
                // Si les données sont déjà prêtes, juste re-afficher sans re-fetch
                if (window._allCards && window._allCards.length > 0 && typeof window.renderBatch === 'function') {
                    const loopsFeed = document.getElementById('artistsLoopsFeed');
                    if (loopsFeed) {
                        const emptyState = document.getElementById('emptyArtistsState');
                        const loopsSection = document.getElementById('artistsLoopsSection');
                        if (emptyState) emptyState.style.display = 'none';
                        if (loopsSection) loopsSection.style.display = 'block';
                        (document.getElementById('followedArtistsSection')||{style:{display:''}}).style.display='block';
                        window._currentPage = 0;
                        loopsFeed.innerHTML = `<style>.art-grid{column-count:2;column-gap:6px;}@media(min-width:600px){.art-grid{column-count:3;}}@media(min-width:900px){.art-grid{column-count:4;}}</style>`;
                        window.renderBatch();
                        return;
                    }
                }
                await renderMyArtistsPage();
            } else if (tab === 'following') {
                await renderFollowingArtistsGrid();
            } else if (tab === 'myspace') {
                await renderArtistMySpace();
            }
        }

        // ══════════════════════════════════════════════════
        //  ESPACE ARTISTE — gestion de ses propres publications
        // ══════════════════════════════════════════════════
        async function renderArtistMySpace() {
            const loopsFeed       = document.getElementById('artistsLoopsFeed');
            const emptyState      = document.getElementById('emptyArtistsState');
            const followedSection = document.getElementById('followedArtistsSection');
            const loopsSection    = document.getElementById('artistsLoopsSection');

            if (emptyState)      emptyState.style.display      = 'none';
            if (followedSection) if(followedSection) followedSection.style.display='none';
            if (loopsSection)    loopsSection.style.display    = 'block';
            if (!loopsFeed) return;

            // Vérification compte artiste
            if (!currentUser || !currentUser.isArtist) {
                loopsFeed.innerHTML =
                    '<div style="text-align:center;padding:60px 20px;">' +
                        '<div style="font-size:52px;margin-bottom:16px;">🔒</div>' +
                        '<div style="color:rgba(255,255,255,0.9);font-weight:700;font-size:17px;margin-bottom:8px;">Réservé aux artistes</div>' +
                        '<div style="color:rgba(255,255,255,0.5);font-size:13px;margin-bottom:20px;">Créez un compte artiste pour accéder à votre espace de publication.</div>' +
                        '<button onclick="handleArtistSpace()" style="background:linear-gradient(135deg,#d4af37,#b8962e);border:none;color:#1a1a1a;padding:12px 24px;border-radius:24px;font-size:14px;font-weight:700;cursor:pointer;">Devenir artiste</button>' +
                    '</div>';
                return;
            }

            loopsFeed.innerHTML = '<div style="text-align:center;padding:40px 0;"><div style="font-size:36px;margin-bottom:12px;">⏳</div><div style="color:rgba(255,255,255,0.7);font-size:14px;">Chargement de vos publications…</div></div>';

            let allPosts = [];
            try { allPosts = await fetchArtistPostsFromServer(); } catch(e) {}
            const myPosts = allPosts.filter(function(p) {
                return p.artist_id === currentUser.id ||
                       p.artist_id === currentUser.googleId ||
                       p.artist_id === currentUser.email;
            });

            const totalLikes    = myPosts.reduce(function(s,p){ return s + (p.likes_count||0); }, 0);
            const totalComments = myPosts.reduce(function(s,p){ return s + (p.comments ? p.comments.length : 0); }, 0);

            // Stats
            const statsBar =
                '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:20px;">' +
                    [['📸', myPosts.length, 'Publications'], ['❤️', totalLikes, 'Jaimes'], ['💬', totalComments, 'Commentaires']].map(function(row) {
                        return '<div style="background:rgba(255,255,255,0.06);border:1px solid rgba(212,175,55,0.2);border-radius:14px;padding:14px 10px;text-align:center;">' +
                            '<div style="font-size:20px;margin-bottom:4px;">' + row[0] + '</div>' +
                            '<div style="font-size:20px;font-weight:800;color:#d4af37;">' + row[1] + '</div>' +
                            '<div style="font-size:10px;color:rgba(255,255,255,0.45);margin-top:2px;">' + row[2] + '</div>' +
                        '</div>';
                    }).join('') +
                '</div>';

            // Bouton nouvelle publication
            const newPostBtn =
                '<button onclick="openCreatePostModal()" ' +
                    'style="display:flex;align-items:center;gap:10px;width:100%;padding:14px 18px;margin-bottom:18px;' +
                           'background:rgba(212,175,55,0.1);border:1.5px dashed rgba(212,175,55,0.45);' +
                           'border-radius:16px;color:#d4af37;font-size:14px;font-weight:600;cursor:pointer;transition:background 0.2s;" ' +
                    'onmouseover="this.style.background=\'rgba(212,175,55,0.18)\'" ' +
                    'onmouseout="this.style.background=\'rgba(212,175,55,0.1)\'">' +
                    '<span style="font-size:22px;">📸</span>' +
                    '<div style="text-align:left;">' +
                        '<div>Nouvelle publication</div>' +
                        '<div style="font-size:11px;opacity:0.55;font-weight:400;">Image ou vidéo — visible dans la Arkyl Galerie</div>' +
                    '</div>' +
                    '<span style="margin-left:auto;font-size:22px;font-weight:300;">＋</span>' +
                '</button>';

            // Publications
            let postsHTML = '';
            if (myPosts.length === 0) {
                postsHTML =
                    '<div style="text-align:center;padding:40px 20px;background:rgba(255,255,255,0.03);border-radius:16px;border:1px dashed rgba(255,255,255,0.1);">' +
                        '<div style="font-size:44px;margin-bottom:12px;">🎨</div>' +
                        '<div style="color:rgba(255,255,255,0.7);font-size:14px;">Vous n\'avez pas encore publié.</div>' +
                        '<div style="color:rgba(255,255,255,0.4);font-size:12px;margin-top:6px;">Utilisez le bouton ci-dessus pour partager votre première création !</div>' +
                    '</div>';
            } else {
                const cards = myPosts.map(function(post) {
                    const poster = (post.media_url||'').includes('cloudinary.com')
                        ? post.media_url.replace('/video/upload/','/video/upload/so_0,w_600,f_jpg/').replace(/\.mp4$/,'.jpg')
                        : '';
                    const media = post.media_type === 'video'
                        ? '<video src="' + escapeHtml(post.media_url) + '" poster="' + poster + '" preload="none" style="width:100%;height:200px;object-fit:cover;display:block;" controls muted playsinline></video>'
                        : '<img src="' + escapeHtml(post.media_url) + '" style="width:100%;height:200px;object-fit:cover;display:block;" loading="lazy" onerror="this.style.display=\'none\'">';
                    const badge = post.media_type === 'video' ? '🎬 VIDÉO' : '📸 PHOTO';
                    const dateStr = post.created_at ? new Date(post.created_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'short',year:'numeric'}) : '';
                    const caption = post.caption || '<em style="opacity:0.4">Sans légende</em>';
                    const likesC  = post.likes_count || 0;
                    const cmtC    = post.comments ? post.comments.length : 0;
                    return '<div style="background:rgba(255,255,255,0.05);border:1.5px solid rgba(212,175,55,0.18);border-radius:16px;overflow:hidden;margin-bottom:14px;">' +
                        '<div style="position:relative;">' + media +
                            '<span style="position:absolute;top:8px;left:8px;background:rgba(212,175,55,0.9);color:#000;font-size:9px;font-weight:800;padding:2px 8px;border-radius:12px;letter-spacing:0.5px;">' + badge + '</span>' +
                        '</div>' +
                        '<div style="padding:12px 14px;">' +
                            '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
                                '<div style="flex:1;min-width:0;">' +
                                    '<div style="font-size:13px;color:rgba(255,255,255,0.85);line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(caption) + '</div>' +
                                    '<div style="font-size:11px;color:rgba(255,255,255,0.35);margin-top:4px;">' + dateStr + ' · ' + likesC + ' ❤️ · ' + cmtC + ' 💬</div>' +
                                '</div>' +
                                '<button onclick="deleteArtistPost(\'' + post.id + '\')" ' +
                                    'style="flex-shrink:0;background:rgba(220,53,69,0.15);border:1px solid rgba(220,53,69,0.35);border-radius:10px;color:#ef4444;padding:8px 12px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;" ' +
                                    'onmouseover="this.style.background=\'rgba(220,53,69,0.3)\'" ' +
                                    'onmouseout="this.style.background=\'rgba(220,53,69,0.15)\'">' +
                                    '🗑️ Supprimer' +
                                '</button>' +
                            '</div>' +
                        '</div>' +
                    '</div>';
                }).join('');

                postsHTML =
                    '<div style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.35);text-transform:uppercase;letter-spacing:1.5px;margin-bottom:12px;">Mes publications (' + myPosts.length + ')</div>' +
                    cards;
            }

            loopsFeed.innerHTML = statsBar + newPostBtn + postsHTML;
        }

        async function renderFollowingArtistsGrid() {
            const followed = getFollowedArtists();
            const emptyState = document.getElementById('emptyArtistsState');
            const followedSection = document.getElementById('followedArtistsSection');
            const loopsSection = document.getElementById('artistsLoopsSection');

            // Hide the carousel and loops sections
            if(followedSection) followedSection.style.display='none';
            loopsSection.style.display = 'none';

            // Show/hide empty state
            if (followed.length === 0) {
                emptyState.style.display = 'block';
                return;
            }

            emptyState.style.display = 'none';
            loopsSection.style.display = 'block';

            // Loader pendant le fetch
            const loopsFeed = document.getElementById('artistsLoopsFeed');
            if (loopsFeed) loopsFeed.innerHTML = `
                <div style="text-align:center;padding:60px 20px;">
                    <div style="font-size:48px;margin-bottom:16px;animation:pulse 1.5s ease-in-out infinite;">⏳</div>
                    <div style="color:rgba(255,255,255,0.7);font-size:14px;">Chargement des artistes…</div>
                </div>`;

            // Charger les œuvres depuis le cache ou le serveur
            const ARTWORKS_CACHE_TTL = 90_000;
            let allProducts = [];
            if (window._artworksCache && (Date.now() - window._artworksCache.ts) < ARTWORKS_CACHE_TTL) {
                allProducts = window._artworksCache.products;
            } else {
                try {
                    const response = await fetch('/api_galerie_publique.php?include_sold=1');
                    const contentType = response.headers.get('content-type');
                    
                    if (response.ok && contentType && contentType.includes('application/json')) {
                        const result = await response.json();
                        if (result.success && result.data && result.data.length > 0) {
                            allProducts = result.data.map(art => ({
                                id: art.id,
                                title: art.title,
                                artist: art.artist_name,
                                category: art.category,
                                price: art.price,
                                image_url: art.image_url,
                                photos: art.photos || [art.image_url],
                                emoji: '🎨'
                            }));
                            window._artworksCache = { ts: Date.now(), products: allProducts };
                        }
                    }
                } catch (error) {
                    console.log('⚠️ Utilisation des données locales');
                }
                
                if (allProducts.length === 0) {
                    allProducts = window._artworksCache?.products || getProducts();
                }
            }

            // Create grid view for followed artists

            const artistCards = followed.map(artist => {
                const artistWorks = allProducts.filter(p =>
                    p.artist && artist.name &&
                    p.artist.trim().toLowerCase() === artist.name.trim().toLowerCase()
                );
                const previewImgs = artistWorks.slice(0, 3).map(work =>
                    work.image_url && work.image_url !== 'undefined'
                        ? `<div style="flex:1;min-width:0;aspect-ratio:1/1;border-radius:10px;overflow:hidden;background:rgba(255,255,255,0.06);">
                               <img src="${escapeHtml(work.image_url)}" alt="${escapeHtml(work.title)}" style="width:100%;height:100%;object-fit:cover;"
                                   onerror="this.parentElement.innerHTML='<div style=&quot;width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:24px;&quot;>🎨</div>'">
                           </div>`
                        : `<div style="flex:1;min-width:0;aspect-ratio:1/1;border-radius:10px;background:rgba(255,255,255,0.06);display:flex;align-items:center;justify-content:center;font-size:24px;">🎨</div>`
                ).join('');

                return `
                <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:20px;overflow:hidden;transition:transform 0.2s,box-shadow 0.2s;cursor:pointer;"
                     onmouseover="this.style.transform='translateY(-4px)';this.style.boxShadow='0 16px 40px rgba(0,0,0,0.4)'"
                     onmouseout="this.style.transform='';this.style.boxShadow=''"
                     onclick="viewArtistDetail(event, '${escapeJsAttr(artist.name)}')">
                    <div style="position:relative;height:72px;background:linear-gradient(135deg,rgba(212,175,55,0.2),rgba(160,120,32,0.1));">
                        <div style="position:absolute;bottom:-33px;left:50%;transform:translateX(-50%);">
                            <div style="width:66px;height:66px;border-radius:50%;padding:3px;background:linear-gradient(135deg,#d4af37,#a07820);box-shadow:0 4px 16px rgba(0,0,0,0.4);">
                                <div style="width:100%;height:100%;border-radius:50%;overflow:hidden;background:#1a1a2e;border:2px solid #0f0f1e;display:flex;align-items:center;justify-content:center;font-size:28px;">
                                    ${buildMiniAvatar(artist, 60, null)}
                                </div>
                            </div>
                        </div>
                    </div>
                    <div style="padding:42px 14px 14px;text-align:center;">
                        <div style="font-size:14px;font-weight:700;color:#fff;margin-bottom:2px;">${escapeHtml(artist.name)}</div>
                        <div style="font-size:11px;color:#d4af37;margin-bottom:10px;">${escapeHtml(artist.specialty) || ''}</div>
                        <div style="display:flex;justify-content:center;gap:16px;margin-bottom:12px;">
                            <div>
                                <div style="font-size:17px;font-weight:800;color:#fff;">${artistWorks.length}</div>
                                <div style="font-size:10px;color:rgba(255,255,255,0.4);text-transform:uppercase;letter-spacing:0.5px;">Œuvres</div>
                            </div>
                        </div>
                        ${artistWorks.length > 0
                            ? `<div style="display:flex;gap:5px;margin-bottom:12px;">${previewImgs}${artistWorks.length > 3 ? `<div style="flex:0 0 30px;aspect-ratio:1/1;border-radius:8px;background:rgba(255,255,255,0.07);display:flex;align-items:center;justify-content:center;font-size:10px;color:rgba(255,255,255,0.5);font-weight:700;">+${artistWorks.length-3}</div>` : ''}</div>`
                            : `<div style="font-size:11px;color:rgba(255,255,255,0.25);margin-bottom:12px;">Aucune œuvre publiée</div>`}
                        <div style="display:flex;gap:7px;">
                            <button onclick="event.stopPropagation();viewArtistDetail(event,'${escapeJsAttr(artist.name)}')"
                                style="flex:1;padding:8px 4px;background:rgba(212,175,55,0.12);border:1px solid rgba(212,175,55,0.3);border-radius:10px;color:#d4af37;font-size:11px;font-weight:600;cursor:pointer;transition:background 0.2s;"
                                onmouseover="this.style.background='rgba(212,175,55,0.25)'" onmouseout="this.style.background='rgba(212,175,55,0.12)'">
                                👁️ Profil
                            </button>
                            <button onclick="event.stopPropagation();unfollowArtist('${escapeJsAttr(artist.name)}')"
                                style="flex:1;padding:8px 4px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);border-radius:10px;color:rgba(255,255,255,0.6);font-size:11px;font-weight:600;cursor:pointer;transition:all 0.2s;"
                                onmouseover="this.style.background='rgba(220,53,69,0.18)';this.style.color='#ff6b7a';this.style.borderColor='rgba(220,53,69,0.35)'"
                                onmouseout="this.style.background='rgba(255,255,255,0.06)';this.style.color='rgba(255,255,255,0.6)';this.style.borderColor='rgba(255,255,255,0.12)'">
                                ✓ Abonné
                            </button>
                        </div>
                    </div>
                </div>`;
            }).join('');

            loopsFeed.innerHTML = `
                <style>
                    .following-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;}
                    @media(min-width:540px){.following-grid{grid-template-columns:repeat(3,1fr);}}
                    @media(min-width:800px){.following-grid{grid-template-columns:repeat(4,1fr);}}
                </style>
                <div class="following-grid">${artistCards}</div>`;
        }


        function scrollToArtistLoops(artistName) {
            // D'abord switcher vers l'onglet "Tous" si pas déjà dessus
            const allTab = document.querySelector('[data-tab="all"]');
            const isAllActive = allTab && allTab.classList.contains('active');

            const doScroll = () => {
                // Cherche un élément contenant le nom de l'artiste dans le feed
                const feed = document.getElementById('artistsLoopsFeed');
                if (!feed) return;
                // Chercher d'abord par data-artist, puis par contenu texte
                let target = feed.querySelector(`[data-artist="${artistName}"]`);
                if (!target) {
                    // Fallback : chercher dans les éléments img alt ou les divs
                    const allImgs = feed.querySelectorAll('img');
                    for (const img of allImgs) {
                        if ((img.alt || '').toLowerCase().includes(artistName.toLowerCase())) {
                            target = img.closest('div[style]') || img;
                            break;
                        }
                    }
                }
                if (target) {
                    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    target.style.outline = '2px solid rgba(212,175,55,0.7)';
                    target.style.borderRadius = '10px';
                    setTimeout(() => { target.style.outline = ''; }, 1200);
                } else {
                    // Juste scroll vers le feed
                    feed.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            };

            if (!isAllActive) {
                switchArtistTab('all').then(() => setTimeout(doScroll, 400));
            } else {
                doScroll();
            }
        }

        function toggleArtistMenu(event, artistName) {
            event.stopPropagation();
            
            const menu = document.createElement('div');
            menu.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); display: flex; align-items: flex-end; justify-content: center; z-index: 10000; backdrop-filter: blur(5px);';
            
            menu.innerHTML = `
                <div style="background: white; width: 100%; max-width: 600px; border-radius: 20px 20px 0 0; padding: 20px; animation: slideUpMenu 0.3s;">
                    <div style="width: 40px; height: 4px; background: #e0e0e0; border-radius: 2px; margin: 0 auto 20px;"></div>
                    
                    <button onclick="viewArtistDetail(event, '${escapeJsAttr(artistName)}'); document.body.removeChild(this.closest('div').parentElement)" style="width: 100%; background: none; border: none; padding: 16px; text-align: left; font-size: 15px; font-weight: 500; color: #1a1a1a; cursor: pointer; border-radius: 12px; margin-bottom: 8px;" onmouseover="this.style.background='#f0f0f0'" onmouseout="this.style.background='none'">
                        👤 Voir le profil de ${escapeHtml(artistName)}
                    </button>
                    
                    <button onclick="unfollowArtist('${escapeJsAttr(artistName)}'); document.body.removeChild(this.closest('div').parentElement)" style="width: 100%; background: none; border: none; padding: 16px; text-align: left; font-size: 15px; font-weight: 500; color: #f44336; cursor: pointer; border-radius: 12px; margin-bottom: 8px;" onmouseover="this.style.background='#ffebee'" onmouseout="this.style.background='none'">
                        ❌ Ne plus suivre ${escapeHtml(artistName)}
                    </button>
                    
                    <button onclick="document.body.removeChild(this.parentElement.parentElement)" style="width: 100%; background: #f0f0f0; border: none; padding: 16px; text-align: center; font-size: 15px; font-weight: 600; color: #666; cursor: pointer; border-radius: 12px; margin-top: 12px;">
                        Annuler
                    </button>
                </div>
                
                
            `;
            
            menu.onclick = (e) => {
                if (e.target === menu) {
                    document.body.removeChild(menu);
                }
            };
            
            document.body.appendChild(menu);
        }

        /**
         * Partager une œuvre : on envoie le LIEN de l'œuvre sur ARKYL (comme une publication
         * Instagram ou TikTok), jamais le fichier image. Le lien ouvre directement l'œuvre.
         */
        async function shareArtwork(productId) {
            const id = String(productId);
            const tout = [].concat(window.toutesLesOeuvres || [], typeof getProducts === 'function' ? getProducts() : []);
            const p = tout.find(x => x && String(x.id) === id) || {};
            const titre = p.title || 'Une œuvre';
            const artiste = p.artist_name || p.artist || '';
            const url = window.location.origin + '/?ouvrir=oeuvre&id=' + encodeURIComponent(id);
            const texte = artiste ? `Découvrez « ${titre} » de ${artiste} sur ARKYL` : `Découvrez « ${titre} » sur ARKYL`;
            if (navigator.share) {
                try { await navigator.share({ title: titre + ' — ARKYL', text: texte, url }); return; }
                catch (e) { if (e && e.name === 'AbortError') return; /* sinon : copie du lien */ }
            }
            try {
                await navigator.clipboard.writeText(texte + ' : ' + url);
                showToast('🔗 Lien de l\'œuvre copié : collez-le dans WhatsApp, Instagram…');
            } catch (e) {
                window.prompt('Copiez ce lien pour partager l\'œuvre :', url);
            }
        }

        // ==================== SYSTÈME DE LIKES POUR LE FEED SOCIAL ====================
        // Stockage séparé pour les likes du feed (différent des favoris)
        function getSocialLikes() {
            return safeStorage.get('arkyl_social_likes', []);
        }

        function saveSocialLikes(likes) {
            safeStorage.set('arkyl_social_likes', likes);
        }

        function isSociallyLiked(productId) {
            const likes = getSocialLikes();
            return likes.includes(productId);
        }

        // Nouvelle fonction pour gérer le like social avec animation
        function toggleSocialLike(event, productId, button) {
            event.stopPropagation();
            
            let likes = getSocialLikes();
            const isCurrentlyLiked = likes.includes(productId);
            
            // Toggle like
            if (isCurrentlyLiked) {
                likes = likes.filter(id => id !== productId);
            } else {
                likes.push(productId);
            }
            saveSocialLikes(likes);
            
            // Animation du bouton
            button.classList.add('liked');
            setTimeout(() => {
                button.classList.remove('liked');
            }, 400);
            
            // Calculer le nouveau nombre total de likes pour cette œuvre
            const newRealLikesCount = likes.filter(id => id === productId).length;
            
            // Mise à jour ou création du compteur
            let countElement = button.querySelector('.action-count');
            const newIsLiked = !isCurrentlyLiked;
            
            if (newRealLikesCount > 0) {
                if (!countElement) {
                    // Créer le compteur s'il n'existe pas
                    countElement = document.createElement('span');
                    countElement.className = 'action-count';
                    countElement.id = 'like-count-' + productId;
                    button.appendChild(countElement);
                }
                countElement.textContent = newRealLikesCount;
            } else if (countElement) {
                // Supprimer le compteur s'il n'y a plus de likes
                countElement.remove();
            }
            
            // Mise à jour de l'icône avec animation de cœur
            const iconNode = button.childNodes[0];
            if (iconNode && iconNode.nodeType === Node.TEXT_NODE) {
                button.childNodes[0].textContent = newIsLiked ? '❤️' : '🤍';
            }
            
            // Mise à jour du texte "X j'aime" dans les détails
            const loopCard = button.closest('.artist-loop-card');
            if (loopCard) {
                let likesDiv = loopCard.querySelector('.loop-likes');
                if (newRealLikesCount > 0) {
                    if (!likesDiv) {
                        // Créer le div s'il n'existe pas
                        const detailsDiv = loopCard.querySelector('.loop-details');
                        likesDiv = document.createElement('div');
                        likesDiv.className = 'loop-likes';
                        detailsDiv.insertBefore(likesDiv, detailsDiv.firstChild);
                    }
                    likesDiv.textContent = newRealLikesCount + ' j\'aime';
                } else if (likesDiv) {
                    // Supprimer le div s'il n'y a plus de likes
                    likesDiv.remove();
                }
            }
            
            // Feedback visuel
            if (newIsLiked) {
                showToast('❤️ Vous aimez cette création !');
            }
        }


        // Fonction pour focus sur le champ de commentaire
        function focusComment(productId) {
            const commentInput = document.getElementById(`comment-${productId}`);
            if (commentInput) {
                commentInput.focus();
            }
        }

        // Fonction pour poster un commentaire
        function postComment(productId) {
            const commentInput = document.getElementById(`comment-${productId}`);
            if (!commentInput || !commentInput.value.trim()) {
                showToast('⚠️ Veuillez écrire un commentaire');
                return;
            }
            
            const comment = commentInput.value.trim();
            
            // Animation de publication
            commentInput.value = '';
            commentInput.blur();
            
            // Feedback visuel
            showToast('💬 Commentaire publié avec succès !');
            
            // TODO: sync commentaire API
            console.log('Nouveau commentaire sur l\'œuvre', productId, ':', comment);
        }

        // ==================== UTILS ====================
        function formatPrice(price) {
            return price.toLocaleString('fr-FR') + ' FCFA';
        }

        function performSearch() {
            const query = document.getElementById('globalSearch').value.trim().toLowerCase();
            if (!query) {
                showToast('⚠️ Entrez un terme de recherche');
                return;
            }

            // Chercher dans les vraies données serveur
            const source = (window.toutesLesOeuvres && window.toutesLesOeuvres.length > 0)
                ? window.toutesLesOeuvres
                : getProducts();

            const results = source.filter(p => {
                const title    = (p.title || p.titre || '').toLowerCase();
                const artist   = (p.artist || p.artist_name || p.artiste || '').toLowerCase();
                const category = (p.category || p.categorie || p.type || '').toLowerCase();
                const desc     = (p.description || '').toLowerCase();
                return title.includes(query) || artist.includes(query) ||
                       category.includes(query) || desc.includes(query);
            });

            if (results.length === 0) {
                showToast(`❌ Aucun résultat pour "${query}"`);
                return;
            }

            // Naviguer vers la galerie
            navigateTo('home');

            setTimeout(() => {
                if (typeof window.afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) {
                    // Injecter temporairement les résultats filtrés
                    const original = window.toutesLesOeuvres;
                    window.toutesLesOeuvres = results;
                    window.currentCategory = 'all';
                    window.selectedCategories = null;
                    window.afficherOeuvresFiltrees();
                    window.toutesLesOeuvres = original;
                } else {
                    // Fallback
                    const container = document.getElementById('productsContainer');
                    if (!container) return;
                    const favorites = safeStorage.get('arkyl_favorites', []);
                    container.innerHTML = results.map(product => {
                        const imgSrc = product.image_url || product.image || '';
                        const artistName = product.artist || product.artist_name || 'Artiste ARKYL';
                        return `<div class="product-card" onclick="viewProductDetailFromAPI(${product.id})">
                            <div class="product-image">
                                <span class="product-badge">${escapeHtml(product.badge) || 'Disponible'}</span>
                                <button class="like-button" onclick="toggleFavorite(event, ${product.id})">${favorites.includes(product.id) ? '❤️' : '🤍'}</button>
                                ${imgSrc ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(product.title)}" style="width:100%;height:100%;object-fit:contain;background:rgba(0,0,0,0.2);border-radius:20px;" loading="lazy" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22400%22%3E%3Crect fill=%22%23ddd%22 width=%22400%22 height=%22400%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2248%22%3E🎨%3C/text%3E%3C/svg%3E'">` : `<span style="font-size:60px;">🎨</span>`}
                            </div>
                            <div class="product-info">
                                <div class="product-title">${escapeHtml(product.title)}</div>
                                <div class="product-artist">${arkylArtistChip(artistName)}</div>
                                <div class="product-footer">
                                    <div class="product-price">${formatPrice(product.price)}</div>
                                    <button class="add-cart-btn" onclick="addToCart(event, ${product.id})">+ Panier</button>
                                </div>
                            </div>
                        </div>`;
                    }).join('');
                }
                showToast(`🔍 ${results.length} résultat${results.length > 1 ? 's' : ''} pour "${query}"`);
            }, 150);
        }

        // Allow Enter key in search
        document.addEventListener('DOMContentLoaded', function() {
            const searchInput = document.getElementById('globalSearch');
            if (searchInput) {
                searchInput.addEventListener('keypress', function(e) {
                    if (e.key === 'Enter') {
                        performSearch();
                    }
                });
            }
        });

        function updateBadges() {
            const notifCount = notifications.filter(n => n.unread).length + (window.ArkylMessages ? window.ArkylMessages.unreadCount() : 0);
            const notifBadge = document.getElementById('notifBadge');
            if (notifBadge) {
                notifBadge.textContent = notifCount > 99 ? '99+' : notifCount;
                notifBadge.style.display = notifCount > 0 ? 'block' : 'none';
            }

            const favBadge = document.getElementById('favBadge');
            if (favBadge) {
                favBadge.textContent = favorites.length;
                favBadge.style.display = favorites.length > 0 ? 'block' : 'none';
            }

            const cartCount = cartItems.reduce((s, i) => s + i.quantity, 0);
            const cartBadge = document.getElementById('cartBadge');
            if (cartBadge) {
                cartBadge.textContent = cartCount;
                cartBadge.style.display = cartCount > 0 ? 'block' : 'none';
            }
        }

        if (typeof window.toastTimeout === 'undefined') window.toastTimeout = undefined;
        var toastTimeout = window.toastTimeout;
        function showToast(message) {
            const toast = document.getElementById('toast');
            // Fond sombre opaque, lisible sur tous les fonds (même règle que style.css,
            // appliquée ici aussi pour les navigateurs qui gardent l'ancien style.css en cache)
            if (!document.getElementById('arkylToastStyle')) {
                const st = document.createElement('style');
                st.id = 'arkylToastStyle';
                st.textContent = '.toast{width:max-content;max-width:calc(100vw - 32px);box-sizing:border-box;'
                    + 'background:rgba(36,28,23,.95)!important;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);'
                    + 'border:1px solid rgba(212,175,55,.5)!important;color:#fff!important;padding:14px 22px;'
                    + 'font-size:15px;line-height:1.45;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,.35);z-index:10070!important;}';
                document.head.appendChild(st);
            }
            document.getElementById('toastText').textContent = message;
            toast.classList.add('show');
            clearTimeout(toastTimeout);
            // Messages d'erreur : affichés plus longtemps pour avoir le temps de les lire
            const duree = /^\s*(❌|⚠️|🔐)/.test(String(message)) ? 6000 : 3000;
            toastTimeout = setTimeout(() => toast.classList.remove('show'), duree);
        }

        // ==================== ARTIST REGISTRATION ====================


        function openArtistRegistration() {
            document.getElementById('artistRegModal').classList.add('show');
            resetRegistrationForm();
        }

        function closeArtistRegistration() {
            document.getElementById('artistRegModal').classList.remove('show');
        }

        function resetRegistrationForm() {
            // Reset all inputs
            ['reg-name','reg-email','reg-phone','reg-password','reg-password-confirm'].forEach(id => {
                document.getElementById(id).value = '';
            });
            document.getElementById('reg-country').value = '';
            document.getElementById('reg-bio').value = '';

            // Reset specialty chips
            document.querySelectorAll('.specialty-chip').forEach(c => c.classList.remove('selected'));

            // Reset avatar preview
            const regPreview = document.getElementById('regAvatarImg');
            if (regPreview) { regPreview.innerHTML = '👤'; regPreview.removeAttribute('src'); }
            window.tempRegAvatar = null;

            // Reset stepper
            goToRegStepVisual(1);
            validateRegStep1();
        }

        // --- Step navigation ---
        function goToRegStep(step) {
            // Validate before proceeding
            if (step === 2) {
                if (!validateRegStep1(true)) return;
            }
            if (step === 3) {
                if (!validateRegStep2(true)) return;
                buildReviewCard();
            }
            goToRegStepVisual(step);
        }

        function goToRegStepVisual(step) {
            // Hide all panels
            document.querySelectorAll('.reg-step-panel').forEach(p => p.classList.remove('active'));
            document.getElementById('regStep' + step).classList.add('active');

            // Update stepper dots
            for (let i = 1; i <= 3; i++) {
                const dot = document.getElementById('stepDot' + i);
                dot.classList.remove('active', 'done');
                if (i < step) dot.classList.add('done');
                else if (i === step) dot.classList.add('active');
            }

            // Update connector lines
            for (let i = 1; i <= 2; i++) {
                const line = document.getElementById('stepLine' + i);
                line.classList.toggle('done', i < step);
            }
        }

        // --- Avatar & specialty selectors ---
        function selectAvatar(el) {
            document.querySelectorAll('.avatar-option').forEach(a => a.classList.remove('selected'));
            el.classList.add('selected');
        }

        function toggleSpecialty(el) {
            el.classList.toggle('selected');
            validateRegStep2();
        }

        // --- Validation ---
        function validateRegStep1(showErrors = false) {
            const name  = document.getElementById('reg-name').value.trim();
            const email = document.getElementById('reg-email').value.trim();
            const phone = document.getElementById('reg-phone').value.trim();
            const pw    = document.getElementById('reg-password').value;
            const pwc   = document.getElementById('reg-password-confirm').value;

            let valid = name.length >= 2
                     && email.includes('@') && email.includes('.')
                     && phone.length >= 8
                     && pw.length >= 6
                     && pw === pwc;

            document.getElementById('regNext1').disabled = !valid;

            if (showErrors && !valid) {
                if (pw.length < 6) showToast('Le mot de passe doit avoir au moins 6 caractères');
                else if (pw !== pwc) showToast('Les mots de passe ne correspondent pas');
                else showToast('Veuillez compléter tous les champs');
                return false;
            }
            return valid;
        }

        function validateRegStep2(showErrors = false) {
            const country = document.getElementById('reg-country').value;
            const specialties = document.querySelectorAll('.specialty-chip.selected');

            let valid = country !== '' && specialties.length > 0;

            document.getElementById('regNext2').disabled = !valid;

            if (showErrors && !valid) {
                if (!country) showToast('Veuillez sélectionner votre pays');
                else showToast('Choisissez au moins une spécialité');
                return false;
            }
            return valid;
        }

        // --- Build review card (step 3) ---
        function buildReviewCard() {
            const name    = document.getElementById('reg-name').value.trim();
            const email   = document.getElementById('reg-email').value.trim();
            const phone   = document.getElementById('reg-phone').value.trim();
            const country = document.getElementById('reg-country').value;
            const regAvatarEl = document.getElementById('regAvatarImg');
            const avatarSrc = window.tempRegAvatar || (regAvatarEl && regAvatarEl.tagName === 'IMG' ? regAvatarEl.src : null);
            const specs   = [...document.querySelectorAll('.specialty-chip.selected')].map(c => c.textContent.trim());
            const bio     = document.getElementById('reg-bio').value.trim();

            document.getElementById('regReviewCard').innerHTML = `
                ${avatarSrc ? `<div class="reg-review-row"><span>Avatar</span><span><img loading="lazy" src="${escapeHtml(avatarSrc)}" style="width:50px;height:50px;border-radius:50%;object-fit:cover;border:2px solid var(--or);" /></span></div>` : ''}
                <div class="reg-review-row"><span>Nom</span><span>${escapeHtml(name)}</span></div>
                <div class="reg-review-row"><span>Email</span><span>${escapeHtml(email)}</span></div>
                <div class="reg-review-row"><span>Téléphone</span><span>${escapeHtml(phone)}</span></div>
                <div class="reg-review-row"><span>Pays</span><span>${escapeHtml(country)}</span></div>
                <div class="reg-review-row"><span>Spécialité(s)</span><span>${specs.join(', ')}</span></div>
                ${bio ? `<div class="reg-review-row"><span>Bio</span><span style="max-width:55%;text-align:right;line-height:1.4;">${escapeHtml(bio)}</span></div>` : ''}
            `;
        }

        // --- Submit ---
        async function submitArtistRegistration() {
            // ── Vérification : compte Google obligatoire ─────────────
            if (!currentUser || (!currentUser.id && !currentUser.googleId)) {
                showToast('⚠️ Connectez-vous avec Google avant de créer un compte artiste.', 'error');
                return;
            }

            // ── Collecte des données du formulaire ───────────────────
            const name        = document.getElementById('reg-name')?.value.trim() || '';
            const email       = document.getElementById('reg-email')?.value.trim() || currentUser.email || '';
            const phone       = document.getElementById('reg-phone')?.value.trim() || '';
            const country     = document.getElementById('reg-country')?.value || "Côte d'Ivoire";
            const bio         = document.getElementById('reg-bio')?.value.trim() || '';
            const specialty   = [...document.querySelectorAll('.specialty-chip.selected')].map(c => c.textContent.trim());
            const avatar      = window.tempRegAvatar || currentUser.picture || null;
            const google_id   = String(currentUser.id || currentUser.googleId || '');
            const artist_name = name;

            if (!name || !email) {
                showToast('⚠️ Nom et email sont obligatoires.', 'error');
                return;
            }

            const btn = document.querySelector('#regStep3 .reg-btn-next:last-child');
            if (btn) { btn.textContent = 'Création en cours...'; btn.disabled = true; }

            try {
                // ── Appel API serveur (plus de localStorage seul) ────
                const resp = await fetch('/auth.php?action=register', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name, artist_name, email, phone, bio,
                        specialty, country, avatar, google_id
                    })
                });

                const result = await resp.json();
                console.log('[Register] Réponse serveur:', result);
                if (result.success && result.token) window.ArkylAPI.setToken(result.token, result.expires_in);

                if (!result.success) {
                    showToast('❌ ' + (result.message || 'Erreur inscription'), 'error');
                    if (btn) { btn.textContent = 'Créer mon compte'; btn.disabled = false; }
                    return;
                }

                // ── Succès : mettre à jour currentUser avec les infos artiste ──
                currentUser.isArtist    = true;
                currentUser.artistName  = result.artist_name || name;
                currentUser.user_id     = result.user_id;
                currentUser.artist_id   = result.user_id;
                currentUser.role        = 'artist';
                safeStorage.set('arkyl_current_user', currentUser);
                // Le profil affiché devient celui qui vient d'être enregistré (et non une ancienne copie du téléphone)
                _arkylEnregistrerProfilServeur(Object.assign(
                    { artist_name: name, user_email: email, phone, bio, specialty, country, avatar: avatar || '' },
                    result
                ));
                console.log('✅ Compte artiste créé en BDD, lié à Google:', google_id);

                // ── Afficher l'étape succès ──────────────────────────
                document.querySelectorAll('.reg-step-panel').forEach(p => p.classList.remove('active'));
                document.getElementById('regStep4').classList.add('active');
                for (let i = 1; i <= 3; i++) {
                    const dot = document.getElementById('stepDot' + i);
                    if (dot) { dot.classList.remove('active'); dot.classList.add('done'); }
                }
                document.querySelectorAll('.reg-step-line').forEach(l => l.classList.add('done'));

            } catch(err) {
                console.error('[Register] Erreur réseau:', err);
                showToast('❌ Erreur réseau. Vérifiez votre connexion.', 'error');
                if (btn) { btn.textContent = 'Créer mon compte'; btn.disabled = false; }
            }
        }

        async function goToArtistSpace() {
            closeArtistRegistration();
            // Vérifier que le compte artiste Google existe en BDD avant de switcher
            if (currentUser && (currentUser.id || currentUser.googleId)) {
                const google_id = String(currentUser.id || currentUser.googleId);
                try {
                    const r = await fetch('/auth.php?action=login_google', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ google_id, email: currentUser.email })
                    });
                    const data = await r.json();
                    if (data.success) {
                        if (data.token) window.ArkylAPI.setToken(data.token, data.expires_in);
                        currentUser.isArtist   = true;
                        currentUser.user_id    = data.user_id;
                        currentUser.artist_id  = data.user_id;
                        currentUser.artistName = data.artist_name;
                        currentUser.role       = 'artist';
                        safeStorage.set('arkyl_current_user', currentUser);
                        _arkylEnregistrerProfilServeur(data);
                    }
                } catch(e) { console.warn('goToArtistSpace check:', e); }
            }
            switchToArtistMode();
        }


        // ==================== ARTISTE DATABASE ====================
        // ✅ FIX double-chargement : ne redéclarer ArtistDatabase que si pas déjà définie
        if (typeof window.ArtistDatabase === 'undefined') {
        class ArtistDatabase {
            constructor(artistId = 'default') {
                this.artistId = artistId;
                this.artworks = this._load('artist_artworks') || [];
                this.sales    = this._load('artist_sales')    || [];
                this.nextId   = this._load('next_artwork_id') || 1;
            }

            // Clé unique par artiste : evite tout partage entre comptes
            _key(k) { return `arkyl_${this.artistId}_${k}`; }

            _load(k) {
                try {
                    // Priorité : localStorage (persistant) puis _memStore (fallback)
                    const raw = localStorage.getItem(this._key(k));
                    if (raw !== null) return JSON.parse(raw);
                    const mem = _memStore[this._key(k)];
                    return mem !== undefined ? (typeof mem === 'string' ? JSON.parse(mem) : mem) : null;
                } catch(e) {
                    console.error('Erreur de chargement:', k, e);
                    return null;
                }
            }

            _save(k, v) {
                try {
                    const json = JSON.stringify(v);
                    // ✅ FIX : tenter le localStorage même pour les données > 1MB
                    // (les images sont maintenant compressées à ~300-500KB)
                    // On ne passe en fallback mémoire qu'au-delà de 4MB OU si QuotaExceededError
                    if (json.length > 4 * 1024 * 1024) {
                        console.warn('⚠️ Données trop volumineuses (' + (json.length/1024/1024).toFixed(2) + 'MB), fallback mémoire:', k);
                        _memStore[this._key(k)] = v;
                        return true;
                    }
                    try {
                        localStorage.setItem(this._key(k), json);
                    } catch(quotaErr) {
                        if (quotaErr.name === 'QuotaExceededError' || quotaErr.code === 22) {
                            console.warn('⚠️ localStorage plein, fallback mémoire:', k);
                        }
                        // Stocker quand même en mémoire
                    }
                    _memStore[this._key(k)] = v;
                    return true;
                } catch(e) {
                    console.error('Erreur de sauvegarde:', k, e.name);
                    if (e.name === 'QuotaExceededError') {
                        console.warn('⚠️ localStorage saturé (' + (JSON.stringify(v).length/1024/1024).toFixed(2) + 'MB), fallback mémoire');
                        showToast('⚠️ Espace disque plein. Les données restent en mémoire mais ne seront pas sauvegardées.');
                    }
                    try { _memStore[this._key(k)] = v; return true; } catch(_) {}
                    return false;
                }
            }

            // Recharge les données pour un nouvel artiste sans recréer l'objet
            switchArtist(newArtistId) {
                this.artistId = newArtistId;
                this.artworks = this._load('artist_artworks') || [];
                this.sales    = this._load('artist_sales')    || [];
                this.nextId   = this._load('next_artwork_id') || 1;
            }
            
            addArtwork(a) { 
                a.id = this.nextId++; 
                a.status = 'published'; 
                a.createdAt = new Date().toISOString(); 
                this.artworks.push(a); 
                
                const saved = this._save('artist_artworks', this.artworks) && 
                              this._save('next_artwork_id', this.nextId);
                
                if (!saved) {
                    this.artworks.pop();
                    this.nextId--;
                    throw new Error('Échec de la sauvegarde');
                }
            }
            
            updateArtwork(id, u) { 
                const i = this.artworks.findIndex(a => a.id === id); 
                if (i > -1) { 
                    const backup = {...this.artworks[i]};
                    this.artworks[i] = {...this.artworks[i], ...u}; 
                    
                    if (!this._save('artist_artworks', this.artworks)) {
                        this.artworks[i] = backup;
                        throw new Error('Échec de la mise à jour');
                    }
                } 
            }
            
            deleteArtwork(id) { 
                const i = this.artworks.findIndex(a => a.id === id); 
                if (i > -1) { 
                    const backup = this.artworks[i];
                    this.artworks.splice(i, 1); 
                    
                    if (!this._save('artist_artworks', this.artworks)) {
                        this.artworks.splice(i, 0, backup);
                        throw new Error('Échec de la suppression');
                    }
                } 
            }
            
            clearAll() {
                ['artist_artworks', 'artist_sales', 'next_artwork_id'].forEach(k => {
                    delete _memStore[this._key(k)];
                    try { localStorage.removeItem(this._key(k)); } catch(_) {}
                });
                this.artworks = [];
                this.sales = [];
                this.nextId = 1;
            }
        }
        window.ArtistDatabase = ArtistDatabase;
        } // end if ArtistDatabase not defined

        // ⭐ FIX ISOLATION : charger le bon slot artiste dès l'instanciation
        // (restoreSession() a déjà restauré currentUser avant cette ligne)
        if (typeof window._artistDb === 'undefined') {
            const _initArtistId = currentUser?.id || currentUser?.googleId || currentUser?.email || 'default';
            window._artistDb = new window.ArtistDatabase(_initArtistId);
        }
        var db = window._artistDb;
        // Note: données rechargées via switchArtist() à chaque changement d'artiste
        
        if (typeof window.editingArtworkId === 'undefined') window.editingArtworkId = null;
        var editingArtworkId = window.editingArtworkId;
        if (typeof window.currentGalleryFilter === 'undefined') window.currentGalleryFilter = 'all';
        var currentGalleryFilter = window.currentGalleryFilter;

        // ==================== MODE SWITCHING ====================

        // ═══════════════════════════════════════════════════════════════
        // 🔔 SYSTÈME DE NOTIFICATIONS ARTISTE
        // ═══════════════════════════════════════════════════════════════
        const NOTIF_API = `${API_BASE}/api_commandes.php`;
        window.POSTS_API = `${API_BASE}/api_artist_posts.php`; // déclaré via window pour être accessible avant la ligne 8347
        let _notifPollInterval = null;

        async function loadArtistNotifications() {
            // Déléguer à la version avec alerte
            return loadArtistNotificationsWithAlert();
        }

        function updateNotifBadge(count) {
            const badge = document.querySelector('#notifBell #notifBadge');
            if (!badge) return;
            if (count > 0) {
                badge.textContent = count > 99 ? '99+' : count;
                badge.style.display = 'flex';
            } else {
                badge.style.display = 'none';
            }
        }

        async function markNotifsRead() {
            const artistId   = currentUser?.id || currentUser?.artist_id || '';
            const artistName = currentUser?.artistName || '';
            if (!artistId && !artistName) return;
            try {
                await fetch(NOTIF_API, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'mark_notifications_read', artist_id: String(artistId), artist_name: artistName })
                });
                updateNotifBadge(0);
            } catch (e) {}
        }

        function renderNotifDropdown(notifications) {
            const dropdown = document.getElementById('notifDropdown');
            if (!dropdown) return;
            const recent = notifications.slice(0, 10);
            if (recent.length === 0) {
                dropdown.innerHTML = '<p style="color:#888;text-align:center;padding:20px;font-size:13px;">Aucune notification</p>';
                return;
            }
            const items = recent.map(n => {
                const date = new Date(n.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
                const unread = !n.is_read ? 'background:rgba(196,106,75,0.12);border-left:3px solid var(--terre-cuite,#c46a4b);' : 'border-left:3px solid transparent;';
                return `<div style="${unread}padding:12px 16px;border-bottom:1px solid rgba(255,255,255,0.06);cursor:pointer;transition:background 0.15s;" onclick="openNotifOrder('${escapeJsAttr(n.order_number)}')" onmouseover="this.style.background='rgba(255,255,255,0.05)'" onmouseout="this.style.background='${!n.is_read ? 'rgba(196,106,75,0.12)' : 'transparent'}'">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                        <span style="font-size:13px;font-weight:600;color:#fff;line-height:1.4;">${escapeHtml(n.title)}</span>
                        <span style="font-size:11px;color:#666;white-space:nowrap;">${date}</span>
                    </div>
                    <p style="margin:4px 0 0;font-size:12px;color:#aaa;line-height:1.4;">${escapeHtml(n.message)}</p>
                </div>`;
            }).join('');
            // CTA bas du dropdown
            dropdown.innerHTML = items + `
                <div style="padding:10px 16px;text-align:center;border-top:1px solid rgba(255,255,255,0.08);">
                    <button onclick="showArtistSection('orders');toggleNotifDropdown(true);"
                        style="background:linear-gradient(135deg,var(--terre-cuite,#c46a4b),#8b3a20);color:white;border:none;border-radius:8px;padding:8px 18px;font-size:12px;font-weight:700;cursor:pointer;width:100%;">
                        📦 Voir toutes mes commandes
                    </button>
                </div>`;
        }

        function openNotifOrder(orderNumber) {
            toggleNotifDropdown(false);
            showArtistSection('orders');
        }

        function toggleNotifDropdown(forceClose = false) {
            const dropdown = document.getElementById('notifDropdown');
            if (!dropdown) return;
            const isVisible = dropdown.style.display === 'block';
            if (forceClose || isVisible) {
                dropdown.style.display = 'none';
            } else {
                dropdown.style.display = 'block';
                markNotifsRead();
                setTimeout(() => {
                    document.addEventListener('click', function closeOnClick(e) {
                        if (!dropdown.contains(e.target) && e.target.id !== 'notifBell') {
                            dropdown.style.display = 'none';
                            document.removeEventListener('click', closeOnClick);
                        }
                    });
                }, 50);
            }
        }

        function injectNotifBell() {
            if (document.getElementById('notifBell')) return;
            const navBar = document.getElementById('artistNav');
            if (navBar) {
                navBar.insertAdjacentHTML('beforeend', buildBellHTML());
            } else {
                const wrapper = document.createElement('div');
                wrapper.id = 'notifBellWrapper';
                wrapper.style.cssText = 'position:fixed;top:80px;right:16px;z-index:9999;';
                wrapper.innerHTML = buildBellHTML();
                document.body.appendChild(wrapper);
            }
        }

        function buildBellHTML() {
            return `<div style="position:relative;display:inline-block;">
                <button id="notifBell" onclick="toggleNotifDropdown()"
                    style="position:relative;background:rgba(147,51,234,0.15);border:1.5px solid rgba(147,51,234,0.4);
                           color:#fff;width:44px;height:44px;border-radius:50%;cursor:pointer;
                           display:flex;align-items:center;justify-content:center;font-size:20px;
                           transition:all 0.2s;backdrop-filter:blur(10px);"
                    onmouseover="this.style.background='rgba(147,51,234,0.3)'"
                    onmouseout="this.style.background='rgba(147,51,234,0.15)'">
                    🔔
                    <span id="notifBadge"
                        style="display:none;position:absolute;top:-4px;right:-4px;
                               background:#e11d48;color:#fff;font-size:10px;font-weight:700;
                               min-width:18px;height:18px;border-radius:9px;padding:0 4px;
                               align-items:center;justify-content:center;border:2px solid #0f0f0f;">
                        0
                    </span>
                </button>
                <div id="notifDropdown"
                    style="display:none;position:absolute;top:52px;right:0;width:320px;
                           background:#1a1a1a;border:1px solid rgba(147,51,234,0.3);
                           border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,0.6);
                           overflow:hidden;z-index:10000;">
                    <div style="padding:14px 16px;border-bottom:1px solid rgba(255,255,255,0.08);
                                display:flex;justify-content:space-between;align-items:center;">
                        <span style="font-size:14px;font-weight:700;color:#fff;">🔔 Notifications</span>
                        <button onclick="markNotifsRead();toggleNotifDropdown(true);"
                            style="background:none;border:none;color:#9333ea;font-size:12px;cursor:pointer;font-weight:600;">
                            Tout marquer lu
                        </button>
                    </div>
                    <div style="max-height:360px;overflow-y:auto;scrollbar-width:thin;">
                        <p style="color:#888;text-align:center;padding:20px;font-size:13px;">Chargement...</p>
                    </div>
                </div>
            </div>`;
        }

        // Compteur de notifications connu pour détecter les nouvelles arrivées
        let _lastKnownUnreadCount = 0;

        function startNotifPolling() {
            loadArtistNotificationsWithAlert();
            if (_notifPollInterval) clearInterval(_notifPollInterval);
            _notifPollInterval = setInterval(loadArtistNotificationsWithAlert, 30000);
        }

        // ── Poll notifications CLIENT (expédition → "Colis bien reçu") ──────
        let _clientNotifInterval = null;
        let _lastClientUnread = 0;

        function startClientNotifPolling() {
            if (!currentUser || currentUser.isArtist) return; // artistes ont leur propre polling
            _pollClientNotifications();
            if (_clientNotifInterval) clearInterval(_clientNotifInterval);
            _clientNotifInterval = setInterval(_pollClientNotifications, 30000);
        }

        function stopClientNotifPolling() {
            if (_clientNotifInterval) clearInterval(_clientNotifInterval);
            _clientNotifInterval = null;
        }

        async function _pollClientNotifications() {
            const uid = currentUser?.id || currentUser?.googleId || '';
            if (!uid) return;
            try {
                const resp = await fetch(`${ORDERS_API}?action=get_client_notifications&user_id=${encodeURIComponent(uid)}&t=${Date.now()}`);
                const data = await resp.json();
                if (!data.success) return;
                const count = data.unread_count || 0;
                if (count > _lastClientUnread && _lastClientUnread >= 0) {
                    const newest = data.notifications?.[0];
                    if (newest && !newest.is_read) {
                        // 🔔 Toast et rafraîchissement des commandes
                        showToast(newest.title || '📦 Mise à jour de votre commande');
                        // Rafraîchir la liste des commandes si visible
                        if (typeof renderOrders === 'function') renderOrders();
                    }
                }
                _lastClientUnread = count;
            } catch(e) {}
        }

        // Version améliorée : alerte visuelle si nouvelle commande détectée
        async function loadArtistNotificationsWithAlert() {
            const artistName = currentUser?.artistName || '';
            const artistId   = currentUser?.id || currentUser?.artist_id || '';
            if (!artistName && !artistId) return;
            try {
                const params = new URLSearchParams({ action: 'get_notifications', t: Date.now() });
                if (artistName) params.set('artist_name', artistName);
                if (artistId)   params.set('artist_id', artistId);
                const resp = await fetch(`${NOTIF_API}?${params.toString()}`);
                const result = await resp.json();
                if (!result.success) return;

                const count = result.unread_count || 0;
                updateNotifBadge(count);
                if (result.notifications?.length > 0) renderNotifDropdown(result.notifications);

                // 🔔 Si une NOUVELLE notification est arrivée depuis la dernière vérification
                if (count > _lastKnownUnreadCount && _lastKnownUnreadCount >= 0) {
                    const newest = result.notifications?.[0];
                    if (newest && !newest.is_read) {
                        // Toast d'alerte + son (si dispo)
                        showToast('🎉 ' + (newest.title || 'Nouvelle commande !'));
                        // Mettre en avant la cloche visuellement
                        const bell = document.getElementById('notifBell');
                        if (bell) {
                            bell.style.animation = 'none';
                            setTimeout(() => { bell.style.animation = 'ring 0.6s ease 3'; }, 10);
                        }
                        // Rafraîchir la liste des ventes artiste si elle est visible
                        const salesSection = document.getElementById('salesSection');
                        if (salesSection && salesSection.classList.contains('active')) {
                            if (typeof renderArtistOrders === 'function') renderArtistOrders();
                        }
                    }
                }
                _lastKnownUnreadCount = count;
            } catch (e) {
                console.warn('⚠️ Notifications non disponibles:', e.message);
            }
        }

        function stopNotifPolling() {
            if (_notifPollInterval) {
                clearInterval(_notifPollInterval);
                _notifPollInterval = null;
            }
            // Retirer la cloche du DOM
            const bell = document.getElementById('notifBellWrapper');
            if (bell) bell.remove();
            const bellInNav = document.getElementById('notifBell');
            if (bellInNav) bellInNav.closest('div').remove();
        }

        function switchToArtistMode() {
            document.getElementById('clientNav').style.display  = 'none';
            document.getElementById('artistNav').style.display  = 'flex';
            document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
            document.getElementById('artistSpace').style.display = 'block';

            // ⭐ Charger le bon slot de données pour cet artiste
            const artistId = currentUser?.id || currentUser?.googleId || currentUser?.email || 'default';
            db.switchArtist(artistId);
            // Les œuvres et les chiffres viennent du SERVEUR : l'ancienne copie gardée dans ce navigateur
            // (parfois issue d'une ancienne base) n'est plus affichée. « … » en attendant la réponse.
            db.artworks = [];
            _artworksPending = true;
            _artworksFailed  = false;
            _dashServerSales = null;

            hydrateProfile();
            _arkylRafraichirProfilArtiste();
            showArtistSection('dashboard');
            window.scrollTo(0,0);
            // Charger les œuvres depuis le serveur (source de vérité)
            loadArtistArtworksFromServer();
            // 🔔 Notifications commandes
            injectNotifBell();
            startNotifPolling();
        }

        // ⭐ FIX : Compteur de tentatives pour le cold start Render.com
        let _artworksRetryCount = 0;
        const _ARTWORKS_MAX_RETRY = 3;

        // ⭐ Flag global : true pendant le chargement serveur, false après
        let _artworksLoading = false;
        // true tant que le serveur n'a pas donné la liste (requête ou nouvel essai en cours)
        let _artworksPending = false;
        // true si le serveur n'a pas répondu après tous les essais
        let _artworksFailed = false;

        // ⭐ Pagination des œuvres artiste (évite de charger >1MB d'un coup)
        const _ARTWORKS_PER_PAGE = 20;
        let _artworksOffset = 0;
        let _artworksHasMore = true;

        async function loadArtistArtworksFromServer(reset = true) {
            // Vérifier que l'ID artiste est bien défini (jamais charger sans filtre)
            // ⭐ FIX — Accepter l'email en dernier recours si id/googleId sont absents
            const artistServerId = currentUser?.id || currentUser?.googleId || currentUser?.email;
            if (!currentUser || !artistServerId || String(artistServerId) === 'undefined' || String(artistServerId) === 'null') {
                console.warn('⚠️ loadArtistArtworksFromServer: artist_id manquant, chargement annulé');
                _artworksPending = false;
                return;
            }

            // Reset de la pagination si premier chargement
            if (reset) {
                _artworksOffset = 0;
                _artworksHasMore = true;
                db.artworks = [];
            }

            if (!_artworksHasMore || _artworksLoading) return;

            // Afficher le skeleton pendant le chargement
            _artworksLoading = true;
            if (reset) showSkeletonLoader('artworksGrid', 6, 'grid');

            try {
                const url = `/api_galerie_publique.php`
                    + `?artist_id=${encodeURIComponent(artistServerId)}`
                    + `&include_sold=1`
                    + `&limit=${_ARTWORKS_PER_PAGE}&offset=${_artworksOffset}`
                    + `&t=${Date.now()}`;

                const resp = await fetch(url);
                let result = null;
                try { result = await resp.json(); } catch (_) { /* page d'erreur pendant le réveil du serveur */ }

                if (result && result.success && Array.isArray(result.data)) {
                    // Réponse du serveur = la vérité, y compris « aucune œuvre »
                    console.log(`✅ ${result.data.length} œuvres reçues (offset=${_artworksOffset})`);
                    _artworksRetryCount = 0;

                    const newArtworks = result.data.map(art => ({
                        id:          art.id,
                        server_id:   art.id,
                        title:       art.title,
                        category:    art.category,
                        price:       art.price,
                        description: art.description || '',
                        photo:       art.image_url,
                        photos:      [art.image_url].filter(Boolean), // URL unique, pas de tableau lourd
                        technique:   art.technique || '',
                        dimensions:  art.dimensions || null,
                        status:      'published',
                        createdAt:   art.created_at || new Date().toISOString()
                    }));

                    db.artworks = reset ? newArtworks : [...db.artworks, ...newArtworks];
                    _artworksOffset += result.data.length;

                    // Plus de pages si on reçoit moins que la limite demandée
                    if (result.data.length < _ARTWORKS_PER_PAGE) {
                        _artworksHasMore = false;
                    }

                    // Remplace l'ancienne copie locale (qui pouvait venir d'une ancienne base)
                    db._save('artist_artworks', db.artworks);
                    _artworksPending = false;
                    _artworksFailed  = false;
                    _artistRefreshSections();
                } else {
                    // Erreur du serveur (réveil en cours, base momentanément injoignable…) : nouvel essai
                    console.warn('⚠️ Liste des œuvres indisponible :', (result && (result.message || result.error)) || ('HTTP ' + resp.status));
                    _artworksScheduleRetry();
                }
            } catch(e) {
                // Serveur injoignable (Render.com en veille, réseau coupé...) : nouvel essai
                console.error('❌ Erreur loadArtistArtworksFromServer :', e);
                _artworksScheduleRetry();
            } finally {
                _artworksLoading = false;
                renderArtworks();
            }
        }

        /** Nouvel essai (4 s, 8 s, 12 s) ; après le dernier, « — » dans le tableau de bord et un message. */
        function _artworksScheduleRetry() {
            if (_artworksRetryCount < _ARTWORKS_MAX_RETRY) {
                _artworksRetryCount++;
                const delai = _artworksRetryCount * 4000;
                console.log(`🔄 Nouvel essai ${_artworksRetryCount}/${_ARTWORKS_MAX_RETRY} dans ${delai/1000}s (serveur en cours de réveil)`);
                _artworksPending = true;
                setTimeout(() => loadArtistArtworksFromServer(false), delai);
                return;
            }
            _artworksRetryCount = 0;
            _artworksPending = false;
            _artworksFailed  = true;
            _artworksHasMore = true;   // un prochain chargement pourra réessayer
            showToast('⚠️ Vos œuvres n\'ont pas pu être chargées. Réessayez dans un instant.');
            _artistRefreshSections();
        }

        /** Rafraîchit la section affichée (œuvres / tableau de bord) après un chargement. */
        function _artistRefreshSections() {
            const artSection = document.getElementById('artworksSection');
            if (artSection && artSection.classList.contains('active')) renderArtworks();
            const dashSection = document.getElementById('dashboardSection');
            if (dashSection && dashSection.classList.contains('active')) updateDashboard();
        }

        // Charger la page suivante d'œuvres (appelable depuis un bouton "Voir plus")
        async function loadMoreArtistArtworks() {
            await loadArtistArtworksFromServer(false);
        }


        function switchToClientMode() {
            document.getElementById('artistNav').style.display  = 'none';
            document.getElementById('clientNav').style.display  = 'flex';
            document.getElementById('artistSpace').style.display = 'none';
            navigateTo('home');
        }

        // ==================== HYDRATION ====================
        function hydrateProfile(skipToast = false) {
            const acc = getArtistAccount();
            if (!acc) return;

            // Update nav avatar
            const navAvatar = document.getElementById('navAvatar');
            if (navAvatar) {
                if (acc.avatar && (acc.avatar.startsWith('http') || acc.avatar.startsWith('data:'))) {
                    navAvatar.innerHTML = `<img loading="lazy" src="${escapeHtml(acc.avatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" />`;
                } else {
                    navAvatar.textContent = acc.avatar || '🎨';
                }
            }

            // Update welcome banner avatar
            const welcomeAvatar = document.getElementById('welcomeAvatar');
            if (welcomeAvatar) {
                if (acc.avatar && (acc.avatar.startsWith('http') || acc.avatar.startsWith('data:'))) {
                    welcomeAvatar.innerHTML = `<img loading="lazy" src="${escapeHtml(acc.avatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" />`;
                } else {
                    welcomeAvatar.textContent = acc.avatar || '🎨';
                }
            }

            const navArtistName = document.getElementById('navArtistName');
            if (navArtistName) navArtistName.textContent = acc.name || 'Artiste';
            
            const welcomeName = document.getElementById('welcomeName');
            if (welcomeName) welcomeName.textContent = 'Bienvenue, ' + (acc.name || 'Artiste');
            
            const welcomeBio = document.getElementById('welcomeBio');
            if (welcomeBio) welcomeBio.textContent = acc.bio || 'Publiez vos œuvres et développez votre carrière sur ARKYL.';

            let meta = '';
            if (acc.country)   meta += '<span>📍 ' + escapeHtml(acc.country) + '</span>';
            if (acc.specialty && acc.specialty.length) meta += '<span>🎨 ' + acc.specialty.join(' · ') + '</span>';
            if (acc.email)     meta += '<span>✉️ ' + escapeHtml(acc.email) + '</span>';
            
            const welcomeMeta = document.getElementById('welcomeMeta');
            if (welcomeMeta) welcomeMeta.innerHTML = meta;

            // Toast contextualisé - uniquement si pas de skipToast
            if (!skipToast) {
                const fk = 'arkyl_artist_first_visit_done';
                if (!_memStore[fk]) {
                    _memStore[fk] = '1';
                    showToast('🎉 Bienvenue, ' + acc.name + ' ! Votre espace artiste est prêt.');
                } else {
                    showToast('Bienvenue, ' + acc.name + ' ! 🎨');
                }
            }
        }

        // ==================== ARTISTE NAVIGATION ====================
        function filterArtistOrders(status, btn) {
            // Désactiver tous les boutons filtre dans le conteneur parent du bouton cliqué
            if (btn) {
                const filterBar = btn.closest('.filter-bar') || btn.parentElement;
                filterBar.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            }
            const cards = document.querySelectorAll('#artistOrdersContainer .admin-order-card');
            cards.forEach(card => {
                if (status === 'all') { card.style.display = ''; return; }
                // Chercher le statut dans data-status ou dans le texte de la carte
                const statusEl = card.querySelector('[data-status]');
                const cardStatus = statusEl ? statusEl.dataset.status : card.innerText;
                card.style.display = cardStatus.includes(status) ? '' : 'none';
            });
        }

        function showArtistSection(section) {
            document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
            document.querySelectorAll('#artistNav .nav-link').forEach(l => l.classList.remove('active'));

            // « orders » (cloche, bouton « Voir toutes mes commandes ») = onglet Ventes
            if (section === 'orders') section = 'sales';
            const map = { dashboard:'dashboardSection', artworks:'artworksSection', sales:'salesSection', gallery:'artistGallerySection' };
            const navMap = { dashboard:'artNavDashboard', artworks:'artNavArtworks', sales:'artNavSales', gallery:'artNavGallery' };

            // Section inconnue ou absente : retour au tableau de bord plutôt qu'un écran vide
            if (!map[section] || !document.getElementById(map[section])) section = 'dashboard';
            document.getElementById(map[section])?.classList.add('active');
            document.getElementById(navMap[section])?.classList.add('active');

            if (section === 'dashboard') updateDashboard();
            if (section === 'artworks')  renderArtworks();
            if (section === 'sales')     setTimeout(() => renderArtistOrders(), 100);
            if (section === 'gallery')   renderArtistGallery();
            window.scrollTo(0,0);
        }

        // ==================== DASHBOARD ====================
        // Ventes du serveur gardées pendant la visite (évite « … » à chaque rafraîchissement)
        let _dashServerSales = null;

        async function updateDashboard() {
            // Œuvres : nombre donné par le serveur (« … » pendant le chargement, « — » s'il ne répond pas)
            const totalEl = document.getElementById('totalArtworks');
            if (totalEl) totalEl.textContent = _artworksPending ? '…' : (_artworksFailed ? '—' : String(db.artworks.length));

            const revEl   = document.getElementById('totalRevenue');
            const salesEl = document.getElementById('totalSales');
            if (!_dashServerSales) {
                if (revEl)   revEl.textContent = '…';
                if (salesEl) salesEl.textContent = '…';
            }

            // Abonnés de l'artiste (vrai nombre, depuis le serveur)
            const followersEls = document.querySelectorAll('[id="followersCount"]');
            if (followersEls.length && currentUser && (currentUser.artistName || currentUser.name)) {
                fetch(`${FOLLOW_API}?action=status&artist_name=${encodeURIComponent(currentUser.artistName || currentUser.name)}&t=${Date.now()}`)
                    .then(r => r.json())
                    .then(d => {
                        const n = d.success ? Number(d.followers).toLocaleString('fr-FR') : '0';
                        followersEls.forEach(el => { el.textContent = n; });
                    })
                    .catch(() => {});
            }

            // Ventes : uniquement celles du serveur (plus de repli sur d'anciennes données locales)
            let serverSales = null;
            try {
                const artistId = currentUser?.id || db.artistId;
                const resp = await fetch(`/api_commandes.php?action=list&artist_id=${encodeURIComponent(artistId)}`);
                const json = await resp.json();
                if (json.success && Array.isArray(json.orders)) {
                    serverSales = json.orders.filter(o => o.status !== 'annulée');
                    _dashServerSales = serverSales;
                }
            } catch(e) {
                console.warn('⚠️ Impossible de charger les commandes serveur');
            }
            const sales = serverSales || _dashServerSales;   // null : le serveur n'a pas encore répondu

            if (sales) {
                const rev = sales.reduce((sum, o) => {
                    // Utiliser artist_payout si dispo, sinon 65% du total (hors livraison)
                    const payout = parseFloat(o.artist_payout || 0) || parseFloat(o.total || 0) * 0.65;
                    return sum + payout;
                }, 0);
                if (revEl)   revEl.textContent = formatPrice(rev);
                if (salesEl) salesEl.textContent = sales.length;
            } else {
                if (revEl)   revEl.textContent = '—';
                if (salesEl) salesEl.textContent = '—';
            }

            // Activité récente
            const recentActivityEl = document.getElementById('recentActivity');
            if (!recentActivityEl) return;
            const salesList = sales || [];

            if (_artworksPending && salesList.length === 0) {
                recentActivityEl.innerHTML = `
                    <p style="opacity:0.6;line-height:1.8;text-align:center;">Chargement de votre activité…</p>`;
            } else if (_artworksFailed && !sales) {
                recentActivityEl.innerHTML = `
                    <p style="opacity:0.6;line-height:1.8;text-align:center;">Votre activité n’a pas pu être chargée. Réessayez dans un instant.</p>`;
            } else if (db.artworks.length === 0 && salesList.length === 0) {
                recentActivityEl.innerHTML = `
                    <p style="opacity:0.6;line-height:1.8;text-align:center;">
                        🎨 Aucune activité pour le moment<br>
                        Commencez par publier votre première œuvre !
                    </p>`;
            } else {
                let activities = [];

                const recentArtworks = db.artworks.slice(-3).reverse();
                recentArtworks.forEach(a => {
                    activities.push(`✅ Œuvre "${escapeHtml(a.title)}" publiée`);
                });

                salesList.slice(0, 3).forEach(o => {
                    const montant = parseFloat(o.artist_payout || 0) || parseFloat(o.total || 0) * 0.65;
                    activities.push(`💰 Commande #${escapeHtml(String(o.order_number || ''))} — ${formatPrice(montant)}`);
                });

                recentActivityEl.innerHTML = `
                    <p style="opacity:0.8;line-height:1.8;">
                        ${activities.join('<br>')}
                    </p>`;
            }
        }
        
        // Function to reset all artist data (useful for testing or fresh start)
        function resetArtistData() {
            if (confirm('⚠️ Voulez-vous vraiment réinitialiser toutes vos données (œuvres, ventes) ?\n\nCette action est irréversible !')) {
                db.clearAll();
                updateDashboard();
                renderArtworks();
                renderSales();
                showToast('✅ Données réinitialisées avec succès !');
            }
        }
        
        // Expose reset function globally for console access
        window.resetArtistData = resetArtistData;

        // ==================== IMAGES : RÉDUCTION + ENVOI ====================
        // But : accepter des photos de 15 Mo (ou plus) SANS alourdir la base de données.
        //  1. L'image est réduite dans le navigateur (dimension maximale + WebP/JPEG de bonne qualité).
        //  2. Elle est envoyée sur Cloudinary : la base ne garde qu'une adresse de quelques dizaines
        //     de caractères. Si Cloudinary est injoignable, l'image DÉJÀ RÉDUITE est enregistrée en base.
        //  3. Dans les listes, Cloudinary fournit une miniature légère (thumb) : la galerie reste rapide.
        window.ArkylImages = (function () {
            var CLOUD_NAME = 'ddah64j2a';
            var UPLOAD_PRESET = 'arkyl_preset';
            var MAX_INPUT_BYTES = 60 * 1024 * 1024; // fichier d'origine accepté jusqu'à 60 Mo

            // Profils : plus grand côté (px), poids visé (octets), qualité de départ puis minimale
            var PROFILES = {
                artwork: { maxDim: 2000, maxBytes: 700 * 1024, quality: 0.86, minQuality: 0.64 },
                post:    { maxDim: 2000, maxBytes: 700 * 1024, quality: 0.86, minQuality: 0.64 },
                news:    { maxDim: 1600, maxBytes: 400 * 1024, quality: 0.86, minQuality: 0.62 },
                proof:   { maxDim: 1400, maxBytes: 400 * 1024, quality: 0.84, minQuality: 0.60 },
                avatar:  { maxDim: 480,  maxBytes: 70 * 1024,  quality: 0.88, minQuality: 0.60 }
            };

            var _webp = null;
            function supportsWebp() {
                if (_webp !== null) return _webp;
                try {
                    var c = document.createElement('canvas'); c.width = c.height = 1;
                    _webp = c.toDataURL('image/webp').indexOf('data:image/webp') === 0;
                } catch (e) { _webp = false; }
                return _webp;
            }

            function mo(bytes) { return (bytes / 1048576).toFixed(1).replace('.', ','); }

            function decodeWithImg(file) {
                return new Promise(function (resolve, reject) {
                    var url = URL.createObjectURL(file), img = new Image();
                    img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
                    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('impossible de lire cette image (format non pris en charge).')); };
                    img.src = url;
                });
            }
            function decode(file) {
                if (window.createImageBitmap) {
                    // 'from-image' : respecte l'orientation de la photo (téléphones)
                    return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return decodeWithImg(file); });
                }
                return decodeWithImg(file);
            }
            function toBlob(canvas, type, q) {
                return new Promise(function (resolve) { canvas.toBlob(resolve, type, q); });
            }

            // Réduit une image (File/Blob) et renvoie un Blob. Une image déjà petite et légère est gardée telle quelle.
            async function compress(file, profile) {
                var o = typeof profile === 'string' ? PROFILES[profile] : Object.assign({}, PROFILES.artwork, profile || {});
                if (!file || !/^image\//.test(file.type || '')) throw new Error("ce fichier n'est pas une image.");
                if (file.size > MAX_INPUT_BYTES) throw new Error('image trop lourde (' + mo(file.size) + ' Mo, maximum 60 Mo).');
                var bmp = await decode(file);
                var srcW = bmp.width, srcH = bmp.height, longSide = Math.max(srcW, srcH);
                if (file.size <= o.maxBytes && longSide <= o.maxDim && /^image\/(jpeg|webp|png)$/.test(file.type)) {
                    if (bmp.close) bmp.close();
                    return file;
                }
                var type = supportsWebp() ? 'image/webp' : 'image/jpeg';
                var best = null, scale = Math.min(1, o.maxDim / longSide);
                // On vise d'abord la meilleure qualité ; si le poids reste trop élevé, on baisse un peu la
                // qualité, puis (en dernier recours) la dimension de 15 % à chaque tour.
                for (var step = 0; step < 5; step++) {
                    var w = Math.max(1, Math.round(srcW * scale)), h = Math.max(1, Math.round(srcH * scale));
                    var canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
                    var ctx = canvas.getContext('2d');
                    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); } // JPEG : pas de transparence
                    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
                    ctx.drawImage(bmp, 0, 0, w, h);
                    for (var q = o.quality; q >= o.minQuality - 0.001; q -= 0.06) {
                        var blob = await toBlob(canvas, type, q);
                        if (!blob) continue;
                        if (!best || blob.size < best.size) best = blob;
                        if (blob.size <= o.maxBytes) { if (bmp.close) bmp.close(); return blob; }
                    }
                    scale *= 0.85;
                }
                if (bmp.close) bmp.close();
                if (!best) throw new Error('impossible de réduire cette image.');
                return best;
            }

            function blobToDataURL(blob) {
                return new Promise(function (resolve, reject) {
                    var r = new FileReader();
                    r.onload = function () { resolve(r.result); };
                    r.onerror = function () { reject(new Error('lecture impossible')); };
                    r.readAsDataURL(blob);
                });
            }
            function dataURLToBlob(dataUrl) {
                var comma = dataUrl.indexOf(',');
                var meta = dataUrl.slice(5, comma), isB64 = /;base64$/.test(meta);
                var type = meta.replace(/;base64$/, '') || 'application/octet-stream';
                var data = dataUrl.slice(comma + 1);
                var bin = isB64 ? atob(data) : decodeURIComponent(data);
                var arr = new Uint8Array(bin.length);
                for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
                return new Blob([arr], { type: type });
            }

            // Fichier → image réduite sous forme de data:URL (aperçu immédiat)
            async function toDataURL(file, profile) { return blobToDataURL(await compress(file, profile)); }

            async function uploadToCloudinary(blob, folder) {
                var fd = new FormData();
                var ext = blob.type === 'image/webp' ? 'webp' : (blob.type === 'image/png' ? 'png' : 'jpg');
                fd.append('file', blob, 'photo.' + ext);
                fd.append('upload_preset', UPLOAD_PRESET);
                if (folder) fd.append('folder', folder);
                var res = await fetch('https://api.cloudinary.com/v1_1/' + CLOUD_NAME + '/image/upload', { method: 'POST', body: fd });
                var data = await res.json();
                if (!data || !data.secure_url) throw new Error((data && data.error && data.error.message) || 'envoi refusé');
                return data.secure_url;
            }

            // data:image → { url, uploaded } : adresse Cloudinary si possible, sinon l'image réduite en base64
            async function publishDataUrl(dataUrl, profile, folder) {
                var blob = dataURLToBlob(dataUrl);
                var o = PROFILES[profile] || PROFILES.artwork;
                if (blob.size > o.maxBytes * 1.2) blob = await compress(blob, profile); // ancienne image trop lourde
                try {
                    return { url: await uploadToCloudinary(blob, folder), uploaded: true };
                } catch (e) {
                    console.warn('⚠️ Cloudinary indisponible, image réduite enregistrée en base :', e.message);
                    return { url: await blobToDataURL(blob), uploaded: false };
                }
            }

            // Liste de photos : les data:image sont envoyées, les adresses http(s) sont gardées telles quelles
            async function publishAll(list, profile, folder, onProgress) {
                var isData = function (v) { return typeof v === 'string' && v.indexOf('data:image') === 0; };
                var total = list.filter(isData).length, done = 0, out = [];
                out.fallbackCount = 0;
                for (var i = 0; i < list.length; i++) {
                    var src = list[i];
                    if (isData(src)) {
                        done++;
                        if (onProgress) onProgress(done, total);
                        var r = await publishDataUrl(src, profile, folder);
                        if (!r.uploaded) out.fallbackCount++;
                        out.push(r.url);
                    } else {
                        out.push(src);
                    }
                }
                return out;
            }
            async function publishOne(src, profile, folder) {
                if (typeof src === 'string' && src.indexOf('data:image') === 0) return (await publishDataUrl(src, profile, folder)).url;
                return src;
            }

            // Miniature légère pour les listes (images Cloudinary uniquement ; les autres adresses sont inchangées)
            function thumb(url, width) {
                if (typeof url !== 'string') return url;
                var m = /^(https:\/\/res\.cloudinary\.com\/[^\/]+\/image\/upload\/)(.+)$/.exec(url);
                if (!m || /^c_limit,w_\d+/.test(m[2])) return url;
                return m[1] + 'c_limit,w_' + (width || 640) + ',q_auto,f_auto/' + m[2];
            }

            return {
                compress: compress, toDataURL: toDataURL, publishAll: publishAll, publishOne: publishOne,
                publishDataUrl: publishDataUrl, uploadToCloudinary: uploadToCloudinary, thumb: thumb,
                blobToDataURL: blobToDataURL, dataURLToBlob: dataURLToBlob, PROFILES: PROFILES
            };
        })();

        // ==================== PHOTO UPLOAD MANAGEMENT ====================
        let currentImageMode = 'photo'; // Mode photo uniquement
        let currentPhotosData = []; // Store multiple base64 photo data (max 5)


        // Photos d'une œuvre : jusqu'à 60 Mo en entrée, réduites ici avant tout envoi
        async function handleMultiplePhotosUpload(event) {
            const files = Array.from(event.target.files || []);
            event.target.value = ''; // permet de re-choisir la même photo
            if (!files.length) return;

            // Vérifier qu'on ne dépasse pas 5 photos au total
            const remainingSlots = 5 - currentPhotosData.length;
            if (files.length > remainingSlots) {
                showToast(`⚠️ Vous ne pouvez ajouter que ${remainingSlots} photo(s) supplémentaire(s)`);
                return;
            }

            showToast('⏳ Optimisation des photos...');
            let added = 0;
            for (const file of files) {
                if (!file.type.startsWith('image/')) {
                    showToast('⚠️ ' + file.name + ' n\'est pas une image');
                    continue;
                }
                try {
                    currentPhotosData.push(await ArkylImages.toDataURL(file, 'artwork'));
                    added++;
                    updatePhotosPreview();
                } catch (err) {
                    showToast('⚠️ ' + file.name + ' : ' + err.message);
                }
            }
            if (added) showToast(`✅ ${added} photo(s) ajoutée(s)`);
        }

        function updatePhotosPreview() {
            const grid = document.getElementById('photosPreviewGrid');
            grid.innerHTML = currentPhotosData.map((photo, index) => `
                <div style="position: relative; aspect-ratio: 1; border-radius: 12px; overflow: hidden; background: rgba(255,255,255,0.1); border: 2px solid ${index === 0 ? 'rgba(212, 165, 116, 0.8)' : 'rgba(255,255,255,0.2)'};">
                    <img loading="lazy" src="${escapeHtml(photo)}" alt="Photo ${index + 1}" style="width: 100%; height: 100%; object-fit: cover;">
                    ${index === 0 ? '<div style="position: absolute; top: 4px; left: 4px; background: rgba(212, 165, 116, 0.95); color: white; padding: 3px 8px; border-radius: 6px; font-size: 10px; font-weight: 700;">PRINCIPALE</div>' : ''}
                    <button onclick="removePhotoAtIndex(${index})" style="position: absolute; top: 4px; right: 4px; background: rgba(0,0,0,0.7); color: white; border: none; width: 28px; height: 28px; border-radius: 50%; cursor: pointer; font-size: 16px; display: flex; align-items: center; justify-content: center; transition: all 0.2s;" onmouseover="this.style.background='rgba(255,0,0,0.8)'" onmouseout="this.style.background='rgba(0,0,0,0.7)'">×</button>
                    ${index > 0 ? `<button onclick="setMainPhoto(${index})" style="position: absolute; bottom: 4px; left: 4px; background: rgba(255,255,255,0.9); color: #333; border: none; padding: 4px 8px; border-radius: 6px; cursor: pointer; font-size: 10px; font-weight: 600; transition: all 0.2s;" onmouseover="this.style.background='rgba(212, 165, 116, 0.9)'; this.style.color='white'" onmouseout="this.style.background='rgba(255,255,255,0.9)'; this.style.color='#333'">⭐ Principale</button>` : ''}
                </div>
            `).join('');
            
            // Afficher/masquer le placeholder
            document.getElementById('photoPlaceholder').style.display = currentPhotosData.length >= 5 ? 'none' : 'block';
            if (currentPhotosData.length >= 5) {
                document.getElementById('photoUploadContainer').style.display = 'none';
            }
        }

        function removePhotoAtIndex(index) {
            if (confirm('Supprimer cette photo ?')) {
                currentPhotosData.splice(index, 1);
                updatePhotosPreview();
                
                // Réafficher le container d'upload si on a moins de 5 photos
                if (currentPhotosData.length < 5) {
                    document.getElementById('photoUploadContainer').style.display = 'block';
                }
                
                showToast('Photo supprimée');
            }
        }

        function setMainPhoto(index) {
            // Déplacer la photo sélectionnée en première position
            const photo = currentPhotosData.splice(index, 1)[0];
            currentPhotosData.unshift(photo);
            updatePhotosPreview();
            showToast('✅ Photo principale mise à jour');
        }


        function changePhoto(event) {
            event.stopPropagation();
            document.getElementById('artwork-photo-input').click();
        }

        function removePhoto(event) {
            event.stopPropagation();
            currentPhotosData = [];
            updatePhotosPreview();
            document.getElementById('photoUploadContainer').style.display = 'block';
            showToast('Toutes les photos supprimées');
        }

        function resetPhotoUpload() {
            currentPhotosData = [];
            updatePhotosPreview();
            document.getElementById('artwork-photo-input').value = '';
            document.getElementById('photoUploadContainer').style.display = 'block';
        }

        // ==================== PUBLIC PRODUCTS MANAGEMENT ====================
        function addToPublicProducts(artwork) {
            const products = getProducts();
            
            // Trouver le prochain ID disponible
            const maxId = products.length > 0 ? Math.max(...products.map(p => p.id)) : 0;
            
            const publicProduct = {
                id: maxId + 1,
                title: artwork.title,
                artist: artwork.artistName || 'Artiste',
                artistCountry: artwork.artistCountry || '',
                artistAvatar: artwork.artistAvatar || '',
                category: artwork.category,
                price: artwork.price,
                image: artwork.photo,
                photos: artwork.photos || [artwork.photo],
                description: artwork.description || '',
                dimensions: artwork.dimensions || null,
                technique: artwork.technique || null,
                techniqueCustom: artwork.techniqueCustom || null,
                createdAt: new Date().toISOString(),
                // Stocker l'ID de l'artiste pour lier les deux
                artistArtworkId: artwork.id
            };
            
            products.push(publicProduct);
            saveProducts(products);
            
            // Ajouter au storage partagé pour le monitoring en temps réel
            const artworkKey = `artwork:${publicProduct.id}`;
            window.storage.set(artworkKey, JSON.stringify(publicProduct), true).then(() => {
                console.log('✅ Œuvre ajoutée au storage partagé:', artworkKey);
            }).catch(err => {
                console.log('⚠️ Erreur ajout storage:', err);
            });
            
            console.log('✅ Œuvre ajoutée à la galerie publique:', publicProduct);
        }

        function updatePublicProduct(artistArtworkId, artwork) {
            const products = getProducts();
            const index = products.findIndex(p => p.artistArtworkId === artistArtworkId);
            
            if (index > -1) {
                products[index] = {
                    ...products[index],
                    title: artwork.title,
                    category: artwork.category,
                    price: artwork.price,
                    image: artwork.photo,
                    photos: artwork.photos || [artwork.photo],
                    description: artwork.description || '',
                    dimensions: artwork.dimensions || null,
                    technique: artwork.technique || null,
                    techniqueCustom: artwork.techniqueCustom || null
                };
                
                saveProducts(products);
            }
        }

        function removeFromPublicProducts(artistArtworkId) {
            const products = getProducts();
            const productToRemove = products.find(p => p.artistArtworkId === artistArtworkId);
            const filtered = products.filter(p => p.artistArtworkId !== artistArtworkId);
            
            if (filtered.length < products.length) {
                saveProducts(filtered);
                
                // Supprimer aussi du storage partagé
                if (productToRemove && productToRemove.id) {
                    const artworkKey = `artwork:${productToRemove.id}`;
                    window.storage.delete(artworkKey, true).then(() => {
                        console.log('✅ Œuvre supprimée du storage partagé:', artworkKey);
                    }).catch(err => {
                        console.log('⚠️ Erreur suppression storage:', err);
                    });
                }
            }
        }

        // ==================== ARTWORKS ====================
        function openArtworkModal(id) {
            editingArtworkId = id || null;
            window._editFullLoad = null;
            resetPhotoUpload(); // Reset photo state
            
            if (id) {
                const a = db.artworks.find(x => String(x.id) === String(id));
                if (a) {
                    document.getElementById('artwork-title').value       = a.title;
                    document.getElementById('artwork-category').value    = a.category;
                    document.getElementById('artwork-price').value       = a.price;
                    document.getElementById('artwork-description').value = a.description || '';
                    
                    // Dimensions
                    document.getElementById('artwork-width').value  = a.dimensions?.width || '';
                    document.getElementById('artwork-height').value = a.dimensions?.height || '';

                    // Pays / Ville
                    const countryEl = document.getElementById('artwork-country');
                    const cityEl    = document.getElementById('artwork-city');
                    // Pré-sélectionner le pays dans le <select>
                    if (countryEl) {
                        const paysVal = a.country || a.artist_country || a.artistCountry || '';
                        countryEl.value = paysVal;
                        // Si la valeur n'est pas dans la liste, on la force quand même
                        if (countryEl.value !== paysVal && paysVal) {
                            // Chercher une option correspondante (insensible à la casse)
                            const opts = Array.from(countryEl.options);
                            const match = opts.find(o => o.value.toLowerCase() === paysVal.toLowerCase());
                            if (match) countryEl.value = match.value;
                        }
                    }
                    // Charger les villes du pays sélectionné, puis sélectionner la ville sauvegardée
                    if (typeof window.artworkOnPaysChange === 'function') {
                        const paysVal = countryEl?.value || '';
                        const villeVal = a.city || '';
                        if (paysVal) {
                            window.artworkOnPaysChange(paysVal).then(() => {
                                if (cityEl && villeVal) {
                                    cityEl.value = villeVal;
                                    // Si pas dans la liste, chercher insensible à la casse
                                    if (!cityEl.value) {
                                        const match = Array.from(cityEl.options).find(o =>
                                            o.value.toLowerCase() === villeVal.toLowerCase());
                                        if (match) cityEl.value = match.value;
                                    }
                                }
                            });
                        }
                    } else if (cityEl) {
                        cityEl.value = a.city || '';
                    }

                    
                    // Technique
                    document.getElementById('artwork-technique').value = a.technique || '';
                    if (a.technique === 'Autre' || (a.techniqueCustom && a.techniqueCustom !== a.technique)) {
                        document.getElementById('artwork-technique-custom').style.display = 'block';
                        document.getElementById('artwork-technique-custom').value = a.techniqueCustom || '';
                    }
                    
                    // Handle photos if exist
                    if (a.photos && a.photos.length > 0) {
                        currentPhotosData = [...a.photos];
                        updatePhotosPreview();
                    } else if (a.photo) {
                        // Compatibilité avec ancien système mono-photo
                        currentPhotosData = [a.photo];
                        updatePhotosPreview();
                    }

                    // Poids (grammes) : affiché pour ne pas être remis à zéro à l'enregistrement
                    const weightEl = document.getElementById('artwork-weight');
                    if (weightEl) weightEl.value = a.weight_g || '';

                    // La liste du portfolio ne contient que la photo de couverture : on recharge l'œuvre
                    // complète (toutes les photos + le poids) pour qu'une modification ne supprime rien.
                    window._editFullLoad = (async () => {
                        try {
                            const r = await fetch(`/api_galerie_publique.php?artwork_id=${encodeURIComponent(id)}&t=${Date.now()}`);
                            const j = await r.json();
                            if (j.success && j.data && String(editingArtworkId) === String(id)) {
                                const full = Array.isArray(j.data.photos) ? j.data.photos.filter(Boolean) : [];
                                if (full.length) {
                                    // photos ajoutées entre-temps sur cet appareil : conservées à la suite
                                    // (les adresses /api_image.php de la liste désignent les photos déjà reçues ici)
                                    currentPhotosData = [...full, ...currentPhotosData.filter(p => !full.includes(p) && !/\/api_image\.php\?/.test(String(p)))];
                                    updatePhotosPreview();
                                }
                                if (weightEl && j.data.weight_g && !weightEl.value) weightEl.value = j.data.weight_g;
                            }
                        } catch (e) { /* on garde ce qu'on a */ }
                    })();
                }
            } else {
                document.getElementById('artwork-title').value       = '';
                document.getElementById('artwork-category').value    = '';
                document.getElementById('artwork-price').value       = '';
                document.getElementById('artwork-description').value = '';
                document.getElementById('artwork-width').value       = '';
                document.getElementById('artwork-height').value      = '';

                const countryEl = document.getElementById('artwork-country');
                const cityEl    = document.getElementById('artwork-city');
                // artwork-country est maintenant un <select>
                if (countryEl) { countryEl.value = ''; countryEl.selectedIndex = 0; }
                if (cityEl)    cityEl.value = '';

                document.getElementById('artwork-technique').value   = '';
                document.getElementById('artwork-technique-custom').value = '';
                document.getElementById('artwork-technique-custom').style.display = 'none';
                const weightNew = document.getElementById('artwork-weight');
                if (weightNew) weightNew.value = '';
            }
            document.getElementById('artworkModal').classList.add('show');
        }

        // Gestion de l'affichage du champ technique personnalisé
        document.addEventListener('DOMContentLoaded', function() {
            const techniqueSelect = document.getElementById('artwork-technique');
            const techniqueCustomInput = document.getElementById('artwork-technique-custom');
            
            if (techniqueSelect && techniqueCustomInput) {
                techniqueSelect.addEventListener('change', function() {
                    if (this.value === 'Autre' || this.value === '') {
                        techniqueCustomInput.style.display = 'block';
                    } else {
                        techniqueCustomInput.style.display = 'none';
                    }
                });
            }
        });

        function closeArtworkModal() {
            document.getElementById('artworkModal').classList.remove('show');
        }

        async function saveArtwork() {
            const title = document.getElementById('artwork-title').value.trim();
            const cat   = document.getElementById('artwork-category').value;
            if (!title || !cat) { showToast('Titre et catégorie obligatoires'); return; }

            // Validate that we have at least one photo
            if (!currentPhotosData || currentPhotosData.length === 0) {
                showToast('⚠️ Veuillez ajouter au moins une photo de l\'œuvre');
                return;
            }

            // Get artist account info
            const artistAccount = getArtistAccount();
            if (!artistAccount) {
                showToast('❌ Compte artiste non trouvé');
                return;
            }

            // Get dimensions
            const width  = parseFloat(document.getElementById('artwork-width').value)  || null;
            const height = parseFloat(document.getElementById('artwork-height').value) || null;

            // Poids du colis pour les frais La Poste (en grammes) : obligatoire
            const weight_g = parseInt(document.getElementById('artwork-weight')?.value) || 0;
            if (weight_g <= 0) {
                showToast('⚖️ Indiquez le poids du colis en grammes (emballage compris)');
                document.getElementById('artwork-weight')?.focus();
                return;
            }
            if (weight_g > 30000) {
                showToast('ℹ️ Plus de 30 kg : La Poste ne pourra pas être proposée pour cette œuvre');
            }

            // Get country / city
            // artwork-country = <select> → .value retourne l'option sélectionnée
            const artworkCountry = (document.getElementById('artwork-country')?.value || '').trim();
            const artworkCity    = (document.getElementById('artwork-city')?.value    || '').trim();
            // Vérification : pays ET ville obligatoires pour le calcul des frais
            if (!artworkCountry) {
                showToast('⚠️ Sélectionnez le pays où se trouve l\'œuvre');
                document.getElementById('artwork-country')?.focus();
                return;
            }
            const artworkCityVal = (document.getElementById('artwork-city')?.value || '').trim();
            if (!artworkCityVal) {
                showToast('⚠️ Sélectionnez la ville où se trouve l\'œuvre');
                document.getElementById('artwork-city')?.focus();
                return;
            }
            
            // Get technique
            const technique = document.getElementById('artwork-technique').value;
            const techniqueCustom = document.getElementById('artwork-technique-custom').value.trim();

            const artwork = {
                title: title,
                category: cat,
                price: parseFloat(document.getElementById('artwork-price').value) || 0,
                description: document.getElementById('artwork-description').value.trim(),
                imageMode: 'photo',
                photos: currentPhotosData, // Array de photos
                photo: currentPhotosData[0], // Photo principale
                dimensions: (width || height) ? { width, height } : null,
                weight_g: weight_g || 0,
                technique: technique || null,
                techniqueCustom: (technique === 'Autre' || techniqueCustom) ? techniqueCustom : null,
                emoji: '🎨',
                country: artworkCountry || '',
                city: artworkCity || '',
                artistName: artistAccount.name || 'Artiste',
                artistCountry: artworkCountry || artistAccount.country || '',
                artistAvatar: artistAccount.avatar || ''
            };

            // Empêche le double envoi pendant que les photos partent
            const saveBtn = document.querySelector('#artworkModal [onclick="saveArtwork()"]');
            if (saveBtn) saveBtn.disabled = true;
            showToast('📤 Publication en cours...');
            const wasEditing = editingArtworkId;

            try {
                // En modification : attendre que toutes les photos de l'œuvre soient chargées
                if (wasEditing && window._editFullLoad) { try { await window._editFullLoad; } catch (e) { /* ignoré */ } }

                // 1) Photos : réduites puis envoyées sur Cloudinary (la base ne garde qu'une adresse).
                //    Si Cloudinary est injoignable, l'image déjà réduite est enregistrée en base à la place.
                const photosOut = await ArkylImages.publishAll(currentPhotosData.slice(), 'artwork', 'arkyl/oeuvres',
                    (i, n) => showToast(`📤 Envoi de la photo ${i}/${n}...`));
                artwork.photos = photosOut;
                artwork.photo  = photosOut[0];

                // 2) SERVEUR D'ABORD : une œuvre n'est « publiée » que si le serveur l'a enregistrée.
                //    En cas d'échec, rien n'est gardé sur cet appareil et la fenêtre reste ouverte.
                let serverId = null;
                if (wasEditing) {
                    const resp = await fetch('/api_modifier_oeuvre.php', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            artwork_id: parseInt(wasEditing) || wasEditing,
                            artist_id: currentUser.id || currentUser.googleId,
                            title: artwork.title,
                            category: artwork.category,
                            price: artwork.price,
                            description: artwork.description || '',
                            image_url: artwork.photo || null,
                            photos: artwork.photos || [],
                            technique: artwork.technique || '',
                            dimensions: artwork.dimensions || null,
                            weight_g: artwork.weight_g > 0 ? artwork.weight_g : null, // vide = on ne change pas le poids existant
                            country: artwork.country || '',
                            city: artwork.city || ''
                        })
                    });
                    const res = await resp.json().catch(() => null);
                    if (!res || !res.success) throw new Error((res && (res.message || res.error)) || 'réponse du serveur invalide');
                } else {
                    const response = await fetch('/api_ajouter_oeuvre.php', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            title: artwork.title,
                            category: artwork.category,
                            price: artwork.price,
                            description: artwork.description || '',
                            artist_id: currentUser.id,
                            artist_name: artwork.artistName,
                            artist_country: artwork.artistCountry || '',
                            country: artwork.country || '',
                            city: artwork.city || '',
                            image_url: artwork.photo,
                            photos: artwork.photos || [],
                            technique: artwork.technique || '',
                            dimensions: artwork.dimensions || null,
                            weight_g: artwork.weight_g || 0,
                            status: 'publiée'
                        })
                    });
                    const result = await response.json().catch(() => null);
                    if (!result || !result.success) throw new Error((result && (result.message || result.error)) || 'réponse du serveur invalide');
                    serverId = result.id || result.artwork_id || null;
                }

                // 3) Le serveur a accepté : on met à jour la copie locale (affichage rapide du portfolio).
                //    Un souci ici est sans gravité : la liste est de toute façon rechargée depuis le serveur.
                try {
                    if (wasEditing) {
                        db.updateArtwork(wasEditing, artwork);
                        updatePublicProduct(wasEditing, artwork);
                    } else {
                        db.addArtwork(artwork);
                        const added = db.artworks[db.artworks.length - 1];
                        if (serverId && added) {
                            added.id = serverId;
                            added.server_id = serverId;
                            db._save('artist_artworks', db.artworks);
                        }
                    }
                } catch (localErr) {
                    console.warn('⚠️ Copie locale non mise à jour :', localErr.message);
                }
            } catch (error) {
                console.error('Erreur publication:', error);
                if (saveBtn) saveBtn.disabled = false;
                // La fenêtre reste ouverte : rien n'est perdu, l'artiste peut réessayer
                showToast('❌ Œuvre NON publiée : ' + String(error.message).replace(/[.\s]+$/, '') + '. Vérifiez votre connexion puis réessayez.');
                return;
            }

            if (saveBtn) saveBtn.disabled = false;
            closeArtworkModal();
            renderArtworks();
            updateDashboard();
            showToast('✅ Œuvre publiée et visible par tous !');

            // Recharger depuis le serveur pour avoir les vrais IDs et données
            _artworksRetryCount = 0;
            setTimeout(() => loadArtistArtworksFromServer(), 1500);

            // Invalider le cache galerie pour que la nouvelle œuvre apparaisse
            try { localStorage.removeItem('arkyl_galerie_v4'); } catch(e) {}
            window.toutesLesOeuvres = [];
            window._galerieEnCours = false;

            // Rafraîchir la galerie publique depuis le serveur
            if (typeof chargerLaVraieGalerie === 'function') {
                setTimeout(() => chargerLaVraieGalerie(), 800);
            }
        }

        function renderArtworks() {
            const c = document.getElementById('artworksGrid');
            if (!c) return;
            if (!db.artworks.length) {
                // ⭐ FIX : Skeleton UNIQUEMENT si le chargement est en cours
                // Avant : skeleton permanent si user connecté → boucle infinie
                if (_artworksLoading || _artworksPending) {
                    showSkeletonLoader('artworksGrid', 6, 'grid');
                } else {
                    c.innerHTML = "<p style=\"text-align:center;opacity:0.7;grid-column:1/-1;padding:40px;\">Aucune œuvre. Commencez à créer votre portfolio ! 🎨</p>";
                }
                return;
            }
            c.innerHTML = db.artworks.map(a => {
                // Determine what to display: photo or emoji
                let imageContent = '';
                if (a.photo) {
                    imageContent = `<img loading="lazy" src="${a.photo}" alt="${escapeHtml(a.title)}" style="width:100%;height:100%;object-fit:cover;">`;
                } else {
                    imageContent = `<span style="font-size:70px;">${a.emoji || '🎨'}</span>`;
                }
                
                return `
                <div class="artwork-card">
                    <div class="artwork-image">
                        ${imageContent}
                        <div class="artwork-status ${escapeHtml(a.status)}">${a.status==='published'?'Publiée':'En attente'}</div>
                    </div>
                    <div class="artwork-info">
                        <div class="artwork-title">${escapeHtml(a.title)}</div>
                        <div class="artwork-price">${formatPrice(a.price)}</div>
                        <div class="artwork-meta"><span>🏷️ ${escapeHtml(a.category)}</span><span>👁️ 0 vues</span></div>
                        <div class="artwork-actions">
                            <button class="btn-small btn-edit" onclick="openArtworkModal(${a.id})">✏️ Modifier</button>
                            <button class="btn-small btn-delete" onclick="deleteArtwork(${a.id})">🗑️ Supprimer</button>
                        </div>
                    </div>
                </div>`;
            }).join('');
        }

        async function deleteArtwork(id) {
            if (!confirm('Supprimer cette œuvre de votre portfolio et de la galerie publique ?')) return;
            
            try {
                // Appel API pour supprimer de la base de données PostgreSQL
                const resp = await fetch('/api_supprimer_oeuvre.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: id })
                });
                const data = await resp.json();
                if (!data.success) {
                    showToast('❌ Erreur serveur : ' + (data.message || 'Suppression impossible'));
                    return;
                }

                // Supprimer du cache local et du storage partagé
                removeFromPublicProducts(id);
                db.deleteArtwork(id);

                // ✅ FIX : invalider le cache galerie
                try { localStorage.removeItem('arkyl_galerie_v4'); } catch(e) {}
                window.toutesLesOeuvres = [];
                window._galerieEnCours = false;

                showToast('✅ Œuvre supprimée de votre portfolio et de la galerie');
                renderArtworks();
                updateDashboard();
                if (typeof chargerLaVraieGalerie === 'function') setTimeout(() => chargerLaVraieGalerie(), 500);
            } catch (error) {
                showToast('❌ ' + error.message);
                console.error('Erreur de suppression:', error);
            }
        }

        // ==================== PUBLIC PRODUCTS MANAGEMENT ====================
        // ==================== SALES ====================
        function renderSales() {
            const tbody = document.getElementById('salesTableBody');
            if (!db.sales.length) { tbody.innerHTML='<tr><td colspan="5" style="text-align:center;opacity:0.7;">Aucune vente</td></tr>'; return; }
            tbody.innerHTML = db.sales.map(s => `<tr>
                <td>${new Date(s.date).toLocaleDateString('fr-FR')}</td>
                <td><strong>${escapeHtml(s.artwork)}</strong></td>
                <td>${escapeHtml(s.client)}</td>
                <td><strong>${formatPrice(s.price)}</strong></td>
                <td><span style="background:${s.status==='Livrée'?'rgba(76,175,80,0.3)':'rgba(255,193,7,0.3)'};padding:5px 12px;border-radius:12px;font-size:12px;">${escapeHtml(s.status)}</span></td>
            </tr>`).join('');
        }

        // ==================== ARTIST GALLERY ====================
        function renderArtistGallery() {
            const products = getProducts();
            // 🔐 Filtrer pour n'afficher que les œuvres de l'artiste connecté
            const artistProducts = products.filter(p => 
                p.artist && currentUser.name &&
                p.artist.toLowerCase() === currentUser.name.toLowerCase()
            );
            const filtered = currentGalleryFilter === 'all' ? artistProducts : artistProducts.filter(p => p.category === currentGalleryFilter);
            const grid = document.getElementById('artistGalleryGrid');
            if (!filtered.length) {
                showSkeletonLoader('artistGalleryGrid', 6, 'grid');
                return;
            }
            grid.innerHTML = filtered.map(p => `
                <div class="artwork-card" onclick="artistViewProductDetail(${p.id})">
                    <div class="artwork-image"><img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}" style="width:100%;height:100%;object-fit:cover;" loading="lazy" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22400%22%3E%3Crect fill=%22%23ddd%22 width=%22400%22 height=%22400%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2248%22%3E🎨%3C/text%3E%3C/svg%3E'"></div>
                    <div class="artwork-info">
                        <div class="artwork-title">${escapeHtml(p.title)}</div>
                        <div style="font-size:13px;opacity:0.8;margin-bottom:8px;cursor:pointer;" onclick="artistViewArtistDetail(event,'${escapeJsAttr(p.artist)}')">par ${escapeHtml(p.artist)}</div>
                        <div class="artwork-price">${formatPrice(p.price)}</div>
                        <div class="artwork-meta"><span>🏷️ ${escapeHtml(p.category)}</span><span>${escapeHtml(p.badge)}</span></div>
                    </div>
                </div>`).join('');
        }

        function filterArtistGallery(cat, event) {
            currentGalleryFilter = cat;
            document.querySelectorAll('#artistGalleryFilters .filter-btn').forEach(b => b.classList.remove('active'));
            if (event && event.target) {
                event.target.classList.add('active');
            }
            renderArtistGallery();
        }

        // ==================== ARTISTE : PRODUCT DETAIL ====================
        function artistViewProductDetail(productId) {
            const allProducts = getProducts();
            const product = allProducts.find(p => p.id === productId);
            if (!product) return;
            document.getElementById('artistProductDetailContainer').innerHTML = `
                <div class="product-detail">
                    <div class="product-detail-grid">
                        <div class="product-detail-image"><img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.title)}" style="width:100%;height:100%;object-fit:contain;background:rgba(0,0,0,0.2);border-radius:20px;" loading="lazy" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22400%22%3E%3Crect fill=%22%23ddd%22 width=%22400%22 height=%22400%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2248%22%3E🎨%3C/text%3E%3C/svg%3E'"></div>
                        <div class="product-detail-info">
                            <div class="product-detail-title">${escapeHtml(product.title)}</div>
                            <div class="product-detail-artist" onclick="artistViewArtistDetail(event,'${escapeJsAttr(product.artist)}')" style="cursor:pointer;">👨‍🎨 par ${escapeHtml(product.artist)}</div>
                            <div class="product-detail-price">${formatPrice(product.price)}</div>
                            <div class="product-detail-meta">
                                <div class="meta-item"><div class="meta-label">Catégorie</div><div class="meta-value">${escapeHtml(product.category)}</div></div>
                                <div class="meta-item"><div class="meta-label">Statut</div><div class="meta-value">${escapeHtml(product.badge)}</div></div>
                                <div class="meta-item"><div class="meta-label">Dimensions</div><div class="meta-value">80 × 60 cm</div></div>
                                <div class="meta-item"><div class="meta-label">Technique</div><div class="meta-value">Huile sur toile</div></div>
                            </div>
                            <div class="product-detail-description">
                                <h3 style="margin-bottom:10px;">Description</h3>
                                <p>Cette magnifique œuvre capture l'essence de l'art africain contemporain. Créée avec passion, elle représente ${escapeHtml(product.title.toLowerCase())} à travers le regard unique de ${escapeHtml(product.artist)}.</p>
                            </div>
                            <div class="product-detail-actions">
                                <button class="btn-large btn-primary" onclick="showToast('Fonctionnalité disponible pour les clients')">🛒 Voir dans la boutique</button>
                                <button class="btn-large btn-secondary" onclick="showToast('Œuvre ajoutée à vos inspirations')">⭐ Inspirations</button>
                            </div>
                        </div>
                    </div>
                </div>`;
            document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
            document.getElementById('artistProductDetailSection').classList.add('active');
            window.scrollTo(0,0);
        }

        // ==================== ARTISTE : ARTIST DETAIL ====================
        function artistViewArtistDetail(event, artistName) {
            event.stopPropagation();
            if (!artistName) return;
            window.location.href = `profil.html?name=${encodeURIComponent(artistName)}`;
        }
        // ==================== INIT ====================
        // ==================== PULL TO REFRESH ====================
        let touchStartY = 0;
        let touchCurrentY = 0;
        let touchStartX = 0;
        let touchCurrentX = 0;
        let isPulling = false;
        let isRefreshing = false;
        let isSwiping = false;

        document.addEventListener('touchstart', function(e) {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            
            // Check for pull to refresh (at top of page)
            if (window.scrollY === 0 && !isRefreshing) {
                isPulling = true;
            }
            
            // Check for swipe back (from left edge)
            if (touchStartX < 50 && currentHistoryIndex > 0) {
                isSwiping = true;
            }
        }, { passive: true });

        document.addEventListener('touchmove', function(e) {
            touchCurrentX = e.touches[0].clientX;
            touchCurrentY = e.touches[0].clientY;
            
            // Handle pull to refresh
            if (isPulling && !isRefreshing) {
                const pullDistance = touchCurrentY - touchStartY;
                
                if (pullDistance > 0 && pullDistance < 100) {
                    const pullToRefresh = document.getElementById('pullToRefresh');
                    pullToRefresh.classList.add('visible');
                    pullToRefresh.style.transform = `translateY(${Math.min(pullDistance - 80, 0)}px)`;
                }
            }
            
            // Handle swipe back gesture
            if (isSwiping) {
                const swipeDistance = touchCurrentX - touchStartX;
                if (swipeDistance > 50) {
                    // Show visual feedback for swipe
                    document.body.style.transform = `translateX(${Math.min(swipeDistance * 0.3, 100)}px)`;
                    document.body.style.transition = 'none';
                }
            }
        }, { passive: true });

        document.addEventListener('touchend', function(e) {
            // Handle pull to refresh
            if (isPulling && !isRefreshing) {
                const pullDistance = touchCurrentY - touchStartY;
                const pullToRefresh = document.getElementById('pullToRefresh');
                
                if (pullDistance > 80) {
                    refreshPage();
                } else {
                    pullToRefresh.classList.remove('visible');
                    pullToRefresh.style.transform = '';
                }
                
                isPulling = false;
            }
            
            // Handle swipe back
            if (isSwiping) {
                const swipeDistance = touchCurrentX - touchStartX;
                
                if (swipeDistance > 100) {
                    // Trigger back navigation
                    goBack();
                }
                
                // Reset body transform
                document.body.style.transition = 'transform 0.3s ease';
                document.body.style.transform = '';
                setTimeout(() => {
                    document.body.style.transition = '';
                }, 300);
                
                isSwiping = false;
            }
            
            touchStartX = 0;
            touchStartY = 0;
            touchCurrentX = 0;
            touchCurrentY = 0;
        }, { passive: true });

        function refreshPage() {
            if (isRefreshing) return;
            
            isRefreshing = true;
            const pullToRefresh = document.getElementById('pullToRefresh');
            pullToRefresh.classList.add('refreshing');
            
            // Simulate loading
            setTimeout(() => {
                // Refresh current page content
                const currentPage = document.querySelector('.page.active');
                if (currentPage && currentPage.id === 'homePage') {
                    (typeof afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) ? afficherOeuvresFiltrees() : (typeof chargerLaVraieGalerie === 'function' ? chargerLaVraieGalerie() : null);
                } else if (currentPage && currentPage.id === 'favoritesPage') {
                    renderFavorites();
                } else if (currentPage && currentPage.id === 'cartPage') {
                    renderCart();
                } else if (currentPage && currentPage.id === 'artistDetailPage') {
                    // Recharger le profil artiste actuel
                    const artistNameElement = document.querySelector('.artist-detail-name');
                    if (artistNameElement) {
                        const artistName = artistNameElement.textContent.trim();
                        viewArtistDetail(artistName);
                    }
                }
                
                // Update badges
                updateBadges();
                renderNotifications();
                
                showToast('✅ Page actualisée');
                
                // Hide refresh indicator
                pullToRefresh.classList.remove('visible', 'refreshing');
                pullToRefresh.style.transform = '';
                isRefreshing = false;
            }, 1000);
        }

        function manualRefresh() {
            if (isRefreshing) return;
            
            const btn = event.target.closest('.icon-btn');
            btn.style.animation = 'spin 0.5s linear';
            
            setTimeout(() => {
                btn.style.animation = '';
            }, 500);
            
            showLoading();
            
            setTimeout(() => {
                // Refresh current page content
                const currentPage = document.querySelector('.page.active');
                if (currentPage && currentPage.id === 'homePage') {
                    (typeof afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) ? afficherOeuvresFiltrees() : (typeof chargerLaVraieGalerie === 'function' ? chargerLaVraieGalerie() : null);
                } else if (currentPage && currentPage.id === 'favoritesPage') {
                    renderFavorites();
                } else if (currentPage && currentPage.id === 'cartPage') {
                    renderCart();
                }
                
                // Update badges and notifications
                updateBadges();
                renderNotifications();
                
                hideLoading();
                showToast('✅ Page actualisée');
            }, 600);
        }

        // ==================== NAVIGATION HISTORY ====================
        if (typeof window._navigationHistory === 'undefined') window._navigationHistory = [];
        var navigationHistory = window._navigationHistory;
        if (typeof window._currentHistoryIndex === 'undefined') window._currentHistoryIndex = -1;
        var currentHistoryIndex = window._currentHistoryIndex;

        // Chaque page de l'appli est aussi une étape de l'historique du navigateur : le bouton « retour »
        // du téléphone (Android) revient à la page précédente — avant, il fermait l'application.
        function updateNavigationHistory(page) {
            if (navigationHistory[currentHistoryIndex] === page) { updateBackButton(); return; }   // déjà sur cette page
            // Remove any forward history when navigating to a new page
            navigationHistory.splice(currentHistoryIndex + 1);
            navigationHistory.push(page);
            currentHistoryIndex = navigationHistory.length - 1;
            try {
                if (currentHistoryIndex === 0) {
                    // Étape « garde » avant la première page : un retour avec une fenêtre ouverte la ferme d'abord
                    history.replaceState({ arkylIdx: -1 }, '');
                    history.pushState({ arkylIdx: 0 }, '');
                } else {
                    history.pushState({ arkylIdx: currentHistoryIndex }, '');
                }
            } catch (e) { /* navigation privée très restreinte : ignoré */ }
            updateBackButton();
        }

        /** Ferme la fenêtre ouverte au premier plan (menu, visionneuse, fiche…). Renvoie true si une fenêtre a été fermée. */
        function _arkylCloseTopOverlay() {
            const $ = id => document.getElementById(id);
            const shown = el => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
            const tryClose = (cond, fn) => { if (!cond) return false; try { fn(); } catch (e) { /* ignoré */ } return true; };
            if (tryClose($('arkylInstallGuide'), () => window.ArkylInstall.closeGuide())) return true;
            if (tryClose($('arkylMessageDetail'), () => window.ArkylMessages.closeDetail())) return true;
            if (tryClose(shown($('boliaAdminModal')), () => boliaCloseAdmin())) return true;
            if (tryClose(shown($('boliaLightbox')) && !$('boliaLightbox').classList.contains('is-closing'), () => boliaDetailBack())) return true;   // œuvre précédente, ou fermeture
            if (tryClose($('arkylNewsLightbox'), () => closeNewsLightbox())) return true;
            if (tryClose(shown($('imageLightboxOverlay')), () => closeImageLightbox())) return true;
            if (tryClose(shown($('contactModal')), () => closeContactModal())) return true;
            const modal = document.querySelector('.modal.show, .notification-modal.show, .artist-edit-modal.show');
            if (modal) {
                const closers = {
                    artistRegModal: 'closeArtistRegistration', artworkModal: 'closeArtworkModal', artistModal: 'closeArtistModal',
                    newsModal: 'closeNewsModal', notificationModal: 'closeNotificationModal', artistEditModal: 'closeArtistEditModal'
                };
                const fn = closers[modal.id];
                if (fn && typeof window[fn] === 'function') { try { window[fn](); } catch (e) { modal.classList.remove('show'); } }
                else modal.classList.remove('show');
                return true;
            }
            const notif = $('notificationsPanel');
            if (tryClose(notif && notif.classList.contains('show'), () => notif.classList.remove('show'))) return true;
            const burger = $('hamburgerDropdown');
            if (tryClose(burger && burger.classList.contains('open'), () => closeHamburgerMenu())) return true;
            return false;
        }

        window.addEventListener('popstate', function (e) {
            const st = e.state;
            if (!st || typeof st.arkylIdx !== 'number') return;      // pas une étape de l'appli
            // 1) Une fenêtre est ouverte : le retour la ferme et on reste sur la page
            if (_arkylCloseTopOverlay()) {
                try { history.pushState({ arkylIdx: Math.max(0, currentHistoryIndex) }, ''); } catch (err) { /* ignoré */ }
                return;
            }
            // 2) Retour depuis la première page : on laisse le téléphone quitter l'application
            if (st.arkylIdx < 0) { history.back(); return; }
            // 3) Page précédente (ou suivante)
            const idx = Math.min(st.arkylIdx, navigationHistory.length - 1);
            if (idx === currentHistoryIndex || idx < 0) return;
            currentHistoryIndex = idx;
            navigateToWithoutHistory(navigationHistory[idx]);
            updateBackButton();
        });

        function updateBackButton() {
            const backButton = document.getElementById('backButton');
            if (currentHistoryIndex > 0) {
                backButton.classList.add('show');
            } else {
                backButton.classList.remove('show');
            }
        }

        function goBack() {
            if (currentHistoryIndex > 0) {
                // Même chemin que le bouton « retour » du téléphone (l'historique reste cohérent)
                if (history.state && history.state.arkylIdx === currentHistoryIndex) { history.back(); return; }
                currentHistoryIndex--;
                const previousPage = navigationHistory[currentHistoryIndex];
                navigateToWithoutHistory(previousPage);
                updateBackButton();
            }
        }

        function navigateToWithoutHistory(page) {
            document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
            const pageElement = document.getElementById(page + 'Page');
            if (pageElement) {
                pageElement.classList.add('active');
                document.body.classList.toggle('light-page', page === 'bolia' || page === 'myArtists');
                
                // Refresh content based on page
                if (page === 'home') (typeof afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) ? afficherOeuvresFiltrees() : (typeof chargerLaVraieGalerie === 'function' ? chargerLaVraieGalerie() : null);
                else if (page === 'favorites') renderFavorites();
                else if (page === 'cart') renderCart();
                else if (page === 'myArtists' && typeof renderMyArtistsPage === 'function') renderMyArtistsPage();
                else if (page === 'bolia' && typeof renderBoliaPage === 'function') renderBoliaPage();
                else if (page === 'adminMessages' && window.ArkylAdminMessages) window.ArkylAdminMessages.render();
                
                window.scrollTo(0, 0);
            }
        }

        // ==================== LOADING OVERLAY ====================
        function showLoading() {
            document.getElementById('loadingOverlay').classList.add('show');
        }

        function hideLoading() {
            document.getElementById('loadingOverlay').classList.remove('show');
        }

        // navigateTo gère désormais l'historique en interne (plus de wrapper)

        // ==================== ARTIST PROFILE MANAGEMENT ====================
        
        function openArtistEditModal() {
            // Get artist account data from memory
            const acc = getArtistAccount();
            
            if (!acc) {
                showToast('⚠️ Aucun compte artiste trouvé');
                return;
            }
            
            // Update profile preview
            const previewContainer = document.getElementById('profilePreviewContainer');
            if (acc.avatar && (acc.avatar.startsWith('http') || acc.avatar.startsWith('data:'))) {
                const savedStyle = acc.avatarStyle || 'slices';
                renderProfilePreview(previewContainer, acc.avatar, savedStyle);
            } else {
                previewContainer.innerHTML = `<div class="profile-emoji-preview">${escapeHtml(acc.avatar) || '👤'}</div>`;
            }
            
            // Fill all form fields with existing data
            document.getElementById('editArtistName').value = acc.name || '';
            document.getElementById('editArtistEmail').value = acc.email || '';
            document.getElementById('editArtistPhone').value = acc.phone || '';
            document.getElementById('editArtistCountry').value = acc.country || '';
            document.getElementById('editArtistSpecialty').value = acc.specialty ? acc.specialty.join(', ') : '';
            document.getElementById('editArtistBio').value = acc.bio || '';
            document.getElementById('editArtistWebsite').value = acc.website || '';
            document.getElementById('editArtistSocial').value = acc.social || '';
            
            // Update character count for bio
            updateBioCharCount();
            
            // Show modal
            document.getElementById('artistEditModal').classList.add('show');
        }

        function updateBioCharCount() {
            const bioField = document.getElementById('editArtistBio');
            const charCount = document.getElementById('bioCharCount');
            if (bioField && charCount) {
                const length = bioField.value.length;
                const color = length >= 10 ? '#4CAF50' : length >= 5 ? '#FFC107' : '#F44336';
                charCount.textContent = `${length} / 10 caractères minimum`;
                charCount.style.color = color;
            }
        }

        function closeArtistEditModal() {
            document.getElementById('artistEditModal').classList.remove('show');
        }

        async function handleProfileImageUpload(event) {
            const file = event.target.files[0];
            if (!file) return;

            // Validate file type
            if (!file.type.startsWith('image/')) {
                showToast('⚠️ Veuillez sélectionner une image valide');
                return;
            }

            try {
                showToast('⏳ Optimisation de la photo...');
                // Réduite à 480 px max (≈ 40 Ko) : une photo de profil ne doit pas alourdir la base
                const base64Image = await ArkylImages.toDataURL(file, 'avatar');

                // Update preview
                const previewContainer = document.getElementById('profilePreviewContainer');
                const currentStyle = window.tempAvatarStyle || 'slices';
                renderProfilePreview(previewContainer, base64Image, currentStyle);

                // Store in temporary variable (will be saved on "Enregistrer")
                window.tempProfileImage = base64Image;

                showToast('✅ Image chargée! Cliquez sur "Enregistrer" pour valider.');
            } catch (err) {
                showToast('❌ ' + err.message);
            }
        }

        async function saveArtistProfile() {
            
            // Get current artist account
            const acc = getArtistAccount();
            
            if (!acc) {
                console.error('❌ DEBUG: Aucun compte artiste trouvé');
                showToast('⚠️ Aucun compte artiste trouvé');
                return;
            }

            // Get all field values
            const name = document.getElementById('editArtistName').value.trim();
            const email = document.getElementById('editArtistEmail').value.trim();
            const phone = document.getElementById('editArtistPhone').value.trim();
            const country = document.getElementById('editArtistCountry').value;
            const specialty = document.getElementById('editArtistSpecialty').value.trim();
            const bio = document.getElementById('editArtistBio').value.trim();
            const website = document.getElementById('editArtistWebsite').value.trim();
            const social = document.getElementById('editArtistSocial').value.trim();

            // Validation
            if (!name || name.length < 2) {
                console.warn('⚠️ DEBUG: Nom invalide');
                showToast('⚠️ Veuillez entrer un nom valide (min. 2 caractères)');
                return;
            }
            if (!email || !email.includes('@')) {
                console.warn('⚠️ DEBUG: Email invalide');
                showToast('⚠️ Veuillez entrer un email valide');
                return;
            }
            if (!phone || phone.length < 6) {
                showToast('⚠️ Veuillez entrer un numéro de téléphone valide (min. 6 chiffres)');
                return;
            }
            if (!country) {
                console.warn('⚠️ DEBUG: Pays non sélectionné');
                showToast('⚠️ Veuillez sélectionner votre pays');
                return;
            }
            // Spécialité optionnelle
            if (!bio || bio.length < 3) {
                showToast('⚠️ Veuillez renseigner une biographie (min. 3 caractères)');
                return;
            }

            // Nouvelle version du compte, préparée SANS toucher à l'actuelle tant que le serveur n'a pas accepté
            const newAcc = Object.assign({}, acc, {
                name, email, phone, country,
                specialty: specialty.split(',').map(s => s.trim()).filter(s => s),
                bio, website, social,
                updatedAt: new Date().toISOString()
            });

            const saveProfileBtn = document.querySelector('#artistEditModal [onclick="saveArtistProfile()"]');
            if (saveProfileBtn) saveProfileBtn.disabled = true;

            try {
                // Nouvelle photo : réduite puis envoyée sur Cloudinary (sinon l'image réduite reste en base)
                let avatarToSend = null; // null = on ne touche pas à la photo déjà enregistrée
                if (window.tempProfileImage) {
                    showToast('📤 Envoi de la photo...');
                    avatarToSend = await ArkylImages.publishOne(window.tempProfileImage, 'avatar', 'arkyl/avatars');
                    newAcc.avatar = avatarToSend;
                    newAcc.avatarStyle = window.tempAvatarStyle || acc.avatarStyle || 'slices';
                }

                // ⭐ SERVEUR D'ABORD : le profil n'est « mis à jour » que si le serveur l'a enregistré
                const resp = await fetch('/api_modifier_profil.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        artist_id: currentUser.id || currentUser.googleId,
                        name: newAcc.name,
                        email: newAcc.email,
                        phone: newAcc.phone || '',
                        country: newAcc.country || '',
                        specialty: newAcc.specialty || [],
                        bio: newAcc.bio || '',
                        website: newAcc.website || '',
                        social: newAcc.social || '',
                        avatar: avatarToSend,
                        avatar_style: newAcc.avatarStyle || 'slices'
                    })
                });
                const res = await resp.json().catch(() => null);
                if (!res || !res.success) {
                    throw new Error((res && (res.message || res.error)) || 'réponse du serveur invalide');
                }

                // Le serveur a accepté : on met à jour la copie locale
                window.tempProfileImage = null;
                safeStorage.set(artistAccountKey(), newAcc);
                if (newAcc.email) {
                    safeStorage.set(`arkyl_artist_account_email_${newAcc.email.toLowerCase()}`, newAcc);
                }
                hydrateProfile(true);
                closeArtistEditModal();
                showToast('✅ Profil mis à jour avec succès !');
                if (typeof addNotification === 'function') {
                    addNotification('Profil modifié', 'Vos informations ont été mises à jour avec succès.');
                }
            } catch (error) {
                console.error('❌ Profil non enregistré :', error);
                // La fenêtre reste ouverte : rien n'est perdu, l'artiste peut réessayer
                showToast('❌ Profil NON enregistré : ' + String(error.message).replace(/[.\s]+$/, '') + '. Vérifiez votre connexion puis réessayez.');
            } finally {
                if (saveProfileBtn) saveProfileBtn.disabled = false;
            }
        }

        // Close modal when clicking outside
        document.addEventListener('click', function(event) {
            const modal = document.getElementById('artistEditModal');
            if (event.target === modal) {
                closeArtistEditModal();
            }
        });


        // ==================== BANNIÈRE JUMIA ====================
        (function() {
            var _idx=0, _timer=null, _items=[], _el=0, INTV=4000;
            window.renderBanner = function() {
                var sec = document.getElementById('arkyiBannerSection');
                if (!sec) return;
                _items = (window.newsItems||[]).filter(function(n){ return n.isImage && n.icon; });
                if (!_items.length) { sec.style.display='none'; return; }
                sec.style.display = 'block';
                // Image entière (jamais rognée) sur un fond flouté de la même image ;
                // un toucher ouvre l'actualité en grand (visionneuse plus bas)
                var slides = _items.map(function(n, i){
                    var src = escapeHtml(n.icon);
                    return '<div class="arkyl-banner-slide" role="button" tabindex="0" aria-label="Voir l\'actualité en grand" onclick="window._bannerOpen('+i+')">'
                        +'<div class="arkyl-banner-media"><img class="banner-bg" src="'+src+'" alt="" aria-hidden="true">'
                        +'<img class="banner-img" src="'+src+'" alt="'+escapeHtml(n.text)+'" loading="lazy" onerror="this.style.minHeight=\'120px\'"></div>'
                        +'<span class="arkyl-banner-zoom">\u2922 Voir en grand</span>'
                        +'<div class="arkyl-banner-caption"><span class="banner-tag">Actualité</span>'
                        +'<div class="banner-title">'+escapeHtml(n.text)+'</div></div></div>';
                }).join('');
                var dots = _items.map(function(_,i){
                    return '<button class="arkyl-banner-dot'+(i===0?' active':'')+'" onclick="window._bannerGoTo('+i+')"></button>';
                }).join('');
                var nav = _items.length>1
                    ? '<button class="arkyl-banner-btn prev" onclick="window._bannerGoTo(-1,1)">&#8592;</button><button class="arkyl-banner-btn next" onclick="window._bannerGoTo(1,1)">&#8594;</button>' : '';
                sec.innerHTML = '<div class="arkyl-banner-track"><div class="arkyl-banner-slides" id="bannerSlides">'+slides+'</div>'+nav+'<div class="arkyl-banner-dots">'+dots+'</div><div class="arkyl-banner-progress" id="bannerProgress"></div></div>';
                _idx=0; _el=0; _upd(); _start();
            };
            function _upd() {
                var s=document.getElementById('bannerSlides');
                if(s) s.style.transform='translateX(-'+(_idx*100)+'%)';
                document.querySelectorAll('.arkyl-banner-dot').forEach(function(d,i){ d.classList.toggle('active',i===_idx); });
            }
            function _start() {
                clearInterval(_timer);
                if(_items.length<=1) return;
                _timer = setInterval(function(){
                    _el+=100;
                    var p=document.getElementById('bannerProgress');
                    if(p) p.style.width=(_el/INTV*100)+'%';
                    if(_el>=INTV){ _el=0; _idx=(_idx+1)%_items.length; _upd(); }
                },100);
            }
            // Ouvre l'actualité touchée dans la visionneuse ; le défilement s'arrête pendant la lecture
            window._bannerOpen = function(i) {
                var n = _items[i];
                if (!n || typeof openNewsLightbox !== 'function') return;
                var all = window.newsItems || [];
                var idx = all.indexOf(n);
                if (idx < 0) return;
                clearInterval(_timer);
                var slide = document.querySelectorAll('#bannerSlides .arkyl-banner-slide')[i];
                var img = slide && slide.querySelector('img.banner-img');
                openNewsLightbox(idx, img, function(){ _el=0; _start(); });
            };
            document.addEventListener('keydown', function(e){
                if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('arkyl-banner-slide')) {
                    e.preventDefault(); e.target.click();
                }
            });
            window._bannerGoTo = function(v,r) {
                _idx = r ? (_idx+v+_items.length)%_items.length : v;
                _upd(); clearInterval(_timer); _el=0;
                var p=document.getElementById('bannerProgress'); if(p) p.style.width='0%';
                _start();
            };
        })();

        // ==================== NEWS MANAGEMENT (ADMIN) ====================
        
        // ========== ACTUALITÉS : stockage côté serveur (partagé entre tous les utilisateurs) ==========
        if (typeof window.NEWS_API === 'undefined') window.NEWS_API = `${API_BASE}/api_news.php`;
        var NEWS_API = window.NEWS_API;
        if (typeof window.newsItems === 'undefined') window.newsItems = [];
        var newsItems = window.newsItems;

        var _newsVersion = null; // empreinte de la liste actuellement affichée

        async function fetchNewsFromServer() {
            try {
                const res = await fetch(NEWS_API + '?action=get&t=' + Date.now(), { cache: 'no-store' });
                const data = await res.json();
                if (data.success && Array.isArray(data.news)) {
                    // Normaliser is_image → isImage (colonne SQL snake_case)
                    newsItems = data.news.map(n => ({
                        ...n,
                        isImage: n.isImage ?? (n.is_image == 1)
                    }));
                    window.newsItems = newsItems;
                    _newsVersion = data.version || null;
                    if (typeof window.renderBanner === 'function') window.renderBanner();
                    return true;
                }
                console.warn('⚠️ Actualités : réponse inattendue du serveur —', data.error || data.message || '');
            } catch(e) {
                console.warn('⚠️ Impossible de charger les actualités:', e);
            }
            return false;
        }

        // Rafraîchissement automatique : une actualité publiée par l'admin apparaît chez
        // tout le monde sans recharger la page. On ne demande au serveur qu'une empreinte
        // (quelques octets) ; la liste complète n'est retéléchargée que si elle a changé.
        async function refreshNewsIfChanged() {
            if (document.hidden) return;
            try {
                const res = await fetch(NEWS_API + '?action=version&t=' + Date.now(), { cache: 'no-store' });
                const data = await res.json();
                if (!data.success || !data.version || data.version === _newsVersion) return;
            } catch(e) {
                return; // réseau indisponible : on réessaiera au prochain passage
            }
            if (await fetchNewsFromServer()) {
                renderNewsTicker();
                renderNewsList();
            }
        }

        function startNewsAutoRefresh() {
            if (window._newsAutoRefreshStarted) return;
            window._newsAutoRefreshStarted = true;
            setInterval(refreshNewsIfChanged, 60000);                 // toutes les minutes
            document.addEventListener('visibilitychange', function() { // retour sur l'onglet / l'app
                if (!document.hidden) refreshNewsIfChanged();
            });
            window.addEventListener('online', refreshNewsIfChanged);   // connexion retrouvée
            window.addEventListener('pageshow', function(e) { if (e.persisted) refreshNewsIfChanged(); });
        }

        async function saveNewsToServer(action, payload) {
            // L'API PHP lit l'action depuis ?action= dans l'URL
            try {
                const res = await fetch(NEWS_API + '?action=' + action, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await res.json();
                if (data.success) {
                    // Recharger la liste complète depuis le serveur pour rester en sync
                    await fetchNewsFromServer();
                }
                return data;
            } catch(e) {
                console.error('❌ Erreur API news:', e);
                showToast('❌ Erreur de connexion au serveur');
                return { success: false };
            }
        }

        function renderNewsTicker() {
            const container = document.querySelector('.news-ticker-content');
            if (!container) return;

            // Duplicate items for seamless loop
            const duplicatedNews = [...newsItems, ...newsItems];
            
            container.innerHTML = duplicatedNews.map((news, index) => {
                const originalIndex = index % newsItems.length;
                const iconHTML = news.isImage 
                    ? `<img loading="lazy" src="${news.icon}" alt="Affiche" onerror="this.style.display='none'; this.parentElement.innerHTML='📰';">`
                    : news.icon;
                
                return `
                    <div class="news-ticker-item" onclick="openNewsLightbox(${originalIndex})">
                        <div class="news-ticker-icon ${news.gradient}">
                            ${iconHTML}
                        </div>
                        <span class="news-ticker-text">${escapeHtml(news.text)}</span>
                    </div>
                `;
            }).join('');
        }

        function renderNewsList() {
            const container = document.getElementById('newsListContainer');
            if (!container) return;

            if (newsItems.length === 0) {
                container.innerHTML = `
                    <div style="text-align: center; padding: 60px 20px; background: rgba(255,255,255,0.1); border-radius: 20px;">
                        <div style="font-size: 60px; margin-bottom: 20px;">📰</div>
                        <p style="font-size: 18px; opacity: 0.8;">Aucune actualité pour le moment</p>
                        <p style="font-size: 14px; opacity: 0.6; margin-top: 10px;">Cliquez sur "Ajouter une actualité" pour commencer</p>
                    </div>
                `;
                return;
            }

            container.innerHTML = newsItems.map((news, index) => {
                const iconDisplay = news.isImage 
                    ? `<img loading="lazy" src="${news.icon}" style="width: 50px; height: 50px; border-radius: 10px; object-fit: cover;" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2250%22 height=%2250%22%3E%3Crect fill=%22%23ddd%22 width=%2250%22 height=%2250%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2230%22%3E📰%3C/text%3E%3C/svg%3E';">`
                    : `<div style="font-size: 40px;">${news.icon}</div>`;

                return `
                    <div style="background: rgba(255,255,255,0.12); backdrop-filter: blur(20px); border: 1px solid rgba(255,255,255,0.2); border-radius: 16px; padding: 20px; margin-bottom: 15px; display: flex; align-items: center; gap: 20px;">
                        <div class="news-ticker-icon ${news.gradient}" style="width: 60px; height: 60px; flex-shrink: 0;">
                            ${iconDisplay}
                        </div>
                        <div style="flex: 1;">
                            <div style="font-size: 15px; font-weight: 600; margin-bottom: 5px;">${escapeHtml(news.text)}</div>
                            <div style="font-size: 12px; opacity: 0.7;">Gradient: ${news.gradient} ${news.isImage ? '· Image' : '· Emoji'}</div>
                        </div>
                        <div style="display: flex; gap: 10px;">
                            <button onclick="editNews(${news.id})" style="background: rgba(66, 135, 245, 0.2); border: 1px solid rgba(66, 135, 245, 0.4); color: white; padding: 8px 16px; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 600;">
                                ✏️ Modifier
                            </button>
                            <button onclick="deleteNews(${news.id})" style="background: rgba(245, 66, 66, 0.2); border: 1px solid rgba(245, 66, 66, 0.4); color: white; padding: 8px 16px; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 600;">
                                🗑️ Supprimer
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
        }

        function openAddNewsModal() {
            document.getElementById('newsModalTitle').textContent = '➕ Nouvelle Actualité';
            document.getElementById('newsIcon').value = '';
            document.getElementById('newsImageUpload').value = '';
            document.getElementById('newsText').value = '';
            document.getElementById('newsEditIndex').value = '';
            document.getElementById('newsImagePreview').style.display = 'none';
            document.getElementById('newsModal').classList.add('show');
        }

        // Gestion de l'upload d'image
        document.addEventListener('DOMContentLoaded', function() {
            const imageUpload = document.getElementById('newsImageUpload');
            const urlInput = document.getElementById('newsIcon');
            const previewContainer = document.getElementById('newsImagePreview');
            const previewImg = document.getElementById('newsPreviewImg');

            // Quand on upload une image
            if (imageUpload) {
                imageUpload.addEventListener('change', async function(e) {
                    const file = e.target.files[0];
                    if (file && file.type.startsWith('image/')) {
                        try {
                            showToast('⏳ Optimisation de l\'image...');
                            // Réduite (1600 px max, ≈ 400 Ko) ; l'envoi se fait à l'enregistrement
                            const base64Image = await ArkylImages.toDataURL(file, 'news');
                            // Mettre l'image dans le champ URL
                            urlInput.value = base64Image;
                            // Afficher la prévisualisation
                            previewImg.src = base64Image;
                            previewContainer.style.display = 'block';
                        } catch (err) {
                            showToast('❌ ' + err.message);
                        }
                    }
                });
            }

            // Prévisualisation pour URL
            if (urlInput) {
                urlInput.addEventListener('input', function() {
                    const value = this.value.trim();
                    if (value.startsWith('http://') || value.startsWith('https://') || value.startsWith('data:image')) {
                        previewImg.src = value;
                        previewContainer.style.display = 'block';
                    } else {
                        previewContainer.style.display = 'none';
                    }
                });
            }
        });

        function editNews(id) {
            const news = newsItems.find(n => n.id === id);
            if (!news) return;
            document.getElementById('newsModalTitle').textContent = '✏️ Modifier l\'Actualité';
            document.getElementById('newsIcon').value = news.icon;
            document.getElementById('newsImageUpload').value = ''; // Reset file input
            document.getElementById('newsText').value = news.text;
            document.getElementById('newsEditIndex').value = id; // ID serveur
            
            // Afficher la prévisualisation si c'est une image
            const previewContainer = document.getElementById('newsImagePreview');
            const previewImg = document.getElementById('newsPreviewImg');
            if (news.isImage) {
                previewImg.src = news.icon;
                previewContainer.style.display = 'block';
            } else {
                previewContainer.style.display = 'none';
            }
            
            document.getElementById('newsModal').classList.add('show');
        }

        function closeNewsModal() {
            document.getElementById('newsModal').classList.remove('show');
        }

        async function saveNews() {
            const icon = document.getElementById('newsIcon').value.trim();
            const gradient = 'gradient-1';
            const text = document.getElementById('newsText').value.trim();
            const editId = document.getElementById('newsEditIndex').value; // contient l'ID serveur ou ''

            if (!icon || !text) {
                showToast('⚠️ Veuillez remplir tous les champs');
                return;
            }

            const isImage = icon.startsWith('http://') || icon.startsWith('https://') || icon.startsWith('data:image');
            let iconToSend = icon;
            if (icon.startsWith('data:image')) {
                // L'image part sur Cloudinary : la base ne garde qu'une adresse (sinon, l'image réduite)
                showToast('📤 Envoi de l\'image...');
                try { iconToSend = await ArkylImages.publishOne(icon, 'news', 'arkyl/actualites'); }
                catch (err) { showToast('❌ ' + err.message); return; }
            }
            const payload = { icon: iconToSend, gradient, text, isImage };

            let result;
            if (editId !== '') {
                // Mode édition : on envoie l'ID serveur
                result = await saveNewsToServer('update', { id: parseInt(editId), ...payload });
                if (result.success) showToast('✅ Actualité modifiée avec succès!');
            } else {
                // Mode ajout
                result = await saveNewsToServer('add', payload);
                if (result.success) showToast('✅ Actualité ajoutée avec succès!');
            }

            if (result.success) {
                renderNewsTicker();
                renderNewsList();
                closeNewsModal();
            } else {
                // Avant : aucun message, l'administrateur croyait l'actualité publiée
                showToast('❌ Actualité NON enregistrée : ' + (result.error || result.message || 'erreur du serveur'));
            }
        }

        async function deleteNews(id) {
            if (!confirm('Êtes-vous sûr de vouloir supprimer cette actualité ?')) return;

            const result = await saveNewsToServer('delete', { id });
            if (result.success) {
                renderNewsTicker();
                renderNewsList();
                showToast('✅ Actualité supprimée');
            }
        }

        async function deleteAllNews() {
            if (!confirm('Supprimer TOUTES les actualités ? Cette action est irréversible.')) return;

            showToast('🗑️ Suppression en cours...');
            // Supprimer une par une dans l'ordre
            const ids = newsItems.map(n => n.id);
            for (const id of ids) {
                await saveNewsToServer('delete', { id });
            }
            newsItems = [];
            renderNewsTicker();
            renderNewsList();
            showToast('✅ Toutes les actualités ont été supprimées');
        }

        // ==================== IMAGE LIGHTBOX (plein écran) ====================
        function openImageLightbox(src) {
            let lb = document.getElementById('imageLightboxOverlay');
            if (!lb) {
                lb = document.createElement('div');
                lb.id = 'imageLightboxOverlay';
                lb.style.cssText = `
                    position: fixed; inset: 0; z-index: 99999;
                    background: rgba(0,0,0,0.92);
                    display: flex; align-items: center; justify-content: center;
                    cursor: zoom-out;
                    animation: fadeInLb 0.2s ease;
                `;
                lb.innerHTML = `
                    <style>
                        @keyframes fadeInLb { from { opacity:0; } to { opacity:1; } }
                        @keyframes zoomInLb { from { transform: scale(0.85); opacity:0; } to { transform: scale(1); opacity:1; } }
                        #imageLightboxImg {
                            max-width: 92vw; max-height: 92vh;
                            object-fit: contain; border-radius: 12px;
                            box-shadow: 0 30px 80px rgba(0,0,0,0.6);
                            animation: zoomInLb 0.25s cubic-bezier(0.34,1.56,0.64,1);
                            cursor: default;
                        }
                        #imageLightboxClose {
                            position: fixed; top: 20px; right: 24px;
                            background: rgba(255,255,255,0.15); border: none;
                            color: white; font-size: 28px; width: 48px; height: 48px;
                            border-radius: 50%; cursor: pointer; display: flex;
                            align-items: center; justify-content: center;
                            transition: background 0.2s;
                            backdrop-filter: blur(4px);
                        }
                        #imageLightboxClose:hover { background: rgba(255,255,255,0.3); }
                    </style>
                    <button id="imageLightboxClose" onclick="event.stopPropagation(); closeImageLightbox();">✕</button>
                    <img loading="lazy" id="imageLightboxImg" src="" alt="Vue agrandie">
                `;
                lb.addEventListener('click', closeImageLightbox);
                lb.querySelector('#imageLightboxImg').addEventListener('click', e => e.stopPropagation());
                document.body.appendChild(lb);
                // Fermer avec Echap
                document.addEventListener('keydown', _lbKeyHandler);
            }
            document.getElementById('imageLightboxImg').src = src;
            lb.style.display = 'flex';
            document.body.style.overflow = 'hidden';
        }

        function closeImageLightbox() {
            const lb = document.getElementById('imageLightboxOverlay');
            if (lb) lb.style.display = 'none';
            document.body.style.overflow = '';
        }

        function _lbKeyHandler(e) {
            if (e.key === 'Escape') closeImageLightbox();
        }

        // ==================== VISIONNEUSE D'ACTUALITÉS ====================
        // S'ouvre quand on touche une actualité (bannière de l'accueil ou bandeau défilant).
        // Ouverture « chic » : l'image grandit depuis la bannière jusqu'au centre de l'écran,
        // le fond s'assombrit et se floute, le message monte en douceur. Image entière (jamais
        // rognée) ; un toucher sur l'image l'agrandit pour lire les petits textes (glisser pour
        // se déplacer), un second toucher revient. Glisser à gauche/droite : actualité suivante.
        var _nv = { el: null, index: 0, origin: null, zoom: false, closing: false, onClose: null };

        function _nvInjectStyle() {
            if (document.getElementById('arkylNvStyle')) return;
            const st = document.createElement('style');
            st.id = 'arkylNvStyle';
            st.textContent = `
#arkylNewsLightbox{position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;justify-content:center;padding-top:calc(max(14px,env(safe-area-inset-top)) + 54px);box-sizing:border-box;color:#fff;font-family:'Poppins',sans-serif;-webkit-tap-highlight-color:transparent}
#arkylNewsLightbox .nv-backdrop{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 40%,rgba(40,26,16,.88),rgba(8,6,4,.95));-webkit-backdrop-filter:blur(14px) saturate(120%);backdrop-filter:blur(14px) saturate(120%);opacity:0;transition:opacity .45s ease}
#arkylNewsLightbox.nv-open .nv-backdrop{opacity:1}
#arkylNewsLightbox .nv-bar{position:absolute;top:0;left:0;right:0;z-index:7;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:max(14px,env(safe-area-inset-top)) 16px 8px;opacity:0;transform:translateY(-14px);transition:opacity .4s ease .12s,transform .45s cubic-bezier(.2,.8,.2,1) .12s}
#arkylNewsLightbox.nv-open .nv-bar{opacity:1;transform:none}
#arkylNewsLightbox .nv-tag{background:linear-gradient(135deg,#e8c66a,#b8893a);color:#1d1307;font-size:11px;font-weight:800;letter-spacing:1.3px;text-transform:uppercase;padding:5px 12px;border-radius:20px;box-shadow:0 4px 14px rgba(212,175,55,.3)}
#arkylNewsLightbox .nv-count{font-size:12px;opacity:.6;letter-spacing:.6px;margin-left:10px}
#arkylNewsLightbox .nv-close{width:44px;height:44px;flex:0 0 44px;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.1);color:#fff;font-size:19px;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .2s,transform .2s}
#arkylNewsLightbox .nv-close:hover{background:rgba(255,255,255,.2);transform:rotate(90deg)}
#arkylNewsLightbox .nv-stage{position:relative;z-index:2;flex:0 1 auto;min-height:0;display:flex;align-items:center;justify-content:center;padding:4px 14px;overflow:hidden;touch-action:pan-y}
#arkylNewsLightbox .nv-scroller{max-width:100%;max-height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden}
#arkylNewsLightbox .nv-img{display:block;max-width:min(100%,1200px);max-height:calc(100vh - 250px);max-height:calc(100dvh - 250px);width:auto;height:auto;object-fit:contain;border-radius:14px;box-shadow:0 30px 80px rgba(0,0,0,.6),0 0 0 1px rgba(232,198,106,.28);cursor:zoom-in;will-change:transform;user-select:none;-webkit-user-drag:none}
#arkylNewsLightbox .nv-emoji{font-size:110px;line-height:1;user-select:none}
#arkylNewsLightbox.nv-zoomed{padding-top:0}
#arkylNewsLightbox.nv-zoomed .nv-bar{background:linear-gradient(rgba(0,0,0,.6),rgba(0,0,0,0));padding-bottom:22px;pointer-events:none}
#arkylNewsLightbox.nv-zoomed .nv-bar>*{pointer-events:auto}
#arkylNewsLightbox.nv-zoomed .nv-close{background:rgba(0,0,0,.55)}
#arkylNewsLightbox.nv-zoomed .nv-stage{flex:1 1 auto;padding:0;touch-action:auto}
#arkylNewsLightbox.nv-zoomed .nv-info{display:none}
#arkylNewsLightbox.nv-zoomed .nv-scroller{width:100%;height:100%;overflow:auto;display:block;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
#arkylNewsLightbox.nv-zoomed .nv-img{max-width:none;max-height:none!important;border-radius:0;box-shadow:none;cursor:zoom-out}
#arkylNewsLightbox.nv-zoomed .nv-info,#arkylNewsLightbox.nv-zoomed .nv-nav{opacity:0!important;pointer-events:none}
#arkylNewsLightbox .nv-unzoom{position:absolute;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%) translateY(10px);z-index:6;padding:10px 18px;border-radius:24px;border:1px solid rgba(232,198,106,.5);background:rgba(20,14,8,.82);color:#fff;font:600 14px 'Poppins',sans-serif;cursor:pointer;opacity:0;pointer-events:none;transition:opacity .25s,transform .25s;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
#arkylNewsLightbox.nv-zoomed .nv-unzoom{opacity:1;pointer-events:auto;transform:translateX(-50%)}
#arkylNewsLightbox .nv-nav{position:absolute;top:50%;z-index:5;width:46px;height:46px;margin-top:-23px;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.38);color:#fff;font-size:26px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .35s ease .25s,background .2s}
#arkylNewsLightbox.nv-open .nv-nav{opacity:1}
#arkylNewsLightbox .nv-nav:hover{background:rgba(0,0,0,.6)}
#arkylNewsLightbox .nv-prev{left:10px}#arkylNewsLightbox .nv-next{right:10px}
#arkylNewsLightbox .nv-info{position:relative;z-index:4;padding:10px 16px max(16px,env(safe-area-inset-bottom));opacity:0;transform:translateY(28px);transition:opacity .45s ease .2s,transform .55s cubic-bezier(.2,.8,.2,1) .2s}
#arkylNewsLightbox.nv-open .nv-info{opacity:1;transform:none}
#arkylNewsLightbox .nv-card{max-width:760px;margin:0 auto;max-height:30vh;overflow:auto;background:linear-gradient(180deg,rgba(255,255,255,.1),rgba(255,255,255,.04));border:1px solid rgba(255,255,255,.13);border-radius:16px;padding:14px 18px 12px;box-shadow:0 10px 30px rgba(0,0,0,.25)}
#arkylNewsLightbox .nv-line{width:44px;height:3px;border-radius:2px;background:linear-gradient(90deg,#e8c66a,#b8893a);margin-bottom:10px}
#arkylNewsLightbox .nv-text{margin:0;font-size:clamp(16px,2.6vw,20px);line-height:1.6;font-weight:600;white-space:pre-line;overflow-wrap:anywhere}
#arkylNewsLightbox .nv-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px}
#arkylNewsLightbox .nv-hint{font-size:12px;opacity:.55}
#arkylNewsLightbox .nv-dots{display:flex;gap:6px}
#arkylNewsLightbox .nv-dot{height:7px;width:7px;border-radius:4px;border:none;padding:0;cursor:pointer;background:rgba(255,255,255,.3);transition:all .25s}
#arkylNewsLightbox .nv-dot.on{width:22px;background:#e8c66a}
#arkylNewsLightbox .nv-swap-next{animation:nvInNext .42s cubic-bezier(.2,.8,.2,1)}
#arkylNewsLightbox .nv-swap-prev{animation:nvInPrev .42s cubic-bezier(.2,.8,.2,1)}
@keyframes nvInNext{from{opacity:0;transform:translateX(46px) scale(.97)}to{opacity:1;transform:none}}
@keyframes nvInPrev{from{opacity:0;transform:translateX(-46px) scale(.97)}to{opacity:1;transform:none}}
@keyframes nvPop{from{opacity:0;transform:scale(.9) translateY(18px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){#arkylNewsLightbox *,#arkylNewsLightbox{transition-duration:.01ms!important;animation-duration:.01ms!important}}
/* Bannière de l'accueil : image entière sur un fond flouté de la même image */
.arkyl-banner-slide .arkyl-banner-media{position:relative;height:210px;overflow:hidden;border-radius:14px;background:#1d140d}
.arkyl-banner-slide .arkyl-banner-media img{height:100%!important;border-radius:0!important}
.arkyl-banner-slide img.banner-bg{position:absolute;inset:-24px;width:calc(100% + 48px)!important;height:calc(100% + 48px)!important;object-fit:cover!important;filter:blur(18px) brightness(.62) saturate(1.15);transform:scale(1.06)}
.arkyl-banner-slide img.banner-img{position:relative;width:100%;object-fit:contain!important;transition:transform .6s cubic-bezier(.2,.8,.2,1)}
.arkyl-banner-slide:hover img.banner-img{transform:scale(1.02)}
/* le message passe SOUS l'image (bandeau sombre) : l'image reste visible en entier */
.arkyl-banner-slide::after{display:none!important}
.arkyl-banner-slide .arkyl-banner-media{border-radius:14px 14px 0 0}
.arkyl-banner-caption{position:relative!important;left:auto!important;right:auto!important;bottom:auto!important;padding:9px 64px 12px 14px;background:linear-gradient(180deg,#2b1e13,#1c130c);border-radius:0 0 14px 14px}
.arkyl-banner-caption .banner-title{white-space:normal!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;font-size:14px!important;text-shadow:none!important}
.arkyl-banner-btn{margin-top:-24px}
.arkyl-banner-zoom{position:absolute;top:10px;right:10px;z-index:3;display:flex;align-items:center;gap:5px;padding:5px 10px;border-radius:20px;background:rgba(0,0,0,.45);color:#fff;font-size:11px;font-weight:600;letter-spacing:.3px;pointer-events:none;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
@media (min-width:600px){.arkyl-banner-slide .arkyl-banner-media{height:280px}}
@media (min-width:900px){.arkyl-banner-slide .arkyl-banner-media{height:340px}}
`;
            document.head.appendChild(st);
        }
        _nvInjectStyle();

        // Rectangle réellement dessiné par une image en « contain » dans sa boîte
        function _nvContainRect(img) {
            const r = img.getBoundingClientRect();
            const nw = img.naturalWidth, nh = img.naturalHeight;
            if (!nw || !nh || !r.width || !r.height) return r;
            const s = Math.min(r.width / nw, r.height / nh);
            const w = nw * s, h = nh * s;
            return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h };
        }

        function _nvReduced() {
            return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        }

        // Anime l'image de la visionneuse depuis/vers un rectangle (effet « l'image grandit »)
        function _nvFlip(img, from, reverse, done) {
            const to = img.getBoundingClientRect();
            if (!from || !to.width || _nvReduced()) { if (done) done(); return false; }
            const s = from.width / to.width;
            const dx = (from.left + from.width / 2) - (to.left + to.width / 2);
            const dy = (from.top + from.height / 2) - (to.top + to.height / 2);
            const t = 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')';
            img.style.transition = 'none';
            img.style.transform = reverse ? 'none' : t;
            img.style.borderRadius = reverse ? '' : '14px';
            void img.offsetWidth;
            img.style.transition = 'transform .55s cubic-bezier(.2,.8,.2,1), opacity .4s ease';
            img.style.transform = reverse ? t : 'none';
            let fini = false;
            const end = function () { if (fini) return; fini = true; img.style.transition = ''; if (done) done(); };
            img.addEventListener('transitionend', end, { once: true });
            setTimeout(end, 650);
            return true;
        }

        function _nvRender(index, direction) {
            const lb = _nv.el;
            if (!lb || !newsItems.length) return;
            index = (index + newsItems.length) % newsItems.length;
            _nv.index = index;
            _nv.zoom = false;
            lb.classList.remove('nv-zoomed');
            const news = newsItems[index];
            const scroller = lb.querySelector('.nv-scroller');
            scroller.innerHTML = '';
            scroller.scrollTop = 0; scroller.scrollLeft = 0;
            let media;
            if (news.isImage && news.icon) {
                media = document.createElement('img');
                media.className = 'nv-img';
                media.src = news.icon;
                media.alt = news.text || 'Actualité ARKYL';
                media.draggable = false;
                media.onerror = function () {
                    const fb = document.createElement('div');
                    fb.className = 'nv-emoji'; fb.textContent = '📰';
                    this.replaceWith(fb);
                };
            } else {
                media = document.createElement('div');
                media.className = 'nv-emoji';
                media.textContent = news.icon || '📰';
            }
            if (direction) media.classList.add(direction > 0 ? 'nv-swap-next' : 'nv-swap-prev');
            scroller.appendChild(media);

            lb.querySelector('.nv-count').textContent = newsItems.length > 1 ? (index + 1) + ' / ' + newsItems.length : '';
            const text = (news.text || '').trim();
            const info = lb.querySelector('.nv-info');
            info.style.display = text ? '' : 'none';
            lb.querySelector('.nv-text').textContent = text;
            lb.querySelector('.nv-hint').textContent = (news.isImage && news.icon)
                ? 'Touchez l\u2019image pour l\u2019agrandir et lire les d\u00e9tails' : '';
            const dots = lb.querySelector('.nv-dots');
            dots.innerHTML = '';
            if (newsItems.length > 1) {
                newsItems.forEach(function (_, i) {
                    const d = document.createElement('button');
                    d.className = 'nv-dot' + (i === index ? ' on' : '');
                    d.setAttribute('aria-label', 'Actualité ' + (i + 1));
                    d.onclick = function (e) { e.stopPropagation(); if (i !== _nv.index) _nvRender(i, i > _nv.index ? 1 : -1); };
                    dots.appendChild(d);
                });
            }
            _nvFit();
            // Après un changement d'actualité, on ne revient plus « dans » la bannière à la fermeture
            if (direction) _nv.origin = null;
        }

        // Hauteur maximale de l'image = place restante sous la barre et au-dessus du message
        function _nvFit() {
            const lb = _nv.el;
            if (!lb || _nv.zoom) return;
            const img = lb.querySelector('.nv-img');
            if (!img) return;
            const info = lb.querySelector('.nv-info');
            const top = parseFloat(getComputedStyle(lb).paddingTop) || 0;
            const bas = info && info.style.display !== 'none' ? info.offsetHeight : 16;
            img.style.maxHeight = Math.max(160, Math.floor(lb.clientHeight - top - bas - 20)) + 'px';
        }
        window.addEventListener('resize', function () { if (_nv.el) _nvFit(); });

        function _nvToggleZoom(e) {
            const lb = _nv.el;
            const img = lb && lb.querySelector('.nv-img');
            if (!img) return;
            const scroller = lb.querySelector('.nv-scroller');
            if (!_nv.zoom) {
                const r = img.getBoundingClientRect();
                const fx = e && r.width ? (e.clientX - r.left) / r.width : 0.5;
                const fy = e && r.height ? (e.clientY - r.top) / r.height : 0.5;
                _nv.zoom = true;
                lb.classList.add('nv-zoomed');
                const stage = lb.querySelector('.nv-stage');
                const w = Math.max(stage.clientWidth * 2.2, Math.min(img.naturalWidth || 0, stage.clientWidth * 3));
                img.style.width = Math.round(w) + 'px';
                requestAnimationFrame(function () {
                    scroller.scrollLeft = Math.max(0, fx * scroller.scrollWidth - scroller.clientWidth / 2);
                    scroller.scrollTop = Math.max(0, fy * scroller.scrollHeight - scroller.clientHeight / 2);
                });
            } else {
                _nv.zoom = false;
                lb.classList.remove('nv-zoomed');
                img.style.width = '';
                scroller.scrollTop = 0; scroller.scrollLeft = 0;
                _nvFit();
            }
        }

        function openNewsLightbox(index, originEl, onClose) {
            if (!newsItems[index]) return;
            _nvInjectStyle();
            if (_nv.el) { _nv.el.remove(); _nv.el = null; }
            _nv.closing = false;
            _nv.onClose = typeof onClose === 'function' ? onClose : null;
            _nv.origin = originEl && originEl.getBoundingClientRect ? { el: originEl, index: index } : null;

            const lb = document.createElement('div');
            lb.id = 'arkylNewsLightbox';
            lb.setAttribute('role', 'dialog');
            lb.setAttribute('aria-modal', 'true');
            lb.setAttribute('aria-label', 'Actualité');
            lb.innerHTML =
                '<div class="nv-backdrop"></div>' +
                '<div class="nv-bar"><div><span class="nv-tag">Actualité</span><span class="nv-count"></span></div>' +
                '<button class="nv-close" type="button" aria-label="Fermer">✕</button></div>' +
                '<div class="nv-stage"><div class="nv-scroller"></div>' +
                (newsItems.length > 1
                    ? '<button class="nv-nav nv-prev" type="button" aria-label="Actualité précédente">‹</button>' +
                      '<button class="nv-nav nv-next" type="button" aria-label="Actualité suivante">›</button>'
                    : '') +
                '</div>' +
                '<button class="nv-unzoom" type="button">\u2715 Réduire l\u2019image</button>' +
                '<div class="nv-info"><div class="nv-card"><div class="nv-line"></div><p class="nv-text"></p>' +
                '<div class="nv-foot"><span class="nv-hint"></span><div class="nv-dots"></div></div></div></div>';
            _nv.el = lb;
            document.body.appendChild(lb);
            document.body.style.overflow = 'hidden';
            _nvRender(index, 0);

            lb.querySelector('.nv-close').onclick = function (e) { e.stopPropagation(); closeNewsLightbox(); };
            lb.querySelector('.nv-unzoom').onclick = function (e) { e.stopPropagation(); if (_nv.zoom) _nvToggleZoom(); };
            const prev = lb.querySelector('.nv-prev'), next = lb.querySelector('.nv-next');
            if (prev) prev.onclick = function (e) { e.stopPropagation(); _nvRender(_nv.index - 1, -1); };
            if (next) next.onclick = function (e) { e.stopPropagation(); _nvRender(_nv.index + 1, 1); };

            const stage = lb.querySelector('.nv-stage');
            stage.addEventListener('click', function (e) {
                if (e.target.classList && e.target.classList.contains('nv-img')) { _nvToggleZoom(e); return; }
                if (_nv.zoom) return;
                if (e.target === stage || e.target.classList.contains('nv-scroller')) closeNewsLightbox();
            });
            lb.querySelector('.nv-backdrop').addEventListener('click', closeNewsLightbox);

            // Glisser à gauche / à droite pour changer d'actualité (pas pendant l'agrandissement)
            let sx = 0, sy = 0, st = 0;
            stage.addEventListener('touchstart', function (e) {
                if (_nv.zoom || e.touches.length !== 1) return;
                sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
            }, { passive: true });
            stage.addEventListener('touchend', function (e) {
                if (_nv.zoom || !st || newsItems.length < 2) return;
                const t = e.changedTouches[0];
                const dx = t.clientX - sx, dy = t.clientY - sy;
                st = 0;
                if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                    _nvRender(_nv.index + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
                }
            }, { passive: true });

            // Ouverture : l'image grandit depuis la bannière, ou apparaît en douceur
            const img = lb.querySelector('.nv-img');
            const lancer = function () {
                requestAnimationFrame(function () {
                    lb.classList.add('nv-open');
                    const media = lb.querySelector('.nv-img, .nv-emoji');
                    const from = (_nv.origin && img && img.naturalWidth) ? _nvContainRect(_nv.origin.el) : null;
                    if (!(img && _nvFlip(img, from, false)) && media && !_nvReduced()) {
                        media.style.animation = 'nvPop .5s cubic-bezier(.2,.8,.2,1)';
                    }
                });
            };
            if (img && !img.complete && img.decode) {
                Promise.race([img.decode().catch(function () {}), new Promise(function (r) { setTimeout(r, 350); })]).then(lancer);
            } else {
                lancer();
            }
            setTimeout(function () { const c = lb.querySelector('.nv-close'); if (c) c.focus({ preventScroll: true }); }, 50);
        }

        function closeNewsLightbox() {
            const lb = _nv.el || document.getElementById('arkylNewsLightbox');
            if (!lb || _nv.closing) return;
            _nv.closing = true;
            const fin = function () {
                lb.remove();
                if (_nv.el === lb) _nv.el = null;
                _nv.closing = false;
                document.body.style.overflow = '';
                const cb = _nv.onClose; _nv.onClose = null;
                if (cb) { try { cb(); } catch (e) {} }
            };
            if (_nv.zoom) { _nv.zoom = false; lb.classList.remove('nv-zoomed'); const i = lb.querySelector('.nv-img'); if (i) i.style.width = ''; }
            lb.classList.remove('nv-open');
            const img = lb.querySelector('.nv-img');
            const o = _nv.origin;
            const from = (o && o.index === _nv.index && img) ? _nvContainRect(o.el) : null;
            const visible = from && from.top < window.innerHeight && from.top + from.height > 0;
            if (img && visible && _nvFlip(img, from, true, fin)) return;
            const media = lb.querySelector('.nv-img, .nv-emoji');
            if (media && !_nvReduced()) {
                media.style.transition = 'transform .35s ease, opacity .3s ease';
                media.style.transform = 'scale(.92)'; media.style.opacity = '0';
                setTimeout(fin, 380);
            } else {
                fin();
            }
        }

        document.addEventListener('keydown', function (e) {
            if (!_nv.el) return;
            if (e.key === 'Escape') { if (_nv.zoom) _nvToggleZoom(); else closeNewsLightbox(); }
            else if (e.key === 'ArrowRight' && newsItems.length > 1) _nvRender(_nv.index + 1, 1);
            else if (e.key === 'ArrowLeft' && newsItems.length > 1) _nvRender(_nv.index - 1, -1);
        });

        // Close modal when clicking outside
        document.addEventListener('click', function(event) {
            const modal = document.getElementById('newsModal');
            if (event.target === modal) {
                closeNewsModal();
            }
        });

        // ==================== AVATAR UPLOAD HANDLERS ====================
        async function handleAvatarUpload(event, context) {
            const file = event.target.files[0];
            if (!file) return;

            // Validate file type
            if (!file.type.startsWith('image/')) {
                showToast('❌ Veuillez sélectionner une image valide');
                return;
            }

            try {
                showToast('⏳ Optimisation de la photo...');
                // Réduite à 480 px max (≈ 40 Ko) avant tout envoi
                const base64 = await ArkylImages.toDataURL(file, 'avatar');
                if (context === 'reg') {
                    // Registration: update the avatar preview div
                    const previewEl = document.getElementById('regAvatarImg');
                    if (previewEl) {
                        previewEl.innerHTML = `<img src="${escapeHtml(base64)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
                    }
                    window.tempRegAvatar = base64;
                } else {
                    // Edit modal: use renderProfilePreview
                    const previewContainer = document.getElementById('profilePreviewContainer');
                    const currentStyle = window.tempAvatarStyle || 'slices';
                    renderProfilePreview(previewContainer, base64, currentStyle);
                    window.tempProfileImage = base64;
                }
                showToast('✅ Photo importée avec succès!');
            } catch (err) {
                showToast('❌ ' + err.message);
            }
        }

        // selectPresetAvatar removed (no more preset avatars)

        function selectPresetAvatarEdit(src) {
            const previewContainer = document.getElementById('profilePreviewContainer');
            const currentStyle = window.tempAvatarStyle || 'slices';
            renderProfilePreview(previewContainer, src, currentStyle);
            window.tempProfileImage = src;
            showToast('✅ Avatar sélectionné! Cliquez sur "Enregistrer" pour valider.');
        }


        // Données de découpe partagées entre édition et affichage public
        const SLICE_CONFIG = {
            slices: [
                { xPos: 10, hPct: 75, vAlign: 'flex-start' },
                { xPos: 30, hPct: 100, vAlign: 'stretch' },
                { xPos: 50, hPct: 90,  vAlign: 'center' },
                { xPos: 70, hPct: 100, vAlign: 'stretch' },
                { xPos: 90, hPct: 70,  vAlign: 'flex-end' },
            ],
            hslices: [
                { yPos: 10, wPct: 80, hAlign: 'flex-start' },
                { yPos: 40, wPct: 100, hAlign: 'stretch' },
                { yPos: 65, wPct: 90,  hAlign: 'flex-end' },
                { yPos: 90, wPct: 100, hAlign: 'stretch' },
            ]
        };

        function buildSlicesHTML(imageUrl, config, direction) {
            if (direction === 'v') {
                return config.map(s => {
                    const h = s.hPct + '%';
                    const alignSelf = s.hPct === 100 ? 'stretch' : s.vAlign;
                    return `<div style="flex:1;border-radius:5px;background-image:url('${escapeHtml(imageUrl)}');background-position:${s.xPos}% center;background-size:${config.length * 110}% auto;height:${h};align-self:${alignSelf};transition:transform 0.3s ease;"></div>`;
                }).join('');
            } else {
                return config.map(s => {
                    const w = s.wPct + '%';
                    const alignSelf = s.wPct === 100 ? 'stretch' : s.hAlign;
                    return `<div style="border-radius:5px;background-image:url('${escapeHtml(imageUrl)}');background-position:center ${s.yPos}%;background-size:auto ${config.length * 110}%;width:${w};align-self:${alignSelf};flex:1;transition:transform 0.3s ease;"></div>`;
                }).join('');
            }
        }

        function buildAvatarDisplay(imageUrl, style, name) {
            const W = 220, H = 250;
            const wrap = `display:flex;justify-content:center;margin-bottom:24px;`;
            if (style === 'slices') {
                const slices = buildSlicesHTML(imageUrl, SLICE_CONFIG.slices, 'v');
                return `<div style="${wrap}"><div style="display:flex;flex-direction:row;gap:4px;align-items:stretch;width:${W}px;height:${H}px;">${slices}</div></div>`;
            } else if (style === 'hslices') {
                const slices = buildSlicesHTML(imageUrl, SLICE_CONFIG.hslices, 'h');
                return `<div style="${wrap}"><div style="display:flex;flex-direction:column;gap:4px;align-items:stretch;width:${W}px;height:${H}px;">${slices}</div></div>`;
            } else if (style === 'diamond') {
                return `<div style="${wrap}padding-top:30px;padding-bottom:30px;">
                    <div style="width:160px;height:160px;transform:rotate(45deg);border-radius:16px;overflow:hidden;border:4px solid var(--terre-cuite);box-shadow:0 8px 24px rgba(0,0,0,0.4);">
                        <img src="${escapeHtml(imageUrl)}" style="width:100%;height:100%;object-fit:cover;transform:rotate(-45deg) scale(1.45);">
                    </div>
                </div>`;
            } else if (style === 'square') {
                return `<div style="${wrap}">
                    <div style="width:200px;height:200px;border-radius:24px;overflow:hidden;border:4px solid var(--terre-cuite);box-shadow:0 8px 24px rgba(0,0,0,0.4);">
                        <img src="${escapeHtml(imageUrl)}" style="width:100%;height:100%;object-fit:cover;">
                    </div>
                </div>`;
            } else {
                // circle
                return `<div style="${wrap}">
                    <img loading="lazy" src="${escapeHtml(imageUrl)}" style="width:200px;height:200px;border-radius:50%;object-fit:cover;border:4px solid var(--terre-cuite);box-shadow:0 8px 24px rgba(0,0,0,0.4);" alt="${escapeHtml(name)}" onerror="this.style.display='none'">
                </div>`;
            }
        }
        function renderProfilePreview(container, imageUrl, style) {
            window.tempAvatarStyle = style;
            
            // Update active button
            document.querySelectorAll('.style-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.style === style);
            });

            if (style === 'slices') {
                const slices = buildSlicesHTML(imageUrl, SLICE_CONFIG.slices, 'v');
                container.innerHTML = `
                    <div class="profile-display-wrapper style-slices">${slices}</div>
                    ${styleSelectorHTML(style)}`;
            } else if (style === 'hslices') {
                const slices = buildSlicesHTML(imageUrl, SLICE_CONFIG.hslices, 'h');
                container.innerHTML = `
                    <div class="profile-display-wrapper style-hslices">${slices}</div>
                    ${styleSelectorHTML(style)}`;
            } else if (style === 'circle') {
                container.innerHTML = `
                    <div class="profile-display-wrapper style-circle">
                        <img src="${escapeHtml(imageUrl)}" class="current-profile-preview" alt="Photo de profil">
                    </div>
                    ${styleSelectorHTML(style)}`;
            } else if (style === 'square') {
                container.innerHTML = `
                    <div class="profile-display-wrapper style-square">
                        <img src="${escapeHtml(imageUrl)}" class="current-profile-preview" alt="Photo de profil">
                    </div>
                    ${styleSelectorHTML(style)}`;
            } else if (style === 'diamond') {
                container.innerHTML = `
                    <div class="profile-display-wrapper style-diamond">
                        <img src="${escapeHtml(imageUrl)}" class="current-profile-preview" alt="Photo de profil">
                    </div>
                    ${styleSelectorHTML(style)}`;
            }
        }

        function styleSelectorHTML(activeStyle) {
            const styles = [
                { id: 'slices',  icon: '▌▌▌', title: 'Bandes verticales' },
                { id: 'hslices', icon: '≡',   title: 'Bandes horizontales' },
                { id: 'circle',  icon: '◯',   title: 'Cercle' },
                { id: 'square',  icon: '▢',   title: 'Carré arrondi' },
                { id: 'diamond', icon: '◇',   title: 'Diamant' },
            ];
            const buttons = styles.map(s => 
                `<button class="style-btn ${s.id === activeStyle ? 'active' : ''}" 
                    data-style="${s.id}" 
                    title="${escapeHtml(s.title)}"
                    onclick="changeAvatarStyle('${s.id}')">${s.icon}</button>`
            ).join('');
            return `<div class="style-selector">${buttons}</div>`;
        }

        function changeAvatarStyle(style) {
            const imgSrc = window.tempProfileImage;
            if (!imgSrc) return;
            const previewContainer = document.getElementById('profilePreviewContainer');
            renderProfilePreview(previewContainer, imgSrc, style);
        }

        // ==================== MARQUER ŒUVRES VENDUES APRÈS ACHAT ====================
        async function marquerOeuvresVendues(items) {
            if (!items || items.length === 0) return;

            const artworkIds = items.map(i => i.id || i.artwork_id).filter(Boolean);
            if (artworkIds.length === 0) return;

            // 1. Retirer IMMÉDIATEMENT du cache local (sans attendre le serveur)
            //    → l'œuvre disparaît de la galerie sur l'écran de l'acheteur en <1ms
            if (window.toutesLesOeuvres && window.toutesLesOeuvres.length > 0) {
                window.toutesLesOeuvres = window.toutesLesOeuvres.filter(
                    o => !artworkIds.includes(String(o.id)) && !artworkIds.includes(o.id)
                );
            }
            let products = getProducts();
            products = products.filter(
                p => !artworkIds.includes(String(p.id)) && !artworkIds.includes(p.id)
            );
            saveProducts(products);

            // 2. Invalider le cache galerie localStorage AVANT tout rechargement
            //    → chargerLaVraieGalerie ne pourra pas réafficher le cache périmé
            try {
                localStorage.removeItem('arkyl_galerie_v4');
                console.log('🗑️ Cache galerie invalidé — œuvres vendues exclues');
            } catch(e) {}

            // 3. Rafraîchir l'affichage galerie immédiatement depuis le cache filtré
            if (typeof window.afficherOeuvresFiltrees === 'function') {
                window.afficherOeuvresFiltrees();
            }

            // 4. Appel API serveur EN PARALLÈLE (non-bloquant) — marquer is_sold en BDD
            //    Le webhook Stripe l'a déjà fait, ceci est un filet de sécurité
            let serverSuccess = false;
            const markPromises = artworkIds.map(artworkId =>
                fetch('/api_marquer_vendu.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ artwork_id: artworkId })
                })
                .then(r => r.json())
                .then(d => { if (d.success) serverSuccess = true; })
                .catch(e => console.warn('⚠️ marquerVendu serveur:', artworkId, e.message))
            );

            // 5. Une fois le serveur confirmé, recharger la galerie propre
            //    On débloque le verrou _galerieEnCours avant d'appeler chargerLaVraieGalerie
            Promise.all(markPromises).then(() => {
                window._galerieEnCours = false;  // débloquer le verrou
                if (typeof chargerLaVraieGalerie === 'function') {
                    chargerLaVraieGalerie();
                }
                console.log('✅ ' + artworkIds.length + ' œuvre(s) marquée(s) vendue(s) — serveur: ' + (serverSuccess ? 'OK' : '⚠️'));
            });
        }

        // ==================== INIT ====================
        // Déclarations nécessaires avant init() (évite le TDZ)
        var currentOffset = 0;
        var ITEMS_PER_LOAD = 25;   // premier lot de 25 — lazy-load image par image (même nombre dans index.html : réveil du serveur)
        var isLoading = false;
        // ⭐ Circuit breaker : stoppe les retries automatiques si le serveur est down
        var _serverErrorCount = 0;
        var _serverRetryAfter = 0; // timestamp avant lequel on ne réessaie pas
        const _SERVER_MAX_ERRORS = 3;
        const _SERVER_RETRY_DELAY = 5 * 60 * 1000; // 5 minutes
        window.hasMoreData = true;

        function init() {
            (typeof afficherOeuvresFiltrees === 'function' && window.toutesLesOeuvres?.length > 0) ? afficherOeuvresFiltrees() : (typeof chargerLaVraieGalerie === 'function' ? chargerLaVraieGalerie() : null);
            updateBadges();
            renderNotifications();
            updateAuthUI(); // Initialize authentication UI
            
            // Initialiser Google Sign-In une seule fois après le chargement
            if (!window._googleSignInInitialized) {
                if (document.readyState === 'complete') {
                    initializeGoogleSignIn();
                } else if (!window._googleSignInListenerAdded) {
                    window._googleSignInListenerAdded = true;
                    window.addEventListener('load', initializeGoogleSignIn, { once: true });
                }
            }
            
            // Charger les actualités depuis le serveur (partagées entre tous les utilisateurs)
            fetchNewsFromServer().then((ok) => {
                renderNewsTicker();
                renderNewsList();
                startNewsAutoRefresh();
                // Serveur qui se réveille (hébergement gratuit) : on réessaie vite, une fois
                if (!ok) setTimeout(refreshNewsIfChanged, 8000);
            });
            
            // if(typeof fetchNewsFromServer==='function') fetchNewsFromServer();

            // Restaurer la dernière page OU traiter retour Stripe
            const lastPage = safeStorage.get('arkyl_last_page', null);
            let startPage = 'home';

            if (window._isStripeReturn || window._pendingStripeSession || window._pendingStripeOrderId) {
                // Retour Stripe → ignorer la dernière page, traiter le paiement
                // ✅ FIX PERF : restoreSession() est synchrone (lit localStorage avant ce setTimeout)
                // → currentUser est DÉJÀ disponible, pas besoin d'attendre 2500ms
                safeStorage.remove('arkyl_last_page');
                updateNavigationHistory('home');
                // Afficher immédiatement le modal de chargement pour feedback visuel
                _showStripeLoadingOverlay();
                setTimeout(() => processStripeReturn(window._pendingStripeSession, window._pendingStripeOrderId), 100);
            } else if (lastPage && (Date.now() - lastPage.timestamp) < 5000) {
                startPage = lastPage.pageId.replace('Page', '');
                setTimeout(() => {
                    if (lastPage.artistName && startPage === 'artistDetail') {
                        viewArtistDetail(lastPage.artistName);
                    } else if (lastPage.productId && startPage === 'productDetail') {
                        viewProductDetail(lastPage.productId);
                    } else {
                        navigateTo(startPage);
                    }
                }, 100);
                safeStorage.remove('arkyl_last_page');
            } else {
                updateNavigationHistory(startPage);
            }
            
            // Show welcome message based on auth status
            if (currentUser) {
                if (currentUser.isAdmin) {
                    showToast(`👋 Bienvenue Admin ${currentUser.name}!`);
                } else {
                    showToast(`👋 Bienvenue ${currentUser.name}!`);
                }
            } else {
                showToast('Bienvenue sur ARKYL! 🎨');
            }
        }

        init();
    
    

/* ============================
   BLOC JS SUIVANT
   ============================ */


    // ==================== FONCTION POUR VOIR LES DÉTAILS D'UNE ŒUVRE DEPUIS L'API ====================
    async function viewProductDetailFromAPI(artworkId) {
        showLoading();
        
        try {
            // Charger les détails depuis l'API
            // light=1 : les photos arrivent comme de vraies images (une à une), pas dans la réponse
            const response = await fetch(`/api_galerie_publique.php?artwork_id=${encodeURIComponent(artworkId)}&light=1`);
            const result = await response.json();
            
            if (!result.success || !result.data) {
                hideLoading();
                showToast('❌ Impossible de charger les détails de l\'œuvre');
                return;
            }
            
            const product = result.data;
            
            // Récupérer toutes les photos
            const photos = product.photos && product.photos.length > 0 
                ? product.photos 
                : (product.image_url ? [product.image_url] : []);
            
            // Créer le carrousel d'images si plusieurs photos
            let imageSection = '';
            if (photos.length > 1) {
                imageSection = `
                    <div class="product-detail-image" style="position: relative;">
                        <img id="mainProductImage" src="${escapeHtml(photos[0])}" alt="${escapeHtml(product.title)}" style="width:100%;height:100%;object-fit:cover;border-radius:20px;cursor:pointer;" loading="lazy" onclick="openImageLightbox('${escapeJsAttr(photos[0])}')" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22400%22%3E%3Crect fill=%22%23ddd%22 width=%22400%22 height=%22400%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2248%22%3E🎨%3C/text%3E%3C/svg%3E'">
                        
                        <div style="position: absolute; top: 15px; left: 15px; background: rgba(0,0,0,0.7); color: white; padding: 6px 12px; border-radius: 20px; font-size: 13px; font-weight: 600;">
                            <span id="currentPhotoIndex">1</span>/${photos.length}
                        </div>
                        
                        <button class="like-button" onclick="toggleFavorite(event, ${product.id})" style="position:absolute;top:15px;right:15px;">🤍</button>
                        
                        ${photos.length > 1 ? `
                            <button onclick="previousPhoto()" style="position: absolute; left: 15px; top: 50%; transform: translateY(-50%); background: rgba(0,0,0,0.7); color: white; border: none; width: 45px; height: 45px; border-radius: 50%; cursor: pointer; font-size: 20px; display: flex; align-items: center; justify-content: center;">‹</button>
                            <button onclick="nextPhoto()" style="position: absolute; right: 15px; top: 50%; transform: translateY(-50%); background: rgba(0,0,0,0.7); color: white; border: none; width: 45px; height: 45px; border-radius: 50%; cursor: pointer; font-size: 20px; display: flex; align-items: center; justify-content: center;">›</button>
                        ` : ''}
                        
                        <div style="display: flex; gap: 10px; margin-top: 15px; overflow-x: auto; padding: 5px 0;">
                            ${photos.map((photo, index) => `
                                <div onclick="changeMainPhoto(${index})" style="width: 80px; height: 80px; border-radius: 12px; overflow: hidden; cursor: pointer; border: 3px solid ${index === 0 ? 'rgba(212, 165, 116, 0.8)' : 'rgba(255,255,255,0.3)'};" class="thumbnail-photo" data-index="${index}">
                                    <img loading="lazy" src="${escapeHtml(photo)}" alt="Photo ${index + 1}" style="width: 100%; height: 100%; object-fit: cover;">
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `;
            } else {
                imageSection = `
                    <div class="product-detail-image">
                        <img src="${escapeHtml(photos[0]) || escapeHtml(product.image_url)}" alt="${escapeHtml(product.title)}" style="width:100%;height:100%;object-fit:cover;border-radius:20px;cursor:pointer;" loading="lazy" onclick="openImageLightbox('${escapeJsAttr(photos[0]) || escapeJsAttr(product.image_url)}')" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22400%22%3E%3Crect fill=%22%23ddd%22 width=%22400%22 height=%22400%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2248%22%3E🎨%3C/text%3E%3C/svg%3E'">
                        <button class="like-button" onclick="toggleFavorite(event, ${product.id})" style="position:absolute;top:20px;right:20px;">🤍</button>
                    </div>
                `;
            }
            
            // Créer les métadonnées avec TOUTES les informations
            let dimensionsText = 'Non spécifiées';
            // Parser les dimensions : depuis PostgreSQL c arrive comme string JSON
            let dims = product.dimensions;
            if (dims && typeof dims === 'string') {
                try { dims = JSON.parse(dims); } catch(e) { dims = null; }
            }
            if (dims && (dims.width || dims.height)) {
                const parts = [];
                if (dims.width) parts.push(`L ${dims.width} cm`);
                if (dims.height) parts.push(`H ${dims.height} cm`);
                dimensionsText = parts.join(' × ');
            }
            
            let techniqueText = product.technique || product.techniqueCustom || 'Non spécifiée';
            
            // Pays de l'artiste avec drapeau
            let artistCountryText = '';
            if (product.artist_country) {
                const countryFlags = {
                    'CI': '🇨🇮',
                    'SN': '🇸🇳', 
                    'ML': '🇲🇱',
                    'BJ': '🇧🇯',
                    'BF': '🇧🇫',
                    'TG': '🇹🇬',
                    'GH': '🇬🇭',
                    'NG': '🇳🇬',
                    'CM': '🇨🇲',
                    'CD': '🇨🇩',
                    'FR': '🇫🇷'
                };
                const flag = countryFlags[product.artist_country] || '🌍';
                artistCountryText = `${flag} ${product.artist_country}`;
            } else {
                artistCountryText = 'Non spécifié';
            }
            
            // Gérer les valeurs undefined
            const artistName = product.artist_name || product.artist || 'Artiste inconnu';
            const title = product.title || 'Sans titre';
            const price = product.price || 0;
            const category = product.category || 'Non spécifiée';
            const description = product.description || 'Aucune description disponible.';
            
            const container = document.getElementById('productDetailContainer');
            _arkylArtistUiStyle();
            // Prix en gras et lisible (même règle que style.css, appliquée ici aussi
            // pour les navigateurs qui gardent l'ancien style.css en cache)
            if (!document.getElementById('arkylPriceStyle')) {
                const st = document.createElement('style');
                st.id = 'arkylPriceStyle';
                st.textContent = '.jm-price{font-family:\'Poppins\',\'Helvetica Neue\',Arial,sans-serif!important;'
                    + 'font-weight:800!important;color:#f2c25c!important;-webkit-text-stroke:.8px currentColor;'
                    + 'text-shadow:0 1px 0 rgba(110,52,14,.55),0 3px 14px rgba(90,40,10,.35);letter-spacing:.01em;}';
                document.head.appendChild(st);
            }
            container.innerHTML = `
                <div class="jm-detail">

                    <!-- GALERIE STYLE JUMIA -->
                    <div class="jm-gallery">
                        <div class="jm-main-img-wrap">
                            <img id="mainProductImage"
                                 src="${escapeHtml(photos[0]) || ''}"
                                 alt="${escapeHtml(title)}"
                                 class="jm-main-img"
                                 loading="lazy"
                                 onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22400%22%3E%3Crect fill=%22%23222%22 width=%22400%22 height=%22400%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 font-size=%2248%22%3E%F0%9F%8E%A8%3C/text%3E%3C/svg%3E'">
                            ${photos.length > 1 ? `
                                <button class="jm-arrow jm-arrow-left" onclick="jmPrev()">&#8249;</button>
                                <button class="jm-arrow jm-arrow-right" onclick="jmNext()">&#8250;</button>
                                <div class="jm-counter"><span id="jmCurrent">1</span>/${photos.length}</div>
                            ` : ''}
                            <button class="jm-fav-btn" onclick="toggleFavorite(event, ${product.id})">🤍</button>
                        </div>

                        ${photos.length > 1 ? `
                        <div class="jm-thumbs">
                            ${photos.map((p, i) => `
                                <div class="jm-thumb ${i === 0 ? 'active' : ''}" data-index="${i}" onclick="jmGoTo(${i})">
                                    <img src="${p}" loading="lazy" alt="Photo ${i+1}"
                                         onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22100%22 height=%22100%22%3E%3Crect fill=%22%23333%22 width=%22100%22 height=%22100%22/%3E%3C/svg%3E'">
                                </div>
                            `).join('')}
                        </div>
                        ` : ''}
                    </div>

                    <!-- INFOS PRODUIT -->
                    <div class="jm-info">
                        <div class="jm-badge-row">
                            <span class="jm-badge">${escapeHtml(product.badge) || 'Disponible'}</span>
                            <span class="jm-category">${escapeHtml(category)}</span>
                        </div>

                        <h1 class="jm-title">${escapeHtml(title)}</h1>

                        <div class="jm-artist" onclick="viewArtistDetail(event, '${escapeJsAttr(artistName)}')">
                            👨‍🎨 <span>${escapeHtml(artistName)}</span>
                            ${artistCountryText ? `<span class="jm-country">${artistCountryText}</span>` : ''}
                            <span class="jm-artist-go">Voir le profil ›</span>
                        </div>

                        <div class="jm-price">${formatPrice(price)}</div>
                        <div class="jm-price-sub">Prix en FCFA &nbsp;·&nbsp; Paiement sécurisé Stripe 🔒</div>

                        <div class="jm-meta-grid">
                            ${dimensionsText !== 'Non spécifiées' ? `
                            <div class="jm-meta-item">
                                <span class="jm-meta-icon">📐</span>
                                <div><div class="jm-meta-label">Dimensions</div><div class="jm-meta-val">${dimensionsText}</div></div>
                            </div>` : ''}
                            ${techniqueText !== 'Non spécifiée' ? `
                            <div class="jm-meta-item">
                                <span class="jm-meta-icon">🖌️</span>
                                <div><div class="jm-meta-label">Technique</div><div class="jm-meta-val">${techniqueText}</div></div>
                            </div>` : ''}
                            <div class="jm-meta-item">
                                <span class="jm-meta-icon">🌍</span>
                                <div><div class="jm-meta-label">Pays</div><div class="jm-meta-val">${artistCountryText || 'N/A'}</div></div>
                            </div>
                        </div>

                        ${description ? `
                        <div class="jm-desc">
                            <div class="jm-desc-title">Description</div>
                            <div class="jm-desc-text">${escapeHtml(description)}</div>
                        </div>` : ''}

                        <div class="jm-guarantees">
                            <div class="jm-guarantee">🔒 Paiement 100% sécurisé</div>
                            <div class="jm-guarantee">✅ Fonds libérés après réception</div>
                            <div class="jm-guarantee">🚚 Livraison disponible</div>
                        </div>

                        <div class="jm-actions">
                            <button class="jm-btn-cart" onclick="addToCart(event, ${product.id})">
                                🛒 Ajouter au panier
                            </button>
                            <button class="jm-btn-share" onclick="shareArtwork(${product.id})" aria-label="Partager le lien de l'œuvre">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>
                                Partager
                            </button>
                            <button class="jm-btn-fav" onclick="toggleFavorite(event, ${product.id})">
                                🤍
                            </button>
                        </div>
                    </div>

                </div>
            `;            
            window.currentProductPhotos = photos;
            window.currentPhotoIndex = 0;
            window.currentProductId = product.id;
            
            navigateTo('productDetail');
            hideLoading();
            
        } catch (error) {
            console.error('Erreur chargement détails:', error);
            hideLoading();
            showToast('❌ Erreur lors du chargement des détails');
        }
    }

    // ==================== CHARGEMENT DE LA GALERIE ====================
    // Stockage global des œuvres
    window.toutesLesOeuvres = [];

    // File des photos des cartes, dans l'ordre d'affichage : 2 téléchargements à la fois,
    // 1 seul sur une connexion lente (la première photo arrive alors deux fois plus vite)
    const _fileImagesGalerie = { enCours: 0, attente: [] };
    function _maxImagesGalerie() {
        const c = navigator.connection;
        return c && (c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || '')) ? 1 : 2;
    }
    function _imageSuivanteGalerie() {
        const f = _fileImagesGalerie;
        while (f.enCours < _maxImagesGalerie() && f.attente.length) {
            const t = f.attente.shift();
            if (!t.img.isConnected) continue;          // carte retirée entre-temps (filtre, nouvelle page)
            f.enCours++;
            let fini = false;
            const suite = () => { if (fini) return; fini = true; f.enCours--; _imageSuivanteGalerie(); };
            t.img.onload  = () => { t.ok();    suite(); };
            t.img.onerror = () => { t.echec(); suite(); };
            t.img.src = t.src;
            setTimeout(suite, 12000);                   // une photo très lente ne bloque pas les suivantes
        }
    }

    window.afficherOeuvresFiltrees = function() {
        const grille = document.getElementById('productsContainer');
        if (!grille) return;

        // Force le layout colonnes directement en JS (contourne tout conflit CSS)
        function applyColumnLayout() {
            const w = window.innerWidth;
            let cols = 2;
            if (w >= 1100) cols = 5;
            else if (w >= 800) cols = 4;
            else if (w >= 500) cols = 3;
            grille.style.cssText += ';display:block!important;column-count:' + cols + '!important;column-gap:7px!important;width:100%!important;box-sizing:border-box!important;';
        }
        applyColumnLayout();
        // Re-applique si la fenêtre est redimensionnée
        window._columnLayoutHandler = applyColumnLayout;
        window.removeEventListener('resize', window._columnLayoutHandler);
        window.addEventListener('resize', window._columnLayoutHandler);
        const cat = window.currentCategory || 'all';
        const selected = window.selectedCategories;
        let oeuvres;
        // Exclure les œuvres vendues
        const oeuvresDisponibles = window.toutesLesOeuvres.filter(o => !o.is_sold);

        if (cat === '__multi__' && selected && selected.size > 0) {
            oeuvres = oeuvresDisponibles.filter(o => {
                const c = (o.category || o.categorie || o.type || '').toLowerCase().trim();
                return Array.from(selected).some(s => s.toLowerCase().trim() === c);
            });
        } else {
            oeuvres = cat === 'all'
                ? oeuvresDisponibles
                : oeuvresDisponibles.filter(o => {
                    const c = (o.category || o.categorie || o.type || '').toLowerCase().trim();
                    return c === cat.toLowerCase().trim();
                  });
        }
        grille.innerHTML = '';
        if (oeuvres.length === 0) {
            grille.innerHTML = "<p style=\"text-align:center;width:100%;opacity:0.7;padding:40px;\">Aucune œuvre dans cette catégorie.</p>";
            return;
        }
        // Des œuvres sont à l'écran : le message « La galerie se prépare / ne répond pas » n'a plus lieu d'être
        const attente = document.getElementById('galerieAttente');
        if (attente) attente.remove();
        const PAGE_SIZE=16; let currentPage=0;
        window._cartesDejaVues = window._cartesDejaVues || new Set();

        /* ── Observateur unique réutilisé pour toute la session ── */
        if (!window._lazyImgObserver) {
            window._lazyImgObserver = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;
                    window._lazyImgObserver.unobserve(entry.target);
                    const card = entry.target;
                    const img  = card.querySelector('.lazy-img');
                    if (!img || img.dataset.loading) return;
                    img.dataset.loading = '1';

                    const dataSrc = img.dataset.src || '';
                    if (!dataSrc) {
                        const bbl = card.querySelector('.img-bubble-loader');
                        if (bbl) bbl.remove();
                        return;
                    }

                    /* Téléchargement dans l'ordre de la page, une ou deux photos à la fois : sur une connexion
                       lente, chaque photo s'affiche dès qu'elle est arrivée, au lieu que toutes se
                       partagent le réseau et apparaissent ensemble bien plus tard. */
                    _fileImagesGalerie.attente.push({
                        img, src: dataSrc,
                        ok: () => {
                            img.classList.add('lazy-loaded');
                            const bbl = card.querySelector('.img-bubble-loader');
                            if (bbl) { bbl.style.transition = 'opacity 0.3s'; bbl.style.opacity = '0'; setTimeout(() => bbl.remove(), 300); }
                        },
                        echec: () => {
                            img.style.minHeight = '80px';
                            const bbl = card.querySelector('.img-bubble-loader');
                            if (bbl) bbl.remove();
                        }
                    });
                    _imageSuivanteGalerie();
                });
            }, { rootMargin: '180px' });
        }

        function renderPage(page) {
            const debut = page * PAGE_SIZE, lot = oeuvres.slice(debut, debut + PAGE_SIZE);
            if (!lot.length) return;
            const fragment = lot.map((oeuvre, rang) => {
                const photos = (oeuvre.photos && Array.isArray(oeuvre.photos) && oeuvre.photos.length > 0) ? oeuvre.photos : [oeuvre.image_url || ''];
                const imgSrc = photos[0] || '';
                const isSold = oeuvre.is_sold || oeuvre.badge === 'Vendu';
                const badgeLabel = isSold ? '🔴 Vendu' : (oeuvre.badge || 'Disponible');
                const soldStyle = isSold ? 'filter:grayscale(50%);opacity:0.8;' : '';
                const btnHTML = isSold ? `<span style="font-size:10px;opacity:0.55;">Vendu</span>` : `<button class="add-cart-btn" onclick="addToCart(event,${oeuvre.id})">+ Panier</button>`;
                const artistName = oeuvre.artist_name || oeuvre.artist || 'Artiste inconnu';
                const title = oeuvre.title || 'Sans titre';
                const price = oeuvre.price || 0;
                const cardId = oeuvre.id;
                const hasMultiple = photos.length > 1;
                /* Bulles de chargement — retirées automatiquement quand l'image arrive */
                const bubblesHTML = imgSrc
                    ? `<div class="img-bubble-loader" aria-hidden="true"><span class="bbl"></span><span class="bbl"></span><span class="bbl"></span><span class="bbl"></span></div>`
                    : '';
                /* Images empilées : la première visible, les autres masquées */
                const stackedImgs = photos.map((src, i) => `<img id="card-img-${cardId}-${i}"
                    class="${i===0?'lazy-img':''}"
                    data-src="${escapeHtml(ArkylImages.thumb(src, 640))}"
                    alt="${escapeHtml(title)}"
                    style="position:${i===0?'relative':'absolute'};top:0;left:0;width:100%;height:100%;object-fit:cover;display:block;opacity:${i===0?1:0};transition:opacity 0.3s ease;">`).join('');
                /* Boutons de navigation + indicateur + points (uniquement si plusieurs photos) */
                const navHTML = hasMultiple ? `
                    <button class="card-nav-prev-${cardId}" onclick="event.stopPropagation();previousCardPhoto(${cardId},${photos.length})"
                        style="display:none;position:absolute;left:6px;top:50%;transform:translateY(-50%);background:rgba(0,0,0,0.5);border:none;border-radius:50%;width:28px;height:28px;align-items:center;justify-content:center;cursor:pointer;color:white;font-size:16px;line-height:1;z-index:5;">&#8249;</button>
                    <button class="card-nav-next-${cardId}" onclick="event.stopPropagation();nextCardPhoto(${cardId},${photos.length})"
                        style="display:none;position:absolute;right:6px;top:50%;transform:translateY(-50%);background:rgba(0,0,0,0.5);border:none;border-radius:50%;width:28px;height:28px;align-items:center;justify-content:center;cursor:pointer;color:white;font-size:16px;line-height:1;z-index:5;">&#8250;</button>
                    <div id="card-indicator-${cardId}" style="position:absolute;bottom:4px;right:8px;background:rgba(0,0,0,0.5);color:white;font-size:10px;font-weight:700;padding:2px 6px;border-radius:10px;z-index:5;">1/${photos.length}</div>
                    <div style="position:absolute;bottom:4px;left:50%;transform:translateX(-50%);display:flex;gap:3px;z-index:4;">${photos.map((_,i)=>`<div id="card-dot-${cardId}-${i}" style="width:5px;height:5px;border-radius:50%;background:${i===0?'rgba(255,255,255,0.9)':'rgba(255,255,255,0.35)'};transition:background 0.2s;"></div>`).join('')}</div>` : '';
                // Apparition une à une, seulement la première fois (pas à chaque « J'aime » ni retour sur la page)
                const premiereFois = !window._cartesDejaVues.has(cardId);
                window._cartesDejaVues.add(cardId);
                return `<div class="product-card${premiereFois ? ' carte-arrivee' : ''}" style="${soldStyle}${premiereFois ? `--arrivee:${Math.min(rang, 11) * 45}ms;` : ''}"
                    onclick="viewProductDetailFromAPI(${oeuvre.id})"
                    ${hasMultiple ? `onmouseenter="showCardNavButtons(${cardId})" onmouseleave="hideCardNavButtons(${cardId})"` : ''}>
                    <div class="product-image" style="position:relative;overflow:hidden;">
                        ${stackedImgs}
                        ${bubblesHTML}
                        ${navHTML}
                        <!-- Like haut droite -->
                        <button onclick="toggleFavorite(event,${oeuvre.id})"
                            style="position:absolute;top:8px;right:8px;background:rgba(0,0,0,0.45);backdrop-filter:blur(4px);border:none;border-radius:50%;width:32px;height:32px;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:16px;transition:transform 0.15s;z-index:5;"
                            onmouseover="this.style.transform='scale(1.2)'" onmouseout="this.style.transform=''">🤍</button>
                        <!-- Commentaire bas image -->
                        <button onclick="event.stopPropagation();viewProductDetailFromAPI(${oeuvre.id})"
                            style="position:absolute;bottom:8px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.45);backdrop-filter:blur(4px);border:none;border-radius:20px;padding:4px 12px;display:flex;align-items:center;gap:4px;cursor:pointer;font-size:14px;color:white;transition:transform 0.15s;white-space:nowrap;z-index:5;"
                            onmouseover="this.style.transform='translateX(-50%) scale(1.08)'" onmouseout="this.style.transform='translateX(-50%)'">💬</button>
                        ${isSold ? '<div style="position:absolute;inset:0;background:rgba(0,0,0,0.35);border-radius:inherit;display:flex;align-items:center;justify-content:center;z-index:6;"><span style="font-size:12px;font-weight:800;color:#fff;background:rgba(200,0,0,0.8);padding:3px 10px;border-radius:20px;">VENDU</span></div>' : ''}
                    </div>
                    <div class="product-info">
                        <div class="product-title">${escapeHtml(title)}</div>
                        <div class="product-artist">${arkylArtistChip(artistName)}</div>
                        <div class="product-footer">
                            <div class="product-price">${Number(price).toLocaleString('fr-FR')} FCFA</div>
                            ${btnHTML}
                        </div>
                    </div>
                </div>`;
            }).join('');
            grille.insertAdjacentHTML('beforeend', fragment);

            /* Enregistrer les nouvelles cartes dans l'observateur lazy */
            grille.querySelectorAll('.product-card:not([data-observed])').forEach(card => {
                card.dataset.observed = '1';
                window._lazyImgObserver.observe(card);
            });

            // Sentinel local pour pagination interne (œuvres filtrées)
            const oldLocalSentinel = document.getElementById('localGalerieSentinel');
            if (oldLocalSentinel) oldLocalSentinel.remove();
            if (debut + PAGE_SIZE < oeuvres.length) {
                const sentinel = document.createElement('div');
                sentinel.id = 'localGalerieSentinel';
                sentinel.style.cssText = 'height:1px;width:100%;';
                grille.parentNode.insertBefore(sentinel, grille.nextSibling);
                if (window._localGalerieObserver) window._localGalerieObserver.disconnect();
                window._localGalerieObserver = new IntersectionObserver((entries) => {
                    if (entries[0].isIntersecting) {
                        window._localGalerieObserver.disconnect();
                        currentPage++;
                        renderPage(currentPage);
                    }
                }, { rootMargin: '300px' });
                window._localGalerieObserver.observe(sentinel);
            } else if (window.hasMoreData !== false) {
                // Toutes les œuvres locales affichées → sentinel global pour charger depuis le serveur
                ajouterBoutonChargerPlus();
            }
        }
        renderPage(0);
    }
    // ✅ FIX double script : ne brancher DOMContentLoaded qu'une seule fois
    if (!window._galerieDOMListenerAdded) {
        window._galerieDOMListenerAdded = true;
        document.addEventListener('DOMContentLoaded', chargerLaVraieGalerie);
    }

    // ==================== CHARGEMENT PROGRESSIF DE LA GALERIE ====================

    const _GALERIE_CACHE_KEY = 'arkyl_galerie_v4';           // même nom et même durée dans index.html (réveil du serveur)
    const _GALERIE_CACHE_TTL = 4 * 60 * 1000; // 4 minutes : fraîcheur acceptable
    // L'ancienne mémoire (v3) contenait les photos elles-mêmes (plusieurs Mo) : on libère la place
    try { localStorage.removeItem('arkyl_galerie_v3'); } catch (e) {}

    /* ── Lecture cache ── */
    function _lireCache() {
        try {
            const raw = localStorage.getItem(_GALERIE_CACHE_KEY);
            if (!raw) return null;
            const obj = JSON.parse(raw);
            if (!obj || !Array.isArray(obj.data) || !obj.data.length) return null;
            return obj; // { data, ts, hasMore }
        } catch(e) { return null; }
    }

    /* ── Écriture cache (garde seulement les 80 premières œuvres) ── */
    function _ecrireCache(data, hasMore) {
        try {
            localStorage.setItem(_GALERIE_CACHE_KEY, JSON.stringify({
                data: data.slice(0, 80),
                ts: Date.now(),
                hasMore: hasMore !== false
            }));
        } catch(e) {} // quota plein → on ignore
    }

    async function chargerLaVraieGalerie() {
        // ✅ FIX doublons : verrou anti-appel concurrent
        // (navigateTo + DOMContentLoaded peuvent se déclencher en même temps)
        if (window._galerieEnCours) return;
        window._galerieEnCours = true;

        const grille = document.getElementById('productsContainer');
        if (!grille) { window._galerieEnCours = false; return; }

        // Réinitialiser l'état
        currentOffset = 0;
        window.hasMoreData = true;
        window.toutesLesOeuvres = [];
        _serverErrorCount = 0;
        _serverRetryAfter = 0;

        // ── ÉTAPE 1 : squelettes visibles en <10 ms ─────────────────────
        _afficherSquelettes(grille);

        // ── ÉTAPE 2 : cache-first ────────────────────────────────────────
        const cache = _lireCache();
        if (cache) {
            // Afficher le cache immédiatement (< 1 ms)
            window.toutesLesOeuvres = cache.data;
            currentOffset = cache.data.length;
            window.afficherOeuvresFiltrees();
            console.log(`⚡ Cache affiché instantanément : ${cache.data.length} œuvres`);

            if (Date.now() - cache.ts < _GALERIE_CACHE_TTL) {
                // Cache frais → on garde juste le sentinel pour paginer la suite
                window.hasMoreData = cache.hasMore !== false;
                if (window.hasMoreData) ajouterBoutonChargerPlus();
                window._galerieEnCours = false;
                return;
            }
            // Cache périmé → revalide en arrière-plan (l'utilisateur voit déjà les œuvres)
            _revaliderEnArrierePlan();
            window._galerieEnCours = false;
            return;
        }

        // ── ÉTAPE 3 : premier chargement (pas de cache) ──────────────────
        await chargerPlusOeuvres();
        window._galerieEnCours = false;
    }

    /* Revalidation silencieuse — ne touche pas au DOM tant que les données sont identiques */
    async function _revaliderEnArrierePlan() {
        try {
            const urlAPI = `/api_galerie_publique.php?limit=${ITEMS_PER_LOAD}&offset=0&t=${Date.now()}`;
            const pre = _prendrePrechargementGalerie();   // demandé dès l'ouverture du site (index.html)
            const resultat = pre ? await pre : await (await fetch(urlAPI)).json();
            if (resultat.success && resultat.data?.length > 0) {
                _ecrireCache(resultat.data, resultat.data.length >= ITEMS_PER_LOAD);
                console.log('🔄 Cache mis à jour en arrière-plan');
                // Si l'utilisateur est encore sur la galerie, on peut optionnellement re-render,
                // mais on ne le fait pas pour ne pas perturber le scroll.
            }
        } catch(e) {}
    }

    /* Squelettes dans la bonne grille colonnes */
    function _afficherSquelettes(grille) {
        const w = window.innerWidth;
        const cols = w >= 1100 ? 5 : w >= 800 ? 4 : w >= 500 ? 3 : 2;
        const count = cols * 3; // 3 lignes de squelettes
        grille.innerHTML = Array.from({ length: count }, () => `
            <div class="product-card skeleton-card" style="break-inside:avoid;margin-bottom:7px;">
                <div class="sk-img skeleton-base" style="width:100%;aspect-ratio:3/4;border-radius:12px 12px 0 0;"></div>
                <div class="sk-body" style="padding:10px;display:flex;flex-direction:column;gap:7px;">
                    <div class="sk-title skeleton-base" style="height:13px;width:68%;border-radius:6px;"></div>
                    <div class="sk-sub   skeleton-base" style="height:11px;width:42%;border-radius:6px;"></div>
                    <div class="sk-price skeleton-base" style="height:15px;width:33%;border-radius:6px;margin-top:3px;"></div>
                </div>
            </div>`).join('');
    }

    async function chargerPlusOeuvres() {
        if (isLoading || !window.hasMoreData) return;

        // ⭐ Circuit breaker
        if (_serverErrorCount >= _SERVER_MAX_ERRORS && Date.now() < _serverRetryAfter) {
            const remaining = Math.ceil((_serverRetryAfter - Date.now()) / 60000);
            console.warn(`⏸️ Serveur indisponible — nouvelle tentative dans ~${remaining} min`);
            return;
        }
        
        const grille = document.getElementById('productsContainer');
        if (!grille) return;

        isLoading = true;

        try {
            const urlAPI = `/api_galerie_publique.php?limit=${ITEMS_PER_LOAD}&offset=${currentOffset}&t=${Date.now()}`;
            
            console.log(`📥 Chargement des œuvres ${currentOffset} à ${currentOffset + ITEMS_PER_LOAD}...`);
            
            // Première page : le serveur peut être en train de se réveiller → message + nouvel essai automatique
            const resultat = currentOffset === 0
                ? await _premierePageGalerie(urlAPI, grille)
                : await (await fetch(urlAPI)).json();
            if (resultat === null) return;   // toujours pas de réponse : message + bouton « Réessayer » affichés

            if (currentOffset === 0) {
                grille.innerHTML = ''; // Vider les squelettes au premier chargement réel
            }

            if (resultat.success && resultat.data && resultat.data.length > 0) {
                window.toutesLesOeuvres = [...(window.toutesLesOeuvres || []), ...resultat.data];
                
                if (resultat.data.length < ITEMS_PER_LOAD) {
                    window.hasMoreData = false;
                }
                
                currentOffset += resultat.data.length;
                
                // Sauvegarder en cache pour la prochaine visite
                _ecrireCache(window.toutesLesOeuvres, window.hasMoreData);
                
                window.afficherOeuvresFiltrees();
                
                console.log(`✅ ${resultat.data.length} œuvres chargées. Total: ${window.toutesLesOeuvres.length}`);
                _serverErrorCount = 0;
                
                if (window.hasMoreData) {
                    ajouterBoutonChargerPlus();
                }
            } else {
                if (currentOffset === 0) {
                    grille.innerHTML = '<p style="text-align:center; width:100%;">La galerie est vide pour le moment.</p>';
                }
                window.hasMoreData = false;
            }

        } catch (erreur) {
            _serverErrorCount++;
            if (_serverErrorCount >= _SERVER_MAX_ERRORS) {
                _serverRetryAfter = Date.now() + _SERVER_RETRY_DELAY;
                console.warn(`🔴 Serveur down (${_SERVER_MAX_ERRORS} erreurs) — pause de 5 min`);
            }
            console.error("Erreur de communication :", erreur);
            if (currentOffset === 0) {
                // Même en erreur réseau, si on avait un cache périmé on l'a déjà affiché — pas de message d'erreur
                const hasContent = grille.querySelectorAll('.product-card:not(.skeleton-card)').length > 0;
                if (!hasContent) {
                    grille.innerHTML = '<p style="color:rgba(255,255,255,0.5); text-align:center;padding:40px;">Connexion lente… réessaie dans un instant.</p>';
                }
            }
            window.hasMoreData = false;
        } finally {
            isLoading = false;
        }
    }

    // ── Premier affichage de la galerie : serveur qui se réveille ──────────────
    // Le serveur des œuvres (offre gratuite) s'endort après 15 min sans visite et met jusqu'à
    // une minute à repartir. Avant : des cases vides sans explication, puis « réessaie dans un
    // instant » si la réponse n'arrivait pas. Maintenant : un message rassurant avec une barre
    // de progression, et de nouveaux essais automatiques (jusqu'à 3 min).
    function _prendrePrechargementGalerie() {
        const pre = window.__arkylGaleriePrefetch;
        window.__arkylGaleriePrefetch = null;   // servi une seule fois
        return pre && Date.now() - pre.t < 5 * 60 * 1000 ? pre.p : null;
    }

    async function _premierePageGalerie(urlAPI, grille) {
        const debut = Date.now();
        let etapeForcee = null;   // 'base' : le serveur répond, mais pas sa base de données
        const minuteur = setInterval(() => _messageAttenteGalerie(grille, etapeForcee || Date.now() - debut), 1000);
        let essai = 0, erreursBase = 0;
        try {
            for (;;) {
                try {
                    const pre = essai === 0 ? _prendrePrechargementGalerie() : null;
                    const resultat = pre ? await pre : await fetch(urlAPI.replace(/([?&]t=)\d+/, '$1' + Date.now())).then(r => {
                        if (!r.ok) throw new Error('HTTP ' + r.status);
                        return r.json();
                    });
                    if (resultat && resultat.success !== false) {
                        _messageAttenteGalerie(grille, null);
                        return resultat;
                    }
                    throw new Error((resultat && resultat.message) || 'réponse vide');
                } catch (e) {
                    essai++;
                    console.warn(`⏳ Galerie : pas encore de réponse du serveur (essai ${essai})`, e && e.message);
                    // Le serveur est réveillé mais n'atteint pas la base : on le dit (au lieu de « se prépare… »)
                    if (/base de donn[ée]es/i.test((e && e.message) || '') && ++erreursBase >= 2) {
                        etapeForcee = 'base';
                        _messageAttenteGalerie(grille, 'base');
                    }
                    if (_galerieAfficheDesOeuvres(grille)) { _messageAttenteGalerie(grille, null); return null; }
                    if (navigator.onLine === false) { _messageAttenteGalerie(grille, 'horsligne'); return null; }
                    if (Date.now() - debut > 3 * 60 * 1000) { _messageAttenteGalerie(grille, 'echec'); return null; }
                    await new Promise(r => setTimeout(r, Math.min(2000 * essai, 8000)));
                }
            }
        } finally {
            clearInterval(minuteur);
        }
    }

    // ms : temps d'attente écoulé | null : terminé | 'echec' | 'horsligne' | 'base'
    function _galerieAfficheDesOeuvres(grille) {
        return !!(grille && grille.querySelector('.product-card:not(.skeleton-card)'));
    }

    function _messageAttenteGalerie(grille, ms) {
        let el = document.getElementById('galerieAttente');
        // Des œuvres sont déjà à l'écran (mémoire de l'appareil, autre chargement) : aucun message
        if (ms === null || (typeof ms === 'number' && ms < 4000) || _galerieAfficheDesOeuvres(grille)) { if (el) el.remove(); return; }
        if (!grille || !grille.parentNode) return;
        if (!el) {
            el = document.createElement('div');
            el.id = 'galerieAttente';
            el.className = 'galerie-attente';
            el.setAttribute('role', 'status');
            grille.parentNode.insertBefore(el, grille);
        }
        const etape = typeof ms === 'string' ? ms : (ms < 12000 ? 'court' : 'long');
        if (el.dataset.etape !== etape) {
            el.dataset.etape = etape;
            if (etape === 'court') {
                el.innerHTML = '<div class="galerie-attente-titre">Chargement des œuvres…</div>'
                    + '<div class="galerie-attente-barre"><span></span></div>';
            } else if (etape === 'long') {
                el.innerHTML = '<div class="galerie-attente-titre">La galerie se prépare…</div>'
                    + '<div class="galerie-attente-texte">Merci de patienter, les œuvres arrivent.</div>'
                    + '<div class="galerie-attente-barre"><span></span></div>';
            } else if (etape === 'base') {
                el.innerHTML = '<div class="galerie-attente-titre">La galerie est momentanément indisponible</div>'
                    + '<div class="galerie-attente-texte">Nouvel essai automatique dans un instant…</div>'
                    + '<div class="galerie-attente-barre"><span style="width:100%;opacity:.45"></span></div>';
            } else if (etape === 'horsligne') {
                grille.innerHTML = '';
                el.innerHTML = '<div class="galerie-attente-titre">📡 Pas de connexion internet</div>'
                    + '<div class="galerie-attente-texte">Les œuvres s\'afficheront dès le retour du réseau.</div>';
            } else {
                grille.innerHTML = '';
                el.innerHTML = '<div class="galerie-attente-titre">La galerie ne répond pas pour le moment</div>'
                    + '<div class="galerie-attente-texte">Vérifiez votre connexion, puis réessayez.</div>'
                    + '<button type="button" class="galerie-attente-btn">Réessayer</button>';
                el.querySelector('button').addEventListener('click', () => {
                    el.remove();
                    window._galerieEnCours = false;
                    chargerLaVraieGalerie();
                });
            }
        }
        const barre = el.querySelector('.galerie-attente-barre span');
        // Progression indicative : ~90 % au bout d'une minute, sans jamais atteindre 100 %
        if (barre && typeof ms === 'number') barre.style.width = Math.min(95, 8 + 82 * (1 - Math.exp(-ms / 30000))) + '%';
    }

    function ajouterBoutonChargerPlus() {
        const oldSentinel = document.getElementById('loadMoreGlobalBtn');
        if (oldSentinel) oldSentinel.remove();

        const grille = document.getElementById('productsContainer');
        if (!grille || !window.hasMoreData) return;

        /* Sentinel placé AVANT la fin de la grille (80 % du scroll)
           en utilisant une marge rootMargin élevée vers le bas. */
        const sentinel = document.createElement('div');
        sentinel.id = 'loadMoreGlobalBtn';
        sentinel.style.cssText = 'height:1px;width:100%;';
        grille.parentNode.insertBefore(sentinel, grille.nextSibling);

        if (window._globalGalerieObserver) window._globalGalerieObserver.disconnect();
        window._globalGalerieObserver = new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting) {
                window._globalGalerieObserver.disconnect();
                chargerPlusOeuvres();
            }
        }, {
            /* rootMargin '600px' = déclenche le fetch quand il reste ~600 px
               avant d'atteindre le bas — correspond à ~80 % du scroll visible */
            rootMargin: '600px'
        });
        window._globalGalerieObserver.observe(sentinel);
    }

    // Rendre la fonction globale pour qu'elle soit accessible
    window.chargerPlusOeuvres = chargerPlusOeuvres;


    // ==================== FONCTIONS DE CARROUSEL POUR LES CARTES ====================
    
    // Stocker l'index actuel pour chaque carte
    window.cardPhotoIndexes = {};
    
    function showCardNavButtons(cardId) {
        const prevBtn = document.querySelector(`.card-nav-prev-${cardId}`);
        const nextBtn = document.querySelector(`.card-nav-next-${cardId}`);
        if (prevBtn) prevBtn.style.display = 'flex';
        if (nextBtn) nextBtn.style.display = 'flex';
    }
    
    function hideCardNavButtons(cardId) {
        const prevBtn = document.querySelector(`.card-nav-prev-${cardId}`);
        const nextBtn = document.querySelector(`.card-nav-next-${cardId}`);
        if (prevBtn) prevBtn.style.display = 'none';
        if (nextBtn) nextBtn.style.display = 'none';
    }
    
    function _switchCardPhoto(cardId, newIndex, totalPhotos) {
        const currentIndex = window.cardPhotoIndexes[cardId] || 0;
        if (currentIndex === newIndex) return;

        // Lazy-load de l'image cible si pas encore chargée
        const newImg = document.getElementById(`card-img-${cardId}-${newIndex}`);
        if (newImg && newImg.dataset.src && !newImg.src.startsWith('data:') && newImg.src !== newImg.dataset.src) {
            newImg.src = newImg.dataset.src;
        }

        // Transition opacity
        const currentImg = document.getElementById(`card-img-${cardId}-${currentIndex}`);
        if (currentImg) currentImg.style.opacity = '0';
        if (newImg) newImg.style.opacity = '1';

        // Indicateur numérique
        const indicator = document.getElementById(`card-indicator-${cardId}`);
        if (indicator) indicator.textContent = `${newIndex + 1}/${totalPhotos}`;

        // Points de navigation
        const oldDot = document.getElementById(`card-dot-${cardId}-${currentIndex}`);
        const newDot = document.getElementById(`card-dot-${cardId}-${newIndex}`);
        if (oldDot) oldDot.style.background = 'rgba(255,255,255,0.35)';
        if (newDot) newDot.style.background = 'rgba(255,255,255,0.9)';

        window.cardPhotoIndexes[cardId] = newIndex;
    }

    function nextCardPhoto(cardId, totalPhotos) {
        if (window.cardPhotoIndexes[cardId] == null) window.cardPhotoIndexes[cardId] = 0;
        const nextIndex = (window.cardPhotoIndexes[cardId] + 1) % totalPhotos;
        _switchCardPhoto(cardId, nextIndex, totalPhotos);
    }
    
    function previousCardPhoto(cardId, totalPhotos) {
        if (window.cardPhotoIndexes[cardId] == null) window.cardPhotoIndexes[cardId] = 0;
        const prevIndex = (window.cardPhotoIndexes[cardId] - 1 + totalPhotos) % totalPhotos;
        _switchCardPhoto(cardId, prevIndex, totalPhotos);
    }



/* ============================
   BLOC JS SUIVANT
   ============================ */


        // ==================== TICKER NAVIGATION ====================
        (function() {
            const STEP = 320;

            function getScroll()  { return document.querySelector('.news-ticker-scroll'); }
            function getContent() { return document.querySelector('.news-ticker-content'); }

            function pauseTicker(ms) {
                const c = getContent();
                if (!c) return;
                c.style.animationPlayState = 'paused';
                clearTimeout(window._tickerResumeTimer);
                if (ms) {
                    window._tickerResumeTimer = setTimeout(() => {
                        c.style.animationPlayState = 'running';
                    }, ms);
                }
            }

            function resumeTicker() {
                const c = getContent();
                if (c) c.style.animationPlayState = 'running';
            }

            function applyOffset(delta) {
                const scroll = getScroll();
                if (!scroll) return;
                pauseTicker(4000);
                scroll.scrollLeft += delta;
            }

            // Attacher les events dès que le ticker est dans le DOM
            function attachTickerEvents() {
                const scroll = getScroll();
                if (!scroll || scroll._tickerBound) return;
                scroll._tickerBound = true;

                // Pause au survol
                scroll.addEventListener('mouseenter', () => pauseTicker(0));
                scroll.addEventListener('mouseleave', () => resumeTicker());

                // ⭐ Scroll molette → avancer/reculer
                scroll.addEventListener('wheel', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    applyOffset(e.deltaY > 0 ? STEP : -STEP);
                }, { passive: false });

                // Touch mobile — scroll natif activé
                scroll.style.overflowX = 'auto';
                scroll.style.scrollBehavior = 'smooth';
                let touchStartX = 0;
                scroll.addEventListener('touchstart', (e) => {
                    touchStartX = e.touches[0].clientX;
                    pauseTicker(0);
                }, { passive: true });
                scroll.addEventListener('touchend', (e) => {
                    const dx = touchStartX - e.changedTouches[0].clientX;
                    applyOffset(dx);
                    resumeTicker();
                }, { passive: true });
            }

            // Essayer immédiatement + après chargement + observer les mutations
            attachTickerEvents();
            document.addEventListener('DOMContentLoaded', attachTickerEvents);
            window.addEventListener('load', attachTickerEvents);
            // Re-attacher si le ticker est reconstruit dynamiquement
            const _tickerObserver = new MutationObserver(() => attachTickerEvents());
            _tickerObserver.observe(document.body, { childList: true, subtree: true });

            window.tickerNav = function(dir) {
                applyOffset(dir * STEP);
            };
        })();



/* ============================
   BLOC JS SUIVANT
   ============================ */


(function() {
    const canvas = document.getElementById('golden-particles');
    const ctx = canvas.getContext('2d');
    let W, H, particles = [], symbols = [];

    const COLORS = ['rgba(255,255,255,', 'rgba(240,240,240,', 'rgba(220,220,220,', 'rgba(200,200,200,'];

    // Symboles Adinkra dessinés via Canvas 2D
    // Chaque symbole = fonction(ctx, x, y, size)
    const adinkraDrawers = [

        // GYE NYAME — symbole de la suprématie divine (forme en S ornée)
        function gyeNyame(ctx, x, y, s) {
            ctx.save();
            ctx.translate(x, y);
            ctx.beginPath();
            ctx.moveTo(-s*0.5, 0);
            ctx.bezierCurveTo(-s*0.5, -s*0.8, s*0.5, -s*0.8, s*0.5, 0);
            ctx.bezierCurveTo(s*0.5, s*0.8, -s*0.5, s*0.8, -s*0.5, 0);
            ctx.strokeStyle = 'inherit'; ctx.lineWidth = s*0.08;
            ctx.stroke();
            // Petits cercles décoratifs
            [-s*0.5, s*0.5].forEach(cx => {
                ctx.beginPath();
                ctx.arc(cx, 0, s*0.12, 0, Math.PI*2);
                ctx.stroke();
            });
            ctx.restore();
        },

        // SANKOFA — "revenir chercher ce qu'on a oublié" (oiseau regardant en arrière)
        function sankofa(ctx, x, y, s) {
            ctx.save();
            ctx.translate(x, y);
            // Corps coeur
            ctx.beginPath();
            ctx.moveTo(0, s*0.3);
            ctx.bezierCurveTo(-s*0.6, -s*0.1, -s*0.6, -s*0.6, 0, -s*0.2);
            ctx.bezierCurveTo(s*0.6, -s*0.6, s*0.6, -s*0.1, 0, s*0.3);
            ctx.lineWidth = s*0.07; ctx.stroke();
            // Tête retournée
            ctx.beginPath();
            ctx.arc(s*0.3, -s*0.4, s*0.15, 0, Math.PI*2);
            ctx.stroke();
            // Queue
            ctx.beginPath();
            ctx.moveTo(0, s*0.3);
            ctx.lineTo(-s*0.2, s*0.55);
            ctx.moveTo(0, s*0.3);
            ctx.lineTo(s*0.1, s*0.58);
            ctx.stroke();
            ctx.restore();
        },

        // ADINKRAHENE — "roi des Adinkra" (3 cercles concentriques)
        function adinkrahene(ctx, x, y, s) {
            ctx.save();
            ctx.translate(x, y);
            [s*0.15, s*0.3, s*0.48].forEach(r => {
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, Math.PI*2);
                ctx.lineWidth = s*0.06;
                ctx.stroke();
            });
            ctx.restore();
        },

        // DWENNIMMEN — "bélier" (deux spirales en miroir = humilité + force)
        function dwennimmen(ctx, x, y, s) {
            ctx.save();
            ctx.translate(x, y);
            ctx.lineWidth = s*0.07;
            [[-1,1],[1,1],[1,-1],[-1,-1]].forEach(([sx,sy]) => {
                ctx.beginPath();
                ctx.arc(sx*s*0.25, sy*s*0.25, s*0.25, 0, Math.PI*1.5);
                ctx.stroke();
            });
            ctx.restore();
        },

        // NYAME BIRIBI WO SORO — "étoile à 8 branches" (espoir, ciel)
        function nyameSoro(ctx, x, y, s) {
            ctx.save();
            ctx.translate(x, y);
            ctx.lineWidth = s*0.07;
            for (let i = 0; i < 8; i++) {
                const angle = (i / 8) * Math.PI * 2;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(Math.cos(angle)*s*0.5, Math.sin(angle)*s*0.5);
                ctx.stroke();
            }
            ctx.beginPath();
            ctx.arc(0, 0, s*0.15, 0, Math.PI*2);
            ctx.stroke();
            ctx.restore();
        },

        // FUNTUNFUNEFU — "crocodiles siamois" (unité dans la diversité)
        function funtun(ctx, x, y, s) {
            ctx.save();
            ctx.translate(x, y);
            ctx.lineWidth = s*0.07;
            // Cercle central
            ctx.beginPath(); ctx.arc(0,0,s*0.2,0,Math.PI*2); ctx.stroke();
            // 4 têtes
            const dirs = [[0,-1],[0,1],[-1,0],[1,0]];
            dirs.forEach(([dx,dy]) => {
                ctx.beginPath();
                ctx.arc(dx*s*0.45, dy*s*0.45, s*0.12, 0, Math.PI*2);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(dx*s*0.2, dy*s*0.2);
                ctx.lineTo(dx*s*0.33, dy*s*0.33);
                ctx.stroke();
            });
            ctx.restore();
        },
    ];

    function resize() {
        W = canvas.width = window.innerWidth;
        H = canvas.height = window.innerHeight;
    }

    function createParticle() {
        return {
            x: Math.random() * W, y: Math.random() * H,
            r: Math.random() * 2.2 + 0.5,
            alpha: Math.random() * 0.5 + 0.08,
            vx: (Math.random() - 0.5) * 0.35,
            vy: -(Math.random() * 0.45 + 0.08),
            color: COLORS[Math.floor(Math.random() * COLORS.length)],
            twinkleSpeed: Math.random() * 0.015 + 0.004,
            twinkleDir: Math.random() > 0.5 ? 1 : -1
        };
    }

    function createSymbol() {
        return {
            x: Math.random() * W, y: Math.random() * H,
            size: Math.random() * 28 + 18,
            alpha: Math.random() * 0.06 + 0.03,
            vx: (Math.random() - 0.5) * 0.12,
            vy: -(Math.random() * 0.15 + 0.03),
            rotation: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * 0.003,
            drawFn: adinkraDrawers[Math.floor(Math.random() * adinkraDrawers.length)],
            pulseSpeed: Math.random() * 0.008 + 0.002,
            pulseDir: Math.random() > 0.5 ? 1 : -1
        };
    }

    function init() {
        resize();
        particles = Array.from({length: 40}, createParticle);
        symbols = Array.from({length: 7}, createSymbol);
    }

    function draw() {
        ctx.clearRect(0, 0, W, H);

        // — Particules —
        particles.forEach(p => {
            p.alpha += p.twinkleSpeed * p.twinkleDir;
            if (p.alpha >= 0.58 || p.alpha <= 0.04) p.twinkleDir *= -1;
            p.x += p.vx; p.y += p.vy;
            if (p.y < -5) p.y = H + 5;
            if (p.x < -5) p.x = W + 5;
            if (p.x > W + 5) p.x = -5;

            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI*2);
            ctx.fillStyle = p.color + p.alpha + ')';
            ctx.fill();

            if (p.r > 1.4) {
                const grd = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r*4);
                grd.addColorStop(0, p.color + (p.alpha*0.35) + ')');
                grd.addColorStop(1, p.color + '0)');
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r*4, 0, Math.PI*2);
                ctx.fillStyle = grd;
                ctx.fill();
            }
        });

        // — Symboles Adinkra —
        symbols.forEach(s => {
            s.rotation += s.rotSpeed;
            s.x += s.vx; s.y += s.vy;
            if (s.y < -80) s.y = H + 80;
            if (s.x < -80) s.x = W + 80;
            if (s.x > W + 80) s.x = -80;

            ctx.save();
            ctx.globalAlpha = 0.07;
            ctx.strokeStyle = `rgba(212,175,55,1)`;
            ctx.translate(s.x, s.y);
            ctx.rotate(s.rotation);
            s.drawFn(ctx, 0, 0, s.size);
            ctx.restore();
        });

        requestAnimationFrame(draw);
    }

    window.addEventListener('resize', resize);
    init();
    draw();
})();

        // FIX: fonction séparée de la fermeture IIFE précédente
        async function loadAdminOrdersFromServer() {
            try {
                const resp = await fetch(`${ORDERS_API}?action=list&admin=1&t=${Date.now()}`);
                const data = await resp.json();
                if (data.success && data.orders.length > 0) {
                    return data.orders.map(o => ({
                        ...o,
                        server_id: o.id,
                        items: o.items || [],
                        date: o.created_at ? new Date(o.created_at).toLocaleDateString('fr-FR', {day:'2-digit',month:'long',year:'numeric'}) : '',
                        user: o.user_name,
                        userEmail: o.user_email,
                        shippedDate: o.shipped_at ? new Date(o.shipped_at).toLocaleString('fr-FR') : null,
                        deliveredDate: o.delivered_at ? new Date(o.delivered_at).toLocaleString('fr-FR') : null,
                    }));
                }
            } catch(e) {}
            return safeStorage.get('arkyl_orders', []);
        }

        async function renderAdminOrders() {
            const container = document.getElementById('adminOrdersContainer');
            container.innerHTML = '<div style="text-align:center;padding:60px;opacity:0.6;">⏳ Chargement des commandes...</div>';

            let orders = await loadAdminOrdersFromServer();
            updateAdminOrderCounts(orders);

            const aRembourser = orders.filter(o => ESCROW_A_REMBOURSER.includes(o.escrow_status));
            const filtered = currentAdminFilter === 'all' ? orders
                : currentAdminFilter === 'a_rembourser' ? aRembourser
                : orders.filter(o => o.status === currentAdminFilter);
            refreshAdminAlerts();
            // Signal bien visible : des clients attendent leur remboursement
            const alerte = (aRembourser.length && currentAdminFilter !== 'a_rembourser') ? `
                <div onclick="filterAdminOrders('a_rembourser')" style="cursor:pointer;background:rgba(239,68,68,0.12);border:1.5px solid rgba(239,68,68,0.5);border-radius:14px;padding:14px 18px;margin-bottom:20px;font-weight:700;color:#fca5a5;">
                    💸 ${aRembourser.length} commande(s) annulée(s) : le client attend son remboursement — cliquez pour les voir
                </div>` : '';

            if (filtered.length === 0) {
                container.innerHTML = `<div style="text-align:center;padding:60px;"><div style="font-size:80px;margin-bottom:20px;">🔍</div><div style="font-size:22px;font-weight:700;">Aucune commande</div></div>`;
                return;
            }

            container.innerHTML = alerte + filtered.map(renderAdminOrderCard).join('');
        }

        async function adminUpdateOrderStatus(orderId) {
            const status   = document.getElementById(`status-${orderId}`)?.value;
            const tracking = document.getElementById(`tracking-${orderId}`)?.value?.trim();
            const carrier  = document.getElementById(`carrier-${orderId}`)?.value;
            const note     = document.getElementById(`note-${orderId}`)?.value?.trim();
            const proofInput = document.getElementById(`proof-${orderId}`);
            const proofFile  = proofInput?.files?.[0];

            // Synchroniser escrow_status selon le statut choisi par l'admin
            const escrowMap = {
                'En préparation': 'payée_en_attente',
                'Préparée':       'payée_en_attente',
                'Expédiée':       'expédiée',
                'En transit':     'expédiée',
                'Livrée':         'livrée_confirmée',
                'Annulée':        'annulée',
            };
            const escrowStatus = escrowMap[status] || 'payée_en_attente';

            const payload = {
                action: 'update_status',
                order_id: orderId,
                status,
                escrow_status: escrowStatus,
                tracking_number: tracking || null,
                carrier: carrier || null,
                note: note || null,
                updated_by: currentUser?.name || 'admin',
                updated_by_role: 'admin',
            };

            // Uploader preuve si présente
            if (proofFile) {
                try {
                    payload.shipping_proof_url = await ArkylImages.toDataURL(proofFile, 'proof'); // réduite avant l'envoi
                } catch (err) {
                    showToast('⚠️ Preuve non envoyée : ' + err.message);
                }
            }
            await sendStatusUpdate(payload);
        }

        async function sendStatusUpdate(payload) {
            try {
                const resp = await fetch(ORDERS_API, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await resp.json();
                if (data.success) {
                    showToast(`✅ Statut mis à jour : ${payload.status}`);
                    // Notifier l'acheteur
                    addNotification('📦 Commande mise à jour', `Commande #${payload.order_id} → ${payload.status}${payload.tracking_number ? ' | Tracking : ' + payload.tracking_number : ''}`);
                    await renderAdminOrders();
                } else {
                    showToast('❌ Erreur : ' + (data.error || 'Inconnue'));
                }
            } catch(e) {
                showToast('❌ Erreur réseau');
            }
        }

        // Note : la détection du retour Stripe est gérée en haut du fichier
        // via window._pendingStripeOrderId → processStripeReturn()

        // ==========================================
        // VALIDATION DE RÉCEPTION DU COLIS (ACHETEUR)
        // ==========================================
        async function confirmerReception(orderId) {
            // 1. On demande confirmation pour éviter les clics par erreur
            const confirmation = confirm("Confirmez-vous avoir reçu cette œuvre en parfait état ?\n\n⚠️ Cette action est définitive et va débloquer le paiement de l'artiste.");
            
            if (!confirmation) return;

            try {
                // 2. On envoie un signal au serveur PHP
                // ✅ FIX BUG 3 : on envoie user_id (Google Sub ou BDD id)
                // + user_email comme fallback — le serveur cast en TEXT des deux côtés
                const response = await fetch('/api_commandes.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ 
                        action: 'confirm_reception',
                        order_id: orderId,
                        user_id: String(currentUser?.id || currentUser?.googleId || currentUser?.email || '')
                    })
                });

                const data = await response.json();

                if (data.success) {
                    showToast(data.info === 'already_confirmed' ? '✅ La réception était déjà confirmée.' : '🎉 Merci ! La réception est confirmée. L\'artiste va recevoir son argent.');
                    // Retirer l'œuvre de la galerie locale
                    const ordre = orderHistory.find(o => String(o.server_id || o.id) === String(orderId));
                    if (ordre) marquerOeuvresVendues(ordre.items || []);
                    // Recharger les commandes pour mettre à jour l'affichage
                    if (typeof renderOrders === 'function') {
                        await renderOrders();
                    } else {
                        location.reload();
                    }
                } else {
                    showToast('❌ ' + (data.error || data.message || 'Erreur inconnue'));
                }
            } catch (error) {
                console.error('Erreur lors de la confirmation :', error);
                showToast('❌ Une erreur de connexion est survenue.');
            }
        }


        // ==========================================
        // CHARGEMENT DE LA TRÉSORERIE ADMIN
        // ==========================================
        async function chargerTresorerieAdmin() {
            try {
                // ⭐ Utilise api_commandes.php (qui existe) au lieu de api_admin_tresorerie.php (inexistant)
                const response = await fetch('/api_commandes.php?action=list&admin=1');

                // Vérifier que la réponse est bien du JSON avant de parser
                const contentType = response.headers.get('content-type') || '';
                if (!response.ok || !contentType.includes('application/json')) {
                    const rawText = await response.text();
                    // Extraire le message d'erreur PHP si présent
                    const phpError = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
                    console.error('⚠️ Réponse non-JSON du serveur:', phpError);
                    throw new Error('Serveur: ' + (phpError || 'réponse invalide (HTTP ' + response.status + ')'));
                }

                const data = await response.json();

                if (!data.success || !data.orders) throw new Error('Réponse invalide');

                // Exclure du calcul les commandes annulées, à rembourser ou remboursées (et les litiges en cours)
                const commandes = data.orders.filter(o =>
                    !ESCROW_ANNULEE.includes(o.escrow_status) && o.escrow_status !== 'litige' &&
                    !['annulée', 'Annulée', 'Refusée', 'Remboursée'].includes(o.status)
                );
                const aRembourser = data.orders.filter(o => ESCROW_A_REMBOURSER.includes(o.escrow_status));

                let totalEncaisse = 0, totalArtistesEnAttente = 0, totalArtistesVerses = 0, totalCAarkyl = 0;
                commandes.forEach(o => {
                    const total    = parseFloat(o.total || 0);
                    const payout   = parseFloat(o.artist_payout  || 0) || total * 0.65;
                    const shipping = parseFloat(o.shipping_cost   || 0);
                    const commission = parseFloat(o.commission_amount || 0) || total * 0.35;

                    totalEncaisse += total;
                    totalCAarkyl  += commission;

                    if (o.escrow_status === 'fonds_libérés' || o.payout_done) {
                        // Déjà versé à l'artiste
                        totalArtistesVerses += payout + shipping;
                    } else {
                        // Pas encore versé (en attente ou en transit)
                        totalArtistesEnAttente += payout + shipping;
                    }
                });

                // Mise à jour des 4 compteurs
                const fmt = v => Math.round(v).toLocaleString('fr-FR') + ' FCFA';
                const elTotal = document.getElementById('treso-total');
                if (elTotal) elTotal.textContent = fmt(totalEncaisse);
                document.getElementById('treso-arkyl').textContent           = fmt(totalCAarkyl);
                document.getElementById('treso-artistes').textContent        = fmt(totalArtistesEnAttente);
                const elVerses = document.getElementById('treso-artistes-verses');
                if (elVerses) elVerses.textContent = fmt(totalArtistesVerses);

                // ✅ BUG 3 FIX : urgents = 'livrée_confirmée' OU anciennes commandes
                // 'fonds_libérés' mises directement sans passer par liberer_fonds admin
                // À payer : réception confirmée ET aucun virement déjà enregistré (évite de payer deux fois)
                const urgents = commandes.filter(o => o.escrow_status === 'livrée_confirmée' && !o.payout_done);
                const conteneurPaiements = document.getElementById('liste-paiements-urgents');

                if (urgents.length === 0) {
                    conteneurPaiements.innerHTML = '<p style="color: #28a745; margin: 0;">🎉 Aucun paiement en attente. Tous les artistes ont reçu leur argent !</p>';
                } else {
                    let html = '<table style="width: 100%; text-align: left; border-collapse: collapse; color: white;">';
                    html += '<tr style="border-bottom: 1px solid #555;"><th style="padding: 10px;">Commande</th><th>Date</th><th>Artiste</th><th>Œuvres / Client</th><th>Montant à envoyer</th><th>Action</th></tr>';

                    // Données de chaque commande gardées en mémoire (avant : copiées dans un attribut HTML
                    // dont les guillemets cassaient le bouton « Virer l'artiste », qui ne s'ouvrait jamais)
                    window._tresoCmds = {};
                    urgents.forEach(c => { window._tresoCmds[c.id] = c; });
                    urgents.forEach(cmd => {
                        const dateFR = new Date(cmd.created_at).toLocaleDateString('fr-FR');
                        const montantTotal = (() => {
                            const ptws = parseFloat(cmd.payout_total_with_shipping || 0);
                            if (ptws > 0) return ptws.toLocaleString('fr-FR');
                            // Fallback : calculer depuis artist_payout + shipping_cost
                            const art  = parseFloat(cmd.artist_payout || 0);
                            const ship = parseFloat(cmd.shipping_cost || 0);
                            if (art > 0 || ship > 0) return (art + ship).toLocaleString('fr-FR');
                            // Dernier recours : 65% du total + port
                            const total = parseFloat(cmd.total || 0);
                            return (Math.round(total * 0.65) + ship).toLocaleString('fr-FR');
                        })();
                        const partArt = (() => {
                            const art = parseFloat(cmd.artist_payout || 0);
                            if (art > 0) return art.toLocaleString('fr-FR');
                            const total = parseFloat(cmd.total || 0);
                            const ship  = parseFloat(cmd.shipping_cost || 0);
                            return Math.round((total - ship) * 0.65).toLocaleString('fr-FR');
                        })();
                        const transport = parseFloat(cmd.shipping_cost || 0).toLocaleString('fr-FR');

                        // Extraire le nom + contact artiste depuis les items
                        const artisteNom   = (() => {
                            if (cmd.items?.length > 0) return cmd.items[0].artist_name || cmd.items[0].artist || '—';
                            return cmd.artist_id || '—';
                        })();
                        const artisteEmail = cmd.items?.[0]?.artist_email || '';
                        const artistePhone = cmd.items?.[0]?.artist_phone || '';

                        html += `
                            <tr style="border-bottom: 1px solid #333;">
                                <td style="padding: 10px; font-weight:700; color:#d4af37;">${escapeHtml(cmd.order_number)}</td>
                                <td style="padding:8px;">${dateFR}</td>
                                <td style="padding:8px;">
                                    <div style="font-weight:700;">${escapeHtml(artisteNom)}</div>
                                    ${artistePhone ? `<div style="font-size:12px;color:#4caf50;font-weight:600;margin-top:3px;">📱 ${escapeHtml(artistePhone)}</div>` : ''}
                                    ${artisteEmail ? `<div style="font-size:11px;color:#90caf9;margin-top:2px;">✉️ ${escapeHtml(artisteEmail)}</div>` : ''}
                                </td>
                                <td style="padding:8px;">
                                    <div style="font-size:12px;opacity:0.7;">${cmd.items && cmd.items.length > 0 ? cmd.items.map(i => i.title||'—').join(', ') : '—'}</div>
                                    <div style="font-size:11px;color:#aaa;margin-top:2px;">Client : ${escapeHtml(cmd.user_name)||escapeHtml(cmd.user_email)||'—'}</div>
                                </td>
                                <td style="color: #ffc107; font-weight: bold; padding:8px;">
                                    ${montantTotal} FCFA
                                    <br><span style="font-size: 11px; color: #aaa; font-weight: normal;">
                                        (Art: ${partArt} + Port: ${transport})
                                    </span>
                                </td>
                                <td style="padding:8px;">
                                    <button class="btn-pay-confirm"
                                        data-order-id="${cmd.id}"
                                        data-artist="${encodeURIComponent(artisteNom)}"
                                        data-montant="${montantTotal}"
                                        onclick="ouvrirModalePaiement(this.dataset.orderId, decodeURIComponent(this.dataset.artist), this.dataset.montant, (window._tresoCmds || {})[this.dataset.orderId])"
                                        style="background: #d4af37; color: black; border: none; padding: 8px 14px; border-radius: 6px; font-weight: bold; cursor: pointer; white-space:nowrap;">
                                        💸 Virer l'artiste
                                    </button>
                                </td>
                            </tr>
                        `;
                    });
                    html += '</table>';
                    conteneurPaiements.innerHTML = html;
                }

                // Remboursements à faire (commandes annulées par un artiste, ou en litige)
                if (aRembourser.length) {
                    const lignes = aRembourser.map(o => `
                        <tr style="border-bottom:1px solid #333;">
                            <td style="padding:10px;font-weight:700;color:#f87171;">${escapeHtml(o.order_number)}</td>
                            <td style="padding:8px;">${escapeHtml(o.user_name || o.user_email || '—')}</td>
                            <td style="padding:8px;font-size:12px;opacity:0.8;">${escapeHtml(o.cancel_reason || (o.escrow_status === 'litige' ? 'Litige' : '—'))}</td>
                            <td style="padding:8px;color:#ffc107;font-weight:700;">${formatPrice(parseFloat(o.total) || 0)}</td>
                            <td style="padding:8px;white-space:nowrap;">
                                <button onclick="adminRembourser('${o.id}','stripe')" style="background:#dc2626;color:#fff;border:none;padding:7px 12px;border-radius:6px;font-weight:700;cursor:pointer;">↩️ Stripe</button>
                                <button onclick="adminRembourser('${o.id}','manuel')" style="background:transparent;color:#fff;border:1px solid #666;padding:7px 12px;border-radius:6px;cursor:pointer;">✍️ Autrement</button>
                            </td>
                        </tr>`).join('');
                    conteneurPaiements.insertAdjacentHTML('afterbegin', `
                        <div style="background:rgba(239,68,68,0.08);border:1.5px solid rgba(239,68,68,0.45);border-radius:14px;padding:16px;margin-bottom:20px;">
                            <div style="font-weight:800;color:#f87171;margin-bottom:10px;">💸 Remboursements à faire (${aRembourser.length})</div>
                            <div style="overflow-x:auto;"><table style="width:100%;text-align:left;border-collapse:collapse;color:white;">
                                <tr style="border-bottom:1px solid #555;font-size:12px;opacity:0.7;"><th style="padding:8px;">Commande</th><th>Client</th><th>Motif</th><th>Montant</th><th>Rembourser</th></tr>
                                ${lignes}
                            </table></div>
                        </div>`);
                }
                refreshAdminAlerts();

                // Charger l'historique des transactions
                await chargerHistoriqueTransactions();

            } catch (error) {
                console.error("Erreur de chargement de la trésorerie :", error);
                const el = document.getElementById('liste-paiements-urgents');
                if (el) el.innerHTML = '<p style="color: #dc3545;">Erreur de connexion au serveur.</p>';
            }
        }

        async function chargerHistoriqueTransactions() {
            const container = document.getElementById('liste-transactions-historique');
            if (!container) return;
            try {
                const resp = await fetch(`${ORDERS_API}?action=list_transactions&limit=30`);
                const ct = resp.headers.get('content-type') || '';
                if (!resp.ok || !ct.includes('application/json')) {
                    const txt = await resp.text();
                    const phpErr = txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
                    throw new Error('Serveur historique: ' + phpErr);
                }
                const data = await resp.json();
                if (!data.success || !data.transactions?.length) {
                    container.innerHTML = '<p style="color:#555;font-style:italic;margin:0;">Aucun virement enregistré pour l\'instant.</p>';
                    return;
                }
                const rows = data.transactions.map(tx => {
                    const date     = new Date(tx.created_at).toLocaleString('fr-FR');
                    const montant  = parseFloat(tx.amount_total || 0).toLocaleString('fr-FR');
                    const oeuvre   = parseFloat(tx.amount_artwork || 0).toLocaleString('fr-FR');
                    const port     = parseFloat(tx.amount_shipping || 0).toLocaleString('fr-FR');
                    const method   = tx.payment_method   || '—';
                    const ref      = tx.payment_reference || '—';
                    const note     = tx.payment_note      || '';
                    const by       = tx.paid_by           || 'admin';
                    return `
                        <tr style="border-bottom:1px solid #2a2a2a;font-size:13px;">
                            <td style="padding:10px 8px;color:#d4af37;font-weight:600;">${escapeHtml(tx.order_number) || '#' + tx.order_id}</td>
                            <td style="padding:10px 8px;">${date}</td>
                            <td style="padding:10px 8px;">${escapeHtml(tx.artist_name) || tx.artist_id || '—'}</td>
                            <td style="padding:10px 8px;color:#ffc107;font-weight:700;">
                                ${montant} FCFA
                                <br><span style="font-size:11px;color:#777;font-weight:normal;">(Art: ${oeuvre} + Port: ${port})</span>
                            </td>
                            <td style="padding:10px 8px;">
                                <span style="background:rgba(255,255,255,0.08);padding:3px 8px;border-radius:6px;font-size:12px;">${escapeHtml(method)}</span>
                            </td>
                            <td style="padding:10px 8px;font-family:monospace;color:#90caf9;">${escapeHtml(ref)}</td>
                            <td style="padding:10px 8px;opacity:0.6;font-size:12px;">${note || by}</td>
                        </tr>`;
                }).join('');

                container.innerHTML = `
                    <div style="overflow-x:auto;">
                        <table style="width:100%;border-collapse:collapse;color:white;">
                            <thead>
                                <tr style="border-bottom:1px solid #444;font-size:12px;opacity:0.6;">
                                    <th style="padding:8px;text-align:left;">Commande</th>
                                    <th style="padding:8px;text-align:left;">Date</th>
                                    <th style="padding:8px;text-align:left;">Artiste</th>
                                    <th style="padding:8px;text-align:left;">Montant versé</th>
                                    <th style="padding:8px;text-align:left;">Moyen</th>
                                    <th style="padding:8px;text-align:left;">Référence</th>
                                    <th style="padding:8px;text-align:left;">Note / Par</th>
                                </tr>
                            </thead>
                            <tbody>${rows}</tbody>
                        </table>
                    </div>`;
            } catch(e) {
                container.innerHTML = '<p style="color:#dc3545;">Erreur de chargement de l\'historique.</p>';
            }
        }

        // ── Modale de confirmation de paiement artiste ──────────────
        async function ouvrirModalePaiement(orderId, artistName, montantTotal, cmdData) {
            let artiste = artistName;
            try { artiste = decodeURIComponent(artistName); } catch(e) {}

            let cmd = {};
            if (cmdData && typeof cmdData === 'object') cmd = cmdData;
            else if (typeof cmdData === 'string') {
                try { cmd = JSON.parse(cmdData.replace(/&quot;/g, '"')); } catch(e) {}
            }

            // Détails de la commande
            const payout   = parseFloat(cmd.artist_payout  || 0);
            const shipping = parseFloat(cmd.shipping_cost   || 0);
            const totalCalc = payout + shipping;
            const montantAffiche = totalCalc > 0
                ? totalCalc.toLocaleString('fr-FR') + ' FCFA'
                : (montantTotal || '?') + ' FCFA';

            const orderNum  = cmd.order_number || '#' + orderId;
            const items     = (cmd.items || []).map(i => i.title || '—').join(', ') || '—';
            const clientNom = cmd.user_name || cmd.user_email || '—';

            // Supprimer modale existante
            document.getElementById('modalePaiementArtiste')?.remove();

            const modal = document.createElement('div');
            modal.id = 'modalePaiementArtiste';
            modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.88);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;';
            modal.innerHTML = `
                <div style="background:linear-gradient(135deg,#1a1a2e,#16213e);border:1px solid rgba(212,175,55,0.4);border-radius:24px;padding:36px;max-width:520px;width:100%;box-shadow:0 30px 80px rgba(0,0,0,0.6);">
                    <h2 style="font-size:20px;font-weight:800;color:#d4af37;margin-bottom:6px;">💸 Confirmer le virement artiste</h2>
                    <p style="font-size:13px;opacity:0.6;margin-bottom:24px;">Cette action est irréversible et notifie l'artiste immédiatement.</p>

                    <!-- Récap commande + contact artiste -->
                    <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:14px;padding:16px;margin-bottom:20px;font-size:13px;line-height:2;">
                        <div>📦 <strong>${escapeHtml(orderNum)}</strong> · Client : ${escapeHtml(clientNom)}</div>
                        <div>🎨 Œuvres : ${items}</div>
                        <div>🎨 Part artiste (65%) : <strong style="color:#d4af37;">${payout > 0 ? payout.toLocaleString('fr-FR') + ' FCFA' : '—'}</strong></div>
                        <div>🚚 Frais de port : <strong>${shipping > 0 ? shipping.toLocaleString('fr-FR') + ' FCFA' : '0 FCFA'}</strong></div>
                        <div style="border-top:1px solid rgba(255,255,255,0.1);margin-top:8px;padding-top:8px;font-size:15px;">
                            💰 <strong>Total à virer : <span style="color:#4caf50;font-size:18px;">${montantAffiche}</span></strong>
                        </div>
                    </div>

                    <!-- Coordonnées de paiement artiste -->
                    ${(cmd.items?.[0]?.artist_phone || cmd.items?.[0]?.artist_email) ? `
                    <div style="background:rgba(76,175,80,0.08);border:1.5px solid rgba(76,175,80,0.35);border-radius:14px;padding:14px 16px;margin-bottom:20px;">
                        <div style="font-size:11px;font-weight:700;color:#81c784;letter-spacing:1px;text-transform:uppercase;margin-bottom:10px;">📲 Coordonnées de l'artiste</div>
                        ${cmd.items[0].artist_phone ? `
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                            <span style="font-size:13px;opacity:0.7;">📱 Téléphone / Mobile Money</span>
                            <strong style="color:#4caf50;font-size:15px;letter-spacing:1px;">${escapeHtml(cmd.items[0].artist_phone)}</strong>
                        </div>` : ''}
                        ${cmd.items[0].artist_email ? `
                        <div style="display:flex;align-items:center;justify-content:space-between;">
                            <span style="font-size:13px;opacity:0.7;">✉️ Email</span>
                            <span style="color:#90caf9;font-size:13px;">${escapeHtml(cmd.items[0].artist_email)}</span>
                        </div>` : ''}
                        <p style="font-size:11px;color:#aaa;margin:10px 0 0;">Utilisez ces informations pour effectuer le virement Wave/OM/MTN.</p>
                    </div>` : `
                    <div style="background:rgba(255,152,0,0.08);border:1px solid rgba(255,152,0,0.3);border-radius:14px;padding:12px 16px;margin-bottom:20px;">
                        <div style="font-size:12px;color:#ffb74d;">⚠️ Coordonnées de paiement non renseignées pour cet artiste.<br>Vérifiez son profil ou contactez-le par email.</div>
                    </div>`}

                    <!-- Moyen de paiement -->
                    <label style="font-size:12px;font-weight:700;opacity:0.7;display:block;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.5px;">Moyen de paiement</label>
                    <select id="mp-method" style="width:100%;padding:11px 14px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.15);border-radius:10px;color:white;font-size:14px;margin-bottom:14px;box-sizing:border-box;">
                        <option value="Wave">Wave</option>
                        <option value="Orange Money">Orange Money</option>
                        <option value="Moov Money">Moov Money</option>
                        <option value="MTN Mobile Money">MTN Mobile Money</option>
                        <option value="Virement bancaire">Virement bancaire</option>
                        <option value="Espèces">Espèces</option>
                        <option value="Autre">Autre</option>
                    </select>

                    <!-- Référence -->
                    <label style="font-size:12px;font-weight:700;opacity:0.7;display:block;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.5px;">Référence de transaction</label>
                    <input id="mp-reference" type="text" placeholder="Ex : WV-20250622-XXXXXX"
                        style="width:100%;padding:11px 14px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.15);border-radius:10px;color:white;font-size:14px;margin-bottom:14px;box-sizing:border-box;">

                    <!-- Note -->
                    <label style="font-size:12px;font-weight:700;opacity:0.7;display:block;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.5px;">Note interne (optionnel)</label>
                    <input id="mp-note" type="text" placeholder="Ex : Virement du 22/06/2026"
                        style="width:100%;padding:11px 14px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.15);border-radius:10px;color:white;font-size:14px;margin-bottom:24px;box-sizing:border-box;">

                    <div style="display:flex;gap:12px;">
                        <button onclick="confirmerPaiementArtiste('${orderId}')"
                            style="flex:1;padding:14px;border:none;border-radius:12px;font-size:15px;font-weight:800;cursor:pointer;background:linear-gradient(135deg,#4caf50,#2e7d32);color:white;">
                            ✅ Confirmer le virement
                        </button>
                        <button onclick="document.getElementById('modalePaiementArtiste').remove()"
                            style="padding:14px 20px;border:1px solid rgba(255,255,255,0.2);border-radius:12px;font-size:14px;cursor:pointer;background:transparent;color:white;">
                            Annuler
                        </button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        async function confirmerPaiementArtiste(orderId) {
            const method    = document.getElementById('mp-method')?.value || 'Virement manuel';
            const reference = document.getElementById('mp-reference')?.value?.trim() || null;
            const note      = document.getElementById('mp-note')?.value?.trim() || null;
            const adminName = currentUser?.name || currentUser?.email || 'admin';

            const modal = document.getElementById('modalePaiementArtiste');
            if (modal) modal.remove();

            try {
                const resp = await fetch(ORDERS_API, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'liberer_fonds',
                        order_id: orderId,
                        payment_method: method,
                        payment_reference: reference,
                        payment_note: note,
                        paid_by: adminName,
                    })
                });
                const data = await resp.json();
                if (data.success) {
                    showToast('✅ Virement enregistré et trace conservée !');
                    chargerTresorerieAdmin();
                } else {
                    showToast('❌ ' + (data.error || data.message || 'Erreur inconnue'));
                }
            } catch(e) {
                showToast('❌ Erreur réseau');
            }
        }

        // Alias conservé pour rétrocompatibilité (anciens appels éventuels)
        async function marquerFondsLiberes(orderId) {
            // Récupérer le nom artiste et montant depuis le DOM pour la modale
            const row = document.querySelector(`[onclick*="marquerFondsLiberes(${orderId})"]`)?.closest('tr');
            const artistName  = row?.cells?.[2]?.textContent?.trim() || '—';
            const montantText = row?.cells?.[3]?.textContent?.trim()?.split(' ')[0] || '?';
            ouvrirModalePaiement(orderId, artistName, montantText);
        }








        // ==================== GALERIE BOLIA ====================
        // Vitrine choisie par l'administrateur : œuvres et créations mises en valeur, même déjà vendues.
        // Les visiteurs la parcourent comme un mur d'images (colonnes, chargement continu, visionneuse).
        (function () {
            var API = '/api_bolia.php';
            var PAGE_SIZE = 24;
            var REFRESH_MS = 5 * 60 * 1000;
            var st = {
                items: [], offset: 0, total: 0, hasMore: true, loading: false, gen: 0,
                cols: [], colCount: 0, ready: false, adminView: false, loadedAt: 0,
                observer: null, artworks: null, added: {}, dirty: false
            };

            function $(id) { return document.getElementById(id); }
            function isAdmin() { return !!(typeof currentUser !== 'undefined' && currentUser && currentUser.isAdmin); }
            function toast(msg) { if (typeof showToast === 'function') showToast(msg); }
            function thumb(url, w) { return (window.ArkylImages && url) ? ArkylImages.thumb(url, w) : url; }
            function isTrue(v) { return v === true || v === 't' || v === 1 || v === '1' || v === 'true'; }
            function pageActive() { var p = $('boliaPage'); return !!(p && p.classList.contains('active')); }
            function columnsFor(width) { return width < 600 ? 2 : width < 900 ? 3 : width < 1250 ? 4 : 5; }
            // Proportion hauteur/largeur, bornée pour qu'une image très haute ou très large reste agréable
            function ratio(w, h) { w = +w; h = +h; return (w > 0 && h > 0) ? Math.min(2.2, Math.max(0.45, h / w)) : 1.25; }
            function setStatus(html) { var s = $('boliaStatus'); if (s) s.innerHTML = html; }
            function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

            async function post(body) {
                var r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
                var d = {};
                try { d = await r.json(); } catch (e) { /* réponse vide */ }
                if (!r.ok || !d.success) {
                    var msg = d.error || d.message || ('erreur ' + r.status);
                    // Connexion non reconnue ou droits insuffisants : message compréhensible
                    if (r.status === 401) {
                        msg = 'Merci de vous reconnecter avec Google (bouton en haut de la page), puis réessayez.';
                        if (typeof window.boliaCloseAdmin === 'function') { try { window.boliaCloseAdmin(); } catch (_) {} }
                    } else if (r.status === 403) {
                        msg = 'Action réservée à l\'administrateur : reconnectez-vous avec le compte administrateur.';
                    }
                    var err = new Error(msg);
                    err.status = r.status;
                    throw err;
                }
                return d;
            }

            function imageSize(src) {
                return new Promise(function (resolve) {
                    var img = new Image(), done = false;
                    var finish = function (v) { if (!done) { done = true; resolve(v); } };
                    img.onload = function () { finish({ w: img.naturalWidth, h: img.naturalHeight }); };
                    img.onerror = function () { finish({ w: 0, h: 0 }); };
                    setTimeout(function () { finish({ w: 0, h: 0 }); }, 10000);
                    img.src = src;
                });
            }

            // ── Mur d'images ────────────────────────────────────────────
            function buildColumns() {
                var grid = $('boliaGrid');
                if (!grid) return;
                st.colCount = columnsFor(grid.clientWidth || window.innerWidth);
                grid.innerHTML = '';
                st.cols = [];
                for (var i = 0; i < st.colCount; i++) {
                    var c = document.createElement('div');
                    c.className = 'bolia-col';
                    grid.appendChild(c);
                    st.cols.push(c);
                }
                st.items.forEach(placePin);
            }

            // Une vignette du mur. opts.remove : croix « Retirer » (admin) ; opts.open : ouverture au toucher.
            function makePin(it, opts) {
                var pin = document.createElement('article');
                pin.className = 'bolia-pin';

                var box = document.createElement('div');
                box.className = 'bolia-pin-img';
                box.style.aspectRatio = '1 / ' + ratio(it.width, it.height);
                var img = document.createElement('img');
                img.loading = 'lazy';
                img.decoding = 'async';
                img.alt = it.title || 'Œuvre de la Galerie BOLIA';
                img.onload = function () {
                    img.classList.add('loaded');
                    if (!(+it.width > 0 && +it.height > 0) && img.naturalWidth) {
                        box.style.aspectRatio = '1 / ' + ratio(img.naturalWidth, img.naturalHeight);
                    }
                };
                img.onerror = function () { img.classList.add('loaded'); };
                img.src = thumb(it.image_url, 600);
                box.appendChild(img);
                pin.appendChild(box);

                if (it.title || it.artist_name) {
                    var cap = document.createElement('div');
                    cap.className = 'bolia-pin-cap';
                    if (it.title) {
                        var t = document.createElement('p');
                        t.className = 'bolia-pin-title';
                        t.textContent = it.title;
                        cap.appendChild(t);
                    }
                    if (it.artist_name) {
                        var a = document.createElement('p');
                        a.className = 'bolia-pin-artist';
                        a.textContent = it.artist_name;
                        cap.appendChild(a);
                    }
                    pin.appendChild(cap);
                }

                if (opts.remove) {
                    var rm = document.createElement('button');
                    rm.type = 'button';
                    rm.className = 'bolia-pin-remove';
                    rm.title = 'Retirer de BOLIA';
                    rm.setAttribute('aria-label', 'Retirer de BOLIA');
                    rm.textContent = '✕';
                    rm.onclick = function (e) { e.stopPropagation(); boliaRemove(it.id); };
                    pin.appendChild(rm);
                }

                pin.onclick = function () { opts.open(it, box); };
                return pin;
            }

            function placePin(it) {
                var pin = makePin(it, { remove: st.adminView, open: function (x, from) { openDetail(x, false, from); } });
                // Dans la colonne la plus courte : l'ordre reste stable quand la suite arrive
                var target = st.cols[0];
                for (var i = 1; i < st.cols.length; i++) {
                    if (st.cols[i].offsetHeight < target.offsetHeight) target = st.cols[i];
                }
                if (target) target.appendChild(pin);
            }

            function updateCount() {
                var c = $('boliaCount');
                if (c) c.textContent = st.total ? st.total + ' œuvre' + (st.total > 1 ? 's' : '') + ' en vitrine' : '';
            }

            async function loadMore() {
                if (st.loading || !st.hasMore) return;
                st.loading = true;
                var gen = st.gen;
                setStatus('<span class="bolia-spinner" aria-label="Chargement"></span>');
                try {
                    var r = await fetch(API + '?limit=' + PAGE_SIZE + '&offset=' + st.offset, { cache: 'no-store' });
                    var d = await r.json();
                    if (gen !== st.gen) return;
                    if (!d.success) throw new Error(d.error || 'erreur');
                    var list = Array.isArray(d.items) ? d.items : [];
                    list.forEach(function (it) { st.items.push(it); placePin(it); });
                    st.offset += list.length;
                    st.total = +d.total || st.items.length;
                    st.hasMore = !!d.hasMore && list.length > 0;
                    $('boliaEmpty').hidden = st.items.length > 0;
                    setStatus(!st.hasMore && st.items.length > 12 ? 'Vous avez tout vu ✨' : '');
                    updateCount();
                } catch (e) {
                    if (gen !== st.gen) return;
                    setStatus('Impossible de charger la galerie pour le moment. <button type="button" class="bolia-btn bolia-btn-primary" onclick="boliaRetry()">Réessayer</button>');
                    st.loading = false;
                    return;
                }
                st.loading = false;
                // L'écran n'est pas encore rempli : on charge la suite tout de suite
                if (st.hasMore) requestAnimationFrame(checkSentinel);
            }
            window.boliaRetry = function () { loadMore(); };

            function checkSentinel() {
                var s = $('boliaSentinel');
                if (!s || !pageActive()) return;
                if (s.getBoundingClientRect().top < window.innerHeight + 900) loadMore();
            }

            function reset() {
                st.gen++;
                st.items = []; st.offset = 0; st.total = 0; st.hasMore = true; st.loading = false;
                st.ready = true; st.adminView = isAdmin(); st.loadedAt = Date.now(); st.dirty = false;
                $('boliaEmpty').hidden = true;
                setStatus('');
                updateCount();
                buildColumns();
                if (!st.observer && 'IntersectionObserver' in window) {
                    st.observer = new IntersectionObserver(function (entries) {
                        if (entries.some(function (e) { return e.isIntersecting; }) && pageActive()) loadMore();
                    }, { rootMargin: '900px 0px' });
                    st.observer.observe($('boliaSentinel'));
                }
                loadMore();
            }

            window.renderBoliaPage = function () {
                var bar = $('boliaAdminBar');
                if (bar) bar.hidden = !isAdmin();
                if (st.ready && !st.dirty && st.adminView === isAdmin() && Date.now() - st.loadedAt < REFRESH_MS) {
                    var grid = $('boliaGrid');
                    if (columnsFor(grid.clientWidth || window.innerWidth) !== st.colCount) buildColumns();
                    return;
                }
                reset();
            };

            var resizeTimer = null;
            window.addEventListener('resize', function () {
                clearTimeout(resizeTimer);
                resizeTimer = setTimeout(function () {
                    var top = dtTop(), sc = dtScroller();
                    if (top && dtOpen() && columnsFor((sc && sc.clientWidth - 24) || window.innerWidth) !== top.colCount) dtColumns(top);
                    if (!pageActive() || !st.ready) return;
                    var grid = $('boliaGrid');
                    if (columnsFor(grid.clientWidth || window.innerWidth) !== st.colCount) buildColumns();
                }, 200);
            });
            if (!('IntersectionObserver' in window)) window.addEventListener('scroll', checkSentinel, { passive: true });

            // ── Vue détaillée (façon Pinterest) ─────────────────────────
            // Un toucher sur une œuvre l'ouvre en grand ; en descendant, d'autres œuvres en rapport
            // (même artiste, même catégorie, mots en commun, puis tout le reste) défilent sans fin.
            // Toucher l'une d'elles l'ouvre à son tour ; « retour » revient à la précédente, à la même hauteur.
            var DT_MAX = 12;   // œuvres gardées en mémoire dans l'enchaînement
            var dt = { stack: [], ticking: false };

            function dtInjectStyle() {
                if (document.getElementById('arkylBoliaDtStyle')) return;
                var s = document.createElement('style');
                s.id = 'arkylBoliaDtStyle';
                s.textContent = [
                    '.bolia-detail{position:fixed;inset:0;z-index:10050;background:#fbf7f1;color:#2f1d10;font-family:"Inter","Helvetica Neue",Arial,sans-serif;opacity:0;transition:opacity .32s ease;--bolia-ink:#2f1d10;--bolia-muted:#8a6a52;--bolia-accent:#b4552f}',
                    '.bolia-detail.is-closing{pointer-events:none}',
                    '.bolia-detail.is-open{opacity:1}',
                    '.bolia-detail[hidden]{display:none}',
                    '.bolia-dt-scroll{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;box-sizing:border-box;padding:calc(env(safe-area-inset-top,0px) + 68px) 12px calc(env(safe-area-inset-bottom,0px) + 48px)}',
                    '.bolia-dt-btn{position:absolute;z-index:3;top:calc(env(safe-area-inset-top,0px) + 12px);width:44px;height:44px;border-radius:50%;border:none;background:rgba(255,255,255,.95);color:#2f1d10;box-shadow:0 2px 14px rgba(60,30,10,.2);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;transition:transform .15s ease}',
                    '.bolia-dt-btn:active{transform:scale(.92)}',
                    '.bolia-dt-btn svg{width:22px;height:22px}',
                    '.bolia-dt-back{left:12px}',
                    '.bolia-dt-close{right:12px}',
                    '.bolia-dt-btn[hidden]{display:none}',
                    '.bolia-dt-page{max-width:1500px;margin:0 auto;animation:boliaDtIn .35s ease both}',
                    '.bolia-dt-page[hidden]{display:none}',
                    '@keyframes boliaDtIn{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}',
                    '.bolia-dt-card{max-width:1040px;margin:0 auto;background:#fff;border-radius:28px;box-shadow:0 10px 40px rgba(60,30,10,.10);overflow:hidden}',
                    '.bolia-dt-media{background:#f1e8dc;display:flex;align-items:center;justify-content:center}',
                    '.bolia-dt-img{display:block;width:auto;height:auto;max-width:100%;max-height:78vh}',
                    '.bolia-dt-media.is-broken{min-height:260px}',
                    '.bolia-dt-media.is-broken .bolia-dt-img{display:none}',
                    '.bolia-dt-media.is-broken::after{content:"🖼️";font-size:52px;opacity:.45}',
                    '.bolia-dt-info{padding:20px 20px 24px}',
                    '.bolia-dt-title{margin:0 0 6px;font-family:"Cormorant Garamond",Georgia,serif;font-weight:600;font-size:30px;line-height:1.15;color:#2f1d10;text-shadow:none;letter-spacing:0}',
                    '.bolia-dt-artist{margin:0 0 12px;color:#b4552f;font-size:15px;font-weight:500}',
                    '.bolia-dt-desc{margin:0 0 16px;font-size:14.5px;line-height:1.65;color:#5a4232;white-space:pre-line}',
                    '.bolia-dt-actions{display:flex;gap:10px;flex-wrap:wrap}',
                    '.bolia-dt-actions:empty{display:none}',
                    '.bolia-dt-actions [hidden]{display:none}',
                    '.bolia-btn-outline-danger{background:transparent;color:#9c2f14;border-color:rgba(156,47,20,.35)}',
                    '.bolia-dt-more{margin:34px 4px 16px;text-align:center;font-family:"Cormorant Garamond",Georgia,serif;font-size:25px;font-weight:600;color:#2f1d10;text-shadow:none;letter-spacing:0}',
                    '.bolia-dt-alone .bolia-dt-more{display:none}',
                    /* Ouverture « chic » : la photo s'envole de sa place jusqu'à sa position en grand, puis le reste apparaît */
                    '.bolia-fly{position:fixed;z-index:10065;margin:0;max-width:none;max-height:none;object-fit:cover;pointer-events:none;background:#efe5d8;will-change:left,top,width,height}',
                    '.bolia-dt-page.dt-fly{animation:none}',
                    '.bolia-dt-page.dt-return{animation:boliaDtFade .3s ease both}',
                    '@keyframes boliaDtFade{from{opacity:0}to{opacity:1}}',
                    '.bolia-dt-card{transition:background-color .45s ease,box-shadow .6s ease}',
                    '.bolia-dt-media{transition:background-color .45s ease}',
                    '.bolia-dt-info,.bolia-dt-more,.bolia-dt-grid{transition:opacity .55s ease,transform .65s cubic-bezier(.2,.85,.25,1)}',
                    '.bolia-dt-more{transition-delay:.08s}',
                    '.bolia-dt-grid{transition-delay:.16s}',
                    '.dt-entering .bolia-dt-card{background-color:transparent;box-shadow:none}',
                    '.dt-entering .bolia-dt-media{background-color:transparent}',
                    '.dt-entering .bolia-dt-img{visibility:hidden}',
                    '.dt-entering .bolia-dt-info,.dt-entering .bolia-dt-more,.dt-entering .bolia-dt-grid{opacity:0;transform:translateY(22px)}',
                    '@media (min-width:900px){',
                    ' .bolia-dt-scroll{padding:calc(env(safe-area-inset-top,0px) + 76px) 24px 56px}',
                    ' .bolia-dt-card{display:flex;align-items:stretch}',
                    ' .bolia-dt-media{flex:1 1 60%;min-width:0}',
                    ' .bolia-dt-img{max-height:82vh}',
                    ' .bolia-dt-info{flex:0 0 360px;box-sizing:border-box;padding:40px 36px;display:flex;flex-direction:column;justify-content:center}',
                    ' .bolia-dt-title{font-size:36px}',
                    ' .bolia-dt-btn{top:calc(env(safe-area-inset-top,0px) + 18px)}',
                    ' .bolia-dt-back{left:24px}',
                    ' .bolia-dt-close{right:24px}',
                    '}'
                ].join('\n');
                document.head.appendChild(s);
            }

            function dtScroller() { return $('boliaDtScroll'); }
            function dtTop() { return dt.stack[dt.stack.length - 1] || null; }
            function dtOpen() { var b = $('boliaLightbox'); return !!(b && !b.hidden); }

            function dtBuild(it, fromImg) {
                var e = { item: it, items: [], seen: {}, cols: [], colH: [], colCount: 0,
                          offset: 0, hasMore: true, loading: false, scroll: 0 };
                e.seen[it.id] = true;
                var sec = document.createElement('section');
                sec.className = 'bolia-dt-page';

                var card = document.createElement('article');
                card.className = 'bolia-dt-card';
                var media = document.createElement('div');
                media.className = 'bolia-dt-media';
                var img = document.createElement('img');
                img.className = 'bolia-dt-img';
                img.alt = it.title || 'Œuvre de la Galerie BOLIA';
                img.decoding = 'async';
                var iw = +it.width, ih = +it.height;
                if (!(iw > 0 && ih > 0) && fromImg && fromImg.naturalWidth) { iw = fromImg.naturalWidth; ih = fromImg.naturalHeight; }
                if (iw > 0 && ih > 0) { img.width = iw; img.height = ih; }
                img.onerror = function () { media.classList.add('is-broken'); };   // photo introuvable : cadre neutre
                // La vignette du mur (déjà chargée) s'affiche tout de suite, puis la version nette la remplace
                img.src = thumb(it.image_url, 600);
                var net = thumb(it.image_url, 1600);
                if (net !== img.src) {
                    var hi = new Image();
                    hi.onload = function () { media.classList.remove('is-broken'); img.src = net; };
                    hi.src = net;
                }
                media.appendChild(img);
                card.appendChild(media);

                var info = document.createElement('div');
                info.className = 'bolia-dt-info';
                var h = document.createElement('h2');
                h.className = 'bolia-dt-title';
                h.textContent = it.title || 'Sans titre';
                info.appendChild(h);
                if (it.artist_name) {
                    var ar = document.createElement('p');
                    ar.className = 'bolia-dt-artist';
                    ar.textContent = 'par ' + it.artist_name;
                    info.appendChild(ar);
                }
                if (it.description) {
                    var de = document.createElement('p');
                    de.className = 'bolia-dt-desc';
                    de.textContent = it.description;
                    info.appendChild(de);
                }
                var actions = document.createElement('div');
                actions.className = 'bolia-dt-actions';
                if (it.artwork_id && isTrue(it.disponible)) {
                    var voir = document.createElement('button');
                    voir.type = 'button';
                    voir.className = 'bolia-btn bolia-btn-primary bolia-dt-voir';
                    voir.textContent = 'Voir l\'œuvre en galerie';
                    voir.onclick = function () {
                        window.boliaCloseLightbox(true);
                        if (typeof viewProductDetailFromAPI === 'function') viewProductDetailFromAPI(it.artwork_id);
                    };
                    actions.appendChild(voir);
                }
                if (isAdmin()) {
                    var rm = document.createElement('button');
                    rm.type = 'button';
                    rm.className = 'bolia-btn bolia-btn-outline-danger bolia-dt-remove';
                    rm.textContent = 'Retirer de BOLIA';
                    rm.onclick = function () { boliaRemove(it.id); };
                    actions.appendChild(rm);
                }
                info.appendChild(actions);
                card.appendChild(info);
                sec.appendChild(card);

                var more = document.createElement('h3');
                more.className = 'bolia-dt-more';
                more.textContent = 'Plus d\'œuvres à découvrir';
                e.grid = document.createElement('div');
                e.grid.className = 'bolia-grid bolia-dt-grid';
                e.status = document.createElement('div');
                e.status.className = 'bolia-status';
                e.sentinel = document.createElement('div');
                e.sentinel.style.height = '1px';
                sec.appendChild(more);
                sec.appendChild(e.grid);
                sec.appendChild(e.status);
                sec.appendChild(e.sentinel);
                e.el = sec;
                return e;
            }

            // Colonnes de la suite : hauteur estimée d'après la forme des images (fonctionne même page masquée)
            function dtColumns(e) {
                var sc = dtScroller();
                e.colCount = columnsFor((sc && sc.clientWidth - 24) || window.innerWidth);
                e.grid.innerHTML = '';
                e.cols = []; e.colH = [];
                for (var i = 0; i < e.colCount; i++) {
                    var c = document.createElement('div');
                    c.className = 'bolia-col';
                    e.grid.appendChild(c);
                    e.cols.push(c); e.colH.push(0);
                }
                e.items.forEach(function (x) { dtPlace(e, x); });
            }
            function dtPlace(e, it) {
                var pin = makePin(it, { remove: false, open: function (x, from) { openDetail(x, true, from); } });
                var k = 0;
                for (var i = 1; i < e.colH.length; i++) if (e.colH[i] < e.colH[k]) k = i;
                if (!e.cols[k]) return;
                e.cols[k].appendChild(pin);
                e.colH[k] += ratio(it.width, it.height) + ((it.title || it.artist_name) ? 0.28 : 0.06);
            }

            async function dtLoadMore(e) {
                if (e.loading || !e.hasMore) return;
                e.loading = true;
                e.status.innerHTML = '<span class="bolia-spinner" aria-label="Chargement"></span>';
                try {
                    var r = await fetch(API + '?related=' + encodeURIComponent(e.item.id) + '&limit=' + PAGE_SIZE + '&offset=' + e.offset, { cache: 'no-store' });
                    var d = await r.json();
                    if (!d.success) throw new Error(d.error || 'erreur');
                    var list = Array.isArray(d.items) ? d.items : [];
                    e.offset += list.length;
                    e.hasMore = !!d.hasMore && list.length > 0;
                    list.forEach(function (x) {
                        if (e.seen[x.id]) return;
                        e.seen[x.id] = true;
                        e.items.push(x);
                        dtPlace(e, x);
                    });
                    e.status.textContent = (!e.hasMore && e.items.length > 12) ? 'Vous avez tout vu ✨' : '';
                    e.el.classList.toggle('bolia-dt-alone', !e.items.length && !e.hasMore);
                } catch (err) {
                    e.status.innerHTML = 'Impossible de charger la suite pour le moment. ';
                    var again = document.createElement('button');
                    again.type = 'button';
                    again.className = 'bolia-btn bolia-btn-primary';
                    again.textContent = 'Réessayer';
                    again.onclick = function () { dtLoadMore(e); };
                    e.status.appendChild(again);
                    e.loading = false;
                    return;
                }
                e.loading = false;
                // L'écran n'est pas encore rempli : on charge la suite tout de suite
                if (e.hasMore) requestAnimationFrame(function () { dtCheck(e); });
            }
            function dtCheck(e) {
                var sc = dtScroller();
                if (!e || !sc || dtTop() !== e || !dtOpen()) return;
                if (e.sentinel.getBoundingClientRect().top < sc.getBoundingClientRect().bottom + 900) dtLoadMore(e);
            }

            function dtUpdateBar() {
                var close = $('boliaDtClose');
                if (close) close.hidden = dt.stack.length < 2;
            }
            function dtClear() {
                dt.stack.forEach(function (e) { e.el.remove(); });
                dt.stack = [];
            }

            // ── Animation : la photo touchée s'envole de sa place jusqu'à sa position en grand ──
            // Au retour, elle regagne sa place dans le mur. Rien de tout cela si le téléphone
            // demande moins d'animations (réglage d'accessibilité).
            var DT_OPEN_MS = 640, DT_BACK_MS = 480;
            var DT_EASE_OPEN = 'cubic-bezier(.5, 0, .15, 1)';   // départ en douceur (la photo se soulève), arrivée posée
            var DT_EASE_BACK = 'cubic-bezier(.4, 0, .2, 1)';
            dt.flying = [];
            dt.closeTimer = null;

            function dtReduceMotion() {
                return !Element.prototype.animate ||
                    !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            }
            function dtVisible(r) {
                return !!r && r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 &&
                    r.top < window.innerHeight && r.left < window.innerWidth;
            }
            // Coins arrondis de la photo une fois en place : ceux de la carte là où elle en touche les bords
            function dtTargetRadius(img) {
                var card = img.closest('.bolia-dt-card');
                if (!card) return '0px';
                var rr = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0;
                var a = img.getBoundingClientRect(), c = card.getBoundingClientRect();
                var L = Math.abs(a.left - c.left) < 2, R = Math.abs(a.right - c.right) < 2;
                var T = Math.abs(a.top - c.top) < 2, B = Math.abs(a.bottom - c.bottom) < 2;
                return [T && L, T && R, B && R, B && L].map(function (on) { return (on ? rr : 0) + 'px'; }).join(' ');
            }
            function dtRadiusOf(el) { return getComputedStyle(el).borderTopLeftRadius || '16px'; }
            function dtClone(src, rect, radius) {
                var c = document.createElement('img');
                c.className = 'bolia-fly';
                c.alt = '';
                c.setAttribute('aria-hidden', 'true');
                c.src = src;
                c.style.left = rect.left + 'px';
                c.style.top = rect.top + 'px';
                c.style.width = rect.width + 'px';
                c.style.height = rect.height + 'px';
                c.style.borderRadius = radius;
                c.style.boxShadow = '0 6px 18px rgba(40, 20, 8, .14)';
                document.body.appendChild(c);
                return c;
            }
            function dtFlyTo(c, rect, radius, ms, shadowEnd, easing) {
                return new Promise(function (resolve) {
                    var done = false;
                    var fin = function () { if (!done) { done = true; resolve(); } };
                    try {
                        var an = c.animate([
                            { left: c.style.left, top: c.style.top, width: c.style.width, height: c.style.height,
                              borderRadius: c.style.borderRadius, boxShadow: c.style.boxShadow },
                            { boxShadow: '0 30px 70px rgba(40, 20, 8, .30)', offset: 0.55 },   // la photo « se soulève »
                            { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px',
                              borderRadius: radius, boxShadow: shadowEnd }
                        ], { duration: ms, easing: easing || DT_EASE_OPEN, fill: 'forwards' });
                        an.onfinish = fin;
                        an.oncancel = fin;
                    } catch (err) { fin(); }
                    setTimeout(fin, ms + 300);
                });
            }
            function dtFadeOut(c) {
                try { c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }); } catch (err) { /* ignoré */ }
                setTimeout(function () { c.remove(); }, 240);
            }
            function dtStopFly() {
                dt.flying.forEach(function (f) {
                    f.clone.remove();
                    if (f.origin) f.origin.style.visibility = '';
                });
                dt.flying = [];
            }
            function dtImgReady(img) {
                return new Promise(function (resolve) {
                    if (img.complete) return resolve(img.naturalWidth > 0);
                    var t = setTimeout(function () { resolve(img.naturalWidth > 0); }, 400);
                    img.addEventListener('load', function () { clearTimeout(t); resolve(true); }, { once: true });
                    img.addEventListener('error', function () { clearTimeout(t); resolve(false); }, { once: true });
                });
            }

            // Ouverture : la copie part de la vignette, la page arrive en douceur, puis la vraie photo prend le relais
            async function dtEnter(e, clone, origin) {
                var f = { clone: clone, origin: origin };
                dt.flying.push(f);
                var img = e.el.querySelector('.bolia-dt-img');
                var ok = await dtImgReady(img);
                if (ok && clone.isConnected && e.el.isConnected && !e.el.hidden) {
                    var b = img.getBoundingClientRect();
                    if (b.width > 4) await dtFlyTo(clone, b, dtTargetRadius(img), DT_OPEN_MS, '0 10px 40px rgba(60, 30, 10, .10)', DT_EASE_OPEN);
                }
                e.el.classList.remove('dt-entering');
                if (origin) origin.style.visibility = '';
                dt.flying = dt.flying.filter(function (x) { return x !== f; });
                if (!clone.isConnected) return;
                if (ok) requestAnimationFrame(function () { clone.remove(); });
                else dtFadeOut(clone);
            }

            // Retour : la photo affichée en grand regagne sa vignette (si les deux sont à l'écran)
            function dtFlyHome(img, origin) {
                if (dtReduceMotion() || !img || !img.naturalWidth || !origin || !origin.isConnected) return false;
                var a = img.getBoundingClientRect(), b = origin.getBoundingClientRect();
                if (!dtVisible(a) || !dtVisible(b)) return false;
                var c = dtClone(img.currentSrc || img.src, a, dtTargetRadius(img));
                c.style.boxShadow = '0 10px 40px rgba(60, 30, 10, .10)';
                img.style.visibility = 'hidden';
                origin.style.visibility = 'hidden';
                var f = { clone: c, origin: origin };
                dt.flying.push(f);
                dtFlyTo(c, b, dtRadiusOf(origin), DT_BACK_MS, '0 0 0 rgba(0, 0, 0, 0)', DT_EASE_BACK).then(function () {
                    if (!c.isConnected) return;
                    origin.style.visibility = '';
                    dt.flying = dt.flying.filter(function (x) { return x !== f; });
                    requestAnimationFrame(function () { c.remove(); });
                });
                return true;
            }

            /**
             * Ouvre une œuvre en grand. fromRelated : ouverte depuis la suite d'une autre œuvre (retour possible).
             * from : la vignette touchée, point de départ de l'animation.
             */
            function openDetail(it, fromRelated, from) {
                var box = $('boliaLightbox'), sc = dtScroller();
                if (!box || !sc || !it) return;
                dtInjectStyle();
                dtStopFly();
                dtFinishClose();
                if (box.hidden) document.body.style.overflow = 'hidden';   // avant la mesure (la barre de défilement disparaît)

                // Point de départ : mesuré avant que l'écran change
                var fromImg = from && from.querySelector('img');
                var clone = null;
                if (from && fromImg && fromImg.naturalWidth && !dtReduceMotion()) {
                    var r = from.getBoundingClientRect();
                    if (dtVisible(r)) {
                        clone = dtClone(fromImg.currentSrc || fromImg.src, r, dtRadiusOf(from));
                        from.style.visibility = 'hidden';   // la vignette « se soulève » du mur
                    }
                }

                var top = dtTop();
                if (!fromRelated || box.hidden) dtClear();
                else if (top) { top.scroll = sc.scrollTop; top.el.hidden = true; }

                if (box.hidden) {
                    box.hidden = false;
                    void box.offsetWidth;
                    box.classList.add('is-open');
                }
                var e = dtBuild(it, fromImg);
                e.origin = from || null;
                if (clone) e.el.classList.add('dt-fly', 'dt-entering');
                dt.stack.push(e);
                if (dt.stack.length > DT_MAX) dt.stack.shift().el.remove();
                sc.appendChild(e.el);
                dtColumns(e);
                sc.scrollTop = 0;
                dtUpdateBar();
                dtLoadMore(e);
                if (clone) dtEnter(e, clone, from);
            }

            /** Retour : l'œuvre précédente (à la même hauteur), ou fermeture s'il n'y en a pas. */
            window.boliaDetailBack = function () {
                if (dt.stack.length <= 1) { window.boliaCloseLightbox(); return; }
                dtStopFly();
                var gone = dt.stack.pop();
                var e = dtTop(), sc = dtScroller();
                // Mesures de la photo qui s'en va, avant de la retirer
                var img = gone.el.querySelector('.bolia-dt-img');
                var ghost = null;
                if (img && img.naturalWidth && !dtReduceMotion()) {
                    var a = img.getBoundingClientRect();
                    if (dtVisible(a)) ghost = { rect: a, src: img.currentSrc || img.src, radius: dtTargetRadius(img) };
                }
                gone.el.remove();
                e.el.classList.remove('dt-fly', 'dt-return');
                void e.el.offsetWidth;
                e.el.classList.add('dt-return');
                e.el.hidden = false;
                var sw = (sc && sc.clientWidth - 24) || window.innerWidth;
                if (columnsFor(sw) !== e.colCount) dtColumns(e);
                if (sc) sc.scrollTop = e.scroll || 0;
                dtUpdateBar();
                // La photo regagne sa vignette dans la suite de l'œuvre précédente
                var origin = gone.origin;
                if (ghost && origin && origin.isConnected) {
                    var b = origin.getBoundingClientRect();
                    if (dtVisible(b)) {
                        var c = dtClone(ghost.src, ghost.rect, ghost.radius);
                        c.style.boxShadow = '0 10px 40px rgba(60, 30, 10, .10)';
                        origin.style.visibility = 'hidden';
                        var f = { clone: c, origin: origin };
                        dt.flying.push(f);
                        dtFlyTo(c, b, dtRadiusOf(origin), DT_BACK_MS, '0 0 0 rgba(0, 0, 0, 0)', DT_EASE_BACK).then(function () {
                            if (!c.isConnected) return;
                            origin.style.visibility = '';
                            dt.flying = dt.flying.filter(function (x) { return x !== f; });
                            requestAnimationFrame(function () { c.remove(); });
                        });
                    }
                }
                requestAnimationFrame(function () { dtCheck(e); });
            };

            function dtFinishClose() {
                var box = $('boliaLightbox');
                if (dt.closeTimer) { clearTimeout(dt.closeTimer); dt.closeTimer = null; }
                if (!box || !box.classList.contains('is-closing')) return;
                box.hidden = true;
                box.classList.remove('is-closing');
                dtClear();
            }
            /** Ferme la vue détaillée. instant : sans animation (ex. passage à la fiche de l'œuvre). */
            window.boliaCloseLightbox = function (instant) {
                var box = $('boliaLightbox');
                if (!box || box.hidden) return;
                if (box.classList.contains('is-closing') && instant !== true) return;
                dtStopFly();
                if ($('boliaAdminModal').hidden) document.body.style.overflow = '';
                var top = dtTop();
                if (instant !== true && top && dt.stack.length === 1) dtFlyHome(top.el.querySelector('.bolia-dt-img'), top.origin);
                box.classList.add('is-closing');
                box.classList.remove('is-open');
                if (instant === true) { dtFinishClose(); return; }
                dt.closeTimer = setTimeout(dtFinishClose, 340);
            };
            // Œuvre retirée de la vitrine : elle disparaît aussi de la vue détaillée
            function dtForget(id) {
                if (!dtOpen()) return;
                var wasTop = dtTop();
                dt.stack = dt.stack.filter(function (e) {
                    if (String(e.item.id) !== String(id)) return true;
                    e.el.remove();
                    return false;
                });
                if (!dt.stack.length) { window.boliaCloseLightbox(); return; }
                dt.stack.forEach(function (e) {
                    var k = e.items.findIndex(function (x) { return String(x.id) === String(id); });
                    if (k >= 0) { e.items.splice(k, 1); e.offset = Math.max(0, e.offset - 1); dtColumns(e); }
                });
                var top = dtTop();
                if (top !== wasTop) {
                    top.el.hidden = false;
                    var sc = dtScroller();
                    if (sc) sc.scrollTop = top.scroll || 0;
                }
                dtUpdateBar();
            }

            document.addEventListener('keydown', function (e) {
                var modal = $('boliaAdminModal');
                if (modal && !modal.hidden && e.key === 'Escape') { window.boliaCloseAdmin(); return; }
                if (dtOpen() && e.key === 'Escape') window.boliaDetailBack();
            });
            function boliaInitDom() {
                var sc = dtScroller();
                if (sc) sc.addEventListener('scroll', function () {
                    if (dt.ticking) return;
                    dt.ticking = true;
                    requestAnimationFrame(function () { dt.ticking = false; dtCheck(dtTop()); });
                }, { passive: true });
                var modal = $('boliaAdminModal');
                if (modal) modal.addEventListener('click', function (e) { if (e.target === modal) window.boliaCloseAdmin(); });
            }
            if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boliaInitDom);
            else boliaInitDom();

            // ── Outils admin ────────────────────────────────────────────
            window.boliaRemove = async function (id) {
                if (!isAdmin()) return;
                if (!confirm('Retirer cette œuvre de la Galerie BOLIA ?')) return;
                try {
                    await post({ action: 'remove', id: id });
                    var i = st.items.findIndex(function (x) { return String(x.id) === String(id); });
                    if (i >= 0) {
                        var gone = st.items.splice(i, 1)[0];
                        if (gone && gone.artwork_id) delete st.added[gone.artwork_id];
                        st.offset = Math.max(0, st.offset - 1);
                        st.total = Math.max(0, st.total - 1);
                    }
                    buildColumns();
                    updateCount();
                    $('boliaEmpty').hidden = st.items.length > 0;
                    dtForget(id);
                    toast('Œuvre retirée de la Galerie BOLIA');
                } catch (e) {
                    toast('❌ ' + e.message);
                }
            };

            window.boliaOpenAdmin = function () {
                if (!isAdmin()) { toast('Réservé à l\'administrateur'); return; }
                $('boliaAdminModal').hidden = false;
                document.body.style.overflow = 'hidden';
                window.boliaAdminTab('site');
            };
            window.boliaCloseAdmin = function () {
                $('boliaAdminModal').hidden = true;
                if ($('boliaLightbox').hidden) document.body.style.overflow = '';
                if (st.dirty && pageActive()) { reset(); window.scrollTo(0, 0); }
            };
            // Fin de session : les outils d'administration disparaissent tout de suite de l'écran
            // (barre d'ajout, croix sur les images, bouton « Retirer »), sans recharger les images.
            window.boliaRefreshRights = function () {
                if (isAdmin()) return;
                var modal = $('boliaAdminModal');
                if (modal && !modal.hidden) window.boliaCloseAdmin();
                var bar = $('boliaAdminBar'); if (bar) bar.hidden = true;
                document.querySelectorAll('#boliaLightbox .bolia-dt-remove').forEach(function (b) { b.remove(); });
                document.querySelectorAll('#boliaGrid .bolia-pin-remove').forEach(function (b) { b.remove(); });
                st.adminView = false;
            };
            window.boliaAdminTab = function (tab) {
                document.querySelectorAll('.bolia-tab').forEach(function (b) { b.classList.toggle('active', b.dataset.boliaTab === tab); });
                $('boliaTabSite').hidden = tab !== 'site';
                $('boliaTabPhoto').hidden = tab !== 'photo';
                if (tab === 'site') loadArtworks();
            };

            async function loadArtworks() {
                var box = $('boliaPickList');
                if (st.artworks) { renderPick(); return; }
                box.innerHTML = '<div class="bolia-status" style="grid-column: 1 / -1;"><span class="bolia-spinner"></span></div>';
                try {
                    var r = await fetch('/api_galerie_publique.php?admin=1&limit=200', { cache: 'no-store' });
                    var d = await r.json();
                    if (!d.success) throw new Error(d.message || 'erreur');
                    st.artworks = (d.data || []).filter(function (a) { return a.status === 'publiée' || isTrue(a.is_sold); });
                    st.items.forEach(function (it) { if (it.artwork_id) st.added[it.artwork_id] = true; });
                    renderPick();
                } catch (e) {
                    box.innerHTML = '';
                    var p = document.createElement('p');
                    p.className = 'bolia-hint';
                    p.textContent = 'Impossible de charger les œuvres du site (' + e.message + ').';
                    box.appendChild(p);
                }
            }

            window.boliaFilterArtworks = function () { if (st.artworks) renderPick(); };

            function renderPick() {
                var box = $('boliaPickList');
                var q = norm($('boliaSearch').value.trim());
                var list = st.artworks.filter(function (a) {
                    return !q || norm((a.title || '') + ' ' + (a.artist_name || '')).indexOf(q) !== -1;
                }).slice(0, 120);
                box.innerHTML = '';
                if (!list.length) {
                    var p = document.createElement('p');
                    p.className = 'bolia-hint';
                    p.textContent = q ? 'Aucune œuvre ne correspond à cette recherche.' : 'Aucune œuvre publiée pour le moment.';
                    box.appendChild(p);
                    return;
                }
                list.forEach(function (a) {
                    var card = document.createElement('div');
                    card.className = 'bolia-pick';
                    var img = document.createElement('img');
                    img.loading = 'lazy';
                    img.alt = '';
                    img.src = thumb(a.image_url || (a.photos && a.photos[0]) || '', 320);
                    card.appendChild(img);
                    var body = document.createElement('div');
                    body.className = 'bolia-pick-body';
                    var t = document.createElement('p'); t.className = 'bolia-pick-title'; t.textContent = a.title || 'Sans titre';
                    var ar = document.createElement('p'); ar.className = 'bolia-pick-artist'; ar.textContent = a.artist_name || '';
                    body.appendChild(t); body.appendChild(ar);
                    if (isTrue(a.is_sold)) {
                        var sold = document.createElement('span'); sold.className = 'bolia-pick-sold'; sold.textContent = 'Vendue';
                        body.appendChild(sold);
                    }
                    var btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'bolia-btn bolia-btn-primary';
                    if (st.added[a.id]) { btn.disabled = true; btn.textContent = '✓ Dans BOLIA'; }
                    else { btn.textContent = 'Ajouter'; btn.onclick = function () { addArtwork(a, btn); }; }
                    body.appendChild(btn);
                    card.appendChild(body);
                    box.appendChild(card);
                });
            }

            async function addArtwork(a, btn) {
                btn.disabled = true;
                btn.textContent = 'Ajout…';
                try {
                    var src = a.image_url || (a.photos && a.photos[0]);
                    if (!src) throw new Error('cette œuvre n\'a pas de photo.');
                    // Anciennes photos enregistrées en base64 : envoyées une fois sur Cloudinary pour un mur léger
                    var url = window.ArkylImages ? await ArkylImages.publishOne(src, 'artwork', 'arkyl/bolia') : src;
                    var dim = await imageSize(url);
                    await post({
                        action: 'add', artwork_id: a.id, image_url: url, title: a.title || '',
                        artist_name: a.artist_name || '', description: a.description || '', width: dim.w, height: dim.h
                    });
                    st.added[a.id] = true;
                    st.dirty = true;
                    btn.textContent = '✓ Dans BOLIA';
                    toast('✨ « ' + (a.title || 'Œuvre') + ' » est maintenant dans la Galerie BOLIA');
                } catch (e) {
                    if (e.status === 409) { st.added[a.id] = true; btn.textContent = '✓ Dans BOLIA'; toast('Cette œuvre est déjà dans la Galerie BOLIA'); return; }
                    btn.disabled = false;
                    btn.textContent = 'Ajouter';
                    toast('❌ ' + e.message);
                }
            }

            window.boliaPreviewFile = function (input) {
                var f = input.files && input.files[0];
                var prev = $('boliaFilePreview');
                if (prev.dataset.url) { URL.revokeObjectURL(prev.dataset.url); delete prev.dataset.url; }
                if (!f) { prev.hidden = true; return; }
                var u = URL.createObjectURL(f);
                prev.dataset.url = u;
                prev.src = u;
                prev.hidden = false;
                $('boliaFileLabel').textContent = f.name + ' — touchez pour changer';
            };

            window.boliaAddPhoto = async function () {
                if (!isAdmin()) return;
                var input = $('boliaFile');
                var f = input.files && input.files[0];
                if (!f) { toast('Choisissez d\'abord une photo'); return; }
                var btn = $('boliaPhotoSubmit');
                btn.disabled = true;
                btn.textContent = 'Préparation de la photo…';
                try {
                    var blob = await ArkylImages.compress(f, 'artwork');
                    var local = URL.createObjectURL(blob);
                    var dim = await imageSize(local);
                    URL.revokeObjectURL(local);
                    btn.textContent = 'Envoi…';
                    var url = (await ArkylImages.publishDataUrl(await ArkylImages.blobToDataURL(blob), 'artwork', 'arkyl/bolia')).url;
                    await post({
                        action: 'add', image_url: url,
                        title: $('boliaPhotoTitle').value.trim(), artist_name: $('boliaPhotoArtist').value.trim(),
                        description: $('boliaPhotoDesc').value.trim(), width: dim.w, height: dim.h
                    });
                    input.value = '';
                    window.boliaPreviewFile(input);
                    $('boliaFileLabel').textContent = 'Choisir une photo (jusqu\'à 60 Mo, elle sera allégée sans perdre en qualité)';
                    $('boliaPhotoTitle').value = $('boliaPhotoArtist').value = $('boliaPhotoDesc').value = '';
                    st.dirty = true;
                    toast('✨ Photo publiée dans la Galerie BOLIA');
                    window.boliaCloseAdmin();
                } catch (e) {
                    toast('❌ ' + (e.message || 'envoi impossible'));
                } finally {
                    btn.disabled = false;
                    btn.textContent = 'Publier dans BOLIA';
                }
            };
        })();

        // ======================== MESSAGES DE L'ÉQUIPE ARKYL (cloche 🔔) ========================
        // Seul l'administrateur écrit ces messages (api_messages.php). Dans la cloche, chaque groupe dit d'où il vient :
        //   📣 Équipe ARKYL (messages de l'administrateur) · 👤 Votre compte (avis automatiques : commandes, artistes suivis)
        //   · 📱 Sur cet appareil (vos actions : favoris, panier…).
        window.ArkylMessages = (function () {
            var API = '/api_messages.php';
            var READ_KEY = 'arkyl_msg_read';   // messages lus sur cet appareil (indispensable aux visiteurs non connectés)
            var LINKS = {
                galerie: 'Voir la galerie', bolia: 'Voir la Galerie BOLIA',
                commandes: 'Voir mes commandes', artistes: 'Voir mes artistes'
            };
            var st = { messages: [], account: [], who: null, loadedOnce: false };
            var lastFetch = 0, inflight = null;

            function $(id) { return document.getElementById(id); }
            function who() {
                try { return (typeof currentUser !== 'undefined' && currentUser) ? String(currentUser.id || currentUser.googleId || currentUser.email || 'compte') : ''; }
                catch (e) { return ''; }
            }
            function localRead() { try { var a = JSON.parse(localStorage.getItem(READ_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
            function rememberRead(ids) {
                try {
                    var a = localRead();
                    ids.forEach(function (id) { if (a.indexOf(id) === -1) a.push(id); });
                    localStorage.setItem(READ_KEY, JSON.stringify(a.slice(-300)));
                } catch (e) { /* stockage indisponible */ }
            }
            function parseDate(s) {
                if (!s) return null;
                // « 2026-12-07 14:05:10.123456+00 » (PostgreSQL) → format ISO compris par Safari
                var iso = String(s).trim().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00');
                var d = new Date(iso);
                return isNaN(d.getTime()) ? null : d;
            }
            function timeAgo(s) {
                var d = parseDate(s);
                if (!d) return '';
                var min = Math.floor((Date.now() - d.getTime()) / 60000);
                if (min < 1) return 'À l\'instant';
                if (min < 60) return 'Il y a ' + min + ' min';
                var h = Math.floor(min / 60);
                if (h < 24) return 'Il y a ' + h + ' h';
                var j = Math.floor(h / 24);
                if (j === 1) return 'Hier';
                if (j < 7) return 'Il y a ' + j + ' jours';
                return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
            }
            function fullDate(s) {
                var d = parseDate(s);
                if (!d) return '';
                return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
                    + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
            }

            function unreadCount() {
                return st.messages.filter(function (m) { return !m.is_read; }).length
                     + st.account.filter(function (n) { return !n.is_read; }).length;
            }
            function count() { return st.messages.length + st.account.length; }

            function updateUI() {
                if (typeof updateBadges === 'function') updateBadges();
                var panel = $('notificationsPanel');
                if (panel && panel.classList.contains('show') && typeof renderNotifications === 'function') renderNotifications();
            }

            function refresh(force) {
                var id = who();
                if (id !== st.who) { st.messages = []; st.account = []; st.who = id; st.loadedOnce = false; force = true; }
                if (!force && (inflight || Date.now() - lastFetch < 3000)) return inflight || Promise.resolve();
                lastFetch = Date.now();
                var p = fetch(API + '?action=inbox&t=' + lastFetch, { cache: 'no-store' })
                    .then(function (r) { return r.json(); })
                    .then(function (d) {
                        if (!d || !d.success || who() !== id) return;
                        var known = st.messages.map(function (m) { return m.id; });
                        var read = localRead();
                        st.messages = (d.messages || []).map(function (m) {
                            m.is_read = !!m.is_read || read.indexOf(m.id) !== -1;
                            return m;
                        });
                        st.account = d.account || [];
                        // Nouveau message de l'équipe pendant que l'appli est ouverte : petit avis à l'écran
                        var fresh = st.messages.filter(function (m) { return !m.is_read && known.indexOf(m.id) === -1; });
                        if (st.loadedOnce && fresh.length && typeof showToast === 'function') showToast('📣 Message d\'ARKYL : ' + fresh[0].title);
                        st.loadedOnce = true;
                        updateUI();
                    })
                    .catch(function () { /* hors connexion : on garde ce qu'on a */ })
                    .then(function () { if (inflight === p) inflight = null; });
                inflight = p;
                return p;
            }

            function item(kind, n, title, text, date, cls) {
                return '<div class="notif-item notif-item-' + cls + (n.is_read ? '' : ' unread') + '" role="button" tabindex="0"'
                    + ' onclick="ArkylMessages.open(\'' + kind + '\',' + Number(n.id) + ')">'
                    + '<div class="notif-title">' + escapeHtml(title || '') + '</div>'
                    + '<div class="notif-text" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(text || '') + '</div>'
                    + '<div class="notif-time">' + escapeHtml(timeAgo(date)) + '</div></div>';
            }
            function source(chipCls, chip, hint) {
                return '<div class="notif-source"><span class="notif-source-chip ' + chipCls + '">' + chip + '</span>'
                    + '<span class="notif-source-hint">' + hint + '</span></div>';
            }
            function renderBellSections() {
                var html = '';
                if (st.messages.length) {
                    html += source('notif-source-team', '📣 Équipe ARKYL', 'Messages de l\'administrateur');
                    html += st.messages.map(function (m) { return item('m', m, m.title, m.body, m.created_at, 'team'); }).join('');
                }
                if (st.account.length) {
                    html += source('notif-source-account', '👤 Votre compte', 'Avis automatiques : commandes, artistes suivis');
                    html += st.account.map(function (n) { return item('a', n, n.title, n.message, n.created_at, 'account'); }).join('');
                }
                return html;
            }

            function post(body) {
                if (!who()) return Promise.resolve();
                return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
                    .catch(function () { /* réessayé au prochain chargement */ });
            }
            function markRead(kind, id) {
                var list = kind === 'm' ? st.messages : st.account;
                var n = list.find(function (x) { return x.id === id; });
                if (!n || n.is_read) return;
                n.is_read = true;
                if (kind === 'm') rememberRead([id]);
                post(kind === 'm' ? { action: 'mark_read', message_ids: [id] } : { action: 'mark_read', account_ids: [id] });
                updateUI();
            }
            function markAllRead() {
                var unread = unreadCount();
                st.messages.forEach(function (m) { m.is_read = true; });
                st.account.forEach(function (n) { n.is_read = true; });
                rememberRead(st.messages.map(function (m) { return m.id; }));
                if (unread) post({ action: 'mark_read', all: true });
                updateUI();
            }

            function goTo(link) {
                closeDetail();
                if (link === 'bolia') return navigateTo('bolia');
                if (link === 'artistes') return navigateTo('myArtists');
                if (link === 'commandes') {
                    if (!currentUser) return showToast('🔐 Connectez-vous pour voir vos commandes.');
                    if (currentUser.isAdmin) return navigateTo('adminOrders');
                    if (currentUser.isArtist && typeof goToArtistSpace === 'function') {
                        return Promise.resolve(goToArtistSpace()).then(function () { setTimeout(function () { showArtistSection('sales'); }, 500); });
                    }
                    return navigateTo('orders');
                }
                navigateTo('home');
            }

            function closeDetail() { var el = $('arkylMessageDetail'); if (el) el.remove(); }

            function showDetail(kind, n) {
                closeDetail();
                var team = kind === 'm';
                var link = team ? (LINKS[n.link] ? n.link : '')
                    : (n.order_number ? 'commandes' : (/^new_(artwork|post)$/.test(n.type || '') ? 'artistes' : ''));
                var el = document.createElement('div');
                el.id = 'arkylMessageDetail';
                el.className = 'arkyl-install-guide arkyl-msg-detail';
                el.setAttribute('role', 'dialog');
                el.setAttribute('aria-modal', 'true');
                el.innerHTML = '<div class="arkyl-install-card">'
                    + '<div class="arkyl-msg-from ' + (team ? 'arkyl-msg-from-team' : 'arkyl-msg-from-account') + '">'
                    + (team ? '📣 Message de l\'équipe ARKYL' : '👤 Avis automatique de votre compte') + '</div>'
                    + '<h2>' + escapeHtml(n.title || '') + '</h2>'
                    + '<div class="arkyl-msg-date">' + escapeHtml((team ? 'Envoyé le ' : 'Le ') + fullDate(n.created_at)) + '</div>'
                    + '<div class="arkyl-msg-body">' + escapeHtml((team ? n.body : n.message) || '') + '</div>'
                    + '<div class="arkyl-install-actions">'
                    + '<button type="button" data-close class="arkyl-install-secondary">Fermer</button>'
                    + (link ? '<button type="button" data-go class="arkyl-install-primary">' + escapeHtml(LINKS[link]) + '</button>' : '')
                    + '</div></div>';
                el.addEventListener('click', function (e) { if (e.target === el) closeDetail(); });
                el.querySelector('[data-close]').onclick = closeDetail;
                var go = el.querySelector('[data-go]');
                if (go) go.onclick = function () { goTo(link); };
                document.body.appendChild(el);
                setTimeout(function () { var b = el.querySelector('[data-close]'); if (b) b.focus(); }, 50);
            }

            function open(kind, id) {
                var list = kind === 'm' ? st.messages : st.account;
                var n = list.find(function (x) { return x.id === id; });
                if (!n) return;
                var panel = $('notificationsPanel');
                if (panel) panel.classList.remove('show');
                showDetail(kind, n);
                markRead(kind, id);
            }

            /** Lien d'une notification sur le téléphone : /?ouvrir=message&id=N */
            function openById(id) {
                return refresh(true).then(function () {
                    var n = st.messages.find(function (x) { return x.id === id; });
                    if (n) { showDetail('m', n); markRead('m', id); }
                    else if (typeof showToast === 'function') showToast('Ce message n\'est plus disponible.');
                });
            }

            document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('arkylMessageDetail')) closeDetail(); });
            document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
            window.addEventListener('online', function () { refresh(true); });
            setInterval(function () { if (document.visibilityState !== 'hidden') refresh(); }, 60000);
            if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { refresh(true); }, 800); });
            else setTimeout(function () { refresh(true); }, 800);

            return { refresh: refresh, renderBellSections: renderBellSections, unreadCount: unreadCount, count: count,
                     open: open, openById: openById, markAllRead: markAllRead, closeDetail: closeDetail };
        })();

        // ======================== ADMIN : ENVOYER UN MESSAGE ========================
        // À tout le monde, aux clients, aux artistes, ou à des personnes choisies (avec recherche).
        window.ArkylAdminMessages = (function () {
            var API = '/api_messages.php';
            var AUD = {
                all:      { icon: '🌍', label: 'Tout le monde', to: 'tout le monde' },
                clients:  { icon: '🛍️', label: 'Clients', to: 'tous les clients' },
                artists:  { icon: '🎨', label: 'Artistes', to: 'tous les artistes' },
                selected: { icon: '👥', label: 'Choisir des personnes', to: '' }
            };
            var LINKS = [['', 'Aucun bouton'], ['galerie', 'Voir la galerie'], ['bolia', 'Voir la Galerie BOLIA'],
                         ['commandes', 'Voir mes commandes'], ['artistes', 'Voir mes artistes']];
            var ROLE = { client: 'Client', artist: 'Artiste', admin: 'Admin' };
            var st = { audience: 'all', selected: {}, people: [], counts: null, devices: null, built: false, searchTimer: null, sending: false };

            function $(id) { return document.getElementById(id); }
            function toast(m) { if (typeof showToast === 'function') showToast(m); }
            function get(params) {
                return fetch(API + '?' + new URLSearchParams(params).toString(), { cache: 'no-store' })
                    .then(function (r) { return r.json(); })
                    .catch(function () { return { success: false, error: 'Pas de connexion au serveur.' }; });
            }
            function post(body) {
                return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
                    .then(function (r) { return r.json(); })
                    .catch(function () { return { success: false, error: 'Pas de connexion au serveur.' }; });
            }
            function plural(n, one, many) { return n + ' ' + (n > 1 ? many : one); }
            function selectedList() { return Object.keys(st.selected).map(function (k) { return st.selected[k]; }); }

            function build(root) {
                var aud = Object.keys(AUD).map(function (k) {
                    return '<label class="amsg-aud-opt"><input type="radio" name="amsgAud" value="' + k + '"' + (k === st.audience ? ' checked' : '') + '>'
                        + '<span class="amsg-aud-t">' + AUD[k].icon + ' ' + AUD[k].label + '</span>'
                        + '<span class="amsg-aud-d" data-aud-info="' + k + '"></span></label>';
                }).join('');
                root.innerHTML = ''
                    + '<section class="amsg-card">'
                    + '  <h2 class="amsg-h">Nouveau message</h2>'
                    + '  <div class="amsg-label">1. À qui ?</div>'
                    + '  <div class="amsg-aud" role="radiogroup" aria-label="Destinataires">' + aud + '</div>'
                    + '  <div class="amsg-picker" id="amsgPicker" hidden>'
                    + '    <input type="search" id="amsgSearch" class="amsg-input" placeholder="Rechercher un nom ou un e-mail…" autocomplete="off">'
                    + '    <div class="amsg-chips" id="amsgChips"></div>'
                    + '    <div class="amsg-people" id="amsgPeople"><p class="amsg-muted">Chargement…</p></div>'
                    + '  </div>'
                    + '  <label class="amsg-label" for="amsgTitle">2. Titre</label>'
                    + '  <input id="amsgTitle" class="amsg-input" maxlength="120" placeholder="Ex. : Vernissage samedi à Abidjan">'
                    + '  <label class="amsg-label" for="amsgBody">3. Message</label>'
                    + '  <textarea id="amsgBody" class="amsg-input" maxlength="2000" rows="5" placeholder="Écrivez votre message…"></textarea>'
                    + '  <div class="amsg-count"><span id="amsgBodyCount">0</span> / 2000</div>'
                    + '  <label class="amsg-label" for="amsgLink">4. Bouton sous le message (facultatif)</label>'
                    + '  <select id="amsgLink" class="amsg-input">' + LINKS.map(function (l) { return '<option value="' + l[0] + '">' + l[1] + '</option>'; }).join('') + '</select>'
                    + '  <label class="amsg-check"><input type="checkbox" id="amsgPush" checked> <span>Envoyer aussi une notification sur les téléphones <span id="amsgDevices" class="amsg-muted"></span></span></label>'
                    + '  <div class="amsg-label">Aperçu dans la cloche 🔔</div>'
                    + '  <div class="amsg-preview" id="amsgPreview"></div>'
                    + '  <button type="button" class="amsg-send" id="amsgSend">Envoyer le message</button>'
                    + '</section>'
                    + '<section class="amsg-card">'
                    + '  <h2 class="amsg-h">Messages envoyés</h2>'
                    + '  <p class="amsg-muted" style="margin-top:-6px">Un message reste 60 jours dans la cloche. « Retirer » l\'enlève de toutes les cloches.</p>'
                    + '  <div id="amsgHistory"><p class="amsg-muted">Chargement…</p></div>'
                    + '</section>';

                root.querySelectorAll('input[name="amsgAud"]').forEach(function (r) {
                    r.addEventListener('change', function () { st.audience = r.value; updateForm(); });
                });
                $('amsgSearch').addEventListener('input', function () {
                    clearTimeout(st.searchTimer);
                    st.searchTimer = setTimeout(loadPeople, 250);
                });
                ['amsgTitle', 'amsgBody', 'amsgLink', 'amsgPush'].forEach(function (id) {
                    $(id).addEventListener(id === 'amsgLink' || id === 'amsgPush' ? 'change' : 'input', updateForm);
                });
                $('amsgPeople').addEventListener('change', function (e) {
                    var cb = e.target.closest('input[data-person]');
                    if (!cb) return;
                    var p = st.people.find(function (x) { return x.id === cb.getAttribute('data-person'); });
                    if (!p) return;
                    if (cb.checked) st.selected[p.id] = p; else delete st.selected[p.id];
                    updateForm();
                });
                $('amsgChips').addEventListener('click', function (e) {
                    var b = e.target.closest('button[data-unselect]');
                    if (!b) return;
                    delete st.selected[b.getAttribute('data-unselect')];
                    renderPeople();
                    updateForm();
                });
                $('amsgSend').addEventListener('click', send);
                $('amsgHistory').addEventListener('click', function (e) {
                    var b = e.target.closest('button[data-delete]');
                    if (b) remove(parseInt(b.getAttribute('data-delete'), 10));
                });
                st.built = true;
            }

            function audienceInfo() {
                var c = st.counts, d = st.devices;
                var tel = function (n) { return d ? ' · 📱 ' + plural(n, 'téléphone', 'téléphones') : ''; };
                var info = {
                    all: 'Visiteurs et comptes' + (d ? tel(d.all) : ''),
                    clients: (c ? plural(c.clients, 'compte', 'comptes') : 'Comptes sans espace artiste') + (d ? tel(d.clients) : ''),
                    artists: (c ? plural(c.artists, 'artiste', 'artistes') : 'Artistes inscrits') + (d ? tel(d.artists) : ''),
                    selected: selectedList().length ? plural(selectedList().length, 'personne choisie', 'personnes choisies') : 'Une ou plusieurs personnes'
                };
                document.querySelectorAll('[data-aud-info]').forEach(function (el) { el.textContent = info[el.getAttribute('data-aud-info')] || ''; });
                var dev = $('amsgDevices');
                if (dev) dev.textContent = d && st.audience !== 'selected' ? '(' + plural(d[st.audience] || 0, 'téléphone', 'téléphones') + ' abonné' + ((d[st.audience] || 0) > 1 ? 's' : '') + ')' : '';
            }

            function renderPeople() {
                var box = $('amsgPeople');
                if (!box) return;
                var chips = selectedList().map(function (p) {
                    return '<span class="amsg-chip">' + escapeHtml(p.name) + '<button type="button" data-unselect="' + escapeHtml(p.id) + '" aria-label="Retirer ' + escapeHtml(p.name) + '">×</button></span>';
                }).join('');
                $('amsgChips').innerHTML = chips;
                if (!st.people.length) {
                    box.innerHTML = '<p class="amsg-muted">Personne ne correspond. Une personne apparaît ici dès qu\'elle a ouvert ARKYL connectée, publié comme artiste ou passé une commande.</p>';
                    return;
                }
                box.innerHTML = st.people.map(function (p) {
                    return '<label class="amsg-person"><input type="checkbox" data-person="' + escapeHtml(p.id) + '"' + (st.selected[p.id] ? ' checked' : '') + '>'
                        + '<span class="amsg-person-main"><span class="amsg-person-name">' + escapeHtml(p.name) + '</span>'
                        + '<span class="amsg-person-mail">' + escapeHtml(p.email || '') + '</span></span>'
                        + '<span class="amsg-role amsg-role-' + escapeHtml(p.role) + '">' + (ROLE[p.role] || '') + '</span></label>';
                }).join('');
            }

            function updateForm() {
                var picker = $('amsgPicker');
                if (picker) picker.hidden = st.audience !== 'selected';
                var title = $('amsgTitle').value.trim(), body = $('amsgBody').value.trim();
                $('amsgBodyCount').textContent = $('amsgBody').value.length;
                var link = $('amsgLink').value;
                var label = (LINKS.find(function (l) { return l[0] === link; }) || ['', ''])[1];
                $('amsgPreview').innerHTML = '<div class="amsg-preview-chip">📣 Équipe ARKYL</div>'
                    + '<div class="amsg-preview-title">' + escapeHtml(title || 'Titre du message') + '</div>'
                    + '<div class="amsg-preview-body">' + escapeHtml(body || 'Votre message apparaîtra ici.') + '</div>'
                    + (link ? '<div class="amsg-preview-btn">' + escapeHtml(label) + '</div>' : '');
                var ok = title && body && (st.audience !== 'selected' || selectedList().length);
                var btn = $('amsgSend');
                btn.disabled = !ok || st.sending;
                btn.textContent = st.sending ? 'Envoi…' : 'Envoyer à ' + recipientsText();
                audienceInfo();
                renderChipsOnly();
            }
            function renderChipsOnly() {
                var c = $('amsgChips');
                if (!c) return;
                c.innerHTML = selectedList().map(function (p) {
                    return '<span class="amsg-chip">' + escapeHtml(p.name) + '<button type="button" data-unselect="' + escapeHtml(p.id) + '" aria-label="Retirer ' + escapeHtml(p.name) + '">×</button></span>';
                }).join('');
            }
            function recipientsText() {
                if (st.audience !== 'selected') return AUD[st.audience].to;
                var l = selectedList();
                if (!l.length) return '…';
                return l.length === 1 ? l[0].name : plural(l.length, 'personne', 'personnes');
            }

            function loadPeople() {
                var q = $('amsgSearch') ? $('amsgSearch').value.trim() : '';
                return get({ action: 'people', q: q, t: Date.now() }).then(function (d) {
                    if (!d.success) { $('amsgPeople').innerHTML = '<p class="amsg-muted">' + escapeHtml(d.error || 'Liste indisponible.') + '</p>'; return; }
                    st.people = d.people || [];
                    st.counts = d.counts || null;
                    st.devices = d.devices || null;
                    renderPeople();
                    audienceInfo();
                });
            }

            function audienceLabel(m) {
                if (m.audience === 'selected') {
                    var names = m.recipients || [];
                    var shown = names.slice(0, 3).join(', ');
                    return '👥 ' + (shown || 'Personnes choisies') + (names.length > 3 ? ' +' + (names.length - 3) : '');
                }
                return (AUD[m.audience] || AUD.all).icon + ' ' + (AUD[m.audience] || AUD.all).label;
            }
            function loadHistory() {
                return get({ action: 'sent', t: Date.now() }).then(function (d) {
                    var box = $('amsgHistory');
                    if (!box) return;
                    if (!d.success) { box.innerHTML = '<p class="amsg-muted">' + escapeHtml(d.error || 'Historique indisponible.') + '</p>'; return; }
                    if (!d.messages.length) { box.innerHTML = '<p class="amsg-muted">Aucun message envoyé pour l\'instant.</p>'; return; }
                    box.innerHTML = d.messages.map(function (m) {
                        var date = new Date(String(m.created_at).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00'));
                        var when = isNaN(date.getTime()) ? '' : date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
                            + ', ' + date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
                        return '<article class="amsg-sent">'
                            + '<div class="amsg-sent-top"><span class="amsg-sent-aud">' + escapeHtml(audienceLabel(m)) + '</span><span class="amsg-sent-date">' + escapeHtml(when) + '</span></div>'
                            + '<div class="amsg-sent-title">' + escapeHtml(m.title) + '</div>'
                            + '<div class="amsg-sent-body">' + escapeHtml(m.body) + '</div>'
                            + '<div class="amsg-sent-foot"><span class="amsg-sent-stats">👁 Lu par ' + plural(m.reads, 'personne', 'personnes')
                            + ' · 📱 ' + plural(m.push_sent, 'téléphone', 'téléphones') + (m.in_bell ? '' : ' · plus affiché') + '</span>'
                            + '<button type="button" class="amsg-sent-del" data-delete="' + Number(m.id) + '">Retirer</button></div>'
                            + '</article>';
                    }).join('');
                });
            }

            function send() {
                if (st.sending) return;
                var title = $('amsgTitle').value.trim(), body = $('amsgBody').value.trim();
                if (!title || !body) return toast('✍️ Écrivez un titre et un message.');
                if (st.audience === 'selected' && !selectedList().length) return toast('👥 Choisissez au moins une personne.');
                if (!window.confirm('Envoyer « ' + title + ' » à ' + recipientsText() + ' ?')) return;
                st.sending = true;
                updateForm();
                post({
                    action: 'send', title: title, body: body, audience: st.audience, link: $('amsgLink').value, push: $('amsgPush').checked,
                    people: st.audience === 'selected' ? selectedList().map(function (p) { return { keys: p.keys, name: p.name, email: p.email }; }) : []
                }).then(function (d) {
                    st.sending = false;
                    if (!d.success) { updateForm(); return toast('❌ ' + (d.error || 'Envoi impossible.')); }
                    toast('✅ Message envoyé' + ($('amsgPush').checked ? ' — notification reçue sur ' + plural(d.push_sent || 0, 'téléphone', 'téléphones') : ''));
                    $('amsgTitle').value = '';
                    $('amsgBody').value = '';
                    $('amsgLink').value = '';
                    st.selected = {};
                    renderPeople();
                    updateForm();
                    loadHistory();
                    if (window.ArkylMessages) window.ArkylMessages.refresh(true);
                });
            }

            function remove(id) {
                if (!window.confirm('Retirer ce message de toutes les cloches ?\n(Les notifications déjà arrivées sur les téléphones ne peuvent pas être effacées.)')) return;
                post({ action: 'delete', id: id }).then(function (d) {
                    if (!d.success) return toast('❌ ' + (d.error || 'Impossible de retirer ce message.'));
                    toast('🗑️ Message retiré');
                    loadHistory();
                    if (window.ArkylMessages) window.ArkylMessages.refresh(true);
                });
            }

            function render() {
                var root = $('adminMessagesRoot');
                if (!root) return;
                if (typeof currentUser === 'undefined' || !currentUser || !currentUser.isAdmin) {
                    root.innerHTML = '<section class="amsg-card"><p>Cette page est réservée à l\'administrateur.</p></section>';
                    st.built = false;
                    return;
                }
                if (!st.built || !$('amsgSend')) build(root);
                updateForm();
                loadPeople();
                loadHistory();
            }

            return { render: render };
        })();

        // ─── Garder le serveur éveillé pendant qu'on utilise le site ─────────────────
        // Le serveur Render gratuit s'endort après 15 minutes sans appel, même si quelqu'un
        // lit une page d'arkyl.site sans rien cliquer. Tant que la page est ouverte ET visible,
        // on lui fait signe toutes les 10 minutes (api_ping.php : réponse vide, sans base de
        // données). Onglet caché ou site fermé : plus aucun signe, le serveur peut s'endormir.
        (function arkylGarderServeurEveille() {
            var DELAI = 10 * 60 * 1000;
            var dernier = 0;
            function signe() {
                if (document.visibilityState === 'hidden') return;
                dernier = Date.now();
                try {
                    fetch((window.API_BASE || '') + '/api_ping.php', { cache: 'no-store', credentials: 'omit' })
                        .catch(function () {});
                } catch (e) {}
            }
            signe();                       // à l'ouverture : réveille le serveur au plus tôt
            setInterval(function () {
                if (Date.now() - dernier >= DELAI - 1000) signe();
            }, 60 * 1000);
            document.addEventListener('visibilitychange', function () {
                if (document.visibilityState === 'visible' && Date.now() - dernier >= DELAI) signe();
            });
        })();
