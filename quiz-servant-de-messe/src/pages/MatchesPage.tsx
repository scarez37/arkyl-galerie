import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { LogIn, Plus, Swords, Users } from 'lucide-react'
import { OfflineNotice } from '@/components/layout/Guards'
import { Button } from '@/components/ui/Button'
import { ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { SelectField, TextField } from '@/components/ui/Form'
import { Card, PageTitle, Pill } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'
import { useCatalog } from '@/context/CatalogContext'
import { useToast } from '@/context/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { LEVELS, isDifficulty } from '@/lib/levels'
import type { Difficulty } from '@/lib/types'
import { createMatch, fetchMyMatches, joinMatch, type MatchMode } from '@/services/matches'

const STATUS_LABEL = { lobby: 'En attente', playing: 'En cours', finished: 'Terminé', cancelled: 'Annulé' } as const

export default function MatchesPage({ mode }: { mode: MatchMode }) {
  const { configured, user } = useAuth()
  const { categories, settings } = useCatalog()
  const toast = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const [categoryId, setCategoryId] = useState('')
  const [difficulty, setDifficulty] = useState<string>('')
  const [count, setCount] = useState(settings.defaultQuestionCount)
  const [timeLimit, setTimeLimit] = useState(settings.defaultTimeLimit)
  const [title, setTitle] = useState('')
  const [teamNames, setTeamNames] = useState<string[]>(['Équipe A', 'Équipe B'])
  const [code, setCode] = useState(() => (params.get('code') ?? '').toUpperCase())
  const [creating, setCreating] = useState(false)
  const [joining, setJoining] = useState(false)

  const recent = useAsync(fetchMyMatches, 'my-matches', configured && !!user)

  if (!configured) return <OfflineNotice feature={mode === 'duel' ? 'Le duel' : 'Le mode Équipe'} />

  const isDuel = mode === 'duel'
  const Icon = isDuel ? Swords : Users

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <PageTitle eyebrow={isDuel ? 'Duel' : 'Équipe'} title={isDuel ? 'Affrontez un adversaire' : 'Jouez en équipe'} />
        <Notice tone="gold">Un compte est nécessaire pour créer ou rejoindre un salon : les scores sont enregistrés par le serveur. <Link to="/connexion" state={{ from: `/${isDuel ? 'duel' : 'equipe'}` }} className="font-semibold underline">Se connecter</Link></Notice>
      </div>
    )
  }

  const create = async (e: FormEvent) => {
    e.preventDefault()
    setCreating(true)
    try {
      const names = isDuel ? null : teamNames.map((n) => n.trim()).filter(Boolean)
      const r = await createMatch({
        mode,
        categoryId: categoryId || null,
        difficulty: isDifficulty(difficulty) ? (difficulty as Difficulty) : null,
        questionCount: count,
        timeLimit,
        title: title.trim() || null,
        teamNames: names,
      })
      navigate(`/salon/${r.matchId}`)
    } catch (err) {
      toast.error(errorMessage(err))
      setCreating(false)
    }
  }

  const join = async (e: FormEvent) => {
    e.preventDefault()
    setJoining(true)
    try {
      const id = await joinMatch(code)
      navigate(`/salon/${id}`)
    } catch (err) {
      toast.error(errorMessage(err))
      setJoining(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <PageTitle eyebrow={isDuel ? 'Duel' : 'Équipe'} title={isDuel ? 'Affrontez un adversaire' : 'Jouez en équipe'}>
        {isDuel
          ? 'Créez un salon et partagez le code : deux joueurs, mêmes questions, le meilleur score gagne.'
          : 'Créez un salon avec 2 à 6 équipes, partagez le code, chacun choisit son équipe. Le score d’équipe est la moyenne de ses membres.'}
      </PageTitle>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <form onSubmit={create} className="card-surface space-y-4 p-6">
          <h2 className="flex items-center gap-2 font-display text-2xl font-semibold"><Icon className="h-5 w-5 text-gold-700" aria-hidden /> Créer un salon</h2>
          <TextField label="Nom du salon (facultatif)" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Catégorie" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Toutes les catégories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </SelectField>
            <SelectField label="Niveau" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="">Tous niveaux</option>
              {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.subtitle.toLowerCase()})</option>)}
            </SelectField>
            <TextField label="Nombre de questions" type="number" min={1} max={settings.maxQuestionCount} value={count} onChange={(e) => setCount(Number(e.target.value))} />
            <TextField label="Secondes par question" type="number" min={settings.minTimeLimit} max={settings.maxTimeLimit} value={timeLimit} onChange={(e) => setTimeLimit(Number(e.target.value))} />
          </div>
          {!isDuel && (
            <fieldset className="space-y-3 rounded-xl border border-night-100 p-4">
              <legend className="px-2 text-sm font-semibold">Équipes (2 à 6)</legend>
              {teamNames.map((n, i) => (
                <div key={i} className="flex items-end gap-2">
                  <div className="flex-1"><TextField label={`Équipe ${i + 1}`} value={n} maxLength={40} onChange={(e) => setTeamNames((l) => l.map((x, j) => (j === i ? e.target.value : x)))} /></div>
                  {teamNames.length > 2 && <Button variant="ghost" size="sm" aria-label={`Retirer l’équipe ${i + 1}`} onClick={() => setTeamNames((l) => l.filter((_, j) => j !== i))}>Retirer</Button>}
                </div>
              ))}
              {teamNames.length < 6 && <Button variant="outline" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setTeamNames((l) => [...l, `Équipe ${String.fromCharCode(65 + l.length)}`])}>Ajouter une équipe</Button>}
            </fieldset>
          )}
          <Button type="submit" variant="gold" size="lg" loading={creating}>Créer le salon</Button>
        </form>

        <div className="space-y-6">
          <form onSubmit={join} className="card-surface space-y-4 p-6">
            <h2 className="flex items-center gap-2 font-display text-2xl font-semibold"><LogIn className="h-5 w-5 text-gold-700" aria-hidden /> Rejoindre un salon</h2>
            <TextField label="Code du salon" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="ABC234" autoCapitalize="characters" autoComplete="off" required hint="6 caractères, communiqués par l’organisateur." className="text-center font-mono text-xl tracking-[0.3em]" />
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={joining} disabled={code.trim().length < 4}>Rejoindre</Button>
          </form>

          <Card className="space-y-3 p-6">
            <h2 className="font-display text-2xl font-semibold">Mes salons récents</h2>
            {recent.loading ? <Skeleton className="h-20" /> : recent.error ? <ErrorBox message={recent.error} onRetry={recent.reload} /> : !recent.data?.length ? (
              <p className="text-sm text-night-500">Aucun salon pour l’instant.</p>
            ) : (
              <ul className="space-y-2">
                {recent.data.map((m) => (
                  <li key={m.matchId}>
                    <Link to={`/salon/${m.matchId}`} className="flex items-center justify-between gap-2 rounded-xl border border-night-100 px-3 py-2.5 text-sm hover:border-gold-400">
                      <span className="font-semibold">{m.title || (m.mode === 'duel' ? 'Duel' : 'Équipe')} <span className="font-mono text-xs text-night-500">{m.code}</span></span>
                      <Pill className="bg-night-50 text-night-600 ring-night-200">{STATUS_LABEL[m.status]}</Pill>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
