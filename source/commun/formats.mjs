// Tailles des caractères et modèles de listes : une seule définition pour l'éditeur, la page de lecture, le PDF et Word.

// --- tailles, en points -------------------------------------------------------------------------------------------
/** Corps de référence : la page de 16 × 24 cm est mesurée en caractères de 11 points (voir FORMAT dans client/pages.mjs). */
export const CORPS = 11
/** Taille d'origine de chaque style. L'encadré et le titre 4 suivent le texte normal tant qu'on ne les règle pas. */
export const TAILLES = { normal: 11, titre1: 19, titre2: 15, titre3: 12.5, titre4: 11, 'titre-livre': 25, 'sous-titre': 14.5, chapeau: 12.5, encadre: 11, legende: 9.5, tableau: 9.5, note: 9 }
const SUIVENT = ['titre4', 'encadre']
export const MIN = 6, MAX = 96
/** Tailles proposées, comme dans Word. */
export const CHOIX = [8, 9, 9.5, 10, 10.5, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48, 60, 72]
export const tailleSure = v => typeof v === 'number' && v >= MIN && v <= MAX && Number.isInteger(v * 2)
/** « 12,5 » ou « 12.5 pt » → 12.5 ; null si ce n'est pas une taille possible. Arrondi au demi-point, comme Word. */
export const lireTaille = t => { const v = Math.round(parseFloat(String(t).replace(',', '.')) * 2) / 2; return tailleSure(v) ? v : null }
export const direTaille = v => String(v).replace('.', ',')
export const tailleDuStyle = (style, tailles = {}) => tailles[style] ?? (SUIVENT.includes(style) ? tailles.normal : null) ?? TAILLES[style] ?? tailles.normal ?? TAILLES.normal
/** Ne garde que ce qui change par rapport aux tailles d'origine. Rend null si une valeur est impossible. */
export function taillesSures(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  const r = {}; for (const [k, v] of Object.entries(o)) { if (!Object.hasOwn(TAILLES, k) || !tailleSure(v)) return null; r[k] = v }
  for (const k of Object.keys(r)) { const { [k]: v, ...reste } = r; if (v === tailleDuStyle(k, reste)) delete r[k] }
  return r
}
/** Variables CSS des styles réglés par l'auteur. */
export const variables = tailles => Object.keys(TAILLES).map(k => [`--t-${k}`, String(tailleDuStyle(k, tailles))])
const pt = v => `calc(var(${v})/${CORPS}*var(--c,18px))`
export const cssTailles = r => `${r}{font-size:${pt(`--t-normal,${TAILLES.normal}`)}}` + ['titre1', 'titre2', 'titre3', 'titre4'].map((k, i) => `${r} h${i + 1}{font-size:${pt(`--t-${k},${TAILLES[k]}`)}}`).join('') +
  ['titre-livre', 'sous-titre', 'chapeau', 'encadre', 'legende'].map(k => `${r} [data-style=${k}],${r} p.${k}{font-size:${pt(`--t-${k},${TAILLES[k]}`)}}`).join('') +
  `${r} table{font-size:${pt(`--t-tableau,${TAILLES.tableau}`)}}${r} .taille{font-size:${pt('--t')}}${r} li[style*="--t:"]::marker{font-size:${pt('--t')}}`

// --- listes -------------------------------------------------------------------------------------------------------
// Un modèle donne l'aspect de chaque niveau. Une liste sans modèle suit celui de la liste où elle se trouve.
const N = { decimal: 'decimal', zero: 'decimalZero', a: 'lowerLetter', A: 'upperLetter', i: 'lowerRoman', I: 'upperRoman' }
const niv = (s, forme = '%.') => [...s].map(c => [N[{ 1: 'decimal', 0: 'zero' }[c] ?? c], forme])
export const NUMEROS = {
  std: { nom: 'Chiffres, lettres, romains', niveaux: niv('1ai') },
  par: { nom: 'Avec parenthèse', niveaux: niv('1ai', '%)') },
  double: { nom: 'Entre parenthèses', niveaux: niv('1ai', '(%)') },
  legal: { nom: 'À plusieurs niveaux', niveaux: niv('1'), cumul: true },
  majuscule: { nom: 'Lettres majuscules', niveaux: niv('A1a') },
  minuscule: { nom: 'Lettres minuscules', niveaux: niv('ai1', '%)') },
  romain: { nom: 'Chiffres romains', niveaux: niv('IA1') },
  zero: { nom: 'Deux chiffres', niveaux: [[N.zero, '%.'], ...niv('ai')] },
}
export const PUCES = {
  std: { nom: 'Ronds et carrés', niveaux: ['•', '◦', '▪'] },
  tiret: { nom: 'Tirets', niveaux: ['–'] },
  carre: { nom: 'Carrés', niveaux: ['■', '□', '▪'] },
  losange: { nom: 'Losanges', niveaux: ['◆', '◇'] },
  fleche: { nom: 'Flèches', niveaux: ['➤', '→', '▸'] },
  coche: { nom: 'Coches', niveaux: ['✓'] },
  case: { nom: 'Cases à cocher', niveaux: ['☐'] },
  etoile: { nom: 'Étoiles', niveaux: ['★', '☆'] },
}
/** Une puce choisie par l'auteur s'écrit « = » suivi d'un à trois signes. */
const PERSO = /^=[^\s\u0000-\u001f"'\\<>{};]{1,8}$/u
export const puceLibre = t => { const s = '=' + [...String(t).trim()].slice(0, 3).join(''); return PERSO.test(s) ? s : null }
export const modeleSur = (genre, v) => v === '' || (genre === 'ordered_list' ? Object.hasOwn(NUMEROS, v) : Object.hasOwn(PUCES, v) || PERSO.test(v))
const NIVEAUX = 6 // plus petit multiple commun : la suite se répète sans rupture
const romain = n => { let r = ''; for (const [v, s] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { r += s; n -= v } return r }
const lettre = n => { let r = ''; while (n > 0) { r = String.fromCharCode(97 + (n - 1) % 26) + r; n = Math.floor((n - 1) / 26) } return r }
export const chiffre = (genre, n) => ({ decimal: String(n), decimalZero: String(n).padStart(2, '0'), lowerLetter: lettre(n), upperLetter: lettre(n).toUpperCase(), lowerRoman: romain(n), upperRoman: romain(n).toUpperCase() }[genre])
/** Aspect d'une liste selon les listes qui l'entourent. pile : [{ genre, modele }], de la plus haute à celle-ci. */
export function aspect(pile) {
  const ici = pile.at(-1), l = pile.filter(x => x.genre === ici.genre), k = l.findLastIndex(x => x.modele), modele = k < 0 ? 'std' : l[k].modele, rang = l.length - 1 - Math.max(0, k)
  if (ici.genre === 'bullet_list') { const n = modele[0] === '=' ? [modele.slice(1)] : PUCES[modele].niveaux; return { genre: ici.genre, modele, rang, puce: n[rang % n.length] } }
  const m = NUMEROS[modele], [numero, forme] = m.niveaux[rang % m.niveaux.length]; return { genre: ici.genre, modele, rang, numero, forme, cumul: !!m.cumul }
}
/** Les premiers repères d'un modèle, pour le montrer : « 1. », « a. », « i. ». */
export const exemple = (genre, modele) => Array.from({ length: 3 }, (_, k) => { const x = aspect([{ genre, modele }, ...Array(k).fill({ genre, modele: '' })]); return x.puce ?? (x.cumul ? '1.'.repeat(k + 1) : x.forme.replace('%', chiffre(x.numero, 1))) })
const CSS = { decimal: 'decimal', decimalZero: 'decimal-leading-zero', lowerLetter: 'lower-alpha', upperLetter: 'upper-alpha', lowerRoman: 'lower-roman', upperRoman: 'upper-roman' }
const nomCss = ([g, f]) => f === '%.' ? CSS[g] : `${CSS[g]}-${f === '%)' ? 'par' : 'double'}`
const FORMES = ['%)', '(%)']
/** Chaque liste lit ses repères dans --n1 à --n6 (--p1 à --p6 pour les puces) ; chaque point les décale d'un cran pour la liste qu'il contient. */
export function cssListes(r) {
  const rangs = Array.from({ length: NIVEAUX }, (_, i) => i + 1), suite = (x, l) => rangs.map(i => `--${x}${i}:${l[(i - 1) % l.length]}`).join(';'), texte = p => `"${p}\\a0\\a0 "`
  const styles = Object.values(CSS).flatMap(c => FORMES.map(f => `@counter-style ${c}-${f === '%)' ? 'par' : 'double'}{system:extends ${c};${f === '%)' ? '' : 'prefix:"(";'}suffix:") "}`)).join('')
  const garder = (liste, a, b) => `${r} ${liste}:not([data-modele]){${rangs.map(i => `--${a}${i}:var(--${b}${i})`).join(';')}}${r} ${liste}>li{${rangs.map(i => `--${b}${i}:var(--${a}${i % NIVEAUX + 1})`).join(';')}}`
  const puces = Object.entries(PUCES).map(([k, m]) => `${r} ul[data-modele="${k}"]{${suite('p', k === 'std' ? ['disc', 'circle', 'square'] : m.niveaux.map(texte))}}`).join('')
  const numeros = Object.entries(NUMEROS).map(([k, m]) => `${r} ol[data-modele=${k}]{${suite('n', m.niveaux.map(nomCss))}}`).join('')
  const cumul = `${r} ol[data-modele=legal]>li::marker,${r} ol[data-modele=legal] ol:not([data-modele])>li::marker{content:counters(niv,".") ".\\a0\\a0"}`
  return styles + `${r}{${suite('m', NUMEROS.std.niveaux.map(nomCss))};${suite('q', ['disc', 'circle', 'square'])}}` + garder('ol', 'n', 'm') + garder('ul', 'p', 'q') + puces + numeros + `${r} ol{list-style-type:var(--n1);counter-reset:niv}${r} ol>li{counter-increment:niv}${r} ul{list-style-type:var(--p1)}` + cumul
}
/** Attributs HTML d'une liste : modèle, premier numéro. Une puce libre porte ses repères avec elle. */
export function attributsListe(n) {
  const m = n.attrs.modele, a = m && { 'data-modele': m }, depart = n.attrs.order ?? 1
  const style = [m?.[0] === '=' && Array.from({ length: NIVEAUX }, (_, i) => `--p${i + 1}:"${m.slice(1)}\\a0\\a0 "`).join(';'), depart !== 1 && `counter-reset:niv ${depart - 1}`].filter(Boolean).join(';')
  return { ...a, ...(depart !== 1 && { start: depart }), ...(style && { style }) }
}
/** Taille du premier texte d'un point : son numéro ou sa puce la suit. */
export const tailleDuPoint = li => { let t = null; li.firstChild?.forEach(e => { if (t === null && e.isText && !e.marks.some(m => m.type.name === 'deletion')) t = e.marks.find(m => m.type.name === 'taille')?.attrs.pt ?? 0 }); return t || null }
