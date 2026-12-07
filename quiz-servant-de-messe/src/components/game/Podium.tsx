import { Crown } from 'lucide-react'
import { levelForXp } from '@/lib/progression'
import type { LeaderboardRow } from '@/lib/types'

const STYLE = {
  1: { bar: 'from-gold-300 via-gold-400 to-gold-600 text-night-950', h: 'h-32 sm:h-40', ring: 'ring-gold-300', label: '1er' },
  2: { bar: 'from-night-100 via-night-200 to-night-300 text-night-900', h: 'h-24 sm:h-28', ring: 'ring-night-200', label: '2e' },
  3: { bar: 'from-wine-300 via-wine-500 to-wine-700 text-white', h: 'h-20 sm:h-24', ring: 'ring-wine-300', label: '3e' },
} as const

/** Podium des trois premiers joueurs. `showLevel` : affiche le niveau (déduit des XP du classement général). */
export function Podium({ rows, showLevel }: { rows: LeaderboardRow[]; showLevel: boolean }) {
  const by = new Map(rows.filter((r) => r.rank <= 3).map((r) => [r.rank, r]))
  // Égalités : plusieurs joueurs peuvent partager un rang ; on prend les trois premiers de la liste
  const top = rows.slice(0, 3)
  const cols = ([2, 1, 3] as const)
    .map((pos) => ({ pos, row: top[pos - 1] ?? by.get(pos) }))
    .filter((c): c is { pos: 1 | 2 | 3; row: LeaderboardRow } => !!c.row)
  if (cols.length === 0) return null
  return (
    <ol className="mx-auto mt-8 flex max-w-xl items-end justify-center gap-2 sm:gap-4" aria-label="Podium">
      {cols.map(({ pos, row }) => {
        const st = STYLE[pos]
        const lv = levelForXp(row.totalPoints)
        return (
          <li key={pos} className="flex min-w-0 max-w-[10.5rem] flex-1 flex-col items-center text-center">
            <div className="relative">
              {pos === 1 && <Crown className="absolute -top-7 left-1/2 h-7 w-7 -translate-x-1/2 text-gold-300 drop-shadow" aria-hidden />}
              <span className={`flex items-center justify-center rounded-full bg-gradient-to-br from-night-600 to-night-900 font-display font-semibold text-gold-300 ring-4 ${st.ring} ${pos === 1 ? 'h-20 w-20 text-4xl' : 'h-16 w-16 text-3xl'}`} aria-hidden>
                {row.pseudo.slice(0, 1).toUpperCase()}
              </span>
            </div>
            <p className="mt-2 w-full truncate text-sm font-semibold text-white sm:text-base">{row.pseudo}{row.isMe && ' (vous)'}</p>
            {showLevel && <p className="text-[0.68rem] font-semibold uppercase tracking-wide text-gold-300">Niv. {lv.level}</p>}
            <p className="font-display text-2xl font-semibold leading-tight text-white">{row.totalPoints}<span className="ml-1 text-xs font-sans text-night-200">pts</span></p>
            <div className={`mt-2 flex w-full items-start justify-center rounded-t-xl bg-gradient-to-b pt-2 font-display text-3xl font-semibold shadow-lift ${st.bar} ${st.h}`}>
              <span aria-label={st.label}>{pos}</span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
