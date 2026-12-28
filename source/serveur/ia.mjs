// Seul endroit qui appelle Claude : `claude -p`, sans accès aux fichiers ni au terminal, réponse en JSON contrôlée.
// Pour changer de compte ou de moteur, il suffit de modifier ce fichier ou la configuration « ia ».
import { spawn } from 'node:child_process'; import { EventEmitter } from 'node:events'; import fs from 'node:fs'
import { MODELES, modeleConnu } from '../commun/modeles.mjs'

/** Contrôle minimal d'une réponse contre son schéma JSON (types, champs requis, valeurs permises). */
export function conforme(v, s, ou = 'réponse') {
  const t = Array.isArray(v) ? 'array' : v === null ? 'null' : Number.isInteger(v) && s.type === 'integer' ? 'integer' : typeof v
  if (s.type && t !== s.type && !(s.type === 'number' && t === 'integer')) throw new Error(`${ou} : ${s.type} attendu`)
  if (s.enum && !s.enum.includes(v)) throw new Error(`${ou} : valeur inattendue`)
  if (t === 'object') { for (const r of s.required ?? []) if (!(r in v)) throw new Error(`${ou} : champ « ${r} » absent`); for (const [k, x] of Object.entries(s.properties ?? {})) if (k in v) conforme(v[k], x, `${ou}.${k}`) }
  if (t === 'array') v.forEach((x, i) => conforme(x, s.items ?? {}, `${ou}[${i}]`))
  return v
}

export class Ia extends EventEmitter {
  constructor({ commande = 'claude', paralleles = 2, modeles = {}, effort = {}, delai = 420, environnement = {}, heriter = [], dossier = process.cwd() } = {}) {
    super(); Object.assign(this, { commande: [commande].flat(), paralleles, modeles: { ...Object.fromEntries(Object.keys(MODELES).map(k => [k, k])), ...modeles }, effort, delai, environnement, heriter, dossier })
    this.file = []; this.actifs = new Map(); this.etat = 'inconnu'; this.detail = ''; this.suivant = 0; this.essais = 0
  }
  resume() { const vu = l => l.filter(x => !x.direct); return { etat: this.etat, detail: this.detail, absent: !!this.absent, actifs: vu([...this.actifs.values()]).map(x => ({ id: x.id, titre: x.titre, debut: x.debut })), attente: vu(this.file).map(x => ({ id: x.id, titre: x.titre })), reprise: this.pause > Date.now() ? this.pause : 0 } }
  signaler(etat, detail = '') { if (etat) { this.etat = etat; this.detail = detail } this.emit('etat', this.resume()) }
  /** priorite : 0 = message de l'auteur, 1 = bouton, 2 = détecteur. direct : réponse rapide, sur une place à part, une à la fois par « voie ». */
  demander({ titre, systeme, demande, schema, web = false, modele = 'fort', priorite = 1, fil = null, direct = false, voie = '', delai = this.delai }) {
    return new Promise((ok, non) => {
      this.file.push({ id: ++this.suivant, titre, systeme, demande, schema, web, modele, priorite, fil, direct, voie, delai, ok, non })
      this.file.sort((a, b) => a.priorite - b.priorite || a.id - b.id); this.signaler(); this.avancer()
    })
  }
  annuler(fil) {
    for (const x of this.file.filter(x => x.fil === fil)) { this.file.splice(this.file.indexOf(x), 1); x.non(Object.assign(new Error('annulé'), { code: 'annule' })) }
    for (const x of this.actifs.values()) if (x.fil === fil) { x.annule = true; x.processus?.kill('SIGTERM') }
    this.signaler()
  }
  avancer() {
    if (this.ferme || this.pause > Date.now()) return
    while (this.file.length) {
      // Une place reste toujours libre pour les demandes de l'auteur : le détecteur n'occupe jamais tout.
      const l = [...this.actifs.values()], n = l.filter(a => !a.direct).length
      const i = this.file.findIndex(x => x.direct ? !l.some(a => a.direct && a.voie === x.voie) : n < this.paralleles && (x.priorite < 2 || (!l.some(a => a.priorite === 2) && (this.paralleles === 1 || n < this.paralleles - 1))))
      if (i < 0) return
      const [x] = this.file.splice(i, 1); x.debut = Date.now(); this.actifs.set(x.id, x); this.signaler()
      this.lancer(x).then(r => { this.essais = 0; this.actifs.delete(x.id); this.signaler('pret'); x.ok(r) }, e => {
        this.actifs.delete(x.id)
        if (this.ferme) return x.non(Object.assign(new Error('arrêt du programme'), { code: 'arret' })) // la demande reste en attente et repart au démarrage suivant
        if (x.annule) { this.signaler(); return x.non(Object.assign(new Error('annulé'), { code: 'annule' })) }
        // Fable a sa propre limite : Opus prend le relais, et la réponse le dit.
        if (e.code === 'limite' && x.modele === 'fable') { this.file.unshift({ ...x, modele: 'opus' }); return this.signaler() }
        if (['connexion', 'limite'].includes(e.code)) {
          // Rien n'est perdu : la demande reste en file, et on réessaie plus tard, de moins en moins souvent.
          this.file.unshift(x); this.essais++; this.absent = !!e.absent; const attente = Math.min(e.code === 'connexion' ? 120e3 : 300e3 * this.essais, 1800e3)
          this.pause = Date.now() + attente; setTimeout(() => this.avancer(), attente + 50).unref?.(); return this.signaler(e.code, e.message)
        }
        this.signaler('pret'); x.non(e)
      }).finally(() => this.avancer())
    }
  }
  reessayer() { this.pause = 0; this.avancer() }
  lancer(x) {
    const [cmd, ...avant] = this.commande
    const outils = x.web ? 'WebSearch,WebFetch' : ''
    const a = [...avant, '-p', '--output-format', 'json', ...(x.direct ? [] : ['--json-schema', JSON.stringify(x.schema)]), '--system-prompt', x.direct ? `${x.systeme}\nRéponds seulement par un objet JSON conforme à ce schéma, sans rien autour : ${JSON.stringify(x.schema)}` : x.systeme, '--tools', outils, '--permission-mode', 'dontAsk', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence']
    if (x.web) a.push('--allowedTools', 'WebSearch', 'WebFetch')
    if (this.modeles[x.modele]) a.push('--model', this.modeles[x.modele]); if (x.modele === 'fable') a.push('--fallback-model', this.modeles.opus); if (this.effort[x.modele]) a.push('--effort', this.effort[x.modele])
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'fr_BE.UTF-8', DISABLE_AUTOUPDATER: '1', ...this.environnement }
    for (const k of ['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_API_KEY', ...this.heriter]) if (process.env[k]) env[k] = process.env[k]
    if (x.direct) env.MAX_THINKING_TOKENS = '0' // une faute de frappe ne demande pas de réflexion : trois secondes au lieu de quarante
    fs.mkdirSync(this.dossier, { recursive: true })
    return new Promise((ok, non) => {
      const p = x.processus = spawn(cmd, a, { cwd: this.dossier, env, stdio: ['pipe', 'pipe', 'pipe'] }); let s = '', e = ''
      const garde = setTimeout(() => { x.trop = true; p.kill('SIGTERM'); setTimeout(() => p.kill('SIGKILL'), 5000).unref() }, x.delai * 1000)
      p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8') // une lettre accentuée peut tomber à cheval sur deux morceaux
      p.stdout.on('data', d => { if (s.length < 4e6) s += d }); p.stderr.on('data', d => { if (e.length < 2e4) e += d })
      p.on('error', err => { clearTimeout(garde); non(Object.assign(new Error(err.code === 'ENOENT' ? 'Claude n’est pas installé sur cette machine' : err.message), { code: 'connexion', absent: err.code === 'ENOENT' })) })
      p.stdin.on('error', () => {}); p.stdin.end(x.demande)
      p.on('close', code => {
        clearTimeout(garde); if (x.trop) return non(Object.assign(new Error('Claude a mis trop de temps à répondre'), { code: 'delai' }))
        let r = null; try { r = JSON.parse(s); if (Array.isArray(r)) r = r.findLast(z => z.type === 'result') } catch {}
        const brut = (r?.is_error || !r ? [r?.result, r?.errors?.join?.(' '), e, r ? '' : s].filter(Boolean).join(' ') : '').slice(0, 600)
        if (/not logged in|\/login|authenticat|oauth|invalid api key|401|token has expired/i.test(brut)) return non(Object.assign(new Error('Claude doit être reconnecté'), { code: 'connexion' }))
        if (/usage limit|rate.?limit|limit reached|hit your .*limit|overloaded|429|529/i.test(brut)) return non(Object.assign(new Error('Limite d’utilisation atteinte'), { code: 'limite' }))
        if (!r || r.is_error || code) return non(Object.assign(new Error('Claude n’a pas pu répondre'), { code: 'echec', brut }))
        try { const v = r.structured_output ?? JSON.parse(/\{[^]*\}/.exec(String(r.result))?.[0]); conforme(v, x.schema)
          // Le modèle qui a vraiment répondu : celui demandé, sauf si un autre a pris le relais.
          const vus = Object.keys(r.modelUsage ?? {}), est = k => vus.some(u => u.includes(k)), servi = modeleConnu(x.modele) ? vus.length && !est(x.modele) ? Object.keys(MODELES).find(est) ?? x.modele : x.modele : null
          Object.defineProperty(v, 'modele', { value: servi, enumerable: false }); ok(v) } catch (err) { non(Object.assign(new Error('Réponse illisible'), { code: 'echec', brut: err.message })) }
      })
    })
  }
  /** Un appel qui n'a pas obéi à la demande d'arrêt est coupé : rien ne continue après l'arrêt du programme. */
  couper() { for (const x of this.actifs.values()) x.processus?.kill('SIGKILL') }
  fermer() { this.ferme = true; for (const x of this.actifs.values()) x.processus?.kill('SIGTERM') }
}
