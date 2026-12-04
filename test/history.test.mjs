import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Acc } from "../src/acc.mjs";
import { collectClaude } from "../src/claude.mjs";
import { wrapFromFiles, detectKind } from "../src/web.mjs";
import { jsonl, claudeRows } from "./fixtures/rows.mjs";

const T = Date.UTC(2026, 3, 10, 9); // April: transcripts long gone
const history = [
  { display: "build me a landing page please", pastedContents: {}, timestamp: T, project: "/Users/me/code/site", sessionId: "old-1" },
  { display: "/clear", pastedContents: {}, timestamp: T + 60e3, project: "/Users/me/code/site", sessionId: "old-1" },
  { display: "add a cart page please", pastedContents: {}, timestamp: Date.parse(claudeRows.find((r) => r.type === "user").timestamp), project: "/Users/me/code/shop", sessionId: "abc" },
];

test("history.jsonl brings back old months and skips sessions the transcripts cover", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-"));
  fs.mkdirSync(path.join(dir, "projects", "p"), { recursive: true });
  fs.writeFileSync(path.join(dir, "projects", "p", "abc.jsonl"), jsonl(claudeRows));
  fs.writeFileSync(path.join(dir, "history.jsonl"), jsonl(history));
  const a = new Acc();
  await collectClaude(a, { dirs: [path.join(dir, "projects")], history: path.join(dir, "history.jsonl") });
  const s = a.finish("Claude");
  assert.equal(s.counts.prompts, 2); // 1 from the transcript + 1 from April, the duplicate of "abc" is skipped
  assert.ok(s.projects.some((p) => p.name === "site"));
  assert.ok(s.slash.some((x) => x.name === "/clear"));
});

test("browser: history.jsonl is recognised and merged the same way", { skip: typeof File !== "function" }, async () => {
  const h = new File([jsonl(history)], "history.jsonl");
  assert.equal(await detectKind(h), "history");
  const res = await wrapFromFiles([h, new File([jsonl(claudeRows)], "abc.jsonl")], { all: true });
  assert.equal(res.claude.counts.prompts, 2);
});
