// Modifications du texte faites par le programme (corrections, suggestions reprises, insertions).
// Chaque opération part d'un état et rend l'état suivant avec les pas à diffuser.
import { EditorState, TextSelection } from 'prosemirror-state'
import { Fragment, Slice } from 'prosemirror-model'
import { transformToSuggestionTransaction, suggestChanges } from './suivi/index.js'
import { schema, lireBloc, lienSur, mots, styleDe, RENVOI } from './schema.mjs'

let n = 0
/** Identifiant de révision : auteur (« a » ou « c »), date en base 36, compteur. */
export const idRevision = auteur => `${auteur}.${Date.now().toString(36)}.${(n = (n + 1) % 46656).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
export const auteurDe = id => String(id)[0] === 'c' ? 'claude' : 'auteur'
export const dateDe = id => { const d = parseInt(String(id).split('.')[1], 36); return Number.isFinite(d) ? d : null }
export const etatDe = doc => EditorState.create({ schema, doc, plugins: [suggestChanges()] })

const decouper = t => t.match(/[\p{L}\p{N}]+|\s|[^\p{L}\p{N}\s]/gu) || []
/** Différences mot à mot : liste de { de, a, texte } en caractères de l'ancien texte. */
export function differences(avant, apres) {
  const A = decouper(avant), B = decouper(apres)
  let d = 0; while (d < A.length && d < B.length && A[d] === B[d]) d++
  let f = 0; while (f < A.length - d && f < B.length - d && A[A.length - 1 - f] === B[B.length - 1 - f]) f++
  const a = A.slice(d, A.length - f), b = B.slice(d, B.length - f)
  const debut = A.slice(0, d).join('').length
  if (!a.length && !b.length) return []
  if (a.length * b.length > 4e6) return [{ de: debut, a: debut + a.join('').length, texte: b.join('') }]
  const L = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const morceaux = []; let i = 0, j = 0, pos = debut, cours = null
  const fermer = () => { if (cours) { morceaux.push(cours); cours = null } }
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { fermer(); pos += a[i].length; i++; j++; continue }
    cours ??= { de: pos, a: pos, texte: '' }
    if (j < b.length && (i >= a.length || L[i][j + 1] >= L[i + 1][j])) cours.texte += b[j++]
    else { pos += a[i++].length; cours.a = pos }
  }
  fermer()
  // Deux différences séparées par une simple espace se lisent mieux d'un seul tenant.
  const r = []
  for (const m of morceaux) { const p = r[r.length - 1]; if (p && m.de - p.a <= 1 && /^\s?$/.test(avant.slice(p.a, m.de))) { p.texte += avant.slice(p.a, m.de) + m.texte; p.a = m.a } else r.push({ ...m }) }
  return r
}

/** Applique une transaction, suivie ou non ; rend { etat, pas }. */
function appliquer(etat, tr, suivi, id) {
  if (!tr.docChanged) return { etat, pas: [] }
  const t = suivi ? transformToSuggestionTransaction(tr, etat, () => id) : tr
  return { etat: etat.apply(t), pas: t.steps }
}
// Sans suivi, un mot corrigé dans un ajout encore en attente reste dans cet ajout.
const marquesUtiles = (marques, suivi) => marques.filter(m => !['deletion', 'modification', ...(suivi ? ['insertion'] : [])].includes(m.type.name))

/**
 * Remplace les caractères [de, a[ du texte visible d'un bloc par un nouveau texte, en ne touchant qu'aux mots
 * différents : gras, liens et notes voisins sont gardés.
 */
export function remplacer(etat, posBloc, de, a, nouveau, { suivi, id }) {
  const lire = () => { const n = etat.doc.nodeAt(posBloc); return n?.isTextblock ? { n, ...lireBloc(n, posBloc) } : null }
  let b = lire(); if (!b || de < 0 || a > b.texte.length || de > a) return null
  const pas = [], hunks = differences(b.texte.slice(de, a), nouveau)
  // Un renvoi que la correction déplace reste le même ; elle ne peut ni en inventer ni en doubler un.
  const renvois = hunks.flatMap(h => { const l = []; for (let k = de + h.de; k < de + h.a; k++) if (b.texte[k] === RENVOI) { const n = etat.doc.nodeAt(b.positions[k]); l.push(n?.type.name === 'renvoi' ? n.mark([]) : schema.text(RENVOI)) } return l })
  for (const h of hunks) h.renvois = renvois.splice(0, h.texte.split(RENVOI).length - 1)
  hunks.reverse()
  for (const h of hunks) {
    b = lire(); if (!b) return null
    const i = de + h.de, j = de + h.a
    const posA = i < b.positions.length ? b.positions[i] : posBloc + b.n.nodeSize - 1
    // 1. l'insertion, à la fin de ce qui est remplacé ; 2. les suppressions, segment par segment, de droite à gauche
    const posIns = j > i ? b.positions[j - 1] + 1 : (i > 0 ? b.positions[i - 1] + 1 : posA)
    const voisin = etat.doc.nodeAt(j > i ? posA : Math.max(posBloc + 1, posIns - 1))
    if (h.texte) {
      const contenu = Fragment.from(h.texte.split(/(\n|↗)/).flatMap(t => t === '\n' ? [schema.node('hard_break')] : t === RENVOI ? h.renvois.splice(0, 1) : t ? [schema.text(t, voisin?.isInline ? marquesUtiles(voisin.marks, suivi).filter(m => j > i || m.type.name !== 'link') : [])] : []))
      const r = appliquer(etat, etat.tr.replace(posIns, posIns, new Slice(contenu, 0, 0)), suivi, id); etat = r.etat; pas.push(...r.pas)
    }
    const seg = []; for (let k = i; k < j; k++) { const p = b.positions[k], s = seg[seg.length - 1]; if (s && s[1] === p) s[1] = p + 1; else seg.push([p, p + 1]) }
    for (const [x, y] of seg.reverse()) { const r = appliquer(etat, etat.tr.delete(x, y), suivi, id); etat = r.etat; pas.push(...r.pas) }
  }
  return { etat, pas }
}

/** Texte à mise en forme légère (**gras**, *italique*, [lien](https://…)) vers contenu du livre. */
export function contenuDe(texte) {
  const l = [], re = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g
  let p = 0, m; const t = String(texte).replace(/\r/g, '')
  const mettre = (s, marques) => { if (s) l.push(schema.text(s, marques)) }
  while ((m = re.exec(t))) {
    mettre(t.slice(p, m.index)); p = re.lastIndex
    if (m[1]) mettre(m[1], [schema.mark('strong')]); else if (m[2]) mettre(m[2], [schema.mark('em')])
    else mettre(m[3], lienSur(m[4]) ? [schema.mark('link', { href: m[4] })] : [])
  }
  mettre(t.slice(p)); return l
}
/** Blocs décrits par Claude : { style, texte, note? } ; puces et numéros successifs sont regroupés en listes. */
export function blocsDe(liste) {
  const r = []
  for (const { style = 'normal', texte = '', note } of liste) {
    const contenu = contenuDe(texte.replaceAll(RENVOI, '').replace(/\s+/g, ' ').trim()); if (!contenu.length) continue
    if (note) contenu.push(schema.node('footnote', { texte: String(note) }))
    if (style === 'puce' || style === 'numero') {
      const type = style === 'puce' ? 'bullet_list' : 'ordered_list', item = schema.node('list_item', null, [schema.node('paragraph', null, contenu)]), d = r[r.length - 1]
      if (d?.type.name === type) r[r.length - 1] = d.copy(d.content.addToEnd(item)); else r.push(schema.node(type, null, [item]))
    } else if (/^titre[1-4]$/.test(style)) r.push(schema.node('heading', { level: +style[5] }, contenu))
    else if (style === 'citation') r.push(schema.node('blockquote', null, [schema.node('paragraph', null, contenu)]))
    else r.push(schema.node('paragraph', { style: ['chapeau', 'encadre', 'legende', 'titre-livre', 'sous-titre'].includes(style) ? style : 'normal' }, contenu))
  }
  return r
}
/** Insère des blocs après le bloc de premier niveau qui contient pos (ou à sa place s'il est vide). */
export function inserer(etat, pos, liste, { suivi, id }) {
  const nouveaux = blocsDe(liste); if (!nouveaux.length) return null
  const $p = etat.doc.resolve(Math.max(0, Math.min(pos, etat.doc.content.size)))
  const apres = $p.depth ? $p.after(1) : $p.pos, bloc = $p.depth ? $p.node(1) : null
  const pas = []
  const r = appliquer(etat, etat.tr.insert(apres, Fragment.from(nouveaux)), suivi, id); pas.push(...r.pas); etat = r.etat
  if (bloc?.isTextblock && !bloc.content.size && bloc.type.name === 'paragraph') { const t = etat.tr.delete($p.before(1), apres); etat = etat.apply(t); pas.push(...t.steps) }
  return { etat, pas, mots: nouveaux.reduce((s, b) => s + mots(b.textContent), 0) }
}
/** Retire un bloc que Claude vient de vider, avec sa puce ou son cadre s'il n'y reste rien. Une case de tableau reste. */
export function oterVide(etat, pos) {
  const n = etat.doc.nodeAt(pos); if (!n?.isTextblock || n.content.size) return null
  const $p = etat.doc.resolve(pos); let d = $p.depth, de = pos, a = pos + n.nodeSize
  while (d > 0 && $p.node(d).childCount === 1) { if (!['list_item', 'bullet_list', 'ordered_list', 'blockquote'].includes($p.node(d).type.name)) return null; de = $p.before(d); a = $p.after(d); d-- }
  if (!$p.node(d).canReplace($p.index(d), $p.index(d) + 1) || ($p.node(d).type.name === 'list_item' && $p.index(d) === 0)) return null
  return appliquer(etat, etat.tr.delete(de, a), false)
}
/**
 * Efface des blocs entiers, repérés par leur position, avec leur puce, leur liste ou leur tableau s'il n'y reste rien.
 * Une image entre deux blocs effacés part avec eux ; images : celles qui les touchent aussi.
 */
export function supprimer(etat, positions, { suivi, id, images = false }) {
  const vises = new Set(positions), coupes = [], vider = (n, p) => coupes.push([p + 1, p + n.nodeSize - 1, n.isTextblock ? null : schema.node('paragraph')])
  // true : tout part ; null : une image ou un filet, qui suit ses voisins ; false : il reste, et ce qui part dedans est déjà noté.
  const voir = (n, pos) => {
    if (n.isTextblock) return vises.has(pos); if (!n.childCount) return null
    const l = [], genre = n.type.name; let p = pos + 1
    n.forEach(x => { const k = coupes.length, part = voir(x, p); l.push({ x, p, part, dedans: coupes.splice(k) }); p += x.nodeSize })
    const textes = l.filter(y => y.part !== null), complet = textes.length > 0 && textes.every(y => y.part)
    l.forEach((y, i) => { if (y.part !== null) return; const a = l.slice(0, i).findLast(z => textes.includes(z))?.part, b = l.slice(i + 1).find(z => textes.includes(z))?.part; y.part = complet || (a && b) || (images && y.x.type.name === 'image' && !!(a || b)) })
    if (l.every(y => y.part)) { if (genre !== 'doc') return true; coupes.push([0, n.content.size, suivi ? null : schema.node('paragraph')]); return false }
    const fusion = genre === 'table' && l.some(y => y.x.content.content.some(c => c.attrs.rowspan > 1))
    for (const [i, y] of l.entries()) {
      if (!y.part) coupes.push(...y.dedans)
      else if (genre === 'table_row') vider(y.x, y.p); else if (fusion) y.x.forEach((c, o) => vider(c, y.p + 1 + o))
      else if (genre === 'list_item' && !i) {
        // Le texte d'une puce part, les puces du dessous montent d'un niveau à sa place.
        const reste = l.filter(z => !z.part); if (!suivi && reste.length === 1 && /_list$/.test(reste[0].x.type.name) && !reste[0].dedans.length) { coupes.push([pos, pos + n.nodeSize, reste[0].x.content]); return false }
        vider(y.x, y.p)
      } else coupes.push([y.p, y.p + y.x.nodeSize, null])
    }
    return false
  }
  voir(etat.doc, -1); if (!coupes.length) return null
  const pas = []; for (const [de, a, contenu] of coupes.sort((x, y) => y[0] - x[0])) { const r = appliquer(etat, contenu ? etat.tr.replaceWith(de, a, contenu) : etat.tr.delete(de, a), suivi, id); etat = r.etat; pas.push(...r.pas) }
  return { etat, pas }
}
// --- revenir sur un changement entré directement --------------------------------------------------------------------
const enfants = n => { const l = []; n.forEach(x => l.push(x)); return l }
/** Ce qui a changé entre deux textes, bloc par bloc : [{ avant: [blocs], apres: [blocs], pos }]. « carte » mène du premier au second, « pos » est lue dans le second. */
export function blocsChanges(avant, apres, carte) {
  const l = [], affiner = (x, y, pos) => { // dans une liste ou un tableau, seul le point touché compte
    if (x.eq(y)) return
    if (!x.isTextblock && x.sameMarkup(y) && x.childCount > 0 && x.childCount === y.childCount) { let p = pos + 1; for (let i = 0; i < x.childCount; i++) { affiner(x.child(i), y.child(i), p); p += y.child(i).nodeSize } return }
    l.push({ avant: [x], apres: [y], pos })
  }
  const A = enfants(avant), B = enfants(apres), debuts = new Map(); { let p = 0; B.forEach((n, i) => { debuts.set(p, i); p += n.nodeSize }) }
  const place = i => B.slice(0, i).reduce((s, n) => s + n.nodeSize, 0); let i0 = 0, j0 = 0, p = 0
  const ecart = (i, j) => {
    let x = A.slice(i0, i), y = B.slice(j0, j), k = j0; if (!x.length && !y.length) return
    if (x.length === y.length) { let q = place(k); x.forEach((n, z) => { affiner(n, y[z], q); q += y[z].nodeSize }); return }
    // Un bloc disparu se retrouve grâce à son voisin.
    if (!y.length) { if (j < B.length) { x = [...x, A[i]]; y = [B[j]] } else if (j0 > 0) { x = [A[i0 - 1], ...x]; y = [B[j0 - 1]]; k = j0 - 1 } }
    l.push({ avant: x, apres: y, pos: place(k) })
  }
  A.forEach((n, i) => { const j = debuts.get(carte.map(p, 1)); if (j !== undefined && j >= j0 && B[j].eq(n)) { ecart(i, j); i0 = i + 1; j0 = j + 1 } p += n.nodeSize })
  ecart(A.length, B.length); return l
}
/** Remet les blocs d'avant. Rend null si l'un d'eux a changé depuis : on n'efface jamais une correction faite entre-temps. */
export function remettre(etat, paires, situer = p => p) {
  const pas = [], F = l => Fragment.fromArray(l.map(n => schema.nodeFromJSON(n)))
  for (const { avant, apres, pos } of [...paires].reverse()) {
    const x = F(avant), y = F(apres), vise = situer(pos); let ou = -1
    if (!y.childCount) return null
    etat.doc.descendants((n, p, parent, i) => { if (i + y.childCount > parent.childCount) return; for (let k = 0; k < y.childCount; k++) if (!parent.child(i + k).eq(y.child(k))) return; if (ou < 0 || Math.abs(p - vise) < Math.abs(ou - vise)) ou = p })
    if (ou < 0) return null
    const parent = etat.doc.resolve(ou).parent, entier = () => etat.tr.replaceWith(ou, ou + y.size, x)
    // Seul ce qui diffère est remplacé : les commentaires posés sur le reste du bloc gardent leur place.
    const fin = () => {
      const seul = x.childCount === 1 && y.childCount === 1 && x.child(0).isTextblock && y.child(0).isTextblock, tr = etat.tr, [c, d, base] = seul ? [x.child(0).content, y.child(0).content, ou + 1] : [x, y, ou]
      if (seul && !x.child(0).sameMarkup(y.child(0))) tr.setNodeMarkup(ou, x.child(0).type, x.child(0).attrs, x.child(0).marks)
      const i = d.findDiffStart(c); if (i === null) return tr
      let { a, b } = d.findDiffEnd(c); const trop = i - Math.min(a, b); if (trop > 0) { a += trop; b += trop }
      return tr.replace(base + i, base + a, (seul ? x.child(0) : parent.copy(x)).slice(i, b))
    }
    let tr; try { tr = fin(); let p = ou; for (let k = 0; k < x.childCount; k++) { if (!tr.doc.nodeAt(p)?.eq(x.child(k))) throw 0; p += x.child(k).nodeSize } if (tr.doc.content.size !== etat.doc.content.size - y.size + x.size) throw 0 } catch { tr = entier() }
    const r = appliquer(etat, tr, false); etat = r.etat; pas.push(...r.pas)
  }
  return { etat, pas }
}
/** Ajoute une note de bas de page à la position donnée. */
export function poserNote(etat, pos, texte, { suivi, id }) { return appliquer(etat, etat.tr.insert(pos, schema.node('footnote', { texte })), suivi, id) }
/** Change le style d'un bloc de texte. */
export function changerStyle(etat, posBloc, style, { suivi, id }) {
  const n = etat.doc.nodeAt(posBloc); if (!n?.isTextblock) return null
  const titre = /^titre([1-4])$/.exec(style)
  const tr = titre ? etat.tr.setNodeMarkup(posBloc, schema.nodes.heading, { level: +titre[1], ref: n.attrs.ref }) : etat.tr.setNodeMarkup(posBloc, schema.nodes.paragraph, { ...(n.type.name === 'paragraph' && n.attrs), ref: n.attrs.ref, style, genre: style === 'legende' ? n.attrs.genre ?? '' : '' })
  return appliquer(etat, tr, suivi, id)
}
/** Styles d'un bloc avant et après un changement en attente : ['normal', 'titre2'], ou null si le style ne change pas. */
export function changementDeStyle(node) {
  const m = node.marks.filter(k => k.type.name === 'modification'), type = m.find(k => k.attrs.type === 'nodeType')?.attrs.previousValue ?? node.type.name
  const avant = n => m.find(k => k.attrs.type === 'attr' && k.attrs.attrName === n)?.attrs.previousValue ?? node.attrs[n]
  const x = type === 'heading' ? 'titre' + (avant('level') ?? 1) : type === 'paragraph' ? avant('style') ?? 'normal' : type, y = styleDe(node); return x === y ? null : [x, y]
}
/** Liste des révisions en attente, dans l'ordre du texte. */
export function revisions(doc) {
  const m = new Map()
  doc.descendants((node, pos, parent) => {
    for (const k of node.marks) {
      const type = k.type.name; if (!['insertion', 'deletion', 'modification'].includes(type)) continue
      const id = k.attrs.id, r = m.get(id) || { id, de: pos, a: pos, ajoute: '', retire: '', forme: false }
      r.a = Math.max(r.a, pos + node.nodeSize); r.de = Math.min(r.de, pos)
      const t = (node.isText ? node.text : node.textBetween?.(0, node.content.size, ' / ', x => x.type.name === 'footnote' ? '[note]' : ' ') || (node.type.name === 'footnote' ? '[note]' : node.type.name === 'image' ? '[image]' : '')).replace(/\u200b/g, '')
      const coupe = v => v && r.parent !== parent ? ' ¶ ' : ''
      if (type === 'insertion') r.ajoute += coupe(r.ajoute) + t; else if (type === 'deletion') r.retire += coupe(r.retire) + t; else { r.forme = true; r.style ??= changementDeStyle(node) }
      r.parent = parent
      m.set(id, r)
    }
  })
  return [...m.values()].map(({ parent, ...r }) => r)
}
export { TextSelection }
