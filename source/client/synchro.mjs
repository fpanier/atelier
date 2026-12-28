// Enregistrement et direct : les modifications partent dès qu'elles sont faites, celles de Claude arrivent sans déplacer la page.
import { collab, receiveTransaction, sendableSteps, getVersion } from 'prosemirror-collab'
import { Step } from 'prosemirror-transform'
import { schema } from '../commun/schema.mjs'

export const moi = 'n' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
export const greffon = version => collab({ version, clientID: moi })
export const base = () => document.body.dataset.base

/** Au plus 500 pas et 2 Mo par envoi : un long travail hors ligne part en plusieurs fois. */
export const lot = etapes => { const l = []; let n = 0; for (const p of etapes) { const j = p.toJSON(); n += JSON.stringify(j).length; if (l.length && (l.length >= 500 || n > 2e6)) break; l.push(j) } return l }
const reseau = (u, o) => fetch(u, o).catch(() => { throw new Error('Pas de connexion au serveur') })
export class SessionExpiree extends Error {}
export async function appel(chemin, corps, brut) {
  const r = await reseau(base() + 'api/' + chemin, corps === undefined ? { redirect: 'manual' } : { method: 'POST', redirect: 'manual', headers: { 'content-type': brut ? 'application/octet-stream' : 'application/json' }, body: brut ? corps : JSON.stringify(corps) })
  if (r.type === 'opaqueredirect' || r.status === 401) throw new SessionExpiree('Session expirée')
  const o = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(o.erreur ?? 'Erreur ' + r.status), { code: r.status, ...o }); return o
}

export class Synchro {
  constructor({ vue, sansBouger, evenement, etat }) { Object.assign(this, { vue, sansBouger, evenement, etat }); this.attentes = []; this.maj = 0; this.echecs = 0 }
  get enAttente() { return !!sendableSteps(this.vue.state) }
  get version() { return getVersion(this.vue.state) }
  ouvrir() {
    this.flux?.close(); const f = this.flux = new EventSource(`${base()}api/flux?version=${this.version}&t=${this.maj}`)
    const sur = (t, g) => f.addEventListener(t, e => { if (f === this.flux) g(JSON.parse(e.data)) })
    f.onopen = () => { this.echecs = 0; this.lie = true; this.dire(); this.envoyer() }
    f.onerror = () => { if (f !== this.flux) return; f.close(); this.lie = false; this.dire(); clearTimeout(this.relance); this.relance = setTimeout(() => this.verifier(), Math.min(1000 * 2 ** this.echecs++, 20000)) }
    sur('pas', o => this.recevoir(o)); sur('recharger', () => this.recharger())
    for (const t of ['fil', 'reglages', 'ia', 'versions', 'bonjour']) sur(t, o => { if (t === 'fil') this.maj = Math.max(this.maj, o.fil.maj); this.evenement(t, o) })
  }
  /** Avant de rouvrir le direct, une requête simple dit si la session a expiré ou si le réseau manque. */
  async verifier() { try { await appel('versions'); this.expiree = false } catch (e) { this.expiree = e instanceof SessionExpiree; if (this.expiree || !e.code) { this.dire(); clearTimeout(this.relance); this.relance = setTimeout(() => this.verifier(), Math.min(1000 * 2 ** this.echecs++, 20000)); return } } this.dire(); this.ouvrir() }
  recevoir(o) {
    // Un accent en deux touches ou un mot en cours de composition ne supporte aucun changement : on attend, trois secondes au plus.
    if (this.retenus) { this.retenus.push(o); return }
    if (this.vue.composing) { this.retenus = [o]; const debut = Date.now(), voir = () => { if (this.vue.composing && Date.now() - debut < 3000) return setTimeout(voir, 40); const l = this.retenus; this.retenus = null; for (const x of l) this.recevoir(x) }; setTimeout(voir, 40); return }
    const { version, pas, client, clients } = o, ici = this.version, debut = version - pas.length
    if (version <= ici) return
    if (debut > ici) return this.ouvrir()
    const k = ici - debut, etapes = pas.slice(k).map(p => Step.fromJSON(schema, p)), qui = (clients ?? pas.map(() => client)).slice(k)
    const tr = receiveTransaction(this.vue.state, etapes, qui, { mapSelectionBackward: !qui.every(x => x === 'correcteur') }) // une lettre ajoutée au mot où se trouve le curseur se place avant lui
    if (qui.every(x => x === moi)) this.vue.dispatch(tr); else this.sansBouger(() => this.vue.dispatch(tr))
    this.liberer()
  }
  async envoyer() {
    if (this.envoi) return
    const s = sendableSteps(this.vue.state); if (!s) { this.dire(); return this.liberer() }
    this.envoi = true; this.dire(); let encore = 0
    try {
      this.secourir(s); const pas = lot(s.steps)
      await appel('pas', { version: s.version, pas, client: moi })
      if (this.version === s.version) this.vue.dispatch(receiveTransaction(this.vue.state, s.steps.slice(0, pas.length), pas.map(() => moi)))
      this.expiree = false; this.rates = 0; this.panne = null
    } catch (e) {
      this.expiree = e instanceof SessionExpiree; this.panne = e.code >= 500 ? e.message : null
      if (e.code === 409) { encore = 250; if (!this.lie || (this.rates = (this.rates ?? 0) + 1) > 6) { this.rates = 0; this.ouvrir() } }
      else if ([400, 413, 422].includes(e.code)) { this.bloque = e.message; this.dire(); return }
      else encore = Math.min(1500 * 2 ** (this.rates = (this.rates ?? 0) + 1), 20000)
    } finally { this.envoi = false }
    if (encore) { this.dire(); clearTimeout(this.encore); this.encore = setTimeout(() => this.envoyer(), encore) } else this.envoyer()
  }
  /** Copie locale du texte pas encore confirmé, au cas où le navigateur se fermerait. */
  secourir(s) { try { const t = s.steps.map(p => p.slice?.content?.textBetween?.(0, p.slice.content.size, '\n') ?? '').join(''); if (t.trim()) localStorage.setItem('atelier-secours', JSON.stringify({ t: Date.now(), texte: t })) } catch {} }
  liberer() {
    if (this.enAttente) return
    try { localStorage.removeItem('atelier-secours') } catch {}
    const l = this.attentes; this.attentes = []; for (const f of l) f(this.version)
  }
  /** Appelle fn quand tout est enregistré : les positions valent alors pour la version donnée. */
  aJour(fn) { if (this.enAttente || this.envoi) { this.attentes.push(fn); this.envoyer() } else fn(this.version) }
  recharger() { this.flux?.close(); if (this.enAttente) { this.bloque = 'Le texte du serveur a trop avancé'; this.dire() } else location.reload() }
  dire() { this.etat(this.bloque ? 'bloque' : this.expiree ? 'expiree' : this.panne && this.enAttente ? 'panne' : this.enAttente ? (this.lie ? 'envoi' : 'horsligne') : this.lie ? 'enregistre' : 'horsligne', this.bloque || this.panne) }
}
