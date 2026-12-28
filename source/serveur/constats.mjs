// Index des analyses de référence : pages HTML déjà publiées, découpées en extraits, cherchées par mots (BM25).
// L'index se refait seul quand les pages changent. Aucune IA ici.
import fs from 'node:fs'; import path from 'node:path'
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', ucirc: 'û', icirc: 'î', oelig: 'œ', ndash: '-', mdash: '-', hellip: '…', times: '×', minus: '−', euro: '€', thinsp: ' ', ensp: ' ', emsp: ' ' }
export const decoder = t => t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => { if (e[0] !== '#') return ENT[e] ?? m; const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1); try { return String.fromCodePoint(n) } catch { return ' ' } })
const SAUTER = new Set('script style svg noscript template'.split(' ')), COLLER = new Set('b strong em i span a sup sub u small mark abbr cite code time'.split(' '))
/** Texte d'une page, balises retirées. Une seule lecture du début à la fin : une page piégée ne peut pas bloquer le programme. */
export function texteDe(h) {
  const r = [], absent = new Set(); let i = 0
  // Cherche la fin d'un élément ; ce qui n'a pas été trouvé une fois n'est plus jamais cherché.
  const fin = (motif, de) => { if (absent.has(motif)) return -1; const re = new RegExp(motif, 'gi'); re.lastIndex = de; const m = re.exec(h); if (!m) { absent.add(motif); return -1 } return m.index + m[0].length }
  while (i < h.length) {
    const d = h.indexOf('<', i); if (d < 0) { r.push(h.slice(i)); break }
    if (d > i) r.push(h.slice(i, d))
    const m = /^<(\/?)([a-z][a-z0-9-]*|[!?])/i.exec(h.slice(d, d + 40)); if (!m) { r.push('<'); i = d + 1; continue }
    const nom = m[2].toLowerCase(); let f = -1
    if (h.startsWith('<!--', d)) f = fin('-->', d + 4); else if (!m[1] && SAUTER.has(nom)) f = fin(`</${nom}>`, d + 1)
    if (f < 0) { f = fin('>', d); if (f < 0) { r.push(h.slice(d)); break } }
    if (!COLLER.has(nom)) r.push(' '); i = f
  }
  return decoder(r.join('')).replace(/[\s\u00a0\u202f]+/g, ' ').replace(/ ([,.)\]])/g, '$1').trim()
}
const VIDES = new Set('le la les un une des de du d l et ou en au aux a à dans par pour sur avec sans que qui quoi dont ce cet cette ces il elle on ils elles se s ne n pas plus est sont été être ont avoir c y qu son sa ses leur leurs mais donc car si entre comme aussi très the of and to in for is'.split(' '))
export const racines = t => (t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/\d+(?:[.,]\d+)?|[a-z]{2,}/g) || []).filter(m => !VIDES.has(m)).map(m => /\d/.test(m) ? m.replace('.', ',') : m.replace(/(ements?|ations?|iques?|elles?|eurs?|euses?|aux|es|s|e)$/, '').slice(0, 9) || m)

/** Un texte simple ou un Markdown se lit comme une page : « # » ouvre une section, une ligne vide sépare deux paragraphes. */
const enPage = (nom, t) => {
  const sur = x => x.replace(/&/g, '&amp;').replace(/</g, '&lt;'), titre = /^#{1,4}\s+(.+)$/m.exec(t)?.[1] ?? nom.replace(/\.\w+$/, '')
  return `<title>${sur(titre)}</title>` + t.split(/\r?\n/).map(l => { const m = /^(#{1,4})\s+(.+)$/.exec(l); return m ? `</p><h${m[1].length}>${sur(m[2])}</h${m[1].length}>` : l.trim() ? sur(l) : '</p>' }).join('\n')
}

export class Constats {
  constructor({ dossiers = [], exclure = [], adresse = '', formats = ['html'] } = {}) { Object.assign(this, { dossiers, exclure, adresse, formats }); this.extraits = []; this.rafraichir() }
  voulu(f) { return this.formats.includes(path.extname(f).slice(1).toLowerCase()) }
  empreinte() { return this.dossiers.map(d => { try { const r = fs.realpathSync(d); return r + ':' + fs.readdirSync(r).filter(x => this.voulu(x)).map(x => { try { return x + fs.statSync(path.join(r, x)).mtimeMs } catch { return x + ':illisible' } }).join() } catch { return d + ':absent' } }).join('|') }
  rafraichir() {
    const e = this.empreinte(); if (e === this.vu) return false; this.vu = e
    const extraits = [], vus = new Set()
    for (const d of this.dossiers) {
      let l = []; try { l = fs.readdirSync(d).filter(x => this.voulu(x) && !this.exclure.includes(x)).sort((a, b) => (a === 'index.html') - (b === 'index.html')) } catch { console.error('analyses introuvables : ' + d) }
      for (const f of l) for (const x of this.lire(d, f)) { const k = x.texte.slice(0, 400); if (!vus.has(k)) { vus.add(k); extraits.push({ id: extraits.length + 1, ...x }) } }
    }
    // Dossier absent un instant, pendant une mise en ligne : on garde l'index d'avant et on réessaie.
    if (!extraits.length && this.extraits.length) { this.vu = null; return false }
    this.indexer(extraits); return true
  }
  /** Une page illisible est signalée et sautée : elle n'empêche ni le démarrage ni la lecture des autres. */
  lire(d, f) { try { const t = fs.readFileSync(path.join(d, f), 'utf8'); return this.decouper(f, /\.html?$/i.test(f) ? t : enPage(f, t)) } catch (e) { console.error('analyse illisible, ignorée :', f, e.message); return [] } }
  decouper(page, html) {
    const titre = texteDe((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) ?? ['', page])[1])
    let c = html.replace(/<head\b[\s\S]*?<\/head>/i, '').replace(/<(script|style|svg|nav|footer|noscript|template|button|select)\b[\s\S]*?<\/\1>/gi, ' ')
    const r = []; let section = titre, ancre = '', cours = ''
    const vider = () => { const t = cours.trim(); if (t.split(' ').length >= 8) r.push({ page, titre, section, ancre, texte: t }); cours = '' }
    const ajouter = t => { if (!t) return; if ((cours + t).split(' ').length > 170) vider(); if (t.split(' ').length > 220) { for (const m of t.match(/(?:\S+\s+){1,160}\S*/g) ?? []) { cours = m; vider() } } else cours += (cours ? ' ' : '') + t }
    const re = /<h([1-4])\b([^>]*)>([\s\S]*?)<\/h\1>|<(?:section|div|details|figure)\b[^>]*\bid="([^"]+)"[^>]*>|<\/(?:p|li|tr|figcaption|summary|dd|blockquote|caption)>/gi
    let p = 0, m
    while ((m = re.exec(c))) {
      ajouter(texteDe(c.slice(p, m[1] ? m.index : re.lastIndex))); p = re.lastIndex
      if (m[1]) { vider(); const t = texteDe(m[3]).replace(/^(\d+(?:\.\d+)*)(?=\p{Lu}[\p{Ll}'’])/u, '$1. '); if (t) section = t; ancre = (/\bid="([^"]+)"/.exec(m[2]) ?? ['', ancre])[1] } else if (m[4]) { vider(); ancre = m[4] }
    }
    ajouter(texteDe(c.slice(p))); vider(); return r
  }
  indexer(extraits) {
    this.extraits = extraits; this.post = new Map(); let total = 0
    extraits.forEach((x, i) => { const l = racines(x.section + ' ' + x.texte); x.n = l.length; total += l.length; const f = new Map(); for (const r of l) f.set(r, (f.get(r) ?? 0) + 1); for (const [r, n] of f) { if (!this.post.has(r)) this.post.set(r, []); this.post.get(r).push([i, n]) } })
    this.moyenne = total / (extraits.length || 1)
  }
  chercher(question, n = 10) {
    if (!n) return []
    const s = new Map(), N = this.extraits.length
    for (const r of new Set(racines(question))) { const l = this.post.get(r); if (!l) continue; const idf = Math.log(1 + (N - l.length + .5) / (l.length + .5)); for (const [i, f] of l) s.set(i, (s.get(i) ?? 0) + idf * f * 2.2 / (f + 1.2 * (.25 + .75 * this.extraits[i].n / this.moyenne))) }
    const parPage = new Map(), r = []
    const tri = [...s].sort((a, b) => b[1] - a[1]), seuil = (tri[0]?.[1] ?? 0) * .4 // les extraits à peine liés brouillent la réponse
    for (const [i, score] of tri) { if (score < seuil) break; const x = this.extraits[i], k = parPage.get(x.page) ?? 0; if (k >= 4) continue; parPage.set(x.page, k + 1); r.push({ ...x, score }); if (r.length >= n) break }
    return r
  }
  lien(x) { return this.adresse ? this.adresse.replace(/\/?$/, '/') + x.page + (x.ancre ? '#' + x.ancre : '') : '' }
  resume() { return { extraits: this.extraits.length, pages: new Set(this.extraits.map(x => x.page)).size } }
}
