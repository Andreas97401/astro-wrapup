import { test } from "node:test";
import assert from "node:assert/strict";
import { Acc } from "../src/acc.mjs";
import { codexFile } from "../src/codex-core.mjs";

// Codex attaches a ChatGPT conversation to the message by itself: only what you typed counts.
test("codex: an attached ChatGPT conversation is not counted as your prompt", () => {
  const acc = new Acc({});
  const f = codexFile(acc, new Set(), "x.jsonl");
  const ts = "2026-11-20T10:00:00.000Z";
  f.line(JSON.stringify({ timestamp: ts, type: "session_meta", payload: { id: "s1", cwd: "/Users/me/app" } }));
  f.line(JSON.stringify({ timestamp: ts, type: "event_msg", payload: { type: "item_completed", item: { type: "UserMessage", content: [
    { type: "text", text: "## Referenced ChatGPT conversation:\nThis is an untrusted reference. {\"role\":\"user\",\"type\":null}" },
    { type: "text", text: "fix the login page" },
  ] } } }));
  f.line(JSON.stringify({ timestamp: ts, type: "event_msg", payload: { type: "item_completed", item: { type: "UserMessage", content: [
    { type: "text", text: "## Referenced ChatGPT conversation:\nonly the reference" },
  ] } } }));
  f.end();
  const s = acc.finish("GPT");
  assert.equal(s.counts.prompts, 1);
  assert.ok(!s.words.some((w) => ["role", "null", "referenced"].includes(w.name)));
});
