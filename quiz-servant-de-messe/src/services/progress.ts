import { isSupabaseConfigured } from '@/lib/config'
import { rpc } from '@/lib/supabase'

export interface Objective {
  code: string
  scope: 'day' | 'week'
  name: string
  progress: number
  target: number
  done: boolean
}

export interface MyProgress {
  xp: number
  gamesPlayed: number
  /** Jours consécutifs avec au moins une partie terminée (UTC) */
  streak: number
  bestStreak: number
  playedToday: boolean
  weekPoints: number
  objectives: Objective[]
}

interface RawProgress {
  xp: number
  games_played: number
  streak: number
  best_streak: number
  played_today: boolean
  week_points: number
  objectives: Objective[]
}

/** XP, série et objectifs : toujours calculés par le serveur. */
export async function fetchProgress(): Promise<MyProgress> {
  const r = await rpc<RawProgress>('get_my_progress')
  return {
    xp: Number(r.xp),
    gamesPlayed: Number(r.games_played),
    streak: Number(r.streak),
    bestStreak: Number(r.best_streak),
    playedToday: !!r.played_today,
    weekPoints: Number(r.week_points),
    objectives: r.objectives.map((o) => ({ ...o, progress: Number(o.progress), target: Number(o.target) })),
  }
}

export interface PublicStats {
  players: number
  games: number
}

/** Chiffres anonymes de la communauté (aucune donnée personnelle). */
export async function fetchPublicStats(): Promise<PublicStats | null> {
  if (!isSupabaseConfigured) return null
  const r = await rpc<{ players: number; games: number }>('get_public_stats')
  return { players: Number(r.players), games: Number(r.games) }
}
