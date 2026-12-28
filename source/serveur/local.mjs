// L'éditeur sur la machine d'une personne, sans nginx : une adresse 127.0.0.1, une clé propre au document, un seul programme à la fois sur les données.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'

const memes = (a, b) => { const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? '')); return y.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y) }
/** Montre qu'on connaît la clé sans la donner. */
export const preuve = (cle, hasard) => crypto.createHmac('sha256', cle).update('atelier:' + hasard).digest('hex')
const signer = (cle, t) => crypto.createHmac('sha256', cle).update('entrer:' + t).digest('hex'), DUREE = 10 * 60e3
/** Adresse d'entrée valable dix minutes : la clé elle-même ne passe ni par l'historique du navigateur ni par la liste des programmes. */
export const entree = (port, cle, t = Date.now()) => `http://127.0.0.1:${port}/entrer?t=${t}&billet=${signer(cle, t)}`
const billetValable = (u, cle) => { const t = Number(u.searchParams.get('t')); return Math.abs(Date.now() - t) < DUREE && memes(u.searchParams.get('billet'), signer(cle, t)) }
/** L'éditeur de ce document répond-il sur ce port ? Rend { version, pid }, ou null : un autre programme ne connaît pas la clé. */
export const vivant = (port, cle, delai = 1500) => new Promise(ok => {
  const n = crypto.randomBytes(16).toString('hex')
  const q = http.get({ host: '127.0.0.1', port, path: '/sante?n=' + n, timeout: delai }, r => { let t = ''; r.setEncoding('utf8'); r.on('data', d => { if (t.length < 2000) t += d }); r.on('end', () => { try { const o = JSON.parse(t); ok(memes(o.preuve, preuve(cle, n)) ? o : null) } catch { ok(null) } }) })
  q.on('timeout', () => q.destroy()); q.on('error', () => ok(null))
})
/** Deux programmes sur les mêmes données abîmeraient le journal. Un verrou resté après une coupure est repris. */
export async function verrouiller(dossier, port, cle) {
  fs.mkdirSync(dossier, { recursive: true, mode: 0o700 }); const f = path.join(dossier, 'verrou')
  const poser = () => { fs.writeFileSync(f, JSON.stringify({ pid: process.pid, port }), { flag: 'wx', mode: 0o600 }); process.on('exit', () => { try { fs.unlinkSync(f) } catch {} }) }
  try { return poser() } catch (e) { if (e.code !== 'EEXIST') throw e }
  let v = {}; try { v = JSON.parse(fs.readFileSync(f, 'utf8')) } catch {}
  if (v.port && await vivant(v.port, cle)) throw new Error('ce document est déjà ouvert sur le port ' + v.port)
  fs.unlinkSync(f); poser()
}

/** Contrôle de chaque requête. Rend null quand elle peut passer, sinon la réponse à faire. */
export function portier({ port, cle, version }) {
  const hotes = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]), origines = new Set([...hotes].map(x => 'http://' + x)), temoin = 'atelier_' + port
  const cookie = q => String(q.headers.cookie ?? '').split(/;\s*/).find(x => x.startsWith(temoin + '='))?.slice(temoin.length + 1)
  return {
    origine: o => origines.has(o),
    examiner(q, u) {
      // Un site malveillant peut faire pointer son propre nom vers 127.0.0.1 : seul le nom de la machine locale est accepté.
      if (!hotes.has(q.headers.host)) return { code: 403 }
      if (u.pathname === '/sante') return { code: 200, json: { preuve: preuve(cle, String(u.searchParams.get('n') ?? '').slice(0, 64)), version, pid: process.pid } }
      if (u.pathname === '/entrer') return billetValable(u, cle) ? { code: 303, entetes: { location: '/', 'set-cookie': `${temoin}=${cle}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000` } } : { code: 403 }
      return memes(cookie(q), cle) ? null : { code: 403 }
    },
  }
}
