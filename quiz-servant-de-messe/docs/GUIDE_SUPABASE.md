# Guide Supabase

Supabase fournit : les **comptes** (Auth), la **base PostgreSQL** (questions, parties, scores), la **sécurité par ligne** (RLS) et le **temps réel** (salons de duel et d'équipe). Le plan gratuit suffit pour démarrer.

## 1. Créer le projet

1. Allez sur <https://supabase.com>, créez un compte puis **New project**.
2. Choisissez un nom, un mot de passe de base de données (conservez-le dans un gestionnaire de mots de passe) et la région la plus proche de vos joueurs.
3. Attendez la fin de l'initialisation.

## 2. Installer la base (une seule fois)

1. Menu **SQL Editor → New query**.
2. Ouvrez le fichier [`supabase/setup-complete.sql`](../supabase/setup-complete.sql) de ce projet, copiez **tout** son contenu, collez-le dans l'éditeur, puis **Run**.
3. Vous devez voir « Success ». Ce fichier crée : tables, règles RLS, fonctions de jeu, classements, espace admin, droits d'exécution, progression (XP, défis) **et** les 100 questions de démonstration (marquées « à valider »).

> Ne l'exécutez **qu'une fois** sur un projet vierge. Pour mettre à jour un projet déjà installé, voir la section 7.

## 3. Récupérer l'URL et la clé publique

**Project Settings → API** (ou *API Keys*) :

- **Project URL** → `VITE_SUPABASE_URL`
- clé **anon** (ou **publishable**) → `VITE_SUPABASE_ANON_KEY`

Ne copiez **jamais** la clé `service_role` / « secret » dans le projet ni dans Vercel : elle contourne toute la sécurité.

## 4. Régler l'authentification

**Authentication → Providers → Email** : laissez « Email » activé.

**Confirmation par e-mail** (*Confirm email*) :
- **Activée** (recommandé en production) : le joueur reçoit un lien, doit le cliquer, puis se connecter. L'application affiche « Vérifiez vos e-mails ».
- **Désactivée** : le joueur est connecté tout de suite (pratique pour les essais).

**Authentication → URL Configuration** :
- *Site URL* : l'adresse publique du site (ex. `https://votre-quiz.vercel.app`).
- *Redirect URLs* : ajoutez
  - `https://votre-quiz.vercel.app/connexion` (retour après confirmation d'e-mail),
  - `https://votre-quiz.vercel.app/nouveau-mot-de-passe` (réinitialisation du mot de passe),
  - et pour vos essais locaux `http://localhost:5173/connexion` et `http://localhost:5173/nouveau-mot-de-passe`.

> Le service d'e-mails intégré de Supabase est limité en volume. Pour une vraie communauté, configurez votre propre SMTP (**Authentication → SMTP Settings**).

## 5. Temps réel (Duel et Équipe)

La migration 2 ajoute automatiquement les tables des salons (`matches`, `match_players`) à la publication `supabase_realtime`. Vérifiez dans **Database → Publications → supabase_realtime** qu'elles y figurent. Si le temps réel est indisponible, l'application interroge le serveur toutes les 4 secondes : le jeu reste fonctionnel, avec un léger délai.

## 6. Créer votre compte SUPER_ADMIN

Le rôle **SUPER_ADMIN** (administrateur principal) ne peut être attribué **que par cette procédure serveur** : aucun bouton du site, aucun appel depuis le navigateur ni avec la clé « anon » ne peut le donner (ce point est vérifié par les tests `npm run db:test`).

1. Inscrivez-vous normalement sur le site avec l'adresse e-mail qui sera la vôtre (et confirmez-la si la confirmation est activée).
2. Dans **SQL Editor → New query**, exécutez en remplaçant l'adresse :
   ```sql
   select public.bootstrap_super_admin('votre-adresse@exemple.com');
   ```
   La requête échoue avec `user_not_found` si l'adresse n'a pas encore de compte. Elle écrit une ligne « Attribution du rôle SUPER_ADMIN (procédure serveur) » dans le journal.
3. Reconnectez-vous : le lien **Administration** apparaît, avec l'entrée **Journal**.

Ensuite, depuis **Administration → Utilisateurs**, vous pouvez promouvoir ou retirer des **administrateurs** (droits réduits : voir [GUIDE_SECURITE.md](GUIDE_SECURITE.md)).

Pour **retirer** le rôle SUPER_ADMIN à un compte (rare), toujours dans le SQL Editor :
```sql
update public.profiles set role = 'player' where id = (select id from auth.users where email = 'adresse@exemple.com');
```
Gardez toujours au moins un SUPER_ADMIN actif : le site refuse la suppression du dernier.

## 7. Mettre à jour un projet déjà installé

Les migrations sont **additives** : elles ne suppriment aucune donnée.

- Si vous aviez installé avant l'arrivée des **XP, séries et défis**, exécutez uniquement [`supabase/migrations/20260101000600_progression.sql`](../supabase/migrations/20260101000600_progression.sql) dans le SQL Editor. Elle crée `get_my_progress()` et `get_public_stats()` et leur accorde les droits. Sans elle, le panneau « Mon parcours » du profil affiche une erreur avec un bouton « Réessayer » (le reste du site fonctionne).
- Pour la **gouvernance** (SUPER_ADMIN, journal, suspension de comptes, limitation des abus), exécutez [`supabase/migrations/20260101000700_gouvernance.sql`](../supabase/migrations/20260101000700_gouvernance.sql) **après** la migration précédente. Un administrateur déjà créé garde son rôle `admin` (droits réduits) : attribuez-vous ensuite le rôle SUPER_ADMIN par la procédure de la section 6.
- Pour les futures migrations : exécutez-les dans l'ordre des numéros, jamais `setup-complete.sql` une seconde fois.

## 8. Vérifier que ça marche

1. Lancez le site (local ou Vercel) : plus de bandeau « démonstration ».
2. Créez un compte, jouez une partie Solo : sur la page résultat, le score est marqué **officiel** et « +N XP » s'affiche.
3. **Table Editor → games** : la partie y figure avec le score calculé par le serveur.
4. Avec deux navigateurs (ou une fenêtre privée), essayez un **Duel** : créez un salon, rejoignez-le avec le code, lancez.

## Sécurité : ce que garantit la base

- Les joueurs ne peuvent **pas lire** les bonnes réponses (ni dans la table, ni dans les réponses des fonctions de jeu).
- Les joueurs ne peuvent **pas écrire** un score : seules les fonctions `start_game` / `submit_answer` / `finish_game` le font.
- Les fonctions exécutables sont déclarées en **liste blanche** (`REVOKE … FROM public` puis `GRANT` ciblé). Toute nouvelle fonction doit suivre la même règle (voir la fin de la migration 6 ou 7 pour le modèle).
- Les e-mails, prénoms et villes ne sont visibles que du SUPER_ADMIN (voir [GUIDE_SECURITE.md](GUIDE_SECURITE.md)).

## Problèmes fréquents

| Symptôme | Piste |
| --- | --- |
| « permission denied for function … » | Une migration n'a pas été exécutée, ou les `GRANT` manquent : rejouez la migration concernée |
| Pas d'e-mail de confirmation | Quota du service d'e-mails intégré ; dossier spam ; configurez un SMTP |
| Le lien de confirmation renvoie vers `localhost` | *Site URL* mal réglée |
| Les salons ne se mettent pas à jour instantanément | Temps réel non activé : l'interrogation de secours (4 s) prend le relais |
