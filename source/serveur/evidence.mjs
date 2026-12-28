// Ce qui compte comme une faute évidente. Claude repère les fautes ; ce fichier décide lesquelles entrent dans le
// texte sans suivi. Au moindre doute, la réponse est non : le texte de l'auteur ne change pas.
import { differences } from '../commun/edition.mjs'

export const lev = (a, b) => { const d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t } } return d[b.length] }
export const plat = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Même texte aux formes d'apostrophe et d'espace près. */
const uni = t => t.replace(/[’‘ʼ]/g, "'").replace(/[\u00a0\u202f\u2009]/g, ' ')
const motsDans = t => t.match(/\p{L}+/gu) ?? []
const signes = t => uni(t).replace(/[\p{L}\s'-]/gu, '').replace(/([,;:])\1+/g, '$1')
const lettre = c => !!c && /[\p{L}\p{N}]/u.test(c)

// Abréviations de frappe : la forme longue ne fait aucun doute.
const ABREGES = { bcp: ['beaucoup'], bcoup: ['beaucoup'], pr: ['pour'], ds: ['dans'], dc: ['donc'], pq: ['pourquoi'], pcq: ['parce que'], tjs: ['toujours'], tjrs: ['toujours'], mnt: ['maintenant'], mtn: ['maintenant'], qq: ['quelque', 'quelques'], qqs: ['quelques'], qqn: ['quelqu un'], qqch: ['quelque chose'], ts: ['tous'], tt: ['tout'], ttes: ['toutes'], vs: ['vous'], ns: ['nous'], svt: ['souvent'], càd: ['c est à dire'], cad: ['c est à dire'], c: ['c est'], j: ['j ai'], ya: ['il y a', 'y a'] }
const VERBES = [['est', 'sont'], ['a', 'ont'], ['va', 'vont'], ['fait', 'font'], ['peut', 'peuvent'], ['veut', 'veulent'], ['doit', 'doivent'], ['vient', 'viennent'], ['tient', 'tiennent'], ['prend', 'prennent'], ['aura', 'auront'], ['sera', 'seront'], ['soit', 'soient']]
const NEGATION = new Set(['ne', 'n', 'pas', 'jamais', 'aucun', 'aucune', 'sans', 'non', 'plus', 'moins', 'rien', 'personne', 'ni', 'guere', 'nul', 'nulle'])
const REPETES = new Set(['nous', 'vous', 'tres', 'non', 'oui', 'si', 'bien', 'plus', 'toujours', 'jamais', 'encore'])
// Majuscule laissée au choix de l'auteur.
const INSTITUTIONS = new Set(['etat', 'etats', 'region', 'regions', 'gouvernement', 'parlement', 'ministre', 'communaute', 'province', 'commune', 'commission', 'conseil', 'federation', 'administration', 'nord', 'sud', 'est', 'ouest', 'histoire', 'nation', 'pays'])
const LANGUE = /(?:«[^»]*(?:»|$))|(?:“[^”]*(?:”|$))|(?:"[^"]*(?:"|$))|(?:\S*(?:https?:\/\/|www\.|@)\S*)|(?:\b[\w-]+\.(?:be|com|org|eu|fr|net|html?|pdf)\b\S*)/giu
/** Passages auxquels on ne touche jamais : citations entre guillemets et adresses. */
export const intouchables = t => [...t.matchAll(LANGUE)].map(m => [m.index, m.index + m[0].length])
/** Deux lettres voisines inversées : « lse » pour « les ». */
const inversion = (a, b) => { if (a.length !== b.length) return false; const i = [...a].findIndex((c, k) => c !== b[k]); return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2) }
const debutDePhrase = (t, i) => /(?:^|[.!?…]["»”’)]*\s*)["«“(]?\s*$/u.test(t.slice(0, i))

// Deux orthographes permises (traditionnelle et rectifiée de 1990) : passer de l'une à l'autre n'est pas une correction.
// Restent des fautes : « du » pour « dû », « mur » pour « mûr », « sur » pour « sûr », « jeune » pour « jeûne »…
const ACCENT_UTILE = /^(du|murs?|mures?|surs?|sures?|jeunes?|cru|croit|fut|eut|fumes|eumes|futes|eutes|fimes|vimes)$/
const ADMISES = { 'nénuphar': 'nénufar', 'oignon': 'ognon', 'chariot': 'charriot', 'combatif': 'combattif', 'combative': 'combattive', 'imbécillité': 'imbécilité', 'bonhomie': 'bonhommie' }
const TREMA = /[ëïü]/
function admises(x, y) {
  const lire = (m, trema) => {
    let r = m.normalize('NFC').toLowerCase(); if (!ACCENT_UTILE.test(plat(r))) r = r.replace(/î/g, 'i').replace(/û/g, 'u')
    if (trema) r = r.replace(/ë/g, 'e').replace(/ï/g, 'i').replace(/ü/g, 'u')
    r = r.replace(/^évènement/, 'événement').replace(/^règlement(?=[aé]|er)/, 'réglement').replace(/è(?=[bcdfglmnprstv]{1,2}er(a|ai|as|ont|ez|ons|ait|aient|ais|ions|iez)$)/, 'é')
    const seul = r.replace(/s$/, ''); return ADMISES[seul] ? ADMISES[seul] + r.slice(seul.length) : r
  }
  const trema = TREMA.test(x.toLowerCase()) && TREMA.test(y.toLowerCase())
  return x.toLowerCase() !== y.toLowerCase() && lire(x, trema) === lire(y, trema)
}
/** Vrais mots proches d'une négation : ils n'en deviennent jamais une. */
const VRAIS = new Set(['cas', 'bas', 'las', 'mas', 'ras', 'par', 'pan', 'plis', 'plu', 'pus', 'ami', 'mai', 'rie', 'bien', 'lien', 'sien', 'tien', 'mien', 'point', 'pain', 'je', 'le', 'me', 'se', 'te', 'de', 'ce', 'ni', 'on', 'en', 'mon', 'ton', 'son', 'nos', 'nom', 'sans', 'dans'])
/** « utile » et « inutile », « capable » et « incapable » : un préfixe qui retourne le sens n'est jamais une faute de frappe. */
const oppose = (a, b) => { const [c, l] = a.length < b.length ? [a, b] : [b, a]; return c.length > 3 && l.endsWith(c) && /^(?:in|im|il|ir|un|dis|non|anti|mal)$/.test(l.slice(0, -c.length)) }
/** Mot très abîmé (« sorutnt » pour « surtout ») : inconnu des analyses alors que sa correction y figure, même première lettre, presque les mêmes lettres. */
function abime(x, y, mots) {
  const a = plat(x), b = plat(y), n = Math.max(a.length, b.length); if (n < 5 || a[0] !== b[0] || !mots(y) || mots(x)) return false
  const manque = (p, q) => { const r = [...q]; return [...p].filter(c => { const i = r.indexOf(c); if (i < 0) return true; r.splice(i, 1); return false }).length }
  return Math.max(manque(a, b), manque(b, a)) <= Math.round(n * .34) && lev(a, b) <= Math.ceil(n * .6)
}
function motSur(x, y, debut, puce, connu, mots) {
  if (x === y) return true
  if (admises(x, y)) return false
  const a = plat(x), b = plat(y), maj = /^\p{Lu}/u.test(x), MAJ = /^\p{Lu}/u.test(y)
  if (/^[\p{Lu}]{2,}$/u.test(x) || /\p{Ll}\p{Lu}/u.test(x)) return false // sigle ou marque
  if (maj && !MAJ) return false // majuscule choisie par l'auteur
  if (!maj && MAJ && (debut ? puce : INSTITUTIONS.has(a) || !connu(y))) return false
  if (a === b) return true // accent, cédille ou majuscule
  if (maj && !debut && (!connu(y) || connu(x))) return false // nom propre : seulement vers un nom présent dans les analyses
  const accord = ['aucun', 'personne', 'nul'].some(r => a.startsWith(r) && b.startsWith(r) && lev(a, b) <= 2) // « les personne », « aucun idée »
  if (NEGATION.has(a) && !accord) return false
  if (b === 'non' || (NEGATION.has(b) && !accord && (VRAIS.has(a) || (lev(a, b) > 1 && !inversion(a, b))))) return false // « aps » pour « pas » passe, « plus » pour « pas » non
  if (oppose(a, b)) return false
  if (VERBES.some(v => v.includes(a) && v.includes(b))) return true
  const n = Math.max(a.length, b.length); return inversion(a, b) || lev(a, b) <= (n <= 3 ? 1 : n <= 6 || mots(x) ? 2 : 3) || abime(x, y, mots)
}
/** Une retouche { de, a, texte } du passage est-elle une faute évidente ? */
export function evidente(t, h, { connu = () => false, mots = () => false, puce = false } = {}) {
  if ((t.slice(h.de, h.a) + h.texte).includes('↗')) return false // un renvoi ne se corrige pas
  const x = t.slice(h.de, h.a), y = h.texte
  if (h.de >= h.a || uni(x) === uni(y) || /[\d\n]/.test(x + y)) return false
  if (intouchables(t).some(([d, f]) => h.de < f && h.a > d)) return false
  const X = motsDans(x), Y = motsDans(y); if (!X.length && !/^\s+$/.test(x)) return false
  if (/^\p{L}+[!§$£*%;:,.]\p{L}+$/u.test(x) && /^\p{L}+$/u.test(y) && mots(y) && lev(x.toLowerCase(), y.toLowerCase()) === 1) return true // « mani!re » : un signe tapé à la place d'une lettre
  if (signes(x) !== signes(y)) return false
  if (/^[\s-]$/.test(x) && /^[\s-]$/.test(y) && (/(^|[\s-])et$/i.test(t.slice(0, h.de)) || /^et([\s-]|$)/i.test(t.slice(h.a)))) return false // « vingt et un » et « vingt-et-un » sont permis
  if (X.join('') === Y.join('')) return !(/^[\s\u00a0]*[:;?!»%€]/u.test(t.slice(h.a)) && /\s$/.test(y) && !/\s$/.test(x)) // mots collés ou coupés, apostrophe, trait d'union, espace
  if (!X.length || !Y.length) return false
  if (X.length === Y.length + 1 && plat(X[0]) === plat(X[1]) && [X.slice(1), [X[0], ...X.slice(2)]].some(l => l.join(' ') === Y.join(' '))) return !REPETES.has(plat(X[0]))
  let j = 0; const debut = debutDePhrase(t, h.de + x.search(/\p{L}/u))
  const ok = X.every((m, i) => {
    const long = (ABREGES[m.toLowerCase()] ?? []).map(v => v.split(' ')).find(v => v.every((z, k) => Y[j + k]?.toLowerCase() === z))
    if (long) { const maj = /^\p{Lu}/u.test(Y[j]); j += long.length; return !maj || /^\p{Lu}/u.test(m) || (debut && !i) }
    return Y[j] !== undefined && motSur(m, Y[j++], debut && !i, puce && h.de === 0, connu, mots)
  })
  if (ok && j === Y.length) return true
  return Math.abs(X.length - Y.length) === 1 && X.join('').length > 5 && lev(plat(X.join('')), plat(Y.join(''))) <= 1 && !X.some(m => NEGATION.has(plat(m)))
}
/** Différences entre deux états d'un passage, une par mot quand c'est possible, étendues aux mots entiers. */
export function retouches(avant, apres) {
  const l = []
  for (const h of differences(avant, apres)) {
    const x = avant.slice(h.de, h.a).split(/(\P{L}+)/u), y = h.texte.split(/(\P{L}+)/u)
    if (x.length > 1 && x.length === y.length && x.every((m, i) => i % 2 === 0 || uni(m) === uni(y[i]))) {
      let p = h.de; x.forEach((m, i) => { if (i % 2 === 0 && m !== y[i]) l.push({ de: p, a: p + m.length, texte: y[i] }); p += m.length }); continue
    }
    let { de, a, texte } = h
    if (de === a || !texte) { // ajout ou retrait pur : on le rattache au mot voisin
      const m = !texte && /(\p{L}+)\s+$/u.exec(avant.slice(0, de)) // mot répété par erreur
      if (m && plat(m[1]) === plat(avant.slice(de, a).trim())) { de -= m[0].length; texte = m[0] } else if (lettre(avant[de - 1])) while (lettre(avant[de - 1])) texte = avant[--de] + texte; else while (lettre(avant[a])) texte += avant[a++]
    }
    l.push({ de, a, texte })
  }
  return l
}
/** Vrai si tout le changement se compose de fautes évidentes ; t : texte du bloc, [de, a[ : le passage. */
export function toutEvident(t, [de, a], apres, options) { const l = retouches(t.slice(de, a), apres); return l.length > 0 && l.every(h => evidente(t, { de: de + h.de, a: de + h.a, texte: h.texte }, options)) }
/** Noms propres rencontrés dans les analyses de référence. */
export function nomsConnus(constats) { let vu, noms; return m => { if (vu !== constats.extraits) { vu = constats.extraits; noms = new Set(vu.flatMap(x => (x.titre + ' ' + x.section + ' ' + x.texte).match(/\p{Lu}[\p{L}]+/gu) ?? [])) } return noms.has(m) } }

/** Tous les mots des analyses de référence : de quoi distinguer un mot rare d'un mot abîmé. Sans analyses, aucun mot n'est connu et la règle ne sert pas. */
export function motsConnus(constats) { let vu, l; return m => { if (vu !== constats.extraits) { vu = constats.extraits; l = new Set(vu.flatMap(x => (x.titre + ' ' + x.section + ' ' + x.texte).normalize('NFC').toLowerCase().match(/\p{L}{3,}/gu) ?? [])) } return l.has(m.normalize('NFC').toLowerCase()) } }

/** La retouche à appliquer, ou rien. Une majuscule ajoutée à tort (« region » lu « Région ») ne fait pas perdre l'accent : la casse de l'auteur reste. */
export function retenue(t, h, options) {
  if (evidente(t, h, options)) return h
  const x = t.slice(h.de, h.a), c = x[0], n = h.texte[0]; if (!c || !n || c === n) return null
  const autre = { ...h, texte: (c === c.toLowerCase() ? n.toLowerCase() : n.toUpperCase()) + h.texte.slice(1) }
  return autre.texte !== h.texte && autre.texte !== x && evidente(t, autre, options) ? autre : null
}
