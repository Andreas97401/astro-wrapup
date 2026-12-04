// Reads a ChatGPT data export (Settings > Data controls > Export data) or a claude.ai one (Settings > Privacy > Export data).
// Accepts conversations.json, the unzipped folder, or the .zip itself.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parseConversations, ingestConversations } from "./chatgpt-core.mjs";
import { isClaudeAi, ingestClaudeAi } from "./claudeai-core.mjs";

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
  return parseConversations(raw);
}

export function collectChatGPT(acc, file) {
  return ingestConversations(acc, loadExport(file));
}

// Routes an export to the right side: claude.ai goes with Claude, ChatGPT with GPT.
export function collectExport(file, { claude, gpt }) {
  const convs = loadExport(file);
  if (isClaudeAi(convs)) return ingestClaudeAi(claude, convs), "claude";
  return ingestConversations(gpt, convs), "gpt";
}
