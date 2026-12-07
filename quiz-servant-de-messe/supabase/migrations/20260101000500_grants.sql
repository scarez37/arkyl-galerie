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
