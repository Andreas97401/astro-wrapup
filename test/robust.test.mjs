// What an unknown machine throws at the CLI: zips without an unzip binary, broken exports, odd paths.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Acc, mask } from "../src/acc.mjs";
import { collectExport } from "../src/chatgpt.mjs";
import { makeZip } from "./fixtures/rows.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const T0 = Date.UTC(2026, 2, 3, 10) / 1000;
const conv = (id) => ({ id, title: id, mapping: {
  a: { message: { author: { role: "user" }, create_time: T0, content: { parts: ["hello " + id] } } },
  b: { message: { author: { role: "assistant" }, create_time: T0 + 5, content: { parts: ["hi"] } } },
} });
const enc = new TextEncoder();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-robust-"));

test("a zipped export is read in pure Node, with its numbered parts, even without an unzip binary", async () => {
  const d = tmp(), z = path.join(d, "export (1).zip");
  const p0 = enc.encode(JSON.stringify([conv("a")])), p1 = enc.encode("\uFEFF" + JSON.stringify([conv("b"), conv("c")]));
  fs.writeFileSync(z, makeZip([
    { name: "export/conversations-000.json", method: 8, data: p0, deflated: zlib.deflateRawSync(p0) },
    { name: "export/conversations-001.json", method: 0, data: p1 },
  ]));
  const gpt = new Acc(), claude = new Acc();
  const old = process.env.PATH;
  process.env.PATH = "/nonexistent";
  try { assert.equal(await collectExport(z, { claude, gpt }), "gpt"); } finally { process.env.PATH = old; }
  assert.equal(gpt.finish("GPT").counts.prompts, 3);
});

test("a broken export says why and the run still writes the page", () => {
  const d = tmp(), bad = path.join(d, "broken.zip"), out = path.join(d, "out.html"), cfg = path.join(d, "claude", "projects", "p");
  fs.writeFileSync(bad, "PK\u0003\u0004 not really a zip");
  fs.mkdirSync(cfg, { recursive: true });
  const row = (type, text, i) => JSON.stringify({ type, sessionId: "s1", timestamp: new Date((T0 + i * 60) * 1000).toISOString(), cwd: "/x/proj", message: { role: type, content: text, ...(type === "assistant" ? { model: "claude-opus-5-5", content: [{ type: "text", text }] } : {}) } });
  fs.writeFileSync(path.join(cfg, "s1.jsonl"), [row("user", "hello there", 0), row("assistant", "hi", 1), "null", JSON.stringify({ type: "assistant", message: { content: [null] } })].join("\n"));
  const r = spawnSync(process.execPath, [path.join(ROOT, "bin/wrapup.mjs"), "--no-open", "--no-ask", "--year", "2026", "--export", bad, "--out", out], {
    encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: path.join(d, "claude"), CODEX_HOME: path.join(d, "nocodex") },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /✗ broken\.zip/);
  assert.ok(fs.existsSync(out));
});

test("no browser opener (WSL, Docker, SSH) is not a crash", () => {
  const d = tmp(), out = path.join(d, "demo.html");
  const r = spawnSync(process.execPath, [path.join(ROOT, "bin/wrapup.mjs"), "--demo", "--out", out], { encoding: "utf8", env: { ...process.env, PATH: "/nonexistent" } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(out));
});

test("paths and hosts are masked on every system", () => {
  for (const t of ["/root/acme/.env", "/opt/acme/secrets.yml", "c:\\users\\jd\\notes.txt", "\\\\fileserver\\acme\\pay.xlsx", "d:/work/a/b", "acme.example.com/admin?token=1", "www.acme.com/login", "postgres://admin:S3cret@db/x"]) {
    assert.doesNotMatch(mask("see " + t), /acme|users|S3cret|work|admin/, t);
  }
  assert.equal(mask("run /clear then 1/2 and/or Node.js"), "run /clear then 1/2 and/or Node.js");
});

test("in the page, an unreadable or too big export comes back as an error the page can show", async () => {
  const { wrapFromFiles } = await import("../src/web.mjs");
  const r = await wrapFromFiles([new File(["PK\u0003\u0004 not a zip"], "broken.zip")], { year: 2026 });
  assert.equal(r.claude, null);
  assert.equal(r.found.errors.length, 1);
  const big = { name: "conversations.json", size: 460 * 2 ** 20, slice: () => new Blob(["["]), webkitRelativePath: "" };
  const r2 = await wrapFromFiles([Object.setPrototypeOf(big, File.prototype)], { year: 2026 }).catch((e) => ({ thrown: e }));
  assert.ok(r2.thrown || r2.found.errors.some((e) => e.error === "TOO_BIG") || r2.found.skipped.length, "big file handled");
});
