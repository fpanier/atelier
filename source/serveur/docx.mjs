// Finitions du fichier Word après pandoc : tailles des caractères, puces et numéros. Lit et réécrit l'archive sans autre outil.
import zlib from 'node:zlib'
import { TAILLES, tailleDuStyle } from '../commun/formats.mjs'

const CRC = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xEDB88320 : n >>> 1; return n })
const crc = b => { let c = -1; for (const x of b) c = c >>> 8 ^ CRC[(c ^ x) & 255]; return (c ^ -1) >>> 0 }
/** Archive → Map nom → contenu. */
export function lireZip(b) {
  let f = b.length - 22; while (f >= 0 && b.readUInt32LE(f) !== 0x06054b50) f--; if (f < 0) throw new Error('archive illisible')
  const l = new Map(); let p = b.readUInt32LE(f + 16)
  for (let i = b.readUInt16LE(f + 10); i > 0; i--) {
    const mode = b.readUInt16LE(p + 10), taille = b.readUInt32LE(p + 20), n = b.readUInt16LE(p + 28), nom = b.toString('utf8', p + 46, p + 46 + n), ici = b.readUInt32LE(p + 42), d = ici + 30 + b.readUInt16LE(ici + 26) + b.readUInt16LE(ici + 28), c = b.subarray(d, d + taille)
    l.set(nom, mode === 8 ? zlib.inflateRawSync(c) : Buffer.from(c)); p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32)
  }
  return l
}
/** Map nom → contenu → archive. */
export function ecrireZip(l) {
  const corps = [], index = []; let ou = 0
  for (const [nom, c] of l) {
    const n = Buffer.from(nom), z = zlib.deflateRawSync(c), t = Buffer.alloc(26); t.writeUInt16LE(20, 0); t.writeUInt16LE(0x800, 2); t.writeUInt16LE(8, 4); t.writeUInt16LE(0x21, 8); t.writeUInt32LE(crc(c), 10); t.writeUInt32LE(z.length, 14); t.writeUInt32LE(c.length, 18); t.writeUInt16LE(n.length, 22)
    corps.push(Buffer.from('PK\x03\x04'), t, n, z); const fin = Buffer.alloc(14); fin.writeUInt32LE(ou, 10); index.push(Buffer.from('PK\x01\x02\x14\x00'), t, fin, n); ou += 30 + n.length + z.length
  }
  const i = Buffer.concat(index), f = Buffer.alloc(22); f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(l.size, 8); f.writeUInt16LE(l.size, 10); f.writeUInt32LE(i.length, 12); f.writeUInt32LE(ou, 16)
  return Buffer.concat([...corps, i, f])
}

const demi = pt => Math.round(pt * 2), corpsXml = pt => `<w:sz w:val="${demi(pt)}"/><w:szCs w:val="${demi(pt)}"/>`
const COTES = /(<w:sz(?:Cs)? w:val=")\d+/g, ESPACES = /(w:(?:before|after|line)=")(\d+)/g
const remplacer = (x, id, f) => x.replace(new RegExp(`<w:style [^>]*w:styleId="${id}"[^>]*>.*?</w:style>`, 's'), f)
// Styles Word qui suivent chaque réglage de l'éditeur ; ceux du texte normal n'ont pas de taille à eux.
const NORMAUX = ['BodyText', 'FirstParagraph', 'Compact', 'BlockText', 'PageSuivante', 'Centre', 'ADroite', 'Justifie']
const PROPRES = { titre1: 'Heading1', titre2: 'Heading2', titre3: 'Heading3', titre4: 'Heading4', 'titre-livre': 'Title', 'sous-titre': 'Subtitle', chapeau: 'Chapeau', encadre: 'Encadre', legende: 'Legende', tableau: 'Table', note: 'FootnoteText' }
/** Tailles réglées pour le livre, et styles de caractères « Taille N ». */
export function stylesWord(x, tailles = {}) {
  x = x.replace(/<w:rPr ?\/>/g, '<w:rPr></w:rPr>'); const espacer = (s, r) => r === 1 ? s : s.replace(ESPACES, (_, a, v) => a + Math.round(v * r)), normal = tailleDuStyle('normal', tailles)
  if (normal !== TAILLES.normal) { x = x.replace(/<w:rPrDefault>.*?<\/w:rPrDefault>/s, s => s.replace(COTES, `$1${demi(normal)}`)); for (const id of NORMAUX) x = remplacer(x, id, s => espacer(s, normal / TAILLES.normal)) }
  for (const [k, id] of Object.entries(PROPRES)) {
    const v = tailleDuStyle(k, tailles); if (v === TAILLES[k]) continue
    x = remplacer(x, id, s => { const t = espacer(s, v / TAILLES[k]); return /<w:sz /.test(t) ? t.replace(COTES, `$1${demi(v)}`) : t.replace('</w:rPr>', corpsXml(v) + '</w:rPr>') })
  }
  return x.replace(/<w:style [^>]*w:styleId="Taille[\d.]+"[^>]*>.*?<\/w:style>/gs, s => { const v = parseFloat(/<w:name w:val="Taille ([\d.]+)"/.exec(s)?.[1]); return v ? s.replace(/<w:rPr>.*?<\/w:rPr>/s, '').replace('</w:style>', `<w:rPr>${corpsXml(v)}</w:rPr></w:style>`) : s })
}

const PAS = 454, BASE = 5000 // retrait d'un niveau, en vingtièmes de point ; premier identifiant de liste
const REPERE = /<!--rep:(\d+);([^>]*?)-->/
const xml = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
/** Un modèle Word par liste ; les listes 1, 1.1, 1.1.1 d'un même ensemble partagent le leur, pour que Word tienne le compte. */
function numeroter(points) {
  const listes = new Map(), pile = []; let arbre = 0
  for (const p of points) {
    pile.length = Math.min(pile.length, p.niveau + 1)
    let l = listes.get(p.id)
    if (!l) { const [genre, a, b, cumul, debut] = p.repere.split('|'); if (!p.niveau || !arbre) arbre++; listes.set(p.id, l = { ...p, arbre, numero: genre === 'numero', signe: genre === 'numero' ? b : p.repere.slice(5), format: genre === 'numero' ? a : 'bullet', cumul: cumul === 'c', debut: +debut || 1 }) }
    pile[p.niveau] = l; if (!l.rangs) l.rangs = pile.slice(0, p.niveau + 1).flatMap((x, i) => x?.numero ? [i] : []); p.liste = l
  }
  const modeles = [], nums = [], puces = new Map(), communs = new Map(), melanges = new Set([...listes.values()].filter(l => l.cumul).map(l => l.arbre))
  const modele = () => { modeles.push([]); return modeles.length - 1 }, num = (m, depart) => { nums.push({ m, ...depart }); return BASE + nums.length - 1 }
  points.forEach((p, i) => {
    const l = p.liste, n = p.niveau, cle = l.arbre
    if (l.numero && melanges.has(cle)) {
      if (!communs.has(cle)) { const m = modele(); communs.set(cle, { m, num: num(m), dernier: [] }) }
      const c = communs.get(cle), pareil = !modeles[c.m][n] || modeles[c.m][n].format === l.format && modeles[c.m][n].signe === l.signe
      if (!l.num) {
        // Word repart de 1 seul quand un niveau supérieur avance ; sinon, il faut le lui dire.
        const avance = !c.dernier[n]?.id || c.dernier.slice(0, n).some(x => x && x.i > c.dernier[n].i)
        if (pareil) { modeles[c.m][n] ??= l; l.num = avance && l.debut === 1 ? c.num : num(c.m, { niveau: n, debut: l.debut }) } else { const m = modele(); modeles[m][n] = l; l.num = num(m, { niveau: n, debut: l.debut }) }
      }
      c.dernier[n] = { i, id: l.id }
    } else if (!l.numero) {
      const k = n + l.signe; if (!puces.has(k)) { const m = modele(); modeles[m][n] = l; puces.set(k, num(m)) }
      l.num = puces.get(k)
    } else if (!l.num) { const m = modele(); modeles[m][n] = l; l.num = num(m, { niveau: n, debut: l.debut }) }
  })
  const niveau = (l, n) => {
    const k = l?.cumul ? l.rangs.length : 1, texte = !l ? ' ' : !l.numero ? xml(l.signe) : l.cumul ? l.rangs.map(r => `%${r + 1}.`).join('') : l.signe.replace('%', '%' + (n + 1))
    return `<w:lvl w:ilvl="${n}"><w:start w:val="1"/><w:numFmt w:val="${l?.format ?? 'bullet'}"/>${l?.cumul ? '<w:isLgl/>' : ''}<w:lvlText w:val="${texte}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${PAS * (n + 1)}" w:hanging="${Math.min(PAS * (n + 1), Math.max(PAS, 220 + 190 * k))}"/></w:pPr></w:lvl>`
  }
  return {
    modeles: modeles.map((m, i) => `<w:abstractNum w:abstractNumId="${BASE + i}"><w:nsid w:val="${(0x5A000000 + i).toString(16).toUpperCase()}"/><w:multiLevelType w:val="multilevel"/>${Array.from({ length: 9 }, (_, n) => niveau(m[n], n)).join('')}</w:abstractNum>`).join(''),
    nums: nums.map((x, i) => `<w:num w:numId="${BASE + i}"><w:abstractNumId w:val="${BASE + x.m}"/>${x.debut ? `<w:lvlOverride w:ilvl="${x.niveau}"><w:startOverride w:val="${x.debut}"/></w:lvlOverride>` : ''}</w:num>`).join(''),
  }
}

// Largeur du texte : 160 - 2 × 21 mm.
const ligneListe = (id, nom, retrait) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nom}"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="6690"/></w:tabs><w:spacing w:before="0" w:after="60"/><w:ind w:left="${retrait}" w:right="400"/></w:pPr></w:style>`
const STYLES_LISTES = ligneListe('TableofFigures', 'table of figures', 0) + [1, 2, 3].map(n => ligneListe('TOC' + n, 'toc ' + n, (n - 1) * 240)).join('') + '<w:style w:type="paragraph" w:customStyle="1" w:styleId="TitreListe"><w:name w:val="Titre de liste"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>'
const TAILLE = /<w:rStyle w:val="Taille([\d.]+)" ?\/>/
/** La mention en tête de chaque page : une partie de plus dans l'archive, citée par chaque section. */
const NS_W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
function enTete(mention, d, lire, poser) {
  poser('word/header90.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS_W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="546464"/>${corpsXml(9)}</w:rPr><w:t xml:space="preserve">${xml(mention)}</w:t></w:r></w:p></w:hdr>`)
  poser('word/_rels/document.xml.rels', lire('word/_rels/document.xml.rels').replace('</Relationships>', `<Relationship Type="${REL}/header" Id="rIdMention" Target="header90.xml"/></Relationships>`))
  poser('[Content_Types].xml', lire('[Content_Types].xml').replace('</Types>', '<Override PartName="/word/header90.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>'))
  const ref = `<w:headerReference xmlns:r="${REL}" w:type="default" r:id="rIdMention"/>`
  return /<w:sectPr[ >]/.test(d) ? d.replace(/<w:sectPr(?: [^>]*)?>/g, s => s.endsWith('/>') ? s.replace('/>', '>') + ref + '</w:sectPr>' : s + ref) : d.replace('</w:body>', `<w:sectPr>${ref}</w:sectPr></w:body>`)
}
/** Met la dernière main au fichier de pandoc. */
export function finirWord(fichier, { tailles, mention } = {}) {
  const z = lireZip(fichier), lire = n => z.get(n)?.toString('utf8'), poser = (n, t) => z.set(n, Buffer.from(t))
  poser('word/styles.xml', stylesWord(lire('word/styles.xml'), tailles))
  const points = []; let d = lire('word/document.xml')
  // Un paragraphe écrit d'une seule taille la donne aussi à son interligne ; une puce prend celle du premier mot.
  d = d.replace(/<w:p>(.*?)<\/w:p>/gs, (tout, p) => {
    const r = REPERE.exec(p), textes = [...p.matchAll(/<w:r>(.*?)<\/w:r>/gs)].filter(m => m[1].includes('<w:t')), t = textes.map(m => TAILLE.exec(m[1])?.[1]), pleins = t.filter((x, i) => /<w:t[ >][^<]*[^\s<]/.test(textes[i][1])), unie = pleins.length && pleins.every(x => x === pleins[0]) ? pleins[0] : null, marque = r ? pleins[0] : unie
    if (!r && !marque && !p.includes('<w:numPr>')) return tout
    p = p.replace(REPERE, ''); if (!p.startsWith('<w:pPr>')) p = '<w:pPr></w:pPr>' + p
    return '<w:p>' + p.replace(/<w:pPr>(.*?)<\/w:pPr>/s, (_, q) => {
      if (r) { const niveau = +(/<w:ilvl w:val="(\d+)"/.exec(q)?.[1] ?? 0); points.push({ id: r[1], repere: r[2], niveau }); q = q.replace(/<w:numId w:val="\d+" ?\/>/, `<w:numId w:val="@${points.length - 1}@"/>`) }
      // Les vieilles versions de pandoc mettent le style après le numéro, ou l'oublient.
      const style = /<w:pStyle [^>]*>/.exec(q)?.[0] ?? (q.includes('<w:numPr>') ? '<w:pStyle w:val="BodyText"/>' : ''); q = style + q.replace(/<w:pStyle [^>]*>/, '')
      if (unie && !/<w:spacing /.test(q)) q = q.replace(/(?=<w:(?:ind|jc) )|$/, `<w:spacing w:line="${Math.round(unie * 1.5 * 20)}" w:lineRule="atLeast"/>`)
      return `<w:pPr>${q}${marque ? `<w:rPr>${corpsXml(+marque)}</w:rPr>` : ''}</w:pPr>`
    }) + '</w:p>'
  })
  let n = lire('word/numbering.xml')
  if (n) {
    n = n.replace(/<w:abstractNum w:abstractNumId="990">.*?<\/w:abstractNum>/s, s => s.replace(/<w:lvl w:ilvl="(\d)">.*?<\/w:lvl>/gs, (l, k) => l.replace(/<w:ind [^>]*>/, `<w:ind w:left="${PAS * (+k + 1)}" w:hanging="0"/>`).replace(/<w:lvlText [^>]*>/, '<w:suff w:val="nothing"/><w:lvlText w:val=""/>')))
    if (points.length) { const x = numeroter(points); n = n.replace(/(?=<w:num )/, x.modeles).replace('</w:numbering>', x.nums + '</w:numbering>'); d = d.replace(/<w:numId w:val="@(\d+)@"\/>/g, (_, i) => `<w:numId w:val="${points[i].liste.num}"/>`) }
    poser('word/numbering.xml', n)
  }
  // Les numéros de page des renvois et des listes : Word les calcule à l'ouverture, après une question.
  if (/ (PAGEREF|TOC) /.test(d)) {
    const s = lire('word/settings.xml'); if (s && !s.includes('w:updateFields')) poser('word/settings.xml', s.replace(/(?=<w:(?:hdrShapeDefaults|footnotePr|endnotePr|compat|docVars|rsids)\b)|(?=<\/w:settings>)/, '<w:updateFields w:val="true"/>'))
    poser('word/styles.xml', lire('word/styles.xml').replace('</w:styles>', STYLES_LISTES + '</w:styles>'))
  }
  if (mention) d = enTete(mention, d, lire, poser)
  poser('word/document.xml', d); return ecrireZip(z)
}
