// Détecteur d'erreurs : relit chaque paragraphe terminé, une fois, et ne signale que ce qu'il peut prouver.
// Rouge : contradiction avec les analyses de référence ou avec une source en ligne retrouvée mot pour mot.
// Orange : phrase plus affirmative que la preuve. Sans citation retrouvée par le programme, aucune alerte.
import { sansNumeros } from './taches.mjs'
import crypto from 'node:crypto'
import { blocs, estTitre, chercher, mots, motsDe, normaliser, trouver } from '../commun/schema.mjs'
import { racines } from './constats.mjs'; import { verifierCitation } from './sources.mjs'
const S = { type: 'string' }, I = { type: 'integer' }, L = items => ({ type: 'array', items }), O = (p, req = Object.keys(p)) => ({ type: 'object', properties: p, required: req })
const CORR = L(O({ texte: S, note: S }))
const PASSE1 = O({ alertes: L(O({ bloc: I, genre: { type: 'string', enum: ['contradiction', 'trop_fort'] }, phrase: S, extrait: I, citation: S, explication: S, corrections: CORR })), a_verifier: L(O({ bloc: I, phrase: S, doute: S })) })
const PASSE2 = O({ verdict: { type: 'string', enum: ['faux', 'pas_de_probleme'] }, url: S, titre: S, citation: S, explication: S, corrections: CORR }, ['verdict'])
export const cle = t => crypto.createHash('sha1').update(normaliser(t).s.trim()).digest('hex').slice(0, 16)
const CLES = new WeakMap(), cleDe = b => { let h = CLES.get(b.noeud); if (!h) CLES.set(b.noeud, h = cle(b.texte)); return h } // un paragraphe inchangé n'est pas recalculé à chaque tour
const nombres = t => (t.match(/\d+(?:[.,]\d+)?/g) ?? []).map(x => x.replace('.', ',')).sort().join()
/** Même affirmation : mêmes chiffres et l'essentiel des mêmes mots. */
export const memeAffirmation = (a, b) => { if (nombres(a) !== nombres(b)) return false; const x = new Set(racines(a)), y = new Set(racines(b)); if (!x.size || !y.size) return false; const n = [...x].filter(r => y.has(r)).length; return n / (x.size + y.size - n) >= .55 }

export class Detecteur {
  constructor({ magasin, ia, constats, taches, chargeur, calme = 40, lot = 5, plafond = 200, pas = 4 }) {
    Object.assign(this, { m: magasin, ia, constats, taches, chargeur, calme, lot, plafond }); this.vus = new Map(); this.actif = false; this.faits = 0
    this.minuterie = setInterval(() => this.tour().catch(e => { if (!['annule', 'arret'].includes(e.code)) console.error('détecteur', e.message, e.brut ?? '') }), pas * 1000); this.minuterie.unref()
    this.m.on('pas', () => { this.nettoyer = true })
  }
  controlable(b) { return !estTitre(b) && !['titre-livre', 'sous-titre'].includes(b.style) && motsDe(b) >= 8 && !/(^|\s)@c\b/i.test(b.texte) }
  resume() { return { actif: this.m.reglages.detecteur, appels: this.m.compteurs.jour === new Date().toISOString().slice(0, 10) ? this.m.compteurs.detecteur ?? 0 : 0, plafond: this.plafond, attente: this.enAttente ?? 0 } }
  /** Retire les alertes dont la phrase n'est plus dans le texte. */
  revoir() {
    if (!this.nettoyer) return; this.nettoyer = false; const l = blocs(this.m.doc)
    for (const f of this.m.fils.values()) if (f.type === 'alerte' && f.etat === 'ouvert' && !trouver(l, f.phrase)) this.m.poserFil({ ...f, etat: 'resolu', fin: 'passage modifié' })
  }
  async tour() {
    if (!this.m.peutEcrire()) return; this.revoir(); if (!this.m.reglages.detecteur || this.actif) return
    const t = Date.now(), l = blocs(this.m.doc), presents = new Set(), prets = []
    for (const [i, b] of l.entries()) {
      if (!this.controlable(b)) continue
      const h = cleDe(b); presents.add(h); if (this.m.controles.has(h)) continue
      if (!this.vus.has(h)) this.vus.set(h, t); if (t - this.vus.get(h) >= this.calme * 1000) prets.push({ i, b, h })
    }
    for (const h of this.vus.keys()) if (!presents.has(h)) this.vus.delete(h)
    this.enAttente = prets.length; if (!prets.length || this.resume().appels >= this.plafond) return
    this.actif = true
    const lot = prets.slice(0, this.lot)
    // Résultat impossible à enregistrer : on attend cinq minutes avant de refaire le contrôle.
    try { await this.controler(lot) } catch (e) { if (e.code === 'ECRITURE') for (const x of lot) this.vus.set(x.h, Date.now() + 300e3); throw e } finally { this.actif = false }
  }
  async controler(lot) {
    const extraits = new Map(), version = this.m.version
    const texte = lot.map(({ b }, k) => { const ex = this.constats.chercher(b.texte, 7); for (const x of ex) extraits.set(x.id, x); return `[${k + 1}|${b.style}] ${b.texte.replace(/\n/g, ' ')}\nExtraits les plus proches : ${ex.map(x => x.id).join(', ') || 'aucun'}` }).join('\n\n')
    const ecartes = this.m.ecartes.filter(e => lot.some(({ b }) => { const p = new Set(racines(b.texte)), r = racines(e.phrase); return r.length && r.filter(x => p.has(x)).length / r.length > .5 })).slice(-12)
    const demande = ['EXTRAITS DES ANALYSES DE RÉFÉRENCE\n' + [...extraits.values()].map(x => `(extrait ${x.id}) ${x.titre} > ${x.section}\n${x.texte}`).join('\n\n'),
      ecartes.length && 'REMARQUES DÉJÀ ÉCARTÉES PAR L’AUTEUR\n' + ecartes.map(e => `- « ${e.phrase} » : ${e.explication}${e.raison ? ` (raison de l’auteur : ${e.raison})` : ''}`).join('\n'),
      'BLOCS À CONTRÔLER\n' + texte].filter(Boolean).join('\n\n---\n\n')
    const systeme = this.taches.consigne('detecteur')
    let r
    try { r = await this.ia.demander({ titre: 'Détecteur d’erreurs', systeme, demande, schema: PASSE1, modele: 'rapide', priorite: 2, fil: 'detecteur' }) } catch (e) {
      // Un paragraphe qui fait échouer l'appel ne doit pas bloquer les suivants ni tourner en boucle.
      if (e.code === 'echec' || e.code === 'delai') { const n = this.rates = Math.min((this.rates ?? 0) + 1, 10); for (const x of lot) this.vus.set(x.h, Date.now() + n * 60e3) } throw e
    }
    this.rates = 0; this.m.compter('detecteur')
    for (const a of r.alertes) {
      const c = lot[a.bloc - 1], x = extraits.get(a.extrait)
      if (!c || !x || !chercher(c.b.texte, a.phrase) || mots(a.citation) < 3 || !chercher(x.texte, a.citation)) { console.log('alerte écartée faute de preuve'); continue }
      this.alerter(c, version, { gravite: a.genre === 'contradiction' ? 'rouge' : 'orange', phrase: a.phrase, explication: sansNumeros(a.explication, lot.map(z => z.b), extraits), corrections: a.corrections, source: { titre: `${x.titre} > ${x.section}`, url: this.constats.lien(x), citation: a.citation, controle: 'retrouvee', interne: true } })
    }
    for (const a of r.a_verifier.slice(0, 3)) {
      const c = lot[a.bloc - 1]; if (!c || !chercher(c.b.texte, a.phrase) || this.deja(a.phrase)) continue
      const v = await this.ia.demander({ titre: 'Détecteur d’erreurs, en ligne', systeme: this.taches.consigne('detecteur-web'), demande: `PARAGRAPHE\n${c.b.texte}\n\nAFFIRMATION À CONTRÔLER (« phrase »)\n${a.phrase}\n\nDOUTE\n${a.doute}`, schema: PASSE2, web: true, modele: 'fort', priorite: 2, fil: 'detecteur' })
      this.m.compter('detecteur'); if (v.verdict !== 'faux' || !v.url || !v.citation || !v.explication) continue
      const controle = await verifierCitation(v.url, v.citation, this.chargeur)
      if (controle === 'absente') { console.log('alerte en ligne écartée : citation introuvable'); continue }
      this.alerter(c, version, { gravite: controle === 'retrouvee' ? 'rouge' : 'info', phrase: a.phrase, explication: v.explication, corrections: v.corrections ?? [], source: { titre: v.titre || v.url, url: v.url, citation: v.citation, controle } })
    }
    for (const x of lot) this.m.noterControle(x.h, Date.now()); this.faits += lot.length
  }
  /** Déjà écartée par l'auteur, ou déjà affichée. */
  deja(phrase) { return this.m.ecartes.some(e => memeAffirmation(e.phrase, phrase)) || [...this.m.fils.values()].some(f => f.type === 'alerte' && f.etat === 'ouvert' && memeAffirmation(f.phrase, phrase)) }
  alerter(c, version, a) {
    if (this.deja(a.phrase)) return
    const p = this.m.retrouver(a.phrase); if (!p) return // le passage a changé pendant le contrôle : il sera relu
    this.m.creerFil({ type: 'alerte', etat: 'ouvert', gravite: a.gravite, phrase: a.phrase, ancre: { ...p, citation: a.phrase }, explication: a.explication, source: a.source,
      propositions: a.corrections.slice(0, 3).map(x => ({ id: crypto.randomBytes(4).toString('hex'), mode: 'remplacer', avant: a.phrase, motif: '', options: [x], etat: 'proposee' })) })
  }
  /** « Overruled » : l'alerte disparaît et la même affirmation n'est plus jamais signalée. */
  ecarter(id, raison = '') {
    const f = this.m.fils.get(id); if (f?.type !== 'alerte') return false
    this.m.ecarter({ phrase: f.phrase, explication: f.explication, raison: String(raison).slice(0, 500), date: Date.now() }); this.m.poserFil({ ...f, etat: 'ecarte', raison }); return true
  }
  fermer() { clearInterval(this.minuterie) }
}
