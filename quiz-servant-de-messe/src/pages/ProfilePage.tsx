import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Award, BarChart3, History, Settings, Trash2 } from 'lucide-react'
import { BadgeEmblem } from '@/components/game/BadgeEmblem'
import { ProgressPanel } from '@/components/game/ProgressPanel'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { Checkbox, TextField } from '@/components/ui/Form'
import { ConfirmDialog } from '@/components/ui/Modal'
import { Card, LevelBadge, Pill, ProgressBar, Stat, Tabs } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatDuration, formatPercent } from '@/lib/format'
import {
  deleteMyAccount,
  fetchBadges,
  fetchHistory,
  fetchStats,
  updateProfile,
} from '@/services/social'

type Tab = 'apercu' | 'historique' | 'reglages'

const MODE_LABEL = { solo: 'Solo', duel: 'Duel', team: 'Équipe', competition: 'Championnat' } as const

export default function ProfilePage() {
  const { profile, user } = useAuth()
  const [tab, setTab] = useState<Tab>('apercu')

  if (!profile || !user) return <Skeleton className="mx-auto mt-10 h-64 max-w-4xl" />

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:py-10">
      <h1 className="sr-only">Mon profil : {profile.pseudo}</h1>
      {profile.status === 'suspended' && (
        <Notice tone="warn" title="Votre compte est suspendu">
          Vous ne pouvez plus lancer de partie et vous n’apparaissez plus dans les classements.
          {profile.suspendedReason && <> Motif communiqué : « {profile.suspendedReason} ».</>} Pour toute question, contactez les responsables du quiz.
        </Notice>
      )}
      <ProgressPanel />
      <p className="flex flex-wrap items-center gap-2 text-sm text-night-500">
        Membre depuis le {formatDate(profile.createdAt)}
        {profile.role !== 'player' && <Pill className="bg-night-900 text-gold-300 ring-gold-500/40">{profile.role === 'super_admin' ? 'Super administrateur' : 'Administrateur'}</Pill>}
      </p>
      <Tabs<Tab>
        label="Sections du profil"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'apercu', label: 'Aperçu', icon: <BarChart3 className="h-4 w-4" aria-hidden /> },
          { id: 'historique', label: 'Historique', icon: <History className="h-4 w-4" aria-hidden /> },
          { id: 'reglages', label: 'Réglages', icon: <Settings className="h-4 w-4" aria-hidden /> },
        ]}
      />
      <div className="mt-6">
        {tab === 'apercu' && <Overview />}
        {tab === 'historique' && <HistoryTab />}
        {tab === 'reglages' && <SettingsTab />}
      </div>
    </div>
  )
}

function Overview() {
  const stats = useAsync(fetchStats, 'stats')
  const badges = useAsync(fetchBadges, 'badges')

  if (stats.loading) return <Skeleton className="h-64" />
  if (stats.error) return <ErrorBox message={stats.error} onRetry={stats.reload} />
  const s = stats.data!

  if (s.gamesPlayed === 0) {
    return (
      <EmptyState title="Aucune partie terminée pour l’instant" action={<Link to="/jouer" className="font-semibold text-gold-700 underline">Jouer ma première partie</Link>}>
        Vos statistiques, vos récompenses et votre progression par catégorie apparaîtront ici dès votre première partie terminée.
      </EmptyState>
    )
  }

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Réussite moyenne" value={formatPercent(s.avgPercent)} hint={`${s.totalCorrect} justes · ${s.totalWrong} fausses`} />
        <Stat label="Meilleur score" value={s.bestScore} hint="sur une seule partie" />
        <Stat label="Bonnes réponses" value={s.totalCorrect} hint={`sur ${s.totalCorrect + s.totalWrong} questions`} />
        <Stat label="Temps de jeu" value={formatDuration(s.totalTimeMs)} hint="temps de réponse cumulé" />
      </div>

      <section aria-labelledby="h-badges">
        <h2 id="h-badges" className="mb-3 flex items-center gap-2 font-display text-3xl font-semibold"><Award className="h-6 w-6 text-gold-600" aria-hidden /> Badges et trophées</h2>
        {badges.loading ? <Skeleton className="h-40" /> : badges.error ? <ErrorBox message={badges.error} onRetry={badges.reload} /> : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {badges.data?.map((b) => (
              <li key={b.code} className={`flex gap-4 rounded-2xl border-2 p-4 ${b.earned ? 'border-gold-400 bg-gold-50' : 'border-night-100 bg-white'}`}>
                <BadgeEmblem code={b.code} earned={b.earned} size={72} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-xl font-semibold leading-tight">{b.name}</p>
                    <Pill className={b.earned ? 'bg-gold-400 text-night-950 ring-gold-500' : 'bg-night-50 text-night-600 ring-night-200'}>{b.earned ? 'Obtenue' : 'À obtenir'}</Pill>
                  </div>
                  <p className="mt-1 text-sm text-night-600">{b.criteria}</p>
                  <div className="mt-2 space-y-1">
                    <ProgressBar value={b.progress} max={b.target} label={`Progression ${b.name}`} />
                    <p className="text-xs text-night-500">{b.progress} / {b.target}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {s.byCategory.length > 0 && (
        <section aria-labelledby="h-cats">
          <h2 id="h-cats" className="mb-3 font-display text-3xl font-semibold">Réussite par catégorie</h2>
          <Card className="space-y-4 p-5">
            {s.byCategory.map((c) => (
              <div key={c.categoryId} className="space-y-1">
                <div className="flex justify-between text-sm"><span className="font-medium">{c.name}</span><span className="text-night-500">{formatPercent(c.avgPercent)} · {c.games} partie{c.games > 1 ? 's' : ''}</span></div>
                <ProgressBar value={c.avgPercent} label={`Réussite en ${c.name}`} />
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  )
}

function HistoryTab() {
  const { data, loading, error, reload } = useAsync(() => fetchHistory(50), 'history')
  if (loading) return <Skeleton className="h-64" />
  if (error) return <ErrorBox message={error} onRetry={reload} />
  if (!data?.length) return <EmptyState title="Aucune partie terminée">Votre historique apparaîtra ici.</EmptyState>
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <caption className="sr-only">Historique de mes parties</caption>
        <thead className="bg-night-50 text-xs uppercase tracking-wider text-night-500">
          <tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Mode</th><th className="px-4 py-3">Catégorie</th><th className="px-4 py-3">Niveau</th><th className="px-4 py-3">Score</th><th className="px-4 py-3">Justes</th><th className="px-4 py-3">Temps</th><th className="px-4 py-3"><span className="sr-only">Correction</span></th></tr>
        </thead>
        <tbody>
          {data.map((g) => (
            <tr key={g.gameId} className="border-t border-night-100">
              <td className="px-4 py-3 whitespace-nowrap">{formatDate(g.finishedAt, true)}</td>
              <td className="px-4 py-3">{MODE_LABEL[g.mode]}</td>
              <td className="px-4 py-3">{g.categoryName ?? 'Toutes'}</td>
              <td className="px-4 py-3">{g.difficulty ? <LevelBadge level={g.difficulty} /> : 'Tous'}</td>
              <td className="px-4 py-3 font-display text-lg font-semibold">{g.score}</td>
              <td className="px-4 py-3">{g.correctCount}/{g.questionCount}</td>
              <td className="px-4 py-3">{formatDuration(g.totalTimeMs)}</td>
              <td className="px-4 py-3"><Link to={`/resultat/${g.gameId}`} className="font-semibold text-gold-700 underline">Revoir</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

function SettingsTab() {
  const { profile, user, setProfile, signOut } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [pseudo, setPseudo] = useState(profile?.pseudo ?? '')
  const [firstName, setFirstName] = useState(profile?.firstName ?? '')
  const [parish, setParish] = useState(profile?.parish ?? '')
  const [city, setCity] = useState(profile?.city ?? '')
  const [showParish, setShowParish] = useState(profile?.showParishPublic ?? false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [typed, setTyped] = useState('')
  const [deleting, setDeleting] = useState(false)

  if (!profile || !user) return null

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const p = await updateProfile(user.id, {
        pseudo: pseudo.trim(),
        firstName: firstName.trim() || null,
        parish: parish.trim() || null,
        city: city.trim() || null,
        showParishPublic: showParish,
      })
      setProfile(p)
      toast.success('Profil enregistré.')
    } catch (err) {
      setError(errorMessage(err, 'Impossible d’enregistrer le profil.'))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setDeleting(true)
    try {
      await deleteMyAccount()
      await signOut().catch(() => undefined)
      toast.success('Votre compte et vos données ont été supprimés.')
      navigate('/', { replace: true })
    } catch (err) {
      toast.error(errorMessage(err))
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-10">
      <form onSubmit={save} className="card-surface space-y-4 p-6">
        <h2 className="font-display text-2xl font-semibold">Mes informations</h2>
        {error && <Notice tone="warn">{error}</Notice>}
        <TextField label="Pseudonyme" value={pseudo} maxLength={20} required onChange={(e) => setPseudo(e.target.value)} hint="3 à 20 caractères, sans espace. Public." />
        <TextField label="Adresse e-mail" value={user.email ?? ''} disabled readOnly hint="Non modifiable ici. Jamais affichée publiquement." />
        <TextField label="Prénom" value={firstName} maxLength={40} onChange={(e) => setFirstName(e.target.value)} hint="Jamais public." />
        <TextField label="Paroisse" value={parish} maxLength={80} onChange={(e) => setParish(e.target.value)} />
        <TextField label="Ville" value={city} maxLength={60} onChange={(e) => setCity(e.target.value)} hint="Jamais publique." />
        <Checkbox
          checked={showParish && !!parish.trim()}
          disabled={!parish.trim()}
          onChange={(e) => setShowParish(e.target.checked)}
          label="Afficher ma paroisse à côté de mon pseudonyme et dans le classement des paroisses"
          hint="Sans cette autorisation, votre paroisse reste privée."
        />
        <Button type="submit" variant="gold" loading={busy}>Enregistrer</Button>
      </form>

      <section className="card-surface space-y-3 border-wine-200 p-6">
        <h2 className="font-display text-2xl font-semibold text-wine-800">Supprimer mon compte</h2>
        <p className="text-sm text-night-600">
          Cette action est <strong>définitive</strong> : votre profil, votre historique, vos scores et vos récompenses seront effacés et ne figureront plus dans aucun classement.
        </p>
        <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => { setTyped(''); setConfirmDelete(true) }}>Supprimer mon compte</Button>
      </section>

      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer définitivement mon compte ?"
        confirmLabel="Oui, tout supprimer"
        busy={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => { if (typed === profile.pseudo) void remove() }}
      >
        <p>Pour confirmer, saisissez votre pseudonyme : <strong>{profile.pseudo}</strong></p>
        <div className="mt-3">
          <TextField label="Votre pseudonyme" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </div>
        {typed !== '' && typed !== profile.pseudo && <p className="mt-2 text-sm font-medium text-wine-700">Le pseudonyme saisi ne correspond pas.</p>}
      </ConfirmDialog>
    </div>
  )
}
