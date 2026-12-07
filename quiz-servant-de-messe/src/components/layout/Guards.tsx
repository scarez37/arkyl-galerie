import { type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { LockKeyhole, ShieldAlert } from 'lucide-react'
import { LinkButton } from '@/components/ui/Button'
import { EmptyState, Spinner } from '@/components/ui/Feedback'
import { useAuth } from '@/context/AuthContext'

/** Page réservée aux comptes connectés. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { configured, loading, user } = useAuth()
  const location = useLocation()
  if (!configured) return <OfflineNotice />
  if (loading) return <Spinner label="Vérification de votre session…" />
  if (!user) return <Navigate to="/connexion" replace state={{ from: location.pathname + location.search }} />
  return <>{children}</>
}

/**
 * Page d'administration. Ce garde ne fait QUE de l'affichage : la vraie protection est dans la base
 * de données (RLS + fonctions admin_*), qui refusent toute requête d'un compte non administrateur.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { configured, loading, user, profile, isAdmin } = useAuth()
  const location = useLocation()
  if (!configured) return <OfflineNotice />
  if (loading || (user && !profile)) return <Spinner label="Vérification de vos droits…" />
  if (!user) return <Navigate to="/connexion" replace state={{ from: location.pathname }} />
  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          title="Accès réservé aux administrateurs"
          action={<LinkButton to="/" variant="primary">Retour à l’accueil</LinkButton>}
        >
          <span className="inline-flex items-center gap-2"><ShieldAlert className="h-4 w-4" aria-hidden /> Votre compte n’a pas les droits d’administration.</span>
        </EmptyState>
      </div>
    )
  }
  return <>{children}</>
}

/** Explication honnête quand une fonction demande le serveur Supabase alors qu'il n'est pas configuré. */
export function OfflineNotice({ feature = 'Cette fonctionnalité' }: { feature?: string }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <EmptyState
        title="Nécessite la connexion au serveur"
        action={<LinkButton to="/jouer" variant="gold">Jouer en mode démonstration</LinkButton>}
      >
        <p>
          <LockKeyhole className="mr-1 inline h-4 w-4" aria-hidden />
          {feature} (comptes, scores officiels, classements, duels, équipes, championnats) n’est disponible que lorsque le projet est relié à
          Supabase. Cette installation fonctionne en <strong>mode démonstration hors ligne</strong> : aucune donnée n’est enregistrée.
        </p>
        <p className="mt-2">
          Voir <Link className="font-semibold text-gold-700 underline" to="/a-propos">À propos</Link> ou le guide d’installation du dépôt.
        </p>
      </EmptyState>
    </div>
  )
}
