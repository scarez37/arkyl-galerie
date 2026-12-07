import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { ErrorBox, Notice } from '@/components/ui/Feedback'
import { Checkbox, TextField } from '@/components/ui/Form'
import { useCatalog } from '@/context/CatalogContext'
import { useToast } from '@/context/ToastContext'
import { errorMessage } from '@/lib/errors'
import type { AppSettings } from '@/lib/types'
import { saveSettings } from '@/services/admin'

export default function SettingsPage() {
  const { settings, reload } = useCatalog()
  const toast = useToast()
  const [form, setForm] = useState<AppSettings>(settings)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => setForm(settings), [settings])

  const num = (k: keyof AppSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: Number(e.target.value) }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (form.minTimeLimit > form.maxTimeLimit || form.defaultTimeLimit < form.minTimeLimit || form.defaultTimeLimit > form.maxTimeLimit)
      return setError('Le temps par défaut doit être compris entre le minimum et le maximum.')
    if (form.defaultQuestionCount > form.maxQuestionCount) return setError('Le nombre de questions par défaut ne peut pas dépasser le maximum.')
    setBusy(true)
    try {
      await saveSettings(form)
      reload()
      toast.success('Réglages enregistrés.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="card-surface max-w-2xl space-y-5 p-6">
      <h1 className="font-display text-4xl font-semibold">Réglages du jeu</h1>
      <Notice>Les nouvelles valeurs s’appliquent aux <strong>parties créées après l’enregistrement</strong>. Une partie déjà commencée garde les règles de départ, pour rester équitable.</Notice>
      {error && <ErrorBox message={error} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Points par bonne réponse" type="number" min={1} max={100} value={form.pointsCorrect} onChange={num('pointsCorrect')} />
        <TextField label="Bonus de rapidité maximal" type="number" min={0} max={100} value={form.speedBonusMax} onChange={num('speedBonusMax')} hint="0 pour supprimer le bonus." />
        <TextField label="Temps par défaut (s)" type="number" min={5} max={600} value={form.defaultTimeLimit} onChange={num('defaultTimeLimit')} />
        <TextField label="Questions par défaut" type="number" min={1} max={50} value={form.defaultQuestionCount} onChange={num('defaultQuestionCount')} />
        <TextField label="Temps minimal (s)" type="number" min={5} max={300} value={form.minTimeLimit} onChange={num('minTimeLimit')} />
        <TextField label="Temps maximal (s)" type="number" min={5} max={600} value={form.maxTimeLimit} onChange={num('maxTimeLimit')} />
        <TextField label="Questions maximum par partie" type="number" min={1} max={50} value={form.maxQuestionCount} onChange={num('maxQuestionCount')} />
      </div>
      <Checkbox
        checked={form.onlyValidatedQuestions}
        onChange={(e) => setForm((f) => ({ ...f, onlyValidatedQuestions: e.target.checked }))}
        label="Ne proposer aux joueurs que les questions marquées « validées »"
        hint="Recommandé dès que vos questions ont été relues par une personne compétente."
      />
      <Button type="submit" variant="gold" loading={busy}>Enregistrer</Button>
    </form>
  )
}
