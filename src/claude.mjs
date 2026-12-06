// Reads Claude Code transcripts (~/.claude/projects/**/*.jsonl), locally.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { listFiles } from "./files.mjs";
import { claudeSeen, claudeFile, claudeHistory } from "./claude-core.mjs";
export { toolName } from "./claude-core.mjs";

const claudeBase = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
export function claudeDirs() {
  return [path.join(claudeBase(), "projects")];
}

// The Claude desktop app keeps its own Claude Code transcripts (Cowork / local agent sessions), each in its
// own .claude/projects folder, out of reach of the CLI's cleanup: often the only trace of the early months.
export function claudeAppDirs() {
  const home = os.homedir();
  const base =
    process.platform === "darwin" ? path.join(home, "Library", "Application Support", "Claude")
    : process.platform === "win32" ? path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "Claude")
    : path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "Claude");
  return [path.join(base, "local-agent-mode-sessions")];
}
const IN_PROJECTS = `${path.sep}.claude${path.sep}projects${path.sep}`;

// The default run reads ~/.claude/projects and ~/.claude/history.jsonl. Custom dirs read no history unless given.
export async function collectClaude(acc, { dirs, appDirs, history, onProgress } = {}) {
  if (!dirs) {
    dirs = claudeDirs();
    if (history === undefined) history = path.join(claudeBase(), "history.jsonl");
    if (appDirs === undefined) appDirs = claudeAppDirs();
  }
  const files = [...dirs.flatMap((d) => listFiles(d, ".jsonl")), ...(appDirs || []).flatMap((d) => listFiles(d, ".jsonl").filter((f) => f.includes(IN_PROJECTS)))];
  const seen = claudeSeen();
  let done = 0;
  const skipped = [];
  for (const file of files) {
    const r = claudeFile(acc, seen, file);
    try {
      const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
      for await (const line of rl) r.line(line);
    } catch {
      skipped.push(file); // unreadable (owned by root after a sudo run, deleted meanwhile): skip it, keep the rest
    }
    r.end();
    onProgress?.(++done, files.length);
  }
  // The prompt history outlives the transcripts: it brings back the months Claude Code cleaned up.
  if (history && fs.existsSync(history)) {
    const h = claudeHistory(acc, seen);
    try {
      const rl = readline.createInterface({ input: fs.createReadStream(history, { encoding: "utf8" }), crlfDelay: Infinity });
      for await (const line of rl) h.line(line);
    } catch {
      skipped.push(history);
    }
    if (h.end()) return Object.assign(files.length + 1 - skipped.length, { skipped });
  }
  return Object.assign(files.length - skipped.length, { skipped });
}
