import { LOCAL_QUESTIONS, categoryNameBySlug, type LocalQuestion } from '@/content/localBank'
import { UserFacingError } from '@/lib/errors'
import { isExactAnswer, pointsFor } from '@/lib/scoring'
import { shuffle } from '@/lib/shuffle'
import type { AnswerResult, AppSettings, GameConfig, GameSummary, PlayQuestion, ReviewItem } from '@/lib/types'
import { storeLocalResult, type GameSession } from './engine'

/** Latence réseau tolérée côté serveur ; reprise ici pour que les deux modes se comportent pareil. */
const GRACE_MS = 1500

interface Played {
  q: LocalQuestion
  optionOrder: string[]
  selected: string[]
  isCorrect: boolean
  points: number
  bonus: number
  timeMs: number
}

/**
 * Moteur de démonstration hors ligne. Il applique les mêmes règles que le serveur, mais tout se passe
 * dans le navigateur : le score n'est donc JAMAIS enregistré ni officiel (voir `official = false`).
 */
export function createLocalSession(config: GameConfig, settings: AppSettings): GameSession {
  const pool = LOCAL_QUESTIONS.filter(
    (q) =>
      (!config.categoryId || q.categorySlug === config.categoryId) &&
      (!config.difficulty || q.difficulty === config.difficulty),
  )
  if (pool.length === 0) throw new UserFacingError('Aucune question disponible pour ce choix. Essayez une autre catégorie ou un autre niveau.')

  const count = Math.min(Math.max(1, config.questionCount), settings.maxQuestionCount, pool.length)
  const picked = shuffle(pool).slice(0, count)
  const limitMs = config.timeLimit * 1000
  const gameId = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

  let position = 0
  let score = 0
  let servedAt = 0
  let answered = false
  let currentView: PlayQuestion | null = null
  let currentOrder: string[] = []
  const played: Played[] = []

  const serve = (): PlayQuestion | null => {
    if (position >= picked.length) {
      currentView = null
      return null
    }
    const q = picked[position]
    const opts = q.type === 'true_false' ? q.options : shuffle(q.options)
    currentOrder = opts.map((o) => o.id)
    servedAt = performance.now()
    answered = false
    currentView = {
      position,
      total: picked.length,
      id: q.id,
      type: q.type,
      statement: q.statement,
      difficulty: q.difficulty,
      categoryName: categoryNameBySlug(q.categorySlug),
      options: opts.map((o) => ({ id: o.id, label: o.label })),
      timeLimitSeconds: config.timeLimit,
      remainingMs: limitMs,
      score,
    }
    return currentView
  }

  serve()

  const buildSummary = (): GameSummary => {
    const correct = played.filter((p) => p.isCorrect).length
    return {
      gameId,
      score,
      correctCount: correct,
      wrongCount: played.length - correct,
      questionCount: picked.length,
      percent: Math.round((correct * 1000) / picked.length) / 10,
      totalTimeMs: played.reduce((a, p) => a + p.timeMs, 0),
      maxScore: picked.length * (settings.pointsCorrect + settings.speedBonusMax),
      official: false,
    }
  }

  const buildReview = (): ReviewItem[] =>
    played.map((p, i) => ({
      position: i,
      type: p.q.type,
      difficulty: p.q.difficulty,
      statement: p.q.statement,
      explanation: p.q.explanation,
      reference: p.q.reference,
      referenceVerified: false,
      localAdaptation: p.q.localAdaptation,
      validationStatus: 'a_valider',
      isDemo: true,
      isCorrect: p.isCorrect,
      points: p.points,
      bonus: p.bonus,
      timeMs: p.timeMs,
      options: p.optionOrder.map((id) => {
        const o = p.q.options.find((x) => x.id === id)!
        return { id, label: o.label, isCorrect: o.correct, selected: p.selected.includes(id) }
      }),
    }))

  return {
    gameId,
    official: false,
    total: picked.length,
    timeLimitSeconds: config.timeLimit,
    current: () => currentView,

    async submit(optionIds) {
      if (!currentView || answered) throw new UserFacingError('Cette question a déjà reçu une réponse.')
      const q = picked[position]
      const valid = new Set(currentOrder)
      const selected = [...new Set(optionIds)].filter((id) => valid.has(id))
      if (q.type !== 'multiple' && selected.length > 1) throw new UserFacingError('Une seule réponse est possible pour cette question.')

      const elapsed = Math.max(0, performance.now() - servedAt)
      const late = elapsed > limitMs + GRACE_MS
      const timeMs = Math.min(Math.round(elapsed), limitMs)
      const correctIds = q.options.filter((o) => o.correct).map((o) => o.id)
      const ok = !late && isExactAnswer(selected, correctIds)
      const { points, bonus } = pointsFor(ok, settings.pointsCorrect, settings.speedBonusMax, timeMs, limitMs)

      answered = true
      position += 1
      score += points
      played.push({ q, optionOrder: currentOrder, selected: late ? [] : selected, isCorrect: ok, points, bonus, timeMs })

      const result: AnswerResult = {
        isCorrect: ok,
        timedOut: late || selected.length === 0,
        points,
        bonus,
        timeMs,
        correctOptionIds: correctIds,
        explanation: q.explanation,
        reference: q.reference,
        referenceVerified: false,
        localAdaptation: q.localAdaptation,
        validationStatus: 'a_valider',
        isDemo: true,
        score,
        isLast: position >= picked.length,
      }
      return result
    },

    async next() {
      return serve()
    },

    async finish() {
      if (position < picked.length) throw new UserFacingError('La partie n’est pas terminée : répondez d’abord à toutes les questions.')
      const summary = buildSummary()
      storeLocalResult(gameId, {
        summary,
        review: buildReview(),
        difficulty: config.difficulty,
        categoryId: config.categoryId,
        categoryName: config.categoryId ? categoryNameBySlug(config.categoryId) : null,
        official: false,
      })
      return summary
    },

    async abandon() {
      /* rien à enregistrer : une partie hors ligne n'existe que dans cet onglet */
    },
  }
}
