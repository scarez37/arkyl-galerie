-- Fichier généré par « npm run db:bundle » : migrations 1 → 9 + contenu de démonstration.
-- À exécuter UNE SEULE FOIS sur un projet Supabase vierge.

-- ▶▶▶ 20260101000000_schema.sql
-- =============================================================================
--  QUIZ SERVANT DE MESSE — 1/6 : schéma de la base de données
-- =============================================================================
--  À exécuter dans l'ordre (1 → 6). Voir docs/GUIDE_SUPABASE.md.
--
--  Niveaux de difficulté (identifiants techniques → noms affichés dans l'interface) :
--    debutant      → « Postulant »       (débutant)
--    intermediaire → « Samuel »          (intermédiaire)
--    avance        → « Tarcisius »       (avancé)
--    expert        → « Saint Augustin »  (expert)
--  Les identifiants restent stables en base ; seuls les libellés changent côté interface
--  (src/lib/levels.ts).
--
--  Correspondance avec la liste demandée :
--    utilisateurs ........ auth.users (géré par Supabase Auth)
--    profils ............. public.profiles
--    catégories .......... public.categories
--    questions ........... public.questions
--    propositions ........ public.answer_options
--    parties ............. public.games + public.game_questions (réponses des joueurs)
--    scores .............. games.score (calculé par le serveur) + vue public.player_totals
--    classements ......... fonctions get_leaderboard / get_parish_leaderboard (migration 4)
--    compétitions ........ public.competitions (+ competition_questions)
--    duels / équipes ..... public.matches, match_teams, match_players, match_questions
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Utilitaire : horodatage de mise à jour
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profils (1 ligne par compte Supabase Auth)
-- Les informations personnelles (prénom, ville, paroisse) sont PRIVÉES.
-- Seuls le pseudonyme et, si le joueur y consent, la paroisse sont publics.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  pseudo text not null,
  first_name text,
  parish text,
  city text,
  show_parish_public boolean not null default false,
  role text not null default 'player',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_role_check check (role in ('player', 'admin')),
  constraint profiles_pseudo_format check (pseudo ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9_.-]{3,20}$'),
  constraint profiles_first_name_len check (first_name is null or char_length(first_name) <= 40),
  constraint profiles_parish_len check (parish is null or char_length(parish) <= 80),
  constraint profiles_city_len check (city is null or char_length(city) <= 60)
);
create unique index profiles_pseudo_lower_idx on public.profiles (lower(pseudo));
create index profiles_role_idx on public.profiles (role) where role = 'admin';
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Réglages globaux (une seule ligne, modifiable par l'administrateur)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  id int primary key default 1,
  points_correct int not null default 10,
  speed_bonus_max int not null default 5,
  default_time_limit int not null default 20,
  min_time_limit int not null default 10,
  max_time_limit int not null default 60,
  default_question_count int not null default 10,
  max_question_count int not null default 20,
  only_validated_questions boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint app_settings_singleton check (id = 1),
  constraint app_settings_points check (points_correct between 1 and 100),
  constraint app_settings_bonus check (speed_bonus_max between 0 and 100),
  constraint app_settings_time check (
    min_time_limit between 5 and 300
    and max_time_limit between min_time_limit and 600
    and default_time_limit between min_time_limit and max_time_limit
  ),
  constraint app_settings_counts check (
    default_question_count between 1 and max_question_count and max_question_count between 1 and 50
  )
);
insert into public.app_settings (id) values (1);
create trigger app_settings_set_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Catégories
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  icon text not null default 'book',
  sort_order int not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_slug_format check (slug ~ '^[a-z0-9-]{2,60}$'),
  constraint categories_name_len check (char_length(name) between 2 and 120),
  constraint categories_description_len check (char_length(description) <= 500)
);
create trigger categories_set_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Questions
--   type        : single (choix unique) | multiple (choix multiples) | true_false (vrai ou faux)
--   difficulty  : debutant | intermediaire | avance | expert
--   validation_status : a_valider | valide  (validation par un responsable compétent)
--   local_adaptation  : la réponse peut dépendre d'un usage local (diocèse, pays, paroisse)
--   is_demo           : contenu de démonstration, non validé officiellement
-- Les joueurs ne lisent JAMAIS cette table directement (voir politiques RLS) :
-- ils reçoivent les questions par les fonctions du serveur, sans les bonnes réponses.
-- ---------------------------------------------------------------------------
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  external_id text unique,
  category_id uuid not null references public.categories (id) on delete restrict,
  type text not null default 'single',
  difficulty text not null default 'debutant',
  statement text not null,
  explanation text not null,
  reference text,
  reference_verified boolean not null default false,
  validation_status text not null default 'a_valider',
  validation_note text,
  validated_by uuid references public.profiles (id) on delete set null,
  validated_at timestamptz,
  local_adaptation boolean not null default false,
  is_demo boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint questions_type_check check (type in ('single', 'multiple', 'true_false')),
  constraint questions_difficulty_check check (difficulty in ('debutant', 'intermediaire', 'avance', 'expert')),
  constraint questions_validation_check check (validation_status in ('a_valider', 'valide')),
  constraint questions_statement_len check (char_length(btrim(statement)) between 5 and 600),
  constraint questions_explanation_len check (char_length(btrim(explanation)) between 5 and 1500),
  constraint questions_reference_len check (reference is null or char_length(reference) <= 300),
  constraint questions_reference_flag check (not reference_verified or reference is not null)
);
create index questions_playable_idx on public.questions (category_id, difficulty) where is_active;
create trigger questions_set_updated_at before update on public.questions
  for each row execute function public.set_updated_at();

create table public.answer_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  position int not null,
  label text not null,
  is_correct boolean not null default false,
  constraint answer_options_label_len check (char_length(btrim(label)) between 1 and 300),
  constraint answer_options_unique_position unique (question_id, position)
);
create index answer_options_question_idx on public.answer_options (question_id);

-- ---------------------------------------------------------------------------
-- Intégrité des questions (appliquée par la base elle-même, quel que soit le chemin d'écriture)
--   single     : 2 à 6 propositions, exactement 1 bonne réponse
--   true_false : exactement 2 propositions, exactement 1 bonne réponse
--   multiple   : 3 à 8 propositions, au moins 2 bonnes réponses et au moins 1 mauvaise
-- Vérifiée en fin de transaction (DEFERRABLE) pour permettre d'insérer les propositions une à une.
-- ---------------------------------------------------------------------------
create or replace function public.check_question_integrity(p_question_id uuid)
returns void
language plpgsql
as $$
declare
  v_type text;
  v_total int;
  v_correct int;
begin
  select type into v_type from public.questions where id = p_question_id;
  if v_type is null then
    return; -- question supprimée dans la même transaction
  end if;
  select count(*), count(*) filter (where is_correct)
    into v_total, v_correct
  from public.answer_options where question_id = p_question_id;

  if v_type = 'single' and not (v_total between 2 and 6 and v_correct = 1) then
    raise exception 'invalid_question: une question à choix unique doit avoir 2 à 6 propositions et exactement 1 bonne réponse (question %)', p_question_id;
  elsif v_type = 'true_false' and not (v_total = 2 and v_correct = 1) then
    raise exception 'invalid_question: une question vrai/faux doit avoir exactement 2 propositions et 1 bonne réponse (question %)', p_question_id;
  elsif v_type = 'multiple' and not (v_total between 3 and 8 and v_correct >= 2 and v_correct < v_total) then
    raise exception 'invalid_question: une question à choix multiples doit avoir 3 à 8 propositions, au moins 2 bonnes réponses et au moins 1 mauvaise (question %)', p_question_id;
  end if;
end;
$$;

create or replace function public.trg_check_options_integrity()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    perform public.check_question_integrity(old.question_id);
  else
    perform public.check_question_integrity(new.question_id);
    if tg_op = 'UPDATE' and old.question_id <> new.question_id then
      perform public.check_question_integrity(old.question_id);
    end if;
  end if;
  return null;
end;
$$;

create or replace function public.trg_check_question_integrity()
returns trigger
language plpgsql
as $$
begin
  perform public.check_question_integrity(new.id);
  return null;
end;
$$;

create constraint trigger answer_options_integrity
  after insert or update or delete on public.answer_options
  deferrable initially deferred
  for each row execute function public.trg_check_options_integrity();

create constraint trigger questions_integrity
  after insert or update of type on public.questions
  deferrable initially deferred
  for each row execute function public.trg_check_question_integrity();

-- ---------------------------------------------------------------------------
-- Compétitions (championnats)
-- ---------------------------------------------------------------------------
create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  category_id uuid references public.categories (id) on delete set null,
  difficulty text,
  question_count int not null default 10,
  time_limit_seconds int not null default 20,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  max_attempts int not null default 1,
  is_published boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint competitions_title_len check (char_length(btrim(title)) between 3 and 120),
  constraint competitions_description_len check (char_length(description) <= 1000),
  constraint competitions_difficulty_check check (difficulty is null or difficulty in ('debutant', 'intermediaire', 'avance', 'expert')),
  constraint competitions_count_check check (question_count between 1 and 50),
  constraint competitions_time_check check (time_limit_seconds between 5 and 600),
  constraint competitions_attempts_check check (max_attempts between 1 and 20),
  constraint competitions_dates_check check (ends_at > starts_at)
);
create trigger competitions_set_updated_at before update on public.competitions
  for each row execute function public.set_updated_at();

-- Les mêmes questions pour tous les participants d'une compétition (équité).
create table public.competition_questions (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  position int not null,
  question_id uuid not null references public.questions (id) on delete restrict,
  primary key (competition_id, position)
);

-- ---------------------------------------------------------------------------
-- Duels et équipes (« matches »)
-- ---------------------------------------------------------------------------
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  mode text not null,
  title text,
  host_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid references public.categories (id) on delete set null,
  difficulty text,
  question_count int not null,
  time_limit_seconds int not null,
  status text not null default 'lobby',
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  constraint matches_mode_check check (mode in ('duel', 'team')),
  constraint matches_status_check check (status in ('lobby', 'playing', 'finished', 'cancelled')),
  constraint matches_difficulty_check check (difficulty is null or difficulty in ('debutant', 'intermediaire', 'avance', 'expert')),
  constraint matches_title_len check (title is null or char_length(title) <= 80)
);
create index matches_host_idx on public.matches (host_id);

create table public.match_questions (
  match_id uuid not null references public.matches (id) on delete cascade,
  position int not null,
  question_id uuid not null references public.questions (id) on delete restrict,
  primary key (match_id, position)
);

create table public.match_teams (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  name text not null,
  position int not null,
  constraint match_teams_name_len check (char_length(btrim(name)) between 2 and 40),
  constraint match_teams_unique_position unique (match_id, position)
);

-- (la colonne game_id est reliée à public.games plus bas)
create table public.match_players (
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  team_id uuid references public.match_teams (id) on delete set null,
  game_id uuid,
  joined_at timestamptz not null default now(),
  answered int not null default 0,
  score int not null default 0,
  finished boolean not null default false,
  primary key (match_id, user_id)
);
create index match_players_user_idx on public.match_players (user_id);

-- ---------------------------------------------------------------------------
-- Parties (solo, duel, équipe, compétition) — le score est calculé par le SERVEUR
-- ---------------------------------------------------------------------------
create table public.games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  mode text not null default 'solo',
  category_id uuid references public.categories (id) on delete set null,
  difficulty text,
  question_count int not null,
  time_limit_seconds int not null,
  points_correct int not null,        -- règles figées au démarrage de la partie
  speed_bonus_max int not null,
  status text not null default 'in_progress',
  score int not null default 0,
  correct_count int not null default 0,
  wrong_count int not null default 0,
  total_time_ms bigint not null default 0,
  current_position int not null default 0,
  competition_id uuid references public.competitions (id) on delete set null,
  match_id uuid references public.matches (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint games_mode_check check (mode in ('solo', 'duel', 'team', 'competition')),
  constraint games_status_check check (status in ('in_progress', 'completed', 'abandoned')),
  constraint games_difficulty_check check (difficulty is null or difficulty in ('debutant', 'intermediaire', 'avance', 'expert'))
);
create index games_user_idx on public.games (user_id, finished_at desc);
create index games_leaderboard_idx on public.games (finished_at desc) where status = 'completed';
create index games_competition_idx on public.games (competition_id) where competition_id is not null;
create index games_match_idx on public.games (match_id) where match_id is not null;

alter table public.match_players
  add constraint match_players_game_fk foreign key (game_id) references public.games (id) on delete set null;

-- Une ligne par question posée dans une partie (= « réponses des joueurs »)
create table public.game_questions (
  game_id uuid not null references public.games (id) on delete cascade,
  position int not null,
  question_id uuid not null references public.questions (id) on delete restrict,
  served_at timestamptz,
  answered_at timestamptz,
  selected_option_ids uuid[] not null default '{}',
  is_correct boolean,
  points int not null default 0,
  bonus int not null default 0,
  time_ms int,
  primary key (game_id, position)
);
create index game_questions_question_idx on public.game_questions (question_id);

-- Totaux par joueur (vue interne, non exposée aux joueurs : les classements passent par des fonctions)
create view public.player_totals
with (security_invoker = true) as
select
  g.user_id,
  count(*) as games_played,
  coalesce(sum(g.score), 0)::bigint as total_points,
  coalesce(sum(g.correct_count), 0)::bigint as total_correct,
  coalesce(sum(g.wrong_count), 0)::bigint as total_wrong,
  round(avg(g.correct_count * 100.0 / nullif(g.question_count, 0)), 1) as avg_percent,
  max(g.score) as best_score
from public.games g
where g.status = 'completed'
group by g.user_id;

-- ---------------------------------------------------------------------------
-- Actualités du jeu
-- ---------------------------------------------------------------------------
create table public.news_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  is_published boolean not null default true,
  published_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  constraint news_title_len check (char_length(btrim(title)) between 3 and 140),
  constraint news_body_len check (char_length(btrim(body)) between 3 and 2000)
);
create index news_published_idx on public.news_posts (published_at desc) where is_published;

-- ---------------------------------------------------------------------------
-- Création automatique du profil à l'inscription
-- Le pseudonyme est choisi à l'inscription (métadonnées). S'il est invalide ou déjà pris
-- (cas de concurrence), un pseudonyme libre est généré : l'inscription n'échoue jamais pour
-- cette raison et le joueur peut le modifier ensuite dans son profil.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_pseudo text := btrim(coalesce(v_meta ->> 'pseudo', ''));
  v_first text := nullif(left(btrim(coalesce(v_meta ->> 'first_name', '')), 40), '');
  v_parish text := nullif(left(btrim(coalesce(v_meta ->> 'parish', '')), 80), '');
  v_city text := nullif(left(btrim(coalesce(v_meta ->> 'city', '')), 60), '');
  v_share boolean := coalesce((v_meta ->> 'show_parish_public')::boolean, false);
  v_try int := 0;
begin
  if v_pseudo !~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9_.-]{3,20}$'
     or exists (select 1 from public.profiles where lower(pseudo) = lower(v_pseudo)) then
    v_pseudo := 'Servant' || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;
  while exists (select 1 from public.profiles where lower(pseudo) = lower(v_pseudo)) and v_try < 20 loop
    v_pseudo := 'Servant' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    v_try := v_try + 1;
  end loop;

  insert into public.profiles (id, pseudo, first_name, parish, city, show_parish_public)
  values (new.id, v_pseudo, v_first, v_parish, v_city, v_share and v_parish is not null);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- ▶▶▶ 20260101000100_security.sql
-- =============================================================================
--  QUIZ SERVANT DE MESSE — 2/6 : sécurité (droits, RLS, rôles)
-- =============================================================================
--  Principes :
--   1. Aucun droit par défaut : on retire tout, puis on accorde le strict nécessaire.
--   2. Les joueurs ne peuvent PAS lire la table des questions (elle contient les bonnes
--      réponses) ni écrire dans les parties : tout passe par des fonctions serveur
--      (SECURITY DEFINER) qui calculent les scores. Le navigateur ne décide de rien.
--   3. Les droits d'administration sont vérifiés côté base (is_admin()), à partir de la
--      colonne profiles.role, que personne ne peut modifier depuis le navigateur.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Fonctions d'aide à la sécurité
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_match_member(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and (
    exists (select 1 from public.match_players mp where mp.match_id = p_match_id and mp.user_id = auth.uid())
    or exists (select 1 from public.matches m where m.id = p_match_id and m.host_id = auth.uid())
    or public.is_admin()
  )
$$;

-- Les fonctions de contrôle d'intégrité tournent avec les droits du propriétaire
alter function public.check_question_integrity(uuid) security definer;
alter function public.check_question_integrity(uuid) set search_path = public, pg_temp;
alter function public.trg_check_options_integrity() security definer;
alter function public.trg_check_options_integrity() set search_path = public, pg_temp;
alter function public.trg_check_question_integrity() security definer;
alter function public.trg_check_question_integrity() set search_path = public, pg_temp;

-- ---------------------------------------------------------------------------
-- 1. On retire tous les droits des rôles « navigateur »
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- Les futurs objets créés dans ce schéma ne donneront pas de droits automatiques
-- (les droits d'exécution des fonctions sont gérés par la migration 6 : liste blanche)
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Row Level Security : activée partout
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.app_settings enable row level security;
alter table public.categories enable row level security;
alter table public.questions enable row level security;
alter table public.answer_options enable row level security;
alter table public.competitions enable row level security;
alter table public.competition_questions enable row level security;
alter table public.matches enable row level security;
alter table public.match_questions enable row level security;
alter table public.match_teams enable row level security;
alter table public.match_players enable row level security;
alter table public.games enable row level security;
alter table public.game_questions enable row level security;
alter table public.news_posts enable row level security;

-- ---------------------------------------------------------------------------
-- 3. Droits sur les tables + politiques
-- ---------------------------------------------------------------------------

-- ── profiles : chacun ne voit et ne modifie QUE son profil ; l'administrateur voit tout.
--    Le rôle (colonne « role ») ne peut pas être modifié depuis le navigateur.
grant select on public.profiles to authenticated;
grant update (pseudo, first_name, parish, city, show_parish_public) on public.profiles to authenticated;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ── app_settings : lisibles par tous, modifiables par l'administrateur
grant select on public.app_settings to anon, authenticated;
grant update on public.app_settings to authenticated;
create policy app_settings_select on public.app_settings
  for select to anon, authenticated using (true);
create policy app_settings_update_admin on public.app_settings
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ── categories : les catégories actives sont publiques ; écriture réservée à l'administrateur
grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;
create policy categories_select on public.categories
  for select to anon, authenticated
  using (is_active or public.is_admin());
create policy categories_insert_admin on public.categories
  for insert to authenticated with check (public.is_admin());
create policy categories_update_admin on public.categories
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy categories_delete_admin on public.categories
  for delete to authenticated using (public.is_admin());

-- ── questions et propositions : RÉSERVÉES à l'administrateur (elles contiennent les bonnes réponses)
grant select, insert, update, delete on public.questions to authenticated;
grant select, insert, update, delete on public.answer_options to authenticated;
create policy questions_admin_all on public.questions
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy answer_options_admin_all on public.answer_options
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ── parties : un joueur ne lit que les siennes ; AUCUNE écriture directe (fonctions serveur uniquement)
grant select on public.games to authenticated;
grant select on public.game_questions to authenticated;
create policy games_select_own on public.games
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy game_questions_select_own on public.game_questions
  for select to authenticated
  using (
    exists (select 1 from public.games g
            where g.id = game_questions.game_id and (g.user_id = auth.uid() or public.is_admin()))
  );

-- ── compétitions : les compétitions publiées sont publiques ; les questions tirées restent secrètes
grant select on public.competitions to anon, authenticated;
grant insert, update, delete on public.competitions to authenticated;
grant select, insert, update, delete on public.competition_questions to authenticated;
create policy competitions_select on public.competitions
  for select to anon, authenticated
  using (is_published or public.is_admin());
create policy competitions_admin_write on public.competitions
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy competition_questions_admin_all on public.competition_questions
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ── duels / équipes : visibles uniquement par leurs participants (utile pour Supabase Realtime)
grant select on public.matches to authenticated;
grant select on public.match_teams to authenticated;
grant select on public.match_players to authenticated;
create policy matches_select_member on public.matches
  for select to authenticated using (public.is_match_member(id));
create policy match_teams_select_member on public.match_teams
  for select to authenticated using (public.is_match_member(match_id));
create policy match_players_select_member on public.match_players
  for select to authenticated using (public.is_match_member(match_id));
-- match_questions : aucun droit (uniquement lue par les fonctions serveur)

-- ── actualités : publiques si publiées ; écriture réservée à l'administrateur
grant select on public.news_posts to anon, authenticated;
grant insert, update, delete on public.news_posts to authenticated;
create policy news_select on public.news_posts
  for select to anon, authenticated
  using (is_published or public.is_admin());
create policy news_admin_write on public.news_posts
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ── vue des totaux : lecture limitée par la RLS de la table games (security_invoker)
grant select on public.player_totals to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Temps réel (Supabase Realtime) pour le suivi des duels et des équipes
--    (ignoré s'il n'y a pas de publication « supabase_realtime », par ex. en test local)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.matches;
    alter publication supabase_realtime add table public.match_players;
  end if;
exception when duplicate_object then
  null;
end;
$$;


-- ▶▶▶ 20260101000200_game_functions.sql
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


-- ▶▶▶ 20260101000300_social_functions.sql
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


-- ▶▶▶ 20260101000400_admin_functions.sql
-- =============================================================================
--  QUIZ SERVANT DE MESSE — 5/6 : fonctions d'administration
-- =============================================================================
--  Toutes ces fonctions vérifient is_admin() CÔTÉ BASE. Masquer un bouton dans
--  l'interface ne protège rien : c'est ce contrôle-ci qui protège.
--
--  Premier administrateur : après votre inscription, exécutez dans le SQL Editor de Supabase
--    update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'vous@exemple.com');
--  (voir docs/GUIDE_SUPABASE.md). Ensuite, les rôles se gèrent depuis l'espace Admin.
-- =============================================================================

create or replace function public._require_admin()
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not public.is_admin() then raise exception 'forbidden'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Créer / modifier une question avec ses propositions (opération atomique)
--   p = {
--     id?, category_id, type, difficulty, statement, explanation,
--     reference?, reference_verified?, validation_status?, validation_note?,
--     local_adaptation?, is_active?, is_demo?,
--     options: [ { id?, label, is_correct } ... ]
--   }
-- ---------------------------------------------------------------------------
create or replace function public.admin_upsert_question(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_type text := coalesce(p ->> 'type', 'single');
  v_status text := coalesce(p ->> 'validation_status', 'a_valider');
  v_ref text := nullif(btrim(coalesce(p ->> 'reference', '')), '');
  v_ref_ok boolean := coalesce((p ->> 'reference_verified')::boolean, false);
  v_opt jsonb;
  v_keep uuid[] := '{}';
  v_pos int := 0;
  v_opt_id uuid;
  v_old public.questions;
begin
  perform public._require_admin();

  if p is null or jsonb_typeof(p -> 'options') <> 'array' then
    raise exception 'invalid_question: la liste des propositions est obligatoire';
  end if;
  if not exists (select 1 from public.categories where id = nullif(p ->> 'category_id', '')::uuid) then
    raise exception 'invalid_question: catégorie introuvable';
  end if;
  if v_status not in ('a_valider', 'valide') then
    raise exception 'invalid_question: statut de validation inconnu';
  end if;
  if v_ref_ok and v_ref is null then
    raise exception 'invalid_question: une référence marquée « vérifiée » doit être renseignée';
  end if;

  if v_id is null then
    insert into public.questions (
      category_id, type, difficulty, statement, explanation, reference, reference_verified,
      validation_status, validation_note, validated_by, validated_at,
      local_adaptation, is_demo, is_active, created_by
    ) values (
      (p ->> 'category_id')::uuid, v_type, coalesce(p ->> 'difficulty', 'debutant'),
      btrim(coalesce(p ->> 'statement', '')), btrim(coalesce(p ->> 'explanation', '')),
      v_ref, v_ref_ok, v_status, nullif(btrim(coalesce(p ->> 'validation_note', '')), ''),
      case when v_status = 'valide' then v_uid end,
      case when v_status = 'valide' then now() end,
      coalesce((p ->> 'local_adaptation')::boolean, false),
      coalesce((p ->> 'is_demo')::boolean, false),
      coalesce((p ->> 'is_active')::boolean, true),
      v_uid
    ) returning id into v_id;
  else
    select * into v_old from public.questions where id = v_id for update;
    if not found then raise exception 'question_not_found'; end if;
    update public.questions set
      category_id = (p ->> 'category_id')::uuid,
      type = v_type,
      difficulty = coalesce(p ->> 'difficulty', 'debutant'),
      statement = btrim(coalesce(p ->> 'statement', '')),
      explanation = btrim(coalesce(p ->> 'explanation', '')),
      reference = v_ref,
      reference_verified = v_ref_ok,
      validation_status = v_status,
      validation_note = nullif(btrim(coalesce(p ->> 'validation_note', '')), ''),
      validated_by = case when v_status = 'valide' then coalesce(v_old.validated_by, v_uid) end,
      validated_at = case when v_status = 'valide' then coalesce(v_old.validated_at, now()) end,
      local_adaptation = coalesce((p ->> 'local_adaptation')::boolean, false),
      is_demo = coalesce((p ->> 'is_demo')::boolean, v_old.is_demo),
      is_active = coalesce((p ->> 'is_active')::boolean, true)
    where id = v_id;
  end if;

  -- Propositions : on garde les identifiants existants (l'historique des parties reste lisible)
  update public.answer_options set position = position + 1000 where question_id = v_id;

  for v_opt in select * from jsonb_array_elements(p -> 'options') loop
    v_opt_id := nullif(v_opt ->> 'id', '')::uuid;
    if v_opt_id is not null and exists (select 1 from public.answer_options where id = v_opt_id and question_id = v_id) then
      update public.answer_options
         set label = btrim(coalesce(v_opt ->> 'label', '')),
             is_correct = coalesce((v_opt ->> 'is_correct')::boolean, false),
             position = v_pos
       where id = v_opt_id;
    else
      insert into public.answer_options (question_id, position, label, is_correct)
      values (v_id, v_pos, btrim(coalesce(v_opt ->> 'label', '')), coalesce((v_opt ->> 'is_correct')::boolean, false))
      returning id into v_opt_id;
    end if;
    v_keep := v_keep || v_opt_id;
    v_pos := v_pos + 1;
  end loop;

  delete from public.answer_options where question_id = v_id and not (id = any (v_keep));

  perform public.check_question_integrity(v_id);   -- erreur claire immédiate
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Supprimer une question (refusé si elle a déjà été jouée : la désactiver à la place)
-- ---------------------------------------------------------------------------
create or replace function public.admin_delete_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  delete from public.questions where id = p_question_id;
  if not found then raise exception 'question_not_found'; end if;
exception when foreign_key_violation or restrict_violation then
  -- ON DELETE RESTRICT lève restrict_violation (23001), NO ACTION lève foreign_key_violation (23503)
  raise exception 'question_in_use';
end;
$$;

-- ---------------------------------------------------------------------------
-- Rôles : promouvoir / rétrograder (jamais soi-même, jamais le dernier administrateur)
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  if p_role not in ('player', 'admin') then raise exception 'invalid_role'; end if;
  if p_user_id = auth.uid() then raise exception 'cannot_change_own_role'; end if;
  update public.profiles set role = p_role where id = p_user_id;
  if not found then raise exception 'user_not_found'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Utilisateurs (l'administrateur voit l'e-mail pour gérer les comptes)
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_users(
  p_search text default null, p_limit int default 50, p_offset int default 0
)
returns table (
  id uuid, pseudo text, first_name text, parish text, city text, show_parish_public boolean,
  role text, email text, created_at timestamptz, last_sign_in_at timestamptz,
  games_played bigint, total_points bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  return query
  select p.id, p.pseudo, p.first_name, p.parish, p.city, p.show_parish_public, p.role,
         u.email::text, p.created_at, u.last_sign_in_at,
         coalesce(t.games_played, 0), coalesce(t.total_points, 0)
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.player_totals t on t.user_id = p.id
  where p_search is null or btrim(p_search) = ''
     or p.pseudo ilike '%' || btrim(p_search) || '%'
     or u.email ilike '%' || btrim(p_search) || '%'
     or p.parish ilike '%' || btrim(p_search) || '%'
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- Résultats récents de tous les joueurs
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_results(p_limit int default 50, p_offset int default 0)
returns table (
  game_id uuid, pseudo text, mode text, category_name text, difficulty text, score int,
  correct_count int, question_count int, total_time_ms bigint, finished_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  return query
  select g.id, p.pseudo, g.mode, c.name, g.difficulty, g.score, g.correct_count,
         g.question_count, g.total_time_ms, g.finished_at
  from public.games g
  join public.profiles p on p.id = g.user_id
  left join public.categories c on c.id = g.category_id
  where g.status = 'completed'
  order by g.finished_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- Chiffres clés du tableau de bord
-- ---------------------------------------------------------------------------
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
    'users', (select count(*) from public.profiles),
    'users_7d', (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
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
-- Compétitions : création / modification (tirage des questions côté serveur)
--   p = { id?, title, description, category_id?, difficulty?, question_count, time_limit_seconds,
--         starts_at, ends_at, max_attempts, is_published, question_ids? (liste manuelle), redraw? }
--   Dès qu'une partie a été jouée, les questions et les règles sont verrouillées (équité).
-- ---------------------------------------------------------------------------
create or replace function public.admin_save_competition(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_cat uuid := nullif(p ->> 'category_id', '')::uuid;
  v_diff text := nullif(p ->> 'difficulty', '');
  v_count int := coalesce((p ->> 'question_count')::int, 10);
  v_manual uuid[];
  v_ids uuid[];
  v_locked boolean := false;
  v_redraw boolean := coalesce((p ->> 'redraw')::boolean, false);
  v_unvalidated int;
begin
  perform public._require_admin();

  if jsonb_typeof(p -> 'question_ids') = 'array' and jsonb_array_length(p -> 'question_ids') > 0 then
    select array_agg(x::uuid) into v_manual from jsonb_array_elements_text(p -> 'question_ids') x;
    v_count := cardinality(v_manual);
  end if;

  if v_id is not null then
    select exists (select 1 from public.games where competition_id = v_id) into v_locked;
    if not exists (select 1 from public.competitions where id = v_id) then raise exception 'competition_not_found'; end if;
  end if;

  if v_id is null then
    insert into public.competitions (
      title, description, category_id, difficulty, question_count, time_limit_seconds,
      starts_at, ends_at, max_attempts, is_published, created_by
    ) values (
      btrim(coalesce(p ->> 'title', '')), coalesce(p ->> 'description', ''), v_cat, v_diff, v_count,
      coalesce((p ->> 'time_limit_seconds')::int, 20),
      (p ->> 'starts_at')::timestamptz, (p ->> 'ends_at')::timestamptz,
      coalesce((p ->> 'max_attempts')::int, 1), coalesce((p ->> 'is_published')::boolean, false), v_uid
    ) returning id into v_id;
    v_redraw := true;
  elsif v_locked then
    -- Parties déjà jouées : seuls le texte, la date de fin et la publication peuvent changer
    update public.competitions set
      title = btrim(coalesce(p ->> 'title', title)),
      description = coalesce(p ->> 'description', description),
      ends_at = coalesce((p ->> 'ends_at')::timestamptz, ends_at),
      is_published = coalesce((p ->> 'is_published')::boolean, is_published)
    where id = v_id;
    v_redraw := false;
  else
    update public.competitions set
      title = btrim(coalesce(p ->> 'title', '')), description = coalesce(p ->> 'description', ''),
      category_id = v_cat, difficulty = v_diff, question_count = v_count,
      time_limit_seconds = coalesce((p ->> 'time_limit_seconds')::int, 20),
      starts_at = (p ->> 'starts_at')::timestamptz, ends_at = (p ->> 'ends_at')::timestamptz,
      max_attempts = coalesce((p ->> 'max_attempts')::int, 1),
      is_published = coalesce((p ->> 'is_published')::boolean, false)
    where id = v_id;
    v_redraw := v_redraw or v_manual is not null
                or not exists (select 1 from public.competition_questions where competition_id = v_id);
  end if;

  if v_redraw then
    if v_manual is not null then
      v_ids := v_manual;
      if (select count(*) from public.questions where id = any (v_ids) and is_active) <> cardinality(v_ids) then
        raise exception 'invalid_question_selection';
      end if;
    else
      v_ids := public._pick_questions(v_cat, v_diff, v_count);
      if v_ids is null or cardinality(v_ids) < v_count then
        raise exception 'not_enough_questions';
      end if;
    end if;
    delete from public.competition_questions where competition_id = v_id;
    insert into public.competition_questions (competition_id, position, question_id)
    select v_id, t.ord - 1, t.qid from unnest(v_ids) with ordinality as t(qid, ord);
    update public.competitions set question_count = cardinality(v_ids) where id = v_id;
  end if;

  select count(*) into v_unvalidated
  from public.competition_questions cq join public.questions q on q.id = cq.question_id
  where cq.competition_id = v_id and q.validation_status <> 'valide';

  return jsonb_build_object('id', v_id, 'locked', v_locked, 'unvalidated_questions', v_unvalidated);
end;
$$;

create or replace function public.admin_delete_competition(p_competition_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  if exists (select 1 from public.games where competition_id = p_competition_id) then
    raise exception 'competition_has_games';
  end if;
  delete from public.competitions where id = p_competition_id;
  if not found then raise exception 'competition_not_found'; end if;
end;
$$;

-- Les droits d'exécution de ces fonctions sont centralisés dans la migration 6 (liste blanche).


-- ▶▶▶ 20260101000500_grants.sql
-- =============================================================================
--  QUIZ SERVANT DE MESSE — 6/6 : droits d'exécution des fonctions (liste blanche)
-- =============================================================================
--  PostgreSQL rend toute nouvelle fonction exécutable par tout le monde (PUBLIC).
--  On retire donc TOUT, puis on accorde explicitement, fonction par fonction.
--  Chaque fonction sensible (SECURITY DEFINER) re-vérifie en plus l'identité
--  (auth.uid()) et le rôle (is_admin()) à l'intérieur.
--
--  À relancer si vous ajoutez vous-même de nouvelles fonctions.
-- =============================================================================

revoke execute on all functions in schema public from public, anon, authenticated;

-- ── Utilisées DANS les politiques RLS (le rôle qui lit la table doit pouvoir les appeler)
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_match_member(uuid) to authenticated;

-- ── Publiques (visiteurs non connectés compris) : ne renvoient que pseudonymes et totaux
grant execute on function public.get_category_counts() to anon, authenticated;
grant execute on function public.is_pseudo_available(text) to anon, authenticated;
grant execute on function public.get_leaderboard(text, uuid, int) to anon, authenticated;
grant execute on function public.get_parish_leaderboard(text, int) to anon, authenticated;
grant execute on function public.list_competitions() to anon, authenticated;
grant execute on function public.get_competition_ranking(uuid, int) to anon, authenticated;
grant execute on function public.get_competition_parish_ranking(uuid) to anon, authenticated;

-- ── Joueurs connectés
grant execute on function public.start_game(uuid, text, int, int, uuid) to authenticated;
grant execute on function public.get_game_state(uuid) to authenticated;
grant execute on function public.submit_answer(uuid, uuid[]) to authenticated;
grant execute on function public.finish_game(uuid) to authenticated;
grant execute on function public.abandon_game(uuid) to authenticated;
grant execute on function public.get_game_review(uuid) to authenticated;
grant execute on function public.get_my_history(int, int) to authenticated;
grant execute on function public.get_my_stats() to authenticated;
grant execute on function public.get_my_rank(text, uuid) to authenticated;
grant execute on function public.get_my_badges() to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.create_match(text, uuid, text, int, int, text, text[]) to authenticated;
grant execute on function public.join_match(text, uuid) to authenticated;
grant execute on function public.choose_team(uuid, uuid) to authenticated;
grant execute on function public.leave_match(uuid) to authenticated;
grant execute on function public.start_match(uuid) to authenticated;
grant execute on function public.get_match(uuid) to authenticated;
grant execute on function public.list_my_matches() to authenticated;

-- ── Administration (réservées aux comptes connectés ET contrôlées par is_admin() à l'intérieur)
grant execute on function public.admin_upsert_question(jsonb) to authenticated;
grant execute on function public.admin_delete_question(uuid) to authenticated;
grant execute on function public.admin_set_role(uuid, text) to authenticated;
grant execute on function public.admin_list_users(text, int, int) to authenticated;
grant execute on function public.admin_list_results(int, int) to authenticated;
grant execute on function public.admin_dashboard_stats() to authenticated;
grant execute on function public.admin_save_competition(jsonb) to authenticated;
grant execute on function public.admin_delete_competition(uuid) to authenticated;

-- Les fonctions préfixées par « _ » (internes) et les fonctions de déclencheur ne sont
-- PAS appelables depuis le navigateur : elles n'apparaissent volontairement pas ci-dessus.


-- ▶▶▶ 20260101000600_progression.sql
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


-- ▶▶▶ 20260101000700_gouvernance.sql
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


-- ▶▶▶ 20260101000800_invites_consentement.sql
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


-- ▶▶▶ seed.sql (contenu de démonstration)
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
