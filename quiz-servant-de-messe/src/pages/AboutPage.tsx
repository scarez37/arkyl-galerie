import { Link } from 'react-router-dom'
import { BookOpenCheck, Gauge, Lock, MapPin, Medal, Scale, Swords, Zap } from 'lucide-react'
import { BadgeEmblem } from '@/components/game/BadgeEmblem'
import { LevelLadder } from '@/components/game/LevelLadder'
import { LevelBadge } from '@/components/ui/Misc'
import { Notice } from '@/components/ui/Feedback'
import { useCatalog } from '@/context/CatalogContext'
import { BADGES } from '@/lib/badges'
import { LEVELS } from '@/lib/levels'
import { speedBonus } from '@/lib/scoring'

export default function AboutPage() {
  const { settings } = useCatalog()
  const limit = settings.defaultTimeLimit
  const example = [
    { label: 'Réponse immédiate', ms: 0 },
    { label: `Réponse à ${Math.round(limit / 2)} s`, ms: (limit / 2) * 1000 },
    { label: `Réponse à ${limit} s`, ms: limit * 1000 },
  ]

  return (
    <>
      <section className="section-night" aria-labelledby="h-about">
        <div className="mx-auto grid max-w-5xl items-center gap-8 px-4 py-10 sm:py-14 md:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.28em] text-gold-300">À propos</p>
            <h1 id="h-about" className="font-display text-4xl font-semibold leading-tight text-white sm:text-5xl">Un quiz pour apprendre à servir avec science et foi</h1>
            <p className="mt-4 text-night-100">
              Quiz Servant de messe est un outil <strong className="text-white">gratuit, éducatif et ludique</strong> destiné aux servants de messe, aux jeunes, aux adultes, aux
              catéchistes et aux prêtres. Il aide à mieux connaître la messe, ses objets, ses gestes et son sens — il ne remplace ni la formation
              reçue dans la paroisse, ni l’autorité du curé et de l’évêque.
            </p>
          </div>
          <img
            src="/images/servants-priere.jpg"
            width={1200}
            height={880}
            decoding="async"
            alt="Jeunes servants de messe en polo blanc et jaune, les mains jointes dans la cour de leur paroisse"
            className="aspect-[4/3] w-full rounded-3xl object-cover shadow-lift ring-2 ring-gold-400/50"
          />
        </div>
      </section>
    <div className="mx-auto max-w-4xl space-y-14 px-4 py-10">
      <Section icon={Gauge} title="Comment sont calculés les points ?">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong>{settings.pointsCorrect} points</strong> pour une bonne réponse.</li>
          <li>
            Un <strong>bonus de rapidité jusqu’à {settings.speedBonusMax} points</strong>, qui diminue de façon régulière jusqu’à 0 quand le temps imparti s’écoule.
          </li>
          <li><strong>0 point</strong> pour une mauvaise réponse ou une absence de réponse.</li>
          <li>Pour une question à réponses multiples, il faut cocher <strong>exactement</strong> les bonnes réponses.</li>
          <li>Le chronomètre est mesuré par le serveur : le navigateur ne peut pas modifier le score.</li>
        </ul>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="mb-2 text-left text-night-500">Exemple avec {limit} secondes par question (bonne réponse)</caption>
            <thead><tr className="border-b border-night-100 text-night-500"><th className="py-2 pr-4 font-medium">Moment de la réponse</th><th className="py-2 pr-4 font-medium">Bonus</th><th className="py-2 font-medium">Total</th></tr></thead>
            <tbody>
              {example.map((e) => {
                const b = speedBonus(settings.speedBonusMax, e.ms, limit * 1000)
                return (
                  <tr key={e.label} className="border-b border-night-50"><td className="py-2 pr-4">{e.label}</td><td className="py-2 pr-4">+{b}</td><td className="py-2 font-semibold">{settings.pointsCorrect + b} pts</td></tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-night-500">Ces valeurs sont réglables par l’administrateur ; cette page affiche toujours les valeurs en vigueur.</p>
      </Section>

      <Section icon={Zap} title="XP, niveaux de joueur et défis">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong>1 point gagné = 1 XP.</strong> Les XP sont le total des points de vos parties <strong>terminées</strong>, calculé par le serveur.</li>
          <li>Votre <strong>niveau de joueur</strong> (de 1 à 10) se déduit de vos XP avec le barème ci-dessous. Il ne dépend que de vos parties : il ne peut pas être modifié depuis le navigateur.</li>
          <li>La <strong>série</strong> compte les jours consécutifs (heure UTC) où vous avez terminé au moins une partie.</li>
          <li>Les <strong>défis</strong> du jour et de la semaine (lundi 00 h UTC → dimanche) sont des repères avec une progression réelle ; ils ne donnent pas de points.</li>
        </ul>
        <LevelLadder current={null} />
        <p className="text-sm text-night-500">Les niveaux de joueur sont distincts des quatre niveaux de difficulté des questions et des récompenses ci-dessous.</p>
      </Section>

      <Section icon={Medal} title="Les quatre niveaux de difficulté">
        <ul className="grid gap-3 sm:grid-cols-2">
          {LEVELS.map((l) => (
            <li key={l.id} className="rounded-xl border border-night-100 bg-night-50/50 p-4">
              <LevelBadge level={l.id} />
              <p className="mt-2 font-semibold">{l.name} <span className="font-normal text-night-500">— {l.subtitle}</span></p>
              <p className="text-sm text-night-600">{l.description}</p>
              <p className="mt-1 text-xs italic text-night-500">{l.inspiration}</p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-night-600">
          Au niveau <strong>Saint Augustin</strong>, les questions sont des mises en situation complexes : responsables, servants, parents et prêtres.
          Les personnages cités sont fictifs ; toute ressemblance avec des personnes réelles est involontaire.
        </p>
      </Section>

      <Section icon={Swords} title="Les modes de jeu">
        <ul className="space-y-1.5">
          <li><strong>Solo</strong> — à votre rythme, avec ou sans compte (sans compte, le score n’est pas enregistré).</li>
          <li><strong>Duel</strong> — deux joueurs, mêmes questions ; le salon se rejoint avec un code. Compte requis.</li>
          <li><strong>Équipe</strong> — plusieurs équipes ; le score d’équipe est la moyenne des membres (le total est aussi affiché). Compte requis.</li>
          <li><strong>Championnat</strong> — compétition organisée par un administrateur, avec dates, questions identiques pour tous et classement. Compte requis.</li>
        </ul>
        <Notice tone="info"><strong>Les modes Duel, Équipe et Championnat sont réels :</strong> ils s’appuient sur le serveur (Supabase) et ne sont jamais simulés. Sans serveur configuré, l’application le dit clairement.</Notice>
      </Section>

      <Section icon={Scale} title="Classements et récompenses">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Le classement général additionne les points des parties <strong>terminées</strong> ; une partie abandonnée ne compte pas.</li>
          <li>Classements hebdomadaire (depuis le lundi 00 h UTC) et mensuel (depuis le 1<sup>er</sup> du mois, 00 h UTC), et par catégorie.</li>
          <li>En cas d’égalité de points : meilleure moyenne de réussite, puis moins de parties jouées.</li>
          <li>Classement des paroisses : uniquement les joueurs ayant accepté d’afficher leur paroisse, avec au moins 2 joueurs par paroisse ; score = moyenne de points par joueur.</li>
          <li>Championnat : meilleur score d’une tentative, puis temps total le plus court.</li>
        </ul>
        <h3 className="mt-5 font-display text-2xl font-semibold">Récompenses virtuelles</h3>
        <ul className="mt-2 space-y-2">
          {BADGES.map((b) => (
            <li key={b.code} className="flex items-center gap-4 rounded-xl border border-night-100 p-3">
              <BadgeEmblem code={b.code} earned size={56} />
              <div>
                <p className="font-semibold text-night-900">{b.name}</p>
                <p className="text-sm text-night-600">{b.criteria}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section icon={BookOpenCheck} title="Fiabilité du contenu liturgique">
        <Notice tone="warn" title="Les questions actuelles sont des questions de démonstration, à valider">
          Elles ont été rédigées à partir de la Bible, du Catéchisme de l’Église catholique et de la Présentation générale du Missel romain, mais
          <strong> aucune n’a encore été relue par une personne compétente</strong> ni confrontée aux textes officiels. Les références indiquées sont
          marquées « à vérifier » tant qu’elles ne l’ont pas été.
        </Notice>
        <ul className="mt-4 list-disc space-y-1.5 pl-5">
          <li>Chaque question a une <strong>explication</strong> et, quand c’est possible, une <strong>référence</strong> ; sinon elle indique « Référence officielle à valider ».</li>
          <li>Une règle <strong>universelle</strong> de l’Église n’est pas une règle <strong>locale</strong> (diocèse, pays, paroisse). Les questions concernées sont signalées <em className="not-italic"><MapPin className="inline h-3.5 w-3.5" aria-hidden /> « Usage local : à confirmer auprès de votre curé »</em>.</li>
          <li>Seuls les administrateurs peuvent marquer une question « validée ». En cas de doute, l’autorité est le curé et les textes liturgiques officiels.</li>
        </ul>
      </Section>

      <Section icon={Lock} title="Vie privée">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Publics : votre <strong>pseudonyme</strong> et vos points. Votre <strong>paroisse</strong> n’est affichée que si vous l’acceptez expressément.</li>
          <li>Jamais publics : votre adresse e-mail, votre prénom, votre ville. L’équipe d’administration peut voir votre e-mail pour gérer les comptes.</li>
          <li>Vous pouvez <strong>supprimer votre compte et toutes vos données</strong> à tout moment depuis votre profil.</li>
          <li>Aucune publicité, aucune revente de données.</li>
        </ul>
      </Section>

      <p className="text-center">
        <Link to="/jouer" className="font-semibold text-gold-700 underline">Retour au jeu</Link>
      </p>
    </div>
    </>
  )
}

function Section({ icon: Icon, title, children }: { icon: React.ComponentType<{ className?: string }>; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-3 font-display text-3xl font-semibold text-night-900">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-night-900 text-gold-300"><Icon className="h-5 w-5" aria-hidden /></span>
        {title}
      </h2>
      <div className="space-y-3 leading-relaxed text-night-700">{children}</div>
    </section>
  )
}
