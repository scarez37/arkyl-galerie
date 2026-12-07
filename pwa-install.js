// ===================================================================
// pwa-install.js — bouton « Installer l'application »
// Chargé en tout début de page (avant app.js, qui pèse 870 Ko) : à la première visite, le bouton
// apparaît en même temps que « Entrer dans la galerie », et la proposition d'installation d'Android
// (beforeinstallprompt) est captée même si elle arrive avant la fin du chargement.
// ===================================================================
// Android (Chrome, Edge, Samsung…) : fenêtre d'installation du téléphone.
// iPhone, navigateurs de Facebook/Instagram/TikTok… (pas d'installation directe) : petit guide pas à pas.
// Les boutons « Installer » sont cachés quand ARKYL est déjà ouverte comme application.
window.ArkylInstall = (function () {
    var deferredPrompt = null;   // proposition d'installation d'Android, gardée pour notre bouton
    const ua = navigator.userAgent || '';
    const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /android/i.test(ua);
    const isMobile = isIOS || isAndroid || /mobile/i.test(ua);
    const inApp = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|BytedanceWebview|musical_ly|Snapchat|Line\/|Twitter|LinkedInApp/i.test(ua);
    let installed = false;

    function isStandalone() {
        return !!((window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches
            || window.matchMedia('(display-mode: fullscreen)').matches
            || window.matchMedia('(display-mode: minimal-ui)').matches)) || navigator.standalone === true);
    }
    /** Le bouton est utile : installation directe possible, ou téléphone (on guide la personne). */
    function canOffer() { return !installed && !isStandalone() && (!!deferredPrompt || isMobile); }

    function refresh() {
        const show = canOffer();
        const b1 = document.getElementById('pwaInstallBtn');
        if (b1) b1.style.display = show ? 'flex' : 'none';
        const b2 = document.getElementById('hamburgerInstallBtn');
        if (b2) b2.style.display = show ? '' : 'none';
        const b3 = document.getElementById('introInstallBtn');
        if (b3) b3.style.display = show ? 'flex' : 'none';
    }

    function guideSteps() {
        if (inApp) return {
            title: 'Ouvrez ARKYL dans votre navigateur',
            intro: 'Vous êtes dans le navigateur intégré d\'une application (Facebook, Instagram, TikTok…) : l\'installation n\'y est pas possible.',
            steps: [
                'Touchez <b>⋯</b> ou <b>⋮</b> (en haut ou en bas de l\'écran).',
                'Choisissez <b>« Ouvrir dans le navigateur »</b> (' + (isIOS ? 'Safari' : 'Chrome') + ').',
                'Dans le navigateur, touchez à nouveau <b>« Installer l\'app »</b>.'
            ],
            copy: true
        };
        if (isIOS) return {
            title: 'Installer ARKYL sur ' + (/ipad/i.test(ua) || !/iphone|ipod/i.test(ua) ? 'iPad' : 'iPhone'),
            intro: 'Trois gestes, et ARKYL s\'ouvre comme une vraie application, en plein écran.',
            steps: [
                'Touchez le bouton <b>Partager</b> <span aria-hidden="true">⬆️</span> (en bas de l\'écran dans Safari, dans la barre d\'adresse dans Chrome).',
                'Faites défiler et choisissez <b>« Sur l\'écran d\'accueil »</b> <span aria-hidden="true">➕</span>.',
                'Touchez <b>« Ajouter »</b> : l\'icône ARKYL apparaît sur votre écran d\'accueil.'
            ],
            note: 'Pour recevoir les notifications sur iPhone ou iPad, ouvrez ARKYL depuis cette icône (iOS 16.4 ou plus récent).'
        };
        return {
            title: 'Installer ARKYL',
            intro: isAndroid ? 'Votre navigateur n\'a pas encore proposé l\'installation directe. Vous pouvez le faire depuis son menu :'
                             : 'Votre navigateur peut installer ARKYL depuis son menu :',
            steps: [
                'Ouvrez le menu du navigateur : <b>⋮</b> (Chrome) ou <b>≡</b> (Samsung Internet).',
                'Choisissez <b>« Installer l\'application »</b> ou <b>« Ajouter à l\'écran d\'accueil »</b>.',
                'Confirmez : l\'icône ARKYL apparaît sur votre écran d\'accueil.'
            ],
            note: 'Si ARKYL est déjà installée, ouvrez-la simplement depuis son icône.'
        };
    }

    function closeGuide() { const g = document.getElementById('arkylInstallGuide'); if (g) g.remove(); }

    function showGuide() {
        closeGuide();
        const g = guideSteps();
        const el = document.createElement('div');
        el.id = 'arkylInstallGuide';
        el.className = 'arkyl-install-guide';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-modal', 'true');
        el.innerHTML = '<div class="arkyl-install-card">'
            + '<img src="/icons/icon-192.png" alt="" class="arkyl-install-icon">'
            + '<h2>' + g.title + '</h2>'
            + '<p class="arkyl-install-intro">' + g.intro + '</p>'
            + '<ol>' + g.steps.map(t => '<li>' + t + '</li>').join('') + '</ol>'
            + (g.note ? '<p class="arkyl-install-note">' + g.note + '</p>' : '')
            + '<div class="arkyl-install-actions">'
            + (g.copy ? '<button type="button" data-copy class="arkyl-install-secondary">Copier le lien</button>' : '')
            + '<button type="button" data-close class="arkyl-install-primary">J\'ai compris</button>'
            + '</div></div>';
        el.addEventListener('click', e => { if (e.target === el) closeGuide(); });
        el.querySelector('[data-close]').onclick = closeGuide;
        const copy = el.querySelector('[data-copy]');
        if (copy) copy.onclick = async () => {
            try { await navigator.clipboard.writeText(location.origin + '/'); copy.textContent = '✓ Lien copié'; }
            catch (e) { copy.textContent = location.host; }
        };
        document.body.appendChild(el);
    }

    async function install() {
        if (deferredPrompt) {
            const p = deferredPrompt;
            deferredPrompt = null;
            try {
                await p.prompt();
                const choice = await p.userChoice;
                if (choice && choice.outcome === 'accepted') {
                    installed = true;
                    if (typeof showToast === 'function') showToast('✅ ARKYL s\'installe sur votre écran d\'accueil');
                }
            } catch (e) {
                showGuide();
            }
            refresh();
            return;
        }
        showGuide();
    }

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();          // on garde la proposition pour notre bouton « Installer l'app »
        deferredPrompt = e;
        refresh();
    });
    window.addEventListener('appinstalled', () => {
        installed = true;
        deferredPrompt = null;
        closeGuide();
        refresh();
        if (typeof showToast === 'function') showToast('✅ ARKYL est installée : retrouvez-la sur votre écran d\'accueil');
    });
    if (window.matchMedia) {
        const mq = window.matchMedia('(display-mode: standalone)');
        if (mq.addEventListener) mq.addEventListener('change', refresh);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh);
    else refresh();

    return { install, showGuide, closeGuide, refresh, isStandalone };
})();
window.installPWA = function () { return window.ArkylInstall.install(); };
