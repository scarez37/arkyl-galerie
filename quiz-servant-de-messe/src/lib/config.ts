/** Configuration publique (variables VITE_*). Aucune clé secrète ne doit jamais apparaître ici. */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? ''
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? ''

/** Vrai si un projet Supabase est configuré : comptes, scores officiels, classements, modes multijoueurs. */
export const isSupabaseConfigured = /^https?:\/\//.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 20

/**
 * Vrai si le site contient la banque de questions embarquée (mode démonstration hors ligne).
 * Faux dès qu'un projet Supabase est configuré au moment de la construction : les questions et leurs
 * bonnes réponses ne sont alors jamais envoyées au navigateur avant la réponse du joueur.
 */
export const LOCAL_BANK_ENABLED: boolean = __LOCAL_BANK__

/**
 * Version du texte (règles du site et confidentialité) que le joueur accepte à l'inscription.
 * À CHANGER à chaque modification importante de ces textes : la version acceptée est enregistrée avec le compte.
 */
export const CONSENT_VERSION = '2026-1'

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
