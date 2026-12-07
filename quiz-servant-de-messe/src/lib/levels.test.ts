import { describe, expect, it } from 'vitest'
import { LEVELS, isDifficulty, levelInfo, levelLabel, levelName } from './levels'

describe('niveaux', () => {
  it('utilise les noms demandés : Postulant, Samuel, Tarcisius, Saint Augustin', () => {
    expect(LEVELS.map((l) => l.name)).toEqual(['Postulant', 'Samuel', 'Tarcisius', 'Saint Augustin'])
    expect(LEVELS.map((l) => l.subtitle)).toEqual(['Débutant', 'Intermédiaire', 'Avancé', 'Expert'])
  })
  it('conserve les identifiants techniques stables de la base', () => {
    expect(LEVELS.map((l) => l.id)).toEqual(['debutant', 'intermediaire', 'avance', 'expert'])
  })
  it('traduit un identifiant en nom affiché', () => {
    expect(levelName('expert')).toBe('Saint Augustin')
    expect(levelName(null)).toBe('Tous niveaux')
    expect(levelLabel('debutant')).toBe('Postulant (débutant)')
    expect(levelInfo('avance').rank).toBe(3)
  })
  it('reconnaît uniquement les niveaux valides', () => {
    expect(isDifficulty('samuel')).toBe(false)
    expect(isDifficulty('intermediaire')).toBe(true)
    expect(isDifficulty(null)).toBe(false)
  })
})
