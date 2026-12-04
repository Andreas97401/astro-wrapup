// Claude Code transcript parsing, line by line. Pure (no node: imports): used by the CLI and the browser.
import { projectName } from "./project.mjs";

const SKIP_PREFIX = ['{"type":"api-', '{"type":"file-history', '{"type":"bridge', '{"type":"tools-used', '{"type":"ai-title'];
const NOT_PROMPT = /^(<local-command|<command-message|Caveat:|<bash-|<task-notification|<system-reminder|<user-memory|This session is being continued)/;

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.filter((b) => b && b.type === "text").map((b) => b.text || "").join("\n");
}

export function toolName(name = "") {
  if (name.startsWith("mcp__")) {
    const server = name.split("__")[1] || "mcp";
    return "MCP · " + (server.length > 20 ? server.slice(0, 8) + "…" : server);
  }
  if (name === "Task") return "Agent";
  return name;
}

// Dedupe state shared by every file of one run (resumed sessions repeat messages across files).
export function claudeSeen() {
  return { seenMsg: new Set(), seenUser: new Set(), seenTool: new Set() };
}

// One transcript file: feed it every line, then call end().
export function claudeFile(acc, seen, file) {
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

  function line(line) {
    if (!line || SKIP_PREFIX.some((p) => line.startsWith(p))) return;
    const isUser = line.includes('"type":"user"');
    const isAsst = line.includes('"type":"assistant"');
    const isCompact = line.includes('"compact_boundary"');
    if (!isUser && !isAsst && !isCompact) return;
    // Tool results are the bulk of the bytes; only an interruption inside one matters.
    if (isUser && !isAsst && line.includes('"tool_result"') && !line.includes("Request interrupted by user")) return;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      return;
    }
    const ts = Date.parse(o.timestamp);
    const session = o.sessionId || o.session_id || file;
    const project = projectName(o.cwd);

    if (o.type === "system" && o.subtype === "compact_boundary") {
      acc.compaction({ ts });
      return;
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
      return;
    }

    if (o.type === "user" && o.message) {
      flush();
      if (o.isSidechain || o.isMeta || o.isCompactSummary) return;
      if (o.uuid) {
        if (seen.seenUser.has(o.uuid)) return;
        seen.seenUser.add(o.uuid);
      }
      const content = o.message.content;
      const text = textOf(content).trim();
      if (text.startsWith("[Request interrupted by user") || (Array.isArray(content) && content.some((b) => b?.type === "tool_result"))) {
        if (line.includes("Request interrupted by user")) acc.interrupt({ ts });
        return;
      }
      if (o.origin?.kind && o.origin.kind !== "human") return;
      if (o.promptSource === "system") return;
      const cmd = text.startsWith("<command-") && text.match(/<command-name>\/?([^<\s]+)/);
      if (cmd) {
        acc.slashCommand({ ts, session, project, name: "/" + cmd[1] });
        return;
      }
      if (!text || NOT_PROMPT.test(text)) return;
      if (o.entrypoint === "sdk-cli") {
        acc.automated({ ts });
        return;
      }
      acc.prompt({ ts, session, project, text });
    }
  }

  return { line, end: flush };
}
