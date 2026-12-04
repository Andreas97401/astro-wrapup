import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Acc } from "../src/acc.mjs";
import { collectClaude } from "../src/claude.mjs";
import { collectCodex } from "../src/codex.mjs";
import { collectChatGPT } from "../src/chatgpt.mjs";
import { render, anonymize } from "../src/render.mjs";
import { costOf } from "../src/pricing.mjs";
import { projectName } from "../src/files.mjs";
import { demoStats } from "../src/demo.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-"));
const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
const T0 = new Date(2026, 4, 10, 23, 30).getTime();
const iso = (min) => new Date(T0 + min * 60e3).toISOString();

test("accumulator counts prompts, manners, words and active time", () => {
  const a = new Acc();
  a.prompt({ ts: T0, session: "s", project: "app", text: "Please fix the login bug" });
  a.prompt({ ts: T0 + 5 * 60e3, session: "s", project: "app", text: "WHY IS IT STILL BROKEN" });
  a.prompt({ ts: T0 + 10 * 60e3, session: "s", project: "app", text: "continue" });
  a.reply({ ts: T0 + 11 * 60e3, session: "s", project: "app", model: "claude-opus-5-5", text: "You're absolutely right." });
  const s = a.finish("Claude");
  assert.equal(s.counts.prompts, 3);
  assert.equal(s.counts.polite, 1);
  assert.equal(s.counts.caps, 1);
  assert.equal(s.counts.absolutelyRight, 1);
  assert.equal(s.repeats[0].name, "continue");
  assert.ok(s.words.some((w) => w.name === "login"));
  assert.equal(s.activeMinutes, 12);
  assert.equal(s.projects[0].name, "app");
});

test("accumulator respects the date range", () => {
  const a = new Acc({ from: T0, to: T0 + 1000 });
  a.prompt({ ts: T0 - 1, session: "s", text: "old" });
  a.prompt({ ts: T0 + 10, session: "s", text: "new" });
  assert.equal(a.finish("x").counts.prompts, 1);
});

test("Claude Code reader keeps human prompts and dedupes streamed usage", async () => {
  const dir = tmp();
  const base = { sessionId: "abc", cwd: "/Users/me/code/shop/.claude/worktrees/w1" };
  fs.mkdirSync(path.join(dir, "p"));
  fs.writeFileSync(
    path.join(dir, "p", "abc.jsonl"),
    jsonl([
      { type: "api-request-blob", message: { role: "user", content: "ignored" } },
      { ...base, type: "user", uuid: "u1", timestamp: iso(0), origin: { kind: "human" }, message: { role: "user", content: "add a cart page please" } },
      { ...base, type: "assistant", uuid: "a1", requestId: "r1", timestamp: iso(1), message: { id: "m1", model: "claude-opus-5-5", content: [{ type: "text", text: "On it." }], usage: { input_tokens: 10, output_tokens: 5 } } },
      { ...base, type: "assistant", uuid: "a2", requestId: "r1", timestamp: iso(1), message: { id: "m1", model: "claude-opus-5-5", content: [{ type: "tool_use", id: "t1", name: "Bash" }], usage: { input_tokens: 10, output_tokens: 50000 } } },
      { ...base, type: "user", uuid: "u2", timestamp: iso(2), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "[Request interrupted by user for tool use]" }] } },
      { ...base, type: "user", uuid: "u3", timestamp: iso(3), message: { role: "user", content: "<command-message>review</command-message>\n<command-name>/review</command-name>" } },
      { ...base, type: "user", uuid: "u4", timestamp: iso(4), origin: { kind: "task-notification" }, message: { role: "user", content: "background task done" } },
      { ...base, type: "user", uuid: "u5", timestamp: iso(5), entrypoint: "sdk-cli", message: { role: "user", content: "scripted run" } },
      { ...base, type: "system", subtype: "compact_boundary", timestamp: iso(6) },
      { ...base, type: "user", uuid: "u1", timestamp: iso(0), message: { role: "user", content: "add a cart page please" } },
    ])
  );
  const a = new Acc();
  await collectClaude(a, { dirs: [dir] });
  const s = a.finish("Claude");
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
});

test("Codex reader reads prompts, tools and final token totals", async () => {
  const dir = tmp();
  fs.writeFileSync(
    path.join(dir, "rollout-1.jsonl"),
    jsonl([
      { timestamp: iso(0), type: "session_meta", payload: { id: "sess-1", cwd: "/home/me/api" } },
      { timestamp: iso(0), type: "turn_context", payload: { model: "gpt-6.2" } },
      { timestamp: iso(0), type: "event_msg", payload: { type: "item_completed", item: { type: "UserMessage", content: [{ type: "text", text: "write tests for the parser" }] } } },
      { timestamp: iso(1), type: "response_item", payload: { type: "function_call", name: "shell" } },
      { timestamp: iso(1), type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 100, cached_input_tokens: 60, output_tokens: 20 } } } },
      { timestamp: iso(2), type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "Done" }] } },
      { timestamp: iso(2), type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 300, cached_input_tokens: 200, output_tokens: 50 } } } },
    ])
  );
  const a = new Acc();
  await collectCodex(a, { dirs: [dir] });
  const s = a.finish("GPT");
  assert.equal(s.counts.prompts, 1);
  assert.equal(s.tools[0].name, "shell");
  assert.deepEqual([s.tokens.input, s.tokens.cacheRead, s.tokens.output], [100, 200, 50]);
  assert.equal(s.models[0].name, "gpt-6.2");
  assert.equal(s.projects[0].name, "api");
});

test("ChatGPT export reader estimates tokens", async () => {
  const dir = tmp();
  const file = path.join(dir, "conversations.json");
  fs.writeFileSync(file, JSON.stringify([{ id: "c1", title: "Trip", mapping: {
    a: { message: { author: { role: "user" }, create_time: T0 / 1000, content: { parts: ["plan a trip to Lisbon, thanks"] } } },
    b: { message: { author: { role: "assistant" }, create_time: T0 / 1000 + 5, metadata: { model_slug: "gpt-5" }, content: { parts: ["Here is a plan."] } } },
  } }]));
  const a = new Acc();
  await collectChatGPT(a, file);
  const s = a.finish("GPT");
  assert.equal(s.counts.prompts, 1);
  assert.equal(s.counts.polite, 1);
  assert.equal(s.tokens.estimated, true);
});

test("render embeds data safely and anonymize hides names", () => {
  const s = demoStats(2026, "claude");
  s.projects[0].name = "</script><script>alert(1)</script>";
  const html = render({ year: 2026, lang: "en", source: "claude", sources: { claude: s, gpt: null } });
  assert.ok(!html.includes("</script><script>alert(1)"));
  assert.ok(html.includes('"year":2026'));
  const anon = anonymize(s);
  assert.ok(anon.projects.every((p) => /^Project [A-Z]$/.test(p.name)));
  assert.equal(anon.words.length, 0);
});

test("pricing and project names", () => {
  assert.equal(costOf("claude-opus-5-5", { input: 1e6, output: 1e6, cacheRead: 0, cacheWrite: 0 }), 24);
  assert.equal(costOf("gpt-6.2", { input: 1e6, output: 0, cacheRead: 0, cacheWrite: 0 }), 0);
  assert.equal(projectName("/Users/me/code/app/"), "app");
  assert.equal(projectName("C:\\Users\\me\\code\\win-app"), "win-app");
});
