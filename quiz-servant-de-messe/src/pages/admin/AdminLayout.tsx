import { NavLink, Outlet } from 'react-router-dom'
import { BarChart3, FolderTree, HelpCircle, History, Medal, Newspaper, Settings, Trophy, Users, type LucideIcon } from 'lucide-react'
import { Notice } from '@/components/ui/Feedback'
import { useAuth } from '@/context/AuthContext'

interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean }

const LINKS: NavItem[] = [
  { to: '/admin', label: 'Tableau de bord', icon: BarChart3, end: true },
  { to: '/admin/questions', label: 'Questions', icon: HelpCircle },
  { to: '/admin/categories', label: 'Catégories', icon: FolderTree },
  { to: '/admin/competitions', label: 'Compétitions', icon: Trophy },
  { to: '/admin/actualites', label: 'Actualités', icon: Newspaper },
  { to: '/admin/utilisateurs', label: 'Utilisateurs', icon: Users },
  { to: '/admin/resultats', label: 'Résultats', icon: Medal },
  { to: '/admin/reglages', label: 'Réglages', icon: Settings },
]

/** Visible du seul SUPER_ADMIN (le serveur refuse de toute façon les autres). */
const SUPER_LINKS: NavItem[] = [{ to: '/admin/journal', label: 'Journal', icon: History }]

export default function AdminLayout() {
  const { isSuperAdmin } = useAuth()
  const links = isSuperAdmin ? [...LINKS, ...SUPER_LINKS] : LINKS
  return (
    <div className="mx-auto max-w-7xl gap-8 px-4 py-8 lg:grid lg:grid-cols-[14rem_1fr]">
      <nav aria-label="Administration" className="mb-6 flex gap-1 overflow-x-auto lg:mb-0 lg:flex-col lg:overflow-visible">
        <p className="mb-2 hidden text-xs font-semibold uppercase tracking-[0.2em] text-gold-700 lg:block">Administration</p>
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) =>
              `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition ${isActive ? 'bg-night-900 text-gold-300' : 'text-night-700 hover:bg-night-50'}`
            }
          >
            <l.icon className="h-4 w-4" aria-hidden /> {l.label}
          </NavLink>
        ))}
      </nav>
      <div className="min-w-0 space-y-6">
        <Notice tone="info">
          Les droits d’administrateur sont vérifiés par le serveur à chaque action : même si cette page s’affichait par erreur, toute modification serait refusée à un compte non administrateur.
        </Notice>
        <Outlet />
      </div>
    </div>
  )
}
