/**
 * Récompenses virtuelles et leurs critères. Les critères doivent rester IDENTIQUES à ceux de la fonction
 * SQL get_my_badges() (un test automatique le vérifie). Elles se calculent côté serveur, jamais dans le navigateur.
 */
export interface BadgeDef {
  code: string
  name: string
  criteria: string
}

export const BADGES: BadgeDef[] = [
  { code: 'debutant', name: 'Débutant', criteria: 'Terminer 1 partie.' },
  {
    code: 'servant_applique',
    name: 'Servant appliqué',
    criteria: 'Terminer 10 parties d\'au moins 5 questions, avec 60 % de réussite en moyenne sur ces parties.',
  },
  {
    code: 'expert_liturgique',
    name: 'Expert liturgique',
    criteria:
      'Obtenir au moins 80 % de réussite sur 5 parties d\'au moins 10 questions aux niveaux Tarcisius ou Saint Augustin.',
  },
  {
    code: 'maitre_liturgie',
    name: 'Maître de la liturgie',
    criteria:
      'Obtenir au moins 90 % de réussite sur 10 parties d\'au moins 10 questions aux niveaux Tarcisius ou Saint Augustin, couvrant au moins 5 catégories différentes.',
  },
  {
    code: 'champion',
    name: 'Champion du quiz',
    criteria: 'Terminer 1er d\'un championnat clôturé réunissant au moins 3 participants.',
  },
]
