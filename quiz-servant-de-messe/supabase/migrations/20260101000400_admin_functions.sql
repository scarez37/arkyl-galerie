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
