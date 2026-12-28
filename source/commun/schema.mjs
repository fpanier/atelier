// Schéma du livre, lecture du texte visible et rendu HTML. Partagé par le serveur et le navigateur.
import { Schema } from 'prosemirror-model'
import { addListNodes } from 'prosemirror-schema-list'
import { tableNodes } from 'prosemirror-tables'
import OrderedMap from 'orderedmap'
import { addSuggestionMarks } from './suivi/index.js'
import { attributsListe, aspect, modeleSur, tailleDuPoint, tailleSure } from './formats.mjs'
import { cibles, texteRenvoi, morceaux, lignesListe, refSure, FORMES, LISTES, GENRES } from './renvois.mjs'

export const REVISIONS = 'insertion modification deletion'
// Styles de paragraphe proposés dans le volet de navigation (les titres sont des nœuds à part).
export const STYLES = [
  { id: 'titre-livre', nom: 'Titre du livre' },
  { id: 'sous-titre', nom: 'Sous-titre' },
  { id: 'titre1', nom: 'Titre 1 : chapitre', niveau: 1 },
  { id: 'titre2', nom: 'Titre 2 : partie', niveau: 2 },
  { id: 'titre3', nom: 'Titre 3 : section', niveau: 3 },
  { id: 'titre4', nom: 'Titre 4 : sous-section', niveau: 4 },
  { id: 'normal', nom: 'Texte normal' },
  { id: 'chapeau', nom: 'Chapeau' },
  { id: 'encadre', nom: 'Encadré' },
  { id: 'legende', nom: 'Légende' },
]
const STYLES_P = ['normal', 'titre-livre', 'sous-titre', 'chapeau', 'encadre', 'legende']
const ALIGN = ['', 'centre', 'droite', 'justifie']
const styleP = v => { if (!STYLES_P.includes(v)) throw new RangeError('style inconnu') }
const genreP = v => { if (v !== '' && !Object.hasOwn(GENRES, v)) throw new RangeError('genre de légende inconnu') }, refP = v => { if (!refSure(v)) throw new RangeError('repère invalide') }
/** Repère permanent d'une cible de renvoi, gardé au copier-coller. */
const refDe = d => refSure(d.dataset.ref ?? '') ? d.dataset.ref ?? '' : '', refVers = n => n.attrs.ref && { 'data-ref': n.attrs.ref }
const alignP = v => { if (!ALIGN.includes(v)) throw new RangeError('alignement inconnu') }
export const lienSur = u => typeof u === 'string' && u.length < 2000 && (/^(https?:\/\/|mailto:)/i.test(u) || /^#[\w-]*$/.test(u))
export const imageSure = u => typeof u === 'string' && /^images\/[a-f0-9]{16,64}\.(png|jpg|gif|webp)$/.test(u)

/** Un renvoi compte pour un seul signe dans le texte lu par le programme et par Claude. */
export const RENVOI = '↗'
const noeuds = OrderedMap.from({
  doc: { content: 'block+', marks: REVISIONS },
  paragraph: {
    group: 'block', content: 'inline*',
    attrs: { style: { default: 'normal', validate: styleP }, align: { default: '', validate: alignP }, genre: { default: '', validate: genreP }, ref: { default: '', validate: refP } },
    parseDOM: [{ tag: 'p', getAttrs: d => ({ style: STYLES_P.includes(d.dataset.style) ? d.dataset.style : 'normal', align: ALIGN.includes(d.dataset.align) ? d.dataset.align : '', genre: Object.hasOwn(GENRES, d.dataset.genre ?? '') ? d.dataset.genre : '', ref: refDe(d) }) }],
    toDOM: n => ['p', { ...(n.attrs.style !== 'normal' && { 'data-style': n.attrs.style }), ...(n.attrs.align && { 'data-align': n.attrs.align }), ...(n.attrs.genre && { 'data-genre': n.attrs.genre }), ...refVers(n) }, 0],
  },
  heading: {
    group: 'block', content: 'inline*', defining: true,
    attrs: { level: { default: 1, validate: 'number' }, ref: { default: '', validate: refP } },
    parseDOM: [1, 2, 3, 4, 5, 6].map(l => ({ tag: 'h' + l, getAttrs: d => ({ level: Math.min(l, 4), ref: refDe(d) }) })),
    toDOM: n => ['h' + n.attrs.level, { ...refVers(n) }, 0],
  },
  blockquote: { group: 'block', content: 'block+', defining: true, marks: REVISIONS, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
  horizontal_rule: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
  image: {
    group: 'block', draggable: true,
    attrs: { src: { validate: v => { if (!imageSure(v)) throw new RangeError('image refusée') } }, alt: { default: '', validate: 'string' } },
    parseDOM: [{ tag: 'img[src]', getAttrs: d => imageSure(d.getAttribute('src')) ? { src: d.getAttribute('src'), alt: d.getAttribute('alt') || '' } : false }],
    toDOM: n => ['img', { src: n.attrs.src, alt: n.attrs.alt }],
  },
  footnote: {
    group: 'inline', inline: true, atom: true,
    attrs: { texte: { default: '', validate: 'string' } },
    parseDOM: [{ tag: 'sup[data-note]', getAttrs: d => ({ texte: d.dataset.note }) }],
    toDOM: n => ['sup', { class: 'note', 'data-note': n.attrs.texte }],
    leafText: () => '',
  },
  // Renvoi vers une figure, un tableau, un titre ou un paragraphe : seul le repère est gardé, le texte se calcule.
  renvoi: {
    group: 'inline', inline: true, atom: true,
    attrs: { cible: { validate: refP }, forme: { default: 'nom', validate: v => { if (!Object.hasOwn(FORMES, v)) throw new RangeError('forme inconnue') } } },
    parseDOM: [{ tag: 'span[data-cible]', getAttrs: d => refSure(d.dataset.cible) && d.dataset.cible && Object.hasOwn(FORMES, d.dataset.forme ?? '') ? { cible: d.dataset.cible, forme: d.dataset.forme } : false }],
    toDOM: n => ['span', { class: 'renvoi', 'data-cible': n.attrs.cible, 'data-forme': n.attrs.forme }],
    leafText: () => RENVOI,
  },
  liste_auto: {
    group: 'block', atom: true, selectable: true,
    attrs: { genre: { default: 'figure', validate: v => { if (!Object.hasOwn(LISTES, v)) throw new RangeError('liste inconnue') } } },
    parseDOM: [{ tag: 'div[data-liste]', getAttrs: d => Object.hasOwn(LISTES, d.dataset.liste) ? { genre: d.dataset.liste } : false }],
    toDOM: n => ['div', { class: 'liste-auto', 'data-liste': n.attrs.genre }],
  },
  // Saut de page : le paragraphe qui le contient commence en haut d'une page, avec sa puce ou son numéro.
  saut_page: { group: 'inline', inline: true, atom: true, selectable: false, parseDOM: [{ tag: 'span[data-saut]' }], toDOM: () => ['span', { class: 'saut-page', 'data-saut': '' }], leafText: () => '' },
  hard_break: { group: 'inline', inline: true, selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'], leafText: () => '\n' },
  text: { group: 'inline' },
})
const listes = addListNodes(noeuds, 'paragraph block*', 'block')
const avecMarques = (m, nom) => m.update(nom, { ...m.get(nom), marks: REVISIONS })
let tous = ['bullet_list', 'ordered_list', 'list_item'].reduce(avecMarques, listes)
// Modèle de puces ou de numéros : vide, la liste suit celui de la liste où elle se trouve.
for (const [nom, balise] of [['bullet_list', 'ul'], ['ordered_list', 'ol']]) {
  const lire = d => { const m = d.dataset.modele ?? '', v = parseInt(d.getAttribute('start')); return { modele: modeleSur(nom, m) ? m : '', ...(balise === 'ol' && { order: v >= 0 ? v : 1 }) } }
  tous = tous.update(nom, { ...tous.get(nom), attrs: { ...(balise === 'ol' && { order: { default: 1, validate: 'number' } }), modele: { default: '', validate: v => { if (!modeleSur(nom, v)) throw new RangeError('modèle de liste inconnu') } } }, parseDOM: [{ tag: balise, getAttrs: lire }], toDOM: n => [balise, attributsListe(n), 0] })
}
const tableaux = tableNodes({ tableGroup: 'block', cellContent: 'block+', cellAttributes: {} })
for (const [k, v] of Object.entries(tableaux)) tous = tous.addToEnd(k, { ...v, marks: REVISIONS })

const marques = {
  link: {
    attrs: { href: { validate: v => { if (!lienSur(v)) throw new RangeError('lien refusé') } } }, inclusive: false,
    parseDOM: [{ tag: 'a[href]', getAttrs: d => lienSur(d.getAttribute('href')) ? { href: d.getAttribute('href') } : false }],
    toDOM: m => ['a', { href: m.attrs.href, rel: 'noopener noreferrer', target: '_blank' }, 0],
  },
  // Taille choisie pour un passage, en points de la page imprimée : elle remplace celle du style.
  taille: {
    attrs: { pt: { validate: v => { if (!tailleSure(v)) throw new RangeError('taille impossible') } } },
    parseDOM: [{ tag: 'span[data-taille]', getAttrs: d => tailleSure(+d.dataset.taille) ? { pt: +d.dataset.taille } : false }],
    toDOM: m => ['span', { class: 'taille', 'data-taille': String(m.attrs.pt), style: `--t:${m.attrs.pt}` }, 0],
  },
  em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }], toDOM: () => ['em', 0] },
  strong: { parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: d => d.style.fontWeight !== 'normal' && null }, { style: 'font-weight', getAttrs: v => /^(bold(er)?|[6-9]\d{2})$/.test(v) && null }], toDOM: () => ['strong', 0] },
  underline: { parseDOM: [{ tag: 'u' }], toDOM: () => ['u', 0] },
  strike: { parseDOM: [{ tag: 's' }, { tag: 'strike' }], toDOM: () => ['s', 0] },
  sup: { excludes: 'sub', parseDOM: [{ tag: 'sup:not([data-note])' }], toDOM: () => ['sup', 0] },
  sub: { excludes: 'sup', parseDOM: [{ tag: 'sub' }], toDOM: () => ['sub', 0] },
}
export const schema = new Schema({ nodes: tous, marks: addSuggestionMarks(marques) })

export const styleDe = n => n.type.name === 'heading' ? 'titre' + n.attrs.level : n.type.name === 'paragraph' ? n.attrs.style : n.type.name
export const documentVide = titre => schema.node('doc', null, [
  schema.node('paragraph', { style: 'titre-livre' }, titre ? [schema.text(titre)] : []),
  schema.node('paragraph'),
])

const LUS = new WeakMap(), COMPTES = new WeakMap()
const estRevision = (n, nom) => n.marks.some(m => m.type.name === nom)
/** Texte visible d'un bloc (suppressions en attente et repères invisibles exclus), avec la position de chaque caractère. */
export function lireBloc(bloc, pos) {
  // Un nœud ne change jamais : son texte ne se calcule qu'une fois, ses positions seulement si on les demande.
  let c = LUS.get(bloc)
  if (!c) {
    let texte = ''
    bloc.forEach(enfant => { if (estRevision(enfant, 'deletion')) return; if (enfant.isText) texte += enfant.text.includes('\u200b') ? enfant.text.replaceAll('\u200b', '') : enfant.text; else if (enfant.type.name === 'hard_break') texte += '\n'; else if (enfant.type.name === 'renvoi') texte += RENVOI })
    LUS.set(bloc, c = { texte })
  }
  let l = null
  return {
    texte: c.texte,
    get positions() {
      if (l) return l; l = []
      bloc.forEach((enfant, decalage) => {
        if (estRevision(enfant, 'deletion')) return
        const debut = pos + 1 + decalage
        if (enfant.isText) { for (let i = 0; i < enfant.text.length; i++) if (enfant.text[i] !== '\u200b') l.push(debut + i) } else if (enfant.type.name === 'hard_break' || enfant.type.name === 'renvoi') l.push(debut)
      })
      return l
    },
  }
}
/** Tous les blocs de texte du livre, dans l'ordre. Les blocs entièrement supprimés (en attente) sont ignorés. */
export function blocs(doc) {
  const l = []
  doc.descendants((n, pos) => {
    if (estRevision(n, 'deletion')) return false
    if (!n.isTextblock) return true
    const lu = lireBloc(n, pos)
    l.push({ pos, fin: pos + n.nodeSize, style: styleDe(n), texte: lu.texte, get positions() { return lu.positions }, noeud: n })
    return false
  })
  return l
}
export const estTitre = b => /^titre[1-4]$/.test(b.style)
/** Nombre de mots d'un bloc, gardé en mémoire tant que le bloc ne change pas. */
export const motsDe = b => { let n = COMPTES.get(b.noeud); if (n === undefined) COMPTES.set(b.noeud, n = mots(b.texte)); return n }
export const mots = t => (t.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length
/** Table des matières : titres, niveau, nombre de mots jusqu'au titre suivant. */
export function plan(doc) {
  const l = []
  for (const b of blocs(doc)) {
    if (estTitre(b)) l.push({ pos: b.pos, niveau: +b.style[5], texte: b.texte.replaceAll(RENVOI, '').trim(), mots: 0 })
    else if (l.length) l[l.length - 1].mots += motsDe(b)
  }
  return l
}
/** Normalise pour comparer : espaces, apostrophes, guillemets, casse. Les positions d'origine sont gardées. */
export function normaliser(t) {
  let s = ''; const index = []
  for (let i = 0; i < t.length; i++) {
    let c = t[i]
    if (/[\s\u00a0\u202f\u2009]/.test(c)) { if (s.endsWith(' ') || !s) continue; c = ' ' }
    else if (/[’‘ʼ]/.test(c)) c = "'"
    else if (/[«»“”„]/.test(c)) c = '"'
    else if (/[–—‑−]/.test(c)) c = '-'
    s += c.toLowerCase(); index.push(i)
    if (s.length !== index.length) { s = s.slice(0, index.length) }
  }
  return { s, index }
}
/** Cherche un passage dans un texte, exactement puis sans tenir compte de la typographie. Rend [début, fin[ ou null. */
export function chercher(texte, passage) {
  if (!passage) return null
  const i = texte.indexOf(passage)
  if (i >= 0) return [i, i + passage.length]
  const a = normaliser(texte), b = normaliser(passage).s.trim()
  if (!b) return null
  const j = a.s.indexOf(b)
  return j < 0 ? null : [a.index[j], a.index[j + b.length - 1] + 1]
}

/** Premier bloc qui contient un passage : exactement d'abord, la recherche tolérante, plus lente, seulement si besoin. */
export function trouver(l, passage) {
  if (!passage) return null
  for (const b of l) { const i = b.texte.indexOf(passage); if (i >= 0) return { b, r: [i, i + passage.length] } }
  for (const b of l) { const r = chercher(b.texte, passage); if (r) return { b, r } }
  return null
}

const ech = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const BALISES = { strong: 'strong', em: 'em', underline: 'u', strike: 's', sup: 'sup', sub: 'sub' }
/** Nom d'un signet Word : 40 caractères au plus, une lettre ou un trait bas d'abord. */
const nomSignet = (x, k) => `_Ref${x.ref || x.genre + x.pos}${k}`
/** Ce bloc commence-t-il une page ? */
export const sautDans = n => { let r = false; n.forEach(e => { if (e.type.name === 'saut_page' && !estRevision(e, 'deletion')) r = true }); return r }
/** HTML propre du texte final : suppressions retirées, insertions gardées, notes en fin de texte. */
/** word : balises lues par pandoc et par serveur/docx.mjs, au lieu de celles du navigateur. */
export function enHtml(doc, { image = s => s, bloc = (n, html) => html, note = null, word = false, reglages = {} } = {}) {
  const notes = [], titres = [], pile = [], R = cibles(doc, reglages), parPos = new Map([...R.titres, ...R.figures, ...R.tableaux, ...R.points, ...R.paragraphes].map(x => [x.pos, x])), renvois = new Map(R.renvois.map(x => [x.pos, x])), vises = new Set(R.renvois.filter(x => x.vers).map(x => x.vers))
  const enfants = (n, p) => { let s = ''; n.forEach((e, d) => { s += rendre(e, p + d) }); return s }
  const signet = (x, k, html) => word && vises.has(x) ? `<span class="signet" data-nom="${nomSignet(x, k)}"></span>${html}<span class="signet-fin" data-nom="${nomSignet(x, k)}"></span>` : html
  const rendre = (n, pos) => {
    if (estRevision(n, 'deletion')) return ''
    if (n.isText) {
      let t = ech(n.text.replace(/\u200b/g, ''))
      if (!t) return ''
      for (const m of n.marks) { if (BALISES[m.type.name]) t = `<${BALISES[m.type.name]}>${t}</${BALISES[m.type.name]}>`; else if (m.type.name === 'link' && lienSur(m.attrs.href)) t = `<a href="${ech(m.attrs.href)}">${t}</a>` }
      const pt = n.marks.find(m => m.type.name === 'taille')?.attrs.pt; if (pt) t = word ? `<span custom-style="Taille ${pt}">${t}</span>` : `<span class="taille" style="--t:${pt}">${t}</span>`
      return t
    }
    switch (n.type.name) {
      case 'paragraph': {
        const x = parPos.get(pos), vise = x && vises.has(x), t = enfants(n, pos + 1), g = GENRES[x?.genre], k = [n.attrs.style !== 'normal' && n.attrs.style, sautDans(n) && 'page-suivante'].filter(Boolean).join(' '); 
        const numero = g && (word ? signet(x, 'n', `${g.nom} ` + signet(x, 'c', `${x.numero.includes('.') ? x.numero.split('.')[0] + '.' : ''}<span class="champ" data-champ="SEQ" data-nom="${g.nom}" data-plus="${x.numero.includes('.') ? '\\s 1' : ''}">${x.rang}</span>`)) : `<b class="numero">${g.nom} ${x.numero}</b>`)
        const c = (vise && !word ? `<span id="c-${x.ref}"></span>` : '') + (g ? `${!word ? `<span id="${x.genre}-${x.rang}-${ech(x.numero)}"></span>` : ''}${numero}${t ? '. ' : ''}` : '') + signet(x, 't', t)
        return c || n.attrs.style === 'normal' ? bloc(n, `<p${k ? ` class="${k}"` : ''}${n.attrs.align ? ` data-align="${n.attrs.align}"` : ''}>${c}</p>\n`) : ''
      }
      case 'heading': { const t = enfants(n, pos + 1), x = parPos.get(pos), vise = x && vises.has(x); if (!t) return ''; const numero = x?.numero ? signet(x, 'c', x.numero) + (word ? ' ' : '&nbsp; ') : '', c = (vise && !word ? `<span id="c-${x.ref}"></span>` : '') + numero + signet(x, 't', t); const id = 's' + (titres.length + 1); titres.push({ id, niveau: n.attrs.level, texte: (numero + t).replace(/<sup class="appel">.*?<\/sup>|<[^>]+>/g, '') }); return bloc(n, `<h${n.attrs.level} id="${id}"${sautDans(n) ? ' class="page-suivante"' : ''}>${c}</h${n.attrs.level}>\n`) }
      case 'footnote': if (note) return note(liens(n.attrs.texte)); notes.push(n.attrs.texte); return `<sup class="appel"><a id="r${notes.length}" href="#n${notes.length}">${notes.length}</a></sup>`
      case 'renvoi': {
        const x = renvois.get(pos), v = x?.vers; if (!v) return word ? '<b>[renvoi à corriger]</b>' : '<span class="renvoi casse">renvoi à corriger</span>'
        if (!word) return `<a class="renvoi" href="#c-${v.ref}">${ech(texteRenvoi(x))}</a>`
        return morceaux(x, () => '…').map(m => m.champ ? `<span class="champ" data-champ="${m.champ === 'p' ? 'PAGEREF' : 'REF'}" data-nom="${nomSignet(v, 'pr'.includes(m.champ) ? 't' : m.champ)}" data-plus="${m.champ === 'r' ? '\\r' : m.champ === 'n' && !x.debut ? '\\* Lower' : ''}">${ech(m.t)}</span>` : ech(m.t)).join('')
      }
      case 'liste_auto': { listes.push(n.attrs.genre); return `<!--liste ${listes.length - 1}-->` }
      case 'hard_break': return '<br>'
      case 'horizontal_rule': return '<hr>\n'
      case 'saut_page': return ''
      case 'image': return `<figure><img src="${ech(image(n.attrs.src))}" alt="${ech(n.attrs.alt)}"></figure>\n`
      case 'table_cell': case 'table_header': { const b = n.type.name === 'table_cell' ? 'td' : 'th'; return `<${b}${n.attrs.colspan > 1 ? ` colspan="${+n.attrs.colspan}"` : ''}${n.attrs.rowspan > 1 ? ` rowspan="${+n.attrs.rowspan}"` : ''}>${enfants(n, pos + 1)}</${b}>` }
      case 'ordered_list': case 'bullet_list': {
        const b = n.type.name === 'ordered_list' ? 'ol' : 'ul'; pile.push({ genre: n.type.name, modele: n.attrs.modele }); const a = aspect(pile); const c = enfants(n, pos + 1); pile.pop()
        if (!word) return `<${b}${Object.entries(attributsListe(n)).map(([k, v]) => ` ${k}="${ech(v)}"`).join('')}>${c}</${b}>\n`
        return `<div class="modele" data-repere="${ech(a.puce ? 'puce|' + a.puce : `numero|${a.numero}|${a.forme}|${a.cumul ? 'c' : ''}|${n.attrs.order}`)}"><${b}${n.attrs.order > 1 ? ` start="${+n.attrs.order}"` : ''}>${c}</${b}></div>\n`
      }
      case 'list_item': { const pt = tailleDuPoint(n); return `<li${pt && !word ? ` style="--t:${pt}"` : ''}>${enfants(n, pos + 1)}</li>\n` }
      default: { const b = { blockquote: 'blockquote', table: 'table', table_row: 'tr' }[n.type.name]; return b ? `<${b}>${enfants(n, pos + 1)}</${b}>\n` : enfants(n, pos + 1) }
    }
  }
  const rendreListe = genre => {
    const l = lignesListe(R, genre), ids = genre === 'titres' ? titres.filter(t => t.niveau <= 3).map(t => t.id) : l.map(x => `${x.genre}-${x.rang}-${ech(x.numero)}`)
    if (word) return `<div class="liste-auto" data-liste="${genre}" data-titre="${LISTES[genre]}" data-niveaux="${l.map(x => x.niveau).join('')}">${l.map(x => `<p>${ech([x.avant, x.texte].filter(Boolean).join(genre === 'titres' ? ' ' : '. '))}</p>`).join('') || '<p></p>'}</div>\n`
    return `<nav class="liste-auto" data-liste="${genre}"><p class="titre-liste">${LISTES[genre]}</p>${l.map((x, i) => `<p style="padding-left:${(x.niveau - 1) * 1.2}rem"><a href="#${ids[i]}">${x.avant ? `<b>${ech(x.avant)}</b> ` : ''}${ech(x.texte)}</a></p>`).join('')}</nav>\n`
  }
  const liens = t => ech(t).replace(/https?:\/\/[^\s<>"]+[^\s<>".,;)]/g, u => `<a href="${u}">${u}</a>`), listes = []
  // Une liste automatique s'écrit à la fin, quand tous les titres sont connus.
  const corps = enfants(doc, 0).replace(/<!--liste (\d+)-->/g, (_, i) => rendreListe(listes[i]))
  const bas = notes.length ? `<section class="notes"><h2>Notes</h2><ol>${notes.map((t, i) => `<li id="n${i + 1}">${liens(t)} <a href="#r${i + 1}">↩</a></li>`).join('')}</ol></section>\n` : ''
  return { corps: corps + bas, titres, notes }
}
