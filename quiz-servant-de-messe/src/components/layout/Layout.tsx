import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { WifiOff } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { Footer } from './Footer'
import { BottomNav } from './BottomNav'
import { Header } from './Header'

function ScrollManager() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0 })
    document.getElementById('contenu')?.focus({ preventScroll: true })
  }, [pathname])
  return null
}

export function Layout() {
  const { configured } = useAuth()
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenu"
        className="sr-only z-[70] rounded-lg bg-gold-400 px-4 py-2 font-semibold text-night-950 focus:not-sr-only focus:absolute focus:left-3 focus:top-3"
      >
        Aller au contenu
      </a>
      <Header />
      {!configured && (
        <div className="border-b border-gold-300 bg-gold-50 px-4 py-2 text-center text-sm text-gold-900" role="note">
          <WifiOff className="mr-1.5 inline h-4 w-4 align-text-bottom" aria-hidden />
          <strong>Mode démonstration hors ligne</strong> — aucun score n’est enregistré. Comptes, classements, duels et championnats nécessitent Supabase.
        </div>
      )}
      <ScrollManager />
      <main id="contenu" tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <Footer />
      <BottomNav />
    </div>
  )
}
