import { Link } from 'react-router-dom'

export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lg-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e0c070" />
          <stop offset="0.55" stopColor="#c4953a" />
          <stop offset="1" stopColor="#a47a2c" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="#0f1a38" />
      <circle cx="32" cy="32" r="25" fill="none" stroke="url(#lg-gold)" strokeWidth="1.8" opacity="0.7" />
      <path d="M32 11v42M20 24h24" stroke="url(#lg-gold)" strokeWidth="5" strokeLinecap="round" />
      <circle cx="32" cy="24" r="2.2" fill="#0f1a38" />
    </svg>
  )
}

export function Logo({ to = '/', light = false }: { to?: string; light?: boolean }) {
  return (
    <Link to={to} className="group inline-flex items-center gap-3" aria-label="Quiz Servant de messe — accueil">
      <LogoMark />
      <span className="leading-none">
        <span className={`block text-[0.68rem] font-semibold uppercase tracking-[0.28em] ${light ? 'text-gold-300' : 'text-gold-700'}`}>Quiz</span>
        <span className={`block font-display text-[1.45rem] font-semibold ${light ? 'text-white' : 'text-night-900'}`}>Servant de messe</span>
      </span>
    </Link>
  )
}
