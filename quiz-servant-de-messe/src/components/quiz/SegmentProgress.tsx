/** Progression de la partie : une pastille par question (une simple barre au-delà de 40 questions). */
export function SegmentProgress({ done, total }: { done: number; total: number }) {
  const common = { role: 'progressbar' as const, 'aria-label': 'Progression de la partie', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done }
  if (total > 40) {
    return (
      <div {...common} className="h-2 w-full overflow-hidden rounded-full bg-white/15">
        <div className="h-full rounded-full bg-gold-400 transition-[width] duration-500" style={{ width: `${(done / Math.max(total, 1)) * 100}%` }} />
      </div>
    )
  }
  return (
    <div {...common} className="flex gap-1">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-2 flex-1 rounded-full transition-colors duration-500 ${i < done ? 'bg-gradient-to-r from-gold-300 to-gold-500' : i === done ? 'animate-pulse bg-gold-300/50' : 'bg-white/15'}`}
        />
      ))}
    </div>
  )
}
