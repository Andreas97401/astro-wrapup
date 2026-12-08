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
// Visit counter for the public site only (never in the page the command writes on your computer).
// One anonymous request per visit: page path and the site you came from. No cookie, no script from elsewhere,
// nothing about your zip or your stats. Skipped on localhost, in automated browsers (QA) and with Do Not Track.
const COUNTER = `<script>(function(){try{var h=location.hostname;if(h.slice(-10)!==".github.io"||navigator.webdriver||navigator.doNotTrack==="1")return;var r=document.referrer;if(r&&r.indexOf(location.origin)===0)r="";new Image().src="https://astro-wrapup.goatcounter.com/count?p="+encodeURIComponent(location.pathname)+"&r="+encodeURIComponent(r)+"&rnd="+Math.random().toString(36).slice(2)}catch(e){}})();</script>`;
const counted = (html) => { if (html.split("</body>").length !== 2) throw new Error("expected one </body>"); return html.replace("</body>", COUNTER + "</body>"); };
fs.writeFileSync(path.join(ROOT, "docs/index.html"), counted(render(null)));
fs.writeFileSync(path.join(ROOT, "docs/demo.html"), counted(render({ year, lang: null, source: "both", sources: { claude: demoStats(year, "claude"), gpt: demoStats(year, "gpt") }, generated: Date.now(), demo: true })));
fs.writeFileSync(path.join(ROOT, "docs/.nojekyll"), "");
console.log("docs/: index.html (web app), demo.html, app/");
