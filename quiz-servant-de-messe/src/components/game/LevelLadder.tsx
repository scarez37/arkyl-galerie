import { Check, Lock } from 'lucide-react'
import { PLAYER_LEVELS } from '@/lib/progression'

/** Les 10 niveaux de joueur et leur seuil d'XP. `current` = niveau actuel (null = visiteur). */
export function LevelLadder({ current, dark = false }: { current: number | null; dark?: boolean }) {
  return (
    <ol className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0">
      {PLAYER_LEVELS.map((l) => {
        const passed = current !== null && l.level < current
        const now = current === l.level
        return (
          <li
            key={l.level}
            aria-current={now ? 'step' : undefined}
            className={`relative min-w-[8.5rem] shrink-0 snap-start rounded-2xl p-3.5 transition sm:min-w-0 ${
              now
                ? 'bg-gradient-to-br from-gold-300 to-gold-500 text-night-950 shadow-lift ring-2 ring-gold-200'
                : dark
                  ? 'glass text-white'
                  : 'card-surface text-night-900'
            } ${!now && !passed && current !== null ? 'opacity-80' : ''}`}
          >
            <div className="flex items-center justify-between">
              <span className={`font-display text-3xl font-semibold leading-none ${now ? '' : 'text-gold-500'}`}>{l.level}</span>
              {passed ? <Check className="h-4 w-4 text-gold-500" aria-label="Atteint" /> : !now && current !== null ? <Lock className={`h-3.5 w-3.5 ${dark ? 'text-night-300' : 'text-night-400'}`} aria-label="À atteindre" /> : null}
            </div>
            <p className="mt-2 text-sm font-semibold leading-tight">{l.title}</p>
            <p className={`mt-0.5 text-xs ${now ? 'text-night-800' : dark ? 'text-night-300' : 'text-night-500'}`}>{l.minXp === 0 ? 'Départ' : `${l.minXp} XP`}</p>
          </li>
        )
      })}
    </ol>
  )
}
