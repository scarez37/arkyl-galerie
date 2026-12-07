import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, Copy, Crown, DoorOpen, Loader2, Play, Trophy } from 'lucide-react'
import { OfflineNotice } from '@/components/layout/Guards'
import { Button, LinkButton } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/Modal'
import { ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { Card, LevelBadge, PageTitle, Pill, ProgressBar } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'
import { useCatalog } from '@/context/CatalogContext'
import { useToast } from '@/context/ToastContext'
import { errorMessage } from '@/lib/errors'
import { chooseTeam, fetchMatch, leaveMatch, startMatch, watchMatch, type MatchState } from '@/services/matches'

export default function RoomPage() {
  const { matchId = '' } = useParams()
  const { configured } = useAuth()
  const { categoryById } = useCatalog()
  const toast = useToast()
  const navigate = useNavigate()

  const [match, setMatch] = useState<MatchState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const previousStatus = useRef<string | null>(null)
  const refreshing = useRef(false)

  const refresh = useCallback(async () => {
    if (refreshing.current) return
    refreshing.current = true
    try {
      const m = await fetchMatch(matchId)
      setMatch(m)
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      refreshing.current = false
    }
  }, [matchId])

  useEffect(() => {
    if (!configured) return
    void refresh()
    return watchMatch(matchId, () => void refresh())
  }, [configured, matchId, refresh])

  // Quand l'organisateur lance la partie, chacun est emmené vers sa propre partie
  useEffect(() => {
    if (!match) return
    if (previousStatus.current === 'lobby' && match.status === 'playing' && match.myGameId) {
      toast.info('La partie commence !')
      navigate(`/partie/${match.myGameId}`)
    }
    previousStatus.current = match.status
  }, [match, navigate, toast])

  if (!configured) return <OfflineNotice feature="Le salon" />
  if (error && !match) return <div className="mx-auto max-w-xl space-y-4 px-4 py-16"><ErrorBox message={error} onRetry={refresh} /><LinkButton to="/jouer" variant="primary">Retour</LinkButton></div>
  if (!match) return <Skeleton className="mx-auto mt-10 h-72 max-w-3xl" />

  if (match.status === 'cancelled') {
    return (
      <div className="mx-auto max-w-xl space-y-4 px-4 py-16">
        <Notice tone="warn" title="Salon annulé">L’organisateur a quitté le salon avant le début de la partie.</Notice>
        <LinkButton to={match.mode === 'team' ? '/equipe' : '/duel'} variant="primary">Retour</LinkButton>
      </div>
    )
  }

  const isTeam = match.mode === 'team'
  const myPlayer = match.players.find((p) => p.isMe)
  const joinUrl = `${window.location.origin}/${isTeam ? 'equipe' : 'duel'}?code=${match.code}`
  const cat = categoryById(match.categoryId)

  const run = async (label: string, fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(label)
    try {
      await fn()
      await refresh()
      after?.()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.info(`Code du salon : ${match.code}`)
    }
  }

  const start = () => run('start', () => startMatch(match.id), () => toast.success('Partie lancée !'))
  const leave = async () => {
    setConfirmLeave(false)
    await run('leave', () => leaveMatch(match.id), () => navigate(isTeam ? '/equipe' : '/duel'))
  }

  const ranking = [...match.players].sort((a, b) => b.score - a.score)
  const teamsRanked = [...match.teams].sort((a, b) => b.avgScore - a.avgScore || b.totalScore - a.totalScore)

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10">
      <PageTitle eyebrow={isTeam ? 'Équipe' : 'Duel'} title={match.title || (isTeam ? 'Match par équipes' : 'Duel')}>
        {cat?.name ?? 'Toutes catégories'} · {match.questionCount} questions · {match.timeLimitSeconds} s par question {match.difficulty && <LevelBadge level={match.difficulty} className="ml-2" />}
      </PageTitle>

      {match.status === 'lobby' && (
        <Card className="space-y-4 p-6 text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-night-500">Code du salon</p>
          <p className="font-mono text-5xl font-bold tracking-[0.35em] text-night-900" aria-label={`Code : ${match.code.split('').join(' ')}`}>{match.code}</p>
          <Button variant="outline" onClick={copy} icon={copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}>{copied ? 'Lien copié' : 'Copier le lien d’invitation'}</Button>
          <p className="flex items-center justify-center gap-2 text-sm text-night-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> En attente des joueurs… la page se met à jour toute seule.</p>
        </Card>
      )}

      {isTeam && match.teams.length > 0 && (
        <section aria-labelledby="h-teams" className="grid gap-4 sm:grid-cols-2">
          <h2 id="h-teams" className="sr-only">Équipes</h2>
          {(match.status === 'finished' ? teamsRanked : match.teams).map((t, i) => {
            const members = match.players.filter((p) => p.teamId === t.id)
            const mine = match.myTeamId === t.id
            return (
              <Card key={t.id} className={`space-y-3 p-5 ${mine ? 'ring-2 ring-gold-500' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-2xl font-semibold">{match.status === 'finished' && i === 0 && <Crown className="mr-1 inline h-5 w-5 text-gold-600" aria-label="Équipe gagnante" />}{t.name}</h3>
                  {match.status !== 'lobby' && <Pill className="bg-night-900 text-gold-300 ring-gold-500/40">moy. {t.avgScore} · total {t.totalScore}</Pill>}
                </div>
                <ul className="space-y-1 text-sm">
                  {members.length === 0 ? <li className="text-night-400">Aucun joueur</li> : members.map((p) => <li key={p.pseudo} className="flex justify-between"><span className={p.isMe ? 'font-semibold' : ''}>{p.pseudo}{p.isMe && ' (vous)'}</span>{match.status !== 'lobby' && <span>{p.score} pts</span>}</li>)}
                </ul>
                {match.status === 'lobby' && !mine && (
                  <Button size="sm" variant="outline" loading={busy === `team-${t.id}`} onClick={() => run(`team-${t.id}`, () => chooseTeam(match.id, t.id))}>Rejoindre cette équipe</Button>
                )}
                {mine && <Pill className="bg-gold-50 text-gold-800 ring-gold-200">Votre équipe</Pill>}
              </Card>
            )
          })}
        </section>
      )}

      <section aria-labelledby="h-players">
        <h2 id="h-players" className="mb-3 font-display text-2xl font-semibold">{match.status === 'finished' ? 'Résultats' : 'Joueurs'} ({match.players.length})</h2>
        <Card className="divide-y divide-night-100">
          {(match.status === 'lobby' ? match.players : ranking).map((p, i) => (
            <div key={p.pseudo} className="space-y-2 px-5 py-3.5">
              <div className="flex items-center gap-3">
                {match.status === 'finished' ? <span className={`flex h-8 w-8 items-center justify-center rounded-full font-bold ${i === 0 ? 'bg-gold-400 text-night-950' : 'bg-night-50'}`}>{i === 0 ? <Trophy className="h-4 w-4" aria-label="1er" /> : i + 1}</span> : null}
                <span className="flex-1 font-semibold">{p.pseudo}{p.isMe && <span className="ml-2 text-xs font-medium text-gold-700">(vous)</span>}{p.isHost && <span className="ml-2 text-xs text-night-500">organisateur</span>}</span>
                {match.status !== 'lobby' && <span className="font-display text-xl font-semibold">{p.score} pts</span>}
                {match.status === 'playing' && <Pill className={p.finished ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-night-50 text-night-600 ring-night-200'}>{p.finished ? 'Terminé' : 'En cours'}</Pill>}
              </div>
              {match.status === 'playing' && <ProgressBar value={p.answered} max={match.questionCount} label={`Progression de ${p.pseudo}`} tone="night" />}
            </div>
          ))}
        </Card>
      </section>

      {match.status === 'lobby' && match.isHost && (
        <div className="space-y-2">
          <Button variant="gold" size="lg" icon={<Play className="h-5 w-5" />} loading={busy === 'start'} onClick={start}>Lancer la partie</Button>
          <p className="text-sm text-night-500">{isTeam ? 'Chaque joueur doit avoir choisi son équipe ; au moins deux équipes doivent avoir des joueurs.' : 'Il faut deux joueurs pour lancer un duel.'}</p>
        </div>
      )}
      {match.status === 'lobby' && !match.isHost && <Notice>L’organisateur lancera la partie. Vous serez emmené(e) automatiquement vers vos questions.</Notice>}

      {match.status === 'playing' && match.myGameId && !myPlayer?.finished && (
        <LinkButton to={`/partie/${match.myGameId}`} variant="gold" size="lg" icon={<Play className="h-5 w-5" />}>Jouer mes questions</LinkButton>
      )}
      {match.status === 'playing' && myPlayer?.finished && <Notice tone="gold">Vous avez terminé. Le classement final s’affichera quand tous les joueurs auront fini.</Notice>}
      {match.status === 'finished' && <Notice tone="gold">Match terminé. {isTeam ? 'L’équipe gagnante est celle dont les membres ont la meilleure moyenne.' : 'Le meilleur score gagne.'}</Notice>}

      {match.status === 'lobby' && (
        <Button variant="ghost" icon={<DoorOpen className="h-4 w-4" />} onClick={() => setConfirmLeave(true)}>Quitter le salon</Button>
      )}
      {match.status !== 'lobby' && <p className="text-sm"><Link to="/profil" className="font-semibold text-gold-700 underline">Mes statistiques</Link></p>}

      <ConfirmDialog open={confirmLeave} title="Quitter le salon ?" confirmLabel="Quitter" onCancel={() => setConfirmLeave(false)} onConfirm={leave}>
        {match.isHost ? 'En tant qu’organisateur, si vous quittez, le salon sera annulé pour tous les joueurs.' : 'Vous pourrez le rejoindre à nouveau avec le code tant que la partie n’a pas commencé.'}
      </ConfirmDialog>
    </div>
  )
}
