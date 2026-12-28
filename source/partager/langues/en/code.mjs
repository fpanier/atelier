// Ce qui dépend de la langue sans être un texte affiché : règles du correcteur, nombres, dates, espaces, styles Word.
// Chaque ligne : le passage exact des sources, ce qui le remplace, et true s'il peut revenir plusieurs fois.
const VARIANTES = `// British and American spellings are both allowed: going from one to the other is not a correction.
const COMMUNS = [
  [/((?:col|fav|flav|hon|lab|neighb|behavi|hum|rum|val|vap|vig|harb|parl|arm|end|sav|splend|od|tum|cand|clam|glam|ranc|rig|ferv|dem)o)u(r)/g, '$1$2'],
  [/(\\w{3,})i[sz](e|es|ed|er|ers|ing|ation|ations|ational)$/, '$1is$2'], [/((?:anal|paral|catal|electrol)y)[sz](e|es|ed|er|ers|ing)$/, '$1s$2'],
  [/^(\\w*(?:cent|theat|met|lit|fib|calib|somb|spect|meag|lust|och|sab|scept))(?:re|er)(?:(d)|ed|(s))?$/, '$1er$2$3'], [/(\\w{2,})ogue(s?)$/, '$1og$2'], [/((?:def|off|pret|lic)en)[cs](e|es|ed|ing)$/, '$1s$2'], [/^(practi)[cs](e|es|ed|ing)$/, '$1s$2'],
  [/((?:trave|cance|labe|mode|leve|signa|fue|channe|counse|marve|quarre|tota|dia|jewe|tunne|unrave|initia|riva|shove|spira|pance|parce|libe|funne|pane|beve)l)l(ed|ing|er|ers|or|ors|ery)$/, '$1$2'],
  [/^(program)me(s?)$/, '$1$2'], [/^(judg|acknowledg|abridg)e(ment|ments)$/, '$1$2'], [/^ageing$/, 'aging'], [/^(ful|instal|enrol|distil|instil)(?:fil)?l?(s|ment|ments)?$/, '$1$2'], [/^(ski|wi)ll?(ful|fully)$/, '$1l$2'], [/^gre(y|ys|yed|yer|ying)$/, 'gra$1'], [/^tyre(s?)$/, 'tire$1'],
  [/^(alumin)ium$/, '$1um'], [/^sk?(eptic\\w*)$/, 'sk$1'], [/^sceptic(\\w*)$/, 'skeptic$1'], [/^mould(\\w*)$/, 'mold$1'], [/^plough(\\w*)$/, 'plow$1'], [/^(whil|among)st$/, (m, a) => a === 'whil' ? 'while' : 'among'], [/^(toward|afterward|backward|forward|upward|downward)s$/, '$1'],
  [/^(learn|burn|dream|lean|spoil)t$/, '$1ed'], [/^spelt$/, 'spelled'], [/^(\\w*)(?:ae|oe)(sthe\\w*|diatr\\w*|dia\\w*|tus\\w*|strogen\\w*|uv\\w*)$/, '$1e$2'], [/^sulph(\\w*)$/, 'sulf$1'], [/^artefact(s?)$/, 'artifact$1'], [/^adviser(s?)$/, 'advisor$1'], [/^cosy$/, 'cozy'], [/^cheque(s?)$/, 'check$1'], [/^(focus|benefit)[st](ed|ing)$/, '$1$2'],
]
const admises = (x, y) => { const lire = m => COMMUNS.reduce((t, [de, a]) => t.replace(de, a), plat(m)); return plat(x) !== plat(y) && lire(x) === lire(y) }
`
export const avant = source => {
  const entre = (f, de, a) => { const t = source(f), i = t.indexOf(de), j = t.indexOf(a, i); if (i < 0 || j < 0) throw new Error(`${f} : ${i < 0 ? de : a}`); return t.slice(i, j) }
  const E = 'serveur/evidence.mjs'
  return {
    'client/atelier.mjs': [
      [String.raw`t.replaceAll(RENVOI, '[renvoi]').replace(/ ([:;?!»%€])/g, '\u00a0$1').replace(/« /g, '«\u00a0')`, `t.replaceAll(RENVOI, '[cross-reference]')`],
      ["${n > 1 ? p : s}`", "${n === 1 ? s : p}`"], ["'fr-BE'", "'en-GB'", true], ["'chapitre', 'partie', 'section', 'sous-section'], sectionDe", "'chapter', 'section', 'subsection', 'minor section'], sectionDe"],
      [String.raw`new InputRule(/ ([:;?!»%€])$/, (e, m, de, a) => e.tr.insertText('\u00a0' + m[1], de, a)), new InputRule(/« $/, '«\u00a0'), `, ''], [String.raw`[\s(«\u00a0])@r`, String.raw`[\s(“"\u00a0])@r`],
      ['/expirée/', '/expired|no longer/'], ["{ mot: 'Titre' })]] }", "{ mot: 'Header' })]] }"],
      // Les signes à insérer : ceux qu'un clavier anglais ne donne pas.
      ["['«', '»', '“', '”', '’', ", "['“', '”', '‘', '’', "], ["'É', 'È', 'Ê', 'À', 'Â', 'Ç', 'Î', 'Ô', 'Œ', 'œ', 'æ', 'ë', 'ï', 'ü'", "'é', 'è', 'ê', 'à', 'ç', 'ñ', 'ö', 'ü', 'ï', 'œ', 'æ'"],
    ],
    'client/references.mjs': [["${n > 1 ? p : s}`", "${n === 1 ? s : p}`"], ["'fr-BE'", "'en-GB'", true], [String.raw`(?:figures?|fig\.?|graphiques?|tableaux?|tab\.?|cartes?)\s*(?:n°\s*)?`, String.raw`(?:figures?|fig\.?|charts?|graphs?|tables?|tab\.?|maps?)\s*(?:no\.?\s*)?`], ["' non cité' + (x.genre === 'figure' ? 'e' : '')", "' non cité'"]],
    'client/index.html': [['lang="fr"', 'lang="en"'], ['Ouverture du livre…', 'Opening…']], 'client/atelier.css': [['content:"Saut de page"', 'content:"Page break"']],
    'commun/formats.mjs': [["String(v).replace('.', ',')", 'String(v)']], 'commun/renvois.mjs': [["['', 'chapitre', 'partie', 'section', 'sous-section']", "['', 'chapter', 'section', 'section', 'section']"]],
    'serveur/ia.mjs': [["'fr_BE.UTF-8'", "'en_US.UTF-8'"]],
    'serveur/serveur.mjs': [['<html lang="fr">', '<html lang="en">', true], ['lang=fr-BE', 'lang=en-GB']],
    'serveur/constats.mjs': [["m.replace(/(ements?|ations?|iques?|elles?|eurs?|euses?|aux|es|s|e)$/, '')", "m.replace(/(ments?|ations?|ings?|ally|ly|ies|ied|ed|es|s|e|y)$/, '')"]],
    'serveur/docx.mjs': [['styleId="Taille[', 'styleId="Size['], ['w:val="Taille (', 'w:val="Size ('], ['w:val="Taille([', 'w:val="Size([']],
    'serveur/taches.mjs': [
      [String.raw`t.replace(/ ([:;?!»%€])/g, '\u00a0$1').replace(/« /g, '«\u00a0')`, 't'], [String.raw`/\b(ne|n|pas|jamais|aucune?|sans|non|plus|moins)\b/`, String.raw`/\b(not?|never|none|nothing|nobody|neither|nor|without|cannot|hardly|barely|less|more|t|\w+nt)\b/`],
      [String.raw`/\b([Bb])loc\s+(?:n°\s*)?\[?(\d+)\]?/g`, String.raw`/\b([Bb])lock\s+(?:no\.?\s*)?\[?(\d+)\]?/g`],
      [String.raw`/\b(l[’'])?extrait\s+(\d+)/g`, String.raw`/\b([Tt]he )?excerpt\s+(\d+)/g`], ["art ? 'l’analyse ' : ''", "art ? art + 'source ' : ''"],
    ],
    [E]: [
      [entre(E, 'const ABREGES', '// Majuscule laissée'), `const ABREGES = { bc: ['because'], bcs: ['because'], bcz: ['because'], ppl: ['people'], govt: ['government'], thru: ['through'], tho: ['though'], abt: ['about'], pls: ['please'], plz: ['please'], esp: ['especially'], smth: ['something'], sth: ['something'], smb: ['somebody'], btw: ['by the way'], im: ['i m'], ive: ['i ve'], u: ['you'], ur: ['your', 'you re'], r: ['are'], alot: ['a lot'] }
const VERBES = [['is', 'are'], ['was', 'were'], ['has', 'have'], ['does', 'do'], ['goes', 'go']]
const NEGATION = new Set(['not', 'no', 'never', 'none', 'nothing', 'nobody', 'nowhere', 'without', 'nor', 'neither', 'cannot', 'hardly', 'barely', 'less', 'more'])
const REPETES = new Set(['very', 'no', 'yes', 'so', 'that', 'had', 'really', 'far', 'never', 'always', 'again', 'more', 'much'])
/** Jours, mois et langues : la majuscule manquante ne fait aucun doute. « may », « march » et « polish » ont un autre sens. */
const MAJUSCULES = new Set('i monday tuesday wednesday thursday friday saturday sunday january february april june july august september october november december english french german dutch spanish italian portuguese european american british irish chinese japanese russian african asian belgian swiss greek'.split(' '))
`],
      [entre(E, 'const INSTITUTIONS', 'const LANGUE'), `const INSTITUTIONS = new Set(['state', 'states', 'region', 'regions', 'government', 'parliament', 'minister', 'community', 'province', 'county', 'city', 'council', 'commission', 'federation', 'administration', 'department', 'north', 'south', 'east', 'west', 'history', 'nation', 'country', 'church', 'internet', 'web'])\n`],
      [entre(E, '// Deux orthographes permises', '/** Vrais mots proches'), VARIANTES],
      [entre(E, 'const VRAIS', '/** « utile »'), `const VRAIS = new Set(['now', 'note', 'net', 'nut', 'nod', 'hot', 'got', 'lot', 'pot', 'dot', 'rot', 'cot', 'jot', 'know', 'knot', 'ever', 'fever', 'lever', 'on', 'so', 'go', 'do', 'to', 'of', 'or', 'for', 'one', 'done', 'tone', 'bone', 'line', 'nine', 'noon', 'then', 'gone', 'zone', 'alone', 'mine', 'fine', 'noting', 'within', 'most', 'mere', 'mode', 'core', 'store', 'lease', 'lens', 'loss', 'lets', 'let', 'can', 'could', 'neighter', 'either', 'he', 'me', 'we', 'an', 'in', 'nor'])
/** « could » et « couldnt », « can » et « cant » : le sens se retourne. */
const NIE = /^(?:(?:is|are|was|were|has|have|had|do|does|did|could|would|should|might|must|need)n|ca|wo|shan)t$/
`],
      ["!maj && MAJ && (debut ? puce : INSTITUTIONS.has(a) || !connu(y))", "!maj && MAJ && !MAJUSCULES.has(a) && (debut ? puce : INSTITUTIONS.has(a) || !connu(y))"],
      [entre(E, "  const accord = ['aucun'", '  if (NEGATION.has(a) && !accord)'), '  const accord = false; if (NIE.test(a) !== NIE.test(b)) return false\n'], ["b === 'non' || ", ''],
      [entre(E, String.raw`  if (/^[\s-]$/.test(x) && /^[\s-]$/.test(y) && (`, "  if (X.join('') === Y.join(''))"), "  if (X.join('') === Y.join('') && /-/.test(x) !== /-/.test(y)) return false // “well known”, “well-known”, “email”, “e-mail”: the author chooses\n"],
      ["const maj = /^\\p{Lu}/u.test(Y[j]); j +=", "const maj = /^\\p{Lu}/u.test(Y[j]) && Y[j] !== 'I'; j +="],
    ],
    'modeles/livre.lua': [["or 'Tableau')", "or 'Table')"]],
    'modeles/fabriquer.py': [["'Chapeau', 'Chapeau'", "'Chapeau', 'Lead'"], ["'Encadre', 'Encadré'", "'Encadre', 'Box'"], ["'Legende', 'Légende'", "'Legende', 'Numbered caption'"], ["'PageSuivante', 'Page suivante'", "'PageSuivante', 'Next page'"], ["'Centre', 'Centré'", "'Centre', 'Centred'"], ["'ADroite', 'Aligné à droite'", "'ADroite', 'Right aligned'"], ["'Justifie', 'Justifié'", "'Justifie', 'Justified'"], ['fr-BE', 'en-GB', true]],
  }
}
