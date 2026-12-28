// Modèles de Claude proposés à l'auteur, du plus fort au plus rapide. La configuration « ia.modeles » dit à quelle version chacun correspond.
export const MODELES = {
  fable: { nom: 'Fable', aide: 'Le plus fort pour raisonner et écrire. Plus lent, et use plus vite la limite de l’abonnement.' },
  opus: { nom: 'Opus', aide: 'Très bon pour raisonner et écrire.' },
  sonnet: { nom: 'Sonnet', aide: 'Rapide, pour les demandes courantes.' },
  haiku: { nom: 'Haiku', aide: 'Le plus rapide, pour les petites demandes.' },
}
export const MODELE = 'fable'
export const modeleConnu = v => typeof v === 'string' && Object.hasOwn(MODELES, v)
/** « opus : relis ce passage » → le modèle demandé et le message sans ce préfixe. */
export function lirePrefixe(texte) { const m = /^\s*(fable|opus|sonnet|haiku)\s*:\s*/i.exec(texte); return m && texte.length > m[0].length ? { modele: m[1].toLowerCase(), texte: texte.slice(m[0].length) } : { texte } }
