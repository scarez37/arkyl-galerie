-- =============================================================================
--  QUIZ SERVANT DE MESSE — contenu de DÉMONSTRATION (généré, ne pas éditer à la main)
-- =============================================================================
--  Source : src/content/questions.json  →  npm run content:seed
--  100 questions, 8 catégories.
--
--  ⚠ Toutes ces questions sont marquées « démonstration » (is_demo) et « à valider »
--    (validation_status = 'a_valider'). Aucune référence n'est présentée comme vérifiée
--    (reference_verified = false). La validation se fait dans l'espace Admin, par un
--    responsable compétent (curé, responsable diocésain de la liturgie).
--  Rejouable sans danger : n'écrase jamais ce qui a été modifié dans l'espace Admin.
-- =============================================================================

begin;

-- Catégories
insert into public.categories (slug, name, description, icon, sort_order) values ('liturgie-messe', 'Liturgie et déroulement de la messe', 'Les parties de la messe, leur ordre et leur sens : de l’entrée à l’envoi.', 'calice', 1) on conflict (slug) do nothing;
insert into public.categories (slug, name, description, icon, sort_order) values ('objets-liturgiques', 'Objets liturgiques', 'Calice, patène, ciboire, encensoir, burettes… : connaître leur nom et leur usage.', 'encensoir', 2) on conflict (slug) do nothing;
insert into public.categories (slug, name, description, icon, sort_order) values ('vetements-liturgiques', 'Vêtements liturgiques', 'Aube, étole, chasuble, couleurs liturgiques et tenue du servant.', 'aube', 3) on conflict (slug) do nothing;
insert into public.categories (slug, name, description, icon, sort_order) values ('bible-evangile', 'Bible et Évangile', 'Livres de la Bible, évangélistes, grands récits et lectures de la messe.', 'bible', 4) on conflict (slug) do nothing;
insert into public.categories (slug, name, description, icon, sort_order) values ('annee-liturgique', 'Année liturgique', 'Avent, Noël, Carême, Pâques, Temps ordinaire : le rythme de la foi tout au long de l’année.', 'cierge', 5) on conflict (slug) do nothing;
insert into public.categories (slug, name, description, icon, sort_order) values ('gestes-attitudes', 'Gestes et attitudes liturgiques', 'Se signer, s’incliner, se tenir debout, s’agenouiller : le corps qui prie.', 'mains', 6) on conflict (slug) do nothing;
insert into public.categories (slug, name, description, icon, sort_order) values ('role-servant', 'Rôle et responsabilités du servant de messe', 'Service de l’autel, préparation, comportement et mises en situation.', 'cloche', 7) on conflict (slug) do nothing;
insert into public.categories (slug, name, description, icon, sort_order) values ('culture-catholique', 'Culture catholique générale', 'Sacrements, vertus, saints, histoire de l’Église et repères en Côte d’Ivoire.', 'croix', 8) on conflict (slug) do nothing;

-- Questions et propositions (une instruction par question)
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-01', (select id from public.categories where slug = 'liturgie-messe'), 'single', 'debutant', 'Quelles sont les quatre grandes parties de la messe ?', 'La messe comprend deux grandes parties — la Liturgie de la Parole et la Liturgie eucharistique — encadrées par les rites d’ouverture (qui nous rassemblent) et les rites de conclusion (qui nous envoient).', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Source d’appui probable : Présentation générale du Missel romain (PGMR), chapitre sur la structure de la messe ; numéro à compléter.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Introduction, sermon, quête, bénédiction, et annonces de la paroisse', false), (1, 'Rites d’ouverture, Liturgie de la Parole, Liturgie eucharistique, Rites de conclusion', true), (2, 'Chants d’entrée, lectures, prière des fidèles et communion des fidèles', false), (3, 'Entrée solennelle, Évangile, offrande, communion et chant d’envoi', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-02', (select id from public.categories where slug = 'liturgie-messe'), 'single', 'debutant', 'À quel moment de la messe le pain et le vin deviennent-ils le Corps et le Sang du Christ ?', 'Au cours de la prière eucharistique, par la puissance de l’Esprit Saint et les paroles du Christ prononcées par le prêtre, le pain et le vin deviennent le Corps et le Sang du Christ.', 'Catéchisme de l’Église catholique (CEC), n° 1375', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Numéro CEC cité de mémoire : à vérifier.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Pendant la prière eucharistique (consécration)', true), (1, 'Pendant l’homélie, quand le prêtre explique l’Évangile', false), (2, 'Pendant la procession d’entrée, quand l’assemblée chante', false), (3, 'Pendant la prière universelle, quand les fidèles prient', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-03', (select id from public.categories where slug = 'liturgie-messe'), 'true_false', 'debutant', 'Le Credo (profession de foi) est dit à toutes les messes, y compris en semaine.', 'Le Credo est prévu les dimanches et les solennités. Il n’est pas dit aux messes ordinaires de semaine.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Source d’appui probable : PGMR, partie sur la Liturgie de la Parole ; numéro à compléter.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Vrai', false), (1, 'Faux', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-04', (select id from public.categories where slug = 'liturgie-messe'), 'single', 'intermediaire', 'Dans quel ordre se déroule la Liturgie de la Parole un dimanche ?', 'Le dimanche : première lecture, psaume responsorial, deuxième lecture, acclamation de l’Évangile (Alléluia), Évangile, homélie, Credo, puis prière universelle. L’Évangile est toujours le sommet de la Parole proclamée.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. À confirmer avec l’Ordo de la messe et la PGMR.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Évangile, première lecture, psaume, homélie, Credo, prière universelle, puis deuxième lecture à la fin de la liturgie de la Parole', false), (1, 'Psaume, première lecture, Évangile, deuxième lecture, prière universelle, puis homélie après la prière des fidèles', false), (2, 'Première lecture, psaume, deuxième lecture, Alléluia, Évangile, homélie, Credo, prière universelle', true), (3, 'Homélie, lectures, Évangile, Credo, psaume et prière universelle, dans cet ordre, sans acclamation avant l’Évangile', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-05', (select id from public.categories where slug = 'liturgie-messe'), 'single', 'intermediaire', 'Quelle invocation accompagne la fraction du pain, juste avant la communion ?', 'Pendant que le prêtre rompt le pain consacré, on chante ou on dit l’« Agneau de Dieu », invocation reprise de la parole de Jean-Baptiste sur Jésus.', 'Jn 1,29', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Origine biblique de l’invocation. Place dans la messe : à confirmer dans la PGMR (numéro à compléter).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Gloire à Dieu (Gloria)', false), (1, 'Agneau de Dieu (Agnus Dei)', true), (2, 'Saint, Saint, Saint (Sanctus)', false), (3, 'Notre Père', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-06', (select id from public.categories where slug = 'liturgie-messe'), 'multiple', 'intermediaire', 'Quels éléments appartiennent aux rites d’ouverture de la messe ?', 'Les rites d’ouverture comprennent l’entrée, la salutation, l’acte pénitentiel (avec le Kyrie), le Gloria certains jours, et la prière d’ouverture (collecte). La prière sur les offrandes appartient à la liturgie eucharistique ; la prière universelle conclut la liturgie de la Parole.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. À confirmer avec l’Ordo de la messe.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le chant d’entrée et la procession', true), (1, 'L’acte pénitentiel', true), (2, 'La prière d’ouverture (collecte)', true), (3, 'La prière sur les offrandes', false), (4, 'La prière universelle', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-07', (select id from public.categories where slug = 'liturgie-messe'), 'single', 'avance', 'Pendant quels temps liturgiques le Gloria n’est-il pas dit aux messes du dimanche ?', 'Le Gloria est dit les dimanches hors Avent et Carême, ainsi qu’aux solennités et aux fêtes. Aux dimanches de l’Avent et du Carême, on passe directement de l’acte pénitentiel à la prière d’ouverture.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Source d’appui probable : PGMR, partie sur les rites d’ouverture ; numéro à compléter.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Noël et Pâques', false), (1, 'Le Temps ordinaire', false), (2, 'Seulement pendant le Carême', false), (3, 'L’Avent et le Carême', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-08', (select id from public.categories where slug = 'liturgie-messe'), 'single', 'avance', 'Où se place la prière universelle (prière des fidèles) ?', 'La prière universelle conclut la Liturgie de la Parole : l’assemblée, nourrie par la Parole de Dieu, prie pour l’Église, le monde, les personnes en difficulté et la communauté locale.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. À confirmer dans la PGMR (numéro à compléter).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Juste avant la communion, après le Notre Père et le geste de paix', false), (1, 'Au début de la messe, juste après le signe de croix et la salutation', false), (2, 'À la fin de la Liturgie de la Parole, après le Credo (ou après l’homélie s’il n’y a pas de Credo)', true), (3, 'À la toute fin de la messe, après la bénédiction et avant l’envoi', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-09', (select id from public.categories where slug = 'liturgie-messe'), 'single', 'avance', 'Quelle acclamation de toute l’assemblée conclut la préface ?', 'La préface est suivie du « Saint, Saint, Saint le Seigneur » : l’assemblée s’unit au chant des anges. Commence alors le cœur de la prière eucharistique.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. À confirmer dans la PGMR (numéro à compléter).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Gloire à Dieu (Gloria)', false), (1, 'Saint, Saint, Saint (Sanctus)', true), (2, 'Agneau de Dieu', false), (3, 'Alléluia', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-10', (select id from public.categories where slug = 'liturgie-messe'), 'true_false', 'avance', 'La Liturgie de la Parole et la Liturgie eucharistique sont deux célébrations indépendantes que l’on pourrait séparer.', 'Elles sont si étroitement liées qu’elles ne forment qu’un seul acte de culte : la table de la Parole et la table du Corps du Christ.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Source d’appui probable : PGMR, n° 28 (non vérifié) ; Constitution Sacrosanctum Concilium, n° 56 (non vérifié).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Vrai', false), (1, 'Faux', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-11', (select id from public.categories where slug = 'liturgie-messe'), 'single', 'expert', 'C’est le 2ᵉ dimanche de Carême. Respo KESSE CHRIST prépare la messe avec Père FRANCK HERMAN SOKO. La chorale souhaite chanter le « Gloire à Dieu » après le Kyrie. Que doit faire Respo KESSE CHRIST ?', 'Aux dimanches de Carême (comme de l’Avent), le Gloria n’est pas dit. La bonne manière d’agir est de préparer la messe en amont, en lien avec le prêtre qui préside, plutôt que d’interrompre la célébration. Le Kyrie, lui, est conservé.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Situation pastorale : la règle sur le Gloria est universelle, la manière d’en parler à la chorale relève de la bonne pratique. À valider par le curé.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Laisser la chorale chanter le Gloria, pour ne pas la décourager alors qu’elle a répété ce chant toute la semaine avec beaucoup d’enthousiasme', false), (1, 'Faire signe à la chorale de s’arrêter en plein milieu du chant, devant toute l’assemblée, dès qu’il commence, pour corriger l’erreur tout de suite', false), (2, 'Supprimer aussi le Kyrie, car le Carême supprime tous les chants qui suivent immédiatement l’entrée et prépare au silence', false), (3, 'Rappeler, avec le Père et avant la messe, que le Gloria est omis aux dimanches de Carême, et demander à la chorale de passer directement à la prière d’ouverture', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('LIT-12', (select id from public.categories where slug = 'liturgie-messe'), 'single', 'expert', 'Un mercredi ordinaire du Temps ordinaire (ni solennité, ni fête), Père ARNAUD TRAORÉ célèbre la messe, servi par MASCO DADJI et YAO MIENSAH. Qu’est-ce qui est normalement prévu ?', 'En semaine, le lectionnaire prévoit une seule lecture, suivie du psaume, puis de l’Évangile. Le Gloria est réservé aux dimanches (hors Avent et Carême), aux solennités et aux fêtes ; le Credo, aux dimanches et aux solennités.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. À confirmer avec le Lectionnaire et la PGMR (numéros à compléter). Vérifier aussi les éventuelles consignes diocésaines.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Deux lectures avant l’Évangile, avec le Gloria et le Credo, comme aux messes du dimanche', false), (1, 'Une seule lecture, mais avec le Gloria et le Credo, comme à une fête de l’année', false), (2, 'Une seule lecture avant l’Évangile (avec le psaume), sans Gloria ni Credo', true), (3, 'Aucune lecture : seulement l’Évangile, lu directement après la prière d’ouverture', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-01', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'debutant', 'Comment appelle-t-on le vase sacré qui contient le vin devenu le Sang du Christ ?', 'Le calice est le vase sacré, souvent en métal précieux, qui reçoit le vin de la messe puis le Sang du Christ après la consécration.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le ciboire', false), (1, 'Le calice', true), (2, 'La patène', false), (3, 'La burette', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-02', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'debutant', 'Quel objet sert à faire brûler l’encens ?', 'L’encensoir est un récipient suspendu à des chaînes, dans lequel on place de la braise sur laquelle on dépose l’encens. La fumée parfumée est un signe de prière et d’honneur rendu à Dieu.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'L’encensoir (thuribule)', true), (1, 'Le goupillon (aspersoir)', false), (2, 'La custode (boîte à hosties)', false), (3, 'Le lutrin (support de livre)', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-03', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'debutant', 'Comment appelle-t-on le livre qui contient les lectures bibliques proclamées à la messe ?', 'Le lectionnaire rassemble les textes bibliques lus à la messe, répartis selon les jours et les temps de l’année liturgique.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le missel', false), (1, 'Le bréviaire', false), (2, 'Le rituel', false), (3, 'Le lectionnaire', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-04', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'intermediaire', 'Quel livre contient les prières et les rites que le prêtre prononce à la messe ?', 'Le missel romain contient les textes des prières du prêtre (collecte, prières sur les offrandes, prières eucharistiques…) et les indications pour célébrer la messe.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le lectionnaire', false), (1, 'La Bible de poche', false), (2, 'Le missel romain', true), (3, 'Le catéchisme', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-05', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'intermediaire', 'À quoi servent les burettes à l’autel ?', 'Les deux burettes contiennent l’une le vin, l’autre l’eau. Le prêtre verse le vin dans le calice et y ajoute une goutte d’eau.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'À brûler l’encens', false), (1, 'À contenir le vin et l’eau de la messe', true), (2, 'À conserver les hosties consacrées', false), (3, 'À porter les cierges', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-06', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'intermediaire', 'Comment s’appelle le petit plat sur lequel on pose le pain destiné à être consacré ?', 'La patène est un plat, généralement doré, qui reçoit le pain offert puis consacré. Elle est posée sur le calice ou à côté, selon le moment de la messe.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'La patène', true), (1, 'Le ciboire', false), (2, 'Le lavabo', false), (3, 'La custode', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-07', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'intermediaire', 'Quel vase sacré contient les hosties consacrées destinées à la communion des fidèles et à la réserve du tabernacle ?', 'Le ciboire est un vase avec couvercle contenant les hosties consacrées. Les hosties qui restent après la communion y sont reportées au tabernacle.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le calice', false), (1, 'L’ostensoir', false), (2, 'La burette', false), (3, 'Le ciboire', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-08', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'avance', 'Comment appelle-t-on l’objet qui sert à exposer le Saint-Sacrement à l’adoration des fidèles ?', 'L’ostensoir (ou monstrance) présente l’hostie consacrée à l’adoration. Il est souvent orné de rayons. La custode, elle, est une petite boîte pour porter la communion aux malades.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'La custode', false), (1, 'Le ciboire', false), (2, 'L’ostensoir', true), (3, 'La patène', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-09', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'avance', 'Quel linge sert principalement à essuyer le calice après la communion ?', 'Le purificatoire essuie le calice. Le corporal est le linge carré déplié au centre de l’autel ; le manuterge sert à essuyer les mains du prêtre au lavabo ; la pale est un carré rigide qui couvre le calice.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le corporal', false), (1, 'Le purificatoire', true), (2, 'Le manuterge', false), (3, 'La pale', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-10', (select id from public.categories where slug = 'objets-liturgiques'), 'multiple', 'avance', 'Parmi ces objets, lesquels sont utilisés pour le lavabo (lavement des mains du prêtre) ?', 'Pour le lavabo, le servant présente l’eau (burette ou aiguière) au-dessus d’un bassin et tend le manuterge pour essuyer les mains du prêtre.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Une burette ou aiguière d’eau', true), (1, 'Un bassin (ou plat)', true), (2, 'Un linge (le manuterge)', true), (3, 'Un encensoir', false), (4, 'Une patène', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-11', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'expert', 'La messe est terminée. Il reste quelques fragments dans le ciboire et sur la patène. PAPA YOBOUET, qui aide à la sacristie, propose de rincer les vases pour gagner du temps, et GOH LOÏC se demande s’il peut le faire. Que rappelle Respo OGOU VIANNEY ?', 'Les vases qui ont contenu les espèces consacrées sont purifiés par le prêtre, le diacre ou l’acolyte institué, à l’autel ou à la crédence, pendant ou après la messe. Même de bonne volonté, une autre personne ne le fait pas de sa propre initiative : c’est une marque de respect envers le Saint-Sacrement.', 'Présentation générale du Missel romain, n° 279', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 279 repéré par recherche en ligne ; à confirmer sur le texte officiel. Vérifier d’éventuelles dispositions particulières de la Côte d’Ivoire.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Tout servant formé peut purifier les vases sacrés dès la fin de la messe, s’il est volontaire, soigneux et qu’il connaît bien les gestes', false), (1, 'N’importe quel adulte pratiquant peut le faire, à condition de se laver soigneusement les mains avant et de rester respectueux', false), (2, 'On laisse les vases tels quels sur l’autel jusqu’à la prochaine messe, pour ne pas les manipuler hors de la présence du prêtre', false), (3, 'Seuls le prêtre, le diacre ou l’acolyte institué purifient les vases sacrés ; les servants les déposent à la crédence sans les nettoyer', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('OBJ-12', (select id from public.categories where slug = 'objets-liturgiques'), 'single', 'expert', 'Avant la messe du soir, Respo DJAMA CHRIST remarque que la lampe près du tabernacle est éteinte. OGOU SWAGGY pense qu’on peut attendre la fin de la messe. Quelle réponse est juste ?', 'Devant le tabernacle où est conservée l’Eucharistie, une lampe spéciale brûle en continu pour indiquer et honorer la présence du Christ. Quand elle s’éteint, on la rallume ou on la remplace aussitôt, en avertissant la personne responsable.', 'Code de droit canonique, can. 940', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Le mode d’alimentation de la lampe (huile, cire, électricité) dépend des normes locales : à préciser par le responsable diocésain.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Elle n’a qu’un rôle décoratif : on peut la laisser éteinte pour économiser l’huile ou l’électricité, puisque l’église est vide hors des messes', false), (1, 'On ne la rallume qu’aux grandes fêtes de l’année, comme Noël et Pâques, par souci d’économie et pour marquer les moments forts', false), (2, 'Elle signale et honore la présence du Christ au tabernacle : elle doit brûler en permanence, donc on la rallume sans attendre en prévenant le responsable', true), (3, 'On l’éteint pendant toute la messe pour ne pas distraire l’assemblée, puis on la rallume tranquillement une fois l’église vide', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-01', (select id from public.categories where slug = 'vetements-liturgiques'), 'single', 'debutant', 'Quel vêtement liturgique le prêtre revêt-il en dernier, par-dessus l’aube et l’étole, pour célébrer la messe ?', 'La chasuble est le grand vêtement propre au prêtre qui préside la messe. La dalmatique est le vêtement du diacre.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'La dalmatique', false), (1, 'La chasuble', true), (2, 'Le surplis', false), (3, 'La soutane', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-02', (select id from public.categories where slug = 'vetements-liturgiques'), 'single', 'debutant', 'De quelle couleur est l’aube ?', 'L’aube est une longue tunique blanche, portée par les ministres. Sa blancheur évoque le vêtement blanc du baptême.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Blanche', true), (1, 'Rouge', false), (2, 'Verte', false), (3, 'Noire', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-03', (select id from public.categories where slug = 'vetements-liturgiques'), 'true_false', 'debutant', 'Le vert est la couleur liturgique du Temps ordinaire.', 'Le vert, couleur de l’espérance et de la croissance, est utilisé pendant le Temps ordinaire.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Vrai', true), (1, 'Faux', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-04', (select id from public.categories where slug = 'vetements-liturgiques'), 'single', 'intermediaire', 'Quelle couleur liturgique est utilisée pour la fête d’un martyr et pour la Pentecôte ?', 'Le rouge rappelle le feu de l’Esprit Saint (Pentecôte) et le sang versé par les martyrs. Il est aussi utilisé le dimanche des Rameaux et le Vendredi saint.', 'Présentation générale du Missel romain, n° 346', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 346 repéré par recherche en ligne ; à confirmer sur le texte officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le blanc', false), (1, 'Le vert', false), (2, 'Le rouge', true), (3, 'Le violet', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-05', (select id from public.categories where slug = 'vetements-liturgiques'), 'single', 'intermediaire', 'Quelle couleur liturgique est utilisée pendant l’Avent et le Carême ?', 'Le violet est la couleur de l’attente (Avent) et de la conversion (Carême). Il exprime un temps de préparation.', 'Présentation générale du Missel romain, n° 346', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 346 repéré par recherche en ligne ; à confirmer sur le texte officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le vert', false), (1, 'Le violet', true), (2, 'Le rouge', false), (3, 'Le blanc', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-06', (select id from public.categories where slug = 'vetements-liturgiques'), 'single', 'intermediaire', 'Comment s’appelle le vêtement liturgique propre au diacre, porté par-dessus l’aube ?', 'Le diacre revêt l’aube, l’étole portée en écharpe et la dalmatique. La chasuble est réservée au prêtre.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'La dalmatique', true), (1, 'La chasuble', false), (2, 'La chape', false), (3, 'Le surplis', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-07', (select id from public.categories where slug = 'vetements-liturgiques'), 'multiple', 'avance', 'Quelles pièces composent habituellement la tenue du prêtre à la messe ?', 'Le prêtre revêt l’amict, l’aube (serrée par un cordon), l’étole, puis la chasuble. La dalmatique est propre au diacre ; la mitre est portée par l’évêque.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'L’aube', true), (1, 'L’amict', true), (2, 'La mitre', false), (3, 'La dalmatique', false), (4, 'La chasuble', true), (5, 'L’étole', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-08', (select id from public.categories where slug = 'vetements-liturgiques'), 'single', 'avance', 'Comment le diacre porte-t-il l’étole ?', 'L’étole du diacre se porte en bandoulière, sur l’épaule gauche, alors que le prêtre la porte autour du cou, les deux pans tombant devant.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Pendante autour du cou, comme le prêtre', false), (1, 'Autour de la taille', false), (2, 'En écharpe, sur l’épaule gauche, nouée au côté droit', true), (3, 'Sur la tête', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-09', (select id from public.categories where slug = 'vetements-liturgiques'), 'single', 'avance', 'Quand la couleur rose peut-elle être utilisée ?', 'Le rose peut être utilisé au dimanche « Gaudete » (3ᵉ de l’Avent) et au dimanche « Laetare » (4ᵉ de Carême), qui invitent à la joie au cœur d’un temps de préparation. Son emploi est facultatif.', 'Présentation générale du Missel romain, n° 346', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 346 repéré par recherche en ligne ; à confirmer sur le texte officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le 1ᵉʳ dimanche de l’Avent et le Mercredi des Cendres', false), (1, 'Le 3ᵉ dimanche de l’Avent et le 4ᵉ dimanche de Carême', true), (2, 'À Pâques et à la Pentecôte', false), (3, 'Tous les dimanches du Temps ordinaire', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-10', (select id from public.categories where slug = 'vetements-liturgiques'), 'single', 'expert', 'Messe de funérailles d’un paroissien. Respo KESSE CHRIST demande à OGOU SWAGGY de préparer les ornements à la sacristie, mais Père ARNAUD TRAORÉ n’a pas encore précisé la couleur. Que fait OGOU SWAGGY ?', 'Pour les funérailles, le violet ou le blanc peuvent être utilisés ; le noir seulement là où l’usage local le prévoit. C’est le prêtre qui choisit : le servant prépare ce qui lui est indiqué.', 'Présentation générale du Missel romain, n° 346', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Couleurs de funérailles : confirmer l’usage de la Conférence des évêques de Côte d’Ivoire et du diocèse.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Il demande au Père ou à Respo KESSE CHRIST quelle couleur retenir : le violet ou le blanc sont prévus pour les funérailles', true), (1, 'Il prépare le rouge, couleur du deuil dans la région, sans attendre de consigne du Père, pour que tout soit prêt à l’heure', false), (2, 'Il prépare le vert, couleur ordinaire, en se disant que le Père s’adaptera de lui-même au dernier moment sans difficulté', false), (3, 'Il choisit lui-même la couleur qui lui semble la plus belle pour honorer le défunt et réconforter la famille endeuillée', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('VET-11', (select id from public.categories where slug = 'vetements-liturgiques'), 'single', 'expert', 'Ce dimanche, la sacristie ne compte que six aubes à la bonne taille pour huit servants, car le groupe vient d’accueillir de nouveaux membres. ETTIEN ANNE et YAO MIENSAH n’ont pas d’aube prête. Que décide Respo OGOU VIANNEY ?', 'Les ministres non ordonnés portent l’aube ou un autre vêtement approuvé dans leur région, pour que l’attention reste sur le service de la célébration. En cas de manque, on cherche une solution simple, sans humilier personne, et on prévoit le matériel nécessaire.', 'Présentation générale du Missel romain, n° 339 (numéro non vérifié)', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 339 cité de mémoire, non retrouvé par recherche : à vérifier. Vêtement de service « approuvé » : préciser avec le diocèse.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Il les fait servir en tenue de ville ordinaire, puisqu’il n’y a pas assez d’aubes ce dimanche et que l’essentiel est de servir bien', false), (1, 'Il demande à tous les servants de retirer leur aube pour que le groupe soit tout à fait uniforme et que personne ne se sente à part', false), (2, 'Il leur fait mettre des ornements de prêtre trouvés à la sacristie pour les besoins de la messe et pour ne pas manquer de servants', false), (3, 'Il leur prête des aubes de rechange (ajustées avec un cordon) ou le vêtement de service approuvé localement, et prévoit des aubes supplémentaires pour la suite', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-01', (select id from public.categories where slug = 'bible-evangile'), 'single', 'debutant', 'Combien y a-t-il d’évangiles dans le Nouveau Testament ?', 'Il y a quatre évangiles : selon saint Matthieu, saint Marc, saint Luc et saint Jean.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Trois', false), (1, 'Quatre', true), (2, 'Cinq', false), (3, 'Douze', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-02', (select id from public.categories where slug = 'bible-evangile'), 'single', 'debutant', 'Quels sont les quatre évangélistes ?', 'Les quatre évangélistes sont Matthieu, Marc, Luc et Jean.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Matthieu, Marc, Luc et Jean', true), (1, 'Pierre, Paul, Jacques et Jean', false), (2, 'Matthieu, Pierre, Luc et André', false), (3, 'Marc, Luc, Paul et Barnabé', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-03', (select id from public.categories where slug = 'bible-evangile'), 'true_false', 'debutant', 'La Bible catholique comprend 73 livres.', 'La Bible catholique compte 73 livres : 46 pour l’Ancien Testament et 27 pour le Nouveau Testament.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Canon catholique : à confirmer avec la préface de la Bible utilisée par la paroisse.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Vrai', true), (1, 'Faux', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-04', (select id from public.categories where slug = 'bible-evangile'), 'single', 'debutant', 'Dans quelle ville Jésus est-il né, selon les Évangiles ?', 'Les évangiles de Matthieu et de Luc situent la naissance de Jésus à Bethléem. Il a ensuite grandi à Nazareth.', 'Lc 2,4-7 ; Mt 2,1', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Références bibliques à vérifier dans la traduction utilisée (liturgique).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Nazareth', false), (1, 'Jérusalem', false), (2, 'Bethléem', true), (3, 'Capharnaüm', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-05', (select id from public.categories where slug = 'bible-evangile'), 'single', 'intermediaire', 'Dans quel évangile est raconté le miracle des noces de Cana, premier « signe » de Jésus ?', 'Seul l’évangile de Jean raconte les noces de Cana, où Jésus change l’eau en vin à la demande de sa mère.', 'Jn 2,1-11', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Référence biblique à vérifier dans la traduction utilisée.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'L’évangile selon saint Matthieu', false), (1, 'L’évangile selon saint Jean', true), (2, 'L’évangile selon saint Marc', false), (3, 'L’évangile selon saint Luc', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-06', (select id from public.categories where slug = 'bible-evangile'), 'single', 'intermediaire', 'Selon la tradition, quel évangéliste a aussi écrit les Actes des Apôtres ?', 'L’évangile selon Luc et les Actes des Apôtres forment une œuvre en deux volumes, dédiée à Théophile.', 'Lc 1,1-4 ; Ac 1,1', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Attribution traditionnelle : à confirmer par le formateur.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Luc', true), (1, 'Marc', false), (2, 'Jean', false), (3, 'Matthieu', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-07', (select id from public.categories where slug = 'bible-evangile'), 'single', 'intermediaire', 'Quel ange annonce à Marie qu’elle sera la mère du Sauveur ?', 'L’ange Gabriel est envoyé à Nazareth auprès de Marie : c’est l’Annonciation.', 'Lc 1,26-38', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Référence biblique à vérifier dans la traduction utilisée.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'L’ange Michel', false), (1, 'L’ange Raphaël', false), (2, 'L’ange Uriel', false), (3, 'L’ange Gabriel', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-08', (select id from public.categories where slug = 'bible-evangile'), 'single', 'intermediaire', 'Dans quel livre de l’Ancien Testament est racontée la vocation de Samuel, enfant au service du sanctuaire ?', 'Appelé par Dieu pendant la nuit alors qu’il servait dans le sanctuaire auprès du prêtre Éli, le jeune Samuel répond : « Parle, Seigneur, ton serviteur écoute. » C’est un beau modèle pour le servant.', '1 S 3,1-10', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Référence biblique à vérifier dans la traduction utilisée.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'La Genèse', false), (1, 'L’Exode', false), (2, 'Le premier livre de Samuel', true), (3, 'Le livre d’Isaïe', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-09', (select id from public.categories where slug = 'bible-evangile'), 'single', 'avance', 'Selon l’Évangile, combien de jours Jésus a-t-il jeûné dans le désert avant d’être tenté ?', 'Jésus jeûne quarante jours et quarante nuits dans le désert : c’est le modèle des quarante jours du Carême.', 'Mt 4,1-2', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Référence biblique à vérifier dans la traduction utilisée.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Sept jours', false), (1, 'Quarante jours', true), (2, 'Trois jours', false), (3, 'Cinquante jours', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-10', (select id from public.categories where slug = 'bible-evangile'), 'multiple', 'avance', 'Lesquels de ces évangiles sont appelés « synoptiques » ?', 'Les évangiles de Matthieu, Marc et Luc sont dits synoptiques car, malgré leurs différences, on peut les lire en parallèle (« d’un seul coup d’œil »). L’évangile de Jean a une structure différente.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Terme technique de l’exégèse : à confirmer par le formateur.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Matthieu', true), (1, 'Marc', true), (2, 'Luc', true), (3, 'Jean', false), (4, 'Les Actes des Apôtres', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-11', (select id from public.categories where slug = 'bible-evangile'), 'single', 'avance', 'Dans la tradition chrétienne, quel évangéliste est représenté par un lion ?', 'Selon la tradition iconographique : Matthieu est représenté par un homme (ou un ange), Marc par un lion, Luc par un taureau et Jean par un aigle.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Tradition iconographique (non doctrinale) : à confirmer.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Matthieu', false), (1, 'Luc', false), (2, 'Jean', false), (3, 'Marc', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-12', (select id from public.categories where slug = 'bible-evangile'), 'single', 'expert', 'Messe dominicale solennelle. Respo KESSE CHRIST explique à ETTIEN ANNE et KESSE HANS leur mission de céroféraires pendant l’Évangile. Quelle consigne est exacte ?', 'L’Évangile est le sommet de la Liturgie de la Parole : on se lève, on acclame le Christ qui parle, et les cierges (parfois l’encens) honorent sa présence. L’Évangile est proclamé par le diacre ou le prêtre.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Source d’appui probable : PGMR, n° 133-134 et 59 (numéros non vérifiés). À valider par le curé.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Ils posent les cierges au sol et s’asseyent, puisque l’Évangile est une lecture comme les autres et qu’il n’y a rien de plus à faire', false), (1, 'Ils éteignent les cierges avant l’Évangile pour mieux écouter le texte proclamé, car la lumière pourrait distraire l’assemblée', false), (2, 'Ils accompagnent le livre de l’Évangile vers l’ambon avec leurs cierges allumés, puis se tiennent debout pendant la proclamation, en signe d’honneur', true), (3, 'Ils lisent eux-mêmes l’Évangile si le prêtre en a besoin à ce moment-là, car les servants connaissent bien les textes', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('BIB-13', (select id from public.categories where slug = 'bible-evangile'), 'single', 'expert', 'À la répétition, MASCO DADJI propose que le lecteur proclame les lectures dans sa Bible de poche, plus facile à emporter. Que répond Respo DJAMA CHRIST ?', 'Les lectures de la messe sont choisies et organisées par l’Église dans le lectionnaire, qui se trouve à l’ambon. Les textes bibliques de la messe ne sont ni omis ni remplacés par d’autres textes.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Source d’appui probable : PGMR, n° 57 et 349 (numéros non vérifiés). À valider par le curé.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'On peut utiliser n’importe quelle Bible, selon la préférence du lecteur et la facilité à la porter jusqu’à l’ambon, puisque le texte est le même', false), (1, 'À la messe, on utilise le lectionnaire, qui rassemble les textes choisis par l’Église pour chaque jour et qu’on honore comme livre liturgique', true), (2, 'On peut remplacer les lectures prévues par un texte de son choix si l’on pense qu’il convient mieux à la communauté ce jour-là', false), (3, 'Le lectionnaire est réservé aux grandes fêtes de l’année ; les autres jours, une simple Bible suffit amplement pour la messe', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-01', (select id from public.categories where slug = 'annee-liturgique'), 'single', 'debutant', 'Par quel temps liturgique commence l’année liturgique ?', 'L’année liturgique commence au 1ᵉʳ dimanche de l’Avent, quatre semaines avant Noël.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le Carême', false), (1, 'L’Avent', true), (2, 'Noël', false), (3, 'Pâques', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-02', (select id from public.categories where slug = 'annee-liturgique'), 'single', 'debutant', 'Combien de dimanches comporte le temps de l’Avent ?', 'L’Avent compte toujours quatre dimanches : c’est le temps de préparation à la venue du Christ, à Noël et à la fin des temps.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Quatre', true), (1, 'Deux', false), (2, 'Trois', false), (3, 'Cinq', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-03', (select id from public.categories where slug = 'annee-liturgique'), 'single', 'debutant', 'Quel jour commence le Carême ?', 'Le Carême, temps de quarante jours de conversion et de préparation à Pâques, commence le mercredi des Cendres.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le dimanche des Rameaux', false), (1, 'Le Vendredi saint', false), (2, 'Le jour de l’Épiphanie', false), (3, 'Le mercredi des Cendres', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-04', (select id from public.categories where slug = 'annee-liturgique'), 'single', 'intermediaire', 'Que célèbre-t-on le dimanche des Rameaux ?', 'Le dimanche des Rameaux, on commémore l’entrée de Jésus à Jérusalem, acclamé par la foule avec des rameaux. On y lit aussi le récit de la Passion.', 'Mt 21,1-11', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Référence biblique à vérifier dans la traduction utilisée.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'La résurrection de Jésus au matin de Pâques, après sa mort sur la croix', false), (1, 'La descente de l’Esprit Saint sur les apôtres, cinquante jours après Pâques', false), (2, 'L’entrée de Jésus à Jérusalem, qui ouvre la Semaine sainte', true), (3, 'Le dernier repas de Jésus avec ses apôtres, la veille de sa mort', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-05', (select id from public.categories where slug = 'annee-liturgique'), 'single', 'intermediaire', 'Combien de jours dure le temps pascal, de Pâques à la Pentecôte ?', 'Le temps pascal dure cinquante jours, jusqu’au dimanche de la Pentecôte (mot qui signifie « cinquantième »).', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Quarante jours', false), (1, 'Cinquante jours', true), (2, 'Sept jours', false), (3, 'Cent jours', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-06', (select id from public.categories where slug = 'annee-liturgique'), 'single', 'intermediaire', 'À quelle date fête-t-on l’Assomption de la Vierge Marie ?', 'L’Assomption, le 15 août, célèbre Marie accueillie corps et âme dans la gloire de Dieu. C’est un jour férié en Côte d’Ivoire.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Jour férié local : à confirmer selon le calendrier civil en vigueur.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le 15 août', true), (1, 'Le 8 décembre', false), (2, 'Le 25 mars', false), (3, 'Le 1ᵉʳ novembre', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-07', (select id from public.categories where slug = 'annee-liturgique'), 'single', 'avance', 'Que désigne le Triduum pascal ?', 'Le Triduum pascal est le cœur de l’année liturgique : il commence avec la messe du soir du Jeudi saint (Cène du Seigneur), passe par le Vendredi saint et la Veillée pascale, et s’achève le dimanche de Pâques.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. À confirmer avec les Normes universelles de l’année liturgique (numéro à compléter).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Les trois premiers jours du Carême, qui suivent le mercredi des Cendres', false), (1, 'Les trois jours qui suivent la Pentecôte, pour fêter l’Esprit Saint', false), (2, 'Les trois dimanches de l’Avent qui précèdent la fête de Noël', false), (3, 'Les trois jours saints, du soir du Jeudi saint au dimanche de Pâques', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-08', (select id from public.categories where slug = 'annee-liturgique'), 'single', 'avance', 'À quel moment change le cycle des lectures du dimanche (année A, B ou C) ?', 'Le cycle des lectures dominicales (A, B, C) change avec l’année liturgique, c’est-à-dire au 1ᵉʳ dimanche de l’Avent.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le 1ᵉʳ janvier', false), (1, 'À Pâques', false), (2, 'Au 1ᵉʳ dimanche de l’Avent', true), (3, 'Au mercredi des Cendres', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-09', (select id from public.categories where slug = 'annee-liturgique'), 'single', 'avance', 'Quel évangile est principalement lu aux dimanches de l’année B ?', 'Année A : Matthieu ; année B : Marc ; année C : Luc. L’évangile de Jean est lu surtout pendant le temps pascal et à d’autres moments forts (par exemple le chapitre 6 en année B).', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. À confirmer avec le Lectionnaire dominical.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'L’évangile selon saint Matthieu', false), (1, 'L’évangile selon saint Marc', true), (2, 'L’évangile selon saint Luc', false), (3, 'L’évangile selon saint Jean', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-10', (select id from public.categories where slug = 'annee-liturgique'), 'true_false', 'avance', 'Le Temps ordinaire est le temps des grandes fêtes de Noël et de Pâques.', 'Noël et Pâques ont leurs propres temps liturgiques. Le Temps ordinaire, en vert, est celui où l’on suit la vie et l’enseignement de Jésus semaine après semaine.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Vrai', false), (1, 'Faux', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-11', (select id from public.categories where slug = 'annee-liturgique'), 'single', 'expert', 'Au soir du Jeudi saint, Père ARNAUD TRAORÉ célèbre la messe de la Cène du Seigneur. Respo OGOU VIANNEY prépare MASCO DADJI et YAO MIENSAH au moment du Gloria. Que doit-il leur rappeler ?', 'À la messe de la Cène, les cloches sonnent pendant le Gloria, puis restent silencieuses jusqu’au Gloria de la Veillée pascale : ce silence exprime la tristesse de la Passion. Certaines communautés signifient ce silence autrement (par exemple avec une crécelle) : on suit les consignes du diocèse.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Rubrique du Missel confirmée par plusieurs sources en ligne ; les usages (sonnette de l’autel, crécelle) varient : à préciser par le curé.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Les cloches sonnent sans arrêt du début jusqu’à la fin de la messe, comme à chaque grande fête de l’année liturgique', false), (1, 'Les cloches ne sonnent pas du tout ce soir-là, mais reprennent dès le lendemain, le Vendredi saint, pour marquer la Passion', false), (2, 'Les cloches se taisent à l’entrée du prêtre et ne sonnent qu’à la fin de la messe, au moment de la bénédiction', false), (3, 'Les cloches sonnent pendant le Gloria, puis se taisent jusqu’au Gloria de la Veillée pascale', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ANN-12', (select id from public.categories where slug = 'annee-liturgique'), 'multiple', 'expert', 'Le 8 décembre tombe un mardi de l’Avent. Respo DJAMA CHRIST prépare avec Père FRANCK HERMAN SOKO la messe de la solennité de l’Immaculée Conception. Quelles indications sont exactes ?', 'Une solennité l’emporte sur la couleur du temps : blanc, Gloria et Credo. Attention : si le 8 décembre tombe un dimanche de l’Avent, le dimanche l’emporte et la solennité est célébrée le lendemain.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Règles de préséance et de transfert à confirmer avec les Normes universelles de l’année liturgique et le calendrier du diocèse.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Les ornements sont blancs', true), (1, 'Le Gloria est chanté ou dit', true), (2, 'Le Credo est dit', true), (3, 'Les ornements sont obligatoirement violets, car nous sommes en Avent', false), (4, 'Le Gloria est omis, car nous sommes en Avent', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-01', (select id from public.categories where slug = 'gestes-attitudes'), 'single', 'debutant', 'Que fait-on pour saluer le Saint-Sacrement présent dans le tabernacle ?', 'La génuflexion signifie l’adoration. Elle est réservée au Saint-Sacrement et, du Vendredi saint à la Veillée pascale, à la sainte Croix.', 'Présentation générale du Missel romain, n° 274', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 274 confirmé par recherche en ligne ; à confirmer sur le texte officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'On salue de la main droite en inclinant légèrement les épaules', false), (1, 'On fait la génuflexion (on fléchit le genou droit jusqu’à terre)', true), (2, 'On incline simplement la tête, comme pour saluer une personne', false), (3, 'On ne fait rien de particulier, le tabernacle étant un meuble comme un autre', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-02', (select id from public.categories where slug = 'gestes-attitudes'), 'single', 'debutant', 'Quelle est l’attitude habituelle de l’assemblée pendant la proclamation de l’Évangile ?', 'L’assemblée se lève pour accueillir l’Évangile, la parole même du Christ, et reste debout pendant sa proclamation.', 'Présentation générale du Missel romain, n° 43', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 43 confirmé par recherche en ligne ; à confirmer sur le texte officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Debout', true), (1, 'Assise', false), (2, 'À genoux', false), (3, 'En marchant en procession', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-03', (select id from public.categories where slug = 'gestes-attitudes'), 'true_false', 'debutant', 'En entrant dans l’église, on peut se signer avec de l’eau bénite pour se souvenir de son baptême.', 'Se signer avec l’eau bénite rappelle le baptême : on entre dans la maison de Dieu en renouvelant son appartenance au Christ.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Vrai', true), (1, 'Faux', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-04', (select id from public.categories where slug = 'gestes-attitudes'), 'single', 'intermediaire', 'Que fait-on habituellement pendant l’homélie ?', 'L’assemblée s’assoit pour écouter les lectures avant l’Évangile, le psaume et l’homélie.', 'Présentation générale du Missel romain, n° 43', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 43 confirmé par recherche en ligne ; à confirmer sur le texte officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'On reste debout', false), (1, 'On se met à genoux', false), (2, 'On s’assoit et on écoute', true), (3, 'On chante', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-05', (select id from public.categories where slug = 'gestes-attitudes'), 'single', 'intermediaire', 'Que signifie le mot « Amen » ?', '« Amen » vient de l’hébreu : on y adhère de tout son cœur à ce que l’on vient de dire ou d’entendre.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, '« Au revoir, la messe est terminée »', false), (1, '« Oui, c’est vrai, nous y croyons »', true), (2, '« Merci, Seigneur, pour ces dons »', false), (3, '« Silence, la prière commence »', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-06', (select id from public.categories where slug = 'gestes-attitudes'), 'single', 'intermediaire', 'Que répond le fidèle quand le ministre lui présente l’hostie en disant « Le Corps du Christ » ?', 'Par « Amen », le fidèle professe sa foi : cette hostie est bien le Corps du Christ.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, '« Amen »', true), (1, '« Merci »', false), (2, '« Gloire à Dieu »', false), (3, 'Rien, il garde le silence', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-07', (select id from public.categories where slug = 'gestes-attitudes'), 'single', 'avance', 'Que font les ministres devant l’autel quand le tabernacle n’est pas dans le sanctuaire ?', 'S’il n’y a pas de tabernacle dans le sanctuaire, les ministres saluent l’autel (signe du Christ) par une inclination profonde en arrivant et en partant. La génuflexion est réservée au Saint-Sacrement.', 'Présentation générale du Missel romain, n° 274-275', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 274 confirmé en partie par recherche en ligne ; détail du sanctuaire à vérifier sur le texte officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Une génuflexion', false), (1, 'Un simple signe de croix', false), (2, 'Rien du tout', false), (3, 'Une inclination profonde à l’autel', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-08', (select id from public.categories where slug = 'gestes-attitudes'), 'single', 'avance', 'À quel moment de la messe se frappe-t-on traditionnellement la poitrine ?', 'En se frappant la poitrine pendant l’acte pénitentiel, on reconnaît humblement qu’on est pécheur.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. À confirmer dans l’Ordo de la messe.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Pendant le Credo, au moment de dire « il s’est incarné »', false), (1, 'Pendant l’Évangile, quand on trace les trois petites croix', false), (2, 'Pendant « Je confesse à Dieu » (« oui, j’ai vraiment péché »)', true), (3, 'Pendant le Saint, Saint, Saint, à la fin du chant', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-09', (select id from public.categories where slug = 'gestes-attitudes'), 'single', 'avance', 'Que signifie la génuflexion ?', 'La génuflexion (genou droit jusqu’à terre) exprime l’adoration. Elle est donc réservée au Saint-Sacrement et, du Vendredi saint à la Veillée pascale, à la sainte Croix. L’inclination, elle, exprime le respect dû aux personnes ou à leurs représentations.', 'Présentation générale du Missel romain, n° 274-275', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 274-275 confirmés par recherche en ligne ; à confirmer sur le texte officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le simple respect pour une personne', false), (1, 'L’adoration', true), (2, 'Le remerciement', false), (3, 'La demande de pardon', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-10', (select id from public.categories where slug = 'gestes-attitudes'), 'multiple', 'avance', 'Parmi ces moments, lesquels se vivent habituellement debout ?', 'L’assemblée se tient debout à l’Évangile, au Credo et à la prière universelle. Elle s’assoit pour les lectures avant l’Évangile, le psaume et l’homélie.', 'Présentation générale du Missel romain, n° 43', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. N° 43 confirmé par recherche en ligne ; adaptations possibles par la Conférence des évêques.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'La proclamation de l’Évangile', true), (1, 'Le Credo', true), (2, 'La prière universelle', true), (3, 'L’homélie', false), (4, 'La première lecture', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-11', (select id from public.categories where slug = 'gestes-attitudes'), 'single', 'expert', 'Pendant la prière eucharistique, PAPA YOBOUET, qui souffre d’un genou, hésite à s’agenouiller à la consécration. Que lui indique Respo DJAMA CHRIST ?', 'La norme prévoit l’agenouillement à la consécration, sauf si la santé, le manque de place, le grand nombre ou d’autres justes raisons s’y opposent. Ceux qui ne s’agenouillent pas font une inclination profonde pendant la génuflexion du prêtre. Les Conférences des évêques peuvent adapter ces gestes.', 'Présentation générale du Missel romain, n° 43 ; Catéchisme de l’Église catholique, n° 1378', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Norme confirmée par recherche en ligne ; adaptation de la Conférence des évêques de Côte d’Ivoire à confirmer.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Qu’il doit s’agenouiller malgré la douleur, sous peine de ne pas pouvoir communier ce jour-là, car la règle ne souffre aucune exception', false), (1, 'Qu’il doit quitter l’église avant la consécration pour ne pas troubler les autres fidèles qui sont tous à genoux autour de lui', false), (2, 'Qu’il peut s’asseoir et poursuivre une conversation avec son voisin pendant la prière eucharistique, puisqu’il ne peut pas s’agenouiller', false), (3, 'Qu’on s’agenouille normalement, sauf raison de santé ou autre juste raison ; il peut rester debout en faisant une inclination profonde à la génuflexion du prêtre', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('GES-12', (select id from public.categories where slug = 'gestes-attitudes'), 'single', 'expert', 'À l’arrivée devant l’autel, BASSOLE WILLIAMS porte la croix de procession, entre ETTIEN ANNE et KESSE HANS qui portent les cierges. Quel geste de révérence font-ils ?', 'Les ministres qui portent la croix de procession ou les cierges font une inclination de la tête à la place de la génuflexion.', 'Présentation générale du Missel romain, n° 274', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Texte confirmé par recherche en ligne (extrait français) ; à confirmer sur le texte officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Une génuflexion tous les trois ensemble, en posant un genou à terre devant l’autel', false), (1, 'Une inclination profonde, en posant d’abord la croix par terre pour pouvoir s’incliner', false), (2, 'Une inclination de la tête, sans génuflexion, car ils portent la croix et les cierges', true), (3, 'Aucun geste de révérence, en toutes circonstances, puisqu’ils ont les mains occupées', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-01', (select id from public.categories where slug = 'role-servant'), 'single', 'debutant', 'Quel est le rôle principal du servant de messe ?', 'Le servant est au service de la célébration : il prépare, accompagne, porte, présente. Il ne remplace pas le prêtre et son service est une façon de prier.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Diriger les chants de l’assemblée et donner le ton aux fidèles pendant toute la messe', false), (1, 'Aider le prêtre et servir à l’autel avec respect, pour que la célébration se déroule dignement', true), (2, 'Remplacer le prêtre lorsqu’il est absent ou en retard pour célébrer la messe', false), (3, 'Faire la quête auprès des fidèles et compter l’argent à la fin de la célébration', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-02', (select id from public.categories where slug = 'role-servant'), 'single', 'debutant', 'Comment appelle-t-on le servant qui porte l’encensoir ?', 'Le thuriféraire porte l’encensoir (thuribule). Le céroféraire porte un cierge, le crucifère la croix.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le thuriféraire', true), (1, 'Le céroféraire', false), (2, 'Le crucifère', false), (3, 'Le lecteur', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-03', (select id from public.categories where slug = 'role-servant'), 'single', 'debutant', 'Comment appelle-t-on les servants qui portent les cierges ?', 'Les céroféraires portent les cierges (chandeliers) en procession et accompagnent l’Évangile.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Les thuriféraires', false), (1, 'Les crucifères', false), (2, 'Les sacristains', false), (3, 'Les céroféraires', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-04', (select id from public.categories where slug = 'role-servant'), 'single', 'intermediaire', 'Comment appelle-t-on le servant qui porte la croix de procession ?', 'Le crucifère ouvre la procession, entre les deux céroféraires. Il fait face à l’assemblée avec la croix, signe du Christ qui conduit son peuple.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le thuriféraire', false), (1, 'Le céroféraire', false), (2, 'Le crucifère', true), (3, 'Le naviculaire', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-05', (select id from public.categories where slug = 'role-servant'), 'true_false', 'intermediaire', 'Un servant de messe peut distribuer la communion de lui-même lorsqu’il manque des ministres.', 'La communion est distribuée par les ministres ordinaires (évêque, prêtre, diacre) et, si nécessaire, par des ministres extraordinaires dûment désignés. Un servant ne distribue pas la communion de sa propre initiative.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Dispositions locales sur les ministres extraordinaires : à confirmer avec le diocèse.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Vrai', false), (1, 'Faux', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-06', (select id from public.categories where slug = 'role-servant'), 'single', 'intermediaire', 'Quelle attitude convient au servant dans le sanctuaire ?', 'Le servant est vu de toute l’assemblée : sa tenue, son attention et son silence aident chacun à prier.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Se tenir avec dignité et recueillement, sans bavarder ni jouer', true), (1, 'Se tenir à l’aise et décontracté, comme à la maison, pour paraître naturel', false), (2, 'Saluer ses amis dans l’assemblée et leur faire de petits signes', false), (3, 'Regarder l’heure régulièrement et préparer sa sortie avant la fin de la messe', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-07', (select id from public.categories where slug = 'role-servant'), 'single', 'intermediaire', 'Que fait le servant au moment de la préparation des dons (offertoire) ?', 'À la préparation des dons, les servants disposent sur l’autel le nécessaire (calice, missel, burettes) et assistent le prêtre pour le lavabo.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Il distribue les hosties aux fidèles à la place du prêtre pendant la procession des dons', false), (1, 'Il proclame l’Évangile à l’ambon pendant que le prêtre prépare l’autel', false), (2, 'Il récite à voix haute la prière eucharistique avec le prêtre devant l’assemblée', false), (3, 'Il aide à préparer l’autel : il apporte le calice, les burettes et aide au lavabo', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-08', (select id from public.categories where slug = 'role-servant'), 'single', 'intermediaire', 'Pourquoi le servant doit-il arriver à l’avance, avant la messe ?', 'Une messe bien préparée est une messe vécue sans précipitation. Le servant vérifie le matériel et prend le temps de se recueillir.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Pour choisir sa place préférée dans le sanctuaire avant les autres servants', false), (1, 'Pour discuter tranquillement avec ses amis avant le début de la messe', false), (2, 'Pour préparer ce qui est nécessaire (livres, objets, cierges, ornements) et se recueillir', true), (3, 'Pour demander au prêtre de modifier le déroulement de la célébration', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-09', (select id from public.categories where slug = 'role-servant'), 'multiple', 'avance', 'Parmi ces tâches, lesquelles peuvent être confiées à un servant de messe ?', 'Les servants portent, présentent et accompagnent. La prière eucharistique et l’absolution sont réservées au prêtre.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Porter la croix ou un cierge en procession', true), (1, 'Présenter les burettes et aider au lavabo', true), (2, 'Porter l’encensoir', true), (3, 'Prononcer la prière eucharistique', false), (4, 'Donner l’absolution des péchés', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-10', (select id from public.categories where slug = 'role-servant'), 'single', 'avance', 'Dans une paroisse, qui est responsable en dernier ressort de la liturgie, y compris du groupe des servants ?', 'Le curé, sous l’autorité de l’évêque, est responsable de la vie liturgique de sa paroisse. Les responsables de servants organisent le service en collaboration avec lui.', 'Code de droit canonique, can. 528 § 2', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Canon cité de mémoire : à vérifier.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le curé, sous l’autorité de l’évêque', true), (1, 'Le plus ancien des servants du groupe', false), (2, 'Le chef de la chorale de la paroisse', false), (3, 'Les parents des servants, réunis en association', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-11', (select id from public.categories where slug = 'role-servant'), 'single', 'expert', 'Procession d’entrée d’un dimanche solennel avec encens. Respo DJAMA CHRIST organise : GOH LOÏC (encensoir), BASSOLE WILLIAMS (croix), ETTIEN ANNE et KESSE HANS (cierges). Dans quel ordre avancent-ils ?', 'Dans la procession d’entrée : le thuriféraire avec l’encensoir fumant ; puis les ministres avec les cierges allumés, et entre eux celui qui porte la croix ; puis les autres ministres ; enfin le prêtre qui va célébrer.', 'Présentation générale du Missel romain, n° 120', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Ordre repéré par recherche en ligne (extrait en anglais) ; à confirmer sur le texte français officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'BASSOLE WILLIAMS (croix) en tête, puis GOH LOÏC (encensoir), puis ETTIEN ANNE et KESSE HANS (cierges), puis le prêtre à la suite', false), (1, 'ETTIEN ANNE et KESSE HANS (cierges) devant, puis BASSOLE WILLIAMS (croix), puis GOH LOÏC (encensoir), puis le prêtre à la fin', false), (2, 'Le prêtre en tête pour accueillir l’assemblée, suivi de tous les servants dans l’ordre d’arrivée à la sacristie', false), (3, 'GOH LOÏC en tête avec l’encensoir, puis BASSOLE WILLIAMS avec la croix entre ETTIEN ANNE et KESSE HANS (cierges), puis les autres ministres et le prêtre', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-12', (select id from public.categories where slug = 'role-servant'), 'single', 'expert', 'MAMAN DADJI exprime à Respo KESSE CHRIST sa préoccupation : son fils MASCO DADJI n’a pas porté la croix depuis longtemps. Quelle réponse reflète le mieux l’esprit du service ?', 'Servir à l’autel n’est pas une distinction personnelle. Un responsable écoute les familles avec respect, applique les mêmes règles à tous (rotation, formation, disponibilité) et, si besoin, associe le curé.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Bonne pratique pastorale (non une règle universelle) : à valider par le curé.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Il promet de donner la croix à MASCO DADJI à chaque messe, pour apaiser MAMAN DADJI et éviter toute discussion avec les autres familles', false), (1, 'Il ne répond pas et laisse la situation se régler d’elle-même avec le temps, sans en parler à personne ni à MASCO DADJI', false), (2, 'Il l’écoute avec respect, explique que les rôles tournent pour tous et que servir est un service, non un honneur, puis propose d’en parler avec le curé si besoin', true), (3, 'Il retire MASCO DADJI du groupe des servants pour éviter les conflits avec les autres familles et protéger l’ambiance du groupe', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-13', (select id from public.categories where slug = 'role-servant'), 'single', 'expert', 'Pendant la préparation d’une messe, MASCO DADJI suggère de remplacer le Credo par un chant qu’il aime beaucoup. Que répond Respo DJAMA CHRIST ?', 'Les textes et la structure de la messe sont donnés par l’Église. Personne, même prêtre, ne doit ajouter, retirer ou changer quoi que ce soit de sa propre initiative. Les choix laissés par les livres liturgiques (certains chants, par exemple) se préparent avec le prêtre.', 'Concile Vatican II, Sacrosanctum Concilium, n° 22 § 3', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Citation de mémoire, très connue : à vérifier sur le texte officiel.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Il accepte, car un chant que les jeunes aiment attire davantage de monde à la messe et la rend plus vivante pour toute la paroisse', false), (1, 'Il le remercie, puis explique que la liturgie est reçue de l’Église et que personne, même un prêtre, ne la modifie de sa propre initiative ; les choix prévus se préparent avec le prêtre', true), (2, 'Il lui conseille d’aller proposer lui-même le changement au prêtre pendant l’homélie, devant toute l’assemblée, pour que chacun en profite', false), (3, 'Il répond que les servants sont libres d’adapter la messe, puisque la liturgie appartient avant tout à la communauté locale qui la célèbre', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-14', (select id from public.categories where slug = 'role-servant'), 'single', 'expert', 'En préparant l’autel, KESSE HANS constate qu’il ne reste plus de vin de messe. Il propose de verser une boisson sucrée de la sacristie. Que répond Respo KESSE CHRIST ?', 'Pour l’Eucharistie, on utilise du pain de froment et du vin naturel tiré de la vigne, non altéré. On ne remplace pas par une autre boisson. On prévient le prêtre qui décide de la suite.', 'Code de droit canonique, can. 924 §§ 2-3', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Canon cité de mémoire : à vérifier. Dispositions particulières sur le « moût » : à voir avec l’évêque.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, '« Non : seul du vin de raisin naturel et pur peut servir ; on prévient le prêtre qui décidera de la suite »', true), (1, '« Oui, une boisson sucrée à base de raisin fera très bien l’affaire pour cette messe, personne ne verra la différence »', false), (2, '« Oui, on peut utiliser de l’eau seule, puisque l’eau est déjà présente à l’autel avec le vin pour le mélange »', false), (3, '« Oui, tout liquide de couleur rouge peut convenir, le plus important est l’intention de celui qui célèbre »', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('ROL-15', (select id from public.categories where slug = 'role-servant'), 'single', 'expert', 'PAPA BASSOLE souhaite filmer son fils BASSOLE WILLIAMS pendant le service à l’autel et en parle à Respo OGOU VIANNEY. Que répond-il ?', 'Aucune règle universelle précise ne tranche tous les cas : photos et vidéos pendant la messe sont encadrées par le curé, selon les consignes locales, pour préserver le recueillement. Le responsable renvoie donc au curé.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Question d’usage local : consigne de la paroisse et du diocèse à préciser.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Il répond oui, et recommande de filmer toute la messe de très près pour garder un beau souvenir de ce moment de service', false), (1, 'Il répond que c’est interdit partout et en toutes circonstances, sans autre explication et sans en parler au curé', false), (2, 'Il répond que cela ne regarde que les servants et qu’aucune autorisation n’est nécessaire pour filmer pendant la messe', false), (3, 'Il l’invite à s’adresser au curé, car les consignes de la paroisse et du diocèse encadrent photos et vidéos pendant la messe', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-01', (select id from public.categories where slug = 'culture-catholique'), 'single', 'debutant', 'Combien y a-t-il de sacrements dans l’Église catholique ?', 'Les sept sacrements sont : le baptême, la confirmation, l’eucharistie, la pénitence (réconciliation), l’onction des malades, l’ordre et le mariage.', 'Catéchisme de l’Église catholique, n° 1113', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Numéro CEC cité de mémoire : à vérifier.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Trois', false), (1, 'Sept', true), (2, 'Cinq', false), (3, 'Douze', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-02', (select id from public.categories where slug = 'culture-catholique'), 'single', 'debutant', 'Qui est le chef visible de l’Église catholique ?', 'Le pape, évêque de Rome et successeur de saint Pierre, est le chef visible de l’Église catholique.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Contenu de démonstration : à valider par un responsable compétent (curé, responsable diocésain de la liturgie).', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le pape, évêque de Rome', true), (1, 'Le cardinal de la ville', false), (2, 'Le doyen de la paroisse', false), (3, 'Le président de la Conférence des évêques', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-03', (select id from public.categories where slug = 'culture-catholique'), 'true_false', 'debutant', 'Jésus a lui-même enseigné le Notre Père à ses disciples.', 'Les évangiles de Matthieu et de Luc rapportent que Jésus a appris à prier à ses disciples avec le Notre Père.', 'Mt 6,9-13 ; Lc 11,2-4', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Références bibliques à vérifier dans la traduction utilisée.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Vrai', true), (1, 'Faux', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-04', (select id from public.categories where slug = 'culture-catholique'), 'multiple', 'intermediaire', 'Quels sont les trois sacrements de l’initiation chrétienne ?', 'Le baptême, la confirmation et l’eucharistie sont les sacrements de l’initiation chrétienne : ils font entrer dans la vie du Christ et dans l’Église.', 'Catéchisme de l’Église catholique, n° 1212', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Numéro CEC cité de mémoire : à vérifier.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le baptême', true), (1, 'La confirmation', true), (2, 'L’eucharistie', true), (3, 'Le mariage', false), (4, 'L’onction des malades', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-05', (select id from public.categories where slug = 'culture-catholique'), 'single', 'intermediaire', 'Quelles sont les trois vertus théologales ?', 'La foi, l’espérance et la charité sont dites « théologales » parce qu’elles viennent de Dieu et conduisent à Dieu.', '1 Co 13,13', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Référence biblique à vérifier dans la traduction utilisée.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'La force, la justice et la prudence', false), (1, 'La foi, l’espérance et la charité', true), (2, 'L’humilité, l’obéissance et la patience', false), (3, 'La prière, le jeûne et l’aumône', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-06', (select id from public.categories where slug = 'culture-catholique'), 'single', 'intermediaire', 'Quel jeune martyr romain est souvent proposé comme modèle et patron des servants de messe ?', 'Saint Tarcisius, jeune chrétien des premiers siècles, est la figure du servant qui protège l’Eucharistie. Il est souvent invoqué par les servants de messe.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Patronage traditionnel (d’autres saints sont aussi invoqués) : à confirmer avec le diocèse.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Saint Tarcisius', true), (1, 'Saint Paul', false), (2, 'Saint Augustin', false), (3, 'Saint François d’Assise', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-07', (select id from public.categories where slug = 'culture-catholique'), 'single', 'intermediaire', 'Saint Augustin, évêque d’Hippone et grand docteur de l’Église, était originaire de quel continent ?', 'Saint Augustin (354-430) est né en Afrique du Nord, dans l’actuelle Algérie, et fut évêque d’Hippone. Ses écrits, comme les Confessions, ont profondément marqué l’Église.', null, false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Repère historique : à confirmer par le formateur.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'L’Europe du Nord', false), (1, 'L’Asie', false), (2, 'L’Amérique', false), (3, 'L’Afrique', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-08', (select id from public.categories where slug = 'culture-catholique'), 'single', 'avance', 'Quel édifice de Côte d’Ivoire, consacré en 1990 par le pape Jean-Paul II, est l’un des plus grands lieux de culte chrétiens du monde ?', 'La basilique Notre-Dame de la Paix de Yamoussoukro a été consacrée par Jean-Paul II le 10 septembre 1990.', 'Jean-Paul II, homélie de dédicace, Yamoussoukro, 10 septembre 1990 (vatican.va)', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Fait confirmé par recherche en ligne ; à confirmer par un responsable local.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'La basilique Notre-Dame d’Afrique d’Alger', false), (1, 'La basilique du Sacré-Cœur de Montmartre', false), (2, 'La basilique Notre-Dame de la Paix de Yamoussoukro', true), (3, 'La cathédrale de Cologne', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-09', (select id from public.categories where slug = 'culture-catholique'), 'single', 'avance', 'Quel archevêque d’Abidjan est devenu en 1983 le premier cardinal ivoirien ?', 'Mgr Bernard Yago, archevêque d’Abidjan de 1960 à 1994, a été créé cardinal par Jean-Paul II en 1983. D’autres cardinaux ivoiriens lui ont succédé, comme Mgr Agré (2001) et Mgr Kutwa (2014).', 'Pape Jean-Paul II, consistoire du 2 février 1983', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Fait confirmé par recherche en ligne ; à confirmer par un responsable local.', true, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Mgr Bernard Agré', false), (1, 'Mgr Bernard Yago', true), (2, 'Mgr Jean-Pierre Kutwa', false), (3, 'Mgr Joseph Spiteri', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-10', (select id from public.categories where slug = 'culture-catholique'), 'single', 'avance', 'Quel concile du XXᵉ siècle a lancé la grande réforme de la liturgie avec la constitution Sacrosanctum Concilium ?', 'Le concile Vatican II (1962-1965) a promulgué en 1963 la constitution sur la sainte liturgie, Sacrosanctum Concilium.', 'Concile Vatican II, constitution Sacrosanctum Concilium (4 décembre 1963)', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Date citée de mémoire : à vérifier.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Le concile Vatican II', true), (1, 'Le concile de Trente', false), (2, 'Le concile de Nicée', false), (3, 'Le concile Vatican I', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-11', (select id from public.categories where slug = 'culture-catholique'), 'multiple', 'avance', 'Quels adjectifs qualifient l’Église dans le Credo de Nicée-Constantinople ?', 'Dans le Credo, on confesse « l’Église une, sainte, catholique et apostolique » : ce sont les quatre notes (marques) de l’Église.', 'Catéchisme de l’Église catholique, n° 811', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Numéro CEC cité de mémoire : à vérifier.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Éternelle', false), (1, 'Souveraine', false), (2, 'Apostolique', true), (3, 'Catholique', true), (4, 'Sainte', true), (5, 'Une', true)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-12', (select id from public.categories where slug = 'culture-catholique'), 'single', 'expert', 'Lors d’une catéchèse, MASCO DADJI demande pourquoi l’on dit que l’Eucharistie est « source et sommet de toute la vie chrétienne ». Quelle réponse de Respo DJAMA CHRIST est exacte ?', 'L’Eucharistie est « source et sommet de toute la vie chrétienne » : tous les sacrements et les œuvres de l’Église s’y rattachent. Le Christ y est réellement présent, avec son Corps et son Sang.', 'Concile Vatican II, Lumen gentium, n° 11 ; Catéchisme de l’Église catholique, n° 1324', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Références citées de mémoire : à vérifier.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Parce que c’est la prière la plus longue de la semaine, celle qui rassemble toutes les autres prières de l’Église en un seul temps', false), (1, 'Parce que le prêtre y parle plus que dans les autres sacrements de l’Église et qu’il y donne le plus long enseignement', false), (2, 'Parce que toute la vie chrétienne en découle et y conduit : dans l’Eucharistie, le Christ lui-même est présent et se donne', true), (3, 'Parce que c’est un simple symbole du repas de Jésus avec ses disciples, sans présence réelle du Christ dans le pain et le vin', false)) as v(position, label, is_correct);
with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values ('CUL-13', (select id from public.categories where slug = 'culture-catholique'), 'single', 'expert', 'OGOU SWAGGY demande à Respo KESSE CHRIST ce que l’Église demande avant la communion à propos de la nourriture. Quelle réponse est exacte ?', 'Le jeûne eucharistique est d’au moins une heure avant la communion, sans compter l’eau ni les médicaments. Des dispenses existent pour les personnes âgées ou malades.', 'Code de droit canonique, can. 919 § 1', false, 'a_valider', 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel. Canon cité de mémoire : à vérifier.', false, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values (0, 'Il faut jeûner de toute nourriture depuis la veille au soir pour pouvoir communier, comme l’Église le demandait autrefois à tous', false), (1, 'On s’abstient de toute nourriture et boisson au moins une heure avant la communion, à l’exception de l’eau et des médicaments', true), (2, 'Il n’y a aucune règle : on peut manger et boire à sa guise jusqu’au moment même où l’on s’avance pour la communion', false), (3, 'On doit s’abstenir de tout liquide, même de l’eau et des médicaments, pendant plusieurs heures avant de recevoir la communion', false)) as v(position, label, is_correct);

-- Actualité de lancement (véridique : la version de démonstration vient d'être mise en ligne)
insert into public.news_posts (title, body)
select 'Version de démonstration en ligne', 'Le Quiz Servant de messe est ouvert en version de démonstration. Les questions sont en cours de validation par des responsables compétents : certaines peuvent encore évoluer.'
where not exists (select 1 from public.news_posts where title = 'Version de démonstration en ligne');

commit;
