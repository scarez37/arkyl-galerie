import { describe, expect, it } from 'vitest'
import { errorMessage } from './errors'

describe('errorMessage', () => {
  it('traduit les codes du serveur', () => {
    expect(errorMessage({ message: 'no_questions' })).toMatch(/Aucune question/)
    expect(errorMessage({ message: 'competition_attempts_exhausted' })).toMatch(/tentatives/)
    expect(errorMessage({ message: 'game_incomplete_finish_it' })).toMatch(/pas terminée/)
  })
  it('distingue invalid_teams (2 à 6 équipes) de invalid_team', () => {
    expect(errorMessage({ message: 'invalid_teams' })).toMatch(/2 et 6/)
    expect(errorMessage({ message: 'invalid_team' })).toBe('Équipe inconnue.')
  })
  it('traduit les erreurs d’authentification', () => {
    expect(errorMessage({ message: 'Invalid login credentials' })).toBe('E-mail ou mot de passe incorrect.')
    expect(errorMessage(new Error('Failed to fetch'))).toMatch(/Internet/)
  })
  it('traduit les codes PostgreSQL de contrainte (suppression d’un élément utilisé)', () => {
    expect(errorMessage({ code: '23001', message: 'update or delete violates RESTRICT' })).toMatch(/désactivez/)
    expect(errorMessage({ code: '23503', message: 'x' })).toMatch(/désactivez/)
    expect(errorMessage({ code: '23505', message: 'duplicate key value' })).toMatch(/déjà utilisée/)
    expect(errorMessage({ code: '42501', message: 'permission denied' })).toMatch(/autorisation/)
  })
  it('conserve l’explication en français des questions invalides', () => {
    expect(errorMessage({ message: 'invalid_question: un choix unique demande exactement une bonne réponse (question 1234)' })).toMatch(/choix unique/)
  })
  it('n’affiche jamais une trace technique inconnue', () => {
    const m = errorMessage({ message: 'ERROR: relation "x" does not exist at character 14' })
    expect(m).not.toMatch(/relation/)
    expect(m).toMatch(/erreur est survenue/)
    expect(errorMessage(null)).toMatch(/erreur est survenue/)
  })
})

describe('UserFacingError', () => {
  it('transmet tel quel un message déjà rédigé pour l’utilisateur', async () => {
    const { UserFacingError } = await import('./errors')
    expect(errorMessage(new UserFacingError('Aucune question disponible pour ce choix.'))).toBe('Aucune question disponible pour ce choix.')
  })
})
