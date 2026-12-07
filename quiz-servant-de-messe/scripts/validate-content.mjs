// Vérifie la banque de questions (src/content/questions.json) AVANT toute publication.
// Usage : npm run content:check
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const file = join(here, '..', 'src', 'content', 'questions.json')
const data = JSON.parse(readFileSync(file, 'utf8'))

const DIFFICULTIES = ['debutant', 'intermediaire', 'avance', 'expert']
const TYPES = ['single', 'multiple', 'true_false']
const errors = []
const warnings = []
const err = (id, msg) => errors.push(`${id} : ${msg}`)

const slugs = new Set()
for (const c of data.categories ?? []) {
  if (!/^[a-z0-9-]{2,60}$/.test(c.slug ?? '')) err(`catégorie ${c.slug}`, 'slug invalide')
  if (slugs.has(c.slug)) err(`catégorie ${c.slug}`, 'slug en double')
  slugs.add(c.slug)
  if (!c.name || c.name.length < 2) err(`catégorie ${c.slug}`, 'nom manquant')
  if (!c.description) err(`catégorie ${c.slug}`, 'description manquante')
}

const ids = new Set()
for (const q of data.questions ?? []) {
  const id = q.id ?? '(sans id)'
  if (!/^[A-Z]{3}-\d{2,3}$/.test(id)) err(id, 'identifiant attendu : ABC-01')
  if (ids.has(id)) err(id, 'identifiant en double')
  ids.add(id)
  if (!slugs.has(q.category)) err(id, `catégorie inconnue « ${q.category} »`)
  if (!TYPES.includes(q.type)) err(id, `type inconnu « ${q.type} »`)
  if (!DIFFICULTIES.includes(q.difficulty)) err(id, `niveau inconnu « ${q.difficulty} »`)
  if (!q.statement || q.statement.trim().length < 5) err(id, 'énoncé trop court')
  if (!q.explanation || q.explanation.trim().length < 20) err(id, 'explication trop courte (elle doit vraiment aider à apprendre)')
  if (q.reference_verified) err(id, 'reference_verified ne doit jamais être vrai dans le fichier : la vérification se fait dans l’espace Admin, par un humain')

  if (q.type === 'true_false') {
    if (typeof q.answer !== 'boolean') err(id, '« answer » (true/false) obligatoire pour un vrai/faux')
    if (q.options) err(id, 'un vrai/faux n’a pas de « options »')
  } else {
    const opts = q.options ?? []
    const nCorrect = opts.filter((o) => o.correct).length
    const labels = opts.map((o) => o.label?.trim())
    if (labels.some((l) => !l)) err(id, 'proposition vide')
    if (new Set(labels).size !== labels.length) err(id, 'propositions en double')
    if (q.type === 'single' && !(opts.length >= 2 && opts.length <= 6 && nCorrect === 1)) err(id, 'choix unique : 2 à 6 propositions et exactement 1 bonne réponse')
    if (q.type === 'multiple' && !(opts.length >= 3 && opts.length <= 8 && nCorrect >= 2 && nCorrect < opts.length)) err(id, 'choix multiples : 3 à 8 propositions, au moins 2 bonnes et au moins 1 mauvaise')
  }
  if (q.reference && /\b(d['’]après|selon)\b.*\b(pape|évêque)\b/i.test(q.reference)) warnings.push(`${id} : référence vague, à préciser`)
  if (!q.reference && !q.validation_note) warnings.push(`${id} : ni référence ni note de validation`)
}

const count = (key) => (data.questions ?? []).reduce((m, q) => ((m[q[key]] = (m[q[key]] ?? 0) + 1), m), {})
console.log(`Questions : ${data.questions.length} | catégories : ${data.categories.length}`)
console.log('Par niveau   :', count('difficulty'))
console.log('Par type     :', count('type'))
console.log('Par catégorie:', count('category'))
for (const c of data.categories) {
  const n = data.questions.filter((q) => q.category === c.slug).length
  if (n < 8) warnings.push(`catégorie ${c.slug} : seulement ${n} questions`)
}
if (warnings.length) console.log(`\n⚠ ${warnings.length} avertissement(s) :\n  - ${warnings.join('\n  - ')}`)
if (errors.length) {
  console.error(`\n✘ ${errors.length} erreur(s) :\n  - ${errors.join('\n  - ')}`)
  process.exit(1)
}
console.log('\n✔ Contenu valide.')
