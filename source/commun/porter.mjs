// Suivre une position à travers des modifications, y compris quand son passage est déplacé d'un bloc.
import { Mapping } from 'prosemirror-transform'
const seul = p => { const j = p.slice !== undefined && p.from !== undefined && p.gapFrom === undefined; return j ? { de: p.from, a: p.to, long: p.slice.size, vide: p.from === p.to, contenu: p.slice.content, ouvert: p.slice.openStart || p.slice.openEnd } : null }
/** Une insertion et une suppression du même contenu, l'une après l'autre : c'est un déplacement. */
function deplacement(doc, p, q) {
  const x = seul(p), y = seul(q); if (!x || !y || x.ouvert || y.ouvert) return null
  if (x.vide && x.long && !y.long && y.a - y.de === x.long) { const de = y.de >= x.de + x.long ? y.de - x.long : y.a <= x.de ? y.de : -1; if (de >= 0 && doc.slice(de, de + x.long).content.eq(x.contenu)) return { de, a: de + x.long, vers: y.de < x.de ? x.de - x.long : x.de } }
  if (!x.long && x.a > x.de && y.vide && y.long === x.a - x.de && doc.slice(x.de, x.a).content.eq(y.contenu)) return { de: x.de, a: x.a, vers: y.de }
  return null
}
/** Rend map(position, côté) et etendue(de, a) pour un passage. « doc » est le texte d'avant ces pas. */
export function porteur(doc, pas) {
  const l = []; let d = doc
  const suivant = p => { if (d) d = p.apply(d).doc }
  for (let i = 0; i < pas.length; i++) {
    const m = d && i + 1 < pas.length ? deplacement(d, pas[i], pas[i + 1]) : null
    if (m) { l.push({ ...m, m: new Mapping([pas[i].getMap(), pas[i + 1].getMap()]) }); suivant(pas[i]); suivant(pas[++i]) } else { l.push({ m: pas[i].getMap() }); if (i + 2 < pas.length) suivant(pas[i]) }
  }
  const un = (x, r, cote) => x.vers !== undefined && (r > x.de && r < x.a || r === x.de && cote > 0 || r === x.a && cote < 0) ? x.vers + r - x.de : x.m.map(r, cote)
  return { deplace: l.some(x => x.vers !== undefined), map: (p, cote = 1) => l.reduce((r, x) => un(x, r, cote), p),
    // Un passage à cheval sur le bord de ce qui part reste avec son début, au lieu de s'étirer sur tout le livre.
    etendue: (de, a) => l.reduce(([d, f], x) => { if (x.vers !== undefined) { if (d >= x.de && d < x.a && f > x.a) f = x.a; else if (d < x.de && f > x.de && f <= x.a) f = x.de } const g = un(x, d, 1); return [g, Math.max(g, un(x, f, -1))] }, [de, a]) }
}
