import type { ReactNode } from 'react'
import { AlertTriangle, Inbox, Info, Loader2, RotateCw } from 'lucide-react'
import { Button } from './Button'

export function Spinner({ label = 'Chargement…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-night-600" role="status">
      <Loader2 className="h-6 w-6 animate-spin text-gold-600" aria-hidden />
      <span className="text-sm font-medium">{label}</span>
    </div>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-night-100/70 ${className}`} aria-hidden />
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-wine-200 bg-wine-50 p-4 text-wine-900 sm:flex-row sm:items-center">
      <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
      <p className="flex-1 text-sm font-medium">{message}</p>
      {onRetry && (
        <Button size="sm" variant="outline" icon={<RotateCw className="h-4 w-4" />} onClick={onRetry}>
          Réessayer
        </Button>
      )}
    </div>
  )
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'warn' | 'gold'; title?: string; children: ReactNode }) {
  const tones = {
    info: 'border-night-200 bg-night-50 text-night-800',
    warn: 'border-wine-200 bg-wine-50 text-wine-900',
    gold: 'border-gold-300 bg-gold-50 text-gold-900',
  }
  return (
    <div className={`flex gap-3 rounded-xl border p-4 text-sm ${tones[tone]}`} role={tone === 'warn' ? 'alert' : 'note'}>
      <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className="leading-relaxed">{children}</div>
      </div>
    </div>
  )
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-night-200 bg-white/60 px-6 py-12 text-center">
      <Inbox className="h-9 w-9 text-night-300" aria-hidden />
      <h3 className="font-display text-xl font-semibold text-night-900">{title}</h3>
      {children && <div className="max-w-md text-sm text-night-600">{children}</div>}
      {action}
    </div>
  )
}
