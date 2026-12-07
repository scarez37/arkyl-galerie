-- =============================================================================
--  QUIZ SERVANT DE MESSE — 4/6 : classements, récompenses, compétitions, duels/équipes
-- =============================================================================
--  Règles publiques et transparentes :
--   • Classement général / hebdomadaire / mensuel / par catégorie :
--       total des points des parties TERMINÉES (score calculé par le serveur).
--       Semaine = lundi 00:00 (UTC) → maintenant ; mois = 1er du mois 00:00 (UTC) → maintenant.
--       Égalité : meilleur pourcentage de réussite, puis moins de parties jouées.
--       Une partie sans catégorie (« toutes catégories ») compte pour le classement général,
--       mais pas pour un classement par catégorie.
--   • Classement des paroisses : uniquement les joueurs qui ont choisi de rendre leur
--       paroisse publique ; une paroisse n'apparaît qu'à partir de 2 joueurs ;
--       score = moyenne des points par joueur.
--   • Vie privée : seuls le pseudonyme et (avec consentement) la paroisse sont exposés.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Interne : classement brut (avec user_id), jamais exposé directement
-- ---------------------------------------------------------------------------
create or replace function public._leaderboard_rows(p_period text, p_category_id uuid)
returns table (
  user_id uuid, rank bigint, total_points bigint, games_played bigint,
  avg_percent numeric, best_score int
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_since timestamptz;
begin
  p_period := coalesce(p_period, 'all');
  if p_period not in ('all', 'week', 'month') then
    raise exception 'invalid_period';
  end if;
  v_since := case p_period
    when 'week' then date_trunc('week', now())
    when 'month' then date_trunc('month', now())
    else '-infinity'::timestamptz end;

  return query
  with agg as (
    select g.user_id as uid,
           sum(g.score)::bigint as pts,
           count(*)::bigint as played,
           round(avg(g.correct_count * 100.0 / nullif(g.question_count, 0)), 1) as pct,
           max(g.score) as best
    from public.games g
    where g.status = 'completed'
      and g.finished_at >= v_since
      and (p_category_id is null or g.category_id = p_category_id)
    group by g.user_id
  )
  select a.uid,
         rank() over (order by a.pts desc, a.pct desc, a.played asc),
         a.pts, a.played, a.pct, a.best
  from agg a;
end;
$$;

create or replace function public.get_leaderboard(
  p_period text default 'all',
  p_category_id uuid default null,
  p_limit int default 20
)
returns table (
  rank bigint, pseudo text, parish text, total_points bigint, games_played bigint,
  avg_percent numeric, best_score int, is_me boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.rank, p.pseudo,
         case when p.show_parish_public then p.parish end,
         r.total_points, r.games_played, r.avg_percent, r.best_score,
         (r.user_id = auth.uid())
  from public._leaderboard_rows(p_period, p_category_id) r
  join public.profiles p on p.id = r.user_id
  order by r.rank, p.pseudo
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

create or replace function public.get_my_rank(p_period text default 'all', p_category_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_total bigint;
  r record;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select count(*) into v_total from public._leaderboard_rows(p_period, p_category_id);
  select * into r from public._leaderboard_rows(p_period, p_category_id) where user_id = v_uid;
  return jsonb_build_object(
    'rank', case when found then r.rank else null end,
    'total_players', v_total,
    'total_points', case when found then r.total_points else 0 end
  );
end;
$$;

create or replace function public.get_parish_leaderboard(p_period text default 'all', p_limit int default 20)
returns table (rank bigint, parish text, players bigint, avg_points numeric, total_points bigint, avg_percent numeric)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with per_parish as (
    select nullif(lower(regexp_replace(btrim(p.parish), '\s+', ' ', 'g')), '') as parish_key,
           mode() within group (order by p.parish) as parish_name,
           count(*) as players,
           round(avg(r.total_points), 1) as avg_points,
           sum(r.total_points)::bigint as total_points,
           round(avg(r.avg_percent), 1) as avg_percent
    from public._leaderboard_rows(p_period, null) r
    join public.profiles p on p.id = r.user_id
    where p.show_parish_public and p.parish is not null and btrim(p.parish) <> ''
    group by 1
    having count(*) >= 2
  )
  select rank() over (order by avg_points desc, players desc), parish_name, players, avg_points, total_points, avg_percent
  from per_parish
  order by 1, 2
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

-- ---------------------------------------------------------------------------
-- Interne : classement d'une compétition (meilleure tentative de chaque joueur)
--   Tri : score décroissant, puis temps total croissant (le plus rapide l'emporte).
-- ---------------------------------------------------------------------------
create or replace function public._competition_ranking(p_competition_id uuid)
returns table (user_id uuid, rank bigint, best_score int, best_time_ms bigint, attempts bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with best as (
    select distinct on (g.user_id) g.user_id as uid, g.score, g.total_time_ms
    from public.games g
    where g.competition_id = p_competition_id and g.status = 'completed'
    order by g.user_id, g.score desc, g.total_time_ms asc
  ), tries as (
    select g.user_id as uid, count(*) as n
    from public.games g
    where g.competition_id = p_competition_id and g.status = 'completed'
    group by g.user_id
  )
  select b.uid,
         rank() over (order by b.score desc, b.total_time_ms asc),
         b.score, b.total_time_ms, t.n
  from best b join tries t on t.uid = b.uid
$$;

-- ---------------------------------------------------------------------------
-- Récompenses virtuelles — critères précis, calculés par la base
--   « Partie valide » = partie terminée de 5 questions ou plus (sauf Débutant).
--   Niveaux « avancés » = Tarcisius (avance) et Saint Augustin (expert).
-- ---------------------------------------------------------------------------
create or replace function public.get_my_badges()
returns table (code text, name text, criteria text, earned boolean, progress int, target int)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_any int;
  v_valid int;
  v_valid_pct numeric;
  v_adv80 int;
  v_adv90 int;
  v_adv90_cats int;
  v_champ int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select count(*) into v_any from public.games where user_id = v_uid and status = 'completed';

  select count(*), coalesce(avg(correct_count * 100.0 / question_count), 0)
    into v_valid, v_valid_pct
  from public.games
  where user_id = v_uid and status = 'completed' and question_count >= 5;

  select count(*) filter (where correct_count * 100.0 / question_count >= 80),
         count(*) filter (where correct_count * 100.0 / question_count >= 90),
         count(distinct category_id) filter (where correct_count * 100.0 / question_count >= 90)
    into v_adv80, v_adv90, v_adv90_cats
  from public.games
  where user_id = v_uid and status = 'completed'
    and difficulty in ('avance', 'expert') and question_count >= 10;

  select count(*) into v_champ
  from public.competitions c
  where c.is_published and c.ends_at < now()
    and (select count(*) from public._competition_ranking(c.id)) >= 3
    and exists (select 1 from public._competition_ranking(c.id) r where r.user_id = v_uid and r.rank = 1);

  return query values
    ('debutant'::text, 'Débutant'::text,
      'Terminer 1 partie.'::text,
      v_any >= 1, least(v_any, 1), 1),
    ('servant_applique', 'Servant appliqué',
      'Terminer 10 parties d''au moins 5 questions, avec 60 % de réussite en moyenne sur ces parties.',
      v_valid >= 10 and v_valid_pct >= 60, least(v_valid, 10), 10),
    ('expert_liturgique', 'Expert liturgique',
      'Obtenir au moins 80 % de réussite sur 5 parties d''au moins 10 questions aux niveaux Tarcisius ou Saint Augustin.',
      v_adv80 >= 5, least(v_adv80, 5), 5),
    ('maitre_liturgie', 'Maître de la liturgie',
      'Obtenir au moins 90 % de réussite sur 10 parties d''au moins 10 questions aux niveaux Tarcisius ou Saint Augustin, couvrant au moins 5 catégories différentes.',
      v_adv90 >= 10 and v_adv90_cats >= 5, least(v_adv90, 10), 10),
    ('champion', 'Champion du quiz',
      'Terminer 1er d''un championnat clôturé réunissant au moins 3 participants.',
      v_champ >= 1, least(v_champ, 1), 1);
end;
$$;

-- ---------------------------------------------------------------------------
-- Compétitions (côté joueurs)
-- ---------------------------------------------------------------------------
create or replace function public.list_competitions()
returns table (
  id uuid, title text, description text, category_id uuid, category_name text, difficulty text,
  question_count int, time_limit_seconds int, starts_at timestamptz, ends_at timestamptz,
  max_attempts int, state text, participants bigint, my_attempts bigint
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, c.title, c.description, c.category_id, cat.name, c.difficulty,
         c.question_count, c.time_limit_seconds, c.starts_at, c.ends_at, c.max_attempts,
         case when now() < c.starts_at then 'upcoming'
              when now() > c.ends_at then 'ended'
              else 'live' end,
         (select count(distinct g.user_id) from public.games g
           where g.competition_id = c.id and g.status = 'completed'),
         case when auth.uid() is null then 0
              else (select count(*) from public.games g where g.competition_id = c.id and g.user_id = auth.uid()) end
  from public.competitions c
  left join public.categories cat on cat.id = c.category_id
  where c.is_published
  order by case when now() between c.starts_at and c.ends_at then 0
                when now() < c.starts_at then 1 else 2 end,
           c.starts_at desc
$$;

create or replace function public.get_competition_ranking(p_competition_id uuid, p_limit int default 50)
returns table (
  rank bigint, pseudo text, parish text, best_score int, best_time_ms bigint, attempts bigint, is_me boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.rank, p.pseudo, case when p.show_parish_public then p.parish end,
         r.best_score, r.best_time_ms, r.attempts, (r.user_id = auth.uid())
  from public.competitions c
  cross join lateral public._competition_ranking(c.id) r
  join public.profiles p on p.id = r.user_id
  where c.id = p_competition_id and c.is_published
  order by r.rank, r.best_time_ms, p.pseudo
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

create or replace function public.get_competition_parish_ranking(p_competition_id uuid)
returns table (rank bigint, parish text, players bigint, avg_best_score numeric)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with per_parish as (
    select nullif(lower(regexp_replace(btrim(p.parish), '\s+', ' ', 'g')), '') as parish_key,
           mode() within group (order by p.parish) as parish_name,
           count(*) as players,
           round(avg(r.best_score), 1) as avg_best_score
    from public.competitions c
    cross join lateral public._competition_ranking(c.id) r
    join public.profiles p on p.id = r.user_id
    where c.id = p_competition_id and c.is_published
      and p.show_parish_public and p.parish is not null and btrim(p.parish) <> ''
    group by 1
    having count(*) >= 2
  )
  select rank() over (order by avg_best_score desc, players desc), parish_name, players, avg_best_score
  from per_parish
  order by 1, 2
$$;

-- ---------------------------------------------------------------------------
-- Duel et équipes : salon (lobby) avec code à partager, mêmes questions pour tous
-- ---------------------------------------------------------------------------
create or replace function public.create_match(
  p_mode text,
  p_category_id uuid default null,
  p_difficulty text default null,
  p_question_count int default null,
  p_time_limit int default null,
  p_title text default null,
  p_team_names text[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  s public.app_settings;
  v_ids uuid[];
  v_count int;
  v_limit int;
  v_code text;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_match_id uuid;
  v_first_team uuid;
  v_name text;
  i int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_mode not in ('duel', 'team') then raise exception 'invalid_mode'; end if;
  if p_difficulty is not null and p_difficulty not in ('debutant', 'intermediaire', 'avance', 'expert') then
    raise exception 'invalid_difficulty';
  end if;
  if p_mode = 'team' and (p_team_names is null or cardinality(p_team_names) not between 2 and 6) then
    raise exception 'invalid_teams';
  end if;
  if (select count(*) from public.matches where host_id = v_uid and status in ('lobby', 'playing')) >= 10 then
    raise exception 'too_many_matches';
  end if;

  select * into s from public.app_settings where id = 1;
  v_count := least(greatest(coalesce(p_question_count, s.default_question_count), 1), s.max_question_count);
  v_limit := least(greatest(coalesce(p_time_limit, s.default_time_limit), s.min_time_limit), s.max_time_limit);
  v_ids := public._pick_questions(p_category_id, p_difficulty, v_count);
  if v_ids is null then raise exception 'no_questions'; end if;

  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.matches where code = v_code);
  end loop;

  insert into public.matches (code, mode, title, host_id, category_id, difficulty, question_count, time_limit_seconds)
  values (v_code, p_mode, nullif(left(btrim(coalesce(p_title, '')), 80), ''), v_uid,
          p_category_id, p_difficulty, cardinality(v_ids), v_limit)
  returning id into v_match_id;

  insert into public.match_questions (match_id, position, question_id)
  select v_match_id, t.ord - 1, t.qid from unnest(v_ids) with ordinality as t(qid, ord);

  if p_mode = 'team' then
    i := 0;
    foreach v_name in array p_team_names loop
      insert into public.match_teams (match_id, name, position)
      values (v_match_id, btrim(v_name), i)
      returning id into v_first_team;
      if i = 0 then
        insert into public.match_players (match_id, user_id, team_id) values (v_match_id, v_uid, v_first_team);
      end if;
      i := i + 1;
    end loop;
  else
    insert into public.match_players (match_id, user_id) values (v_match_id, v_uid);
  end if;

  return jsonb_build_object('match_id', v_match_id, 'code', v_code);
end;
$$;

create or replace function public.join_match(p_code text, p_team_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  m public.matches;
  v_players int;
  v_team uuid := p_team_id;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into m from public.matches where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'match_not_found'; end if;

  if exists (select 1 from public.match_players where match_id = m.id and user_id = v_uid) then
    return jsonb_build_object('match_id', m.id);   -- déjà dans le salon
  end if;
  if m.status <> 'lobby' then raise exception 'match_not_open'; end if;

  select count(*) into v_players from public.match_players where match_id = m.id;
  if m.mode = 'duel' and v_players >= 2 then raise exception 'match_full'; end if;
  if m.mode = 'team' and v_players >= 40 then raise exception 'match_full'; end if;

  if m.mode = 'team' then
    if v_team is null then
      select t.id into v_team from public.match_teams t
       where t.match_id = m.id
       order by (select count(*) from public.match_players mp where mp.team_id = t.id), t.position
       limit 1;
    elsif not exists (select 1 from public.match_teams where id = v_team and match_id = m.id) then
      raise exception 'invalid_team';
    end if;
  else
    v_team := null;
  end if;

  insert into public.match_players (match_id, user_id, team_id) values (m.id, v_uid, v_team);
  return jsonb_build_object('match_id', m.id);
end;
$$;

create or replace function public.choose_team(p_match_id uuid, p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.matches where id = p_match_id and mode = 'team' and status = 'lobby') then
    raise exception 'match_not_open';
  end if;
  if not exists (select 1 from public.match_teams where id = p_team_id and match_id = p_match_id) then
    raise exception 'invalid_team';
  end if;
  update public.match_players set team_id = p_team_id
   where match_id = p_match_id and user_id = auth.uid();
  if not found then raise exception 'not_in_match'; end if;
end;
$$;

create or replace function public.leave_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.matches;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match_not_found'; end if;
  if m.status <> 'lobby' then raise exception 'match_not_open'; end if;
  if m.host_id = auth.uid() then
    update public.matches set status = 'cancelled', finished_at = now() where id = m.id;
  else
    delete from public.match_players where match_id = m.id and user_id = auth.uid();
  end if;
end;
$$;

create or replace function public.start_match(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  m public.matches;
  v_ids uuid[];
  v_game uuid;
  r record;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match_not_found'; end if;
  if m.host_id <> v_uid then raise exception 'forbidden'; end if;
  if m.status <> 'lobby' then raise exception 'match_not_open'; end if;

  if m.mode = 'duel' then
    if (select count(*) from public.match_players where match_id = m.id) <> 2 then
      raise exception 'duel_needs_two_players';
    end if;
  else
    if exists (select 1 from public.match_players where match_id = m.id and team_id is null) then
      raise exception 'player_without_team';
    end if;
    if (select count(distinct team_id) from public.match_players where match_id = m.id) < 2 then
      raise exception 'teams_need_players';
    end if;
  end if;

  select array_agg(question_id order by position) into v_ids
    from public.match_questions where match_id = m.id;

  for r in select user_id from public.match_players where match_id = m.id loop
    v_game := public._create_game(r.user_id, m.mode, m.category_id, m.difficulty, v_ids,
                                  m.time_limit_seconds, null, m.id);
    update public.match_players set game_id = v_game where match_id = m.id and user_id = r.user_id;
  end loop;

  update public.matches set status = 'playing', started_at = now() where id = m.id;
  return jsonb_build_object('match_id', m.id, 'status', 'playing');
end;
$$;

create or replace function public.get_match(p_match_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  m public.matches;
  v_players jsonb;
  v_teams jsonb;
  v_my_game uuid;
  v_my_team uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not public.is_match_member(p_match_id) then raise exception 'match_not_found'; end if;
  select * into m from public.matches where id = p_match_id;
  if not found then raise exception 'match_not_found'; end if;

  select game_id, team_id into v_my_game, v_my_team
    from public.match_players where match_id = m.id and user_id = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object(
           'pseudo', p.pseudo, 'is_me', mp.user_id = v_uid, 'is_host', mp.user_id = m.host_id,
           'team_id', mp.team_id, 'answered', mp.answered, 'score', mp.score, 'finished', mp.finished)
         order by mp.score desc, p.pseudo), '[]'::jsonb)
    into v_players
  from public.match_players mp join public.profiles p on p.id = mp.user_id
  where mp.match_id = m.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'name', t.name, 'position', t.position,
           'players', coalesce(x.players, 0),
           'total_score', coalesce(x.total_score, 0),
           'avg_score', coalesce(x.avg_score, 0),
           'finished', coalesce(x.finished, 0))
         order by t.position), '[]'::jsonb)
    into v_teams
  from public.match_teams t
  left join (
    select team_id, count(*) as players, sum(score) as total_score,
           round(avg(score), 1) as avg_score, count(*) filter (where finished) as finished
    from public.match_players where match_id = m.id group by team_id
  ) x on x.team_id = t.id
  where t.match_id = m.id;

  return jsonb_build_object(
    'id', m.id, 'code', m.code, 'mode', m.mode, 'title', m.title, 'status', m.status,
    'is_host', m.host_id = v_uid,
    'category_id', m.category_id, 'difficulty', m.difficulty,
    'question_count', m.question_count, 'time_limit_seconds', m.time_limit_seconds,
    'started_at', m.started_at, 'finished_at', m.finished_at,
    'my_game_id', v_my_game, 'my_team_id', v_my_team,
    'teams', v_teams, 'players', v_players
  );
end;
$$;

create or replace function public.list_my_matches()
returns table (match_id uuid, code text, mode text, title text, status text, created_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.id, m.code, m.mode, m.title, m.status, m.created_at
  from public.matches m
  join public.match_players mp on mp.match_id = m.id and mp.user_id = auth.uid()
  order by m.created_at desc
  limit 10
$$;

-- Les droits d'exécution de ces fonctions sont centralisés dans la migration 6 (liste blanche).
