/**
 * Traduit les erreurs techniques (serveur, base de données, authentification) en messages
 * compréhensibles en français. On ne montre jamais une trace technique à l'utilisateur.
 */
const MESSAGES: [string, string][] = [
  // Codes levés par les fonctions SQL
  ['not_authenticated', 'Vous devez être connecté(e) pour effectuer cette action.'],
  ['forbidden', 'Vous n’avez pas l’autorisation d’effectuer cette action.'],
  ['game_not_found', 'Cette partie est introuvable.'],
  ['game_not_active', 'Cette partie n’est plus en cours.'],
  ['game_incomplete', 'La partie n’est pas terminée : répondez d’abord à toutes les questions.'],
  ['game_not_completed', 'La correction n’est disponible qu’une fois la partie terminée.'],
  ['already_answered', 'Cette question a déjà reçu une réponse.'],
  ['question_not_served', 'Cette question n’a pas encore été affichée.'],
  ['invalid_option', 'Une des propositions envoyées n’appartient pas à cette question.'],
  ['too_many_options', 'Une seule réponse est possible pour cette question.'],
  ['no_questions', 'Aucune question disponible pour ce choix. Essayez une autre catégorie ou un autre niveau.'],
  ['invalid_difficulty', 'Niveau de difficulté inconnu.'],
  ['invalid_period', 'Période de classement inconnue.'],
  ['competition_not_found', 'Cette compétition est introuvable.'],
  ['competition_not_started', 'Cette compétition n’a pas encore commencé.'],
  ['competition_ended', 'Cette compétition est terminée.'],
  ['competition_attempts_exhausted', 'Vous avez utilisé toutes vos tentatives pour cette compétition.'],
  ['competition_has_no_questions', 'Cette compétition n’a pas encore de questions.'],
  ['competition_has_games', 'Des parties ont déjà été jouées : dépubliez la compétition plutôt que de la supprimer.'],
  ['not_enough_questions', 'Il n’y a pas assez de questions correspondant à ces critères.'],
  ['invalid_question_selection', 'La sélection de questions est invalide (questions inactives ou inconnues).'],
  ['match_not_found', 'Aucun salon ne correspond à ce code.'],
  ['match_not_open', 'Ce salon n’accepte plus de joueurs ou de changements.'],
  ['match_full', 'Ce salon est complet.'],
  ['invalid_teams', 'Un match par équipes demande entre 2 et 6 équipes.'],
  ['invalid_team', 'Équipe inconnue.'],
  ['invalid_mode', 'Mode de jeu inconnu.'],
  ['not_in_match', 'Vous ne faites pas partie de ce salon.'],
  ['duel_needs_two_players', 'Un duel se joue à deux : attendez que votre adversaire rejoigne le salon.'],
  ['player_without_team', 'Tous les joueurs doivent choisir une équipe avant de commencer.'],
  ['teams_need_players', 'Il faut au moins deux équipes avec des joueurs pour commencer.'],
  ['too_many_matches', 'Vous avez déjà trop de salons ouverts. Terminez-en ou annulez-en un.'],
  ['question_in_use', 'Cette question a déjà été jouée : désactivez-la plutôt que de la supprimer.'],
  ['question_not_found', 'Question introuvable.'],
  ['cannot_change_own_role', 'Vous ne pouvez pas modifier votre propre rôle.'],
  ['invalid_role', 'Rôle inconnu.'],
  ['user_not_found', 'Utilisateur introuvable.'],
  ['last_admin', 'Vous êtes le dernier administrateur : nommez-en un autre avant de supprimer votre compte.'],
  ['last_super_admin', 'Vous êtes le seul SUPER_ADMIN : le rôle doit d’abord être attribué à un autre compte (procédure serveur) avant la suppression.'],
  ['cannot_change_super_admin', 'Le compte SUPER_ADMIN ne peut pas être modifié depuis le site.'],
  ['cannot_change_own_status', 'Vous ne pouvez pas appliquer cette action à votre propre compte.'],
  ['invalid_status', 'Statut de compte inconnu.'],
  ['reason_required', 'Un motif d’au moins 3 caractères est obligatoire pour suspendre un compte.'],
  ['account_suspended', 'Votre compte est suspendu : vous ne pouvez plus lancer de partie. Contactez les responsables du quiz.'],
  ['pseudo_locked', 'Votre pseudonyme a été remis à zéro par un modérateur et ne peut plus être modifié pour le moment.'],
  ['account_required', 'Cette fonction demande un compte gratuit. Créez-en un pour jouer les championnats et les salons.'],
  ['invalid_consent_version', 'Version du texte à accepter inconnue. Rechargez la page puis réessayez.'],
  ['anonymous_provider_disabled', 'Le mode invité n’est pas activé sur ce site. Créez un compte gratuit pour jouer.'],
  ['Anonymous sign-ins are disabled', 'Le mode invité n’est pas activé sur ce site. Créez un compte gratuit pour jouer.'],
  ['rate_limited', 'Trop d’actions en peu de temps. Patientez un peu avant de réessayer.'],
  // Messages de validation d'une question
  ['invalid_question', ''],
  // Authentification Supabase
  ['Invalid login credentials', 'E-mail ou mot de passe incorrect.'],
  ['Email not confirmed', 'Votre adresse e-mail n’est pas encore confirmée. Ouvrez le message de confirmation reçu par e-mail.'],
  ['User already registered', 'Un compte existe déjà avec cette adresse e-mail. Essayez de vous connecter.'],
  ['already been registered', 'Un compte existe déjà avec cette adresse e-mail. Essayez de vous connecter.'],
  ['Password should be at least', 'Le mot de passe est trop court (8 caractères minimum).'],
  ['weak_password', 'Ce mot de passe est trop facile à deviner. Choisissez-en un plus solide.'],
  ['over_email_send_rate_limit', 'Trop de messages envoyés. Patientez quelques minutes avant de réessayer.'],
  ['email rate limit', 'Trop de messages envoyés. Patientez quelques minutes avant de réessayer.'],
  ['rate limit', 'Trop de tentatives. Patientez un moment avant de réessayer.'],
  ['Unable to validate email address', 'Cette adresse e-mail n’est pas valide.'],
  ['Failed to fetch', 'Connexion impossible. Vérifiez votre accès à Internet puis réessayez.'],
  ['NetworkError', 'Connexion impossible. Vérifiez votre accès à Internet puis réessayez.'],
  // Base de données
  ['duplicate key', 'Cette valeur est déjà utilisée (par exemple un pseudonyme déjà pris).'],
  ['permission denied', 'Vous n’avez pas l’autorisation d’effectuer cette action.'],
  ['row-level security', 'Vous n’avez pas l’autorisation d’effectuer cette action.'],
  ['violates foreign key', 'Cet élément est encore utilisé ailleurs : désactivez-le plutôt que de le supprimer.'],
  ['violates RESTRICT', 'Cet élément est encore utilisé ailleurs : désactivez-le plutôt que de le supprimer.'],
  ['violates check constraint', 'Une valeur saisie n’est pas acceptée (trop courte, trop longue ou hors limites).'],
]

export function errorMessage(e: unknown, fallback = 'Une erreur est survenue. Réessayez dans un instant.'): string {
  if (!e) return fallback
  // Messages déjà rédigés en français à l'intention de l'utilisateur
  if (e instanceof UserFacingError) return e.message
  const raw =
    typeof e === 'string'
      ? e
      : typeof e === 'object' && e !== null && 'message' in e
        ? String((e as { message: unknown }).message ?? '')
        : ''
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code ?? '') : ''
  if (code === '23505') return 'Cette valeur est déjà utilisée (par exemple un pseudonyme déjà pris).'
  if (code === '23503' || code === '23001') return 'Cet élément est encore utilisé ailleurs : désactivez-le plutôt que de le supprimer.'
  if (code === '42501') return 'Vous n’avez pas l’autorisation d’effectuer cette action.'
  for (const [key, msg] of MESSAGES) {
    if (raw.includes(key)) {
      if (key === 'invalid_question') {
        // « invalid_question: explication » → on garde l'explication, déjà rédigée en français
        const detail = raw.split('invalid_question:')[1]?.trim()
        return detail ? detail.replace(/\s*\(question [0-9a-f-]+\)\s*$/, '') : 'Cette question est invalide.'
      }
      return msg
    }
  }
  return fallback
}

export class UserFacingError extends Error {}
