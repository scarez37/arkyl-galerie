import { useState } from 'react'
import { Ban, Eraser, RotateCcw, Search, ShieldCheck, ShieldOff } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorBox, Notice, Skeleton } from '@/components/ui/Feedback'
import { TextArea, TextField } from '@/components/ui/Form'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { Card, Pill } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { listAdminUsers, resetPseudo, setPlayerStatus, setUserRole, unlockPseudo, type AdminUser } from '@/services/admin'

type Action = { kind: 'role' | 'suspend' | 'reactivate' | 'reset'; user: AdminUser }

const ROLE_LABEL: Record<AdminUser['role'], string> = { player: 'Joueur', admin: 'Admin', super_admin: 'Super admin' }

export default function UsersPage() {
  const { user, isSuperAdmin } = useAuth()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [applied, setApplied] = useState('')
  const [action, setAction] = useState<Action | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const { data, loading, error, reload } = useAsync(() => listAdminUsers(applied), `admin-users-${applied}`)

  const close = () => {
    setAction(null)
    setReason('')
  }

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try {
      await fn()
      toast.success(ok)
      close()
      reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const u = action?.user
  // Qui peut agir sur qui (le serveur re-vérifie TOUT : ceci ne sert qu'à n'afficher que les boutons utiles)
  const canModerate = (t: AdminUser) => t.id !== user?.id && t.role !== 'super_admin' && (t.role === 'player' || isSuperAdmin)

  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl font-semibold">Utilisateurs</h1>
      {isSuperAdmin ? (
        <Notice tone="gold" title="Données personnelles">Vous voyez les adresses e-mail, prénoms et villes parce que vous êtes SUPER_ADMIN. Ne les partagez pas et n’en faites aucun usage en dehors de la gestion du jeu.</Notice>
      ) : (
        <Notice tone="info" title="Données minimales">En tant qu’administrateur, vous ne voyez que les pseudonymes et les statistiques de jeu. Les adresses e-mail et les données personnelles sont réservées au SUPER_ADMIN.</Notice>
      )}
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); setApplied(search) }} role="search">
        <div className="flex-1"><TextField label={isSuperAdmin ? 'Rechercher (pseudo, e-mail, paroisse)' : 'Rechercher (pseudo, paroisse)'} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <Button type="submit" variant="primary" icon={<Search className="h-4 w-4" />}>Chercher</Button>
      </form>
      {loading ? <Skeleton className="h-64" /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="Aucun utilisateur" /> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <caption className="sr-only">Utilisateurs</caption>
            <thead className="bg-night-50 text-xs uppercase tracking-wider text-night-500">
              <tr>
                <th className="px-4 py-3">Pseudo</th>
                {isSuperAdmin && <th className="px-4 py-3">E-mail</th>}
                <th className="px-4 py-3">Paroisse</th>
                <th className="px-4 py-3">Parties</th>
                <th className="px-4 py-3">Points</th>
                <th className="px-4 py-3">Dernière connexion</th>
                <th className="px-4 py-3">Statut et rôle</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.map((t) => (
                <tr key={t.id} className={`border-t border-night-100 ${t.status === 'suspended' ? 'bg-wine-50/60' : ''}`}>
                  <td className="px-4 py-3 font-semibold">
                    {t.pseudo}
                    {t.firstName && <span className="block text-xs font-normal text-night-500">{t.firstName}{t.city ? ` · ${t.city}` : ''}</span>}
                    {t.pseudoLocked && <span className="block text-xs font-normal text-wine-700">pseudonyme verrouillé</span>}
                  </td>
                  {isSuperAdmin && <td className="px-4 py-3">{t.email ?? '—'}</td>}
                  <td className="px-4 py-3">{t.parish ?? '—'}{t.parish && !t.showParishPublic && <span className="block text-xs text-night-400">privée</span>}</td>
                  <td className="px-4 py-3">{t.gamesPlayed}</td>
                  <td className="px-4 py-3">{t.totalPoints}</td>
                  <td className="px-4 py-3">{formatDate(t.lastSignInAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Pill className={t.role === 'player' ? 'bg-night-50 text-night-600 ring-night-200' : 'bg-night-900 text-gold-300 ring-gold-500/40'}>{ROLE_LABEL[t.role]}</Pill>
                      {t.status === 'suspended' && <Pill className="bg-wine-100 text-wine-800 ring-wine-300">Suspendu</Pill>}
                    </div>
                    {t.status === 'suspended' && t.suspendedReason && <span className="mt-1 block max-w-[14rem] text-xs text-wine-700">Motif : {t.suspendedReason}</span>}
                  </td>
                  <td className="px-4 py-3">
                    {canModerate(t) ? (
                      <div className="flex flex-wrap gap-1">
                        {t.status === 'suspended' ? (
                          <Button size="sm" variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setAction({ kind: 'reactivate', user: t })}>Réactiver</Button>
                        ) : (
                          <Button size="sm" variant="ghost" icon={<Ban className="h-4 w-4" />} onClick={() => setAction({ kind: 'suspend', user: t })}>Suspendre</Button>
                        )}
                        {t.pseudoLocked ? (
                          <Button size="sm" variant="ghost" onClick={() => run(() => unlockPseudo(t.id), 'Le joueur peut de nouveau changer son pseudonyme.')}>Débloquer le pseudo</Button>
                        ) : (
                          <Button size="sm" variant="ghost" icon={<Eraser className="h-4 w-4" />} onClick={() => setAction({ kind: 'reset', user: t })}>Réinitialiser le pseudo</Button>
                        )}
                        {isSuperAdmin && (
                          <Button size="sm" variant="ghost" icon={t.role === 'admin' ? <ShieldOff className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />} onClick={() => setAction({ kind: 'role', user: t })}>
                            {t.role === 'admin' ? 'Retirer admin' : 'Promouvoir admin'}
                          </Button>
                        )}
                      </div>
                    ) : <span className="text-night-400">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <ConfirmDialog
        open={action?.kind === 'role'}
        danger={u?.role === 'admin'}
        busy={busy}
        title={u?.role === 'admin' ? 'Retirer les droits d’administrateur ?' : 'Donner les droits d’administrateur ?'}
        confirmLabel="Confirmer"
        onCancel={close}
        onConfirm={() => u && run(() => setUserRole(u.id, u.role === 'admin' ? 'player' : 'admin'), 'Rôle modifié (action enregistrée dans le journal).')}
      >
        {u?.role === 'admin'
          ? <>{u.pseudo} ne pourra plus accéder à l’administration.</>
          : <>{u?.pseudo} pourra modifier les questions, catégories, compétitions, actualités et réglages, suspendre des joueurs et remettre des pseudonymes à zéro. Il ne verra ni les e-mails, ni le journal, et ne gérera aucun rôle.</>}
      </ConfirmDialog>

      <ConfirmDialog
        open={action?.kind === 'reactivate'}
        busy={busy}
        title="Réactiver ce compte ?"
        confirmLabel="Réactiver"
        onCancel={close}
        onConfirm={() => u && run(() => setPlayerStatus(u.id, 'active'), 'Compte réactivé.')}
      >
        {u?.pseudo} pourra de nouveau jouer et réapparaîtra dans les classements.
      </ConfirmDialog>

      <ConfirmDialog
        open={action?.kind === 'reset'}
        danger
        busy={busy}
        title="Remettre ce pseudonyme à zéro ?"
        confirmLabel="Remettre à zéro"
        onCancel={close}
        onConfirm={() => u && run(async () => { const n = await resetPseudo(u.id, 'Pseudonyme inapproprié'); toast.info(`Nouveau pseudonyme : ${n}`) }, 'Pseudonyme remis à zéro et verrouillé.')}
      >
        Le pseudonyme « {u?.pseudo} » sera remplacé par un pseudonyme neutre, et le joueur ne pourra plus le changer tant que vous ne l’aurez pas débloqué. L’action est enregistrée dans le journal.
      </ConfirmDialog>

      <Modal
        open={action?.kind === 'suspend'}
        title="Suspendre ce compte"
        onClose={close}
        footer={
          <>
            <Button variant="ghost" onClick={close}>Annuler</Button>
            <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={() => u && run(() => setPlayerStatus(u.id, 'suspended', reason.trim()), 'Compte suspendu.')}>Suspendre</Button>
          </>
        }
      >
        <p className="mb-3">{u?.pseudo} ne pourra plus lancer de partie ni rejoindre de salon, et disparaîtra des classements. Ses données ne sont pas supprimées et vous pouvez réactiver le compte à tout moment.</p>
        <TextArea label="Motif (obligatoire, conservé dans le journal)" required value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} hint="Au moins 3 caractères. Restez factuel : le joueur peut lire ce motif." />
      </Modal>
    </div>
  )
}
