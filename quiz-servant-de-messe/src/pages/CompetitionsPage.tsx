import { Link } from 'react-router-dom'
import { CalendarClock, Clock, ListChecks, Trophy, Users } from 'lucide-react'
import { OfflineNotice } from '@/components/layout/Guards'
import { EmptyState, ErrorBox, Skeleton } from '@/components/ui/Feedback'
import { LevelBadge, PageTitle, Pill } from '@/components/ui/Misc'
import { useAsync } from '@/hooks/useAsync'
import { useAuth } from '@/context/AuthContext'
import { formatDate } from '@/lib/format'
import { fetchCompetitions, type Competition } from '@/services/social'

const STATE: Record<Competition['state'], { label: string; cls: string }> = {
  live: { label: 'En cours', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  upcoming: { label: 'À venir', cls: 'bg-gold-50 text-gold-800 ring-gold-200' },
  ended: { label: 'Terminé', cls: 'bg-night-50 text-night-600 ring-night-200' },
}

export default function CompetitionsPage() {
  const { configured } = useAuth()
  const { data, loading, error, reload } = useAsync(fetchCompetitions, 'competitions', configured)
  if (!configured) return <OfflineNotice feature="Le championnat" />

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <PageTitle eyebrow="Championnat" title="Compétitions">
        Des compétitions organisées par l’administration : mêmes questions pour tous, dates précises, classement individuel et classement des paroisses.
      </PageTitle>
      {loading ? <div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-56" /><Skeleton className="h-56" /></div> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? (
        <EmptyState title="Aucun championnat pour le moment">Les compétitions publiées par l’administration apparaîtront ici.</EmptyState>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2">
          {data.map((c) => (
            <li key={c.id}>
              <Link to={`/championnat/${c.id}`} className="card-surface flex h-full flex-col gap-3 p-5 transition hover:-translate-y-0.5 hover:border-gold-400 hover:shadow-lift">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-night-900 text-gold-300"><Trophy className="h-5 w-5" aria-hidden /></span>
                  <Pill className={STATE[c.state].cls}>{STATE[c.state].label}</Pill>
                </div>
                <h2 className="font-display text-2xl font-semibold leading-tight">{c.title}</h2>
                {c.description && <p className="text-sm text-night-600">{c.description}</p>}
                <ul className="mt-auto space-y-1 text-sm text-night-700">
                  <li className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-gold-700" aria-hidden /> {formatDate(c.startsAt, true)} → {formatDate(c.endsAt, true)}</li>
                  <li className="flex items-center gap-2"><ListChecks className="h-4 w-4 text-gold-700" aria-hidden /> {c.questionCount} questions · {c.categoryName ?? 'Toutes catégories'} {c.difficulty && <LevelBadge level={c.difficulty} />}</li>
                  <li className="flex items-center gap-2"><Clock className="h-4 w-4 text-gold-700" aria-hidden /> {c.timeLimitSeconds} s par question · {c.maxAttempts} tentative{c.maxAttempts > 1 ? 's' : ''}</li>
                  <li className="flex items-center gap-2"><Users className="h-4 w-4 text-gold-700" aria-hidden /> {c.participants} participant{c.participants > 1 ? 's' : ''}</li>
                </ul>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
