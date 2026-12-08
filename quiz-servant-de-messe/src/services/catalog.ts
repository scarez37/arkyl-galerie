import { DEFAULT_SETTINGS, isSupabaseConfigured, LOCAL_BANK_ENABLED } from '@/lib/config'
import { UserFacingError } from '@/lib/errors'
import { requireSupabase } from '@/lib/supabase'
import type { AppSettings, Category, Difficulty } from '@/lib/types'

interface RawSettings {
  points_correct: number
  speed_bonus_max: number
  default_time_limit: number
  min_time_limit: number
  max_time_limit: number
  default_question_count: number
  max_question_count: number
  only_validated_questions: boolean
}

export const mapSettings = (r: RawSettings): AppSettings => ({
  pointsCorrect: r.points_correct,
  speedBonusMax: r.speed_bonus_max,
  defaultTimeLimit: r.default_time_limit,
  minTimeLimit: r.min_time_limit,
  maxTimeLimit: r.max_time_limit,
  defaultQuestionCount: r.default_question_count,
  maxQuestionCount: r.max_question_count,
  onlyValidatedQuestions: r.only_validated_questions,
})

export interface Catalog {
  categories: Category[]
  settings: AppSettings
  /** Vrai si les données viennent du serveur ; faux = banque embarquée (mode démonstration). */
  fromServer: boolean
}

export async function loadCatalog(): Promise<Catalog> {
  if (!isSupabaseConfigured) {
    // La banque embarquée n'est chargée que pour le mode démonstration hors ligne
    if (LOCAL_BANK_ENABLED) {
      const { localCategories } = await import('@/content/localBank')
      return { categories: localCategories(), settings: { ...DEFAULT_SETTINGS }, fromServer: false }
    }
    throw new UserFacingError('Le site n’est pas relié à son serveur. Contactez les responsables du quiz.')
  }
  const sb = requireSupabase()
  const [cats, counts, settings] = await Promise.all([
    sb.from('categories').select('id,slug,name,description,icon,sort_order,is_active').eq('is_active', true).order('sort_order'),
    sb.rpc('get_category_counts'),
    sb.from('app_settings').select('*').eq('id', 1).single(),
  ])
  if (cats.error) throw cats.error
  if (counts.error) throw counts.error
  if (settings.error) throw settings.error

  const byCat = new Map<string, Record<Difficulty, number>>()
  for (const row of counts.data as { category_id: string; difficulty: Difficulty; question_count: number }[]) {
    const c = byCat.get(row.category_id) ?? { debutant: 0, intermediaire: 0, avance: 0, expert: 0 }
    c[row.difficulty] = Number(row.question_count)
    byCat.set(row.category_id, c)
  }
  const categories: Category[] = (cats.data as Record<string, unknown>[]).map((c) => {
    const cnt = byCat.get(c.id as string) ?? { debutant: 0, intermediaire: 0, avance: 0, expert: 0 }
    return {
      id: c.id as string,
      slug: c.slug as string,
      name: c.name as string,
      description: c.description as string,
      icon: c.icon as string,
      sortOrder: c.sort_order as number,
      isActive: c.is_active as boolean,
      counts: cnt,
      total: Object.values(cnt).reduce((a, b) => a + b, 0),
    }
  })
  return { categories, settings: mapSettings(settings.data as RawSettings), fromServer: true }
}

export interface NewsPost {
  id: string
  title: string
  body: string
  publishedAt: string
  isPublished?: boolean
}

export async function loadNews(limit = 3): Promise<NewsPost[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await requireSupabase()
    .from('news_posts')
    .select('id,title,body,published_at')
    .eq('is_published', true)
    .order('published_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data as { id: string; title: string; body: string; published_at: string }[]).map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    publishedAt: n.published_at,
  }))
}
