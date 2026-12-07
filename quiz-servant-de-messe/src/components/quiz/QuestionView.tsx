import { Check, X } from 'lucide-react'
import type { AnswerResult, PlayQuestion } from '@/lib/types'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']

interface Props {
  question: PlayQuestion
  selected: string[]
  onToggle: (optionId: string) => void
  /** Réponses verrouillées (envoi en cours ou correction affichée) */
  locked: boolean
  result: AnswerResult | null
}

export function QuestionView({ question, selected, onToggle, locked, result }: Props) {
  const multiple = question.type === 'multiple'
  const hint =
    question.type === 'multiple'
      ? 'Plusieurs réponses sont possibles : cochez toutes les bonnes réponses.'
      : question.type === 'true_false'
        ? 'Répondez par Vrai ou Faux.'
        : 'Une seule bonne réponse.'

  return (
    <fieldset className="space-y-5" disabled={false}>
      <legend className="w-full">
        <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.2em] text-gold-700">
          {question.categoryName ?? 'Question'}
        </span>
        <span className="block font-display text-[1.65rem] font-semibold leading-snug text-night-900 sm:text-[2rem]">
          {question.statement}
        </span>
        <span className="mt-2 block text-sm text-night-500">{hint}</span>
      </legend>

      <div className="grid gap-3" role={multiple ? 'group' : 'radiogroup'} aria-label="Propositions de réponse">
        {question.options.map((o, i) => {
          const isSelected = selected.includes(o.id)
          const isCorrect = result?.correctOptionIds.includes(o.id) ?? false
          let tone = 'border-night-200 bg-white hover:border-gold-500 hover:bg-gold-50'
          if (!result && isSelected) tone = 'border-gold-500 bg-gold-50 ring-4 ring-gold-200/70'
          if (result) {
            if (isCorrect) tone = 'border-emerald-500 bg-emerald-50'
            else if (isSelected) tone = 'border-wine-500 bg-wine-50 animate-shake'
            else tone = 'border-night-100 bg-white opacity-70'
          }
          return (
            <button
              key={o.id}
              type="button"
              role={multiple ? 'checkbox' : 'radio'}
              aria-checked={isSelected}
              disabled={locked}
              onClick={() => onToggle(o.id)}
              className={`flex min-h-16 w-full items-center gap-4 rounded-2xl border-2 px-4 py-3 text-left transition duration-150 enabled:active:scale-[0.99] ${tone}`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center ${multiple ? 'rounded-lg' : 'rounded-full'} border-2 text-sm font-bold ${
                  result && isCorrect
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : result && isSelected
                      ? 'border-wine-600 bg-wine-600 text-white'
                      : isSelected
                        ? 'border-gold-600 bg-gold-500 text-night-950'
                        : 'border-night-300 text-night-600'
                }`}
                aria-hidden
              >
                {result && isCorrect ? <Check className="h-5 w-5" /> : result && isSelected ? <X className="h-5 w-5" /> : (question.type === 'true_false' ? '' : LETTERS[i])}
                {!result && question.type === 'true_false' && (isSelected ? <Check className="h-5 w-5" /> : null)}
              </span>
              <span className="flex-1 text-[1.02rem] font-medium leading-snug text-night-900">{o.label}</span>
              {result && isCorrect && <span className="sr-only">Bonne réponse</span>}
              {result && !isCorrect && isSelected && <span className="sr-only">Votre réponse, incorrecte</span>}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
