import { useState } from 'react'
import { History, Search } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { SelectField, TextField } from '@/components/ui/Form'
import { Card, Pill } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'
import { useAsync } from '@/hooks/useAsync'
import { formatDate } from '@/lib/format'
import { listAudit, type AuditEntry } from '@/services/admin'

const PAGE = 50

const ENTITIES: [string, string][] = [
  ['', 'Tout'],
  ['question', 'Questions'],
  ['answer_options', 'Propositions de réponse'],
  ['category', 'Catégories'],
  ['competition', 'Compétitions'],
  ['news', 'Actualités'],
  ['settings', 'Réglages'],
  ['profiles', 'Joueurs et rôles'],
]

const FIELD_LABELS: Record<string, string> = {
  statement: 'Énoncé',
  explanation: 'Explication',
  reference: 'Référence',
  reference_verified: 'Référence vérifiée',
  validation_status: 'Statut de validation',
  validation_note: 'Note de validation',
  local_adaptation: 'Usage local',
  is_active: 'Active',
  is_demo: 'Démonstration',
  is_published: 'Publiée',
  difficulty: 'Niveau',
  type: 'Type',
  category_id: 'Catégorie',
  name: 'Nom',
  description: 'Description',
  title: 'Titre',
  body: 'Texte',
  points_correct: 'Points par bonne réponse',
  speed_bonus_max: 'Bonus de rapidité maximal',
  only_validated_questions: 'Questions validées uniquement',
}

const show = (v: unknown): string => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))

interface Option { op: string; label: string; is_correct: boolean; avant?: { label: string; is_correct: boolean } }

function Details({ e }: { e: AuditEntry }) {
  const c = e.changes
  if (!c) return null
  const options = Array.isArray(c.options) ? (c.options as Option[]) : null
  const fields = Object.entries(c).filter(([k, v]) => k !== 'options' && v && typeof v === 'object' && 'avant' in (v as object))
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer font-semibold text-night-600">Voir le détail</summary>
      <div className="mt-2 space-y-2 rounded-xl bg-night-50 p-3 text-night-800">
        {options && (
          <ul className="space-y-1">
            {options.map((o, i) => (
              <li key={i}>
                <strong>{o.op === 'ajout' ? 'Ajout' : o.op === 'retrait' ? 'Retrait' : 'Modification'}</strong> : « {o.label} » — {o.is_correct ? 'bonne réponse' : 'mauvaise réponse'}
                {o.avant && <span className="text-night-500"> (avant : « {o.avant.label} », {o.avant.is_correct ? 'bonne' : 'mauvaise'})</span>}
              </li>
            ))}
          </ul>
        )}
        {fields.length > 0 && (
          <ul className="space-y-1">
            {fields.map(([k, v]) => {
              const d = v as { avant: unknown; apres: unknown }
              return (
                <li key={k}>
                  <strong>{FIELD_LABELS[k] ?? k}</strong> : <span className="text-night-500">{show(d.avant)}</span> → {show(d.apres)}
                </li>
              )
            })}
          </ul>
        )}
        {!options && fields.length === 0 && (
          <pre className="overflow-x-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(c, null, 2)}</pre>
        )}
      </div>
    </details>
  )
}

export default function JournalPage() {
  const { isSuperAdmin } = useAuth()
  const [entity, setEntity] = useState('')
  const [search, setSearch] = useState('')
  const [applied, setApplied] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const { data, loading, error, reload } = useAsync(
    () => listAudit({ entity, search: applied, limit }),
    `audit-${entity}-${applied}-${limit}`,
    isSuperAdmin,
  )

  if (!isSuperAdmin) {
    return (
      <EmptyState title="Réservé au SUPER_ADMIN">
        Le journal des actions n’est consultable que par le compte administrateur principal.
      </EmptyState>
    )
  }

  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl font-semibold">Journal des actions</h1>
      <Notice tone="info" title="Historique en lecture seule">
        Chaque création, modification ou suppression de question, de réponse, de catégorie, de compétition, d’actualité ou de réglage, ainsi que chaque changement de rôle, suspension ou remise à zéro de pseudonyme, est enregistré avec son auteur. Personne ne peut modifier ni effacer ce journal depuis le site. Les modifications faites directement dans le SQL Editor de Supabase n’y figurent pas.
      </Notice>
      <form className="grid gap-3 sm:grid-cols-[14rem_1fr_auto] sm:items-end" onSubmit={(ev) => { ev.preventDefault(); setApplied(search); setLimit(PAGE) }} role="search">
        <SelectField label="Type d’action" value={entity} onChange={(ev) => { setEntity(ev.target.value); setLimit(PAGE) }}>
          {ENTITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </SelectField>
        <TextField label="Rechercher (texte ou auteur)" value={search} onChange={(ev) => setSearch(ev.target.value)} />
        <Button type="submit" variant="primary" icon={<Search className="h-4 w-4" />}>Chercher</Button>
      </form>

      {loading && !data ? <Skeleton className="h-64" /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? (
        <EmptyState title="Aucune entrée" />
      ) : (
        <>
          <ol className="space-y-3" aria-label="Entrées du journal">
            {data.map((e) => (
              <li key={e.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-night-500">
                    <History className="h-4 w-4" aria-hidden />
                    <time dateTime={e.at}>{formatDate(e.at, true)}</time>
                    <span>·</span>
                    <span className="font-semibold text-night-700">{e.actorPseudo ?? 'Inconnu'}</span>
                    {e.actorRole && <Pill className="bg-night-50 text-night-600 ring-night-200">{e.actorRole === 'super_admin' ? 'Super admin' : 'Admin'}</Pill>}
                  </div>
                  <p className="mt-1 font-semibold text-night-900">{e.summary}</p>
                  <Details e={e} />
                </Card>
              </li>
            ))}
          </ol>
          {data.length >= limit && (
            <div className="text-center">
              <Button variant="outline" loading={loading} onClick={() => setLimit((n) => n + PAGE)}>Voir plus</Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
