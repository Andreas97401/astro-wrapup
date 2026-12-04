#!/usr/bin/env node
// Rebuilds docs/preview.png (the README image) from the demo data, in headless Chrome.
// Usage: node scripts/preview.mjs [--lang en|fr] [--slides 0,1,2,...]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { render } from "../src/render.mjs";
import { demoStats } from "../src/demo.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const LANG = opt("--lang", "en");
const PICK = opt("--slides", "");
const CHROME = process.env.CHROME || ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => fs.existsSync(p));
if (!CHROME) { console.error("Chrome not found (set CHROME=/path/to/chrome)"); process.exit(2); }

const year = new Date().getFullYear();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-preview-"));
const page = path.join(tmp, "demo.html");
fs.writeFileSync(page, render({ year, lang: LANG, source: "both", generated: Date.now(), sources: { claude: demoStats(year, "claude"), gpt: demoStats(year, "gpt") } }));

const port = 9800 + Math.floor(Math.random() * 100);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(tmp, "prof")}`, "--no-first-run", "--hide-scrollbars", "--mute-audio", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, seq = 0;
const pending = new Map(), waiters = [];
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
async function load(url) { const done = new Promise((r) => waiters.push(r)); await send("Page.navigate", { url }); await done; await sleep(300); }

async function main() {
  let url;
  for (let i = 0; i < 80 && !url; i++) { try { url = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page")?.webSocketDebuggerUrl; } catch {} if (!url) await sleep(150); }
  ws = new WebSocket(url);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else if (d.method === "Page.loadEventFired") waiters.splice(0).forEach((r) => r()); };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 640, height: 952, deviceScaleFactor: 1, mobile: false });
  await load(pathToFileURL(page).href + `?lang=${LANG}&s=0&still`);
  const n = await ev("deck.length");
  // The share card is shown once, with its buttons; the rest in story order.
  const idx = PICK ? PICK.split(",").map(Number) : [...Array(n).keys()].filter((i) => i < n - 1).slice(0, 15).concat(n - 1);
  const shots = [];
  for (const i of idx) {
    await ev(`go(${i}); new Promise((r) => setTimeout(r, 650))`);
    const c = await ev(`(() => { const r = document.getElementById("stage").getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height, scale: 1 }; })()`);
    const { data } = await send("Page.captureScreenshot", { format: "png", clip: c, captureBeyondViewport: false });
    shots.push(data);
  }
  // Lay the cards out in two rows, on the page background, and capture that.
  const cols = Math.ceil(shots.length / 2), W = 245, H = Math.round(W * 16 / 9), gap = 18, pad = 26;
  const width = pad * 2 + cols * W + (cols - 1) * gap, height = pad * 2 + 2 * H + gap;
  const sheet = `<!doctype html><body style="margin:0;background:#0b1026;display:grid;grid-template-columns:repeat(${cols},${W}px);gap:${gap}px;padding:${pad}px;width:max-content">${shots.map((d) => `<img src="data:image/png;base64,${d}" style="width:${W}px;height:${H}px;border-radius:18px;object-fit:cover;box-shadow:0 14px 40px -12px #000c">`).join("")}</body>`;
  fs.writeFileSync(path.join(tmp, "sheet.html"), sheet);
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await load(pathToFileURL(path.join(tmp, "sheet.html")).href);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  const out = path.join(ROOT, "docs/preview.png");
  fs.writeFileSync(out, Buffer.from(data, "base64"));
  console.log(`${path.relative(ROOT, out)} · ${shots.length} slides · ${width}x${height}`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { try { chrome.kill(); } catch {} await sleep(400); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); });
