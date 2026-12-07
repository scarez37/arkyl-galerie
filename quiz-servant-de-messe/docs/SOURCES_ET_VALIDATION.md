# Sources, validation et documents à fournir

## État réel du contenu

- **100 questions de démonstration** (8 catégories, 4 niveaux : 25 Postulant, 29 Samuel, 27 Tarcisius, 19 Saint Augustin).
- **Toutes** sont marquées « démonstration » **et** « à valider ». Aucune n'est présentée comme vérifiée : `reference_verified = false` partout, et le site affiche un avertissement tant que du contenu n'est pas validé (pied de page, administration).
- 38 questions portent une référence (PGMR, Catéchisme, Code de droit canonique, Bible) ; 62 n'en ont pas et portent une *note de validation* qui dit ce qu'il faut confirmer.
- 14 questions sont marquées **usage local** (le joueur voit « Usage local : à confirmer auprès de votre curé ») : `OBJ-11, OBJ-12, VET-10, VET-11, ANN-06, ANN-11, GES-10, GES-11, ROL-05, ROL-12, ROL-15, CUL-06, CUL-08, CUL-09`.

### Comment ces références ont été établies

Honnêtement :

- Les références PGMR **n° 43, 120, 274, 275, 279, 346**, la sonnerie des cloches du Jeudi saint, la dédicace de la basilique de Yamoussoukro (1990) et le consistoire de 1983 ont été **recoupés par recherche web** pendant le développement. **Aucun document officiel complet (PDF) n'a été consulté.**
- Toutes les autres références (numéros du Catéchisme, canons, passages bibliques, Sacrosanctum Concilium, Lumen gentium…) viennent de la **mémoire du rédacteur** et doivent être **relues dans le texte officiel** avant de cocher « J'ai vérifié cette référence ».
- `VET-11` (PGMR n° 339) est explicitement signalée « numéro non vérifié ».

**Règle appliquée** : on n'invente jamais une référence ; en cas de doute, la référence est laissée vide et la question reste « à valider ».

## Documents à fournir (ou à consulter) pour valider

Pour faire passer des questions de « à valider » à « validée », il faut une personne compétente (curé, responsable diocésain ou paroissial de la liturgie) et, idéalement, ces documents :

1. **Présentation générale du Missel romain (PGMR)** — traduction officielle française en vigueur (et la version utilisée en Côte d'Ivoire si elle diffère).
2. **Catéchisme de l'Église catholique (CEC)** — édition française.
3. **Lectionnaire et ordo / calendrier liturgique** — celui de la Côte d'Ivoire (CEI) ou du diocèse, pour les dates et solennités propres.
4. **Guide ou directoire du servant de messe** de votre diocèse / de la Conférence épiscopale, s'il existe (tenues, rôles, ordre de la procession, gestes).
5. **Normes locales** : usages de votre paroisse (place des servants, nombre de servants, couleurs, encens, clochettes…), pour distinguer *norme universelle* et *usage local*.
6. **Code de droit canonique** et **Sacrosanctum Concilium / Lumen gentium** (pour les rares références juridiques ou conciliaires).
7. Pour la catégorie **Culture catholique** locale : documents sur l'histoire de l'Église en Côte d'Ivoire (dates, cardinaux, basilique) à confirmer.

## Points à faire valider en priorité

| Domaine | Questions | Pourquoi |
| --- | --- | --- |
| Usages locaux (liste ci-dessus) | 14 | Dépendent du diocèse / de la paroisse |
| Vêtements (couleurs, étole, cordon, soutane) | `VET-*` | Les usages varient ; PGMR 339/346 à relire |
| Gestes (génuflexion, inclinaison, signe de croix, silence) | `GES-*` | Numéros PGMR à confirmer dans l'édition française |
| Rôle du servant (responsabilités, âge, formation) | `ROL-*` | Mélange de normes universelles et de pratiques locales |
| Année liturgique (dates, temps, couleurs) | `ANN-*` | Dépend du calendrier ivoirien / diocésain |
| Situations **Saint Augustin** | 19 questions `expert` | Ce sont des mises en situation pastorales : leur « bonne réponse » est un jugement pratique à faire valider par le curé |
| Références bibliques | `BIB-*`, `CUL-03`, `CUL-05`, `LIT-05` | Vérifier chapitres et versets dans la Bible liturgique (traduction AELF ou CEI) |

## Procédure de validation recommandée

1. L'administrateur filtre **Questions → statut « À valider »**.
2. Le responsable compétent relit chaque question (énoncé, bonne réponse, explication, référence).
3. Si une référence a été relue dans le texte officiel : cocher « J'ai vérifié cette référence », renseigner la *note de validation* (qui, quand, quel document), puis passer le statut à **Validée**.
4. Si la réponse dépend du lieu : cocher **usage local** ; si elle est fausse ou douteuse : corriger ou désactiver la question.
5. Quand le nombre de questions validées est suffisant, activer **Admin → Réglages → « Ne proposer aux joueurs que les questions marquées validées »**.

## Ce que l'application ne fait pas

- Elle ne remplace ni le curé, ni le responsable de la liturgie, ni les livres liturgiques.
- Elle ne dit pas qu'une réponse est « officielle » : elle affiche l'état de validation de ce que contient la base.
