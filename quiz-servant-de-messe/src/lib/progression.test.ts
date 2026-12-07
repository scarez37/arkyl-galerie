import { describe, expect, it } from 'vitest'
import { PLAYER_LEVELS, levelForXp } from './progression'

describe('niveaux de joueur (barème d’XP)', () => {
  it('le barème est strictement croissant, commence à 0 XP et compte 10 niveaux', () => {
    expect(PLAYER_LEVELS).toHaveLength(10)
    expect(PLAYER_LEVELS[0].minXp).toBe(0)
    for (let i = 1; i < PLAYER_LEVELS.length; i++) {
      expect(PLAYER_LEVELS[i].minXp).toBeGreaterThan(PLAYER_LEVELS[i - 1].minXp)
      expect(PLAYER_LEVELS[i].level).toBe(i + 1)
    }
  })

  it('0 XP : niveau 1, 0 %', () => {
    const l = levelForXp(0)
    expect(l.level).toBe(1)
    expect(l.title).toBe('Aspirant')
    expect(l.percent).toBe(0)
    expect(l.remaining).toBe(100)
    expect(l.isMax).toBe(false)
  })

  it('franchit un niveau exactement au seuil (99 → niveau 1, 100 → niveau 2)', () => {
    expect(levelForXp(99).level).toBe(1)
    expect(levelForXp(99).remaining).toBe(1)
    expect(levelForXp(100).level).toBe(2)
    expect(levelForXp(100).percent).toBe(0)
    expect(levelForXp(249).level).toBe(2)
    expect(levelForXp(250).level).toBe(3)
  })

  it('pourcentage dans le niveau courant', () => {
    // niveau 2 : de 100 à 250 XP (150 XP) ; 175 XP = 50 %
    const l = levelForXp(175)
    expect(l.level).toBe(2)
    expect(l.into).toBe(75)
    expect(l.percent).toBe(50)
    expect(l.next?.level).toBe(3)
  })

  it('niveau maximal : plus de niveau suivant, barre pleine', () => {
    const l = levelForXp(999_999)
    expect(l.level).toBe(10)
    expect(l.isMax).toBe(true)
    expect(l.ceiling).toBeNull()
    expect(l.next).toBeNull()
    expect(l.percent).toBe(100)
    expect(l.remaining).toBe(0)
  })

  it('valeurs invalides ramenées à 0 XP', () => {
    expect(levelForXp(-50).level).toBe(1)
    expect(levelForXp(Number.NaN).xp).toBe(0)
    expect(levelForXp(12.9).xp).toBe(12)
  })
})
