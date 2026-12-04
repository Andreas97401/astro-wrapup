// Reads a ChatGPT data export (Settings > Data controls > Export data).
// Accepts conversations.json, the unzipped folder, or the .zip itself.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export function loadExport(p) {
  const st = fs.statSync(p);
  let raw;
  if (st.isDirectory()) raw = fs.readFileSync(path.join(p, "conversations.json"), "utf8");
  else if (p.endsWith(".zip")) {
    try {
      raw = execFileSync("unzip", ["-p", p, "conversations.json"], { maxBuffer: 2 ** 31 - 1, encoding: "utf8" });
    } catch {
      throw new Error("Could not read the zip. Unzip it and pass conversations.json instead.");
    }
  } else raw = fs.readFileSync(p, "utf8");
  const data = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error("This does not look like a ChatGPT conversations.json");
  return data;
}

export function collectChatGPT(acc, file) {
  const convs = loadExport(file);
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
