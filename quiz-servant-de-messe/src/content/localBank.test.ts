import { describe, expect, it } from 'vitest'
import { LOCAL_QUESTIONS, localCategories } from './localBank'

const EXPERT_NAMES = [
  'Respo KESSE CHRIST', 'Respo DJAMA CHRIST', 'Respo OGOU VIANNEY',
  'GOH LOÏC', 'BASSOLE WILLIAMS', 'ETTIEN ANNE', 'KESSE HANS', 'OGOU SWAGGY', 'MASCO DADJI', 'YAO MIENSAH',
  'MAMAN DADJI', 'PAPA BASSOLE', 'PAPA YOBOUET',
  'Père FRANCK HERMAN SOKO', 'Père ARNAUD TRAORÉ',
]

describe('banque de questions embarquée (démonstration)', () => {
  it('contient au moins 80 questions et 8 catégories', () => {
    expect(LOCAL_QUESTIONS.length).toBeGreaterThanOrEqual(80)
    expect(localCategories()).toHaveLength(8)
  })
  it('chaque catégorie a des questions', () => {
    for (const c of localCategories()) expect(c.total, c.name).toBeGreaterThan(0)
  })
  it('a des identifiants uniques', () => {
    const ids = LOCAL_QUESTIONS.map((q) => q.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('respecte les règles d’intégrité de chaque type de question', () => {
    for (const q of LOCAL_QUESTIONS) {
      const correct = q.options.filter((o) => o.correct).length
      const n = q.options.length
      if (q.type === 'single') expect(correct === 1 && n >= 2 && n <= 6, q.id).toBe(true)
      if (q.type === 'true_false') expect(correct === 1 && n === 2, q.id).toBe(true)
      if (q.type === 'multiple') expect(correct >= 2 && correct < n && n >= 3 && n <= 8, q.id).toBe(true)
      expect(q.explanation.length, `${q.id} : explication`).toBeGreaterThan(20)
      expect(new Set(q.options.map((o) => o.label)).size, `${q.id} : propositions en double`).toBe(n)
    }
  })
  it('n’invente aucune référence : elles restent à valider', () => {
    // Le champ « reference » n'est jamais présenté comme vérifié en mode hors ligne (voir localEngine)
    for (const q of LOCAL_QUESTIONS) expect(q.reference === null || q.reference.length > 3, q.id).toBe(true)
  })
  it('propose les quatre niveaux, dont des mises en situation Saint Augustin', () => {
    const levels = new Set(LOCAL_QUESTIONS.map((q) => q.difficulty))
    expect([...levels].sort()).toEqual(['avance', 'debutant', 'expert', 'intermediaire'])
  })
  it('utilise les personnages demandés dans les situations du niveau Saint Augustin', () => {
    const expert = LOCAL_QUESTIONS.filter((q) => q.difficulty === 'expert')
    expect(expert.length).toBeGreaterThanOrEqual(15)
    const text = (q: (typeof expert)[number]) => `${q.statement} ${q.options.map((o) => o.label).join(' ')}`
    const used = new Set<string>()
    for (const q of expert) {
      const found = EXPERT_NAMES.filter((n) => text(q).includes(n))
      expect(found.length, `${q.id} devrait mettre en scène au moins un personnage`).toBeGreaterThan(0)
      found.forEach((n) => used.add(n))
    }
    // Chaque personnage fourni apparaît au moins une fois dans l'ensemble des situations
    expect([...EXPERT_NAMES].filter((n) => !used.has(n))).toEqual([])
  })
  it('signale les questions dépendant d’un usage local', () => {
    expect(LOCAL_QUESTIONS.filter((q) => q.localAdaptation).length).toBeGreaterThan(0)
  })
})
