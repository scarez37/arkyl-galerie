/** Configuration publique (variables VITE_*). Aucune clé secrète ne doit jamais apparaître ici. */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? ''
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? ''

/** Vrai si un projet Supabase est configuré : comptes, scores officiels, classements, modes multijoueurs. */
export const isSupabaseConfigured = /^https?:\/\//.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 20

export const APP_NAME = 'Quiz Servant de messe'
export const SLOGAN = 'Apprends, progresse et maîtrise la liturgie !'

/** Règles par défaut (identiques à celles de la base). En mode connecté, c'est la base qui fait foi. */
export const DEFAULT_SETTINGS = {
  pointsCorrect: 10,
  speedBonusMax: 5,
  defaultTimeLimit: 20,
  minTimeLimit: 10,
  maxTimeLimit: 60,
  defaultQuestionCount: 10,
  maxQuestionCount: 20,
  onlyValidatedQuestions: false,
} as const
