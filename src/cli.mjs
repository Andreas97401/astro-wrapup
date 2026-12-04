// Astro Wrap-Up: your year with Claude Code and GPT (Codex, ChatGPT), as a story.
// Everything runs on your machine. Nothing is uploaded.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import readline from "node:readline/promises";
import { Acc } from "./acc.mjs";
import { collectClaude } from "./claude.mjs";
import { collectCodex } from "./codex.mjs";
import { collectExport } from "./chatgpt.mjs";
import { render, anonymize } from "./render.mjs";
import { demoStats } from "./demo.mjs";

const HELP = `
  Astro Wrap-Up · your year with Claude and GPT, wrapped

  Usage
    npx -y github:Andreas97401/astro-wrapup [options]

  Options
    --source <claude|gpt|both>   View to open first (default: both when available)
    --lang <fr|en>               Language (default: your system language)
    --year <YYYY>                Year to wrap (default: this year; in January, the year that just ended)
    --all                        Use your whole history instead of one year
    --export <path>              Add a claude.ai or ChatGPT export (zip, folder or conversations.json).
                                 Repeat it to add both. --chatgpt still works.
    --out <file>                 Where to write the page (default: ./astro-wrapup-<year>.html)
    --tmp                        Write the page to the system temp folder instead
    --anonymize                  Replace project names and drop top words (for sharing the file)
    --json                       Print the stats as JSON instead of writing a page
    --demo                       Use fake data, to preview the page
    --no-open                    Do not open the browser
    --no-ask                     Do not offer to add a claude.ai or ChatGPT export
    -h, --help                   Show this help

  Reads ~/.claude/projects (Claude Code) and ~/.codex/sessions (Codex) locally,
  plus any claude.ai or ChatGPT export you add.
`;

function parse(argv) {
  const o = { open: true, exports: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "-h" || a === "--help") o.help = true;
    else if (a === "--source") o.source = next();
    else if (a === "--lang") o.lang = next();
    else if (a === "--year") o.year = Number(next());
    else if (a === "--all") o.all = true;
    else if (a === "--export" || a === "--chatgpt") o.exports.push(next());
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

// Dragging a file into a terminal pastes its path, so this is the easiest way to add an export.
async function askExports(fr) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.on("SIGINT", () => process.exit(130));
  const out = [];
  try {
    for (;;) {
      const raw = await rl.question(out.length
        ? (fr ? "  Un autre export ? Glisse-le ici, ou Entrée pour finir.\n  > " : "  Another export? Drag it here, or Enter to finish.\n  > ")
        : (fr ? "\n  Tu utilises aussi claude.ai ou ChatGPT ? Glisse ton export (.zip) ici puis Entrée. Juste Entrée pour passer.\n  > "
              : "\n  Also use claude.ai or ChatGPT? Drag your export (.zip) here, then Enter. Just Enter to skip.\n  > "));
      // A dragged path comes quoted (Windows, some terminals) or with backslash escapes (macOS: "data\ export\ \(1\).zip").
      let p = raw.trim().replace(/^['"]|['"]$/g, "");
      if (process.platform !== "win32" && !fs.existsSync(p)) p = p.replace(/\\(.)/g, "$1");
      p = p.replace(/^~(?=[\\/])/, os.homedir());
      if (!p) return out;
      if (fs.existsSync(p)) out.push(p);
      else console.log(fr ? "  Fichier introuvable, réessaie." : "  File not found, try again.");
    }
  } catch {
    return out; // input closed (Ctrl+D): go on with what we have
  } finally {
    rl.close();
  }
}

async function main() {
  const o = parse(process.argv.slice(2));
  if (o.help) return console.log(HELP);
  const sysLang = (process.env.LC_ALL || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale || "en").slice(0, 2);
  const lang = (o.lang || sysLang) === "fr" ? "fr" : "en";
  // In January the year that just ended is the one people share, not the three days of the new one.
  const now = new Date(), year = o.year || (now.getMonth() === 0 && !o.all ? now.getFullYear() - 1 : now.getFullYear());
  const range = o.all ? {} : { from: new Date(year, 0, 1).getTime(), to: new Date(year + 1, 0, 1).getTime() - 1 };
  const fr = lang === "fr";

  let claude, gpt;
  if (o.demo) {
    claude = demoStats(year, "claude");
    gpt = demoStats(year, "gpt");
  } else {
    const a = new Acc(range), b = new Acc(range);
    const nC = await collectClaude(a, { onProgress: bar("Claude Code") });
    const nX = await collectCodex(b, { onProgress: bar("Codex      ") });
    if (!o.exports.length && o.ask !== false && process.stdin.isTTY && process.stdout.isTTY) o.exports = await askExports(fr);
    const skipped = [...(nC.skipped || []), ...(nX.skipped || [])];
    if (skipped.length) console.log(fr ? `  ${skipped.length} fichier(s) illisible(s) ignoré(s) (droits ?), le reste est lu.` : `  ${skipped.length} unreadable file(s) skipped (permissions?), the rest is read.`);
    let added = 0;
    for (const p of o.exports) {
      // One export that fails must not cost the whole run: say why, keep the rest.
      try {
        const side = await collectExport(path.resolve(p), { claude: a, gpt: b });
        console.log(`  ${side === "claude" ? "claude.ai" : "ChatGPT"} ✓ ${path.basename(p)}`);
        added++;
      } catch (e) {
        console.log(`  ✗ ${path.basename(p)} : ${e?.code === "ENOENT" ? (fr ? "introuvable" : "not found") : e?.message || e}`);
      }
    }
    claude = a.finish("Claude");
    gpt = b.finish("GPT");
    if (!nC && !nX && !added) {
      console.error(fr ? "\n  Aucun log trouvé (~/.claude/projects, ~/.codex/sessions). Essaie --demo ou --export <export.zip>." : "\n  No logs found (~/.claude/projects, ~/.codex/sessions). Try --demo or --export <export.zip>.");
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
  let out = path.resolve(o.out || (o.tmp ? path.join(os.tmpdir(), file) : file));
  try {
    fs.writeFileSync(out, html);
  } catch (e) {
    // A terminal opened in / or a read-only folder: write to the temp folder instead of losing the run.
    if (o.out || !["EACCES", "EPERM", "EROFS"].includes(e?.code)) throw e;
    out = path.join(os.tmpdir(), file);
    fs.writeFileSync(out, html);
  }

  const n = (x) => new Intl.NumberFormat(fr ? "fr-FR" : "en-US").format(x);
  const line = (s, name) => s && `  ${name.padEnd(7)} ${n(s.counts.prompts)} prompts · ${n(Math.round(s.activeMinutes / 60))} h · ${n(s.sessions)} sessions`;
  console.log("\n" + MASCOT.map((l) => "  " + l).join("\n"));
  console.log(`\n  ${fr ? "Ton wrap-up est prêt" : "Your wrap-up is ready"} ✦\n`);
  [line(claude, "Claude"), line(gpt, "GPT")].filter(Boolean).forEach((l) => console.log(l));
  console.log(`\n  ${out}\n  ${fr ? "Rien n'a quitté ton ordinateur." : "Nothing left your computer."}\n`);

  if (o.open) openPage(out, fr);
}

// Opens the page; if there is no opener (WSL, Docker, SSH) the path printed above is enough, never a crash.
function openPage(out, fr) {
  const wsl = process.platform === "linux" && (process.env.WSL_DISTRO_NAME || /microsoft/i.test(os.release()));
  const tries = process.platform === "darwin" ? [["open", [out]]]
    : process.platform === "win32" ? [["cmd", ["/c", "start", "", out]]]
    : wsl ? [["wslview", [out]], ["explorer.exe", [out]], ["xdg-open", [out]]]
    : [["xdg-open", [out]]];
  const next = () => {
    const t = tries.shift();
    if (!t) return console.log(fr ? "  Ouvre ce fichier dans ton navigateur." : "  Open this file in your browser.");
    try {
      const c = spawn(t[0], t[1], { stdio: "ignore", detached: true });
      c.on("error", next);
      c.unref();
    } catch {
      next();
    }
  };
  next();
}

export function run() {
  return main().catch((e) => {
    console.error("\n  " + (e?.message || e));
    process.exit(1);
  });
}
