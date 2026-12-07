import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { CategoryIcon, ICON_NAMES } from '@/components/icons/Liturgical'
import { Button } from '@/components/ui/Button'
import { ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { Checkbox, SelectField, TextArea, TextField } from '@/components/ui/Form'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { Card, Pill } from '@/components/ui/Misc'
import { useCatalog } from '@/context/CatalogContext'
import { useToast } from '@/context/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { deleteAdminCategory, listAdminCategories, saveAdminCategory, type AdminCategory } from '@/services/admin'

const blank: AdminCategory = { slug: '', name: '', description: '', icon: 'bible', sortOrder: 100, isActive: true }
const slugify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)

export default function CategoriesPage() {
  const toast = useToast()
  const { reload: reloadCatalog } = useCatalog()
  const { data, loading, error, reload } = useAsync(listAdminCategories, 'admin-cats')
  const [edit, setEdit] = useState<AdminCategory | null>(null)
  const [toDelete, setToDelete] = useState<AdminCategory | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const done = () => { reload(); reloadCatalog() }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!edit) return
    setBusy(true)
    setFormError(null)
    try {
      await saveAdminCategory({ ...edit, slug: edit.slug || slugify(edit.name) })
      toast.success('Catégorie enregistrée.')
      setEdit(null)
      done()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!toDelete) return
    setBusy(true)
    try {
      await deleteAdminCategory(toDelete.id!)
      toast.success('Catégorie supprimée.')
      done()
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
        <h1 className="font-display text-4xl font-semibold">Catégories</h1>
        <Button variant="gold" icon={<Plus className="h-5 w-5" />} onClick={() => { setFormError(null); setEdit({ ...blank }) }}>Nouvelle catégorie</Button>
      </div>
      {loading ? <Skeleton className="h-64" /> : error ? <ErrorBox message={error} onRetry={reload} /> : (
        <Card className="divide-y divide-night-100">
          {data?.map((c) => (
            <div key={c.id} className="flex items-center gap-4 px-5 py-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-night-900 text-gold-300"><CategoryIcon name={c.icon} size={22} /></span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{c.name} {!c.isActive && <Pill className="ml-2 bg-night-200 text-night-700 ring-night-300">Masquée</Pill>}</p>
                <p className="truncate text-sm text-night-500">{c.description}</p>
              </div>
              <Button variant="ghost" size="sm" icon={<Pencil className="h-4 w-4" />} onClick={() => { setFormError(null); setEdit(c) }}>Modifier</Button>
              <Button variant="ghost" size="sm" className="text-wine-700" aria-label={`Supprimer ${c.name}`} icon={<Trash2 className="h-4 w-4" />} onClick={() => setToDelete(c)} />
            </div>
          ))}
        </Card>
      )}

      <Modal open={!!edit} title={edit?.id ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={() => setEdit(null)}>
        {edit && (
          <form onSubmit={save} className="space-y-4">
            {formError && <Notice tone="warn">{formError}</Notice>}
            <TextField label="Nom" required value={edit.name} maxLength={120} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <TextField label="Identifiant (slug)" value={edit.slug} maxLength={60} placeholder={slugify(edit.name)} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} hint="Lettres minuscules, chiffres et tirets. Laissez vide pour le générer." />
            <TextArea label="Description" value={edit.description} maxLength={500} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Icône" value={edit.icon} onChange={(e) => setEdit({ ...edit, icon: e.target.value })}>
                {ICON_NAMES.map((n) => <option key={n} value={n}>{n}</option>)}
              </SelectField>
              <TextField label="Ordre d’affichage" type="number" value={edit.sortOrder} onChange={(e) => setEdit({ ...edit, sortOrder: Number(e.target.value) })} />
            </div>
            <Checkbox checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} label="Catégorie visible par les joueurs" />
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setEdit(null)}>Annuler</Button>
              <Button type="submit" variant="gold" loading={busy}>Enregistrer</Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog open={!!toDelete} busy={busy} title="Supprimer cette catégorie ?" confirmLabel="Supprimer" onCancel={() => setToDelete(null)} onConfirm={remove}>
        « {toDelete?.name} » — la suppression est refusée si des questions y sont rattachées : déplacez-les d’abord, ou masquez simplement la catégorie.
      </ConfirmDialog>
    </div>
  )
}
