// Reads OpenAI Codex rollouts (~/.codex/sessions and archived_sessions), locally.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { listFiles } from "./files.mjs";
import { codexFile } from "./codex-core.mjs";

export function codexDirs() {
  const base = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
  return [path.join(base, "sessions"), path.join(base, "archived_sessions")];
}

export async function collectCodex(acc, { dirs = codexDirs(), onProgress } = {}) {
  const files = dirs.flatMap((d) => listFiles(d, ".jsonl"));
  const seenSessions = new Set();
  let done = 0;
  for (const file of files) {
    const r = codexFile(acc, seenSessions, file);
    const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
    for await (const line of rl) r.line(line);
    r.end();
    onProgress?.(++done, files.length);
  }
  return files.length;
}
