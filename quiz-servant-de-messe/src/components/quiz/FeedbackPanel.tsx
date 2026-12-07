import { CheckCircle2, Clock, XCircle } from 'lucide-react'
import type { AnswerResult } from '@/lib/types'
import { Reference } from './Reference'

export function FeedbackPanel({ result }: { result: AnswerResult }) {
  const tone = result.isCorrect ? 'border-emerald-300 bg-emerald-50' : 'border-wine-200 bg-wine-50'
  const Icon = result.isCorrect ? CheckCircle2 : result.timedOut ? Clock : XCircle
  const title = result.isCorrect ? 'Bonne réponse !' : result.timedOut ? 'Temps écoulé' : 'Réponse incorrecte'
  return (
    <section className={`animate-fade-up space-y-4 rounded-2xl border-2 p-5 ${tone}`} aria-live="polite" aria-label="Correction">
      <header className="flex flex-wrap items-center gap-3">
        <Icon className={`h-8 w-8 ${result.isCorrect ? 'text-emerald-600' : 'text-wine-600'}`} aria-hidden />
        <h2 className="font-display text-2xl font-semibold text-night-900">{title}</h2>
        <span className="ml-auto rounded-full bg-white px-3 py-1 text-sm font-bold text-night-900 shadow-card">
          +{result.points} pt{result.points > 1 ? 's' : ''}
          {result.bonus > 0 && <span className="ml-1 font-medium text-gold-700">(dont {result.bonus} de bonus rapidité)</span>}
        </span>
      </header>
      <div>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-night-500">Explication</h3>
        <p className="leading-relaxed text-night-800">{result.explanation}</p>
      </div>
      <Reference
        reference={result.reference}
        referenceVerified={result.referenceVerified}
        localAdaptation={result.localAdaptation}
        isDemo={result.isDemo}
        validationStatus={result.validationStatus}
      />
    </section>
  )
}
