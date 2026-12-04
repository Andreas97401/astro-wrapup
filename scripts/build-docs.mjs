// Builds the GitHub Pages site in docs/: the web app (index.html), the demo, and the browser modules.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { render } from "../src/render.mjs";
import { demoStats } from "../src/demo.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const year = new Date().getFullYear();
execFileSync(process.execPath, [path.join(ROOT, "scripts/build-web.mjs")], { stdio: "inherit" });
fs.writeFileSync(path.join(ROOT, "docs/index.html"), render(null));
fs.writeFileSync(path.join(ROOT, "docs/demo.html"), render({ year, lang: null, source: "both", sources: { claude: demoStats(year, "claude"), gpt: demoStats(year, "gpt") }, generated: Date.now(), demo: true }));
fs.writeFileSync(path.join(ROOT, "docs/.nojekyll"), "");
console.log("docs/: index.html (web app), demo.html, app/");
