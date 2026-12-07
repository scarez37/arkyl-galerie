import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BADGES } from './badges'

describe('récompenses', () => {
  // Les critères affichés à l'écran doivent être exactement ceux calculés par le serveur
  const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20260101000300_social_functions.sql'), 'utf8')
  const body = sql.slice(sql.indexOf('create or replace function public.get_my_badges'))

  it('affiche les mêmes critères que la fonction SQL get_my_badges()', () => {
    for (const b of BADGES) {
      const sqlText = b.criteria.replace(/'/g, "''")
      expect(body, `critère SQL introuvable pour ${b.code}`).toContain(sqlText)
      expect(body).toContain(`'${b.name}'`)
      expect(body).toContain(`'${b.code}'`)
    }
  })
  it('contient les cinq récompenses demandées', () => {
    expect(BADGES.map((b) => b.name)).toEqual(['Débutant', 'Servant appliqué', 'Expert liturgique', 'Maître de la liturgie', 'Champion du quiz'])
  })
  it('utilise les nouveaux noms de niveaux dans les critères', () => {
    expect(BADGES.find((b) => b.code === 'expert_liturgique')!.criteria).toContain('Tarcisius ou Saint Augustin')
  })
})
