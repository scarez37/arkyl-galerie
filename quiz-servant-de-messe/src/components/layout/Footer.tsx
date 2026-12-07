import { Link } from 'react-router-dom'
import { Logo } from '@/components/icons/Logo'
import { SLOGAN } from '@/lib/config'

export function Footer() {
  return (
    <footer className="border-t border-gold-500/25 bg-night-950 text-night-200">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="space-y-3">
          <Logo light />
          <p className="max-w-xs text-sm text-night-300">{SLOGAN}</p>
          <p className="text-xs text-night-400">Quiz gratuit, éducatif et ludique, au service de la formation liturgique.</p>
        </div>
        <nav aria-label="Pied de page" className="space-y-2 text-sm">
          <p className="font-semibold text-white">Navigation</p>
          <ul className="space-y-1.5">
            <li><Link className="hover:text-gold-300" to="/jouer">Jouer</Link></li>
            <li><Link className="hover:text-gold-300" to="/championnat">Championnats</Link></li>
            <li><Link className="hover:text-gold-300" to="/classement">Classements</Link></li>
            <li><Link className="hover:text-gold-300" to="/a-propos">Règles, niveaux et récompenses</Link></li>
          </ul>
        </nav>
        <div className="space-y-2 text-sm">
          <p className="font-semibold text-white">Fiabilité du contenu</p>
          <p className="text-night-300">
            Les questions actuelles sont des <strong className="text-gold-300">questions de démonstration à valider</strong> par un
            responsable compétent. En cas de doute, l’autorité est le curé de votre paroisse et les textes liturgiques officiels.
          </p>
        </div>
      </div>
      <div className="border-t border-white/10 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-4 text-center text-xs text-night-400 lg:pb-4">
        Ce projet est indépendant. Aucune donnée personnelle n’est vendue ni partagée.
      </div>
    </footer>
  )
}
