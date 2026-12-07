-- =============================================================================
--  QUIZ SERVANT DE MESSE — 7/7 : progression (XP, série, objectifs) et chiffres publics
-- =============================================================================
--  Migration ADDITIVE : elle ne modifie ni ne supprime aucune table ni aucune donnée.
--
--  Règles (publiques, calculées par la base — jamais par le navigateur) :
--   • XP = total des points des parties TERMINÉES du joueur (les points sont ceux
--     calculés par le serveur : 10 par bonne réponse + bonus de rapidité).
--     Le NIVEAU du joueur se déduit de ses XP (barème affiché dans l'application).
--   • Série = nombre de jours consécutifs (UTC) avec au moins une partie terminée,
--     en comptant jusqu'à aujourd'hui ; si le joueur n'a pas encore joué aujourd'hui,
--     la série d'hier reste valable jusqu'à la fin de la journée.
--   • Objectifs de la semaine : même semaine que le classement hebdomadaire
--     (lundi 00:00 → maintenant). Ils ne donnent pas de points : ce sont des repères.
-- =============================================================================

create or replace function public.get_my_progress()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_week timestamptz := date_trunc('week', now());
  v_today date := (now() at time zone 'utc')::date;
  v_xp bigint;
  v_games bigint;
  v_streak int := 0;
  v_best_streak int := 0;
  v_today_games int;
  v_w_games int;
  v_w_points bigint;
  v_w_best numeric;
  v_w_cats int;
  v_w_adv int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select coalesce(sum(score), 0), count(*)
    into v_xp, v_games
  from public.games where user_id = v_uid and status = 'completed';

  -- Série de jours consécutifs (îlots de dates)
  with days as (
    select distinct (finished_at at time zone 'utc')::date as d
    from public.games
    where user_id = v_uid and status = 'completed' and finished_at is not null
  ),
  grp as (
    select d, d - (row_number() over (order by d))::int as g from days
  )
  select
    coalesce((select count(*) from grp
              where g = (select g2.g from grp g2 where g2.d >= v_today - 1 order by g2.d desc limit 1)), 0),
    coalesce((select max(c) from (select count(*) as c from grp group by g) x), 0)
    into v_streak, v_best_streak;

  select count(*) into v_today_games
  from public.games
  where user_id = v_uid and status = 'completed'
    and (finished_at at time zone 'utc')::date = v_today;

  select count(*),
         coalesce(sum(score), 0),
         coalesce(max(correct_count * 100.0 / question_count) filter (where question_count >= 5), 0),
         count(distinct category_id),
         count(*) filter (where difficulty in ('avance', 'expert'))
    into v_w_games, v_w_points, v_w_best, v_w_cats, v_w_adv
  from public.games
  where user_id = v_uid and status = 'completed' and finished_at >= v_week;

  return jsonb_build_object(
    'xp', v_xp,
    'games_played', v_games,
    'streak', v_streak,
    'best_streak', v_best_streak,
    'played_today', v_today_games > 0,
    'week_start', v_week,
    'week_points', v_w_points,
    'objectives', jsonb_build_array(
      jsonb_build_object('code', 'jour', 'scope', 'day',
        'name', 'Jouer une partie aujourd’hui',
        'progress', least(v_today_games, 1), 'target', 1, 'done', v_today_games >= 1),
      jsonb_build_object('code', 'trois_parties', 'scope', 'week',
        'name', 'Terminer 3 parties cette semaine',
        'progress', least(v_w_games, 3), 'target', 3, 'done', v_w_games >= 3),
      jsonb_build_object('code', 'quatre_vingts', 'scope', 'week',
        'name', 'Obtenir au moins 80 % de réussite sur une partie de 5 questions ou plus',
        'progress', case when v_w_best >= 80 then 1 else 0 end, 'target', 1, 'done', v_w_best >= 80),
      jsonb_build_object('code', 'explorateur', 'scope', 'week',
        'name', 'Jouer dans 3 catégories différentes cette semaine',
        'progress', least(v_w_cats, 3), 'target', 3, 'done', v_w_cats >= 3),
      jsonb_build_object('code', 'defi_avance', 'scope', 'week',
        'name', 'Terminer une partie de niveau Tarcisius ou Saint Augustin cette semaine',
        'progress', least(v_w_adv, 1), 'target', 1, 'done', v_w_adv >= 1)
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Chiffres publics de la communauté (agrégats anonymes, visibles de tous)
-- ---------------------------------------------------------------------------
create or replace function public.get_public_stats()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'players', (select count(distinct user_id) from public.games where status = 'completed'),
    'games', (select count(*) from public.games where status = 'completed')
  )
$$;

-- ---------------------------------------------------------------------------
-- Droits d'exécution : liste blanche (voir migration 6)
-- ---------------------------------------------------------------------------
revoke execute on function public.get_my_progress() from public, anon, authenticated;
revoke execute on function public.get_public_stats() from public, anon, authenticated;
grant execute on function public.get_my_progress() to authenticated;
grant execute on function public.get_public_stats() to anon, authenticated;
