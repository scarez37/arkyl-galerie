import { requireSupabase, rpc } from '@/lib/supabase'
import type { AppSettings, Difficulty, GameMode, QuestionType } from '@/lib/types'
import { mapSettings } from './catalog'

/* ── Tableau de bord ── */
export interface DashboardStats {
  users: number
  gamesCompleted: number
  avgPercent: number
  questionsTotal: number
  questionsActive: number
  questionsValidated: number
  questionsToValidate: number
  questionsDemo: number
  questionsWithoutReference: number
  competitionsLive: number
  hardest: { id: string; statement: string; asked: number; successPercent: number }[]
}

export async function fetchDashboard(): Promise<DashboardStats> {
  const r = await rpc<Record<string, unknown> & { hardest_questions: { id: string; statement: string; asked: number; success_percent: number }[] }>(
    'admin_dashboard_stats',
  )
  const n = (k: string) => Number(r[k] ?? 0)
  return {
    users: n('users'),
    gamesCompleted: n('games_completed'),
    avgPercent: n('avg_percent'),
    questionsTotal: n('questions_total'),
    questionsActive: n('questions_active'),
    questionsValidated: n('questions_validated'),
    questionsToValidate: n('questions_to_validate'),
    questionsDemo: n('questions_demo'),
    questionsWithoutReference: n('questions_without_reference'),
    competitionsLive: n('competitions_live'),
    hardest: (r.hardest_questions ?? []).map((q) => ({
      id: q.id,
      statement: q.statement,
      asked: Number(q.asked),
      successPercent: Number(q.success_percent),
    })),
  }
}

/* ── Questions ── */
export interface AdminOption {
  id?: string
  label: string
  isCorrect: boolean
}

export interface AdminQuestion {
  id?: string
  externalId?: string | null
  categoryId: string
  type: QuestionType
  difficulty: Difficulty
  statement: string
  explanation: string
  reference: string
  referenceVerified: boolean
  validationStatus: 'a_valider' | 'valide'
  validationNote: string
  localAdaptation: boolean
  isDemo: boolean
  isActive: boolean
  options: AdminOption[]
}

interface RawAdminQuestion {
  id: string
  external_id: string | null
  category_id: string
  type: QuestionType
  difficulty: Difficulty
  statement: string
  explanation: string
  reference: string | null
  reference_verified: boolean
  validation_status: 'a_valider' | 'valide'
  validation_note: string | null
  local_adaptation: boolean
  is_demo: boolean
  is_active: boolean
  answer_options?: { id: string; position: number; label: string; is_correct: boolean }[]
}

const QUESTION_COLUMNS =
  'id,external_id,category_id,type,difficulty,statement,explanation,reference,reference_verified,validation_status,validation_note,local_adaptation,is_demo,is_active'

const mapAdminQuestion = (r: RawAdminQuestion): AdminQuestion => ({
  id: r.id,
  externalId: r.external_id,
  categoryId: r.category_id,
  type: r.type,
  difficulty: r.difficulty,
  statement: r.statement,
  explanation: r.explanation,
  reference: r.reference ?? '',
  referenceVerified: r.reference_verified,
  validationStatus: r.validation_status,
  validationNote: r.validation_note ?? '',
  localAdaptation: r.local_adaptation,
  isDemo: r.is_demo,
  isActive: r.is_active,
  options: [...(r.answer_options ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((o) => ({ id: o.id, label: o.label, isCorrect: o.is_correct })),
})

export async function listAdminQuestions(): Promise<AdminQuestion[]> {
  const { data, error } = await requireSupabase()
    .from('questions')
    .select(QUESTION_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) throw error
  return (data as RawAdminQuestion[]).map(mapAdminQuestion)
}

export async function getAdminQuestion(id: string): Promise<AdminQuestion> {
  const { data, error } = await requireSupabase()
    .from('questions')
    .select(`${QUESTION_COLUMNS},answer_options(id,position,label,is_correct)`)
    .eq('id', id)
    .single()
  if (error) throw error
  return mapAdminQuestion(data as RawAdminQuestion)
}

export async function saveAdminQuestion(q: AdminQuestion): Promise<string> {
  return rpc<string>('admin_upsert_question', {
    p: {
      id: q.id ?? null,
      category_id: q.categoryId,
      type: q.type,
      difficulty: q.difficulty,
      statement: q.statement,
      explanation: q.explanation,
      reference: q.reference,
      reference_verified: q.referenceVerified,
      validation_status: q.validationStatus,
      validation_note: q.validationNote,
      local_adaptation: q.localAdaptation,
      is_demo: q.isDemo,
      is_active: q.isActive,
      options: q.options.map((o) => ({ id: o.id ?? null, label: o.label, is_correct: o.isCorrect })),
    },
  })
}

export const deleteAdminQuestion = (id: string) => rpc<null>('admin_delete_question', { p_question_id: id })

export async function setQuestionActive(id: string, active: boolean): Promise<void> {
  const { error } = await requireSupabase().from('questions').update({ is_active: active }).eq('id', id)
  if (error) throw error
}

/* ── Catégories ── */
export interface AdminCategory {
  id?: string
  slug: string
  name: string
  description: string
  icon: string
  sortOrder: number
  isActive: boolean
}

export async function listAdminCategories(): Promise<AdminCategory[]> {
  const { data, error } = await requireSupabase().from('categories').select('*').order('sort_order')
  if (error) throw error
  return (data as Record<string, unknown>[]).map((c) => ({
    id: c.id as string,
    slug: c.slug as string,
    name: c.name as string,
    description: c.description as string,
    icon: c.icon as string,
    sortOrder: c.sort_order as number,
    isActive: c.is_active as boolean,
  }))
}

export async function saveAdminCategory(c: AdminCategory): Promise<void> {
  const row = { slug: c.slug, name: c.name, description: c.description, icon: c.icon, sort_order: c.sortOrder, is_active: c.isActive }
  const sb = requireSupabase()
  const { error } = c.id ? await sb.from('categories').update(row).eq('id', c.id) : await sb.from('categories').insert(row)
  if (error) throw error
}

export async function deleteAdminCategory(id: string): Promise<void> {
  const { error } = await requireSupabase().from('categories').delete().eq('id', id)
  if (error) throw error
}

/* ── Utilisateurs et résultats ── */
export interface AdminUser {
  id: string
  pseudo: string
  firstName: string | null
  parish: string | null
  city: string | null
  showParishPublic: boolean
  role: 'player' | 'admin' | 'super_admin'
  /** null pour un administrateur ordinaire : l'e-mail est réservé au SUPER_ADMIN */
  email: string | null
  createdAt: string
  lastSignInAt: string | null
  gamesPlayed: number
  totalPoints: number
  status: 'active' | 'suspended'
  suspendedReason: string | null
  pseudoLocked: boolean
}

export async function listAdminUsers(search: string): Promise<AdminUser[]> {
  const rows = await rpc<
    {
      id: string
      pseudo: string
      first_name: string | null
      parish: string | null
      city: string | null
      show_parish_public: boolean
      role: 'player' | 'admin' | 'super_admin'
      email: string | null
      created_at: string
      last_sign_in_at: string | null
      games_played: number
      total_points: number
      status: 'active' | 'suspended'
      suspended_reason: string | null
      pseudo_locked: boolean
    }[]
  >('admin_list_users', { p_search: search || null, p_limit: 100, p_offset: 0 })
  return rows.map((r) => ({
    id: r.id,
    pseudo: r.pseudo,
    firstName: r.first_name,
    parish: r.parish,
    city: r.city,
    showParishPublic: r.show_parish_public,
    role: r.role,
    email: r.email,
    createdAt: r.created_at,
    lastSignInAt: r.last_sign_in_at,
    gamesPlayed: Number(r.games_played),
    totalPoints: Number(r.total_points),
    status: r.status,
    suspendedReason: r.suspended_reason,
    pseudoLocked: r.pseudo_locked,
  }))
}

export const setUserRole = (userId: string, role: 'player' | 'admin') => rpc<null>('admin_set_role', { p_user_id: userId, p_role: role })

/** Suspend (motif obligatoire) ou réactive un compte. */
export const setPlayerStatus = (userId: string, status: 'active' | 'suspended', reason?: string) =>
  rpc<null>('admin_set_player_status', { p_user_id: userId, p_status: status, p_reason: reason ?? null })

/** Remet à zéro un pseudonyme inapproprié ; renvoie le nouveau pseudonyme neutre. */
export const resetPseudo = (userId: string, reason?: string) =>
  rpc<string>('admin_reset_pseudo', { p_user_id: userId, p_reason: reason ?? null })

export const unlockPseudo = (userId: string) => rpc<null>('admin_unlock_pseudo', { p_user_id: userId })

export interface AuditEntry {
  id: number
  at: string
  actorPseudo: string | null
  actorRole: string | null
  action: string
  entity: string
  entityId: string | null
  summary: string
  /** Détail avant / après (jamais de mot de passe ni d'e-mail) */
  changes: Record<string, unknown> | null
}

/** Journal des actions d'administration (SUPER_ADMIN uniquement, contrôlé par le serveur). */
export async function listAudit(opts: { entity?: string; search?: string; limit?: number; offset?: number } = {}): Promise<AuditEntry[]> {
  const rows = await rpc<
    {
      id: number
      at: string
      actor_pseudo: string | null
      actor_role: string | null
      action: string
      entity: string
      entity_id: string | null
      summary: string
      changes: Record<string, unknown> | null
    }[]
  >('admin_list_audit', {
    p_limit: opts.limit ?? 50,
    p_offset: opts.offset ?? 0,
    p_entity: opts.entity || null,
    p_search: opts.search || null,
  })
  return rows.map((r) => ({
    id: Number(r.id),
    at: r.at,
    actorPseudo: r.actor_pseudo,
    actorRole: r.actor_role,
    action: r.action,
    entity: r.entity,
    entityId: r.entity_id,
    summary: r.summary,
    changes: r.changes,
  }))
}

export interface AdminResult {
  gameId: string
  pseudo: string
  mode: GameMode
  categoryName: string | null
  difficulty: Difficulty | null
  score: number
  correctCount: number
  questionCount: number
  totalTimeMs: number
  finishedAt: string
}

export async function listAdminResults(): Promise<AdminResult[]> {
  const rows = await rpc<
    {
      game_id: string
      pseudo: string
      mode: GameMode
      category_name: string | null
      difficulty: Difficulty | null
      score: number
      correct_count: number
      question_count: number
      total_time_ms: number
      finished_at: string
    }[]
  >('admin_list_results', { p_limit: 100, p_offset: 0 })
  return rows.map((r) => ({
    gameId: r.game_id,
    pseudo: r.pseudo,
    mode: r.mode,
    categoryName: r.category_name,
    difficulty: r.difficulty,
    score: r.score,
    correctCount: r.correct_count,
    questionCount: r.question_count,
    totalTimeMs: Number(r.total_time_ms),
    finishedAt: r.finished_at,
  }))
}

/* ── Compétitions ── */
export interface AdminCompetition {
  id?: string
  title: string
  description: string
  categoryId: string | null
  difficulty: Difficulty | null
  questionCount: number
  timeLimitSeconds: number
  startsAt: string
  endsAt: string
  maxAttempts: number
  isPublished: boolean
  hasGames?: boolean
}

export async function listAdminCompetitions(): Promise<AdminCompetition[]> {
  const sb = requireSupabase()
  const [comps, games] = await Promise.all([
    sb.from('competitions').select('*').order('starts_at', { ascending: false }),
    sb.from('games').select('competition_id').not('competition_id', 'is', null),
  ])
  if (comps.error) throw comps.error
  if (games.error) throw games.error
  const used = new Set((games.data as { competition_id: string }[]).map((g) => g.competition_id))
  return (comps.data as Record<string, unknown>[]).map((c) => ({
    id: c.id as string,
    title: c.title as string,
    description: c.description as string,
    categoryId: c.category_id as string | null,
    difficulty: c.difficulty as Difficulty | null,
    questionCount: c.question_count as number,
    timeLimitSeconds: c.time_limit_seconds as number,
    startsAt: c.starts_at as string,
    endsAt: c.ends_at as string,
    maxAttempts: c.max_attempts as number,
    isPublished: c.is_published as boolean,
    hasGames: used.has(c.id as string),
  }))
}

export async function saveAdminCompetition(c: AdminCompetition, redraw: boolean): Promise<{ id: string; unvalidatedQuestions: number }> {
  const r = await rpc<{ id: string; unvalidated_questions: number }>('admin_save_competition', {
    p: {
      id: c.id ?? null,
      title: c.title,
      description: c.description,
      category_id: c.categoryId,
      difficulty: c.difficulty,
      question_count: c.questionCount,
      time_limit_seconds: c.timeLimitSeconds,
      starts_at: c.startsAt,
      ends_at: c.endsAt,
      max_attempts: c.maxAttempts,
      is_published: c.isPublished,
      redraw,
    },
  })
  return { id: r.id, unvalidatedQuestions: Number(r.unvalidated_questions ?? 0) }
}

export const deleteAdminCompetition = (id: string) => rpc<null>('admin_delete_competition', { p_competition_id: id })

/* ── Actualités ── */
export interface AdminNews {
  id?: string
  title: string
  body: string
  isPublished: boolean
  publishedAt?: string
}

export async function listAdminNews(): Promise<AdminNews[]> {
  const { data, error } = await requireSupabase().from('news_posts').select('*').order('published_at', { ascending: false })
  if (error) throw error
  return (data as Record<string, unknown>[]).map((n) => ({
    id: n.id as string,
    title: n.title as string,
    body: n.body as string,
    isPublished: n.is_published as boolean,
    publishedAt: n.published_at as string,
  }))
}

export async function saveAdminNews(n: AdminNews): Promise<void> {
  const sb = requireSupabase()
  const row = { title: n.title, body: n.body, is_published: n.isPublished }
  const { error } = n.id ? await sb.from('news_posts').update(row).eq('id', n.id) : await sb.from('news_posts').insert(row)
  if (error) throw error
}

export async function deleteAdminNews(id: string): Promise<void> {
  const { error } = await requireSupabase().from('news_posts').delete().eq('id', id)
  if (error) throw error
}

/* ── Réglages (points, temps, nombre de questions) ── */
export async function saveSettings(s: AppSettings): Promise<AppSettings> {
  const { data, error } = await requireSupabase()
    .from('app_settings')
    .update({
      points_correct: s.pointsCorrect,
      speed_bonus_max: s.speedBonusMax,
      default_time_limit: s.defaultTimeLimit,
      min_time_limit: s.minTimeLimit,
      max_time_limit: s.maxTimeLimit,
      default_question_count: s.defaultQuestionCount,
      max_question_count: s.maxQuestionCount,
      only_validated_questions: s.onlyValidatedQuestions,
      updated_at: new Date().toISOString(),
    })
    .eq('id', 1)
    .select('*')
    .single()
  if (error) throw error
  return mapSettings(data as Parameters<typeof mapSettings>[0])
}
