/**
 * Règle de points — IDENTIQUE à celle du serveur (fonction SQL submit_answer).
 * Utilisée uniquement par le mode démonstration hors ligne et par l'affichage des règles.
 * En mode connecté, c'est le serveur qui calcule et enregistre le score : ce code n'a aucune autorité.
 */
export function speedBonus(speedBonusMax: number, timeMs: number, limitMs: number): number {
  if (limitMs <= 0) return 0
  const used = Math.min(Math.max(timeMs, 0), limitMs)
  return Math.round(speedBonusMax * Math.max(0, 1 - used / limitMs))
}

export function pointsFor(isCorrect: boolean, pointsCorrect: number, speedBonusMax: number, timeMs: number, limitMs: number) {
  if (!isCorrect) return { points: 0, bonus: 0 }
  const bonus = speedBonus(speedBonusMax, timeMs, limitMs)
  return { points: pointsCorrect + bonus, bonus }
}

/** Réponse exacte = exactement les bonnes propositions (ni plus, ni moins). */
export function isExactAnswer(selected: string[], correct: string[]): boolean {
  if (selected.length === 0 || selected.length !== correct.length) return false
  const s = new Set(selected)
  return correct.every((c) => s.has(c))
}
