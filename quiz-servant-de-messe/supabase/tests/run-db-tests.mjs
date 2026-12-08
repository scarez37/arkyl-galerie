// Tests de la base de données sur un vrai moteur PostgreSQL (PGlite, sans installation).
// Lancer :  npm run db:test
//
// On rejoue les migrations sur une base vide qui imite Supabase (rôles anon / authenticated,
// auth.uid()), puis on vérifie : RLS, droits d'exécution, calcul des points, anti-triche,
// classements, administration, compétitions, duels et équipes.
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const db = new PGlite()

// ── Aides ────────────────────────────────────────────────────────────────────
const rows = async (q, params) => (await db.query(q, params)).rows
const one = async (q, params) => (await rows(q, params))[0]
async function as(role, uid = null) {
  await db.exec('reset role')
  if (role !== 'postgres') await db.exec(`set role ${role}`)
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? ''])
}
const asUser = (uid) => as('authenticated', uid)
const asAnon = () => as('anon')
const asSuper = () => as('postgres')
const call = async (fn, ...args) => {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ')
  return (await one(`select public.${fn}(${ph}) as r`, args)).r
}
const rejects = (p, re) => assert.rejects(p, (e) => re.test(e.message) || (assert.fail(`message inattendu : ${e.message}`), false))

let ids = {}
async function addUser(key, email, meta = {}) {
  await asSuper()
  const u = await one('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', [
    email,
    JSON.stringify(meta),
  ])
  ids[key] = u.id
  return u.id
}
async function addCategory(slug, name) {
  await asSuper()
  return (await one('insert into public.categories (slug, name) values ($1, $2) returning id', [slug, name])).id
}
async function createQuestion(cat, opts) {
  await asSuper()
  const { type = 'single', difficulty = 'debutant', statement, correct, wrong, validated = false, active = true } = opts
  let qid
  await db.transaction(async (tx) => {
    const q = await tx.query(
      `insert into public.questions (category_id, type, difficulty, statement, explanation, validation_status, is_active)
       values ($1,$2,$3,$4,'Explication de test.',$5,$6) returning id`,
      [cat, type, difficulty, statement ?? `Question ${Math.random()}`, validated ? 'valide' : 'a_valider', active],
    )
    qid = q.rows[0].id
    let pos = 0
    for (const l of correct) await tx.query('insert into public.answer_options (question_id, position, label, is_correct) values ($1,$2,$3,true)', [qid, pos++, l])
    for (const l of wrong) await tx.query('insert into public.answer_options (question_id, position, label, is_correct) values ($1,$2,$3,false)', [qid, pos++, l])
  })
  return qid
}
const optionIds = async (qid, correct) => {
  await asSuper()
  return (await rows('select id from public.answer_options where question_id = $1 and is_correct = $2 order by id', [qid, correct])).map((r) => r.id)
}
/** Joue une partie complète ; `pick(question)` renvoie 'right' | 'wrong' | 'none' */
async function playGame(uid, start, pick = () => 'right') {
  await asUser(uid)
  const g = await call('start_game', ...start)
  let q = g.question
  const results = []
  while (q) {
    const mode = pick(q)
    const opts = mode === 'none' ? [] : await optionIds(q.id, mode === 'right')
    await asUser(uid)
    const r = await call('submit_answer', g.game_id, mode === 'none' ? [] : mode === 'right' ? opts : opts.slice(0, 1))
    results.push(r)
    if (r.is_last) break
    q = (await call('get_game_state', g.game_id)).question
  }
  const fin = await call('finish_game', g.game_id)
  return { game: g, results, fin }
}

// ── Mise en place ────────────────────────────────────────────────────────────
let cats = {}
before(async () => {
  await db.exec(readFileSync(join(here, 'supabase-stub.sql'), 'utf8'))
  for (const f of readdirSync(join(root, 'migrations')).sort()) {
    await db.exec(readFileSync(join(root, 'migrations', f), 'utf8'))
  }
  cats.a = await addCategory('liturgie', 'Liturgie')
  cats.b = await addCategory('objets', 'Objets liturgiques')
  for (let i = 0; i < 8; i++) {
    await createQuestion(cats.a, { statement: `Question A numéro ${i}`, difficulty: i < 4 ? 'debutant' : 'avance', correct: ['Bonne'], wrong: ['Faux 1', 'Faux 2', 'Faux 3'], validated: i % 2 === 0 })
  }
  for (let i = 0; i < 6; i++) {
    await createQuestion(cats.b, { statement: `Question B numéro ${i}`, difficulty: 'intermediaire', correct: ['Bonne'], wrong: ['Faux 1', 'Faux 2'] })
  }
  cats.m = await addCategory('choix-multiples', 'Choix multiples')
  await createQuestion(cats.m, { statement: 'Question à choix multiples', type: 'multiple', correct: ['Un', 'Deux'], wrong: ['Trois', 'Quatre'] })
  await createQuestion(cats.a, { statement: 'Question vrai ou faux', type: 'true_false', correct: ['Vrai'], wrong: ['Faux'] })
  await createQuestion(cats.a, { statement: 'Question inactive', active: false, correct: ['Bonne'], wrong: ['Faux'] })

  await addUser('alice', 'alice@test.ci', { pseudo: 'Alice_S', first_name: 'Alice', parish: 'Saint Jean', city: 'Abidjan', show_parish_public: true })
  await addUser('bob', 'bob@test.ci', { pseudo: 'bobby', parish: 'saint  jean', show_parish_public: true })
  await addUser('carol', 'carol@test.ci', { pseudo: 'Carol', parish: 'Sainte Anne', show_parish_public: false })
  await addUser('dave', 'dave@test.ci', { pseudo: 'Dave' })
  await addUser('boss', 'boss@test.ci', { pseudo: 'Responsable' })
  await addUser('chief', 'chief@test.ci', { pseudo: 'ChefSuprême' })
  await asSuper()
  await db.query("update public.profiles set role = 'admin' where id = $1", [ids.boss])
  await call('bootstrap_super_admin', 'CHIEF@test.ci')   // la procédure serveur (insensible à la casse)
})

// ── Tests ────────────────────────────────────────────────────────────────────
describe('Inscription et profils', () => {
  it('crée un profil automatiquement à partir des métadonnées', async () => {
    await asSuper()
    const p = await one('select * from public.profiles where id = $1', [ids.alice])
    assert.equal(p.pseudo, 'Alice_S')
    assert.equal(p.role, 'player')
    assert.equal(p.show_parish_public, true)
  })

  it('génère un pseudonyme libre si le pseudonyme est invalide ou déjà pris (insensible à la casse)', async () => {
    const a = await addUser('x1', 'x1@test.ci', { pseudo: 'alice_s' })
    const b = await addUser('x2', 'x2@test.ci', { pseudo: '!!' })
    const c = await addUser('x3', 'x3@test.ci', {})
    await asSuper()
    for (const id of [a, b, c]) {
      const p = await one('select pseudo from public.profiles where id = $1', [id])
      assert.match(p.pseudo, /^Servant[0-9a-f]+$/)
    }
  })

  it('refuse le partage public de la paroisse si aucune paroisse n’est renseignée', async () => {
    const id = await addUser('x4', 'x4@test.ci', { pseudo: 'SansParoisse', show_parish_public: true })
    await asSuper()
    assert.equal((await one('select show_parish_public from public.profiles where id = $1', [id])).show_parish_public, false)
  })

  it('is_pseudo_available fonctionne pour un visiteur', async () => {
    await asAnon()
    assert.equal(await call('is_pseudo_available', 'alice_s'), false)
    assert.equal(await call('is_pseudo_available', 'LibreChoix'), true)
    assert.equal(await call('is_pseudo_available', 'x'), false)
  })

  it('un joueur ne voit que son propre profil', async () => {
    await asUser(ids.alice)
    const r = await rows('select id from public.profiles')
    assert.deepEqual(r.map((x) => x.id), [ids.alice])
  })

  it('un visiteur ne peut pas lire les profils', async () => {
    await asAnon()
    await rejects(rows('select * from public.profiles'), /permission denied/)
  })

  it('un joueur peut modifier son pseudonyme mais PAS son rôle', async () => {
    await asUser(ids.dave)
    await db.query("update public.profiles set pseudo = 'DaveBis' where id = $1", [ids.dave])
    await rejects(db.query("update public.profiles set role = 'admin' where id = $1", [ids.dave]), /permission denied/)
    await asSuper()
    assert.equal((await one('select role from public.profiles where id = $1', [ids.dave])).role, 'player')
  })

  it('un joueur ne peut pas modifier le profil d’un autre', async () => {
    await asUser(ids.dave)
    const r = await db.query("update public.profiles set pseudo = 'Pirate' where id = $1", [ids.alice])
    assert.equal(r.affectedRows, 0)
  })

  it('refuse un pseudonyme déjà pris', async () => {
    await asUser(ids.dave)
    await rejects(db.query("update public.profiles set pseudo = 'ALICE_s' where id = $1", [ids.dave]), /duplicate key|unique/)
  })
})

describe('Sécurité des tables (RLS)', () => {
  it('les joueurs ne peuvent pas lire les questions ni les bonnes réponses', async () => {
    await asUser(ids.alice)
    assert.equal((await rows('select * from public.questions')).length, 0)
    assert.equal((await rows('select * from public.answer_options')).length, 0)
  })

  it('un visiteur n’a aucun accès aux questions', async () => {
    await asAnon()
    await rejects(rows('select * from public.questions'), /permission denied/)
    await rejects(rows('select * from public.answer_options'), /permission denied/)
  })

  it('l’administrateur lit les questions', async () => {
    await asUser(ids.boss)
    assert.ok((await rows('select * from public.questions')).length > 10)
  })

  it('aucune écriture directe dans les parties / scores', async () => {
    await asUser(ids.alice)
    await rejects(
      db.query("insert into public.games (user_id, question_count, time_limit_seconds, points_correct, speed_bonus_max, score, status) values ($1, 5, 20, 10, 5, 9999, 'completed')", [ids.alice]),
      /permission denied/,
    )
  })

  it('un joueur ne peut pas modifier un score existant', async () => {
    await asUser(ids.alice)
    await rejects(db.query('update public.games set score = 9999'), /permission denied/)
  })

  it('un joueur non administrateur ne peut pas créer de catégorie ni modifier les réglages', async () => {
    await asUser(ids.alice)
    await rejects(db.query("insert into public.categories (slug, name) values ('pirate', 'Pirate')"), /row-level security/)
    const r = await db.query('update public.app_settings set points_correct = 99')
    assert.equal(r.affectedRows, 0)
  })

  it('l’administrateur peut modifier les réglages et les catégories', async () => {
    await asUser(ids.boss)
    const r = await db.query('update public.app_settings set speed_bonus_max = 5')
    assert.equal(r.affectedRows, 1)
    await db.query("insert into public.categories (slug, name) values ('temp-cat', 'Catégorie temporaire')")
    await db.query("delete from public.categories where slug = 'temp-cat'")
  })

  it('les réglages sont lisibles par un visiteur', async () => {
    await asAnon()
    assert.equal((await one('select points_correct from public.app_settings')).points_correct, 10)
  })

  it('les catégories sont publiques ; une catégorie désactivée est cachée aux joueurs', async () => {
    await asSuper()
    const inactive = (await one("insert into public.categories (slug, name, is_active) values ('cachee', 'Cachée', false) returning id")).id
    await asAnon()
    const r = await rows('select slug from public.categories')
    assert.ok(r.some((c) => c.slug === 'liturgie'))
    assert.ok(!r.some((c) => c.slug === 'cachee'))
    await asSuper()
    await db.query('delete from public.categories where id = $1', [inactive])
  })

  it('l’intégrité des questions est imposée par la base (aucune bonne réponse refusée)', async () => {
    await asSuper()
    await rejects(
      db.transaction(async (tx) => {
        const q = await tx.query("insert into public.questions (category_id, type, statement, explanation) values ($1,'single','Sans bonne réponse ?','Explication.') returning id", [cats.a])
        await tx.query("insert into public.answer_options (question_id, position, label, is_correct) values ($1,0,'A',false),($1,1,'B',false)", [q.rows[0].id])
      }),
      /invalid_question/,
    )
  })

  it('refuse une question à choix unique avec deux bonnes réponses', async () => {
    await asSuper()
    await rejects(createQuestion(cats.a, { statement: 'Deux bonnes ?', correct: ['A', 'B'], wrong: ['C'] }), /invalid_question/)
  })
})

describe('Droits d’exécution des fonctions (liste blanche)', () => {
  const publicOk = new Set(['is_admin', 'get_category_counts', 'is_pseudo_available', 'get_leaderboard', 'get_parish_leaderboard', 'list_competitions', 'get_competition_ranking', 'get_competition_parish_ranking', 'get_public_stats'])

  it('un visiteur ne peut exécuter QUE les fonctions publiques', async () => {
    await asSuper()
    const fns = await rows(`select p.proname, p.oid, pg_get_function_identity_arguments(p.oid) as args from pg_proc p
                            join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`)
    const bad = []
    for (const f of fns) {
      const anon = (await one('select has_function_privilege($1, $2, $3) as ok', ['anon', f.oid, 'EXECUTE'])).ok
      if (anon && !publicOk.has(f.proname)) bad.push(f.proname)
    }
    assert.deepEqual(bad, [], `exécutables par un visiteur : ${bad.join(', ')}`)
  })

  it('les fonctions internes et déclencheurs ne sont exécutables par aucun rôle navigateur', async () => {
    await asSuper()
    const fns = await rows(`select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                            where n.nspname = 'public' and (p.proname like '\\_%' or p.proname like 'trg\\_%' or p.proname in ('handle_new_user','set_updated_at','check_question_integrity'))`)
    assert.ok(fns.length >= 8)
    for (const f of fns) {
      for (const role of ['anon', 'authenticated']) {
        assert.equal((await one('select has_function_privilege($1, $2, $3) as ok', [role, f.oid, 'EXECUTE'])).ok, false, `${f.proname} exécutable par ${role}`)
      }
    }
  })

  it('un visiteur ne peut pas démarrer une partie ni appeler une fonction admin', async () => {
    await asAnon()
    await rejects(call('start_game'), /permission denied/)
    await rejects(call('admin_dashboard_stats'), /permission denied/)
  })

  it('aucune table sensible n’est accessible à un visiteur', async () => {
    await asSuper()
    const tables = ['profiles', 'questions', 'answer_options', 'games', 'game_questions', 'matches', 'match_players', 'match_teams', 'match_questions', 'competition_questions']
    for (const t of tables) {
      assert.equal((await one('select has_table_privilege($1, $2, $3) as ok', ['anon', `public.${t}`, 'SELECT'])).ok, false, `anon peut lire ${t}`)
    }
    for (const t of ['match_questions']) {
      assert.equal((await one('select has_table_privilege($1, $2, $3) as ok', ['authenticated', `public.${t}`, 'SELECT'])).ok, false)
    }
  })
})

describe('Partie solo : questions, chronomètre, points', () => {
  it('ne révèle jamais les bonnes réponses dans la question servie', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.a, null, 5, 20)
    const flat = JSON.stringify(g)
    assert.ok(!flat.includes('is_correct'))
    assert.ok(!flat.includes('explanation'))
    assert.equal(g.total, 5)
    assert.equal(g.question.position, 0)
    assert.ok(g.question.options.length >= 2)
    await call('abandon_game', g.game_id)
  })

  it('tire seulement des questions actives de la catégorie demandée', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.b, 'intermediaire', 20, 20)
    assert.equal(g.total, 6)
    await call('abandon_game', g.game_id)
    await asSuper()
    const inactive = await one("select count(*) from public.game_questions gq join public.questions q on q.id = gq.question_id where q.is_active = false")
    assert.equal(Number(inactive.count), 0)
  })

  it('refuse de démarrer sans question disponible', async () => {
    await asUser(ids.alice)
    await rejects(call('start_game', cats.b, 'expert'), /no_questions/)
  })

  it('bonne réponse = 10 points + bonus de rapidité (0 à 5)', async () => {
    const { results, fin } = await playGame(ids.alice, [cats.b, null, 3, 20])
    for (const r of results) {
      assert.equal(r.is_correct, true)
      assert.ok(r.bonus >= 0 && r.bonus <= 5)
      assert.equal(r.points, 10 + r.bonus)
    }
    assert.equal(fin.correct_count, 3)
    assert.equal(fin.wrong_count, 0)
    assert.equal(fin.percent, 100)
    assert.ok(fin.score >= 30 && fin.score <= 45)
    assert.equal(fin.max_score, 45)
  })

  it('mauvaise réponse ou absence de réponse = 0 point', async () => {
    let i = 0
    const { results, fin } = await playGame(ids.alice, [cats.b, null, 3, 20], () => (i++ === 0 ? 'wrong' : 'none'))
    assert.deepEqual(results.map((r) => r.points), [0, 0, 0])
    assert.equal(results[0].timed_out, false)
    assert.equal(results[1].timed_out, true)
    assert.equal(fin.score, 0)
    assert.equal(fin.wrong_count, 3)
  })

  it('le bonus est proportionnel au temps restant (mesuré par le serveur)', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.b, null, 1, 20)
    await asSuper()
    await db.query("update public.game_questions set served_at = now() - interval '5 seconds' where game_id = $1", [g.game_id])
    const right = await optionIds(g.question.id, true)
    await asUser(ids.alice)
    const r = await call('submit_answer', g.game_id, right)
    assert.equal(r.bonus, 4) // round(5 × (1 − 5/20)) = round(3,75)
    assert.equal(r.points, 14)
    assert.ok(r.time_ms >= 5000 && r.time_ms < 5500)
  })

  it('une réponse envoyée après la fin du chronomètre ne rapporte rien (anti-triche)', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.b, null, 1, 20)
    await asSuper()
    await db.query("update public.game_questions set served_at = now() - interval '60 seconds' where game_id = $1", [g.game_id])
    const right = await optionIds(g.question.id, true)
    await asUser(ids.alice)
    const r = await call('submit_answer', g.game_id, right)
    assert.equal(r.is_correct, false)
    assert.equal(r.timed_out, true)
    assert.equal(r.points, 0)
    assert.ok(r.correct_option_ids.length === 1, 'la correction est tout de même affichée')
  })

  it('la question reprise après rechargement conserve le chronomètre serveur', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.b, null, 2, 20)
    await asSuper()
    await db.query("update public.game_questions set served_at = now() - interval '8 seconds' where game_id = $1 and position = 0", [g.game_id])
    await asUser(ids.alice)
    const s = await call('get_game_state', g.game_id)
    assert.ok(s.question.remaining_ms > 11000 && s.question.remaining_ms <= 12000)
    assert.equal(s.question.id, g.question.id)
    await call('abandon_game', g.game_id)
  })

  it('choix multiples : il faut cocher exactement les bonnes propositions', async () => {
    const play = async (selection) => {
      await asUser(ids.alice)
      const g = await call('start_game', cats.m, null, 1, 20)
      assert.equal(g.question.type, 'multiple')
      const good = await optionIds(g.question.id, true)
      const bad = await optionIds(g.question.id, false)
      await asUser(ids.alice)
      return call('submit_answer', g.game_id, selection(good, bad))
    }
    assert.equal((await play((g) => g)).is_correct, true)
    assert.equal((await play((g) => [g[0]])).is_correct, false, 'réponse partielle')
    assert.equal((await play((g, b) => [...g, b[0]])).is_correct, false, 'réponse en trop')
  })

  it('refuse plusieurs réponses pour un choix unique et les propositions d’une autre question', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.b, null, 1, 20)
    const wrong = await optionIds(g.question.id, false)
    await asUser(ids.alice)
    await rejects(call('submit_answer', g.game_id, wrong), /too_many_options/)
    await asSuper()
    const foreign = (await one("select o.id from public.answer_options o join public.questions q on q.id = o.question_id where q.category_id = $1 limit 1", [cats.a])).id
    await asUser(ids.alice)
    await rejects(call('submit_answer', g.game_id, [foreign]), /invalid_option/)
  })

  it('une question ne peut être répondue qu’une fois et pas hors séquence', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.b, null, 2, 20)
    const right = await optionIds(g.question.id, true)
    await asUser(ids.alice)
    await call('submit_answer', g.game_id, right)
    // la question suivante n'a pas été servie : impossible d'y répondre
    await rejects(call('submit_answer', g.game_id, right), /question_not_served/)
  })

  it('une partie incomplète ne peut pas être terminée', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.b, null, 3, 20)
    await rejects(call('finish_game', g.game_id), /game_incomplete/)
    await call('abandon_game', g.game_id)
    await rejects(call('finish_game', g.game_id), /game_not_active/)
  })

  it('un joueur ne peut pas toucher la partie d’un autre', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.b, null, 1, 20)
    await asUser(ids.bob)
    await rejects(call('get_game_state', g.game_id), /game_not_found/)
    await rejects(call('submit_answer', g.game_id, []), /game_not_found/)
    await rejects(call('finish_game', g.game_id), /game_not_found/)
    assert.equal((await rows('select * from public.games')).length, 0, 'RLS : bob ne voit pas les parties d’alice')
    await asUser(ids.alice)
    await call('abandon_game', g.game_id)
  })

  it('terminer deux fois renvoie le même résultat (idempotent)', async () => {
    const { game, fin } = await playGame(ids.alice, [cats.b, null, 2, 20])
    await asUser(ids.alice)
    const again = await call('finish_game', game.game_id)
    assert.equal(again.score, fin.score)
  })

  it('la correction détaillée est disponible après la partie, jamais avant', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.b, null, 2, 20)
    await rejects(call('get_game_review', g.game_id), /game_not_completed/)
    await call('abandon_game', g.game_id)
    const { game } = await playGame(ids.alice, [cats.b, null, 2, 20], () => 'wrong')
    await asUser(ids.alice)
    const review = await call('get_game_review', game.game_id)
    assert.equal(review.questions.length, 2)
    assert.equal(review.questions[0].is_correct, false)
    assert.ok(review.questions[0].explanation)
    assert.ok(review.questions[0].options.some((o) => o.is_correct))
    assert.ok(review.questions[0].options.some((o) => o.selected))
    await asUser(ids.bob)
    await rejects(call('get_game_review', game.game_id), /game_not_found/)
  })

  it('les règles de points modifiées par l’admin ne s’appliquent qu’aux nouvelles parties', async () => {
    await asUser(ids.alice)
    const g1 = await call('start_game', cats.b, null, 1, 20)
    await asUser(ids.boss)
    await db.query('update public.app_settings set points_correct = 20, speed_bonus_max = 0')
    const right = await optionIds(g1.question.id, true)
    await asUser(ids.alice)
    const r1 = await call('submit_answer', g1.game_id, right)
    assert.equal(r1.points, 10 + r1.bonus, 'ancienne règle conservée')
    const { results } = await playGame(ids.alice, [cats.b, null, 1, 20])
    assert.equal(results[0].points, 20, 'nouvelle règle')
    await asUser(ids.boss)
    await db.query('update public.app_settings set points_correct = 10, speed_bonus_max = 5')
  })

  it('le réglage « questions validées uniquement » exclut les questions non validées', async () => {
    await asUser(ids.boss)
    await db.query('update public.app_settings set only_validated_questions = true')
    await asUser(ids.alice)
    const g = await call('start_game', cats.a, null, 20, 20)
    assert.ok(g.total <= 4, `seulement les questions validées (${g.total})`)
    await call('abandon_game', g.game_id)
    await asAnon()
    const counts = await rows('select * from public.get_category_counts()')
    const total = counts.filter((c) => c.category_id === cats.a).reduce((s, c) => s + Number(c.question_count), 0)
    assert.ok(total <= 4)
    await asUser(ids.boss)
    await db.query('update public.app_settings set only_validated_questions = false')
  })

  it('le temps de la partie est borné par les réglages', async () => {
    await asUser(ids.alice)
    const g = await call('start_game', cats.b, null, 1, 9999)
    assert.equal(g.time_limit_seconds, 60)
    await call('abandon_game', g.game_id)
    const g2 = await call('start_game', cats.b, null, 1, 1)
    assert.equal(g2.time_limit_seconds, 10)
    await call('abandon_game', g2.game_id)
  })
})

describe('Historique, statistiques, classements, récompenses', () => {
  before(async () => {
    await asSuper()
    await db.query('delete from public.games')
    await playGame(ids.alice, [cats.b, null, 4, 20])
    await playGame(ids.alice, [cats.b, null, 4, 20])
    await playGame(ids.bob, [cats.b, null, 4, 20], () => 'wrong')
    await playGame(ids.carol, [cats.a, null, 3, 20])
    await asUser(ids.dave)
    const abandoned = await call('start_game', cats.b, null, 3, 20)
    await call('abandon_game', abandoned.game_id)
  })

  it('l’historique ne contient que les parties terminées du joueur', async () => {
    await asUser(ids.alice)
    const h = await rows('select * from public.get_my_history(20, 0)')
    assert.equal(h.length, 2)
    await asUser(ids.dave)
    assert.equal((await rows('select * from public.get_my_history(20, 0)')).length, 0)
  })

  it('les statistiques personnelles sont correctes', async () => {
    await asUser(ids.bob)
    const s = await call('get_my_stats')
    assert.equal(s.games_played, 1)
    assert.equal(s.total_points, 0)
    assert.equal(s.total_wrong, 4)
    assert.equal(s.avg_percent, 0)
    assert.equal(s.by_category.length, 1)
  })

  it('le classement général est trié et visible par un visiteur, sans données personnelles', async () => {
    await asAnon()
    const lb = await rows('select * from public.get_leaderboard($1, null, 10)', ['all'])
    assert.equal(lb[0].pseudo, 'Alice_S')
    assert.equal(lb[0].rank, 1)
    assert.ok(lb[0].total_points >= 80)
    assert.deepEqual(Object.keys(lb[0]).sort(), ['avg_percent', 'best_score', 'games_played', 'is_me', 'parish', 'pseudo', 'rank', 'total_points'])
    assert.equal(lb.find((r) => r.pseudo === 'Dave'), undefined, 'partie abandonnée non comptée')
  })

  it('la paroisse n’est affichée qu’avec le consentement du joueur', async () => {
    await asAnon()
    const lb = await rows('select * from public.get_leaderboard($1, null, 10)', ['all'])
    assert.equal(lb.find((r) => r.pseudo === 'Alice_S').parish, 'Saint Jean')
    assert.equal(lb.find((r) => r.pseudo === 'Carol').parish, null)
  })

  it('classement par catégorie, hebdomadaire et mensuel', async () => {
    await asAnon()
    const byCat = await rows('select * from public.get_leaderboard($1, $2, 10)', ['all', cats.a])
    assert.deepEqual(byCat.map((r) => r.pseudo), ['Carol'])
    assert.equal((await rows('select * from public.get_leaderboard($1, null, 10)', ['week'])).length, 3)
    assert.equal((await rows('select * from public.get_leaderboard($1, null, 10)', ['month'])).length, 3)
    await asSuper()
    await db.query("update public.games set finished_at = now() - interval '40 days' where user_id = $1", [ids.bob])
    await asAnon()
    assert.equal((await rows('select * from public.get_leaderboard($1, null, 10)', ['month'])).length, 2)
    assert.equal((await rows('select * from public.get_leaderboard($1, null, 10)', ['all'])).length, 3)
    await rejects(rows('select * from public.get_leaderboard($1, null, 10)', ['siecle']), /invalid_period/)
  })

  it('« is_me » identifie le joueur connecté et get_my_rank donne son rang', async () => {
    await asUser(ids.alice)
    const lb = await rows('select * from public.get_leaderboard($1, null, 10)', ['all'])
    assert.equal(lb.filter((r) => r.is_me).length, 1)
    const me = await call('get_my_rank', 'all', null)
    assert.equal(me.rank, 1)
    await asUser(ids.dave)
    assert.equal((await call('get_my_rank', 'all', null)).rank, null)
  })

  it('classement des paroisses : consentement requis et minimum 2 joueurs', async () => {
    await asAnon()
    const pl = await rows('select * from public.get_parish_leaderboard($1, 10)', ['all'])
    // Alice « Saint Jean » + Bob « saint  jean » (espaces et casse normalisés) ; Carol n'a pas consenti
    assert.equal(pl.length, 1)
    assert.equal(Number(pl[0].players), 2)
    assert.ok(!JSON.stringify(pl).includes('Sainte Anne'))
  })

  it('récompenses : critères transparents et progression', async () => {
    await asUser(ids.alice)
    const b = await rows('select * from public.get_my_badges()')
    const by = Object.fromEntries(b.map((x) => [x.code, x]))
    assert.equal(by.debutant.earned, true)
    assert.equal(by.servant_applique.earned, false)
    // Les 2 parties d'Alice n'ont que 4 questions : elles ne comptent pas (critère : au moins 5 questions)
    assert.equal(by.servant_applique.progress, 0)
    assert.equal(by.servant_applique.target, 10)
    assert.ok(b.every((x) => x.criteria.length > 10))
    assert.deepEqual(b.map((x) => x.code), ['debutant', 'servant_applique', 'expert_liturgique', 'maitre_liturgie', 'champion'])
    await asUser(ids.dave)
    assert.equal((await rows('select * from public.get_my_badges()')).find((x) => x.code === 'debutant').earned, false)
  })

  it('« Servant appliqué » s’obtient avec 10 parties à 60 % de réussite moyenne', async () => {
    await asSuper()
    await db.query('delete from public.games where user_id = $1', [ids.carol])
    for (let i = 0; i < 10; i++) await playGame(ids.carol, [cats.b, null, 5, 20])
    await asUser(ids.carol)
    const b = (await rows('select * from public.get_my_badges()')).find((x) => x.code === 'servant_applique')
    assert.equal(b.earned, true)
  })
})

describe('Progression : XP, série de jours, objectifs de la semaine', () => {
  const obj = (p, code) => p.objectives.find((o) => o.code === code)

  it('un joueur sans partie : 0 XP, pas de série, aucun objectif atteint', async () => {
    await asUser(ids.dave)
    const p = await call('get_my_progress')
    assert.equal(Number(p.xp), 0)
    assert.equal(p.streak, 0)
    assert.equal(p.played_today, false)
    assert.equal(p.objectives.length, 5)
    assert.ok(p.objectives.every((o) => o.done === false && o.progress === 0 && o.target >= 1))
  })

  it('les XP sont exactement le total des points des parties terminées, calculé par le serveur', async () => {
    await asSuper()
    const expected = Number((await one("select coalesce(sum(score), 0) as s from public.games where user_id = $1 and status = 'completed'", [ids.carol])).s)
    assert.ok(expected > 0)
    await asUser(ids.carol)
    const p = await call('get_my_progress')
    assert.equal(Number(p.xp), expected)
    assert.equal(p.games_played, 10)
    assert.equal(p.played_today, true)
    assert.equal(p.streak, 1)
    assert.equal(Number(p.week_points), expected)
  })

  it('objectifs : seuils exacts, progression plafonnée à la cible', async () => {
    await asUser(ids.carol)
    const p = await call('get_my_progress')
    assert.deepEqual(p.objectives.map((o) => o.code), ['jour', 'trois_parties', 'quatre_vingts', 'explorateur', 'defi_avance'])
    assert.equal(obj(p, 'jour').done, true)
    assert.equal(obj(p, 'trois_parties').done, true)
    assert.equal(obj(p, 'trois_parties').progress, 3, 'plafonné à la cible')
    assert.equal(obj(p, 'quatre_vingts').done, true)
    assert.equal(obj(p, 'explorateur').progress, 1, 'une seule catégorie jouée')
    assert.equal(obj(p, 'explorateur').done, false)
    assert.equal(obj(p, 'defi_avance').done, false, 'aucune partie Tarcisius / Saint Augustin')
  })

  it('série : jours consécutifs, tolérante jusqu’à la fin de la journée, interrompue par un trou', async () => {
    await asSuper()
    await db.query('delete from public.games where user_id = $1', [ids.dave])
    const add = (daysAgo) =>
      db.query(
        `insert into public.games (user_id, mode, question_count, time_limit_seconds, points_correct, speed_bonus_max, status, score, correct_count, wrong_count, finished_at)
         values ($1, 'solo', 5, 20, 10, 5, 'completed', 50, 5, 0, now() - make_interval(days => $2))`,
        [ids.dave, daysAgo],
      )
    for (const d of [5, 3, 2, 1]) await add(d)
    await asUser(ids.dave)
    let p = await call('get_my_progress')
    assert.equal(p.streak, 3, 'hier, avant-hier et il y a 3 jours ; le trou d’il y a 4 jours interrompt la série')
    assert.equal(p.best_streak, 3)
    assert.equal(p.played_today, false)
    await asSuper()
    await add(0)
    await asUser(ids.dave)
    p = await call('get_my_progress')
    assert.equal(p.streak, 4)
    // pas jouée depuis 2 jours : la série retombe à 0
    await asSuper()
    await db.query('delete from public.games where user_id = $1', [ids.dave])
    await add(2)
    await asUser(ids.dave)
    p = await call('get_my_progress')
    assert.equal(p.streak, 0)
    assert.equal(p.best_streak, 1)
    await asSuper()
    await db.query('delete from public.games where user_id = $1', [ids.dave])
  })

  it('les parties abandonnées ou en cours ne donnent aucun XP', async () => {
    await asSuper()
    await db.query(
      `insert into public.games (user_id, mode, question_count, time_limit_seconds, points_correct, speed_bonus_max, status, score)
       values ($1, 'solo', 5, 20, 10, 5, 'in_progress', 999), ($1, 'solo', 5, 20, 10, 5, 'abandoned', 999)`,
      [ids.dave],
    )
    await asUser(ids.dave)
    assert.equal(Number((await call('get_my_progress')).xp), 0)
    await asSuper()
    await db.query('delete from public.games where user_id = $1', [ids.dave])
  })

  it('droits : réservé aux joueurs connectés ; chiffres publics anonymes sans donnée personnelle', async () => {
    await asAnon()
    await rejects(call('get_my_progress'), /permission denied/)
    const pub = await call('get_public_stats')
    assert.deepEqual(Object.keys(pub).sort(), ['games', 'players'])
    assert.ok(Number(pub.games) >= 10 && Number(pub.players) >= 2)
  })
})

describe('Administration', () => {
  it('un joueur ordinaire est refusé par toutes les fonctions admin', async () => {
    await asUser(ids.alice)
    await rejects(call('admin_dashboard_stats'), /forbidden/)
    await rejects(rows('select * from public.admin_list_users(null, 10, 0)'), /forbidden/)
    await rejects(rows('select * from public.admin_list_results(10, 0)'), /forbidden/)
    await rejects(call('admin_set_role', ids.bob, 'admin'), /forbidden/)
    await rejects(call('admin_delete_question', '00000000-0000-0000-0000-000000000000'), /forbidden/)
    await rejects(call('admin_upsert_question', { category_id: cats.a, options: [] }), /forbidden/)
    await rejects(call('admin_save_competition', { title: 'Pirate' }), /forbidden/)
  })

  it('l’administrateur voit les chiffres clés, les utilisateurs et les résultats', async () => {
    await asUser(ids.boss)
    const s = await call('admin_dashboard_stats')
    assert.ok(s.users >= 5)
    assert.ok(s.questions_total > 10)
    const users = await rows('select * from public.admin_list_users(null, 50, 0)')
    assert.ok(users.some((u) => u.pseudo === 'Alice_S'))
    // minimisation : un admin ordinaire ne voit NI l'e-mail, NI le prénom, NI la ville
    assert.ok(users.every((u) => u.email === null && u.first_name === null && u.city === null))
    assert.equal((await rows('select * from public.admin_list_users($1, 50, 0)', ['alice'])).length >= 1, true)
    assert.equal((await rows('select * from public.admin_list_users($1, 50, 0)', ['alice@test.ci'])).length, 0, 'recherche par e-mail réservée au super_admin')
    assert.ok((await rows('select * from public.admin_list_results(10, 0)')).length > 0)
    // le super_admin voit tout
    await asUser(ids.chief)
    const full = await rows('select * from public.admin_list_users(null, 50, 0)')
    assert.ok(full.some((u) => u.email === 'alice@test.ci' && u.first_name === 'Alice' && u.city === 'Abidjan'))
    assert.equal((await rows('select * from public.admin_list_users($1, 50, 0)', ['alice@test.ci'])).length, 1)
  })

  const goodQuestion = () => ({
    category_id: cats.a,
    type: 'single',
    difficulty: 'avance',
    statement: 'Quelle est la couleur du Temps ordinaire ?',
    explanation: 'Le vert est la couleur du Temps ordinaire.',
    reference: null,
    options: [{ label: 'Vert', is_correct: true }, { label: 'Violet', is_correct: false }, { label: 'Rouge', is_correct: false }],
  })

  it('crée, modifie et désactive une question', async () => {
    await asUser(ids.boss)
    const id = await call('admin_upsert_question', goodQuestion())
    let q = await one('select * from public.questions where id = $1', [id])
    assert.equal(q.validation_status, 'a_valider')
    assert.equal(q.validated_by, null)
    const opts = await rows('select * from public.answer_options where question_id = $1 order by position', [id])
    assert.equal(opts.length, 3)

    // modification : on conserve les identifiants des propositions
    const edited = { ...goodQuestion(), id, statement: 'Quelle est la couleur du Temps ordinaire ? (modifié)', validation_status: 'valide', is_active: false, options: opts.map((o, i) => ({ id: o.id, label: o.label + '!', is_correct: i === 0 })) }
    await call('admin_upsert_question', edited)
    q = await one('select * from public.questions where id = $1', [id])
    assert.match(q.statement, /modifié/)
    assert.equal(q.validation_status, 'valide')
    assert.equal(q.validated_by, ids.boss)
    assert.equal(q.is_active, false)
    const after = await rows('select * from public.answer_options where question_id = $1 order by position', [id])
    assert.deepEqual(after.map((o) => o.id), opts.map((o) => o.id))
    assert.equal(after[0].label, 'Vert!')
  })

  it('rejette une question invalide avec un message clair', async () => {
    await asUser(ids.boss)
    const noCorrect = { ...goodQuestion(), options: [{ label: 'A', is_correct: false }, { label: 'B', is_correct: false }] }
    await rejects(call('admin_upsert_question', noCorrect), /invalid_question/)
    const twoCorrect = { ...goodQuestion(), options: [{ label: 'A', is_correct: true }, { label: 'B', is_correct: true }] }
    await rejects(call('admin_upsert_question', twoCorrect), /invalid_question/)
    await rejects(call('admin_upsert_question', { ...goodQuestion(), category_id: '00000000-0000-0000-0000-000000000000' }), /catégorie introuvable/)
    await rejects(call('admin_upsert_question', { ...goodQuestion(), reference_verified: true }), /référence/)
    await rejects(call('admin_upsert_question', { ...goodQuestion(), statement: 'ok' }), /questions_statement_len/)
    await rejects(call('admin_upsert_question', { ...goodQuestion(), difficulty: 'facile' }), /questions_difficulty_check/)
    // rien n'a été créé par ces tentatives
    assert.equal((await one("select count(*)::int as n from public.questions where statement = 'ok'")).n, 0)
  })

  it('supprime une question jamais jouée, mais refuse celle qui a déjà été jouée', async () => {
    await asUser(ids.boss)
    const id = await call('admin_upsert_question', goodQuestion())
    await call('admin_delete_question', id)
    assert.equal((await one('select count(*)::int as n from public.questions where id = $1', [id])).n, 0)
    await asSuper()
    const played = (await one('select question_id from public.game_questions limit 1')).question_id
    await asUser(ids.boss)
    await rejects(call('admin_delete_question', played), /question_in_use/)
  })

  it('une catégorie qui contient des questions ne peut pas être supprimée', async () => {
    await asUser(ids.boss)
    await rejects(db.query('delete from public.categories where id = $1', [cats.a]), /foreign key|violates/)
  })

  it('gestion des rôles : réservée au super_admin, jamais soi-même, jamais un rôle inconnu', async () => {
    await asUser(ids.boss)   // simple admin
    await rejects(call('admin_set_role', ids.dave, 'admin'), /forbidden/)
    await asUser(ids.chief)
    await rejects(call('admin_set_role', ids.chief, 'player'), /cannot_change_own_role/)
    await rejects(call('admin_set_role', ids.dave, 'superadmin'), /invalid_role/)
    await rejects(call('admin_set_role', ids.dave, 'super_admin'), /invalid_role/)
    await call('admin_set_role', ids.dave, 'admin')
    await asUser(ids.dave)
    assert.ok((await call('admin_dashboard_stats')).users > 0)
    await rejects(call('admin_set_role', ids.bob, 'admin'), /forbidden/)   // un admin ne crée pas d'admin
    await asUser(ids.chief)
    await call('admin_set_role', ids.dave, 'player')
    await asUser(ids.dave)
    await rejects(call('admin_dashboard_stats'), /forbidden/)
  })

  it('actualités : publiques si publiées, écriture réservée à l’admin', async () => {
    await asUser(ids.boss)
    await db.query("insert into public.news_posts (title, body, is_published) values ('Lancement', 'Bienvenue sur le quiz.', true), ('Brouillon', 'Pas encore publié.', false)")
    await asAnon()
    assert.deepEqual((await rows('select title from public.news_posts')).map((r) => r.title), ['Lancement'])
    await asUser(ids.alice)
    await rejects(db.query("insert into public.news_posts (title, body) values ('Fausse annonce', 'Piratage')"), /row-level security/)
  })
})

describe('Compétitions (championnat)', () => {
  let comp
  const iso = (ms) => new Date(Date.now() + ms).toISOString()

  it('l’admin crée une compétition : mêmes questions pour tous', async () => {
    await asUser(ids.boss)
    const r = await call('admin_save_competition', {
      title: 'Championnat de l’Avent', description: 'Test', category_id: cats.b, question_count: 4, time_limit_seconds: 20,
      starts_at: iso(-3600_000), ends_at: iso(3600_000), max_attempts: 2, is_published: true,
    })
    comp = r.id
    assert.equal(r.locked, false)
    assert.equal(r.unvalidated_questions, 4, 'les questions non validées sont signalées')
    await asSuper()
    assert.equal((await one('select count(*)::int as n from public.competition_questions where competition_id = $1', [comp])).n, 4)
  })

  it('refuse un tirage impossible (pas assez de questions)', async () => {
    await asUser(ids.boss)
    await rejects(call('admin_save_competition', { title: 'Trop grand', category_id: cats.b, question_count: 30, starts_at: iso(0), ends_at: iso(1000), is_published: false }), /not_enough_questions/)
    await rejects(call('admin_save_competition', { title: 'Dates', category_id: cats.b, question_count: 2, starts_at: iso(1000), ends_at: iso(0) }), /competitions_dates_check/)
  })

  it('les joueurs voient la compétition publiée, pas les questions tirées', async () => {
    await asAnon()
    const l = await rows('select * from public.list_competitions()')
    assert.equal(l.length, 1)
    assert.equal(l[0].state, 'live')
    await rejects(rows('select * from public.competition_questions'), /permission denied/)
    await asUser(ids.alice)
    assert.equal((await rows('select * from public.competition_questions')).length, 0)
  })

  it('tous les participants reçoivent les mêmes questions dans le même ordre', async () => {
    const seq = async (uid) => {
      await asUser(uid)
      const g = await call('start_game', null, null, null, null, comp)
      assert.equal(g.total, 4)
      await asSuper()
      const order = (await rows('select question_id from public.game_questions where game_id = $1 order by position', [g.game_id])).map((r) => r.question_id)
      await asUser(uid)
      await call('abandon_game', g.game_id)
      return order
    }
    assert.deepEqual(await seq(ids.alice), await seq(ids.bob))
    await asSuper()
    await db.query("delete from public.games where competition_id = $1", [comp])
  })

  it('limite le nombre de tentatives et classe les participants (score puis temps)', async () => {
    await playGame(ids.alice, [null, null, null, null, comp])
    await playGame(ids.bob, [null, null, null, null, comp], () => 'wrong')
    await playGame(ids.carol, [null, null, null, null, comp])
    await playGame(ids.alice, [null, null, null, null, comp])
    await asUser(ids.alice)
    await rejects(call('start_game', null, null, null, null, comp), /competition_attempts_exhausted/)
    await asAnon()
    const rk = await rows('select * from public.get_competition_ranking($1, 10)', [comp])
    assert.equal(rk.length, 3)
    assert.equal(rk[2].pseudo, 'bobby')
    assert.equal(Number(rk.find((r) => r.pseudo === 'Alice_S').attempts), 2)
    assert.equal(rk.find((r) => r.pseudo === 'Carol').parish, null, 'pas de consentement → paroisse masquée')
  })

  it('classement des paroisses d’une compétition (≥ 2 joueurs, consentement)', async () => {
    await asAnon()
    const pr = await rows('select * from public.get_competition_parish_ranking($1)', [comp])
    assert.equal(pr.length, 1)
    assert.equal(Number(pr[0].players), 2)
  })

  it('verrouille les questions dès qu’une partie a été jouée, mais autorise la prolongation', async () => {
    await asUser(ids.boss)
    const r = await call('admin_save_competition', { id: comp, title: 'Championnat de l’Avent (prolongé)', question_count: 10, ends_at: iso(7200_000), redraw: true })
    assert.equal(r.locked, true)
    await asSuper()
    assert.equal((await one('select count(*)::int as n from public.competition_questions where competition_id = $1', [comp])).n, 4)
    await asUser(ids.boss)
    await rejects(call('admin_delete_competition', comp), /competition_has_games/)
  })

  it('refuse une partie hors période', async () => {
    await asSuper()
    await db.query("update public.competitions set starts_at = now() + interval '1 day', ends_at = now() + interval '2 day' where id = $1", [comp])
    await asUser(ids.dave)
    await rejects(call('start_game', null, null, null, null, comp), /competition_not_started/)
    await asSuper()
    await db.query("update public.competitions set starts_at = now() - interval '2 day', ends_at = now() - interval '1 day' where id = $1", [comp])
    await asUser(ids.dave)
    await rejects(call('start_game', null, null, null, null, comp), /competition_ended/)
  })

  it('une compétition non publiée est invisible et injouable', async () => {
    await asSuper()
    await db.query('update public.competitions set is_published = false where id = $1', [comp])
    await asAnon()
    assert.equal((await rows('select * from public.list_competitions()')).length, 0)
    await asUser(ids.dave)
    await rejects(call('start_game', null, null, null, null, comp), /competition_not_found/)
    await asSuper()
    await db.query('update public.competitions set is_published = true where id = $1', [comp])
  })

  it('« Champion du quiz » : 1er d’un championnat clos avec au moins 3 participants', async () => {
    await asUser(ids.alice)
    const alice = (await rows('select * from public.get_my_badges()')).find((b) => b.code === 'champion')
    await asUser(ids.carol)
    const carol = (await rows('select * from public.get_my_badges()')).find((b) => b.code === 'champion')
    await asUser(ids.bob)
    const bob = (await rows('select * from public.get_my_badges()')).find((b) => b.code === 'champion')
    assert.equal(bob.earned, false)
    assert.ok(alice.earned !== carol.earned || (alice.earned && carol.earned), 'un des premiers au moins est champion')
    assert.ok(alice.earned || carol.earned)
  })
})

describe('Duel', () => {
  let match
  it('crée un salon avec un code à partager', async () => {
    await asUser(ids.alice)
    const r = await call('create_match', 'duel', cats.b, null, 3, 20, 'Duel de test', null)
    match = r.match_id
    assert.match(r.code, /^[A-HJ-NP-Z2-9]{6}$/)
    const m = await call('get_match', match)
    assert.equal(m.status, 'lobby')
    assert.equal(m.players.length, 1)
    assert.equal(m.is_host, true)
    ids.matchCode = r.code
  })

  it('un tiers ne voit pas le salon avant de le rejoindre', async () => {
    await asUser(ids.carol)
    await rejects(call('get_match', match), /match_not_found/)
    assert.equal((await rows('select * from public.matches')).length, 0)
    assert.equal((await rows('select * from public.match_players')).length, 0)
  })

  it('le second joueur rejoint avec le code (minuscules acceptées) ; un troisième est refusé', async () => {
    await asUser(ids.bob)
    await call('join_match', ids.matchCode.toLowerCase(), null)
    await call('join_match', ids.matchCode, null) // idempotent
    await asUser(ids.carol)
    await rejects(call('join_match', ids.matchCode, null), /match_full/)
    await rejects(call('join_match', 'ZZZZZZ', null), /match_not_found/)
  })

  it('seul l’hôte démarre, et seulement à deux joueurs', async () => {
    await asUser(ids.bob)
    await rejects(call('start_match', match), /forbidden/)
    await asUser(ids.alice)
    await call('start_match', match)
    await rejects(call('start_match', match), /match_not_open/)
  })

  it('les deux joueurs jouent les mêmes questions ; le duel se termine quand les deux ont fini', async () => {
    const m0 = await (async () => { await asUser(ids.alice); return call('get_match', match) })()
    assert.equal(m0.status, 'playing')
    const play = async (uid, pick) => {
      await asUser(uid)
      const m = await call('get_match', match)
      let state = await call('get_game_state', m.my_game_id)
      const order = []
      while (state.question) {
        order.push(state.question.id)
        const mode = pick(state.question)
        const opts = await optionIds(state.question.id, mode === 'right')
        await asUser(uid)
        const r = await call('submit_answer', m.my_game_id, mode === 'right' ? opts : opts.slice(0, 1))
        if (r.is_last) break
        state = await call('get_game_state', m.my_game_id)
      }
      await call('finish_game', m.my_game_id)
      return order
    }
    // Alice termine la première : le duel n'est pas encore fini
    const orderA = await play(ids.alice, () => 'right')
    await asUser(ids.bob)
    let mid = await call('get_match', match)
    assert.equal(mid.status, 'playing')
    assert.equal(mid.players.find((p) => p.pseudo === 'Alice_S').finished, true)
    assert.ok(mid.players.find((p) => p.pseudo === 'Alice_S').score >= 30)
    assert.equal(mid.players.find((p) => p.is_me).finished, false)
    const orderB = await play(ids.bob, () => 'wrong')
    assert.deepEqual(orderA, orderB)
    await asUser(ids.alice)
    const end = await call('get_match', match)
    assert.equal(end.status, 'finished')
    assert.equal(end.players[0].pseudo, 'Alice_S')
    assert.equal(end.players[1].score, 0)
    // La correction d'une partie de duel indique son salon (lien « Retour au salon » de l'interface)
    const rev = await call('get_game_review', end.my_game_id)
    assert.equal(rev.game.match_id, match)
    assert.equal(rev.game.competition_id, null)
  })

  it('les parties de duel comptent pour le classement général', async () => {
    await asAnon()
    const lb = await rows('select * from public.get_leaderboard($1, null, 50)', ['all'])
    assert.ok(lb.length >= 3)
  })

  it('l’hôte peut annuler un salon, un invité peut le quitter', async () => {
    await asUser(ids.alice)
    const r = await call('create_match', 'duel', cats.b, null, 2, 20, null, null)
    await asUser(ids.bob)
    await call('join_match', r.code, null)
    await call('leave_match', r.match_id)
    await asUser(ids.alice)
    assert.equal((await call('get_match', r.match_id)).players.length, 1)
    await call('leave_match', r.match_id)
    assert.equal((await call('get_match', r.match_id)).status, 'cancelled')
    await asUser(ids.carol)
    await rejects(call('join_match', r.code, null), /match_not_open/)
  })
})

describe('Équipes', () => {
  let m, code, teams
  it('crée un match par équipes (2 à 6 équipes)', async () => {
    await asUser(ids.alice)
    await rejects(call('create_match', 'team', cats.b, null, 2, 20, null, ['Seule']), /invalid_teams/)
    const r = await call('create_match', 'team', cats.b, null, 3, 20, 'Paroisse contre paroisse', ['Équipe Saint Jean', 'Équipe Sainte Anne'])
    m = r.match_id
    code = r.code
    const st = await call('get_match', m)
    teams = st.teams
    assert.equal(teams.length, 2)
    assert.equal(st.players[0].team_id, teams[0].id)
  })

  it('les joueurs sont répartis (équipe la moins remplie par défaut) et peuvent changer d’équipe', async () => {
    await asUser(ids.bob)
    await call('join_match', code, null)
    assert.equal((await call('get_match', m)).my_team_id, teams[1].id)
    await call('choose_team', m, teams[0].id)
    assert.equal((await call('get_match', m)).my_team_id, teams[0].id)
    await call('choose_team', m, teams[1].id)
    await asUser(ids.carol)
    await call('join_match', code, teams[1].id)
    await asUser(ids.bob)
    await rejects(call('choose_team', m, '00000000-0000-0000-0000-000000000000'), /invalid_team/)
    await asUser(ids.dave)
    await rejects(call('choose_team', m, teams[0].id), /not_in_match/)
  })

  it('démarre, fait jouer tout le monde et calcule le score de chaque équipe', async () => {
    await asUser(ids.alice)
    await call('start_match', m)
    for (const [uid, pick] of [[ids.alice, 'right'], [ids.bob, 'wrong'], [ids.carol, 'right']]) {
      await asUser(uid)
      const st = await call('get_match', m)
      let state = await call('get_game_state', st.my_game_id)
      while (state.question) {
        const opts = await optionIds(state.question.id, pick === 'right')
        await asUser(uid)
        const r = await call('submit_answer', st.my_game_id, opts.slice(0, pick === 'right' ? 9 : 1))
        if (r.is_last) break
        state = await call('get_game_state', st.my_game_id)
      }
      await call('finish_game', st.my_game_id)
    }
    await asUser(ids.alice)
    const end = await call('get_match', m)
    assert.equal(end.status, 'finished')
    const [t1, t2] = end.teams
    assert.equal(t1.players, 1)
    assert.equal(t2.players, 2)
    assert.ok(t1.avg_score >= 30)
    assert.ok(t2.avg_score > 0 && t2.avg_score < t1.avg_score + 20)
    assert.ok(t2.total_score >= 30)
  })

  it('un match par équipes nécessite au moins deux équipes non vides', async () => {
    await asUser(ids.alice)
    const r = await call('create_match', 'team', cats.b, null, 2, 20, null, ['A1', 'B2'])
    await rejects(call('start_match', r.match_id), /teams_need_players/)
  })
})

describe('Gouvernance : SUPER_ADMIN, journal, joueurs, abus', () => {
  const windowStart = "to_timestamp(floor(extract(epoch from now()) / 3600) * 3600)"

  it('le rôle super_admin ne s’obtient que par la procédure serveur', async () => {
    // un joueur ne peut ni écrire son rôle, ni appeler la procédure
    await asUser(ids.alice)
    await rejects(db.query("update public.profiles set role = 'super_admin' where id = $1", [ids.alice]), /permission denied/)
    await rejects(call('bootstrap_super_admin', 'alice@test.ci'), /permission denied/)
    // un administrateur ordinaire non plus
    await asUser(ids.boss)
    await rejects(call('bootstrap_super_admin', 'boss@test.ci'), /permission denied/)
    await rejects(call('admin_set_role', ids.boss, 'super_admin'), /forbidden|invalid_role|cannot_change_own_role/)
    // même le super_admin ne peut pas en créer un autre depuis le site
    await asUser(ids.chief)
    await rejects(call('admin_set_role', ids.alice, 'super_admin'), /invalid_role/)
    // un visiteur : rien du tout
    await asAnon()
    await rejects(call('bootstrap_super_admin', 'alice@test.ci'), /permission denied/)
    // la procédure elle-même, côté serveur
    await asSuper()
    await rejects(call('bootstrap_super_admin', 'inconnu@test.ci'), /user_not_found/)
    assert.equal((await one('select role from public.profiles where id = $1', [ids.chief])).role, 'super_admin')
    const g = await one("select * from public.admin_audit_log where action = 'super_admin.grant' order by id desc limit 1")
    assert.equal(g.entity_id, ids.chief)
  })

  it('le super_admin ne peut être ni rétrogradé, ni suspendu, ni renommé par un autre administrateur', async () => {
    await asUser(ids.boss)
    await rejects(call('admin_set_role', ids.chief, 'player'), /forbidden/)
    await rejects(call('admin_set_player_status', ids.chief, 'suspended', 'test'), /cannot_change_super_admin/)
    await rejects(call('admin_reset_pseudo', ids.chief, 'test'), /cannot_change_super_admin/)
    await asUser(ids.chief)
    await rejects(call('admin_set_role', ids.chief, 'player'), /cannot_change_own_role/)
  })

  it('le journal n’est lisible que par le super_admin, jamais directement', async () => {
    await asUser(ids.alice)
    await rejects(call('admin_list_audit', 10, 0, null, null), /forbidden/)
    await rejects(db.query('select * from public.admin_audit_log'), /permission denied/)
    await asUser(ids.boss)
    await rejects(call('admin_list_audit', 10, 0, null, null), /forbidden/)
    await rejects(db.query('select * from public.admin_audit_log'), /permission denied/)
    await asAnon()
    await rejects(db.query('select * from public.admin_audit_log'), /permission denied/)
    await asUser(ids.chief)
    await rejects(db.query('select * from public.admin_audit_log'), /permission denied/)   // même lui : seulement via la fonction
    assert.ok((await rows('select * from public.admin_list_audit(10, 0, null, null)')).length >= 1)
  })

  it('journalise les actions des administrateurs : question, réponses corrigées, catégorie, actualité', async () => {
    await asUser(ids.boss)
    const q = await call('admin_upsert_question', {
      category_id: cats.a, type: 'single', difficulty: 'debutant', statement: 'Question du journal ?',
      explanation: 'Explication suffisamment longue.', options: [{ label: 'Oui', is_correct: true }, { label: 'Non', is_correct: false }],
    })
    await asUser(ids.chief)
    let log = await rows("select * from public.admin_list_audit(50, 0, 'question', null)")
    const created = log.find((l) => l.action === 'question.create' && l.entity_id === q)
    assert.ok(created, 'création journalisée')
    assert.equal(created.actor_pseudo, 'Responsable')
    assert.equal(created.actor_role, 'admin')
    assert.match(created.summary, /Question du journal/)

    // correction d'une bonne réponse : UNE ligne « propositions », avec avant / après
    await asUser(ids.boss)
    const opts = await rows('select id, label from public.answer_options where question_id = $1 order by position', [q]).catch(async () => {
      await asSuper()
      return rows('select id, label from public.answer_options where question_id = $1 order by position', [q])
    })
    await call('admin_upsert_question', {
      id: q, category_id: cats.a, type: 'single', difficulty: 'debutant', statement: 'Question du journal ?',
      explanation: 'Explication suffisamment longue.', reference: 'PGMR n° 120',
      options: [{ id: opts[0].id, label: 'Oui', is_correct: false }, { id: opts[1].id, label: 'Non', is_correct: true }],
    })
    await asUser(ids.chief)
    log = await rows("select * from public.admin_list_audit(50, 0, null, 'journal')")
    const optLogs = log.filter((l) => l.action === 'question.options' && l.entity_id === q)
    // une ligne pour la création (2 ajouts) + UNE seule ligne pour la correction (2 propositions modifiées)
    assert.equal(optLogs.length, 2, 'une seule ligne par transaction, pas une ligne par proposition')
    assert.equal(optLogs[0].changes.options.length, 2)
    assert.ok(optLogs[0].changes.options.some((o) => o.op === 'modification' && o.is_correct === true && o.avant.is_correct === false))
    assert.ok(optLogs[1].changes.options.every((o) => o.op === 'ajout'))
    const upd = log.find((l) => l.action === 'question.update' && l.entity_id === q)
    assert.ok(upd, 'modification de la question journalisée')
    assert.deepEqual(Object.keys(upd.changes), ['reference'])
    assert.equal(upd.changes.reference.apres, 'PGMR n° 120')

    // écriture directe (sans passer par l'interface) : journalisée aussi
    await asUser(ids.boss)
    await db.query("insert into public.news_posts (title, body) values ('Annonce du journal', 'Texte de l’annonce.')")
    await asUser(ids.chief)
    assert.ok((await rows("select * from public.admin_list_audit(50, 0, 'news', null)")).some((l) => l.action === 'news.create' && /Annonce du journal/.test(l.summary)))

    // aucun mot de passe, e-mail ni donnée personnelle dans le journal
    await asSuper()
    const all = JSON.stringify(await rows('select * from public.admin_audit_log'))
    assert.ok(!/@test\.ci/.test(all), 'aucune adresse e-mail dans le journal')
  })

  it('ne journalise ni les actions des joueurs ni les écritures du serveur', async () => {
    await asSuper()
    const before = (await one('select count(*)::int as n from public.admin_audit_log')).n
    await asUser(ids.alice)
    await db.query("update public.profiles set city = 'Bouaké' where id = $1", [ids.alice])
    await asSuper()
    await createQuestion(cats.a, { statement: 'Écrite par le serveur', correct: ['A'], wrong: ['B'] })
    assert.equal((await one('select count(*)::int as n from public.admin_audit_log')).n, before)
  })

  it('le journal est en ajout seul : ni modification, ni suppression, ni vidage', async () => {
    await asSuper()
    await rejects(db.query("update public.admin_audit_log set summary = 'falsifié'"), /audit_log_immutable/)
    await rejects(db.query('delete from public.admin_audit_log'), /audit_log_immutable/)
    await rejects(db.query('truncate public.admin_audit_log'), /audit_log_immutable/)
  })

  it('un admin ordinaire ne lit pas les profils en direct (prénom, ville) ; le propriétaire et le super_admin oui', async () => {
    await asUser(ids.boss)
    assert.equal((await rows('select first_name from public.profiles where id = $1', [ids.alice])).length, 0)
    await asUser(ids.alice)
    assert.equal((await rows('select first_name from public.profiles where id = $1', [ids.alice]))[0].first_name, 'Alice')
    await asUser(ids.chief)
    assert.equal((await rows('select first_name from public.profiles where id = $1', [ids.alice]))[0].first_name, 'Alice')
  })

  it('suspension : motif obligatoire, parties et salons refusés, retrait des classements, réactivation', async () => {
    const eve = await addUser('eve', 'eve@test.ci', { pseudo: 'EveJoueuse' })
    await playGame(eve, [cats.b, null, 2, 20])
    await asAnon()
    assert.ok((await rows('select * from public.get_leaderboard($1, null, 50)', ['all'])).some((r) => r.pseudo === 'EveJoueuse'))

    await asUser(ids.alice)
    await rejects(call('admin_set_player_status', eve, 'suspended', 'test'), /forbidden/)
    await asUser(ids.boss)
    await rejects(call('admin_set_player_status', eve, 'suspended', '  '), /reason_required/)
    await rejects(call('admin_set_player_status', eve, 'banni', 'test'), /invalid_status/)
    await rejects(call('admin_set_player_status', ids.boss, 'suspended', 'moi-même'), /cannot_change_own_status/)
    await call('admin_set_player_status', eve, 'suspended', 'Pseudonyme et comportements inappropriés')

    await asUser(eve)
    await rejects(call('start_game', cats.b, null, 2, 20, null), /account_suspended/)
    await rejects(call('create_match', 'duel', cats.b, null, 2, 20, null, null), /account_suspended/)
    await asAnon()
    assert.ok(!(await rows('select * from public.get_leaderboard($1, null, 50)', ['all'])).some((r) => r.pseudo === 'EveJoueuse'), 'absente du classement')
    await asUser(ids.chief)
    const listed = (await rows('select * from public.admin_list_users($1, 10, 0)', ['EveJoueuse']))[0]
    assert.equal(listed.status, 'suspended')
    assert.match(listed.suspended_reason, /inappropriés/)

    await asUser(ids.boss)
    await call('admin_set_player_status', eve, 'active')
    await asUser(eve)
    await call('start_game', cats.b, null, 2, 20, null)   // de nouveau autorisée
    await asAnon()
    assert.ok((await rows('select * from public.get_leaderboard($1, null, 50)', ['all'])).some((r) => r.pseudo === 'EveJoueuse'))
  })

  it('un administrateur suspendu perd ses droits ; seul le super_admin peut suspendre un administrateur', async () => {
    const frank = await addUser('frank', 'frank@test.ci', { pseudo: 'FrankAdmin' })
    await asUser(ids.chief)
    await call('admin_set_role', frank, 'admin')
    await asUser(frank)
    assert.ok((await call('admin_dashboard_stats')).users > 0)
    await asUser(ids.boss)
    await rejects(call('admin_set_player_status', frank, 'suspended', 'test'), /forbidden/)
    await asUser(ids.chief)
    await call('admin_set_player_status', frank, 'suspended', 'Compte compromis')
    await asUser(frank)
    await rejects(call('admin_dashboard_stats'), /forbidden/)
  })

  it('pseudonyme inapproprié : remis à zéro, verrouillé, puis déblocable', async () => {
    const gina = await addUser('gina', 'gina@test.ci', { pseudo: 'PseudoVilain' })
    await asUser(ids.boss)
    const neuf = await call('admin_reset_pseudo', gina, 'Pseudonyme injurieux')
    assert.match(neuf, /^Servant[0-9a-f]{6}$/)
    await asUser(gina)
    assert.equal((await rows('select pseudo, pseudo_locked from public.profiles where id = $1', [gina]))[0].pseudo, neuf)
    await rejects(db.query("update public.profiles set pseudo = 'PseudoVilain' where id = $1", [gina]), /pseudo_locked/)
    await db.query("update public.profiles set city = 'Yamoussoukro' where id = $1", [gina])   // le reste du profil reste modifiable
    await asUser(ids.boss)
    await call('admin_unlock_pseudo', gina)
    await asUser(gina)
    await db.query("update public.profiles set pseudo = 'GinaRenommee' where id = $1", [gina])
    await asUser(ids.chief)
    const trace = (await rows("select * from public.admin_list_audit(50, 0, 'profiles', 'remis à zéro')"))[0]
    assert.equal(trace.changes.avant, 'PseudoVilain')
    assert.equal(trace.changes.motif, 'Pseudonyme injurieux')
  })

  it('limitation des abus : trop de parties en une heure sont refusées, les actions normales sont comptées', async () => {
    const hugo = await addUser('hugo', 'hugo@test.ci', { pseudo: 'HugoRapide' })
    await asUser(hugo)
    await call('start_game', cats.b, null, 2, 20, null)
    await asSuper()
    assert.equal((await one("select hits from public.rate_limits where user_id = $1 and action = 'start_game'", [hugo])).hits, 1)
    await db.query(`update public.rate_limits set hits = 100 where user_id = $1 and action = 'start_game'`, [hugo])
    await asUser(hugo)
    await rejects(call('start_game', cats.b, null, 2, 20, null), /rate_limited/)
    // les compteurs ne sont accessibles à personne depuis le navigateur
    await rejects(db.query('select * from public.rate_limits'), /permission denied/)
    await asAnon()
    await rejects(db.query('select * from public.rate_limits'), /permission denied/)
    // une autre personne n'est pas affectée
    await asUser(ids.alice)
    await call('start_game', cats.b, null, 2, 20, null)
    // la fenêtre suivante repart de zéro
    await asSuper()
    await db.query(`update public.rate_limits set window_start = ${windowStart} - interval '1 hour' where user_id = $1 and action = 'start_game'`, [hugo])
    await asUser(hugo)
    await call('start_game', cats.b, null, 2, 20, null)
  })

  it('les fonctions internes du journal et des limites ne sont pas appelables depuis le navigateur', async () => {
    await asUser(ids.alice)
    await rejects(call('_audit', 'x', 'y', 'z', 'faux', null), /permission denied/)
    await rejects(call('_rate_limit', ids.alice, 'x', 1, 60), /permission denied/)
    await rejects(call('_require_super_admin'), /permission denied/)
  })
})

describe('Mode invité et consentement', () => {
  const windowStart = "to_timestamp(floor(extract(epoch from now()) / 3600) * 3600)"
  async function addGuest(key, meta = {}) {
    await asSuper()
    const u = await one('insert into auth.users (raw_user_meta_data, is_anonymous) values ($1, true) returning id', [JSON.stringify(meta)])
    ids[key] = u.id
    return u.id
  }

  it('un invité reçoit un profil « Invite… » sans aucune donnée personnelle, même si des métadonnées sont glissées', async () => {
    const g = await addGuest('guest1', { pseudo: 'Pirate', first_name: 'Jean', parish: 'Saint Jean', city: 'Abidjan', show_parish_public: true, consent_version: '2099' })
    await asSuper()
    const p = await one('select * from public.profiles where id = $1', [g])
    assert.equal(p.is_guest, true)
    assert.match(p.pseudo, /^Invite[0-9a-f]+$/)
    assert.equal(p.first_name, null)
    assert.equal(p.parish, null)
    assert.equal(p.city, null)
    assert.equal(p.show_parish_public, false)
    assert.equal(p.consent_version, null)
    assert.equal(p.role, 'player')
  })

  it('un compte normal enregistre la version du texte accepté et la date', async () => {
    const u = await addUser('cons1', 'cons1@test.ci', { pseudo: 'Consentant', consent_version: '2026-1' })
    const n = await addUser('cons2', 'cons2@test.ci', { pseudo: 'SansConsent' })
    await asSuper()
    const a = await one('select is_guest, consent_version, consent_at from public.profiles where id = $1', [u])
    assert.equal(a.is_guest, false)
    assert.equal(a.consent_version, '2026-1')
    assert.ok(a.consent_at)
    const b = await one('select consent_version, consent_at from public.profiles where id = $1', [n])
    assert.equal(b.consent_version, null)
    assert.equal(b.consent_at, null)
  })

  it('accept_consent : enregistre la version, refuse le vide et les invités, exige d’être connecté', async () => {
    await asUser(ids.cons2)
    await call('accept_consent', '2026-1')
    await asSuper()
    const b = await one('select consent_version, consent_at from public.profiles where id = $1', [ids.cons2])
    assert.equal(b.consent_version, '2026-1')
    assert.ok(b.consent_at)
    await asUser(ids.cons2)
    await rejects(call('accept_consent', '  '), /invalid_consent_version/)
    await rejects(call('accept_consent', null), /invalid_consent_version/)
    await asUser(ids.guest1)
    await rejects(call('accept_consent', '2026-1'), /account_required/)
    await asAnon()
    await rejects(call('accept_consent', '2026-1'), /permission denied/)
  })

  it('personne ne peut se retirer le statut d’invité ni forger un consentement par une mise à jour directe', async () => {
    await asUser(ids.guest1)
    await rejects(db.query("update public.profiles set is_guest = false where id = $1", [ids.guest1]), /permission denied/)
    await asUser(ids.cons1)
    await rejects(db.query("update public.profiles set consent_version = 'x' where id = $1", [ids.cons1]), /permission denied/)
    await rejects(db.query("update public.profiles set consent_at = now() where id = $1", [ids.cons1]), /permission denied/)
  })

  it('un invité joue une vraie partie côté serveur, avec les mêmes règles de score', async () => {
    const { game, fin } = await playGame(ids.guest1, [cats.b, null, 3, 20])
    assert.equal(fin.correct_count, 3)
    assert.ok(fin.score >= 30)
    await asSuper()
    const g = await one('select status, user_id from public.games where id = $1', [game.game_id])
    assert.equal(g.status, 'completed')
    assert.equal(g.user_id, ids.guest1)
  })

  it('un invité n’apparaît dans aucun classement, aucun chiffre public ni la liste des utilisateurs', async () => {
    await asUser(ids.alice)
    await playGame(ids.alice, [cats.b, null, 2, 20])
    await asUser(ids.alice)
    const board = await rows("select * from public.get_leaderboard('all', null, 50)")
    const names = board.map((r) => r.pseudo)
    assert.ok(names.includes('Alice_S'))
    assert.ok(!names.some((n) => /^Invite/.test(n)), `un invité figure au classement : ${names}`)
    const rank = await call('get_my_rank', 'all', null)
    assert.equal(rank.total_players, board.length)
    await asUser(ids.guest1)
    assert.equal((await call('get_my_rank', 'all', null)).rank, null)

    // chiffres publics : seules les parties de vrais comptes sont comptées
    await asSuper()
    const real = await one("select count(*)::int as n from public.games g join public.profiles p on p.id = g.user_id where g.status = 'completed' and not p.is_guest")
    const all = await one("select count(*)::int as n from public.games where status = 'completed'")
    assert.ok(all.n > real.n, 'le jeu de test doit contenir au moins une partie d’invité')
    await asAnon()
    assert.equal((await call('get_public_stats')).games, real.n)

    // administration : ni la liste des joueurs ni les chiffres clés ne comptent les invités
    await asUser(ids.chief)
    const list = await rows('select pseudo from public.admin_list_users(null, 200, 0)')
    assert.ok(!list.some((r) => /^Invite/.test(r.pseudo)))
    await asSuper()
    const humans = (await one('select count(*)::int as n from public.profiles where not is_guest')).n
    await asUser(ids.chief)
    assert.equal((await call('admin_dashboard_stats')).users, humans)
  })

  it('un invité ne peut ni créer ni rejoindre un salon, ni jouer un championnat (compte requis)', async () => {
    await asUser(ids.guest1)
    await rejects(call('create_match', 'duel', cats.b, null, 2, 20, null, null), /account_required/)
    // un salon créé par un vrai joueur : l'invité ne peut pas le rejoindre
    await asUser(ids.alice)
    const m = await call('create_match', 'duel', cats.b, null, 2, 20, null, null)
    await asUser(ids.guest1)
    await rejects(call('join_match', m.code, null), /account_required/)
    // championnat : le tirage existe déjà (créé plus haut), l'invité ne peut pas y participer
    await asUser(ids.boss)
    const comp = await call('admin_save_competition', {
      title: 'Championnat ouvert aux comptes', category_id: cats.b, question_count: 2, time_limit_seconds: 20,
      starts_at: new Date(Date.now() - 3600_000).toISOString(), ends_at: new Date(Date.now() + 3600_000).toISOString(),
      max_attempts: 2, is_published: true,
    })
    await asUser(ids.alice)
    await call('start_game', null, null, null, null, comp.id)       // un vrai compte peut jouer ce championnat
    await asUser(ids.guest1)
    await rejects(call('start_game', null, null, null, null, comp.id), /account_required/)
  })

  it('un invité est limité à 20 parties par heure (100 pour un compte)', async () => {
    const g = await addGuest('guest2')
    await asUser(g)
    await call('start_game', cats.b, null, 2, 20, null)
    await asSuper()
    await db.query("update public.rate_limits set hits = 20 where user_id = $1 and action = 'start_game'", [g])
    assert.equal((await one("select hits from public.rate_limits where user_id = $1 and action = 'start_game'", [g])).hits, 20)
    await asUser(g)
    await rejects(call('start_game', cats.b, null, 2, 20, null), /rate_limited/)
    // un compte normal à 20 parties n'est pas limité
    await asUser(ids.alice)
    await asSuper()
    await db.query(`insert into public.rate_limits (user_id, action, window_start, hits) values ($1, 'start_game', ${windowStart}, 20)
                    on conflict (user_id, action, window_start) do update set hits = 20`, [ids.alice])
    await asUser(ids.alice)
    await call('start_game', cats.b, null, 2, 20, null)
  })

  it('purge_guest_data : supprime les invités de plus de N jours et leurs parties, jamais les vrais comptes', async () => {
    const old = await addGuest('guestOld')
    await playGame(old, [cats.b, null, 2, 20])
    await asSuper()
    await db.query("update auth.users set created_at = now() - interval '8 days' where id = $1", [old])
    // un VRAI compte tout aussi ancien ne doit pas être touché
    await db.query("update auth.users set created_at = now() - interval '400 days' where id = $1", [ids.cons1])
    const recent = ids.guest2
    const n = await call('purge_guest_data', 7)
    assert.equal(n, 1)
    assert.equal((await one('select count(*)::int as n from auth.users where id = $1', [old])).n, 0)
    assert.equal((await one('select count(*)::int as n from public.profiles where id = $1', [old])).n, 0)
    assert.equal((await one('select count(*)::int as n from public.games where user_id = $1', [old])).n, 0)
    assert.equal((await one('select count(*)::int as n from auth.users where id = $1', [recent])).n, 1)
    assert.equal((await one('select count(*)::int as n from auth.users where id = $1', [ids.cons1])).n, 1)
    await rejects(call('purge_guest_data', 0), /invalid_days/)
    await rejects(call('purge_guest_data', null), /invalid_days/)
  })

  it('purge_guest_data n’est appelable par aucun rôle du site (ni la clé service_role)', async () => {
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await as(role, role === 'authenticated' ? ids.alice : null)
      await rejects(call('purge_guest_data', 7), /permission denied/)
    }
  })
})

describe('Suppression de compte et dernier administrateur', () => {
  it('supprime le compte et toutes les données du joueur', async () => {
    await asUser(ids.dave)
    await playGame(ids.dave, [cats.b, null, 2, 20])
    await asUser(ids.dave)
    await call('delete_my_account')
    await asSuper()
    assert.equal((await one('select count(*)::int as n from public.profiles where id = $1', [ids.dave])).n, 0)
    assert.equal((await one('select count(*)::int as n from public.games where user_id = $1', [ids.dave])).n, 0)
    assert.equal((await one('select count(*)::int as n from auth.users where id = $1', [ids.dave])).n, 0)
  })

  it('le dernier super_admin et le dernier administrateur ne peuvent pas supprimer leur compte', async () => {
    await asUser(ids.chief)
    await rejects(call('delete_my_account'), /last_super_admin/)
    // un autre administrateur existe (boss) : le super_admin reste protégé en tant que DERNIER super_admin ;
    // et si le super_admin n'existe plus, le dernier admin est protégé à son tour
    await asSuper()
    await db.query("update public.profiles set role = 'player' where id = $1", [ids.chief])
    await asUser(ids.boss)
    await rejects(call('delete_my_account'), /last_admin/)
    await asSuper()
    await call('bootstrap_super_admin', 'chief@test.ci')
  })
})

describe('Contenu de démonstration (seed.sql)', () => {
  const seedPath = join(root, 'seed.sql')
  it('se charge sans erreur, deux fois de suite (idempotent), et respecte les règles du contenu', { skip: !existsSync(seedPath) && 'seed.sql absent (npm run content:seed)' }, async () => {
    await asSuper()
    // base propre (sans les données de test)
    await db.exec('truncate public.questions, public.categories restart identity cascade')
    const seed = readFileSync(seedPath, 'utf8')
    await db.exec(seed)
    const n1 = (await one('select count(*)::int as n from public.questions')).n
    await db.exec(seed)
    const n2 = (await one('select count(*)::int as n from public.questions')).n
    assert.equal(n1, n2, 'le seed est idempotent')
    assert.ok(n1 >= 80, `au moins 80 questions (${n1})`)
    assert.equal((await one('select count(*)::int as n from public.categories')).n, 8)
    const stats = await one(`select count(*) filter (where is_demo)::int as demo,
                                    count(*) filter (where validation_status = 'valide')::int as validated,
                                    count(*) filter (where reference_verified)::int as verified,
                                    count(*) filter (where reference is not null and not reference_verified)::int as unverified_ref
                             from public.questions`)
    assert.equal(stats.demo, n1, 'toutes les questions initiales sont marquées « démonstration »')
    assert.equal(stats.validated, 0, 'aucune question n’est présentée comme validée')
    assert.equal(stats.verified, 0, 'aucune référence n’est présentée comme vérifiée')
    const diffs = await rows('select difficulty, count(*)::int as n from public.questions group by 1 order by 1')
    assert.equal(diffs.length, 4, 'les quatre niveaux sont représentés')
    const perCat = await rows('select category_id, count(*)::int as n from public.questions group by 1')
    assert.equal(perCat.length, 8)
    assert.ok(perCat.every((c) => c.n >= 8))
  })
})
