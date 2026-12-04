# Astro Wrap-Up

**Your year with Claude Code and GPT, wrapped like a story.** One command, a page in your browser, and Astro the mascot walking you through it.

![Astro Wrap-Up preview (demo data)](docs/preview.png)

```bash
npx github:Andreas97401/astro-wrapup
```

Want to see it first, without your own logs? `npx github:Andreas97401/astro-wrapup --demo`

## What you get

| Slide | What it shows |
|---|---|
| Claude vs GPT | Pick Claude, GPT, or both side by side, in English or French |
| Conversations | Prompts, sessions, active days |
| Time together | Active hours, your longest session |
| Tokens | Tokens processed, and how many novels that would be |
| The receipt | What your year would cost at public API prices (an estimate, not your bill) |
| Your clock | When you prompt: night owl, early bird or office hours |
| Your calendar | Longest daily streak, busiest day, month by month |
| Projects, tools, models | Where your prompts went, which tools ran, sub-agents launched |
| Your words | Words you repeat, how many times you typed "continue", your favourite slash command |
| Manners | Thank yous, sorrys, ALL CAPS moments, "you're absolutely right" count |
| Your AI personality | The Conductor, the Director, the Night Shift, the Machine... |
| Share card | Save a 1080x1920 image or copy it to your clipboard |

Astro reacts to every slide: blinks, follows your cursor, gets dizzy on big numbers, sweats over the receipt. Tap him.

## Privacy

Everything runs on your machine. Nothing is uploaded, there is no server, no analytics. The page is a single HTML file with your numbers inside. Prompt text is never stored in it, only counts and your top words (`--anonymize` removes those and renames your projects before you share the file).

## Sources

| Source | Read from |
|---|---|
| Claude Code | `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR`) |
| Codex | `~/.codex/sessions` (or `$CODEX_HOME`) |
| ChatGPT | your data export: Settings, Data controls, Export, then `--chatgpt path/to/export.zip` |

Claude Code deletes old transcripts after 30 days by default. To keep a full year next time, set `"cleanupPeriodDays": 400` in `~/.claude/settings.json`.

## Options

```
--source <claude|gpt|both>   View to open first
--lang <fr|en>               Language (default: your system language)
--year <YYYY>                Year to wrap (default: this year)
--all                        Your whole history
--chatgpt <path>             Add a ChatGPT export (zip, folder or conversations.json)
--out <file>                 Where to write the page
--anonymize                  Rename projects, drop top words
--json                       Print the stats as JSON
--demo                       Fake data, to preview
--no-open                    Do not open the browser
```

Node 18 or newer, zero dependencies. `npm test` runs the suite.

## Français

**Ton année avec Claude Code et GPT, racontée comme une story.** `npx github:Andreas97401/astro-wrapup --lang fr`, et la page s'ouvre dans ton navigateur. Tout reste sur ton ordinateur : rien n'est envoyé nulle part. Le coût affiché est une estimation au tarif public de l'API, pas ta facture.

---

Not affiliated with Anthropic or OpenAI. Made by [Andreas Adain](https://github.com/Andreas97401). MIT licence.
