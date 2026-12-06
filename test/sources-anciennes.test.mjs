import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Acc } from "../src/acc.mjs";
import { collectClaude } from "../src/claude.mjs";
import { collectCodex } from "../src/codex.mjs";
import { jsonl, claudeRows } from "./fixtures/rows.mjs";

let DatabaseSync = null;
try {
  ({ DatabaseSync } = await import("node:sqlite"));
} catch {}

test("Claude desktop app transcripts are read, its other .jsonl files are not", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-app-"));
  const proj = path.join(dir, "org", "acct", "local_1", ".claude", "projects", "p");
  fs.mkdirSync(proj, { recursive: true });
  fs.writeFileSync(path.join(proj, "abc.jsonl"), jsonl(claudeRows));
  fs.writeFileSync(path.join(dir, "org", "acct", "local_1", "audit.jsonl"), jsonl(claudeRows.map((r) => ({ ...r, sessionId: "audit" }))));
  const a = new Acc();
  const n = await collectClaude(a, { dirs: [], appDirs: [dir] });
  assert.equal(+n, 1);
  assert.ok(a.finish("Claude").counts.prompts >= 1);
});

test("Codex threads kept only in its databases come back, rollouts are not counted twice", { skip: !DatabaseSync }, async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-codex-"));
  const T = Date.UTC(2026, 8, 20, 9);
  const st = new DatabaseSync(path.join(base, "state_5.sqlite"));
  st.exec("CREATE TABLE threads (id TEXT, cwd TEXT, model TEXT, source TEXT, tokens_used INTEGER, created_at INTEGER, updated_at INTEGER)");
  const ins = st.prepare("INSERT INTO threads VALUES (?,?,?,?,?,?,?)");
  ins.run("old-1", "/Users/me/code/site", "gpt-5", "vscode", 1000, T / 1000, T / 1000 + 60);
  ins.run("sub-1", "/Users/me/code/site", "gpt-5", '{"subagent":{"other":"guardian"}}', 10, T / 1000, T / 1000);
  st.close();
  const h = new DatabaseSync(path.join(base, "thread_history_1.sqlite"));
  h.exec("CREATE TABLE thread_items (thread_id TEXT, turn_id TEXT, item_id TEXT, rollout_ordinal INTEGER, created_at_ms INTEGER, item_json TEXT, item_type TEXT)");
  const it = h.prepare("INSERT INTO thread_items VALUES (?,?,?,?,?,?,?)");
  it.run("old-1", "t", "1", 1, T, JSON.stringify({ type: "userMessage", content: [{ type: "text", text: "trouve une formation gratuite" }] }), "userMessage");
  it.run("old-1", "t", "2", 2, T + 5e3, JSON.stringify({ type: "mcpToolCall", server: "codex_app" }), "mcpToolCall");
  it.run("old-1", "t", "3", 3, T + 9e3, JSON.stringify({ type: "agentMessage", text: "Voici trois formations." }), "agentMessage");
  it.run("sub-1", "t", "1", 1, T, JSON.stringify({ type: "userMessage", content: [{ type: "text", text: "review this diff" }] }), "userMessage");
  h.close();
  const a = new Acc();
  const n = await collectCodex(a, { dirs: [], db: base });
  const s = a.finish("GPT");
  assert.equal(+n, 2);
  assert.equal(s.counts.prompts, 1); // the guardian subagent's message is not yours
  assert.equal(s.counts.replies, 1);
  assert.equal(s.counts.toolCalls, 1);
  assert.equal(s.tokens.input, 1010);
});

test("a missing or unreadable Codex database is skipped quietly", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-codex-"));
  fs.writeFileSync(path.join(base, "state_5.sqlite"), "not a database");
  const a = new Acc();
  assert.equal(+(await collectCodex(a, { dirs: [], db: base })), 0);
  assert.equal(+(await collectCodex(a, { dirs: [], db: path.join(base, "nope") })), 0);
});
