# Security

## What Astro Wrap-Up touches

| | |
|---|---|
| Reads | your local AI history (`~/.claude`, `~/.codex`) and the export zips you choose, read only |
| Writes | one HTML file (the wrap-up page) in the folder where you run it, or your temp folder if that one is read-only |
| Network | none: no server, no analytics, no upload, no tracking. The only links are the ones you click in the page |
| Runs | your browser, to open the page (skip it with `--no-open`) |
| Dependencies | zero npm dependencies: Node's standard library only |

Prompt text is not kept. The page quotes two short prompts, with emails, links, keys, file paths and phone numbers masked first. Check them before you share your card: a password or a name typed in plain text is not masked.

The web version ([andreas97401.github.io/astro-wrapup](https://andreas97401.github.io/astro-wrapup/)) reads your zip inside your browser. It is a static page: your zip and your stats are never sent anywhere. The site only counts visits with [GoatCounter](https://www.goatcounter.com): one anonymous request per visit (page and the site you came from), no cookie, skipped with Do Not Track. The page the command writes on your computer has no counter.

## Supported versions

Only the latest version on `main` is supported. `npx -y github:Andreas97401/astro-wrapup` always runs it.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private reporting instead: the **Security** tab of this repository, then **Report a vulnerability**. You will get an answer within 7 days.
