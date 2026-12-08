# Quiz Servant de messe

> **Apprends, progresse et maîtrise la liturgie !**

Plateforme web **gratuite** pour aider les servants de messe (et toute personne qui veut mieux comprendre la liturgie) à apprendre en jouant : quiz solo, duels, équipes et championnats, avec comptes, classements, niveaux, badges et défis de la semaine.

Ce projet est **indépendant** : il n'a aucun lien avec le projet ARKYL qui se trouve à la racine de ce dépôt. Le dossier `quiz-servant-de-messe/` est autonome et peut être déplacé tel quel dans son propre dépôt (voir [docs/GUIDE_INSTALLATION.md](docs/GUIDE_INSTALLATION.md)).

| Accueil (ordinateur) | Accueil (smartphone) |
| --- | --- |
| ![Accueil sur ordinateur](docs/captures/accueil-bureau.jpg) | <img src="docs/captures/accueil-mobile.jpg" alt="Accueil sur smartphone" width="260"> |

| Question | Résultat et XP |
| --- | --- |
| ![Écran de question](docs/captures/question.jpg) | ![Résultat avec XP](docs/captures/resultat.jpg) |

| Profil : niveau, série, défis | Classement |
| --- | --- |
| ![Profil](docs/captures/profil.jpg) | ![Classement](docs/captures/classement.jpg) |

*Captures prises sur le banc d'essai local (vraies migrations SQL, mais pas un vrai projet Supabase). L'accueil est en mode démonstration, d'où le bandeau.*

## Ce qui fonctionne réellement

| Fonction | État |
| --- | --- |
| 8 catégories, 4 niveaux de difficulté (**Postulant**, **Samuel**, **Tarcisius**, **Saint Augustin**) | Opérationnel |
| Quiz **Solo** | Opérationnel — *officiel* avec un compte, *sans compte (invité, non classé)* avec Supabase, *démonstration* sans Supabase |
| **Mode invité** : jouer sans compte | Partie réelle sur le serveur, jamais classée, 20 parties/heure, données supprimées après 7 jours (à activer dans Supabase, voir le guide) |
| **Consentement** à l'inscription | Case obligatoire ; version du texte et date enregistrées avec le compte |
| **Duel** (2 joueurs, mêmes questions), **Équipe** (score moyen par membre), **Championnat** (tentatives limitées) | Opérationnel avec Supabase (la base fait foi) ; sans Supabase, le site l'indique honnêtement et ne simule rien |
| Comptes, profil, historique, revue des corrections | Opérationnel avec Supabase |
| **XP**, **niveaux de joueur** (1 à 10), **série de jours**, **défis du jour et de la semaine**, **badges** | Calculés par la base à partir des parties terminées (aucun calcul fait dans le navigateur) |
| Classements général, hebdomadaire, par catégorie, par paroisse | Opérationnel avec Supabase |
| Espace **Admin** (questions, catégories, championnats, actualités, utilisateurs, résultats, réglages) | Réservé aux rôles `admin` et `super_admin`, contrôlé côté base (RLS), pas seulement dans l'interface |
| **SUPER_ADMIN** : rôles des administrateurs, e-mails, journal des actions, suspension de comptes | Attribué uniquement par une procédure serveur (voir le guide Supabase) |

**Principe de sécurité** : un score n'est *jamais* stocké uniquement dans le navigateur en prétendant qu'il est officiel. Les bonnes réponses ne quittent jamais la base avant que la réponse du joueur ne soit enregistrée ; le score (10 points par bonne réponse + bonus de rapidité réglable) est calculé par une fonction SQL. Sans Supabase, le mode *démonstration* affiche clairement « non officiel ».

## Pile technique

React 19 · Vite · TypeScript · Tailwind CSS v4 · React Router · Supabase (Auth, Postgres, RLS, Realtime) · Vercel.
Polices auto-hébergées (Cormorant Garamond, Inter) : aucun appel à un service externe pour l'affichage.

## Démarrage rapide

```bash
cd quiz-servant-de-messe
npm install
npm run dev          # http://localhost:5173 — mode démonstration (sans compte) tant que .env.local est absent
```

Pour activer les comptes, classements et modes multijoueurs : [docs/GUIDE_SUPABASE.md](docs/GUIDE_SUPABASE.md).
Pour mettre en ligne : [docs/GUIDE_VERCEL.md](docs/GUIDE_VERCEL.md).

## Documentation

| Guide | Contenu |
| --- | --- |
| [docs/GUIDE_INSTALLATION.md](docs/GUIDE_INSTALLATION.md) | Installer, lancer, tester ; déplacer le dossier dans son propre dépôt |
| [docs/GUIDE_SUPABASE.md](docs/GUIDE_SUPABASE.md) | Créer le projet, exécuter le SQL, premier SUPER_ADMIN, e-mails, connexions anonymes, nettoyage des invités, Realtime, mise à jour d'une base existante |
| [docs/GUIDE_SECURITE.md](docs/GUIDE_SECURITE.md) | Rôles (joueur, admin, SUPER_ADMIN), journal des actions, suspension, limitation des abus, mode invité, consentement, anti-triche |
| [docs/GUIDE_VERCEL.md](docs/GUIDE_VERCEL.md) | Déploiement, variables d'environnement, vérifications après mise en ligne |
| [docs/AJOUTER_QUESTIONS.md](docs/AJOUTER_QUESTIONS.md) | Ajouter ou corriger des questions (Admin ou fichier JSON) |
| [docs/SOURCES_ET_VALIDATION.md](docs/SOURCES_ET_VALIDATION.md) | Statut du contenu, documents à fournir, points à faire valider |
| [docs/PERSONNALISER_LE_DESIGN.md](docs/PERSONNALISER_LE_DESIGN.md) | Remplacer les photos et illustrations, couleurs, barème des niveaux |
| [docs/CONFIDENTIALITE_ET_PHOTOS.md](docs/CONFIDENTIALITE_ET_PHOTOS.md) | Données personnelles, photos de mineurs, noms réels dans les situations « Saint Augustin » |

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run dev` / `build` / `preview` | Développement, build de production, aperçu du build |
| `npm run check` | Contenu + types + lint + tests unitaires + tests de la base (tout d'un coup) |
| `npm run content:check` | Valide `src/content/questions.json` (structure, doublons, réponses, statut « à valider ») |
| `npm run content:seed` | Régénère `supabase/seed.sql` depuis le JSON |
| `npm run db:test` | Exécute **vraiment** les migrations SQL sur PostgreSQL (PGlite) et teste règles, droits et RLS |
| `npm run db:bundle` | Régénère `supabase/setup-complete.sql` (migrations + contenu, à coller dans Supabase) |
| `npm run bundle:check` | Anti-triche : vérifie que le site construit avec Supabase ne contient aucune question ni bonne réponse |
| `npm run e2e` | Parcours complet dans un vrai navigateur (voir ci-dessous) |

## Ce qui a été vérifié, et ce qui ne l'a pas été

Vérifié automatiquement : typage TypeScript, lint, 85 tests unitaires et composants, 111 tests SQL (règles de score, anti-triche, RLS, droits d'exécution, progression, gouvernance, mode invité, consentement), 60 vérifications E2E dans Chromium (inscription, partie officielle, mode invité, duel, équipes, championnat, administration, SUPER_ADMIN, droits, parcours smartphone 390 × 844), build de production, et absence des questions dans le site publié avec Supabase (`npm run bundle:check`).

**Non vérifié ici** (à contrôler après votre mise en ligne) :

- un **vrai projet Supabase** : e-mails de confirmation / réinitialisation, envoi réel par GoTrue, **connexions anonymes** (à activer), **planning pg_cron** du nettoyage des invités, **Realtime** (le banc d'essai ne le simule pas ; l'application bascule sur une interrogation toutes les 4 secondes) ;
- le **déploiement Vercel** ;
- l'**exactitude liturgique** des questions : tout le contenu fourni est de la *démonstration à valider* (voir [docs/SOURCES_ET_VALIDATION.md](docs/SOURCES_ET_VALIDATION.md)) ;
- un audit d'accessibilité avec un outil dédié (les bases sont posées : libellés, focus visible, contrastes, `prefers-reduced-motion`, mais cela n'a pas été audité).

Le test de bout en bout utilise un **banc d'essai local** (`supabase/tests/mock-supabase.mjs`) : il fait tourner vos vraies migrations SQL et applique vraiment les RLS, mais il **n'est pas Supabase** et ne sert jamais en production.

## Structure

```
src/
  components/   art/ (illustrations SVG) · game/ (niveau, XP, badges, défis) · home/ · layout/ · quiz/ · ui/
  pages/        pages publiques, quiz, profil, classements, admin/
  services/     moteur de partie (distant officiel / local démonstration), catalogue, social, admin, progression
  lib/          configuration, erreurs lisibles, barème des niveaux (progression.ts), badges
  content/      questions.json (100 questions de démonstration)
supabase/
  migrations/   9 migrations SQL (schéma, sécurité/RLS, jeu, social, admin, droits, progression, gouvernance, invités et consentement)
  tests/        tests de la base + banc d'essai local
  seed.sql · setup-complete.sql   (générés)
e2e/            test de bout en bout (Playwright)
docs/           guides
```
