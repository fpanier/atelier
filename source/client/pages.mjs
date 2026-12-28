// Pages de livre, à l'écran seulement : le texte enregistré ne change pas.
// 1. mesurer : la hauteur de chaque bloc, comme si le texte était continu ; 2. decouper : où finit chaque page ;
// 3. poser : un intervalle entre deux pages, avec le bas de l'une (notes, numéro) et le haut de l'autre.
import { Plugin, PluginKey } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { sautDans } from '../commun/schema.mjs'

export const cleP = new PluginKey('pages')
/** Grand format, 16 × 24 cm, 34 lignes par page en corps 11. Mesures en caractères de 11 points : ni le zoom ni la taille du texte ne changent la page. */
export const FORMAT = { largeur: 41.23, haut: 5.2, texte: 51, bas: 5.65, entre: 1.4 }

// --- 2. découper -------------------------------------------------------------------------------------------------
/** Unités dans l'ordre : { t, b } haut et bas ; textes : ct haut de la première ligne, hl hauteur de ligne, n nombre de lignes ;
 *  y(l) : haut de la ligne l quand les lignes n'ont pas toutes la même hauteur ;
 *  lie : reste avec la suivante (titre) ; avant : commence une page ; notes : [{ l: ligne, h: hauteur }].
 *  Rend les pages : début (unité i, ligne l), bas du texte, place restante, notes. */
const hautLigne = (x, l) => x.y ? x.y(l) : x.ct + l * x.hl
export function decouper(u, H, filet = 0) {
  const pages = [], debut = (i, l) => l ? hautLigne(u[i], l) : u[i].t, cout = n => n.length ? filet + n.reduce((s, x) => s + x.h, 0) : 0
  let i = 0, l = 0
  while (i < u.length) {
    const y0 = debut(i, l), notesDe = (j, fin = Infinity) => (u[j].notes ?? []).filter(x => x.l >= (j === i ? l : 0) && x.l < fin)
    const tient = (bas, n) => bas - y0 + cout(n) <= H + .5
    const couper = (j, notes) => {
      const x = u[j], s = j === i ? l : 0
      if (x.n - s > 1) {
        let k = x.n - 1; while (k > s && !tient(debut(j, k), [...notes, ...notesDe(j, k)])) k--
        const deux = Math.min(k, x.n - 2) // jamais une ligne seule en haut ou en bas de page
        if (deux - s >= 2) return [j, deux]
        if (j === i) return [j, Math.max(s + 1, k)] // déjà en tête de page : couper malgré tout
      }
      if (j === i) return [j + 1, 0] // plus haut qu'une page : la page s'allonge
      while (j - 1 > i && u[j - 1].lie) j--
      return [j, 0]
    }
    let notes = [], fin = null
    for (let j = i; j < u.length && !fin; j++) {
      const x = u[j], n = [...notes, ...notesDe(j)]
      if (j > i && x.avant) fin = [j, 0]
      else if (!tient(x.b, n)) fin = couper(j, notes)
      else notes = n
    }
    fin ??= [u.length, 0]; const [a, m] = fin, bas = m ? debut(a, m) : u[a - 1].b
    notes = []; for (let j = i; j < u.length && (j < a || (j === a && m)); j++) notes.push(...notesDe(j, j === a ? m : Infinity))
    pages.push({ i, l, bas, notes, reste: Math.max(0, H - (bas - y0) - cout(notes)) }); [i, l] = fin
  }
  return pages
}

// --- 1. mesurer --------------------------------------------------------------------------------------------------
const px = v => parseFloat(v) || 0, REVISION = /^(INS|DEL)$/
const parentDe = e => { let p = e.parentElement; while (p && REVISION.test(p.tagName)) p = p.parentElement; return p }
let styles = new Map()
/** Marges et hauteur de ligne d'un genre de bloc : lues une fois par taille de texte. */
function styleDe(dom) {
  const cle = dom.tagName + '|' + (dom.dataset.style ?? ''); let s = styles.get(cle)
  if (!s) { const c = getComputedStyle(dom); styles.set(cle, s = { hl: px(c.lineHeight) || px(c.fontSize) * 1.5, pt: px(c.paddingTop) + px(c.borderTopWidth), pb: px(c.paddingBottom) + px(c.borderBottomWidth) }) }
  return s
}
/** Lignes visibles d'un bloc : haut et bas de leurs lettres. Un exposant, plus petit et décalé, reste dans sa ligne. */
function lignesDe(dom) {
  const r = document.createRange(), l = []; r.selectNodeContents(dom)
  for (const x of r.getClientRects()) { if (!x.width && !x.height) continue; const m = (x.top + x.bottom) / 2, d = l.at(-1); if (d && ((m > d.haut && m < d.bas) || ((d.haut + d.bas) / 2 > x.top && (d.haut + d.bas) / 2 < x.bottom))) { d.haut = Math.min(d.haut, x.top); d.bas = Math.max(d.bas, x.bottom) } else l.push({ haut: x.top, bas: x.bottom }) }
  return l
}
/** Tailles présentes dans un paragraphe : null s'il n'y en a pas, une valeur si tout le texte a la même, 0 si elles sont mêlées. */
const TAILLES_DE = new WeakMap()
function taillesDe(n) {
  let t = TAILLES_DE.get(n); if (t !== undefined) return t; const s = new Set(); let texte = false
  n.descendants(e => { if (e.isText) { texte = true; s.add(e.marks.find(m => m.type.name === 'taille')?.attrs.pt ?? null) } })
  t = !texte || (s.size === 1 && s.has(null)) ? null : s.size === 1 ? [...s][0] : 0; TAILLES_DE.set(n, t); return t
}
function mesurer(vue, chapitres, hauteurNote, hauteurDebut) {
  const u = [], base = vue.dom.getBoundingClientRect().top; let numero = 0
  const ajouter = (d, pos, tete, plus) => { const r = d.dom.getBoundingClientRect(), x = { t: r.top - base, b: r.bottom - base, dom: d.dom, noeud: d.node, pos, tete, ...plus }; u.push(x); return x }
  // « tete » : le bloc le plus haut dont celui-ci est le premier contenu. C'est devant lui qu'une page se coupe, pour garder la puce ou le numéro.
  const visiter = (desc, pos, tete, tableau) => {
    for (const d of desc.children) {
      const p = pos; pos += d.size
      if (!d.node) { if (d.mark) { visiter(d, p, tete, tableau); tete = null } continue }
      const n = d.node, nom = n.type.name, av = tete ?? { pos: p, dom: d.dom }; tete = null
      if (nom === 'table') visiter(d, p + 1, av, { cols: n.firstChild ? n.firstChild.childCount : 1 })
      else if (nom === 'table_row') ajouter(d, p, av, { rangee: tableau?.cols ?? 1, lie: n.firstChild?.type.name === 'table_header' && n.lastChild?.type.name === 'table_header' })
      else if (nom === 'heading') ajouter(d, p, av, { lie: true, avant: u.length > 0 && ((chapitres && n.attrs.level === 1) || sautDans(n)) })
      else if (n.isTextblock) {
        if (n.attrs.style === 'legende' && n.attrs.genre !== 'tableau' && u.at(-1)?.noeud.type.name === 'image') u.at(-1).lie = true
        const x = ajouter(d, p, av, { lie: n.attrs.genre === 'tableau', avant: u.length > 0 && sautDans(n) }), s = styleDe(d.dom), corps = x.b - x.t - s.pt - s.pb
        if (n.attrs.style === 'normal' || n.attrs.style === 'encadre' || n.attrs.style === 'chapeau') {
          const taille = taillesDe(n); x.ct = x.t + s.pt
          if (taille === null) x.n = Math.round(corps / s.hl)
          else { // lignes agrandies : on les compte ; si les tailles sont mêlées, chaque hauteur se mesure à part, au moment d'une coupure
            const l = lignesDe(d.dom); x.n = l.length
            if (!taille && x.n > 1) { const hauts = new Map(); x.milieu = k => (l[k - 1].bas + l[k].haut) / 2 - base; x.y = k => { let h = hauts.get(k); if (h === undefined) hauts.set(k, h = hauteurDebut(x, k)); return x.ct + h } }
          }
          x.hl = x.n ? corps / x.n : 0
        }
      } else if (n.isLeaf) ajouter(d, p, av)
      else visiter(d, p + 1, av)
    }
  }
  visiter(vue.docView, 0, null)
  // Notes de bas de page, à la ligne où elles sont appelées.
  if (vue.dom.querySelector('.note[data-note]')) for (const x of u) {
    const l = x.dom.querySelectorAll('.note[data-note]')
    for (const e of l) { const r = e.getBoundingClientRect(); if (!r.height) continue; const texte = e.dataset.note; (x.notes ??= []).push({ l: x.n ? Math.max(0, Math.min(x.n - 1, ligneA(x, (r.top + r.bottom) / 2 - base))) : 0, h: hauteurNote(texte), texte, numero: ++numero }) }
  }
  return u
}
/** Numéro de la ligne à cette hauteur. */
const ligneA = (x, y) => { if (!x.milieu) return Math.floor((y - x.ct) / x.hl); let k = 0; while (k < x.n - 1 && y > x.milieu(k + 1)) k++; return k }
/** Position du premier caractère d'une ligne. Gardée en mémoire tant que le paragraphe ne change pas, et revérifiée. */
const LIGNES = new WeakMap()
function debutDeLigne(vue, x, k) {
  const y = vue.dom.getBoundingClientRect().top + (x.milieu ? x.milieu(k) : x.ct + k * x.hl), debut = x.pos + 1, fin = x.pos + x.noeud.nodeSize - 1
  const apres = p => { let r; do r = vue.coordsAtPos(p, 1); while (!r.top && !r.bottom && ++p <= fin); return (r.top + r.bottom) / 2 > y } // un passage masqué n'a pas de place à l'écran
  const m = LIGNES.get(x.noeud) ?? new Map(); LIGNES.set(x.noeud, m); const connu = m.get(k)
  if (connu && apres(debut + connu) && !apres(debut + connu - 1)) return debut + connu
  let a = debut, b = fin; while (a < b) { const c = (a + b) >> 1; if (apres(c)) b = c; else a = c + 1 }
  m.set(k, a - debut); return a
}
/** Marge effective au bord d'une coupure : la plus grande de celles qui se confondent, du bloc jusqu'au parent commun. */
const marge = (dom, parent, cote) => { let m = 0; for (let e = dom; e && e !== parent; e = e.parentElement) if (!REVISION.test(e.tagName)) m = Math.max(m, px(getComputedStyle(e)[cote])); return m }

// --- 3. poser ----------------------------------------------------------------------------------------------------
const el = (classe, h, ...c) => { const e = document.createElement('span'); e.className = classe; if (h != null) e.style.height = h + 'px'; e.append(...c); return e }
const pied = (numero, notes) => [notes.length ? el('f-notes', null, ...notes.map(([n, t]) => el('f-note', null, el('f-appel', null, String(n)), t))) : '', el('f-num', null, String(numero))]
function dessiner(c) {
  const f = el('feuille', null, el('f-bas', c.bas, ...pied(c.numero, c.notes)), el('f-entre', c.entre), el('f-haut', c.haut))
  f.style.width = c.w + 'px'; f.style.marginLeft = -c.x + 'px'; f.setAttribute('aria-hidden', 'true')
  if (c.genre === 'rangee') { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = c.cols; td.append(f); tr.className = 'saut'; tr.append(td); return tr }
  const s = document.createElement(c.genre === 'ligne' ? 'span' : 'div'); s.className = 'saut'; s.append(f); if (c.genre === 'bloc') { s.style.marginTop = -c.mb + 'px'; s.style.marginBottom = -c.mt + 'px' } return s
}
const RIEN = { deco: DecorationSet.empty, sauts: [], cle: '', nombre: 0 }
export const greffonPages = () => new Plugin({
  key: cleP,
  state: { init: () => RIEN, apply(tr, s) { const m = tr.getMeta(cleP); return m ?? (tr.docChanged && s.sauts.length ? { ...s, cle: null, deco: s.deco.map(tr.mapping, tr.doc), sauts: s.sauts.map(p => tr.mapping.map(p, -1)) } : s) } },
  props: { decorations: e => cleP.getState(e).deco },
})
export const nombrePages = etat => cleP.getState(etat).nombre
export const pageDe = (etat, pos) => { const s = cleP.getState(etat).sauts; let a = 0, b = s.length; while (a < b) { const m = (a + b) >> 1; if (s[m] <= pos) a = m + 1; else b = m } return a + 1 }

export class Pagination {
  constructor({ vue, page, zone, options }) {
    Object.assign(this, { vue, page, zone, options, hauteurs: new Map(), duree: 0, genre: '' })
    this.fin = document.createElement('div'); this.fin.id = 'fin-page'; this.fin.addEventListener('mousedown', e => { e.preventDefault(); this.auBout?.() })
    this.sonde = document.createElement('div'); this.sonde.id = 'sonde-note'; this.copie = document.createElement('div'); this.copie.id = 'sonde-texte'; this.copie.className = 'ProseMirror'; page.append(this.fin, this.sonde, this.copie)
  }
  /** Hauteur exacte des premières lignes d'un paragraphe aux tailles mêlées : on mesure une copie coupée là. */
  hauteurDebut = (x, k) => {
    const d = this.vue.domAtPos(debutDeLigne(this.vue, x, k), -1), r = document.createRange(), p = x.dom.cloneNode(false), s = getComputedStyle(x.dom); r.setStart(x.dom, 0); r.setEnd(d.node, d.offset)
    p.append(r.cloneContents()); this.copie.style.width = px(s.width) + 'px'; this.copie.replaceChildren(p); const h = p.getBoundingClientRect().height - px(s.paddingTop) - px(s.paddingBottom) - px(s.borderTopWidth) - px(s.borderBottomWidth); this.copie.replaceChildren(); return h
  }
  hauteurNote = t => { let n = this.hauteurs.get(t); if (n === undefined) { this.sonde.replaceChildren(el('f-note', null, el('f-appel', null, '88'), t)); this.hauteurs.set(t, n = this.sonde.getBoundingClientRect().height) } return n }
  /** Recalcule toutes les coupures. Rend vrai si quelque chose a bougé. */
  faire() {
    const { vue, page, zone } = this, o = this.options(), avant = cleP.getState(vue.state), envoyer = s => vue.dispatch(vue.state.tr.setMeta(cleP, s).setMeta('addToHistory', false))
    if (!o.pages) { if (avant.nombre) envoyer(RIEN); this.fin.replaceChildren(); return !!avant.nombre }
    const t0 = performance.now(), corps = px(getComputedStyle(page).fontSize), genre = corps + (o.tailles ?? ''); if (genre !== this.genre) { this.genre = genre; this.hauteurs.clear(); styles = new Map() }
    const F = FORMAT, haut = zone.scrollTop, W = page.clientWidth; let pages, coupes, mbFin = 0
    page.classList.add('mesure') // les intervalles déjà posés s'effacent le temps de mesurer
    try {
      const u = mesurer(vue, o.chapitres, this.hauteurNote, this.hauteurDebut), gauche = page.getBoundingClientRect().left; pages = decouper(u, F.texte * corps, 1.2 * corps)
      if (u.length) mbFin = marge(u.at(-1).dom, vue.dom, 'marginBottom')
      coupes = pages.slice(1).map((s, k) => {
        const p = pages[k], x = u[s.i], c = { bas: p.reste + (p.notes.length ? 1.2 * corps + p.notes.reduce((a, n) => a + n.h, 0) : 0) + F.bas * corps, entre: F.entre * corps, haut: F.haut * corps, w: W, numero: k + 1, notes: p.notes.map(n => [n.numero, n.texte]) }
        const bord = e => { const r = e.getBoundingClientRect(), g = getComputedStyle(e); return r.left - gauche + px(g.borderLeftWidth) + px(g.paddingLeft) }
        if (s.l) return { ...c, genre: 'ligne', pos: debutDeLigne(vue, x, s.l), x: bord(x.dom) }
        const parent = parentDe(x.tete.dom)
        if (x.rangee && x.tete.dom === x.dom) return { ...c, genre: 'rangee', pos: x.tete.pos, cols: x.rangee, x: parent.getBoundingClientRect().left - gauche }
        return { ...c, genre: 'bloc', pos: x.tete.pos, x: bord(parent), mb: marge(u[s.i - 1].dom, parent, 'marginBottom'), mt: marge(x.dom, parent, 'marginTop') }
      })
    } finally { page.classList.remove('mesure'); zone.scrollTop = haut }
    const cle = JSON.stringify(coupes), bouge = cle !== avant.cle
    if (bouge) envoyer({ cle, nombre: pages.length || 1, sauts: coupes.map(c => c.pos), deco: DecorationSet.create(vue.state.doc, coupes.map(c => Decoration.widget(c.pos, () => dessiner(c), { side: -1, marks: [], ignoreSelection: true, key: JSON.stringify(c) }))) })
    const d = pages.at(-1) ?? { reste: 0, notes: [] }, hauteurFin = d.reste + (d.notes.length ? 1.2 * corps + d.notes.reduce((a, n) => a + n.h, 0) : 0) + F.bas * corps, cleFin = JSON.stringify([hauteurFin, mbFin, pages.length, d.notes.map(n => n.texte)])
    if (cleFin !== this.cleFin || !this.fin.childNodes.length) { this.cleFin = cleFin; this.fin.style.marginTop = -mbFin + 'px'; this.fin.replaceChildren(el('f-bas', hauteurFin, ...pied(pages.length || 1, d.notes.map(n => [n.numero, n.texte])))) }
    zone.scrollTop = haut; this.duree = performance.now() - t0; return bouge
  }
}
