import type { QuestionType } from './types'

/** Le strict nécessaire pour valider une question (compatible avec le formulaire d'administration). */
export interface QuestionDraft {
  type: QuestionType
  statement: string
  explanation: string
  reference: string
  referenceVerified: boolean
  options: { label: string; isCorrect: boolean }[]
}

/** Mêmes règles que la base de données (qui reste l'autorité) : on prévient simplement plus tôt. */
export function validateQuestion(q: QuestionDraft): string[] {
  const errs: string[] = []
  const n = q.options.length
  const correct = q.options.filter((o) => o.isCorrect).length
  if (q.statement.trim().length < 5 || q.statement.trim().length > 600) errs.push('L’énoncé doit faire entre 5 et 600 caractères.')
  if (q.explanation.trim().length < 5 || q.explanation.trim().length > 1500) errs.push('L’explication est obligatoire (5 à 1 500 caractères) : elle fait la valeur pédagogique de la question.')
  if (q.reference.length > 300) errs.push('La référence est limitée à 300 caractères.')
  if (q.referenceVerified && !q.reference.trim()) errs.push('Une référence marquée « vérifiée » doit être renseignée.')
  if (q.options.some((o) => o.label.trim().length === 0 || o.label.length > 300)) errs.push('Chaque proposition doit être renseignée (300 caractères maximum).')
  if (q.type === 'single') {
    if (n < 2 || n > 6) errs.push('Un choix unique demande de 2 à 6 propositions.')
    if (correct !== 1) errs.push('Un choix unique demande exactement une bonne réponse.')
  } else if (q.type === 'true_false') {
    if (n !== 2 || correct !== 1) errs.push('Vrai/Faux : deux propositions et une seule bonne réponse.')
  } else {
    if (n < 3 || n > 8) errs.push('Un choix multiple demande de 3 à 8 propositions.')
    if (correct < 2) errs.push('Un choix multiple demande au moins deux bonnes réponses.')
    if (correct >= n) errs.push('Un choix multiple demande au moins une mauvaise réponse.')
  }
  return errs
}
