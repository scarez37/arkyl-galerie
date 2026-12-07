import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { OfflineNotice } from '@/components/layout/Guards'
import { Button } from '@/components/ui/Button'
import { Notice, Spinner } from '@/components/ui/Feedback'
import { TextField } from '@/components/ui/Form'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { errorMessage } from '@/lib/errors'
import { AuthShell } from './AuthShell'

export function ForgotPasswordPage() {
  const { configured, requestPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!configured) return <OfflineNotice feature="La réinitialisation du mot de passe" />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await requestPasswordReset(email)
      setSent(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Mot de passe oublié" subtitle="Nous vous envoyons un lien pour en choisir un nouveau.">
      {sent ? (
        <Notice tone="info">Si un compte existe pour <strong>{email}</strong>, un e-mail vient d’être envoyé. Pensez à regarder dans les courriers indésirables.</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <Notice tone="warn">{error}</Notice>}
          <TextField label="Adresse e-mail" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" variant="gold" size="lg" className="w-full" loading={busy}>Envoyer le lien</Button>
        </form>
      )}
      <p className="text-center text-sm"><Link to="/connexion" className="font-medium text-night-700 underline">Retour à la connexion</Link></p>
    </AuthShell>
  )
}

/** Page ouverte depuis le lien reçu par e-mail : Supabase ouvre alors une session temporaire. */
export function ResetPasswordPage() {
  const { configured, loading, user, updatePassword } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!configured) return <OfflineNotice feature="La réinitialisation du mot de passe" />
  if (loading) return <Spinner label="Vérification du lien…" />
  if (!user) {
    return (
      <AuthShell title="Lien invalide ou expiré">
        <Notice tone="warn">Ce lien n’est plus valable. Demandez-en un nouveau.</Notice>
        <Link to="/mot-de-passe-oublie" className="block text-center font-semibold text-gold-700 underline">Demander un nouveau lien</Link>
      </AuthShell>
    )
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password.length < 8) return setError('Le mot de passe doit contenir au moins 8 caractères.')
    if (password !== confirm) return setError('Les deux mots de passe ne sont pas identiques.')
    setBusy(true)
    setError(null)
    try {
      await updatePassword(password)
      toast.success('Mot de passe modifié.')
      navigate('/profil', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Nouveau mot de passe">
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice tone="warn">{error}</Notice>}
        <TextField label="Nouveau mot de passe" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="8 caractères minimum." />
        <TextField label="Confirmer" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <Button type="submit" variant="gold" size="lg" className="w-full" loading={busy}>Enregistrer</Button>
      </form>
    </AuthShell>
  )
}
