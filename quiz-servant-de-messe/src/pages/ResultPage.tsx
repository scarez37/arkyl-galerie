import { Link, useLocation, useParams } from 'react-router-dom'
import { Award, BarChart3, Clock, PartyPopper, RotateCcw, Swords, Trophy, UserPlus, WifiOff, Zap } from 'lucide-react'
import { XpBar } from '@/components/game/XpBar'
import { ReviewList } from '@/components/quiz/ReviewList'
import { LinkButton } from '@/components/ui/Button'
import { ErrorBox, Notice, Spinner } from '@/components/ui/Feedback'
import { Card, ProgressBar, Stat } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'
import { useCatalog } from '@/context/CatalogContext'
import { useAsync } from '@/hooks/useAsync'
import { formatDuration, formatPercent } from '@/lib/format'
import { levelName } from '@/lib/levels'
import { levelForXp } from '@/lib/progression'
import { loadResult } from '@/services/play'
import { fetchProgress } from '@/services/progress'

function verdict(percent: number): { title: string; text: string } {
  if (percent >= 90) return { title: 'Excellent !', text: 'Vous maîtrisez très bien ce sujet. Essayez un niveau supérieur.' }
  if (percent >= 70) return { title: 'Très bien !', text: 'De solides connaissances. Relisez les explications des questions manquées.' }
  if (percent >= 50) return { title: 'Bon début !', text: 'Vous progressez. Relisez les corrections et rejouez pour consolider.' }
  return { title: 'Courage !', text: 'Chaque partie est une occasion d’apprendre. Lisez attentivement les explications puis rejouez.' }
}

export default function ResultPage() {
  const { gameId = '' } = useParams()
  const { categoryById } = useCatalog()
  const { guest } = useAuth()
  const { data, loading, error, reload } = useAsync(() => loadResult(gameId), gameId)
  const justFinished = !!(useLocation().state as { justFinished?: boolean } | null)?.justFinished
  // Un invité joue sur le serveur mais n'est pas classé : ni XP, ni classement, ni statistiques
  const ranked = !!data?.official && !guest
  // XP et niveau : toujours lus sur le serveur, et seulement pour une partie officielle d'un compte
  const progress = useAsync(fetchProgress, `xp-${gameId}`, ranked)

  if (loading) return <Spinner label="Chargement de votre résultat…" />
  if (error || !data)
    return (
      <div className="mx-auto max-w-xl space-y-4 px-4 py-16">
        <ErrorBox message={error ?? 'Résultat introuvable.'} onRetry={reload} />
        <p className="text-sm text-night-600">
          Si la partie n’est pas terminée, vous pouvez la <Link className="font-semibold text-gold-700 underline" to={`/partie/${gameId}`}>reprendre ici</Link>.
        </p>
        <LinkButton to="/jouer" variant="primary">Nouvelle partie</LinkButton>
      </div>
    )

  const { summary: s, review } = data
  const v = verdict(s.percent)
  const categoryName = data.categoryName ?? categoryById(data.categoryId)?.name ?? 'Toutes catégories'
  const replayQuery = new URLSearchParams()
  if (data.categoryId) replayQuery.set('categorie', data.categoryId)
  if (data.difficulty) replayQuery.set('niveau', data.difficulty)

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10">
      <section className="hero-bg relative overflow-hidden rounded-3xl p-8 text-center text-white shadow-lift">
        <Award className="mx-auto h-12 w-12 text-gold-300" aria-hidden />
        <h1 className="mt-3 font-display text-4xl font-semibold sm:text-5xl">{v.title}</h1>
        <p className="mx-auto mt-2 max-w-md text-night-100">{v.text}</p>
        <p className="mt-6 font-display text-6xl font-semibold text-gold-300">
          {s.score}
          <span className="ml-2 text-2xl text-night-200">/ {s.maxScore} pts</span>
        </p>
        <p className="mt-2 text-sm text-night-200">{categoryName} · {levelName(data.difficulty)}</p>
        <p
          className={`mx-auto mt-4 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold ${
            ranked ? 'bg-emerald-500/20 text-emerald-200' : 'bg-gold-500/20 text-gold-200'
          }`}
        >
          {guest ? (
            <>Partie sans compte — calculée par le serveur, non classée</>
          ) : data.official ? (
            <>Score officiel — enregistré par le serveur</>
          ) : (
            <>
              <WifiOff className="h-4 w-4" aria-hidden /> Démonstration : score non enregistré, non officiel
            </>
          )}
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-4" aria-label="Résumé">
        <Stat label="Bonnes réponses" value={s.correctCount} hint={`sur ${s.questionCount}`} />
        <Stat label="Mauvaises réponses" value={s.wrongCount} />
        <Stat label="Réussite" value={formatPercent(s.percent)} />
        <Stat label="Temps total" value={<span className="inline-flex items-center gap-1 text-2xl"><Clock className="h-5 w-5 text-gold-700" aria-hidden />{formatDuration(s.totalTimeMs)}</span>} />
      </section>
      <ProgressBar value={s.percent} label={`Réussite : ${formatPercent(s.percent)}`} />

      {ranked && progress.data && (() => {
        const now = levelForXp(progress.data.xp)
        // Valable seulement juste après la partie : avant cette partie, le joueur avait (XP actuels − points de la partie)
        const before = levelForXp(progress.data.xp - s.score)
        const levelUp = justFinished && now.level > before.level
        return (
          <section className="section-night overflow-hidden rounded-3xl p-6 shadow-lift sm:p-8" aria-label="Expérience gagnée">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-2 font-display text-4xl font-semibold text-white">
                <Zap className="h-7 w-7 text-gold-300" aria-hidden /> +{s.score} XP
              </p>
              <p className="text-sm text-night-200">Niveau {now.level} · <span className="font-semibold text-gold-300">{now.title}</span> · {now.xp} XP au total</p>
            </div>
            {levelUp && (
              <p className="mt-4 flex animate-pop items-center gap-2 rounded-xl bg-gold-400/15 p-3 font-semibold text-gold-200 ring-1 ring-gold-400/50" role="status">
                <PartyPopper className="h-5 w-5 shrink-0" aria-hidden /> Nouveau niveau atteint : {now.level} — {now.title} !
              </p>
            )}
            <div className="mt-4">
              <XpBar percent={now.percent} label={`Progression vers le niveau suivant : ${now.percent} %`} />
              <p className="mt-2 text-xs text-night-200">
                {now.isMax ? 'Niveau maximal atteint.' : `Encore ${now.remaining} XP pour devenir « ${now.next?.title} ».`}
              </p>
            </div>
          </section>
        )
      })()}

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <LinkButton to={`/jouer${replayQuery.size ? `?${replayQuery}` : ''}#solo`} variant="gold" size="lg" icon={<RotateCcw className="h-5 w-5" />}>
          Rejouer
        </LinkButton>
        {ranked && (
          <LinkButton to="/classement" variant="primary" size="lg" icon={<Trophy className="h-5 w-5" />}>
            Voir le classement
          </LinkButton>
        )}
        {s.matchId && (
          <LinkButton to={`/salon/${s.matchId}`} variant="primary" size="lg" icon={<Swords className="h-5 w-5" />}>
            Retour au salon
          </LinkButton>
        )}
        {s.competitionId && (
          <LinkButton to={`/championnat/${s.competitionId}`} variant="primary" size="lg" icon={<Trophy className="h-5 w-5" />}>
            Classement du championnat
          </LinkButton>
        )}
        {ranked && (
          <LinkButton to="/profil" variant="outline" size="lg" icon={<BarChart3 className="h-5 w-5" />}>
            Mes statistiques
          </LinkButton>
        )}
      </div>

      {guest && (
        <Notice tone="gold" title="Cette partie n’est pas enregistrée dans un compte">
          <p>Pour garder vos scores, apparaître au classement et gagner des XP, des badges et des défis, créez un compte gratuit : c’est rapide et il n’y a aucune publicité.</p>
          <LinkButton to="/inscription" variant="primary" className="mt-3" icon={<UserPlus className="h-5 w-5" />}>Créer un compte gratuit</LinkButton>
        </Notice>
      )}
      {!data.official && (
        <Notice tone="gold">
          Pour enregistrer vos scores, apparaître au classement et gagner des récompenses, il faut un compte et un projet relié au serveur.
        </Notice>
      )}

      <section aria-labelledby="h-corr">
        <h2 id="h-corr" className="mb-4 font-display text-3xl font-semibold">Correction détaillée</h2>
        {review.length === 0 ? <Card className="p-5 text-night-600">Aucune question à afficher.</Card> : <ReviewList items={review} />}
      </section>
    </div>
  )
}
