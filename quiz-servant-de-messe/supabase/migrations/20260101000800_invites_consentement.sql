-- =============================================================================
--  QUIZ SERVANT DE MESSE — 9 : mode invité sur le serveur + consentement enregistré
-- =============================================================================
--  Migration ADDITIVE : aucune table ni donnée existante n'est supprimée.
--
--  MODE INVITÉ : un visiteur peut jouer sans compte grâce à la « connexion anonyme » de
--  Supabase (réglage à activer : Authentication → Sign In / Providers → Allow anonymous
--  sign-ins). Sa partie se déroule sur le SERVEUR, exactement comme une partie officielle
--  (les bonnes réponses ne quittent jamais la base avant sa réponse), mais :
--    • il n'apparaît dans AUCUN classement et n'est compté dans aucune statistique publique ;
--    • il ne peut ni jouer un championnat, ni créer ou rejoindre un salon (compte requis) ;
--    • il est limité à 20 parties par heure ;
--    • ses données sont supprimées après 7 jours (fonction purge_guest_data, voir plus bas).
--
--  CONSENTEMENT : la version du texte accepté et la date sont enregistrées dans le profil.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Colonnes
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_guest boolean not null default false,
  add column if not exists consent_version text,
  add column if not exists consent_at timestamptz;

alter table public.profiles drop constraint if exists profiles_consent_version_len;
alter table public.profiles add constraint profiles_consent_version_len
  check (consent_version is null or char_length(consent_version) <= 40);
create index if not exists profiles_guest_idx on public.profiles (created_at) where is_guest;

-- ---------------------------------------------------------------------------
-- 2. Création du profil : détecte l'invité (connexion anonyme) et enregistre le consentement
--    (to_jsonb(new) : tolère un projet dont la table auth.users n'aurait pas la colonne is_anonymous)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_guest boolean := coalesce((to_jsonb(new) ->> 'is_anonymous')::boolean, false);
  v_pseudo text := btrim(coalesce(v_meta ->> 'pseudo', ''));
  v_first text := nullif(left(btrim(coalesce(v_meta ->> 'first_name', '')), 40), '');
  v_parish text := nullif(left(btrim(coalesce(v_meta ->> 'parish', '')), 80), '');
  v_city text := nullif(left(btrim(coalesce(v_meta ->> 'city', '')), 60), '');
  v_share boolean := coalesce((v_meta ->> 'show_parish_public')::boolean, false);
  v_consent text := nullif(left(btrim(coalesce(v_meta ->> 'consent_version', '')), 40), '');
  v_try int := 0;
begin
  if v_guest then
    v_first := null; v_parish := null; v_city := null; v_share := false; v_consent := null; v_pseudo := '';
  end if;
  if v_pseudo !~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9_.-]{3,20}$'
     or exists (select 1 from public.profiles where lower(pseudo) = lower(v_pseudo)) then
    v_pseudo := case when v_guest then 'Invite' else 'Servant' end || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;
  while exists (select 1 from public.profiles where lower(pseudo) = lower(v_pseudo)) and v_try < 20 loop
    v_pseudo := case when v_guest then 'Invite' else 'Servant' end || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    v_try := v_try + 1;
  end loop;

  insert into public.profiles (id, pseudo, first_name, parish, city, show_parish_public, is_guest, consent_version, consent_at)
  values (new.id, v_pseudo, v_first, v_parish, v_city, v_share and v_parish is not null, v_guest,
          v_consent, case when v_consent is not null then now() end);
  return new;
end;
$$;

-- Un compte existant (inscrit avant cette migration, ou texte mis à jour) enregistre son acceptation
create or replace function public.accept_consent(p_version text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_version text := nullif(left(btrim(coalesce(p_version, '')), 40), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if v_version is null then raise exception 'invalid_consent_version'; end if;
  update public.profiles set consent_version = v_version, consent_at = now()
   where id = auth.uid() and not is_guest;
  if not found then raise exception 'account_required'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Un invité ne peut pas jouer un championnat ni utiliser les salons
-- ---------------------------------------------------------------------------
create or replace function public.trg_guest_limits()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_uid uuid := coalesce(v_row ->> 'host_id', v_row ->> 'user_id')::uuid;
begin
  if exists (select 1 from public.profiles where id = v_uid and is_guest)
     and (tg_table_name in ('matches', 'match_players') or (v_row ->> 'competition_id') is not null) then
    raise exception 'account_required';
  end if;
  return new;
end;
$$;
create trigger games_guest_limits before insert on public.games
  for each row execute function public.trg_guest_limits();
create trigger matches_guest_limits before insert on public.matches
  for each row execute function public.trg_guest_limits();
create trigger match_players_guest_limits before insert on public.match_players
  for each row execute function public.trg_guest_limits();

-- Limite de parties : 100 par heure pour un compte, 20 pour un invité
create or replace function public.trg_rate_limit_games()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and is_guest) then
    perform public._rate_limit(new.user_id, 'start_game', 20, 3600);
  else
    perform public._rate_limit(new.user_id, 'start_game', 100, 3600);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Les invités n'apparaissent dans aucun classement ni chiffre public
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
    join public.profiles pr on pr.id = g.user_id and pr.status = 'active' and not pr.is_guest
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
    join public.profiles pr on pr.id = g.user_id and pr.status = 'active' and not pr.is_guest
    where g.competition_id = p_competition_id and g.status = 'completed'
    order by g.user_id, g.score desc, g.total_time_ms asc
  ), tries as (
    select g.user_id as uid, count(*) as n
    from public.games g
    join public.profiles pr on pr.id = g.user_id and pr.status = 'active' and not pr.is_guest
    where g.competition_id = p_competition_id and g.status = 'completed'
    group by g.user_id
  )
  select b.uid,
         rank() over (order by b.score desc, b.total_time_ms asc),
         b.score, b.total_time_ms, t.n
  from best b join tries t on t.uid = b.uid
$$;

create or replace function public.get_public_stats()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'players', (select count(distinct g.user_id) from public.games g
                join public.profiles p on p.id = g.user_id and not p.is_guest
                where g.status = 'completed'),
    'games', (select count(*) from public.games g
              join public.profiles p on p.id = g.user_id and not p.is_guest
              where g.status = 'completed')
  )
$$;

-- Administration : la liste des utilisateurs et les chiffres clés ne comptent que les vrais comptes
create or replace function public.admin_list_users(
  p_search text default null, p_limit int default 50, p_offset int default 0
)
returns table (
  id uuid, pseudo text, first_name text, parish text, city text, show_parish_public boolean,
  role text, email text, created_at timestamptz, last_sign_in_at timestamptz,
  games_played bigint, total_points bigint,
  status text, suspended_reason text, pseudo_locked boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_super boolean;
begin
  perform public._require_admin();
  v_super := public.is_super_admin();
  return query
  select p.id, p.pseudo,
         case when v_super then p.first_name end,
         p.parish,
         case when v_super then p.city end,
         p.show_parish_public, p.role,
         case when v_super then u.email::text end,
         p.created_at, u.last_sign_in_at,
         coalesce(t.games_played, 0), coalesce(t.total_points, 0),
         p.status, p.suspended_reason, p.pseudo_locked
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.player_totals t on t.user_id = p.id
  where not p.is_guest
    and (p_search is null or btrim(p_search) = ''
         or p.pseudo ilike '%' || btrim(p_search) || '%'
         or (v_super and u.email ilike '%' || btrim(p_search) || '%')
         or p.parish ilike '%' || btrim(p_search) || '%')
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  return jsonb_build_object(
    'users', (select count(*) from public.profiles where not is_guest),
    'users_7d', (select count(*) from public.profiles where not is_guest and created_at >= now() - interval '7 days'),
    'games_completed', (select count(*) from public.games where status = 'completed'),
    'games_7d', (select count(*) from public.games where status = 'completed' and finished_at >= now() - interval '7 days'),
    'avg_percent', coalesce((select round(avg(correct_count * 100.0 / nullif(question_count, 0)), 1)
                             from public.games where status = 'completed'), 0),
    'questions_total', (select count(*) from public.questions),
    'questions_active', (select count(*) from public.questions where is_active),
    'questions_validated', (select count(*) from public.questions where validation_status = 'valide'),
    'questions_to_validate', (select count(*) from public.questions where validation_status = 'a_valider'),
    'questions_demo', (select count(*) from public.questions where is_demo),
    'questions_without_reference', (select count(*) from public.questions where reference is null or not reference_verified),
    'competitions_live', (select count(*) from public.competitions where is_published and now() between starts_at and ends_at),
    'hardest_questions', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'statement', t.statement, 'asked', t.asked, 'success_percent', t.pct)
                       order by t.pct)
      from (
        select q.id, q.statement, count(*) as asked,
               round(avg(case when gq.is_correct then 100.0 else 0 end), 1) as pct
        from public.game_questions gq join public.questions q on q.id = gq.question_id
        where gq.answered_at is not null
        group by q.id, q.statement
        having count(*) >= 5
        order by 4 asc
        limit 5
      ) t), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Nettoyage des invités (à planifier : voir docs/GUIDE_SUPABASE.md)
--    Supprime les comptes invités de plus de p_days jours ET leurs parties (suppression en cascade).
--    Exécutable uniquement côté serveur (SQL Editor, pg_cron) : aucun rôle du site ne peut l'appeler.
-- ---------------------------------------------------------------------------
create or replace function public.purge_guest_data(p_days int default 7)
returns int
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_n int;
begin
  if p_days is null or p_days < 1 then raise exception 'invalid_days'; end if;
  with gone as (
    delete from auth.users u
    using public.profiles p
    where p.id = u.id and p.is_guest and u.created_at < now() - make_interval(days => p_days)
    returning u.id
  )
  select count(*) into v_n from gone;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Droits d'exécution (liste blanche : voir migration 6)
-- ---------------------------------------------------------------------------
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.accept_consent(text) from public, anon, authenticated;
revoke execute on function public.trg_guest_limits() from public, anon, authenticated;
revoke execute on function public.trg_rate_limit_games() from public, anon, authenticated;
revoke execute on function public._leaderboard_rows(text, uuid) from public, anon, authenticated;
revoke execute on function public._competition_ranking(uuid) from public, anon, authenticated;
revoke execute on function public.get_public_stats() from public, anon, authenticated;
revoke execute on function public.admin_list_users(text, int, int) from public, anon, authenticated;
revoke execute on function public.admin_dashboard_stats() from public, anon, authenticated;
revoke execute on function public.purge_guest_data(int) from public, anon, authenticated, service_role;

grant execute on function public.accept_consent(text) to authenticated;
grant execute on function public.get_public_stats() to anon, authenticated;
grant execute on function public.admin_list_users(text, int, int) to authenticated;
grant execute on function public.admin_dashboard_stats() to authenticated;
