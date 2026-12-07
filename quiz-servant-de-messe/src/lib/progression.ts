/**
 * Niveaux de joueur (XP).
 *
 * Les XP sont le total des points des parties TERMINÉES, calculés par le serveur (fonction SQL
 * get_my_progress). Le niveau n'est qu'un affichage déduit de ces XP à partir du barème ci-dessous :
 * il ne peut pas être « gagné » depuis le navigateur.
 *
 * Ne pas confondre avec les niveaux de DIFFICULTÉ des questions (Postulant, Samuel, Tarcisius, Saint Augustin)
 * ni avec les récompenses (badges) : ce sont trois notions distinctes.
 */
export interface PlayerLevel {
  level: number
  title: string
  /** XP nécessaires pour atteindre ce niveau */
  minXp: number
}

export const PLAYER_LEVELS: PlayerLevel[] = [
  { level: 1, title: 'Aspirant', minXp: 0 },
  { level: 2, title: 'Porteur de cierge', minXp: 100 },
  { level: 3, title: 'Crucifère', minXp: 250 },
  { level: 4, title: 'Thuriféraire', minXp: 450 },
  { level: 5, title: 'Acolyte fidèle', minXp: 750 },
  { level: 6, title: 'Servant exemplaire', minXp: 1100 },
  { level: 7, title: 'Maître des gestes', minXp: 1600 },
  { level: 8, title: 'Gardien de la liturgie', minXp: 2200 },
  { level: 9, title: 'Cérémoniaire', minXp: 3000 },
  { level: 10, title: 'Maître de cérémonie', minXp: 4000 },
]

export interface LevelProgress {
  level: number
  title: string
  xp: number
  /** XP de départ du niveau courant */
  floor: number
  /** XP du niveau suivant, ou null au niveau maximal */
  ceiling: number | null
  /** XP gagnés dans le niveau courant */
  into: number
  /** XP restants avant le niveau suivant (0 au niveau maximal) */
  remaining: number
  /** 0 → 100 ; 100 au niveau maximal */
  percent: number
  isMax: boolean
  next: PlayerLevel | null
}

export function levelForXp(xpRaw: number): LevelProgress {
  const xp = Math.max(0, Math.floor(Number.isFinite(xpRaw) ? xpRaw : 0))
  let idx = 0
  for (let i = 0; i < PLAYER_LEVELS.length; i++) if (xp >= PLAYER_LEVELS[i].minXp) idx = i
  const cur = PLAYER_LEVELS[idx]
  const next = PLAYER_LEVELS[idx + 1] ?? null
  const isMax = next === null
  const span = next ? next.minXp - cur.minXp : 1
  const into = xp - cur.minXp
  return {
    level: cur.level,
    title: cur.title,
    xp,
    floor: cur.minXp,
    ceiling: next ? next.minXp : null,
    into,
    remaining: next ? next.minXp - xp : 0,
    percent: isMax ? 100 : Math.min(100, Math.round((into / span) * 100)),
    isMax,
    next,
  }
}
