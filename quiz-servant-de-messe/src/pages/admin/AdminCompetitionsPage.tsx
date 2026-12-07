import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { Checkbox, SelectField, TextArea, TextField } from '@/components/ui/Form'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { Card, Pill } from '@/components/ui/Misc'
import { useCatalog } from '@/context/CatalogContext'
import { useToast } from '@/context/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { formatDate, fromLocalInput, toLocalInput } from '@/lib/format'
import { LEVELS } from '@/lib/levels'
import type { Difficulty } from '@/lib/types'
import { deleteAdminCompetition, listAdminCompetitions, saveAdminCompetition, type AdminCompetition } from '@/services/admin'

const blank = (): AdminCompetition => {
  const start = new Date(Date.now() + 3600_000)
  const end = new Date(Date.now() + 7 * 86400_000)
  return {
    title: '', description: '', categoryId: null, difficulty: null, questionCount: 10, timeLimitSeconds: 20,
    startsAt: start.toISOString(), endsAt: end.toISOString(), maxAttempts: 1, isPublished: false,
  }
}

export default function AdminCompetitionsPage() {
  const toast = useToast()
  const { categories, settings } = useCatalog()
  const { data, loading, error, reload } = useAsync(listAdminCompetitions, 'admin-competitions')
  const [edit, setEdit] = useState<AdminCompetition | null>(null)
  const [redraw, setRedraw] = useState(false)
  const [toDelete, setToDelete] = useState<AdminCompetition | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!edit) return
    if (new Date(edit.endsAt) <= new Date(edit.startsAt)) return setFormError('La date de fin doit être postérieure à la date de début.')
    setBusy(true)
    setFormError(null)
    try {
      const r = await saveAdminCompetition(edit, redraw)
      toast.success('Compétition enregistrée.')
      if (r.unvalidatedQuestions > 0) toast.info(`${r.unvalidatedQuestions} question(s) tirée(s) ne sont pas encore « validées » : faites-les relire avant d’ouvrir la compétition.`)
      setEdit(null)
      reload()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!toDelete?.id) return
    setBusy(true)
    try {
      await deleteAdminCompetition(toDelete.id)
      toast.success('Compétition supprimée.')
      reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setToDelete(null)
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl font-semibold">Compétitions</h1>
        <Button variant="gold" icon={<Plus className="h-5 w-5" />} onClick={() => { setFormError(null); setRedraw(false); setEdit(blank()) }}>Nouvelle compétition</Button>
      </div>
      <Notice>Les questions sont tirées au sort par le serveur à l’enregistrement, puis <strong>verrouillées dès qu’une partie a été jouée</strong> : tous les participants répondent aux mêmes questions.</Notice>
      {loading ? <Skeleton className="h-48" /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="Aucune compétition" /> : (
        <Card className="divide-y divide-night-100">
          {data.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{c.title} <Pill className={c.isPublished ? 'ml-2 bg-emerald-50 text-emerald-800 ring-emerald-200' : 'ml-2 bg-night-200 text-night-700 ring-night-300'}>{c.isPublished ? 'Publiée' : 'Brouillon'}</Pill>{c.hasGames && <Pill className="ml-2 bg-gold-50 text-gold-800 ring-gold-200">Verrouillée</Pill>}</p>
                <p className="text-sm text-night-500">{formatDate(c.startsAt, true)} → {formatDate(c.endsAt, true)} · {c.questionCount} questions</p>
              </div>
              {c.isPublished && <Link to={`/championnat/${c.id}`} className="text-sm font-semibold text-gold-700 underline">Voir</Link>}
              <Button variant="ghost" size="sm" icon={<Pencil className="h-4 w-4" />} onClick={() => { setFormError(null); setRedraw(false); setEdit(c) }}>Modifier</Button>
              <Button variant="ghost" size="sm" className="text-wine-700" aria-label={`Supprimer ${c.title}`} icon={<Trash2 className="h-4 w-4" />} onClick={() => setToDelete(c)} />
            </div>
          ))}
        </Card>
      )}

      <Modal open={!!edit} title={edit?.id ? 'Modifier la compétition' : 'Nouvelle compétition'} onClose={() => setEdit(null)}>
        {edit && (
          <form onSubmit={save} className="space-y-4">
            {formError && <Notice tone="warn">{formError}</Notice>}
            {edit.hasGames && <Notice tone="gold">Des parties ont déjà été jouées : les règles et les questions sont verrouillées. Seuls le titre, la description et la publication peuvent changer.</Notice>}
            <TextField label="Titre" required value={edit.title} maxLength={120} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            <TextArea label="Description" value={edit.description} maxLength={1000} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Catégorie" disabled={edit.hasGames} value={edit.categoryId ?? ''} onChange={(e) => setEdit({ ...edit, categoryId: e.target.value || null })}>
                <option value="">Toutes</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </SelectField>
              <SelectField label="Niveau" disabled={edit.hasGames} value={edit.difficulty ?? ''} onChange={(e) => setEdit({ ...edit, difficulty: (e.target.value || null) as Difficulty | null })}>
                <option value="">Tous</option>
                {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </SelectField>
              <TextField label="Nombre de questions" type="number" min={1} max={50} disabled={edit.hasGames} value={edit.questionCount} onChange={(e) => setEdit({ ...edit, questionCount: Number(e.target.value) })} />
              <TextField label="Secondes par question" type="number" min={5} max={600} disabled={edit.hasGames} value={edit.timeLimitSeconds} onChange={(e) => setEdit({ ...edit, timeLimitSeconds: Number(e.target.value) })} hint={`Réglage par défaut : ${settings.defaultTimeLimit} s`} />
              <TextField label="Début" type="datetime-local" required disabled={edit.hasGames} value={toLocalInput(edit.startsAt)} onChange={(e) => e.target.value && setEdit({ ...edit, startsAt: fromLocalInput(e.target.value) })} />
              <TextField label="Fin" type="datetime-local" required disabled={edit.hasGames} value={toLocalInput(edit.endsAt)} onChange={(e) => e.target.value && setEdit({ ...edit, endsAt: fromLocalInput(e.target.value) })} />
              <TextField label="Tentatives par joueur" type="number" min={1} max={20} disabled={edit.hasGames} value={edit.maxAttempts} onChange={(e) => setEdit({ ...edit, maxAttempts: Number(e.target.value) })} />
            </div>
            <Checkbox checked={edit.isPublished} onChange={(e) => setEdit({ ...edit, isPublished: e.target.checked })} label="Publiée (visible par les joueurs)" />
            {edit.id && !edit.hasGames && <Checkbox checked={redraw} onChange={(e) => setRedraw(e.target.checked)} label="Tirer de nouvelles questions" hint="Sinon, les questions déjà tirées sont conservées." />}
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setEdit(null)}>Annuler</Button>
              <Button type="submit" variant="gold" loading={busy}>Enregistrer</Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog open={!!toDelete} busy={busy} title="Supprimer cette compétition ?" confirmLabel="Supprimer" onCancel={() => setToDelete(null)} onConfirm={remove}>
        « {toDelete?.title} » — refusé si des parties ont été jouées (dépubliez-la plutôt).
      </ConfirmDialog>
    </div>
  )
}
