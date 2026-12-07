import { rpc } from '@/lib/supabase'
import type { AnswerResult, Difficulty, GameSummary, PlayQuestion, QuestionType, ReviewItem } from '@/lib/types'
import type { GameResultData, GameSession } from './engine'

/* ── Formats bruts renvoyés par les fonctions SQL (voir supabase/migrations) ── */
interface RawQuestion {
  position: number
  total: number
  id: string
  type: QuestionType
  statement: string
  difficulty: Difficulty
  category_name: string | null
  options: { id: string; label: string }[]
  time_limit_seconds: number
  remaining_ms: number
  score: number
}
interface RawAnswer {
  is_correct: boolean
  timed_out: boolean
  points: number
  bonus: number
  time_ms: number
  correct_option_ids: string[]
  explanation: string
  reference: string | null
  reference_verified: boolean
  local_adaptation: boolean
  validation_status: 'a_valider' | 'valide'
  is_demo: boolean
  score: number
  is_last: boolean
}
interface RawSummary {
  game_id: string
  score: number
  correct_count: number
  wrong_count: number
  question_count: number
  percent: number
  total_time_ms: number
  max_score: number
  match_id: string | null
  competition_id: string | null
}
interface RawState {
  game_id: string
  status: 'in_progress' | 'completed' | 'abandoned'
  total: number
  time_limit_seconds: number
  question: RawQuestion | null
}
interface RawReviewItem {
  position: number
  type: QuestionType
  difficulty: Difficulty
  statement: string
  explanation: string
  reference: string | null
  reference_verified: boolean
  local_adaptation: boolean
  validation_status: 'a_valider' | 'valide'
  is_demo: boolean
  is_correct: boolean
  points: number
  bonus: number
  time_ms: number | null
  options: { id: string; label: string; is_correct: boolean; selected: boolean }[]
}
interface RawReview {
  game: {
    id: string
    score: number
    correct_count: number
    wrong_count: number
    question_count: number
    percent: number
    total_time_ms: number
    difficulty: Difficulty | null
    category_id: string | null
    max_score: number
    match_id: string | null
    competition_id: string | null
  }
  questions: RawReviewItem[]
}

export const mapQuestion = (r: RawQuestion): PlayQuestion => ({
  position: r.position,
  total: r.total,
  id: r.id,
  type: r.type,
  statement: r.statement,
  difficulty: r.difficulty,
  categoryName: r.category_name,
  options: r.options,
  timeLimitSeconds: r.time_limit_seconds,
  remainingMs: r.remaining_ms,
  score: r.score ?? 0,
})

const mapAnswer = (r: RawAnswer): AnswerResult => ({
  isCorrect: r.is_correct,
  timedOut: r.timed_out,
  points: r.points,
  bonus: r.bonus,
  timeMs: r.time_ms,
  correctOptionIds: r.correct_option_ids,
  explanation: r.explanation,
  reference: r.reference,
  referenceVerified: r.reference_verified,
  localAdaptation: r.local_adaptation,
  validationStatus: r.validation_status,
  isDemo: r.is_demo,
  score: r.score,
  isLast: r.is_last,
})

const mapSummary = (r: RawSummary): GameSummary => ({
  gameId: r.game_id,
  score: r.score,
  correctCount: r.correct_count,
  wrongCount: r.wrong_count,
  questionCount: r.question_count,
  percent: Number(r.percent ?? 0),
  totalTimeMs: Number(r.total_time_ms ?? 0),
  maxScore: r.max_score,
  official: true,
  matchId: r.match_id,
  competitionId: r.competition_id,
})

const mapReviewItem = (r: RawReviewItem): ReviewItem => ({
  position: r.position,
  type: r.type,
  difficulty: r.difficulty,
  statement: r.statement,
  explanation: r.explanation,
  reference: r.reference,
  referenceVerified: r.reference_verified,
  localAdaptation: r.local_adaptation,
  validationStatus: r.validation_status,
  isDemo: r.is_demo,
  isCorrect: r.is_correct,
  points: r.points,
  bonus: r.bonus,
  timeMs: r.time_ms,
  options: r.options.map((o) => ({ id: o.id, label: o.label, isCorrect: o.is_correct, selected: o.selected })),
})

function sessionFrom(gameId: string, total: number, timeLimitSeconds: number, first: RawQuestion | null): GameSession {
  let currentQ: PlayQuestion | null = first ? mapQuestion(first) : null
  return {
    gameId,
    official: true,
    total,
    timeLimitSeconds,
    current: () => currentQ,
    async submit(optionIds) {
      const r = await rpc<RawAnswer>('submit_answer', { p_game_id: gameId, p_option_ids: optionIds })
      return mapAnswer(r)
    },
    async next() {
      const st = await rpc<RawState>('get_game_state', { p_game_id: gameId })
      currentQ = st.question ? mapQuestion(st.question) : null
      return currentQ
    },
    async finish() {
      return mapSummary(await rpc<RawSummary>('finish_game', { p_game_id: gameId }))
    },
    async abandon() {
      await rpc<null>('abandon_game', { p_game_id: gameId })
    },
  }
}

/** Démarre une partie solo officielle (ou une tentative de championnat). */
export async function startRemoteGame(args: {
  categoryId: string | null
  difficulty: Difficulty | null
  questionCount: number
  timeLimit: number
  competitionId?: string | null
}): Promise<GameSession> {
  const r = await rpc<{ game_id: string; total: number; time_limit_seconds: number; question: RawQuestion | null }>('start_game', {
    p_category_id: args.categoryId,
    p_difficulty: args.difficulty,
    p_question_count: args.questionCount,
    p_time_limit: args.timeLimit,
    p_competition_id: args.competitionId ?? null,
  })
  return sessionFrom(r.game_id, r.total, r.time_limit_seconds, r.question)
}

/** Reprend une partie (rechargement de la page, partie de duel/équipe lancée depuis le salon). */
export async function resumeRemoteGame(gameId: string): Promise<{ session: GameSession; status: RawState['status'] }> {
  const st = await rpc<RawState>('get_game_state', { p_game_id: gameId })
  return { session: sessionFrom(st.game_id, st.total, st.time_limit_seconds, st.question), status: st.status }
}

/** Résultat et correction d'une partie terminée, tels qu'enregistrés par le serveur. */
export async function fetchRemoteResult(gameId: string): Promise<GameResultData> {
  const r = await rpc<RawReview>('get_game_review', { p_game_id: gameId })
  const g = r.game
  return {
    official: true,
    difficulty: g.difficulty,
    categoryId: g.category_id,
    categoryName: null,
    summary: {
      gameId: g.id,
      score: g.score,
      correctCount: g.correct_count,
      wrongCount: g.wrong_count,
      questionCount: g.question_count,
      percent: Number(g.percent ?? 0),
      totalTimeMs: Number(g.total_time_ms ?? 0),
      maxScore: g.max_score,
      official: true,
      matchId: g.match_id,
      competitionId: g.competition_id,
    },
    review: r.questions.map(mapReviewItem),
  }
}
