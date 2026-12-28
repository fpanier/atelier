// Fabrique la variante « document » de l'éditeur : une note ou une position au format A4, à côté du livre.
// Le programme du livre n'est pas touché. Toutes les différences sont dans ce fichier ; si un passage attendu a changé, la fabrication s'arrête.
//   node document/fabriquer.mjs          → dist-document/, prêt à installer (installer.sh --ouvrage document)
//   npm test, dans variantes/document/   → les mêmes essais que le livre, sur la variante
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { enDocument } from '../partager/mots.mjs'
const ICI = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), V = path.join(ICI, 'variantes/document')
fs.rmSync(V, { recursive: true, force: true }); fs.mkdirSync(V, { recursive: true })
for (const d of ['client', 'commun', 'serveur', 'consignes', 'modeles', 'tests', 'installation'].filter(d => fs.existsSync(path.join(ICI, d)))) fs.cpSync(path.join(ICI, d), path.join(V, d), { recursive: true })
fs.rmSync(path.join(V, 'tests/document.test.mjs'), { force: true })
for (const f of ['package.json', 'construire.mjs', 'configuration.exemple.json', 'LICENCES.md'].filter(f => fs.existsSync(path.join(ICI, f)))) fs.copyFileSync(path.join(ICI, f), path.join(V, f))
fs.symlinkSync(path.join(ICI, 'node_modules'), path.join(V, 'node_modules'))

// --- les mots -----------------------------------------------------------------------------------------------------
const fichiers = d => fs.readdirSync(path.join(V, d)).map(f => d + '/' + f).filter(f => /\.(mjs|html|md)$/.test(f))
for (const f of ['client', 'commun', 'serveur', 'consignes'].flatMap(fichiers)) { const p = path.join(V, f); fs.writeFileSync(p, enDocument(fs.readFileSync(p, 'utf8'))) }

// --- la forme et la mémoire du navigateur ---------------------------------------------------------------------------
const changer = (f, ...l) => {
  const p = path.join(V, f); let t = fs.readFileSync(p, 'utf8')
  for (const [avant, apres] of l) { if (!(avant instanceof RegExp ? avant.test(t) : t.includes(avant))) throw new Error(`${f} : passage introuvable, à revoir dans document/fabriquer.mjs : ${avant}`); if (avant instanceof RegExp) avant.lastIndex = 0; t = t.replaceAll(avant, apres) }
  fs.writeFileSync(p, t)
}
// Une page A4 a 25 mm de marge. Mesures en caractères de 11 points, comme pour le livre : 210 mm = 54,12 ; 297 mm = 76,53 ; 25 mm = 6,44.
changer('client/pages.mjs', ['{ largeur: 41.23, haut: 5.2, texte: 51, bas: 5.65, entre: 1.4 }', '{ largeur: 54.12, haut: 6.44, texte: 63, bas: 7.09, entre: 1.4 }'])
changer('commun/formats.mjs', ["{ normal: 11, titre1: 19, titre2: 15, titre3: 12.5, titre4: 11, 'titre-livre': 25, 'sous-titre': 14.5, chapeau: 12.5, encadre: 11, legende: 9.5, tableau: 9.5, note: 9 }", "{ normal: 10, titre1: 14, titre2: 12, titre3: 11, titre4: 10, 'titre-livre': 20, 'sous-titre': 12, chapeau: 11, encadre: 10, legende: 9, tableau: 9, note: 8 }"])
// Une note ne change pas de page à chaque titre ; le menu « Format » permet toujours de le demander.
changer('serveur/magasin.mjs', ['chapitres: true', 'chapitres: false'])
// Plusieurs documents peuvent vivre sur le même site : le texte de secours porte aussi le chemin de l'éditeur, sinon celui d'une note reviendrait dans l'autre.
const SECOURS = "('atelier-document-secours' + location.pathname)"
// Les deux éditeurs ont la même adresse de site : sans noms à part, un texte de secours du livre reviendrait dans le document.
changer('client/atelier.mjs', [/'atelier-(affichage|ruban)'/g, "'atelier-document-$1'"], ["'atelier-secours'", SECOURS], ['Math.round(n / 330)', 'Math.round(n / 520)'],
  ["['titre-livre', 'Titre du document']", "['titre-livre', 'Titre']"]) // le bouton du ruban est étroit
changer('client/synchro.mjs', [/'atelier-secours'/g, SECOURS])
const COULEURS = [['#245b59', '#1f4e79'], ['#2b6a68', '#1f4e79'], ['#1f5f5d', '#1f4e79'], ['#e2edec', '#dce7f1'], ['#eef4f3', '#f1f6fa'], ['#b9cccb', '#b9cbdb'], ['#2f4d4b', '#24384a'], ['#35504f', '#24384a']]
const teindre = f => changer(f, ...COULEURS.filter(([c]) => fs.readFileSync(path.join(V, f), 'utf8').includes(c)))
changer('client/atelier.css', ['Georgia,"Times New Roman",serif', 'Arial,Helvetica,sans-serif'], ['Georgia,serif', 'Arial,Helvetica,sans-serif'], ['width:41.23em', 'width:54.12em'], ['calc(5.2*var(--c)) calc(5.4*var(--c)) 0', 'calc(6.44*var(--c)) calc(6.44*var(--c)) 0'], ['calc(46*var(--c))', 'calc(58*var(--c))'],
  ['calc(5.4 * var(--c))', 'calc(6.44 * var(--c))'], ['calc(5.65 * var(--c))', 'calc(7.09 * var(--c))'], ['calc(30.43 * var(--c))', 'calc(41.24 * var(--c))'], ['bottom:calc(2.1 * var(--c))', 'bottom:calc(2.8 * var(--c))'])
teindre('client/atelier.css'); fs.appendFileSync(path.join(V, 'client/atelier.css'), '\n.ProseMirror h1,.ProseMirror h2,.ProseMirror [data-style=titre-livre]{color:#1f4e79}\n')
changer('client/index.html', ['%23245b59', '%231f4e79'])
changer('serveur/serveur.mjs', ['Georgia,"Times New Roman",serif', 'Arial,Helvetica,sans-serif'], ['Georgia,serif', 'Arial,Helvetica,sans-serif'], ['@page{size:160mm 240mm;margin:20mm 21mm 22mm;', '@page{size:A4;margin:25mm;'], ['.titre-livre{line-height:1.15;', 'h1,h2,.titre-livre{color:#1f4e79}.titre-livre{line-height:1.15;'])
teindre('serveur/serveur.mjs')

// --- le modèle Word : A4, Arial 10, texte justifié, titres bleus ----------------------------------------------------
const J = '<w:jc w:val="both"/>', G = '<w:jc w:val="left"/>', bleu = "couleur='1f4e79', "
changer('modeles/fabriquer.py', ['16 × 24 cm, Georgia 11', '21 × 29,7 cm, Arial 10'], ['"Georgia"', '"Arial"'], ['\nE = 11\n', '\nE = 10\n'], ['<w:sz w:val="22"/><w:szCs w:val="22"/>', '<w:sz w:val="20"/><w:szCs w:val="20"/>'], ['<w:sz w:val="19"/><w:szCs w:val="19"/>', '<w:sz w:val="18"/><w:szCs w:val="18"/>'],
  ["'Normal', apres=.85*E, ligne=1.5*E)", `'Normal', apres=.85*E, ligne=1.5*E, plus=('', '${J}'))`], ["'BodyText', apres=.35*E)", `'BodyText', apres=.35*E, plus=('', '${G}'))`], ["'BodyText', 9.5, apres=8, ligne=14, couleur='546464')", `'BodyText', 9, apres=7, ligne=13, couleur='546464', plus=('', '${G}'))`],
  ['25, 0, 6.5, 29, plus', `20, 0, 5, 24, ${bleu}plus`], ['14.5, 0, 12, 21,', '12, 0, 10, 17,'], ['19, 30, 11.5, 23.5, True, plus', `14, 20, 7, 18, True, ${bleu}plus`], ['15, 22, 7.5, 19, True, plus', `12, 15, 5, 16, True, ${bleu}plus`], ['12.5, 16, 5, 18.5, True', '11, 12, 4, 15, True'], ['11, 13, 3.5, 16.5, True, True', '10, 10, 3, 15, True, True'],
  ['taille=9, apres=2, ligne=12.6', 'taille=8, apres=2, ligne=11'], ["'BodyText', 12.5, apres", "'BodyText', 11, apres"], ["BORD('2B6A68')", "BORD('1f4e79')"], ['EEF4F3', 'F1F6FA'], ['B9CCCB', 'B9CBDB'], ['2F4D4B', '24384A'],
  ['w:w="{mm(160)}" w:h="{mm(240)}"', 'w:w="{mm(210)}" w:h="{mm(297)}"'], ['w:top="{mm(20.2)}" w:right="{mm(21)}" w:bottom="{mm(21.9)}" w:left="{mm(21)}" w:header="{mm(9)}" w:footer="{mm(9)}"', 'w:top="{mm(25)}" w:right="{mm(25)}" w:bottom="{mm(25)}" w:left="{mm(25)}" w:header="{mm(12)}" w:footer="{mm(12)}"'])
// Le modèle est gardé dans le dépôt : pandoc n'est utile que pour le refaire.
const modele = path.join(ICI, 'document/modele.docx')
if (process.argv.includes('--modele') || !fs.existsSync(modele)) { execFileSync('python3', ['modeles/fabriquer.py'], { cwd: V, stdio: 'inherit' }); fs.copyFileSync(path.join(V, 'modeles/livre.docx'), modele) } else fs.copyFileSync(modele, path.join(V, 'modeles/livre.docx'))

// --- les essais du livre, avec les mesures du document -----------------------------------------------------------------
if (fs.existsSync(path.join(V, 'tests'))) {
changer('tests/serveur.test.mjs', ['/w:pgSz w:w="9071" w:h="13606"/', '/w:pgSz w:w="11906" w:h="16838"/'], ['Word au format du livre : page de 16 × 24 cm', 'Word au format du document : page A4'])
changer('tests/formes.test.mjs', ['{ normal: 12, titre1: 19 }', '{ normal: 12, titre1: 14 }'], ["tailleDuStyle('titre1', { normal: 13 }), 19)", "tailleDuStyle('titre1', { normal: 13 }), 14)"], ['tailleIci(e.s, {}), 11)', 'tailleIci(e.s, {}), 10)'], ['un :12 deux:22  trois:12', 'un :10.5 deux:22  trois:10.5'])
}

// --- assembler ------------------------------------------------------------------------------------------------------
execFileSync('node', ['construire.mjs'], { cwd: V, stdio: 'inherit' })
fs.rmSync(path.join(ICI, 'dist-document'), { recursive: true, force: true }); fs.cpSync(path.join(V, 'dist'), path.join(ICI, 'dist-document'), { recursive: true })
