import { describe, expect, it } from 'vitest'
import { validateQuestion, type QuestionDraft } from './questionValidation'

const ok: QuestionDraft = {
  type: 'single',
  statement: 'Quelle est la couleur de l’Avent ?',
  explanation: 'La couleur liturgique de l’Avent est le violet.',
  reference: '',
  referenceVerified: false,
  options: [
    { label: 'Violet', isCorrect: true },
    { label: 'Vert', isCorrect: false },
  ],
}

describe('validateQuestion', () => {
  it('accepte une question valide', () => expect(validateQuestion(ok)).toEqual([]))
  it('exige une explication', () => {
    expect(validateQuestion({ ...ok, explanation: '' }).join(' ')).toMatch(/explication/i)
  })
  it('un choix unique exige exactement une bonne réponse', () => {
    const two = { ...ok, options: ok.options.map((o) => ({ ...o, isCorrect: true })) }
    expect(validateQuestion(two).join(' ')).toMatch(/exactement une bonne réponse/)
    const none = { ...ok, options: ok.options.map((o) => ({ ...o, isCorrect: false })) }
    expect(validateQuestion(none).join(' ')).toMatch(/exactement une bonne réponse/)
  })
  it('un choix multiple exige au moins deux bonnes et une mauvaise réponse', () => {
    const multi: QuestionDraft = { ...ok, type: 'multiple', options: [
      { label: 'A', isCorrect: true }, { label: 'B', isCorrect: false }, { label: 'C', isCorrect: false },
    ] }
    expect(validateQuestion(multi).join(' ')).toMatch(/au moins deux bonnes/)
    const all: QuestionDraft = { ...multi, options: multi.options.map((o) => ({ ...o, isCorrect: true })) }
    expect(validateQuestion(all).join(' ')).toMatch(/au moins une mauvaise/)
    const fine: QuestionDraft = { ...multi, options: [{ label: 'A', isCorrect: true }, { label: 'B', isCorrect: true }, { label: 'C', isCorrect: false }] }
    expect(validateQuestion(fine)).toEqual([])
  })
  it('vrai/faux : deux propositions et une seule bonne', () => {
    const tf: QuestionDraft = { ...ok, type: 'true_false', options: [{ label: 'Vrai', isCorrect: true }, { label: 'Faux', isCorrect: false }] }
    expect(validateQuestion(tf)).toEqual([])
    expect(validateQuestion({ ...tf, options: [...tf.options, { label: 'Peut-être', isCorrect: false }] }).length).toBeGreaterThan(0)
  })
  it('refuse une référence « vérifiée » mais vide, et des propositions vides', () => {
    expect(validateQuestion({ ...ok, referenceVerified: true }).join(' ')).toMatch(/vérifiée/)
    expect(validateQuestion({ ...ok, options: [{ label: '', isCorrect: true }, { label: 'Vert', isCorrect: false }] }).join(' ')).toMatch(/proposition/)
  })
})
