import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { Checkbox, TextArea, TextField } from '@/components/ui/Form'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { Card, Pill } from '@/components/ui/Misc'
import { useToast } from '@/context/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { deleteAdminNews, listAdminNews, saveAdminNews, type AdminNews } from '@/services/admin'

export default function NewsPage() {
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(listAdminNews, 'admin-news')
  const [edit, setEdit] = useState<AdminNews | null>(null)
  const [toDelete, setToDelete] = useState<AdminNews | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!edit) return
    setBusy(true)
    setFormError(null)
    try {
      await saveAdminNews(edit)
      toast.success('Actualité enregistrée.')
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
      await deleteAdminNews(toDelete.id)
      toast.success('Actualité supprimée.')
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
        <h1 className="font-display text-4xl font-semibold">Actualités</h1>
        <Button variant="gold" icon={<Plus className="h-5 w-5" />} onClick={() => { setFormError(null); setEdit({ title: '', body: '', isPublished: true }) }}>Nouvelle actualité</Button>
      </div>
      {loading ? <Skeleton className="h-48" /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="Aucune actualité">Les actualités publiées apparaissent sur la page d’accueil.</EmptyState> : (
        <Card className="divide-y divide-night-100">
          {data.map((n) => (
            <div key={n.id} className="flex items-start gap-4 px-5 py-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{n.title} {!n.isPublished && <Pill className="ml-2 bg-night-200 text-night-700 ring-night-300">Brouillon</Pill>}</p>
                <p className="text-xs text-night-500">{formatDate(n.publishedAt)}</p>
                <p className="mt-1 line-clamp-2 text-sm text-night-600">{n.body}</p>
              </div>
              <Button variant="ghost" size="sm" icon={<Pencil className="h-4 w-4" />} onClick={() => { setFormError(null); setEdit(n) }}>Modifier</Button>
              <Button variant="ghost" size="sm" className="text-wine-700" aria-label={`Supprimer ${n.title}`} icon={<Trash2 className="h-4 w-4" />} onClick={() => setToDelete(n)} />
            </div>
          ))}
        </Card>
      )}
      <Modal open={!!edit} title={edit?.id ? 'Modifier l’actualité' : 'Nouvelle actualité'} onClose={() => setEdit(null)}>
        {edit && (
          <form onSubmit={save} className="space-y-4">
            {formError && <Notice tone="warn">{formError}</Notice>}
            <TextField label="Titre" required value={edit.title} maxLength={140} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            <TextArea label="Texte" required value={edit.body} maxLength={2000} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
            <Checkbox checked={edit.isPublished} onChange={(e) => setEdit({ ...edit, isPublished: e.target.checked })} label="Publiée sur la page d’accueil" />
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setEdit(null)}>Annuler</Button>
              <Button type="submit" variant="gold" loading={busy}>Enregistrer</Button>
            </div>
          </form>
        )}
      </Modal>
      <ConfirmDialog open={!!toDelete} busy={busy} title="Supprimer cette actualité ?" confirmLabel="Supprimer" onCancel={() => setToDelete(null)} onConfirm={remove}>« {toDelete?.title} »</ConfirmDialog>
    </div>
  )
}
