// Reads Claude Code transcripts (~/.claude/projects/**/*.jsonl), locally.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { listFiles, projectName } from "./files.mjs";

export function claudeDirs() {
  const base = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
  return [path.join(base, "projects")];
}

const SKIP_PREFIX = ['{"type":"api-', '{"type":"file-history', '{"type":"bridge', '{"type":"tools-used', '{"type":"ai-title'];
const NOT_PROMPT = /^(<local-command|<command-message|Caveat:|<bash-|<task-notification|<system-reminder|<user-memory|This session is being continued)/;

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.filter((b) => b && b.type === "text").map((b) => b.text || "").join("\n");
}

export async function collectClaude(acc, { dirs = claudeDirs(), onProgress } = {}) {
  const files = dirs.flatMap((d) => listFiles(d, ".jsonl"));
  const seenMsg = new Set();
  const seenUser = new Set();
  const seenTool = new Set();
  let done = 0;
  for (const file of files) {
    await readFile(file, acc, { seenMsg, seenUser, seenTool });
    onProgress?.(++done, files.length);
  }
  return files.length;
}

async function readFile(file, acc, seen) {
  let pend = null;
  const flush = () => {
    if (!pend || seen.seenMsg.has(pend.key)) return (pend = null);
    seen.seenMsg.add(pend.key);
    const u = pend.usage || {};
    acc.reply({ ts: pend.ts, session: pend.session, project: pend.project, model: pend.model, text: pend.text });
    acc.tokens({
      ts: pend.ts,
      model: pend.model,
      input: u.input_tokens || 0,
      output: u.output_tokens || 0,
      cacheRead: u.cache_read_input_tokens || 0,
      cacheWrite: u.cache_creation_input_tokens || 0,
    });
    pend = null;
  };
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line || SKIP_PREFIX.some((p) => line.startsWith(p))) continue;
    const isUser = line.includes('"type":"user"');
    const isAsst = line.includes('"type":"assistant"');
    const isCompact = line.includes('"compact_boundary"');
    if (!isUser && !isAsst && !isCompact) continue;
    // Tool results are the bulk of the bytes; only an interruption inside one matters.
    if (isUser && !isAsst && line.includes('"tool_result"') && !line.includes("Request interrupted by user")) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    const ts = Date.parse(o.timestamp);
    const session = o.sessionId || o.session_id || file;
    const project = projectName(o.cwd);

    if (o.type === "system" && o.subtype === "compact_boundary") {
      acc.compaction({ ts });
      continue;
    }

    if (o.type === "assistant" && o.message) {
      const m = o.message;
      const key = (m.id || o.uuid) + ":" + (o.requestId || "");
      if (pend && pend.key !== key) flush();
      if (!pend) pend = { key, ts, session, project, model: m.model, usage: { ...(m.usage || {}) }, text: "" };
      else if (m.usage) {
        for (const k of ["input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"]) {
          pend.usage[k] = Math.max(pend.usage?.[k] || 0, m.usage[k] || 0);
        }
      }
      for (const b of Array.isArray(m.content) ? m.content : []) {
        if (b.type === "text" && b.text) pend.text += b.text + "\n";
        if (b.type === "tool_use" && b.id && !seen.seenTool.has(b.id)) {
          seen.seenTool.add(b.id);
          acc.tool({ ts, session, project, name: toolName(b.name) });
        }
      }
      continue;
    }

    if (o.type === "user" && o.message) {
      flush();
      if (o.isSidechain || o.isMeta || o.isCompactSummary) continue;
      if (o.uuid) {
        if (seen.seenUser.has(o.uuid)) continue;
        seen.seenUser.add(o.uuid);
      }
      const content = o.message.content;
      const text = textOf(content).trim();
      if (text.startsWith("[Request interrupted by user") || (Array.isArray(content) && content.some((b) => b?.type === "tool_result"))) {
        if (line.includes("Request interrupted by user")) acc.interrupt({ ts });
        continue;
      }
      if (o.origin?.kind && o.origin.kind !== "human") continue;
      if (o.promptSource === "system") continue;
      const cmd = text.startsWith("<command-") && text.match(/<command-name>\/?([^<\s]+)/);
      if (cmd) {
        acc.slashCommand({ ts, session, project, name: "/" + cmd[1] });
        continue;
      }
      if (!text || NOT_PROMPT.test(text)) continue;
      if (o.entrypoint === "sdk-cli") {
        acc.automated({ ts });
        continue;
      }
      acc.prompt({ ts, session, project, text });
    }
  }
  flush();
}

export function toolName(name = "") {
  if (name.startsWith("mcp__")) {
    const server = name.split("__")[1] || "mcp";
    return "MCP · " + (server.length > 20 ? server.slice(0, 8) + "…" : server);
  }
  if (name === "Task") return "Agent";
  return name;
}
