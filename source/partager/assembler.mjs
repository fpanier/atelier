// Assemble l'éditeur à partager : français et anglais, livre et document, avec le programme de démarrage.
//   node partager/assembler.mjs [dossier d'arrivée] [--modeles]     --modeles refait les modèles Word (demande pandoc et python3)
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { build } from 'esbuild'
import { preparer, traduire, changer } from './traduire.mjs'; import { enDocument } from './mots.mjs'
const ICI = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), args = process.argv.slice(2), V = path.join(ICI, 'variantes')
const SORTIE = path.resolve(args.find(a => !a.startsWith('--')) ?? path.join(ICI, 'sortie')), LANGUES = path.join(ICI, 'partager/langues')
const lire = f => fs.readFileSync(f, 'utf8'), DOSSIERS = ['client', 'commun', 'serveur', 'consignes', 'modeles']
let manques = 0
execFileSync('node', ['document/fabriquer.mjs'], { cwd: ICI, stdio: ['ignore', 'ignore', 'inherit'] })
fs.rmSync(path.join(SORTIE, 'app'), { recursive: true, force: true }); fs.mkdirSync(path.join(SORTIE, 'app'), { recursive: true })
for (const format of ['book', 'document']) for (const langue of ['fr', 'en']) {
  const nom = `${langue}-${format}`, base = format === 'book' ? ICI : path.join(V, 'document'), D = path.join(V, nom), modele = path.join(ICI, 'partager/modeles', nom + '.docx')
  fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D, { recursive: true })
  for (const d of DOSSIERS) fs.cpSync(path.join(base, d), path.join(D, d), { recursive: true })
  for (const f of ['package.json', 'construire.mjs', 'LICENCES.md']) fs.copyFileSync(path.join(ICI, f), path.join(D, f))
  fs.symlinkSync(path.join(ICI, 'node_modules'), path.join(D, 'node_modules'))
  // D'abord les règles propres à la langue, puis tous les textes.
  const { avant } = await import(path.join(LANGUES, langue, 'code.mjs')), regles = avant(f => lire(path.join(D, f)))
  if (format === 'document') for (const l of Object.values(regles)) for (const x of l) { x[0] = enDocument(x[0]); if (langue === 'fr') x[1] = enDocument(x[1]) }
  changer(D, regles)
  const dico = preparer(JSON.parse(lire(path.join(LANGUES, langue + '.json'))), format)
  for (const s of ['client', 'commun', 'serveur']) for (const f of fs.readdirSync(path.join(D, s)).filter(f => f.endsWith('.mjs'))) {
    const p = path.join(D, s, f), r = traduire(lire(p), `${s}/${f}`, dico); fs.writeFileSync(p, r.texte)
    if (langue !== 'fr') for (const x of r.restes) { manques++; console.log(`sans traduction, ${nom}, ${s}/${f}:${x.l} : ${JSON.stringify(x.t).slice(0, 200)}`) }
  }
  if (langue !== 'fr') { const C = path.join(LANGUES, langue, 'consignes'); for (const f of fs.readdirSync(path.join(D, 'consignes'))) fs.writeFileSync(path.join(D, 'consignes', f), dico.phrase(lire(path.join(C, f)))) }
  if (langue !== 'fr' && format === 'document') { const p = path.join(D, 'client/index.html'); fs.writeFileSync(p, dico.phrase(lire(p))) }
  if (args.includes('--modeles') || !fs.existsSync(modele)) { execFileSync('python3', ['modeles/fabriquer.py'], { cwd: D, stdio: ['ignore', 'ignore', 'inherit'] }); fs.mkdirSync(path.dirname(modele), { recursive: true }); fs.copyFileSync(path.join(D, 'modeles/livre.docx'), modele) }
  fs.copyFileSync(modele, path.join(D, 'modeles/livre.docx'))
  execFileSync('node', ['construire.mjs'], { cwd: D, stdio: ['ignore', 'ignore', 'inherit'] })
  const A = path.join(SORTIE, 'app', nom); fs.cpSync(path.join(D, 'dist'), A, { recursive: true }); fs.rmSync(path.join(A, 'LICENCES.md'))
  console.log(nom, lire(path.join(A, 'VERSION')).trim())
}
if (manques) { console.error(`${manques} textes sans traduction : complète partager/langues/en.json (null pour garder un texte tel quel)`); process.exit(1) }
await build({ entryPoints: [path.join(ICI, 'partager/lancer.mjs')], outfile: path.join(SORTIE, 'start.mjs'), bundle: true, platform: 'node', target: 'node20', format: 'esm', charset: 'utf8', logLevel: 'warning' })
fs.writeFileSync(path.join(SORTIE, 'app/package.json'), '{ "type": "module" }\n')
