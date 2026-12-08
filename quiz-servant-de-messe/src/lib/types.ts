export type Difficulty = 'debutant' | 'intermediaire' | 'avance' | 'expert'
export type QuestionType = 'single' | 'multiple' | 'true_false'
export type GameMode = 'solo' | 'duel' | 'team' | 'competition'

export interface AppSettings {
  pointsCorrect: number
  speedBonusMax: number
  defaultTimeLimit: number
  minTimeLimit: number
  maxTimeLimit: number
  defaultQuestionCount: number
  maxQuestionCount: number
  onlyValidatedQuestions: boolean
}

export interface Category {
  id: string
  slug: string
  name: string
  description: string
  icon: string
  sortOrder: number
  isActive: boolean
  /** Nombre de questions jouables par niveau */
  counts: Record<Difficulty, number>
  total: number
}

export interface Profile {
  id: string
  pseudo: string
  firstName: string | null
  parish: string | null
  city: string | null
  showParishPublic: boolean
  role: 'player' | 'admin' | 'super_admin'
  /** « suspended » : le compte ne peut plus jouer et n'apparaît plus dans les classements */
  status: 'active' | 'suspended'
  suspendedReason: string | null
  pseudoLocked: boolean
  createdAt: string
}

export interface PlayOption {
  id: string
  label: string
}

export interface PlayQuestion {
  position: number
  total: number
  id: string
  type: QuestionType
  statement: string
  difficulty: Difficulty
  categoryName: string | null
  options: PlayOption[]
  timeLimitSeconds: number
  remainingMs: number
  /** Score déjà obtenu dans la partie avant cette question */
  score: number
}

export interface AnswerResult {
  isCorrect: boolean
  timedOut: boolean
  points: number
  bonus: number
  timeMs: number
  correctOptionIds: string[]
  explanation: string
  reference: string | null
  referenceVerified: boolean
  localAdaptation: boolean
  validationStatus: 'a_valider' | 'valide'
  isDemo: boolean
  score: number
  isLast: boolean
}

export interface GameSummary {
  gameId: string
  score: number
  correctCount: number
  wrongCount: number
  questionCount: number
  percent: number
  totalTimeMs: number
  maxScore: number
  /** Vrai seulement si le score a été calculé ET enregistré par le serveur */
  official: boolean
  matchId?: string | null
  competitionId?: string | null
}

export interface ReviewItem {
  position: number
  type: QuestionType
  difficulty: Difficulty
  statement: string
  explanation: string
  reference: string | null
  referenceVerified: boolean
  localAdaptation: boolean
  validationStatus: 'a_valider' | 'valide'
  isDemo: boolean
  isCorrect: boolean
  points: number
  bonus: number
  timeMs: number | null
  options: { id: string; label: string; isCorrect: boolean; selected: boolean }[]
}

export interface GameConfig {
  categoryId: string | null
  difficulty: Difficulty | null
  questionCount: number
  timeLimit: number
  competitionId?: string | null
}

export interface LeaderboardRow {
  rank: number
  pseudo: string
  parish: string | null
  totalPoints: number
  gamesPlayed: number
  avgPercent: number
  bestScore: number
  isMe: boolean
}

export interface ParishRow {
  rank: number
  parish: string
  players: number
  avgPoints: number
  totalPoints: number
  avgPercent: number
}
