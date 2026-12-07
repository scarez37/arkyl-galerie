import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BadgeEmblem } from './BadgeEmblem'
import { LevelLadder } from './LevelLadder'
import { LevelRing } from './LevelRing'
import { Objectives } from './Objectives'
import { Podium } from './Podium'
import { XpBar } from './XpBar'

describe('composants du jeu', () => {
  it('anneau de niveau : texte alternatif lisible', () => {
    render(<LevelRing level={4} percent={37} />)
    expect(screen.getByRole('img', { name: /Niveau 4, 37 % du niveau suivant/ })).toBeInTheDocument()
  })

  it('deux anneaux sur la même page n’ont pas le même identifiant de dégradé (sinon l’un est invisible)', () => {
    const { container } = render(
      <>
        <LevelRing level={2} percent={30} size={190} />
        <LevelRing level={2} percent={30} size={132} />
      </>,
    )
    const ids = [...container.querySelectorAll('linearGradient')].map((g) => g.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    for (const c of container.querySelectorAll('circle[stroke^="url(#"]')) {
      const ref = c.getAttribute('stroke')!.slice(5, -1)
      expect(ids).toContain(ref)
    }
  })

  it('barre d’XP : valeur bornée entre 0 et 100', () => {
    render(<XpBar percent={250} label="XP" />)
    expect(screen.getByRole('progressbar', { name: 'XP' })).toHaveAttribute('aria-valuenow', '100')
  })

  it('défis : progression, états « réussi » annoncés et compteur', () => {
    render(
      <Objectives
        items={[
          { code: 'a', scope: 'day', name: 'Jouer une partie aujourd’hui', progress: 1, target: 1, done: true },
          { code: 'b', scope: 'week', name: 'Terminer 3 parties cette semaine', progress: 2, target: 3, done: false },
        ]}
      />,
    )
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Terminer 3 parties cette semaine' })).toHaveAttribute('aria-valuenow', '2')
    expect(screen.getByText(/réussi/)).toBeInTheDocument()
    expect(screen.getByText(/2 sur 3/)).toBeInTheDocument()
  })

  it('échelle des niveaux : 10 niveaux, le niveau courant est signalé', () => {
    render(<LevelLadder current={3} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
    expect(screen.getByText('Crucifère').closest('li')).toHaveAttribute('aria-current', 'step')
  })

  it('médaillon : verrouillé tant que la récompense n’est pas obtenue', () => {
    const { container, rerender } = render(<BadgeEmblem code="champion" earned={false} />)
    expect(container.querySelector('svg.lucide-lock')).toBeInTheDocument()
    rerender(<BadgeEmblem code="champion" earned />)
    expect(container.querySelector('svg.lucide-lock')).not.toBeInTheDocument()
  })

  it('podium : trois premiers, niveau affiché seulement si demandé', () => {
    const rows = [
      { rank: 1, pseudo: 'Alice', parish: null, totalPoints: 300, gamesPlayed: 5, avgPercent: 90, bestScore: 80, isMe: false },
      { rank: 2, pseudo: 'Bob', parish: null, totalPoints: 120, gamesPlayed: 3, avgPercent: 70, bestScore: 50, isMe: true },
      { rank: 3, pseudo: 'Chloé', parish: null, totalPoints: 40, gamesPlayed: 1, avgPercent: 60, bestScore: 40, isMe: false },
    ]
    const { rerender } = render(<Podium rows={rows} showLevel />)
    expect(screen.getByRole('list', { name: 'Podium' })).toBeInTheDocument()
    expect(screen.getByText('Bob (vous)')).toBeInTheDocument()
    // 300 XP → niveau 3 (250 ≤ 300 < 450), 120 XP → niveau 2, 40 XP → niveau 1
    expect(screen.getByText('Niv. 3')).toBeInTheDocument()
    expect(screen.getByText('Niv. 2')).toBeInTheDocument()
    expect(screen.getByText('Niv. 1')).toBeInTheDocument()
    rerender(<Podium rows={rows} showLevel={false} />)
    expect(screen.queryByText(/Niv\./)).not.toBeInTheDocument()
  })

  it('podium vide : rien n’est affiché', () => {
    const { container } = render(<Podium rows={[]} showLevel={false} />)
    expect(container).toBeEmptyDOMElement()
  })
})
