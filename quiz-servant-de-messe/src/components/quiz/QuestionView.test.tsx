import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AnswerResult, PlayQuestion } from '@/lib/types'
import { QuestionView } from './QuestionView'

const question: PlayQuestion = {
  position: 0, total: 5, id: 'q1', type: 'single', statement: 'Comment s’appelle le plat qui reçoit le pain ?',
  difficulty: 'debutant', categoryName: 'Objets liturgiques', timeLimitSeconds: 20, remainingMs: 20000, score: 0,
  options: [{ id: 'a', label: 'La patène' }, { id: 'b', label: 'Le ciboire' }],
}

describe('QuestionView', () => {
  it('affiche l’énoncé, la catégorie et des propositions accessibles (radio)', () => {
    render(<QuestionView question={question} selected={[]} onToggle={() => undefined} locked={false} result={null} />)
    expect(screen.getByText(question.statement)).toBeInTheDocument()
    expect(screen.getByText('Objets liturgiques')).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(2)
  })

  it('signale la sélection et appelle onToggle', async () => {
    const onToggle = vi.fn()
    render(<QuestionView question={question} selected={['a']} onToggle={onToggle} locked={false} result={null} />)
    expect(screen.getByRole('radio', { name: /La patène/ })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('radio', { name: /Le ciboire/ }))
    expect(onToggle).toHaveBeenCalledWith('b')
  })

  it('utilise des cases à cocher pour les choix multiples', () => {
    render(<QuestionView question={{ ...question, type: 'multiple' }} selected={[]} onToggle={() => undefined} locked={false} result={null} />)
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    expect(screen.getByText(/Plusieurs réponses sont possibles/)).toBeInTheDocument()
  })

  it('verrouille les réponses et indique la bonne réponse sans reposer sur la seule couleur', () => {
    const result = { correctOptionIds: ['a'] } as AnswerResult
    render(<QuestionView question={question} selected={['b']} onToggle={() => undefined} locked result={result} />)
    expect(screen.getByRole('radio', { name: /La patène/ })).toBeDisabled()
    expect(screen.getByText('Bonne réponse')).toBeInTheDocument()
    expect(screen.getByText('Votre réponse, incorrecte')).toBeInTheDocument()
  })
})
