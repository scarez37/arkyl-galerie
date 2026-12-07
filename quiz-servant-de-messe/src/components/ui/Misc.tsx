import type { ReactNode } from 'react'
import type { Difficulty } from '@/lib/types'
import { levelInfo } from '@/lib/levels'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`card-surface ${className}`}>{children}</div>
}

export function PageTitle({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <header className="mb-8 max-w-3xl">
      {eyebrow && <p className="mb-2 text-xs font-semibold uppercase tracking-[0.25em] text-gold-700">{eyebrow}</p>}
      <h1 className="font-display text-4xl font-semibold leading-tight text-night-900 sm:text-5xl">{title}</h1>
      {children && <div className="mt-3 text-base leading-relaxed text-night-600">{children}</div>}
    </header>
  )
}

export function Pill({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${className}`}>{children}</span>
  )
}

export function LevelBadge({ level, className = '' }: { level: Difficulty; className?: string }) {
  const l = levelInfo(level)
  return (
    <Pill className={`${l.badge} ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${l.dot}`} aria-hidden />
      {l.name}
    </Pill>
  )
}

export function ProgressBar({ value, max = 100, label, tone = 'gold' }: { value: number; max?: number; label: string; tone?: 'gold' | 'night' }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      className="h-2.5 w-full overflow-hidden rounded-full bg-night-100"
    >
      <div
        className={`h-full rounded-full transition-[width] duration-500 ${tone === 'gold' ? 'bg-gradient-to-r from-gold-400 to-gold-600' : 'bg-night-700'}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { id: T; label: string; icon?: ReactNode }[]
  value: T
  onChange: (id: T) => void
  label: string
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto rounded-xl bg-night-50 p-1">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition ${
            value === t.id ? 'bg-white text-night-900 shadow-card' : 'text-night-600 hover:text-night-900'
          }`}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="card-surface p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-night-500">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold text-night-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-night-500">{hint}</p>}
    </div>
  )
}

/** Titre de section de page d'accueil : surtitre doré, titre, sous-titre et filet orné. */
export function SectionTitle({
  id,
  eyebrow,
  title,
  children,
  dark = false,
  center = false,
}: {
  id: string
  eyebrow: string
  title: string
  children?: ReactNode
  dark?: boolean
  center?: boolean
}) {
  return (
    <header className={`mb-8 ${center ? 'mx-auto max-w-3xl text-center' : 'max-w-3xl'}`}>
      <p className={`mb-2 text-xs font-semibold uppercase tracking-[0.28em] ${dark ? 'text-gold-300' : 'text-gold-700'}`}>{eyebrow}</p>
      <h2 id={id} className={`font-display text-4xl font-semibold leading-[1.08] sm:text-[2.8rem] ${dark ? 'text-white' : 'text-night-900'}`}>{title}</h2>
      <div className={`ornament mt-4 ${center ? 'mx-auto max-w-xs' : 'max-w-[11rem]'}`} aria-hidden>
        <span className="text-xs">✦</span>
      </div>
      {children && <p className={`mt-4 text-base leading-relaxed sm:text-lg ${dark ? 'text-night-100' : 'text-night-600'}`}>{children}</p>}
    </header>
  )
}
