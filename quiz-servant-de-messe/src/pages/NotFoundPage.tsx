import { LinkButton } from '@/components/ui/Button'
import { CrossIcon } from '@/components/icons/Liturgical'

export default function NotFoundPage() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-24 text-center">
      <CrossIcon size={56} className="text-gold-600" />
      <h1 className="font-display text-5xl font-semibold">Page introuvable</h1>
      <p className="text-night-600">Cette page n’existe pas ou a été déplacée. Revenez à l’accueil pour reprendre votre chemin.</p>
      <div className="flex gap-3">
        <LinkButton to="/" variant="gold">Accueil</LinkButton>
        <LinkButton to="/jouer" variant="outline">Jouer</LinkButton>
      </div>
    </div>
  )
}
