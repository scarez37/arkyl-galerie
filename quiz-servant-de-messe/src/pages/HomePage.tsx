import { ProgressPanel } from '@/components/game/ProgressPanel'
import { Hero } from '@/components/home/Hero'
import {
  CategoriesSection,
  CommunitySection,
  FinalCta,
  HowItWorks,
  LeaderboardNews,
  LevelsSection,
  ModesSection,
  RewardsSection,
} from '@/components/home/Sections'
import { StatsStrip } from '@/components/home/StatsStrip'
import { Reveal } from '@/components/ui/Reveal'
import { useAuth } from '@/context/AuthContext'
import { useCatalog } from '@/context/CatalogContext'

export default function HomePage() {
  const { categories } = useCatalog()
  const { user, configured } = useAuth()
  const totalQuestions = categories.reduce((a, c) => a + c.total, 0)

  return (
    <>
      <Hero totalQuestions={totalQuestions} categoryCount={categories.length} />
      <StatsStrip totalQuestions={totalQuestions} categoryCount={categories.length} />
      <div className="space-y-16 pb-16 pt-14 sm:space-y-24 sm:pb-24 sm:pt-20">
        {user && configured && (
          <section aria-label="Mon parcours" className="mx-auto max-w-6xl px-4">
            <Reveal>
              <ProgressPanel compact />
            </Reveal>
          </section>
        )}
        <HowItWorks />
        <CategoriesSection />
        <ModesSection />
        <LevelsSection />
        <RewardsSection />
        <LeaderboardNews />
        <CommunitySection />
        <FinalCta />
      </div>
    </>
  )
}
