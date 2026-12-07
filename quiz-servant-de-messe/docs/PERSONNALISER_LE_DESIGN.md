# Personnaliser le design

Tout ce qui suit se modifie **sans toucher à la logique du jeu** (scores, règles, base de données).

## 1. Remplacer les photos

Les photos sont dans `public/images/`. Pour en changer, **gardez le même nom de fichier** (rien d'autre à modifier), ou changez le chemin dans le fichier indiqué.

| Fichier | Taille actuelle | Où il apparaît | Fichier de code |
| --- | --- | --- | --- |
| `servants-groupe.jpg` | 1538 × 1022 | Grande bannière de l'accueil (écrans larges) | `src/components/home/Hero.tsx` |
| `servants-groupe-900.jpg` | 900 × 598 | Même photo, version smartphone (`srcSet`) et fond de l'appel final | `Hero.tsx`, `src/components/home/Sections.tsx` |
| `servants-priere.jpg` | 1200 × 880 | Section « communauté » de l'accueil ; page À propos | `Sections.tsx`, `src/pages/AboutPage.tsx` |
| `servants-duo.jpg` | 1000 × 768 | Section « communauté » de l'accueil | `Sections.tsx` |

Conseils :

- Format **JPEG**, qualité 75–82 %, pas plus de **350 Ko** pour la bannière (sinon l'accueil devient lent sur téléphone). Exportez deux versions : large (~1500 px) et petite (~900 px).
- Le cadrage de la bannière se règle dans `Hero.tsx` avec les classes `object-[50%_38%]` (smartphone) et `md:object-[92%_0%]` (ordinateur) : pourcentage horizontal, puis vertical. Sur ordinateur le texte est à gauche : gardez les visages plutôt à droite. Vérifiez toujours le rendu sur **téléphone et sur grand écran**.
- **Texte alternatif** : mettez à jour l'attribut `alt` à côté de chaque `<img>` pour décrire la nouvelle photo (accessibilité).
- Les photos montrent des **mineurs** : lisez [CONFIDENTIALITE_ET_PHOTOS.md](CONFIDENTIALITE_ET_PHOTOS.md) avant toute publication.

## 2. Remplacer les illustrations des catégories

Les huit scènes sont des **dessins SVG originaux** (aucun texte, décoratifs) dans `src/components/art/CategoryArt.tsx`, une par catégorie (`slug`). Deux façons de les changer :

- **Modifier un dessin** : chaque scène est une petite fonction ; changez couleurs, formes ou ajoutez des éléments.
- **Utiliser une photo** : placez l'image dans `public/images/categories/<slug>.jpg`, puis dans `src/components/home/CategoryCard.tsx` remplacez `<CategoryArt slug={…} />` par `<img src={`/images/categories/${slug}.jpg`} alt="" className="h-full w-full object-cover" loading="lazy" />`. Les slugs : `liturgie-messe`, `objets-liturgiques`, `vetements-liturgiques`, `bible-evangile`, `annee-liturgique`, `gestes-attitudes`, `role-servant`, `culture-catholique`.

La couleur d'accent de chaque catégorie se règle dans `CATEGORY_ACCENT` (même fichier).

Pour changer le **texte** ou l'ordre des catégories : Admin → Catégories (base de données) ; pour le mode démonstration hors ligne : `src/content/questions.json`.

## 3. Couleurs

Les couleurs sont des variables dans `src/index.css` (bloc `@theme`). Changez la valeur, tout le site suit.

| Famille | Rôle | Exemple |
| --- | --- | --- |
| `night-50 … 950` | Bleu nuit : fonds sombres, textes | `--color-night-900: #0f1a38` |
| `gold-50 … 900` | Or : boutons, accents, barres de progression | `--color-gold-500: #c4953a` |
| `wine-50 … 900` | Bordeaux : touches d'accent, mise en garde | `--color-wine-600: #8f2640` |
| `ivory`, `parchment` | Fonds clairs | `--color-ivory: #fbf8f1` |

Gardez un **contraste suffisant** (texte clair sur `night-900`, texte sombre sur `ivory`). Les classes réutilisables (`.section-night`, `.glass`, `.card-lift`, `.shine`, `.ornament`, `.xp-bar`, `.reveal`) sont dans le même fichier.

## 4. Polices

Cormorant Garamond (titres) et Inter (texte) sont **auto-hébergées** via `@fontsource` (aucun appel à Google Fonts). Pour changer, installez un autre paquet `@fontsource/...`, importez-le dans `src/main.tsx` et modifiez `--font-display` / `--font-sans` dans `src/index.css`.

## 5. Barème des niveaux du joueur (XP)

Le tableau est dans `src/lib/progression.ts` (`PLAYER_LEVELS`) : numéro, titre et XP nécessaires.

| Niveau | Titre | XP |
| --- | --- | --- |
| 1 | Aspirant | 0 |
| 2 | Porteur de cierge | 100 |
| 3 | Crucifère | 250 |
| 4 | Thuriféraire | 450 |
| 5 | Acolyte fidèle | 750 |
| 6 | Servant exemplaire | 1100 |
| 7 | Maître des gestes | 1600 |
| 8 | Gardien de la liturgie | 2200 |
| 9 | Cérémoniaire | 3000 |
| 10 | Maître de cérémonie | 4000 |

Vous pouvez renommer les titres ou changer les seuils : la base ne stocke que les XP (total des points des parties terminées), **le niveau est un simple affichage** calculé à partir du tableau. Les tests (`npm test`) vérifient que le tableau reste croissant et cohérent.

Ne confondez pas : **niveaux de difficulté** des questions (Postulant, Samuel, Tarcisius, Saint Augustin), **niveaux de joueur** (XP, ci-dessus) et **badges** (5, définis dans la base : fonction `get_my_badges`, et leur affichage dans `src/lib/badges.ts`).

## 6. Défis (objectifs du jour et de la semaine)

Les 5 défis sont calculés par la fonction SQL `get_my_progress()` (`supabase/migrations/20260101000600_progression.sql`). Les modifier = écrire une nouvelle migration (ne modifiez pas une migration déjà exécutée). Ils **ne donnent pas de points** : ce sont des repères pour revenir jouer régulièrement. Leur semaine est la même que celle du classement hebdomadaire (lundi 00:00 UTC).

## 7. Textes et slogan

- Slogan et nom : `src/lib/config.ts`.
- Accueil : `src/components/home/Hero.tsx` et `src/components/home/Sections.tsx` (par exemple « Servir avec amour, respect et fidélité »).
- Page À propos : `src/pages/AboutPage.tsx`.
- Pied de page et avertissement de contenu : `src/components/layout/Footer.tsx`.

## 8. Icône et logo

L'icône de l'onglet est `public/favicon.svg`. Le logo est dessiné dans `src/components/icons/Logo.tsx` (utilisé par l'en-tête et le pied de page).

## Après chaque changement

```bash
npm run check     # types, lint, tests
npm run build     # le site se construit-il ?
```
