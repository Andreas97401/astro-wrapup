import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = "Andreas97401/astro-wrapup";

// With no data, the page opens in web mode: the visitor drops their own files and
// docs/app/ parses them in the browser.
export function render(data) {
  const tpl = fs.readFileSync(path.join(HERE, "template.html"), "utf8");
  const json = data == null ? "null" : JSON.stringify({ repo: REPO, ...data })
    .replace(/</g, "\\u003c")
    .replace(new RegExp(String.fromCharCode(0x2028), "g"), "\\u2028")
    .replace(new RegExp(String.fromCharCode(0x2029), "g"), "\\u2029");
  const derive = fs.readFileSync(path.join(HERE, "derive.mjs"), "utf8").replace(/^export /gm, "");
  const font = (f) => fs.readFileSync(path.join(HERE, "fonts", f)).toString("base64");
  // Geist and Geist Mono (SIL Open Font License, src/fonts/OFL.txt), inlined so the page works offline.
  const fonts = `@font-face { font-family: "Geist"; src: url(data:font/woff2;base64,${font("Geist.woff2")}) format("woff2"); font-weight: 100 900; font-display: block; }
@font-face { font-family: "Geist Mono"; src: url(data:font/woff2;base64,${font("GeistMono.woff2")}) format("woff2"); font-weight: 100 900; font-display: block; }`;
  // Astro's tap sounds: Kenney's "Interface Sounds" (CC0, src/sounds/CREDITS.txt), the same ones as in the notch.
  const sounds = JSON.stringify(Object.fromEntries([1, 2, 3, 4].map((i) => [`masc-${i}`, fs.readFileSync(path.join(HERE, "sounds", `masc-${i}.mp3`)).toString("base64")])));
  return tpl.replace("/*__FONTS__*/", () => fonts).replace("/*__SOUNDS__*/null", () => sounds).replace("/*__DATA__*/null", () => json).replace("/*__DERIVE__*/", () => derive);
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
    portal: stats.portal && { ...stats.portal, text: null, project: alias(stats.portal.project) },
    shortAsk: stats.shortAsk && { ...stats.shortAsk, text: null, project: alias(stats.shortAsk.project) },
    boss: stats.boss && { ...stats.boss, project: alias(stats.boss.project) },
    season: stats.season && { ...stats.season, project: alias(stats.season.project) },
    style: stats.style && { ...stats.style, phrases: [] },
  };
}
