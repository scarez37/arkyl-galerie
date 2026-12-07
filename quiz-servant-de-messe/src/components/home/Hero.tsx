import { ArrowRight, Play, ShieldCheck } from 'lucide-react'
import { CrossIcon } from '@/components/icons/Liturgical'
import { LinkButton } from '@/components/ui/Button'
import { SLOGAN } from '@/lib/config'

/**
 * Grande bannière : photo réelle du groupe de servants, dégradé bleu nuit pour la lisibilité du texte.
 * Mobile : la photo est en haut, le texte la chevauche en bas. Ordinateur : photo à droite, fondue à gauche.
 */
export function Hero({ totalQuestions, categoryCount }: { totalQuestions: number; categoryCount: number }) {
  return (
    <section className="relative isolate overflow-hidden bg-night-950 text-white" aria-labelledby="h-hero">
      <div className="relative md:absolute md:inset-y-0 md:right-0 md:w-[74%]">
        <div className="aspect-[4/3] overflow-hidden md:aspect-auto md:h-[116%]">
          <img
            src="/images/servants-groupe.jpg"
            srcSet="/images/servants-groupe-900.jpg 900w, /images/servants-groupe.jpg 1538w"
            sizes="(min-width: 768px) 74vw, 100vw"
            width={1538}
            height={1022}
            alt="Groupe de servants de messe en aubes blanches et rouges, rassemblés devant la grande croix de l’église"
            fetchPriority="high"
            decoding="async"
            className="h-full w-full animate-slow-zoom object-cover object-[50%_38%] md:object-[92%_0%] motion-reduce:animate-none"
          />
        </div>
        {/* Dégradés : lisibilité du texte (gauche sur ordinateur, bas sur mobile) */}
        <div className="absolute inset-0 bg-gradient-to-t from-night-950 via-night-950/35 to-transparent md:bg-gradient-to-r md:from-night-950 md:via-night-950/70 md:via-[32%] md:to-night-950/5" />
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-night-950 to-transparent max-md:hidden" />
        <div className="absolute inset-0 bg-[radial-gradient(40rem_18rem_at_100%_0%,rgb(196_149_58/0.18),transparent_60%)]" />
      </div>

      <div className="relative mx-auto flex max-w-6xl flex-col px-4 pb-14 max-md:-mt-28 md:min-h-[min(46rem,calc(100dvh-4.5rem))] md:justify-center md:py-24">
        <div className="max-w-xl animate-rise md:max-w-[40rem]">
          <p className="mb-4 inline-flex max-w-full items-center gap-2 whitespace-nowrap rounded-full border border-gold-400/40 bg-night-950/55 px-3.5 py-1.5 text-[0.62rem] font-semibold uppercase tracking-[0.11em] text-gold-300 backdrop-blur min-[400px]:text-[0.68rem] min-[400px]:tracking-[0.16em] sm:px-4 sm:text-xs sm:tracking-[0.2em]">
            <CrossIcon size={14} /> Quiz gratuit · formation liturgique
          </p>
          <h1 id="h-hero" className="font-display text-[2.9rem] font-semibold leading-[1.02] drop-shadow-[0_2px_18px_rgba(0,0,0,0.55)] sm:text-6xl md:text-[4.6rem]">
            <span className="block">Quiz</span>{' '}
            <span className="gold-text block">Servant de messe</span>
          </h1>
          <p className="mt-5 font-display text-[1.65rem] italic leading-snug text-gold-200 sm:text-3xl">{SLOGAN}</p>
          <p className="mt-4 max-w-md text-base leading-relaxed text-night-50 sm:text-lg">
            Servants de messe, jeunes, adultes, catéchistes et prêtres : apprenez la liturgie en jouant, avec une correction expliquée à chaque question.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <LinkButton to="/jouer" variant="gold" size="lg" className="animate-glow shine whitespace-nowrap px-9 text-lg" icon={<Play className="h-5 w-5" />}>
              Commencer à jouer
            </LinkButton>
            <a
              href="#categories"
              className="inline-flex min-h-14 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/35 bg-night-950/45 px-7 font-semibold text-white backdrop-blur transition hover:border-gold-300 hover:bg-white/15"
            >
              Découvrir les catégories <ArrowRight className="h-5 w-5" aria-hidden />
            </a>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm text-night-100">
            {totalQuestions > 0 && <li className="flex items-center gap-1.5"><span className="font-display text-2xl font-semibold text-gold-300">{totalQuestions}</span> questions</li>}
            {categoryCount > 0 && <li className="flex items-center gap-1.5"><span className="font-display text-2xl font-semibold text-gold-300">{categoryCount}</span> catégories</li>}
            <li className="flex items-center gap-1.5"><span className="font-display text-2xl font-semibold text-gold-300">4</span> niveaux</li>
            <li className="flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-gold-300" aria-hidden /> 100 % gratuit</li>
          </ul>
        </div>
      </div>
    </section>
  )
}
