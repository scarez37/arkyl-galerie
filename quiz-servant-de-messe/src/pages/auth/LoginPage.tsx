import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { LogIn } from 'lucide-react'
import { OfflineNotice } from '@/components/layout/Guards'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Feedback'
import { TextField } from '@/components/ui/Form'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { errorMessage } from '@/lib/errors'
import { AuthShell } from './AuthShell'

export default function LoginPage() {
  const { configured, user, signIn } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/jouer'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!configured) return <OfflineNotice feature="La connexion" />
  if (user) return <Navigate to={from} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await signIn(email, password)
      toast.success('Connexion réussie. Bienvenue !')
      navigate(from, { replace: true })
    } catch (err) {
      setError(errorMessage(err, 'Connexion impossible. Vérifiez vos informations.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Connexion" subtitle="Retrouvez vos scores, vos récompenses et votre rang.">
      <form onSubmit={submit} className="space-y-4" noValidate={false}>
        {error && <Notice tone="warn">{error}</Notice>}
        <TextField label="Adresse e-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField label="Mot de passe" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" variant="gold" size="lg" className="w-full" loading={busy} icon={<LogIn className="h-5 w-5" />}>
          Se connecter
        </Button>
      </form>
      <div className="flex flex-col gap-2 text-center text-sm">
        <Link to="/mot-de-passe-oublie" className="font-medium text-night-700 underline">Mot de passe oublié ?</Link>
        <p className="text-night-600">Pas encore de compte ? <Link to="/inscription" className="font-semibold text-gold-700 underline">Créer un compte gratuit</Link></p>
      </div>
    </AuthShell>
  )
}
