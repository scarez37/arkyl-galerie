import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { Card, Stat } from '@/components/ui/Misc'
import { useAsync } from '@/hooks/useAsync'
import { formatPercent } from '@/lib/format'
import { fetchDashboard } from '@/services/admin'

export default function DashboardPage() {
  const { data, loading, error, reload } = useAsync(fetchDashboard, 'admin-dashboard')
  if (loading) return <Skeleton className="h-96" />
  if (error) return <ErrorBox message={error} onRetry={reload} />
  const d = data!
  return (
    <div className="space-y-8">
      <h1 className="font-display text-4xl font-semibold">Tableau de bord</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Utilisateurs" value={d.users} />
        <Stat label="Parties terminées" value={d.gamesCompleted} />
        <Stat label="Réussite moyenne" value={formatPercent(d.avgPercent)} />
        <Stat label="Championnats en cours" value={d.competitionsLive} />
      </div>

      <section className="space-y-3" aria-labelledby="h-q">
        <h2 id="h-q" className="font-display text-3xl font-semibold">Qualité du contenu</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Questions" value={d.questionsTotal} hint={`${d.questionsActive} actives`} />
          <Stat label="Validées" value={d.questionsValidated} />
          <Stat label="À valider" value={d.questionsToValidate} />
          <Stat label="Sans référence vérifiée" value={d.questionsWithoutReference} />
        </div>
        {(d.questionsToValidate > 0 || d.questionsDemo > 0) && (
          <Notice tone="warn" title="Contenu non validé en circulation">
            <p><AlertTriangle className="mr-1 inline h-4 w-4" aria-hidden />{d.questionsDemo} question(s) de démonstration et {d.questionsToValidate} question(s) « à valider » sont proposées aux joueurs. Faites-les relire par une personne compétente puis marquez-les « validées » dans <Link to="/admin/questions" className="font-semibold underline">Questions</Link>. Vous pouvez aussi, dans <Link to="/admin/reglages" className="font-semibold underline">Réglages</Link>, ne proposer que les questions validées.</p>
          </Notice>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="h-hard">
        <h2 id="h-hard" className="font-display text-3xl font-semibold">Questions les moins réussies</h2>
        {d.hardest.length === 0 ? (
          <p className="text-sm text-night-500">Pas encore assez de réponses (au moins 5 par question) pour établir ce palmarès.</p>
        ) : (
          <Card className="divide-y divide-night-100">
            {d.hardest.map((q) => (
              <Link key={q.id} to={`/admin/questions/${q.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-night-50">
                <span className="flex-1 text-sm">{q.statement}</span>
                <span className="text-sm text-night-500">{q.asked} réponses</span>
                <span className="w-16 text-right font-display text-xl font-semibold text-wine-700">{formatPercent(q.successPercent)}</span>
              </Link>
            ))}
          </Card>
        )}
        <p className="text-xs text-night-500">Une question très peu réussie peut signaler une erreur de rédaction : relisez-la en priorité.</p>
      </section>
    </div>
  )
}
