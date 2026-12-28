// Numéros des figures, des tableaux et des titres, renvois et listes : tout se calcule d'après l'ordre du texte, rien n'est écrit en dur.
// Une cible garde un repère permanent (attribut « ref ») ; un renvoi garde ce repère et la forme choisie.
import { aspect, chiffre } from './formats.mjs'

export const GENRES = { figure: { nom: 'Figure', liste: 'Liste des illustrations' }, tableau: { nom: 'Tableau', liste: 'Liste des tableaux' } }
const TITRES = ['', 'chapitre', 'partie', 'section', 'sous-section']
/** Formes d'un renvoi. */
export const FORMES = {
  nom: { nom: 'Nom et numéro', exemple: 'figure 3' }, numero: { nom: 'Numéro seul', exemple: '3' }, titre: { nom: 'Titre seul', exemple: 'Emploi par région' },
  complet: { nom: 'Nom, numéro et titre', exemple: 'figure 3, Emploi par région' }, page: { nom: 'Page', exemple: 'page 12' }, sens: { nom: 'Plus haut ou plus bas', exemple: 'plus bas' },
}
export const LISTES = { figure: GENRES.figure.liste, tableau: GENRES.tableau.liste, titres: 'Table des matières' }
export const refSure = v => typeof v === 'string' && /^[a-z0-9]{0,16}$/.test(v)
export const nouvelleRef = () => 'r' + Array.from({ length: 9 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join('')

const supprime = n => n.marks.some(m => m.type.name === 'deletion')
const TEXTES = new WeakMap()
/** Texte d'un titre ou d'une légende, sans les passages supprimés, les notes ni les renvois. */
const texteDe = n => { let t = TEXTES.get(n); if (t === undefined) { t = ''; n.forEach(e => { if (!supprime(e)) t += e.isText ? e.text : e.type.name === 'hard_break' ? ' ' : '' }); TEXTES.set(n, t = t.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim()) } return t }
const CALCULS = new WeakMap()
/** Toutes les cibles dans l'ordre du texte : { genre, numero, nom, texte, pos, ref }, et les renvois avec leur cible. */
export function cibles(doc, { numerotation = 'continue', titresNumerotes = false } = {}) {
  const cle = numerotation + titresNumerotes; let c = CALCULS.get(doc); if (!c) CALCULS.set(doc, c = {}); if (c[cle]) return c[cle]
  const r = { titres: [], figures: [], tableaux: [], points: [], paragraphes: [], renvois: [], listes: [], orphelins: [], parRef: new Map() }, rangs = [0, 0, 0, 0, 0], n = { figure: 0, tableau: 0 }, pile = []
  let precedent = null
  // Un repère en double (un paragraphe coupé en deux) reste au premier morceau qui a du texte.
  const retenir = (x, l) => { l?.push(x); const d = x.ref && r.parRef.get(x.ref); if (x.ref && (!d || (!d.texte && !d.numero && x.texte))) r.parRef.set(x.ref, x); return x }
  const texte = (e, pos) => {
    const ref = e.attrs.ref ?? '', t = texteDe(e)
    if (e.type.name === 'heading') {
      const v = e.attrs.level; let numero = ''
      if (t) { rangs[v]++; rangs.fill(0, v + 1); if (v === 1) n.chapitre = rangs[1]; if (titresNumerotes) numero = rangs.slice(1, v + 1).filter((x, i) => x || i === v - 1).join('.'); if (v === 1 && numerotation === 'chapitre') n.figure = n.tableau = 0 }
      if (t || ref) retenir({ genre: 'titre', niveau: v, numero, nom: numero && `${TITRES[v]} ${numero}`, texte: t, pos, fin: pos + e.nodeSize, ref }, t ? r.titres : null)
    } else if (e.attrs.genre) {
      const g = e.attrs.genre, numero = (numerotation === 'chapitre' && n.chapitre ? n.chapitre + '.' : '') + ++n[g]
      retenir({ genre: g, numero, rang: n[g], nom: `${GENRES[g].nom.toLowerCase()} ${numero}`, texte: t, pos, fin: pos + e.nodeSize, ref }, g === 'figure' ? r.figures : r.tableaux)
    } else {
      const p = pile.at(-1); if (p?.premier && p.numero) { p.premier = false; retenir({ genre: 'point', numero: p.numero, nom: 'point ' + p.numero, texte: t, pos, fin: pos + e.nodeSize, ref }, t ? r.points : null) } else if (t || ref) retenir({ genre: 'paragraphe', numero: '', nom: '', texte: t, pos, fin: pos + e.nodeSize, ref, style: e.attrs.style }, t ? r.paragraphes : null)
    }
    e.forEach((x, d) => { if (x.type.name === 'renvoi' && !supprime(x)) r.renvois.push({ pos: pos + 1 + d, cible: x.attrs.cible, forme: x.attrs.forme, dans: pos, debut: debutDePhrase(e, d) }) })
  }
  // Une image ou un tableau sans légende numérotée juste avant ou juste après : à proposer à l'auteur.
  const objet = (e, pos, avant, apres) => { const g = e.type.name === 'image' ? 'figure' : 'tableau', a = [avant, apres].some(x => x?.type.name === 'paragraph' && x.attrs.genre === g); if (!a) r.orphelins.push({ genre: g, pos, taille: e.nodeSize, alt: e.attrs.alt ?? '' }) }
  const visiter = (e, pos) => {
    let rang = 0
    e.forEach((x, d, i) => {
      const p = pos + d; if (supprime(x)) return
      const nom = x.type.name
      if (nom === 'image' || nom === 'table') objet(x, p, i ? e.child(i - 1) : null, i + 1 < e.childCount ? e.child(i + 1) : null)
      if (nom === 'liste_auto') r.listes.push({ pos: p, genre: x.attrs.genre })
      if (x.isTextblock) return texte(x, p); if (x.isLeaf) return
      if (nom === 'ordered_list' || nom === 'bullet_list') { pile.push({ genre: nom, modele: x.attrs.modele, order: x.attrs.order ?? 1, rang: 0 }); visiter(x, p + 1); pile.pop(); return }
      if (nom === 'list_item') { const l = pile.at(-1); l.rang = l.order + rang++; l.premier = true; l.numero = numeroDuPoint(pile); visiter(x, p + 1); l.numero = ''; return }
      visiter(x, p + 1)
    })
  }
  visiter(doc, 0)
  for (const x of r.renvois) x.vers = r.parRef.get(x.cible) ?? null
  r.casses = r.renvois.filter(x => !x.vers); return c[cle] = r
}
function numeroDuPoint(pile) {
  const ici = pile.at(-1); if (ici.genre !== 'ordered_list') return ''
  const a = aspect(pile); if (a.cumul) return pile.filter(x => x.genre === 'ordered_list').map(x => x.rang).join('.')
  return chiffre(a.numero, ici.rang)
}
/** Un renvoi en tête de phrase prend une majuscule. */
function debutDePhrase(bloc, d) { let t = ''; bloc.forEach((e, o) => { if (o < d && !supprime(e)) t += e.isText ? e.text : e.type.name === 'footnote' ? '' : 'x' }); return /(^|[.!?…]["»”)]?)\s*[«“("]?\s*$/u.test(t.replace(/\u200b/g, '')) }
/** Formes possibles pour une cible ; une forme absente dit pourquoi. */
export function formesDe(x) {
  const numero = !x.numero && (x.genre === 'titre' ? 'Les titres ne sont pas numérotés : active « Numéroter les titres »' : 'Ce paragraphe n’a pas de numéro'), titre = (x.genre === 'point' || x.genre === 'paragraphe') ? 'Un paragraphe n’a pas de titre' : !x.texte && 'Cette légende est vide'
  return { nom: numero, numero, titre, complet: numero || titre, page: false, sens: false }
}
/** Ce qu'un renvoi écrit, en morceaux : { t, champ }. champ dit d'où vient le morceau, pour les champs de Word :
 *  n « Figure 3 », c le numéro seul, t le titre, r le numéro d'un point, p la page.
 *  pages : rend la page d'une position, ou rien si les pages ne sont pas connues. */
export function morceaux(x, pages) {
  const v = x.vers; if (!v) return [{ t: 'renvoi à corriger' }]
  const sens = [{ t: v.pos <= x.pos ? 'plus haut' : 'plus bas' }], libre = v.genre === 'point' || v.genre === 'paragraphe', titre = libre || !v.texte ? null : { t: v.texte, champ: 't' }
  const numero = v.numero && { t: v.numero, champ: v.genre === 'point' ? 'r' : 'c' }, nom = numero && (GENRES[v.genre] ? [{ t: v.nom, champ: 'n' }] : [{ t: v.nom.slice(0, -v.numero.length) }, numero])
  const l = { nom, numero: numero && [numero], titre: titre && [titre], complet: nom && [...nom, ...(titre ? [{ t: ', ' }, titre] : [])], page: (n => n ? [{ t: 'page ' }, { t: String(n), champ: 'p' }] : sens)(pages?.(v.pos)), sens }[x.forme] || (titre ? [titre] : nom || sens)
  return x.debut && l[0].champ !== 't' && l[0].champ !== 'r' ? [{ ...l[0], t: l[0].t.charAt(0).toUpperCase() + l[0].t.slice(1) }, ...l.slice(1)] : l
}
export const texteRenvoi = (x, pages) => morceaux(x, pages).map(m => m.t).join('')
/** Lignes d'une liste automatique : figures, tableaux ou titres. */
export const lignesListe = (c, genre) => genre === 'titres' ? c.titres.filter(t => t.niveau <= 3).map(t => ({ ...t, avant: t.numero })) : (genre === 'figure' ? c.figures : c.tableaux).map(t => ({ ...t, niveau: 1, avant: `${GENRES[genre].nom} ${t.numero}` }))
