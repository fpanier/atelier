// Les niveaux de veille de Claude et les types de suggestions, partagés par la page et le serveur.
// calme : secondes sans changement avant de lire un paragraphe ; parBloc : suggestions par paragraphe ; ouvertes : au-delà, Claude attend que l'auteur tranche ; curseur : lit aussi le paragraphe où l'auteur s'arrête.
export const NIVEAUX = {
  discret: { nom: 'Discret', aide: 'Fautes évidentes et erreurs de fait. Aucune autre remarque.' },
  attentif: { nom: 'Attentif', aide: 'Signale en plus ce qui arrêterait un lecteur, une fois le paragraphe fini.', calme: 40, parBloc: 1, ouvertes: 5 },
  present: { nom: 'Présent', aide: 'Propose aussi des améliorations utiles, à chaque pause, là où tu travailles.', calme: 15, parBloc: 1, ouvertes: 8, curseur: true },
  actif: { nom: 'Actif', aide: 'Suggère en direct, quelques secondes après ta dernière frappe, y compris des idées. Consomme davantage de ton abonnement Claude.', calme: 4, parBloc: 2, ouvertes: 12, curseur: true },
}
export const TYPES_S = {
  clarte: { nom: 'Clarté', aide: 'phrase ambiguë, mot obscur, lien qui manque' },
  style: { nom: 'Style', aide: 'phrase longue, lourde ou répétitive' },
  argument: { nom: 'Argument', aide: 'étape qui manque, objection sans réponse, conclusion trop large' },
  preuve: { nom: 'Preuves', aide: 'affirmation qui appelle un chiffre, une source ou une nuance' },
  coherence: { nom: 'Cohérence', aide: 'contradiction ou répétition avec un autre passage' },
  idee: { nom: 'Idées', aide: 'exemple, comparaison ou développement qui renforcerait le passage' },
}
export const TOUS_TYPES = Object.keys(TYPES_S).join(',')
/** Liste de types choisis, ou null si elle n'est pas valable. */
export const typesSurs = v => { const l = v ? v.split(',') : []; return l.every(k => Object.hasOwn(TYPES_S, k)) && new Set(l).size === l.length ? v : null }
/** Quand un commentaire traité se ferme de lui-même. */
export const CLOTURES = { forme: 'Clore seul : la forme', toujours: 'Clore seul : tout', jamais: 'Clore à la main' }
