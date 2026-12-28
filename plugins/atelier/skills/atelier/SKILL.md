---
name: atelier
description: Open Atelier, a local editor where the person and Claude write in the same live text (reports, notes, articles, books, theses), with comments that change the text, live proofreading, sourced fact alerts and Word export. Use it when someone wants to write or edit a long text with Claude in a real editor, open, list or close an Atelier document, connect their own notes, or fix a problem with it. Ouvre Atelier, un éditeur local où la personne et Claude écrivent dans le même texte. À utiliser quand quelqu'un veut écrire ou retravailler un long texte avec Claude dans un vrai éditeur, ouvrir, lister ou fermer un document Atelier, y relier ses notes, ou régler un problème.
---

# Atelier

Atelier is a separate program that runs on the person's computer and opens in their browser. It calls Claude by itself, through the `claude` command and the person's own account. Your job is to start it, not to write in its place.

Answer in the person's language. Réponds dans la langue de la personne.

## Start

Run the command with Node.js 20 or later:

```bash
node "${CLAUDE_SKILL_DIR}/start.mjs" --title "My report" --lang en --format document
```

- `--lang en` or `--lang fr`: language of the page, of the proofreading and of Claude's answers. Choose the language of the text the person wants to write. Ask only if you cannot tell.
- `--format document` (A4 pages, Arial, for a report or a note) or `--format book` (16 x 24 cm pages, Georgia).
- `--header "Draft"`: a few words at the top of every page.
- `--sources "/full/path"`: a folder with the person's own notes or studies (`.md`, `.txt`, `.html`), which Claude compares the text with. Can be repeated. Add only folders the person named.
- `--name my-report`: open an existing document. The options are remembered.
- `--list`: all documents. `--stop my-report` closes one, `--stop all` closes them all.
- `--help`: every option.

The command opens the browser and ends at once; the editor keeps running. Then tell the person, in two or three sentences: the page is open, their text is saved in the folder shown, and the first thing to try is to select a sentence and leave a comment.

If the command cannot write to the home folder or open a port because this session is sandboxed, give the person the full command, with the real path, to run in their own terminal.

In a cloud session, Atelier cannot be shown: the page is on the machine that runs the command. Say so and offer the commands to run at home.

## Rules

1. Never edit `etat.json` or the `journal/` folder of a document by hand. The text is changed in the page, by the person or by the Claude that answers there.
2. Never show the content of `configuration.json`: it holds the key that opens the document. To change an option, run the command again with that option.
3. Never ask for a password or a token. If the page says that Claude is not signed in, the person opens a terminal, types `claude`, signs in, comes back to the page and clicks “Try again now”.
4. Never delete a folder in `~/Atelier` unless the person asks for it by name. It is their text.

## Problems

| What the person sees | What to do |
|---|---|
| “Claude Code is not signed in” / « Claude Code n'est pas connecté » | Rule 3. Their requests are kept and will be sent. |
| “Claude Code is not installed” / « n'est pas installé » | Install Claude Code, then close and reopen the document. |
| “Claude paused” / « Claude en pause » | The usage limit of their plan is reached. The editor tries again by itself. |
| “The editor is closed” / « L'éditeur est fermé » | Run the start command again with `--name`. What they typed is still in the page. |
| Word export refused | Install [pandoc](https://pandoc.org/installing.html). |
| Uses too much of their plan | Claude tab: lower the monitoring level, turn off the error checker or the automatic correction, choose a lighter model. |
| It does not start | Read `atelier.log` in the folder of the document. |

## What to say when asked what it does

- Claude works inside the text, next to the person: a comment on a passage is applied at once, and one click puts the old text back. A button asks to review the change first.
- The person chooses how closely Claude follows: four levels, from discreet to active.
- A fact alert is shown only with a quotation that the program found word for word in the source.
- The document stays on their computer. What Claude needs to answer is sent to Claude through their own account.
