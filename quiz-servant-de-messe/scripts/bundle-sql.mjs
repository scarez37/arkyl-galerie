// Assemble toutes les migrations (+ le contenu de démonstration) dans UN seul fichier,
// à coller dans le « SQL Editor » de Supabase : supabase/setup-complete.sql
// Usage : npm run db:bundle
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase')
const parts = readdirSync(join(root, 'migrations')).filter((f) => f.endsWith('.sql')).sort()
const body = parts.map((f) => `-- ▶▶▶ ${f}\n${readFileSync(join(root, 'migrations', f), 'utf8')}`)
body.push(`-- ▶▶▶ seed.sql (contenu de démonstration)\n${readFileSync(join(root, 'seed.sql'), 'utf8')}`)
writeFileSync(join(root, 'setup-complete.sql'), `-- Fichier généré par « npm run db:bundle » : migrations 1 → ${parts.length} + contenu de démonstration.\n-- À exécuter UNE SEULE FOIS sur un projet Supabase vierge.\n\n${body.join('\n\n')}`, 'utf8')
console.log(`setup-complete.sql généré (${parts.length} migrations + seed).`)
