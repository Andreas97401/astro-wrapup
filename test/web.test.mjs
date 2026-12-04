import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { wrapFromFiles, detectKind } from "../src/web.mjs";
import { webModules } from "../scripts/build-web.mjs";
import { jsonl, claudeRows, codexRows, chatgptConvs, makeZip } from "./fixtures/rows.mjs";
import fs from "node:fs";

const HAS_FILE = typeof File === "function";
const file = (parts, name) => new File(parts, name);
const enc = new TextEncoder();

test("browser build pulls no node: module", () => {
  const mods = webModules();
  assert.ok(mods.includes("acc.mjs") && mods.includes("unzip.mjs"));
  for (const m of mods) assert.ok(!/from\s*["']node:/.test(fs.readFileSync(new URL("../src/" + m, import.meta.url), "utf8")), m);
});

test("wrapFromFiles gives the same counts as the node readers", { skip: !HAS_FILE && "File is missing (Node < 20)" }, async () => {
  const progress = [];
  // Names say nothing: kinds come from content.
  const res = await wrapFromFiles(
    [
      file([jsonl(claudeRows)], "a.jsonl"),
      file([jsonl(codexRows)], "b.jsonl"),
      file([JSON.stringify(chatgptConvs)], "conversations.json"),
      file(["junk"], ".DS_Store"),
    ],
    { year: 2026, onProgress: (d, t) => progress.push([d, t]) }
  );
  const s = res.claude;
  assert.equal(s.counts.prompts, 1);
  assert.equal(s.counts.replies, 1);
  assert.equal(s.tokens.output, 50000);
  assert.equal(s.tools[0].name, "Bash");
  assert.equal(s.counts.interrupts, 1);
  assert.equal(s.counts.compactions, 1);
  assert.equal(s.counts.automated, 1);
  assert.equal(s.slash[0].name, "/review");
  assert.equal(s.projects[0].name, "shop");
  assert.ok(s.costUSD > 0);

  const g = res.gpt; // Codex + ChatGPT in one Acc, like the CLI
  assert.equal(g.counts.prompts, 2);
  assert.equal(g.counts.polite, 1);
  assert.equal(g.tools[0].name, "shell");
  assert.equal(g.tokens.cacheRead, 200);
  assert.equal(g.tokens.estimated, true);
  assert.equal(g.projects[0].name, "api");
  assert.deepEqual(res.found, { claude: 1, codex: 1, chatgpt: 1, claudeai: 0, skipped: [".DS_Store"], errors: [] });
  assert.deepEqual(progress.at(-1), [3, 3]);

  const other = await wrapFromFiles([file([jsonl(claudeRows)], "a.jsonl")], { year: 2020 });
  assert.equal(other.claude, null);
});

test("wrapFromFiles reads conversations.json inside the export zip", { skip: !HAS_FILE && "File is missing (Node < 20)" }, async () => {
  const data = enc.encode(JSON.stringify(chatgptConvs));
  const zip = makeZip([
    { name: "chat.html", method: 0, data: enc.encode("<html></html>") },
    { name: "conversations.json", method: 8, data, deflated: zlib.deflateRawSync(data) },
  ]);
  const f = file([zip], "export");
  assert.equal(await detectKind(f), "zip");
  const res = await wrapFromFiles([f], { all: true });
  assert.equal(res.claude, null);
  assert.equal(res.gpt.counts.prompts, 1);
  assert.equal(res.found.chatgpt, 1);
});

test("Claude lines split across stream chunks are rebuilt", { skip: !HAS_FILE && "File is missing (Node < 20)" }, async () => {
  const text = jsonl(claudeRows).replace(/\n/g, "\r\n");
  const chunks = [];
  for (let i = 0; i < text.length; i += 7) chunks.push(text.slice(i, i + 7));
  const res = await wrapFromFiles([file(chunks, "x.jsonl")], { all: true });
  assert.equal(res.claude.counts.prompts, 1);
  assert.equal(res.claude.tokens.output, 50000);
});
