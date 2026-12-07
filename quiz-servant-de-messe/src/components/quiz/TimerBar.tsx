import { Timer } from 'lucide-react'

/** Chronomètre (fond sombre) : devient bordeaux et pulse dans les 5 dernières secondes. */
export function TimerBar({ remainingMs, totalMs, paused }: { remainingMs: number; totalMs: number; paused: boolean }) {
  const pct = totalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)) : 0
  const seconds = Math.ceil(remainingMs / 1000)
  const urgent = !paused && seconds <= 5
  return (
    <div className="flex items-center gap-3" role="timer" aria-label={paused ? 'Chronomètre arrêté' : `Temps restant : ${seconds} secondes`}>
      <Timer className={`h-5 w-5 shrink-0 ${urgent ? 'text-wine-300' : 'text-gold-300'}`} aria-hidden />
      <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/15 ring-1 ring-inset ring-white/10">
        <div
          className={`h-full rounded-full transition-[width] duration-100 ease-linear ${urgent ? 'animate-pulse bg-wine-400' : paused ? 'bg-night-300' : 'bg-gradient-to-r from-gold-300 to-gold-500'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className={`w-12 text-right font-display text-2xl font-semibold tabular-nums ${urgent ? 'text-wine-300' : 'text-white'}`}>{seconds} s</span>
    </div>
  )
}
