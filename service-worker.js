const CACHE_NAME = 'arkyl-v17';
// Logo de l'application : pour le changer sur les téléphones où ARKYL est déjà installée,
// donner un NOUVEAU NOM aux fichiers d'icône (icon-192-v3.png…) et le mettre dans manifest.json.
// Chrome relit le manifest (au plus une fois par jour, à l'ouverture de l'appli) et propose
// lui-même la nouvelle icône : pas besoin de désinstaller. Un fichier qui garde le même nom
// n'est jamais revérifié par Chrome.
// Gardé dès l'installation : l'appli s'ouvre même sans réseau (les œuvres reviennent avec la connexion)
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/style.css',
  '/app.js',
  '/api-client.js',
  '/pwa-install.js',
  '/manifest.json',
  '/favicon.ico',
  '/icons/icon-192-v2.png',
  '/icons/icon-512-v2.png',
  '/icons/icon-maskable-512-v2.png',
  '/icons/apple-touch-icon-v2.png',
  '/images/arkyl-logo.png',
  '/images/adinkra-fond.png'
];

// Fichiers JS/HTML principaux → toujours Network First (jamais en cache)
const NETWORK_FIRST = [
  '/',
  '/index.html',
  '/manifest.json',   // toujours la version en ligne : Chrome y voit tout de suite un nouveau logo
  '/app.js',
  '/style.css',       // les corrections d'affichage arrivent sans attendre un changement de CACHE_NAME
  '/api-client.js',
  '/pwa-install.js',
  '/arkyl-favoris-panier-db.js'
];

// Installation : mise en cache UNIQUEMENT des vraies ressources statiques (images, icons)
self.addEventListener('install', event => {
  console.log('[ARKYL SW] 🔧 Installation en cours...');
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('[ARKYL SW] ✅ Cache ' + CACHE_NAME + ' ouvert');
      return cache.addAll(STATIC_ASSETS).catch(err => {
        console.error('[ARKYL SW] ❌ Erreur cache addAll:', err);
        // Ne pas échouer l'installation pour quelques assets manquants
        return Promise.resolve();
      });
    })
  );
  self.skipWaiting(); // Prendre le contrôle immédiatement
  console.log('[ARKYL SW] ✅ Installation complète, skipWaiting déclenché');
});

// Activation : supprimer TOUS les anciens caches (arkyl-v1, arkyl-v2, etc.)
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames =>
      Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME)
          .map(name => {
            console.log('[ARKYL SW] Suppression cache obsolète:', name);
            return caches.delete(name);
          })
      )
    )
  );
  // Chargement de la page lancé en même temps que le réveil du service worker
  // (l'appli s'affiche plus vite, l'écran de lancement d'Android reste moins longtemps)
  if (self.registration.navigationPreload) {
    event.waitUntil(self.registration.navigationPreload.enable().catch(() => {}));
  }
  self.clients.claim();
});

// Réponse réseau d'une ouverture de page : celle déjà lancée par le navigateur si elle existe
function reseauPage(event) {
  return Promise.resolve(event.preloadResponse)
    .catch(() => undefined)
    .then(r => r || fetch(event.request));
}

// Stratégie fetch
self.addEventListener('fetch', event => {
  // Envois de formulaires, paiements… : jamais interceptés
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // 1. Appels API PHP → toujours réseau, jamais de cache
  //    (/api_… seulement : /api-client.js est un fichier de l'appli, gardé pour l'ouverture hors ligne)
  if (url.pathname.startsWith('/api_') || url.pathname.includes('.php') ||
      url.hostname.includes('onrender.com') || url.hostname.includes('countriesnow')) {
    event.respondWith(event.request.mode === 'navigate' ? reseauPage(event) : fetch(event.request));
    return;
  }

  // 2a. Ouverture d'une page (l'appli, connexion.html…) → réseau d'abord, version gardée hors ligne
  if (event.request.mode === 'navigate') {
    event.respondWith(
      reseauPage(event).then(response => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return response;
      }).catch(() =>
        caches.match(event.request, { ignoreSearch: true }).then(r => r || caches.match('/index.html')))
    );
    return;
  }

  // 2. Fichiers JS/HTML principaux → Network First (on essaie le réseau, fallback cache)
  const isNetworkFirst = NETWORK_FIRST.some(f => url.pathname === f || url.pathname.endsWith(f));
  if (isNetworkFirst) {
    event.respondWith(
      fetch(event.request).then(response => {
        if (response && response.status === 200) {
          // Mettre à jour le cache avec la version fraîche
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => {
        // Hors ligne : version gardée (sans tenir compte de ?ouvrir=… venu d'une notification)
        return caches.match(event.request, { ignoreSearch: true }).then(r =>
          r || (event.request.mode === 'navigate' ? caches.match('/index.html') : undefined));
      })
    );
    return;
  }

  // 3. Autres assets (images, CSS, icons) → Cache First
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(response => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return response;
      });
    }).catch(() => {
      if (event.request.destination === 'document') {
        return caches.match('/index.html');
      }
    })
  );
});

// Notifications push (téléphone / ordinateur) — envoyées par le serveur à chaque étape de commande
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (e) { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'ARKYL', {
    body: data.body || '',
    icon: '/icons/icon-192-v2.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    data: { url: data.url || '/' },
    vibrate: [120, 60, 120]
  }));
});

// Toucher la notification : ouvre (ou ramène au premier plan) ARKYL sur la bonne page
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of windows) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus();
        if ('navigate' in c) { try { await c.navigate(target); } catch (e) { /* page non contrôlée */ } }
        return;
      }
    }
    await clients.openWindow(target);
  })());
});
