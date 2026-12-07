import type { AnswerResult, Difficulty, GameSummary, PlayQuestion, ReviewItem } from '@/lib/types'

/**
 * Une partie en cours, quelle que soit son origine :
 *  - « serveur » : Supabase calcule le chronomètre, les points et enregistre le score (officiel) ;
 *  - « local »   : mode démonstration hors ligne, calculé dans le navigateur (NON officiel).
 */
export interface GameSession {
  readonly gameId: string
  /** Vrai seulement si le score est calculé et enregistré par le serveur. */
  readonly official: boolean
  readonly total: number
  readonly timeLimitSeconds: number
  /** Question à répondre maintenant (null une fois toutes les questions jouées). */
  current(): PlayQuestion | null
  submit(optionIds: string[]): Promise<AnswerResult>
  /** Passe à la question suivante (et démarre son chronomètre). */
  next(): Promise<PlayQuestion | null>
  finish(): Promise<GameSummary>
  abandon(): Promise<void>
}

export interface GameResultData {
  summary: GameSummary
  review: ReviewItem[]
  difficulty: Difficulty | null
  categoryId: string | null
  categoryName: string | null
  official: boolean
}

/** Registre en mémoire des parties ouvertes dans cet onglet (jamais écrit dans le stockage du navigateur). */
const sessions = new Map<string, GameSession>()
const localResults = new Map<string, GameResultData>()

export const registerSession = (s: GameSession) => void sessions.set(s.gameId, s)
export const findSession = (id: string) => sessions.get(id)
export const forgetSession = (id: string) => void sessions.delete(id)
export const storeLocalResult = (id: string, r: GameResultData) => void localResults.set(id, r)
export const findLocalResult = (id: string) => localResults.get(id)
export const isLocalGameId = (id: string) => id.startsWith('local-')
