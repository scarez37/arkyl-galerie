import { requireSupabase, rpc } from '@/lib/supabase'
import type { Difficulty } from '@/lib/types'
import type { RealtimeChannel } from '@supabase/supabase-js'

export type MatchMode = 'duel' | 'team'
export type MatchStatus = 'lobby' | 'playing' | 'finished' | 'cancelled'

export interface MatchPlayer {
  pseudo: string
  isMe: boolean
  isHost: boolean
  teamId: string | null
  answered: number
  score: number
  finished: boolean
}

export interface MatchTeam {
  id: string
  name: string
  position: number
  players: number
  totalScore: number
  avgScore: number
  finished: number
}

export interface MatchState {
  id: string
  code: string
  mode: MatchMode
  title: string | null
  status: MatchStatus
  isHost: boolean
  categoryId: string | null
  difficulty: Difficulty | null
  questionCount: number
  timeLimitSeconds: number
  startedAt: string | null
  finishedAt: string | null
  myGameId: string | null
  myTeamId: string | null
  teams: MatchTeam[]
  players: MatchPlayer[]
}

interface RawMatch {
  id: string
  code: string
  mode: MatchMode
  title: string | null
  status: MatchStatus
  is_host: boolean
  category_id: string | null
  difficulty: Difficulty | null
  question_count: number
  time_limit_seconds: number
  started_at: string | null
  finished_at: string | null
  my_game_id: string | null
  my_team_id: string | null
  teams: {
    id: string
    name: string
    position: number
    players: number
    total_score: number
    avg_score: number
    finished: number
  }[]
  players: {
    pseudo: string
    is_me: boolean
    is_host: boolean
    team_id: string | null
    answered: number
    score: number
    finished: boolean
  }[]
}

const mapMatch = (r: RawMatch): MatchState => ({
  id: r.id,
  code: r.code,
  mode: r.mode,
  title: r.title,
  status: r.status,
  isHost: r.is_host,
  categoryId: r.category_id,
  difficulty: r.difficulty,
  questionCount: r.question_count,
  timeLimitSeconds: r.time_limit_seconds,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
  myGameId: r.my_game_id,
  myTeamId: r.my_team_id,
  teams: r.teams.map((t) => ({
    id: t.id,
    name: t.name,
    position: t.position,
    players: Number(t.players),
    totalScore: Number(t.total_score),
    avgScore: Number(t.avg_score),
    finished: Number(t.finished),
  })),
  players: r.players.map((p) => ({
    pseudo: p.pseudo,
    isMe: p.is_me,
    isHost: p.is_host,
    teamId: p.team_id,
    answered: Number(p.answered),
    score: Number(p.score),
    finished: p.finished,
  })),
})

export interface CreateMatchArgs {
  mode: MatchMode
  categoryId: string | null
  difficulty: Difficulty | null
  questionCount: number
  timeLimit: number
  title: string | null
  teamNames: string[] | null
}

export async function createMatch(a: CreateMatchArgs): Promise<{ matchId: string; code: string }> {
  const r = await rpc<{ match_id: string; code: string }>('create_match', {
    p_mode: a.mode,
    p_category_id: a.categoryId,
    p_difficulty: a.difficulty,
    p_question_count: a.questionCount,
    p_time_limit: a.timeLimit,
    p_title: a.title,
    p_team_names: a.teamNames,
  })
  return { matchId: r.match_id, code: r.code }
}

export async function joinMatch(code: string, teamId: string | null = null): Promise<string> {
  const r = await rpc<{ match_id: string }>('join_match', { p_code: code.trim().toUpperCase(), p_team_id: teamId })
  return r.match_id
}

export const chooseTeam = (matchId: string, teamId: string) => rpc<null>('choose_team', { p_match_id: matchId, p_team_id: teamId })
export const leaveMatch = (matchId: string) => rpc<null>('leave_match', { p_match_id: matchId })
export const startMatch = (matchId: string) => rpc<unknown>('start_match', { p_match_id: matchId })
export const fetchMatch = async (matchId: string) => mapMatch(await rpc<RawMatch>('get_match', { p_match_id: matchId }))

export interface MyMatch {
  matchId: string
  code: string
  mode: MatchMode
  title: string | null
  status: MatchStatus
  createdAt: string
}

export async function fetchMyMatches(): Promise<MyMatch[]> {
  const rows = await rpc<{ match_id: string; code: string; mode: MatchMode; title: string | null; status: MatchStatus; created_at: string }[]>(
    'list_my_matches',
  )
  return rows.map((r) => ({ matchId: r.match_id, code: r.code, mode: r.mode, title: r.title, status: r.status, createdAt: r.created_at }))
}

/**
 * Suivi en direct d'un salon : Supabase Realtime (changements des tables matches / match_players) pour
 * une mise à jour immédiate, ET une interrogation régulière de secours (toutes les 4 s) qui garantit que
 * l'écran reste à jour même si le temps réel n'est pas activé sur le projet.
 */
export function watchMatch(matchId: string, onChange: () => void): () => void {
  const sb = requireSupabase()
  let channel: RealtimeChannel | null = null
  try {
    channel = sb
      .channel(`match-${matchId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_players', filter: `match_id=eq.${matchId}` }, onChange)
      .subscribe()
  } catch {
    channel = null
  }
  const timer = window.setInterval(onChange, 4000)
  return () => {
    window.clearInterval(timer)
    if (channel) void sb.removeChannel(channel)
  }
}
