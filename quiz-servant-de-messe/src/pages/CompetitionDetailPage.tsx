import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Play } from 'lucide-react'
import { OfflineNotice } from '@/components/layout/Guards'
import { Button, LinkButton } from '@/components/ui/Button'
import { EmptyState, ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { Card, LevelBadge, PageTitle, Pill } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'
import { useCatalog } from '@/context/CatalogContext'
import { useToast } from '@/context/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatDuration } from '@/lib/format'
import { startSoloGame } from '@/services/play'
import { fetchCompetitionParishRanking, fetchCompetitionRanking, fetchCompetitions } from '@/services/social'

export default function CompetitionDetailPage() {
  const { id = '' } = useParams()
  const { configured, user } = useAuth()
  const { settings } = useCatalog()
  const toast = useToast()
  const navigate = useNavigate()
  const [starting, setStarting] = useState(false)

  const list = useAsync(fetchCompetitions, 'competitions', configured)
  const ranking = useAsync(() => fetchCompetitionRanking(id), `cr-${id}`, configured)
  const parishes = useAsync(() => fetchCompetitionParishRanking(id), `cp-${id}`, configured)

  if (!configured) return <OfflineNotice feature="Le championnat" />
  const comp = list.data?.find((c) => c.id === id)

  const start = async () => {
    if (!comp) return
    setStarting(true)
    try {
      const s = await startSoloGame(
        { categoryId: comp.categoryId, difficulty: comp.difficulty, questionCount: comp.questionCount, timeLimit: comp.timeLimitSeconds, competitionId: comp.id },
        settings,
        true,
      )
      navigate(`/partie/${s.gameId}`)
    } catch (e) {
      toast.error(errorMessage(e))
      setStarting(false)
    }
  }

  if (list.loading) return <Skeleton className="mx-auto mt-10 h-72 max-w-4xl" />
  if (list.error) return <div className="mx-auto max-w-3xl px-4 py-10"><ErrorBox message={list.error} onRetry={list.reload} /></div>
  if (!comp) {
    return <div className="mx-auto max-w-xl px-4 py-16"><EmptyState title="Championnat introuvable" action={<LinkButton to="/championnat">Tous les championnats</LinkButton>} /></div>
  }

  const attemptsLeft = comp.maxAttempts - comp.myAttempts
  const canPlay = comp.state === 'live' && !!user && attemptsLeft > 0

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10">
      <Link to="/championnat" className="inline-flex items-center gap-1 text-sm font-semibold text-night-600 hover:text-night-900"><ArrowLeft className="h-4 w-4" aria-hidden /> Tous les championnats</Link>
      <PageTitle eyebrow="Championnat" title={comp.title}>{comp.description}</PageTitle>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Pill className={comp.state === 'live' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-night-50 text-night-600 ring-night-200'}>{comp.state === 'live' ? 'En cours' : comp.state === 'upcoming' ? 'À venir' : 'Terminé'}</Pill>
          <span>{formatDate(comp.startsAt, true)} → {formatDate(comp.endsAt, true)}</span>
          <span>· {comp.questionCount} questions · {comp.timeLimitSeconds} s par question</span>
          {comp.difficulty && <LevelBadge level={comp.difficulty} />}
        </div>
        <p className="text-sm text-night-600">
          Règle : <strong>{comp.maxAttempts} tentative{comp.maxAttempts > 1 ? 's' : ''}</strong>, mêmes questions pour tous. Le classement retient votre <strong>meilleur score</strong>, puis le temps total le plus court. Vos tentatives : {comp.myAttempts}/{comp.maxAttempts}.
        </p>
        {!user && comp.state === 'live' && <Notice tone="gold">Connectez-vous pour participer. <Link to="/connexion" state={{ from: `/championnat/${comp.id}` }} className="font-semibold underline">Connexion</Link></Notice>}
        {comp.state === 'upcoming' && <Notice>Ce championnat commence le {formatDate(comp.startsAt, true)}.</Notice>}
        {comp.state === 'live' && user && attemptsLeft <= 0 && <Notice>Vous avez utilisé toutes vos tentatives.</Notice>}
        {canPlay && <Button variant="gold" size="lg" icon={<Play className="h-5 w-5" />} loading={starting} onClick={start}>Commencer une tentative</Button>}
      </Card>

      <section aria-labelledby="h-rk">
        <h2 id="h-rk" className="mb-3 font-display text-3xl font-semibold">Classement individuel</h2>
        {ranking.loading ? <Skeleton className="h-40" /> : ranking.error ? <ErrorBox message={ranking.error} onRetry={ranking.reload} /> : !ranking.data?.length ? <EmptyState title="Aucun résultat pour l’instant" /> : (
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left">
              <caption className="sr-only">Classement du championnat</caption>
              <thead className="bg-night-50 text-xs uppercase tracking-wider text-night-500"><tr><th className="px-4 py-3">Rang</th><th className="px-4 py-3">Joueur</th><th className="px-4 py-3">Meilleur score</th><th className="px-4 py-3">Temps</th><th className="px-4 py-3">Tentatives</th></tr></thead>
              <tbody>
                {ranking.data.map((r) => (
                  <tr key={`${r.rank}-${r.pseudo}`} className={`border-t border-night-100 ${r.isMe ? 'bg-gold-50' : ''}`}>
                    <td className="px-4 py-3 font-bold">{r.rank}</td>
                    <td className="px-4 py-3 font-semibold">{r.pseudo}{r.isMe && <span className="ml-2 text-xs text-gold-700">(vous)</span>}{r.parish && <span className="block text-xs font-normal text-night-500">{r.parish}</span>}</td>
                    <td className="px-4 py-3 font-display text-xl font-semibold">{r.bestScore}</td>
                    <td className="px-4 py-3">{formatDuration(r.bestTimeMs)}</td>
                    <td className="px-4 py-3">{r.attempts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      <section aria-labelledby="h-par">
        <h2 id="h-par" className="mb-3 font-display text-3xl font-semibold">Classement des paroisses</h2>
        {parishes.loading ? <Skeleton className="h-32" /> : parishes.error ? <ErrorBox message={parishes.error} onRetry={parishes.reload} /> : !parishes.data?.length ? (
          <EmptyState title="Aucune paroisse classée">Une paroisse est classée à partir de 2 joueurs ayant accepté d’afficher leur paroisse.</EmptyState>
        ) : (
          <Card className="divide-y divide-night-100">
            {parishes.data.map((p) => (
              <div key={p.parish} className="flex items-center gap-4 px-5 py-3.5">
                <span className="w-8 font-bold">{p.rank}</span>
                <span className="flex-1 font-semibold">{p.parish}<span className="block text-xs font-normal text-night-500">{p.players} joueurs</span></span>
                <span className="font-display text-xl font-semibold">{p.avgBestScore} <span className="text-sm text-night-500">pts en moyenne</span></span>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  )
}
