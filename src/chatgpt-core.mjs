// ChatGPT export parsing. Pure (no node: imports): used by the CLI and the browser.

export function parseConversations(raw) {
  const data = JSON.parse(String(raw).replace(/^\uFEFF/, "")); // some editors save JSON with a BOM
  if (!Array.isArray(data)) throw new Error("This does not look like a conversations.json export");
  return data;
}

export function ingestConversations(acc, convs) {
  for (const conv of convs) {
    const session = "chatgpt:" + (conv.id || conv.conversation_id || conv.title);
    const nodes = Object.values(conv.mapping || {})
      .map((n) => n.message)
      .filter((m) => m && m.create_time)
      .sort((a, b) => a.create_time - b.create_time);
    for (const m of nodes) {
      const ts = Math.round(m.create_time * 1000);
      const role = m.author?.role;
      const parts = m.content?.parts || [];
      const text = parts.filter((x) => typeof x === "string").join("\n");
      const est = Math.ceil(text.length / 4);
      if (role === "user") {
        if (m.metadata?.is_visually_hidden_from_conversation || !text.trim()) continue;
        acc.prompt({ ts, session, project: null, text });
        acc.tokens({ ts, model: "", input: est, estimated: true });
      } else if (role === "assistant") {
        if (m.recipient && m.recipient !== "all") {
          acc.tool({ ts, session, project: null, name: m.recipient.split(".")[0] });
          continue;
        }
        if (!text.trim()) continue;
        const model = m.metadata?.model_slug || "";
        acc.reply({ ts, session, project: null, model, text });
        acc.tokens({ ts, model, output: est, estimated: true });
      }
    }
  }
  return convs.length;
}
