import { BookMarked, FlaskConical, MapPin } from 'lucide-react'
import { Pill } from '@/components/ui/Misc'

interface Props {
  reference: string | null
  referenceVerified: boolean
  localAdaptation: boolean
  isDemo: boolean
  validationStatus: 'a_valider' | 'valide'
}

/** Affiche honnêtement l'état de fiabilité d'une question : référence, validation, usage local. */
export function Reference({ reference, referenceVerified, localAdaptation, isDemo, validationStatus }: Props) {
  return (
    <div className="space-y-2 text-sm">
      <p className="flex items-start gap-2 text-night-700">
        <BookMarked className="mt-0.5 h-4 w-4 shrink-0 text-gold-700" aria-hidden />
        {!reference ? (
          <span>
            <strong>Référence officielle à valider</strong> — aucune source n’est encore indiquée pour cette question.
          </span>
        ) : referenceVerified ? (
          <span>
            <strong>Référence :</strong> {reference}
          </span>
        ) : (
          <span>
            <strong>Référence proposée — à vérifier :</strong> {reference}
          </span>
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        {validationStatus !== 'valide' && (
          <Pill className="bg-night-50 text-night-700 ring-night-200">
            <FlaskConical className="h-3 w-3" aria-hidden /> {isDemo ? 'Question de démonstration' : 'Question'} — à valider
          </Pill>
        )}
        {validationStatus === 'valide' && <Pill className="bg-emerald-50 text-emerald-800 ring-emerald-200">Validée par un responsable</Pill>}
        {localAdaptation && (
          <Pill className="bg-wine-50 text-wine-800 ring-wine-200">
            <MapPin className="h-3 w-3" aria-hidden /> Usage local : à confirmer auprès de votre curé
          </Pill>
        )}
      </div>
    </div>
  )
}
