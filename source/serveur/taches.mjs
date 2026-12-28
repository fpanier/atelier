// Ce que Claude fait dans le livre : messages, commentaires, boutons sur une sélection. Il propose, le programme applique.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'
import { modeleConnu } from '../commun/modeles.mjs'
import { blocs, plan, estTitre, chercher, mots, STYLES, RENVOI } from '../commun/schema.mjs'
import { cibles, texteRenvoi } from '../commun/renvois.mjs'; import { remplacer, inserer, poserNote, changerStyle, idRevision, differences, oterVide, supprimer, blocsChanges, remettre } from '../commun/edition.mjs'
import { passagesDe, verifierCitation } from './sources.mjs'; import { lev, plat, toutEvident, nomsConnus, motsConnus } from './evidence.mjs'

const S = { type: 'string' }, I = { type: 'integer' }, L = items => ({ type: 'array', items })
const O = (p, req = Object.keys(p)) => ({ type: 'object', properties: p, required: req })
const SOURCE = O({ titre: S, url: S, citation: S, extrait: I }, ['titre', 'citation'])
const STYLE = { type: 'string', enum: STYLES.map(x => x.id) }, BESOIN = O({ chapitres: L(S), recherches: L(S), pages: L(S) }, [])
const COMMUN = {
  reponse: S,
  corrections: L(O({ bloc: I, avant: S, apres: S, motif: S })),
  suggestions: L(O({ bloc: I, avant: S, motif: S, options: L(O({ texte: S, note: S })) })),
}
const SCHEMAS = {
  corriger: O(COMMUN, ['reponse', 'corrections']),
  ...Object.fromEntries(['style', 'raccourcir', 'developper', 'simplifier'].map(k => [k, O({ reponse: S, suggestions: COMMUN.suggestions })])),
  verifier: O({ reponse: S, verdicts: L(O({ affirmation: S, verdict: { type: 'string', enum: ['exact', 'a_nuancer', 'faux', 'non_verifiable'] }, explication: S, sources: L(SOURCE) })), suggestions: COMMUN.suggestions, besoin: BESOIN }, ['reponse', 'verdicts']),
  factualiser: O({ reponse: S, faits: L(O({ fait: S, phrase: S, note: S, force: { type: 'string', enum: ['solide', 'partiel', 'contraire'] }, source: SOURCE })), besoin: BESOIN }, ['reponse', 'faits']),
  message: O({ ...COMMUN, styles: L(O({ bloc: I, style: STYLE })), insertions: L(O({ apres_bloc: I, contenu: L(O({ style: STYLE, texte: S, note: S }, ['style', 'texte'])) })), suppressions: L(O({ de_bloc: I, a_bloc: I, debut: S, fin: S, images: { type: 'boolean' }, motif: S }, ['de_bloc', 'a_bloc', 'debut'])), sources: L(SOURCE), besoin: BESOIN }, ['reponse']),
}
// Un message ou un commentaire s'applique tout de suite : sans « suggestions », Claude choisit et fait.
const { suggestions: _, ...DIRECT } = SCHEMAS.message.properties; SCHEMAS.applique = O({ ...DIRECT, nature: { type: 'string', enum: ['forme', 'fond'] } }, ['reponse'])
/** Demandes qui réécrivent le passage : elles se terminent quand l'auteur a tranché chaque proposition. */
export const REECRITURES = ['style', 'raccourcir', 'developper', 'simplifier']
export const ACTIONS = ['corriger', ...REECRITURES, 'verifier', 'factualiser']
export const TITRES = { corriger: 'Corriger', style: 'Améliorer le style', raccourcir: 'Raccourcir', developper: 'Développer', simplifier: 'Simplifier', verifier: 'Vérifier', factualiser: 'Factualiser', message: 'Message', commentaire: 'Commentaire' }
// Espaces insécables du français dans ce que Claude ajoute au livre.
export const francais = t => t.replace(/ ([:;?!»%€])/g, '\u00a0$1').replace(/« /g, '«\u00a0')
const chiffresDe = t => (t.match(/\d+/g) ?? []).join()
const idP = () => crypto.randomBytes(4).toString('hex')

/** Une correction « claire » ne touche ni aux chiffres ni au sens : fautes, accords, typographie. */
export function correctionClaire(avant, apres) {
  if ((avant.match(/\d+/g) ?? []).join() !== (apres.match(/\d+/g) ?? []).join()) return false
  let change = 0
  for (const h of differences(avant, apres)) {
    const x = plat(avant.slice(h.de, h.a)).replace(/[^a-z]+/g, ' ').trim(), y = plat(h.texte).replace(/[^a-z]+/g, ' ').trim()
    if (x === y) continue
    change += Math.max(mots(x), mots(y))
    if (/\b(ne|n|pas|jamais|aucune?|sans|non|plus|moins)\b/.test(x + ' ' + y)) return false
    if (lev(x, y) > Math.max(3, Math.ceil(Math.max(x.length, y.length) * .5))) return false
  }
  return change <= Math.max(4, mots(avant) * .4)
}

/** Les numéros de bloc et d'extrait sont internes : l'auteur lit les premiers mots du passage ou le titre de l'analyse. */
export function sansNumeros(texte, lignes, extraits) {
  const debut = t => { const m = t.trim().split(/\s+/), d = m.slice(0, 6).join(' ').replace(/[,;:.]$/, ''); return `« ${d}${m.length > 6 ? '…' : ''} »` }
  return String(texte ?? '').replace(/\b([Bb])loc\s+(?:n°\s*)?\[?(\d+)\]?/g, (tout, b, n) => { const l = lignes[n - 1]; return l?.texte.trim() ? `${b === 'B' ? 'P' : 'p'}assage ${debut(l.texte)}` : tout })
    .replace(/\b(l[’'])?extrait\s+(\d+)/g, (tout, art, n) => { const x = extraits?.get(+n) ?? extraits?.get(n); return x ? `${art ? 'l’analyse ' : ''}« ${x.titre} »` : tout })
}
export class Taches {
  constructor({ magasin, ia, constats, consignes, chargeur }) {
    Object.assign(this, { m: magasin, ia, constats, dossier: consignes, chargeur }); this.enCours = new Set(); this.prets = new Map(); this.connu = nomsConnus(constats); this.mots = motsConnus(constats)
    this.minuterie = setInterval(() => this.reprendre(), 1000); this.minuterie.unref()
  }
  consigne(n) { return fs.readFileSync(path.join(this.dossier, n + '.md'), 'utf8') }
  systeme(tache, revoir) { return this.consigne('systeme') + '\nTa tâche\n' + this.consigne(tache) + (tache === 'message' ? '\n' + this.consigne(revoir ? 'message-revoir' : 'message-direct') : '') }
  // Passe par l'entrée standard : la ligne de commande se lit depuis les autres comptes de la machine.
  livre() {
    const r = this.m.reglages, l = [['Titre', this.m.titre], ['Thèse', r.these], ['Lecteurs visés', r.lecteurs], ['Voix de l’auteur (consignes et exemples)', r.voix]].filter(x => x[1])
    return 'CONSIGNES DE L’AUTEUR POUR TOUT LE LIVRE\n' + l.map(([a, b]) => `- ${a} : ${b}`).join('\n')
  }
  // --- contexte ----------------------------------------------------------------------------------------------
  texteChapitre(l, i, vises, plafond = 6500) {
    let d = i, f = i + 1
    while (d > 0 && l[d].style !== 'titre1') d--; while (f < l.length && l[f].style !== 'titre1') f++
    let a = i, b = i + 1, n = mots(l[i]?.texte ?? '')
    while ((a > d || b < f) && n < plafond) { if (a > d) n += mots(l[--a].texte); if (b < f) n += mots(l[b++].texte) }
    return (a > d ? '[…]\n' : '') + l.slice(a, b).map((x, k) => this.ligne(x, a + k, vises)).filter(Boolean).join('\n') + (b < f ? '\n[…]' : '')
  }
  /** Un bloc pour Claude. Une légende donne son numéro ; un renvoi s'écrit « ↗ », et ce qu'il affiche suit entre accolades, comme les notes de bas de page. */
  ligne(b, i, vises) {
    if (!b.texte.trim() && !vises?.has(i) && !b.noeud.attrs.genre) return ''
    const g = b.noeud.attrs.genre, renvois = b.texte.includes(RENVOI) || g ? cibles(this.m.doc, this.m.reglages) : null, x = g && [...renvois.figures, ...renvois.tableaux].find(y => y.pos === b.pos), l = b.texte.includes(RENVOI) ? renvois.renvois.filter(r => r.dans === b.pos).map(r => texteRenvoi(r)) : [], notes = []; let avant = ''
    // Une image n'a pas de numéro : le bloc voisin dit qu'elle est là.
    const $b = this.m.doc.resolve(b.pos), image = [['avant', $b.nodeBefore], ['après', $b.nodeAfter && this.m.doc.resolve(b.fin).nodeAfter]].filter(([, n]) => n?.type.name === 'image').map(([o]) => ` {image juste ${o}}`).join('')
    b.noeud.forEach(n => { if (n.marks.some(m => m.type.name === 'deletion')) return; if (n.isText) avant += n.text; else if (n.type.name === 'footnote') notes.push(`note de bas de page après « ${avant.trim().split(/\s+/).slice(-4).join(' ')} » : ${n.attrs.texte.replace(/\s+/g, ' ')}`) })
    return `${vises?.has(i) ? '>>> ' : ''}[${i + 1}|${b.style}${x ? ` ${x.nom}` : ''}] ${b.texte.replace(/\n/g, ' ')}${l.length ? ` {${l.map(t => '↗ = ' + t).join(' ; ')}}` : ''}${notes.map(t => ` {${t}}`).join('')}${image}`
  }
  extraits(question, n = 12) { const l = this.constats.chercher(question, n); return { liste: l, texte: l.map(x => `(extrait ${x.id}) ${x.titre} > ${x.section}\n${x.texte}`).join('\n\n') } }
  contexte(fil) {
    const l = blocs(this.m.doc), { de, a } = fil.ancre ?? { de: 0, a: 0 }
    let v = l.map((b, i) => i).filter(i => l[i].pos < Math.max(a, de + 1) && l[i].fin > de)
    if (!v.length) v = [Math.max(0, l.findLastIndex(b => b.pos <= de))]
    const passage = fil.ancre?.citation || v.map(i => l[i].texte).join(' ')
    const morceau = a > de ? this.m.doc.textBetween(de, a, ' ') : ''
    return { version: this.m.version, l, v: new Set(v), premier: v[0], passage, morceau }
  }
  demande(fil, c, plus = '') {
    const derniers = fil.messages.filter(x => x.texte).map(x => `${x.de === 'auteur' ? 'AUTEUR' : 'TOI'} : ${x.texte}`).join('\n')
    const ex = this.extraits([fil.messages.findLast(x => x.de === 'auteur')?.texte, c.passage].filter(Boolean).join(' '), fil.type === 'demande' && ['corriger', 'style', 'raccourcir', 'simplifier'].includes(fil.action) ? 0 : 12)
    c.extraits = new Map([...(c.extraits ?? []), ...ex.liste.map(x => [x.id, x])])
    const p = plan(this.m.doc)
    return [this.livre(), p.length && 'PLAN DU LIVRE\n' + p.map(t => '  '.repeat(t.niveau - 1) + `${t.texte} (${t.mots} mots)`).join('\n'),
      ex.texte && 'EXTRAITS DES ANALYSES DE RÉFÉRENCE\n' + ex.texte, plus,
      'CHAPITRE EN COURS (les blocs visés portent >>>)\n' + this.texteChapitre(c.l, c.premier, c.v),
      c.morceau && 'PARTIE SÉLECTIONNÉE PAR L’AUTEUR\n' + c.morceau.slice(0, 6000),
      derniers && 'ÉCHANGE\n' + derniers].filter(Boolean).join('\n\n---\n\n')
  }
  // --- cycle d'un fil ------------------------------------------------------------------------------------------
  reprendre() {
    const l = [...this.m.fils.values()].filter(f => f.etat === 'attente' && !this.enCours.has(f.id))
    if (!l.length || !this.m.peutEcrire()) return // disque plein : la réponse serait perdue, la demande attend
    for (const f of l) {
      this.enCours.add(f.id); this.traiter(f).catch(e => {
        if (e.code === 'arret') return
        if (e.code === 'ECRITURE') return console.error('tâche', f.id, e.message) // reprise dès que le disque accepte d'écrire
        if (e.code === 'annule') { this.m.poserFil({ ...this.m.fils.get(f.id), etat: 'repondu', messages: [...f.messages, { de: 'claude', texte: 'Demande annulée.', t: Date.now(), erreur: true }] }); return }
        console.error('tâche', f.id, e.message, e.brut ?? ''); const g = this.m.fils.get(f.id)
        this.m.poserFil({ ...g, etat: 'erreur', messages: [...g.messages, { de: 'claude', texte: e.message + '.', t: Date.now(), erreur: true }] })
      }).catch(e => console.error('tâche', f.id, e.message)).finally(() => this.enCours.delete(f.id))
    }
  }
  async traiter(f) {
    // Réponse déjà reçue, mais que le disque a refusé d'enregistrer : on la reprend, sans rappeler Claude.
    const pret = this.prets.get(f.id); if (pret?.[3] === f.messages.length) return this.conclure(f.id, pret)
    const tache = f.type === 'demande' ? f.action : 'message', c = this.contexte(f), nb = f.messages.length
    const web = ['verifier', 'factualiser', 'message'].includes(tache), modele = modeleConnu(f.modele) ? f.modele : this.m.reglages.modele
    const poser = plus => this.ia.demander({ titre: TITRES[f.type === 'demande' ? f.action : f.type] ?? 'Message', systeme: this.systeme(tache, f.revoir), demande: this.demande(f, c, plus), schema: SCHEMAS[tache === 'message' && !f.revoir ? 'applique' : tache], web, modele, priorite: f.type === 'demande' ? 1 : 0, fil: f.id, delai: this.ia.delai * (modele === 'fable' ? 2 : 1) })
    let r = await poser(''); this.m.compter(tache)
    if (r.besoin && (r.besoin.chapitres?.length || r.besoin.recherches?.length || r.besoin.pages?.length)) {
      const ch = (r.besoin.chapitres ?? []).slice(0, 4).map(t => { const i = c.l.findIndex(b => estTitre(b) && chercher(b.texte, t)); return i < 0 ? '' : this.texteChapitre(c.l, i, null, 9000) }).filter(Boolean)
      const question = [f.messages.findLast(x => x.de === 'auteur')?.texte, c.passage, ...(r.besoin.recherches ?? [])].filter(Boolean).join(' ')
      const pages = await Promise.all((r.besoin.pages ?? []).slice(0, 5).map(async u => { const l = await passagesDe(u, question, this.chargeur); return `PAGE ${u}\n` + (l?.length ? l.map(t => `« ${t} »`).join('\n') : 'Illisible ou sans passage utile : ne la cite pas.') }))
      const ex = this.extraits((r.besoin.recherches ?? []).slice(0, 5).join(' '), r.besoin.recherches?.length ? 14 : 0); for (const x of ex.liste) c.extraits.set(x.id, x)
      r = await poser('COMPLÉMENT QUE TU AS DEMANDÉ (ne redemande rien)\n' + [...ch, ...pages, ex.texte].filter(Boolean).join('\n\n')); this.m.compter(tache)
    }
    await this.conclure(f.id, [tache, r, c, nb, r.modele, modele])
  }
  async conclure(id, x) { this.prets.set(id, x); try { await this.rendre(id, ...x) } catch (e) { if (e.code !== 'ECRITURE') this.prets.delete(id); throw e } this.prets.delete(id) }
  /** Position actuelle d'un bloc numéroté dans le contexte envoyé à Claude, ou null s'il a disparu. */
  blocActuel(c, n, m = this.m) {
    const b = c.l[n - 1]; if (!b) return null
    const p = m.reporter(b.pos, c.version, 1); if (!p || p.deleted) return null
    const noeud = m.doc.nodeAt(p.pos); return noeud?.isTextblock ? blocs(m.doc).find(x => x.pos === p.pos) ?? null : null
  }
  get suivi() { return this.m.reglages.suivi !== 'aucun' }
  /** Une faute évidente se corrige sans marque de suivi ; le reste suit le réglage de l'auteur, sauf si « force » en décide. */
  remplacerDans(m, pos, avant, apres, id, force) {
    const b = blocs(m.doc).find(x => x.pos === pos), r = b && chercher(b.texte, avant); if (!r) return null
    const suivi = force ?? (this.suivi && !toutEvident(b.texte, r, apres, { connu: this.connu, mots: this.mots, puce: b.style === 'legende' || m.doc.resolve(pos).parent.type.name === 'list_item' }))
    return m.modifier(e => remplacer(e, pos, r[0], r[1], apres, { suivi, id })) ? { ancien: b.texte.slice(...r) } : null
  }
  async source(s, c) {
    const x = s.extrait && c.extraits?.get(s.extrait)
    if (x) return { titre: `${x.titre} > ${x.section}`, url: this.constats.lien(x), citation: s.citation, controle: chercher(x.texte, s.citation) ? 'retrouvee' : 'absente', interne: true }
    if (!/^https?:\/\//i.test(s.url ?? '')) return { titre: s.titre, url: '', citation: s.citation, controle: 'illisible' }
    return { titre: s.titre, url: s.url, citation: s.citation, controle: await verifierCitation(s.url, s.citation, this.chargeur) }
  }
  async rendre(id, tache, r, c, nb, modele, voulu) {
    const dire = t => sansNumeros(t, c.l, c.extraits); r = { ...r, reponse: dire(r.reponse) }
    for (const k of ['suggestions', 'corrections', 'suppressions']) if (r[k]) r[k] = r[k].map(x => ({ ...x, ...(x.motif && { motif: dire(x.motif) }), ...(x.options && { options: x.options.map(o => ({ ...o, ...(o.note && { note: dire(o.note) }) })) }) }))
    if (r.verdicts) r.verdicts = r.verdicts.map(v => ({ ...v, explication: dire(v.explication) }))
    const sources = await Promise.all((r.sources ?? []).slice(0, 8).map(s => this.source(s, c)))
    const verdicts = await Promise.all((r.verdicts ?? []).slice(0, 12).map(async v => ({ ...v, sources: await Promise.all(v.sources.slice(0, 4).map(s => this.source(s, c))) })))
    const faits = await Promise.all((r.faits ?? []).slice(0, 6).map(async x => ({ ...x, source: await this.source(x.source, c) })))
    // Message ou commentaire : le changement entre tout de suite dans le texte, sauf si l'auteur veut le revoir d'abord ou suit tout.
    const f = this.m.fils.get(id); if (!f) return
    const direct = tache === 'message' && !f.revoir, force = tache !== 'message' ? undefined : f.revoir ? true : this.m.reglages.suivi === 'tout', suivi = force ?? this.suivi
    if (direct && r.suggestions) r = { ...r, corrections: [...(r.corrections ?? []), ...r.suggestions.filter(x => x.options?.length).map(x => ({ bloc: x.bloc, avant: x.avant, apres: x.options[0].texte, motif: x.motif }))], suggestions: [] }
    // Vider un bloc entier, c'est l'effacer.
    const effacer = [...(r.suppressions ?? [])]; if (tache === 'message') r = { ...r, corrections: (r.corrections ?? []).filter(x => { const b = c.l[x.bloc - 1], t = !x.apres.trim() && b && chercher(b.texte, x.avant), entier = t && b.texte.slice(...t).trim() === b.texte.trim(); if (entier) effacer.push({ de_bloc: x.bloc, a_bloc: x.bloc, debut: '', motif: x.motif }); return !entier }) }
    // Tout se prépare sur un brouillon, puis le texte et la réponse s'enregistrent en une seule fois.
    const m = this.m.brouillon(), faites = [], propositions = [], vides = [], revision = idRevision('c')
    const proposer = (bloc, avant, motif, options) => { const b = this.blocActuel(c, bloc, m); if (!b || !options.length) return; const t = chercher(b.texte, avant); if (!t) return; propositions.push({ id: idP(), mode: 'remplacer', avant: b.texte.slice(...t), motif, options: options.slice(0, 4), ancre: { de: b.positions[t[0]], a: b.positions[t[1] - 1] + 1 }, etat: 'proposee' }) }
    // Une opération impossible est notée et n'empêche pas les suivantes.
    const essayer = f => { try { return f() } catch (e) { console.error('opération refusée :', e.message); return null } }
    for (const x of (r.corrections ?? []).slice(0, 200)) {
      if (x.avant === x.apres) continue
      if (tache === 'corriger' && !correctionClaire(x.avant, x.apres)) { proposer(x.bloc, x.avant, x.motif, [{ texte: x.apres, note: 'à confirmer' }]); continue }
      const b = this.blocActuel(c, x.bloc, m), fait = b && essayer(() => this.remplacerDans(m, b.pos, x.avant, x.apres, revision, force))
      if (fait) faites.push({ avant: fait.ancien, apres: x.apres, motif: x.motif }); else if (b) faites.push({ avant: x.avant, apres: x.apres, motif: x.motif, rate: true })
      if (fait && direct && !suivi) vides.push(m.carte.maps.length, b.pos)
    }
    for (const x of r.styles ?? []) { const b = this.blocActuel(c, x.bloc, m); if (!b || b.style === x.style) continue; const ok = essayer(() => m.modifier(e => changerStyle(e, b.pos, x.style, { suivi, id: revision }))); faites.push({ style: STYLES.find(z => z.id === x.style)?.nom ?? x.style, motif: b.texte.slice(0, 60), ...(!ok && { rate: true }) }) }
    for (const x of (r.insertions ?? []).slice().reverse()) { const b = this.blocActuel(c, x.apres_bloc, m); const ou = b ? b.pos + 1 : m.doc.content.size; const n = essayer(() => m.modifier(e => inserer(e, ou, x.contenu.map(y => ({ ...y, texte: francais(y.texte) })), { suivi, id: revision }))); if (n) faites.push({ insertion: n.mots, motif: 'texte ajouté' }) }
    for (const x of effacer.slice(0, 60)) {
      const vises = c.l.slice(x.de_bloc - 1, x.a_bloc).map((b, i) => ({ b, n: x.de_bloc + i })).filter(y => this.blocActuel(c, y.n)); if (!(x.de_bloc > 0) || !vises.length) continue
      // Les premiers mots confirment les numéros ; un passage que l'auteur vient de changer n'est pas effacé.
      const juste = (b, t) => !b || !b.texte.trim() || !t?.trim() || !!chercher(b.texte, t), sur = juste(c.l[x.de_bloc - 1], x.debut) && juste(c.l[x.a_bloc - 1], x.fin) && vises.every(y => this.blocActuel(c, y.n).texte === y.b.texte)
      const p = sur ? vises.map(y => this.blocActuel(c, y.n, m)?.pos).filter(y => y !== undefined) : [], fait = p.length > 0 && essayer(() => m.modifier(e => supprimer(e, p, { suivi, id: revision, images: !!x.images })))
      const texte = vises.map(y => y.b.texte.trim()).filter(Boolean).join(' ¶ '); faites.push({ suppression: vises.length, avant: texte.length > 600 ? texte.slice(0, 600) + '…' : texte, motif: x.motif ?? '', ...(!fait && { rate: true }) })
    }
    for (const x of r.suggestions ?? []) proposer(x.bloc, x.avant, x.motif, x.options)
    for (let i = 0; i < vides.length; i += 2) { const p = m.carte.slice(vides[i]).mapResult(vides[i + 1], 1); if (!p.deleted) essayer(() => m.modifier(e => oterVide(e, p.pos))) }
    // Le passage a bougé pendant que Claude écrivait : il recommence une fois, sur le texte d'aujourd'hui.
    if (direct && !f.repris && this.m.version !== c.version && faites.some(x => x.rate)) return void this.m.poserFil({ ...f, repris: true })
    const paires = direct && m.pas.length && !suivi ? blocsChanges(this.m.doc, m.doc, m.carte).map(x => ({ avant: x.avant.map(n => n.toJSON()), apres: x.apres.map(n => n.toJSON()), pos: x.pos })) : null
    for (const x of faits) propositions.push({ id: idP(), mode: 'ajouter', motif: x.fait, force: x.force, source: x.source, options: [{ texte: francais(x.phrase), note: '' }], noteBas: x.note + (x.source.url && !x.note.includes(x.source.url) ? ' ' + x.source.url : ''), etat: 'proposee' })
    // Un message arrivé pendant le traitement relance le fil.
    const relance = f.messages.length > nb
    // Une demande de forme entièrement faite se ferme d'elle-même, si l'auteur le veut ; l'ancien texte se remet toujours depuis l'échange terminé.
    const forme = r.nature === 'forme' && !r.reponse.includes('?') && faites.every(x => !x.suppression && !x.insertion && (x.style || chiffresDe(x.avant) === chiffresDe(x.apres)))
    const clos = direct && !suivi && !relance && paires && faites.length > 0 && !faites.some(x => x.rate) && !propositions.length && (this.m.reglages.cloture === 'toujours' || (this.m.reglages.cloture === 'forme' && forme))
    m.valider({ ...f, repris: undefined, etat: relance ? 'attente' : clos ? 'resolu' : 'repondu', ...(clos && { fin: 'traité' }), messages: [...f.messages.slice(0, nb), { de: 'claude', texte: r.reponse, t: Date.now(), ...(modele && { modele }), ...(modele && voulu && modele !== voulu && { voulu }), sources, verdicts, faites, revision: faites.length && suivi ? revision : null, ...(paires && { direct: { id: revision, version: this.m.version + m.pas.length, paires } }), propositions: propositions.map(p => p.id) }, ...f.messages.slice(nb)], propositions: [...(f.propositions ?? []), ...propositions] })
  }
  // --- décisions de l'auteur -------------------------------------------------------------------------------------
  /** Reprend une version proposée. Rend un message d'erreur, ou null si c'est fait. */
  reprendreProposition(fil, idProp, option = 0) {
    const f = this.m.fils.get(fil), p = f?.propositions?.find(x => x.id === idProp), o = p?.options[option]; if (!o) return 'Proposition introuvable'
    if (p.etat === 'reprise') return null
    // L'auteur a choisi : le texte entre directement, sauf s'il a demandé à tout suivre.
    const id = idRevision('c'), suivi = this.m.reglages.suivi === 'tout', m = this.m.brouillon()
    const l = blocs(m.doc)
    if (p.mode === 'remplacer') {
      const cible = l.map(b => ({ b, r: chercher(b.texte, p.avant) })).filter(x => x.r)
      const proche = f.ancre ? cible.sort((x, y) => Math.abs(x.b.pos - f.ancre.de) - Math.abs(y.b.pos - f.ancre.de))[0] : cible[0]
      if (!proche || !m.modifier(e => remplacer(e, proche.b.pos, proche.r[0], proche.r[1], o.texte, { suivi, id }))) return 'Le passage a changé depuis cette proposition. Relance la demande.'
    } else {
      const b = f.ancre && l.findLast(x => x.pos < Math.max(f.ancre.a, f.ancre.de + 1)); if (!b) return 'Le passage n’existe plus.'
      const k = b.positions.findLastIndex(x => x < f.ancre.a) + 1, fin = f.ancre.a > f.ancre.de && k > 0 ? k : b.texte.length
      const texte = (fin && !/\s$/.test(b.texte.slice(0, fin)) ? ' ' : '') + o.texte.trim() + (fin < b.texte.length && !/^\s/.test(b.texte.slice(fin)) ? ' ' : '')
      if (!m.modifier(e => remplacer(e, b.pos, fin, fin, texte, { suivi, id }))) return 'Insertion impossible à cet endroit.'
      if (p.noteBas) { const n = blocs(m.doc).find(x => x.pos === b.pos), i = n && n.texte.indexOf(o.texte.trim(), fin); if (i >= 0) m.modifier(e => poserNote(e, n.positions[i + o.texte.trim().length - 1] + 1, p.noteBas, { suivi, id })) }
    }
    this.decider(fil, idProp, 'reprise', { option, revision: suivi ? id : null }, m); return null
  }
  /** Remet le texte d'avant un changement entré directement. */
  defaire(fil, idDirect) {
    const f = this.m.fils.get(fil), x = f?.messages.find(y => y.direct?.id === idDirect)?.direct; if (!x || x.defait) return 'Rien à rétablir'
    const m = this.m.brouillon(), r = m.modifier(e => remettre(e, x.paires, p => this.m.reporter(p, x.version, 1)?.pos ?? f.ancre?.de ?? p))
    if (!r) return 'Ce passage a encore changé depuis : annule d’abord le changement suivant, ou corrige-le à la main.'
    m.valider({ ...f, ...(f.fin === 'traité' && { etat: 'repondu', fin: undefined }), messages: f.messages.map(y => y.direct?.id === idDirect ? { ...y, direct: { id: x.id, defait: true } } : y) }); return null
  }
  /** Remet le texte d'avant une reprise. */
  retablir(fil, idProp) {
    const f = this.m.fils.get(fil), p = f?.propositions?.find(x => x.id === idProp); if (p?.etat !== 'reprise') return 'Rien à rétablir'
    const nouveau = p.options[p.option].texte.trim(), ajout = p.mode === 'ajouter'
    const m = this.m.brouillon(), c = blocs(m.doc).map(b => ({ b, r: chercher(b.texte, nouveau) })).filter(x => x.r).sort((x, y) => Math.abs(x.b.pos - (f.ancre?.de ?? 0)) - Math.abs(y.b.pos - (f.ancre?.de ?? 0)))[0]
    if (!c) return 'Ce passage a encore changé : corrige-le à la main.'
    const suivi = this.m.reglages.suivi === 'tout', id = idRevision('c'); let { b, r } = c
    if (ajout && p.noteBas) { const fin = b.positions[r[1] - 1] + 1, n = m.doc.nodeAt(fin); if (n?.type.name === 'footnote' && n.attrs.texte === p.noteBas) m.modifier(e => { const tr = e.tr.delete(fin, fin + 1); return { etat: e.apply(tr), pas: tr.steps } }) }
    if (!m.modifier(e => remplacer(e, b.pos, ajout && r[0] > 0 && b.texte[r[0] - 1] === ' ' ? r[0] - 1 : r[0], r[1], ajout ? '' : p.avant, { suivi, id }))) return 'Ce passage a encore changé : corrige-le à la main.'
    const g = this.m.fils.get(fil); m.valider({ ...g, etat: ['alerte', 'suggestion'].includes(g.type) ? 'ouvert' : 'repondu', propositions: g.propositions.map(x => x.id === idProp ? { ...x, etat: 'proposee', option: undefined } : x) }); return null
  }
  decider(fil, idProp, etat, plus = {}, m = this.m.brouillon()) {
    const f = this.m.fils.get(fil); if (!f) return
    const propositions = f.propositions.map(p => p.id === idProp ? { ...p, etat, ...plus } : p)
    const fini = ['alerte', 'suggestion'].includes(f.type) ? etat === 'reprise' : f.type === 'demande' && REECRITURES.includes(f.action) && propositions.every(p => p.etat !== 'proposee')
    m.valider({ ...f, propositions, ...(fini && { etat: 'resolu' }) })
  }
  fermer() { clearInterval(this.minuterie) }
}
