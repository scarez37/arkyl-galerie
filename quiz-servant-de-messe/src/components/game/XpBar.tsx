export function XpBar({ percent, label, className = '' }: { percent: number; label: string; className?: string }) {
  const pct = Math.min(100, Math.max(0, percent))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className={`h-3 w-full overflow-hidden rounded-full bg-white/10 ring-1 ring-inset ring-white/10 ${className}`}
    >
      <div className="xp-bar relative h-full rounded-full transition-[width] duration-1000 ease-out" style={{ width: `${Math.max(pct, pct > 0 ? 3 : 0)}%` }} />
    </div>
  )
}
