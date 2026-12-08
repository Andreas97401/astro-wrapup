# Astro Wrap-Up

**Your year with Claude Code and GPT, wrapped like a story.** One command, a page in your browser, and Astro the mascot walking you through it.

![Astro Wrap-Up preview (demo data)](docs/preview.png)

**Which one is you?**

**1. Claude Code or Codex** (they can run commands on your computer). Paste this prompt:

```
Run `npx -y github:Andreas97401/astro-wrapup` in my terminal and open the page it creates.
```

**2. Claude or ChatGPT in the browser or the app** (no terminal). A prompt can't work here: the chat can't read your history and would invent the numbers. Two steps instead:

1. Ask for your export. In Claude (website or desktop app): Settings, Privacy, Export data. In ChatGPT: Settings, Data controls, Export data. The zip arrives by email.
2. Drop the zip on [andreas97401.github.io/astro-wrapup](https://andreas97401.github.io/astro-wrapup/). It is read inside your browser, nothing is uploaded.

**Using several?** Run the command and drag your zips into the Terminal when it asks, or drop all the zips on the page at once.

Already living in Claude Code? There is also a plugin: `/plugin install astro-wrapup --marketplace Andreas97401/astro-wrapup`, then `/astro-wrapup:wrapup`.

Want to see it first? [An example](https://andreas97401.github.io/astro-wrapup/demo.html), or `npx -y github:Andreas97401/astro-wrapup --demo`.

## What you get

| Slide | What it shows |
|---|---|
| Claude vs GPT | Pick Claude, GPT, or both side by side, in English or French |
| Conversations | Prompts, sessions, active days |
| The prompt that opened the portal | The first prompt of your biggest session (emails, keys, paths and links masked) |
| A few words, an essay back | Your shortest ask with the longest answer |
| Time together | Active hours, your longest session |
| Tokens | Tokens processed, and how many novels that would be |
| The receipt | What your year would cost at public API prices, and how many times your subscription paid for itself (estimates, not your bill) |
| Your clock | When you prompt: night owl, early bird or office hours |
| Your calendar | Longest daily streak, busiest day, record month |
| Season 2 | The project you dropped and came back to |
| Projects, tools, models | Where your prompts went, which tools ran, sub-agents launched |
| Your words | Words you repeat, how many times you typed "continue", your favourite slash command |
| Your style | Favourite format, phrase of the year, how often you ask for tests and reviews |
| Final boss | Your longest run of "no, start over" |
| Manners | Thank yous, sorrys, ALL CAPS moments, "you're absolutely right" count |
| Your AI personality | The Conductor, the Director, the Night Shift, the Machine... |
| Share card | Save a 1080x1920 image, copy it, or export a 20-second MP4 story for LinkedIn, Instagram or TikTok |
| Credits | Who made it, and the link to make your own |

Astro reacts to every slide: blinks, follows your cursor, gets dizzy on big numbers, sweats over the receipt. Tap him.

## Privacy

Everything runs on your machine, in the terminal or in your browser tab. Nothing is uploaded, there is no server. The public website counts visits (one anonymous request per visit, no cookie, never your zip or your stats); the command and the page it writes on your computer send nothing. The page holds counts, your top words and two short prompt excerpts, with emails, keys, file paths, links and long numbers masked. `--anonymize` removes project names and quotes from the file before you share it.

Claude Code only keeps 30 days of history by default. When that is all there is, the story says "your last month" instead of pretending it is your year.

## Sources

| Source | Read from |
|---|---|
| Claude Code | `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR`) |
| Claude Code, older months | `~/.claude/history.jsonl`: every prompt you typed, kept after the transcripts are cleaned up (prompts, days and hours, no tokens) |
| Claude desktop app | its own Claude Code sessions (Cowork), kept out of reach of the 30-day cleanup |
| Codex | `~/.codex/sessions` (or `$CODEX_HOME`) |
| Codex, older months | the Codex app's databases (`~/.codex/state_N.sqlite`, `thread_history_N.sqlite`), read-only: threads whose rollout file is gone (Node 22.5+; tokens as one total per thread, so the cost is an estimate) |
| claude.ai | your data export: Settings, Privacy, Export data, then `--export path/to/export.zip` |
| ChatGPT | your data export: Settings, Data controls, Export data, then `--export path/to/export.zip` |

Claude Code deletes old transcripts after 30 days by default. To keep a full year next time, set `"cleanupPeriodDays": 400` in `~/.claude/settings.json`.

## Options

```
--source <claude|gpt|both>   View to open first
--lang <fr|en>               Language (default: your system language)
--year <YYYY>                Year to wrap (default: this year; in January, the one that just ended)
--all                        Your whole history
--export <path>              Add a claude.ai or ChatGPT export (zip, folder or conversations.json), repeat for both
--out <file>                 Where to write the page
--tmp                        Write the page to the system temp folder
--anonymize                  Rename projects, drop top words
--json                       Print the stats as JSON
--demo                       Fake data, to preview
--no-open                    Do not open the browser
```

Node 18 or newer, zero dependencies. `npm test` runs the suite, `npm run build:docs` rebuilds the web version in `docs/`, `npm run qa` opens every slide in headless Chrome (9 screen sizes, both languages, edge-case data, the share buttons and a real video recording) and fails on any overflow, overlap, unreadable text or dead button.

## Français

**Tu utilises quoi ?**

**1. Claude Code ou Codex** (ils peuvent lancer des commandes sur ton ordinateur). Colle ce prompt :

```
Lance `npx -y github:Andreas97401/astro-wrapup --lang fr` dans mon terminal et ouvre la page qu'il crée.
```

**2. Claude ou ChatGPT dans le navigateur ou l'appli** (pas de terminal). Un prompt ne peut pas marcher ici : le chat ne lit pas ton historique et inventerait les chiffres. Deux étapes à la place :

1. Demande ton export. Claude (site ou appli ordinateur) : Paramètres, Confidentialité, Exporter les données. ChatGPT : Paramètres, Contrôle des données, Exporter les données. Le zip arrive par mail.
2. Dépose le zip sur [andreas97401.github.io/astro-wrapup](https://andreas97401.github.io/astro-wrapup/?lang=fr). Il est lu dans ton navigateur, rien n'est envoyé.

**Ton année avec Claude Code et GPT, racontée comme une story.** Commence sur [andreas97401.github.io/astro-wrapup](https://andreas97401.github.io/astro-wrapup/) : la page te demande quelle IA tu utilises et te montre la seule étape à faire. Claude Code ou Codex : `npx -y github:Andreas97401/astro-wrapup --lang fr` dans le Terminal. Claude (le site) ou ChatGPT : demande ton export, puis dépose le zip sur la page. Tout reste sur ton ordinateur : rien n'est envoyé nulle part. Le coût affiché est une estimation au tarif public de l'API, pas ta facture.

---

Not affiliated with Anthropic or OpenAI. Made by [Andreas Adain](https://github.com/Andreas97401). MIT licence.
