// Codex rollout parsing, line by line. Pure (no node: imports): used by the CLI and the browser.
import { projectName } from "./project.mjs";

// Text Codex adds to a message by itself, not typed by you (context, instructions, a ChatGPT conversation it attached).
const NOT_PROMPT = /^(<environment_context|<user_instructions|<turn_aborted|# AGENTS\.md|<user_shell_command|## Referenced ChatGPT conversation)/;

function joinText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((c) => (typeof c === "string" ? c : c?.text || "")).filter((t) => !NOT_PROMPT.test(t.trim())).join("\n");
}

// One rollout file: feed it every line, then call end(). seenSessions dedupes copies across
// sessions/ and archived_sessions/ (first file wins).
export function codexFile(acc, seenSessions, file) {
  let session = file;
  let cwd = null;
  let model = "";
  let lastTotals = null;
  let lastTs = NaN;
  const promptsNew = [];
  const promptsOld = [];
  const replies = [];
  const agentMsgs = [];
  const tools = [];

  function line(line) {
    if (!line) return;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      return;
    }
    if (!o || typeof o !== "object") return;
    const ts = Date.parse(o.timestamp);
    if (Number.isFinite(ts)) lastTs = ts;
    const p = o.payload || {};
    if (o.type === "session_meta") {
      session = p.id || p.session_id || session;
      cwd = p.cwd || cwd;
    } else if (o.type === "turn_context") {
      if (p.model) model = p.model;
      cwd = p.cwd || cwd;
    } else if (o.type === "event_msg") {
      if (p.type === "user_message" && p.message) promptsOld.push({ ts, text: String(p.message) });
      else if (p.type === "agent_message" && p.message) agentMsgs.push({ ts, text: String(p.message) });
      else if (p.type === "token_count" && p.info?.total_token_usage) lastTotals = p.info.total_token_usage;
      else if (p.type === "turn_aborted") acc.interrupt({ ts });
      else if (p.type === "context_compacted") acc.compaction({ ts });
      else if (p.type === "item_completed" && p.item?.type === "UserMessage") {
        promptsNew.push({ ts, text: joinText(p.item.content) });
      } else if (p.type === "thread_settings_applied" && p.thread_settings?.model) model = p.thread_settings.model;
    } else if (o.type === "response_item") {
      if (p.type === "message" && p.role === "assistant") replies.push({ ts, text: joinText(p.content) });
      else if (p.type === "function_call" || p.type === "custom_tool_call") {
        tools.push({ ts, name: p.namespace ? `MCP · ${String(p.namespace).replace(/^mcp__/, "")}` : p.name || "tool" });
      } else if (p.type === "local_shell_call") tools.push({ ts, name: "shell" });
      else if (p.type === "web_search_call") tools.push({ ts, name: "web_search" });
    } else if (o.type === "compacted") acc.compaction({ ts });
  }

  function end() {
    if (seenSessions.has(session)) return;
    seenSessions.add(session);
    const project = projectName(cwd);
    const prompts = promptsNew.length ? promptsNew : promptsOld;
    for (const { ts, text } of prompts) {
      const t = text.trim();
      if (!t || NOT_PROMPT.test(t)) continue;
      acc.prompt({ ts, session, project, text: t });
    }
    for (const r of replies.length ? replies : agentMsgs) acc.reply({ ts: r.ts, session, project, model, text: r.text });
    for (const t of tools) acc.tool({ ts: t.ts, session, project, name: t.name });
    if (lastTotals) {
      const cached = lastTotals.cached_input_tokens || 0;
      acc.tokens({
        ts: lastTs,
        model,
        input: Math.max(0, (lastTotals.input_tokens || 0) - cached),
        output: lastTotals.output_tokens || 0,
        cacheRead: cached,
        cacheWrite: lastTotals.cache_write_input_tokens || 0,
      });
    }
  }

  return { line, end };
}
