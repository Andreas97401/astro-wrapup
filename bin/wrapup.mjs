#!/usr/bin/env node
// Astro Wrap-Up: your year with Claude Code and GPT (Codex, ChatGPT), as a story.
// Everything runs on your machine. Nothing is uploaded.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import readline from "node:readline/promises";
import { Acc } from "../src/acc.mjs";
import { collectClaude } from "../src/claude.mjs";
import { collectCodex } from "../src/codex.mjs";
import { collectChatGPT } from "../src/chatgpt.mjs";
import { render, anonymize } from "../src/render.mjs";
import { demoStats } from "../src/demo.mjs";

const HELP = `
  Astro Wrap-Up · your year with Claude and GPT, wrapped

  Usage
    npx -y github:Andreas97401/astro-wrapup [options]

  Options
    --source <claude|gpt|both>   View to open first (default: both when available)
    --lang <fr|en>               Language (default: your system language)
    --year <YYYY>                Year to wrap (default: this year)
    --all                        Use your whole history instead of one year
    --chatgpt <path>             Add a ChatGPT export (zip, folder or conversations.json)
    --out <file>                 Where to write the page (default: ./astro-wrapup-<year>.html)
    --tmp                        Write the page to the system temp folder instead
    --anonymize                  Replace project names and drop top words (for sharing the file)
    --json                       Print the stats as JSON instead of writing a page
    --demo                       Use fake data, to preview the page
    --no-open                    Do not open the browser
    --no-ask                     Do not offer to add a ChatGPT export
    -h, --help                   Show this help

  Reads ~/.claude/projects (Claude Code) and ~/.codex/sessions (Codex) locally.
`;

function parse(argv) {
  const o = { open: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "-h" || a === "--help") o.help = true;
    else if (a === "--source") o.source = next();
    else if (a === "--lang") o.lang = next();
    else if (a === "--year") o.year = Number(next());
    else if (a === "--all") o.all = true;
    else if (a === "--chatgpt") o.chatgpt = next();
    else if (a === "--out") o.out = next();
    else if (a === "--tmp") o.tmp = true;
    else if (a === "--anonymize") o.anonymize = true;
    else if (a === "--json") o.json = true;
    else if (a === "--demo") o.demo = true;
    else if (a === "--no-open") o.open = false;
    else if (a === "--no-ask") o.ask = false;
    else throw new Error(`Unknown option: ${a}`);
  }
  return o;
}

const MASCOT = ["     ▲", "   ▟███▙", "  ██ ▌▐ █▙▖", "   ▜████▛"];

function bar(label) {
  if (!process.stderr.isTTY) return () => {};
  return (done, total) => {
    const w = 24, f = Math.round((done / total) * w);
    process.stderr.write(`\r  ${label} ${"█".repeat(f)}${"░".repeat(w - f)} ${done}/${total}`);
    if (done === total) process.stderr.write("\n");
  };
}

// Dragging a file into a terminal pastes its path, so this is the easiest way to add ChatGPT.
async function askChatGPT(fr) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.on("SIGINT", () => process.exit(130));
  try {
    for (;;) {
      const raw = await rl.question(fr
        ? "\n  Tu utilises aussi ChatGPT ? Glisse ton export (.zip) ici puis Entrée. Juste Entrée pour passer.\n  > "
        : "\n  Also use ChatGPT? Drag your export (.zip) here, then Enter. Just Enter to skip.\n  > ");
      const p = raw.trim().replace(/^['"]|['"]$/g, "").replace(/\\ /g, " ").replace(/^~(?=\/)/, os.homedir());
      if (!p) return null;
      if (fs.existsSync(p)) return p;
      console.log(fr ? "  Fichier introuvable, réessaie." : "  File not found, try again.");
    }
  } catch {
    return null; // input closed (Ctrl+D): go on without ChatGPT
  } finally {
    rl.close();
  }
}

async function main() {
  const o = parse(process.argv.slice(2));
  if (o.help) return console.log(HELP);
  const sysLang = (process.env.LC_ALL || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale || "en").slice(0, 2);
  const lang = (o.lang || sysLang) === "fr" ? "fr" : "en";
  const year = o.year || new Date().getFullYear();
  const range = o.all ? {} : { from: new Date(year, 0, 1).getTime(), to: new Date(year + 1, 0, 1).getTime() - 1 };
  const fr = lang === "fr";

  let claude, gpt;
  if (o.demo) {
    claude = demoStats(year, "claude");
    gpt = demoStats(year, "gpt");
  } else {
    const a = new Acc(range);
    const nC = await collectClaude(a, { onProgress: bar("Claude Code") });
    claude = a.finish("Claude");
    const b = new Acc(range);
    const nX = await collectCodex(b, { onProgress: bar("Codex      ") });
    if (!o.chatgpt && o.ask !== false && process.stdin.isTTY && process.stdout.isTTY) o.chatgpt = await askChatGPT(fr);
    if (o.chatgpt) collectChatGPT(b, path.resolve(o.chatgpt));
    gpt = b.finish("GPT");
    if (!nC && !nX && !o.chatgpt) {
      console.error(fr ? "\n  Aucun log trouvé (~/.claude/projects, ~/.codex/sessions). Essaie --demo ou --chatgpt <export.zip>." : "\n  No logs found (~/.claude/projects, ~/.codex/sessions). Try --demo or --chatgpt <export.zip>.");
      process.exit(1);
    }
  }
  if (o.anonymize) {
    claude = anonymize(claude);
    gpt = anonymize(gpt);
  }
  if (!claude && !gpt) {
    console.error(fr ? `\n  Rien trouvé pour ${year}. Essaie --all.` : `\n  Nothing found for ${year}. Try --all.`);
    process.exit(1);
  }
  if (o.json) return console.log(JSON.stringify({ year, claude, gpt }, null, 2));

  const source = ["claude", "gpt", "both"].includes(o.source) ? o.source : claude && gpt ? "both" : claude ? "claude" : "gpt";
  const html = render({ year: o.all ? (fr ? "tout" : "all time") : year, lang, source, sources: { claude, gpt }, generated: Date.now(), hideNames: !!o.anonymize });
  const file = `astro-wrapup-${o.all ? "all" : year}.html`;
  const out = path.resolve(o.out || (o.tmp ? path.join(os.tmpdir(), file) : file));
  fs.writeFileSync(out, html);

  const n = (x) => new Intl.NumberFormat(fr ? "fr-FR" : "en-US").format(x);
  const line = (s, name) => s && `  ${name.padEnd(7)} ${n(s.counts.prompts)} prompts · ${n(Math.round(s.activeMinutes / 60))} h · ${n(s.sessions)} sessions`;
  console.log("\n" + MASCOT.map((l) => "  " + l).join("\n"));
  console.log(`\n  ${fr ? "Ton wrap-up est prêt" : "Your wrap-up is ready"} ✦\n`);
  [line(claude, "Claude"), line(gpt, "GPT")].filter(Boolean).forEach((l) => console.log(l));
  console.log(`\n  ${out}\n  ${fr ? "Rien n'a quitté ton ordinateur." : "Nothing left your computer."}\n`);

  if (o.open) {
    const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
    const args = process.platform === "win32" ? ["/c", "start", "", out] : [out];
    try {
      spawn(cmd, args, { stdio: "ignore", detached: true }).unref();
    } catch {}
  }
}

main().catch((e) => {
  console.error("\n  " + (e?.message || e));
  process.exit(1);
});
