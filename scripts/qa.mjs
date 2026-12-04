#!/usr/bin/env node
// Visual, ergonomic and functional check of the page, in a real headless Chrome.
// Every slide x screen size x language x dataset, plus the home page and the share buttons.
// Usage: node scripts/qa.mjs [--quick] [--shots <dir>] [--no-video]
// Exit code 1 when a defect is found. Zero dependencies (Chrome DevTools Protocol over WebSocket).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { render } from "../src/render.mjs";
import { demoStats } from "../src/demo.mjs";
import { Acc } from "../src/acc.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const QUICK = args.includes("--quick");
const VIDEO = !args.includes("--no-video");
const SHOTS = args.includes("--shots") ? path.resolve(args[args.indexOf("--shots") + 1]) : null;
const CHROME = process.env.CHROME || ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => fs.existsSync(p));
if (!CHROME) { console.error("Chrome not found (set CHROME=/path/to/chrome)"); process.exit(2); }

const PICK = args.includes("--screens") ? args[args.indexOf("--screens") + 1].split(",").map((x) => x.split("x").map(Number)) : null;
const SCREENS = PICK || (QUICK
  ? [[375, 667], [1280, 800]]
  : [[320, 568], [375, 667], [390, 844], [430, 932], [768, 1024], [1024, 640], [1280, 800], [1440, 900], [1920, 1080]]);
const LANGS = ["fr", "en"];

/* ---------- Datasets ---------- */
const year = new Date().getFullYear();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-qa-"));
const page = (name, data) => { const f = path.join(tmp, name + ".html"); fs.writeFileSync(f, render(data)); return f; };
const base = (extra) => ({ year, lang: "fr", generated: Date.now(), ...extra });
function tiny() {
  const a = new Acc({ from: new Date(year, 0, 1).getTime(), to: new Date(year + 1, 0, 1).getTime() - 1 });
  const ts = new Date(year, 2, 3, 10, 0).getTime();
  a.prompt({ ts, session: "s", project: "p", text: "hi" });
  a.reply({ ts: ts + 5e3, session: "s", project: "p", model: "claude-opus-5-5", text: "Hello." });
  a.tokens({ ts, model: "claude-opus-5-5", input: 10, output: 20, cacheRead: 0, cacheWrite: 0 });
  return a.finish("Claude");
}
function extreme() {
  const s = demoStats(year, "claude");
  const k = 1000;
  s.counts = Object.fromEntries(Object.entries(s.counts).map(([n, v]) => [n, typeof v === "number" ? v * k : v]));
  s.sessions *= k; s.activeMinutes *= 40;
  for (const n of Object.keys(s.tokens)) if (typeof s.tokens[n] === "number") s.tokens[n] *= k;
  s.tools = [{ name: "Google Calendar · list events and reminders", count: 9e6 }, ...s.tools];
  s.projects = s.projects.map((p, i) => ({ ...p, name: i ? p.name : "my-extremely-long-project-name-that-never-ends-v2" }));
  return s;
}
const SETS = {
  demo: page("demo", base({ source: "both", demo: true, sources: { claude: demoStats(year, "claude"), gpt: demoStats(year, "gpt") } })),
  claude: page("claude", base({ source: "claude", sources: { claude: demoStats(year, "claude"), gpt: null } })),
  gpt: page("gpt", base({ source: "gpt", sources: { claude: null, gpt: demoStats(year, "gpt") } })),
  tiny: page("tiny", base({ source: "claude", sources: { claude: tiny(), gpt: null } })),
  extreme: page("extreme", base({ source: "both", sources: { claude: extreme(), gpt: demoStats(year, "gpt") } })),
};
// Your own history, freshly rendered with the current template (stays in a temp folder).
if (!QUICK && !args.includes("--no-real")) {
  const out = path.join(tmp, "real.html");
  const r = spawnSync(process.execPath, [path.join(ROOT, "bin/wrapup.mjs"), "--lang", "fr", "--no-open", "--no-ask", "--out", out], { stdio: "ignore", timeout: 120000 });
  if (r.status === 0 && fs.existsSync(out)) SETS.real = out;
  // Someone with Codex and no Claude Code: same command, an empty Claude folder.
  const none = fs.mkdtempSync(path.join(tmp, "no-claude-")), outc = path.join(tmp, "codex.html");
  const rc = spawnSync(process.execPath, [path.join(ROOT, "bin/wrapup.mjs"), "--lang", "en", "--no-open", "--no-ask", "--out", outc], { stdio: "ignore", timeout: 120000, env: { ...process.env, CLAUDE_CONFIG_DIR: none } });
  if (rc.status === 0 && fs.existsSync(outc)) SETS.codex = outc;
  else console.log("  ! Codex-only run failed (no ~/.codex history?)");
}
const HOME = page("home", null);
const SRCS = { demo: ["both", "claude", "gpt"], extreme: ["both", "claude"], real: ["both", "claude", "gpt"] };

/* ---------- Chrome ---------- */
const port = 9400 + Math.floor(Math.random() * 400);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-qa-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, "--no-first-run", "--no-default-browser-check",
  "--hide-scrollbars", "--mute-audio", "--allow-file-access-from-files", "about:blank"], { stdio: "ignore" });
const done = async (code) => {
  try { chrome.kill(); } catch {}
  await new Promise((r) => setTimeout(r, 400));
  for (const d of [prof, tmp]) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }); } catch {}
  process.exit(code);
};
process.on("SIGINT", () => done(130));

async function connect() {
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const tab = list.find((t) => t.type === "page");
      if (tab) return tab.webSocketDebuggerUrl;
    } catch {}
    await sleep(150);
  }
  throw new Error("Chrome did not start");
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, seq = 0;
const pending = new Map(), listeners = [];
function send(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res, rej) => {
    const timer = setTimeout(() => { pending.delete(id); rej(new Error(method + ": no answer after 30 s")); }, 30000);
    pending.set(id, { res: (v) => { clearTimeout(timer); res(v); }, rej: (e) => { clearTimeout(timer); rej(e); }, method });
  });
}
async function ev(expr) {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error("page: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}
async function open(file, [w, h], query = "") {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 560 });
  await send("Emulation.setTouchEmulationEnabled", { enabled: w < 560 });
  const loaded = new Promise((r) => listeners.push({ m: "Page.loadEventFired", r }));
  await send("Page.navigate", { url: pathToFileURL(file).href + query });
  await loaded;
  await ev("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))");
}
async function click(x, y) {
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  await sleep(60);
}
async function shot(name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(SHOTS, name + ".png"), Buffer.from(data, "base64"));
}

/* ---------- In-page checks (stringified into the page) ---------- */
const PAGE_LIB = String.raw`
window.__qa = (() => {
  const vis = (el) => { const s = getComputedStyle(el); if (s.visibility === "hidden" || s.display === "none" || +s.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0.5 && r.height > 0.5; };
  const hasText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const inter = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const name = (el) => (el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : "") + ' "' + (el.textContent || "").trim().slice(0, 28) + '"');
  // Text that ends up wider than its box because a single word can't break shows as overflow.
  const clipped = (el) => { const s = getComputedStyle(el); return s.display !== "inline" && el.scrollWidth > el.clientWidth + 2 && s.overflowX !== "visible" && s.textOverflow !== "ellipsis"; };
  const px = (el) => parseFloat(getComputedStyle(el).fontSize) * (el.currentCSSZoom || 1);
  const block = (el) => { let p = el; while (p && getComputedStyle(p).display === "inline") p = p.parentElement; return p; };
  const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  function bgOf(el, sl) { for (let p = el; p && p !== sl; p = p.parentElement) { const c = rgb(getComputedStyle(p).backgroundColor); if (c.length === 3 || c[3] > 0.6) return c; } return null; }
  function hit(el) {
    const r = el.getClientRects()[0] || el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return "offscreen";
    const top = document.elementFromPoint(x, y);
    return top && (top === el || el.contains(top) || top.closest(".toast")) ? null : (top ? name(top) : "nothing");
  }
  function viewport(out) {
    const d = document.documentElement;
    if (d.scrollWidth > innerWidth + 1) out.push("page scrolls sideways (" + d.scrollWidth + " > " + innerWidth + ")");
    if (scrollX) out.push("page scrolled sideways");
  }
  function story() {
    const out = [];
    viewport(out);
    const sl = document.querySelector(".slide.on");
    if (!sl) return ["no slide on"];
    const S = sl.getBoundingClientRect();
    const stage = document.getElementById("stage").getBoundingClientRect();
    const brand = document.querySelector(".brand").getBoundingClientRect();
    const prog = document.getElementById("progress").getBoundingClientRect();
    const bar = document.querySelector(".bar").getBoundingClientRect();
    let floor = Math.min(stage.bottom, innerHeight);
    if (bar.top < floor && bar.bottom > stage.top) floor = bar.top;
    for (const b of document.querySelectorAll(".bar button, .bar a")) {
      if (!vis(b)) continue;
      const r = b.getBoundingClientRect();
      if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push("toolbar button off screen: " + name(b));
      else { const h = hit(b); if (h) out.push("toolbar button not clickable: " + name(b) + " (covered by " + h + ")"); }
      if (r.height < 30) out.push("tap target too small: " + name(b));
    }
    if (inter(bar, brand) > 0) out.push("toolbar covers the header");
    if (sl.scrollTop || sl.scrollLeft) out.push("slide scrolled by " + sl.scrollTop + "px (content shifted)");
    if (getComputedStyle(sl).overflowY !== "clip" && sl.scrollHeight > sl.clientHeight + 1) out.push("slide can scroll by " + (sl.scrollHeight - sl.clientHeight) + "px (content can shift)");
    if (stage.right > innerWidth + 1 || stage.left < -1 || stage.top < -1) out.push("card out of the window");
    // Header: brand left and right must not collide, nor overlap the progress bar.
    const bl = document.getElementById("brandL").getBoundingClientRect(), br = document.getElementById("brandR").getBoundingClientRect();
    if (br.width && bl.right > br.left - 6) out.push("header: left and right labels collide");
    if (brand.top < prog.bottom) out.push("header overlaps the progress bar");
    const mascot = sl.querySelector(".mascot"), say = sl.querySelector(".say.show");
    const avoid = [mascot && vis(mascot) ? ["Astro", mascot.getBoundingClientRect()] : null, say && vis(say) ? ["speech bubble", say.getBoundingClientRect()] : null].filter(Boolean);
    const leaves = [];
    for (const el of sl.querySelectorAll("*")) {
      if (el.closest("svg,.mascot,.say,.confetti") || !vis(el)) continue;
      const r = el.getBoundingClientRect();
      const key = hasText(el) || el.matches("button,a,input,label,img,canvas");
      if (!key) continue;
      leaves.push([el, r]);
      if (r.top < brand.bottom + 2) out.push("under the header: " + name(el) + " top=" + Math.round(r.top - stage.top));
      if (r.bottom > floor + 1) out.push("cut at the bottom: " + name(el) + " (" + Math.round(r.bottom - floor) + "px)");
      if (r.left < stage.left + 4 || r.right > stage.right - 4) out.push("touches/leaves the side: " + name(el));
      if (clipped(el)) out.push("text clipped: " + name(el));
      // A number or a single word must never break across lines.
      for (const n of el.childNodes) {
        const tx = n.nodeType === 3 ? n.textContent.trim() : "";
        if (!tx || /\s/.test(tx) || tx.length < 2) continue;
        // Breaking right after - _ / . is normal typography; anywhere else it is a defect.
        const raw = n.textContent, rg = document.createRange();
        let prevTop = null;
        for (let c = 0; c < raw.length && c < 80; c++) {
          if (/\s/.test(raw[c])) continue;
          rg.setStart(n, c); rg.setEnd(n, c + 1);
          const q = rg.getClientRects()[0]; if (!q) continue;
          const top = Math.round(q.top);
          if (prevTop !== null && Math.abs(top - prevTop) > 3 && !/[-_/.·]/.test(raw[c - 1] || "")) { out.push("word broken across lines: " + name(el)); break; }
          prevTop = top;
        }
      }
      const fs = px(el);
      if (hasText(el) && fs < 10) out.push("text too small (" + fs.toFixed(1) + "px): " + name(el));
      for (const [what, a] of avoid) if (inter(r, a) > 30) out.push(what + " covers " + name(el));
      if (el.matches("button,a") && el.closest(".slide.on")) {
        const h = hit(el); if (h) out.push("not clickable: " + name(el) + " (covered by " + h + ")");
        if (r.height < 30 && el.matches("button,.cta")) out.push("tap target too small: " + name(el));
      }
      if (hasText(el)) { const bg = bgOf(el, sl) || (sl.matches(".bg-sand") ? [242, 227, 207] : null); if (bg) { const c = contrast(rgb(getComputedStyle(el).color), bg); if (c < 3) out.push("low contrast (" + c.toFixed(1) + "): " + name(el)); } }
    }
    // "1 prompts", "1 heures": a count of one never takes a plural.
    const txt = sl.innerText.replace(/\s+/g, " ");
    const pl = txt.match(/(^|[^\d,.\s])\s?\b1 (prompts|sessions|heures|jours|romans|fois où|hours|days|novels|times)\b/);
    if (pl) out.push("plural after 1: \"" + pl[0].trim() + "\"");
    for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
      const [a, ra] = leaves[i], [b, rb] = leaves[j];
      if (a.contains(b) || b.contains(a)) continue;
      if (getComputedStyle(a).display === "inline" && getComputedStyle(b).display === "inline" && block(a) === block(b)) continue;
      const o = inter(ra, rb), small = Math.min(ra.width * ra.height, rb.width * rb.height);
      if (o > 40 && o > small * 0.12) out.push("overlap: " + name(a) + " / " + name(b));
    }
    return out;
  }
  function home() {
    const out = [];
    viewport(out);
    const els = [...document.querySelectorAll("#drop *, .bar *")].filter(vis);
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if ((hasText(el) || el.matches("button,a")) && (r.left < -1 || r.right > innerWidth + 1)) out.push("leaves the window: " + name(el));
      const drop = document.getElementById("drop");
      if (drop && drop.contains(el) && (hasText(el) || el.matches("button,a")) && r.bottom > innerHeight + 1 && getComputedStyle(drop).overflowY === "hidden") out.push("below the window, page cannot scroll: " + name(el));
      if (clipped(el)) out.push("text clipped: " + name(el));
      if (el.matches("button,a,label")) {
        const drop = document.getElementById("drop"), keep = drop?.scrollTop || 0;
        if (drop && drop.scrollHeight > drop.clientHeight + 1) el.scrollIntoView({ block: "center" });
        const rr = el.getBoundingClientRect();
        if (rr.bottom < innerHeight && rr.top > 0) { const h = hit(el); if (h) out.push("not clickable: " + name(el) + " (covered by " + h + ")"); }
        else out.push("out of reach: " + name(el));
        if (drop) drop.scrollTop = keep;
      }
      if (el.matches("button,a.cta,label.cta,.door") && r.height < 30) out.push("tap target too small: " + name(el));
      const fs = px(el);
      if (hasText(el) && fs < 10) out.push("text too small (" + fs + "px): " + name(el));
    }
    return out;
  }
  return { story, home };
})();`;

/* ---------- Runner ---------- */
const defects = [];
let checks = 0;
const flag = (where, list) => { checks++; for (const d of new Set(list)) defects.push(where + " · " + d); };
const tag = ([w, h]) => `${w}x${h}`;

async function storyPass(name, file, screen, lng) {
  await open(file, screen, `?lang=${lng}&s=0&still`);
  await ev(PAGE_LIB);
  for (const s of SRCS[name] || [null]) {
    if (s) {
      const ok = await ev(`(() => { const b = document.querySelector('#srcSeg [data-src="${s}"]'); if (!b || b.disabled) return false; b.click(); setPaused(true); return true; })()`);
      if (!ok) continue;
    }
    const n = await ev("deck.length");
    for (let i = 0; i < n; i++) {
      await ev(`go(${i}); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      const kind = await ev(`(deck[${i}].share ? "share" : (deck[${i}].id || deck[${i}].key || "slide-${i}"))`);
      if (process.env.QA_DEBUG) process.stderr.write(`${name} ${s} ${tag(screen)} ${lng} #${i}\n`);
      flag(`${name} ${s || ""} ${tag(screen)} ${lng} #${i} ${kind}`, await ev("__qa.story()"));
      if (SHOTS && (kind === "share" || i === 1) && lng === "fr") await sleep(520), await shot(`${name}-${s || "x"}-${tag(screen)}-${i}`);
    }
  }
}

async function homePass(screen, lng) {
  await open(HOME, screen, `?lang=${lng}`);
  await ev(PAGE_LIB);
  const where = `home ${tag(screen)} ${lng}`;
  flag(where + " doors", await ev("__qa.home()"));
  for (const door of ["code", "gpt"]) {
    await ev(`document.querySelector('[data-drop="${door}"]').click()`);
    flag(`${where} ${door} door`, await ev("__qa.home()"));
    if (door === "code") {
      const href = await ev(`document.querySelector('.cta.launch')?.getAttribute('href') || ""`);
      if (screen[0] >= 560 && !href.startsWith("claude-cli://open?q=")) defects.push(`${where} · launch button has no claude-cli link`);
    }
    if (SHOTS && lng === "fr") await shot(`home-${door}-${tag(screen)}`);
    await ev(`document.querySelector('[data-drop="home"]').click()`);
  }
}

// Real mouse clicks, with animations on: the share buttons, tap navigation, replay.
async function functional(screen) {
  const where = `functions ${tag(screen)}`;
  await open(SETS.demo, screen, "?lang=fr");
  await ev(PAGE_LIB);
  await ev(`window.__osc = 0; const _osc = AudioContext.prototype.createBufferSource; AudioContext.prototype.createBufferSource = function () { __osc++; return _osc.call(this); };`);
  await ev(`window.__dl = []; const _c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) { __dl.push(this.download); return; } return _c.call(this); };`);
  await send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] }).catch(() => {});
  const center = async (sel) => ev(`(() => { const r = document.querySelector('${sel}')?.getBoundingClientRect(); return r && r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; })()`);
  const stageBox = await ev(`(() => { const r = document.getElementById("stage").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  // Tap right side: next; tap left side: back. Taps land on the empty middle of the card.
  await ev("setPaused(true); go(2)");
  await click(stageBox[0] + stageBox[2] * 0.8, stageBox[1] + stageBox[3] * 0.3);
  if ((await ev("idx")) !== 3) defects.push(`${where} · tap on the right does not go forward`);
  await click(stageBox[0] + stageBox[2] * 0.12, stageBox[1] + stageBox[3] * 0.3);
  if ((await ev("idx")) !== 2) defects.push(`${where} · tap on the left does not go back`);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  if ((await ev("idx")) !== 3) defects.push(`${where} · right arrow key does not go forward`);
  // Sounds: something actually plays after a tap, and the sound button mutes it.
  if (!(await ev("__osc"))) defects.push(`${where} · no sound when changing slide`);
  const snd = await center("#sound");
  if (!snd) defects.push(`${where} · sound button missing`);
  else {
    await click(...snd);
    const off = await ev(`[SND.on, document.getElementById("sound").getAttribute("aria-pressed")]`);
    if (off[0] !== false || off[1] !== "false") defects.push(`${where} · sound button does not mute`);
    const before = await ev("__osc");
    await click(stageBox[0] + stageBox[2] * 0.8, stageBox[1] + stageBox[3] * 0.3);
    if ((await ev("__osc")) !== before) defects.push(`${where} · still plays sound when muted`);
    await click(...snd);
    if (!(await ev("SND.on"))) defects.push(`${where} · sound button does not turn sound back on`);
  }
  // Pause: a button on computers, holding the card on phones.
  const pz = await center("#pause");
  if (pz) { await click(...pz); const p1 = await ev("paused"); await click(...pz); const p2 = await ev("paused"); if (p1 === p2) defects.push(`${where} · pause button does nothing`); }
  else {
    const hx = stageBox[0] + stageBox[2] * 0.6, hy = stageBox[1] + stageBox[3] * 0.3;
    await ev("setPaused(false)");
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: hx, y: hy, button: "left", clickCount: 1 });
    await sleep(500);
    const held = await ev("paused");
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: hx, y: hy, button: "left", clickCount: 1 });
    await sleep(100);
    if (!held || (await ev("paused"))) defects.push(`${where} · holding the card does not pause, or stays paused`);
  }
  await ev("setPaused(true)");
  // Language switch keeps working.
  await click(...(await center('#langSeg [data-lang="en"]')));
  if ((await ev("lang")) !== "en") defects.push(`${where} · EN button does nothing`);
  await click(...(await center('#langSeg [data-lang="fr"]')));
  // Share slide.
  await ev("go(deck.findIndex((s) => s.share))");
  await sleep(900);
  flag(`${where} share (animated)`, await ev("__qa.story()"));
  await click(...(await center('.slide.on [data-act="save"]')));
  for (let i = 0; i < 30 && !(await ev("__dl.length")); i++) await sleep(100);
  const dl = await ev("__dl.slice()");
  if (!dl.some((f) => /\.png$/.test(f))) defects.push(`${where} · Save image downloads nothing`);
  flag(`${where} share after Save`, await ev("__qa.story()"));
  await click(...(await center('.slide.on [data-act="copy"]')));
  await sleep(400);
  if (!(await ev(`document.getElementById("toast").classList.contains("on")`))) defects.push(`${where} · Copy shows no feedback`);
  flag(`${where} share after Copy`, await ev("__qa.story()"));
  const site = await ev(`(() => { const a = document.querySelector('.slide.on a.site'); return a && [a.href, a.target]; })()`);
  if (!site || !site[0].startsWith("https://") || site[1] !== "_blank") defects.push(`${where} · site link broken`);
  if (VIDEO) {
    await click(...(await center('.slide.on [data-act="video"]')));
    const t0 = Date.now();
    let ringSeen = false;
    while (Date.now() - t0 < 40000) {
      await sleep(1000);
      const st = await ev(`({ busy: !!recordVideo.busy, ring: !!document.querySelector('.slide.on .ring') })`);
      ringSeen ||= st.ring;
      flag(`${where} share during video`, await ev("__qa.story()"));
      if (!st.busy) break;
    }
    if (!ringSeen) defects.push(`${where} · video shows no progress ring`);
    const files = await ev("__dl.slice()");
    if (!files.some((f) => /\.(mp4|webm)$/.test(f))) defects.push(`${where} · video downloads nothing`);
    if (await ev(`document.querySelector('.slide.on [data-act="video"]').disabled`)) defects.push(`${where} · video button stays disabled`);
    flag(`${where} share after video`, await ev("__qa.story()"));
    await shot(`share-after-video-${tag(screen)}`);
  }
  // The "your own" button goes to the home page.
  const mk = await ev(`document.querySelector('.slide.on a.cta[href^="./"]')?.getAttribute("href") || ""`);
  if (!mk.startsWith("./")) defects.push(`${where} · "Fais le tien" missing on the demo`);
  await click(...(await center('.slide.on [data-act="replay"]')));
  if ((await ev("idx")) !== 0) defects.push(`${where} · Replay does not go back to the start`);
  if (!(await ev(`!document.getElementById("home").hidden`))) defects.push(`${where} · home link hidden on the demo`);
}

async function main() {
  ws = new WebSocket(await connect());
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(p.method + ": " + d.error.message)) : p.res(d.result); }
    else if (d.method) for (let i = listeners.length - 1; i >= 0; i--) if (listeners[i].m === d.method) { listeners[i].r(d.params); listeners.splice(i, 1); }
  };
  await send("Page.enable");
  await send("Runtime.enable");
  const errors = [];
  listeners.push({ m: "__never" });
  ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); });

  for (const screen of SCREENS) {
    for (const lng of LANGS) {
      await homePass(screen, lng);
      for (const [name, file] of Object.entries(SETS)) await storyPass(name, file, screen, lng);
    }
    process.stderr.write(`  ${tag(screen)} ✓\n`);
  }
  for (const screen of QUICK ? [SCREENS[0]] : [[375, 667], [390, 844], [1280, 800]]) await functional(screen);
  for (const e of new Set(errors)) defects.push("JS error · " + e.split("\n")[0]);

  const uniq = [...new Set(defects)];
  console.log(`\n${checks} screens checked, ${uniq.length} defect(s)`);
  if (process.env.QA_OUT) fs.writeFileSync(process.env.QA_OUT, uniq.join("\n"));
  uniq.slice(0, 400).forEach((d) => console.log("  ✗ " + d));
  if (uniq.length > 400) console.log(`  … ${uniq.length - 400} more`);
  done(uniq.length ? 1 : 0);
}
main().catch((e) => { console.error(e); done(2); });
