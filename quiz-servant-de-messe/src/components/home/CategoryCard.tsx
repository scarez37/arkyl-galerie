import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { CATEGORY_ACCENT, CategoryArt } from '@/components/art/CategoryArt'
import { CategoryIcon } from '@/components/icons/Liturgical'
import { LEVELS } from '@/lib/levels'
import type { Category } from '@/lib/types'

/** Carte de catégorie : illustration, description, nombre de questions, niveaux et accès direct au quiz. */
export function CategoryCard({ c }: { c: Category }) {
  const levels = LEVELS.filter((l) => c.counts[l.id] > 0)
  const playable = c.total > 0
  return (
    <article className="card-surface card-lift group relative flex h-full flex-row overflow-hidden sm:flex-col">
      <div className="relative w-[38%] shrink-0 overflow-hidden bg-night-900 sm:aspect-[5/3] sm:w-auto">
        <CategoryArt slug={c.slug} className="absolute inset-0 transition-transform duration-700 ease-out group-hover:scale-110 motion-reduce:transition-none" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-night-950/65 to-transparent" aria-hidden />
        <span
          className={`absolute left-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br sm:left-3 sm:top-3 sm:h-10 sm:w-10 ${CATEGORY_ACCENT[c.slug] ?? 'from-gold-400 to-gold-600'} text-white shadow-card ring-1 ring-white/30`}
          aria-hidden
        >
          <CategoryIcon name={c.icon} size={20} />
        </span>
        <span className="absolute right-3 top-3 hidden rounded-full bg-night-950/75 px-2.5 py-1 text-xs font-semibold text-gold-200 backdrop-blur sm:block">
          {c.total} question{c.total > 1 ? 's' : ''}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3.5 sm:gap-2 sm:p-5">
        <h3 className="font-display text-[1.3rem] font-semibold leading-[1.1] text-night-900 sm:text-[1.45rem]">{c.name}</h3>
        <p className="flex-1 text-[0.82rem] leading-relaxed text-night-600 sm:text-sm">{c.description}</p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-night-100 pt-2.5 sm:mt-2 sm:pt-3">
          <span className="flex items-center gap-2">
            <span className="flex items-center gap-1" role="img" aria-label={levels.length ? `Niveaux : ${levels.map((l) => l.name).join(', ')}` : 'Aucun niveau disponible'}>
              {LEVELS.map((l) => (
                <span key={l.id} title={l.name} className={`h-2.5 w-5 rounded-full sm:w-6 ${c.counts[l.id] > 0 ? l.dot : 'bg-night-100'}`} />
              ))}
            </span>
            <span className="text-xs font-semibold text-night-500 sm:hidden">{c.total} q.</span>
          </span>
          {playable ? (
            <Link
              to={`/jouer?categorie=${encodeURIComponent(c.id)}#solo`}
              className="inline-flex items-center gap-1.5 rounded-lg font-semibold text-wine-700 after:absolute after:inset-0 after:content-[''] group-hover:text-wine-600"
              aria-label={`Jouer : ${c.name}`}
            >
              Jouer <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden />
            </Link>
          ) : (
            <span className="text-sm font-medium text-night-400">Bientôt disponible</span>
          )}
        </div>
      </div>
    </article>
  )
}
