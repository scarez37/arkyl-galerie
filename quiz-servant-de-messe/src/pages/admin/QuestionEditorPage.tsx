import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ErrorBox, Notice, Spinner } from '@/components/ui/Feedback'
import { Checkbox, SelectField, TextArea, TextField } from '@/components/ui/Form'
import { Card } from '@/components/ui/Misc'
import { useCatalog } from '@/context/CatalogContext'
import { useToast } from '@/context/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { LEVELS } from '@/lib/levels'
import type { QuestionType } from '@/lib/types'
import { validateQuestion } from '@/lib/questionValidation'
import { getAdminQuestion, listAdminCategories, saveAdminQuestion, type AdminQuestion } from '@/services/admin'

const blank = (categoryId: string): AdminQuestion => ({
  categoryId,
  type: 'single',
  difficulty: 'debutant',
  statement: '',
  explanation: '',
  reference: '',
  referenceVerified: false,
  validationStatus: 'a_valider',
  validationNote: '',
  localAdaptation: false,
  isDemo: false,
  isActive: true,
  options: [
    { label: '', isCorrect: true },
    { label: '', isCorrect: false },
    { label: '', isCorrect: false },
    { label: '', isCorrect: false },
  ],
})

const TRUE_FALSE = [
  { label: 'Vrai', isCorrect: true },
  { label: 'Faux', isCorrect: false },
]

export default function QuestionEditorPage() {
  const { id } = useParams()
  const isNew = !id || id === 'nouvelle'
  const navigate = useNavigate()
  const toast = useToast()
  const { reload: reloadCatalog } = useCatalog()
  const cats = useAsync(listAdminCategories, 'admin-cats')
  const loaded = useAsync(() => getAdminQuestion(id!), `admin-q-${id}`, !isNew)
  const [q, setQ] = useState<AdminQuestion | null>(null)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  useEffect(() => {
    if (isNew && cats.data && !q) setQ(blank(cats.data[0]?.id ?? ''))
  }, [isNew, cats.data, q])
  useEffect(() => {
    if (loaded.data) setQ(loaded.data)
  }, [loaded.data])

  if (cats.loading || (!isNew && loaded.loading) || !q) {
    if (cats.error || loaded.error) return <ErrorBox message={(cats.error || loaded.error)!} onRetry={() => { cats.reload(); loaded.reload() }} />
    return <Spinner />
  }

  const set = <K extends keyof AdminQuestion>(k: K, v: AdminQuestion[K]) => setQ((cur) => (cur ? { ...cur, [k]: v } : cur))

  const changeType = (t: QuestionType) => {
    setQ((cur) => {
      if (!cur) return cur
      if (t === 'true_false') return { ...cur, type: t, options: TRUE_FALSE.map((o) => ({ ...o })) }
      if (cur.type === 'true_false') return { ...blank(cur.categoryId), ...cur, type: t, options: blank(cur.categoryId).options }
      // single → multiple : on garde les propositions mais on demande de recocher
      return { ...cur, type: t }
    })
  }

  const setCorrect = (i: number, checked: boolean) =>
    setQ((cur) => {
      if (!cur) return cur
      const options = cur.options.map((o, j) => (cur.type === 'multiple' ? (j === i ? { ...o, isCorrect: checked } : o) : { ...o, isCorrect: j === i }))
      return { ...cur, options }
    })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs = validateQuestion(q)
    setErrors(errs)
    if (errs.length) return window.scrollTo({ top: 0, behavior: 'smooth' })
    setBusy(true)
    try {
      await saveAdminQuestion({ ...q, referenceVerified: q.referenceVerified && !!q.reference.trim() })
      reloadCatalog()
      toast.success('Question enregistrée.')
      navigate('/admin/questions')
    } catch (err) {
      setErrors([errorMessage(err)])
      window.scrollTo({ top: 0, behavior: 'smooth' })
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <Link to="/admin/questions" className="inline-flex items-center gap-1 text-sm font-semibold text-night-600 hover:text-night-900"><ArrowLeft className="h-4 w-4" aria-hidden /> Questions</Link>
      <h1 className="font-display text-4xl font-semibold">{isNew ? 'Nouvelle question' : 'Modifier la question'}</h1>

      {errors.length > 0 && (
        <div role="alert" className="rounded-xl border border-wine-200 bg-wine-50 p-4 text-sm text-wine-900">
          <p className="font-semibold">À corriger avant d’enregistrer :</p>
          <ul className="mt-1 list-disc pl-5">{errors.map((er) => <li key={er}>{er}</li>)}</ul>
        </div>
      )}

      <Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField label="Catégorie" required value={q.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
            {(cats.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
          <SelectField label="Niveau" value={q.difficulty} onChange={(e) => set('difficulty', e.target.value as AdminQuestion['difficulty'])}>
            {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.subtitle.toLowerCase()})</option>)}
          </SelectField>
          <SelectField label="Type de question" value={q.type} onChange={(e) => changeType(e.target.value as QuestionType)}>
            <option value="single">Choix unique</option>
            <option value="multiple">Choix multiples</option>
            <option value="true_false">Vrai / Faux</option>
          </SelectField>
        </div>
        <TextArea label="Énoncé" required value={q.statement} onChange={(e) => set('statement', e.target.value)} maxLength={600} hint="Une question claire, sans piège de formulation." />
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="font-display text-2xl font-semibold">Propositions</h2>
        <p className="text-sm text-night-600">
          {q.type === 'multiple' ? 'Cochez toutes les bonnes réponses (au moins deux, et au moins une mauvaise).' : 'Sélectionnez l’unique bonne réponse.'}
        </p>
        <ul className="space-y-2">
          {q.options.map((o, i) => (
            <li key={i} className="flex items-center gap-3">
              <input
                type={q.type === 'multiple' ? 'checkbox' : 'radio'}
                name="correct"
                checked={o.isCorrect}
                onChange={(e) => setCorrect(i, e.target.checked)}
                className="h-5 w-5 shrink-0 accent-emerald-600"
                aria-label={`Proposition ${i + 1} : bonne réponse`}
              />
              <input
                value={o.label}
                disabled={q.type === 'true_false'}
                onChange={(e) => set('options', q.options.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                maxLength={300}
                placeholder={`Proposition ${i + 1}`}
                aria-label={`Texte de la proposition ${i + 1}`}
                className="min-h-12 flex-1 rounded-xl border-2 border-night-200 px-4 focus:border-gold-500 focus:outline-none focus:ring-4 focus:ring-gold-200/60 disabled:bg-night-50"
              />
              {q.type !== 'true_false' && q.options.length > 2 && (
                <Button variant="ghost" size="sm" aria-label={`Retirer la proposition ${i + 1}`} icon={<Trash2 className="h-4 w-4" />} onClick={() => set('options', q.options.filter((_, j) => j !== i))} />
              )}
            </li>
          ))}
        </ul>
        {q.type !== 'true_false' && q.options.length < (q.type === 'single' ? 6 : 8) && (
          <Button variant="outline" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => set('options', [...q.options, { label: '', isCorrect: false }])}>Ajouter une proposition</Button>
        )}
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="font-display text-2xl font-semibold">Explication et source</h2>
        <TextArea label="Explication pédagogique" required value={q.explanation} onChange={(e) => set('explanation', e.target.value)} maxLength={1500} hint="Affichée après la réponse : expliquez le pourquoi, pas seulement la solution." />
        <TextField label="Référence officielle" value={q.reference} onChange={(e) => set('reference', e.target.value)} maxLength={300} hint="Ex. : PGMR n° 120 ; Catéchisme n° 1324 ; Mt 26, 26-28. Ne jamais inventer : laissez vide si vous ne savez pas." />
        <Checkbox
          checked={q.referenceVerified && !!q.reference.trim()}
          disabled={!q.reference.trim()}
          onChange={(e) => set('referenceVerified', e.target.checked)}
          label="J’ai vérifié cette référence dans le texte officiel"
          hint="Tant que ce n’est pas coché, les joueurs voient « Référence proposée — à vérifier »."
        />
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="font-display text-2xl font-semibold">Validation et publication</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Statut de validation" value={q.validationStatus} onChange={(e) => set('validationStatus', e.target.value as AdminQuestion['validationStatus'])}>
            <option value="a_valider">À valider (relecture par une personne compétente)</option>
            <option value="valide">Validée</option>
          </SelectField>
        </div>
        {q.validationStatus === 'valide' && !(q.referenceVerified && q.reference.trim()) && (
          <Notice tone="gold">Une question « validée » devrait avoir une référence vérifiée. Ce n’est pas bloquant, mais c’est recommandé.</Notice>
        )}
        <TextArea label="Note de validation (interne)" value={q.validationNote} onChange={(e) => set('validationNote', e.target.value)} hint="Qui a relu ? Quel point reste à confirmer ?" />
        <Checkbox checked={q.localAdaptation} onChange={(e) => set('localAdaptation', e.target.checked)} label="La réponse peut dépendre d’un usage local (diocèse, pays, paroisse)" hint="Les joueurs verront « Usage local : à confirmer auprès de votre curé »." />
        <Checkbox checked={q.isDemo} onChange={(e) => set('isDemo', e.target.checked)} label="Question de démonstration" />
        <Checkbox checked={q.isActive} onChange={(e) => set('isActive', e.target.checked)} label="Question active (proposée aux joueurs)" />
      </Card>

      <div className="flex gap-3">
        <Button type="submit" variant="gold" size="lg" loading={busy}>Enregistrer</Button>
        <Button variant="outline" size="lg" onClick={() => navigate('/admin/questions')}>Annuler</Button>
      </div>
    </form>
  )
}
