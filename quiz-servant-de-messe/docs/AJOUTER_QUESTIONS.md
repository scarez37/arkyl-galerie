# Ajouter ou corriger des questions

Deux voies. Dans les deux cas, **rien n'est présenté comme vérifié tant qu'un responsable compétent ne l'a pas validé**.

## Voie 1 — Dans l'espace Admin (recommandée une fois en ligne)

**Administration → Questions → Nouvelle question.**

| Champ | Règle |
| --- | --- |
| Catégorie | une des 8 catégories |
| Niveau | Postulant (débutant) · Samuel (intermédiaire) · Tarcisius (avancé) · Saint Augustin (expert) |
| Type de question | choix unique, choix multiple ou vrai/faux |
| Énoncé | clair, sans piège de vocabulaire inutile |
| Propositions | choix unique : 2 à 6 propositions, **exactement une** bonne réponse ; choix multiple : 3 à 8 propositions, au moins 2 bonnes et au moins 1 mauvaise ; vrai/faux : pas de propositions, juste la réponse |
| Explication | pourquoi c'est la bonne réponse ; montrée au joueur après sa réponse |
| Référence officielle | **uniquement** une référence que vous avez vraiment consultée (ex. PGMR n° 120). Laissez vide sinon |
| « J’ai vérifié cette référence dans le texte officiel » | cochez seulement si quelqu'un a relu la source ; impossible sans référence |
| Usage local | cochez si la réponse peut dépendre d'un usage local (diocèse, pays, paroisse) : le joueur verra « Usage local : à confirmer auprès de votre curé » |
| Statut de validation | nouvelle question = **à valider** par défaut ; la *note de validation* (interne) dit qui a relu et ce qui reste à confirmer |

Un formulaire incomplet est refusé avec des messages clairs. Une question **déjà jouée ne peut pas être supprimée** (cela fausserait l'historique des joueurs) : désactivez-la.

Le réglage **« Ne proposer aux joueurs que les questions marquées « validées » »** (Admin → Réglages) permet, quand vous aurez assez de questions validées, de ne plus proposer les autres.

## Voie 2 — Dans le fichier JSON (pour ajouter beaucoup de questions d'un coup)

Fichier : [`src/content/questions.json`](../src/content/questions.json). Il contient trois clés : `version`, `categories` (les 8 catégories) et `questions`. Ajoutez vos questions dans le tableau `questions`, sur ce modèle :

```json
{
  "id": "OBJ-23",
  "category": "objets-liturgiques",
  "type": "single",
  "difficulty": "debutant",
  "statement": "Quel objet contient le vin consacré ?",
  "options": [
    { "label": "Le calice", "correct": true },
    { "label": "Le ciboire", "correct": false },
    { "label": "La patène", "correct": false }
  ],
  "explanation": "Le calice reçoit le vin, qui devient le Sang du Christ à la consécration.",
  "reference": null,
  "validation_note": "À valider par le responsable de la liturgie.",
  "local_adaptation": false
}
```

- `id` : trois lettres majuscules, un tiret, deux ou trois chiffres (`OBJ-23`) ; unique.
- `type` : `single` (une bonne réponse), `multiple` (plusieurs bonnes réponses) ou `true_false` (pas de `options` : ajoutez `"answer": true` ou `false`).
- `reference` : `null` tant que vous n'avez pas consulté la source. N'ajoutez jamais `reference_verified: true` dans le fichier (le validateur le refuse) : la vérification se fait dans l'Admin, par une personne.
- `local_adaptation` : `true` si la réponse peut dépendre d'un usage local.

Valeurs de `difficulty` : `debutant` (Postulant), `intermediaire` (Samuel), `avance` (Tarcisius), `expert` (Saint Augustin).
Slugs de `category` : `liturgie-messe`, `objets-liturgiques`, `vetements-liturgiques`, `bible-evangile`, `annee-liturgique`, `gestes-attitudes`, `role-servant`, `culture-catholique`.

Ensuite :

```bash
npm run content:check   # valide la structure : identifiants, doublons, nombre de bonnes réponses, explication d'au moins 20 caractères…
npm run content:seed    # régénère supabase/seed.sql
npm run db:bundle       # régénère supabase/setup-complete.sql
```

Pour **ajouter à une base déjà en ligne** : collez dans le SQL Editor le contenu de `supabase/seed.sql`. Il est **rejouable** : il n'écrase jamais ce qui a été modifié dans l'Admin (clé = identifiant externe de la question).

> Le mode démonstration hors ligne utilise le même fichier JSON : vos ajouts y apparaissent aussi.

## Questions de niveau Saint Augustin (situations)

Ce sont des mises en situation avec des personnes nommées. Les noms **autorisés** (voir le cahier des charges) sont :

- **Responsables** : Respo KESSE CHRIST, Respo DJAMA CHRIST, Respo OGOU VIANNEY
- **Servants** : GOH LOÏC, BASSOLE WILLIAMS, ETTIEN ANNE, KESSE HANS, OGOU SWAGGY, MASCO DADJI, YAO MIENSAH
- **Parents** : MAMAN DADJI, PAPA BASSOLE, PAPA YOBOUET
- **Prêtres** : Père FRANCK HERMAN SOKO, Père ARNAUD TRAORÉ

Bonnes pratiques : situations réalistes mais **jamais humiliantes ni accusatrices** pour la personne nommée ; la bonne réponse doit s'appuyer sur un principe (obéissance charitable, dialogue avec le responsable, rôle du prêtre…) et indiquer s'il s'agit d'une règle universelle ou d'un usage local. Voir aussi [CONFIDENTIALITE_ET_PHOTOS.md](CONFIDENTIALITE_ET_PHOTOS.md).

## Règle d'or sur les références

**N'inventez jamais** un numéro de paragraphe, un verset ou une rubrique. Une question sans référence fiable vaut mieux qu'une fausse référence : laissez `reference` à `null`, la question restera « à valider ».
