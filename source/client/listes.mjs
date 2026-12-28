// Niveaux de liste, comme dans Word : un point descend sous celui qui le précède ou remonte au niveau de son parent, avec ses sous-points.
import { liftListItem, sinkListItem } from 'prosemirror-schema-list'
import { EditorState } from 'prosemirror-state'
import { Fragment, Slice } from 'prosemirror-model'
import { ReplaceAroundStep, canJoin } from 'prosemirror-transform'
import { schema } from '../commun/schema.mjs'

const N = schema.nodes, POINT = N.list_item
const estListe = n => n?.type === N.bullet_list || n?.type === N.ordered_list
const supprime = n => n.marks.some(m => m.type.name === 'deletion')
/** Les points sélectionnés, ou null hors d'une liste. */
const choisis = s => s.selection.$from.blockRange(s.selection.$to, n => n.childCount > 0 && n.firstChild.type === POINT)

export function monter(s, envoyer) {
  const r = choisis(s); if (!r || r.depth < 2 || r.$from.node(r.depth - 1).type !== POINT) return false // déjà au premier niveau
  if (envoyer) liftListItem(POINT)(s, tr => {
    // Les points suivants passent sous le point remonté : s'il avait déjà des sous-points, une seule liste, sinon la numérotation repartirait à 1.
    const p = r.depth - 1, { $from, $to } = tr.selection, debut = $from.before(p), joints = []
    tr.doc.nodesBetween(debut, $to.after(p), (n, pos) => { if (n.type === POINT && pos >= debut) n.forEach((e, d, i) => { const a = i && n.child(i - 1); if (a && estListe(e) && a.type === e.type && !supprime(a) && !supprime(e)) joints.push(pos + 1 + d) }) })
    for (const j of joints.reverse()) if (canJoin(tr.doc, j)) tr.join(j)
    envoyer(tr)
  })
  return true
}

export function descendre(s, envoyer) {
  const r = choisis(s); if (!r) return false
  if (r.startIndex > 0) return !supprime(r.parent.child(r.startIndex - 1)) && sinkListItem(POINT)(s, envoyer)
  // Premier point d'une liste : il ne descend que si une autre liste la touche juste au-dessus, puisqu'à l'écran elles n'en font qu'une.
  const debut = r.$from.before(r.depth), avant = s.doc.resolve(debut).nodeBefore
  if (!estListe(avant) || supprime(avant) || supprime(r.parent) || avant.lastChild.type !== POINT || supprime(avant.lastChild)) return false
  if (!envoyer) return true
  const tr = s.tr
  if (avant.type === r.parent.type) { tr.join(debut); sinkListItem(POINT)(EditorState.create({ doc: tr.doc, selection: tr.selection }), t => t.steps.forEach(x => tr.step(x))) } else {
    if (r.endIndex < r.parent.childCount) tr.split(r.end)
    const fin = debut + tr.doc.nodeAt(debut).nodeSize, meme = avant.lastChild.lastChild.type === r.parent.type
    tr.step(new ReplaceAroundStep(debut - 2, fin, debut, fin, new Slice(Fragment.from(avant.type.create(null, POINT.create())), 2, 0), 0, true))
    if (meme && canJoin(tr.doc, debut - 2)) tr.join(debut - 2)
  }
  envoyer(tr.scrollIntoView()); return true
}
