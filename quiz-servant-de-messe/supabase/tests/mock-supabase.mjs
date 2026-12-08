// ─────────────────────────────────────────────────────────────────────────────
//  BANC D'ESSAI LOCAL — ce n'est PAS Supabase et il ne sert JAMAIS en production.
//
//  Il fait tourner VOS migrations SQL sur un vrai moteur PostgreSQL (PGlite, en mémoire) et expose
//  le minimum de l'API Supabase (Auth + PostgREST) pour que l'application React puisse être testée
//  de bout en bout, dans un navigateur, sans projet Supabase :
//    • les fonctions RPC (start_game, submit_answer…) s'exécutent réellement ;
//    • les politiques RLS et les droits sont appliqués (le rôle « anon » / « authenticated » est
//      réellement endossé pour chaque requête) ;
//    • Auth est simplifié (pas de vérification d'e-mail, jetons non signés) ;
//    • Realtime n'est PAS simulé (l'application bascule alors sur son interrogation de secours).
//
//  Lancer :  node supabase/tests/mock-supabase.mjs   (port 54321 par défaut)
// ─────────────────────────────────────────────────────────────────────────────
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')

export async function startMockSupabase({ port = 54321, quiet = true } = {}) {
  const db = new PGlite()
  await db.exec(readFileSync(join(here, 'supabase-stub.sql'), 'utf8'))
  for (const f of readdirSync(join(root, 'migrations')).sort()) await db.exec(readFileSync(join(root, 'migrations', f), 'utf8'))
  await db.exec(readFileSync(join(root, 'seed.sql'), 'utf8'))

  const passwords = new Map() // email → mot de passe
  const refreshTokens = new Map() // jeton de rafraîchissement → id utilisateur
  const log = (...a) => !quiet && console.log('[mock-supabase]', ...a)

  // PGlite n'a qu'une connexion : on sérialise les requêtes pour que le rôle SQL ne se mélange pas
  let chain = Promise.resolve()
  const serial = (fn) => {
    const run = chain.then(fn, fn)
    chain = run.catch(() => undefined)
    return run
  }

  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const makeToken = (uid) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: uid, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.mock`
  const subFromAuth = (req) => {
    const h = req.headers.authorization ?? ''
    const t = h.replace(/^Bearer\s+/i, '').split('.')
    if (t.length !== 3) return null
    try {
      const p = JSON.parse(Buffer.from(t[1], 'base64url').toString())
      return p.role === 'authenticated' ? p.sub : null
    } catch {
      return null
    }
  }

  const jsonReplacer = (_k, v) => (typeof v === 'bigint' ? Number(v) : v)
  const send = (res, status, body, extra = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...extra })
    res.end(body === undefined ? '' : JSON.stringify(body, jsonReplacer))
  }
  const sqlError = (res, e) => {
    const code = e.code ?? 'XX000'
    const status = code === '42501' ? 403 : code === '23505' ? 409 : 400
    log('erreur SQL', code, e.message)
    send(res, status, { code, message: e.message, details: e.detail ?? null, hint: e.hint ?? null })
  }

  // Exécute `fn` en endossant le rôle du jeton (anon si absent), comme PostgREST
  async function withRole(sub, fn) {
    return serial(async () => {
      await db.exec('reset role')
      await db.exec(`set role ${sub ? 'authenticated' : 'anon'}`)
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [sub ?? ''])
      try {
        return await fn()
      } finally {
        await db.exec('reset role')
      }
    })
  }

  const qi = (s) => `"${String(s).replace(/"/g, '""')}"`
  const ident = (s) => {
    if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw Object.assign(new Error(`identifiant refusé : ${s}`), { code: '42601' })
    return qi(s)
  }

  // ── Auth (GoTrue simplifié) ────────────────────────────────────────────────
  const userJson = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email ?? '', email_confirmed_at: u.email ? u.created_at : undefined, is_anonymous: !!u.is_anonymous, app_metadata: { provider: u.is_anonymous ? 'anonymous' : 'email' }, user_metadata: u.raw_user_meta_data ?? {}, identities: u.is_anonymous ? [] : [{ id: u.id, provider: 'email' }], created_at: u.created_at })
  const session = (u) => {
    const refresh = randomUUID()
    refreshTokens.set(refresh, u.id)
    return { access_token: makeToken(u.id), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: refresh, user: userJson(u) }
  }

  let anonymousEnabled = true   // réglage « Allow anonymous sign-ins » (modifiable par /__test/anonymous)

  async function auth(req, res, path, body, url) {
    if (path === '/auth/v1/signup' && req.method === 'POST') {
      if (!body.email && !body.phone) {
        // Connexion anonyme (supabase.auth.signInAnonymously) : pas d'e-mail, pas de mot de passe
        if (!anonymousEnabled) return send(res, 422, { code: 422, error_code: 'anonymous_provider_disabled', msg: 'Anonymous sign-ins are disabled' })
        const g = await serial(async () => {
          await db.exec('reset role')
          return (await db.query('insert into auth.users (raw_user_meta_data, is_anonymous) values ($1, true) returning *', [JSON.stringify(body.data ?? {})])).rows[0]
        })
        return send(res, 200, session(g))
      }
      const email = String(body.email ?? '').toLowerCase()
      if (!/^\S+@\S+\.\S+$/.test(email)) return send(res, 422, { code: 422, error_code: 'validation_failed', msg: 'Unable to validate email address: invalid format' })
      if ((body.password ?? '').length < 6) return send(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' })
      const existing = await serial(() => db.query('select 1 from auth.users where email = $1', [email]))
      if (existing.rows.length) return send(res, 422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' })
      const u = await serial(async () => {
        await db.exec('reset role')
        return (await db.query('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning *', [email, JSON.stringify(body.data ?? {})])).rows[0]
      })
      passwords.set(email, body.password)
      return send(res, 200, session(u))
    }
    if (path === '/auth/v1/token' && req.method === 'POST') {
      const grant = url.searchParams.get('grant_type')
      if (grant === 'password') {
        const email = String(body.email ?? '').toLowerCase()
        const r = await serial(() => db.query('select * from auth.users where email = $1', [email]))
        if (!r.rows.length || passwords.get(email) !== body.password) return send(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
        await serial(() => db.query('update auth.users set last_sign_in_at = now() where id = $1', [r.rows[0].id]))
        return send(res, 200, session(r.rows[0]))
      }
      if (grant === 'refresh_token') {
        const uid = refreshTokens.get(body.refresh_token)
        const r = uid && (await serial(() => db.query('select * from auth.users where id = $1', [uid])))
        if (!r || !r.rows.length) return send(res, 400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' })
        return send(res, 200, session(r.rows[0]))
      }
    }
    if (path === '/auth/v1/user' && req.method === 'GET') {
      const sub = subFromAuth(req)
      const r = sub && (await serial(() => db.query('select * from auth.users where id = $1', [sub])))
      if (!r || !r.rows.length) return send(res, 401, { code: 401, msg: 'invalid JWT' })
      return send(res, 200, userJson(r.rows[0]))
    }
    if (path === '/auth/v1/logout') return send(res, 204)
    return send(res, 404, { msg: `route Auth non simulée : ${req.method} ${path}` })
  }

  // ── RPC ────────────────────────────────────────────────────────────────────
  const fnInfo = new Map()
  async function rpc(req, res, fn, body) {
    const sub = subFromAuth(req)
    ident(fn)
    try {
      const out = await withRole(sub, async () => {
        const keys = Object.keys(body ?? {})
        const args = keys.map((k, i) => `${ident(k)} := $${i + 1}`).join(', ')
        const vals = keys.map((k) => (body[k] !== null && typeof body[k] === 'object' && !Array.isArray(body[k]) ? JSON.stringify(body[k]) : body[k]))
        if (!fnInfo.has(fn)) {
          await db.exec('reset role')
          const r = await db.query("select proretset, prorettype::regtype::text as t from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace limit 1", [fn])
          fnInfo.set(fn, r.rows[0] ?? null)
          await db.exec(`set role ${sub ? 'authenticated' : 'anon'}`)
        }
        const info = fnInfo.get(fn)
        const r = await db.query(`select * from public.${qi(fn)}(${args})`, vals)
        return { info, rows: r.rows }
      })
      if (!out.info) return send(res, 404, { code: 'PGRST202', message: `Could not find the function public.${fn}` })
      if (out.info.t === 'void') return send(res, 204)
      if (out.info.proretset) return send(res, 200, out.rows)
      const row = out.rows[0] ?? {}
      return send(res, 200, row[fn] ?? null)
    } catch (e) {
      if (/permission denied|does not exist/.test(e.message) && !e.code) e.code = '42501'
      return sqlError(res, e)
    }
  }

  // ── Tables (PostgREST minimal) ─────────────────────────────────────────────
  const EMBEDS = { answer_options: { parent: 'questions', fk: 'question_id' } }

  function whereFrom(url, params) {
    const conds = []
    for (const [k, v] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(k)) continue
      const m = /^(not\.)?(eq|neq|is|in|gt|gte|lt|lte)\.(.*)$/.exec(v)
      if (!m) continue
      const [, neg, op, val] = m
      const col = ident(k)
      let c
      if (op === 'is') c = `${col} is ${/^null$/i.test(val) ? 'null' : val}`
      else if (op === 'in') {
        const list = val.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, ''))
        const ph = list.map((x) => (params.push(x), `$${params.length}`))
        c = `${col}::text in (${ph.join(',')})`
      } else {
        params.push(val)
        const sql = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op]
        c = `${col}::text ${sql} $${params.length}`
        if (['gt', 'gte', 'lt', 'lte'].includes(op)) c = `${col} ${sql} $${params.length}`
      }
      conds.push(neg ? `not (${c})` : c)
    }
    return conds.length ? ` where ${conds.join(' and ')}` : ''
  }

  async function table(req, res, name, body, url) {
    const sub = subFromAuth(req)
    const wantObject = /vnd\.pgrst\.object\+json/.test(req.headers.accept ?? '')
    const wantRows = /return=representation/.test(req.headers.prefer ?? '')
    try {
      const t = ident(name)
      const params = []
      let rows
      let embeds = []
      let selectCols = '*'
      const sel = url.searchParams.get('select')
      if (sel && sel !== '*') {
        const parts = []
        for (const part of sel.match(/[^,(]+(\([^)]*\))?/g) ?? []) {
          const em = /^(\w+)\(([^)]*)\)$/.exec(part.trim())
          if (em) embeds.push({ name: em[1], cols: em[2] })
          else if (part.trim()) parts.push(ident(part.trim()))
        }
        selectCols = parts.length ? parts.join(', ') : '*'
        if (embeds.length && !parts.length) selectCols = '*'
      }
      const result = await withRole(sub, async () => {
        const where = whereFrom(url, params)
        if (req.method === 'GET' || req.method === 'HEAD') {
          let q = `select ${selectCols} from public.${t}${where}`
          const order = url.searchParams.get('order')
          if (order) q += ' order by ' + order.split(',').map((o) => { const [c, d] = o.split('.'); return `${ident(c)} ${d === 'desc' ? 'desc' : 'asc'}` }).join(', ')
          if (url.searchParams.get('limit')) q += ` limit ${Number(url.searchParams.get('limit'))}`
          if (url.searchParams.get('offset')) q += ` offset ${Number(url.searchParams.get('offset'))}`
          rows = (await db.query(q, params)).rows
          for (const em of embeds) {
            const spec = EMBEDS[em.name]
            if (!spec) throw Object.assign(new Error(`relation imbriquée non simulée : ${em.name}`), { code: 'PGRST200' })
            const ids = rows.map((r) => r.id)
            const cols = em.cols.split(',').map((c) => ident(c.trim())).concat([ident(spec.fk)])
            const kids = ids.length ? (await db.query(`select ${[...new Set(cols)].join(', ')} from public.${ident(em.name)} where ${ident(spec.fk)} = any($1::uuid[])`, [ids])).rows : []
            for (const r of rows) r[em.name] = kids.filter((k) => k[spec.fk] === r.id).map(({ [spec.fk]: _f, ...rest }) => rest)
          }
          return rows
        }
        if (req.method === 'POST') {
          const list = Array.isArray(body) ? body : [body]
          const out = []
          for (const row of list) {
            const keys = Object.keys(row)
            const ph = keys.map((k, i) => `$${i + 1}`)
            const r = await db.query(`insert into public.${t} (${keys.map(ident).join(',')}) values (${ph.join(',')}) returning *`, keys.map((k) => row[k]))
            out.push(...r.rows)
          }
          return out
        }
        if (req.method === 'PATCH') {
          // Les paramètres SET viennent en premier ($1…$n), ceux du WHERE ensuite
          const keys = Object.keys(body)
          const whereParams = []
          const w = whereFrom(url, whereParams).replace(/\$(\d+)/g, (_m, n) => `$${Number(n) + keys.length}`)
          const setSql = keys.map((k, i) => `${ident(k)} = $${i + 1}`).join(', ')
          const r = await db.query(`update public.${t} set ${setSql}${w} returning *`, [...keys.map((k) => body[k]), ...whereParams])
          return r.rows
        }
        if (req.method === 'DELETE') {
          const r = await db.query(`delete from public.${t}${where} returning *`, params)
          return r.rows
        }
        throw Object.assign(new Error('méthode non simulée'), { code: '42601' })
      })
      if (req.method === 'GET' || wantRows) {
        if (wantObject) {
          if (result.length !== 1) return send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${result.length} rows`, hint: null })
          return send(res, 200, result[0])
        }
        return send(res, 200, result)
      }
      return send(res, 204)
    } catch (e) {
      return sqlError(res, e)
    }
  }

  // ── Serveur HTTP ───────────────────────────────────────────────────────────
  const server = createServer(async (req, res) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'access-control-expose-headers': '*' }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors)
      return res.end()
    }
    const origWriteHead = res.writeHead.bind(res)
    res.writeHead = (status, headers) => origWriteHead(status, { ...cors, ...headers })
    const url = new URL(req.url, `http://localhost:${port}`)
    let raw = ''
    for await (const chunk of req) raw += chunk
    let body = {}
    try { body = raw ? JSON.parse(raw) : {} } catch { /* corps non JSON */ }
    log(req.method, url.pathname + url.search)
    try {
      if (url.pathname.startsWith('/auth/v1/')) return await auth(req, res, url.pathname, body, url)
      if (url.pathname.startsWith('/rest/v1/rpc/')) return await rpc(req, res, url.pathname.split('/').pop(), body)
      if (url.pathname.startsWith('/rest/v1/')) return await table(req, res, url.pathname.split('/')[3], body, url)
      // Aides de test (jamais présentes sur un vrai Supabase)
      if (url.pathname === '/__test/promote') {
        // role=admin : promotion simple ; sinon : la VRAIE procédure serveur d'attribution du SUPER_ADMIN
        const email = url.searchParams.get('email')
        await serial(async () => {
          await db.exec('reset role')
          if (url.searchParams.get('role') === 'admin') await db.query("update public.profiles set role = 'admin' where id = (select id from auth.users where email = $1)", [email])
          else await db.query('select public.bootstrap_super_admin($1)', [email])
        })
        return send(res, 200, { ok: true })
      }
      if (url.pathname === '/__test/anonymous') {
        anonymousEnabled = url.searchParams.get('enabled') !== '0'
        return send(res, 200, { ok: true, enabled: anonymousEnabled })
      }
      if (url.pathname === '/__test/correct') {
        // Bonnes réponses d'une question (par énoncé) — pour que le test E2E puisse répondre juste
        const r = await serial(async () => { await db.exec('reset role'); return db.query('select o.label from public.answer_options o join public.questions q on q.id = o.question_id where q.statement = $1 and o.is_correct', [url.searchParams.get('statement')]) })
        return send(res, 200, r.rows.map((x) => x.label))
      }
      if (url.pathname === '/__test/sql') {
        const r = await serial(async () => { await db.exec('reset role'); return db.query(String(body.sql), body.params ?? []) })
        return send(res, 200, r.rows)
      }
      return send(res, 404, { message: 'introuvable' })
    } catch (e) {
      return sqlError(res, e)
    }
  })

  await new Promise((r) => server.listen(port, r))
  return {
    url: `http://localhost:${port}`,
    db,
    close: async () => {
      await new Promise((r) => server.close(r))
      await db.close()
    },
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 54321)
  const s = await startMockSupabase({ port, quiet: !process.env.VERBOSE })
  console.log(`Banc d'essai Supabase (PGlite) prêt : ${s.url}  — réservé aux tests, jamais pour la production.`)
}
