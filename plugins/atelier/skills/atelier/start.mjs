// partager/lancer.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto2 from "node:crypto";
import net from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

// serveur/local.mjs
import http from "node:http";
import crypto from "node:crypto";
var memes = (a, b) => {
  const x = Buffer.from(String(a ?? "")), y = Buffer.from(String(b ?? ""));
  return y.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
};
var preuve = (cle, hasard) => crypto.createHmac("sha256", cle).update("atelier:" + hasard).digest("hex");
var signer = (cle, t2) => crypto.createHmac("sha256", cle).update("entrer:" + t2).digest("hex");
var DUREE = 10 * 6e4;
var entree = (port, cle, t2 = Date.now()) => `http://127.0.0.1:${port}/entrer?t=${t2}&billet=${signer(cle, t2)}`;
var vivant = (port, cle, delai = 1500) => new Promise((ok) => {
  const n = crypto.randomBytes(16).toString("hex");
  const q = http.get({ host: "127.0.0.1", port, path: "/sante?n=" + n, timeout: delai }, (r) => {
    let t2 = "";
    r.setEncoding("utf8");
    r.on("data", (d) => {
      if (t2.length < 2e3) t2 += d;
    });
    r.on("end", () => {
      try {
        const o2 = JSON.parse(t2);
        ok(memes(o2.preuve, preuve(cle, n)) ? o2 : null);
      } catch {
        ok(null);
      }
    });
  });
  q.on("timeout", () => q.destroy());
  q.on("error", () => ok(null));
});

// partager/lancer.mjs
var ICI = path.dirname(fileURLToPath(import.meta.url));
var MAISON = path.resolve(process.env.ATELIER_HOME || path.join(os.homedir(), "Atelier"));
var T = {
  en: {
    aide: `Atelier: write a document with Claude, on your own computer.

  node start.mjs --title "My report"        create or open a document
  node start.mjs --name my-report           open an existing document
  node start.mjs --list                     list your documents
  node start.mjs --stop my-report           close one document (--stop all: every document)

Options, kept for the next time:
  --lang en|fr            language of the editor, of its corrections and of Claude's answers
  --format document|book  A4 pages in Arial, or 16 x 24 cm book pages in Georgia
  --header "Draft"        a few words at the top of every page ("" removes them)
  --sources FOLDER        folder with your own notes or studies (.md, .txt, .html), which Claude compares your text with; can be repeated
  --no-sources            forget these folders

Options for this time only:
  --no-open               do not open the browser, only print the address
  --use-api-key           let Claude use the ANTHROPIC_API_KEY of this terminal, billed per use, instead of your subscription

Your documents are kept in ${MAISON} (set ATELIER_HOME to change this).`,
    node: "Atelier needs Node.js 20 or later. This is version ",
    titre: "My document",
    donnees: "data",
    aucun: 'No document yet. Create one with: node start.mjs --title "My report"',
    lequel: "You have several documents. Choose one with --name:",
    inconnu: (n) => `No document is called "${n}".`,
    langue: "--lang must be en or fr.",
    format: "--format must be document or book.",
    dossier: (d) => `This folder does not exist: ${d}`,
    cree: "Created",
    ouvert: "Open",
    dejaOuvert: "Already open",
    adresse: "Address",
    entrer: "Open this link in your browser within ten minutes",
    garde: "Your text is saved in",
    arreter: (n) => `To close it: node start.mjs --stop ${n}`,
    arrete: "Closed",
    pasOuvert: "Not open",
    echec: "The editor did not start. Last messages:",
    port: "Another program uses the usual address of this document. New address:",
    on: "open",
    off: "closed",
    claude: "Claude Code was not found on this computer. You can write, but Claude cannot answer until it is installed: https://code.claude.com/docs",
    option: "Unknown option. ",
    book: "book",
    document: "document"
  },
  fr: {
    aide: `Atelier : écrire un document avec Claude, sur ton ordinateur.

  node start.mjs --title "Mon rapport"      créer ou ouvrir un document
  node start.mjs --name mon-rapport         ouvrir un document existant
  node start.mjs --list                     voir tes documents
  node start.mjs --stop mon-rapport         fermer un document (--stop all : tous)

Options, gardées pour la fois suivante :
  --lang fr|en            langue de l'éditeur, de ses corrections et des réponses de Claude
  --format document|book  pages A4 en Arial, ou pages de livre de 16 x 24 cm en Georgia
  --header "Projet"       quelques mots en tête de chaque page ("" les retire)
  --sources DOSSIER       dossier de tes notes ou études (.md, .txt, .html), auxquelles Claude compare ton texte ; peut se répéter
  --no-sources            oublier ces dossiers

Options pour cette fois seulement :
  --no-open               ne pas ouvrir le navigateur, donner seulement l'adresse
  --use-api-key           laisser Claude employer la clé ANTHROPIC_API_KEY de ce terminal, facturée à l'usage, au lieu de ton abonnement

Tes documents sont gardés dans ${MAISON} (ATELIER_HOME change ce dossier).`,
    node: "Atelier demande Node.js 20 ou plus récent. Version présente : ",
    titre: "Mon document",
    donnees: "donnees",
    aucun: 'Aucun document. Crée le premier avec : node start.mjs --title "Mon rapport"',
    lequel: "Tu as plusieurs documents. Choisis avec --name :",
    inconnu: (n) => `Aucun document ne s'appelle « ${n} ».`,
    langue: "--lang vaut fr ou en.",
    format: "--format vaut document ou book.",
    dossier: (d) => `Ce dossier n'existe pas : ${d}`,
    cree: "Créé",
    ouvert: "Ouvert",
    dejaOuvert: "Déjà ouvert",
    adresse: "Adresse",
    entrer: "Ouvre ce lien dans ton navigateur dans les dix minutes",
    garde: "Ton texte est gardé dans",
    arreter: (n) => `Pour le fermer : node start.mjs --stop ${n}`,
    arrete: "Fermé",
    pasOuvert: "Pas ouvert",
    echec: "L'éditeur n'a pas démarré. Derniers messages :",
    port: "Un autre programme emploie l’adresse habituelle de ce document. Nouvelle adresse :",
    on: "ouvert",
    off: "fermé",
    claude: "Claude Code est introuvable sur cet ordinateur. Tu peux écrire, mais Claude ne répondra pas avant son installation : https://code.claude.com/docs",
    option: "Option inconnue. ",
    book: "livre",
    document: "document"
  }
};
var locale = /^fr/i.test(process.env.LC_ALL || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale) ? "fr" : "en";
var t = T[locale];
var finir = (message, code = 1) => {
  (code ? console.error : console.log)(message);
  process.exit(code);
};
if (+process.versions.node.split(".")[0] < 20) finir(t.node + process.versions.node);
var o;
try {
  o = parseArgs({ allowPositionals: false, options: { name: { type: "string" }, title: { type: "string" }, lang: { type: "string" }, format: { type: "string" }, header: { type: "string" }, sources: { type: "string", multiple: true }, "no-sources": { type: "boolean" }, "no-open": { type: "boolean" }, "use-api-key": { type: "boolean" }, list: { type: "boolean" }, stop: { type: "string" }, help: { type: "boolean", short: "h" } } }).values;
} catch (e) {
  finir(t.option + e.message + "\n\n" + t.aide);
}
if (o.lang !== void 0) {
  if (!T[o.lang]) finir(t.langue);
  t = T[o.lang];
}
if (o.format !== void 0 && !["document", "book"].includes(o.format)) finir(t.format);
if (o.help) finir(t.aide, 0);
var nomSur = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
var conf = (n) => path.join(MAISON, n, "configuration.json");
var lire = (n) => {
  try {
    return JSON.parse(fs.readFileSync(conf(n), "utf8"));
  } catch {
    return null;
  }
};
var ecrire = (n, c2) => {
  const f = conf(n), x = f + "." + process.pid + ".tmp";
  fs.writeFileSync(x, JSON.stringify(c2, null, 2) + "\n", { mode: 384 });
  fs.renameSync(x, f);
};
var noms = () => {
  try {
    return fs.readdirSync(MAISON).filter((n) => lire(n)).sort();
  } catch {
    return [];
  }
};
var etat = (c2) => vivant(c2.ecoute.port, c2.cle);
var pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
var libre = (p) => new Promise((ok) => {
  const s = net.createServer();
  s.once("error", () => ok(false));
  s.listen(p, "127.0.0.1", () => s.close(() => ok(true)));
});
var portLibre = async () => {
  const pris = new Set(noms().map((n) => lire(n).ecoute.port));
  for (let p = 8790; p < 9790; p++) if (!pris.has(p) && await libre(p)) return p;
  throw new Error("port");
};
async function arreter(c2) {
  const v2 = await etat(c2);
  if (!v2) return false;
  process.kill(v2.pid, "SIGTERM");
  for (let i = 0; i < 60 && await etat(c2); i++) await pause(100);
  return true;
}
var presenter = async (n) => {
  const c2 = lire(n);
  return `  ${n}  |  ${c2.titre}  |  ${c2.langue}, ${t[c2.format]}  |  ${await etat(c2) ? `${t.on}, http://127.0.0.1:${c2.ecoute.port}/` : t.off}`;
};
if (o.list) {
  const l = noms();
  finir(l.length ? (await Promise.all(l.map(presenter))).join("\n") : t.aucun, 0);
}
if (o.stop !== void 0) {
  const l = o.stop === "all" ? noms() : [nomSur(o.stop)];
  for (const n of l) {
    const c2 = lire(n);
    if (!c2) finir(t.inconnu(n));
    if (o.lang === void 0) t = T[c2.langue] ?? t;
    const fait = await arreter(c2);
    if (fait || o.stop !== "all") console.log(`${fait ? t.arrete : t.pasOuvert} : ${n}`.replace(" :", t === T.en ? ":" : " :"));
  }
  process.exit(0);
}
var nom = nomSur(o.name ?? o.title ?? "");
if (!nom) {
  const l = noms();
  if (l.length > 1) finir(t.lequel + "\n" + (await Promise.all(l.map(presenter))).join("\n"));
  nom = l[0] ?? nomSur(t.titre);
}
var c = lire(nom);
var neuf = !c;
var avant = JSON.stringify(c);
if (neuf) {
  const langue = o.lang ?? locale;
  if (o.lang === void 0) t = T[langue];
  c = { langue, format: "document", titre: o.title ?? (o.name ? o.name : t.titre), mention: "", ecoute: { port: await portLibre() }, cle: crypto2.randomBytes(32).toString("base64url"), donnees: "./" + t.donnees, analyses: { dossiers: [], formats: ["html", "htm", "md", "txt"] }, ia: { commande: "claude", modeles: { direct: "sonnet", rapide: "sonnet", fort: "sonnet" } }, reglages: { modele: "sonnet" } };
  fs.mkdirSync(path.join(MAISON, nom), { recursive: true, mode: 448 });
} else if (o.lang === void 0) t = T[c.langue] ?? t;
if (o.lang) c.langue = o.lang;
if (o.format) c.format = o.format;
if (o.title !== void 0) c.titre = o.title;
if (o.header !== void 0) c.mention = o.header;
if (o["no-sources"]) c.analyses.dossiers = [];
if (o.sources) {
  const l = o.sources.map((d) => path.resolve(d.replace(/^~(?=[/\\]|$)/, os.homedir())));
  for (const d of l) if (!fs.existsSync(d)) finir(t.dossier(d));
  c.analyses.dossiers = [.../* @__PURE__ */ new Set([...c.analyses.dossiers, ...l])];
}
var app = path.join(ICI, "app", `${c.langue}-${c.format}`);
var version = fs.readFileSync(path.join(app, "VERSION"), "utf8").trim();
var v = neuf ? null : await etat(c);
if (v && (v.version !== version || JSON.stringify(c) !== avant)) {
  await arreter(c);
  v = null;
}
var deja = !!v;
if (!v) {
  if (!await libre(c.ecoute.port)) {
    c.ecoute.port = await portLibre();
    console.log(`${t.port} http://127.0.0.1:${c.ecoute.port}/`);
  }
  if (JSON.stringify(c) !== avant) ecrire(nom, c);
  const env = { ...process.env };
  if (!o["use-api-key"]) delete env.ANTHROPIC_API_KEY;
  if (process.env.CLAUDECODE) delete env.CLAUDE_CODE_OAUTH_TOKEN;
  const f = path.join(MAISON, nom, "atelier.log"), d = fs.openSync(f, "w", 384);
  const p = spawn(process.execPath, [path.join(app, "serveur.mjs"), "--local", "--configuration", conf(nom)], { cwd: path.join(MAISON, nom), detached: true, windowsHide: true, stdio: ["ignore", d, d], env });
  let mort = false;
  p.on("exit", () => {
    mort = true;
  });
  p.unref();
  for (let i = 0; i < 100 && !v && !mort; i++) {
    await pause(100);
    v = await etat(c);
  }
  if (!v) finir(t.echec + "\n" + fs.readFileSync(f, "utf8").split("\n").slice(-12).join("\n"));
}
var commande = [c.ia.commande].flat()[0];
var existe = path.isAbsolute(commande) ? fs.existsSync(commande) : (process.env.PATH ?? "").split(path.delimiter).some((d) => ["", ".exe"].some((x) => fs.existsSync(path.join(d, commande + x))));
var lien = entree(c.ecoute.port, c.cle);
var dp = t === T.en ? ": " : " : ";
console.log([`${deja ? t.dejaOuvert : neuf ? t.cree : t.ouvert}${dp}${c.titre} (${c.langue}, ${t[c.format]})`, `${t.adresse}${dp}http://127.0.0.1:${c.ecoute.port}/`, `${t.garde}${dp}${path.join(MAISON, nom)}`, t.arreter(nom), ...existe ? [] : [t.claude]].join("\n"));
if (o["no-open"]) console.log(`${t.entrer}${dp}${lien}`);
else {
  const [x, ...a] = process.platform === "darwin" ? ["open", lien] : process.platform === "win32" ? ["rundll32", "url.dll,FileProtocolHandler", lien] : ["xdg-open", lien];
  const p = spawn(x, a, { detached: true, stdio: "ignore" });
  p.on("error", () => console.log(`${t.entrer}${dp}${lien}`));
  p.unref();
  await pause(300);
}
process.exit(0);
