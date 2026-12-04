import fs from "node:fs";
import path from "node:path";

export function listFiles(dir, ext) {
  const out = [];
  const walk = (d) => {
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith(ext)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

// "/Users/me/code/app/.claude/worktrees/x" -> "app"
export function projectName(cwd) {
  if (!cwd || typeof cwd !== "string") return null;
  let p = cwd.replace(/[\\/]+$/, "");
  const wt = p.search(/[\\/]\.(claude|codex)[\\/]worktrees[\\/]/);
  if (wt > 0) p = p.slice(0, wt);
  if (/[\\/](tmp|private[\\/]tmp|var[\\/]folders)[\\/]/.test(p + "/") && !/[\\/]\.claude[\\/]/.test(p)) return "scratch";
  const base = path.basename(p.replace(/\\/g, "/"));
  return base || null;
}
