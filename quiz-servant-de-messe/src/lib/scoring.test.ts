import { describe, expect, it } from 'vitest'
import { isExactAnswer, pointsFor, speedBonus } from './scoring'

describe('speedBonus', () => {
  it('donne le bonus maximal pour une réponse immédiate', () => {
    expect(speedBonus(5, 0, 20_000)).toBe(5)
  })
  it('diminue régulièrement avec le temps (même exemple que les tests SQL : 5 s sur 20 s → 4)', () => {
    expect(speedBonus(5, 5_000, 20_000)).toBe(4)
    expect(speedBonus(5, 10_000, 20_000)).toBe(3) // 2,5 arrondi à 3
    expect(speedBonus(5, 15_000, 20_000)).toBe(1) // 1,25 arrondi à 1
  })
  it('vaut 0 à la fin du temps imparti et ne devient jamais négatif', () => {
    expect(speedBonus(5, 20_000, 20_000)).toBe(0)
    expect(speedBonus(5, 99_000, 20_000)).toBe(0)
  })
  it('ignore les temps négatifs et les limites nulles', () => {
    expect(speedBonus(5, -50, 20_000)).toBe(5)
    expect(speedBonus(5, 1_000, 0)).toBe(0)
  })
  it('respecte un bonus réglé par l’administrateur (y compris 0)', () => {
    expect(speedBonus(0, 0, 20_000)).toBe(0)
    expect(speedBonus(10, 0, 20_000)).toBe(10)
  })
})

describe('pointsFor', () => {
  it('une mauvaise réponse vaut 0 point, sans bonus', () => {
    expect(pointsFor(false, 10, 5, 0, 20_000)).toEqual({ points: 0, bonus: 0 })
  })
  it('une bonne réponse vaut 10 points + bonus', () => {
    expect(pointsFor(true, 10, 5, 0, 20_000)).toEqual({ points: 15, bonus: 5 })
    expect(pointsFor(true, 10, 5, 20_000, 20_000)).toEqual({ points: 10, bonus: 0 })
  })
})

describe('isExactAnswer', () => {
  it('exige exactement les bonnes réponses', () => {
    expect(isExactAnswer(['a', 'b'], ['b', 'a'])).toBe(true)
    expect(isExactAnswer(['a'], ['a', 'b'])).toBe(false)
    expect(isExactAnswer(['a', 'b', 'c'], ['a', 'b'])).toBe(false)
    expect(isExactAnswer(['a', 'c'], ['a', 'b'])).toBe(false)
  })
  it('une absence de réponse n’est jamais juste', () => {
    expect(isExactAnswer([], [])).toBe(false)
    expect(isExactAnswer([], ['a'])).toBe(false)
  })
})
