// Test de bout en bout : vrai navigateur (Chromium) + vraie application React + vraies fonctions SQL
// (PGlite) via le banc d'essai supabase/tests/mock-supabase.mjs.
//
// Ce que cela PROUVE : le front-end et les migrations SQL fonctionnent ensemble (inscription, partie
// officielle, anti-triche, classements, duel, administration, championnat, droits RLS).
// Ce que cela NE PROUVE PAS : le comportement d'un vrai projet Supabase (Auth réel, e-mails, Realtime).
//
// Lancer :  npm run e2e        (nécessite le paquet « playwright » : voir docs/GUIDE_INSTALLATION.md)
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import { startMockSupabase } from '../supabase/tests/mock-supabase.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const API_PORT = Number(process.env.E2E_API_PORT ?? 54399)
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5199)
const API = `http://localhost:${API_PORT}`
const WEB = `http://localhost:${WEB_PORT}`
const SHOTS = process.env.E2E_SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

// Libellé exact d'un champ (le « * » des champs obligatoires fait partie du texte de l'étiquette)
const lab = (t) => new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\*?$')
const stamp = Date.now().toString(36).slice(-5)
const A = { pseudo: `Alice${stamp}`, email: `alice.${stamp}@test.ci`, password: 'motdepasse-solide-1' }
const B = { pseudo: `Bob${stamp}`, email: `bob.${stamp}@test.ci`, password: 'motdepasse-solide-2' }

let step = 0
const ok = (msg) => console.log(`  ✓ ${String(++step).padStart(2, '0')} ${msg}`)
const sql = async (query, params = []) =>
  (await (await fetch(`${API}/__test/sql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sql: query, params }) })).json())
const shot = async (page, name) => SHOTS && (await page.screenshot({ path: join(SHOTS, `${name}.jpg`), type: 'jpeg', quality: 78, fullPage: true }))

// ── Démarrage des serveurs ────────────────────────────────────────────────────
console.log('Démarrage du banc d’essai (PGlite) et de l’application…')
const mock = await startMockSupabase({ port: API_PORT })
const vite = spawn('npx', ['vite', '--port', String(WEB_PORT), '--strictPort', '--host', 'localhost'], {
  cwd: root,
  env: { ...process.env, VITE_SUPABASE_URL: API, VITE_SUPABASE_ANON_KEY: 'cle-anon-factice-pour-les-tests-uniquement-0123456789' },
  stdio: 'ignore',
})
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(WEB)).ok) break } catch { /* pas encore prêt */ }
  await new Promise((r) => setTimeout(r, 500))
}

const browser = await chromium.launch()
const consoleErrors = []
const track = (page, who) => {
  page.on('pageerror', (e) => consoleErrors.push(`${who} pageerror: ${e.message}`))
  page.on('console', (m) => {
    // Realtime n'est pas simulé par le banc d'essai : ces erreurs WebSocket sont attendues
    if (m.type() === 'error' && !/WebSocket|realtime|ERR_CONNECTION|Failed to load resource/i.test(m.text())) consoleErrors.push(`${who} console: ${m.text()}`)
  })
}
const newPlayer = async (who) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(15_000)
  track(page, who)
  return { ctx, page }
}

/** Joue la partie affichée. `plan(i)` renvoie 'right' | 'wrong' ; renvoie le nombre de questions jouées. */
async function playCurrentGame(page, plan = () => 'right', leaks = []) {
  try {
    return await playGame(page, plan, leaks)
  } catch (e) {
    await shot(page, `echec-${Date.now()}`)
    console.error(`  (page au moment de l’échec : ${page.url()})\n  ${(await page.locator('main').innerText().catch(() => '')).slice(0, 600).replace(/\n+/g, ' | ')}`)
    throw e
  }
}

async function playGame(page, plan, leaks) {
  let played = 0
  for (;;) {
    await page.getByRole('button', { name: 'Valider ma réponse' }).waitFor()
    const statement = (await page.locator('legend span').nth(1).innerText()).trim()
    const correct = await (await fetch(`${API}/__test/correct?statement=${encodeURIComponent(statement)}`)).json()
    assert.ok(correct.length > 0, `bonne réponse introuvable pour « ${statement} »`)
    const choose = plan(played)
    const options = page.locator('[role=radio], [role=checkbox]')
    const labels = await options.evaluateAll((els) => els.map((e) => e.querySelector('span.flex-1').innerText.trim()))
    const idxCorrect = labels.map((l, i) => (correct.some((c) => l === c) ? i : -1)).filter((i) => i >= 0)
    if (choose === 'right') for (const i of idxCorrect) await options.nth(i).click()
    else await options.nth([...labels.keys()].find((i) => !idxCorrect.includes(i))).click()
    await page.getByRole('button', { name: 'Valider ma réponse' }).click()
    await page.getByRole('region', { name: 'Correction' }).waitFor()
    const heading = await page.getByRole('region', { name: 'Correction' }).locator('h2').innerText()
    assert.match(heading, choose === 'right' ? /Bonne réponse/ : /incorrecte|écoulé/, `verdict inattendu : ${heading}`)
    played++
    const next = page.getByRole('button', { name: /Question suivante|Voir mon résultat/ })
    const last = /résultat/.test(await next.innerText())
    await next.click()
    if (last) return played
  }
}

try {
  console.log('\n— Joueur 1 : inscription, partie officielle —')
  const a = await newPlayer('A')
  const pa = a.page
  const leaks = []
  pa.on('response', async (r) => {
    if (/rpc\/(start_game|get_game_state)/.test(r.url())) {
      const t = await r.text().catch(() => '')
      if (/is_correct|correct_option_ids/.test(t)) leaks.push(r.url())
    }
  })

  await pa.goto(`${WEB}/inscription`)
  await pa.getByLabel(lab('Pseudonyme')).fill(A.pseudo)
  await pa.getByLabel(lab('Adresse e-mail')).fill(A.email)
  await pa.getByLabel(lab('Mot de passe')).fill(A.password)
  await pa.getByLabel(lab('Confirmer le mot de passe')).fill(A.password)
  await pa.getByLabel(lab('Paroisse')).fill('Paroisse Saint-Test')
  await pa.getByLabel(/J’accepte que ma paroisse/).check()
  await pa.getByText('Pseudonyme disponible').waitFor()
  ok('le pseudonyme libre est signalé disponible')
  await pa.getByLabel(/J’accepte que mon pseudonyme et mes points/).check()
  await pa.getByRole('button', { name: 'Créer mon compte' }).click()
  await pa.waitForURL(/\/jouer/)
  await pa.getByRole('link', { name: new RegExp(A.pseudo) }).first().waitFor()
  ok('inscription réussie, connexion automatique, pseudonyme affiché dans l’en-tête')
  const profile = (await sql('select pseudo, role, parish, show_parish_public, is_guest, consent_version from public.profiles where pseudo = $1', [A.pseudo]))[0]
  assert.deepEqual(profile, { pseudo: A.pseudo, role: 'player', parish: 'Paroisse Saint-Test', show_parish_public: true, is_guest: false, consent_version: '2026-1' })
  ok('le profil créé en base est un joueur (pas administrateur) avec le consentement enregistré')

  await pa.getByRole('radio', { name: '5', exact: true }).click()
  await pa.getByRole('button', { name: /Postulant/ }).click()
  await pa.getByRole('button', { name: /Jouer \(score enregistré\)/ }).click()
  await pa.waitForURL(/\/partie\//)
  await pa.getByText('Partie de démonstration').waitFor({ state: 'detached' }).catch(() => undefined)
  assert.equal(await pa.getByText(/Partie de démonstration/).count(), 0)
  ok('partie officielle lancée (pas de bandeau « démonstration »)')
  await shot(pa, '01-question')
  const played = await playCurrentGame(pa, (i) => (i === 0 ? 'wrong' : 'right'), leaks)
  assert.equal(played, 5)
  await pa.waitForURL(/\/resultat\//)
  await pa.getByText('Score officiel — enregistré par le serveur').waitFor()
  assert.deepEqual(leaks, [], 'le serveur a révélé les bonnes réponses avant la réponse du joueur')
  ok('5 questions jouées ; la correction s’affiche à chaque réponse ; résultat « officiel »')
  ok('anti-triche : start_game / get_game_state ne contiennent jamais les bonnes réponses')
  await shot(pa, '02-resultat')

  const game = (await sql("select g.score, g.correct_count, g.wrong_count, g.status, g.mode from public.games g join public.profiles p on p.id = g.user_id where p.pseudo = $1", [A.pseudo]))[0]
  assert.equal(game.status, 'completed')
  assert.equal(game.correct_count, 4)
  assert.equal(game.wrong_count, 1)
  assert.ok(game.score >= 4 * 10 && game.score <= 4 * 15, `score inattendu ${game.score}`)
  await pa.getByText(new RegExp(`${game.score}\\s*/\\s*75 pts`)).waitFor()
  ok(`score enregistré par le serveur : ${game.score} pts (4 justes × 10 + bonus ≤ 5) ; identique à l’affichage`)
  await pa.getByText(new RegExp(`\\+${game.score} XP`)).waitFor()
  await pa.getByText(/Niveau 1 · Aspirant/).waitFor()
  ok(`résultat : « +${game.score} XP » (lus sur le serveur) et niveau 1 — Aspirant affichés`)

  await pa.goto(`${WEB}/classement`)
  await pa.getByRole('cell', { name: new RegExp(A.pseudo) }).waitFor()
  await pa.getByText(/Vous êtes/).waitFor()
  await pa.getByRole('list', { name: 'Podium' }).waitFor()
  ok('classement général : le joueur apparaît avec son rang, et le podium est affiché')
  await shot(pa, '02b-classement')
  await pa.getByRole('tab', { name: 'Paroisses' }).click()
  await pa.getByText(/au moins 2 joueurs/i).waitFor()
  ok('classement des paroisses : règle des 2 joueurs et du consentement affichée')

  await pa.goto(`${WEB}/profil`)
  await pa.getByText('Badges et trophées').waitFor()
  const debutant = pa.locator('li', { hasText: 'Débutant' }).first()
  await debutant.getByText('Obtenue').waitFor()
  ok('profil : statistiques et badge « Débutant » obtenu (calculé côté serveur)')
  await pa.getByText(/Niveau 1 : Aspirant/).waitFor()
  const xpTile = pa.locator('div.glass', { hasText: 'XP total' }).first()
  await xpTile.getByText(String(game.score), { exact: true }).waitFor({ timeout: 5000 })
  await pa.getByText('1 j', { exact: true }).waitFor()
  await pa.getByText(/Jouer une partie aujourd’hui/).waitFor()
  ok('profil : tableau de bord — XP total = points serveur, série de 1 jour, défi du jour réussi')
  await shot(pa, '03-profil')
  await pa.getByRole('tab', { name: 'Historique' }).click()
  await pa.getByRole('link', { name: 'Revoir' }).first().click()
  await pa.getByText('Correction détaillée').waitFor()
  ok('historique : on peut revoir la correction d’une ancienne partie')

  console.log('\n— Droits et sécurité —')
  await pa.goto(`${WEB}/admin`)
  await pa.getByText('Accès réservé aux administrateurs').waitFor()
  ok('un joueur n’accède pas à l’administration')
  const tok = await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: A.email, password: A.password }) })).json()
  const H = { authorization: `Bearer ${tok.access_token}`, 'content-type': 'application/json' }
  assert.deepEqual(await (await fetch(`${API}/rest/v1/questions?select=*`, { headers: H })).json(), [])
  assert.deepEqual(await (await fetch(`${API}/rest/v1/answer_options?select=*`, { headers: H })).json(), [])
  ok('RLS : un joueur ne peut lire ni les questions ni les bonnes réponses, même en interrogeant l’API directement')
  const forbidden = await fetch(`${API}/rest/v1/rpc/admin_dashboard_stats`, { method: 'POST', headers: H, body: '{}' })
  assert.notEqual(forbidden.status, 200)
  assert.match(JSON.stringify(await forbidden.json()), /forbidden/)
  const selfPromote = await fetch(`${API}/rest/v1/profiles?id=eq.${tok.user.id}`, { method: 'PATCH', headers: H, body: JSON.stringify({ role: 'admin' }) })
  assert.ok([401, 403].includes(selfPromote.status), `auto-promotion non refusée (${selfPromote.status})`)
  assert.equal((await sql('select role from public.profiles where id = $1', [tok.user.id]))[0].role, 'player')
  ok('un joueur ne peut ni appeler les fonctions d’administration ni se donner le rôle administrateur')
  const forged = await fetch(`${API}/rest/v1/games`, { method: 'POST', headers: H, body: JSON.stringify({ user_id: tok.user.id, mode: 'solo', status: 'completed', score: 9999 }) })
  assert.ok([401, 403].includes(forged.status), `écriture directe d’un score non refusée (${forged.status})`)
  ok('un joueur ne peut pas écrire un score directement dans la base')
  const anonStart = await fetch(`${API}/rest/v1/rpc/start_game`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  assert.equal(anonStart.status, 403)
  ok('un visiteur non connecté ne peut pas démarrer de partie officielle')

  console.log('\n— Connexion, déconnexion, erreurs lisibles —')
  await pa.goto(`${WEB}/jouer`)
  await pa.getByRole('button', { name: 'Déconnexion' }).click()
  await pa.getByRole('link', { name: 'Connexion' }).first().waitFor()
  await pa.goto(`${WEB}/connexion`)
  await pa.getByLabel(lab('Adresse e-mail')).fill(A.email)
  await pa.getByLabel(lab('Mot de passe')).fill('mauvais-mot-de-passe')
  await pa.getByRole('button', { name: 'Se connecter' }).click()
  await pa.getByText('E-mail ou mot de passe incorrect.').waitFor()
  ok('un mauvais mot de passe affiche un message compréhensible')
  await pa.getByLabel(lab('Mot de passe')).fill(A.password)
  await pa.getByRole('button', { name: 'Se connecter' }).click()
  await pa.waitForURL(/\/jouer/)
  ok('déconnexion puis reconnexion')

  console.log('\n— Duel : deux joueurs, mêmes questions —')
  const b = await newPlayer('B')
  const pb = b.page
  await pb.goto(`${WEB}/inscription`)
  await pb.getByLabel(lab('Pseudonyme')).fill(B.pseudo)
  await pb.getByLabel(lab('Adresse e-mail')).fill(B.email)
  await pb.getByLabel(lab('Mot de passe')).fill(B.password)
  await pb.getByLabel(lab('Confirmer le mot de passe')).fill(B.password)
  await pb.getByLabel(/J’accepte que mon pseudonyme et mes points/).check()
  await pb.getByRole('button', { name: 'Créer mon compte' }).click()
  await pb.waitForURL(/\/jouer/)
  ok('joueur 2 inscrit')

  await pa.goto(`${WEB}/duel`)
  await pa.getByLabel(lab('Nombre de questions')).fill('3')
  await pa.getByRole('button', { name: 'Créer le salon' }).click()
  await pa.waitForURL(/\/salon\//)
  const code = (await pa.locator('p.font-mono').innerText()).trim()
  assert.match(code, /^[A-Z0-9]{6}$/)
  ok(`salon créé, code ${code}`)
  await pb.goto(`${WEB}/duel`)
  await pb.getByLabel(lab('Code du salon')).fill(code)
  await pb.getByRole('button', { name: 'Rejoindre' }).click()
  await pb.waitForURL(/\/salon\//)
  await pa.getByText(B.pseudo).waitFor({ timeout: 10_000 })
  ok('le joueur 2 rejoint par le code ; l’organisateur le voit apparaître (interrogation de secours)')
  await shot(pa, '04-salon')
  await pa.getByRole('button', { name: 'Lancer la partie' }).click()
  await pa.waitForURL(/\/partie\//)
  await pb.waitForURL(/\/partie\//, { timeout: 12_000 })
  ok('l’organisateur lance : les deux joueurs sont emmenés vers leurs questions')
  const [pA, pB] = await Promise.all([playCurrentGame(pa, () => 'right'), playCurrentGame(pb, () => 'wrong')])
  assert.deepEqual([pA, pB], [3, 3])
  const sameQuestions = await sql(`select count(distinct gq.question_id) as n from public.game_questions gq join public.games g on g.id = gq.game_id where g.match_id is not null`)
  assert.equal(Number(sameQuestions[0].n), 3)
  ok('les deux joueurs ont reçu exactement les mêmes 3 questions')
  await pa.getByRole('link', { name: 'Retour au salon' }).click()
  await pa.getByText(/Match terminé/).waitFor({ timeout: 10_000 })
  const rows = await pa.locator('section[aria-labelledby=h-players] >> text=/pts/').allInnerTexts()
  assert.ok(rows.length >= 2)
  const winner = (await sql(`select p.pseudo from public.match_players mp join public.profiles p on p.id = mp.user_id order by mp.score desc limit 1`))[0].pseudo
  assert.equal(winner, A.pseudo)
  ok('duel terminé : le joueur qui a tout juste est premier du classement du salon')
  await shot(pa, '05-duel-termine')

  console.log('\n— Équipes : choix d’équipe, score moyen —')
  await pa.goto(`${WEB}/equipe`)
  await pa.getByLabel(lab('Nombre de questions')).fill('3')
  await pa.getByRole('button', { name: 'Créer le salon' }).click()
  await pa.waitForURL(/\/salon\//)
  const teamCode = (await pa.locator('p.font-mono').innerText()).trim()
  await pb.goto(`${WEB}/equipe`)
  await pb.getByLabel(lab('Code du salon')).fill(teamCode)
  await pb.getByRole('button', { name: 'Rejoindre' }).click()
  await pb.waitForURL(/\/salon\//)
  await pa.getByText(B.pseudo).first().waitFor({ timeout: 10_000 })
  // Placement automatique : l'organisateur est dans l'équipe A, le joueur suivant dans l'équipe la moins remplie (B)
  await pa.getByText('Votre équipe').waitFor()
  await pb.getByText('Votre équipe').waitFor()
  const placed = await sql("select t.name, u.pseudo from public.match_players mp join public.match_teams t on t.id = mp.team_id join public.profiles u on u.id = mp.user_id where mp.match_id = (select id from public.matches where code = $1) order by u.pseudo", [teamCode])
  assert.deepEqual(placed.map((r) => r.name).sort(), ['Équipe A', 'Équipe B'])
  ok('placement automatique : les deux joueurs sont répartis dans deux équipes différentes')
  // Changement d'équipe : le joueur B rejoint l'équipe A -> une seule équipe a des joueurs -> le lancement est refusé clairement
  await pb.getByRole('button', { name: 'Rejoindre cette équipe' }).click()
  await pa.getByText(/Aucun joueur/).waitFor({ timeout: 10_000 })
  await pa.getByRole('button', { name: 'Lancer la partie' }).click()
  await pa.getByText('Il faut au moins deux équipes avec des joueurs pour commencer.').first().waitFor({ timeout: 10_000 })
  ok('changement d’équipe pris en compte ; lancer avec une seule équipe est refusé avec un message clair')
  // Retour : B rejoint l'équipe B
  await pb.getByRole('button', { name: 'Rejoindre cette équipe' }).click()
  await pa.getByText(/Aucun joueur/).waitFor({ state: 'detached', timeout: 10_000 })
  ok('chaque joueur peut choisir son équipe dans le salon')
  await shot(pa, '04b-equipes')
  await pa.getByRole('button', { name: 'Lancer la partie' }).click()
  await pa.waitForURL(/\/partie\//)
  await pb.waitForURL(/\/partie\//, { timeout: 12_000 })
  await Promise.all([playCurrentGame(pa, () => 'right'), playCurrentGame(pb, () => 'wrong')])
  await pa.getByRole('link', { name: 'Retour au salon' }).click()
  await pa.getByText(/Match terminé/).waitFor({ timeout: 10_000 })
  const winnerCard = pa.locator('h3', { has: pa.getByLabel('Équipe gagnante') })
  assert.match(await winnerCard.innerText(), /Équipe A/)
  const teams = await sql('select t.name, round(avg(mp.score), 1) as avg from public.match_teams t join public.match_players mp on mp.team_id = t.id group by t.name order by t.name')
  assert.equal(teams[0].name, 'Équipe A')
  assert.ok(Number(teams[0].avg) > Number(teams[1].avg))
  ok('équipe gagnante = meilleure moyenne par membre (Équipe A), affichée avec la couronne')

  console.log('\n— Administration —')
  await fetch(`${API}/__test/promote?email=${encodeURIComponent(A.email)}`)
  await pa.goto(`${WEB}/admin`)
  await pa.getByRole('heading', { name: 'Tableau de bord' }).waitFor()
  await pa.getByText(/Contenu non validé en circulation/).waitFor()
  ok('un SUPER_ADMIN (attribué par la procédure serveur) accède au tableau de bord ; l’alerte « contenu non validé » est affichée')
  await shot(pa, '06-admin')

  await pa.goto(`${WEB}/admin/questions`)
  await pa.getByText(/^\d+ questions?$/).waitFor()
  await pa.getByRole('link', { name: 'Nouvelle question' }).click()
  await pa.getByRole('button', { name: 'Enregistrer' }).click()
  await pa.getByText('À corriger avant d’enregistrer').waitFor()
  ok('éditeur de question : un formulaire incomplet est refusé avec des messages clairs')
  await pa.getByLabel(lab('Énoncé')).fill('Quel livre contient le récit de la Pâque juive instituée en Égypte ?')
  await pa.getByLabel(lab('Texte de la proposition 1')).fill('L’Exode')
  await pa.getByLabel(lab('Texte de la proposition 2')).fill('La Genèse')
  await pa.getByLabel(lab('Texte de la proposition 3')).fill('Le Lévitique')
  await pa.getByLabel(lab('Texte de la proposition 4')).fill('Les Juges')
  await pa.getByLabel(lab('Explication pédagogique')).fill('Le livre de l’Exode raconte la sortie d’Égypte et l’institution de la Pâque (Ex 12).')
  await pa.getByLabel(lab('Référence officielle')).fill('Ex 12, 1-14')
  await pa.getByRole('button', { name: 'Enregistrer' }).click()
  await pa.waitForURL(/\/admin\/questions$/)
  const created = await sql("select reference, reference_verified, validation_status from public.questions where statement like 'Quel livre contient le récit de la Pâque%'")
  assert.deepEqual(created[0], { reference: 'Ex 12, 1-14', reference_verified: false, validation_status: 'a_valider' })
  ok('question créée : référence non vérifiée et statut « à valider » par défaut (rien n’est présenté comme sûr)')

  await pa.goto(`${WEB}/admin/reglages`)
  await pa.getByLabel(lab('Bonus de rapidité maximal')).fill('8')
  await pa.getByRole('button', { name: 'Enregistrer' }).click()
  await pa.getByText('Réglages enregistrés.').waitFor()
  assert.equal((await sql('select speed_bonus_max from public.app_settings'))[0].speed_bonus_max, 8)
  ok('réglage du bonus de rapidité modifié (l’administrateur peut changer le barème)')
  await pa.getByLabel(lab('Bonus de rapidité maximal')).fill('5')
  await pa.getByRole('button', { name: 'Enregistrer' }).click()

  await pa.goto(`${WEB}/admin/utilisateurs`)
  await pa.getByRole('cell', { name: new RegExp(B.email) }).waitFor()
  ok('liste des utilisateurs (avec e-mails, réservée au SUPER_ADMIN)')
  await pa.goto(`${WEB}/admin/resultats`)
  await pa.getByRole('cell', { name: B.pseudo }).first().waitFor()
  ok('résultats de tous les joueurs consultables')

  const deletedGameQ = (await sql('select q.id from public.questions q join public.game_questions gq on gq.question_id = q.id limit 1'))[0].id
  await pa.goto(`${WEB}/admin/questions/${deletedGameQ}`)
  await pa.getByRole('heading', { name: 'Modifier la question' }).waitFor()
  ok('une question existante s’ouvre dans l’éditeur avec ses propositions')
  await pa.goto(`${WEB}/admin/questions`)
  const firstRow = pa.locator('div.card-surface > div').first()
  const used = await sql('select statement from public.questions where id = $1', [deletedGameQ])
  await pa.getByLabel(lab('Rechercher dans l’énoncé')).fill(used[0].statement.slice(0, 40))
  await pa.getByRole('button', { name: 'Supprimer la question' }).first().click()
  await pa.getByRole('button', { name: 'Supprimer définitivement' }).click()
  await pa.getByText(/déjà été jouée/).waitFor()
  void firstRow
  ok('supprimer une question déjà jouée est refusé avec un message qui conseille de la désactiver')

  console.log('\n— SUPER_ADMIN : journal, rôles, suspension —')
  await pa.goto(`${WEB}/admin/journal`)
  await pa.getByRole('heading', { name: 'Journal des actions' }).waitFor()
  await pa.getByText(/Modification des réglages/).first().waitFor()
  await pa.getByText(/Création de la question/).first().waitFor()
  ok('le journal affiche les actions faites plus haut (réglages modifiés, question créée) avec leur auteur')
  const forged1 = await sql("select count(*)::int as n from public.admin_audit_log where actor_pseudo = $1", [A.pseudo])
  assert.ok(forged1[0].n >= 2)

  await pa.goto(`${WEB}/admin/utilisateurs`)
  const rowB = pa.getByRole('row', { name: new RegExp(B.pseudo) })
  await rowB.getByRole('button', { name: 'Promouvoir admin' }).click()
  await pa.getByRole('button', { name: 'Confirmer' }).click()
  await pa.getByText(/Rôle modifié/).waitFor()
  assert.equal((await sql('select role from public.profiles where pseudo = $1', [B.pseudo]))[0].role, 'admin')
  ok('le SUPER_ADMIN promeut un joueur administrateur depuis l’interface')

  // Bob est maintenant administrateur ordinaire : droits réduits, vérifiés côté serveur
  await pb.goto(`${WEB}/admin/utilisateurs`)
  await pb.getByText('Données minimales').waitFor()
  assert.equal(await pb.getByRole('columnheader', { name: 'E-mail' }).count(), 0)
  assert.equal(await pb.getByRole('link', { name: 'Journal' }).count(), 0)
  assert.equal(await pb.getByText(B.email).count() + await pb.getByText(A.email).count(), 0, 'aucun e-mail visible pour un admin ordinaire')
  await pb.goto(`${WEB}/admin/journal`)
  await pb.getByText('Réservé au SUPER_ADMIN').waitFor()
  const tokB = await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: B.email, password: B.password }) })).json()
  const HB = { authorization: `Bearer ${tokB.access_token}`, 'content-type': 'application/json' }
  const audit = await fetch(`${API}/rest/v1/rpc/admin_list_audit`, { method: 'POST', headers: HB, body: '{}' })
  assert.notEqual(audit.status, 200)
  assert.match(JSON.stringify(await audit.json()), /forbidden/)
  const setRole = await fetch(`${API}/rest/v1/rpc/admin_set_role`, { method: 'POST', headers: HB, body: JSON.stringify({ p_user_id: tok.user.id, p_role: 'player' }) })
  assert.match(JSON.stringify(await setRole.json()), /forbidden/)
  const rawProfiles = await (await fetch(`${API}/rest/v1/profiles?select=first_name,city`, { headers: HB })).json()
  assert.equal(rawProfiles.length, 1, 'un admin ordinaire ne lit en direct que son propre profil')
  ok('un administrateur ordinaire : pas d’e-mails, pas de journal, pas de gestion des rôles, pas de lecture des profils des autres (vérifié aussi en appelant l’API directement)')

  // Suspension d'un compte : refus de jouer, message clair, classement, réactivation
  await pa.goto(`${WEB}/admin/utilisateurs`)
  await rowB.getByRole('button', { name: 'Suspendre' }).click()
  await pa.getByRole('dialog').getByLabel(lab('Motif (obligatoire, conservé dans le journal)')).fill('Essai de suspension E2E')
  await pa.getByRole('dialog').getByRole('button', { name: 'Suspendre' }).click()
  await pa.getByText('Compte suspendu.').waitFor()
  await pb.goto(`${WEB}/profil`)
  await pb.getByText('Votre compte est suspendu').waitFor()
  await pb.getByText(/Essai de suspension E2E/).waitFor()
  const suspended = await fetch(`${API}/rest/v1/rpc/start_game`, { method: 'POST', headers: HB, body: JSON.stringify({ p_category_id: null, p_difficulty: null, p_question_count: 3, p_time_limit: 20, p_competition_id: null }) })
  assert.match(JSON.stringify(await suspended.json()), /account_suspended/)
  const lbSuspended = await (await fetch(`${API}/rest/v1/rpc/get_leaderboard`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p_period: 'all', p_category_id: null, p_limit: 50 }) })).json()
  assert.ok(!lbSuspended.some((r) => r.pseudo === B.pseudo), 'un compte suspendu disparaît du classement')
  ok('un compte suspendu voit son motif, ne peut plus lancer de partie et disparaît du classement (vérifié côté serveur)')
  await shot(pb, '06b-compte-suspendu')

  await pa.goto(`${WEB}/admin/utilisateurs`)
  await rowB.getByRole('button', { name: 'Réactiver' }).click()
  await pa.getByRole('button', { name: 'Réactiver', exact: true }).last().click()
  await pa.getByText('Compte réactivé.').waitFor()
  await rowB.getByRole('button', { name: 'Retirer admin' }).click()
  await pa.getByRole('button', { name: 'Confirmer' }).click()
  await pa.getByText(/Rôle modifié/).waitFor()
  await pa.goto(`${WEB}/admin/journal`)
  await pa.getByText(/Suspension du compte/).first().waitFor()
  await pa.getByText(/Rôle de « .+ » : joueur → administrateur/).first().waitFor()
  ok('réactivation et retrait du rôle admin ; suspensions et changements de rôle figurent au journal')
  await shot(pa, '06c-journal')

  console.log('\n— Championnat —')
  await pa.goto(`${WEB}/admin/competitions`)
  await pa.getByRole('button', { name: 'Nouvelle compétition' }).click()
  await pa.getByLabel(lab('Titre')).fill('Championnat E2E')
  const pad = (n) => String(n).padStart(2, '0')
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  await pa.getByLabel(lab('Début')).fill(fmt(new Date(Date.now() - 3600_000)))
  await pa.getByLabel(lab('Fin')).fill(fmt(new Date(Date.now() + 86400_000)))
  await pa.getByLabel(lab('Nombre de questions')).fill('3')
  await pa.getByLabel(lab('Publiée (visible par les joueurs)')).check()
  await pa.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click()
  await pa.getByText('Championnat E2E').first().waitFor()
  ok('championnat créé et publié (questions tirées par le serveur)')

  await pb.goto(`${WEB}/championnat`)
  await pb.getByText('Championnat E2E').click()
  await pb.getByRole('button', { name: 'Commencer une tentative' }).click()
  await pb.waitForURL(/\/partie\//)
  await playCurrentGame(pb, () => 'right')
  await pb.getByRole('link', { name: 'Classement du championnat' }).click()
  await pb.getByRole('cell', { name: new RegExp(B.pseudo) }).waitFor()
  await pb.getByText(/Vos tentatives : 1\/1/).waitFor()
  ok('un joueur participe au championnat et apparaît au classement ; tentative comptée')
  await pb.goto(pb.url())
  await pb.getByText(/Vous avez utilisé toutes vos tentatives/).waitFor()
  ok('au-delà du nombre de tentatives autorisé, le bouton disparaît')
  await shot(pb, '07-championnat')

  console.log('\n— Smartphone (390 × 844) —')
  const mctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    storageState: await a.ctx.storageState(),
  })
  const pm = await mctx.newPage()
  pm.setDefaultTimeout(15_000)
  track(pm, 'mobile')
  const overflow = () => pm.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  await pm.goto(`${WEB}/`)
  await pm.getByRole('heading', { level: 1 }).waitFor()
  await pm.waitForFunction(() => { const i = document.querySelector('section[aria-labelledby=h-hero] img'); return !!i && i.complete && i.naturalWidth > 0 })
  ok('accueil mobile : la photo des servants est chargée et la bannière s’affiche')
  await pm.getByRole('navigation', { name: 'Navigation rapide' }).getByRole('link', { name: 'Jouer' }).waitFor()
  assert.equal(await pm.locator('img:not([alt])').count(), 0, 'image sans texte alternatif')
  await pm.getByText(/Bonjour, /).first().waitFor()
  ok('accueil mobile : barre de navigation du bas, images avec texte alternatif, « Mon parcours » du joueur connecté')
  await shot(pm, '08-accueil-mobile')
  // Les cartes de catégories mènent au quiz de la catégorie
  await pm.getByRole('link', { name: 'Jouer : Objets liturgiques' }).click()
  await pm.waitForURL(/\/jouer\?categorie=/)
  await pm.getByRole('button', { name: /Objets liturgiques/ }).and(pm.locator('[aria-pressed=true]')).waitFor()
  ok('une carte de catégorie ouvre le quiz avec cette catégorie déjà sélectionnée')
  for (const path of ['/', '/jouer', '/classement', '/a-propos', '/profil', '/duel', '/equipe', '/championnat']) {
    await pm.goto(`${WEB}${path}`)
    await pm.locator('main').waitFor()
    await pm.waitForTimeout(250)
    const extra = await overflow()
    assert.ok(extra <= 1, `défilement horizontal de ${extra}px sur ${path}`)
    await pm.getByRole('navigation', { name: 'Navigation rapide' }).waitFor()
    if (path === '/profil') await shot(pm, '09-profil-mobile')
    if (path === '/classement') await shot(pm, '09b-classement-mobile')
    if (path === '/jouer') await shot(pm, '09c-jouer-mobile')
  }
  ok('aucune page principale ne déborde horizontalement sur smartphone ; barre du bas présente')
  // Écran de question sur smartphone : barre du bas masquée, bouton de validation visible sans défiler
  await pm.goto(`${WEB}/jouer`)
  await pm.getByRole('button', { name: /Jouer \(score enregistré\)/ }).click()
  await pm.waitForURL(/\/partie\//)
  await pm.getByRole('button', { name: 'Valider ma réponse' }).waitFor()
  assert.equal(await pm.getByRole('navigation', { name: 'Navigation rapide' }).count(), 0)
  assert.ok(await pm.getByRole('button', { name: 'Valider ma réponse' }).isVisible())
  assert.ok((await overflow()) <= 1, 'défilement horizontal sur l’écran de question')
  const box = await pm.getByRole('button', { name: 'Valider ma réponse' }).boundingBox()
  assert.ok(box && box.y + box.height <= 844 && box.height >= 48, `bouton de validation hors écran ou trop petit (${JSON.stringify(box)})`)
  await shot(pm, '09d-question-mobile')
  await pm.getByRole('button', { name: 'Quitter la partie' }).click()
  await pm.getByRole('dialog').getByRole('button', { name: 'Quitter' }).click()
  await pm.waitForURL(/\/jouer/)
  ok('écran de question mobile : barre du bas masquée pendant la partie, bouton « Valider » visible et assez grand ; abandon confirmé')
  await mctx.close()

  console.log('\n— Mode invité : jouer sans compte (partie sur le serveur, non classée) —')
  const g = await newPlayer('Invité')
  const pg = g.page
  const guestLeaks = []
  pg.on('response', async (r) => {
    if (/rpc\/(start_game|get_game_state)/.test(r.url())) {
      const t = await r.text().catch(() => '')
      if (/is_correct|correct_option_ids/.test(t)) guestLeaks.push(r.url())
    }
  })
  await pg.goto(`${WEB}/jouer`)
  await pg.getByRole('button', { name: 'Jouer sans compte (non classé)' }).waitFor()
  await pg.getByText(/Jouez sans compte, ou connectez-vous/).waitFor()
  assert.equal(await pg.getByRole('button', { name: /démonstration/i }).count(), 0, 'le mode démonstration local ne doit pas être proposé quand Supabase est configuré')
  ok('visiteur : « Jouer sans compte (non classé) » est proposé ; aucun mode démonstration local (la banque de questions n’est pas dans le site)')
  await shot(pg, '10-jouer-visiteur')

  // Si la connexion anonyme est désactivée sur le projet Supabase : message clair, pas de plantage
  await fetch(`${API}/__test/anonymous?enabled=0`)
  await pg.getByRole('radio', { name: '5', exact: true }).click()
  await pg.getByRole('button', { name: 'Jouer sans compte (non classé)' }).click()
  await pg.getByText(/Le mode invité n’est pas activé sur ce site/).waitFor()
  assert.equal((await sql('select count(*)::int as n from public.profiles where is_guest'))[0].n, 0)
  ok('connexion anonyme désactivée sur le projet : message lisible, aucun compte invité créé')
  await fetch(`${API}/__test/anonymous?enabled=1`)

  await pg.getByRole('button', { name: 'Jouer sans compte (non classé)' }).click()
  await pg.waitForURL(/\/partie\//)
  const guestPlayed = await playCurrentGame(pg, () => 'right', guestLeaks)
  assert.equal(guestPlayed, 5)
  await pg.waitForURL(/\/resultat\//)
  await pg.getByText('Partie sans compte — calculée par le serveur, non classée').waitFor()
  assert.deepEqual(guestLeaks, [], 'le serveur a révélé les bonnes réponses à un invité')
  assert.equal(await pg.getByText(/\+\d+ XP/).count(), 0, 'un invité ne doit pas voir d’XP')
  assert.equal(await pg.getByRole('link', { name: 'Voir le classement' }).count(), 0)
  await pg.getByRole('link', { name: 'Créer un compte gratuit' }).waitFor()
  ok('invité : 5 questions jouées sur le serveur (sans fuite des réponses) ; résultat « non classé », sans XP, avec invitation à créer un compte')
  await shot(pg, '10b-resultat-invite')

  const guest = (await sql("select p.id, p.pseudo, p.first_name, p.parish, p.consent_version, g.score, g.status from public.profiles p join public.games g on g.user_id = p.id where p.is_guest"))[0]
  assert.match(guest.pseudo, /^Invite[0-9a-f]+$/)
  assert.equal(guest.status, 'completed')
  assert.ok(guest.score >= 50)
  assert.equal(guest.first_name, null)
  assert.equal(guest.parish, null)
  assert.equal(guest.consent_version, null)
  ok(`la partie de l’invité est enregistrée par le serveur (${guest.score} pts) sous un pseudonyme neutre, sans donnée personnelle`)

  await pg.goto(`${WEB}/classement`)
  await pg.getByRole('cell', { name: new RegExp(A.pseudo) }).waitFor()
  assert.equal(await pg.getByText(guest.pseudo).count(), 0, 'l’invité apparaît au classement')
  assert.equal((await sql("select (public.get_public_stats()->>'games')::int as n"))[0].n, (await sql("select count(*)::int as n from public.games g join public.profiles p on p.id = g.user_id where g.status = 'completed' and not p.is_guest"))[0].n)
  ok('l’invité n’apparaît ni au classement ni dans les chiffres publics')

  await pg.goto(`${WEB}/profil`)
  await pg.waitForURL(/\/connexion/)
  ok('un invité n’a pas de profil : la page « Mon profil » demande de se connecter')

  // Appels directs à l'API avec le jeton de l'invité : salons et championnats refusés par la base
  const guestToken = await pg.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith('-auth-token'))
    return k ? JSON.parse(localStorage.getItem(k)).access_token : null
  })
  assert.ok(guestToken, 'jeton invité introuvable')
  const GH = { authorization: `Bearer ${guestToken}`, 'content-type': 'application/json' }
  const duel = await fetch(`${API}/rest/v1/rpc/create_match`, { method: 'POST', headers: GH, body: JSON.stringify({ p_mode: 'duel', p_category_id: null, p_difficulty: null, p_question_count: 3, p_time_limit: 20, p_title: null, p_team_names: null }) })
  assert.notEqual(duel.status, 200)
  assert.match(JSON.stringify(await duel.json()), /account_required/)
  const promote = await fetch(`${API}/rest/v1/profiles?id=eq.${guest.id}`, { method: 'PATCH', headers: GH, body: JSON.stringify({ is_guest: false }) })
  assert.ok([401, 403].includes(promote.status), `un invité a pu modifier son statut (${promote.status})`)
  assert.equal((await sql('select is_guest from public.profiles where id = $1', [guest.id]))[0].is_guest, true)
  ok('un invité ne peut ni créer de salon (compte requis) ni retirer lui-même son statut d’invité')
  await g.ctx.close()

  // Inscription : la case de consentement est obligatoire
  const c = await newPlayer('Consentement')
  const pc = c.page
  await pc.goto(`${WEB}/inscription`)
  await pc.getByLabel(lab('Pseudonyme')).fill(`Sans${stamp}`)
  await pc.getByLabel(lab('Adresse e-mail')).fill(`sans.${stamp}@test.ci`)
  await pc.getByLabel(lab('Mot de passe')).fill('motdepasse-solide-3')
  await pc.getByLabel(lab('Confirmer le mot de passe')).fill('motdepasse-solide-3')
  await pc.getByText('Pseudonyme disponible').waitFor()
  await pc.getByRole('button', { name: 'Créer mon compte' }).click()
  await pc.waitForTimeout(500)
  assert.match(pc.url(), /\/inscription/)
  assert.equal((await sql('select count(*)::int as n from public.profiles where pseudo = $1', [`Sans${stamp}`]))[0].n, 0)
  ok('inscription sans accepter les règles : refusée, aucun compte créé')
  await c.ctx.close()

  console.log('\n— Contrôle final —')
  assert.deepEqual(consoleErrors, [], `erreurs navigateur : ${consoleErrors.join(' | ')}`)
  ok('aucune erreur JavaScript pendant tout le parcours')
  console.log(`\nE2E : ${step} vérifications réussies.`)
} catch (e) {
  console.error('\n✗ ÉCHEC E2E :', e.message)
  console.error(e.stack?.split('\n').slice(1, 4).join('\n'))
  process.exitCode = 1
} finally {
  await browser.close()
  vite.kill()
  await mock.close()
  process.exit(process.exitCode ?? 0)
}
