// Commandes d'écriture ajoutées aux menus.
import { canSplit } from 'prosemirror-transform'; import { TextSelection } from 'prosemirror-state'
import { schema, sautDans } from '../commun/schema.mjs'
const N = schema.nodes, REVISION = new Set(['insertion', 'deletion', 'modification'])
/** La suite du texte commence en haut d'une nouvelle page. Dans une liste, le nouveau point part avec sa puce ou son numéro, et la numérotation continue. */
export function sautDePage(s, envoyer) {
  const $f = s.selection.$from; if (!$f.parent.isTextblock) return false; for (let d = $f.depth; d > 0; d--) if ($f.node(d).type === N.table) return false
  if (!envoyer) return true; const tr = s.tr.deleteSelection(), $p = tr.doc.resolve(tr.mapping.map($f.pos)), fin = $p.parentOffset === $p.parent.content.size; let pos = $p.pos
  if ($p.parentOffset) {
    const point = $p.depth > 1 && $p.node(-1).type === N.list_item && $p.index(-1) === 0, d = point ? 2 : 1, types = fin && !point && $p.parent.type !== N.paragraph ? [{ type: N.paragraph }] : undefined
    if (!canSplit(tr.doc, pos, d, types)) return false; tr.split(pos, d, types); pos += 2 * d
  } else if (sautDans($p.parent)) return false
  envoyer(tr.insert(pos, N.saut_page.create()).setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView()); return true
}
/** Retour arrière juste après un saut de page : il s'efface d'abord, le paragraphe reste. */
export const oterSaut = (s, envoyer) => { const { $cursor: $c } = s.selection; if (!$c) return false; const b = $c.nodeBefore, a = $c.parentOffset === 0 && $c.nodeAfter?.type === N.saut_page; if (b?.type !== N.saut_page && !a) return false; envoyer?.(s.tr.delete($c.pos - (a ? 0 : 1), $c.pos + (a ? 1 : 0)).scrollIntoView()); return true }
/** Retire gras, italique, liens, alignement et style de paragraphe. Les titres et les marques de suivi restent. */
export function effacerForme(s, envoyer) {
  const { from, to, empty } = s.selection, tr = s.tr
  if (!empty) for (const m of Object.values(schema.marks)) if (!REVISION.has(m.name)) tr.removeMark(from, to, m)
  s.doc.nodesBetween(from, to, (n, p) => { if (n.type === N.paragraph && (n.attrs.align || n.attrs.style !== 'normal')) tr.setNodeMarkup(p, null, { style: 'normal', align: '', ref: n.attrs.ref }) })
  if (!tr.docChanged) return false; envoyer?.(tr); return true
}
/** Aligne les paragraphes choisis ; « » remet à gauche. */
export const aligner = a => (s, envoyer) => { const { from, to } = s.selection, tr = s.tr; let n = 0; s.doc.nodesBetween(from, to, (x, p) => { if (x.type === N.paragraph) { n++; if (x.attrs.align !== a) tr.setNodeMarkup(p, null, { ...x.attrs, align: a }) } }); if (n && tr.docChanged) envoyer?.(tr); return n > 0 }
export const alignement = s => { const p = s.selection.$from.parent; return p.type === N.paragraph ? p.attrs.align : null }

/** Taper avec une image ou une liste automatique choisie écrit dans un paragraphe au-dessous ; l'objet reste. */
export function ecrireDessous(v, texte) {
  const s = v.state.selection; if (!s.node?.isBlock || !s.node.isAtom) return false
  const ou = s.to, tr = v.state.tr.insert(ou, N.paragraph.create()), la = d => TextSelection.create(d, ou + 1); v.dispatch(tr.setSelection(la(tr.doc)).scrollIntoView())
  if (v.state.selection.from !== ou + 1) v.dispatch(v.state.tr.setSelection(la(v.state.doc))) // le suivi des modifications peut pousser le curseur plus loin
  if (texte) v.dispatch(v.state.tr.insertText(texte)); return true
}
