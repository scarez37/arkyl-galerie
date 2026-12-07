import { useState } from 'react'
import { Crown, Landmark, Medal } from 'lucide-react'
import { OfflineNotice } from '@/components/layout/Guards'
import { ErrorBox, EmptyState, Notice, Skeleton } from '@/components/ui/Feedback'
import { SelectField } from '@/components/ui/Form'
import { Podium } from '@/components/game/Podium'
import { Card, Tabs } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'
import { useCatalog } from '@/context/CatalogContext'
import { useAsync } from '@/hooks/useAsync'
import { formatPercent } from '@/lib/format'
import { levelForXp } from '@/lib/progression'
import { fetchLeaderboard, fetchMyRank, fetchParishLeaderboard, type Period } from '@/services/social'

type Tab = 'all' | 'week' | 'month' | 'category' | 'parish'

export default function LeaderboardPage() {
  const { configured, user } = useAuth()
  const { categories } = useCatalog()
  const [tab, setTab] = useState<Tab>('all')
  const [categoryId, setCategoryId] = useState<string>('')
  const [parishPeriod, setParishPeriod] = useState<Period>('all')

  const period: Period = tab === 'week' ? 'week' : tab === 'month' ? 'month' : 'all'
  const cat = tab === 'category' ? categoryId || null : null
  const key = `${tab}|${cat}|${parishPeriod}`

  const board = useAsync(() => fetchLeaderboard(period, cat, 50), `lb-${key}`, configured && tab !== 'parish' && (tab !== 'category' || !!cat))
  const parishes = useAsync(() => fetchParishLeaderboard(parishPeriod), `pl-${key}`, configured && tab === 'parish')
  const mine = useAsync(() => fetchMyRank(period, cat), `mr-${key}`, configured && !!user && tab !== 'parish' && (tab !== 'category' || !!cat))

  if (!configured) return <OfflineNotice feature="Le classement" />

  const showPodium = tab !== 'parish' && !!board.data?.length

  return (
    <>
      <section className="section-night" aria-labelledby="h-lb">
        <div className="mx-auto max-w-4xl px-4 pb-0 pt-10 sm:pt-14">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.28em] text-gold-300">Classement</p>
          <h1 id="h-lb" className="font-display text-4xl font-semibold leading-tight text-white sm:text-6xl">Les meilleurs servants du quiz</h1>
          <p className="mt-3 max-w-2xl text-night-100">Les points de toutes les parties terminées sont additionnés. Seuls les pseudonymes sont affichés.</p>
          <div className="mt-6">
            <Tabs<Tab>
              label="Type de classement"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: 'all', label: 'Général' },
                { id: 'week', label: 'Semaine' },
                { id: 'month', label: 'Mois' },
                { id: 'category', label: 'Par catégorie' },
                { id: 'parish', label: 'Paroisses', icon: <Landmark className="h-4 w-4" aria-hidden /> },
              ]}
            />
          </div>
          {showPodium ? <Podium rows={board.data!} showLevel={tab === 'all'} /> : <div className="h-8" />}
        </div>
      </section>
      <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="space-y-5">
        {tab === 'category' && (
          <SelectField label="Catégorie" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">— Choisissez une catégorie —</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
        )}

        {tab === 'parish' ? (
          <>
            <SelectField label="Période" value={parishPeriod} onChange={(e) => setParishPeriod(e.target.value as Period)}>
              <option value="all">Depuis le début</option>
              <option value="month">Ce mois-ci</option>
              <option value="week">Cette semaine</option>
            </SelectField>
            <Notice>
              Seules les paroisses d’au moins <strong>2 joueurs ayant accepté</strong> d’afficher leur paroisse sont classées. Score = moyenne de points par joueur.
            </Notice>
            {parishes.loading ? <Skeleton className="h-48" /> : parishes.error ? <ErrorBox message={parishes.error} onRetry={parishes.reload} /> : !parishes.data?.length ? (
              <EmptyState title="Aucune paroisse classée pour l’instant">Les joueurs peuvent renseigner leur paroisse et accepter de l’afficher dans leur profil.</EmptyState>
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full min-w-[32rem] text-left">
                  <caption className="sr-only">Classement des paroisses</caption>
                  <thead className="bg-night-50 text-xs uppercase tracking-wider text-night-500">
                    <tr><th className="px-4 py-3">Rang</th><th className="px-4 py-3">Paroisse</th><th className="px-4 py-3">Joueurs</th><th className="px-4 py-3">Moy. pts / joueur</th><th className="px-4 py-3">Réussite</th></tr>
                  </thead>
                  <tbody>
                    {parishes.data.map((p) => (
                      <tr key={p.parish} className="border-t border-night-100">
                        <td className="px-4 py-3 font-bold">{p.rank}</td>
                        <td className="px-4 py-3 font-semibold">{p.parish}</td>
                        <td className="px-4 py-3">{p.players}</td>
                        <td className="px-4 py-3 font-display text-xl font-semibold">{p.avgPoints}</td>
                        <td className="px-4 py-3">{formatPercent(p.avgPercent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </>
        ) : tab === 'category' && !cat ? (
          <EmptyState title="Choisissez une catégorie" />
        ) : (
          <>
            {user && mine.data && (
              <Notice tone="gold" title="Votre position">
                {mine.data.rank ? (
                  <>Vous êtes <strong>{mine.data.rank}<sup>{mine.data.rank === 1 ? 'er' : 'e'}</sup></strong> sur {mine.data.totalPlayers} joueur{mine.data.totalPlayers > 1 ? 's' : ''} avec {mine.data.totalPoints} points.</>
                ) : (
                  <>Vous n’êtes pas encore classé(e) sur cette période : terminez une partie pour apparaître ici.</>
                )}
              </Notice>
            )}
            {board.loading ? <Skeleton className="h-64" /> : board.error ? <ErrorBox message={board.error} onRetry={board.reload} /> : !board.data?.length ? (
              <EmptyState title="Aucun joueur classé sur cette période">Terminez une partie pour être le premier !</EmptyState>
            ) : (
              <Card className="overflow-hidden">
                <table className="w-full text-left">
                  <caption className="sr-only">Classement des joueurs</caption>
                  <thead className="bg-night-50 text-xs uppercase tracking-wider text-night-500">
                    <tr><th className="px-3 py-3 sm:px-4">Rang</th><th className="px-3 py-3 sm:px-4">Joueur</th><th className="px-3 py-3 sm:px-4">Points</th><th className="hidden px-4 py-3 sm:table-cell">Parties</th><th className="hidden px-4 py-3 sm:table-cell">Réussite moy.</th><th className="hidden px-4 py-3 md:table-cell">Meilleur score</th></tr>
                  </thead>
                  <tbody>
                    {board.data.map((r) => (
                      <tr key={`${r.rank}-${r.pseudo}`} className={`border-t border-night-100 ${r.isMe ? 'bg-gold-50' : ''}`}>
                        <td className="px-3 py-3 sm:px-4">
                          <span className={`inline-flex h-8 w-8 items-center justify-center rounded-full font-bold ${r.rank === 1 ? 'bg-gold-400 text-night-950' : r.rank <= 3 ? 'bg-night-800 text-gold-200' : 'bg-night-50 text-night-700'}`}>
                            {r.rank === 1 ? <Crown className="h-4 w-4" aria-label="1er" /> : r.rank <= 3 ? <Medal className="h-4 w-4" aria-label={`${r.rank}e`} /> : r.rank}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-semibold sm:px-4">{r.pseudo}{r.isMe && <span className="ml-2 text-xs font-medium text-gold-700">(vous)</span>}{tab === 'all' && <span className="block text-xs font-semibold text-gold-700">Niv. {levelForXp(r.totalPoints).level} · {levelForXp(r.totalPoints).title}</span>}{r.parish && <span className="block text-xs font-normal text-night-500">{r.parish}</span>}</td>
                        <td className="px-3 py-3 font-display text-xl font-semibold sm:px-4">{r.totalPoints}</td>
                        <td className="hidden px-4 py-3 sm:table-cell">{r.gamesPlayed}</td>
                        <td className="hidden px-4 py-3 sm:table-cell">{formatPercent(r.avgPercent)}</td>
                        <td className="hidden px-4 py-3 md:table-cell">{r.bestScore}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
            <p className="text-xs text-night-500">Égalité de points : meilleure moyenne de réussite, puis moins de parties jouées.</p>
          </>
        )}
      </div>
      </div>
    </>
  )
}
