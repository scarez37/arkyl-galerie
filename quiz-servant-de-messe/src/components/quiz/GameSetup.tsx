import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Check, Clock, Play, ShieldCheck, UserRound, WifiOff } from 'lucide-react'
import { CategoryArt } from '@/components/art/CategoryArt'
import { CategoryIcon } from '@/components/icons/Liturgical'
import { Button } from '@/components/ui/Button'
import { ErrorBox, Notice } from '@/components/ui/Feedback'
import { Spinner } from '@/components/ui/Feedback'
import { Card } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'
import { useCatalog } from '@/context/CatalogContext'
import { useToast } from '@/context/ToastContext'
import { LOCAL_BANK_ENABLED } from '@/lib/config'
import { errorMessage } from '@/lib/errors'
import { LEVELS, isDifficulty } from '@/lib/levels'
import type { Difficulty } from '@/lib/types'
import { startSoloGame } from '@/services/play'

const COUNT_CHOICES = [5, 10, 15, 20]

export function GameSetup() {
  const { categories, settings, loading, error, reload, fromServer } = useCatalog()
  const { user, guest, configured, signInAsGuest } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const [categoryId, setCategoryId] = useState<string | null>(() => params.get('categorie'))
  const [difficulty, setDifficulty] = useState<Difficulty | null>(() => {
    const d = params.get('niveau')
    return isDifficulty(d) ? d : null
  })
  const [count, setCount] = useState<number>(settings.defaultQuestionCount)
  const [timeLimit, setTimeLimit] = useState<number>(settings.defaultTimeLimit)
  const [starting, setStarting] = useState<'official' | 'guest' | 'demo' | null>(null)

  const available = useMemo(() => {
    const pool = categories.filter((c) => !categoryId || c.id === categoryId || c.slug === categoryId)
    return pool.reduce((sum, c) => sum + (difficulty ? c.counts[difficulty] : c.total), 0)
  }, [categories, categoryId, difficulty])

  const countChoices = COUNT_CHOICES.filter((n) => n <= settings.maxQuestionCount)
  const effectiveCount = Math.min(count, Math.max(available, 0), settings.maxQuestionCount)

  /** official : compte connecté · guest : invité (partie sur le serveur, jamais classée) · demo : banque embarquée hors ligne */
  const start = async (mode: 'official' | 'guest' | 'demo') => {
    setStarting(mode)
    try {
      const onServer = mode !== 'demo'
      if (mode === 'guest') await signInAsGuest()
      const cat = categories.find((c) => c.id === categoryId || c.slug === categoryId)
      // Hors ligne, l'identifiant d'une catégorie est son « slug » (la banque embarquée ne connaît pas les identifiants du serveur)
      const config = {
        categoryId: onServer ? (cat?.id ?? null) : (cat?.slug ?? null),
        difficulty,
        questionCount: effectiveCount,
        timeLimit,
      }
      const session = await startSoloGame(config, settings, onServer)
      navigate(`/partie/${session.gameId}`)
    } catch (e) {
      toast.error(errorMessage(e))
      setStarting(null)
    }
  }

  if (loading) return <Spinner label="Chargement des catégories…" />
  if (error) return <ErrorBox message={error} onRetry={reload} />

  const online = configured && !!user
  // Visiteur ou invité (avec un projet Supabase) : jeu possible sans compte, sur le serveur, sans classement
  const visitor = configured && !user
  const canStart = available > 0

  return (
    <div className="space-y-8">
      <section aria-labelledby="h-cat">
        <h2 id="h-cat" className="mb-3 font-display text-2xl font-semibold">1. Catégorie</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <ChoiceCard selected={categoryId === null} onClick={() => setCategoryId(null)} title="Toutes les catégories" subtitle="Un mélange de tout" icon={<CategoryIcon name="croix" size={22} />} />
          {categories.map((c) => (
            <ChoiceCard
              key={c.id}
              selected={categoryId === c.id || categoryId === c.slug}
              onClick={() => setCategoryId(c.id)}
              title={c.name}
              subtitle={`${c.total} question${c.total > 1 ? 's' : ''}`}
              icon={<CategoryIcon name={c.icon} size={22} />}
              artSlug={c.slug}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="h-lvl">
        <h2 id="h-lvl" className="mb-3 font-display text-2xl font-semibold">2. Niveau</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <ChoiceCard selected={difficulty === null} onClick={() => setDifficulty(null)} title="Tous niveaux" subtitle="Mélange" />
          {LEVELS.map((l) => (
            <ChoiceCard key={l.id} selected={difficulty === l.id} onClick={() => setDifficulty(l.id)} title={l.name} subtitle={l.subtitle} />
          ))}
        </div>
        {difficulty && <p className="mt-2 text-sm text-night-600">{LEVELS.find((l) => l.id === difficulty)?.description}</p>}
      </section>

      <section aria-labelledby="h-opt" className="grid gap-6 sm:grid-cols-2">
        <div>
          <h2 id="h-opt" className="mb-3 font-display text-2xl font-semibold">3. Nombre de questions</h2>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="h-opt">
            {countChoices.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={count === n}
                onClick={() => setCount(n)}
                className={`min-h-12 min-w-14 rounded-xl border-2 px-4 text-lg font-semibold transition ${count === n ? 'border-gold-500 bg-gold-50 text-night-900' : 'border-night-200 bg-white text-night-700 hover:border-gold-400'}`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <div>
          <h2 className="mb-3 font-display text-2xl font-semibold">4. Temps par question</h2>
          <label htmlFor="timer" className="flex items-center gap-3 text-night-700">
            <Clock className="h-5 w-5 text-gold-700" aria-hidden />
            <input
              id="timer"
              type="range"
              min={settings.minTimeLimit}
              max={settings.maxTimeLimit}
              step={5}
              value={timeLimit}
              onChange={(e) => setTimeLimit(Number(e.target.value))}
              className="h-2 flex-1 accent-gold-600"
            />
            <span className="w-14 text-right font-display text-2xl font-semibold tabular-nums text-night-900">{timeLimit} s</span>
          </label>
          <p className="mt-1 text-xs text-night-500">Plus la réponse est rapide, plus le bonus (jusqu’à {settings.speedBonusMax} points) est élevé.</p>
        </div>
      </section>

      <Card className="space-y-4 p-5">
        <p className="text-night-700">
          <strong className="font-display text-xl text-night-900">{effectiveCount}</strong> question{effectiveCount > 1 ? 's' : ''} ·{' '}
          {available} disponible{available > 1 ? 's' : ''} avec ces choix · {timeLimit} s par question · {settings.pointsCorrect} pts par bonne réponse + bonus rapidité
        </p>
        {!canStart && <Notice tone="warn">Aucune question n’est disponible avec ces choix. Essayez un autre niveau ou une autre catégorie.</Notice>}

        {visitor && (
          <Notice tone="gold" title="Jouez sans compte, ou connectez-vous pour enregistrer vos scores">
            Sans compte, la partie se joue bien sur le serveur, mais elle <strong>n’est pas classée</strong> : pas de classement, pas d’XP, pas de badges. Un compte gratuit enregistre vos scores et vos progrès.
          </Notice>
        )}
        {!configured && (
          <Notice tone="gold" title="Mode démonstration hors ligne">
            Le score est calculé dans votre navigateur : il n’est <strong>pas enregistré</strong> et n’est <strong>pas officiel</strong>.
          </Notice>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          {online && (
            <Button variant="gold" size="lg" icon={<ShieldCheck className="h-5 w-5" />} disabled={!canStart} loading={starting === 'official'} onClick={() => start('official')}>
              Jouer (score enregistré)
            </Button>
          )}
          {visitor && (
            <Link to="/connexion" state={{ from: '/jouer' }} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-gold-400 to-gold-600 px-7 font-semibold text-night-950 shadow-card hover:from-gold-300 hover:to-gold-500">
              <ShieldCheck className="h-5 w-5" aria-hidden /> Se connecter pour un score officiel
            </Link>
          )}
          {visitor && (
            <Button variant="outline" size="lg" icon={<UserRound className="h-5 w-5" />} disabled={!canStart} loading={starting === 'guest'} onClick={() => start('guest')}>
              {guest ? 'Continuer sans compte (non classé)' : 'Jouer sans compte (non classé)'}
            </Button>
          )}
          {(!configured || (online && LOCAL_BANK_ENABLED)) && (
            <Button
              variant={online ? 'outline' : 'gold'}
              size="lg"
              icon={online ? <WifiOff className="h-5 w-5" /> : <Play className="h-5 w-5" />}
              disabled={!canStart}
              loading={starting === 'demo'}
              onClick={() => start('demo')}
            >
              {online ? 'Jouer en démonstration (non enregistré)' : 'Commencer à jouer'}
            </Button>
          )}
        </div>
        {!fromServer && <p className="text-xs text-night-500">Questions embarquées dans l’application (démonstration, à valider).</p>}
      </Card>
    </div>
  )
}

function ChoiceCard({
  selected,
  onClick,
  title,
  subtitle,
  icon,
  artSlug,
}: {
  selected: boolean
  onClick: () => void
  title: string
  subtitle: string
  icon?: React.ReactNode
  artSlug?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`relative flex min-h-16 items-center gap-3 rounded-2xl border-2 p-3 text-left transition hover:-translate-y-0.5 ${
        selected ? 'border-gold-500 bg-gold-50 shadow-card' : 'border-night-200 bg-white hover:border-gold-400'
      }`}
    >
      {artSlug ? (
        <CategoryArt slug={artSlug} className="h-12 w-[4.5rem] shrink-0 rounded-lg ring-1 ring-night-900/10" />
      ) : (
        icon && <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${selected ? 'bg-night-900 text-gold-300' : 'bg-night-50 text-night-700'}`}>{icon}</span>
      )}
      <span className="min-w-0 pr-6">
        <span className="block font-semibold leading-tight text-night-900">{title}</span>
        <span className="block text-sm text-night-500">{subtitle}</span>
      </span>
      {selected && <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-gold-500 text-white" aria-hidden><Check className="h-3 w-3" strokeWidth={3} /></span>}
    </button>
  )
}
