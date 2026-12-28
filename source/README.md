# Sources of Atelier

The code and its comments are in French. The English version is built from it: every French text is replaced through a dictionary, and the build stops if one is missing.

| Folder | Content |
|---|---|
| `client/` | The page: ProseMirror editor, ribbon, comments, cross-references |
| `serveur/` | The local program: text, versions, calls to Claude, proofreading rules, export |
| `commun/` | What both share: schema, editing, numbering |
| `consignes/` | What Claude receives in French, one file per task |
| `document/` | Turns the book format into the A4 format |
| `partager/` | Languages (`langues/`), start command, build |
| `essais/` | Tests, with a stand-in for Claude |

```bash
npm ci
```

```bash
npm test
```

`npm test` builds the four versions into `sortie/` and tests them. `node partager/assembler.mjs ../plugins/atelier/skills/atelier` builds them into the plugin. Add `--modeles` to rebuild the Word templates (needs pandoc and Python 3).

To add a language: copy `partager/langues/en.json` and `partager/langues/en/`, translate them, and add the language to `partager/assembler.mjs` and `partager/lancer.mjs`.
