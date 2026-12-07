import { NavLink, useLocation } from 'react-router-dom'
import { Home, Play, Swords, Trophy, UserRound, LogIn } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'

const item =
  'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[0.68rem] font-semibold transition-colors'

/** Barre de navigation en bas de l'écran sur smartphone (pouce). Masquée pendant une partie et dans l'administration. */
export function BottomNav() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  if (pathname.startsWith('/partie/') || pathname.startsWith('/admin')) return null

  const cls = ({ isActive }: { isActive: boolean }) => `${item} ${isActive ? 'text-gold-300' : 'text-night-200 hover:text-white'}`
  const dot = (active: boolean) => active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-gold-400" aria-hidden />

  return (
    <nav
      aria-label="Navigation rapide"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-night-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto flex max-w-md items-end px-1">
        <li className="flex flex-1">
          <NavLink to="/" end className={cls}>
            {({ isActive }) => (<>{dot(isActive)}<Home className="h-5 w-5" aria-hidden />Accueil</>)}
          </NavLink>
        </li>
        <li className="flex flex-1">
          <NavLink to="/classement" className={cls}>
            {({ isActive }) => (<>{dot(isActive)}<Trophy className="h-5 w-5" aria-hidden />Classement</>)}
          </NavLink>
        </li>
        <li className="flex flex-1 justify-center">
          <NavLink
            to="/jouer"
            aria-label="Jouer"
            className="-mt-5 flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-night-950 bg-gradient-to-b from-gold-300 to-gold-600 text-night-950 shadow-lift transition active:scale-95"
          >
            <Play className="h-6 w-6" aria-hidden />
            <span className="text-[0.62rem] font-bold uppercase tracking-wider">Jouer</span>
          </NavLink>
        </li>
        <li className="flex flex-1">
          <NavLink to="/championnat" className={cls}>
            {({ isActive }) => (<>{dot(isActive)}<Swords className="h-5 w-5" aria-hidden />Championnat</>)}
          </NavLink>
        </li>
        <li className="flex flex-1">
          <NavLink to={user ? '/profil' : '/connexion'} className={cls}>
            {({ isActive }) => (
              <>
                {dot(isActive)}
                {user ? <UserRound className="h-5 w-5" aria-hidden /> : <LogIn className="h-5 w-5" aria-hidden />}
                {user ? 'Profil' : 'Connexion'}
              </>
            )}
          </NavLink>
        </li>
      </ul>
    </nav>
  )
}
