#!/usr/bin/env node
// Copies src/web.mjs and every module it imports (relative imports only) into docs/app/,
// so the static page in docs/ can `import { wrapFromFiles } from "./app/web.mjs"`.
// Fails if any of them imports a node: module or a bare package.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const OUT = path.join(ROOT, "docs", "app");
const IMPORT = /(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

export function webModules(entry = "web.mjs") {
  const seen = new Set();
  const visit = (rel) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    const code = fs.readFileSync(path.join(SRC, rel), "utf8");
    for (const m of code.matchAll(IMPORT)) {
      const spec = m[1] || m[2];
      if (!spec.startsWith("./")) throw new Error(`${rel} imports "${spec}": only flat relative imports can run in the browser build`);
      visit(spec.slice(2));
    }
  };
  visit(entry);
  return [...seen];
}

export function build() {
  const mods = webModules();
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const m of mods) fs.copyFileSync(path.join(SRC, m), path.join(OUT, m));
  return mods;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const mods = build();
  console.log(`docs/app/: ${mods.join(", ")}`);
}
