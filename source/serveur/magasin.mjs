// Le livre et tout ce qui l'entoure : texte, fils (messages, commentaires, suggestions, alertes), réglages, versions.
// Rien n'est confirmé au navigateur avant d'être écrit dans le journal ; un instantané évite de tout rejouer.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { EventEmitter } from 'node:events'
import { Step, Mapping } from 'prosemirror-transform'
import { schema, documentVide, blocs, motsDe, trouver } from '../commun/schema.mjs'; import { porteur } from '../commun/porter.mjs'
import { MODELE } from '../commun/modeles.mjs'; import { TOUS_TYPES } from '../commun/veille.mjs'
import { etatDe } from '../commun/edition.mjs'

const MEMOIRE = 20000, RECENTS = 2000, GARDE_JOURNAL = 60 * 864e5, RESERVE = 20e6
/** Une ancre suit le texte ; un point ne s'étire pas sur ce qu'on écrit à sa suite. */
const deplacer = (x, m) => { if (x.de === x.a) { const p = m.map(x.de, -1); return { ...x, de: p, a: p } } const [de, a] = m.etendue(x.de, x.a); return { ...x, de, a } }
/** Le disque a refusé l'écriture : rien n'est changé en mémoire, le navigateur garde son texte et réessaie. */
export class Ecriture extends Error { constructor(e) { super(e.code === 'ENOSPC' || e.code === 'EDQUOT' ? 'Le disque du serveur est plein : ce n’est pas encore enregistré' : 'Le serveur ne peut pas écrire sur son disque : ce n’est pas encore enregistré', { cause: e }); this.code = 'ECRITURE' } }
/** writeSync peut n'écrire qu'une partie sans erreur : on continue jusqu'au dernier octet. */
const ecrireTout = (d, b) => { for (let i = 0; i < b.length;) { const n = fs.writeSync(d, b, i, b.length - i); if (!n) throw Object.assign(new Error('écriture incomplète'), { code: 'ENOSPC' }); i += n } }
/** Écrit à côté, vérifie, puis remplace d'un coup : l'ancien fichier reste entier en cas d'échec. */
export const ecrireSur = (f, contenu) => {
  const t = f + '.' + process.pid + '.tmp'; let d
  try { d = fs.openSync(t, 'w', 0o640); ecrireTout(d, Buffer.from(contenu)); fs.fsyncSync(d); fs.closeSync(d); d = null; fs.renameSync(t, f) } catch (e) { if (d) try { fs.closeSync(d) } catch {} try { fs.unlinkSync(t) } catch {} throw new Ecriture(e) }
}
export const REGLAGES = { suivi: 'claude', detecteur: true, correction: true, chapitres: true, these: '', lecteurs: '', voix: '', prochaine: '', tailles: {}, modele: MODELE, numerotation: 'continue', titresNumerotes: false, veille: 'discret', suggestions: TOUS_TYPES, cloture: 'forme' }

export class Magasin extends EventEmitter {
  constructor(dossier, { titre = 'Mon livre', reglages = {} } = {}) {
    super(); this.setMaxListeners(200)
    this.dossier = dossier; this.titre = titre; this.depart = { ...REGLAGES, ...reglages } // réglages d'un document neuf
    for (const d of ['', 'journal', 'versions', 'images']) fs.mkdirSync(path.join(dossier, d), { recursive: true, mode: 0o750 })
    this.charger()
  }
  f(...x) { return path.join(this.dossier, ...x) }

  charger() {
    const i = this.f('etat.json')
    const e = fs.existsSync(i) ? JSON.parse(fs.readFileSync(i, 'utf8')) : null
    this.version = e?.version ?? 0; this.sequence = e?.sequence ?? 0
    this.doc = e ? schema.nodeFromJSON(e.doc) : documentVide(this.titre); this.doc.check()
    this.fils = new Map((e?.fils ?? []).map(x => [x.id, x])); this.reglages = { ...this.depart, ...e?.reglages }
    this.position = e?.position ?? null; this.controles = new Map(e?.controles ?? []); this.ecartes = e?.ecartes ?? []; this.compteurs = e?.compteurs ?? {}
    // Correction en direct : dernières corrections, mots que l'auteur garde, paragraphes déjà relus.
    this.corrections = e?.corrections ?? []; this.gardes = e?.gardes ?? []; this.relus = new Set(e?.relus ?? [])
    // Les derniers pas restent connus après un redémarrage : un texte tapé hors ligne peut encore s'y raccorder.
    const q = e?.recents, pas = (q?.pas ?? []).map(p => Step.fromJSON(schema, p)), suite = q && q.base + pas.length === this.version
    this.base = suite ? q.base : this.version; this.pas = suite ? pas : []; this.cartes = this.pas.map(p => p.getMap()); this.clients = suite ? q.clients : []
    let rejoues = 0
    for (const j of fs.readdirSync(this.f('journal')).filter(x => x.endsWith('.jsonl')).sort()) {
      if (e && j.slice(0, 10) < (e.jour ?? '')) continue
      let brut = fs.readFileSync(this.f('journal', j))
      // Une ligne sans fin de ligne n'a jamais été confirmée : on la retire pour que la suite s'écrive proprement.
      const fin = brut.lastIndexOf(10) + 1
      if (fin < brut.length) { fs.truncateSync(this.f('journal', j), fin); brut = brut.subarray(0, fin); console.error('journal : dernière ligne incomplète, retirée') }
      for (const l of brut.toString('utf8').split('\n')) {
        if (!l) continue
        let o; try { o = JSON.parse(l) } catch { const i = l.lastIndexOf('{"n":'); o = JSON.parse(l.slice(Math.max(i, 0))); console.error('journal : début de ligne abîmé, ignoré') } // reste d'une écriture refusée, collé devant une ligne valable
        if (o.n <= this.sequence) continue
        if (o.n !== this.sequence + 1) throw new Error(`journal : l’opération ${this.sequence + 1} manque dans ${j}`)
        this.rejouer(o); this.sequence = o.n; rejoues++
      }
    }
    if (rejoues) console.log(`journal : ${rejoues} opérations rejouées`)
    this.aEcrire = rejoues
    // Le journal se relit à partir de ce premier état : il doit exister avant la première modification.
    if (!e && !rejoues) { this.aEcrire = 1; try { this.instantane() } catch (x) { console.error('premier état :', x.message) } }
  }
  rejouer(o) {
    if (o.pas) { this.poser(o.pas.map(p => Step.fromJSON(schema, p)), o.client); if (o.t) this.ecrit = o.t }
    if (o.fil) this.fils.set(o.fil.id, o.fil)
    if (o.fils) for (const f of o.fils) this.fils.set(f.id, f)
    if (o.reglages) Object.assign(this.reglages, o.reglages)
    if ('position' in o) this.position = o.position
    if (o.controle) this.controles.set(o.controle[0], o.controle[1])
    if (o.ecarte) this.ecartes.push(o.ecarte)
    if (o.compteur) this.compteurs = o.compteur
    this.noter(o)
  }
  noter({ corrections, garde, retablie, vider }) {
    if (corrections) this.corrections = [...this.corrections, ...corrections].slice(-300)
    if (garde) this.gardes = [...this.gardes, garde].slice(-3000)
    if (retablie) this.corrections = this.corrections.map(c => c.id === retablie ? { ...c, etat: 'retablie' } : c)
    if (vider) this.corrections = []
  }
  retenir(garde) { this.journaliser({ garde }); this.noter({ garde }) }
  /** Simple mémoire de travail : perdue, elle ne coûte qu'une relecture. */
  noterRelus(l) { for (const h of l) { this.relus.delete(h); this.relus.add(h) } if (this.relus.size > 40000) this.relus = new Set([...this.relus].slice(-30000)); this.aEcrire++; this.prevoir(20000) }
  /** À appeler AVANT de changer la mémoire. En cas d'échec, le journal revient à sa taille d'avant et rien n'a changé. */
  journaliser(o) {
    const n = this.sequence + 1, jour = new Date().toISOString().slice(0, 10)
    try {
      if (this.aCouper !== undefined && this.fd) { fs.ftruncateSync(this.fd, this.aCouper); this.aCouper = undefined }
      if (this.jourOuvert !== jour || !this.fd) { if (this.fd) { const d = this.fd; this.fd = null; fs.closeSync(d) } this.fd = fs.openSync(this.f('journal', jour + '.jsonl'), 'a', 0o640); this.jourOuvert = jour }
      const avant = fs.fstatSync(this.fd).size
      try { ecrireTout(this.fd, Buffer.from(JSON.stringify({ n, t: Date.now(), ...o }) + '\n')); fs.fsyncSync(this.fd) } catch (e) { try { fs.ftruncateSync(this.fd, avant) } catch { this.aCouper = avant } throw e }
    } catch (e) { if (!this.echec) console.error('journal :', e.message); this.echec = Date.now(); throw new Ecriture(e) }
    this.sequence = n; this.aEcrire++; this.echec = 0
    this.prevoir(this.aEcrire > 400 ? 0 : 20000)
  }
  /** L'instantané se fait toujours après coup, jamais au milieu d'une opération. */
  prevoir(dans) { clearTimeout(this.minuterie); this.minuterie = setTimeout(() => { try { this.instantane() } catch (e) { console.error('instantané :', e.message); this.prevoir(60000) } }, dans); this.minuterie.unref() }
  /** Faux quand le disque est presque plein ou refuse d'écrire : inutile alors de faire travailler Claude pour rien. */
  peutEcrire() { if (this.placeLibre() < RESERVE) return false; if (!this.echec) return true; if (Date.now() - this.echec < 15000) return false; try { this.journaliser({}); return true } catch { return false } }
  placeLibre() { if (!(Date.now() - (this.place?.t ?? 0) < 5000)) { let o = Infinity; try { const s = fs.statfsSync(this.dossier); o = s.bavail * s.bsize } catch {} this.place = { t: Date.now(), o } } return this.place.o }
  recents() {
    const pas = [], n = this.pas.length; let k = n, taille = 0
    while (k > 0 && n - k < RECENTS) { const j = this.pas[k - 1].toJSON(); taille += JSON.stringify(j).length; if (taille > 2e6) break; pas.push(j); k-- }
    return { base: this.version - pas.length, pas: pas.reverse(), clients: this.clients.slice(k) }
  }
  purger() { for (const j of fs.readdirSync(this.f('journal'))) if (/^\d{4}-\d\d-\d\d\.jsonl$/.test(j) && Date.now() - Date.parse(j.slice(0, 10)) > GARDE_JOURNAL) fs.unlinkSync(this.f('journal', j)) }
  instantane() {
    clearTimeout(this.minuterie); if (!this.aEcrire) return
    if (this.controles.size > 6000) this.controles = new Map([...this.controles].slice(-4000))
    ecrireSur(this.f('etat.json'), JSON.stringify({ format: 1, jour: new Date().toISOString().slice(0, 10), version: this.version, sequence: this.sequence, doc: this.doc.toJSON(), fils: [...this.fils.values()], reglages: this.reglages, position: this.position, controles: [...this.controles], ecartes: this.ecartes, compteurs: this.compteurs, corrections: this.corrections, gardes: this.gardes, relus: [...this.relus], recents: this.recents() }))
    this.aEcrire = 0; const j = new Date().toISOString().slice(0, 10); if (this.purge !== j) { this.purge = j; this.purger() }
  }
  fermer() { try { this.instantane() } catch (e) { console.error('instantané :', e.message) } clearTimeout(this.minuterie); if (this.fd) { fs.closeSync(this.fd); this.fd = null; this.jourOuvert = null } }

  // --- texte -------------------------------------------------------------------------------------------------
  /** Le texte tel qu'il serait après ces pas, sans rien changer. */
  essayer(pas) { let doc = this.doc; for (const p of pas) { const r = p.apply(doc); if (r.failed) throw new Error('modification refusée : ' + r.failed); doc = r.doc } doc.check(); return doc }
  poser(pas, client, doc = this.essayer(pas)) {
    const m = porteur(this.doc, pas); this.doc = doc; this.change = true; this.ecrit = Date.now(); const cartes = pas.map(p => p.getMap())
    this.version += pas.length; this.pas.push(...pas); this.cartes.push(...cartes); for (const _ of pas) this.clients.push(client)
    if (this.pas.length > MEMOIRE) { const k = this.pas.length - MEMOIRE; this.pas.splice(0, k); this.cartes.splice(0, k); this.clients.splice(0, k); this.base += k }
    for (const f of this.fils.values()) if (f.ancre) f.ancre = deplacer(f.ancre, m)
    if (this.position) for (const k of ['haut', 'ancre', 'tete']) if (Number.isFinite(this.position[k])) this.position[k] = m.map(this.position[k], -1)
    return cartes
  }
  /** Pas envoyés par un navigateur. Rend false si sa version est dépassée : il se remet à jour puis renvoie. */
  recevoir(version, pasJson, client) {
    if (version !== this.version) return false
    this.engager(pasJson.map(p => Step.fromJSON(schema, p)), client); return true
  }
  /** Essayer, écrire, puis seulement changer le texte et le diffuser. Un fil joint s'écrit sur la même ligne : les deux, ou rien. */
  engager(pas, client, fil = null, plus = null) {
    const doc = this.essayer(pas), json = pas.map(p => p.toJSON()); if (pas.length) this.versionAuto()
    if (fil) fil = { ...fil, maj: Date.now(), ...(fil.ancre && { ancre: deplacer(fil.ancre, porteur(this.doc, pas)) }) }
    this.journaliser({ ...(pas.length && { pas: json, client }), ...(fil && { fil }), ...plus })
    if (plus) this.noter(plus)
    if (pas.length) { this.poser(pas, client, doc); this.emit('pas', { version: this.version, pas: json, client }) }
    if (fil) { this.fils.set(fil.id, fil); this.emit('fil', { version: this.version, fil }) }
  }
  /** Plusieurs modifications et un fil préparés ensemble, puis écrits d'un seul coup. */
  brouillon() { return new Brouillon(this) }
  /** Modification faite par le programme : fn(etat) rend { pas } ou null. */
  modifier(fn, client = 'claude') { const r = fn(etatDe(this.doc)); if (!r?.pas?.length) return r ?? null; this.engager(r.pas, client); return r }
  depuis(version) { return version < this.base || version > this.version ? null : { version: this.version, pas: this.pas.slice(version - this.base).map(p => p.toJSON()), clients: this.clients.slice(version - this.base) } }
  /** Reporte une position lue à une version passée sur le texte d'aujourd'hui. */
  reporter(pos, version, cote = 1) { if (version < this.base) return null; return new Mapping(this.cartes.slice(version - this.base)).mapResult(pos, cote) }

  // --- fils --------------------------------------------------------------------------------------------------
  poserFil(f) {
    f.maj = Date.now(); this.journaliser({ fil: f }); this.fils.set(f.id, f); this.emit('fil', { version: this.version, fil: f }); return f
  }
  /** Plusieurs fils d'un coup, en une seule écriture. */
  poserFils(l) { if (!l.length) return; for (const f of l) f.maj = Date.now(); this.journaliser({ fils: l }); for (const f of l) { this.fils.set(f.id, f); this.emit('fil', { version: this.version, fil: f }) } }
  creerFil(f) { return this.poserFil({ id: crypto.randomBytes(8).toString('hex'), cree: Date.now(), etat: 'ouvert', messages: [], ...f }) }
  regler(r) { this.journaliser({ reglages: r }); Object.assign(this.reglages, r); this.emit('reglages', this.reglages) }
  noterPosition(p) { const t = Date.now(); if (t - (this.dernierePosition ?? 0) > 5000) { this.journaliser({ position: p }); this.dernierePosition = t } else this.aEcrire++; this.position = p }
  noterControle(h, v) { this.journaliser({ controle: [h, v] }); this.controles.set(h, v) }
  ecarter(e) { this.journaliser({ ecarte: e }); this.ecartes.push(e) }
  /** Le compte vaut même si le disque est plein : il sert de plafond. */
  compter(type) { const j = new Date().toISOString().slice(0, 10), c = this.compteurs.jour === j ? { ...this.compteurs } : { jour: j }; c[type] = (c[type] ?? 0) + 1; this.compteurs = c; try { this.journaliser({ compteur: c }) } catch (e) { if (e.code !== 'ECRITURE') throw e } return c }

  // --- versions ----------------------------------------------------------------------------------------------
  compterMots() { return blocs(this.doc).reduce((s, b) => s + motsDe(b), 0) }
  /** Une version qui ne peut pas s'écrire n'empêche jamais d'enregistrer le texte. */
  /** Garde le livre tel qu'il est juste AVANT une modification, toutes les 30 minutes de travail : après une pause, le texte de la veille est donc gardé avant d'être touché. */
  versionAuto() { try { if (this.change !== false && Date.now() - (this.derniereVersion ??= this.versions()[0]?.date ?? 0) > 30 * 60e3) this.garder('', true, this.ecrit) } catch (e) { console.error('version automatique :', e.message); this.derniereVersion = Date.now() - 25 * 60e3 } }
  garder(nom, auto = false, ecrit = null) {
    const date = ecrit ?? Date.now(); this.derniereVersion = Date.now(); this.change = false
    const id = new Date(date).toISOString().replace(/[-:.]/g, '') + (auto ? '-auto' : '-nommee')
    ecrireSur(this.f('versions', id + '.json'), JSON.stringify({ id, nom: String(nom).slice(0, 120), auto, date, mots: this.compterMots(), doc: this.doc.toJSON() }))
    this.elaguer(); this.emit('versions'); return id
  }
  /** Versions automatiques : toutes pendant 3 jours, puis la dernière de chaque jour. Les versions nommées restent. */
  elaguer() {
    const vus = new Set()
    for (const x of fs.readdirSync(this.f('versions')).filter(x => x.endsWith('-auto.json')).sort().reverse()) {
      const j = x.slice(0, 8), age = Date.now() - Date.parse(`${j.slice(0, 4)}-${j.slice(4, 6)}-${j.slice(6, 8)}`)
      if (age > 3 * 864e5 && vus.has(j)) fs.unlinkSync(this.f('versions', x)); vus.add(j)
    }
  }
  versions() {
    const c = this.cacheVersions ??= new Map()
    return fs.readdirSync(this.f('versions')).filter(x => x.endsWith('.json')).sort().reverse().slice(0, 300).map(x => {
      if (!c.has(x)) { let m = null; try { const { doc, ...reste } = JSON.parse(fs.readFileSync(this.f('versions', x), 'utf8')); if (doc) m = reste } catch (e) { console.error('version illisible, ignorée :', x, e.message) } c.set(x, m) }
      return c.get(x)
    }).filter(Boolean)
  }
  lireVersion(id) { if (!/^\d{8}T\d{9}Z-(auto|nommee)$/.test(id)) return null; const f = this.f('versions', id + '.json'); try { return schema.nodeFromJSON(JSON.parse(fs.readFileSync(f, 'utf8')).doc) } catch { return null } }
  restaurer(id) {
    const d = this.lireVersion(id); if (!d) return false
    this.garder('Avant le retour à une version précédente'); const actifs = [...this.fils.values()].filter(f => f.ancre)
    this.modifier(e => { const tr = e.tr.replaceWith(0, e.doc.content.size, d.content); return { pas: tr.steps } }, 'restauration')
    this.journaliser({ vider: true }); this.noter({ vider: true }) // les corrections d'avant ne disent plus rien du texte revenu
    const l = blocs(this.doc); this.poserFils(actifs.map(f => { const p = this.retrouver(f.ancre.citation, l); return { ...f, ancre: p ? { ...f.ancre, ...p, perdu: false } : { ...f.ancre, perdu: true } } }))
    return true
  }
  /** Retrouve un passage cité dans le texte. */
  retrouver(citation, l = blocs(this.doc)) {
    const x = trouver(l, citation?.slice(0, 300)); return x && { de: x.b.positions[x.r[0]], a: x.b.positions[x.r[1] - 1] + 1 }
  }
}

/** Copie de travail du livre : on y prépare des modifications, rien n'est écrit avant « valider ». */
class Brouillon {
  constructor(m) { this.m = m; this.etat = etatDe(m.doc); this.pas = []; this.carte = new Mapping() }
  get doc() { return this.etat.doc }
  /** Une modification refusée lève une erreur et laisse le brouillon comme il était. */
  modifier(fn) { const r = fn(this.etat); if (!r?.pas?.length) return r ?? null; r.etat.doc.check(); this.etat = r.etat; for (const p of r.pas) { this.pas.push(p); this.carte.appendMap(p.getMap()) } return r }
  reporter(pos, version, cote = 1) { const p = this.m.reporter(pos, version, cote); if (!p) return null; const q = this.carte.mapResult(p.pos, cote); return { pos: q.pos, deleted: p.deleted || q.deleted } }
  /** L'ancre du fil est celle d'avant ces modifications : elle est reportée en même temps que le texte. */
  valider(fil = null, client = 'claude') { if (this.pas.length || fil) this.m.engager(this.pas, client, fil) }
}
