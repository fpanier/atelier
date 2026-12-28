// Taille des caractères et modèles de listes : ce que font les boutons, sans dépendre de l'écran.
import { schema, styleDe } from '../commun/schema.mjs'
import { CHOIX, MAX, MIN, aspect, tailleDuStyle } from '../commun/formats.mjs'
import { wrapInList } from 'prosemirror-schema-list'
const N = schema.nodes, T = schema.marks.taille, estListe = n => n.type === N.bullet_list || n.type === N.ordered_list

// --- tailles --------------------------------------------------------------------------------------------------------
/** Taille du style au bloc qui commence à cette position, tableaux compris. */
function duStyle($p, bloc, tailles) { let style = styleDe(bloc); if (style === 'normal') for (let d = $p.depth; d > 0; d--) if ($p.node(d).type === N.table) style = 'tableau'; return tailleDuStyle(style, tailles) }
/** Chaque morceau de texte de la sélection : { de, a, pt, base }. */
function morceaux(s, tailles) {
  const l = []
  for (const { $from, $to } of s.selection.ranges) s.doc.nodesBetween($from.pos, $to.pos, (n, p) => {
    if (!n.isTextblock) return true; const base = duStyle(s.doc.resolve(p), n, tailles)
    n.forEach((e, d) => { const de = Math.max($from.pos, p + 1 + d), a = Math.min($to.pos, p + 1 + d + e.nodeSize); if (e.isText && a > de) l.push({ de, a, base, pt: T.isInSet(e.marks)?.attrs.pt ?? base }) }); return false
  })
  return l
}
const auCurseur = (s, tailles) => { const { $from } = s.selection; return $from.parent.isTextblock ? { base: duStyle($from, $from.parent, tailles), pt: T.isInSet(s.storedMarks || $from.marks())?.attrs.pt } : null }
/** Taille au curseur ou dans la sélection ; null si elles sont mêlées ou s'il n'y a pas de texte. */
export function tailleIci(s, tailles) {
  if (s.selection.empty) { const c = auCurseur(s, tailles); return c && (c.pt ?? c.base) }
  const l = morceaux(s, tailles); return l.length && l.every(x => x.pt === l[0].pt) ? l[0].pt : null
}
/** Donne une taille à chaque morceau. Revenir à la taille du style retire la marque : le passage suivra de nouveau son style. */
const donner = (choisir, tailles) => (s, envoyer) => {
  const tr = s.tr
  if (s.selection.empty) {
    const c = auCurseur(s, tailles); if (!c) return false; const v = choisir(c.pt ?? c.base, c.base); if (v === (c.pt ?? c.base)) return false
    envoyer?.(v === c.base ? tr.removeStoredMark(T) : tr.addStoredMark(T.create({ pt: v }))); return true
  }
  for (const x of morceaux(s, tailles)) { const v = choisir(x.pt, x.base); if (v === x.pt) continue; if (v === x.base) tr.removeMark(x.de, x.a, T); else tr.addMark(x.de, x.a, T.create({ pt: v })) }
  if (!tr.docChanged) return false; envoyer?.(tr); return true
}
export const poserTaille = (v, tailles) => donner((pt, base) => v ?? base, tailles)
/** Un cran de plus ou de moins dans la liste des tailles ; au-delà, de dix en dix, comme dans Word. */
export const cran = (v, sens) => { const x = sens > 0 ? CHOIX.find(c => c > v) ?? Math.min(MAX, Math.floor(v / 10) * 10 + 10) : CHOIX.findLast(c => c < v) ?? Math.max(MIN, Math.ceil(v) - 1); return v > 72 && sens < 0 ? Math.max(72, Math.ceil(v / 10) * 10 - 10) : x }
export const changerTaille = (sens, tailles) => donner(pt => cran(pt, sens), tailles)
/** Avant de changer de style : un paragraphe entièrement à une même taille la perd, sinon le nouveau style ne se verrait pas. */
export function libererTaille(s, tr) {
  const { from, to } = s.selection
  s.doc.nodesBetween(from, to, (n, p) => { if (!n.isTextblock) return true; let t; n.forEach(e => { if (e.isText) { const v = T.isInSet(e.marks)?.attrs.pt ?? 0; t = t === undefined || t === v ? v : 0 } }); if (t) tr.removeMark(p + 1, p + n.nodeSize - 1, T); return false }); return tr
}

// --- listes ---------------------------------------------------------------------------------------------------------
/** Listes qui entourent le curseur, de la plus haute à la plus proche : [{ pos, noeud }]. */
export function listesIci(s) { const { $from } = s.selection, l = []; for (let d = 1; d <= $from.depth; d++) if (estListe($from.node(d))) l.push({ pos: $from.before(d), noeud: $from.node(d) }); return l }
/** Aspect de la liste au curseur, ou null. */
export const aspectIci = s => { const l = listesIci(s); return l.length ? aspect(l.map(x => ({ genre: x.noeud.type.name, modele: x.noeud.attrs.modele }))) : null }
const convertir = (tr, pos, noeud, type) => noeud.descendants((n, p) => { if (estListe(n) && (n.type !== type || n.attrs.modele)) tr.setNodeMarkup(pos + 1 + p, type, { modele: '', ...(type === N.ordered_list && { order: n.attrs.order ?? 1 }) }) })
/** Donne le même genre, puces ou numéros, à toutes les listes que contient celle du curseur. */
export const memeGenreDessous = type => (s, envoyer) => { const x = listesIci(s).at(-1), tr = s.tr; if (!x || x.noeud.type !== type) return false; let autre = false; x.noeud.descendants(n => { autre ||= estListe(n) && n.type !== type }); if (!autre) return false; convertir(tr, x.pos, x.noeud, type); envoyer?.(tr); return true }
/** Donne un modèle à la liste du curseur, ou en crée une. La numérotation à plusieurs niveaux part toujours de la liste la plus haute. */
export const poserModele = (type, modele) => (s, envoyer) => {
  const l = listesIci(s); if (!l.length) return wrapInList(type, { modele: modele === 'std' ? '' : modele })(s, envoyer)
  let { pos, noeud } = l.at(-1); const memes = l.filter(x => x.noeud.type === type)
  if (modele === 'legal' && noeud.type === type) ({ pos, noeud } = memes[0])
  if (!envoyer) return true
  const tr = s.tr, haut = !memes.some(x => x.pos < pos), v = modele === 'std' && haut ? '' : modele
  tr.setNodeMarkup(pos, type, { ...(type === N.ordered_list && { order: noeud.attrs.order ?? 1 }), modele: v })
  if (modele === 'legal') convertir(tr, pos, noeud, type) // 1, 1.1, 1.1.1 : toutes les listes qu'elle contient sont numérotées
  envoyer(tr); return true
}
/** Premier numéro de la liste au curseur. */
export const commencerA = n => (s, envoyer) => { const x = listesIci(s).at(-1); if (x?.noeud.type !== N.ordered_list || x.noeud.attrs.order === n) return false; envoyer?.(s.tr.setNodeMarkup(x.pos, null, { ...x.noeud.attrs, order: n })); return true }
/** Le numéro qui suit la liste numérotée précédente, au même endroit du plan ; null s'il n'y en a pas. */
export function suiteDe(s) {
  const x = listesIci(s).at(-1); if (x?.noeud.type !== N.ordered_list) return null; const $p = s.doc.resolve(x.pos)
  for (let i = $p.index() - 1; i >= 0; i--) { const n = $p.parent.child(i); if (n.type === N.ordered_list) return n.attrs.order + n.childCount }
  return null
}
