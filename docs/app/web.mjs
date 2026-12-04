// Browser entry: turns files the user drops into the same stats as the CLI. Nothing is uploaded.
// Pure (no node: imports). Runs in browsers and in Node 20+ (File/Blob globals).
import { Acc } from "./acc.mjs";
import { claudeSeen, claudeFile, claudeHistory } from "./claude-core.mjs";
import { codexFile } from "./codex-core.mjs";
import { parseConversations, ingestConversations } from "./chatgpt-core.mjs";
import { isClaudeAi, ingestClaudeAi } from "./claudeai-core.mjs";
import { streamLines } from "./lines.mjs";
import { readZipEntries } from "./unzip.mjs";

const HEAD = 64 * 1024;
const CODEX_TYPES = new Set(["session_meta", "turn_context", "event_msg", "response_item", "compacted"]);
const CLAUDE_TYPES = new Set(["user", "assistant", "system", "summary", "file-history-snapshot", "queue-operation"]);
const CONVERSATIONS = (name) => /(^|\/)conversations[^/]*\.json$/.test(name); // conversations.json, or a numbered part

const pathOf = (f) => f.webkitRelativePath || f.name || "file";
const baseOf = (f) => pathOf(f).split(/[\\/]/).pop().toLowerCase();

// "claude" | "codex" | "chatgpt" | "claudeai" | "zip" | null, decided from the first 64 KB, not the name.
export async function detectKind(file) {
  const head = await file.slice(0, HEAD).text();
  if (head.startsWith("PK\u0003\u0004")) return "zip";
  const t = head.trimStart();
  if (t.startsWith("[")) {
    if (head.includes('"chat_messages"')) return "claudeai";
    return baseOf(file) === "conversations.json" || head.includes('"mapping"') ? "chatgpt" : null;
  }
  if (!t.startsWith("{")) return null;
  const rows = head.split(/\r\n|\r|\n/);
  if (file.size > HEAD) rows.pop(); // last line may be cut
  for (const row of rows.slice(0, 50)) {
    let o;
    try {
      o = JSON.parse(row);
    } catch {
      continue;
    }
    if (!o || typeof o !== "object") continue;
    if (CODEX_TYPES.has(o.type) && o.payload && typeof o.payload === "object") return "codex";
    if (typeof o.display === "string" && "timestamp" in o && !o.type) return "history";
    if (o.sessionId || o.uuid || CLAUDE_TYPES.has(o.type)) return "claude";
  }
  // First lines too long to fit in the head: fall back on markers.
  if (head.includes('"sessionId":"')) return "claude";
  if (head.includes('"payload":') && /"type":"(session_meta|turn_context|event_msg|response_item)"/.test(head)) return "codex";
  return null;
}

async function feedLines(file, reader) {
  for await (const line of streamLines(file.stream())) reader.line(line);
  reader.end();
}

// files: File/Blob objects (with .name, maybe .webkitRelativePath).
// Returns { claude, gpt, found }: claude and gpt are Acc.finish() results or null, built like bin/wrapup.mjs
// (Claude in one Acc, Codex + ChatGPT in another, calendar year unless all).
// found: { claude, codex, chatgpt, claudeai } file counts (claude.ai exports go with Claude), skipped: [names], errors: [{ name, error }].
export async function wrapFromFiles(files, { year = new Date().getFullYear(), all = false, onProgress } = {}) {
  const range = all ? {} : { from: new Date(year, 0, 1).getTime(), to: new Date(year + 1, 0, 1).getTime() - 1 };
  const found = { claude: 0, codex: 0, chatgpt: 0, claudeai: 0, skipped: [], errors: [] };
  const groups = { claude: [], history: [], codex: [], chatgpt: [] };
  const list = [...files].sort((x, y) => (pathOf(x) < pathOf(y) ? -1 : pathOf(x) > pathOf(y) ? 1 : 0));
  for (const f of list) {
    let kind = null;
    try {
      kind = await detectKind(f);
    } catch (e) {
      found.errors.push({ name: pathOf(f), error: String(e?.message || e) });
      continue;
    }
    if (kind === "zip" || kind === "claudeai") kind = "chatgpt"; // exports: Claude or ChatGPT is decided once read
    if (kind) groups[kind].push(f);
    else found.skipped.push(pathOf(f));
  }

  const total = groups.claude.length + groups.history.length + groups.codex.length + groups.chatgpt.length;
  let done = 0;
  const step = () => onProgress?.(++done, total);
  const guard = async (f, kind, fn) => {
    try {
      await fn();
      found[kind]++;
    } catch (e) {
      found.errors.push({ name: pathOf(f), error: String(e?.message || e) });
    }
    step();
  };

  const a = new Acc(range), b = new Acc(range);
  const seen = claudeSeen();
  for (const f of groups.claude) await guard(f, "claude", () => feedLines(f, claudeFile(a, seen, pathOf(f))));
  for (const f of groups.history) await guard(f, "claude", () => feedLines(f, claudeHistory(a, seen)));

  const seenSessions = new Set();
  for (const f of groups.codex) await guard(f, "codex", () => feedLines(f, codexFile(b, seenSessions, pathOf(f))));
  for (const f of groups.chatgpt) {
    let kind = "chatgpt";
    await guard(f, "chatgpt", async () => {
      const head = await f.slice(0, 4).text();
      if (!head.startsWith("PK\u0003\u0004") && f.size > 450 * 2 ** 20) throw new Error("TOO_BIG");
      const raws = head.startsWith("PK\u0003\u0004") ? await readZipEntries(f, CONVERSATIONS) : [await f.text()];
      if (!raws.length) throw new Error("No conversations.json in this zip");
      const convs = raws.flatMap((raw) => parseConversations(raw));
      if (isClaudeAi(convs)) {
        kind = "claudeai";
        ingestClaudeAi(a, convs);
      } else ingestConversations(b, convs);
    });
    if (kind === "claudeai" && found.chatgpt) found.chatgpt--, found.claudeai++;
  }

  return { claude: a.finish("Claude"), gpt: b.finish("GPT"), found };
}
