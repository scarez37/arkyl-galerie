import { EmptyState, ErrorBox, Skeleton } from '@/components/ui/Feedback'
import { Card, LevelBadge } from '@/components/ui/Misc'
import { useAsync } from '@/hooks/useAsync'
import { formatDate, formatDuration } from '@/lib/format'
import { listAdminResults } from '@/services/admin'

const MODE = { solo: 'Solo', duel: 'Duel', team: 'Équipe', competition: 'Championnat' } as const

export default function ResultsPage() {
  const { data, loading, error, reload } = useAsync(listAdminResults, 'admin-results')
  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl font-semibold">Résultats récents</h1>
      {loading ? <Skeleton className="h-64" /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="Aucune partie terminée" /> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <caption className="sr-only">Résultats des 100 dernières parties</caption>
            <thead className="bg-night-50 text-xs uppercase tracking-wider text-night-500"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Joueur</th><th className="px-4 py-3">Mode</th><th className="px-4 py-3">Catégorie</th><th className="px-4 py-3">Niveau</th><th className="px-4 py-3">Score</th><th className="px-4 py-3">Justes</th><th className="px-4 py-3">Temps</th></tr></thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.gameId} className="border-t border-night-100">
                  <td className="whitespace-nowrap px-4 py-3">{formatDate(r.finishedAt, true)}</td>
                  <td className="px-4 py-3 font-semibold">{r.pseudo}</td>
                  <td className="px-4 py-3">{MODE[r.mode]}</td>
                  <td className="px-4 py-3">{r.categoryName ?? 'Toutes'}</td>
                  <td className="px-4 py-3">{r.difficulty ? <LevelBadge level={r.difficulty} /> : 'Tous'}</td>
                  <td className="px-4 py-3 font-display text-lg font-semibold">{r.score}</td>
                  <td className="px-4 py-3">{r.correctCount}/{r.questionCount}</td>
                  <td className="px-4 py-3">{formatDuration(r.totalTimeMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
