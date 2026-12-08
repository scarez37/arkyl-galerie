-- =============================================================================
--  QUIZ SERVANT DE MESSE — 8 : gouvernance (SUPER_ADMIN, journal, joueurs, abus)
-- =============================================================================
--  Migration ADDITIVE : aucune table ni donnée existante n'est supprimée.
--
--  Rôles (colonne profiles.role) :
--    player       joueur ordinaire.
--    admin        contenu et modération : questions, catégories, compétitions, actualités,
--                 résultats, statistiques, réglages ; peut suspendre un joueur et remettre un
--                 pseudonyme à zéro. Ne voit NI les e-mails, NI les prénoms/villes, NI le journal,
--                 et ne gère aucun rôle.
--    super_admin  tout ce qui précède + e-mails, rôles des autres administrateurs, journal des
--                 actions. Ce rôle ne peut être attribué QUE par la procédure serveur
--                 public.bootstrap_super_admin('adresse@exemple.com'), exécutée dans le SQL Editor
--                 de Supabase (rôle « postgres »). Aucune fonction appelable depuis le site ne
--                 peut créer ou retirer un super_admin.
--
--  Un compte suspendu (status = 'suspended') perd ses droits d'administrateur, ne peut plus
--  lancer de partie ni créer/rejoindre de salon, et disparaît des classements.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Rôle super_admin, statut du compte, verrouillage du pseudonyme
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists status text not null default 'active',
  add column if not exists suspended_reason text,
  add column if not exists suspended_at timestamptz,
  add column if not exists pseudo_locked boolean not null default false;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('player', 'admin', 'super_admin'));
alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles add constraint profiles_status_check check (status in ('active', 'suspended'));
alter table public.profiles drop constraint if exists profiles_suspension_reason_len;
alter table public.profiles add constraint profiles_suspension_reason_len
  check (suspended_reason is null or char_length(suspended_reason) <= 300);

drop index if exists public.profiles_role_idx;
create index profiles_role_idx on public.profiles (role) where role <> 'player';

-- ---------------------------------------------------------------------------
-- 2. Fonctions de droits (tout est vérifié côté base)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select role in ('admin', 'super_admin') and status = 'active'
                   from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select role = 'super_admin' and status = 'active'
                   from public.profiles where id = auth.uid()), false)
$$;

create or replace function public._require_super_admin()
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not public.is_super_admin() then raise exception 'forbidden'; end if;
end;
$$;

-- Les profils (prénom, ville, rôle…) ne sont plus lisibles en direct que par leur propriétaire
-- et par le super_admin. Un admin ordinaire passe par admin_list_users (données minimales).
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 3. Journal des actions d'administration (consultable par le super_admin, jamais modifiable)
-- ---------------------------------------------------------------------------
create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  txid bigint not null default txid_current(),
  -- pas de clé étrangère : l'historique survit à la suppression du compte de l'acteur
  actor_id uuid,
  actor_pseudo text,
  actor_role text,
  action text not null,
  entity text not null,
  entity_id text,
  summary text not null,
  changes jsonb
);
create index admin_audit_log_at_idx on public.admin_audit_log (at desc);
create index admin_audit_log_entity_idx on public.admin_audit_log (entity, entity_id);
alter table public.admin_audit_log enable row level security;   -- aucune politique : aucun accès direct
revoke all on table public.admin_audit_log from anon, authenticated;

-- Append-only : ni modification ni suppression (une ligne peut seulement être complétée dans la
-- transaction qui l'a créée : utile pour regrouper les propositions d'une même question).
create or replace function public._audit_immutable()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and old.txid = txid_current() then return new; end if;
  raise exception 'audit_log_immutable';
end;
$$;
create trigger admin_audit_log_immutable before update or delete on public.admin_audit_log
  for each row execute function public._audit_immutable();
create trigger admin_audit_log_no_truncate before truncate on public.admin_audit_log
  for each statement execute function public._audit_immutable();

create or replace function public._audit(
  p_action text, p_entity text, p_entity_id text, p_summary text, p_changes jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_pseudo text;
  v_role text;
begin
  select pseudo, role into v_pseudo, v_role from public.profiles where id = v_uid;
  insert into public.admin_audit_log (actor_id, actor_pseudo, actor_role, action, entity, entity_id, summary, changes)
  values (v_uid, v_pseudo, v_role, p_action, p_entity, p_entity_id, left(p_summary, 300), p_changes);
end;
$$;

-- Déclencheur générique : journalise toute écriture faite par un administrateur (même en
-- contournant l'interface). Les écritures du serveur (SQL Editor, scripts de départ) ne sont
-- pas journalisées ici, sauf l'attribution du rôle super_admin (voir plus bas).
--   arguments : 1 = code de l'entité, 2 = colonne servant de titre, 3 = libellé français
create or replace function public._audit_row()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changes jsonb;
  v_label text := nullif(v_row ->> tg_argv[1], '');
  v_verb text;
begin
  if auth.uid() is null or not public.is_admin() then return coalesce(new, old); end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_object('avant', v_old -> k, 'apres', v_new -> k))
      into v_changes
    from jsonb_object_keys(v_new) as k
    where k <> 'updated_at' and (v_new -> k) is distinct from (v_old -> k);
    if v_changes is null then return new; end if;     -- rien de changé : rien à journaliser
    v_verb := 'Modification';
  elsif tg_op = 'INSERT' then
    v_changes := jsonb_build_object('apres', v_new);
    v_verb := 'Création';
  else
    v_changes := jsonb_build_object('avant', v_old);
    v_verb := 'Suppression';
  end if;

  perform public._audit(
    tg_argv[0] || '.' || case tg_op when 'INSERT' then 'create' when 'UPDATE' then 'update' else 'delete' end,
    tg_argv[0],
    v_row ->> 'id',
    format('%s %s%s', v_verb, tg_argv[2], coalesce(' « ' || left(v_label, 120) || ' »', '')),
    v_changes
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_questions after insert or update or delete on public.questions
  for each row execute function public._audit_row('question', 'statement', 'de la question');
create trigger audit_categories after insert or update or delete on public.categories
  for each row execute function public._audit_row('category', 'name', 'de la catégorie');
create trigger audit_competitions after insert or update or delete on public.competitions
  for each row execute function public._audit_row('competition', 'title', 'de la compétition');
create trigger audit_news after insert or update or delete on public.news_posts
  for each row execute function public._audit_row('news', 'title', 'de l’actualité');
create trigger audit_settings after insert or update or delete on public.app_settings
  for each row execute function public._audit_row('settings', '', 'des réglages');

-- Propositions de réponse : regroupées en UNE ligne de journal par question et par transaction
-- (corriger une bonne réponse doit laisser une trace, sans une ligne par proposition).
create or replace function public._audit_options()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_qid uuid := coalesce(new.question_id, old.question_id);
  v_ev jsonb;
  v_id bigint;
  v_stmt text;
begin
  if auth.uid() is null or not public.is_admin() then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and old.label is not distinct from new.label
     and old.is_correct is not distinct from new.is_correct then return new; end if;   -- simple changement d'ordre
  select left(statement, 120) into v_stmt from public.questions where id = v_qid;
  if not found then return coalesce(new, old); end if;                                  -- question supprimée : déjà journalisée

  v_ev := case tg_op
    when 'INSERT' then jsonb_build_object('op', 'ajout', 'label', new.label, 'is_correct', new.is_correct)
    when 'UPDATE' then jsonb_build_object('op', 'modification', 'label', new.label, 'is_correct', new.is_correct,
                                          'avant', jsonb_build_object('label', old.label, 'is_correct', old.is_correct))
    else jsonb_build_object('op', 'retrait', 'label', old.label, 'is_correct', old.is_correct) end;

  update public.admin_audit_log
     set changes = jsonb_set(changes, '{options}', coalesce(changes -> 'options', '[]'::jsonb) || v_ev)
   where txid = txid_current() and entity = 'answer_options' and entity_id = v_qid::text
   returning id into v_id;
  if v_id is null then
    perform public._audit('question.options', 'answer_options', v_qid::text,
                          format('Propositions de la question « %s »', v_stmt),
                          jsonb_build_object('options', jsonb_build_array(v_ev)));
  end if;
  return coalesce(new, old);
end;
$$;
create trigger audit_answer_options after insert or update or delete on public.answer_options
  for each row execute function public._audit_options();

-- ---------------------------------------------------------------------------
-- 4. Attribution du rôle SUPER_ADMIN : procédure serveur uniquement
--    À exécuter dans le SQL Editor de Supabase (rôle « postgres »). Le compte doit déjà exister
--    (inscription faite sur le site). Non appelable depuis le navigateur ni avec la clé « anon ».
-- ---------------------------------------------------------------------------
create or replace function public.bootstrap_super_admin(p_email text)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_id is null then raise exception 'user_not_found: inscrivez-vous d’abord sur le site avec cette adresse'; end if;
  update public.profiles
     set role = 'super_admin', status = 'active', suspended_reason = null, suspended_at = null
   where id = v_id;
  if not found then raise exception 'user_not_found'; end if;
  insert into public.admin_audit_log (actor_id, actor_pseudo, actor_role, action, entity, entity_id, summary)
  values (null, 'procédure serveur', null, 'super_admin.grant', 'profiles', v_id::text,
          'Attribution du rôle SUPER_ADMIN (procédure serveur)');
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Rôles : seul le super_admin gère les administrateurs
--    Jamais soi-même, jamais un super_admin, jamais un rôle autre que player / admin.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old public.profiles;
begin
  perform public._require_super_admin();
  if p_role not in ('player', 'admin') then raise exception 'invalid_role'; end if;
  if p_user_id = auth.uid() then raise exception 'cannot_change_own_role'; end if;
  select * into v_old from public.profiles where id = p_user_id for update;
  if not found then raise exception 'user_not_found'; end if;
  if v_old.role = 'super_admin' then raise exception 'cannot_change_super_admin'; end if;
  update public.profiles set role = p_role where id = p_user_id;
  perform public._audit('role.change', 'profiles', p_user_id::text,
                        format('Rôle de « %s » : %s → %s', v_old.pseudo,
                               case v_old.role when 'admin' then 'administrateur' else 'joueur' end,
                               case p_role when 'admin' then 'administrateur' else 'joueur' end),
                        jsonb_build_object('avant', v_old.role, 'apres', p_role));
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Gestion des joueurs
-- ---------------------------------------------------------------------------
drop function if exists public.admin_list_users(text, int, int);
create function public.admin_list_users(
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
  -- E-mail, prénom et ville : réservés au super_admin (minimisation des données personnelles)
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
  where p_search is null or btrim(p_search) = ''
     or p.pseudo ilike '%' || btrim(p_search) || '%'
     or (v_super and u.email ilike '%' || btrim(p_search) || '%')
     or p.parish ilike '%' || btrim(p_search) || '%'
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Suspendre / réactiver un compte (motif obligatoire à la suspension)
create or replace function public.admin_set_player_status(p_user_id uuid, p_status text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_t public.profiles;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public._require_admin();
  if p_status not in ('active', 'suspended') then raise exception 'invalid_status'; end if;
  if p_user_id = auth.uid() then raise exception 'cannot_change_own_status'; end if;
  select * into v_t from public.profiles where id = p_user_id for update;
  if not found then raise exception 'user_not_found'; end if;
  if v_t.role = 'super_admin' then raise exception 'cannot_change_super_admin'; end if;
  if v_t.role = 'admin' and not public.is_super_admin() then raise exception 'forbidden'; end if;
  if p_status = 'suspended' and (v_reason is null or char_length(v_reason) < 3) then raise exception 'reason_required'; end if;

  update public.profiles
     set status = p_status,
         suspended_reason = case when p_status = 'suspended' then left(v_reason, 300) end,
         suspended_at = case when p_status = 'suspended' then now() end
   where id = p_user_id;
  perform public._audit(
    case p_status when 'suspended' then 'player.suspend' else 'player.reactivate' end,
    'profiles', p_user_id::text,
    format('%s du compte « %s »', case p_status when 'suspended' then 'Suspension' else 'Réactivation' end, v_t.pseudo),
    jsonb_build_object('avant', v_t.status, 'apres', p_status, 'motif', v_reason));
end;
$$;

-- Pseudonyme inapproprié : remis à zéro (pseudonyme neutre) et verrouillé jusqu'à déblocage
create or replace function public.admin_reset_pseudo(p_user_id uuid, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_t public.profiles;
  v_new text;
begin
  perform public._require_admin();
  if p_user_id = auth.uid() then raise exception 'cannot_change_own_status'; end if;
  select * into v_t from public.profiles where id = p_user_id for update;
  if not found then raise exception 'user_not_found'; end if;
  if v_t.role = 'super_admin' then raise exception 'cannot_change_super_admin'; end if;
  if v_t.role = 'admin' and not public.is_super_admin() then raise exception 'forbidden'; end if;
  loop
    v_new := 'Servant' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    exit when not exists (select 1 from public.profiles where lower(pseudo) = lower(v_new));
  end loop;
  update public.profiles set pseudo = v_new, pseudo_locked = true where id = p_user_id;
  perform public._audit('player.reset_pseudo', 'profiles', p_user_id::text,
                        format('Pseudonyme « %s » remis à zéro', v_t.pseudo),
                        jsonb_build_object('avant', v_t.pseudo, 'apres', v_new, 'motif', nullif(btrim(coalesce(p_reason, '')), '')));
  return v_new;
end;
$$;

create or replace function public.admin_unlock_pseudo(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  update public.profiles set pseudo_locked = false where id = p_user_id;
  if not found then raise exception 'user_not_found'; end if;
  perform public._audit('player.unlock_pseudo', 'profiles', p_user_id::text, 'Déblocage du changement de pseudonyme');
end;
$$;

-- Un pseudonyme verrouillé ne peut pas être changé par son propriétaire
create or replace function public.trg_profiles_pseudo_lock()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.pseudo is distinct from old.pseudo and old.pseudo_locked and auth.uid() = old.id then
    raise exception 'pseudo_locked';
  end if;
  return new;
end;
$$;
create trigger profiles_pseudo_lock before update on public.profiles
  for each row execute function public.trg_profiles_pseudo_lock();

-- Un compte suspendu ne peut plus lancer de partie ni créer ou rejoindre un salon
create or replace function public.trg_block_suspended()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  -- matches.host_id ; games.user_id et match_players.user_id
  v_uid uuid := coalesce(to_jsonb(new) ->> 'host_id', to_jsonb(new) ->> 'user_id')::uuid;
begin
  if exists (select 1 from public.profiles where id = v_uid and status = 'suspended') then
    raise exception 'account_suspended';
  end if;
  return new;
end;
$$;
create trigger games_block_suspended before insert on public.games
  for each row execute function public.trg_block_suspended();
create trigger matches_block_suspended before insert on public.matches
  for each row execute function public.trg_block_suspended();
create trigger match_players_block_suspended before insert on public.match_players
  for each row execute function public.trg_block_suspended();

-- Les comptes suspendus disparaissent des classements (général, paroisses, compétitions)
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
    join public.profiles pr on pr.id = g.user_id and pr.status = 'active'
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
    join public.profiles pr on pr.id = g.user_id and pr.status = 'active'
    where g.competition_id = p_competition_id and g.status = 'completed'
    order by g.user_id, g.score desc, g.total_time_ms asc
  ), tries as (
    select g.user_id as uid, count(*) as n
    from public.games g
    join public.profiles pr on pr.id = g.user_id and pr.status = 'active'
    where g.competition_id = p_competition_id and g.status = 'completed'
    group by g.user_id
  )
  select b.uid,
         rank() over (order by b.score desc, b.total_time_ms asc),
         b.score, b.total_time_ms, t.n
  from best b join tries t on t.uid = b.uid
$$;

-- ---------------------------------------------------------------------------
-- 7. Journal : consultation (super_admin uniquement)
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_audit(
  p_limit int default 50, p_offset int default 0, p_entity text default null, p_search text default null
)
returns table (
  id bigint, at timestamptz, actor_pseudo text, actor_role text, action text,
  entity text, entity_id text, summary text, changes jsonb
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_super_admin();
  return query
  select l.id, l.at, l.actor_pseudo, l.actor_role, l.action, l.entity, l.entity_id, l.summary, l.changes
  from public.admin_audit_log l
  where (p_entity is null or p_entity = '' or l.entity = p_entity)
    and (p_search is null or btrim(p_search) = ''
         or l.summary ilike '%' || btrim(p_search) || '%' or l.actor_pseudo ilike '%' || btrim(p_search) || '%')
  order by l.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Suppression de compte : jamais le dernier administrateur ni le dernier super_admin
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select role into v_role from public.profiles where id = v_uid;
  if v_role = 'super_admin' and (select count(*) from public.profiles where role = 'super_admin' and status = 'active') <= 1 then
    raise exception 'last_super_admin';
  end if;
  if public.is_admin() and (select count(*) from public.profiles where role in ('admin', 'super_admin') and status = 'active') <= 1 then
    raise exception 'last_admin';
  end if;
  if v_role in ('admin', 'super_admin') then
    perform public._audit('account.delete', 'profiles', v_uid::text, 'Suppression de son propre compte (administrateur)');
  end if;
  delete from auth.users where id = v_uid;   -- supprime en cascade le profil, les parties, etc.
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Limitation des abus (compteurs par joueur et par fenêtre de temps)
--    Les tentatives refusées ne sont pas comptées : seul le nombre d'actions acceptées l'est.
--    Les limites de connexion / d'inscription / d'e-mails sont celles de Supabase Auth
--    (voir docs/GUIDE_SECURITE.md).
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (user_id, action, window_start)
);
alter table public.rate_limits enable row level security;
revoke all on table public.rate_limits from anon, authenticated;

create or replace function public._rate_limit(p_user uuid, p_action text, p_max int, p_window_seconds int)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits int;
begin
  if p_user is null then return; end if;
  insert into public.rate_limits (user_id, action, window_start, hits)
  values (p_user, p_action, v_start, 1)
  on conflict (user_id, action, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  if v_hits > p_max then raise exception 'rate_limited'; end if;
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;
end;
$$;

create or replace function public.trg_rate_limit_games()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._rate_limit(new.user_id, 'start_game', 100, 3600);   -- 100 parties par heure
  return new;
end;
$$;
create trigger games_rate_limit before insert on public.games
  for each row execute function public.trg_rate_limit_games();

create or replace function public.trg_rate_limit_matches()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._rate_limit(new.host_id, 'create_match', 20, 3600);   -- 20 salons par heure
  return new;
end;
$$;
create trigger matches_rate_limit before insert on public.matches
  for each row execute function public.trg_rate_limit_matches();

-- ---------------------------------------------------------------------------
-- 10. Droits d'exécution (liste blanche : voir migration 6)
-- ---------------------------------------------------------------------------
revoke execute on function public.is_super_admin() from public, anon, authenticated;
revoke execute on function public._require_super_admin() from public, anon, authenticated;
revoke execute on function public._audit_immutable() from public, anon, authenticated;
revoke execute on function public._audit(text, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public._audit_row() from public, anon, authenticated;
revoke execute on function public._audit_options() from public, anon, authenticated;
revoke execute on function public.bootstrap_super_admin(text) from public, anon, authenticated, service_role;
revoke execute on function public.admin_list_users(text, int, int) from public, anon, authenticated;
revoke execute on function public.admin_set_player_status(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.admin_reset_pseudo(uuid, text) from public, anon, authenticated;
revoke execute on function public.admin_unlock_pseudo(uuid) from public, anon, authenticated;
revoke execute on function public.admin_list_audit(int, int, text, text) from public, anon, authenticated;
revoke execute on function public.trg_profiles_pseudo_lock() from public, anon, authenticated;
revoke execute on function public.trg_block_suspended() from public, anon, authenticated;
revoke execute on function public._rate_limit(uuid, text, int, int) from public, anon, authenticated;
revoke execute on function public.trg_rate_limit_games() from public, anon, authenticated;
revoke execute on function public.trg_rate_limit_matches() from public, anon, authenticated;

-- Utilisée par la politique RLS des profils
grant execute on function public.is_super_admin() to authenticated;

-- Appelables par un compte connecté, puis re-contrôlées à l'intérieur (is_admin / is_super_admin)
grant execute on function public.admin_list_users(text, int, int) to authenticated;
grant execute on function public.admin_set_player_status(uuid, text, text) to authenticated;
grant execute on function public.admin_reset_pseudo(uuid, text) to authenticated;
grant execute on function public.admin_unlock_pseudo(uuid) to authenticated;
grant execute on function public.admin_list_audit(int, int, text, text) to authenticated;
