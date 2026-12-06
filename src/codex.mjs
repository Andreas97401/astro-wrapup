// Reads OpenAI Codex rollouts (~/.codex/sessions and archived_sessions), locally.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { listFiles } from "./files.mjs";
import { codexFile } from "./codex-core.mjs";
import { projectName } from "./project.mjs";

const codexBase = () => process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
export function codexDirs() {
  const base = codexBase();
  return [path.join(base, "sessions"), path.join(base, "archived_sessions")];
}

// The default run also reads Codex's own databases (~/.codex/state_N.sqlite + thread_history_N.sqlite): the app
// keeps every thread there after its rollout file is gone. Custom dirs read no database unless given.
export async function collectCodex(acc, { dirs, db, onProgress } = {}) {
  if (!dirs) {
    dirs = codexDirs();
    if (db === undefined) db = codexBase();
  }
  const files = dirs.flatMap((d) => listFiles(d, ".jsonl"));
  const seenSessions = new Set();
  let done = 0;
  const skipped = [];
  for (const file of files) {
    const r = codexFile(acc, seenSessions, file);
    try {
      const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
      for await (const line of rl) r.line(line);
    } catch {
      skipped.push(file); // unreadable (owned by root after a sudo run, deleted meanwhile): skip it, keep the rest
    }
    r.end();
    onProgress?.(++done, files.length);
  }
  const fromDb = db ? await codexDb(acc, seenSessions, db) : 0;
  return Object.assign(files.length - skipped.length + fromDb, { skipped });
}

// Newest numbered copy of a database (state_5.sqlite beats state_4.sqlite).
function newest(dir, prefix) {
  let best = null, bestN = -1;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {}
  for (const n of names) {
    const m = n.match(new RegExp(`^${prefix}_(\\d+)\\.sqlite$`));
    if (m && Number(m[1]) > bestN) (bestN = Number(m[1])), (best = path.join(dir, n));
  }
  return best;
}

async function openSqlite(file) {
  // node:sqlite exists from Node 22.5; older Node simply skips the databases. Hide its "experimental" warning.
  const emit = process.emitWarning;
  process.emitWarning = (w, ...rest) => (String(w?.message || w).includes("SQLite") ? undefined : emit.call(process, w, ...rest));
  try {
    const { DatabaseSync } = await import("node:sqlite");
    return new DatabaseSync(file, { readOnly: true });
  } catch {
    return null;
  } finally {
    process.emitWarning = emit;
  }
}

const NOT_PROMPT = /^(<environment_context|<user_instructions|<turn_aborted|# AGENTS\.md|<user_shell_command|## Referenced ChatGPT conversation)/;
const textOf = (content) => (Array.isArray(content) ? content.map((c) => c?.text || "").join("\n") : typeof content === "string" ? content : "");
const json = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

// Threads the rollouts did not cover: prompts, replies, tools from thread_history, tokens from state
// (one total per thread, so the split input/output is unknown: counted as input, marked estimated).
export async function codexDb(acc, seenSessions, base) {
  const stateFile = newest(base, "state"), histFile = newest(base, "thread_history");
  if (!stateFile) return 0;
  const state = await openSqlite(stateFile);
  if (!state) return 0;
  let hist = histFile ? await openSqlite(histFile) : null;
  let n = 0;
  try {
    const threads = state.prepare("SELECT id, cwd, model, source, tokens_used, created_at, updated_at FROM threads").all();
    const items = hist?.prepare("SELECT item_type, created_at_ms, item_json FROM thread_items WHERE thread_id = ? ORDER BY rollout_ordinal");
    for (const t of threads) {
      if (!t.id || seenSessions.has(t.id)) continue;
      seenSessions.add(t.id);
      n++;
      const session = t.id, project = projectName(t.cwd), model = t.model || "";
      const human = !String(t.source || "").includes("subagent");
      for (const it of items ? items.all(t.id) : []) {
        const ts = Number(it.created_at_ms), o = json(it.item_json);
        if (!o || !Number.isFinite(ts)) continue;
        const type = it.item_type || o.type;
        if (type === "userMessage") {
          const text = textOf(o.content).trim();
          if (human && text && !NOT_PROMPT.test(text)) acc.prompt({ ts, session, project, text });
        } else if (type === "agentMessage") acc.reply({ ts, session, project, model, text: o.text || "" });
        else if (type === "commandExecution") acc.tool({ ts, session, project, name: "shell" });
        else if (type === "webSearch") acc.tool({ ts, session, project, name: "web_search" });
        else if (type === "mcpToolCall") acc.tool({ ts, session, project, name: `MCP · ${String(o.server || "mcp").replace(/^mcp__/, "")}` });
        else if (type === "dynamicToolCall") acc.tool({ ts, session, project, name: o.namespace ? `MCP · ${o.namespace}` : o.tool || "tool" });
        else if (type === "fileChange") acc.tool({ ts, session, project, name: "apply_patch" });
        else if (type === "imageGeneration") acc.tool({ ts, session, project, name: "image_gen" });
        else if (type === "contextCompaction") acc.compaction({ ts });
      }
      const tok = Number(t.tokens_used) || 0;
      if (tok > 0) acc.tokens({ ts: Number(t.updated_at || t.created_at) * 1000, model, input: tok, estimated: true });
    }
  } catch {
    // An unknown schema (newer Codex) must not cost the rest of the run.
  } finally {
    state.close();
    hist?.close();
  }
  return n;
}
