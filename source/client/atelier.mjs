import { EditorState, TextSelection, NodeSelection, Plugin } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { Slice, Fragment } from 'prosemirror-model'
import { history, undo, redo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { baseKeymap, selectAll, toggleMark, wrapIn, lift, setBlockType, chainCommands, exitCode, newlineInCode, createParagraphNear, liftEmptyBlock, splitBlock, splitBlockKeepMarks } from 'prosemirror-commands'
import { wrapInList, splitListItemKeepMarks, liftListItem } from 'prosemirror-schema-list'; import { monter, descendre } from './listes.mjs'
import { inputRules, wrappingInputRule, textblockTypeInputRule, InputRule } from 'prosemirror-inputrules'
import { dropCursor } from 'prosemirror-dropcursor'; import { gapCursor } from 'prosemirror-gapcursor'
import { tableEditing, columnResizing, goToNextCell, isInTable, addRowBefore, addRowAfter, addColumnBefore, addColumnAfter, mergeCells, splitCell, deleteRow, deleteColumn, deleteTable, toggleHeaderRow } from 'prosemirror-tables'
import { schema, STYLES, styleDe, plan, blocs, mots, motsDe, lienSur, RENVOI } from '../commun/schema.mjs'
import { differences, revisions, idRevision, dateDe } from '../commun/edition.mjs'; import { TAILLES, CHOIX, NUMEROS, PUCES, direTaille, lireTaille, tailleDuStyle, tailleDuPoint, variables, exemple, puceLibre } from '../commun/formats.mjs'
import { suggestChanges, suggestChangesKey, withSuggestChanges, enableSuggestChanges, disableSuggestChanges, isSuggestChangesEnabled } from '../commun/suivi/index.js'
import { Synchro, appel, greffon, base } from './synchro.mjs'
import { nettoyerHtml, avisCollage } from './collage.mjs'
import { Pagination, greffonPages, nombrePages, pageDe, FORMAT } from './pages.mjs'; import { barreDeMenus, lignes } from './menus.mjs'; import { pieces, ruban } from './ruban.mjs'; import { NIVEAUX as VEILLES, TYPES_S, CLOTURES } from '../commun/veille.mjs'; import { bullesAide } from './bulles.mjs'
import { VOLETS, largeurVolet, poignee } from './volets.mjs'; import { MODELES, MODELE, modeleConnu } from '../commun/modeles.mjs'; import { recherche, cleR, etatRecherche, remplacer } from './chercher.mjs'; import { sautDePage, oterSaut, effacerForme, aligner, alignement, ecrireDessous } from './commandes.mjs'
import { poserTaille, changerTaille, tailleIci, libererTaille, poserModele, memeGenreDessous, commencerA, suiteDe, aspectIci, listesIci } from './formes.mjs'; import { unites, dansPassage, uniteIci, uniteVoisine, trancherGroupe } from './revisions.mjs'
import { sections, deplacer, voisine, changerNiveau } from './sommaire.mjs'; import { greffonReferences, vueListe, pressePapiers, sansDoublon, couper, outils, cleN } from './references.mjs'; import { GENRES, LISTES, cibles } from '../commun/renvois.mjs'
import { annotations, appelC, appelDans, poserFil, activer, ouEst, cleA } from './annotations.mjs'

// --- petits outils -----------------------------------------------------------------------------------------------
// Espaces insécables du français : « : » ou « ? » ne passent jamais seuls à la ligne.
// Dans une carte ou une liste, un renvoi du texte se lit « [renvoi] ».
const francais = t => t.replaceAll(RENVOI, '[renvoi]').replace(/ ([:;?!»%€])/g, '\u00a0$1').replace(/« /g, '«\u00a0')
function h(nom, props = {}, ...enfants) {
  const e = document.createElement(nom)
  for (const [k, v] of Object.entries(props ?? {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'classe') e.className = v; else if (k === 'donnees') Object.assign(e.dataset, v); else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v) }
  e.append(...enfants.flat(9).filter(x => x != null && x !== false).map(x => typeof x === 'string' ? francais(x) : x)); return e
}
const $ = s => document.querySelector(s)
const heure = t => { const d = new Date(t), m = (Date.now() - t) / 6e4; return m < 1 ? 'à l’instant' : m < 60 ? `il y a ${Math.floor(m)} min` : d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('fr-BE', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' }) }
const pluriel = (n, s, p = s + 's') => `${n.toLocaleString('fr-BE')} ${n > 1 ? p : s}`
const court = (t, n = 90) => t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t
const lienWeb = (u, ...c) => /^https?:\/\//i.test(u ?? '') ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, ...c) : h('span', {}, ...c)
// Deux textes trop éloignés : le barré mot à mot devient illisible, on montre la nouvelle version seule.
function ecart(avant, apres) { const d = differences(avant, apres), garde = avant.length - d.reduce((s, x) => s + x.a - x.de, 0); if (d.length > 5 || garde < .6 * avant.length) return [apres]; const l = []; let p = 0; for (const x of d) { l.push(avant.slice(p, x.de)); if (x.a > x.de) l.push(h('del', {}, avant.slice(x.de, x.a))); if (x.texte) l.push(h('ins', {}, x.texte)); p = x.a } l.push(avant.slice(p)); return l }
/** Passage récrit en entier : l'ancien texte barré, puis le nouveau. */
function ecartVu(avant, apres) { const l = ecart(avant, apres); return l.length === 1 && avant.trim() && l[0] === apres && avant !== apres ? [h('del', {}, avant), ' ', apres && h('ins', {}, apres)] : l }
let D, vue, synchro, fils = new Map(), reglages = {}, etatIa = {}, onglet = 'fils', actif = null, vueTexte = 'marques', brouillons = new Map(), composition = null, positionPrete = false
const icone = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true'); for (const x of d.split('|')) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', x); s.append(p) } return s }
const I = { idee: 'M7.5 14.5h5M8 17h4|M10 3a5 5 0 0 0-2.8 9.1c.5.4.8.9.8 1.4v1h4v-1c0-.5.3-1 .8-1.4A5 5 0 0 0 10 3', coller: 'M7 4H4.5v13h11V4H13|M7 2.8h6v2.8H7z|M7.5 9.5h5M7.5 13h5', largeurs: 'M3 3v14M17 3v14|M6 10h8M8 7.8L5.8 10 8 12.2M12 7.8l2.2 2.2L12 12.2', gauche: 'M3 4h14M3 8h9M3 12h14M3 16h9', centre: 'M3 4h14M5.5 8h9M3 12h14M5.5 16h9', droite: 'M3 4h14M8 8h9M3 12h14M8 16h9', justifie: 'M3 4h14M3 8h14M3 12h14M3 16h14', loupe: 'M8.7 3.5a5.2 5.2 0 1 0 0 10.4a5.2 5.2 0 0 0 0-10.4|M12.6 12.6L17 17', pages: 'M4 3h9v11H4z|M7 17h9V6', effacer: 'M4 4h10M9 4L7.5 12M5 16h4|M12.5 12.5l4 4M16.5 12.5l-4 4', liste: 'M7 5h10M7 10h10M7 15h10|M3 5h.01M3 10h.01M3 15h.01', numeros: 'M8 5h9M8 10h9M8 15h9|M3 3.5l1-.5v4M2.8 12.2c1.6-1.4 2.4-.2 1.4.8L2.8 14.5h2', monter: 'M3 4h14M10 8h7M10 12h7M3 16h14|M6.5 7.5L3.5 10l3 2.5', descendre: 'M3 4h14M10 8h7M10 12h7M3 16h14|M3.5 7.5l3 2.5-3 2.5', citation: 'M4 5v10M8 6h9M8 10h9M8 14h6', lien: 'M8.5 11.5l3-3M9 6l1.5-1.5a3.2 3.2 0 0 1 4.5 4.5L13.5 10.5M11 14l-1.5 1.5a3.2 3.2 0 0 1-4.5-4.5L6.5 9.5', note: 'M4 3h12v9l-4 5H4z|M12 17v-5h4|M7 7h6M7 10h3', image: 'M3 4h14v12H3z|M3 13l4-4 4 4 2.5-2.5L17 14|M13 7.5h.01', tableau: 'M3 4h14v12H3zM3 8h14M3 12h14M8 4v12M13 4v12', annuler: 'M4 8h8a4 4 0 0 1 0 8H8|M7 5L4 8l3 3', refaire: 'M16 8H8a4 4 0 0 0 0 8h4|M13 5l3 3-3 3', commentaire: 'M3 4h14v9H9l-4 4v-4H3z', plan: 'M3 4h14v12H3zM8 4v12', volet: 'M3 4h14v12H3zM12 4v12',
  accepter: 'M4 10.5l4 4 8-9', refuser: 'M5 5l10 10M15 5L5 15', precedent: 'M12.5 4.5L7 10l5.5 5.5', suivant: 'M7.5 4.5L13 10l-5.5 5.5', saut: 'M5 2v5h10V2M5 18v-5h10v5|M2 10h2M6 10h2M10 10h2M14 10h2', filet: 'M3 10h14|M6 5h8M6 15h8', signe: 'M4 16h4v-1.5a5.5 5.5 0 1 1 4 0V16h4', pinceau: 'M4 3h10v4H4zM14 5h3v4h-7v3|M8.8 12h2.4v5H8.8z',
  legende: 'M3 3h14v9H3z|M3 15.5h4M9 15.5h8', renvoi: 'M4 4h7v5H4z|M7.5 9v4.5h8|M13 11l2.8 2.5L13 16', numeroter: 'M3 3h9v5H3z|M3 12h9v5H3z|M15.5 3v5M14.3 4l1.2-1M14.3 12.8c.6-1 2.4-.8 2.2.5-.1.9-2.2 2-2.2 3.7h2.6', alerte: 'M10 3l7.5 13.5h-15z|M10 8v4M10 14v.3',
  corriger: 'M3 13L6.5 4 10 13M4.2 10h4.6|M10.5 14.5l2.5 2.5 4.5-6', style: 'M13 3.5l3.5 3.5L7 16.5H3.5V13z', verifier: 'M10 2.5l6 2.2v4.6c0 4-2.6 6.6-6 8.2-3.4-1.6-6-4.2-6-8.2V4.7z|M7.3 9.8l2 2 3.6-4', factualiser: 'M4 17V9M10 17V3M16 17v-6|M2.5 17h15', raccourcir: 'M3 5h14M3 10h7M3 15h4|M17 12.5h-5M14 10l-2.5 2.5L14 15', developper: 'M3 5h4M3 10h7M3 15h14|M11.5 6h5M14 3.5L16.5 6 14 8.5', simplifier: 'M4 5h12M4 10h8M4 15h4', message: 'M3 4h14v9H9l-4 4v-4H3z|M6.5 7.5h7M6.5 10h4', consignes: 'M5 3h8l3 3v11H5z|M8 8h5M8 11h5M8 14h3', detecteur: 'M10 3a7 7 0 1 0 0 14a7 7 0 0 0 0-14|M10 6.5v4M10 13.5h.01',
  versions: 'M10 3a7 7 0 1 1-6.6 4.7|M3 3.5v4.3h4.3|M10 6.5V10l2.5 1.7', continu: 'M4 2v16M16 2v16|M7 5h6M7 8h6M7 11h6M7 14h6', chapitre: 'M4 3h12v14H4z|M7 9h6M7 12h6', concentration: 'M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4', lire: 'M10 5c-2-1.5-4.5-2-7-2v12c2.5 0 5 .5 7 2 2-1.5 4.5-2 7-2V3c-2.5 0-5 .5-7 2zM10 5v12', tailles: 'M2.5 15L6 6l3.5 9M3.8 12h4.4|M11 15l3-6.5L17 15M12 13h4',
  dessus: 'M3 11h14v6H3z|M10 3v5M7.5 5.5h5', dessous: 'M3 3h14v6H3z|M10 12v5M7.5 14.5h5', avant: 'M11 3h6v14h-6z|M5.5 7.5v5M3 10h5', apres: 'M3 3h6v14H3z|M14.5 7.5v5M12 10h5', otligne: 'M3 6.5h14v7H3z|M8 8.5l4 3M12 8.5l-4 3', otcolonne: 'M6.5 3h7v14h-7z|M8.5 8l3 4M11.5 8l-3 4', ottableau: 'M3 4h14v12H3zM3 8h14|M8 10.5l4 3.5M12 10.5L8 14', fusion: 'M3 5h14v10H3z|M5.5 10H9M14.5 10H11|M7.5 8.5L9 10l-1.5 1.5M12.5 8.5L11 10l1.5 1.5', separer: 'M3 5h14v10H3zM10 5v10', entete: 'M3 4h14v12H3zM3 8h14|M3 6h14' }

// --- position : la page ne bouge pas quand Claude écrit, et le livre s'ouvre où on l'a laissé ------------------------
const zone = () => $('#zone')
function repereHaut() { // la première ligne visible et son écart avec le haut de la zone
  const z = zone().getBoundingClientRect(), g = vue.dom.getBoundingClientRect(), x = g.left + Math.min(g.width / 2, 260)
  for (let y = z.top + 8; y < z.bottom; y += 36) { let p; try { p = vue.posAtCoords({ left: x, top: y }) } catch {} if (!p) continue; const h = hautDe(p.pos); if (h !== null && h > z.top - 40) return { pos: p.pos, ecart: h - z.top } }
  return null
}
const hautDe = pos => { try { return vue.coordsAtPos(Math.max(0, Math.min(pos, vue.state.doc.content.size)), 1).top } catch { return null } }
function sansBouger(faire) {
  // On tient fixe la ligne du curseur si elle est à l'écran, sinon la première ligne visible.
  const z = zone(), cadre = z.getBoundingClientRect(), yT = hautDe(vue.state.selection.head), curseur = vue.hasFocus() && yT !== null && yT > cadre.top && yT < cadre.bottom
  const r = curseur ? null : repereHaut(), idT = r && ancreTemp(r.pos), y0 = curseur ? yT : r ? cadre.top + r.ecart : null
  faire(); if (z.clientWidth !== largeurZone) ajuster(true); else if (pagesAFaire) paginer(true)
  let y1 = null; if (curseur) y1 = hautDe(vue.state.selection.head); else if (idT) { const x = ouEst(vue.state, idT); if (x) { y1 = hautDe(x.de); oterTemp(idT) } }
  if (y0 != null && y1 != null && Math.abs(y1 - y0) > .5) z.scrollTop += y1 - y0
}
let nTemp = 0
const ancreTemp = (de, a = de, visible = false) => { const id = 'temp-' + ++nTemp; vue.dispatch(vue.state.tr.setMeta(cleA, { poser: [{ f: { id, type: 'temp', etat: 'temp', visible }, de, a }] }).setMeta('addToHistory', false)); return id }
const oterTemp = id => vue.dispatch(vue.state.tr.setMeta(cleA, { oter: [id] }).setMeta('addToHistory', false))
let mPos; const noterPosition = () => { if (!positionPrete) return; clearTimeout(mPos); mPos = setTimeout(() => synchro.aJour(version => { const r = repereHaut(), s = vue.state.selection; if (r) appel('position', { version, haut: r.pos, ecart: Math.round(r.ecart), ancre: s.anchor, tete: s.head }).catch(() => {}) }), 900) }
function retablirPosition(p) {
  if (p) {
    const max = vue.state.doc.content.size, pos = x => Math.max(0, Math.min(x ?? 0, max))
    try { vue.dispatch(vue.state.tr.setSelection(TextSelection.between(vue.state.doc.resolve(pos(p.ancre)), vue.state.doc.resolve(pos(p.tete)))).setMeta('addToHistory', false)) } catch {}
    const caler = () => { const y = hautDe(pos(p.haut)); if (y !== null) zone().scrollTop += y - zone().getBoundingClientRect().top - (p.ecart ?? 0) }
    caler(); for (const i of vue.dom.querySelectorAll('img')) if (!i.complete) i.addEventListener('load', () => { if (!bouge) { paginer(true); caler() } }, { once: true })
  }
  let bouge = false; zone().addEventListener('wheel', () => { bouge = true }, { once: true, passive: true })
  vue.focus(); positionPrete = true
}
// --- pages de livre et taille du texte : un choix d'affichage, propre à cet écran -----------------------------------------
let mise = null, mTable = 0, largeurZone = 0, pagesAFaire = false, mPages = 0
const prefs = { pages: true, zoom: 'ajuste' }; try { const p = JSON.parse(localStorage.getItem('atelier-affichage') ?? '{}'); if (typeof p.pages === 'boolean') prefs.pages = p.pages; if (ZOOMS().includes(p.zoom)) prefs.zoom = p.zoom; for (const k of ['g', 'd']) { if (p['l' + k] > 0) prefs['l' + k] = p['l' + k]; if (p['sans_' + k]) prefs['sans_' + k] = true } } catch {}
function ZOOMS() { return ['ajuste', 75, 90, 100, 110, 125, 150] }
const petit = matchMedia('(max-width:900px)'), enPages = () => prefs.pages && !petit.matches // sur téléphone, une page entière serait illisible
/** Taille du texte et format de page, puis coupures. « Ajusté » réduit la page quand la fenêtre est trop étroite. */
function ajuster(tenu) {
  const p = $('#page'), z = zone(), faire = () => {
    let c = (petit.matches ? 17 : 18) * (prefs.zoom === 'ajuste' ? 1 : prefs.zoom / 100); if (enPages() && prefs.zoom === 'ajuste') c = Math.max(10, Math.min(c, (z.clientWidth - 28) / FORMAT.largeur))
    p.style.setProperty('--c', c.toFixed(2) + 'px'); p.classList.toggle('en-pages', enPages()); largeurZone = z.clientWidth; paginer(true)
  }
  if (tenu) return faire(); const r = repereHaut(); faire(); if (r) { const y = hautDe(r.pos); if (y !== null) z.scrollTop += y - z.getBoundingClientRect().top - r.ecart }
}
const planifierPages = (delai = 0) => { if (!mise || (pagesAFaire && !delai)) return; pagesAFaire = true; clearTimeout(mPages); cancelAnimationFrame(planifierPages.f); if (delai || mise.duree > 14) mPages = setTimeout(paginer, delai || 180); else planifierPages.f = requestAnimationFrame(() => paginer()) }
/** Refait les coupures. Pendant une frappe, le haut de l'écran ne bouge pas et le curseur reste visible. */
function paginer(tenu) {
  if (!mise) return; if (vue.composing) { pagesAFaire = false; return planifierPages(120) } // un accent en deux touches est en cours
  clearTimeout(mPages); cancelAnimationFrame(planifierPages.f); pagesAFaire = false
  const z = zone(), r = tenu === true ? null : repereHaut(); if (!mise.faire()) return; if (refs.dependDesPages()) for (let k = 0; k < 3 && mise.faire(); k++); // un numéro de page plus long peut déplacer une ligne
  if (r) { const y = hautDe(r.pos), haut = z.getBoundingClientRect(); if (y !== null && Math.abs(y - haut.top - r.ecart) > .5) z.scrollTop += y - haut.top - r.ecart
    if (vue.hasFocus()) { const c = hautDe(vue.state.selection.head); if (c !== null && c > haut.bottom - 50 && c < haut.bottom + 400) z.scrollTop += c - haut.bottom + 110 } }
  majCompte(); clearTimeout(mTable); mTable = setTimeout(dessinerGauche, 250) // les numéros de page de la table des matières suivent
}
const garderPrefs = () => { try { localStorage.setItem('atelier-affichage', JSON.stringify(prefs)) } catch {} }
function afficher(p) { Object.assign(prefs, p); garderPrefs(); ajuster(); majOutils(); majCompte(); dessinerGauche() }

/** Amène un passage à l'écran. Près : défilement animé ; loin, ou en pleine recherche : tout de suite. */
function allerA(de, a = de, choisir = true, vite = false) {
  const n = vue.state.doc.content.size; de = Math.max(0, Math.min(de, n)); a = Math.max(de, Math.min(a, n))
  if (choisir) vue.dispatch(vue.state.tr.setSelection(TextSelection.between(vue.state.doc.resolve(de), vue.state.doc.resolve(choisir === 'debut' ? de : a))).setMeta('addToHistory', false))
  const y = hautDe(de), z = zone().getBoundingClientRect(); if (y === null || (vite && y > z.top + 90 && y < z.bottom - 60)) return
  const d = y - z.top - Math.min(160, z.height / 4); zone().scrollBy({ top: d, behavior: vite || Math.abs(d) > 1.5 * z.height || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}

// --- demandes à Claude ---------------------------------------------------------------------------------------------
/** Rend le fil créé, ou rien en cas d'échec. « reussi » n'est appelé qu'une fois la demande enregistrée. « corps » peut être une fonction, lue au moment du départ. */
async function creer(corps, de, a, reussi) {
  const id = ancreTemp(de, a); await new Promise(ok => synchro.aJour(ok)); const x = ouEst(vue.state, id), c = typeof corps === 'function' ? corps() : corps; oterTemp(id); if (!c || !x) return
  try { const f = await appel('fils', { cle: crypto.randomUUID(), ...c, version: synchro.version, ancre: { de: x.de, a: x.a } }); reussi?.(); recevoirFil({ fil: f, version: synchro.version }, true); choisirOnglet('fils'); choisir(f.id, false); return f } catch (e) { dire(e.message, true) }
}
async function operer(id, op, plus = {}) { try { const f = await appel('fil/' + id, { op, ...plus }); if (f?.id) recevoirFil({ fil: f }, true); return true } catch (e) { dire(e.message, true); return false } }
const reprendre = async (f, p, option) => { if (await operer(f.id, 'reprendre', { proposition: p.id, option })) { cacherSurvol(); dire('Repris dans le texte.', false, () => operer(f.id, 'retablir', { proposition: p.id }), 'Annuler') } }
// Le message reste dans le texte tant que le serveur ne l'a pas reçu : une coupure ne peut pas l'effacer.
// Un repère le suit. Après un échec, il garde la clé de l'envoi : le même message renvoyé ne crée pas de doublon.
const envois = new Map()
/** Rend false quand ce message attend déjà son départ : Entrée fait alors un paragraphe, comme d'habitude. */
function envoyerAppel(v, x) {
  const autour = [...envois].find(([id]) => { const y = ouEst(vue.state, id); return y && y.de <= x.a && y.a >= x.de }); if (autour?.[1].parti) return false
  if (autour) { envois.delete(autour[0]); oterTemp(autour[0]) }
  partir(v, x, autour?.[1]).catch(e => dire(e.message, true)); return true
}
async function partir(v, x, avant) {
  const { doc } = v.state, $d = doc.resolve(x.de); let de = x.de
  if (!x.vide && de > $d.start() && /\s/.test(doc.textBetween(de - 1, de))) de--
  const id = ancreTemp(de, x.a), e = { parti: true, texte: '', cle: '' }; envois.set(id, e); setTimeout(() => { if (e.parti) dire('Ton message reste dans le texte et partira au retour du réseau.') }, synchro.lie ? 2500 : 0)
  // Le message est relu dans le texte : une correction faite pendant l'attente part avec lui.
  const lire = () => { const y = ouEst(vue.state, id); if (!y || y.a <= y.de) return null; const $ = vue.state.doc.resolve(y.de), z = $.parent.isTextblock ? appelDans($.parent, $.before(), y.a) : null; return z?.message && z.de >= y.de ? { de: y.de, a: z.a, message: z.message } : null }
  let f; try {
    f = await creer(() => { const z = lire(); if (!z) return null; e.texte = z.message; e.cle = avant?.texte === z.message ? avant.cle : crypto.randomUUID(); return { type: 'message', texte: z.message, cle: e.cle } }, de, de, () => {
      const z = lire(); if (z?.message === e.texte) vue.dispatch(vue.state.tr.delete(z.de, z.a).setMeta(suggestChangesKey, { skip: true })); else if (z) dire('Le message est parti avant ta correction. La version corrigée reste dans le texte.')
    })
  } finally { e.parti = false; if (f || !lire()) { envois.delete(id); oterTemp(id) } }
}
const selection = () => { const { from, to, empty } = vue.state.selection; return empty ? null : { de: from, a: to } }
function agir(action) {
  const s = selection(); if (!s) return dire('Sélectionne d’abord un passage.')
  taireBulle()
  if (action === 'commenter') { dernierEnvoi.delete('nouveau'); composition = { ...s, id: ancreTemp(s.de, s.a, true), citation: vue.state.doc.textBetween(s.de, s.a, ' ') }; choisirOnglet('fils'); return setTimeout(() => $('.composer textarea')?.focus(), 30) }
  const modele = choisisM.get('bulle'); choisisM.delete('bulle'); creer({ type: 'demande', action, ...(modele && { modele }) }, s.de, s.a)
}

// --- réception ---------------------------------------------------------------------------------------------------
function recevoirFil({ fil }, direct) {
  const avant = fils.get(fil.id); if (avant && avant.maj > fil.maj) return
  fils.set(fil.id, fil); if (!direct) synchro.maj = Math.max(synchro.maj, fil.maj)
  if (direct && fil.ancre && ouEst(vue.state, fil.id)) { const x = ouEst(vue.state, fil.id); vue.dispatch(vue.state.tr.setMeta(cleA, { poser: [{ f: fil, de: x.de, a: x.a }] }).setMeta('addToHistory', false)) } else poserFil(vue, fil)
  if (!direct && avant?.etat === 'attente' && fil.fin === 'traité') { const m = fil.messages.at(-1); dire('Fait, échange clos : ' + court(m?.texte ?? '', 80), false, () => operer(fil.id, 'defaire', { direct: m.direct.id }), 'Remettre l’ancien texte') }
  if (!direct && !avant && fil.type === 'suggestion' && fil.etat === 'ouvert' && !(onglet === 'suggestions' && document.body.classList.contains('droite-ouverte'))) dire('Suggestion : ' + court(fil.explication, 90), false, () => { choisirOnglet('suggestions'); choisir(fil.id) })
  if (!direct && avant?.etat === 'attente' && fil.etat === 'repondu') { const m = fil.messages.at(-1); if (onglet !== 'fils') dire((m?.direct && !m.direct.defait ? 'Claude a changé le texte : ' : 'Claude a répondu : ') + court(m?.texte ?? '', 80), false, () => { choisirOnglet('fils'); choisir(fil.id) }) }
  dessinerDroite(); majPastilles()
}
let mDire; function dire(t, erreur, clic, bouton = 'Voir') { const e = $('#avis'), f = document.querySelector('dialog[open]:last-of-type'); if (f && !f.contains(e)) f.append(e) // sinon caché derrière la fenêtre
  e.replaceChildren(h('span', {}, t), clic ? h('button', { onclick: () => { clic(); e.hidden = true } }, bouton) : ''); e.className = erreur ? 'erreur' : ''; e.hidden = false; clearTimeout(mDire); mDire = setTimeout(() => { e.hidden = true }, erreur ? 9000 : 5000) }

// --- volet de droite -----------------------------------------------------------------------------------------------
const ouverts = f => !['resolu', 'ecarte'].includes(f.etat)
const parPosition = l => l.sort((a, b) => (ouEst(vue.state, a.id)?.de ?? 1e9) - (ouEst(vue.state, b.id)?.de ?? 1e9) || a.cree - b.cree)
const echange = f => !['alerte', 'suggestion'].includes(f.type)
const filsOuverts = () => parPosition([...fils.values()].filter(f => echange(f) && ouverts(f)))
const alertes = () => parPosition([...fils.values()].filter(f => f.type === 'alerte' && ouverts(f))), suggestions = () => parPosition([...fils.values()].filter(f => f.type === 'suggestion' && ouverts(f)))
let voirClos = false
const volet = (classe, oui) => {
  if (document.body.classList.contains(classe) === oui) return; sansBouger(() => document.body.classList.toggle(classe, oui)); poserLargeurs()
  if (innerWidth > 1100) { prefs[classe === 'droite-ouverte' ? 'sans_d' : 'sans_g'] = classe === 'droite-ouverte' ? !oui : oui; garderPrefs() } majOutils()
}
/** Largeur des volets : celle que l'auteur a choisie, tant que la fenêtre le permet. */
const largeurDe = cote => { const c = document.body.classList, autre = cote === 'g' ? 'd' : 'g', masque = autre === 'd' ? !c.contains('droite-ouverte') : c.contains('gauche-fermee') || innerWidth <= 1100; return largeurVolet(cote, prefs['l' + cote] ?? VOLETS[cote].origine, innerWidth, masque ? 0 : prefs['l' + autre] ?? VOLETS[autre].origine) }
const poserLargeurs = () => { for (const k of ['g', 'd']) document.documentElement.style.setProperty('--' + k, largeurDe(k) + 'px') }
const masquerVolet = cote => cote === 'g' ? volet('gauche-fermee', true) : volet('droite-ouverte', false), reglageVolet = nom => ({ nom, largeur: largeurDe, masquer: masquerVolet, finir: () => { garderPrefs(); ajuster() }, poser: (k, v) => { if (v === null) delete prefs['l' + k]; else { prefs['l' + k] = v; prefs['l' + k] = largeurDe(k) } poserLargeurs() } })
/** Un volet masqué laisse une languette au bord du texte. */
const languette = (cote, nom, f) => h('button', { classe: 'languette ' + cote, 'aria-label': 'Afficher ' + nom, donnees: { titre: 'Afficher ' + nom, aide: '' }, onclick: f }, icone(cote === 'g' ? I.suivant : I.precedent), h('i'))
function choisirOnglet(o) { onglet = o; volet('droite-ouverte', true); dessinerDroite(); majPastilles() }
function choisir(id, aller = true) { actif = id; activer(vue, id); const x = id && ouEst(vue.state, id); if (aller && x) allerA(x.de, x.a, false); dessinerDroite(); requestAnimationFrame(() => $(`.carte[data-fil="${id}"]`)?.scrollIntoView({ block: 'nearest' })) }
function dessinerDroite() {
  const c = $('#cartes'); if (!c || !vue) return
  if (c.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') { const t = document.activeElement; brouillons.set(t.dataset.cle, t.value); brouillons.focus = [t.dataset.cle, t.selectionStart, t.selectionEnd] } else brouillons.focus = null
  const y = c.scrollTop, l = []
  if (onglet === 'fils') {
    if (composition) l.push(carteComposer())
    const o = filsOuverts(); l.push(...o.map(carteFil)); if (!o.length && !composition) l.push(vide('Rien en attente.', 'Écris « @c » suivi de ta demande dans le texte, puis Entrée. Ou sélectionne un passage : les boutons apparaissent au-dessus.'))
    const clos = [...fils.values()].filter(f => echange(f) && !ouverts(f)).sort((a, b) => b.maj - a.maj)
    if (clos.length) { l.push(h('button', { classe: 'lien clos', onclick: () => { voirClos = !voirClos; dessinerDroite() } }, voirClos ? 'Masquer les échanges terminés' : `Voir ${pluriel(clos.length, 'échange terminé', 'échanges terminés')}`)); if (voirClos) l.push(...clos.slice(0, 60).map(carteFil)) }
  } else if (onglet === 'suggestions') l.push(reglageVeille(), ...volSuggestions())
  else if (onglet === 'alertes') {
    const o = alertes(); l.push(...o.map(f => carteAlerte(f))); if (!o.length) l.push(vide(reglages.detecteur ? 'Aucune erreur signalée.' : 'Le détecteur est arrêté.', reglages.detecteur ? 'Chaque paragraphe terminé est comparé aux analyses, puis au besoin à des sources en ligne. Pas d’alerte ne veut pas dire que tout est vrai.' : 'Rallume-le dans l’onglet Claude.'))
  } else {
    const tout = unites(vue.state.doc), qui = x => tout.filter(u => u.qui === x), deux = qui('claude').length > 0 && qui('auteur').length > 0; if (!deux) filtreRev = 'toutes'
    const o = filtreRev === 'toutes' ? tout : qui(filtreRev), pris = o.filter(u => choisies.has(u.cle)), vise = pris.length ? pris : o; for (const k of choisies) if (!tout.some(u => u.cle === k)) choisies.delete(k)
    if (o.length) l.push(h('div', { classe: 'tous' }, deux && h('div', { classe: 'filtres', role: 'group', 'aria-label': 'Modifications montrées' }, [['toutes', 'Toutes', tout.length], ['claude', 'Claude', qui('claude').length], ['auteur', 'Toi', qui('auteur').length]].map(([k, n, x]) => h('button', { 'aria-pressed': String(filtreRev === k), onclick: () => { filtreRev = k; choisies.clear(); dessinerDroite() } }, `${n} ${x}`))),
      h('button', { classe: 'principal', onclick: () => trancherUnites(vise, true) }, pris.length ? `Accepter les ${pris.length} cochées` : o.length > 1 ? `Accepter les ${o.length}` : 'Accepter'), h('button', { onclick: () => trancherUnites(vise, false) }, pris.length ? `Refuser les ${pris.length} cochées` : o.length > 1 ? `Refuser les ${o.length}` : 'Refuser'), pris.length > 0 && h('button', { classe: 'lien', onclick: () => { choisies.clear(); dessinerDroite() } }, 'Tout décocher')))
    const ici = uniteIci(tout, vue.state.selection)
    l.push(...o.slice(0, 400).map(u => carteRevision(u, u === ici))); if (!o.length) l.push(vide('Aucune modification à revoir.', 'Les modifications suivies de Claude, et les tiennes si tu actives leur suivi, s’affichent ici.'))
  }
  c.replaceChildren(...l); c.scrollTop = y
  if (brouillons.focus) { const [k, a, b] = brouillons.focus, t = c.querySelector(`textarea[data-cle="${k}"]`); if (t) { t.focus({ preventScroll: true }); t.setSelectionRange(a, b) } }
}
const vide = (t, d) => h('div', { classe: 'vide' }, h('strong', {}, t), h('p', {}, d))
// La carte peut être redessinée pendant un envoi : l'état de l'envoi vit donc hors d'elle.
const dernierEnvoi = new Map(), enEnvoi = new Set()
const nomModele = k => MODELES[k]?.nom ?? k, modeleDefaut = () => modeleConnu(reglages.modele) ? reglages.modele : MODELE, choisisM = new Map()
/** Petit choix du modèle, à côté d'un envoi. Sans choix, le modèle par défaut du livre. */
function choixModele(cle, depart) { const s = h('select', { classe: 'modele', 'aria-label': 'Modèle de Claude pour cette réponse', donnees: { titre: 'Modèle pour cette réponse', aide: 'Le modèle par défaut se règle dans l’onglet Claude.' }, onchange: () => { choisisM.set(cle, s.value); if (cle === 'bulle' && !$('#bulle').classList.contains('question')) vue.focus() } }, Object.keys(MODELES).map(k => h('option', { value: k }, nomModele(k)))); s.rafraichir = () => { s.value = choisisM.get(cle) ?? depart ?? modeleDefaut() }; s.rafraichir(); return s }
// Un message ou un commentaire s'applique tout de suite. Ce bouton, à enfoncer avant l'envoi, laisse les changements en attente.
const aRevoir = new Map(), revoirPour = (cle, depart = false) => aRevoir.get(cle) ?? !!depart
function boutonRevoir(cle, depart) {
  const b = h('button', { type: 'button', classe: 'revoir', donnees: { titre: 'Revoir avant d’appliquer les changements', aide: 'Enfoncé : les changements de Claude restent en attente, tu les acceptes ou les refuses. Sinon, ils entrent tout de suite dans le texte et tu peux remettre l’ancien texte.' }, onmousedown: e => e.preventDefault(), onclick: () => { aRevoir.set(cle, !revoirPour(cle, depart)); b.rafraichir() } }, h('i', { 'aria-hidden': 'true' }), 'Revoir avant d’appliquer les changements')
  b.rafraichir = () => b.setAttribute('aria-pressed', String(revoirPour(cle, depart))); b.rafraichir(); return b
}
const modelePour = (cle, depart) => choisisM.get(cle) ?? depart ?? modeleDefaut()
/** Même demande, autre modèle : une nouvelle carte, pour comparer. */
async function refaire(f, modele) { const x = ouEst(vue.state, f.id); if (!x) return dire('Le passage n’est plus dans le texte.', true); const texte = f.messages.findLast(m => m.de === 'auteur')?.texte; await creer(f.type === 'demande' ? { type: 'demande', action: f.action, modele } : { type: 'message', texte, modele, revoir: true }, x.de, x.a) }
function zoneTexte(cle, invite, envoyer, bouton, modele, revoir) {
  const t = h('textarea', { rows: 1, placeholder: invite, donnees: { cle }, oninput: () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; brouillons.set(cle, t.value); b.hidden = !t.value.trim() }, onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go() } if (e.key === 'Escape') vue.focus() } })
  t.value = brouillons.get(cle) ?? ''; t.disabled = enEnvoi.has(cle)
  const go = async () => {
    const v = t.value.trim(); if (!v || enEnvoi.has(cle)) return
    const e = dernierEnvoi.get(cle)?.texte === v ? dernierEnvoi.get(cle) : { texte: v, id: crypto.randomUUID() }; dernierEnvoi.set(cle, e); enEnvoi.add(cle); t.disabled = true; let ok = false
    try { ok = await envoyer(v, e.id) !== false } catch (x) { dire(x.message, true) } finally {
      enEnvoi.delete(cle); if (ok) { brouillons.delete(cle); dernierEnvoi.delete(cle) }
      for (const z of document.querySelectorAll('#cartes textarea')) if (z.dataset.cle === cle) { z.disabled = false; if (ok) z.value = ''; else z.focus() }
      dessinerDroite()
    }
  }
  const b = h('button', { classe: 'principal', onclick: go, hidden: !t.value.trim() }, bouton); requestAnimationFrame(() => { if (t.value) t.style.height = t.scrollHeight + 'px' }); return h('div', { classe: 'repondre' }, t, modele, b, revoir)
}
function carteComposer() {
  const fermer = () => { oterTemp(composition.id); brouillons.delete('nouveau'); aRevoir.delete('nouveau'); composition = null; dessinerDroite() }, revoir = boutonRevoir('nouveau'), perso = h('input', { type: 'checkbox', onchange: () => { composition.personnel = perso.checked; revoir.hidden = perso.checked } }); perso.checked = revoir.hidden = !!composition.personnel
  return h('article', { classe: 'carte composer actif' }, h('blockquote', {}, court(composition.citation, 160)), zoneTexte('nouveau', 'Ton commentaire. Claude fait le changement.', async (texte, cle) => { const k = composition, x = k && ouEst(vue.state, k.id); if (!x) return false; return !!await creer({ type: 'commentaire', texte, personnel: !!k.personnel, cle, ...(!k.personnel && { modele: modelePour('nouveau'), revoir: revoirPour('nouveau') }) }, x.de, x.a, () => { choisisM.delete('nouveau'); aRevoir.delete('nouveau'); brouillons.delete('nouveau'); oterTemp(k.id); if (composition === k) composition = null }) }, 'Commenter', choixModele('nouveau'), revoir), h('div', { classe: 'pied' }, h('label', {}, perso, ' Note pour moi, sans réponse de Claude'), h('button', { classe: 'lien', onclick: fermer }, 'Annuler')))
}
const NOMS = { message: 'Message', commentaire: 'Commentaire', corriger: 'Corriger', style: 'Améliorer le style', verifier: 'Vérifier', factualiser: 'Factualiser', raccourcir: 'Raccourcir', developper: 'Développer', simplifier: 'Simplifier' }
const CONTROLE = { retrouvee: ['ok', 'citation retrouvée'], absente: ['non', 'citation introuvable dans la page'], illisible: ['doute', 'page non lue par le programme, à ouvrir'] }
const carteSource = s => { const [k, t] = CONTROLE[s.controle] ?? CONTROLE.illisible; return h('div', { classe: 'source' }, lienWeb(s.url, s.titre || s.url), s.citation && h('q', {}, court(s.citation, 320)), h('span', { classe: 'controle ' + k }, s.interne && s.controle === 'retrouvee' ? 'analyses du site, citation retrouvée' : t)) }
const VERDICT = { exact: 'Exact', a_nuancer: 'À nuancer', faux: 'Faux', non_verifiable: 'Non vérifiable' }, FORCE = { solide: 'Appui solide', partiel: 'Appui partiel', contraire: 'Contredit le passage' }
function propositionVue(f, p) {
  const decide = p.etat !== 'proposee'
  return h('div', { classe: 'proposition ' + p.etat }, p.mode === 'ajouter' && h('p', { classe: 'force ' + p.force }, FORCE[p.force]), p.motif && h('p', { classe: 'motif' }, p.motif), p.source && carteSource(p.source),
    p.options.map((o, i) => (!decide || p.option === i) && h('div', { classe: 'option' }, h('p', { classe: 'texte' }, p.mode === 'remplacer' ? ecart(p.avant, o.texte) : o.texte), h('div', { classe: 'choix' }, !decide && h('button', { classe: 'principal', onclick: () => reprendre(f, p, i) }, p.mode === 'ajouter' ? 'Insérer avec la note' : 'Reprendre'), o.note && h('span', { classe: 'note' }, o.note)))),
    decide ? h('p', { classe: 'decision' }, p.etat === 'reprise' ? ['Reprise dans le texte ', h('button', { classe: 'lien', onclick: () => operer(f.id, 'retablir', { proposition: p.id }) }, 'Remettre l’ancien texte')] : 'Refusée') : h('button', { classe: 'lien', onclick: () => operer(f.id, 'refuser', { proposition: p.id }) }, 'Refuser'))
}
function autresModeles(f) { const s = h('select', { classe: 'refaire', 'aria-label': 'Refaire avec un autre modèle', donnees: { titre: 'Refaire avec un autre modèle', aide: 'La même demande, dans une nouvelle carte, pour comparer les réponses.' }, onchange: () => { const m = s.value; s.value = ''; if (m) refaire(f, m) } }, h('option', { value: '' }, 'Refaire avec…'), Object.keys(MODELES).map(k => h('option', { value: k }, nomModele(k)))); return s }
function carteFil(f) {
  const x = ouEst(vue.state, f.id), pos = f.ancre?.citation, nom = NOMS[f.action ?? f.type]
  const messages = f.messages.map(m => h('div', { classe: `message de-${m.de}${m.erreur ? ' erreur' : ''}` }, m.texte && h('p', {}, h('b', {}, m.de === 'auteur' ? 'Toi' : 'Claude'), m.modele && h('small', { classe: 'par' }, nomModele(m.modele) + (m.voulu ? `, à la place de ${nomModele(m.voulu)}` : '')), ' ', m.texte),
    m.verdicts?.map(v => h('div', { classe: 'verdict ' + v.verdict }, h('p', {}, h('b', {}, VERDICT[v.verdict]), ' « ', v.affirmation, ' »'), h('p', {}, v.explication), v.sources.map(carteSource))),
    m.faites?.length > 0 && h('details', { classe: 'faites', open: m.faites.length <= 4 }, h('summary', {}, `${pluriel(m.faites.filter(y => !y.rate).length, 'modification faite', 'modifications faites')} dans le texte`), m.faites.map(y => h('p', { classe: y.rate ? 'rate' : '' }, y.style ? [y.rate ? `Style « ${y.style} » non appliqué, impossible ici : ` : `Style « ${y.style} » : `, y.motif] : y.insertion ? pluriel(y.insertion, 'mot ajouté', 'mots ajoutés') : y.suppression ? [y.rate ? 'Non effacé, le passage a changé : ' : `${y.suppression > 1 ? `${y.suppression} passages effacés` : 'Effacé'} : `, h(y.rate ? 'span' : 'del', {}, court(y.avant, 320) || 'un passage vide')] : y.rate ? ['Non appliquée, le passage a changé : ', ...ecart(y.avant, y.apres)] : ecartVu(court(y.avant, 320), court(y.apres, 320)), y.motif && h('small', {}, ' ' + y.motif)))),
    m.revision && revisions(vue.state.doc).some(r => r.id === m.revision) && h('div', { classe: 'choix' }, h('button', { onclick: () => trancher(m.revision, true) }, 'Accepter'), h('button', { onclick: () => trancher(m.revision, false) }, 'Annuler ces modifications')),
    m.direct && h('div', { classe: 'choix' }, m.direct.defait ? h('p', { classe: 'decision' }, 'Ancien texte remis') : h('button', { onclick: () => operer(f.id, 'defaire', { direct: m.direct.id }) }, 'Remettre l’ancien texte')),
    m.propositions?.map(id => { const p = f.propositions?.find(y => y.id === id); return p && propositionVue(f, p) }), m.sources?.map(carteSource)))
  const attente = f.etat === 'attente' && h('div', { classe: 'travail' }, h('i'), etatIa.etat === 'connexion' ? 'En attente : Claude doit être reconnecté.' : etatIa.etat === 'limite' ? 'En attente : limite d’utilisation atteinte.' : (etatIa.actifs ?? []).some(a => a.titre === nom) ? 'Claude travaille…' : 'En file d’attente…', h('button', { classe: 'lien', onclick: () => operer(f.id, 'annuler') }, 'Arrêter'))
  return h('article', { classe: `carte${f.id === actif ? ' actif' : ''}${ouverts(f) ? '' : ' clos'}`, donnees: { fil: f.id }, onclick: e => { if (!e.target.closest('button,a,textarea,summary,input') && !String(getSelection())) choisir(f.id) } },
    h('header', {}, h('b', {}, nom), f.personnel && h('span', { classe: 'note' }, 'note personnelle'), h('time', {}, heure(f.cree)), ouverts(f) ? h('button', { classe: 'rond', title: 'Terminer', 'aria-label': 'Terminer', onclick: () => operer(f.id, 'resoudre') }, '✓') : h('button', { classe: 'lien', onclick: () => operer(f.id, 'rouvrir') }, 'Rouvrir')),
    pos && h('blockquote', {}, court(pos, 140)), !x && f.ancre?.perdu && h('p', { classe: 'note' }, 'Le passage n’est plus dans le texte.'), messages, attente,
    f.etat === 'erreur' && h('button', { onclick: () => operer(f.id, 'relancer', { modele: modelePour(f.id, f.modele) }) }, 'Relancer'), ouverts(f) && f.etat !== 'attente' && zoneTexte(f.id, f.personnel ? 'Compléter la note' : 'Répondre à Claude', async (texte, cle) => { const ok = await operer(f.id, 'repondre', { texte, cle, ...(!f.personnel && { modele: modelePour(f.id, f.modele), ...(f.type !== 'demande' && { revoir: revoirPour(f.id, f.revoir) }) }) }); if (ok) { choisisM.delete(f.id); aRevoir.delete(f.id) } return ok }, 'Envoyer', !f.personnel && choixModele(f.id, f.modele), !f.personnel && f.type !== 'demande' && boutonRevoir(f.id, f.revoir)),
    ouverts(f) && f.etat === 'repondu' && !f.personnel && f.messages.some(m => m.de === 'claude' && !m.erreur) && autresModeles(f))
}
const NIVEAU = { rouge: 'Contradiction', orange: 'Plus fort que la preuve', info: 'À vérifier toi-même' }
function carteAlerte(f, survol) {
  const raison = h('input', { type: 'text', placeholder: 'Raison (facultatif)', maxlength: '400' })
  const refuser = () => operer(f.id, 'ecarter', { raison: raison.value }).then(ok => { if (ok) { cacherSurvol(); dire('Remarque écartée. Elle ne reviendra plus.') } })
  raison.addEventListener('keydown', e => { if (e.key === 'Enter') refuser() })
  return h('article', { classe: `carte alerte ${f.gravite}${f.id === actif && !survol ? ' actif' : ''}`, donnees: { fil: f.id }, onclick: e => { if (!survol && !e.target.closest('button,a,input')) choisir(f.id) } },
    h('header', {}, h('b', {}, NIVEAU[f.gravite])), !survol && h('blockquote', {}, court(f.phrase, 200)), h('p', {}, f.explication), carteSource(f.source),
    f.propositions.filter(p => p.etat === 'proposee').map(p => h('div', { classe: 'proposition' }, h('p', { classe: 'texte' }, ecart(p.avant, p.options[0].texte)), h('div', { classe: 'choix' }, h('button', { classe: 'principal', onclick: () => reprendre(f, p, 0) }, 'Reprendre'), p.options[0].note && h('span', { classe: 'note' }, p.options[0].note)))),
    h('div', { classe: 'choix ecarter' }, h('button', { onclick: refuser, title: 'Je maintiens : ne plus signaler cette affirmation' }, 'Overruled'), raison))
}
/** En tête du volet : le niveau de veille et les types de suggestions, à portée de main. */
function reglageVeille() {
  const s = h('select', { 'aria-label': 'Niveau de veille de Claude', onchange: () => regler({ veille: s.value }) }, Object.entries(VEILLES).map(([k, n]) => h('option', { value: k }, n.nom))); s.value = reglages.veille; const l = typesChoisis()
  return h('div', { classe: 'veille' }, h('label', {}, h('b', {}, 'Claude est'), s), h('p', { classe: 'note' }, VEILLES[reglages.veille]?.aide), !!VEILLES[reglages.veille]?.calme && h('div', { classe: 'types', role: 'group', 'aria-label': 'Types de suggestions' }, Object.entries(TYPES_S).map(([k, x]) => h('button', { 'aria-pressed': String(l.includes(k)), donnees: { titre: x.nom, aide: x.aide[0].toUpperCase() + x.aide.slice(1) + '.' }, onclick: () => basculerType(k) }, x.nom))))
}
const typesChoisis = () => (reglages.suggestions ?? '').split(',').filter(Boolean), basculerType = k => { const l = typesChoisis(); regler({ suggestions: Object.keys(TYPES_S).filter(x => x === k ? !l.includes(k) : l.includes(x)).join(',') }) }
function volSuggestions() {
  const o = suggestions(), v = etatIa.veille ?? {}; if (!o.length) return [vide(v.lit ? 'Claude lit ton passage…' : 'Aucune suggestion.', !VEILLES[reglages.veille]?.calme ? 'Choisis un niveau plus élevé pour que Claude te fasse des suggestions pendant que tu écris.' : !typesChoisis().length ? 'Choisis au moins un type de suggestion.' : v.appels >= v.plafond ? 'Le plafond du jour est atteint. La veille reprend demain.' : 'Claude lit ce que tu écris et les paragraphes où tu t’arrêtes. Il ne dit rien quand le passage tient.')]
  return [h('div', { classe: 'tous' }, h('span', { classe: 'note' }, v.pleine ? 'Claude attend que tu tranches avant d’en faire d’autres.' : pluriel(o.length, 'suggestion à trancher', 'suggestions à trancher')), h('button', { classe: 'lien', onclick: async () => { for (const f of o) await operer(f.id, 'ecarter'); dire(`${pluriel(o.length, 'suggestion écartée', 'suggestions écartées')}.`, false, async () => { for (const f of o) await operer(f.id, 'rouvrir') }, 'Annuler') } }, 'Tout écarter')), ...o.map(f => carteSuggestion(f))]
}
/** Une suggestion : on prend l'une des versions, on la confie à Claude, ou on l'écarte. */
function carteSuggestion(f, survol) {
  const p = f.propositions.find(x => x.etat === 'proposee'), ecarter = () => operer(f.id, 'ecarter', { raison: raison.value }).then(ok => { if (ok) { cacherSurvol(); dire('Suggestion écartée. Claude en tient compte.', false, () => operer(f.id, 'rouvrir'), 'Annuler') } })
  const raison = h('input', { type: 'text', placeholder: 'Raison (facultatif)', maxlength: '400', onkeydown: e => { if (e.key === 'Enter') ecarter() } })
  const confier = async () => { const x = ouEst(vue.state, f.id); if (!x) return dire('Le passage n’est plus dans le texte.', true); cacherSurvol(); if (await creer({ type: 'commentaire', texte: `Fais le changement que tu suggères : ${f.explication}` }, x.de, x.a)) await operer(f.id, 'resoudre') }
  return h('article', { classe: `carte suggestion${f.id === actif && !survol ? ' actif' : ''}`, donnees: { fil: f.id }, onclick: e => { if (!survol && !e.target.closest('button,a,input') && !String(getSelection())) choisir(f.id) } },
    h('header', {}, h('b', {}, TYPES_S[f.genre]?.nom ?? 'Suggestion'), h('time', {}, heure(f.cree))), !survol && !p && h('blockquote', {}, court(f.phrase, 200)), h('p', {}, f.explication),
    p?.options.map((o, i) => h('div', { classe: 'proposition' }, h('p', { classe: 'texte' }, ecartVu(p.avant, o.texte)), h('div', { classe: 'choix' }, h('button', { classe: 'principal', onclick: () => reprendre(f, p, i) }, 'Prendre'), o.note && h('span', { classe: 'note' }, o.note)))),
    h('div', { classe: 'choix ecarter' }, h('button', { onclick: ecarter }, 'Écarter'), !p && h('button', { onclick: confier, donnees: { aide: 'Claude fait le changement dans le texte, comme pour un commentaire.' } }, 'Confier à Claude'), raison))
}
let filtreRev = 'toutes'; const choisies = new Set()
/** Quelques mots avant ou après une modification, pour la reconnaître sans la chercher dans le texte. */
function autour(u, sens) {
  const $p = vue.state.doc.resolve(sens < 0 ? u.de : u.a); if (!$p.parent.isTextblock) return null
  const t = (sens < 0 ? $p.parent.textBetween(0, $p.parentOffset, ' ', ' ') : $p.parent.textBetween($p.parentOffset, $p.parent.content.size, ' ', ' ')).replace(/\u200b/g, '')
  return t && h('span', { classe: 'autour' }, sens < 0 ? (t.length > 30 ? '…' + t.slice(-28).replace(/^\S*\s/, '') : t) : (t.length > 30 ? t.slice(0, 28).replace(/\s\S*$/, '') + '…' : t))
}
function carteRevision(u, ici) {
  const c = h('input', { type: 'checkbox', 'aria-label': 'Cocher pour décider en groupe', title: 'Cocher pour accepter ou refuser plusieurs modifications ensemble', onchange: () => { c.checked ? choisies.add(u.cle) : choisies.delete(u.cle); dessinerDroite() } }); c.checked = choisies.has(u.cle)
  const milieu = t => t.length > 60 ? t.slice(0, 25) + ' … ' + t.slice(-25) : t, style = !u.suite.length && u.style
  return h('article', { classe: `carte revision${ici ? ' actif' : ''}`, donnees: { rev: u.cle }, onclick: e => { if (!e.target.closest('button,input')) allerA(u.de, u.a) } }, h('header', {}, c, h('b', { classe: 'qui-' + u.qui }, u.qui === 'claude' ? 'Claude' : 'Toi'), h('time', {}, dateDe(u.id) ? heure(dateDe(u.id)) : '')),
    h('p', { classe: 'texte' }, u.suite.length ? [autour(u, -1), u.suite.map(x => x.g ? h(x.g, {}, court(x.t, 260)) : milieu(x.t)), autour(u, 1)] : style ? `Style : ${style.map(x => STYLES.find(z => z.id === x)?.nom ?? x).join(' → ')}` : u.forme ? 'Mise en forme' : 'Saut de paragraphe'), !u.suite.length && u.forme && h('p', { classe: 'note' }, court(vue.state.doc.textBetween(u.de, u.a, ' '), 90)), h('div', { classe: 'choix' }, h('button', { classe: 'principal', onclick: () => trancherUnites([u], true) }, 'Accepter'), h('button', { onclick: () => trancherUnites([u], false) }, 'Refuser')))
}
// --- révisions ----------------------------------------------------------------------------------------------------
const sansSuivi = tr => vue.dispatch(tr.setMeta(suggestChangesKey, { skip: true })), toutes = () => unites(vue.state.doc)
function trancherUnites(l, oui) {
  if (!l.length) return; const tr = trancherGroupe(vue.state, l, oui); if (!tr) return; vue.dispatch(tr); for (const u of l) choisies.delete(u.cle); dessinerDroite(); majOutils()
  if (l.length > 1) dire(`${pluriel(l.length, 'modification')} ${oui ? 'acceptées' : 'refusées'}.`, false, () => { undo(vue.state, vue.dispatch); dessinerDroite() }, 'Annuler')
}
const trancher = (id, oui) => trancherUnites([{ id }], oui)
const montrerUnite = u => { allerA(u.de, u.a); taireBulle(); if (onglet === 'revisions') { dessinerDroite(); requestAnimationFrame(() => $(`.carte[data-rev="${CSS.escape(u.cle)}"]`)?.scrollIntoView({ block: 'nearest' })) } }
function revisionVoisine(sens) { const l = toutes(); if (!l.length) return dire('Aucune modification à revoir.'); montrerUnite(uniteVoisine(l, vue.state.selection, sens)) }
/** Tranche la modification au curseur, puis passe à la suivante. Hors d'une modification, montre d'abord la prochaine. */
function trancherIci(oui) {
  const l = toutes(), u = uniteIci(l, vue.state.selection); if (!l.length) return dire('Aucune modification à revoir.'); if (!u) return montrerUnite(uniteVoisine(l, vue.state.selection, 1))
  const de = u.de; trancherUnites([u], oui); const reste = toutes(); if (!reste.length) return dire('Toutes les modifications sont revues.'); montrerUnite(reste.find(x => x.de >= de - 1) ?? reste[0])
}
/** Le chapitre du curseur, d'un titre de chapitre au suivant. */
function chapitreIci() { const l = plan(vue.state.doc).filter(x => x.niveau === 1), p = vue.state.selection.from, i = l.findLastIndex(x => x.pos <= p); return { de: i < 0 ? 0 : l[i].pos, a: l[i + 1]?.pos ?? vue.state.doc.content.size, titre: l[i]?.texte } }
/** Les groupes qu'on peut accepter ou refuser d'un geste. */
function groupesRevision(oui) {
  const l = toutes(), s = vue.state.selection, c = chapitreIci(), g = (t, x, r) => ({ t: x.length ? `${t} (${x.length})` : t, r, f: () => trancherUnites(x, oui), non: x.length ? null : 'Aucune modification dans ce groupe' })
  return [{ t: 'Celle du curseur, puis la suivante', r: oui ? '⌘ ⌥ A' : '⌘ ⌥ R', f: () => trancherIci(oui), non: l.length ? null : 'Aucune modification à revoir' }, null, g('Dans le passage sélectionné', s.empty ? [] : dansPassage(l, s.from, s.to)), g(c.titre ? `Dans « ${court(c.titre, 34)} »` : 'Dans ce chapitre', dansPassage(l, c.de, c.a)), null, g('Toutes celles de Claude', l.filter(u => u.qui === 'claude')), g('Toutes les miennes', l.filter(u => u.qui !== 'claude')), g('Mise en forme seulement', l.filter(u => u.forme && !u.suite.length)), g('Toutes celles du livre', l)]
}

// --- volet de navigation -------------------------------------------------------------------------------------------
let ongletG = 'plan', replies = new Set()
function dessinerGauche() {
  const c = $('#navigation'); if (!c || !vue) return
  if (ongletG === 'plan') {
    const l = plan(vue.state.doc), ici = vue.state.selection.from, courant = l.findLastIndex(t => t.pos <= ici), al = alertes().map(f => ouEst(vue.state, f.id)?.de).filter(Boolean), numeros = reglages.titresNumerotes ? new Map(refs.calcul().titres.map(t => [t.pos, t.numero])) : null; let cache = 9
    c.replaceChildren(...(l.length ? l.map((t, i) => {
      if (t.niveau <= cache) cache = 9; if (cache < 9) return ''
      const enfants = l[i + 1]?.niveau > t.niveau, k = t.texte + i, ferme = replies.has(k), fin = l.findIndex((u, j) => j > i && u.niveau <= t.niveau), bout = fin < 0 ? Infinity : l[fin].pos
      if (ferme) cache = t.niveau; const n = al.filter(p => p > t.pos && p < (ferme || t.niveau === 1 ? bout : l[i + 1]?.pos ?? Infinity)).length, total = l.slice(i, fin < 0 ? undefined : fin).reduce((s, u) => s + u.mots, 0)
      return h('div', { classe: `titre n${t.niveau}${i === courant ? ' courant' : ''}`, donnees: { pos: t.pos }, draggable: 'true', ...glisserTitre(t) }, h('button', { classe: 'plier', 'aria-label': ferme ? 'Déplier' : 'Replier', onclick: () => { ferme ? replies.delete(k) : replies.add(k); dessinerGauche() } }, enfants ? (ferme ? '+' : '−') : ''), h('button', { classe: 'aller', onclick: () => { allerA(t.pos + 1, t.pos + 1); vue.focus() } }, (numeros?.get(t.pos) ? numeros.get(t.pos) + '\u2002' : '') + (t.texte || 'Sans titre')), n > 0 && h('i', { title: pluriel(n, 'alerte') }, String(n)), enPages() ? h('small', { title: `Page ${pageDe(vue.state, t.pos)}, ${pluriel(total, 'mot')}` }, String(pageDe(vue.state, t.pos))) : h('small', { title: pluriel(total, 'mot') }, total ? total.toLocaleString('fr-BE') : ''), h('button', { classe: 'plus-titre', 'aria-haspopup': 'menu', 'aria-label': `Déplacer « ${court(t.texte, 40)} » ou changer son niveau`, donnees: { titre: 'Déplacer ou changer de niveau', aide: 'Le titre part avec tout ce qu’il contient. Tu peux aussi le faire glisser.' }, onclick: e => piecesUI.deplier(e.currentTarget, () => menuTitre(t)) }, '⋯'))
    }) : [vide('Pas encore de titre.', 'Donne le style « Titre 1 » à un titre de chapitre : la table des matières se construit seule.')]))
  } else if (ongletG === 'references') c.replaceChildren(...refs.volet())
  else c.replaceChildren(...STYLES.map(s => h('button', { classe: `style s-${s.id}${s.id === styleCourant() ? ' courant' : ''}`, onmousedown: e => e.preventDefault(), onclick: () => appliquerStyle(s.id) }, s.nom)))
}
// Déplacer un titre avec ce qu'il contient : de la structure, jamais marquée comme une modification, et annulable d'un coup.
let piecesUI = null, glisse = null
const NIVEAUX = ['', 'chapitre', 'partie', 'section', 'sous-section'], sectionDe = t => { const l = sections(vue.state.doc), x = l.find(y => y.pos === t.pos); if (!x) dire('Ce titre a bougé entre-temps : réessaie.', true); return x && { l, x } }
function deplacerTitre(t, vers) {
  const s = sectionDe(t); if (!s) return; const tr = deplacer(vue.state.tr, s.x, vers); if (!tr) return
  sansSuivi(tr); vue.focus(); dessinerGauche(); dire(`« ${court(t.texte, 50)} » est déplacé${s.x.dedans ? ` avec ${pluriel(s.x.dedans, 'titre')} qu’il contient` : ''}.`, false, () => { undo(vue.state, vue.dispatch); vue.focus() }, 'Annuler')
}
function menuTitre(t) {
  const s = sectionDe(t); if (!s) return [{ t: 'Ce titre est dans un encadré ou une citation', non: 'Impossible de le déplacer d’ici' }]; const haut = voisine(s.l, s.x, -1), bas = voisine(s.l, s.x, 1), n = t.niveau
  const niveau = sens => { const r = changerNiveau(vue.state.tr, s.l, s.x, sens); return { t: `Changer en ${NIVEAUX[n + sens] ?? NIVEAUX[n]}`, non: typeof r === 'string' ? r : null, f: () => { const y = sectionDe(t), tr = y && changerNiveau(vue.state.tr, y.l, y.x, sens); if (tr && typeof tr !== 'string') { sansSuivi(tr); dessinerGauche() } } } }
  return [{ t: 'Monter', non: typeof haut === 'string' ? haut : null, f: () => deplacerTitre(t, haut) }, { t: 'Descendre', non: typeof bas === 'string' ? bas : null, f: () => deplacerTitre(t, bas) }, null, ...(n > 1 ? [niveau(-1)] : []), ...(n < 4 ? [niveau(1)] : []), null, { t: 'Sélectionner tout son texte', f: () => { allerA(s.x.pos + 1, s.x.fin - 1); vue.focus() } }]
}
/** Glisser un titre : un trait montre où il ira, au-dessus ou au-dessous de la ligne survolée. */
const glisserTitre = t => {
  const place = e => { const r = e.currentTarget.getBoundingClientRect(); return e.clientY < r.top + r.height / 2 ? 'avant' : 'apres' }, net = () => { for (const x of document.querySelectorAll('#navigation .ici-avant,#navigation .ici-apres')) x.classList.remove('ici-avant', 'ici-apres') }
  return { ondragstart: e => { glisse = t; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.texte) }, ondragend: () => { glisse = null; net() }, ondragover: e => { if (!glisse) return; e.preventDefault(); net(); e.currentTarget.classList.add('ici-' + place(e)) }, ondragleave: net, ondrop: e => {
    if (!glisse) return; e.preventDefault(); const p = place(e), x = glisse, suite = e.currentTarget.nextElementSibling; glisse = null; net(); deplacerTitre(x, p === 'avant' ? t.pos : suite?.dataset.pos ? +suite.dataset.pos : vue.state.doc.content.size) } }
}
const styleCourant = () => { const n = vue.state.selection.$from.parent; return n.isTextblock ? styleDe(n) : '' }
/** Change le style ; le repère d'un renvoi reste, une légende numérotée le reste tant qu'elle est une légende. */
const styler = s => s.niveau ? setBlockType(N.heading, n => ({ level: s.niveau, ref: n.attrs.ref ?? '' })) : setBlockType(N.paragraph, n => ({ style: s.id, ref: n.attrs.ref ?? '', genre: s.id === 'legende' ? n.attrs.genre ?? '' : '' }))
function appliquerStyle(id) {
  const s = STYLES.find(x => x.id === id), c = s && styler(s); if (!c) return
  if (c(vue.state)) { const tr = libererTaille(vue.state, vue.state.tr); if (tr.docChanged) sansSuivi(tr); c(vue.state, vue.dispatch) } vue.focus()
}
// --- taille des caractères et modèles de listes : de la mise en page, jamais suivie ------------------------------------
const tailles = () => reglages.tailles ?? {}, sansMarque = c => (s, d) => c(s, d && sansSuivi)
const taille = v => sansMarque((s, d) => poserTaille(v, tailles())(s, d)), plusGrand = sansMarque((s, d) => changerTaille(1, tailles())(s, d)), plusPetit = sansMarque((s, d) => changerTaille(-1, tailles())(s, d))
const lignesTailles = () => { const v = tailleIci(vue.state, tailles()); return [...CHOIX.map(x => ({ t: `${direTaille(x)} points`, f: taille(x), coche: x === v, choix: true })), null, { t: 'Taille du style', f: taille(null) }, { t: 'Tailles du livre…', f: reglerTailles }] }
/** Case de taille : on choisit dans la liste ou on tape un nombre, puis Entrée. */
function champTaille(P) {
  const poser = () => { const v = lireTaille(i.value); if (!v) { dire('Entre une taille de 6 à 96 points.', true); return i.select() } vue.focus(); taille(v)(vue.state, vue.dispatch); majOutils() }
  const i = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', title: 'Taille des caractères', 'aria-label': 'Taille des caractères, en points', donnees: { aide: 'En points, de 6 à 96. Tape un nombre puis Entrée, ou choisis dans la liste.' }, onfocus: () => i.select(), onblur: () => c.rafraichir(), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); poser() } else if (e.key === 'Escape') vue.focus(); else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); (e.key === 'ArrowUp' ? plusGrand : plusPetit)(vue.state, vue.dispatch); const v = tailleIci(vue.state, tailles()); i.value = v ? direTaille(v) : ''; i.select() } } })
  const c = h('span', { classe: 'champ-taille' }, i, P.bouton({ t: 'Choisir une taille', i: null, liste: lignesTailles })); c.rafraichir = () => { if (document.activeElement !== i) { const v = tailleIci(vue.state, tailles()); i.value = v ? direTaille(v) : '' } }; return c
}
function reglerTailles() {
  const noms = { ...Object.fromEntries(STYLES.map(s => [s.id, s.nom])), tableau: 'Texte des tableaux', note: 'Notes de bas de page' }, champs = new Map(), t = tailles(), touche = new Set(Object.keys(t)) // un style jamais réglé suit le texte normal
  const l = Object.keys(noms).map(k => { const i = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': noms[k], oninput: () => { touche.add(k); const v = lireTaille(i.value); if (k === 'normal' && v) for (const [x, e] of champs) if (!touche.has(x)) e.value = direTaille(tailleDuStyle(x, { normal: v })) } }); i.value = direTaille(tailleDuStyle(k, t)); champs.set(k, i); return h('label', {}, h('span', {}, noms[k]), i, h('small', {}, `d’origine ${direTaille(TAILLES[k])}`)) })
  fenetre('Tailles du livre', [h('p', { classe: 'note' }, 'En points, de 6 à 96. Chaque style garde sa taille partout : à l’écran, dans la version à lire, le PDF et Word. Un passage dont tu as changé la taille à la main garde la sienne.'), h('div', { classe: 'tailles-styles' }, l)], [['Tailles d’origine', () => { touche.clear(); for (const [k, i] of champs) i.value = direTaille(TAILLES[k]); return false }], ['Enregistrer', () => { const o = {}; for (const [k, i] of champs) { const v = lireTaille(i.value); if (!v) { dire(`Taille impossible pour « ${noms[k]} » : entre un nombre de 6 à 96.`, true); i.focus(); return false } if (touche.has(k)) o[k] = v } return regler({ tailles: o }) }, true]])
}
const modele = (type, k) => sansMarque(poserModele(type, k))
function lignesModeles(type) {
  const m = type === N.ordered_list ? NUMEROS : PUCES, a = aspectIci(vue.state), ici = a?.genre === type.name ? a.modele : null, n = type === N.ordered_list && ici !== null, suite = n ? suiteDe(vue.state) : null
  return [...Object.entries(m).map(([k, x]) => ({ t: x.nom, echantillon: exemple(type.name, k).join('  '), f: modele(type, k), coche: ici === k, choix: true })), null, type === N.bullet_list && { t: 'Autre signe…', f: autrePuce }, type === N.ordered_list && { t: 'Commencer à…', f: numeroDeDepart, non: n ? null : 'Place le curseur dans une liste numérotée' }, type === N.ordered_list && { t: suite ? `Continuer la liste précédente (${suite})` : 'Continuer la liste précédente', f: sansMarque(commencerA(suite)), non: suite ? null : 'Pas de liste numérotée avant celle-ci' }, memeGenreDessous(type)(vue.state) && { t: type === N.ordered_list ? 'Numéroter aussi les niveaux du dessous' : 'Mettre des puces aux niveaux du dessous', f: sansMarque(memeGenreDessous(type)) }, ici !== null && { t: type === N.ordered_list ? 'Retirer la numérotation' : 'Retirer les puces', f: basculer(type) }].filter(x => x !== false)
}
function autrePuce() {
  const i = h('input', { type: 'text', maxlength: '8', placeholder: '✦' }), poser = x => { const m = puceLibre(x); if (!m) { dire('Choisis un à trois signes, sans espace ni guillemet.', true); return false } vue.focus(); modele(N.bullet_list, m)(vue.state, vue.dispatch) }
  const d = fenetre('Autre signe', [h('div', { classe: 'signes' }, ['✦', '✱', '●', '○', '◉', '▶', '»', '☞', '☑', '✗', '♦', '¶', '§', '+', '→', '✔'].map(c => h('button', { onclick: () => { d.close(); poser(c) } }, c))), champ('Un autre signe', 'Un à trois signes.', i)], [['Utiliser ce signe', () => poser(i.value), true]])
}
function numeroDeDepart() { const l = listesIci(vue.state).at(-1), i = h('input', { type: 'number', min: '0', max: '9999' }); i.value = l?.noeud.attrs.order ?? 1; fenetre('Commencer à', champ('Premier numéro de la liste', null, i), [['Appliquer', () => { const n = Math.round(+i.value); if (!(n >= 0 && n <= 9999)) { dire('Entre un nombre de 0 à 9 999.', true); return false } sansMarque(commencerA(n))(vue.state, vue.dispatch) }, true]]); i.select() }
/** Le pinceau : prend la mise en forme du curseur, et la pose sur le prochain passage sélectionné. */
let pinceau = null
const prendrePinceau = () => { if (pinceau) { pinceau = null; document.body.classList.remove('pinceau'); return } const { $from, empty } = vue.state.selection, d = vue.state.doc.resolve(empty ? $from.pos : $from.pos + 1); pinceau = { marques: (empty ? vue.state.storedMarks ?? $from.marks() : d.marks()).filter(m => !['link', 'insertion', 'deletion', 'modification'].includes(m.type.name)), style: styleCourant() }; document.body.classList.add('pinceau'); dire('Sélectionne le passage qui doit prendre cette mise en forme.') }
function poserPinceau() { const s = selection(); if (!pinceau || !s) return; const { marques, style } = pinceau; pinceau = null; document.body.classList.remove('pinceau'); $('#avis').hidden = true; const tr = vue.state.tr; for (const m of [M.strong, M.em, M.underline, M.strike, M.sup, M.sub, M.taille]) tr.removeMark(s.de, s.a, m); for (const m of marques) tr.addMark(s.de, s.a, m); const $a = vue.state.selection.$from; if (style && $a.parentOffset === 0 && vue.state.selection.$to.parentOffset === vue.state.selection.$to.parent.content.size) { const x = STYLES.find(z => z.id === style); if (x) vue.state.doc.nodesBetween(s.de, s.a, (n, p) => { if (n.isTextblock) tr.setNodeMarkup(p, x.niveau ? N.heading : N.paragraph, x.niveau ? { level: x.niveau } : { ...(n.type === N.paragraph && n.attrs), style }) }) } sansSuivi(tr) }

// --- bulle de sélection et carte au survol ---------------------------------------------------------------------------
let muette = null; const cleSel = () => { const { from, to } = vue.state.selection; return from + '-' + to }
const dansBulle = () => !!$('#bulle')?.contains(document.activeElement)
function cacherBulle() { const b = $('#bulle'); if (b) b.hidden = true }
/** « Demander à Claude… » : la barre devient une case, le passage reste repéré pendant qu'on écrit. */
function demander() {
  const b = $('#bulle'), s = selection(); if (!s) return dire('Sélectionne d’abord un passage.'); const id = ancreTemp(s.de, s.a, true), i = h('input', { type: 'text', placeholder: 'Ta demande sur ce passage, puis Entrée', 'aria-label': 'Ta demande à Claude sur ce passage', maxlength: '4000', onkeydown: async e => {
    if (e.key === 'Escape') { e.preventDefault(); fin(true) } if (e.key !== 'Enter' || e.isComposing || !i.value.trim()) return; e.preventDefault(); const x = ouEst(vue.state, id), texte = i.value.trim(); if (!x) { fin(true); return dire('Le passage n’est plus dans le texte.', true) }
    i.disabled = true; const f = await creer({ type: 'message', texte, modele: m.value, revoir: revoirPour('bulle') }, x.de, x.a); if (f) { choisisM.delete('bulle'); fin(true) } else { i.disabled = false; i.focus() }
  }, onblur: () => setTimeout(() => { if (!i.disabled && document.activeElement !== i && document.activeElement !== m && !i.value.trim()) fin(false) }, 150) })
  const m = choixModele('bulle'), avant = [...b.children], fin = rendre => { if (!b.classList.contains('question')) return; oterTemp(id); aRevoir.delete('bulle'); b.classList.remove('question'); b.replaceChildren(...avant); if (rendre) vue.focus(); taireBulle() }
  b.classList.add('question'); b.replaceChildren(h('div', { classe: 'rang' }, icone(I.message), i, m, h('button', { 'aria-label': 'Renoncer', onclick: () => fin(true) }, '×')), h('div', { classe: 'rang' }, boutonRevoir('bulle'))); mettreBulle(s); i.focus()
}
const taireBulle = () => { muette = cleSel(); cacherBulle() }
/** Pose la barre au-dessus du passage, ou en dessous s'il n'y a pas la place. */
function mettreBulle(s) {
  const b = $('#bulle'); let c, d; try { c = vue.coordsAtPos(s.de); d = vue.coordsAtPos(s.a, -1) } catch { return false }
  b.hidden = false; const z = zone().getBoundingClientRect(), w = b.offsetWidth, y = c.top - b.offsetHeight - 8
  b.style.left = Math.max(z.left + 8, Math.min(d.top > c.bottom ? c.left : (c.left + d.left) / 2 - w / 2, z.right - w - 8)) + 'px'
  b.style.top = Math.max(z.top + 4, y < z.top + 4 ? Math.min(d.bottom + 8, z.bottom - b.offsetHeight - 8) : y) + 'px'; return true
}
function placerBulle() {
  const b = $('#bulle'), s = selection(); if (b.classList.contains('question')) return; if (!s || (!vue.hasFocus() && !dansBulle()) || vue.state.selection instanceof NodeSelection || souris || muette === cleSel() || !vue.state.doc.textBetween(s.de, s.a, ' ').trim()) return cacherBulle()
  for (const e of b.querySelectorAll('button,.champ-taille,.modele')) e.rafraichir?.(); const l = dansPassage(toutes(), s.de, s.a), g = $('#bulle-revision'); g.hidden = !l.length; if (l.length) $('#bulle-nombre').textContent = pluriel(l.length, 'modification')
  if (!mettreBulle(s)) cacherBulle()
}
let souris = false, mS, filSurvol = null
/** Carte d'un renvoi, au survol ou au clic. */
function montrerRenvoi(v) {
  if (!v.isConnected) return; const pos = vue.posAtDOM(v, 0), c = refs.carte(pos, cacherSurvol); if (!c) return; const s = $('#survol'), r = v.getBoundingClientRect(), z = zone().getBoundingClientRect(); filSurvol = 'renvoi' + pos; s.replaceChildren(c); s.hidden = false
  const H = s.offsetHeight; s.style.left = Math.max(z.left + 12, Math.min(r.left, innerWidth - s.offsetWidth - 12)) + 'px'; s.style.top = (r.bottom + H + 6 < innerHeight ? r.bottom + 4 : Math.max(z.top + 4, r.top - H - 4)) + 'px'
}
const cacherSurvol = () => { filSurvol = null; $('#survol').hidden = true }
function surSurvol(e) {
  const v = e.target.closest?.('.ProseMirror .renvoi[data-cible]')
  if (v) { const pos = vue.posAtDOM(v, 0), cle = 'renvoi' + pos; clearTimeout(mS); if (cle !== filSurvol && !souris) mS = setTimeout(() => montrerRenvoi(v), 260); return }
  const c = e.target.closest?.('.al, .al-phrase, .fil-suggestion'); if (e.target.closest?.('#survol')) return clearTimeout(mS)
  if (!c) { if (filSurvol) { clearTimeout(mS); mS = setTimeout(() => { if (!$('#survol').contains(document.activeElement)) cacherSurvol() }, 350) } return }
  const phrase = e.target.closest('.al-phrase, .fil-suggestion'), id = (phrase ?? c).dataset.fil; if (id === filSurvol) return clearTimeout(mS)
  clearTimeout(mS); mS = setTimeout(() => { const f = fils.get(id); if (!f || !ouverts(f) || souris) return; filSurvol = id; const s = $('#survol'); s.replaceChildren(f.type === 'suggestion' ? carteSuggestion(f, true) : carteAlerte(f, true)); s.hidden = false
    const r = c.getBoundingClientRect(), z = zone().getBoundingClientRect(), H = s.offsetHeight, bas = Math.min(r.bottom, z.bottom - 20); s.style.left = Math.max(z.left + 12, Math.min(r.left, innerWidth - s.offsetWidth - 12)) + 'px'; s.style.top = (bas + H + 6 < innerHeight ? bas + 4 : Math.max(z.top + 4, r.top - H - 4)) + 'px' }, 220)
}

// --- références : figures, tableaux, renvois ---------------------------------------------------------------------------------
const ONGLETS_G = { plan: ['Sommaire', 'Table des matières', 'Un clic sur un titre y va ; + et − ouvrent et ferment un chapitre.'], styles: ['Styles', 'Styles', 'Un clic donne le style au paragraphe du curseur.'], references: ['Références', 'Références', 'Figures, tableaux, renvois et listes automatiques.'] }
function ouvrirG(k) { ongletG = k; if (document.body.classList.contains('gauche-fermee')) voletGauche(); for (const b of document.querySelectorAll('#gauche .onglets [data-onglet]')) b.classList.toggle('actif', b.dataset.onglet === k); dessinerGauche(); majOutils() }
let retour = null
const refs = outils({ h, fenetre: (...x) => fenetre(...x), champ: (...x) => champ(...x), dire, vue: () => vue, sansSuivi: tr => sansSuivi(tr), options: () => reglages, enPages, regler: r => regler(r), aller: (p, revenir) => refs.aller(p, revenir) })
/** Va à une cible ; depuis un renvoi, « Revenir » ramène où l'on lisait. */
refs.aller = (pos, revenir) => {
  if (revenir) { if (retour) oterTemp(retour); retour = ancreTemp(vue.state.selection.head); dire('Tu es à l’endroit visé par le renvoi.', false, () => { const x = ouEst(vue.state, retour); oterTemp(retour); retour = null; if (x) { allerA(x.de, x.de); vue.focus() } }, 'Revenir') }
  const n = vue.state.doc.nodeAt(pos), p = n?.isTextblock ? pos + 1 : pos; allerA(p, p); vue.focus()
}
refs.dependDesPages = () => { const R = refs.calcul(); return R.listes.length > 0 || R.renvois.some(x => x.forme === 'page') }
/** Un passage supprimé que des renvois visaient : on le dit tout de suite. */
refs.surveiller = (avant, apres) => { const n = nbCasses(apres) - nbCasses(avant); if (n > 0 && positionPrete) dire(`${n > 1 ? `${n} renvois visaient` : 'Un renvoi visait'} le passage enlevé. Si tu le colles ailleurs, ${n > 1 ? 'ils le suivront' : 'il le suivra'}.`, false, () => { undo(vue.state, vue.dispatch); vue.focus() }, 'Annuler') }
const nbCasses = doc => cibles(doc, reglages).casses.length

// --- fenêtres ------------------------------------------------------------------------------------------------------
/** Une action qui échoue le dit, au lieu de se taire. */
const prudent = f => async (...x) => { try { return await f(...x) } catch (e) { dire(e.message, true); return false } }
function fenetre(titre, contenu, actions = []) {
  // Le navigateur annonce la fermeture avec un temps de retard : sans attendre, le curseur revient à sa place, et ce qu'on tape aussitôt aussi.
  const fini = () => { if (!d.isConnected) return; if (d.contains($('#avis'))) $('#atelier').append($('#avis')); d.remove(); vue.focus() }
  const d = h('dialog', { onclose: fini, onclick: e => { if (e.target === d) d.close() } }, h('div', { classe: 'fenetre' }, h('header', {}, h('h2', {}, titre), h('button', { classe: 'rond', 'aria-label': 'Fermer', onclick: () => d.close() }, '×')), h('div', { classe: 'contenu' }, contenu), actions.length > 0 && h('footer', {}, actions.map(([t, f, p]) => h('button', { classe: p ? 'principal' : '', onclick: async () => { if (await prudent(f)(d) !== false) d.close() } }, t))))); d.close = () => { if (d.open) HTMLDialogElement.prototype.close.call(d); fini() }; document.body.append(d); d.showModal(); return d
}
const champ = (nom, aide, el) => h('label', { classe: 'champ' }, h('b', {}, nom), aide && h('small', {}, aide), el)
function saisirLien() {
  const m = vue.state.selection.$from.marks().find(x => x.type.name === 'link'), i = h('input', { type: 'url', value: m?.attrs.href ?? '', placeholder: 'https://' }); if (vue.state.selection.empty) return dire('Sélectionne d’abord le texte du lien.')
  fenetre('Lien', champ('Adresse', null, i), [['Retirer le lien', () => { const { from, to } = vue.state.selection; vue.dispatch(vue.state.tr.removeMark(from, to, schema.marks.link)) }], ['Poser le lien', () => { let u = i.value.trim(); if (u && !/^(https?:|mailto:|#)/i.test(u)) u = 'https://' + u; if (!lienSur(u)) { dire('Adresse refusée.', true); return false } const { from, to } = vue.state.selection; vue.dispatch(vue.state.tr.removeMark(from, to, schema.marks.link).addMark(from, to, schema.mark('link', { href: u }))) }, true]])
}
function saisirNote(pos) {
  const n = pos != null ? vue.state.doc.nodeAt(pos) : null, t = h('textarea', { rows: 5 }); t.value = n?.attrs.texte ?? ''
  fenetre('Note de bas de page', t, [n && ['Supprimer la note', () => vue.dispatch(vue.state.tr.delete(pos, pos + 1))], ['Enregistrer', () => { const x = t.value.trim(); if (!x) return; if (n) vue.dispatch(vue.state.tr.setNodeMarkup(pos, null, { texte: x }, n.marks)); else vue.dispatch(vue.state.tr.insert(vue.state.selection.to, schema.node('footnote', { texte: x }))) }, true]].filter(Boolean)); t.focus()
}
async function poserImage(f) { try { const { src } = await appel('images', await f.arrayBuffer(), true); vue.dispatch(vue.state.tr.replaceSelectionWith(schema.node('image', { src, alt: f.name?.replace(/\.\w+$/, '') ?? '' })).scrollIntoView()) } catch (e) { dire(e.message, true) } }
function poserTableau() { const avant = vue.state.selection.from, c = (t, x) => schema.nodes[t].createAndFill(null, schema.node('paragraph', null, x ? [schema.text(x)] : [])); vue.dispatch(vue.state.tr.replaceSelectionWith(schema.node('table', null, [0, 1, 2].map(i => schema.node('table_row', null, [0, 1, 2].map(j => c(i ? 'table_cell' : 'table_header', i ? '' : 'Colonne ' + (j + 1)))))))); let x = null; vue.state.doc.descendants((n, p) => { if (x === null && n.type === N.table && p >= avant - 2) x = p; return x === null }); if (x !== null) vue.dispatch(vue.state.tr.setSelection(TextSelection.create(vue.state.doc, x + 4, x + 4 + vue.state.doc.nodeAt(x + 3).content.size)).scrollIntoView()); vue.focus() }
async function voirVersions() {
  const nom = h('input', { type: 'text', placeholder: 'Nom de la version, par exemple « Avant relecture »', maxlength: '120' }), l = h('div', { classe: 'versions' }, 'Chargement…')
  const d = fenetre('Versions', [h('div', { classe: 'ligne' }, nom, h('button', { classe: 'principal', onclick: prudent(async () => { await new Promise(ok => synchro.aJour(ok)); await appel('versions', { nom: nom.value.trim() || 'Version du ' + new Date().toLocaleDateString('fr-BE') }); nom.value = ''; await charger() }) }, 'Garder cette version')), h('p', { classe: 'note' }, 'Une version est aussi gardée seule toutes les 30 minutes de travail.'), l])
  const charger = async () => { const v = await appel('versions'); l.replaceChildren(...(v.length ? v.map(x => h('div', { classe: 'version' }, h('span', {}, h('b', {}, x.nom || 'Automatique'), ' ', new Date(x.date).toLocaleString('fr-BE', { dateStyle: 'medium', timeStyle: 'short' }), ` · ${pluriel(x.mots, 'mot')}`), h('button', { onclick: prudent(async () => { const { doc } = await appel('versions/' + x.id), a = h('div', { classe: 'page ProseMirror apercu' }); new EditorView(a, { state: EditorState.create({ doc: schema.nodeFromJSON(doc) }), editable: () => false }); fenetre(x.nom || 'Version automatique', a, [['Revenir à cette version', async () => { if (!confirm('Le texte actuel sera gardé comme version, puis remplacé par celle-ci. Continuer ?')) return false; await new Promise(ok => synchro.aJour(ok)); await appel(`versions/${x.id}/restaurer`, {}); d.close() }, true]]) }) }, 'Voir'))) : ['Aucune version pour le moment.'])) }
  charger().catch(e => dire(e.message, true))
}
async function voirCorrections() {
  const l = h('div', { classe: 'versions' }, 'Chargement…'), c = h('input', { type: 'checkbox', onchange: e => regler({ correction: e.target.checked }) }); c.checked = !!reglages.correction
  fenetre('Corrections automatiques', [h('label', { classe: 'case' }, c, h('span', {}, 'Corriger les fautes évidentes pendant que j’écris')), h('p', { classe: 'note' }, 'Les fautes de frappe, d’orthographe et d’accord sont corrigées directement, sans marque de suivi, jamais dans une citation. « Rétablir » remet ton mot, et Claude n’y touche plus.'), l])
  const montrer = o => l.replaceChildren(...(o.plafond ? [h('p', { classe: 'note' }, 'Plafond du jour atteint : la correction reprend demain.')] : []), ...(o.corrections.length ? o.corrections.map(x => h('div', { classe: 'version' }, h('span', {}, x.avant.length < 30 ? x.avant : '…' + x.avant.replace(/^\S*\s/, ''), h('del', {}, x.x), ' ', h('ins', {}, x.y), x.apres.length < 30 ? x.apres : x.apres.replace(/\s\S*$/, '') + '…', h('small', {}, ' ' + heure(x.t))), x.etat ? h('span', { classe: 'note' }, 'rétabli') : h('button', { onclick: prudent(async () => { await new Promise(ok => synchro.aJour(ok)); montrer(await appel('corrections/' + x.id, {})) }) }, 'Rétablir'))) : [h('p', { classe: 'note' }, 'Aucune correction pour l’instant.')]))
  appel('corrections').then(montrer).catch(e => dire(e.message, true))
}
function reglerLivre() {
  const t = (k, r) => { const e = h('textarea', { rows: r }); e.value = reglages[k] ?? ''; return e }, a = t('these', 3), b = t('lecteurs', 2), c = t('voix', 7)
  fenetre('Consignes du livre', [h('p', { classe: 'note' }, 'Claude relit ces consignes à chaque demande.'), champ('Thèse', 'Ce que le lecteur doit retenir, en une ou deux phrases.', a), champ('Lecteurs', 'À qui parle le livre.', b), champ('Voix', 'Tes règles d’écriture et une page dont le ton te convient.', c)], [['Enregistrer', () => regler({ these: a.value.trim(), lecteurs: b.value.trim(), voix: c.value.trim() }), true]])
}
const regler = r => appel('reglages', r).then(x => { reglages = x; appliquerReglages() }).catch(e => { dire(e.message, true); return false })
const RACCOURCIS = [
  ['Écrire', [['⌘ Z', 'annuler'], ['⌘ ⇧ Z', 'refaire'], ['⌘ ⇧ V', 'coller sans mise en forme'], ['⇧ ⏎', 'aller à la ligne sans changer de paragraphe'], ['⌘ ⏎', 'saut de page']]],
  ['Mettre en forme', [['⌘ B, ⌘ I, ⌘ U', 'gras, italique, souligné'], ['⌘ ⇧ X', 'barré'], ['⌘ ⌥ 1 à 4', 'chapitre, partie, section, sous-section'], ['⌘ ⌥ 0', 'texte normal'], ['⌘ ⇧ L, E, R, J', 'à gauche, centré, à droite, justifié'], ['⌘ ⇧ 7, ⌘ ⇧ 8', 'liste numérotée, liste à puces'], ['Tab, ⇧ Tab', 'descendre ou monter un point de liste']]],
  ['Insérer', [['⌘ K', 'lien'], ['⌘ ⌥ F', 'note de bas de page'], ['⌘ ⌥ M', 'commentaire'], ['@c, puis ⏎', 'message à Claude'], ['@r, puis espace', 'renvoi vers une figure, un tableau ou un titre']]],
  ['Réviser', [['⌘ ⌥ ↓, ⌘ ⌥ ↑', 'modification suivante, précédente'], ['⌘ ⌥ A', 'accepter et passer à la suivante'], ['⌘ ⌥ R', 'refuser et passer à la suivante']]],
  ['Se déplacer', [['⌘ F', 'rechercher, notes de bas de page comprises'], ['⌘ ⇧ H', 'rechercher et remplacer'], ['⌘ P', 'imprimer ou enregistrer en PDF'], ['⌘ ⇧ F', 'mode concentration'], ['⌘ /', 'cette liste']]],
]
const raccourcis = () => fenetre('Raccourcis clavier', h('div', { classe: 'raccourcis' }, RACCOURCIS.map(([t, l]) => h('section', {}, h('h3', {}, t), h('dl', {}, l.map(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]))))))
function aide() {
  const l = [['Écrire', 'les fautes évidentes se corrigent seules ; onglet Claude, « Voir les corrections », pour les relire ou les rétablir'], ['@c ta demande, puis Entrée', 'écrire à Claude depuis le texte ; « @c opus : ta demande » prend un autre modèle pour cette fois'], ['Commentaires et messages', 'Claude change le texte tout de suite ; « Remettre l’ancien texte », sous sa réponse, annule. Pour décider d’abord, enfonce « Revoir avant d’appliquer les changements » avant d’envoyer'], ['Sélectionner un passage', 'une barre apparaît : forme, taille, listes, demandes à Claude, choix du modèle'], ['Laisser la souris sur un bouton', 'une bulle dit ce qu’il fait, et pourquoi il est grisé'], ['Onglet Claude', 'modèle par défaut des réponses, consignes du livre, détecteur ; sur chaque réponse, « Refaire avec… » compare un autre modèle'], ['Survoler un passage surligné', 'voir l’erreur signalée, la corriger ou l’écarter avec « Overruled »'], ['Onglet Références', 'numéroter figures et tableaux, insérer un renvoi, la liste des illustrations, celle des tableaux ou la table des matières ; tout se met à jour seul'], ['Sommaire, à gauche', 'faire glisser un titre pour déplacer tout ce qu’il contient ; « ⋯ » pour le monter, le descendre ou changer son niveau'], ['Bord des volets', 'faire glisser pour élargir ou réduire, double-clic pour la largeur d’origine ; la flèche en haut du volet le masque, la languette au bord du texte le rouvre'], ['Onglet Affichage', 'pages de livre (16 × 24 cm) ou texte continu, zoom, volets'], ['Onglet Révision', 'choisir ce qui est suivi ; accepter ou refuser une modification, une sélection, un chapitre, toutes celles de Claude ou tout le livre'], ['Menu Fichier', 'versions (revoir, puis remettre tout le livre d’un coup), export Word, impression et PDF au format du livre']]
  fenetre('Mode d’emploi', [h('dl', {}, l.map(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])), h('p', { classe: 'note' }, `Rouge : contradiction avec les analyses ou une source en ligne. Orange : phrase plus affirmative que la preuve. ${pluriel(D.analyses.extraits, 'extrait')} de ${pluriel(D.analyses.pages, 'page')} d’analyses consultés. Programme ${D.programme}.`)], [['Raccourcis clavier', () => { setTimeout(raccourcis) }]])
}
function statistiques() {
  const l = blocs(vue.state.doc), t = l.map(b => b.texte.replace(/\s+/g, ' ').trim()).filter(Boolean), n = l.reduce((s, b) => s + motsDe(b), 0), signes = t.reduce((s, x) => s + x.length, 0), ch = []
  for (const x of plan(vue.state.doc)) if (x.niveau === 1 || !ch.length) ch.push({ ...x }); else ch.at(-1).mots += x.mots
  const nb = x => x.toLocaleString('fr-BE'), lg = (a, b) => h('tr', {}, h('td', {}, a), h('td', {}, b))
  fenetre('Statistiques', [h('table', { classe: 'chiffres' }, lg('Mots', nb(n)), lg('Signes, espaces comprises', nb(signes)), lg('Pages de 16 × 24 cm', enPages() ? nb(nombrePages(vue.state)) : `environ ${nb(pagesEstimees(n))}`), lg('Paragraphes', nb(t.length)), lg('Notes de bas de page', nb(compterNotes()))), ch.length > 0 && h('h3', {}, 'Mots par chapitre'), ch.length > 0 && h('table', { classe: 'chiffres' }, ch.map(x => lg(x.texte || 'Sans titre', nb(x.mots))))])
}
const compterNotes = () => { let n = 0; vue.state.doc.descendants(x => { if (x.type === N.footnote && !x.marks.some(m => m.type.name === 'deletion')) n++ }); return n }
const SIGNES = ['«', '»', '“', '”', '’', '…', '–', '•', '·', '°', 'É', 'È', 'Ê', 'À', 'Â', 'Ç', 'Î', 'Ô', 'Œ', 'œ', 'æ', 'ë', 'ï', 'ü', '€', '£', '$', '%', '‰', '×', '÷', '±', '≈', '≠', '≤', '≥', '½', '¼', '¾', '²', '³', '→', '←', '↑', '↓', '§', '¶', '©', '®', '™']
const caracteres = () => { const d = fenetre('Caractères spéciaux', h('div', { classe: 'signes' }, SIGNES.map(c => h('button', { onclick: () => { d.close(); vue.dispatch(vue.state.tr.insertText(c).scrollIntoView()) } }, c)), h('button', { classe: 'large', onclick: () => { d.close(); vue.dispatch(vue.state.tr.insertText('\u00a0')) } }, 'Espace insécable'))) }
/** La version à lire, au format du livre, avec la fenêtre d'impression : « Enregistrer au format PDF » s'y trouve. */
function imprimer() {
  synchro.aJour(() => {}); const f = open(base() + 'lecture'); if (!f) return dire('Le navigateur a bloqué la fenêtre d’impression. Autorise les fenêtres de cette page, puis recommence.', true)
  let n = 0; const m = setInterval(() => { try { if (f.closed || ++n > 100) return clearInterval(m); if (f.location.pathname.endsWith('/lecture') && f.document.readyState === 'complete') { clearInterval(m); f.focus(); f.print() } } catch { clearInterval(m) } }, 150)
}
async function coller(simple) {
  try {
    if (simple) return void vue.pasteText(await navigator.clipboard.readText())
    for (const x of await navigator.clipboard.read()) { if (x.types.includes('text/html')) return void vue.pasteHTML(await (await x.getType('text/html')).text()); const g = x.types.find(t => /^image\//.test(t)); if (g) return poserImage(new File([await x.getType(g)], 'image')); if (x.types.includes('text/plain')) return void vue.pasteText(await (await x.getType('text/plain')).text()) }
  } catch { dire(`Le navigateur n’autorise pas ce menu à lire ce que tu as copié. Utilise ${simple ? '⌘ ⇧ V' : '⌘ V'}.`) }
}
// --- rechercher et remplacer
function chercherDans(remplacement) {
  const b = $('#recherche'), i = $('#cherche'), s = selection(), t = s && vue.hasFocus() ? vue.state.doc.textBetween(s.de, s.a, '\n') : ''; if (t && t.length < 90 && !t.includes('\n')) i.value = t
  b.hidden = false; if (remplacement || b.classList.contains('complet')) b.classList.add('complet'); cacherBulle(); i.focus(); i.select(); lancerRecherche(vue.state.selection.from)
}
const poserRecherche = m => vue.dispatch(vue.state.tr.setMeta(cleR, m).setMeta('addToHistory', false))
function lancerRecherche(depuis) { const e = etatRecherche(vue.state); poserRecherche({ q: $('#cherche').value, casse: $('#casse').getAttribute('aria-pressed') === 'true', depuis: depuis ?? e.l[e.i]?.de ?? vue.state.selection.from }); montrerTrouve() }
function montrerTrouve(sens = 0) {
  let e = etatRecherche(vue.state); if (sens && e.l.length) { poserRecherche({ i: (e.i + sens + e.l.length) % e.l.length }); e = etatRecherche(vue.state) }
  $('#trouves').textContent = !e.q ? '' : e.l.length ? `${e.i + 1} sur ${e.l.length}${e.l[e.i]?.note !== undefined ? ', en note' : ''}` : 'Aucun'; const x = e.l[e.i]; if (x) allerA(x.de, x.a, false, true)
}
function remplacerTrouve(tout) { const n = etatRecherche(vue.state).l.length, tr = remplacer(vue.state, $('#remplace').value, tout); if (!tr) return; vue.dispatch(tr); montrerTrouve(); if (tout) dire(`${pluriel(n, 'remplacement')}.`, false, () => undo(vue.state, vue.dispatch), 'Annuler') }
function finirRecherche() { const e = etatRecherche(vue.state), x = e.l[e.i]; $('#recherche').hidden = true; poserRecherche({ fermer: true }); if (x) allerA(x.de, x.a, true, true); vue.focus(); taireBulle() }
/** Carnet de reprise : après une pause, ce qui reste ouvert et la prochaine étape notée. */
function carnet(auto) {
  const p = D.position, o = filsOuverts(), a = alertes(), g = suggestions(), r = revisions(vue.state.doc), t = plan(vue.state.doc).findLast(x => x.pos <= (p?.tete ?? 0)), n = h('textarea', { rows: 3, placeholder: 'Ce que tu feras en premier la prochaine fois' }); n.value = reglages.prochaine ?? ''
  if (auto && (!p?.t || Date.now() - p.t < 6 * 3600e3 || !(o.length + a.length + r.length + g.length || reglages.prochaine))) return
  const ligne = (k, s, pl, on) => k > 0 && h('button', { classe: 'ligne-carnet', onclick: e => { e.target.closest('dialog').close(); choisirOnglet(on) } }, pluriel(k, s, pl))
  fenetre('Où tu en étais', [p?.t && h('p', {}, `Dernier travail : ${heure(p.t)}${t ? `, dans « ${t.texte} »` : ''}. Le livre s’ouvre au même endroit.`), h('div', { classe: 'carnet' }, ligne(a.length, 'alerte à trancher', 'alertes à trancher', 'alertes'), ligne(r.length, 'modification à revoir', 'modifications à revoir', 'revisions'), ligne(g.length, 'suggestion à trancher', 'suggestions à trancher', 'suggestions'), ligne(o.length, 'échange ouvert', 'échanges ouverts', 'fils'), !(a.length + r.length + o.length + g.length) && 'Rien en attente.'), champ('Prochaine étape', null, n)], [['Continuer', () => n.value.trim() !== (reglages.prochaine ?? '') ? regler({ prochaine: n.value.trim() }) : true, true]])
}

// --- barre du haut et état --------------------------------------------------------------------------------------------
const M = schema.marks, N = schema.nodes
const marqueActive = m => () => { const { from, $from, to, empty } = vue.state.selection; return empty ? !!m.isInSet(vue.state.storedMarks || $from.marks()) : vue.state.doc.rangeHasMark(from, to, m) }
const dans = t => () => { const { $from } = vue.state.selection; for (let d = $from.depth; d > 0; d--) if ($from.node(d).type === t) return true; return false }
const basculer = (t, attrs) => (s, d) => dans(t)() ? (t === N.blockquote ? lift(s, d) : liftListItem(N.list_item)(s, d)) : (t === N.blockquote ? wrapIn(t)(s, d) : wrapInList(t, attrs)(s, d))
/** Changer de niveau n'est pas suivi : suivi, tout le texte du point serait barré puis recopié. */
const niveau = c => (s, d) => c(s, d && (tr => d(tr.setMeta(suggestChangesKey, { skip: true }))))
const dansListe = dans(N.list_item)
let rub = null
function majOutils() { rub?.rafraichir(); for (const e of document.querySelectorAll('#ruban select,#ruban .toujours')) e.rafraichir?.(); const v = $('#vue-active'); if (v) { v.hidden = vueTexte === 'marques'; v.textContent = `Affichage : ${VUES.find(x => x[0] === vueTexte)[1].toLowerCase()} ×` } }
function majPastilles() { const n = { fils: filsOuverts().length, alertes: alertes().length, suggestions: suggestions().length, revisions: revisions(vue.state.doc).length }; for (const b of document.querySelectorAll('#onglets button[data-o]')) { b.classList.toggle('actif', b.dataset.o === onglet); b.querySelector('i').textContent = n[b.dataset.o] || '' } $('.languette.d i').textContent = n.fils + n.alertes + n.suggestions || ''; dessinerGauche() }
const ETATS = { enregistre: 'Enregistré', envoi: 'Enregistrement…', horsligne: 'Hors ligne : ton texte attend le réseau', expiree: 'Session expirée', panne: 'Pas encore enregistré, nouvel essai en cours' }
function direSynchro(e, detail) { const b = $('#synchro'); if (!b) return; b.className = e; b.replaceChildren(e === 'expiree' ? h('a', { href: base(), target: '_blank' }, 'Session expirée : reconnecte-toi dans un autre onglet, puis reviens ici') : e === 'bloque' ? h('button', { onclick: () => location.reload() }, `Modification refusée (${detail}). Copie ton dernier passage, puis recharge.`) : e === 'panne' ? `${detail}. Garde cette page ouverte, l’envoi se refait tout seul.` : ETATS[e]) }
function direIa() {
  const e = etatIa, b = $('#claude'); if (!b) return; const n = (e.actifs?.length ?? 0), a = (e.attente?.length ?? 0)
  b.className = e.etat === 'connexion' || e.etat === 'limite' ? 'probleme' : n ? 'occupe' : ''
  const dit = e.etat === 'connexion' ? 'Claude à reconnecter' : e.etat === 'limite' ? 'Claude en pause' : n ? `Claude : ${e.actifs[0].titre.toLowerCase()}${n + a > 1 ? ` (+${n + a - 1})` : ''}` : e.veille?.lit ? 'Claude lit' : 'Claude est prêt'
  if (e.disque && !direIa.disque) dire('Le disque du serveur est presque plein. Fais de la place avant de continuer à écrire.', true); direIa.disque = e.disque
  const lire = reglages.detecteur ? (e.detecteur?.attente ? `Détecteur d’erreurs : ${pluriel(e.detecteur.attente, 'paragraphe')} à lire.` : 'Détecteur d’erreurs en marche.') : 'Détecteur d’erreurs arrêté.'; b.title = `${dit}. ${lire} Veille : ${VEILLES[reglages.veille]?.nom.toLowerCase()}.`; b.setAttribute('aria-label', dit); b.replaceChildren(h('i'), h('span', { classe: 'dit' }, dit))
  }
function voirClaude() {
  const e = etatIa, l = [...(e.actifs ?? []).map(x => `${x.titre}, depuis ${Math.max(1, Math.round((Date.now() - x.debut) / 1000))} s`), ...(e.attente ?? []).map(x => `${x.titre}, en attente`)]
  fenetre('Claude', [h('p', {}, e.etat === 'connexion' ? e.absent ? 'Claude Code n’est pas installé sur cette machine. Tes demandes sont gardées et partiront quand il le sera.' : 'Claude doit être reconnecté sur le serveur. Tes demandes sont gardées et partiront ensuite.' : e.etat === 'limite' ? `Limite d’utilisation atteinte. Nouvel essai ${e.reprise ? 'vers ' + new Date(e.reprise).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' }) : 'bientôt'}.` : l.length ? 'En cours :' : 'Aucune demande en cours.'), h('ul', {}, l.map(x => h('li', {}, x))), h('p', { classe: 'note' }, `Détecteur d’erreurs : ${pluriel(e.detecteur?.appels ?? 0, 'contrôle')} aujourd’hui, plafond ${e.detecteur?.plafond}.${e.veille?.appels || VEILLES[reglages.veille]?.calme ? ` Suggestions : ${pluriel(e.veille?.appels ?? 0, 'lecture')}, plafond ${e.veille?.plafond}.` : ''}`)], [['Réessayer maintenant', () => { appel('ia', {}) }]])
}
function appliquerReglages() { (reglages.suivi === 'tout' ? enableSuggestChanges : disableSuggestChanges)(vue.state, vue.dispatch); for (const [k, v] of variables(tailles())) document.documentElement.style.setProperty(k, v); vue.dispatch(vue.state.tr.setMeta(cleN, true)); dessinerGauche(); majOutils(); direIa(); dessinerDroite(); planifierPages() }
function changerVue(v) { sansBouger(() => { vueTexte = v; vue.dom.dataset.vue = v; vue.setProps({ editable: () => v !== 'original' }); pagesAFaire = true }); majOutils() }

// Écran moyen : un seul volet à la fois, pour que le texte reste visible.
const largeursOrigine = () => { delete prefs.lg; delete prefs.ld; poserLargeurs(); garderPrefs(); ajuster() }
function voletGauche() { const c = document.body.classList; if (innerWidth <= 1100 && c.contains('droite-ouverte')) { volet('droite-ouverte', false); volet('gauche-fermee', false) } else volet('gauche-fermee', !c.contains('gauche-fermee')) }
const fermeur = (cote, nom) => h('button', { classe: 'fermeur', 'aria-label': 'Masquer ' + nom, donnees: { titre: 'Masquer ' + nom, aide: 'Une languette au bord du texte le fait revenir.' }, onclick: () => masquerVolet(cote) }, icone(cote === 'g' ? I.precedent : I.suivant))
const SUIVIS = [['claude', 'Claude seulement'], ['tout', 'Claude et moi'], ['aucun', 'Désactivé']], VUES = [['marques', 'Avec les marques'], ['final', 'Texte final'], ['original', 'Texte d’origine']]
function concentrer() { sansBouger(() => document.body.classList.toggle('concentre')); if (document.body.classList.contains('concentre')) dire('Mode concentration.', false, concentrer, 'Quitter') }
function voletStyles() { volet('gauche-fermee', false); $('#gauche .onglets button:nth-child(2)').click() }
function messageClaude() { const { $from } = vue.state.selection, avant = $from.parent.textBetween(0, $from.parentOffset, ' ', ' '); vue.dispatch(vue.state.tr.insertText((avant && !/\s$/.test(avant) ? ' ' : '') + '@c ').scrollIntoView()); vue.focus() }
/** Le menu Fichier. Tout le reste est dans les onglets, une seule fois. */
function menus() {
  const l = (t, r, f, plus) => ({ t, r, f, ...plus })
  return [{ nom: 'Fichier', contenu: () => [l('Lire le livre', null, null, { href: base() + 'lecture' }), l('Versions…', null, voirVersions), null, l('Exporter en Word', null, null, { href: base() + 'export/docx', ici: true }), l('Exporter en page web', null, null, { href: base() + 'export/html', ici: true }), l('Copie complète du livre et des échanges', null, null, { href: base() + 'export/json', ici: true }), null, l('Imprimer ou enregistrer en PDF…', '⌘ P', imprimer), null, l('Statistiques…', null, statistiques), l('Où j’en étais…', null, () => carnet(false)), null, l('Mode d’emploi', null, aide), l('Raccourcis clavier', '⌘ /', raccourcis)] }]
}
const nomZoom = z => z === 'ajuste' ? 'Ajusté à la fenêtre' : `${z} %`
const memoireRuban = { onglet: 'accueil', replie: false }; try { const m = JSON.parse(localStorage.getItem('atelier-ruban') ?? '{}'); if (typeof m.onglet === 'string') memoireRuban.onglet = m.onglet; memoireRuban.replie = m.replie === true } catch {}
/** Liste de choix toujours à jour. */
const choix = (id, t, aide, l, lire, faire) => { const s = h('select', { id, title: t, 'aria-label': t, donnees: { aide }, onchange: () => { faire(s.value); vue.focus() } }, l.map(([v, n]) => h('option', { value: String(v) }, n))); s.rafraichir = () => { s.value = String(lire()) }; return s }
const SANS = 'Sélectionne d’abord un passage'
const AIDE = { corriger: 'Claude corrige l’orthographe, la grammaire et la typographie du passage. Ce qui est clair est fait tout de suite.', style: 'Claude propose deux versions plus claires, sans changer le sens ni les chiffres. Tu choisis.', raccourcir: 'Deux versions plus courtes, avec les mêmes idées et les mêmes chiffres.', developper: 'Une version qui explique davantage, sans ajouter de fait nouveau.', simplifier: 'Une version pour un lecteur qui ne connaît pas le sujet.', verifier: 'Claude compare chaque affirmation du passage aux analyses et à des sources en ligne, et cite ses preuves.', factualiser: 'Claude cherche des faits, des chiffres et des références qui appuient ou contredisent le passage.', demander: 'Écris librement ce que Claude doit faire de ce passage.', commenter: 'Laisse une remarque dans la marge. Claude la lit et répond, sauf si tu la gardes pour toi.' }
/** Boutons de mise en forme, partagés par le ruban et la barre de sélection. */
const formes = P => {
  const m = (t, r, i, x, aide) => P.commande(t, r, i, toggleMark(x), aide, 'Place le curseur dans un texte', { actif: marqueActive(x) }), si = 'Place le curseur dans un texte'
  return {
    gras: () => m('Gras', '⌘ B', h('b', {}, 'G'), M.strong), italique: () => m('Italique', '⌘ I', h('em', {}, 'I'), M.em), souligne: () => m('Souligné', '⌘ U', h('u', {}, 'S'), M.underline), barre: () => m('Barré', '⌘ ⇧ X', h('s', {}, 'ab'), M.strike), exposant: () => m('Exposant', null, h('span', {}, 'x', h('sup', {}, '2')), M.sup, 'Petit texte au-dessus de la ligne : 2ᵉ, m².'), indice: () => m('Indice', null, h('span', {}, 'x', h('sub', {}, '2')), M.sub, 'Petit texte sous la ligne : CO₂.'),
    effacer: () => P.commande('Effacer la mise en forme', null, I.effacer, effacerForme, 'Retire gras, italique, taille, liens et alignement. Le texte et les titres restent.', 'Rien à effacer'),
    grand: () => P.bouton({ t: 'Agrandir', r: '⌘ ⌥ ↑', i: h('span', { classe: 'lettre' }, 'A', h('sup', {}, '▴')), aide: 'Taille suivante de la liste.', f: plusGrand }), petit: () => P.bouton({ t: 'Réduire', r: '⌘ ⌥ ↓', i: h('span', { classe: 'lettre petite' }, 'A', h('sup', {}, '▾')), aide: 'Taille précédente de la liste.', f: plusPetit }),
    puces: () => [P.bouton({ t: 'Liste à puces', r: '⌘ ⇧ 8', i: I.liste, aide: 'Fait une liste, ou la retire.', f: basculer(N.bullet_list), actif: dans(N.bullet_list) }), P.bouton({ t: 'Choisir les puces', classe: 'galerie-liste', i: null, aide: 'Ronds, tirets, flèches, coches, cases, ou le signe de ton choix.', liste: () => lignesModeles(N.bullet_list) })],
    numeros: () => [P.bouton({ t: 'Liste numérotée', r: '⌘ ⇧ 7', i: I.numeros, aide: 'Fait une liste numérotée, ou la retire.', f: basculer(N.ordered_list), actif: dans(N.ordered_list) }), P.bouton({ t: 'Choisir la numérotation', classe: 'galerie-liste', i: null, aide: 'Chiffres, lettres, romains, 1.1.1, premier numéro, suite de la liste précédente.', liste: () => lignesModeles(N.ordered_list) })],
    lien: () => P.bouton({ t: 'Lien', r: '⌘ K', i: I.lien, aide: 'Relie le passage sélectionné à une adresse.', f: saisirLien, actif: marqueActive(M.link), non: s => s.selection.empty ? 'Sélectionne d’abord le texte du lien' : null }), note: () => P.bouton({ t: 'Note de bas de page', r: '⌘ ⌥ F', i: I.note, aide: 'La note se place après le curseur et s’affiche au bas de la page.', f: () => saisirNote() }), si,
  }
}
const demande = (P, k, plus) => P.bouton({ t: k === 'demander' ? 'Demander à Claude…' : k === 'commenter' ? 'Commenter' : NOMS[k], r: k === 'commenter' ? '⌘ ⌥ M' : null, i: I[k === 'demander' ? 'message' : k === 'commenter' ? 'commentaire' : k], aide: AIDE[k], f: () => k === 'demander' ? demander() : agir(k), non: s => s.selection.empty ? SANS : null, ...plus })
const STYLES_COURTS = [['normal', 'Texte normal'], ['titre1', 'Chapitre'], ['titre2', 'Partie'], ['titre3', 'Section'], ['titre4', 'Sous-section'], ['titre-livre', 'Titre du livre'], ['sous-titre', 'Sous-titre'], ['chapeau', 'Chapeau'], ['encadre', 'Encadré'], ['legende', 'Légende']]
/** Les onglets du ruban. */
const lignesLegende = () => Object.entries(GENRES).map(([k, g]) => ({ t: `Légende de ${g.nom.toLowerCase()}`, f: () => refs.poserLegende(k) })), lignesListes = () => Object.entries(LISTES).map(([k, t]) => ({ t, f: () => refs.poserListe(k) }))
const lignesColler = () => { const non = vue.state.selection.empty ? 'Sélectionne d’abord un passage' : null, copier = o => () => { vue.focus(); document.execCommand(o) }; return [{ t: 'Couper', r: '⌘ X', f: copier('cut'), non }, { t: 'Copier', r: '⌘ C', f: copier('copy'), non }, { t: 'Coller', r: '⌘ V', f: () => coller(false) }, { t: 'Coller sans mise en forme', r: '⌘ ⇧ V', f: () => coller(true) }, null, { t: 'Tout sélectionner', r: '⌘ A', f: () => selectAll(vue.state, vue.dispatch) }] }
function onglets(P) {
  const F = formes(P), b = P.bouton, c = P.commande, T = 'Place le curseur dans un tableau', mot = (t, i, f, aide, plus) => b({ t, i, mot: t, f, aide, ...plus }), k = (x, m) => demande(P, x, { mot: m ?? NOMS[x] })
  const cote = (a, i, t, r) => c(t, r, I[i], aligner(a), null, 'Seuls les paragraphes s’alignent', { actif: s => alignement(s) === a }), st = ([id, t]) => b({ t: STYLES.find(s => s.id === id).nom, i: h('span', { classe: 's-' + id }, t), classe: 'st', f: () => appliquerStyle(id), actif: () => styleCourant() === id })
  const compte = h('span', { classe: 'compte-revision', title: 'Modifications à revoir', donnees: { aide: 'Position de la modification au curseur, et nombre de modifications dans le livre.' } }); compte.classList.add('toujours'); compte.rafraichir = () => { if (rub?.ici !== 'revision') return; const l = toutes(), u = uniteIci(l, vue.state.selection); compte.textContent = l.length ? `${u ? l.indexOf(u) + 1 + ' sur ' : ''}${l.length}` : 'Aucune' }
  const rien = () => toutes().length ? null : 'Aucune modification à revoir', bascule = (t, i, aide, lire, faire, m) => b({ t, i, mot: m ?? t, aide, actif: lire, f: faire })
  return [
    { cle: 'accueil', nom: 'Accueil', groupes: [
      { nom: 'Édition', rangs: [[c('Annuler', '⌘ Z', I.annuler, undo, null, 'Rien à annuler'), c('Refaire', '⌘ ⇧ Z', I.refaire, redo, null, 'Rien à refaire')], [b({ t: 'Presse-papiers', i: I.coller, aide: 'Couper, copier, coller, coller sans mise en forme.', liste: lignesColler }), b({ t: 'Reproduire la mise en forme', i: I.pinceau, aide: 'Prend la mise en forme du curseur, puis la pose sur le prochain passage sélectionné.', f: prendrePinceau, actif: () => !!pinceau })]] },
      { nom: 'Caractères', rangs: [[champTaille(P), F.grand(), F.petit(), F.effacer()], [F.gras(), F.italique(), F.souligne(), F.barre(), F.exposant(), F.indice()]] },
      { nom: 'Paragraphe', rangs: [[...F.puces(), ...F.numeros(), c('Monter d’un niveau', '⇧ Tab', I.monter, niveau(monter), 'Le point de liste passe au niveau du dessus.', 'Déjà au premier niveau, ou hors d’une liste'), c('Descendre d’un niveau', 'Tab', I.descendre, niveau(descendre), 'Le point de liste entre dans celui du dessus.', 'Il faut un point de liste au-dessus')], [cote('', 'gauche', 'Aligner à gauche', '⌘ ⇧ L'), cote('centre', 'centre', 'Centrer', '⌘ ⇧ E'), cote('droite', 'droite', 'Aligner à droite', '⌘ ⇧ R'), cote('justifie', 'justifie', 'Justifier', '⌘ ⇧ J'), b({ t: 'Citation', i: I.citation, aide: 'Met le paragraphe en retrait, avec un filet.', f: basculer(N.blockquote), actif: dans(N.blockquote) })]] },
      { nom: 'Style', classe: 'styles', rangs: [[choix('choix-style', 'Style du paragraphe', 'Un titre entre dans la table des matières.', STYLES.map(s => [s.id, s.nom]), styleCourant, appliquerStyle)], [h('div', { classe: 'galerie' }, STYLES_COURTS.map(st))]] }] },
    { cle: 'insertion', nom: 'Insertion', groupes: [
      { nom: 'Pages', rangs: [[c('Saut de page', '⌘ ⏎', I.saut, sautDePage, 'La suite commence en haut d’une nouvelle page.', 'Impossible dans un tableau', { mot: 'Saut de page' })], [mot('Ligne de séparation', I.filet, () => vue.dispatch(vue.state.tr.replaceSelectionWith(N.horizontal_rule.create()).scrollIntoView()))]] },
      { nom: 'Figures et tableaux', rangs: [[mot('Image', I.image, () => $('#fichier').click(), 'Une image de ton ordinateur. Tu peux aussi la coller ou la glisser dans le texte.')], [mot('Tableau', I.tableau, poserTableau, 'Trois colonnes et trois lignes. L’onglet Tableau apparaît ensuite.', { non: s => isInTable(s) ? 'Déjà dans un tableau' : null })]] },
      { nom: 'Liens et notes', rangs: [[Object.assign(b({ t: 'Lien', r: '⌘ K', i: I.lien, mot: 'Lien', aide: 'Relie le passage sélectionné à une adresse.', f: saisirLien, non: s => s.selection.empty ? 'Sélectionne d’abord le texte du lien' : null }))], [b({ t: 'Note de bas de page', r: '⌘ ⌥ F', i: I.note, mot: 'Note', aide: 'La note se place après le curseur et s’affiche au bas de la page.', f: () => saisirNote() })]] },
      { nom: 'Texte', rangs: [[mot('Caractères spéciaux', I.signe, caracteres, 'Guillemets, majuscules accentuées, symboles, espace insécable.')], [k('commenter', 'Commentaire'), b({ t: 'Message à Claude', r: '@c', i: I.message, mot: 'Message à Claude', aide: 'Écris ta demande après « @c », puis Entrée. Claude répond dans la marge ou agit dans le texte.', f: messageClaude })]] }] },
    { cle: 'references', nom: 'Références', groupes: [
      { nom: 'Légendes numérotées', rangs: [[b({ t: 'Légende', i: I.legende, mot: 'Légende', aide: 'Numérote une figure ou un tableau. Le numéro suit l’ordre du livre.', liste: () => lignesLegende() })], [mot('Numéroter tout', I.numeroter, () => refs.numeroter(refs.calcul().orphelins), 'Ajoute une légende numérotée à chaque image et à chaque tableau qui n’en a pas.', { non: () => refs.calcul().orphelins.length ? null : 'Chaque image et chaque tableau a déjà sa légende' })]] },
      { nom: 'Renvois', rangs: [[b({ t: 'Renvoi', r: '@r', i: I.renvoi, mot: 'Renvoi', aide: 'Écrit « figure 3 », « chapitre 2 » ou « page 41 », et se met à jour seul.', f: () => refs.saisirRenvoi() })], [mot('Renvoi à corriger', I.alerte, () => { const x = refs.casseSuivante(); if (x) { allerA(x.pos, x.pos); refs.saisirRenvoi(x.pos) } }, 'Va au prochain renvoi dont la cible a disparu.', { non: () => refs.calcul().casses.length ? null : 'Tous les renvois ont leur cible' })]] },
      { nom: 'Listes automatiques', rangs: [[mot(LISTES.figure, I.image, () => refs.poserListe('figure'), 'Numéro, titre et page de chaque figure. Se met à jour seule.'), mot(LISTES.titres, I.plan, () => refs.poserListe('titres'), 'Chapitres, parties et sections avec leur page, dans le texte du livre.')], [mot(LISTES.tableau, I.tableau, () => refs.poserListe('tableau'), 'Numéro, titre et page de chaque tableau. Se met à jour seule.'), mot('Tout voir', I.volet, () => ouvrirG('references'), 'Le volet de gauche montre les figures, les tableaux, les renvois et ce qui manque.', { actif: () => ongletG === 'references' && !document.body.classList.contains('gauche-fermee') })]] },
      { nom: 'Numéros', rangs: [[bascule('Figures par chapitre', I.numeroter, 'Figure 3.2 : la deuxième du chapitre 3. Sinon, les numéros se suivent dans tout le livre.', () => reglages.numerotation === 'chapitre', () => regler({ numerotation: reglages.numerotation === 'chapitre' ? 'continue' : 'chapitre' }))], [bascule('Numéroter les titres', I.plan, '1, 1.1, 1.1.1 devant chaque chapitre, partie et section.', () => !!reglages.titresNumerotes, () => regler({ titresNumerotes: !reglages.titresNumerotes }))]] },
      { nom: 'Notes', rangs: [[b({ t: 'Note de bas de page', r: '⌘ ⌥ F', i: I.note, mot: 'Note de bas de page', aide: 'La note se place après le curseur et s’affiche au bas de la page.', f: () => saisirNote() })]] }] },
    { cle: 'revision', nom: 'Révision', groupes: [
      { nom: 'Suivi', rangs: [[choix('suivi', 'Modifications suivies', 'Une modification suivie reste marquée jusqu’à ce que tu l’acceptes ou la refuses. Ce que tu demandes en commentaire entre tout de suite, sauf avec « Revoir avant d’appliquer les changements » ou si tu suis aussi tes modifications.', SUIVIS.map(([v, t]) => [v, 'Suivre : ' + (v === 'aucun' ? 'personne' : t.toLowerCase().replace('claude', 'Claude'))]), () => reglages.suivi, v => regler({ suivi: v }))], [choix('choix-vue', 'Affichage des modifications', 'Le texte final cache les marques sans rien accepter. Le texte d’origine montre l’état d’avant.', VUES, () => vueTexte, changerVue)]] },
      { nom: 'Parcourir', rangs: [[b({ t: 'Modification précédente', i: I.precedent, f: () => revisionVoisine(-1), non: rien }), b({ t: 'Modification suivante', i: I.suivant, f: () => revisionVoisine(1), non: rien }), compte], [mot('Volet des révisions', I.volet, () => onglet === 'revisions' && document.body.classList.contains('droite-ouverte') ? volet('droite-ouverte', false) : choisirOnglet('revisions'), 'La liste de toutes les modifications, avec des cases à cocher pour décider par groupes.', { actif: () => onglet === 'revisions' && document.body.classList.contains('droite-ouverte') })]] },
      { nom: 'Accepter ou refuser', classe: 'decider', rangs: [[b({ t: 'Accepter et passer à la suivante', r: '⌘ ⌥ A', i: I.accepter, mot: 'Accepter', classe: 'oui', aide: 'La modification au curseur devient du texte normal.', f: () => trancherIci(true), non: rien }), b({ t: 'Accepter un groupe', i: null, aide: 'Le passage sélectionné, le chapitre, celles de Claude, les tiennes, ou toutes.', liste: () => groupesRevision(true), non: rien })], [b({ t: 'Refuser et passer à la suivante', r: '⌘ ⌥ R', i: I.refuser, mot: 'Refuser', classe: 'nonn', aide: 'Le texte d’avant revient.', f: () => trancherIci(false), non: rien }), b({ t: 'Refuser un groupe', i: null, aide: 'Le passage sélectionné, le chapitre, celles de Claude, les tiennes, ou toutes.', liste: () => groupesRevision(false), non: rien })]] },
      { nom: 'Commentaires et versions', rangs: [[k('commenter', 'Commenter'), choix('cloture', 'Commentaires traités', 'Quand Claude a fait ce que tu demandais, l’échange peut se fermer seul : pour la forme seulement, toujours, ou jamais. Il reste dans les échanges terminés, avec « Remettre l’ancien texte ».', Object.entries(CLOTURES), () => reglages.cloture, v => regler({ cloture: v }))], [mot('Versions…', I.versions, voirVersions, 'Voir une version précédente du livre, y revenir, ou garder celle-ci sous un nom.')]] }] },
    { cle: 'claude', nom: 'Claude', groupes: [
      { nom: 'Réécrire le passage', rangs: [[k('corriger'), k('style'), k('raccourcir')], [k('developper'), k('simplifier'), k('demander', 'Demander…')]] },
      { nom: 'Contrôler les faits', rangs: [[k('verifier')], [k('factualiser')]] },
      { nom: 'Veille', rangs: [[choix('veille', 'Niveau de veille de Claude', 'Discret : fautes et erreurs de fait. Attentif : aussi ce qui arrêterait un lecteur. Présent : aussi des améliorations, là où tu travailles. Actif : des suggestions en direct. Tu prends ou tu écartes chacune.', Object.entries(VEILLES).map(([k, n]) => [k, 'Claude : ' + n.nom.toLowerCase()]), () => reglages.veille, async v => { await regler({ veille: v }); if (VEILLES[v].calme) choisirOnglet('suggestions') })], [b({ t: 'Types de suggestions', i: I.idee, mot: 'Types', aide: 'Clarté, style, argument, preuves, cohérence, idées : choisis ce que Claude peut suggérer.', liste: () => Object.entries(TYPES_S).map(([k, x]) => ({ t: `${x.nom} : ${x.aide}`, f: () => basculerType(k), coche: typesChoisis().includes(k) })) })]] },
      { nom: 'Pendant que tu écris', rangs: [[bascule('Correction automatique', I.corriger, 'Les fautes évidentes se corrigent seules, sans marque de suivi.', () => reglages.correction, () => regler({ correction: !reglages.correction })), mot('Voir les corrections', I.lire, voirCorrections, 'La liste des corrections faites, avec « Rétablir » pour chacune.')], [bascule('Détecteur d’erreurs', I.detecteur, 'Relit chaque paragraphe terminé, le compare aux analyses et à des sources, et surligne ce qui est contredit.', () => reglages.detecteur, () => regler({ detecteur: !reglages.detecteur }))]] },
      { nom: 'Le livre', rangs: [[mot('Consignes du livre', I.consignes, reglerLivre, 'Thèse, lecteurs et voix : Claude les relit à chaque demande.')], [b({ t: 'Message à Claude', r: '@c', i: I.message, mot: 'Message à Claude', aide: 'Écris ta demande après « @c », puis Entrée.', f: messageClaude })]] },
      { nom: 'Modèle par défaut', rangs: [[choix('modele-defaut', 'Modèle par défaut des réponses', 'Pour toutes les réponses à venir. Au cas par cas : choisis-en un autre dans la barre du passage, sur une carte, ou écris « @c opus : ta demande ».', Object.keys(MODELES).map(k => [k, nomModele(k)]), modeleDefaut, k => regler({ modele: k }))]] }] },
    { cle: 'affichage', nom: 'Affichage', groupes: [
      { nom: 'Texte', rangs: [[b({ t: 'Pages de livre, 16 × 24 cm', i: I.pages, mot: 'Pages de livre', aide: 'Le livre page par page, avec numéros et notes au bas de la page.', f: () => afficher({ pages: true }), actif: enPages, non: () => petit.matches ? 'Écran trop étroit : le texte reste continu' : null }), b({ t: 'Texte continu, sans pages', i: I.continu, mot: 'Texte continu', f: () => afficher({ pages: false }), actif: () => !enPages() })], [bascule('Chapitre en haut de page', I.chapitre, 'Chaque chapitre commence une nouvelle page.', () => reglages.chapitres, () => regler({ chapitres: !reglages.chapitres }))]] },
      { nom: 'Volets', rangs: [[bascule('Table des matières', I.plan, 'Affiche ou masque le volet. Son bord se fait glisser pour l’élargir.', () => !document.body.classList.contains('gauche-fermee'), voletGauche), mot('Largeurs d’origine', I.largeurs, largeursOrigine, 'Rend aux deux volets leur largeur de départ.', { non: () => petit.matches || !(prefs.lg || prefs.ld) ? 'Les volets ont leur largeur d’origine' : null })], [bascule('Volet de Claude', I.volet, null, () => document.body.classList.contains('droite-ouverte'), () => volet('droite-ouverte', !document.body.classList.contains('droite-ouverte')))]] },
      { nom: 'Lecture', rangs: [[b({ t: 'Mode concentration', r: '⌘ ⇧ F', i: I.concentration, mot: 'Concentration', aide: 'Cache le ruban et les volets.', f: concentrer })], [mot('Lire le livre', I.lire, () => open(base() + 'lecture', '_blank', 'noopener'), 'La version à lire, dans un autre onglet.')]] },
      { nom: 'Mise en page', rangs: [[mot('Tailles du livre…', I.tailles, reglerTailles, 'La taille de chaque style, pour tout le livre.')], [b({ t: 'Imprimer ou enregistrer en PDF', r: '⌘ P', i: I.consignes, mot: 'Imprimer ou PDF', f: imprimer })]] }] },
    { cle: 'tableau', nom: 'Tableau', si: () => !!vue && isInTable(vue.state), groupes: [
      { nom: 'Lignes', rangs: [[c('Ligne au-dessus', null, I.dessus, addRowBefore, null, T, { mot: 'Au-dessus' }), c('Ligne en dessous', null, I.dessous, addRowAfter, null, T, { mot: 'En dessous' })], [c('Supprimer la ligne', null, I.otligne, deleteRow, null, T, { mot: 'Supprimer' }), c('Première ligne en titre', null, I.entete, toggleHeaderRow, 'La première ligne se répète en haut de chaque page.', T, { mot: 'Titre' })]] },
      { nom: 'Colonnes', rangs: [[c('Colonne à gauche', null, I.avant, addColumnBefore, null, T, { mot: 'À gauche' }), c('Colonne à droite', null, I.apres, addColumnAfter, null, T, { mot: 'À droite' })], [c('Supprimer la colonne', null, I.otcolonne, deleteColumn, null, T, { mot: 'Supprimer' })]] },
      { nom: 'Cellules', rangs: [[c('Fusionner les cellules', null, I.fusion, mergeCells, null, 'Sélectionne plusieurs cellules', { mot: 'Fusionner' })], [c('Séparer la cellule', null, I.separer, splitCell, null, 'Place le curseur dans une cellule fusionnée', { mot: 'Séparer' })]] },
      { nom: 'Tableau', rangs: [[c('Supprimer le tableau', null, I.ottableau, deleteTable, null, T, { mot: 'Supprimer' })]] }] },
  ]
}
/** À droite des onglets : ce qui sert dans tous les onglets. */
const accesRapides = P => [h('button', { id: 'vue-active', hidden: true, title: 'Revenir à l’affichage avec les marques', onclick: () => changerVue('marques') }), P.bouton({ t: 'Rechercher', r: '⌘ F', i: I.loupe, f: () => setTimeout(() => chercherDans(false)) }), choix('zoom', 'Zoom', 'Change la taille à l’écran seulement, pas celle du livre.', ZOOMS().map(z => [z, z === 'ajuste' ? 'Ajusté' : `${z} %`]), () => prefs.zoom, v => afficher({ zoom: v === 'ajuste' ? v : +v }))]
/** La barre au-dessus d'une sélection : mise en forme, Claude, puis les modifications suivies s'il y en a. */
function barreSelection(P) {
  const F = formes(P), k = (x, m) => demande(P, x, { mot: m ?? NOMS[x], i: null }), plus = P.bouton({ t: 'Autres demandes à Claude', i: null, mot: 'Plus', aide: 'Raccourcir, développer, simplifier.', liste: () => ['raccourcir', 'developper', 'simplifier'].map(x => ({ t: NOMS[x], f: () => agir(x) })) })
  const style = P.bouton({ t: 'Style du paragraphe', i: null, mot: 'Style', liste: () => STYLES.map(s => ({ t: s.nom, f: () => appliquerStyle(s.id), coche: styleCourant() === s.id, choix: true })) }); const s = style.rafraichir; style.rafraichir = () => { s(); style.querySelector('span').textContent = STYLES_COURTS.find(x => x[0] === styleCourant())?.[1] ?? 'Style' }
  const dedans = oui => () => { const x = selection(); if (x) trancherUnites(dansPassage(toutes(), x.de, x.a), oui) }
  return [h('div', { classe: 'rang' }, F.gras(), F.italique(), F.souligne(), h('hr'), champTaille(P), F.grand(), F.petit(), h('hr'), style, h('hr'), ...F.puces(), ...F.numeros(), h('hr'), F.lien(), F.note(), F.effacer()),
    h('div', { classe: 'rang' }, k('corriger'), k('style'), k('verifier'), k('factualiser'), plus, k('demander', 'Demander…'), choixModele('bulle'), h('hr'), k('commenter', 'Commenter')),
    h('div', { classe: 'rang', id: 'bulle-revision', hidden: true }, h('span', { id: 'bulle-nombre' }), P.bouton({ t: 'Accepter les modifications du passage', i: I.accepter, mot: 'Accepter', f: dedans(true) }), P.bouton({ t: 'Refuser les modifications du passage', i: I.refuser, mot: 'Refuser', f: dedans(false) }))]
}
function batir() {
  const P = piecesUI = pieces(h, icone, { etat: () => vue.state, faire: f => { vue.focus(); f?.(vue.state, vue.dispatch, vue); majOutils() } })
  $('#atelier').replaceChildren(
    h('header', { id: 'haut' }, (rub = ruban(h, onglets(P), { memoire: memoireRuban, retenir: m => { try { localStorage.setItem('atelier-ruban', JSON.stringify(m)) } catch {} }, plus: accesRapides(P),
      debut: [h('button', { classe: 'volet', title: 'Table des matières', 'aria-label': 'Table des matières', onclick: voletGauche }, icone(I.plan)), h('h1', { title: D.titre }, D.titre), barreDeMenus(h, menus(), { ouvrir: cacherBulle, rendre: f => { vue.focus(); f?.(); majOutils() } })],
      fin: [h('button', { id: 'quitter-concentre', onclick: concentrer }, 'Quitter la concentration'), h('span', { id: 'synchro' }), h('button', { id: 'claude', onclick: voirClaude, donnees: { aide: 'Ce que Claude fait en ce moment. Un clic montre le détail.' } }),
        h('button', { classe: 'volet', title: 'Échanges, alertes et révisions', 'aria-label': 'Échanges, alertes et révisions', onclick: () => volet('droite-ouverte', !document.body.classList.contains('droite-ouverte')) }, icone(I.volet))] })).racine),
    h('nav', { id: 'gauche', 'aria-label': 'Navigation dans le livre' }, h('div', { classe: 'onglets' }, Object.entries(ONGLETS_G).map(([k, [t, titre, aide]]) => h('button', { classe: k === 'plan' ? 'actif' : '', donnees: { onglet: k, titre, aide }, onclick: () => ouvrirG(k) }, t)), fermeur('g', 'la table des matières')), h('div', { id: 'navigation' }), h('p', { id: 'compte' }), poignee(h, 'g', reglageVolet('de gauche'))),
    h('main', { id: 'zone' }, h('div', { classe: 'page', id: 'page' })),
    h('div', { id: 'recherche', role: 'search', hidden: true, onkeydown: e => { if (e.key === 'Escape') { e.preventDefault(); finirRecherche() } else if (e.key === 'Enter' && e.target.id === 'cherche') { e.preventDefault(); montrerTrouve(e.shiftKey ? -1 : 1) } else if (e.key === 'Enter' && e.target.id === 'remplace') { e.preventDefault(); remplacerTrouve(false) } } },
      h('div', {}, h('input', { id: 'cherche', type: 'text', placeholder: 'Rechercher', 'aria-label': 'Rechercher', autocomplete: 'off', spellcheck: 'false', oninput: () => lancerRecherche() }), h('span', { id: 'trouves', role: 'status' }), h('button', { classe: 'rond', title: 'Précédent (⇧ ⏎)', 'aria-label': 'Précédent', onclick: () => montrerTrouve(-1) }, '‹'), h('button', { classe: 'rond', title: 'Suivant (⏎)', 'aria-label': 'Suivant', onclick: () => montrerTrouve(1) }, '›'), h('button', { id: 'casse', title: 'Respecter les majuscules', 'aria-label': 'Respecter les majuscules', 'aria-pressed': 'false', onclick: e => { const b = e.currentTarget; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); lancerRecherche() } }, 'Aa'), h('button', { classe: 'lien', onclick: () => { $('#recherche').classList.toggle('complet'); $('#remplace').focus() } }, 'Remplacer'), h('button', { classe: 'rond', 'aria-label': 'Fermer la recherche', onclick: finirRecherche }, '×')),
      h('div', { classe: 'remplacement' }, h('input', { id: 'remplace', type: 'text', placeholder: 'Remplacer par', 'aria-label': 'Remplacer par', autocomplete: 'off' }), h('button', { onclick: () => remplacerTrouve(false) }, 'Remplacer'), h('button', { onclick: () => remplacerTrouve(true) }, 'Tout remplacer'))),
    h('aside', { id: 'droite', 'aria-label': 'Échanges avec Claude' }, h('div', { classe: 'onglets', id: 'onglets' }, [['fils', 'Échanges'], ['alertes', 'Alertes'], ['suggestions', 'Suggestions'], ['revisions', 'Révisions']].map(([k, t]) => h('button', { donnees: { o: k }, onclick: () => choisirOnglet(k) }, t, h('i'))), fermeur('d', 'le volet de Claude')), h('div', { id: 'cartes' }), poignee(h, 'd', reglageVolet('de Claude'))),
    languette('g', 'la table des matières', voletGauche), languette('d', 'le volet de Claude', () => volet('droite-ouverte', true)),
    h('div', { id: 'bulle', hidden: true, role: 'toolbar', 'aria-label': 'Outils du passage sélectionné', onmousedown: e => { if (!e.target.closest('input,select')) e.preventDefault() } }, barreSelection(P)), h('div', { id: 'survol', hidden: true }), h('div', { id: 'avis', hidden: true, role: 'status' }), h('input', { type: 'file', id: 'fichier', accept: 'image/png,image/jpeg,image/gif,image/webp', hidden: true, onchange: e => { if (e.target.files[0]) poserImage(e.target.files[0]); e.target.value = '' } }))
}

// --- éditeur ----------------------------------------------------------------------------------------------------------
/** Ce qui est collé arrive sans révisions : les suppressions en attente disparaissent, les insertions deviennent du texte. */
function nettoyerColle(t) {
  const f = frag => { const l = []; frag.forEach(n => { if (n.marks.some(m => m.type.name === 'deletion')) return; const m = n.marks.filter(x => !['insertion', 'modification'].includes(x.type.name)); l.push(n.isText ? schema.text(n.text.replace(/\u200b/g, '') || ' ', m) : n.copy(f(n.content)).mark(m)) }); return Fragment.from(l) }
  return new Slice(f(t.content), t.openStart, t.openEnd)
}
const regles = inputRules({ rules: [wrappingInputRule(/^\s*[-*•]\s$/, N.bullet_list), wrappingInputRule(/^(\d+)\.\s$/, N.ordered_list, m => ({ order: +m[1] }), (m, n) => n.childCount + n.attrs.order === +m[1]), wrappingInputRule(/^\s*>\s$/, N.blockquote), textblockTypeInputRule(/^(#{1,4})\s$/, N.heading, m => ({ level: m[1].length })), new InputRule(/\.\.\.$/, '…'), new InputRule(/ ([:;?!»%€])$/, (e, m, de, a) => e.tr.insertText('\u00a0' + m[1], de, a)), new InputRule(/« $/, '«\u00a0'), new InputRule(/(?:^|[\s(«\u00a0])@r\s$/, (e, m, de, a) => { setTimeout(() => refs.saisirRenvoi()); return e.tr.delete(a - 2, a) })] })
const mk = { Backspace: oterSaut, 'Mod-Enter': sautDePage, 'Mod-Shift-x': toggleMark(M.strike), 'Mod-Shift-l': aligner(''), 'Mod-Shift-e': aligner('centre'), 'Mod-Shift-r': aligner('droite'), 'Mod-Shift-j': aligner('justifie'), 'Mod-Shift-7': basculer(N.ordered_list), 'Mod-Shift-8': basculer(N.bullet_list), 'Mod-Alt-f': () => { saisirNote(); return true }, 'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo, 'Mod-b': toggleMark(M.strong), 'Mod-i': toggleMark(M.em), 'Mod-u': toggleMark(M.underline), 'Mod-k': () => { saisirLien(); return true }, 'Mod-Alt-m': () => { agir('commenter'); return true }, Enter: chainCommands(splitListItemKeepMarks(N.list_item), newlineInCode, createParagraphNear, liftEmptyBlock, couper, (s, d) => (s.selection.$from.parent.type === N.heading ? splitBlock : splitBlockKeepMarks)(s, d)), 'Mod-Alt-ArrowUp': plusGrand, 'Mod-Alt-ArrowDown': plusPetit, 'Mod->': plusGrand, 'Mod-<': plusPetit, 'Mod-Alt-a': () => { trancherIci(true); return true }, 'Mod-Alt-r': () => { trancherIci(false); return true }, Tab: chainCommands(goToNextCell(1), niveau(descendre), dansListe), 'Shift-Tab': chainCommands(goToNextCell(-1), niveau(monter), liftListItem(N.list_item)), 'Shift-Enter': chainCommands(exitCode, (s, d) => { d?.(s.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true }), 'Mod-Alt-0': styler({ id: 'normal' }) }
for (let i = 1; i <= 4; i++) mk['Mod-Alt-' + i] = styler({ niveau: i })

/** Le numéro ou la puce d'un point prend la taille de son premier texte. */
const vuePoint = n => { const dom = document.createElement('li'), poser = x => { const t = tailleDuPoint(x); t ? dom.style.setProperty('--t', t) : dom.removeAttribute('style') }; poser(n); return { dom, contentDOM: dom, update: x => { if (x.type !== n.type) return false; poser(x); return true }, ignoreMutation: m => m.type === 'attributes' && m.target === dom } }
// Un repère ou une alerte peut allonger une ligne ; les ancres temporaires, elles, ne se voient pas.
const changeLaPlace = m => !!m && (m.poser?.some(x => x.f.type !== 'temp') || m.oter?.some(x => !x.startsWith('temp-')))
function ouvrirEditeur() {
  let mV; const apres = () => { clearTimeout(mV); mV = setTimeout(() => { majPastilles(); if (onglet === 'revisions') dessinerDroite(); compter() }, 250) }
  const distribuer = withSuggestChanges(function (tr) {
    const avant = this.state, tue = muette === cleSel(); this.updateState(avant.apply(tr)); if (tue && tr.docChanged) muette = cleSel()
    if (tr.docChanged && tr.getMeta('rebased') === undefined) refs.surveiller(avant.doc, this.state.doc)
    if (tr.docChanged || changeLaPlace(tr.getMeta(cleA))) planifierPages(); if (tr.docChanged) { synchro?.envoyer(); apres() } if (tr.selectionSet) majCompte(); if (tr.docChanged || tr.selectionSet) { noterPosition(); requestAnimationFrame(() => { placerBulle(); majOutils() }); if (!tr.docChanged) { clearTimeout(ouvrirEditeur.m); ouvrirEditeur.m = setTimeout(dessinerGauche, 150) } }
  }, () => idRevision('a'))
  vue = new EditorView($('#page'), {
    state: EditorState.create({ doc: schema.nodeFromJSON(D.doc), plugins: [annotations(D.fils), greffonPages(), greffonReferences({ options: () => reglages, pages: enPages }), recherche(), appelC(envoyerAppel), regles, keymap(mk), keymap(baseKeymap), columnResizing({ cellMinWidth: 60 }), tableEditing(), dropCursor({ color: '#245b59', width: 2 }), gapCursor(), history({ newGroupDelay: 700 }), suggestChanges(), greffon(D.version)] }),
    dispatchTransaction: distribuer, transformPastedHTML: t => { const avis = avisCollage(t); if (avis) dire(avis); return nettoyerHtml(t) }, transformPasted: (t, v) => sansDoublon(nettoyerColle(t), v.state.doc, !!v.dragging?.move), ...pressePapiers(() => vue.state, () => reglages), attributes: { spellcheck: 'true', lang: 'fr', 'aria-label': 'Texte du livre' }, scrollThreshold: 60, nodeViews: { list_item: vuePoint, liste_auto: vueListe(h, p => refs.aller(p)) }, scrollMargin: 90,
    // Dictée et accents ne passent pas par les touches ordinaires : même règle pour eux.
    handleKeyDown: (v, e) => { if (e.key === 'Dead') ecrireDessous(v, ''); return false },
    handleDOMEvents: { beforeinput: (v, e) => { if (!/^insert(Text|ReplacementText|FromDictation)$/.test(e.inputType) || !e.data || e.isComposing || !ecrireDessous(v, e.data)) return false; e.preventDefault(); return true }, mousedown: () => { souris = true; muette = null; cacherBulle(); return false }, blur: () => { setTimeout(() => { if (!vue.hasFocus() && !dansBulle()) cacherBulle() }, 120); return false } },
    handleTextInput: (v, de, a, texte) => ecrireDessous(v, texte),
    handleClickOn: (v, pos, n, np, e) => { if (n.type === N.footnote) { saisirNote(np); return true } if (n.type === N.renvoi) { montrerRenvoi(v.nodeDOM(np)); return false } const c = e.target.closest?.('.fil,.repere,.fil-suggestion'); if (c && c.dataset.fil) { choisirOnglet(c.matches('.fil-suggestion') ? 'suggestions' : 'fils'); choisir(c.dataset.fil, false) } return false },
    handlePaste: (v, e) => { const f = [...(e.clipboardData?.files ?? [])].find(x => /^image\//.test(x.type)); if (f && !e.clipboardData.getData('text/html')) { poserImage(f); return true } return false },
    handleDrop: (v, e) => { const f = [...(e.dataTransfer?.files ?? [])].find(x => /^image\//.test(x.type)); if (f) { poserImage(f); return true } return false },
  })
  mise = new Pagination({ vue, page: $('#page'), zone: zone(), options: () => ({ pages: enPages(), chapitres: !!reglages.chapitres, tailles: JSON.stringify(tailles()) }) }); mise.auBout = () => { const p = vue.state.doc.content.size; vue.dispatch(vue.state.tr.setSelection(TextSelection.near(vue.state.doc.resolve(p), -1))); vue.focus() }
  vue.dom.addEventListener('load', () => planifierPages(), true); new ResizeObserver(() => { if (zone().clientWidth !== largeurZone && !document.body.classList.contains('glisse')) ajuster() }).observe(zone()); petit.addEventListener('change', () => { ajuster(); majOutils() })
  const mac = /Mac|iP/.test(navigator.platform); addEventListener('keydown', e => {
    if (e.key === 'Escape' && !e.target.closest?.('.menus,#recherche') && document.body.classList.contains('concentre') && !document.querySelector('dialog[open]')) return concentrer()
    if (!(mac ? e.metaKey : e.ctrlKey) || document.querySelector('dialog[open]')) return; const k = e.key.toLowerCase(), f = e.altKey ? null : k === '/' ? raccourcis : e.shiftKey ? { h: () => chercherDans(true), f: concentrer }[k] : { f: () => chercherDans(false), p: imprimer, s: () => dire('Tout est enregistré au fur et à mesure.') }[k]
    if (f) { e.preventDefault(); f() }
  })
  addEventListener('mouseup', () => { souris = false; setTimeout(() => { if (pinceau) poserPinceau(); placerBulle() }, 10) }); zone().addEventListener('scroll', () => { cacherSurvol(); placerBulle(); noterPosition() }, { passive: true }); $('#atelier').addEventListener('mouseover', surSurvol)
}
let nMots = 0; const pagesEstimees = n => Math.max(1, Math.round(n / 330))
const compter = () => { nMots = blocs(vue.state.doc).reduce((s, b) => s + motsDe(b), 0); majCompte() }
function majCompte() { const n = nombrePages(vue.state), t = francais(enPages() && n ? `Page ${pageDe(vue.state, vue.state.selection.head)} sur ${n} · ${pluriel(nMots, 'mot')}` : `${pluriel(nMots, 'mot')}, environ ${pluriel(pagesEstimees(nMots), 'page')}`), c = $('#compte'); if (c.textContent !== t) c.textContent = t }

async function demarrer() {
  if (document.body.dataset.mention) document.documentElement.style.setProperty('--mention', JSON.stringify(document.body.dataset.mention))
  try { D = await appel('document') } catch (e) { return $('#atelier').replaceChildren(h('p', { classe: 'ouverture' }, e.name === 'SessionExpiree' || /expirée/.test(e.message) ? h('a', { href: base() }, 'Session expirée : se reconnecter') : 'Le livre ne s’ouvre pas : ' + e.message)) }
  fils = new Map(D.fils.map(f => [f.id, f])); reglages = D.reglages; etatIa = D.ia; batir(); bullesAide(h); ouvrirEditeur()
  synchro = new Synchro({ vue, sansBouger, etat: direSynchro, evenement: (t, o) => {
    if (t === 'fil') sansBouger(() => recevoirFil(o)); // une marque posée ou retirée plus haut décale aussi le texte
    else if (t === 'reglages') { reglages = o; appliquerReglages() } else if (t === 'ia') { const a = JSON.stringify(etatIa.actifs); etatIa = o; direIa(); if (a !== JSON.stringify(o.actifs)) dessinerDroite() } else if (t === 'bonjour' && o.programme !== D.programme) { if (!synchro.enAttente) location.reload() }
  } }); synchro.maj = Math.max(0, ...D.fils.map(f => f.maj ?? 0))
  if (innerWidth > 1100 && !prefs.sans_d) document.body.classList.add('droite-ouverte'); if (innerWidth <= 900 || prefs.sans_g) document.body.classList.add('gauche-fermee'); poserLargeurs(); addEventListener('resize', poserLargeurs)
  appliquerReglages(); ajuster(true); majPastilles(); majOutils(); compter(); retablirPosition(D.position); synchro.ouvrir(); carnet(true)
  try { const s = JSON.parse(localStorage.getItem('atelier-secours') ?? 'null'); if (s?.texte && !blocs(vue.state.doc).some(b => b.texte.includes(s.texte.trim().slice(0, 200)))) { const t = h('textarea', { rows: 8, readonly: true }); t.value = s.texte; fenetre('Texte retrouvé', [h('p', {}, `Ce passage du ${new Date(s.t).toLocaleString('fr-BE')} n’avait pas été confirmé par le serveur. Copie-le s’il manque dans le livre.`), t], [['C’est noté', () => localStorage.removeItem('atelier-secours'), true]]) } else localStorage.removeItem('atelier-secours') } catch {}
  addEventListener('beforeunload', e => { if (synchro.enAttente) { e.preventDefault(); e.returnValue = '' } })
  addEventListener('online', () => synchro.verifier()); document.addEventListener('visibilitychange', () => { if (!document.hidden && !synchro.lie) synchro.verifier() })
  if (location.hostname === '127.0.0.1') window.atelier = { vue, synchro, fils, zone }
}
demarrer()
