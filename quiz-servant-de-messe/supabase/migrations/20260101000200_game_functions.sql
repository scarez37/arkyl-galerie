-- =============================================================================
--  QUIZ SERVANT DE MESSE — 3/6 : logique de jeu côté serveur
-- =============================================================================
--  Le serveur :
--   • tire les questions, une par une, SANS révéler les bonnes réponses ;
--   • mesure lui-même le temps de réponse (le navigateur ne peut pas tricher sur le chrono) ;
--   • vérifie la réponse et calcule les points avec les règles figées au démarrage ;
--   • n'enregistre un score « officiel » que pour une partie terminée, par ce chemin-là.
--
--  Règles de points (modifiables par l'administrateur dans app_settings) :
--   • bonne réponse : points_correct (10 par défaut)
--   • bonus de rapidité : jusqu'à speed_bonus_max (5 par défaut), proportionnel au temps restant
--   • mauvaise réponse, absence de réponse ou réponse hors délai : 0 point
--   • question à choix multiples : il faut cocher EXACTEMENT les bonnes propositions
--
--  Codes d'erreur renvoyés (messages techniques traduits par l'interface) :
--   not_authenticated, game_not_found, game_not_active, game_incomplete, already_answered,
--   invalid_option, too_many_options, no_questions, invalid_difficulty, competition_*, ...
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Interne : prépare la question courante d'une partie (démarre son chronomètre serveur)
-- ---------------------------------------------------------------------------
create or replace function public._serve_current_question(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  g public.games;
  gq public.game_questions;
  q public.questions;
  v_opts jsonb;
  v_remaining int;
  v_cat text;
begin
  select * into g from public.games where id = p_game_id;
  if not found or g.status <> 'in_progress' or g.current_position >= g.question_count then
    return null;
  end if;

  select * into gq from public.game_questions
   where game_id = g.id and position = g.current_position for update;

  if gq.served_at is null then
    update public.game_questions set served_at = now()
     where game_id = g.id and position = g.current_position
    returning served_at into gq.served_at;
  end if;

  select * into q from public.questions where id = gq.question_id;
  select name into v_cat from public.categories where id = q.category_id;

  -- Ordre des propositions : mélangé de façon stable pour une partie donnée (sauf vrai/faux)
  select jsonb_agg(
           jsonb_build_object('id', o.id, 'label', o.label)
           order by case when q.type = 'true_false' then lpad(o.position::text, 6, '0')
                         else md5(g.id::text || o.id::text) end)
    into v_opts
  from public.answer_options o
  where o.question_id = q.id;

  v_remaining := greatest(0, (g.time_limit_seconds * 1000
                  - floor(extract(epoch from (now() - gq.served_at)) * 1000))::int);

  return jsonb_build_object(
    'position', gq.position,
    'total', g.question_count,
    'id', q.id,
    'type', q.type,
    'statement', q.statement,
    'difficulty', q.difficulty,
    'category_name', v_cat,
    'options', coalesce(v_opts, '[]'::jsonb),
    'time_limit_seconds', g.time_limit_seconds,
    'remaining_ms', v_remaining,
    'score', g.score
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Interne : crée une partie + ses questions (utilisée par start_game et start_match)
-- ---------------------------------------------------------------------------
create or replace function public._create_game(
  p_user_id uuid,
  p_mode text,
  p_category_id uuid,
  p_difficulty text,
  p_question_ids uuid[],
  p_time_limit int,
  p_competition_id uuid,
  p_match_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  s public.app_settings;
  v_game_id uuid;
begin
  select * into s from public.app_settings where id = 1;
  insert into public.games (
    user_id, mode, category_id, difficulty, question_count, time_limit_seconds,
    points_correct, speed_bonus_max, competition_id, match_id
  ) values (
    p_user_id, p_mode, p_category_id, p_difficulty, cardinality(p_question_ids), p_time_limit,
    s.points_correct, s.speed_bonus_max, p_competition_id, p_match_id
  ) returning id into v_game_id;

  insert into public.game_questions (game_id, position, question_id)
  select v_game_id, t.ord - 1, t.qid
  from unnest(p_question_ids) with ordinality as t(qid, ord);

  return v_game_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Interne : tire des questions jouables au hasard
-- ---------------------------------------------------------------------------
create or replace function public._pick_questions(
  p_category_id uuid,
  p_difficulty text,
  p_count int
)
returns uuid[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  s public.app_settings;
  v_ids uuid[];
begin
  select * into s from public.app_settings where id = 1;
  select array_agg(t.id) into v_ids
  from (
    select q.id
    from public.questions q
    join public.categories c on c.id = q.category_id
    where q.is_active and c.is_active
      and (p_category_id is null or q.category_id = p_category_id)
      and (p_difficulty is null or q.difficulty = p_difficulty)
      and (not s.only_validated_questions or q.validation_status = 'valide')
    order by random()
    limit p_count
  ) t;
  return v_ids;
end;
$$;

-- ---------------------------------------------------------------------------
-- Démarrer une partie solo (ou une tentative de compétition)
-- ---------------------------------------------------------------------------
create or replace function public.start_game(
  p_category_id uuid default null,
  p_difficulty text default null,
  p_question_count int default null,
  p_time_limit int default null,
  p_competition_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  s public.app_settings;
  v_comp public.competitions;
  v_ids uuid[];
  v_limit int;
  v_game_id uuid;
  v_mode text := 'solo';
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_difficulty is not null and p_difficulty not in ('debutant', 'intermediaire', 'avance', 'expert') then
    raise exception 'invalid_difficulty';
  end if;
  select * into s from public.app_settings where id = 1;

  if p_competition_id is not null then
    select * into v_comp from public.competitions where id = p_competition_id and is_published;
    if not found then raise exception 'competition_not_found'; end if;
    if now() < v_comp.starts_at then raise exception 'competition_not_started'; end if;
    if now() > v_comp.ends_at then raise exception 'competition_ended'; end if;
    if (select count(*) from public.games where user_id = v_uid and competition_id = v_comp.id) >= v_comp.max_attempts then
      raise exception 'competition_attempts_exhausted';
    end if;
    select array_agg(question_id order by position) into v_ids
      from public.competition_questions where competition_id = v_comp.id;
    if v_ids is null then raise exception 'competition_has_no_questions'; end if;
    v_limit := v_comp.time_limit_seconds;
    p_category_id := v_comp.category_id;
    p_difficulty := v_comp.difficulty;
    v_mode := 'competition';
  else
    v_limit := least(greatest(coalesce(p_time_limit, s.default_time_limit), s.min_time_limit), s.max_time_limit);
    v_ids := public._pick_questions(
      p_category_id, p_difficulty,
      least(greatest(coalesce(p_question_count, s.default_question_count), 1), s.max_question_count));
    if v_ids is null then raise exception 'no_questions'; end if;
  end if;

  v_game_id := public._create_game(v_uid, v_mode, p_category_id, p_difficulty, v_ids, v_limit, p_competition_id, null);

  return jsonb_build_object(
    'game_id', v_game_id,
    'total', cardinality(v_ids),
    'time_limit_seconds', v_limit,
    'question', public._serve_current_question(v_game_id)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- État d'une partie : question courante (reprise après rechargement, question suivante)
-- ---------------------------------------------------------------------------
create or replace function public.get_game_state(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  g public.games;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into g from public.games where id = p_game_id and user_id = v_uid;
  if not found then raise exception 'game_not_found'; end if;

  return jsonb_build_object(
    'game_id', g.id,
    'status', g.status,
    'mode', g.mode,
    'total', g.question_count,
    'position', g.current_position,
    'score', g.score,
    'time_limit_seconds', g.time_limit_seconds,
    'question', case when g.status = 'in_progress' then public._serve_current_question(g.id) else null end
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Répondre à la question courante
--   p_option_ids vide = pas de réponse (temps écoulé) → 0 point
-- ---------------------------------------------------------------------------
create or replace function public.submit_answer(p_game_id uuid, p_option_ids uuid[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  g public.games;
  gq public.game_questions;
  q public.questions;
  v_sel uuid[];
  v_correct uuid[];
  v_elapsed_ms int;
  v_limit_ms int;
  v_late boolean;
  v_ok boolean;
  v_bonus int := 0;
  v_points int := 0;
  v_time_ms int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select * into g from public.games where id = p_game_id and user_id = v_uid for update;
  if not found then raise exception 'game_not_found'; end if;
  if g.status <> 'in_progress' then raise exception 'game_not_active'; end if;
  if g.current_position >= g.question_count then raise exception 'game_incomplete_finish_it'; end if;

  select * into gq from public.game_questions
   where game_id = g.id and position = g.current_position for update;
  if gq.served_at is null then raise exception 'question_not_served'; end if;
  if gq.answered_at is not null then raise exception 'already_answered'; end if;

  select * into q from public.questions where id = gq.question_id;

  -- Propositions : uniques et appartenant bien à cette question
  select coalesce(array_agg(distinct x order by x), '{}') into v_sel from unnest(coalesce(p_option_ids, '{}')) x;
  if exists (
    select 1 from unnest(v_sel) x
    where not exists (select 1 from public.answer_options o where o.id = x and o.question_id = q.id)
  ) then
    raise exception 'invalid_option';
  end if;
  if q.type in ('single', 'true_false') and cardinality(v_sel) > 1 then
    raise exception 'too_many_options';
  end if;

  select array_agg(id order by id) into v_correct
    from public.answer_options where question_id = q.id and is_correct;

  -- Chronomètre mesuré par le SERVEUR (tolérance de 1,5 s pour la latence réseau)
  v_limit_ms := g.time_limit_seconds * 1000;
  v_elapsed_ms := greatest(0, floor(extract(epoch from (now() - gq.served_at)) * 1000)::int);
  v_late := v_elapsed_ms > v_limit_ms + 1500;
  v_time_ms := least(v_elapsed_ms, v_limit_ms);

  v_ok := (not v_late) and cardinality(v_sel) > 0 and v_sel = v_correct;

  if v_ok then
    v_bonus := round(g.speed_bonus_max * greatest(0::numeric, 1 - v_time_ms::numeric / v_limit_ms))::int;
    v_points := g.points_correct + v_bonus;
  end if;

  update public.game_questions
     set answered_at = now(),
         selected_option_ids = case when v_late then '{}' else v_sel end,
         is_correct = v_ok,
         points = v_points,
         bonus = v_bonus,
         time_ms = v_time_ms
   where game_id = g.id and position = gq.position;

  update public.games
     set score = score + v_points,
         correct_count = correct_count + case when v_ok then 1 else 0 end,
         wrong_count = wrong_count + case when v_ok then 0 else 1 end,
         total_time_ms = total_time_ms + v_time_ms,
         current_position = current_position + 1
   where id = g.id
  returning * into g;

  if g.match_id is not null then
    update public.match_players
       set answered = g.current_position, score = g.score
     where match_id = g.match_id and user_id = g.user_id;
  end if;

  return jsonb_build_object(
    'is_correct', v_ok,
    'timed_out', v_late or cardinality(v_sel) = 0,
    'points', v_points,
    'bonus', v_bonus,
    'time_ms', v_time_ms,
    'correct_option_ids', to_jsonb(v_correct),
    'explanation', q.explanation,
    'reference', q.reference,
    'reference_verified', q.reference_verified,
    'local_adaptation', q.local_adaptation,
    'validation_status', q.validation_status,
    'is_demo', q.is_demo,
    'score', g.score,
    'position', gq.position,
    'total', g.question_count,
    'is_last', g.current_position >= g.question_count
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Terminer une partie : seule une partie entièrement jouée est comptabilisée
-- ---------------------------------------------------------------------------
create or replace function public.finish_game(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  g public.games;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into g from public.games where id = p_game_id and user_id = v_uid for update;
  if not found then raise exception 'game_not_found'; end if;
  if g.status = 'abandoned' then raise exception 'game_not_active'; end if;

  if g.status = 'in_progress' then
    if g.current_position < g.question_count then
      raise exception 'game_incomplete';
    end if;
    update public.games set status = 'completed', finished_at = now()
     where id = g.id returning * into g;

    if g.match_id is not null then
      update public.match_players set finished = true, answered = g.question_count, score = g.score
       where match_id = g.match_id and user_id = g.user_id;
      update public.matches set status = 'finished', finished_at = now()
       where id = g.match_id and status = 'playing'
         and not exists (select 1 from public.match_players mp where mp.match_id = g.match_id and not mp.finished);
    end if;
  end if;

  return jsonb_build_object(
    'game_id', g.id,
    'mode', g.mode,
    'score', g.score,
    'correct_count', g.correct_count,
    'wrong_count', g.wrong_count,
    'question_count', g.question_count,
    'percent', round(g.correct_count * 100.0 / nullif(g.question_count, 0), 1),
    'total_time_ms', g.total_time_ms,
    'max_score', g.question_count * (g.points_correct + g.speed_bonus_max),
    'match_id', g.match_id,
    'competition_id', g.competition_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Abandonner une partie en cours (non comptabilisée)
-- ---------------------------------------------------------------------------
create or replace function public.abandon_game(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  update public.games set status = 'abandoned', finished_at = now()
   where id = p_game_id and user_id = auth.uid() and status = 'in_progress';
end;
$$;

-- ---------------------------------------------------------------------------
-- Correction détaillée d'une partie terminée (questions, réponses, explications)
-- ---------------------------------------------------------------------------
create or replace function public.get_game_review(p_game_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  g public.games;
  v_questions jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into g from public.games where id = p_game_id and (user_id = v_uid or public.is_admin());
  if not found then raise exception 'game_not_found'; end if;
  if g.status <> 'completed' then raise exception 'game_not_completed'; end if;

  select jsonb_agg(
    jsonb_build_object(
      'position', gq.position,
      'question_id', q.id,
      'type', q.type,
      'difficulty', q.difficulty,
      'statement', q.statement,
      'explanation', q.explanation,
      'reference', q.reference,
      'reference_verified', q.reference_verified,
      'local_adaptation', q.local_adaptation,
      'validation_status', q.validation_status,
      'is_demo', q.is_demo,
      'is_correct', coalesce(gq.is_correct, false),
      'points', gq.points,
      'bonus', gq.bonus,
      'time_ms', gq.time_ms,
      'options', (
        select jsonb_agg(jsonb_build_object(
                 'id', o.id, 'label', o.label, 'is_correct', o.is_correct,
                 'selected', o.id = any (gq.selected_option_ids)) order by o.position)
        from public.answer_options o where o.question_id = q.id)
    ) order by gq.position)
  into v_questions
  from public.game_questions gq
  join public.questions q on q.id = gq.question_id
  where gq.game_id = g.id;

  return jsonb_build_object(
    'game', jsonb_build_object(
      'id', g.id, 'mode', g.mode, 'score', g.score,
      'correct_count', g.correct_count, 'wrong_count', g.wrong_count,
      'question_count', g.question_count,
      'percent', round(g.correct_count * 100.0 / nullif(g.question_count, 0), 1),
      'total_time_ms', g.total_time_ms, 'difficulty', g.difficulty,
      'category_id', g.category_id, 'finished_at', g.finished_at,
      'match_id', g.match_id, 'competition_id', g.competition_id,
      'max_score', g.question_count * (g.points_correct + g.speed_bonus_max)),
    'questions', coalesce(v_questions, '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Nombre de questions jouables par catégorie et par niveau (public)
-- ---------------------------------------------------------------------------
create or replace function public.get_category_counts()
returns table (category_id uuid, difficulty text, question_count bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select q.category_id, q.difficulty, count(*)
  from public.questions q
  join public.categories c on c.id = q.category_id and c.is_active
  where q.is_active
    and (not (select only_validated_questions from public.app_settings where id = 1) or q.validation_status = 'valide')
  group by q.category_id, q.difficulty
$$;

-- ---------------------------------------------------------------------------
-- Pseudonyme disponible ? (utilisé à l'inscription ; ne révèle rien d'autre)
-- ---------------------------------------------------------------------------
create or replace function public.is_pseudo_available(p_pseudo text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_pseudo ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9_.-]{3,20}$'
     and not exists (select 1 from public.profiles where lower(pseudo) = lower(p_pseudo))
$$;

-- ---------------------------------------------------------------------------
-- Historique des parties et statistiques personnelles
-- ---------------------------------------------------------------------------
create or replace function public.get_my_history(p_limit int default 20, p_offset int default 0)
returns table (
  game_id uuid, mode text, category_name text, difficulty text, score int,
  correct_count int, wrong_count int, question_count int, total_time_ms bigint, finished_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select g.id, g.mode, c.name, g.difficulty, g.score, g.correct_count, g.wrong_count,
         g.question_count, g.total_time_ms, g.finished_at
  from public.games g
  left join public.categories c on c.id = g.category_id
  where g.user_id = auth.uid() and g.status = 'completed'
  order by g.finished_at desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
$$;

create or replace function public.get_my_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_totals jsonb;
  v_cats jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select jsonb_build_object(
    'games_played', count(*),
    'total_points', coalesce(sum(score), 0),
    'total_correct', coalesce(sum(correct_count), 0),
    'total_wrong', coalesce(sum(wrong_count), 0),
    'avg_percent', coalesce(round(avg(correct_count * 100.0 / nullif(question_count, 0)), 1), 0),
    'best_score', coalesce(max(score), 0),
    'total_time_ms', coalesce(sum(total_time_ms), 0)
  ) into v_totals
  from public.games where user_id = v_uid and status = 'completed';

  select coalesce(jsonb_agg(jsonb_build_object(
           'category_id', t.category_id, 'name', t.name, 'games', t.games, 'avg_percent', t.avg_percent)
         order by t.avg_percent desc), '[]'::jsonb)
    into v_cats
  from (
    select g.category_id, c.name, count(*) as games,
           round(avg(g.correct_count * 100.0 / nullif(g.question_count, 0)), 1) as avg_percent
    from public.games g join public.categories c on c.id = g.category_id
    where g.user_id = v_uid and g.status = 'completed'
    group by g.category_id, c.name
  ) t;

  return v_totals || jsonb_build_object('by_category', v_cats);
end;
$$;

-- ---------------------------------------------------------------------------
-- Supprimer mon compte et toutes mes données (droit à l'effacement)
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if public.is_admin() and (select count(*) from public.profiles where role = 'admin') <= 1 then
    raise exception 'last_admin';
  end if;
  delete from auth.users where id = v_uid;   -- supprime en cascade le profil, les parties, etc.
end;
$$;

-- Les droits d'exécution de ces fonctions sont centralisés dans la migration 6 (liste blanche).
