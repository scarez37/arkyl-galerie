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
