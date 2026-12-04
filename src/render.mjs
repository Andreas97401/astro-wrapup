import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = "Andreas97401/astro-wrapup";

export function render(data) {
  const tpl = fs.readFileSync(path.join(HERE, "template.html"), "utf8");
  const json = JSON.stringify({ repo: REPO, ...data })
    .replace(/</g, "\\u003c")
    .replace(new RegExp(String.fromCharCode(0x2028), "g"), "\\u2028")
    .replace(new RegExp(String.fromCharCode(0x2029), "g"), "\\u2029");
  return tpl.replace("/*__DATA__*/null", () => json);
}

// Replaces project names with neutral labels, for a file you plan to share.
export function anonymize(stats) {
  if (!stats) return stats;
  const map = new Map();
  const alias = (n) => {
    if (!n) return n;
    if (!map.has(n)) map.set(n, `Project ${String.fromCharCode(65 + (map.size % 26))}`);
    return map.get(n);
  };
  return {
    ...stats,
    projects: stats.projects.map((p) => ({ ...p, name: alias(p.name) })),
    longestSession: stats.longestSession && { ...stats.longestSession, project: alias(stats.longestSession.project) },
    words: [],
  };
}
