// Reads Claude Code transcripts (~/.claude/projects/**/*.jsonl), locally.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { listFiles } from "./files.mjs";
import { claudeSeen, claudeFile } from "./claude-core.mjs";
export { toolName } from "./claude-core.mjs";

export function claudeDirs() {
  const base = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
  return [path.join(base, "projects")];
}

export async function collectClaude(acc, { dirs = claudeDirs(), onProgress } = {}) {
  const files = dirs.flatMap((d) => listFiles(d, ".jsonl"));
  const seen = claudeSeen();
  let done = 0;
  for (const file of files) {
    const r = claudeFile(acc, seen, file);
    const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
    for await (const line of rl) r.line(line);
    r.end();
    onProgress?.(++done, files.length);
  }
  return files.length;
}
