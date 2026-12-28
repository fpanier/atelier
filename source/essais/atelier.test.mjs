// The four versions, started as a user starts them: npm test (from the source folder).
import { test, after } from 'node:test'; import assert from 'node:assert/strict'; import { execFileSync, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
import { schema, blocs } from '../commun/schema.mjs'; import { EditorState } from 'prosemirror-state'
const ICI = path.dirname(new URL(import.meta.url).pathname), SKILL = path.resolve(ICI, process.env.ATELIER_APP || '../../plugins/atelier/skills/atelier'), D = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-essai-')), env = { ...process.env, ATELIER_HOME: D, LANG: 'en_US.UTF-8', LC_ALL: '' }
const start = (...a) => { const r = spawnSync(process.execPath, [path.join(SKILL, 'start.mjs'), ...a], { env, encoding: 'utf8' }); return { code: r.status, t: r.stdout + r.stderr } }
const pause = ms => new Promise(ok => setTimeout(ok, ms)), attendre = async (f, quoi) => { for (let i = 0; i < 120; i++) { const r = await f(); if (r) return r; await pause(100) } throw new Error('too slow: ' + quoi) }
after(() => { start('--stop', 'all'); fs.rmSync(D, { recursive: true, force: true }) })
const pandoc = spawnSync('pandoc', ['--version']).status === 0

for (const [lang, format] of [['en', 'document'], ['en', 'book'], ['fr', 'document'], ['fr', 'book']]) test(`${lang}, ${format}: start, write, ask Claude, export, close`, async () => {
  const nom = `essai-${lang}-${format}`, premier = start('--name', nom, '--title', 'Test text', '--lang', lang, '--format', format, '--header', 'Draft', '--no-open'); assert.equal(premier.code, 0, premier.t); assert.equal(start('--stop', nom).code, 0)
  const f = path.join(D, nom, 'configuration.json'), c = JSON.parse(fs.readFileSync(f, 'utf8')); assert.equal(c.reglages.modele, 'sonnet'); if (process.platform !== 'win32') assert.equal(fs.statSync(f).mode & 0o77, 0, 'the key is readable by its owner only')
  fs.writeFileSync(f, JSON.stringify({ ...c, ia: { commande: [process.execPath, path.join(ICI, 'faux-claude.mjs')] }, correcteur: { pause: .2, silence: .5, pas: .1 } }), { mode: 0o600 })
  const lien = /http:\S+billet=\w+/.exec(start('--name', nom, '--no-open').t)[0], U = `http://127.0.0.1:${c.ecoute.port}/`, entree = await fetch(lien, { redirect: 'manual' }), cookie = entree.headers.get('set-cookie').split(';')[0]
  assert.equal((await fetch(U)).status, 403, 'nothing without the key'); assert.equal((await fetch(U + 'export/json')).status, 403)
  const lire = async x => (await fetch(U + x, { headers: { cookie } })), poster = async (x, o) => { const r = await fetch(U + 'api/' + x, { method: 'POST', headers: { cookie, origin: U.slice(0, -1), 'content-type': 'application/json' }, body: JSON.stringify(o) }); const j = await r.json(); assert.equal(r.status, 200, JSON.stringify(j)); return j }
  const accueil = await (await lire('')).text(); assert.match(accueil, new RegExp(`<html lang="${lang}"`)); assert.match(accueil, /Test text/)
  const texte = lang === 'en' ? 'This is teh first sentence, a little too long for what it says.' : 'Voici une tres longue phrase, un peu trop longue pour ce qu’elle dit.'
  const doc = async () => { const d = await (await lire('api/document')).json(); return { ...d, noeud: schema.nodeFromJSON(d.doc) } }, d0 = await doc(), e = EditorState.create({ doc: d0.noeud }), tr = e.tr.insert(0, schema.node('paragraph', null, [schema.text(texte)]))
  await poster('pas', { version: d0.version, pas: tr.steps.map(s => s.toJSON()), client: 'essai' })
  await attendre(async () => /the first|très longue/.test((await doc()).noeud.textContent), 'live correction')
  const d1 = await doc(), b = blocs(d1.noeud)[0]; const fil = await poster('fils', { type: 'commentaire', texte: lang === 'en' ? 'Too long' : 'Trop long', version: d1.version, ancre: { de: b.positions[0], a: b.positions.at(-1) + 1 } })
  await attendre(async () => /A shorter sentence|Une phrase plus courte/.test((await doc()).noeud.textContent), 'answer to the comment')
  const traite = await attendre(async () => (await doc()).fils.find(x => x.id === fil.id && ['repondu', 'resolu'].includes(x.etat)), 'closing'); assert.ok(traite.messages.at(-1).direct, 'the old text can be put back')
  const html = await (await lire('export/html')).text(); assert.match(html, lang === 'en' ? /A shorter sentence/ : /Une phrase plus courte/)
  if (pandoc) { const r = await lire('export/docx'); assert.equal(r.status, 200); const w = path.join(D, nom + '.docx'); fs.writeFileSync(w, Buffer.from(await r.arrayBuffer())); const x = execFileSync('unzip', ['-p', w, 'word/styles.xml'], { encoding: 'utf8', maxBuffer: 1e8 }); assert.match(x, new RegExp(`w:val="${lang === 'en' ? 'en-GB' : 'fr-FR'}"`)); assert.match(x, lang === 'en' ? /Numbered caption/ : /Légende/) }
  assert.match(start('--stop', nom).t, lang === 'en' ? /Closed/ : /Fermé/); await assert.rejects(fetch(U)); assert.ok(fs.readdirSync(path.join(D, nom)).length >= 3, 'the text stays in its folder')
})
