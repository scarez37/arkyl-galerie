import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/renderApp'

describe('parcours hors ligne (mode démonstration)', () => {
  it('la page d’accueil présente les 8 catégories et les deux actions principales', async () => {
    renderApp('/')
    expect(await screen.findByRole('heading', { name: /Quiz\s+Servant de messe/ })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Commencer à jouer/ }).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: /Découvrir les catégories/ })).toBeInTheDocument()
    const cats = await screen.findByRole('heading', { name: /Huit thèmes/ })
    expect(cats).toBeInTheDocument()
    expect(await screen.findByText('Liturgie et déroulement de la messe')).toBeInTheDocument()
    expect(screen.getByText('Culture catholique générale')).toBeInTheDocument()
    // Le classement n'est pas simulé hors ligne
    expect(screen.getByText('Classement indisponible hors ligne')).toBeInTheDocument()
  })

  it('l’en-tête propose Accueil, Jouer, Classement, À propos et Connexion', async () => {
    renderApp('/')
    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' })
    for (const label of ['Accueil', 'Jouer', 'Classement', 'À propos']) expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Connexion/ }).length).toBeGreaterThan(0)
  })

  it('joue une partie complète de 5 questions et affiche un résultat NON officiel avec correction', async () => {
    const user = userEvent.setup()
    renderApp('/jouer')
    await screen.findByRole('heading', { name: /Partie solo/ })
    await user.click(await screen.findByRole('radio', { name: '5' }))
    await user.click(screen.getByRole('button', { name: /Commencer à jouer/ }))

    for (let i = 1; i <= 5; i++) {
      await screen.findByText(new RegExp(`Question ${i}`))
      const choice = screen.queryAllByRole('radio')[0] ?? screen.getAllByRole('checkbox')[0]
      await user.click(choice)
      await user.click(screen.getByRole('button', { name: 'Valider ma réponse' }))
      // La correction apparaît après chaque réponse, avec une explication
      expect(await screen.findByRole('region', { name: 'Correction' })).toBeInTheDocument()
      expect(screen.getByText('Explication')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: i === 5 ? 'Voir mon résultat' : 'Question suivante' }))
    }

    expect(await screen.findByText(/score non enregistré, non officiel/i)).toBeInTheDocument()
    expect(screen.getByText('Correction détaillée')).toBeInTheDocument()
    expect(screen.getByText('Bonnes réponses')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Rejouer/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Voir le classement/ })).not.toBeInTheDocument()
  })

  it('une partie de démonstration rechargée n’existe plus (rien n’est stocké dans le navigateur)', async () => {
    renderApp('/partie/local-inexistant')
    expect(await screen.findByText(/n’existe plus/)).toBeInTheDocument()
  })

  it.each([
    ['/classement', /Nécessite la connexion au serveur/],
    ['/duel', /Nécessite la connexion au serveur/],
    ['/equipe', /Nécessite la connexion au serveur/],
    ['/championnat', /Nécessite la connexion au serveur/],
    ['/connexion', /Nécessite la connexion au serveur/],
    ['/inscription', /Nécessite la connexion au serveur/],
    ['/profil', /Nécessite la connexion au serveur/],
    ['/admin', /Nécessite la connexion au serveur/],
  ])('%s explique que le serveur est requis au lieu de simuler', async (path, text) => {
    renderApp(path)
    await waitFor(() => expect(screen.getByText(text)).toBeInTheDocument())
  })

  it('la page À propos affiche les règles de points et les critères des récompenses', async () => {
    renderApp('/a-propos')
    expect(await screen.findByText(/Comment sont calculés les points/)).toBeInTheDocument()
    expect(screen.getByText('Maître de la liturgie')).toBeInTheDocument()
    expect(screen.getByText(/questions de démonstration, à valider/)).toBeInTheDocument()
  })

  it('une URL inconnue affiche une page 404 utile', async () => {
    renderApp('/n-importe-quoi')
    expect(await screen.findByText('Page introuvable')).toBeInTheDocument()
  })
})
