// Révisions une à une et par groupes. Une unité : les changements d'une même révision dans un même paragraphe, ou d'un seul tenant.
import { EditorState } from 'prosemirror-state'
import { applySuggestion, revertSuggestion, suggestChangesKey } from '../commun/suivi/index.js'
import { auteurDe, changementDeStyle } from '../commun/edition.mjs'
const TYPES = new Set(['insertion', 'deletion', 'modification']), GENRE = { insertion: 'ins', deletion: 'del' }
const ecrit = n => (n.isText ? n.text : n.type.name === 'footnote' ? '[note]' : n.type.name === 'image' ? '[image]' : n.type.name === 'renvoi' ? '[renvoi]' : n.type.name === 'liste_auto' ? '[liste automatique]' : n.isBlock ? n.textBetween(0, n.content.size, ' ¶ ', x => x.type.name === 'footnote' ? '[note]' : x.type.name === 'renvoi' ? '[renvoi]' : ' ') : ' ').replace(/\u200b/g, '')
/** [{ id, cle, qui, de, a, suite: [{ g: 'ins' | 'del' | '', t }], ajoute, retire, forme, style }], dans l'ordre du livre. */
export function unites(doc) {
  const l = [], derniere = new Map()
  doc.descendants((n, pos, parent) => {
    for (const k of n.marks) {
      if (!TYPES.has(k.type.name)) continue; const id = k.attrs.id, fin = pos + n.nodeSize, g = GENRE[k.type.name]; let u = derniere.get(id)
      const lie = u && (pos <= u.a || (parent.isTextblock && u.parent === parent)); if (!lie) { u = { id, qui: auteurDe(id), de: pos, a: pos, suite: [], forme: false, style: null }; l.push(u); derniere.set(id, u) }
      const dedans = pos < u.a, dernier = u.suite.at(-1)
      if (g && !(dedans && dernier?.g === g)) {
        if (pos > u.a && u.suite.length) u.suite.push({ g: '', t: doc.textBetween(u.a, pos, ' ¶ ', ' ').replace(/\u200b/g, '') })
        const t = ecrit(n), coupe = u.suite.length && u.parent !== parent ? ' ¶ ' : '', d = u.suite.at(-1); if (d?.g === g) d.t += coupe + t; else u.suite.push({ g, t: coupe + t })
      }
      if (!g) { u.forme = true; u.style ??= changementDeStyle(n) }
      u.a = Math.max(u.a, fin); u.parent = parent
    }
  })
  const vus = new Map()
  return l.map(({ parent, ...u }) => { const de = g => u.suite.filter(x => x.g === g).map(x => x.t).join(' ').trim(), r = { ...u, ajoute: de('ins'), retire: de('del') }, c = [r.id, r.retire, r.ajoute, r.style].join('\u0001'), n = vus.get(c) ?? 0; vus.set(c, n + 1); return { ...r, cle: c + '\u0001' + n } })
}
/** Unités touchées par un passage. */
export const dansPassage = (l, de, a) => l.filter(u => u.de < a && u.a > de)
/** L'unité au curseur ou au début de la sélection, sinon null. */
export const uniteIci = (l, { from, to }) => { const x = l.filter(u => u.de <= to && u.a >= from); return x.length ? x.reduce((m, u) => u.a - u.de < m.a - m.de ? u : m) : null }
/** La suivante ou la précédente ; après la dernière, on revient au début. */
export const uniteVoisine = (l, { from, to }, sens) => { const ici = uniteIci(l, { from, to }), i = ici ? l.indexOf(ici) : -1; if (i >= 0) return l[(i + sens + l.length) % l.length]; return sens > 0 ? l.find(u => u.de >= to) ?? l[0] : l.findLast(u => u.a <= from) ?? l.at(-1) }
/** Accepte ou refuse un groupe en une seule transaction : une seule annulation le défait. */
export function trancherGroupe(etat, l, oui) {
  const tr = etat.tr
  for (const u of l) {
    const de = u.de == null ? undefined : tr.mapping.map(u.de, -1), a = u.a == null ? undefined : tr.mapping.map(u.a, 1), s = EditorState.create({ doc: tr.doc })
    ;(oui ? applySuggestion : revertSuggestion)(u.id, de, a)(s, t => { for (const p of t.steps) tr.step(p) })
  }
  return tr.docChanged ? tr.setMeta(suggestChangesKey, { skip: true }) : null
}
