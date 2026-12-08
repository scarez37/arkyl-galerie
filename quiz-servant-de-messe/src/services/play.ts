import { isSupabaseConfigured } from '@/lib/config'
import type { AppSettings, GameConfig } from '@/lib/types'
import { findLocalResult, findSession, isLocalGameId, registerSession, type GameResultData, type GameSession } from './engine'
import { fetchRemoteResult, resumeRemoteGame, startRemoteGame } from './remoteEngine'
import { UserFacingError } from '@/lib/errors'

/** Partie de démonstration locale : uniquement si la banque embarquée fait partie du site (jamais avec Supabase configuré). */
async function startLocalGame(config: GameConfig, settings: AppSettings): Promise<GameSession> {
  // __LOCAL_BANK__ est remplacé par vrai/faux à la construction : si faux, tout ce bloc (et la banque de questions) disparaît du site
  if (__LOCAL_BANK__) return (await import('./localEngine')).createLocalSession(config, settings)
  throw new UserFacingError('Le mode démonstration n’est pas disponible sur ce site : les parties se jouent sur le serveur.')
}

/**
 * Démarre une partie solo : sur le serveur (« online », joueur connecté OU invité) ou, sans Supabase,
 * en démonstration locale non officielle.
 */
export async function startSoloGame(config: GameConfig, settings: AppSettings, online: boolean): Promise<GameSession> {
  const session = online
    ? await startRemoteGame({
        categoryId: config.categoryId,
        difficulty: config.difficulty,
        questionCount: config.questionCount,
        timeLimit: config.timeLimit,
        competitionId: config.competitionId,
      })
    : await startLocalGame(config, settings)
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
