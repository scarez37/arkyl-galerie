import { Check, X } from 'lucide-react'
import { LevelBadge } from '@/components/ui/Misc'
import { formatDuration } from '@/lib/format'
import type { ReviewItem } from '@/lib/types'
import { Reference } from './Reference'

export function ReviewList({ items }: { items: ReviewItem[] }) {
  return (
    <ol className="space-y-4">
      {items.map((it) => (
        <li key={it.position} className="card-surface space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-night-900 text-sm font-bold text-gold-300">{it.position + 1}</span>
            <LevelBadge level={it.difficulty} />
            <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold ${it.isCorrect ? 'bg-emerald-50 text-emerald-800' : 'bg-wine-50 text-wine-800'}`}>
              {it.isCorrect ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
              {it.isCorrect ? `Juste · +${it.points} pts` : 'Manquée · 0 pt'}
              {it.timeMs !== null && <span className="font-normal text-night-500"> · {formatDuration(it.timeMs)}</span>}
            </span>
          </div>
          <p className="font-display text-xl font-semibold leading-snug text-night-900">{it.statement}</p>
          <ul className="space-y-1.5">
            {it.options.map((o) => (
              <li
                key={o.id}
                className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${
                  o.isCorrect ? 'bg-emerald-50 text-emerald-900' : o.selected ? 'bg-wine-50 text-wine-900' : 'text-night-600'
                }`}
              >
                {o.isCorrect ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : o.selected ? <X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <span className="w-4 shrink-0" />}
                <span>
                  {o.label}
                  {o.isCorrect && <span className="sr-only"> (bonne réponse)</span>}
                  {o.selected && <span className="ml-2 text-xs font-semibold">· votre réponse</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm leading-relaxed text-night-700">
            <strong>Explication.</strong> {it.explanation}
          </p>
          <Reference
            reference={it.reference}
            referenceVerified={it.referenceVerified}
            localAdaptation={it.localAdaptation}
            isDemo={it.isDemo}
            validationStatus={it.validationStatus}
          />
        </li>
      ))}
    </ol>
  )
}
