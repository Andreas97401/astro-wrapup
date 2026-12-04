// claude.ai data export (Settings > Privacy > Export data): conversations.json with chat_messages.
// Pure (no node: imports): used by the CLI and the browser. Lenient, since the format is not documented.
import { toolName } from "./claude-core.mjs";

export const isClaudeAi = (convs) => Array.isArray(convs) && convs.some((c) => c && Array.isArray(c.chat_messages));

const tsOf = (m) => Date.parse(m.created_at || m.updated_at || m.content?.[0]?.start_timestamp || "") || 0;
const textOf = (m) => {
  if (typeof m.text === "string" && m.text.trim()) return m.text;
  return (m.content || []).filter((c) => c?.type === "text" && typeof c.text === "string").map((c) => c.text).join("\n");
};

export function ingestClaudeAi(acc, convs) {
  let n = 0;
  for (const conv of convs) {
    if (!Array.isArray(conv?.chat_messages)) continue;
    n++;
    const session = "claudeai:" + (conv.uuid || conv.name || n);
    const msgs = conv.chat_messages.filter(tsOf).sort((a, b) => tsOf(a) - tsOf(b));
    for (const m of msgs) {
      const ts = tsOf(m), text = textOf(m), est = Math.ceil(text.length / 4);
      if (m.sender === "human" || m.sender === "user") {
        if (!text.trim()) continue;
        acc.prompt({ ts, session, project: null, text });
        acc.tokens({ ts, model: "", input: est, estimated: true });
      } else if (m.sender === "assistant") {
        for (const c of m.content || []) if (c?.type === "tool_use" && c.name) acc.tool({ ts, session, project: null, name: toolName(c.name) });
        if (!text.trim()) continue;
        acc.reply({ ts, session, project: null, model: "", text });
        acc.tokens({ ts, model: "", output: est, estimated: true });
      }
    }
  }
  return n;
}
