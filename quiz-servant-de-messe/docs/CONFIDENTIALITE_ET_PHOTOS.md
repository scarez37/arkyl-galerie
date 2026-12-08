# Confidentialité, photos et noms réels

Ce document liste des points d'attention **avant la mise en ligne publique**. Il ne constitue pas un avis juridique : adaptez-le avec votre curé, votre diocèse et la réglementation applicable (en Côte d'Ivoire : loi sur la protection des données à caractère personnel et son autorité de contrôle).

## 1. Photos de mineurs (public)

Les photos de `public/images/` montrent des servants de messe, **probablement mineurs**. Elles sont **servies publiquement** à tous les visiteurs du site.

- Obtenez l'**autorisation écrite des parents ou tuteurs** (droit à l'image) et l'accord du **curé / responsable** avant publication.
- Ne publiez pas de noms avec les photos. Le texte alternatif actuel décrit la scène sans nommer personne.
- Prévoyez un moyen de **retirer une photo** rapidement à la demande d'une famille (remplacez le fichier et redéployez).
- En cas de doute, remplacez-les par des illustrations (voir [PERSONNALISER_LE_DESIGN.md](PERSONNALISER_LE_DESIGN.md)).

## 2. Données collectées sur les joueurs

| Donnée | Visibilité |
| --- | --- |
| Pseudonyme | **Public** (classements) |
| Paroisse (facultative) | Public, mais le classement des paroisses n'affiche une paroisse que si **au moins 2 joueurs** ont consenti à y apparaître |
| Adresse e-mail, prénom, ville | **Jamais publics** ; visibles du seul **SUPER_ADMIN** (page Utilisateurs). Les administrateurs ordinaires ne voient que les pseudonymes et statistiques |
| Parties, scores, XP, série | Visibles du joueur ; scores dans les classements sous le pseudonyme |
| Consentement | Case obligatoire à l'inscription ; la **version du texte accepté et la date** sont enregistrées avec le compte |
| Invité (jeu sans compte) | Aucune donnée personnelle (pseudonyme neutre `Invite…`) ; jamais dans les classements ; **supprimé après 7 jours** (à planifier : voir GUIDE_SUPABASE, section 6 bis) |

- Le site n'utilise ni publicité ni traceur tiers ; les polices sont auto-hébergées.
- Un joueur peut **supprimer son compte** depuis son profil (fonction `delete_my_account`).
- **Joueurs mineurs** : prévoyez une information aux parents et, selon la réglementation, leur consentement. Conseillez un **pseudonyme** (pas le vrai nom) et rappelez-le à l'inscription.
- Limitez le nombre de comptes SUPER_ADMIN (ils voient les e-mails) ; les administrateurs ordinaires n'y ont pas accès.

## 3. Noms de personnes réelles dans les questions « Saint Augustin »

Les questions de niveau Saint Augustin (19) sont des mises en situation qui utilisent les noms fournis par le commanditaire (responsables, servants, parents, prêtres). Ce sont des **personnes réelles**.

- Obtenez leur **accord** (ou celui de leurs parents pour les mineurs) pour apparaître dans des mises en situation publiques.
- Aucune situation ne doit **mettre quelqu'un en faute de façon humiliante** ; relisez-les avec cet œil (voir [AJOUTER_QUESTIONS.md](AJOUTER_QUESTIONS.md)).
- Si une personne le demande : modifiez ou désactivez la question dans Admin → Questions.

## 4. Sécurité

- N'enregistrez **jamais** la clé `service_role` dans le projet ni dans Vercel.
- Activez la **confirmation par e-mail** en production et configurez un SMTP fiable.
- Gardez Supabase et les dépendances à jour (`npm audit`, mises à jour régulières).
- Sauvegardez la base (Supabase → Database → Backups, selon le plan).

## 5. Mention à publier

Ajoutez sur le site (page À propos ou pied de page) : qui édite le service, un contact, l'usage des données (pseudonyme, classements), et le droit de demander la suppression du compte. Le texte actuel de la page À propos est un point de départ à compléter.
