import type { Difficulty } from './types'

/**
 * Niveaux de difficulté. Les identifiants techniques (debutant, intermediaire, avance, expert) sont
 * stables en base de données ; seuls les noms affichés ci-dessous sont ceux de l'interface.
 */
export interface LevelInfo {
  id: Difficulty
  /** Nom affiché */
  name: string
  /** Niveau en clair */
  subtitle: string
  rank: 1 | 2 | 3 | 4
  description: string
  /** Inspiration du nom */
  inspiration: string
  badge: string
  dot: string
}

export const LEVELS: LevelInfo[] = [
  {
    id: 'debutant',
    name: 'Postulant',
    subtitle: 'Débutant',
    rank: 1,
    description: 'Les bases : parties de la messe, objets et gestes essentiels.',
    inspiration: 'Le postulant demande à entrer dans le service : il découvre.',
    badge: 'bg-night-50 text-night-700 ring-night-200',
    dot: 'bg-night-300',
  },
  {
    id: 'intermediaire',
    name: 'Samuel',
    subtitle: 'Intermédiaire',
    rank: 2,
    description: 'Des connaissances plus précises sur la liturgie, la Bible et l’année liturgique.',
    inspiration: 'Samuel, enfant appelé par Dieu, sert dans le sanctuaire (1 S 3).',
    badge: 'bg-gold-50 text-gold-800 ring-gold-200',
    dot: 'bg-gold-400',
  },
  {
    id: 'avance',
    name: 'Tarcisius',
    subtitle: 'Avancé',
    rank: 3,
    description: 'Des questions exigeantes sur les rites, les normes et leur sens.',
    inspiration: 'Saint Tarcisius, jeune martyr, modèle des servants et gardien de l’Eucharistie.',
    badge: 'bg-wine-50 text-wine-700 ring-wine-200',
    dot: 'bg-wine-400',
  },
  {
    id: 'expert',
    name: 'Saint Augustin',
    subtitle: 'Expert',
    rank: 4,
    description: 'Des mises en situation complexes avec les responsables, servants, parents et prêtres.',
    inspiration: 'Saint Augustin, évêque d’Hippone, grand docteur de l’Église : la sagesse au service des autres.',
    badge: 'bg-night-900 text-gold-300 ring-gold-500/40',
    dot: 'bg-gold-500',
  },
]

const byId = Object.fromEntries(LEVELS.map((l) => [l.id, l])) as Record<Difficulty, LevelInfo>

export const levelInfo = (d: Difficulty): LevelInfo => byId[d]
export const levelName = (d: Difficulty | null | undefined): string => (d ? byId[d].name : 'Tous niveaux')
export const levelLabel = (d: Difficulty): string => `${byId[d].name} (${byId[d].subtitle.toLowerCase()})`
export const isDifficulty = (v: unknown): v is Difficulty => typeof v === 'string' && v in byId
