import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))

import { RequireAdmin, RequireAuth } from './Guards'

const renderAt = (ui: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={['/secret']}>
      <Routes>
        <Route path="/secret" element={ui} />
        <Route path="/connexion" element={<p>PAGE DE CONNEXION</p>} />
      </Routes>
    </MemoryRouter>,
  )

describe('gardes d’accès (affichage uniquement ; la vraie protection est dans la base)', () => {
  beforeEach(() => {
    auth.value = { configured: true, loading: false, user: null, profile: null, isAdmin: false }
  })

  it('RequireAuth renvoie un visiteur vers la connexion', () => {
    renderAt(<RequireAuth><p>CONTENU PRIVÉ</p></RequireAuth>)
    expect(screen.getByText('PAGE DE CONNEXION')).toBeInTheDocument()
    expect(screen.queryByText('CONTENU PRIVÉ')).not.toBeInTheDocument()
  })

  it('RequireAuth laisse passer un utilisateur connecté', () => {
    auth.value = { configured: true, loading: false, user: { id: 'u' }, profile: { role: 'player' }, isAdmin: false }
    renderAt(<RequireAuth><p>CONTENU PRIVÉ</p></RequireAuth>)
    expect(screen.getByText('CONTENU PRIVÉ')).toBeInTheDocument()
  })

  it('RequireAdmin refuse un joueur ordinaire', () => {
    auth.value = { configured: true, loading: false, user: { id: 'u' }, profile: { role: 'player' }, isAdmin: false }
    renderAt(<RequireAdmin><p>ADMIN</p></RequireAdmin>)
    expect(screen.getByText('Accès réservé aux administrateurs')).toBeInTheDocument()
    expect(screen.queryByText('ADMIN')).not.toBeInTheDocument()
  })

  it('RequireAdmin laisse passer un administrateur', () => {
    auth.value = { configured: true, loading: false, user: { id: 'u' }, profile: { role: 'admin' }, isAdmin: true }
    renderAt(<RequireAdmin><p>ADMIN</p></RequireAdmin>)
    expect(screen.getByText('ADMIN')).toBeInTheDocument()
  })

  it('sans serveur configuré, explique honnêtement au lieu de simuler', () => {
    auth.value = { configured: false, loading: false, user: null, profile: null, isAdmin: false }
    renderAt(<RequireAdmin><p>ADMIN</p></RequireAdmin>)
    expect(screen.getByText('Nécessite la connexion au serveur')).toBeInTheDocument()
    expect(screen.getByText(/mode démonstration hors ligne/i)).toBeInTheDocument()
  })
})
