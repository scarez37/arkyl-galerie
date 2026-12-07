# Guide Vercel

Vercel héberge le site (fichiers statiques). Le plan gratuit suffit.

## 1. Préparer

- Le code doit être sur GitHub (dans son propre dépôt, ou dans un sous-dossier d'un dépôt existant).
- Le projet Supabase doit être prêt (voir [GUIDE_SUPABASE.md](GUIDE_SUPABASE.md)), sinon le site fonctionnera en mode démonstration.

## 2. Importer le projet

1. <https://vercel.com> → **Add New… → Project** → importez le dépôt GitHub.
2. **Framework Preset** : Vite (détecté automatiquement).
3. **Root Directory** :
   - dépôt dédié au quiz → laissez vide ;
   - dossier `quiz-servant-de-messe/` à l'intérieur du dépôt ARKYL → saisissez `quiz-servant-de-messe`.
4. **Build Command** : `npm run build` — **Output Directory** : `dist` (déjà dans `vercel.json`).

## 3. Variables d'environnement

Dans **Settings → Environment Variables** (Production, Preview) :

| Nom | Valeur |
| --- | --- |
| `VITE_SUPABASE_URL` | l'URL du projet Supabase |
| `VITE_SUPABASE_ANON_KEY` | la clé **anon / publishable** |

Ne mettez **jamais** la clé `service_role`. Ces variables sont intégrées au site au moment du *build* : après toute modification, faites **Redeploy**.

## 4. Déployer

Cliquez sur **Deploy**. Vercel vous donne une adresse du type `https://votre-quiz.vercel.app`.

Le fichier `vercel.json` fournit déjà :
- la **réécriture SPA** (rafraîchir `/classement` ne donne pas une page 404) ;
- des en-têtes de sécurité de base (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) ;
- un cache long pour les fichiers `assets/` (leurs noms changent à chaque build).

## 5. Après le déploiement

1. Dans Supabase → **Authentication → URL Configuration**, renseignez *Site URL* et les *Redirect URLs* avec l'adresse Vercel (voir le guide Supabase).
2. Ouvrez le site : pas de bandeau « démonstration ».
3. Faites le parcours : inscription → confirmation e-mail → partie Solo → résultat « officiel » → classement.
4. Ouvrez directement `https://…/classement` dans un nouvel onglet : la page doit s'afficher (réécriture SPA).
5. Testez sur smartphone.

## 6. Domaine personnalisé (facultatif)

**Settings → Domains** : ajoutez votre domaine puis suivez les indications DNS. Pensez à mettre à jour *Site URL* et les *Redirect URLs* dans Supabase.

## Dépannage

| Symptôme | Piste |
| --- | --- |
| Page blanche / 404 à l'actualisation | `vercel.json` absent du dossier déployé (mauvais *Root Directory*) |
| Le site reste en mode démonstration | Variables absentes ou non préfixées `VITE_` ; pas de *Redeploy* après leur ajout |
| Le build échoue sur `tsc` | Lancez `npm run check` en local pour voir l'erreur |
| Les e-mails renvoient vers une mauvaise adresse | *Site URL* Supabase à corriger |

> Le déploiement n'a pas été effectué depuis l'environnement de développement de ce projet : vérifiez le parcours ci-dessus sur votre propre déploiement.
