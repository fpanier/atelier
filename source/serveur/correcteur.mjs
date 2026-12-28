// Correcteur en direct : les fautes évidentes sont corrigées pendant que l'auteur écrit, sans marque de suivi.
// Une phrase est relue dès qu'elle est finie, le reste du paragraphe après une pause. Claude repère, evidence.mjs tranche.
import crypto from 'node:crypto'
import { blocs, schema } from '../commun/schema.mjs'; import { etatDe } from '../commun/edition.mjs'
import { retenue, retouches, nomsConnus, motsConnus } from './evidence.mjs'
const S = { type: 'string' }, SCHEMA = { type: 'object', properties: { corrections: { type: 'array', items: { type: 'object', properties: { bloc: { type: 'integer' }, avant: S, apres: S }, required: ['bloc', 'avant', 'apres'] } } }, required: ['corrections'] }
/** À augmenter quand les règles changent : les phrases déjà lues sont alors relues une fois. */
const REGLES = '3'
const cle = t => crypto.createHash('sha1').update(REGLES + t).digest('hex').slice(0, 16)
/** Longueur de la partie faite de phrases finies. */
export const finDePhrase = t => { let n = 0; for (const m of t.matchAll(/[.!?…]["»”)]*(?=\s|$)/gu)) n = m.index + m[0].length; return n }
/** Phrases d'un texte. Une phrase très longue est coupée après une virgule : au-delà de quelques centaines de signes, un modèle rapide survole. */
export function phrases(t, max = 350) {
  const l = []; let q = 0; const ajouter = a => { while (a - q > max * 1.4) { const c = t.slice(q, q + max), i = Math.max(...[', ', '; ', ': ', ') '].map(x => c.lastIndexOf(x))), k = i > max / 3 ? i + 2 : c.lastIndexOf(' ') + 1; if (k < 1) break; l.push([q, q + k]); q += k } if (a > q) l.push([q, a]); q = a }
  for (const m of t.matchAll(/[.!?…]+["»”)]*\s+|\n/gu)) ajouter(m.index + m[0].length); ajouter(t.length); return l
}
const decouper = t => phrases(t).map(([de, a]) => ({ de, a, h: cle(t.slice(de, a).trim()) })).filter(p => /\p{L}{2}/u.test(t.slice(p.de, p.a)))
// Un paragraphe qui n'a pas changé ne se redécoupe pas : le livre entier est parcouru à chaque tour.
const DECOUPES = new WeakMap(), deBloc = b => { let l = DECOUPES.get(b.noeud); if (!l) DECOUPES.set(b.noeud, l = decouper(b.texte)); return l }
const motAvant = t => /(\p{L}+)\P{L}*$/u.exec(t)?.[1].toLowerCase() ?? '', motApres = t => /^\P{L}*(\p{L}+)/u.exec(t)?.[1].toLowerCase() ?? ''

export class Correcteur {
  constructor({ magasin, ia, constats, taches, pause = .7, silence = 3, lot = 6, plafond = 3000, pas = .4 }) {
    Object.assign(this, { m: magasin, ia, taches, pause: pause * 1000, silence: silence * 1000, lot, plafond }); this.connu = nomsConnus(constats); this.mots = motsConnus(constats); this.passes = new Map(); this.actif = false; this.sale = true; this.attendre = 0; this.rates = 0; this.traces = new Map()
    this.m.on('pas', o => { this.sale = true; if (['claude', 'correcteur', 'restauration'].includes(o.client)) return; let p = null; this.m.cartes.at(-1)?.forEach((_a, _b, _c, fin) => { p = Math.max(p ?? 0, fin) }); if (p !== null) this.frappe = { t: Date.now(), pos: p, version: this.m.version } })
    this.m.on('reglages', () => { this.sale = true })
    this.minuterie = setInterval(() => this.tour().catch(e => { if (!['annule', 'arret'].includes(e.code)) console.error('correcteur', e.message, e.brut ?? '') }), pas * 1000); this.minuterie.unref()
  }
  get appels() { const c = this.m.compteurs; return c.jour === new Date().toISOString().slice(0, 10) ? c.correction ?? 0 : 0 }
  /** Où l'auteur écrit en ce moment, ou null s'il s'est arrêté. */
  curseur(duree) { const f = this.frappe; if (!f || Date.now() - f.t >= duree) return null; return this.m.reporter(f.pos, f.version, 1)?.pos ?? null }
  corrigeable(b, travaux) { return /\p{L}{2}/u.test(b.texte) && !/(^|\s)@c\b/i.test(b.texte) && !travaux.some(x => x.de < b.fin && Math.max(x.a, x.de + 1) > b.pos) }
  async tour() {
    if (this.actif || !this.sale || !this.m.reglages.correction || Date.now() < this.attendre || !this.m.peutEcrire()) return
    const ici = this.curseur(this.silence), t = Date.now(), prets = []
    // Un passage que Claude est en train de traiter ne bouge pas : sa réponse cite le texte actuel.
    const travaux = [...this.m.fils.values()].filter(f => f.etat === 'attente' && f.ancre).map(f => f.ancre)
    for (const b of blocs(this.m.doc)) {
      if (!this.corrigeable(b, travaux)) continue
      const enCours = ici !== null && ici > b.pos && ici < b.fin; let fin = b.texte.length
      if (enCours) { const n = finDePhrase(b.texte); if (!n || (n === b.texte.trimEnd().length && t - this.frappe.t < this.pause)) continue; fin = n }
      const neuves = (enCours ? decouper(b.texte.slice(0, fin)) : deBloc(b)).filter(p => !this.m.relus.has(p.h)); if (!neuves.length) continue
      // Une citation reste mot pour mot celle de sa source ; la minuscule en tête de puce est un choix.
      const $p = this.m.doc.resolve(b.pos); let cadre = b.style; for (let d = $p.depth; d > 0; d--) if (['blockquote', 'list_item'].includes($p.node(d).type.name)) cadre = $p.node(d).type.name
      if (cadre === 'blockquote') continue
      let m = null; for (const p of neuves) { if (m && m.a === p.de && p.a - m.de <= 350) { m.a = p.a; m.phrases.push(p) } else prets.push(m = { b, enCours, puce: ['list_item', 'legende'].includes(cadre), de: p.de, a: p.a, phrases: [p] }) }
    }
    if (!prets.length) { if (ici === null && !travaux.length) this.sale = false; return }
    if (this.appels >= this.plafond) return
    // Ce que l'auteur vient d'écrire passe avant le reste, et seul : la réponse est plus rapide.
    const pres = this.frappe?.pos ?? 0, place = x => Math.abs(x.b.pos + x.de - pres), vifs = prets.filter(x => x.enCours), choix = (vifs.length ? vifs : prets).sort((x, y) => place(x) - place(y))
    const lot = []; let n = 0; for (const x of choix.slice(0, this.lot)) { if (lot.length && n + x.a - x.de > (ici === null ? 1800 : 900)) break; lot.push(x); n += x.a - x.de }
    this.actif = true
    try { await this.corriger(lot); this.rates = 0 } catch (e) { if (['echec', 'delai', 'ECRITURE'].includes(e.code)) this.attendre = Date.now() + Math.min(++this.rates * 20e3, 300e3); throw e } finally { this.actif = false }
  }
  async corriger(lot) {
    const version = this.m.version, positions = lot.map(x => x.b.positions)
    const demande = 'BLOCS À CORRIGER\n' + lot.map((x, k) => { const t = x.b.texte.slice(x.de, x.a).replace(/\n/g, ' ').trim(), titre = /^titre/.test(x.b.style); return `[${k + 1}|${x.b.style}${x.de && !/[.!?…]["»”)]*\s*$/u.test(x.b.texte.slice(0, x.de)) ? ' suite' : ''}${titre || /[.!?…]["»”)]*$/u.test(t) ? '' : ' en cours'}] ${t}` }).join('\n')
    const r = await this.ia.demander({ titre: 'Correction en direct', systeme: this.taches.consigne('direct'), demande, schema: SCHEMA, direct: true, modele: 'direct', delai: 45, fil: 'direct' })
    this.m.compter('correction'); if (!this.m.reglages.correction) return
    const doc = this.m.doc, ici = this.curseur(this.silence * .8), l = [], relus = []
    const parBloc = new Map(); let touche = false
    lot.forEach((x, k) => {
      // Les corrections s'enchaînent sur une copie du morceau ; seule la différence finale compte, jugée dans le texte entier du paragraphe.
      const plein = x.b.texte.replace(/\n/g, ' '), origine = plein.slice(x.de, x.a); let t = origine
      for (const c of r.corrections.filter(c => c.bloc === k + 1)) { const i = c.avant ? t.indexOf(c.avant) : -1; if (i >= 0 && t.indexOf(c.avant, i + 1) < 0) t = t.slice(0, i) + c.apres.normalize('NFC') + t.slice(i + c.avant.length) }
      const options = { connu: this.connu, mots: this.mots, puce: x.puce }, faites = parBloc.get(x.b) ?? []; parBloc.set(x.b, faites); let surMot = []
      for (const brute of retouches(origine, t)) {
        const h = retenue(plein, { ...brute, de: brute.de + x.de, a: brute.a + x.de }, options); if (!h) continue
        const ancien = x.b.texte.slice(h.de, h.a), p = this.place(positions[k], h, ancien, version, doc); if (!p) continue
        if (ici !== null && ici >= p.de && ici <= p.a) { surMot.push(h.de); touche = true; continue } // l'auteur est sur ce mot : on y reviendra
        const g = motAvant(plein.slice(0, h.de)), d = motApres(plein.slice(h.a)); if (this.garde(ancien, h.texte, g, d, p.de)) continue
        faites.push({ ...p, i: h.de, ancien, texte: h.texte, g, d })
      }
      // Phrase sans faute : lue. Phrase corrigée : relue une seule fois de plus, car une faute en cache souvent une autre.
      for (const p of x.phrases) {
        if (surMot.some(i => i >= p.de && i < p.a)) continue
        const f = faites.filter(f => f.i >= p.de && f.i < p.a); if (!f.length) { relus.push(p.h); continue }
        let neuf = '', q = p.de; for (const c of f) { neuf += x.b.texte.slice(q, c.i) + c.texte; q = c.i + c.ancien.length } const h = cle((neuf + x.b.texte.slice(q, p.a)).trim())
        if (this.passes.get(p.h)) relus.push(h); else { this.passes.set(h, 1); if (this.passes.size > 2000) this.passes.delete(this.passes.keys().next().value) }
      }
    })
    for (const [b, faites] of parBloc) {
      faites.sort((x, y) => x.i - y.i); let fini = '', q = 0; for (const f of faites) { fini += b.texte.slice(q, f.i); f.j = fini.length; fini += f.texte; q = f.i + f.ancien.length } fini += b.texte.slice(q)
      for (const f of faites) f.trace = { id: crypto.randomBytes(5).toString('hex'), t: Date.now(), x: f.ancien, y: f.texte, g: f.g, d: f.d, avant: fini.slice(Math.max(0, f.j - 30), f.j), apres: fini.slice(f.j + f.texte.length, f.j + f.texte.length + 30) }
      l.push(...faites)
    }
    if (touche) this.attendre = (this.frappe?.t ?? 0) + this.silence
    if (l.length) this.poser(l, doc)
    this.m.noterRelus(relus); this.sale = true
  }
  /** Place actuelle d'un mot lu à une version passée, ou null s'il a changé depuis. */
  place(positions, h, ancien, version, doc) {
    const x = this.m.reporter(positions[h.de], version, 1), y = this.m.reporter(positions[h.a - 1] + 1, version, -1); if (!x || !y || x.deleted || y.deleted || y.pos - x.pos !== ancien.length) return null
    const $x = doc.resolve(x.pos), fin = $x.end(); if (!$x.parent.isTextblock || y.pos > fin || doc.textBetween(x.pos, y.pos, '\n', '\n') !== ancien) return null
    const lettre = (a, b, c) => /[\p{L}\p{N}]/u.test(c) && /[\p{L}\p{N}]/u.test(doc.textBetween(a, b))
    if ((x.pos > $x.start() && lettre(x.pos - 1, x.pos, ancien[0])) || (y.pos < fin && lettre(y.pos, y.pos + 1, ancien.at(-1)))) return null // le mot s'est allongé
    return { de: x.pos, a: y.pos }
  }
  /** Mot que l'auteur a remis tel quel, à la main ou avec « Rétablir » : on n'y revient pas. */
  garde(x, y, g, d, pos) {
    if (this.m.gardes.some(k => k.x === x && k.y === y && (k.partout || (k.g === g && k.d === d)))) return true
    const deja = this.m.corrections.some(c => !c.etat && c.x === x && c.y === y && c.g === g && c.d === d && this.traces.has(c.id) && Math.abs((this.m.reporter(...this.traces.get(c.id), 1)?.pos ?? -1e9) - pos) < 40)
    if (deja) this.m.retenir({ x, y, g, d }); return deja
  }
  poser(l, doc) {
    const tr = etatDe(doc).tr, par = new Map(); l.sort((x, y) => x.de - y.de)
    for (const f of l) { const $p = doc.resolve(f.de), pos = $p.before($p.depth); par.set(pos, [...(par.get(pos) ?? []), f]) }
    const textes = blocs(doc).filter(b => par.has(b.pos)).map(b => ({ texte: b.texte, l: par.get(b.pos).map(f => ({ de: b.positions.indexOf(f.de), n: f.ancien.length, texte: f.texte })) }))
    for (const f of [...l].reverse()) {
      // Seules les lettres qui changent sont remplacées : le curseur, le gras et les liens voisins restent en place.
      const x = f.ancien, y = f.texte; let i = 0, j = 0; while (i < x.length && i < y.length && x[i] === y[i]) i++; while (j < x.length - i && j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++
      const de = f.de + i, a = f.a - j, nouveau = y.slice(i, y.length - j)
      if (nouveau) tr.replaceWith(de, a, schema.text(nouveau, doc.nodeAt(i ? de - 1 : de)?.marks ?? [])); else tr.delete(de, a)
    }
    this.m.engager(tr.steps, 'correcteur', null, { corrections: l.map(f => f.trace) })
    for (const f of l) this.traces.set(f.trace.id, [tr.mapping.map(f.de, -1), this.m.version]); while (this.traces.size > 400) this.traces.delete(this.traces.keys().next().value)
    this.suivreFils(textes)
  }
  /** Alertes et propositions citent le texte : leur citation suit la correction, sinon elles ne se retrouveraient plus. */
  suivreFils(textes) {
    const suivre = s => { if (typeof s !== 'string' || !s) return s; for (const { texte, l } of textes) { const i = texte.indexOf(s); if (i < 0) continue; let r = '', q = i; for (const h of l) { if (h.de + h.n <= i || h.de >= i + s.length) continue; if (h.de < i || h.de + h.n > i + s.length) return s; r += texte.slice(q, h.de) + h.texte; q = h.de + h.n } return r + texte.slice(q, i + s.length) } return s }
    const changes = []
    for (const f of this.m.fils.values()) {
      if (['resolu', 'ecarte'].includes(f.etat)) continue
      const g = { ...f, ...(f.phrase && { phrase: suivre(f.phrase) }), ...(f.ancre && { ancre: { ...f.ancre, citation: suivre(f.ancre.citation) } }), ...(f.propositions && { propositions: f.propositions.map(p => p.etat === 'proposee' ? { ...p, avant: suivre(p.avant) } : p) }) }
      if (g.phrase !== f.phrase || g.ancre?.citation !== f.ancre?.citation || g.propositions?.some((p, i) => p.avant !== f.propositions[i].avant)) changes.push(g)
    }
    if (changes.length) this.m.poserFils(changes)
  }
  /** Remet le mot de l'auteur et retient son choix. Rend un message d'erreur, ou null. */
  retablir(id) {
    const c = this.m.corrections.find(x => x.id === id); if (!c || c.etat) return 'Rien à rétablir'
    const l = blocs(this.m.doc), pres = this.traces.has(id) ? this.m.reporter(...this.traces.get(id), 1)?.pos ?? 0 : 0; let p = null
    // D'abord avec tout son contexte, puis avec ce qui le précède ou le suit seulement : le voisin a pu changer.
    for (const [m, n] of [[30, 30], [10, 10], [15, 0], [0, 15]]) { if (p) break; const av = m ? c.avant.slice(-m) : '', ap = c.apres.slice(0, n); if ((av + ap).trim().length < 4 && m < 30) continue; const s = av + c.y + ap; for (const b of l) for (let i = b.texte.indexOf(s); i >= 0; i = b.texte.indexOf(s, i + 1)) { const de = b.positions[i + av.length], a = b.positions[i + av.length + c.y.length - 1] + 1; if (a - de === c.y.length && (!p || Math.abs(de - pres) < Math.abs(p.de - pres))) p = { de, a } } }
    if (!p) return 'Ce passage a encore changé : corrige-le à la main.'
    const tr = etatDe(this.m.doc).tr.replaceWith(p.de, p.a, schema.text(c.x, this.m.doc.nodeAt(p.de).marks))
    this.m.engager(tr.steps, 'correcteur', null, { garde: { x: c.x, y: c.y, g: c.g, d: c.d, ...(c.x.length > 4 && { partout: true }) }, retablie: id }); return null
  }
  liste() { return { actif: this.m.reglages.correction, plafond: this.appels >= this.plafond, corrections: this.m.corrections.slice(-100).reverse() } }
  fermer() { clearInterval(this.minuterie) }
}
