# Atelier

**Write with Claude in the same text, on your own computer.**

[Version française](README.fr.md)

Atelier is a word processor that opens in your browser, with Claude inside. You write. You select a sentence and comment "too long". Claude shortens it in the text, and one click puts the old sentence back. While you write, it corrects typing mistakes, points out what is unclear and warns you when a figure contradicts your own notes.

It is made for long texts that matter: a report, a position paper, a thesis, a book. It exists in English and in French.

![Atelier in English: the text in the middle, the conversation with Claude on the right](images/atelier-en.png)

*Example screen: a comment, the change made in the text, and the button that puts the old text back.*

## What makes it different

**Claude writes in your text, not beside it.** There is no copying from a chat window and pasting back. You and Claude work on the same live document. If you change a sentence while Claude is answering, your version is kept and Claude starts again from it.

**A comment is an instruction.** Write "clearer", "delete this section" or "move this after the introduction" on a passage, and it is done. Would you rather decide first? Press "Review changes before they apply": the change then waits, marked, until you accept or reject it.

**You choose how present Claude is.** Four levels:

| Level | What Claude does while you write |
|---|---|
| Discreet | Corrects obvious mistakes and reports factual errors. Nothing else. |
| Attentive | Also points out what would stop a reader. |
| Present | Also offers improvements, where you are working. |
| Active | Live suggestions, a few seconds after your last keystroke. |

You also choose the types of suggestions: clarity, style, argument, evidence, consistency, ideas. You take each one or dismiss it, and Claude takes your refusals into account.

**No alert without evidence.** When Claude says that a sentence is wrong, it must quote its source. The program then looks for that quotation in the source, word for word. If it is not there, you never see the alert. An online page that could not be read is clearly marked "check it yourself". If you disagree, click "Overruled", and the remark does not come back.

**Your own notes are the reference.** Give Atelier a folder of notes or studies. Claude compares each paragraph with them and tells you when the text says something else, or says more than your sources do.

**Live corrections stay modest.** Claude spots the mistake, but a set of fixed rules decides whether it may be corrected without asking. It never touches a figure or a quotation, never adds or removes a negation, and leaves British and American spellings as you wrote them. Each correction can be undone.

**It is a real word processor.** Page view, table of contents, numbered figures and tables, cross-references that update themselves, footnotes, versions you can go back to, tracked changes, Word export, PDF through printing.

## Install

You need:

- [Claude Code](https://code.claude.com/docs), signed in with your own account. Atelier uses it for everything Claude does.
- [Node.js](https://nodejs.org) 20 or later.
- [pandoc](https://pandoc.org/installing.html), only for Word export.

### In Claude Code

Type these two lines, one after the other:

```
/plugin marketplace add fpanier/atelier
```

```
/plugin install atelier@atelier
```

Start a new session, then ask: "Open a new Atelier document called My report". Claude starts the editor and your browser opens.

### Without the plugin

```bash
git clone https://github.com/fpanier/atelier.git
```

```bash
node atelier/plugins/atelier/skills/atelier/start.mjs --lang en --title "My report"
```

Nothing to compile, no other package to install.

## Everyday commands

Ask Claude in your own words, or use the command:

| To | Add to `node …/start.mjs` |
|---|---|
| Create a document | `--title "My report"` |
| Open it again | `--name my-report` |
| Choose the pages | `--format document` (A4) or `--format book` (16 × 24 cm) |
| Choose the language | `--lang en` or `--lang fr` |
| Give your notes to Claude | `--sources ~/Documents/my-notes` |
| See all your documents | `--list` |
| Close one, or all of them | `--stop my-report`, `--stop all` |

## Where your text goes

- Your documents are ordinary folders in `Atelier`, in your home folder. Removing the plugin does not delete them.
- The editor only answers on your own computer (address 127.0.0.1), and only to a browser that was opened with the start command.
- To answer you, Claude receives the passage concerned, the chapter around it, the outline and the closest excerpts from your notes. They are sent through Claude Code, with your account and under its terms. Checking a fact can also trigger a web search.
- Atelier has no server, no account and no usage tracking of its own.

## What it uses from your Claude plan

Atelier makes its own calls to Claude, so it counts towards the limits of your plan. Live correction and the error checker are on when you create a document. You can turn off either one in the Claude tab, lower the level or choose a lighter model. Everything uses Sonnet unless you choose another model for the answers. If your terminal has an `ANTHROPIC_API_KEY`, Atelier ignores it unless you add `--use-api-key`, so that you are not billed by surprise.

## Limits

- One person at a time per document. This is not an online collaboration tool.
- It does not open Word files directly: paste your text into the page. Headings, lists, tables and notes are kept; add the images yourself.
- It uses the account signed in to Claude Code, or an API key. Access through Amazon Bedrock or Google Vertex AI is not supported.
- It has been tested on macOS. Linux and Windows have not been tested yet.
- Claude can be wrong. The checks reduce the risk; they do not replace your own reading.

## For developers

The sources are in [`source/`](source/README.md). The program in the plugin is built from them.

## Licence

[MIT](LICENSE). Third-party components are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Atelier is an independent project. It is not made or endorsed by Anthropic; Claude is a trademark of Anthropic.
