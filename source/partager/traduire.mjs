// Applique une langue à une copie des sources : chaque texte français (chaîne ou gabarit) est remplacé selon langues/<langue>.json.
// Clé : le texte français, {0} {1}… pour les valeurs. Une valeur null garde le texte tel quel, volontairement.
import { parse } from 'acorn'; import fs from 'node:fs'; import path from 'node:path'
import { enDocument } from './mots.mjs'

/** Texte affiché, donc à traduire : une lettre accentuée ou un signe français, une majuscule suivie de minuscules, ou plusieurs mots. */
const FRANCAIS = /[àâäéèêëîïôöùûçœÀÂÉÈÊÎÔÙÇŒ«»]|’[a-zà-ÿ]/
const MOTS = /(?:^|[^\p{L}-])(?:le|la|les|un|une|des|du|de|et|ou|en|au|aux|par|pour|sur|avec|dans|est|sont|ce|cette|qui|que|ton|ta|tes|son|sa|ses|il|elle|pas|plus|aucun|aucune|livre|texte|titre|passage|lien|haut|bas|mot|mots|oui|non|liste|puis|signe|carte)(?:$|[^\p{L}-])/iu
const COMPTES = new Set(['pluriel', 'nombre'])
const enTexte = n => n.type === 'Literal' ? n.value : n.quasis.map((q, i) => q.value.cooked + (i < n.expressions.length ? `{${i}}` : '')).join('')
const enGabarit = t => t.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')
const enChaine = t => JSON.stringify(t).replace(/[\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16))

/** Dictionnaire d'un fichier : les textes communs, puis ceux propres à ce fichier. En format « document », le mot « livre » a déjà changé dans les sources. */
export function preparer(langue, format) {
  const cle = k => format === 'document' ? enDocument(`'${k}'`).slice(1, -1) : k
  const phrase = v => format === 'document' && langue.format ? langue.format.reduce((t, [de, a]) => t.replace(new RegExp(de, 'gu'), a), v) : v, valeur = v => typeof v === 'string' ? phrase(v) : v
  const table = o => new Map(Object.entries(o ?? {}).map(([k, v]) => [cle(k), valeur(v)]))
  const textes = table(langue.textes), comptes = table(langue.comptes), fichiers = new Map(Object.entries(langue.fichiers ?? {}).map(([f, o]) => [f, table(o)]))
  return { textes, comptes, fichiers, phrase, servis: new Set() }
}
/** Rend le fichier traduit et la liste des textes français sans traduction. */
export function traduire(src, fichier, d) {
  const propres = d.fichiers.get(fichier) ?? new Map(), restes = []
  const chercher = (t, compte) => { for (const [nom, m] of [['f', propres], ...(compte ? [['c', d.comptes]] : []), ['t', d.textes]]) if (m.has(t)) { d.servis.add(nom + t); return m.get(t) } }
  const noter = (n, t) => { if (FRANCAIS.test(t) || MOTS.test(t.replace(/<[^>]*>|\{\d+\}/g, ' ')) && / /.test(t.trim())) restes.push({ l: n.loc.start.line, t }) }
  const ast = parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true })
  const enfants = (n, pas) => { const l = []; for (const k of Object.keys(n)) { if (['type', 'start', 'end', 'loc', 'value', 'raw', 'regex'].includes(k) && !(k === 'value' && n[k]?.type)) continue; for (const x of [n[k]].flat()) if (x?.type) l.push(x) } return l.filter(x => !pas?.(x)).sort((a, b) => a.start - b.start) }
  const rendre = (n, compte = false) => {
    if (n.type === 'ImportDeclaration' || n.type === 'ExportNamedDeclaration' && n.source && !n.declaration) return src.slice(n.start, n.end)
    if (n.type === 'Literal' && typeof n.value === 'string') {
      const v = chercher(n.value, compte); if (v === undefined) noter(n, n.value); return typeof v === 'string' ? enChaine(v) : src.slice(n.start, n.end)
    }
    if (n.type === 'TemplateLiteral') {
      const t = enTexte(n), v = chercher(t, compte), e = n.expressions.map(x => rendre(x)); if (v === undefined) noter(n, t)
      if (typeof v !== 'string') return '`' + n.quasis.map((q, i) => q.value.raw + (i < e.length ? '${' + e[i] + '}' : '')).join('') + '`'
      return '`' + v.split(/(\{\d+\})/).map(p => { const m = /^\{(\d+)\}$/.exec(p); if (!m) return enGabarit(p); if (!(m[1] in e)) throw new Error(`${fichier} : ${p} absent de « ${t} »`); return '${' + e[m[1]] + '}' }).join('') + '`'
    }
    // Les noms de propriétés ne sont pas des textes ; les mots comptés (« 3 alertes ») en sont toujours.
    const compteur = n.type === 'CallExpression' && n.callee.type === 'Identifier' && COMPTES.has(n.callee.name)
    let r = '', i = n.start
    for (const x of enfants(n, x => n.type === 'Property' && x === n.key && !n.computed && !n.shorthand)) { if (x.start < i) continue; r += src.slice(i, x.start) + rendre(x, compteur); i = x.end }
    return r + src.slice(i, n.end)
  }
  return { texte: src.slice(0, ast.start) + rendre(ast) + src.slice(ast.end), restes }
}
/** Remplacements écrits en toutes lettres : ce qui dépend de la langue sans être un texte. L'assemblage s'arrête si un passage a changé. */
export function changer(dossier, table) {
  for (const [f, l] of Object.entries(table)) {
    const p = path.join(dossier, f); let t = fs.readFileSync(p, 'utf8')
    for (const [avant, apres, plusieurs] of l) { const n = t.split(avant).length - 1; if (!n || n > 1 && !plusieurs) throw new Error(`${f} : passage ${n ? 'présent ' + n + ' fois' : 'introuvable'} : ${avant.slice(0, 120)}`); t = t.split(avant).join(apres) }
    fs.writeFileSync(p, t)
  }
}
