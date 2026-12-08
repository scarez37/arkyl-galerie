import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { isSupabaseConfigured } from '@/lib/config'
import { supabase } from '@/lib/supabase'
import type { Profile } from '@/lib/types'
import { fetchProfile } from '@/services/social'

export interface SignUpData {
  email: string
  password: string
  pseudo: string
  firstName: string
  parish: string
  city: string
  showParishPublic: boolean
  /** Version du texte (règles et confidentialité) que la personne vient d'accepter */
  consentVersion: string
}

interface AuthState {
  /** Vrai si un projet Supabase est configuré (sinon : mode démonstration hors ligne). */
  configured: boolean
  loading: boolean
  /** Le compte connecté ; null pour un visiteur ET pour un invité (voir `guest`) */
  user: User | null
  /** Vrai pour un invité : connexion anonyme, partie jouée sur le serveur mais jamais classée */
  guest: boolean
  profile: Profile | null
  /** admin ou super_admin, compte actif (affichage seulement : le serveur re-vérifie tout) */
  isAdmin: boolean
  isSuperAdmin: boolean
  signIn: (email: string, password: string) => Promise<void>
  /** Ouvre une session invité (connexion anonyme Supabase). Sans effet si une session existe déjà. */
  signInAsGuest: () => Promise<void>
  /** Renvoie true si la session est ouverte tout de suite, false si une confirmation par e-mail est requise. */
  signUp: (d: SignUpData) => Promise<boolean>
  signOut: () => Promise<void>
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  refreshProfile: () => Promise<void>
  setProfile: (p: Profile) => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured)

  // Session initiale + écoute des changements (connexion, déconnexion, jeton renouvelé)
  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      // Visiteur ou invité : il n'y a pas de profil à charger
      if (!data.session || data.session.user.is_anonymous) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
      if (!s || s.user.is_anonymous) {
        setProfile(null)
        setLoading(false)
      }
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  // Un invité (connexion anonyme) n'a ni profil public, ni compte : il est traité comme un visiteur, sauf pour jouer
  const guest = !!session?.user.is_anonymous
  const account = session && !guest ? session.user : null

  // Profil : rechargé quand l'utilisateur change
  const userId = account?.id ?? null
  useEffect(() => {
    if (!userId) return
    let active = true
    fetchProfile(userId)
      .then((p) => {
        if (active) setProfile(p)
      })
      .catch(() => {
        if (active) setProfile(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [userId])

  const refreshProfile = useCallback(async () => {
    if (!userId) return
    setProfile(await fetchProfile(userId))
  }, [userId])

  const value = useMemo<AuthState>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      user: account,
      guest,
      profile,
      isAdmin: (profile?.role === 'admin' || profile?.role === 'super_admin') && profile.status === 'active',
      isSuperAdmin: profile?.role === 'super_admin' && profile.status === 'active',
      async signIn(email, password) {
        if (!supabase) throw new Error('not configured')
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      },
      async signInAsGuest() {
        if (!supabase) throw new Error('not configured')
        const { data } = await supabase.auth.getSession()
        if (data.session) return
        const { error } = await supabase.auth.signInAnonymously()
        if (error) throw error
      },
      async signUp(d) {
        if (!supabase) throw new Error('not configured')
        const { data, error } = await supabase.auth.signUp({
          email: d.email.trim(),
          password: d.password,
          options: {
            emailRedirectTo: `${window.location.origin}/connexion`,
            data: {
              pseudo: d.pseudo.trim(),
              first_name: d.firstName.trim(),
              parish: d.parish.trim(),
              city: d.city.trim(),
              show_parish_public: d.showParishPublic && d.parish.trim() !== '',
              consent_version: d.consentVersion,
            },
          },
        })
        if (error) throw error
        // Adresse déjà inscrite : Supabase renvoie un utilisateur sans identité (pour ne pas révéler l'existence du compte)
        if (data.user && data.user.identities && data.user.identities.length === 0) {
          throw new Error('User already registered')
        }
        return !!data.session
      },
      async signOut() {
        if (!supabase) return
        const { error } = await supabase.auth.signOut()
        if (error) throw error
        setProfile(null)
      },
      async requestPasswordReset(email) {
        if (!supabase) throw new Error('not configured')
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/nouveau-mot-de-passe`,
        })
        if (error) throw error
      },
      async updatePassword(password) {
        if (!supabase) throw new Error('not configured')
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
      },
      refreshProfile,
      setProfile,
    }),
    [loading, account, guest, profile, refreshProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return ctx
}
