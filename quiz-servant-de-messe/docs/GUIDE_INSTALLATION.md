# Guide d'installation

## Prérequis

- **Node.js 20.19 ou plus récent** (ou 22.12+) (`node -v`) et npm — exigence de Vite.
- Un éditeur de code (VS Code, par exemple).
- Facultatif : un compte Supabase (gratuit) pour les comptes, classements et modes multijoueurs.

## 1. Récupérer le projet

Le dossier `quiz-servant-de-messe/` est **autonome**. Il se trouve actuellement dans le dépôt ARKYL, auquel il n'est pas lié. Deux possibilités :

**A. Le garder là où il est** et travailler dans le sous-dossier. Sur Vercel, on indique alors *Root Directory = `quiz-servant-de-messe`* (voir le guide Vercel).

**B. Le déplacer dans son propre dépôt GitHub** (recommandé, car c'est un projet distinct) :

```bash
cp -r quiz-servant-de-messe /chemin/vers/quiz-servant-de-messe   # sans node_modules ni dist
cd /chemin/vers/quiz-servant-de-messe
git init && git add . && git commit -m "Quiz Servant de messe"
# créez un dépôt vide sur GitHub, puis :
git remote add origin https://github.com/VOTRE-COMPTE/quiz-servant-de-messe.git
git branch -M main && git push -u origin main
```

Le fichier `.github/workflows/ci.yml` est déjà au bon endroit pour ce cas (il vérifie le projet à chaque *push*).

## 2. Installer et lancer

```bash
cd quiz-servant-de-messe
npm install
npm run dev
```

Ouvrez <http://localhost:5173>.

**Sans configuration**, le site fonctionne en **mode démonstration** : le quiz Solo se joue avec les 100 questions embarquées, mais rien n'est enregistré officiellement (pas de compte, pas de classement). Un bandeau le dit clairement. Les modes Duel, Équipe et Championnat demandent Supabase.

## 3. Relier Supabase (comptes, scores officiels, multijoueur)

1. Suivez [GUIDE_SUPABASE.md](GUIDE_SUPABASE.md).
2. Copiez `.env.example` en `.env.local` et renseignez :
   ```
   VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=votre-cle-anon-ou-publishable
   ```
3. Relancez `npm run dev`.

> Ces deux valeurs sont **publiques par conception**. N'écrivez **jamais** la clé `service_role` / « secret » dans ce projet. Le fichier `.env.local` est ignoré par Git.

## 4. Vérifier que tout est sain

```bash
npm run check
```

Cette commande enchaîne : validation du contenu, typage TypeScript, lint, tests unitaires, tests de la base de données. Aucun compte Supabase n'est nécessaire : les tests SQL tournent sur PostgreSQL en mémoire (PGlite).

## 5. Test de bout en bout (facultatif)

Il pilote un vrai Chromium sur la vraie application, branchée sur un **banc d'essai local** qui exécute vos migrations SQL (RLS comprises). Il faut le paquet `playwright` et un navigateur :

```bash
npm install --no-save playwright     # ou : npm install -g playwright
npx playwright install chromium
npm run e2e
```

(Avec un `playwright` installé globalement : `NODE_PATH=$(npm root -g) node e2e/run.mjs`.)

Variables utiles : `E2E_SHOTS=./captures` enregistre des captures d'écran de chaque étape ; `E2E_API_PORT` / `E2E_WEB_PORT` changent les ports (54399 / 5199 par défaut). Le test démarre lui-même son serveur Vite : fermez votre `npm run dev` avant de le lancer.

**Limites** : le banc d'essai simule Auth de façon simplifiée (pas d'e-mails) et ne simule pas Realtime. Il ne remplace pas un essai sur un vrai projet Supabase.

## 6. Construire pour la production

```bash
npm run build      # produit le dossier dist/
npm run preview    # l'essayer en local
```

## Dépannage

| Symptôme | Cause probable |
| --- | --- |
| Bandeau « mode démonstration » alors que vous avez configuré Supabase | `.env.local` absent ou mal nommé ; variables non préfixées `VITE_` ; serveur non relancé |
| « Invalid API key » / erreurs 401 | Mauvaise clé : utilisez la clé **anon / publishable**, pas la clé secrète |
| Les tests E2E expirent à l'inscription | Un autre serveur Vite tourne déjà ; fermez-le |
| Les photos ne s'affichent pas | Fichiers manquants dans `public/images/` (voir PERSONNALISER_LE_DESIGN.md) |
