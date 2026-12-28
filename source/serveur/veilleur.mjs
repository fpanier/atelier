// Suggestions en direct : selon le niveau de veille choisi, Claude lit ce que l'auteur vient d'écrire et propose, sans jamais toucher au texte.
// L'auteur choisit le niveau, les types de suggestions, puis prend, écarte ou confie chaque suggestion à Claude.
import crypto from 'node:crypto'; import { Mapping } from 'prosemirror-transform'
import { blocs, estTitre, chercher, mots, motsDe, plan, trouver } from '../commun/schema.mjs'
import { NIVEAUX, TYPES_S, typesSurs } from '../commun/veille.mjs'
import { cle, memeAffirmation } from './detecteur.mjs'; import { racines } from './constats.mjs'; import { sansNumeros, francais } from './taches.mjs'
const S = { type: 'string' }, I = { type: 'integer' }, L = items => ({ type: 'array', items }), O = p => ({ type: 'object', properties: p, required: Object.keys(p) })
const SCHEMA = O({ suggestions: L(O({ bloc: I, type: { type: 'string', enum: Object.keys(TYPES_S) }, phrase: S, constat: S, options: L(O({ texte: S, note: S })) })) })
const CLES = new WeakMap(), cleDe = b => { let h = CLES.get(b.noeud); if (!h) CLES.set(b.noeud, h = cle(b.texte)); return h }
const RACINES = new WeakMap(), racinesDe = b => { let r = RACINES.get(b.noeud); if (!r) RACINES.set(b.noeud, r = new Set(racines(b.texte))); return r }
const chiffres = t => new Set((t.match(/\d+(?:[.,]\d+)?/g) ?? []).map(x => x.replace(',', '.')))
/** Part commune de deux ensembles de mots. */
const parente = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n) }
// Une remarque de style propose toujours un texte ; les autres peuvent n'être qu'une remarque.
const AVEC_TEXTE = new Set(['style'])

export class Veilleur {
  constructor({ magasin, ia, constats, taches, plafond = 400, lot = 3, pas = 1, modele = 'sonnet', calme }) {
    Object.assign(this, { m: magasin, ia, constats, taches, plafond, lot, modele, calme }); this.connus = new Set(); this.lus = []; this.vus = new Map(); this.debut = Date.now(); this.actif = false; this.attendre = 0; this.rates = 0; this.precedent = this.m.reglages.veille; this.partir()
    // Ce que Claude écrit lui-même, ou une version restaurée, n'appelle pas de suggestion.
    this.m.on('pas', o => { this.nettoyer = true; if (['claude', 'restauration'].includes(o.client)) this.connaitre(o.pas.length) })
    this.m.on('reglages', r => { if (r.veille !== this.precedent) { this.precedent = r.veille; this.partir() } })
    this.minuterie = setInterval(() => this.tour().catch(e => { if (!['annule', 'arret'].includes(e.code)) console.error('veille', e.message, e.brut ?? '') }), pas * 1000); this.minuterie.unref()
  }
  get niveau() { const n = NIVEAUX[this.m.reglages.veille]; return n?.calme ? { ...n, ...(this.calme !== undefined && { calme: this.calme }) } : null }
  get types() { return (typesSurs(this.m.reglages.suggestions) ?? '').split(',').filter(Boolean) }
  get appels() { const c = this.m.compteurs; return c.jour === new Date().toISOString().slice(0, 10) ? c.veille ?? 0 : 0 }
  ouvertes() { return [...this.m.fils.values()].filter(f => f.type === 'suggestion' && f.etat === 'ouvert') }
  resume() { const n = this.niveau; return { niveau: this.m.reglages.veille, appels: this.appels, plafond: this.plafond, lit: this.actif, pleine: !!n && this.ouvertes().length >= n.ouvertes } }
  /** Le texte déjà là au départ ne se relit pas en bloc : la veille porte sur ce que l'auteur écrit et là où il s'arrête. */
  partir() { this.debut = Date.now(); this.vus.clear(); this.connus = new Set(blocs(this.m.doc).map(cleDe)) }
  connaitre(n) {
    const cartes = this.m.cartes.slice(-n), l = []; cartes.forEach((c, i) => { const suite = new Mapping(cartes.slice(i + 1)); c.forEach((_a, _b, de, a) => l.push([suite.map(de, -1), suite.map(a, 1)])) })
    if (l.length) for (const b of blocs(this.m.doc)) if (l.some(([de, a]) => de <= b.fin && a >= b.pos)) this.connus.add(cleDe(b))
  }
  lisible(b) { return !estTitre(b) && !['titre-livre', 'sous-titre', 'legende'].includes(b.style) && motsDe(b) >= 8 && !/(^|\s)@c\b/i.test(b.texte) }
  /** Un paragraphe à peine retouché n'est pas relu. */
  dejaLu(b) { return this.lus.some(x => x.h === cleDe(b) || parente(x.r, racinesDe(b)) > .88) }
  revoir() {
    if (!this.nettoyer) return; this.nettoyer = false; const l = blocs(this.m.doc)
    for (const f of this.ouvertes()) if (!trouver(l, f.phrase)) this.m.poserFil({ ...f, etat: 'resolu', fin: 'passage modifié' })
  }
  async tour() {
    if (!this.m.peutEcrire()) return; this.revoir(); const n = this.niveau, t = Date.now()
    if (!n || this.actif || t < this.attendre || !this.types.length || this.appels >= this.plafond || this.ouvertes().length >= n.ouvertes) return
    const l = blocs(this.m.doc), p = this.m.position, presents = new Set(), prets = [], travaux = [...this.m.fils.values()].filter(f => f.etat === 'attente' && f.ancre).map(f => f.ancre)
    for (const [i, b] of l.entries()) {
      if (!this.lisible(b) || travaux.some(x => x.de < b.fin && Math.max(x.a, x.de + 1) > b.pos)) continue; const h = cleDe(b)
      const arret = n.curseur && p?.t > this.debut && p.tete > b.pos && p.tete < b.fin && t - p.t >= n.calme * 1000
      if (this.connus.has(h) && !arret) continue; if (this.dejaLu(b)) { this.connus.add(h); continue }
      presents.add(h); if (!this.vus.has(h)) this.vus.set(h, t); if (arret && this.connus.has(h) || t - this.vus.get(h) >= n.calme * 1000) prets.push({ i, b, h, ici: p?.tete > b.pos && p?.tete < b.fin })
    }
    for (const h of this.vus.keys()) if (!presents.has(h)) this.vus.delete(h)
    if (!prets.length) return; prets.sort((x, y) => y.ici - x.ici); this.actif = true
    try { await this.lire(prets.slice(0, this.lot), l, n); this.rates = 0 } catch (e) { if (['echec', 'delai', 'ECRITURE'].includes(e.code)) this.attendre = Date.now() + Math.min(++this.rates * 30e3, 600e3); throw e } finally { this.actif = false }
  }
  async lire(lot, l, n) {
    const types = this.types, extraits = new Map(), niveau = this.m.reglages.veille, pris = new Set(lot.map(x => x.i))
    const texte = lot.map(({ b }, k) => { for (const x of this.constats.chercher(b.texte, 4)) extraits.set(x.id, x); return `[${k + 1}|${b.style}] ${b.texte.replace(/\n/g, ' ')}` }).join('\n')
    const autour = lot.map(({ i }, k) => { const t = l.findLast((b, j) => j <= i && estTitre(b)); return `Autour du bloc ${k + 1}${t ? `, section « ${t.texte} »` : ''}\n` + [i - 2, i - 1, i + 1].filter(j => l[j]?.texte.trim() && !pris.has(j)).map(j => `${j < i ? 'Avant' : 'Après'} : ${l[j].texte.replace(/\s+/g, ' ').slice(0, 700)}`).join('\n') }).join('\n\n')
    const proches = types.includes('coherence') ? l.map((b, j) => ({ b, j, n: Math.max(...lot.map(x => Math.abs(x.i - j) < 3 ? 0 : parente(racinesDe(x.b), racinesDe(b)))) })).filter(x => x.n > .14 && !pris.has(x.j)).sort((x, y) => y.n - x.n).slice(0, 5) : []
    const passees = [...this.m.fils.values()].filter(f => f.type === 'suggestion').sort((a, b) => b.maj - a.maj), ecartees = passees.filter(f => f.etat === 'ecarte').slice(0, 12), prises = passees.filter(f => f.etat === 'resolu' && f.propositions.some(p => p.etat === 'reprise')).slice(0, 5)
    const p = plan(this.m.doc), dire = f => `- (${TYPES_S[f.genre]?.nom}) « ${f.phrase.slice(0, 160)} » : ${f.explication}${f.raison ? ` Raison de l’auteur : ${f.raison}` : ''}`
    const demande = [this.taches.livre(), p.length && 'PLAN DU LIVRE\n' + p.map(t => '  '.repeat(t.niveau - 1) + t.texte).join('\n'),
      extraits.size && 'EXTRAITS DES ANALYSES DE RÉFÉRENCE\n' + [...extraits.values()].slice(0, 8).map(x => `(extrait ${x.id}) ${x.titre} > ${x.section}\n${x.texte}`).join('\n\n'),
      proches.length && 'AUTRES PASSAGES DU LIVRE SUR LE MÊME SUJET\n' + proches.map(x => '- ' + x.b.texte.replace(/\s+/g, ' ').slice(0, 600)).join('\n'),
      prises.length && 'SUGGESTIONS QUE L’AUTEUR A PRISES\n' + prises.map(dire).join('\n'), ecartees.length && 'SUGGESTIONS QUE L’AUTEUR A ÉCARTÉES\n' + ecartees.map(dire).join('\n'),
      `NIVEAU DEMANDÉ : ${niveau}, ${n.parBloc} suggestion${n.parBloc > 1 ? 's' : ''} au plus par bloc\nTYPES PERMIS\n` + types.map(k => `- ${k} : ${TYPES_S[k].aide}`).join('\n'), 'CONTEXTE\n' + autour, 'BLOCS À LIRE\n' + texte].filter(Boolean).join('\n\n---\n\n')
    const r = await this.ia.demander({ titre: 'Suggestions', systeme: this.taches.consigne('suggestions'), demande, schema: SCHEMA, direct: true, voie: 'veille', modele: this.modele, priorite: 2, delai: 90, fil: 'veille' })
    this.m.compter('veille'); for (const { b, h } of lot) { this.connus.add(h); this.lus.push({ h, r: racinesDe(b) }) } if (this.lus.length > 400) this.lus.splice(0, 100)
    if (this.m.reglages.veille !== niveau) return; const parBloc = new Map(), analyses = [...extraits.values()].map(x => x.texte).join(' ')
    for (const s of r.suggestions) {
      const x = lot[s.bloc - 1], t = x && chercher(x.b.texte, s.phrase), k = parBloc.get(x) ?? 0; if (!t || !this.types.includes(s.type) || k >= n.parBloc || !s.constat.trim() || this.ouvertes().length >= n.ouvertes) continue
      const phrase = x.b.texte.slice(...t), permis = chiffres(x.b.texte + ' ' + analyses)
      // Un chiffre que ni le paragraphe ni les analyses ne contiennent n'est jamais proposé.
      const options = s.options.map(o => ({ texte: francais(o.texte.trim()), note: o.note })).filter(o => o.texte && o.texte !== phrase && [...chiffres(o.texte)].every(c => permis.has(c))).slice(0, 2)
      if ((!options.length && (AVEC_TEXTE.has(s.type) || s.options.length)) || this.deja(phrase, s.type)) continue
      const ou = this.m.retrouver(phrase); if (!ou) continue // le passage a changé pendant la lecture : il sera relu
      parBloc.set(x, k + 1); this.m.creerFil({ type: 'suggestion', etat: 'ouvert', genre: s.type, phrase, ancre: { ...ou, citation: phrase }, explication: sansNumeros(s.constat, lot.map(z => z.b), extraits), propositions: options.length ? [{ id: crypto.randomBytes(4).toString('hex'), mode: 'remplacer', avant: phrase, motif: '', options, etat: 'proposee' }] : [] })
    }
  }
  /** Même type de remarque sur la même phrase, ouverte ou déjà tranchée. */
  deja(phrase, type) { return [...this.m.fils.values()].some(f => f.type === 'suggestion' && f.genre === type && (f.phrase === phrase || memeAffirmation(f.phrase, phrase))) }
  ecarter(id, raison = '') { const f = this.m.fils.get(id); if (f?.type !== 'suggestion') return false; this.m.poserFil({ ...f, etat: 'ecarte', raison: String(raison).slice(0, 500) }); return true }
  fermer() { clearInterval(this.minuterie) }
}
