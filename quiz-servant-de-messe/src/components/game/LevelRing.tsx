import { useId } from 'react'

/** Anneau de progression du niveau du joueur (affichage ; les XP viennent du serveur). */
export function LevelRing({ level, percent, size = 140, caption = 'Niveau' }: { level: number; percent: number; size?: number; caption?: string }) {
  const gid = `ring${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const stroke = Math.max(8, Math.round(size * 0.075))
  const r = (size - stroke) / 2 - 2
  const c = 2 * Math.PI * r
  const pct = Math.min(100, Math.max(0, percent))
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${caption} ${level}, ${Math.round(pct)} % du niveau suivant`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f1dc9d" />
            <stop offset="1" stopColor="#c4953a" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="rgb(255 255 255 / 0.05)" stroke="rgb(255 255 255 / 0.14)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gid})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(c * pct) / 100} ${c}`}
          className="transition-[stroke-dasharray] duration-1000 ease-out"
          style={{ filter: 'drop-shadow(0 0 6px rgb(212 170 77 / 0.6))' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <span className="text-[0.62rem] font-semibold uppercase tracking-[0.25em] text-gold-300">{caption}</span>
        <span className="font-display text-5xl font-semibold leading-none" style={{ fontSize: size * 0.38 }}>{level}</span>
      </div>
    </div>
  )
}
