import { isSupabaseConfigured } from '@/lib/config'
import type { AppSettings, GameConfig } from '@/lib/types'
import { findLocalResult, findSession, isLocalGameId, registerSession, type GameResultData, type GameSession } from './engine'
import { fetchRemoteResult, resumeRemoteGame, startRemoteGame } from './remoteEngine'
import { UserFacingError } from '@/lib/errors'

/** Démarre une partie solo : officielle si Supabase est configuré (et le joueur connecté), sinon démonstration locale. */
export async function startSoloGame(config: GameConfig, settings: AppSettings, online: boolean): Promise<GameSession> {
  const session = online
    ? await startRemoteGame({
        categoryId: config.categoryId,
        difficulty: config.difficulty,
        questionCount: config.questionCount,
        timeLimit: config.timeLimit,
        competitionId: config.competitionId,
      })
    : (await import('./localEngine')).createLocalSession(config, settings)
  registerSession(session)
  return session
}

/** Retrouve une partie ouverte dans l'onglet, ou la reprend depuis le serveur. */
export async function openGame(gameId: string): Promise<{ session: GameSession | null; finished: boolean }> {
  const known = findSession(gameId)
  if (known) return { session: known, finished: false }
  if (isLocalGameId(gameId) || !isSupabaseConfigured) {
    throw new UserFacingError('Cette partie de démonstration n’existe plus (elle n’est pas conservée après un rechargement). Lancez-en une nouvelle.')
  }
  const { session, status } = await resumeRemoteGame(gameId)
  if (status !== 'in_progress') return { session: null, finished: true }
  registerSession(session)
  return { session, finished: false }
}

export async function loadResult(gameId: string): Promise<GameResultData> {
  if (isLocalGameId(gameId)) {
    const r = findLocalResult(gameId)
    if (!r) throw new UserFacingError('Ce résultat de démonstration n’existe plus (il n’est pas conservé après un rechargement).')
    return r
  }
  return fetchRemoteResult(gameId)
}
