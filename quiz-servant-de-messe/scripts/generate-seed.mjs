// Génère supabase/seed.sql à partir de src/content/questions.json.
// Le seed est IDEMPOTENT : on peut le rejouer sans créer de doublon ni écraser les
// modifications faites ensuite dans l'espace Admin (clé = slug de catégorie / external_id de question).
// Toutes les questions sont insérées comme « démonstration » et « à valider ».
// Usage : npm run content:seed
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const data = JSON.parse(readFileSync(join(root, 'src', 'content', 'questions.json'), 'utf8'))

const esc = (s) => `'${String(s).replace(/'/g, "''")}'`
const nul = (s) => (s == null || s === '' ? 'null' : esc(s))
const BASE_NOTE = 'Contenu de démonstration : à valider par un responsable compétent avant usage officiel.'

const out = []
out.push(`-- =============================================================================
--  QUIZ SERVANT DE MESSE — contenu de DÉMONSTRATION (généré, ne pas éditer à la main)
-- =============================================================================
--  Source : src/content/questions.json  →  npm run content:seed
--  ${data.questions.length} questions, ${data.categories.length} catégories.
--
--  ⚠ Toutes ces questions sont marquées « démonstration » (is_demo) et « à valider »
--    (validation_status = 'a_valider'). Aucune référence n'est présentée comme vérifiée
--    (reference_verified = false). La validation se fait dans l'espace Admin, par un
--    responsable compétent (curé, responsable diocésain de la liturgie).
--  Rejouable sans danger : n'écrase jamais ce qui a été modifié dans l'espace Admin.
-- =============================================================================

begin;
`)

out.push('-- Catégories')
for (const c of data.categories) {
  out.push(
    `insert into public.categories (slug, name, description, icon, sort_order) values (${esc(c.slug)}, ${esc(c.name)}, ${esc(c.description)}, ${esc(c.icon)}, ${c.sort_order}) on conflict (slug) do nothing;`,
  )
}
out.push('\n-- Questions et propositions (une instruction par question)')
for (const q of data.questions) {
  const options =
    q.type === 'true_false'
      ? [{ label: 'Vrai', correct: q.answer === true }, { label: 'Faux', correct: q.answer === false }]
      : q.options
  const note = [BASE_NOTE, q.validation_note].filter(Boolean).join(' ')
  const values = options.map((o, i) => `(${i}, ${esc(o.label)}, ${o.correct ? 'true' : 'false'})`).join(', ')
  out.push(`with q as (
  insert into public.questions (external_id, category_id, type, difficulty, statement, explanation, reference, reference_verified, validation_status, validation_note, local_adaptation, is_demo)
  values (${esc(q.id)}, (select id from public.categories where slug = ${esc(q.category)}), ${esc(q.type)}, ${esc(q.difficulty)}, ${esc(q.statement)}, ${esc(q.explanation)}, ${nul(q.reference)}, false, 'a_valider', ${esc(note)}, ${q.local_adaptation ? 'true' : 'false'}, true)
  on conflict (external_id) do nothing
  returning id
)
insert into public.answer_options (question_id, position, label, is_correct)
select q.id, v.position, v.label, v.is_correct from q, (values ${values}) as v(position, label, is_correct);`)
}
out.push(`
-- Actualité de lancement (véridique : la version de démonstration vient d'être mise en ligne)
insert into public.news_posts (title, body)
select 'Version de démonstration en ligne', 'Le Quiz Servant de messe est ouvert en version de démonstration. Les questions sont en cours de validation par des responsables compétents : certaines peuvent encore évoluer.'
where not exists (select 1 from public.news_posts where title = 'Version de démonstration en ligne');

commit;
`)
writeFileSync(join(root, 'supabase', 'seed.sql'), out.join('\n'), 'utf8')
console.log(`seed.sql généré : ${data.questions.length} questions, ${data.categories.length} catégories.`)
