import { Check, Target } from 'lucide-react'
import type { Objective } from '@/services/progress'

/** Défis du jour et de la semaine : progression réelle calculée par le serveur. */
export function Objectives({ items, dark = false }: { items: Objective[]; dark?: boolean }) {
  const doneCount = items.filter((o) => o.done).length
  return (
    <div className={dark ? 'glass p-5 sm:p-6' : 'card-surface p-5 sm:p-6'}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className={`flex items-center gap-2 font-display text-2xl font-semibold ${dark ? 'text-white' : 'text-night-900'}`}>
          <Target className="h-5 w-5 text-gold-500" aria-hidden /> Défis et objectifs
        </h3>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${dark ? 'bg-gold-400/15 text-gold-300 ring-1 ring-gold-400/40' : 'bg-gold-50 text-gold-800 ring-1 ring-gold-200'}`}>
          {doneCount} / {items.length}
        </span>
      </div>
      <ul className="space-y-3">
        {items.map((o) => {
          const pct = o.target > 0 ? (o.progress / o.target) * 100 : 0
          return (
            <li key={o.code} className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  o.done ? 'bg-gold-400 text-night-950' : dark ? 'bg-white/10 text-night-200 ring-1 ring-white/20' : 'bg-night-50 text-night-500 ring-1 ring-night-200'
                }`}
                aria-hidden
              >
                {o.done ? <Check className="h-4 w-4" strokeWidth={3} /> : `${o.progress}`}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-medium leading-snug ${dark ? 'text-night-50' : 'text-night-800'} ${o.done ? 'opacity-90' : ''}`}>
                  {o.name}
                  <span className="sr-only">{o.done ? ' — réussi' : ` — ${o.progress} sur ${o.target}`}</span>
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <div
                    role="progressbar"
                    aria-label={o.name}
                    aria-valuemin={0}
                    aria-valuemax={o.target}
                    aria-valuenow={o.progress}
                    className={`h-1.5 flex-1 overflow-hidden rounded-full ${dark ? 'bg-white/10' : 'bg-night-100'}`}
                  >
                    <div className={`h-full rounded-full transition-[width] duration-700 ${o.done ? 'bg-gold-400' : 'bg-gold-500/80'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <span className={`text-xs tabular-nums ${dark ? 'text-night-300' : 'text-night-500'}`}>{o.progress}/{o.target}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider ${dark ? 'bg-white/10 text-night-200' : 'bg-night-50 text-night-500'}`}>{o.scope === 'day' ? 'Jour' : 'Semaine'}</span>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <p className={`mt-4 text-xs leading-relaxed ${dark ? 'text-night-300' : 'text-night-500'}`}>
        Semaine : du lundi 00 h au dimanche (heure UTC, comme le classement hebdomadaire). Les défis sont des repères : ils ne donnent pas de points.
      </p>
    </div>
  )
}
