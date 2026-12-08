# Guide de sécurité et de gouvernance

Tout ce qui suit est **appliqué par la base de données** (fonctions SQL et politiques RLS), pas seulement par l'interface : masquer un bouton ne protège rien, c'est le serveur qui refuse.

## Rôles

| | Joueur | Admin | SUPER_ADMIN |
| --- | :---: | :---: | :---: |
| Jouer, profil, classements | ✔ | ✔ | ✔ |
| Questions, catégories, compétitions, actualités, résultats, statistiques, réglages | | ✔ | ✔ |
| Suspendre un joueur, remettre un pseudonyme à zéro | | ✔ (joueurs seulement) | ✔ (y compris les admins) |
| Voir les e-mails, prénoms et villes des joueurs | | ✘ | ✔ |
| Promouvoir / retirer un administrateur | | ✘ | ✔ |
| Consulter le journal des actions | | ✘ | ✔ |

- Le rôle **SUPER_ADMIN** s'obtient **uniquement** par `select public.bootstrap_super_admin('adresse')` dans le SQL Editor (voir [GUIDE_SUPABASE.md](GUIDE_SUPABASE.md), section 6).
- Un SUPER_ADMIN ne peut être ni rétrogradé, ni suspendu, ni renommé depuis le site. Personne ne peut modifier son propre rôle.
- Le **dernier** SUPER_ADMIN actif et le dernier administrateur actif ne peuvent pas supprimer leur compte.
- Un compte **suspendu** perd aussi ses droits d'administrateur.

## Journal des actions (SUPER_ADMIN)

**Administration → Journal.** Il enregistre, avec la date, l'auteur et le détail avant / après :

- création, modification, suppression de **questions**, de **catégories**, de **compétitions**, d'**actualités** et des **réglages** ;
- les **propositions de réponse** (corriger une bonne réponse laisse une trace) ;
- les **changements de rôle**, **suspensions / réactivations** et **remises à zéro de pseudonyme**, avec leur motif ;
- l'**attribution du rôle SUPER_ADMIN** et la suppression du compte d'un administrateur.

Garanties : le journal est **en ajout seul** (aucune modification, suppression ni vidage possible, même par le SUPER_ADMIN, depuis le site), il ne contient **aucune adresse e-mail ni mot de passe**, et il survit à la suppression du compte de l'auteur.

**Limite à connaître** : les modifications faites directement dans le **SQL Editor** de Supabase (ou avec la clé secrète) ne sont pas journalisées, sauf l'attribution du SUPER_ADMIN. Réservez le SQL Editor aux opérations de maintenance.

## Modération des joueurs

- **Suspendre** (motif obligatoire, visible du joueur) : plus de partie, de salon ni de compétition ; le joueur disparaît des classements ; ses données restent. **Réactiver** annule tout.
- **Remettre un pseudonyme à zéro** : remplacé par un pseudonyme neutre (`ServantXXXXXX`) et **verrouillé** pour que le joueur ne remette pas l'ancien ; un admin peut ensuite le **débloquer**.

## Limitation des abus

| Action | Limite (par compte) |
| --- | --- |
| Lancer des parties | 100 par heure (20 pour un invité) |
| Créer des salons (duel / équipe) | 20 par heure, 10 ouverts en même temps |

Dépassement : message « Trop d'actions en peu de temps ». Les compteurs sont en base (`rate_limits`), invisibles depuis le site. Pour modifier ces plafonds, éditez les fonctions `trg_rate_limit_games` et `trg_rate_limit_matches` dans une nouvelle migration.

**Connexions, inscriptions et e-mails** : ces limites sont celles de **Supabase Auth**, à régler dans votre tableau de bord (section *Authentication* : limites de débit, et protection par CAPTCHA si vous constatez des inscriptions automatiques). L'intitulé exact des menus évolue : vérifiez-le dans votre projet.

## Mode invité

Un visiteur peut jouer sans compte (connexion anonyme Supabase, à activer : voir [GUIDE_SUPABASE.md](GUIDE_SUPABASE.md)). C'est une vraie partie sur le serveur, avec les mêmes règles, mais :

- **aucun classement, aucune statistique publique, aucune liste d'administration** ne le compte ; il n'a ni profil, ni XP, ni badge ;
- **pas de salon ni de championnat** (la base répond « compte requis », même si l'on appelle l'API directement) ;
- **20 parties par heure** au plus ; un invité ne peut pas se « promouvoir » en compte normal ni modifier ses droits ;
- il ne laisse **aucune donnée personnelle** : pseudonyme neutre `Invite…`, pas de prénom, de paroisse ni de ville ;
- ses données sont **supprimées après 7 jours** (fonction `purge_guest_data`, à planifier).

## Consentement à l'inscription

La case « J'accepte… » est **obligatoire**. La version du texte acceptée (`CONSENT_VERSION` dans `src/lib/config.ts`) et la date sont enregistrées avec le compte. Changez cette version quand les règles du site ou la politique de confidentialité changent de façon importante. Les pages juridiques complètes (conditions, confidentialité) viendront dans la phase « Légal, mineurs et sauvegardes ».

## Anti-triche

- Les bonnes réponses ne sont **jamais** envoyées au navigateur avant que le joueur ait répondu ; les joueurs ne peuvent pas lire les tables de questions.
- Les **points, le bonus de rapidité et le chronomètre** sont calculés par le serveur ; une réponse tardive ne rapporte rien ; un joueur ne peut ni écrire un score ni toucher la partie d'un autre.
- Un compte suspendu n'apparaît plus dans les classements.
- **La banque de questions embarquée (avec ses réponses) n'est pas dans le site publié** dès que Supabase est configuré : elle ne sert qu'au mode démonstration hors ligne. La commande `npm run bundle:check` construit le site avec et sans Supabase et vérifie que les 100 questions et leurs bonnes réponses n'apparaissent que dans la version hors ligne ; elle tourne à chaque envoi de code (CI). Pour que cela s'applique, les variables `VITE_SUPABASE_*` doivent être présentes **au moment de la construction** (Vercel : *Redeploy* après les avoir ajoutées).

## Ce que ces protections ne couvrent pas

- Un joueur peut créer plusieurs comptes ; la limite par compte ne l'empêche pas.
- Aucune protection ne remplace la vigilance humaine sur les pseudonymes et les paroisses saisies.
- La sauvegarde et la restauration de la base sont décrites dans un guide dédié (à venir dans la phase « Légal, mineurs et sauvegardes »).
