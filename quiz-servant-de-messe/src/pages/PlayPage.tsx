import { Link } from 'react-router-dom'
import { Swords, Trophy, User, Users } from 'lucide-react'
import { GameSetup } from '@/components/quiz/GameSetup'
import { Pill } from '@/components/ui/Misc'
import { useAuth } from '@/context/AuthContext'

const modeClass = 'glass card-lift group flex h-full flex-col gap-2 p-4 sm:p-5 !border-white/12 hover:!border-gold-400/70 hover:!bg-white/10'

function ModeLink({ to, children }: { to: string; children: React.ReactNode }) {
  // Le mode Solo est une ancre vers le formulaire ci-dessous ; les autres modes ont leur propre page
  return to.startsWith('#') ? (
    <a href={to} className={modeClass}>{children}</a>
  ) : (
    <Link to={to} className={modeClass}>{children}</Link>
  )
}

export default function PlayPage() {
  const { configured } = useAuth()
  const modes = [
    { to: '#solo', label: 'Solo', icon: User, text: 'Jouez à votre rythme et progressez.', needs: false },
    { to: '/duel', label: 'Duel', icon: Swords, text: 'Affrontez un ami sur les mêmes questions.', needs: true },
    { to: '/equipe', label: 'Équipe', icon: Users, text: 'Formez des équipes (servants, paroisses, groupes).', needs: true },
    { to: '/championnat', label: 'Championnat', icon: Trophy, text: 'Compétitions organisées avec classement.', needs: true },
  ]
  return (
    <>
      <section className="section-night" aria-labelledby="h-modes">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.28em] text-gold-300">Jouer</p>
          <h1 id="h-modes" className="font-display text-4xl font-semibold leading-tight text-white sm:text-6xl">Choisissez votre mode de jeu</h1>
          <p className="mt-3 max-w-2xl text-night-100">Quatre façons de s’entraîner : seul, à deux, en équipe ou en championnat.</p>
          <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {modes.map((m) => (
              <li key={m.label}>
                <ModeLink to={m.to}>
                  <span className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-gold-300 to-gold-600 text-night-950 transition group-hover:scale-110"><m.icon className="h-5 w-5" aria-hidden /></span>
                    {m.needs && !configured && <Pill className="bg-gold-400/15 text-gold-200 ring-gold-400/40">Supabase</Pill>}
                  </span>
                  <span className="font-display text-2xl font-semibold text-white">{m.label}</span>
                  <span className="text-sm text-night-100">{m.text}</span>
                </ModeLink>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div id="solo" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-10">
        <h2 className="mb-6 font-display text-4xl font-semibold">Partie solo</h2>
        <GameSetup />
      </div>
    </>
  )
}
