import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Layout } from '@/components/layout/Layout'
import { RequireAdmin, RequireAuth } from '@/components/layout/Guards'
import { Spinner } from '@/components/ui/Feedback'
import AboutPage from '@/pages/AboutPage'
import HomePage from '@/pages/HomePage'
import NotFoundPage from '@/pages/NotFoundPage'
import PlayPage from '@/pages/PlayPage'
import QuizPage from '@/pages/QuizPage'
import ResultPage from '@/pages/ResultPage'
import LoginPage from '@/pages/auth/LoginPage'
import { ForgotPasswordPage, ResetPasswordPage } from '@/pages/auth/PasswordPages'
import RegisterPage from '@/pages/auth/RegisterPage'

// Pages chargées à la demande (moins de code pour les joueurs qui ne les utilisent pas)
const LeaderboardPage = lazy(() => import('@/pages/LeaderboardPage'))
const ProfilePage = lazy(() => import('@/pages/ProfilePage'))
const CompetitionsPage = lazy(() => import('@/pages/CompetitionsPage'))
const CompetitionDetailPage = lazy(() => import('@/pages/CompetitionDetailPage'))
const MatchesPage = lazy(() => import('@/pages/MatchesPage'))
const RoomPage = lazy(() => import('@/pages/RoomPage'))
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout'))
const DashboardPage = lazy(() => import('@/pages/admin/DashboardPage'))
const QuestionsPage = lazy(() => import('@/pages/admin/QuestionsPage'))
const QuestionEditorPage = lazy(() => import('@/pages/admin/QuestionEditorPage'))
const CategoriesPage = lazy(() => import('@/pages/admin/CategoriesPage'))
const AdminCompetitionsPage = lazy(() => import('@/pages/admin/AdminCompetitionsPage'))
const NewsPage = lazy(() => import('@/pages/admin/NewsPage'))
const UsersPage = lazy(() => import('@/pages/admin/UsersPage'))
const ResultsPage = lazy(() => import('@/pages/admin/ResultsPage'))
const SettingsPage = lazy(() => import('@/pages/admin/SettingsPage'))
const JournalPage = lazy(() => import('@/pages/admin/JournalPage'))

export default function App() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="jouer" element={<PlayPage />} />
          <Route path="partie/:gameId" element={<QuizPage />} />
          <Route path="resultat/:gameId" element={<ResultPage />} />
          <Route path="classement" element={<LeaderboardPage />} />
          <Route path="a-propos" element={<AboutPage />} />
          <Route path="championnat" element={<CompetitionsPage />} />
          <Route path="championnat/:id" element={<CompetitionDetailPage />} />
          <Route path="duel" element={<MatchesPage mode="duel" />} />
          <Route path="equipe" element={<MatchesPage mode="team" />} />
          <Route path="salon/:matchId" element={<RequireAuth><RoomPage /></RequireAuth>} />
          <Route path="connexion" element={<LoginPage />} />
          <Route path="inscription" element={<RegisterPage />} />
          <Route path="mot-de-passe-oublie" element={<ForgotPasswordPage />} />
          <Route path="nouveau-mot-de-passe" element={<ResetPasswordPage />} />
          <Route path="profil" element={<RequireAuth><ProfilePage /></RequireAuth>} />
          <Route path="admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
            <Route index element={<DashboardPage />} />
            <Route path="questions" element={<QuestionsPage />} />
            <Route path="questions/:id" element={<QuestionEditorPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="competitions" element={<AdminCompetitionsPage />} />
            <Route path="actualites" element={<NewsPage />} />
            <Route path="utilisateurs" element={<UsersPage />} />
            <Route path="resultats" element={<ResultsPage />} />
            <Route path="reglages" element={<SettingsPage />} />
            <Route path="journal" element={<JournalPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
