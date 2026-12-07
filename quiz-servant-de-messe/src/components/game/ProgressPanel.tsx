import { Link } from 'react-router-dom'
import { Flame, Play, Trophy, Zap, Gamepad2 } from 'lucide-react'
import { LevelRing } from '@/components/game/LevelRing'
import { Objectives } from '@/components/game/Objectives'
import { XpBar } from '@/components/game/XpBar'
import { LinkButton } from '@/components/ui/Button'
import { ErrorBox, Skeleton } from '@/components/ui/Feedback'
import { useAuth } from '@/context/AuthContext'
import { useAsync } from '@/hooks/useAsync'
import { useCountUp } from '@/hooks/useCountUp'
import { levelForXp } from '@/lib/progression'
import { fetchProgress } from '@/services/progress'
import { fetchMyRank } from '@/services/social'

function Tile({ icon, label, value, hint, accent = false }: { icon: React.ReactNode; label: string; value: React.ReactNode; hint?: string; accent?: boolean }) {
  return (
    <div className="glass p-4">
      <div className="flex items-center justify-between">
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-night-300">{label}</p>
        <span className={`flex h-9 w-9 items-center justify-center rounded-full ${accent ? 'bg-gold-400/20 text-gold-300 ring-1 ring-gold-400/40' : 'bg-white/10 text-night-100'}`}>{icon}</span>
      </div>
      <p className="mt-2 font-display text-4xl font-semibold leading-none text-white tabular-nums">{value}</p>
      {hint && <p className="mt-1.5 text-xs text-night-300">{hint}</p>}
    </div>
  )
}

/**
 * Tableau de bord du joueur : niveau, XP, série, rang et défis.
 * Tout vient du serveur (get_my_progress, get_my_rank) ; rien n'est calculé ni mémorisé dans le navigateur.
 */
export function ProgressPanel({ compact = false }: { compact?: boolean }) {
  const { profile } = useAuth()
  const progress = useAsync(fetchProgress, 'my-progress')
  const rank = useAsync(() => fetchMyRank('all', null), 'my-rank-panel')
  const xp = progress.data?.xp ?? 0
  const shownXp = useCountUp(xp)
  const lv = levelForXp(xp)

  if (progress.loading) return <Skeleton className="h-96 rounded-3xl" />
  if (progress.error) return <ErrorBox message={progress.error} onRetry={progress.reload} />
  const p = progress.data!

  return (
    <div className="section-night overflow-hidden rounded-3xl p-5 shadow-lift sm:p-8">
      <div className="grid items-center gap-6 lg:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold-300">Mon parcours</p>
          <h2 className="mt-2 font-display text-4xl font-semibold leading-[1.08] text-white sm:text-5xl">
            Bonjour, {profile?.pseudo ?? 'servant'}.
            <br />
            Niveau {lv.level} : <span className="gold-text">{lv.title}</span>
          </h2>
          <p className="mt-3 max-w-xl text-night-100">
            {p.gamesPlayed === 0
              ? 'Terminez votre première partie pour gagner vos premiers XP.'
              : lv.isMax
                ? 'Vous avez atteint le niveau le plus élevé. Continuez à servir et à apprendre !'
                : `Encore ${lv.remaining} XP pour devenir « ${lv.next?.title} ».`}
          </p>
          <div className="mt-5 max-w-xl">
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-night-200">
              <span>Niveau {lv.level}</span>
              <span className="tabular-nums">{lv.isMax ? `${lv.xp} XP` : `${lv.into} / ${(lv.ceiling ?? 0) - lv.floor} XP`}</span>
              <span>{lv.next ? `Niveau ${lv.next.level}` : 'Max'}</span>
            </div>
            <XpBar percent={lv.percent} label={`Progression vers le niveau suivant : ${lv.percent} %`} />
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <LinkButton to="/jouer" variant="gold" size="lg" icon={<Play className="h-5 w-5" />}>
              {p.playedToday ? 'Rejouer' : 'Jouer maintenant'}
            </LinkButton>
            {!compact && (
              <Link to="/classement" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-6 font-semibold text-white backdrop-blur transition hover:bg-white/20">
                <Trophy className="h-5 w-5" aria-hidden /> Voir le classement
              </Link>
            )}
          </div>
        </div>
        <div className="mx-auto hidden lg:block">
          <LevelRing level={lv.level} percent={lv.percent} size={190} />
        </div>
        <div className="mx-auto lg:hidden">
          <LevelRing level={lv.level} percent={lv.percent} size={132} />
        </div>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile accent icon={<Zap className="h-4 w-4" aria-hidden />} label="XP total" value={shownXp} hint={p.weekPoints > 0 ? `+${p.weekPoints} cette semaine` : 'Aucun point cette semaine'} />
        <Tile icon={<Trophy className="h-4 w-4" aria-hidden />} label="Rang général" value={rank.data?.rank ? `#${rank.data.rank}` : '—'} hint={rank.data ? `sur ${rank.data.totalPlayers} joueur${rank.data.totalPlayers > 1 ? 's' : ''}` : undefined} />
        <Tile accent icon={<Flame className="h-4 w-4" aria-hidden />} label="Série" value={`${p.streak} j`} hint={p.streak === 0 ? 'Jouez aujourd’hui pour la lancer' : p.playedToday ? 'Série en cours — bravo !' : 'Jouez avant minuit (UTC) pour la garder'} />
        <Tile icon={<Gamepad2 className="h-4 w-4" aria-hidden />} label="Parties" value={p.gamesPlayed} hint={p.bestStreak > 1 ? `Meilleure série : ${p.bestStreak} jours` : 'Parties terminées'} />
      </div>

      <div className="mt-6">
        <Objectives items={p.objectives} dark />
      </div>
    </div>
  )
}
