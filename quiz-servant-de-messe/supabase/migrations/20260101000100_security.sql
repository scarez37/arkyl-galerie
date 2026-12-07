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
