// Atelier Livre : serveur. Écoute en local seulement ; l'authentification est faite devant, par nginx.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import os from 'node:os'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'
import { taillesSures, variables, cssTailles, cssListes } from '../commun/formats.mjs'; import { Magasin, REGLAGES, ecrireSur } from './magasin.mjs'; import { Veilleur } from './veilleur.mjs'; import { NIVEAUX, CLOTURES, typesSurs } from '../commun/veille.mjs'; import { Ia } from './ia.mjs'; import { Constats } from './constats.mjs'; import { Taches, TITRES, ACTIONS } from './taches.mjs'; import { Detecteur } from './detecteur.mjs'; import { Correcteur } from './correcteur.mjs'
import { enHtml, plan, blocs, sautDans, schema } from '../commun/schema.mjs'; import { finirWord } from './docx.mjs'; import { portier, verrouiller } from './local.mjs'; import { modeleConnu, lirePrefixe } from '../commun/modeles.mjs'

const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = fs.existsSync(path.join(ICI, 'consignes')) ? ICI : path.join(ICI, '..')
const VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev'
const ESSAI = process.argv.includes('--essai'), LOCAL = !ESSAI && process.argv.includes('--local'), iConf = process.argv.indexOf('--configuration')
const fichier = iConf > 0 ? process.argv[iConf + 1] : path.join(RACINE, 'configuration.json')
const lireConf = () => { const c = JSON.parse(fs.readFileSync(fs.existsSync(fichier) ? fichier : path.join(RACINE, 'configuration.exemple.json'), 'utf8')); return c }
const C = { titre: 'Mon livre', mention: '', base: '/', ecoute: { port: 8790 }, donnees: './donnees', utilisateurs: [], entete: 'x-atelier-utilisateur', origines: [], analyses: {}, ia: {}, detecteur: {}, correcteur: {}, veilleur: {}, ...lireConf() }
if (ESSAI) Object.assign(C, { base: '/', ecoute: { port: +process.env.PORT || 8790 }, donnees: process.env.ATELIER_DONNEES || path.join(RACINE, 'donnees'), utilisateurs: [], origines: [] })
const rel = p => path.resolve(path.dirname(fichier), p)
// Sur la machine d'une personne : l'adresse est toujours 127.0.0.1 et la clé, propre au document, remplace le portail de connexion.
if (LOCAL) { if (!Number.isInteger(C.ecoute.port) || !/^[\w-]{32,}$/.test(C.cle ?? '')) throw new Error('configuration : « ecoute.port » et « cle » sont obligatoires'); Object.assign(C, { base: '/', ecoute: { port: C.ecoute.port }, utilisateurs: ['local'], origines: [] }) }
if (!C.base.endsWith('/')) C.base += '/'
if (!ESSAI && !C.ecoute.systemd && !C.ecoute.socket && !(C.ecoute.port && C.cle)) throw new Error('configuration : sur un port, « cle » est obligatoire')
if (!ESSAI && C.ecoute.port && !['127.0.0.1', '::1', undefined].includes(C.ecoute.adresse)) throw new Error('écoute publique refusée : l’authentification se fait devant, par nginx')
if (!ESSAI && !C.utilisateurs.length) throw new Error('configuration : « utilisateurs » est vide')

// « mention » : quelques mots en tête de chaque page, à l'écran, à l'impression et dans le Word. Vide, rien ne change.
const MENTION = String(C.mention ?? '').replace(/[<>&"\\\n]/g, '').trim().slice(0, 120)
if (LOCAL) await verrouiller(rel(C.donnees), C.ecoute.port, C.cle)
const garde = LOCAL ? portier({ port: C.ecoute.port, cle: C.cle, version: VERSION }) : null
// Ce dont Claude Code a besoin sur la machine d'une personne : son trousseau, ses dossiers temporaires, le relais de son réseau, et Windows.
const MACHINE = ['USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'TEMP', 'TMP', 'XDG_CONFIG_HOME', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'SystemRoot', 'ComSpec', 'PATHEXT', 'CLAUDE_CODE_GIT_BASH_PATH']
const magasin = new Magasin(rel(C.donnees), { titre: C.titre, reglages: C.reglages })
const constats = new Constats({ ...C.analyses, dossiers: (C.analyses.dossiers ?? []).map(rel) })
const ia = new Ia({ ...C.ia, ...(ESSAI && process.env.ATELIER_IA && { commande: process.env.ATELIER_IA.split(' ') }), ...(LOCAL && { heriter: MACHINE }), dossier: rel(C.ia.dossier ?? path.join(C.donnees, 'claude')) })
const taches = new Taches({ magasin, ia, constats, consignes: path.join(RACINE, 'consignes') })
const detecteur = new Detecteur({ magasin, ia, constats, taches, ...C.detecteur }), correcteur = new Correcteur({ magasin, ia, constats, taches, ...C.correcteur }), veilleur = new Veilleur({ magasin, ia, constats, taches, ...C.veilleur })
setInterval(() => constats.rafraichir() && console.log('analyses relues', constats.resume()), 300e3).unref()
console.log('analyses', constats.resume(), 'version', magasin.version)

// --- diffusion en direct ----------------------------------------------------------------------------------------
const clients = new Set()
const envoyer = (r, type, o) => r.write(`event: ${type}\ndata: ${JSON.stringify(o)}\n\n`)
const diffuser = (type, o) => { for (const r of clients) envoyer(r, type, o) }
const PEU = 300e6 // en dessous, le disque peut se remplir pendant une séance d'écriture
const etatIa = () => ({ ...ia.resume(), detecteur: detecteur.resume(), veille: veilleur.resume(), disque: magasin.placeLibre() < PEU })
let dernierEtat = ''
const direEtat = () => { const e = etatIa(), k = JSON.stringify(e); if (k !== dernierEtat) { dernierEtat = k; diffuser('ia', e) } }
magasin.on('pas', o => diffuser('pas', o)); magasin.on('fil', o => diffuser('fil', o)); magasin.on('reglages', o => diffuser('reglages', o)); magasin.on('versions', () => diffuser('versions', {}))
ia.on('etat', direEtat); setInterval(direEtat, 3000).unref()
setInterval(() => { for (const r of clients) r.write(': présent\n\n') }, 20000).unref()

// --- outils ------------------------------------------------------------------------------------------------------
class Refus extends Error { constructor(code, m) { super(m); this.code = code } }
const corps = (q, max = 5e6) => new Promise((ok, non) => { const l = []; let n = 0; q.on('data', d => { n += d.length; if (n > max) { l.length = 0; non(new Refus(413, 'Trop volumineux')) } else l.push(d) }); q.on('end', () => ok(Buffer.concat(l))); q.on('error', non) })
const json = async (q, max) => { if (!/^application\/json/.test(q.headers['content-type'] ?? '')) throw new Refus(415, 'JSON attendu'); try { return JSON.parse((await corps(q, max)).toString('utf8') || '{}') } catch (e) { throw e instanceof Refus ? e : new Refus(400, 'JSON illisible') } }
const modeleDe = o => { if (o.modele == null) return null; if (!modeleConnu(o.modele)) throw new Refus(400, 'Modèle inconnu'); return o.modele }
const chaine = (v, max, nom) => { if (typeof v !== 'string' || v.length > max) throw new Refus(400, `« ${nom} » invalide`); return v }
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"
const entetes = { 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin', 'cross-origin-opener-policy': 'same-origin' }
const rendre = (r, code, type, c, plus = {}) => { r.writeHead(code, { ...entetes, 'content-type': type, ...plus }); r.end(c) }
const enJson = (r, o, code = 200) => rendre(r, code, 'application/json; charset=utf-8', JSON.stringify(o))
const PUBLIC = { '': ['index.html', 'text/html; charset=utf-8'], 'atelier.js': ['atelier.js', 'text/javascript; charset=utf-8'], 'atelier.css': ['atelier.css', 'text/css; charset=utf-8'] }
const statiques = new Map(Object.entries(PUBLIC).map(([k, [f, t]]) => { let c = fs.readFileSync(path.join(ICI, 'public', f)); if (!k) c = Buffer.from(c.toString().replaceAll('%BASE%', C.base).replaceAll('%V%', VERSION).replaceAll('%TITRE%', C.titre.replace(/[<>&"]/g, '')).replaceAll('%MENTION%', MENTION)); return [k, [c, t]] }))

function autoriser(q) {
  if (ESSAI) return 'essai'
  if (LOCAL) return 'local' // déjà contrôlé à l'entrée
  // La clé n'est connue que de nginx : un autre site de la machine ne peut pas se faire passer pour l'auteur.
  const k = Buffer.from(String(q.headers['x-atelier-cle'] ?? '')), v = Buffer.from(C.cle ?? ''); if (v.length && (k.length !== v.length || !crypto.timingSafeEqual(k, v))) throw new Refus(403, 'Accès refusé')
  const u = String(q.headers[C.entete] ?? '').toLowerCase()
  if (!u || !C.utilisateurs.map(x => x.toLowerCase()).includes(u)) throw new Refus(403, 'Accès refusé')
  return u
}
function memeOrigine(q) {
  const s = q.headers['sec-fetch-site'], o = q.headers.origin
  if (s && !['same-origin', 'none'].includes(s)) throw new Refus(403, 'Origine refusée')
  if (o && !(ESSAI ? /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(o) : LOCAL ? garde.origine(o) : C.origines.includes(o))) throw new Refus(403, 'Origine refusée')
  if (q.method !== 'GET' && !s && !o) throw new Refus(403, 'Origine absente')
}
const cleDe = o => typeof o.cle === 'string' && /^[\w-]{8,64}$/.test(o.cle) ? o.cle : null
const ancreDe = o => {
  if (!o.ancre) return null
  const { de, a } = o.ancre; if (!Number.isInteger(de) || !Number.isInteger(a) || de < 0 || a < de || !Number.isInteger(o.version)) throw new Refus(400, 'Position invalide')
  if (o.version > magasin.version) throw new Refus(409, 'Version inconnue')
  const x = magasin.reporter(de, o.version, a === de ? -1 : 1), y = magasin.reporter(a, o.version, -1); if (!x || !y) throw new Refus(409, 'Version trop ancienne')
  const max = magasin.doc.content.size; const d = Math.min(x.pos, max), f = Math.min(Math.max(x.pos, y.pos), max)
  return { de: d, a: f, citation: magasin.doc.textBetween(d, f, ' ').replace(/\u200b/g, '').slice(0, 4000) }
}
const page = (titre, contenu, plus = '', chapitres = magasin.reglages.chapitres) => `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titre.replace(/[<>&]/g, '')}</title><style>
body{margin:0;background:#fff;color:#1d2424;font:18px/1.65 Georgia,"Times New Roman",serif}main{max-width:46rem;margin:0 auto;padding:3rem 1.25rem 6rem}h1,h2,h3,h4{line-height:1.25;margin:2.2em 0 .6em}main{--c:18px;${variables(magasin.reglages.tailles).map(([k, v]) => `${k}:${v}`).join(';')}}${cssTailles('main')}${cssListes('main')}
.titre-livre{line-height:1.15;margin:0 0 .3em}.sous-titre{color:#4d5b5b}.chapeau{color:#35504f}.legende{color:#4d5b5b}.encadre{border-left:3px solid #2b6a68;background:#eef4f3;padding:.9rem 1.1rem}blockquote{margin:1.4em 0;padding-left:1.1rem;border-left:3px solid #b9cccb}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #cfdada;padding:.45rem .6rem;text-align:left;vertical-align:top}td p,th p{margin:0}figure{margin:1.6em 0}img{max-width:100%}[data-align=centre]{text-align:center}[data-align=droite]{text-align:right}[data-align=justifie]{text-align:justify}.appel a{text-decoration:none}.notes{border-top:1px solid #cfdada;margin-top:4rem;font-size:calc(var(--t-note)/11*var(--c))}a{color:#1f5f5d}
.sommaire{border-block:1px solid #cfdada;padding:1rem 0;margin:2rem 0}.sommaire p,.liste-auto p{margin:.2rem 0}.liste-auto{margin:2rem 0}.liste-auto a{color:inherit;text-decoration:none}.liste-auto .titre-liste{font-weight:700;margin-bottom:.6rem}.casse{color:#a32020}.page-suivante{border-top:1px dashed #cfdada;padding-top:2rem;margin-top:3rem}
@page{size:160mm 240mm;margin:20mm 21mm 22mm;@bottom-center{content:counter(page);font:9pt Georgia,serif;color:#546464}${MENTION && `@top-center{content:"${MENTION}";font:9pt Georgia,serif;color:#546464}`}}
@media print{body{line-height:1.5}main{--c:11pt;max-width:none;padding:0}p{margin:0 0 .85em}li>p{margin-bottom:.35em}ul,ol{margin:0 0 .85em;padding-left:1.8em}li>ul,li>ol{margin-bottom:.35em}h1,h2,h3,h4{break-after:avoid;margin-top:1.6em}figure,tr{break-inside:avoid}.page-suivante{border:0;padding:0;margin-top:0;break-before:page}${chapitres ? 'h1{break-before:page;margin-top:0}' : ''}a{color:inherit;text-decoration:none}p{orphans:2;widows:2}}</style></head><body>${plus}<main>${contenu}</main></body></html>`
const lecture = (doc, image) => { const { corps: c, titres } = enHtml(doc, { image, reglages: magasin.reglages }); const t = c.includes('data-liste="titres"') ? [] : titres.filter(x => x.niveau <= 2); return page(C.titre, (t.length > 1 ? c.replace(/<h[1-4] id/, debut => `<nav class="sommaire">${t.map(x => `<p style="padding-left:${(x.niveau - 1) * 1.2}rem"><a href="#${x.id}">${x.texte}</a></p>`).join('')}</nav>` + debut) : c)) }
const IMG = /^[a-f0-9]{16,64}\.(png|jpg|gif|webp)$/, MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }
const genreImage = b => b.length < 12 ? null : b.readUInt32BE(0) === 0x89504e47 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.toString('latin1', 0, 4) === 'GIF8' ? 'gif' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null
const embarquer = s => { const f = magasin.f('images', path.basename(s)); return fs.existsSync(f) ? `data:${MIME[f.split('.').pop()]};base64,${fs.readFileSync(f).toString('base64')}` : s }
const nomFichier = () => (C.titre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'livre') + '-' + new Date().toISOString().slice(0, 10)
/** Word au format du livre : modèle de page, styles du même nom et notes au bas de leur page. Pandoc ignore les classes des paragraphes : d'où un cadre « custom-style ». */
const STYLES_WORD = { 'titre-livre': 'Title', 'sous-titre': 'Subtitle', chapeau: 'Chapeau', encadre: 'Encadré', legende: 'Légende' }, ALIGNES_WORD = { centre: 'Centré', droite: 'Aligné à droite', justifie: 'Justifié' }
const blocWord = (n, html) => {
  if (n.type.name !== 'paragraph') return html; const saut = sautDans(n), s = STYLES_WORD[n.attrs.style] ?? ALIGNES_WORD[n.attrs.align]
  const cadre = s ? `<div custom-style="${s}">${html}</div>\n` : saut ? `<div custom-style="Page suivante">${html}</div>\n` : html; return s && saut ? `<div class="page-suivante">${cadre}</div>\n` : cadre
}
const pourWord = () => `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"></head><body>${enHtml(magasin.doc, { image: embarquer, bloc: blocWord, word: true, reglages: magasin.reglages, note: t => `<span class="note-bas">${t}</span>` }).corps}</body></html>`
const optionsWord = () => { const m = f => path.join(RACINE, 'modeles', f); return fs.existsSync(m('livre.docx')) ? ['--reference-doc', m('livre.docx'), '--lua-filter', m('livre.lua'), ...(magasin.reglages.chapitres ? ['-M', 'chapitres=oui'] : [])] : [] }
const enWord = html => new Promise((ok, non) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'livre-')), f = path.join(d, 'livre.docx'); const p = spawn(C.pandoc ?? 'pandoc', ['-f', 'html', '-t', 'docx', '-M', 'lang=fr-BE', ...optionsWord(), '-o', f], { stdio: ['pipe', 'ignore', 'ignore'], env: { PATH: process.env.PATH, HOME: d, LANG: 'C.UTF-8' } }); p.on('error', () => { fs.rmSync(d, { recursive: true }); non(new Refus(501, 'L’export Word demande pandoc sur cette machine')) }); p.stdin.on('error', () => {}); p.stdin.end(html); p.on('close', c => { try { ok(finirWord(fs.readFileSync(f), { tailles: magasin.reglages.tailles, mention: MENTION })) } catch { non(new Refus(500, 'Export Word impossible')) } finally { fs.rmSync(d, { recursive: true, force: true }) } }) })

// --- actions -----------------------------------------------------------------------------------------------------
const POST = {
  async pas(q, r) {
    const o = await json(q, 12e6); if (!Number.isInteger(o.version) || !Array.isArray(o.pas) || o.pas.length > 2000) throw new Refus(400, 'Modification invalide')
    let ok; try { ok = magasin.recevoir(o.version, o.pas, chaine(String(o.client), 60, 'client')) } catch (e) { throw e.code === 'ECRITURE' ? e : new Refus(422, e.message) }
    enJson(r, ok ? { version: magasin.version } : { version: magasin.version, depasse: true }, ok ? 200 : 409)
  },
  async fils(q, r) {
    const o = await json(q), type = o.type; if (!['message', 'commentaire', 'demande'].includes(type)) throw new Refus(400, 'Type inconnu')
    if (type === 'demande' && !ACTIONS.includes(o.action)) throw new Refus(400, 'Action inconnue')
    const texte = type === 'demande' ? '' : chaine(o.texte, 20000, 'texte').trim(); if (type !== 'demande' && !texte) throw new Refus(400, 'Message vide')
    const lu = type === 'demande' ? {} : lirePrefixe(texte), modele = lu.modele ?? modeleDe(o)
    // Même clé : la demande est déjà enregistrée, seule la réponse s'était perdue en route.
    const cle = cleDe(o), deja = cle && [...magasin.fils.values()].find(f => f.cle === cle); if (deja) return enJson(r, deja)
    enJson(r, magasin.creerFil({ type, ...(cle && { cle }), ...(type === 'demande' && { action: o.action }), personnel: type === 'commentaire' && !!o.personnel, ...(type !== 'demande' && o.revoir === true && { revoir: true }), ...(modele && { modele }), ancre: ancreDe(o), etat: type === 'commentaire' && o.personnel ? 'ouvert' : 'attente', messages: texte ? [{ de: 'auteur', texte: lu.texte, t: Date.now() }] : [] }))
  },
  async fil(q, r, id) {
    const o = await json(q), f = magasin.fils.get(id); if (!f) throw new Refus(404, 'Fil introuvable')
    const poser = x => magasin.poserFil({ ...magasin.fils.get(id), ...x })
    switch (o.op) {
      case 'repondre': { const texte = chaine(o.texte, 20000, 'texte').trim(); if (!texte) throw new Refus(400, 'Message vide'); const cle = cleDe(o); if (cle && f.messages.some(m => m.cle === cle)) break; const lu = lirePrefixe(texte), m = lu.modele ?? modeleDe(o); poser({ ...(m && { modele: m }), ...(typeof o.revoir === 'boolean' && { revoir: o.revoir }), messages: [...f.messages, { de: 'auteur', texte: lu.texte, t: Date.now(), ...(cle && { cle }) }], etat: f.personnel ? 'ouvert' : 'attente' }); break }
      case 'resoudre': ia.annuler(id); poser({ etat: 'resolu' }); break
      case 'rouvrir': poser({ etat: ['alerte', 'suggestion'].includes(f.type) ? 'ouvert' : 'repondu', fin: undefined }); break
      case 'annuler': ia.annuler(id); break
      case 'relancer': poser({ ...(modeleDe(o) && { modele: o.modele }), etat: 'attente', messages: f.messages.filter(m => !m.erreur) }); ia.reessayer(); break
      case 'reprendre': { const e = taches.reprendreProposition(id, String(o.proposition), Number(o.option) || 0); if (e) throw new Refus(409, e); break }
      case 'retablir': { const e = taches.retablir(id, String(o.proposition)); if (e) throw new Refus(409, e); break }
      case 'defaire': { const e = taches.defaire(id, String(o.direct)); if (e) throw new Refus(409, e); break }
      case 'refuser': taches.decider(id, String(o.proposition), 'refusee'); break
      case 'ecarter': if (!detecteur.ecarter(id, o.raison ?? '') && !veilleur.ecarter(id, o.raison ?? '')) throw new Refus(400, 'Ce fil n’est ni une alerte ni une suggestion'); break
      default: throw new Refus(400, 'Opération inconnue')
    }
    enJson(r, magasin.fils.get(id))
  },
  async reglages(q, r) {
    const o = await json(q), n = {}
    for (const [k, v] of Object.entries(o)) { if (!(k in REGLAGES) || v === null || typeof v !== typeof REGLAGES[k] || (typeof v === 'string' && v.length > 12000)) throw new Refus(400, 'Réglage invalide'); if (k === 'suivi' && !['claude', 'tout', 'aucun'].includes(v)) throw new Refus(400, 'Réglage invalide'); if ((k === 'veille' && !Object.hasOwn(NIVEAUX, v)) || (k === 'cloture' && !Object.hasOwn(CLOTURES, v)) || (k === 'suggestions' && typesSurs(v) === null)) throw new Refus(400, 'Réglage invalide'); if (k === 'numerotation' && !['continue', 'chapitre'].includes(v)) throw new Refus(400, 'Réglage invalide'); if (k === 'modele' && !modeleConnu(v)) throw new Refus(400, 'Modèle inconnu'); n[k] = k === 'tailles' ? taillesSures(v) : v; if (n[k] === null) throw new Refus(400, 'Réglage invalide') }
    magasin.regler(n); enJson(r, magasin.reglages)
  },
  async position(q, r) { const o = await json(q); if (o.version !== magasin.version) return enJson(r, { ignore: true }); const e = v => Number.isInteger(v) && v >= 0 && v <= magasin.doc.content.size ? v : 0; magasin.noterPosition({ haut: e(o.haut), ecart: Math.max(-5000, Math.min(5000, Number(o.ecart) || 0)), ancre: e(o.ancre), tete: e(o.tete), t: Date.now() }); enJson(r, {}) },
  async versions(q, r, id, op) { if (id && op === 'restaurer') { await json(q); if (!magasin.restaurer(id)) throw new Refus(404, 'Version introuvable'); return enJson(r, {}) } const o = await json(q); enJson(r, { id: magasin.garder(chaine(o.nom ?? '', 120, 'nom')) }) },
  async images(q, r) {
    const b = await corps(q, 12e6), g = genreImage(b); if (!g) throw new Refus(415, 'Image PNG, JPEG, GIF ou WebP attendue')
    const nom = crypto.createHash('sha256').update(b).digest('hex').slice(0, 32) + '.' + g, f = magasin.f('images', nom); if (!fs.existsSync(f)) ecrireSur(f, b); enJson(r, { src: 'images/' + nom })
  },
  async corrections(q, r, id) { await json(q); const e = correcteur.retablir(id); if (e) throw new Refus(409, e); enJson(r, correcteur.liste()) },
  async ia(q, r) { await json(q); ia.reessayer(); enJson(r, etatIa()) },
}
const GET = {
  document: (q, r) => enJson(r, { version: magasin.version, doc: magasin.doc.toJSON(), fils: [...magasin.fils.values()].filter(f => !['resolu', 'ecarte'].includes(f.etat) || Date.now() - f.maj < 30 * 864e5), reglages: magasin.reglages, position: magasin.position, ia: etatIa(), analyses: constats.resume(), titre: C.titre, programme: VERSION, nomsActions: TITRES }),
  flux: (q, r, _i, _o, u) => {
    const v = Number(u.searchParams.get('version')), d = Number.isInteger(v) ? magasin.depuis(v) : null
    r.writeHead(200, { ...entetes, 'content-type': 'text/event-stream; charset=utf-8', 'x-accel-buffering': 'no', connection: 'keep-alive' }); r.write('retry: 2000\n\n')
    if (!d) { envoyer(r, 'recharger', {}); return r.end() }
    envoyer(r, 'bonjour', { programme: VERSION }); if (d.pas.length) envoyer(r, 'pas', d)
    const t = Number(u.searchParams.get('t')) || 0; if (t) for (const f of magasin.fils.values()) if (f.maj > t) envoyer(r, 'fil', { version: magasin.version, fil: f })
    envoyer(r, 'ia', etatIa()); clients.add(r); q.on('close', () => clients.delete(r))
  },
  versions: (q, r, id) => { if (!id) return enJson(r, magasin.versions()); const d = magasin.lireVersion(id); if (!d) throw new Refus(404, 'Version introuvable'); enJson(r, { doc: d.toJSON() }) },
  ecartes: (q, r) => enJson(r, magasin.ecartes),
  corrections: (q, r) => enJson(r, correcteur.liste()),
}
async function traiter(q, r) {
  const u = new URL(q.url, 'http://interne')
  const x = garde?.examiner(q, u); if (x) return x.json ? enJson(r, x.json, x.code) : rendre(r, x.code, 'text/html; charset=utf-8', x.code === 403 ? page('Atelier', '<p>Ouvre ce document avec le programme de démarrage : il donne à ce navigateur la clé du document.</p>') : '', x.entetes)
  if (u.pathname === '/sante' && !ESSAI && !C.ecoute.socket && !C.ecoute.systemd) return rendre(r, 200, 'text/plain', 'ok')
  if (u.pathname === C.base.slice(0, -1) && C.base !== '/') return rendre(r, 301, 'text/plain', '', { location: C.base })
  if (!u.pathname.startsWith(C.base)) throw new Refus(404, 'Page introuvable')
  autoriser(q); const p = decodeURIComponent(u.pathname.slice(C.base.length)), s = p.split('/')
  if (s[0] === 'api') {
    memeOrigine(q); const t = (q.method === 'GET' ? GET : q.method === 'POST' ? POST : {})
    if (!Object.hasOwn(t, s[1])) throw new Refus(404, 'Adresse inconnue'); return await t[s[1]](q, r, s[2], s[3], u)
  }
  if (!['GET', 'HEAD'].includes(q.method)) throw new Refus(405, 'Méthode refusée')
  if (statiques.has(p)) { const [c, t] = statiques.get(p); return rendre(r, 200, t, c, u.searchParams.has('v') ? { 'cache-control': 'private, max-age=31536000, immutable' } : {}) }
  if (s[0] === 'images' && IMG.test(s[1] ?? '')) { const f = magasin.f('images', s[1]); if (!fs.existsSync(f)) throw new Refus(404, 'Image introuvable'); return rendre(r, 200, MIME[s[1].split('.')[1]], fs.readFileSync(f), { 'cache-control': 'private, max-age=31536000, immutable' }) }
  if (p === 'lecture') return rendre(r, 200, 'text/html; charset=utf-8', lecture(magasin.doc, x => x))
  if (p === 'export/html') return rendre(r, 200, 'text/html; charset=utf-8', lecture(magasin.doc, embarquer), { 'content-disposition': `attachment; filename="${nomFichier()}.html"` })
  if (p === 'export/docx') return rendre(r, 200, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', await enWord(pourWord()), { 'content-disposition': `attachment; filename="${nomFichier()}.docx"` })
  if (p === 'export/json') return rendre(r, 200, 'application/json; charset=utf-8', JSON.stringify({ titre: C.titre, version: magasin.version, doc: magasin.doc.toJSON(), fils: [...magasin.fils.values()], reglages: magasin.reglages, ecartes: magasin.ecartes }), { 'content-disposition': `attachment; filename="${nomFichier()}.json"` })
  throw new Refus(404, 'Page introuvable')
}
const serveur = http.createServer((q, r) => traiter(q, r).catch(e => {
  const plein = e.code === 'ECRITURE'; if (!(e instanceof Refus) && !plein) console.error(q.method, q.url.split('?')[0], e)
  if (r.headersSent) return r.end(); enJson(r, { erreur: e instanceof Refus || plein ? e.message : 'Erreur du serveur' }, e instanceof Refus ? e.code : plein ? 503 : 500)
}))
serveur.requestTimeout = 60e3; serveur.keepAliveTimeout = 75e3
if (C.ecoute.systemd) { // socket ouvert par systemd, réservé à nginx
  if (process.env.LISTEN_FDS !== '1') throw new Error('aucun socket reçu de systemd'); serveur.listen({ fd: 3 }, () => console.log('écoute sur le socket de systemd'))
} else if (C.ecoute.socket) { try { fs.unlinkSync(C.ecoute.socket) } catch {} serveur.listen(C.ecoute.socket, () => { fs.chmodSync(C.ecoute.socket, 0o660); console.log('écoute', C.ecoute.socket) }) } else serveur.listen(C.ecoute.port, '127.0.0.1', () => console.log('écoute http://127.0.0.1:' + C.ecoute.port + C.base))
const arret = () => { taches.fermer(); detecteur.fermer(); correcteur.fermer(); veilleur.fermer(); ia.fermer(); magasin.fermer(); for (const r of clients) r.end(); serveur.close(); const t = Date.now(); setInterval(() => { if (ia.actifs.size && Date.now() - t < 2500) return; ia.couper(); process.exit(0) }, 100) }
process.on('SIGTERM', arret); process.on('SIGINT', arret)
process.on('unhandledRejection', e => console.error('erreur non prévue', e)) // l'éditeur continue ; tout ce qui est confirmé est déjà dans le journal
