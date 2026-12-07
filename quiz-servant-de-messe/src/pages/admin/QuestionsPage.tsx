import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button, LinkButton } from '@/components/ui/Button'
import { EmptyState, ErrorBox, Skeleton } from '@/components/ui/Feedback'
import { SelectField, TextField } from '@/components/ui/Form'
import { ConfirmDialog } from '@/components/ui/Modal'
import { Card, LevelBadge, Pill } from '@/components/ui/Misc'
import { useCatalog } from '@/context/CatalogContext'
import { useToast } from '@/context/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { LEVELS } from '@/lib/levels'
import { deleteAdminQuestion, listAdminQuestions, setQuestionActive, type AdminQuestion } from '@/services/admin'
import { listAdminCategories } from '@/services/admin'

const PAGE = 40
const TYPE = { single: 'Choix unique', multiple: 'Choix multiples', true_false: 'Vrai / Faux' } as const

export default function QuestionsPage() {
  const toast = useToast()
  const { reload: reloadCatalog } = useCatalog()
  const questions = useAsync(listAdminQuestions, 'admin-questions')
  const cats = useAsync(listAdminCategories, 'admin-cats')
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState('')
  const [level, setLevel] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const [toDelete, setToDelete] = useState<AdminQuestion | null>(null)
  const [busy, setBusy] = useState(false)

  const catName = useMemo(() => new Map((cats.data ?? []).map((c) => [c.id!, c.name])), [cats.data])

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase()
    return (questions.data ?? []).filter(
      (q) =>
        (!s || q.statement.toLowerCase().includes(s)) &&
        (!cat || q.categoryId === cat) &&
        (!level || q.difficulty === level) &&
        (!status ||
          (status === 'a_valider' && q.validationStatus === 'a_valider') ||
          (status === 'valide' && q.validationStatus === 'valide') ||
          (status === 'inactive' && !q.isActive) ||
          (status === 'local' && q.localAdaptation) ||
          (status === 'sans_ref' && (!q.reference || !q.referenceVerified))),
    )
  }, [questions.data, search, cat, level, status])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE))
  const current = Math.min(page, pageCount - 1)
  const rows = filtered.slice(current * PAGE, current * PAGE + PAGE)

  const toggle = async (q: AdminQuestion) => {
    try {
      await setQuestionActive(q.id!, !q.isActive)
      toast.success(q.isActive ? 'Question désactivée : elle n’est plus proposée aux joueurs.' : 'Question réactivée.')
      questions.reload()
      reloadCatalog()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const remove = async () => {
    if (!toDelete) return
    setBusy(true)
    try {
      await deleteAdminQuestion(toDelete.id!)
      toast.success('Question supprimée.')
      setToDelete(null)
      questions.reload()
      reloadCatalog()
    } catch (e) {
      toast.error(errorMessage(e))
      setToDelete(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl font-semibold">Questions</h1>
        <LinkButton to="/admin/questions/nouvelle" variant="gold" icon={<Plus className="h-5 w-5" />}>Nouvelle question</LinkButton>
      </div>

      <div className="card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <TextField label="Rechercher dans l’énoncé" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0) }} />
        <SelectField label="Catégorie" value={cat} onChange={(e) => { setCat(e.target.value); setPage(0) }}>
          <option value="">Toutes</option>
          {(cats.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
        <SelectField label="Niveau" value={level} onChange={(e) => { setLevel(e.target.value); setPage(0) }}>
          <option value="">Tous</option>
          {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </SelectField>
        <SelectField label="État" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}>
          <option value="">Tous</option>
          <option value="a_valider">À valider</option>
          <option value="valide">Validées</option>
          <option value="sans_ref">Référence manquante ou non vérifiée</option>
          <option value="local">Usage local à confirmer</option>
          <option value="inactive">Désactivées</option>
        </SelectField>
      </div>

      {questions.loading ? <Skeleton className="h-72" /> : questions.error ? <ErrorBox message={questions.error} onRetry={questions.reload} /> : rows.length === 0 ? (
        <EmptyState title="Aucune question ne correspond" />
      ) : (
        <>
          <p className="text-sm text-night-500">{filtered.length} question{filtered.length > 1 ? 's' : ''}</p>
          <Card className="divide-y divide-night-100">
            {rows.map((q) => (
              <div key={q.id} className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center ${q.isActive ? '' : 'bg-night-50/60'}`}>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Link to={`/admin/questions/${q.id}`} className="block font-medium leading-snug text-night-900 hover:text-gold-700">{q.statement}</Link>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <LevelBadge level={q.difficulty} />
                    <Pill className="bg-night-50 text-night-600 ring-night-200">{catName.get(q.categoryId) ?? 'Catégorie ?'}</Pill>
                    <Pill className="bg-night-50 text-night-600 ring-night-200">{TYPE[q.type]}</Pill>
                    <Pill className={q.validationStatus === 'valide' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-gold-50 text-gold-800 ring-gold-200'}>{q.validationStatus === 'valide' ? 'Validée' : 'À valider'}</Pill>
                    {(!q.reference || !q.referenceVerified) && <Pill className="bg-wine-50 text-wine-800 ring-wine-200">{q.reference ? 'Référence à vérifier' : 'Sans référence'}</Pill>}
                    {q.localAdaptation && <Pill className="bg-wine-50 text-wine-800 ring-wine-200">Usage local</Pill>}
                    {q.isDemo && <Pill className="bg-night-50 text-night-600 ring-night-200">Démo</Pill>}
                    {!q.isActive && <Pill className="bg-night-200 text-night-700 ring-night-300">Désactivée</Pill>}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <LinkButton to={`/admin/questions/${q.id}`} variant="ghost" size="sm" icon={<Pencil className="h-4 w-4" />}>Modifier</LinkButton>
                  <Button variant="ghost" size="sm" icon={q.isActive ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} onClick={() => toggle(q)}>{q.isActive ? 'Désactiver' : 'Réactiver'}</Button>
                  <Button variant="ghost" size="sm" className="text-wine-700" aria-label="Supprimer la question" icon={<Trash2 className="h-4 w-4" />} onClick={() => setToDelete(q)} />
                </div>
              </div>
            ))}
          </Card>
          {pageCount > 1 && (
            <nav className="flex items-center justify-center gap-3" aria-label="Pagination">
              <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Précédent</Button>
              <span className="text-sm text-night-600">Page {current + 1} / {pageCount}</span>
              <Button variant="outline" size="sm" disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)}>Suivant</Button>
            </nav>
          )}
        </>
      )}

      <ConfirmDialog open={!!toDelete} busy={busy} title="Supprimer cette question ?" confirmLabel="Supprimer définitivement" onCancel={() => setToDelete(null)} onConfirm={remove}>
        <p className="font-medium text-night-900">« {toDelete?.statement} »</p>
        <p className="mt-2">Suppression définitive. Si la question a déjà été jouée, le serveur la refusera : <strong>désactivez-la</strong> plutôt, elle disparaîtra pour les joueurs sans perdre l’historique.</p>
      </ConfirmDialog>
    </div>
  )
}
