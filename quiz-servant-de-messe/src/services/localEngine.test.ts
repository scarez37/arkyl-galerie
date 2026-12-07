import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@/lib/config'
import { findLocalResult } from './engine'
import { createLocalSession } from './localEngine'
import { LOCAL_QUESTIONS } from '@/content/localBank'
import type { GameConfig } from '@/lib/types'

const settings = { ...DEFAULT_SETTINGS }
const config = (over: Partial<GameConfig> = {}): GameConfig => ({ categoryId: null, difficulty: 'debutant', questionCount: 4, timeLimit: 20, ...over })

let now = 0
beforeEach(() => {
  now = 1_000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
})
afterEach(() => vi.restoreAllMocks())

/** Trouve les bonnes propositions d'une question affichée grâce à la banque (test uniquement). */
function correctIds(qid: string): string[] {
  return LOCAL_QUESTIONS.find((q) => q.id === qid)!.options.filter((o) => o.correct).map((o) => o.id)
}

describe('moteur local (démonstration hors ligne)', () => {
  it('est toujours non officiel', () => {
    const s = createLocalSession(config(), settings)
    expect(s.official).toBe(false)
    expect(s.gameId.startsWith('local-')).toBe(true)
  })

  it('sert les questions sans jamais révéler la bonne réponse', () => {
    const s = createLocalSession(config(), settings)
    const q = s.current()!
    expect(JSON.stringify(q)).not.toMatch(/correct/i)
    expect(q.options.length).toBeGreaterThanOrEqual(2)
  })

  it('bonne réponse immédiate = 10 points + 5 de bonus', async () => {
    const s = createLocalSession(config(), settings)
    const q = s.current()!
    const r = await s.submit(correctIds(q.id))
    expect(r.isCorrect).toBe(true)
    expect(r.points).toBe(15)
    expect(r.bonus).toBe(5)
    expect(r.score).toBe(15)
  })

  it('bonne réponse à 5 s sur 20 s = bonus 4', async () => {
    const s = createLocalSession(config(), settings)
    const q = s.current()!
    now += 5_000
    const r = await s.submit(correctIds(q.id))
    expect(r.bonus).toBe(4)
    expect(r.points).toBe(14)
  })

  it('mauvaise réponse et absence de réponse = 0 point', async () => {
    const s = createLocalSession(config(), settings)
    const q = s.current()!
    const wrong = q.options.find((o) => !correctIds(q.id).includes(o.id))!
    const r = await s.submit([wrong.id])
    expect(r).toMatchObject({ isCorrect: false, points: 0, bonus: 0 })
    const q2 = (await s.next())!
    const r2 = await s.submit([])
    expect(r2).toMatchObject({ isCorrect: false, timedOut: true, points: 0 })
    expect(q2.position).toBe(1)
  })

  it('une réponse envoyée trop tard (au-delà de la tolérance) ne rapporte rien', async () => {
    const s = createLocalSession(config(), settings)
    const q = s.current()!
    now += 20_000 + 1_501
    const r = await s.submit(correctIds(q.id))
    expect(r.isCorrect).toBe(false)
    expect(r.timedOut).toBe(true)
    expect(r.timeMs).toBe(20_000)
  })

  it('refuse deux réponses à la même question', async () => {
    const s = createLocalSession(config(), settings)
    const q = s.current()!
    await s.submit(correctIds(q.id))
    await expect(s.submit(correctIds(q.id))).rejects.toThrow(/déjà reçu/)
  })

  it('a besoin de TOUTES les bonnes réponses d’une question à choix multiples', async () => {
    const multi = LOCAL_QUESTIONS.find((q) => q.type === 'multiple')!
    const s = createLocalSession(config({ categoryId: multi.categorySlug, difficulty: multi.difficulty, questionCount: 20 }), settings)
    let q = s.current()
    while (q && q.type !== 'multiple') {
      await s.submit([])
      q = await s.next()
    }
    expect(q).not.toBeNull()
    const ids = correctIds(q!.id)
    const partial = await s.submit(ids.slice(0, ids.length - 1))
    expect(partial.isCorrect).toBe(false)
  })

  it('ne peut être terminée qu’après la dernière question, puis garde un résultat NON officiel', async () => {
    const s = createLocalSession(config({ questionCount: 2 }), settings)
    await expect(s.finish()).rejects.toThrow(/pas terminée/)
    let q = s.current()
    let last = false
    while (q && !last) {
      const r = await s.submit(correctIds(q.id))
      last = r.isLast
      q = await s.next()
    }
    const summary = await s.finish()
    expect(summary).toMatchObject({ questionCount: 2, correctCount: 2, wrongCount: 0, percent: 100, official: false })
    expect(summary.maxScore).toBe(30)
    const stored = findLocalResult(s.gameId)!
    expect(stored.official).toBe(false)
    expect(stored.review).toHaveLength(2)
    expect(stored.review[0].isDemo).toBe(true)
    expect(stored.review[0].validationStatus).toBe('a_valider')
    expect(stored.review[0].referenceVerified).toBe(false)
  })

  it('limite le nombre de questions à ce qui est disponible et au maximum autorisé', () => {
    const s = createLocalSession(config({ questionCount: 999 }), settings)
    expect(s.total).toBeLessThanOrEqual(settings.maxQuestionCount)
  })

  it('signale clairement l’absence de question pour un filtre vide', () => {
    expect(() => createLocalSession(config({ categoryId: 'categorie-inconnue' }), settings)).toThrow(/Aucune question/)
  })
})
