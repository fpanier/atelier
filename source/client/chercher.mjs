// Rechercher et remplacer dans le texte visible : les passages déjà supprimés en suivi ne comptent pas.
import { Plugin, PluginKey } from 'prosemirror-state'; import { Decoration, DecorationSet } from 'prosemirror-view'
import { blocs } from '../commun/schema.mjs'
export const cleR = new PluginKey('recherche')
const plat = (t, casse) => { const s = t.replace(/[\u00a0\u202f]/g, ' ').replace(/[’‘ʼ]/g, "'"); if (casse) return s; const m = s.toLowerCase(); return m.length === s.length ? m : s }
const NOTES = new WeakMap(), notesDe = n => { let o = NOTES.get(n); if (o === undefined) { o = false; n.forEach(x => { if (x.type.name === 'footnote') o = true }); NOTES.set(n, o) } return o }
/** Toutes les occurrences, dans l'ordre. Les accents comptent (« ou » n'est pas « où ») ; l'apostrophe droite trouve la courbe. */
export function occurrences(doc, texte, casse = false) {
  const q = plat(texte, casse), l = []; if (!q) return l
  for (const b of blocs(doc)) { 
    const t = plat(b.texte, casse), p = b.positions, n = l.length; for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) l.push({ de: p[i], a: p[i + q.length - 1] + 1 })
    // Les notes de bas de page aussi : « note » dit à quel signe de la note commence le passage.
    if (notesDe(b.noeud)) b.noeud.forEach((x, d) => { if (x.type.name !== 'footnote' || x.marks.some(m => m.type.name === 'deletion')) return; const t = plat(x.attrs.texte, casse); for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) l.push({ de: b.pos + 1 + d, a: b.pos + 2 + d, note: i }) })
    if (l.length > n + 1 && l.slice(n).some(x => x.note !== undefined)) l.push(...l.splice(n).sort((x, y) => x.de - y.de || (x.note ?? 0) - (y.note ?? 0)))
  }
  return l
}
const RIEN = { q: '', casse: false, l: [], i: -1, deco: DecorationSet.empty }
const orner = (doc, s) => ({ ...s, deco: s.l.length ? DecorationSet.create(doc, s.l.map((x, i) => Decoration.inline(x.de, x.a, { class: i === s.i ? 'trouve ici' : 'trouve' }))) : DecorationSet.empty })
export const recherche = () => new Plugin({
  key: cleR,
  state: { init: () => RIEN, apply(tr, s) {
    const m = tr.getMeta(cleR); if (!m && !(tr.docChanged && s.q)) return s; if (m?.fermer) return RIEN
    const n = { ...s, ...m }; if (tr.docChanged || m?.q !== undefined || m?.casse !== undefined) { n.l = occurrences(tr.doc, n.q, n.casse); if (m?.depuis !== undefined || !m) { const d = m ? m.depuis : tr.mapping.map(s.l[s.i]?.de ?? 0); n.i = n.l.findIndex(x => x.de >= d); if (n.i < 0 && n.l.length) n.i = 0 } }
    delete n.depuis; return orner(tr.doc, n)
  } },
  props: { decorations: e => cleR.getState(e).deco },
})
export const etatRecherche = e => cleR.getState(e)
/** Remplace une occurrence, ou toutes en une seule annulation. Le nouveau texte garde la mise en forme de l'ancien. */
export function remplacer(etat, texte, tout) {
  const s = cleR.getState(etat), l = tout ? s.l : s.l.slice(s.i, s.i + 1), tr = etat.tr; if (!l.length || s.i < 0) return null
  for (const x of [...l].reverse()) if (x.note !== undefined) { const n = tr.doc.nodeAt(x.de), t = n.attrs.texte; tr.setNodeMarkup(x.de, null, { texte: t.slice(0, x.note) + texte + t.slice(x.note + s.q.length) }, n.marks) } else if (texte) tr.insertText(texte, x.de, x.a); else tr.delete(x.de, x.a)
  return tr.setMeta(cleR, { depuis: l[0].de + (tout ? 0 : texte.length), q: s.q })
}
