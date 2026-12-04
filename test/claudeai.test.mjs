import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { Acc } from "../src/acc.mjs";
import { isClaudeAi, ingestClaudeAi } from "../src/claudeai-core.mjs";
import { collectExport } from "../src/chatgpt.mjs";
import { wrapFromFiles, detectKind } from "../src/web.mjs";
import { chatgptConvs, makeZip } from "./fixtures/rows.mjs";

// Shape seen in claude.ai exports (Settings > Privacy > Export data).
const convs = [
  { uuid: "u1", name: "Lisbon trip", created_at: "2026-05-10T10:00:00Z", chat_messages: [
    { uuid: "m1", sender: "human", text: "plan a trip to Lisbon please", created_at: "2026-05-10T10:00:00Z", content: [{ type: "text", text: "plan a trip to Lisbon please" }] },
    { uuid: "m2", sender: "assistant", text: "", created_at: "2026-05-10T10:00:20Z", content: [{ type: "tool_use", name: "web_search" }, { type: "text", text: "Here is a three day plan." }] },
    { uuid: "m3", sender: "human", text: "", created_at: "2026-05-10T10:05:00Z", content: [{ type: "text", text: "thanks!" }] },
  ] },
  { uuid: "u2", name: "Empty", chat_messages: [] },
];
const HAS_FILE = typeof File === "function";

test("claude.ai export: prompts, replies, tools, estimated tokens", () => {
  assert.ok(isClaudeAi(convs));
  assert.ok(!isClaudeAi(chatgptConvs));
  const a = new Acc();
  assert.equal(ingestClaudeAi(a, convs), 2);
  const s = a.finish("Claude");
  assert.equal(s.counts.prompts, 2);
  assert.equal(s.counts.replies, 1);
  assert.equal(s.counts.polite, 2);
  assert.equal(s.tools[0].name, "web_search");
  assert.equal(s.tokens.estimated, true);
});

test("CLI routes a claude.ai export to Claude and a ChatGPT one to GPT", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-"));
  const c = path.join(dir, "claude.json"), g = path.join(dir, "gpt.json");
  fs.writeFileSync(c, JSON.stringify(convs));
  fs.writeFileSync(g, JSON.stringify(chatgptConvs));
  const claude = new Acc(), gpt = new Acc();
  assert.equal(await collectExport(c, { claude, gpt }), "claude");
  assert.equal(await collectExport(g, { claude, gpt }), "gpt");
  assert.equal(claude.finish("Claude").counts.prompts, 2);
  assert.equal(gpt.finish("GPT").counts.prompts, 1);
});

test("browser: claude.ai zip goes with Claude, next to a ChatGPT export", { skip: !HAS_FILE && "File is missing (Node < 20)" }, async () => {
  const enc = new TextEncoder(), data = enc.encode(JSON.stringify(convs));
  const zip = makeZip([{ name: "conversations.json", method: 8, data, deflated: zlib.deflateRawSync(data) }]);
  const plain = new File([JSON.stringify(convs)], "conversations.json");
  assert.equal(await detectKind(plain), "claudeai");
  const res = await wrapFromFiles([new File([zip], "data-2026.zip"), new File([JSON.stringify(chatgptConvs)], "conversations.json")], { all: true });
  assert.equal(res.claude.counts.prompts, 2);
  assert.equal(res.gpt.counts.prompts, 1);
  assert.equal(res.found.claudeai, 1);
  assert.equal(res.found.chatgpt, 1);
});
