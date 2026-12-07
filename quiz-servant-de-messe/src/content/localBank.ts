import raw from './questions.json'
import type { Category, Difficulty, QuestionType } from '@/lib/types'

/**
 * Banque de questions embarquée dans l'application — UNIQUEMENT pour le mode démonstration hors ligne
 * (quand aucun projet Supabase n'est configuré). Ces questions sont les mêmes que celles du fichier
 * seed.sql ; elles sont toutes « de démonstration, à valider ».
 */
export interface LocalOption {
  id: string
  label: string
  correct: boolean
}

export interface LocalQuestion {
  id: string
  categorySlug: string
  type: QuestionType
  difficulty: Difficulty
  statement: string
  options: LocalOption[]
  explanation: string
  reference: string | null
  validationNote: string | null
  localAdaptation: boolean
}

interface RawQuestion {
  id: string
  category: string
  type: QuestionType
  difficulty: Difficulty
  statement: string
  options?: { label: string; correct: boolean }[]
  answer?: boolean
  explanation: string
  reference: string | null
  validation_note: string | null
  local_adaptation: boolean
}

interface RawCategory {
  slug: string
  name: string
  description: string
  icon: string
  sort_order: number
}

const data = raw as unknown as { categories: RawCategory[]; questions: RawQuestion[] }

function toLocal(q: RawQuestion): LocalQuestion {
  const options =
    q.type === 'true_false'
      ? [
          { label: 'Vrai', correct: q.answer === true },
          { label: 'Faux', correct: q.answer === false },
        ]
      : (q.options ?? [])
  return {
    id: q.id,
    categorySlug: q.category,
    type: q.type,
    difficulty: q.difficulty,
    statement: q.statement,
    options: options.map((o, i) => ({ id: `${q.id}#${i}`, label: o.label, correct: o.correct })),
    explanation: q.explanation,
    reference: q.reference,
    validationNote: q.validation_note,
    localAdaptation: q.local_adaptation,
  }
}

export const LOCAL_QUESTIONS: LocalQuestion[] = data.questions.map(toLocal)

const EMPTY: Record<Difficulty, number> = { debutant: 0, intermediaire: 0, avance: 0, expert: 0 }

/** En mode hors ligne, l'identifiant d'une catégorie est son « slug ». */
export function localCategories(): Category[] {
  return [...data.categories]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((c) => {
      const counts = { ...EMPTY }
      for (const q of LOCAL_QUESTIONS) if (q.categorySlug === c.slug) counts[q.difficulty]++
      return {
        id: c.slug,
        slug: c.slug,
        name: c.name,
        description: c.description,
        icon: c.icon,
        sortOrder: c.sort_order,
        isActive: true,
        counts,
        total: Object.values(counts).reduce((a, b) => a + b, 0),
      }
    })
}

export function categoryNameBySlug(slug: string): string | null {
  return data.categories.find((c) => c.slug === slug)?.name ?? null
}
