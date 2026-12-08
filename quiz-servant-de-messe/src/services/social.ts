import { requireSupabase, rpc } from '@/lib/supabase'
import type { Difficulty, GameMode, LeaderboardRow, ParishRow, Profile } from '@/lib/types'

export type Period = 'all' | 'week' | 'month'

/* ── Classements ── */
interface RawLeaderRow {
  rank: number
  pseudo: string
  parish: string | null
  total_points: number
  games_played: number
  avg_percent: number
  best_score: number
  is_me: boolean
}

export async function fetchLeaderboard(period: Period, categoryId: string | null, limit = 20): Promise<LeaderboardRow[]> {
  const rows = await rpc<RawLeaderRow[]>('get_leaderboard', { p_period: period, p_category_id: categoryId, p_limit: limit })
  return rows.map((r) => ({
    rank: Number(r.rank),
    pseudo: r.pseudo,
    parish: r.parish,
    totalPoints: Number(r.total_points),
    gamesPlayed: Number(r.games_played),
    avgPercent: Number(r.avg_percent),
    bestScore: Number(r.best_score),
    isMe: r.is_me,
  }))
}

export async function fetchParishLeaderboard(period: Period): Promise<ParishRow[]> {
  const rows = await rpc<
    { rank: number; parish: string; players: number; avg_points: number; total_points: number; avg_percent: number }[]
  >('get_parish_leaderboard', { p_period: period, p_limit: 20 })
  return rows.map((r) => ({
    rank: Number(r.rank),
    parish: r.parish,
    players: Number(r.players),
    avgPoints: Number(r.avg_points),
    totalPoints: Number(r.total_points),
    avgPercent: Number(r.avg_percent),
  }))
}

export async function fetchMyRank(period: Period, categoryId: string | null) {
  const r = await rpc<{ rank: number | null; total_players: number; total_points: number }>('get_my_rank', {
    p_period: period,
    p_category_id: categoryId,
  })
  return { rank: r.rank === null ? null : Number(r.rank), totalPlayers: Number(r.total_players), totalPoints: Number(r.total_points) }
}

/* ── Historique, statistiques, récompenses ── */
export interface HistoryItem {
  gameId: string
  mode: GameMode
  categoryName: string | null
  difficulty: Difficulty | null
  score: number
  correctCount: number
  wrongCount: number
  questionCount: number
  totalTimeMs: number
  finishedAt: string
}

export async function fetchHistory(limit = 20, offset = 0): Promise<HistoryItem[]> {
  const rows = await rpc<
    {
      game_id: string
      mode: GameMode
      category_name: string | null
      difficulty: Difficulty | null
      score: number
      correct_count: number
      wrong_count: number
      question_count: number
      total_time_ms: number
      finished_at: string
    }[]
  >('get_my_history', { p_limit: limit, p_offset: offset })
  return rows.map((r) => ({
    gameId: r.game_id,
    mode: r.mode,
    categoryName: r.category_name,
    difficulty: r.difficulty,
    score: r.score,
    correctCount: r.correct_count,
    wrongCount: r.wrong_count,
    questionCount: r.question_count,
    totalTimeMs: Number(r.total_time_ms),
    finishedAt: r.finished_at,
  }))
}

export interface MyStats {
  gamesPlayed: number
  totalPoints: number
  totalCorrect: number
  totalWrong: number
  avgPercent: number
  bestScore: number
  totalTimeMs: number
  byCategory: { categoryId: string; name: string; games: number; avgPercent: number }[]
}

export async function fetchStats(): Promise<MyStats> {
  const r = await rpc<{
    games_played: number
    total_points: number
    total_correct: number
    total_wrong: number
    avg_percent: number
    best_score: number
    total_time_ms: number
    by_category: { category_id: string; name: string; games: number; avg_percent: number }[]
  }>('get_my_stats')
  return {
    gamesPlayed: Number(r.games_played),
    totalPoints: Number(r.total_points),
    totalCorrect: Number(r.total_correct),
    totalWrong: Number(r.total_wrong),
    avgPercent: Number(r.avg_percent),
    bestScore: Number(r.best_score),
    totalTimeMs: Number(r.total_time_ms),
    byCategory: r.by_category.map((c) => ({ categoryId: c.category_id, name: c.name, games: Number(c.games), avgPercent: Number(c.avg_percent) })),
  }
}

export interface Badge {
  code: string
  name: string
  criteria: string
  earned: boolean
  progress: number
  target: number
}

export async function fetchBadges(): Promise<Badge[]> {
  return rpc<Badge[]>('get_my_badges')
}

/* ── Profil ── */
interface RawProfile {
  id: string
  pseudo: string
  first_name: string | null
  parish: string | null
  city: string | null
  show_parish_public: boolean
  role: 'player' | 'admin' | 'super_admin'
  status?: 'active' | 'suspended'
  suspended_reason?: string | null
  pseudo_locked?: boolean
  created_at: string
}

export const mapProfile = (r: RawProfile): Profile => ({
  id: r.id,
  pseudo: r.pseudo,
  firstName: r.first_name,
  parish: r.parish,
  city: r.city,
  showParishPublic: r.show_parish_public,
  role: r.role,
  status: r.status ?? 'active',
  suspendedReason: r.suspended_reason ?? null,
  pseudoLocked: r.pseudo_locked ?? false,
  createdAt: r.created_at,
})

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await requireSupabase()
    .from('profiles')
    .select('id,pseudo,first_name,parish,city,show_parish_public,role,status,suspended_reason,pseudo_locked,created_at')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  return data ? mapProfile(data as RawProfile) : null
}

export interface ProfilePatch {
  pseudo: string
  firstName: string | null
  parish: string | null
  city: string | null
  showParishPublic: boolean
}

export async function updateProfile(userId: string, p: ProfilePatch): Promise<Profile> {
  const { data, error } = await requireSupabase()
    .from('profiles')
    .update({
      pseudo: p.pseudo,
      first_name: p.firstName,
      parish: p.parish,
      city: p.city,
      show_parish_public: p.showParishPublic && !!p.parish,
    })
    .eq('id', userId)
    .select('id,pseudo,first_name,parish,city,show_parish_public,role,status,suspended_reason,pseudo_locked,created_at')
    .single()
  if (error) throw error
  return mapProfile(data as RawProfile)
}

export const isPseudoAvailable = (pseudo: string) => rpc<boolean>('is_pseudo_available', { p_pseudo: pseudo })
export const deleteMyAccount = () => rpc<null>('delete_my_account')

/* ── Compétitions (championnat) ── */
export interface Competition {
  id: string
  title: string
  description: string
  categoryId: string | null
  categoryName: string | null
  difficulty: Difficulty | null
  questionCount: number
  timeLimitSeconds: number
  startsAt: string
  endsAt: string
  maxAttempts: number
  state: 'upcoming' | 'live' | 'ended'
  participants: number
  myAttempts: number
}

export async function fetchCompetitions(): Promise<Competition[]> {
  const rows = await rpc<
    {
      id: string
      title: string
      description: string
      category_id: string | null
      category_name: string | null
      difficulty: Difficulty | null
      question_count: number
      time_limit_seconds: number
      starts_at: string
      ends_at: string
      max_attempts: number
      state: 'upcoming' | 'live' | 'ended'
      participants: number
      my_attempts: number
    }[]
  >('list_competitions')
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    categoryId: r.category_id,
    categoryName: r.category_name,
    difficulty: r.difficulty,
    questionCount: r.question_count,
    timeLimitSeconds: r.time_limit_seconds,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    maxAttempts: r.max_attempts,
    state: r.state,
    participants: Number(r.participants),
    myAttempts: Number(r.my_attempts),
  }))
}

export interface CompetitionRankRow {
  rank: number
  pseudo: string
  parish: string | null
  bestScore: number
  bestTimeMs: number
  attempts: number
  isMe: boolean
}

export async function fetchCompetitionRanking(id: string): Promise<CompetitionRankRow[]> {
  const rows = await rpc<
    { rank: number; pseudo: string; parish: string | null; best_score: number; best_time_ms: number; attempts: number; is_me: boolean }[]
  >('get_competition_ranking', { p_competition_id: id, p_limit: 50 })
  return rows.map((r) => ({
    rank: Number(r.rank),
    pseudo: r.pseudo,
    parish: r.parish,
    bestScore: r.best_score,
    bestTimeMs: Number(r.best_time_ms),
    attempts: Number(r.attempts),
    isMe: r.is_me,
  }))
}

export async function fetchCompetitionParishRanking(id: string) {
  const rows = await rpc<{ rank: number; parish: string; players: number; avg_best_score: number }[]>(
    'get_competition_parish_ranking',
    { p_competition_id: id },
  )
  return rows.map((r) => ({ rank: Number(r.rank), parish: r.parish, players: Number(r.players), avgBestScore: Number(r.avg_best_score) }))
}
