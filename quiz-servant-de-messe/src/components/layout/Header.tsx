import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { LogIn, LogOut, Menu, ShieldCheck, UserRound, X } from 'lucide-react'
import { Logo } from '@/components/icons/Logo'
import { buttonClass } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { errorMessage } from '@/lib/errors'

const NAV = [
  { to: '/', label: 'Accueil', end: true },
  { to: '/jouer', label: 'Jouer' },
  { to: '/classement', label: 'Classement' },
  { to: '/a-propos', label: 'À propos' },
]

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `relative rounded-lg px-3 py-2 text-[0.95rem] font-medium transition after:absolute after:inset-x-3 after:-bottom-0.5 after:h-0.5 after:origin-left after:rounded-full after:bg-gold-400 after:transition-transform ${
    isActive ? 'text-gold-300 after:scale-x-100' : 'text-night-100 after:scale-x-0 hover:bg-white/5 hover:text-white hover:after:scale-x-100'
  }`

export function Header() {
  const { user, profile, isAdmin, signOut, configured } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)

  useEffect(() => setOpen(false), [pathname])

  const logout = async () => {
    try {
      await signOut()
      toast.info('Vous êtes déconnecté(e). À bientôt !')
      navigate('/')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-gold-500/30 bg-night-950/95 shadow-[0_8px_30px_-18px_rgba(0,0,0,0.8)] backdrop-blur">
      <div className="mx-auto flex h-[4.5rem] max-w-6xl items-center justify-between gap-4 px-4">
        <Logo light />

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Navigation principale">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={linkClass}>
              {n.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          {user ? (
            <>
              {isAdmin && (
                <NavLink to="/admin" className={linkClass}>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4" aria-hidden /> Admin
                  </span>
                </NavLink>
              )}
              <NavLink to="/profil" className={linkClass}>
                <span className="inline-flex items-center gap-1.5">
                  <UserRound className="h-4 w-4" aria-hidden /> {profile?.pseudo ?? 'Profil'}
                </span>
              </NavLink>
              <button type="button" onClick={logout} className={buttonClass('light', 'sm')}>
                <LogOut className="h-4 w-4" aria-hidden /> Déconnexion
              </button>
            </>
          ) : (
            <NavLink to="/connexion" className={buttonClass('gold', 'sm')}>
              <LogIn className="h-4 w-4" aria-hidden /> Connexion
            </NavLink>
          )}
        </div>

        <button
          type="button"
          className="rounded-lg p-2 text-white hover:bg-white/10 lg:hidden"
          aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'}
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {open && (
        <nav id="mobile-nav" className="animate-fade-in border-t border-white/10 bg-night-900 px-4 pb-4 pt-2 lg:hidden" aria-label="Navigation mobile">
          <ul className="space-y-1">
            {NAV.map((n) => (
              <li key={n.to}>
                <NavLink to={n.to} end={n.end} className={(s) => `block ${linkClass(s)} py-3`}>
                  {n.label}
                </NavLink>
              </li>
            ))}
            {user && (
              <>
                <li>
                  <NavLink to="/profil" className={(s) => `block ${linkClass(s)} py-3`}>
                    Mon profil ({profile?.pseudo})
                  </NavLink>
                </li>
                {isAdmin && (
                  <li>
                    <NavLink to="/admin" className={(s) => `block ${linkClass(s)} py-3`}>
                      Administration
                    </NavLink>
                  </li>
                )}
              </>
            )}
            <li className="pt-2">
              {user ? (
                <button type="button" onClick={logout} className={buttonClass('light', 'md', 'w-full')}>
                  <LogOut className="h-4 w-4" aria-hidden /> Déconnexion
                </button>
              ) : (
                <NavLink to="/connexion" className={buttonClass('gold', 'md', 'w-full')}>
                  <LogIn className="h-4 w-4" aria-hidden /> Connexion
                </NavLink>
              )}
            </li>
          </ul>
          {!configured && <p className="mt-3 text-xs text-night-300">Mode démonstration hors ligne : les comptes ne sont pas disponibles.</p>}
        </nav>
      )}
    </header>
  )
}
