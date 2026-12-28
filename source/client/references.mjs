// Références : numéros de légendes et de titres, renvois et listes automatiques. Tout s'affiche à l'écran, rien ne s'écrit dans le texte :
// les numéros, les titres et les pages suivent donc le livre d'eux-mêmes.
import { Plugin, PluginKey, NodeSelection, TextSelection } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { DOMSerializer, Fragment, Slice } from 'prosemirror-model'
import { schema } from '../commun/schema.mjs'
import { cibles, texteRenvoi, lignesListe, formesDe, nouvelleRef, FORMES, GENRES, LISTES } from '../commun/renvois.mjs'
import { cleP, pageDe } from './pages.mjs'

const N = schema.nodes
export const cleN = new PluginKey('references')
const nombre = (n, s, p = s + 's') => `${n.toLocaleString('fr-BE')} ${n > 1 ? p : s}`, tous = R => [...R.figures, ...R.tableaux, ...R.titres, ...R.points, ...R.paragraphes]
const plat = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// --- affichage ---------------------------------------------------------------------------------------------------
/** options() : { numerotation, titresNumerotes } ; pages() : vrai si les pages sont affichées. */
export function greffonReferences({ options, pages }) {
  let m = {}
  const decorer = e => {
    const o = options(), cle = o.numerotation + o.titresNumerotes + pages(), sauts = cleP.getState(e)?.sauts; if (m.doc === e.doc && m.cle === cle && m.sauts === sauts) return m.deco
    const R = cibles(e.doc, o), page = pages() ? p => pageDe(e, p) : null, l = []
    for (const x of [...R.figures, ...R.tableaux]) l.push(Decoration.node(x.pos, x.fin, { 'data-numero': `${GENRES[x.genre].nom} ${x.numero}. ` }))
    if (o.titresNumerotes) for (const x of R.titres) l.push(Decoration.node(x.pos, x.fin, { 'data-numero': x.numero + '\u2002' }))
    for (const x of R.renvois) l.push(Decoration.node(x.pos, x.pos + 1, { 'data-texte': texteRenvoi(x, page), ...(!x.vers && { class: 'casse' }) }))
    for (const x of R.listes) l.push(Decoration.node(x.pos, x.pos + 1, {}, { lignes: JSON.stringify(lignesListe(R, x.genre).map(y => [y.niveau, y.avant, y.texte, page ? page(y.pos) : '', y.pos])) }))
    m = { doc: e.doc, cle, sauts, deco: l.length ? DecorationSet.create(e.doc, l) : DecorationSet.empty }; return m.deco
  }
  return new Plugin({ key: cleN, props: { decorations: decorer } })
}
/** Une liste automatique : redessinée quand un titre, un numéro ou une page change. */
export const vueListe = (h, aller) => (n, vue, pos, decos) => {
  const dom = h('nav', { classe: 'liste-auto' }); let cle = null, l = []
  const dessiner = (x, d) => {
    const t = d.find(y => y.spec.lignes)?.spec.lignes ?? '[]'; if (x.attrs.genre + t === cle) return; cle = x.attrs.genre + t; l = JSON.parse(t)
    dom.replaceChildren(h('p', { classe: 'titre-liste' }, LISTES[x.attrs.genre]), ...(l.length ? l.map(([niveau, avant, texte, page], i) => h('p', { classe: 'ligne-liste n' + niveau, donnees: { i } }, h('span', {}, avant && h('b', {}, avant), avant && ' ', texte || (x.attrs.genre === 'titres' ? '' : 'Sans titre')), h('i', {}), page && h('span', {}, String(page)))) : [h('p', { classe: 'liste-vide' }, x.attrs.genre === 'titres' ? 'Les titres du livre s’afficheront ici.' : x.attrs.genre === 'figure' ? 'Les figures qui ont une légende numérotée s’afficheront ici.' : 'Les tableaux qui ont une légende numérotée s’afficheront ici.')]))
  }
  dessiner(n, decos); dom.addEventListener('click', e => { const x = e.target.closest('.ligne-liste'); if (x) aller(l[x.dataset.i][4]) })
  return { dom, update: (x, d) => x.type === n.type && (dessiner(x, d), true), ignoreMutation: () => true, stopEvent: e => /^(mousedown|click)$/.test(e.type) && !!e.target.closest?.('.ligne-liste') }
}
/** Ce qui part au presse-papiers : un renvoi s'y lit en toutes lettres. */
export function pressePapiers(etat, options) {
  const lire = n => { const e = etat(), R = cibles(e.doc, options()); return texteRenvoi({ vers: R.parRef.get(n.attrs.cible) ?? null, forme: n.attrs.forme, pos: e.selection.from, debut: false }, p => cleP.getState(e)?.sauts.length ? pageDe(e, p) : null) }
  const b = DOMSerializer.fromSchema(schema)
  return { clipboardSerializer: new DOMSerializer({ ...b.nodes, renvoi: n => { const d = b.nodes.renvoi(n); return [...d, lire(n)] } }, b.marks), clipboardTextSerializer: s => s.content.textBetween(0, s.content.size, '\n\n', n => n.type === N.renvoi ? lire(n) : n.type.spec.leafText?.(n) ?? '') }
}
/** Au collage, un repère déjà présent dans le livre reste au premier ; un passage coupé garde les siens. */
export function sansDoublon(t, doc, deplace) {
  if (deplace) return t; const pris = cibles(doc).parRef
  const f = frag => { const l = []; frag.forEach(n => l.push(n.isText || (!n.childCount && !n.attrs.ref) ? n : n.type.create(n.attrs.ref && pris.has(n.attrs.ref) ? { ...n.attrs, ref: '' } : n.attrs, f(n.content), n.marks))); return Fragment.from(l) }
  return new Slice(f(t.content), t.openStart, t.openEnd)
}
/** Entrée au milieu d'une légende ou d'un passage visé : le numéro et les renvois restent au premier morceau ; au tout début, une ligne vide s'ajoute avant. */
export function couper(s, envoyer) {
  const { $from, empty } = s.selection, n = $from.parent; if (!empty || !n.isTextblock || (!n.attrs.ref && !n.attrs.genre) || $from.node(-1).type === N.list_item) return false
  if (!$from.parentOffset && n.content.size) { envoyer?.(s.tr.insert($from.before(), N.paragraph.create()).scrollIntoView()); return true }
  if ($from.parentOffset === n.content.size) return false
  envoyer?.(s.tr.split($from.pos, 1, [{ type: n.type, attrs: { ...n.attrs, ref: '', ...(n.type === N.paragraph && { genre: '' }) } }]).scrollIntoView()); return true
}

// --- outils ------------------------------------------------------------------------------------------------------
const PREFIXE = /^\s*(?:figures?|fig\.?|graphiques?|tableaux?|tab\.?|cartes?)\s*(?:n°\s*)?\d+(?:[.\-]\d+)*\s*[.:)]?\s*/i
export function outils({ h, fenetre, champ, dire, vue, aller, sansSuivi, options, enPages, regler, dessiner }) {
  const calcul = () => cibles(vue().state.doc, options()), page = p => enPages() ? pageDe(vue().state, p) : null, dirPage = p => { const n = page(p); return n ? 'page ' + n : '' }
  const nomDe = x => x.genre === 'figure' || x.genre === 'tableau' ? `${GENRES[x.genre].nom} ${x.numero}` : x.genre === 'titre' ? x.numero : x.genre === 'point' ? x.numero : ''
  const parDefaut = x => x.genre === 'titre' ? (x.numero ? 'nom' : 'titre') : x.genre === 'paragraphe' ? (enPages() ? 'page' : 'sens') : 'nom'
  /** La même cible dans le livre du moment : le texte a pu changer pendant que la fenêtre était ouverte. */
  const retrouver = x => { const R = calcul(); return x.ref ? R.parRef.get(x.ref) : tous(R).filter(y => y.genre === x.genre && y.texte === x.texte).sort((a, b) => Math.abs(a.pos - x.pos) - Math.abs(b.pos - x.pos))[0] }
  const reperer = x => { if (x.ref) return x.ref; const ref = nouvelleRef(); sansSuivi(vue().state.tr.setNodeAttribute(x.pos, 'ref', ref).setMeta('addToHistory', false)); return ref }
  const renvoiA = (pos, cible) => { const n = vue().state.doc.nodeAt(pos); if (n?.type === N.renvoi && n.attrs.cible === cible) return pos; return calcul().renvois.filter(r => r.cible === cible).sort((a, b) => Math.abs(a.pos - pos) - Math.abs(b.pos - pos))[0]?.pos ?? null }

  /** Fenêtre « Renvoi », comme dans Word : ce qu'on vise, puis ce que le renvoi écrit. */
  function saisirRenvoi(pos) {
    const v = vue(), n = pos != null ? v.state.doc.nodeAt(pos) : null, R = calcul(), depart = n && R.parRef.get(n.attrs.cible)
    if (!n && !v.state.selection.$to.parent.inlineContent) return dire('Place d’abord le curseur dans une phrase.')
    const L = { figure: ['Figures', R.figures], tableau: ['Tableaux', R.tableaux], titre: ['Titres', R.titres], point: ['Points numérotés', R.points], paragraphe: ['Paragraphes', R.paragraphes.filter(x => x.pos !== R.renvois.find(r => r.pos === pos)?.dans)] }
    let genre = depart?.genre ?? Object.keys(L).find(k => L[k][1].length) ?? 'figure', choisi = depart ?? null, forme = depart ? n.attrs.forme : null, vus = []; const ici = pos ?? v.state.selection.to
    const q = h('input', { type: 'search', placeholder: 'Chercher un numéro ou des mots', 'aria-label': 'Chercher', oninput: () => lister(), onkeydown: e => { const s = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (s && vus.length) { e.preventDefault(); prendre(vus[Math.max(0, Math.min(vus.length - 1, vus.indexOf(choisi) + s))]) } else if (e.key === 'Enter') { e.preventDefault(); d.querySelector('.principal').click() } } })
    const genres = h('div', { classe: 'genres', role: 'group', 'aria-label': 'Ce que le renvoi vise' }, ...Object.entries(L).map(([k, [t, l]]) => h('button', { type: 'button', donnees: { k }, onclick: () => { genre = k; choisi = depart?.genre === k ? depart : null; lister(); q.focus() } }, t, h('small', {}, String(l.length)))))
    const liste = h('div', { classe: 'cibles', role: 'listbox', 'aria-label': 'Cibles' }), formes = h('select', { onchange: () => { forme = formes.value } })
    const prendre = x => { choisi = x; for (const b of liste.children) if (b.dataset.i) { const a = vus[b.dataset.i] === x; b.setAttribute('aria-selected', String(a)); if (a) b.scrollIntoView({ block: 'nearest' }) } majFormes() }
    const majFormes = () => {
      if (!choisi) return formes.replaceChildren(h('option', {}, 'Choisis d’abord une cible')); const non = formesDe(choisi); if (!forme || non[forme]) forme = parDefaut(choisi)
      formes.replaceChildren(...Object.entries(FORMES).map(([k, f]) => h('option', { value: k, disabled: !!non[k], selected: k === forme }, `${f.nom} : ${non[k] ? non[k].toLowerCase() : '« ' + texteRenvoi({ vers: choisi, forme: k, pos: ici, debut: false }, page) + ' »'}`)))
    }
    const lister = () => {
      for (const b of genres.children) b.setAttribute('aria-pressed', String(b.dataset.k === genre))
      const l = L[genre][1], m = plat(q.value).split(/\s+/).filter(Boolean), tout = m.length ? l.filter(x => { const t = plat(nomDe(x) + ' ' + x.texte); return m.every(y => t.includes(y)) }) : l; vus = tout.slice(0, 300)
      liste.replaceChildren(...[...vus.map((x, i) => h('button', { type: 'button', role: 'option', 'aria-selected': 'false', tabindex: '-1', donnees: { i }, classe: x.genre === 'titre' ? 'n' + x.niveau : '', onclick: () => { prendre(x); q.focus() }, ondblclick: () => { prendre(x); d.querySelector('.principal').click() } }, nomDe(x) && h('b', {}, nomDe(x)), h('span', {}, x.texte.slice(0, 160) || 'Sans titre'), h('small', {}, dirPage(x.pos)))), tout.length > 300 && h('p', {}, `${tout.length} passages : affine la recherche pour voir la suite.`), !tout.length && h('p', {}, m.length ? 'Rien ne correspond.' : genre === 'figure' || genre === 'tableau' ? 'Aucune légende numérotée. Ajoute-la avec le bouton « Légende ».' : 'Rien à viser ici.')].filter(Boolean))
      prendre(vus.includes(choisi) ? choisi : m.length || genre !== 'paragraphe' ? vus[0] ?? null : null)
    }
    const d = fenetre(n ? 'Modifier le renvoi' : 'Renvoi', [genres, q, liste, champ('Ce que le renvoi écrit', 'Le numéro, le titre et la page se mettent à jour seuls.', formes)], [n && ['Enlever le renvoi', () => { const p = renvoiA(pos, n.attrs.cible); if (p !== null) vue().dispatch(vue().state.tr.delete(p, p + 1)) }], [n ? 'Modifier' : 'Insérer', () => {
      if (!choisi) { dire('Choisis d’abord une cible dans la liste.', true); return false } const x = retrouver(choisi); if (!x) { dire('Ce passage n’est plus dans le livre.', true); return false }
      const cible = reperer(x), e = vue().state, r = N.renvoi.create({ cible, forme })
      if (n) { const p = renvoiA(pos, n.attrs.cible); if (p === null) { dire('Ce renvoi n’est plus dans le livre.', true); return false } vue().dispatch(e.tr.setNodeMarkup(p, null, r.attrs, e.doc.nodeAt(p).marks)); return }
      const $p = e.selection.$to; if (!$p.parent.inlineContent) { dire('Place d’abord le curseur dans une phrase.', true); return false }
      const colle = /[\p{L}\p{N},;:»)]$/u.test($p.parent.textBetween(Math.max(0, $p.parentOffset - 1), $p.parentOffset, '', ' ')), tr = e.tr.insert($p.pos, colle ? [schema.text(' '), r] : [r]); vue().dispatch(tr.setSelection(TextSelection.create(tr.doc, $p.pos + (colle ? 2 : 1))).scrollIntoView())
    }, true]].filter(Boolean)); lister(); q.focus()
  }

  // Une légende voisine déjà écrite devient numérotée ; son ancien numéro tapé à la main s'en va.
  const convertir = (tr, pos, genre) => { const n = tr.doc.nodeAt(pos), m = PREFIXE.exec(n.textContent.slice(0, 60)); tr.setNodeMarkup(pos, N.paragraph, { style: 'legende', align: n.attrs.align ?? '', genre, ref: n.attrs.ref ?? '' }); if (m && n.firstChild?.isText && n.firstChild.text.length >= m[0].length) tr.delete(pos + 1, pos + 1 + m[0].length); return pos }
  /** Donne une légende à l'image ou au tableau placé à cette position ; rend la position de la légende. */
  const legender = (tr, pos, genre) => {
    const $p = tr.doc.resolve(pos), i = $p.index(), P = $p.parent, objet = P.child(i), avant = i ? P.child(i - 1) : null, apres = i + 1 < P.childCount ? P.child(i + 1) : null, fin = pos + objet.nodeSize
    const l = [[avant, pos - (avant?.nodeSize ?? 0)], [apres, fin]]; if (genre === 'figure') l.reverse()
    for (const [n, p] of l) if (n?.attrs.genre === genre) return p; for (const [n, p] of l) if (n?.type === N.paragraph && n.attrs.style === 'legende' && !n.attrs.genre) return convertir(tr, p, genre)
    const ou = genre === 'figure' ? fin : pos; tr.insert(ou, N.paragraph.create({ style: 'legende', genre })); return ou
  }
  const entrer = (tr, pos) => { const n = tr.doc.nodeAt(pos); tr.setSelection(TextSelection.create(tr.doc, pos + 1 + n.content.size)).scrollIntoView(); sansSuivi(tr); vue().focus() }
  function poserLegende(genre) {
    const e = vue().state, s = e.selection, tr = e.tr, type = genre === 'figure' ? N.image : N.table
    if (s instanceof NodeSelection && s.node.type === type) return entrer(tr, legender(tr, s.from, genre))
    for (let d = s.$from.depth; d > 0; d--) if (s.$from.node(d).type === type) return entrer(tr, legender(tr, s.$from.before(d), genre))
    const $f = s.$from, p = $f.parent; if (!$f.depth) return entrer(tr.insert(s.to, N.paragraph.create({ style: 'legende', genre })), s.to)
    if (p.type === N.paragraph && (p.attrs.style === 'legende' || !p.content.size)) return entrer(tr, convertir(tr, $f.before(), genre))
    const pos = $f.after(1); entrer(tr.insert(pos, N.paragraph.create({ style: 'legende', genre })), pos)
  }
  function numeroter(l) { const tr = vue().state.tr; for (const x of [...l].sort((a, b) => b.pos - a.pos)) legender(tr, x.pos, x.genre); sansSuivi(tr); dire(l.length > 1 ? `${nombre(l.length, 'légende')} ajoutées. Il reste à écrire leurs titres.` : 'Légende ajoutée. Il reste à écrire son titre.') }
  function poserListe(genre) {
    const e = vue().state, deja = calcul().listes.find(x => x.genre === genre); if (deja) { aller(deja.pos); return dire('Cette liste est déjà dans le livre.') }
    const $f = e.selection.$from, vide = $f.depth === 1 && $f.parent.type === N.paragraph && !$f.parent.content.size, de = vide ? $f.before(1) : $f.depth ? $f.after(1) : e.selection.to, a = vide ? $f.after(1) : de
    const tr = e.tr.replaceWith(de, a, [N.liste_auto.create({ genre }), ...(a >= e.doc.content.size ? [N.paragraph.create()] : [])]); sansSuivi(tr.setSelection(NodeSelection.create(tr.doc, de)).scrollIntoView()); vue().focus()
  }
  const casseSuivante = () => { const l = calcul().casses, p = vue().state.selection.from; return l.find(x => x.pos > p) ?? l[0] }

  /** Onglet « Références » du volet de gauche. */
  function volet() {
    const R = calcul(), o = options(), visees = new Map(); for (const r of R.renvois) if (r.vers) visees.set(r.vers, (visees.get(r.vers) ?? 0) + 1)
    const rang = (x, avant, texte, plus) => h('div', { classe: 'ref-ligne' }, h('button', { classe: 'aller', onclick: () => aller(x.pos) }, avant && h('b', {}, avant), ' ', texte), plus)
    const bloc = (titre, n, ...c) => h('section', { classe: 'ref-bloc' }, h('h3', {}, titre, n != null && h('small', {}, String(n))), ...c), rien = t => h('p', { classe: 'ref-rien' }, t)
    const objets = l => l.map(x => rang(x, `${GENRES[x.genre].nom} ${x.numero}`, x.texte || h('em', {}, 'titre à écrire'), h('small', { title: visees.get(x) ? `Citée par ${nombre(visees.get(x), 'renvoi')}` : 'Aucun renvoi ne la cite dans le texte' }, dirPage(x.pos), visees.get(x) ? '' : h('i', { classe: 'non-citee' }, ' non cité' + (x.genre === 'figure' ? 'e' : '')))))
    const bouton = (t, f, aide) => h('button', { classe: 'petit', donnees: { aide: aide ?? '' }, 'aria-label': t, onclick: f }, t)
    return [
      R.casses.length > 0 && bloc('Renvois à corriger', R.casses.length, ...R.casses.map(x => rang(x, '', extrait(x), bouton('Corriger', () => saisirRenvoi(x.pos), 'La cible a été supprimée. Choisis-en une autre, ou enlève le renvoi.')))),
      R.orphelins.length > 0 && bloc('Sans légende numérotée', R.orphelins.length, ...R.orphelins.map(x => rang(x, x.genre === 'figure' ? 'Image' : 'Tableau', x.alt.slice(0, 60), bouton('Numéroter', () => numeroter([x])))), R.orphelins.length > 1 && bouton(`Numéroter les ${R.orphelins.length}`, () => numeroter(R.orphelins))),
      bloc('Figures', R.figures.length, ...(R.figures.length ? objets(R.figures) : [rien('Aucune figure numérotée.')])),
      bloc('Tableaux', R.tableaux.length, ...(R.tableaux.length ? objets(R.tableaux) : [rien('Aucun tableau numéroté.')])),
      bloc('Renvois', R.renvois.length - R.casses.length, ...R.renvois.filter(x => x.vers).map(x => rang(x, texteRenvoi(x, page), extrait(x), bouton('Modifier', () => saisirRenvoi(x.pos)))), !R.renvois.length && rien('Aucun renvoi. Écris « @r » puis une espace dans une phrase, ou utilise le bouton « Renvoi ».')),
      bloc('Listes à insérer', null, h('div', { classe: 'ref-boutons' }, ...Object.entries(LISTES).map(([k, t]) => bouton(t, () => poserListe(k), 'Se place après le paragraphe du curseur et se met à jour seule.')))),
      bloc('Numéros', null, ...[['continue', 'À la suite dans tout le livre (figure 12)'], ['chapitre', 'Par chapitre (figure 3.2)']].map(([k, t]) => h('label', {}, h('input', { type: 'radio', name: 'numerotation', checked: o.numerotation === k, onchange: () => regler({ numerotation: k }) }), ' ' + t)), h('label', {}, h('input', { type: 'checkbox', checked: !!o.titresNumerotes, onchange: e => regler({ titresNumerotes: e.target.checked }) }), ' Numéroter les titres (1, 1.1, 1.1.1)')),
    ].filter(Boolean)
  }
  /** Les mots autour d'un renvoi. */
  const extrait = x => { const n = vue().state.doc.nodeAt(x.dans), k = x.pos - x.dans - 1, lire = (a, b) => n.textBetween(Math.max(0, a), Math.min(n.content.size, b), '', ' ').replace(/\s+/g, ' '); return `… ${lire(k - 28, k).trimStart()}[…]${lire(k + 1, k + 24).trimEnd()} …` }
  /** Au survol d'un renvoi : la cible, sa page, et de quoi y aller. */
  function carte(pos, fermer) {
    const x = calcul().renvois.find(r => r.pos === pos); if (!x) return null; const v = x.vers, faire = f => () => { fermer(); f() }
    return h('div', { classe: 'carte-renvoi' }, v ? [h('p', {}, nomDe(v) && h('b', {}, nomDe(v) + ' '), v.texte.slice(0, 180) || 'Sans titre'), h('small', {}, [dirPage(v.pos), v.pos <= x.pos ? 'plus haut' : 'plus bas'].filter(Boolean).join(', '))] : h('p', {}, 'La cible de ce renvoi n’est plus dans le livre.'),
      h('div', { classe: 'boutons' }, v && h('button', { onclick: faire(() => aller(v.pos, true)) }, 'Y aller'), h('button', { onclick: faire(() => saisirRenvoi(pos)) }, v ? 'Modifier…' : 'Choisir une autre cible…')))
  }
  return { calcul, saisirRenvoi, poserLegende, numeroter, poserListe, casseSuivante, volet, carte }
}
