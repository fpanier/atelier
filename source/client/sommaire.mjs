// Le sommaire comme outil : déplacer un chapitre ou une section avec tout ce qu'il contient, ou changer son niveau.
import { TextSelection } from 'prosemirror-state'
import { schema } from '../commun/schema.mjs'
/** Titres de premier plan du livre : { pos, fin, niveau, texte }, fin étant la fin de tout ce que le titre contient. */
export function sections(doc) {
  const l = []; doc.forEach((n, pos) => { if (n.type === schema.nodes.heading) l.push({ pos, niveau: n.attrs.level, texte: n.textContent }) })
  l.forEach((x, i) => { x.fin = l.slice(i + 1).find(y => y.niveau <= x.niveau)?.pos ?? doc.content.size; x.dedans = l.filter(y => y.pos > x.pos && y.pos < x.fin).length }); return l
}
/** Place la section à cette position ; null si elle y est déjà. Les renvois, notes et marques de suivi partent avec elle. */
export function deplacer(tr, x, vers) {
  if (vers >= x.pos && vers <= x.fin) return null
  const contenu = tr.doc.slice(x.pos, x.fin).content, long = x.fin - x.pos; let ou = vers
  if (vers > x.fin) { tr.insert(vers, contenu).delete(x.pos, x.fin); ou = vers - long } else tr.delete(x.pos, x.fin).insert(vers, contenu)
  return tr.setSelection(TextSelection.create(tr.doc, ou + 1)).scrollIntoView()
}
/** La même section, avant ou après sa voisine de même niveau ; une phrase si c'est impossible. */
export function voisine(l, x, sens) {
  const i = l.findIndex(y => y.pos === x.pos)
  if (sens < 0) { const a = l.slice(0, i).findLast(y => y.niveau <= x.niveau); return a?.niveau === x.niveau ? a.pos : 'Déjà en premier à cet endroit : fais glisser le titre pour le sortir' }
  const b = l.find(y => y.pos === x.fin); return b?.niveau === x.niveau ? b.fin : 'Déjà en dernier à cet endroit : fais glisser le titre pour le sortir'
}
/** Monte ou descend d'un niveau le titre et ceux qu'il contient ; une phrase si c'est impossible. */
export function changerNiveau(tr, l, x, sens) {
  const t = [x, ...l.filter(y => y.pos > x.pos && y.pos < x.fin)]
  if (t.some(y => y.niveau + sens < 1)) return 'Déjà au premier niveau'; if (t.some(y => y.niveau + sens > 4)) return 'Il n’y a que quatre niveaux'
  for (const y of t) tr.setNodeAttribute(y.pos, 'level', y.niveau + sens); return tr
}
