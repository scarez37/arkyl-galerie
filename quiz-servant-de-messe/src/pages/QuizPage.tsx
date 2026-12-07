import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowRight, CheckCheck, DoorOpen, WifiOff, Zap } from 'lucide-react'
import { FeedbackPanel } from '@/components/quiz/FeedbackPanel'
import { QuestionView } from '@/components/quiz/QuestionView'
import { SegmentProgress } from '@/components/quiz/SegmentProgress'
import { TimerBar } from '@/components/quiz/TimerBar'
import { Button, LinkButton } from '@/components/ui/Button'
import { ErrorBox, Spinner } from '@/components/ui/Feedback'
import { ConfirmDialog } from '@/components/ui/Modal'
import { LevelBadge } from '@/components/ui/Misc'
import { useToast } from '@/context/ToastContext'
import { errorMessage } from '@/lib/errors'
import type { AnswerResult, PlayQuestion } from '@/lib/types'
import { forgetSession, type GameSession } from '@/services/engine'
import { openGame } from '@/services/play'

type Phase = 'loading' | 'question' | 'submitting' | 'feedback' | 'finishing' | 'error'

export default function QuizPage() {
  const { gameId = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()

  const [session, setSession] = useState<GameSession | null>(null)
  const [question, setQuestion] = useState<PlayQuestion | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [result, setResult] = useState<AnswerResult | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [remainingMs, setRemainingMs] = useState(0)
  const [score, setScore] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [confirmQuit, setConfirmQuit] = useState(false)

  const selectedRef = useRef<string[]>([])
  const busyRef = useRef(false)
  selectedRef.current = selected

  // Ouverture de la partie (déjà ouverte dans l'onglet, ou reprise depuis le serveur)
  useEffect(() => {
    let active = true
    setPhase('loading')
    openGame(gameId)
      .then(({ session: s, finished }) => {
        if (!active) return
        if (finished || !s) {
          navigate(`/resultat/${gameId}`, { replace: true })
          return
        }
        setSession(s)
        const q = s.current()
        if (!q) {
          // Toutes les questions sont jouées mais la partie n'est pas clôturée : on la termine
          void s
            .finish()
            .then(() => navigate(`/resultat/${gameId}`, { replace: true, state: { justFinished: true } }))
            .catch((e) => {
              setError(errorMessage(e))
              setPhase('error')
            })
          setPhase('finishing')
          return
        }
        setQuestion(q)
        setScore(q.score)
        setPhase('question')
      })
      .catch((e) => {
        if (!active) return
        setError(errorMessage(e))
        setPhase('error')
      })
    return () => {
      active = false
    }
  }, [gameId, navigate])

  const submit = useCallback(
    async (auto: boolean) => {
      if (!session || busyRef.current) return
      busyRef.current = true
      setPhase('submitting')
      try {
        const r = await session.submit(selectedRef.current)
        setResult(r)
        setScore(r.score)
        setPhase('feedback')
        if (auto && selectedRef.current.length === 0) toast.info('Temps écoulé : aucune réponse enregistrée.')
      } catch (e) {
        toast.error(errorMessage(e))
        setPhase('question')
      } finally {
        busyRef.current = false
      }
    },
    [session, toast],
  )

  // Chronomètre : décompte affiché, envoi automatique de la sélection courante à 0
  useEffect(() => {
    if (phase !== 'question' || !question) return
    const deadline = performance.now() + question.remainingMs
    setRemainingMs(question.remainingMs)
    const id = window.setInterval(() => {
      const left = Math.max(0, deadline - performance.now())
      setRemainingMs(left)
      if (left <= 0) {
        window.clearInterval(id)
        void submit(true)
      }
    }, 100)
    return () => window.clearInterval(id)
  }, [phase, question, submit])

  const toggle = useCallback(
    (id: string) => {
      if (!question || phase !== 'question') return
      setSelected((cur) => {
        if (question.type === 'multiple') return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
        return cur[0] === id ? cur : [id]
      })
    },
    [question, phase],
  )

  const next = useCallback(async () => {
    if (!session || !result) return
    setPhase('finishing')
    try {
      if (result.isLast) {
        await session.finish()
        forgetSession(session.gameId)
        navigate(`/resultat/${session.gameId}`, { replace: true, state: { justFinished: true } })
        return
      }
      const q = await session.next()
      if (!q) {
        await session.finish()
        navigate(`/resultat/${session.gameId}`, { replace: true, state: { justFinished: true } })
        return
      }
      setQuestion(q)
      setSelected([])
      setResult(null)
      setPhase('question')
    } catch (e) {
      toast.error(errorMessage(e))
      setPhase('feedback')
    }
  }, [session, result, navigate, toast])

  // Raccourcis clavier : 1-8 choisit une proposition, Entrée valide / passe à la suite
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (phase === 'question' && question) {
        const n = Number(e.key)
        if (n >= 1 && n <= question.options.length) {
          toggle(question.options[n - 1].id)
        } else if (e.key === 'Enter' && selectedRef.current.length > 0 && document.activeElement?.tagName !== 'BUTTON') {
          e.preventDefault()
          void submit(false)
        }
      } else if (phase === 'feedback' && e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') {
        e.preventDefault()
        void next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, question, toggle, submit, next])

  const quit = async () => {
    try {
      await session?.abandon()
    } catch {
      /* l'abandon est facultatif : on quitte quand même */
    }
    if (session) forgetSession(session.gameId)
    navigate('/jouer')
  }

  if (phase === 'loading') return <Spinner label="Préparation de la partie…" />
  if (phase === 'error' || !session)
    return (
      <div className="mx-auto max-w-xl space-y-4 px-4 py-16">
        <ErrorBox message={error ?? 'Partie introuvable.'} />
        <LinkButton to="/jouer" variant="primary">Retour à la sélection</LinkButton>
      </div>
    )
  if (!question) return <Spinner label="Fin de la partie…" />

  const position = question.position + 1
  const locked = phase !== 'question'
  const showTimer = phase === 'question' || phase === 'submitting'

  return (
    <div className="section-night min-h-[calc(100dvh-4.5rem)]">
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-5 sm:py-8">
      {!session.official && (
        <p className="flex items-center justify-center gap-2 rounded-lg bg-gold-50 px-3 py-2 text-center text-sm text-gold-900">
          <WifiOff className="h-4 w-4" aria-hidden /> Partie de démonstration : le score n’est pas enregistré et n’est pas officiel.
        </p>
      )}

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-display text-2xl font-semibold text-white">
            Question {position} <span className="text-night-300">/ {session.total}</span>
          </p>
          <LevelBadge level={question.difficulty} />
          <p className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-gold-400/15 px-4 py-1.5 text-sm font-bold text-gold-200 ring-1 ring-gold-400/50" aria-label={`Score : ${score} points`}>
            <Zap className="h-4 w-4" aria-hidden /> {score} pts
          </p>
        </div>
        <SegmentProgress done={phase === 'feedback' ? position : position - 1} total={session.total} />
        {showTimer && <TimerBar remainingMs={remainingMs} totalMs={session.timeLimitSeconds * 1000} paused={phase === 'submitting'} />}
      </header>

      <div key={question.id + question.position} className="animate-fade-up space-y-6 rounded-3xl bg-white p-5 shadow-lift sm:p-8">
        <QuestionView question={question} selected={selected} onToggle={toggle} locked={locked} result={result} />

        {phase === 'feedback' && result ? (
          <>
            <FeedbackPanel result={result} />
            <div className="sticky bottom-0 -mx-5 bg-gradient-to-t from-white via-white to-transparent px-5 pb-1 pt-4 sm:static sm:mx-0 sm:bg-none sm:p-0">
              <Button variant="gold" size="lg" className="w-full sm:w-auto" onClick={next} icon={result.isLast ? <CheckCheck className="h-5 w-5" /> : <ArrowRight className="h-5 w-5" />}>
                {result.isLast ? 'Voir mon résultat' : 'Question suivante'}
              </Button>
            </div>
          </>
        ) : phase === 'finishing' ? (
          <Spinner label="Un instant…" />
        ) : (
          <div className="sticky bottom-0 -mx-5 bg-gradient-to-t from-white via-white to-transparent px-5 pb-1 pt-4 sm:static sm:mx-0 sm:bg-none sm:p-0">
            <Button
              variant="gold"
              size="lg"
              className="w-full sm:w-auto"
              disabled={selected.length === 0}
              loading={phase === 'submitting'}
              onClick={() => void submit(false)}
            >
              Valider ma réponse
            </Button>
          </div>
        )}
      </div>

      <footer className="flex items-center justify-between pt-1 text-sm text-night-200">
        <span className="hidden sm:inline">Astuce : touches 1, 2, 3… pour répondre, Entrée pour valider.</span>
        <button type="button" onClick={() => setConfirmQuit(true)} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-medium text-wine-200 hover:bg-white/10">
          <DoorOpen className="h-4 w-4" aria-hidden /> Quitter la partie
        </button>
      </footer>

      <ConfirmDialog open={confirmQuit} title="Quitter la partie ?" confirmLabel="Quitter" onCancel={() => setConfirmQuit(false)} onConfirm={quit}>
        {session.official ? (
          <p>Une partie abandonnée n’est <strong>pas comptabilisée</strong> dans votre score ni dans les classements.</p>
        ) : (
          <p>Cette partie de démonstration sera perdue.</p>
        )}
        <p className="mt-2 text-sm">
          <Link className="font-semibold text-gold-700 underline" to="/a-propos">Voir les règles de points</Link>
        </p>
      </ConfirmDialog>
    </div>
    </div>
  )
}
