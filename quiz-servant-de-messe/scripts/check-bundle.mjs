// Contrôle ANTI-TRICHE du site publié : avec un projet Supabase configuré, les questions et leurs bonnes
// réponses ne doivent PAS se trouver dans les fichiers envoyés au navigateur (sinon un joueur pourrait les lire).
//
// Le script construit le site deux fois :
//   1. SANS Supabase (démonstration hors ligne)  → la banque de questions DOIT s'y trouver (preuve que le contrôle sait détecter) ;
//   2. AVEC Supabase (variables factices)         → la banque ne doit PLUS s'y trouver.
// Lancer :  npm run bundle:check
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const bank = JSON.parse(readFileSync(join(root, 'src/content/questions.json'), 'utf8'))
const questions = bank.questions ?? []
if (questions.length < 10) throw new Error('questions.json inattendu')

/** Plus long morceau sans guillemet ni apostrophe (ils peuvent être échappés différemment dans le code compilé) */
const probe = (text) =>
  text
    .split(/["'’\\]/)
    .sort((a, b) => b.length - a.length)[0]
    .trim()

const probes = questions.flatMap((q) => [probe(q.statement), ...(q.options ?? []).filter((o) => o.correct).map((o) => probe(o.label)), probe(q.explanation)]).filter((p) => p.length >= 18)

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : [p]
  })
}

function build(label, env) {
  const out = mkdtempSync(join(tmpdir(), `qsm-${label}-`))
  const r = spawnSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], {
    cwd: root,
    env: { ...process.env, VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', ...env },
    encoding: 'utf8',
  })
  if (r.status !== 0) throw new Error(`construction « ${label} » en échec :\n${r.stdout}\n${r.stderr}`)
  const js = files(out).filter((f) => /\.(js|css|html|json)$/.test(f))
  const text = js.map((f) => readFileSync(f, 'utf8')).join('\n')
  const found = probes.filter((p) => text.includes(p))
  const chunk = files(out).filter((f) => /localBank|localEngine|questions\.json/i.test(f))
  return { out, found, chunk }
}

let failed = false
const fail = (m) => { console.error('✗ ' + m); failed = true }
const ok = (m) => console.log('✓ ' + m)

const demo = build('demo', {})
if (demo.found.length < probes.length * 0.9) fail(`le contrôle ne détecte pas la banque dans le site de démonstration (${demo.found.length}/${probes.length}) : script à corriger`)
else ok(`site de démonstration (sans Supabase) : la banque est bien détectée (${demo.found.length}/${probes.length} extraits) — le contrôle fonctionne`)

const prod = build('prod', { VITE_SUPABASE_URL: 'https://exemple-projet.supabase.co', VITE_SUPABASE_ANON_KEY: 'cle-anon-factice-pour-le-controle-0123456789' })
if (prod.found.length) fail(`${prod.found.length} extrait(s) de questions ou de bonnes réponses trouvés dans le site avec Supabase, par exemple : « ${prod.found[0]} »`)
else ok('site avec Supabase : aucune question ni bonne réponse dans les fichiers publiés')
if (prod.chunk.length) fail(`fichier de questions présent dans le site avec Supabase : ${prod.chunk.map((f) => f.split('/').pop()).join(', ')}`)
else ok('site avec Supabase : aucun fichier « localBank » / « questions »')

for (const d of [demo.out, prod.out]) rmSync(d, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
