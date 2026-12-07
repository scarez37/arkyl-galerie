import { Link } from 'react-router-dom'
import { ArrowRight, Crown, Flame, HeartHandshake, ListChecks, Newspaper, Play, Swords, Target, Trophy, UserRound, Users, Zap } from 'lucide-react'
import { BadgeEmblem } from '@/components/game/BadgeEmblem'
import { LevelLadder } from '@/components/game/LevelLadder'
import { LevelRing } from '@/components/game/LevelRing'
import { BellIcon, CandleIcon, ChaliceIcon } from '@/components/icons/Liturgical'
import { CategoryCard } from '@/components/home/CategoryCard'
import { LinkButton } from '@/components/ui/Button'
import { EmptyState, ErrorBox, Skeleton } from '@/components/ui/Feedback'
import { Card, LevelBadge, Pill, SectionTitle, Tabs } from '@/components/ui/Misc'
import { Reveal } from '@/components/ui/Reveal'
import { useAuth } from '@/context/AuthContext'
import { useCatalog } from '@/context/CatalogContext'
import { useAsync } from '@/hooks/useAsync'
import { BADGES } from '@/lib/badges'
import { formatDate } from '@/lib/format'
import { LEVELS } from '@/lib/levels'
import { levelForXp } from '@/lib/progression'
import { loadNews } from '@/services/catalog'
import { fetchBadges, fetchLeaderboard, type Period } from '@/services/social'
import { useState } from 'react'

/* ───────────── Comment ça marche ───────────── */
const STEPS = [
  { icon: ListChecks, title: 'Choisis', text: 'Une catégorie, un niveau, le nombre de questions et le temps par question.' },
  { icon: CandleIcon, title: 'Réponds', text: 'Une question à la fois, chronomètre en main : plus tu es rapide, plus le bonus est grand.' },
  { icon: ChaliceIcon, title: 'Apprends', text: 'Après chaque réponse : la correction, une explication claire et la référence.' },
  { icon: Trophy, title: 'Progresse', text: 'Gagne des XP, monte de niveau, relève des défis et grimpe au classement.' },
]

export function HowItWorks() {
  return (
    <section aria-labelledby="h-how" className="mx-auto max-w-6xl px-4">
      <SectionTitle id="h-how" eyebrow="Comment ça marche" title="Quatre étapes, quelques minutes" />
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <Reveal as="li" key={s.title} delay={i * 80} className="card-surface card-lift relative flex items-start gap-4 overflow-hidden p-4 sm:block sm:p-5">
            <span className="absolute -right-1 -top-3 font-display text-8xl font-semibold text-night-50" aria-hidden>{i + 1}</span>
            <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-night-800 to-night-950 text-gold-300 shadow-card"><s.icon className="h-6 w-6" aria-hidden /></span>
            <div className="relative min-w-0">
              <h3 className="font-display text-2xl font-semibold sm:mt-4">{s.title}</h3>
              <p className="mt-0.5 text-sm leading-relaxed text-night-600 sm:mt-1">{s.text}</p>
            </div>
          </Reveal>
        ))}
      </ol>
    </section>
  )
}

/* ───────────── Catégories ───────────── */
export function CategoriesSection() {
  const { categories, loading, error, reload } = useCatalog()
  const total = categories.reduce((a, c) => a + c.total, 0)
  return (
    <section id="categories" aria-labelledby="h-cat" className="mx-auto max-w-6xl scroll-mt-24 px-4">
      <SectionTitle id="h-cat" eyebrow="Catégories" title="Huit thèmes pour tout apprendre">
        {total > 0 && `${total} questions réparties en quatre niveaux. Touche une carte pour lancer le quiz de la catégorie.`}
      </SectionTitle>
      {error && <ErrorBox message={error} onRetry={reload} />}
      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-80" />)}</div>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((c, i) => (
            <Reveal as="li" key={c.id} delay={(i % 4) * 70}>
              <CategoryCard c={c} />
            </Reveal>
          ))}
        </ul>
      )}
    </section>
  )
}

/* ───────────── Modes de jeu ───────────── */
export function ModesSection() {
  const { configured } = useAuth()
  const modes = [
    { to: '/jouer#solo', icon: UserRound, title: 'Solo', text: 'Entraîne-toi à ton rythme : catégorie, niveau et chronomètre au choix.', cta: 'Jouer en solo', needs: false },
    { to: '/duel', icon: Swords, title: 'Duel', text: 'Défie un ami avec un code de salon : mêmes questions, même chrono.', cta: 'Lancer un duel', needs: true },
    { to: '/equipe', icon: Users, title: 'Équipe', text: 'Forme des équipes (groupes, paroisses) : le score moyen par joueur décide.', cta: 'Créer une équipe', needs: true },
    { to: '/championnat', icon: Trophy, title: 'Championnat', text: 'Des compétitions organisées avec dates, tentatives limitées et classement.', cta: 'Voir les championnats', needs: true },
  ]
  return (
    <section aria-labelledby="h-modes" className="section-night py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4">
        <SectionTitle id="h-modes" eyebrow="Modes de jeu" title="Seul, à deux, en équipe ou en championnat" dark>
          Quatre façons de jouer, toutes réellement disponibles dès que le serveur est connecté.
        </SectionTitle>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {modes.map((m, i) => (
            <Reveal as="li" key={m.title} delay={i * 80}>
              <Link to={m.to} className="glass card-lift group relative flex h-full flex-col gap-3 p-6 !border-white/12 hover:!border-gold-400/70 hover:!bg-white/10">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-gold-300 to-gold-600 text-night-950 shadow-card transition group-hover:scale-110 group-hover:rotate-3">
                  <m.icon className="h-7 w-7" aria-hidden />
                </span>
                <h3 className="font-display text-3xl font-semibold text-white">{m.title}</h3>
                <p className="flex-1 text-sm leading-relaxed text-night-100">{m.text}</p>
                {m.needs && !configured && <Pill className="w-fit bg-gold-400/15 text-gold-200 ring-gold-400/40">Nécessite Supabase</Pill>}
                <span className="inline-flex items-center gap-2 font-semibold text-gold-300">{m.cta} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden /></span>
              </Link>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  )
}

/* ───────────── Niveaux de difficulté ───────────── */
export function LevelsSection() {
  return (
    <section aria-labelledby="h-lvl" className="mx-auto max-w-6xl px-4">
      <SectionTitle id="h-lvl" eyebrow="Niveaux de difficulté" title="De Postulant à Saint Augustin">
        Quatre marches pour monter en compétence. Choisis ton niveau, ou laisse-les se mélanger.
      </SectionTitle>
      <ol className="grid items-end gap-4 md:grid-cols-2 lg:grid-cols-4">
        {LEVELS.map((l, i) => (
          <Reveal as="li" key={l.id} delay={i * 90} className={i === 0 ? 'lg:pt-14' : i === 1 ? 'lg:pt-9' : i === 2 ? 'lg:pt-4' : ''}>
            <div className={`card-surface card-lift relative flex h-full flex-col gap-3 overflow-hidden p-5 ${l.rank === 4 ? '!border-gold-400 bg-gradient-to-br from-night-900 to-night-950 text-white' : ''}`}>
              <span className={`absolute -right-2 -top-4 font-display text-8xl font-semibold ${l.rank === 4 ? 'text-white/5' : 'text-night-50'}`} aria-hidden>{l.rank}</span>
              <div className="relative flex items-center gap-1" aria-hidden>
                {LEVELS.map((x) => <span key={x.id} className={`h-1.5 w-7 rounded-full ${x.rank <= l.rank ? 'bg-gold-500' : l.rank === 4 ? 'bg-white/15' : 'bg-night-100'}`} />)}
              </div>
              <LevelBadge level={l.id} className="relative w-fit" />
              <h3 className="relative font-display text-3xl font-semibold">{l.name}</h3>
              <p className={`relative text-xs font-semibold uppercase tracking-wider ${l.rank === 4 ? 'text-gold-300' : 'text-gold-700'}`}>{l.subtitle}</p>
              <p className={`relative flex-1 text-sm leading-relaxed ${l.rank === 4 ? 'text-night-100' : 'text-night-600'}`}>{l.description}</p>
              <Link to={`/jouer?niveau=${l.id}#solo`} className={`relative inline-flex items-center gap-1.5 font-semibold ${l.rank === 4 ? 'text-gold-300' : 'text-wine-700'}`}>
                Jouer ce niveau <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </Reveal>
        ))}
      </ol>
    </section>
  )
}

/* ───────────── Progression : XP, niveaux, récompenses ───────────── */
export function RewardsSection() {
  const { user, configured } = useAuth()
  const { settings } = useCatalog()
  const badges = useAsync(fetchBadges, 'badges-home', !!user && configured)
  const byCode = new Map((badges.data ?? []).map((b) => [b.code, b]))
  return (
    <section aria-labelledby="h-rewards" className="section-night py-16 sm:py-20">
      <div className="mx-auto max-w-6xl space-y-12 px-4">
        <div>
          <SectionTitle id="h-rewards" eyebrow="Progression" title="Gagne des XP, monte de niveau" dark>
            Chaque point gagné en partie vaut 1 XP : une bonne réponse rapporte {settings.pointsCorrect} points, plus jusqu’à {settings.speedBonusMax} points de bonus de rapidité.
            Les points sont calculés par le serveur, jamais par ton navigateur.
          </SectionTitle>
          <Reveal>
            <LevelLadder current={null} dark />
          </Reveal>
        </div>

        <div>
          <h3 className="mb-5 flex items-center gap-2 font-display text-3xl font-semibold text-white"><Crown className="h-6 w-6 text-gold-300" aria-hidden /> Badges et trophées</h3>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {BADGES.map((b, i) => {
              const s = byCode.get(b.code)
              const earned = !!s?.earned
              return (
                <Reveal as="li" key={b.code} delay={i * 70}>
                  <div className={`glass flex h-full flex-col items-center gap-3 p-5 text-center ${earned ? '!border-gold-400/70' : ''}`}>
                    <BadgeEmblem code={b.code} earned={earned} size={88} onDark />
                    <h4 className="font-display text-2xl font-semibold leading-tight text-white">{b.name}</h4>
                    <p className="flex-1 text-xs leading-relaxed text-night-200">{b.criteria}</p>
                    {user && s ? (
                      <p className={`text-xs font-bold uppercase tracking-wider ${earned ? 'text-gold-300' : 'text-night-300'}`}>{earned ? 'Obtenue' : `${s.progress} / ${s.target}`}</p>
                    ) : (
                      <p className="text-xs font-bold uppercase tracking-wider text-night-300">À débloquer</p>
                    )}
                  </div>
                </Reveal>
              )
            })}
          </ul>
        </div>

        {!user && (
          <Reveal>
            <div className="glass flex flex-col items-center gap-6 p-6 text-center sm:flex-row sm:p-8 sm:text-left">
              <LevelRing level={1} percent={0} size={120} />
              <div className="flex-1">
                <h3 className="font-display text-3xl font-semibold text-white">Ton point de départ : niveau 1 — Aspirant</h3>
                <p className="mt-2 text-night-100">
                  Avec un compte, tes XP, ta série de jours, tes défis, tes badges et ton rang sont enregistrés par le serveur et visibles sur ton profil.
                  Les critères sont publics et identiques pour tous.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-3 sm:justify-start">
                  {configured ? (
                    <>
                      <LinkButton to="/inscription" variant="gold" icon={<Zap className="h-4 w-4" />}>Créer mon compte</LinkButton>
                      <LinkButton to="/connexion" variant="light">Connexion</LinkButton>
                    </>
                  ) : (
                    <>
                      <LinkButton to="/jouer#solo" variant="gold" icon={<Play className="h-4 w-4" />}>Jouer en mode démonstration</LinkButton>
                      <span className="self-center text-sm text-night-200">Les comptes et la progression nécessitent Supabase.</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </Reveal>
        )}
      </div>
    </section>
  )
}

/* ───────────── Classement + actualités ───────────── */
export function LeaderboardNews() {
  const { configured } = useAuth()
  const [period, setPeriod] = useState<Extract<Period, 'week' | 'all'>>('all')
  const top = useAsync(() => fetchLeaderboard(period, null, 5), `home-top-${period}`, configured)
  const news = useAsync(() => loadNews(3), 'home-news', configured)
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 lg:grid-cols-[1.25fr_1fr]">
      <section aria-labelledby="h-top">
        <SectionTitle id="h-top" eyebrow="Classement" title="Meilleurs joueurs" />
        {configured && (
          <div className="mb-4">
            <Tabs<'week' | 'all'> label="Période du classement" value={period} onChange={setPeriod} tabs={[{ id: 'all', label: 'Général' }, { id: 'week', label: 'Cette semaine' }]} />
          </div>
        )}
        {!configured ? (
          <EmptyState title="Classement indisponible hors ligne">
            Les classements reposent sur des scores enregistrés par le serveur. Ils apparaîtront ici dès que le projet sera relié à Supabase.
          </EmptyState>
        ) : top.loading ? (
          <Skeleton className="h-72" />
        ) : top.error ? (
          <ErrorBox message={top.error} onRetry={top.reload} />
        ) : !top.data || top.data.length === 0 ? (
          <EmptyState title={period === 'week' ? 'Personne n’a encore joué cette semaine' : 'Pas encore de joueurs classés'} action={<LinkButton to="/jouer" variant="gold">Sois le premier !</LinkButton>}>
            Termine une partie pour apparaître au classement.
          </EmptyState>
        ) : (
          <Card className="overflow-hidden">
            <ol>
              {top.data.map((r) => (
                <li key={r.rank + r.pseudo} className={`flex items-center gap-3 border-b border-night-100 px-4 py-3.5 last:border-0 sm:gap-4 sm:px-5 ${r.rank === 1 ? 'bg-gradient-to-r from-gold-50 to-white' : ''}`}>
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-bold ${r.rank === 1 ? 'bg-gradient-to-br from-gold-300 to-gold-600 text-night-950 shadow-card' : r.rank === 2 ? 'bg-night-100 text-night-700' : r.rank === 3 ? 'bg-wine-50 text-wine-700' : 'bg-night-50 text-night-600'}`}>
                    {r.rank === 1 ? <Crown className="h-5 w-5" aria-label="1er" /> : r.rank}
                  </span>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-night-700 to-night-900 font-display text-lg font-semibold text-gold-300" aria-hidden>
                    {r.pseudo.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{r.pseudo}</span>
                    <span className="block truncate text-xs text-night-500">
                      {period === 'all' && <span className="font-semibold text-gold-700">Niv. {levelForXp(r.totalPoints).level} · {levelForXp(r.totalPoints).title}</span>}
                      {period === 'all' && r.parish && ' · '}
                      {r.parish}
                    </span>
                  </span>
                  <span className="text-right font-display text-2xl font-semibold leading-none">{r.totalPoints}<span className="block text-[0.65rem] font-sans font-semibold uppercase tracking-wider text-night-400">{period === 'all' ? 'XP' : 'pts'}</span></span>
                </li>
              ))}
            </ol>
            <Link to="/classement" className="flex min-h-12 items-center justify-center gap-2 bg-night-900 text-sm font-semibold text-gold-300 transition hover:bg-night-800">
              <Trophy className="h-4 w-4" aria-hidden /> Voir tous les classements
            </Link>
          </Card>
        )}
      </section>

      <section aria-labelledby="h-news">
        <SectionTitle id="h-news" eyebrow="Actualités" title="À la une" />
        {!configured ? (
          <EmptyState title="Aucune actualité">Les actualités sont publiées depuis l’espace d’administration (Supabase requis).</EmptyState>
        ) : news.loading ? (
          <Skeleton className="h-40" />
        ) : news.error ? (
          <ErrorBox message={news.error} onRetry={news.reload} />
        ) : !news.data || news.data.length === 0 ? (
          <EmptyState title="Aucune actualité pour le moment" />
        ) : (
          <ul className="space-y-3">
            {news.data.map((n) => (
              <li key={n.id} className="card-surface border-l-4 !border-l-gold-500 p-5">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gold-700"><Newspaper className="h-3.5 w-3.5" aria-hidden /> {formatDate(n.publishedAt)}</p>
                <h3 className="mt-1 font-display text-xl font-semibold">{n.title}</h3>
                <p className="mt-1 whitespace-pre-line text-sm text-night-600">{n.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/* ───────────── Communauté (photos) ───────────── */
export function CommunitySection() {
  const { user, configured } = useAuth()
  return (
    <section aria-labelledby="h-community" className="mx-auto grid max-w-6xl items-center gap-10 px-4 lg:grid-cols-2">
      <Reveal className="relative mx-auto w-full max-w-xl">
        <div className="absolute -left-3 -top-3 h-full w-full rounded-3xl border-2 border-gold-400/60" aria-hidden />
        <img
          src="/images/servants-priere.jpg"
          width={1200}
          height={880}
          loading="lazy"
          decoding="async"
          alt="Des jeunes servants de messe en polo blanc et jaune, les mains jointes, dans la cour de leur paroisse"
          className="relative aspect-[4/3] w-full rounded-3xl object-cover shadow-lift"
        />
        <img
          src="/images/servants-duo.jpg"
          width={1000}
          height={768}
          loading="lazy"
          decoding="async"
          alt="Deux servants de messe en aube blanche, la main sur le cœur"
          className="absolute -bottom-6 -right-2 w-[42%] rounded-2xl border-4 border-white object-cover shadow-lift sm:-right-6"
        />
      </Reveal>
      <Reveal delay={120}>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.28em] text-gold-700">Une communauté</p>
        <h2 id="h-community" className="font-display text-4xl font-semibold leading-[1.08] sm:text-[2.8rem]">Servir avec amour, respect et fidélité</h2>
        <div className="ornament mt-4 max-w-[11rem]" aria-hidden><span className="text-xs">✦</span></div>
        <p className="mt-4 text-lg leading-relaxed text-night-600">
          Ce quiz est fait pour les servants de messe et pour tous ceux qui les accompagnent : responsables, parents, catéchistes et prêtres.
          Apprendre ensemble, c’est mieux servir l’autel.
        </p>
        <ul className="mt-5 space-y-3">
          {[
            { icon: BellIcon, t: 'Un défi entre amis', d: 'Duel, équipes de paroisse ou championnat : joue avec ton groupe.' },
            { icon: Flame, t: 'Un rendez-vous régulier', d: 'Une série de jours, des défis chaque semaine et des niveaux à franchir.' },
            { icon: HeartHandshake, t: 'Un contenu sérieux', d: 'Chaque question est expliquée et signale quand une référence reste à valider.' },
          ].map((x) => (
            <li key={x.t} className="flex gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-night-900 text-gold-300"><x.icon className="h-5 w-5" aria-hidden /></span>
              <span><span className="block font-semibold text-night-900">{x.t}</span><span className="text-sm text-night-600">{x.d}</span></span>
            </li>
          ))}
        </ul>
        <div className="mt-7 flex flex-wrap gap-3">
          <LinkButton to="/jouer" variant="gold" size="lg" icon={<Play className="h-5 w-5" />}>Commencer à jouer</LinkButton>
          {!user && configured && <LinkButton to="/inscription" variant="outline" size="lg" icon={<Zap className="h-5 w-5" />}>Créer mon compte</LinkButton>}
        </div>
      </Reveal>
    </section>
  )
}

/* ───────────── Appel final ───────────── */
export function FinalCta() {
  return (
    <section className="relative isolate mx-4 overflow-hidden rounded-3xl bg-night-950 px-6 py-16 text-center text-white shadow-lift sm:mx-auto sm:max-w-6xl sm:py-20" aria-labelledby="h-final">
      <img src="/images/servants-groupe-900.jpg" alt="" aria-hidden loading="lazy" decoding="async" className="absolute inset-0 -z-10 h-full w-full object-cover object-[50%_40%] opacity-45" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-night-950 via-night-950/70 to-night-950/40" aria-hidden />
      <h2 id="h-final" className="font-display text-4xl font-semibold sm:text-6xl">Prêt à servir avec science et foi ?</h2>
      <p className="mx-auto mt-3 max-w-xl text-lg text-night-100">Une partie dure quelques minutes. Chaque réponse est une occasion d’apprendre.</p>
      <LinkButton to="/jouer" variant="gold" size="lg" className="mt-8 animate-glow px-10 text-lg" icon={<Play className="h-5 w-5" />}>Commencer à jouer</LinkButton>
      <p className="mt-5 flex items-center justify-center gap-2 text-sm text-night-200"><Target className="h-4 w-4 text-gold-300" aria-hidden /> Gratuit, sans publicité.</p>
    </section>
  )
}
