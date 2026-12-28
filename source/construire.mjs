// Assemble le programme : dist/ contient tout ce qu'il faut pour l'installer, sans autre dépendance que Node.
import { build } from 'esbuild'; import fs from 'node:fs'; import crypto from 'node:crypto'; import { cssListes, cssTailles } from './commun/formats.mjs'
const p = JSON.parse(fs.readFileSync('package.json')); const h = crypto.createHash('sha256')
const lire = d => fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1).forEach(e => e.isDirectory() ? lire(d + '/' + e.name) : h.update(fs.readFileSync(d + '/' + e.name)))
for (const d of ['commun', 'serveur', 'client', 'consignes', 'modeles']) lire(d)
const version = p.version + '-' + h.digest('hex').slice(0, 8)
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist/public', { recursive: true })
const commun = { bundle: true, minify: true, legalComments: 'none', define: { __VERSION__: JSON.stringify(version) }, logLevel: 'warning' }
await build({ ...commun, entryPoints: ['serveur/serveur.mjs'], outfile: 'dist/serveur.mjs', platform: 'node', target: 'node20', format: 'esm' })
await build({ ...commun, entryPoints: ['client/atelier.mjs'], outfile: 'dist/public/atelier.js', platform: 'browser', target: ['chrome110', 'safari16', 'firefox115'], format: 'iife' })
fs.copyFileSync('client/index.html', 'dist/public/index.html'); fs.writeFileSync('dist/public/atelier.css', fs.readFileSync('client/atelier.css', 'utf8') + cssTailles('.ProseMirror') + cssListes('.ProseMirror') + '\n'); fs.cpSync('consignes', 'dist/consignes', { recursive: true }); for (const m of ['livre.docx', 'livre.lua']) { fs.mkdirSync('dist/modeles', { recursive: true }); fs.copyFileSync('modeles/' + m, 'dist/modeles/' + m) }
if (fs.existsSync('configuration.exemple.json')) fs.copyFileSync('configuration.exemple.json', 'dist/configuration.exemple.json'); fs.copyFileSync('LICENCES.md', 'dist/LICENCES.md'); fs.writeFileSync('dist/VERSION', version + '\n')
console.log('version', version, fs.statSync('dist/public/atelier.js').size, 'octets')
