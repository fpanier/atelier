// Le programme, pas l'IA, rouvre chaque lien et vérifie que la citation s'y trouve.
import dns from 'node:dns/promises'; import net from 'node:net'; import { spawn } from 'node:child_process'
import { normaliser } from '../commun/schema.mjs'; import { racines, texteDe } from './constats.mjs'
// IPv4 : tout sauf les plages internes. IPv6 : seulement l'espace public, sans les formes qui cachent une adresse IPv4.
const INTERNES = new net.BlockList(), PUBLIC6 = new net.BlockList(), CACHE4 = new net.BlockList()
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) INTERNES.addSubnet(a, n, 'ipv4')
PUBLIC6.addSubnet('2000::', 3, 'ipv6'); for (const [a, n] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]]) CACHE4.addSubnet(a, n, 'ipv6')
const prive = ip => { try { return net.isIPv4(ip) ? INTERNES.check(ip, 'ipv4') : !PUBLIC6.check(ip, 'ipv6') || CACHE4.check(ip, 'ipv6') } catch { return true } }
const LONG = 3e6 // caractères lus au plus : au-delà d'un rapport de 1 000 pages, on ne garde que le début
export async function adresseSure(u) {
  let x; try { x = new URL(u) } catch { return false }
  if (!/^https?:$/.test(x.protocol) || x.username || x.password || (x.port && !['80', '443'].includes(x.port))) return false
  const h = x.hostname.replace(/^\[|\]$/g, ''); if (net.isIP(h)) return !prive(h)
  try { const l = await dns.lookup(h, { all: true }); return l.length > 0 && l.every(i => !prive(i.address)) } catch { return false }
}
const serrer = t => normaliser(t).s.replace(/[^\p{L}\p{N}%]+/gu, ' ').trim()
export const contient = (texte, citation) => {
  const t = serrer(texte), morceaux = citation.split(/\s*(?:\[?…\]?|\[?\.{3}\]?)\s*/).map(serrer).filter(Boolean)
  return morceaux.some(m => m.split(' ').length >= 3) && morceaux.every(m => t.includes(m))
}
/** Texte d'un rapport en PDF, si pdftotext est installé. Rend null sinon. */
export const textePdf = octets => new Promise(ok => {
  const p = spawn('pdftotext', ['-q', '-enc', 'UTF-8', '-', '-'], { stdio: ['pipe', 'pipe', 'ignore'], env: { PATH: process.env.PATH, LANG: 'C.UTF-8' } }), l = []; let n = 0
  const garde = setTimeout(() => p.kill('SIGKILL'), 20000); p.on('error', () => { clearTimeout(garde); ok(null) }); p.stdin.on('error', () => {}); p.stdin.end(octets)
  p.stdout.on('data', d => { n += d.length; if (n > 8e6) p.kill('SIGKILL'); else l.push(d) }); p.on('close', c => { clearTimeout(garde); ok(c === 0 ? Buffer.concat(l).toString('utf8').replace(/(\p{L})[-\u00ad]\n(\p{Ll})/gu, '$1$2') : null) })
})
const cache = new Map()
/** Texte d'une page ou d'un PDF public, ou null s'il n'a pas pu être lu. */
export async function lirePage(url, chargeur = fetch) {
  let page = cache.get(url); if (page !== undefined) return page
  page = null
  try {
    let u = url
    for (let k = 0; k < 5; k++) {
      if (!await adresseSure(u)) break
      const r = await chargeur(u, { redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'atelier-livre/1.0 (verification de citations)', accept: 'text/html,application/pdf;q=0.9,text/plain;q=0.8' } })
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = new URL(r.headers.get('location'), u).href; await r.body?.cancel(); continue }
      const type = r.headers.get('content-type') ?? '', pdf = /application\/pdf/.test(type), max = pdf ? 20e6 : 4e6
      if (!r.ok || !(pdf || /text\/(html|plain)|xhtml/.test(type))) { await r.body?.cancel(); break }
      const l = []; let n = 0; for await (const m of r.body) { n += m.length; if (n > max) break; l.push(m) }
      if (pdf) page = n > max ? null : await textePdf(Buffer.concat(l))
      else page = texteDe(new TextDecoder(/charset=([\w-]+)/i.exec(type)?.[1] ?? 'utf-8').decode(Buffer.concat(l)))
      break
    }
  } catch { page = null }
  if (page !== null) page = page.length < 200 ? null : page.slice(0, LONG)
  if (cache.size > 200) cache.delete(cache.keys().next().value); cache.set(url, page); setTimeout(() => cache.delete(url), 3600e3).unref()
  return page
}
/** Les passages d'une page qui ont le plus de mots en commun avec la question, dans l'ordre du texte. */
export async function passagesDe(url, question, chargeur, n = 7) {
  const page = await lirePage(url, chargeur); if (!page) return null
  const m = page.split(/\s+/), q = new Set(racines(question)), l = []
  for (let i = 0; i < m.length; i += 90) { const t = m.slice(i, i + 130).join(' '); l.push({ i, t, s: new Set(racines(t).filter(r => q.has(r))).size }) }
  return l.filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, n).sort((a, b) => a.i - b.i).map(x => x.t)
}
/** Rend « retrouvee », « absente » (page lue, passage introuvable) ou « illisible » (page non lue). */
export async function verifierCitation(url, citation, chargeur = fetch) {
  if (!citation || citation.split(/\s+/).length < 3) return 'illisible'
  const page = await lirePage(url, chargeur)
  return page === null ? 'illisible' : contient(page, citation) ? 'retrouvee' : 'absente'
}
