import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { MailCheck, UserPlus } from 'lucide-react'
import { OfflineNotice } from '@/components/layout/Guards'
import { Button, LinkButton } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Feedback'
import { Checkbox, TextField } from '@/components/ui/Form'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { CONSENT_VERSION } from '@/lib/config'
import { errorMessage } from '@/lib/errors'
import { isPseudoAvailable } from '@/services/social'
import { AuthShell } from './AuthShell'

const PSEUDO_RE = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9_.-]{3,20}$/

type PseudoState = 'idle' | 'invalid' | 'checking' | 'free' | 'taken' | 'unknown'

export default function RegisterPage() {
  const { configured, user, signUp } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [pseudo, setPseudo] = useState('')
  const [firstName, setFirstName] = useState('')
  const [parish, setParish] = useState('')
  const [city, setCity] = useState('')
  const [showParish, setShowParish] = useState(false)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pseudoState, setPseudoState] = useState<PseudoState>('idle')
  const [confirmationSent, setConfirmationSent] = useState(false)

  // Disponibilité du pseudonyme (vérifiée après une courte pause de frappe)
  useEffect(() => {
    if (!configured) return
    if (!pseudo) return setPseudoState('idle')
    if (!PSEUDO_RE.test(pseudo)) return setPseudoState('invalid')
    setPseudoState('checking')
    let active = true
    const id = window.setTimeout(() => {
      isPseudoAvailable(pseudo)
        .then((ok) => active && setPseudoState(ok ? 'free' : 'taken'))
        .catch(() => active && setPseudoState('unknown'))
    }, 400)
    return () => {
      active = false
      window.clearTimeout(id)
    }
  }, [pseudo, configured])

  if (!configured) return <OfflineNotice feature="La création de compte" />
  if (user && !confirmationSent) return <Navigate to="/jouer" replace />

  const pseudoMessage: Record<PseudoState, string | null> = {
    idle: null,
    invalid: '3 à 20 caractères : lettres, chiffres, point, tiret ou souligné (sans espace).',
    checking: null,
    free: null,
    taken: 'Ce pseudonyme est déjà pris. Essayez-en un autre.',
    unknown: null,
  }
  const passwordError = password && password.length < 8 ? 'Au moins 8 caractères.' : null
  const confirmError = confirm && confirm !== password ? 'Les mots de passe ne correspondent pas.' : null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!PSEUDO_RE.test(pseudo) || pseudoState === 'taken') return setError('Choisissez un pseudonyme valide et disponible.')
    if (password.length < 8) return setError('Le mot de passe doit contenir au moins 8 caractères.')
    if (password !== confirm) return setError('Les deux mots de passe ne sont pas identiques.')
    if (!consent) return setError('Pour créer un compte, cochez la case d’acceptation en bas du formulaire.')
    setBusy(true)
    try {
      const signedIn = await signUp({ email, password, pseudo, firstName, parish, city, showParishPublic: showParish, consentVersion: CONSENT_VERSION })
      if (signedIn) {
        toast.success('Compte créé. Bienvenue !')
        navigate('/jouer', { replace: true })
      } else {
        setConfirmationSent(true)
      }
    } catch (err) {
      setError(errorMessage(err, 'Impossible de créer le compte pour le moment.'))
    } finally {
      setBusy(false)
    }
  }

  if (confirmationSent) {
    return (
      <AuthShell title="Vérifiez vos e-mails">
        <div className="space-y-3 text-center">
          <MailCheck className="mx-auto h-12 w-12 text-gold-600" aria-hidden />
          <p>Un message de confirmation a été envoyé à <strong>{email}</strong>. Cliquez sur le lien qu’il contient pour activer votre compte, puis connectez-vous.</p>
          <p className="text-sm text-night-500">Rien reçu ? Regardez dans vos courriers indésirables.</p>
          <LinkButton to="/connexion" variant="primary" className="w-full">Aller à la connexion</LinkButton>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Créer un compte" subtitle="Gratuit. Enregistrez vos scores et suivez vos progrès.">
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice tone="warn">{error}</Notice>}
        <TextField label="Pseudonyme" required value={pseudo} onChange={(e) => setPseudo(e.target.value.trim())} maxLength={20} autoComplete="nickname"
          error={pseudoMessage[pseudoState]}
          hint={pseudoState === 'free' ? '✓ Pseudonyme disponible' : pseudoState === 'checking' ? 'Vérification…' : 'Visible dans les classements. Évitez votre nom complet.'} />
        <TextField label="Adresse e-mail" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} hint="Jamais affichée publiquement." />
        <TextField label="Mot de passe" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={passwordError} hint="8 caractères minimum." />
        <TextField label="Confirmer le mot de passe" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={confirmError} />

        <fieldset className="space-y-4 rounded-xl border border-night-100 p-4">
          <legend className="px-2 text-sm font-semibold text-night-700">Facultatif</legend>
          <TextField label="Prénom" value={firstName} maxLength={40} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" hint="Visible par vous et par l’administrateur principal uniquement." />
          <TextField label="Paroisse" value={parish} maxLength={80} onChange={(e) => setParish(e.target.value)} />
          <TextField label="Ville" value={city} maxLength={60} onChange={(e) => setCity(e.target.value)} />
          <Checkbox
            checked={showParish}
            disabled={!parish.trim()}
            onChange={(e) => setShowParish(e.target.checked)}
            label="J’accepte que ma paroisse soit affichée à côté de mon pseudonyme"
            hint="Nécessaire pour compter dans le classement des paroisses. Modifiable à tout moment."
          />
        </fieldset>

        <Checkbox
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          required
          label="J’accepte que mon pseudonyme et mes points apparaissent dans les classements, et que mes données soient traitées comme expliqué sur la page À propos."
          hint={<>Aucune publicité, aucune revente de données. Voir <Link to="/a-propos" className="underline">À propos</Link>. Si vous êtes mineur(e), demandez l’accord d’un parent ou du responsable des servants.</>}
        />

        <Button type="submit" variant="gold" size="lg" className="w-full" loading={busy} icon={<UserPlus className="h-5 w-5" />}>
          Créer mon compte
        </Button>
      </form>
      <p className="text-center text-sm text-night-600">Déjà inscrit(e) ? <Link to="/connexion" className="font-semibold text-gold-700 underline">Se connecter</Link></p>
    </AuthShell>
  )
}
