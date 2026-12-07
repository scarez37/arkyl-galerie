import { useState } from 'react'
import { Search, ShieldCheck, ShieldOff } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { TextField } from '@/components/ui/Form'
import { ConfirmDialog } from '@/components/ui/Modal'
import { Card, Pill } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { listAdminUsers, setUserRole, type AdminUser } from '@/services/admin'

export default function UsersPage() {
  const { user } = useAuth()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [applied, setApplied] = useState('')
  const [target, setTarget] = useState<AdminUser | null>(null)
  const [busy, setBusy] = useState(false)
  const { data, loading, error, reload } = useAsync(() => listAdminUsers(applied), `admin-users-${applied}`)

  const change = async () => {
    if (!target) return
    setBusy(true)
    try {
      await setUserRole(target.id, target.role === 'admin' ? 'player' : 'admin')
      toast.success('Rôle modifié.')
      setTarget(null)
      reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl font-semibold">Utilisateurs</h1>
      <Notice tone="gold" title="Données personnelles">Les adresses e-mail ne sont visibles que par les administrateurs. Ne les partagez pas et n’en faites aucun usage en dehors de la gestion du jeu.</Notice>
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); setApplied(search) }} role="search">
        <div className="flex-1"><TextField label="Rechercher (pseudo, e-mail, paroisse)" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <Button type="submit" variant="primary" icon={<Search className="h-4 w-4" />}>Chercher</Button>
      </form>
      {loading ? <Skeleton className="h-64" /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="Aucun utilisateur" /> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <caption className="sr-only">Utilisateurs</caption>
            <thead className="bg-night-50 text-xs uppercase tracking-wider text-night-500"><tr><th className="px-4 py-3">Pseudo</th><th className="px-4 py-3">E-mail</th><th className="px-4 py-3">Paroisse</th><th className="px-4 py-3">Parties</th><th className="px-4 py-3">Points</th><th className="px-4 py-3">Dernière connexion</th><th className="px-4 py-3">Rôle</th></tr></thead>
            <tbody>
              {data.map((u) => (
                <tr key={u.id} className="border-t border-night-100">
                  <td className="px-4 py-3 font-semibold">{u.pseudo}{u.firstName && <span className="block text-xs font-normal text-night-500">{u.firstName}</span>}</td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3">{u.parish ?? '—'}{u.parish && !u.showParishPublic && <span className="block text-xs text-night-400">privée</span>}</td>
                  <td className="px-4 py-3">{u.gamesPlayed}</td>
                  <td className="px-4 py-3">{u.totalPoints}</td>
                  <td className="px-4 py-3">{formatDate(u.lastSignInAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Pill className={u.role === 'admin' ? 'bg-night-900 text-gold-300 ring-gold-500/40' : 'bg-night-50 text-night-600 ring-night-200'}>{u.role === 'admin' ? 'Admin' : 'Joueur'}</Pill>
                      {u.id !== user?.id && (
                        <Button size="sm" variant="ghost" icon={u.role === 'admin' ? <ShieldOff className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />} onClick={() => setTarget(u)}>
                          {u.role === 'admin' ? 'Retirer' : 'Promouvoir'}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <ConfirmDialog open={!!target} danger={target?.role !== 'admin' ? false : true} busy={busy} title={target?.role === 'admin' ? 'Retirer les droits d’administrateur ?' : 'Donner les droits d’administrateur ?'} confirmLabel="Confirmer" onCancel={() => setTarget(null)} onConfirm={change}>
        {target?.role === 'admin' ? <>{target.pseudo} ne pourra plus accéder à l’administration.</> : <>{target?.pseudo} pourra modifier les questions, les compétitions, les réglages et voir les e-mails des utilisateurs.</>}
      </ConfirmDialog>
    </div>
  )
}
