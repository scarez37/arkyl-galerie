import { Gamepad2, Layers, Library, Users } from 'lucide-react'
import { Reveal } from '@/components/ui/Reveal'
import { useAsync } from '@/hooks/useAsync'
import { useAuth } from '@/context/AuthContext'
import { fetchPublicStats } from '@/services/progress'

/** Bandeau de chiffres réels : catalogue (questions, catégories) et communauté (agrégats anonymes du serveur). */
export function StatsStrip({ totalQuestions, categoryCount }: { totalQuestions: number; categoryCount: number }) {
  const { configured } = useAuth()
  const pub = useAsync(fetchPublicStats, 'public-stats', configured)
  const community = pub.data && pub.data.games > 0 ? pub.data : null
  const items = [
    { icon: Library, value: totalQuestions, label: 'questions disponibles' },
    { icon: Layers, value: categoryCount, label: 'catégories à explorer' },
    community
      ? { icon: Users, value: community.players, label: community.players > 1 ? 'joueurs classés' : 'joueur classé' }
      : { icon: Users, value: 4, label: 'modes de jeu' },
    community
      ? { icon: Gamepad2, value: community.games, label: community.games > 1 ? 'parties jouées' : 'partie jouée' }
      : { icon: Gamepad2, value: 4, label: 'niveaux de difficulté' },
  ]
  return (
    <Reveal className="relative z-10 mx-auto -mt-8 max-w-6xl px-4 sm:-mt-10">
      <ul className="grid grid-cols-2 gap-3 rounded-2xl bg-white p-3 shadow-lift ring-1 ring-night-900/5 sm:grid-cols-4 sm:p-4">
        {items.map((it) => (
          <li key={it.label} className="flex items-center gap-3 rounded-xl p-2 sm:p-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-night-800 to-night-950 text-gold-300"><it.icon className="h-5 w-5" aria-hidden /></span>
            <span className="leading-tight">
              <span className="block font-display text-3xl font-semibold text-night-900 tabular-nums">{it.value}</span>
              <span className="block text-xs font-medium text-night-500">{it.label}</span>
            </span>
          </li>
        ))}
      </ul>
    </Reveal>
  )
}
