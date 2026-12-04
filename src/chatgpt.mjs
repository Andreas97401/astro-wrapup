// Reads a ChatGPT data export (Settings > Data controls > Export data) or a claude.ai one (Settings > Privacy > Export data).
// Accepts conversations.json, the unzipped folder, or the .zip itself. Pure Node (no unzip binary), so it works on Windows too.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { parseConversations, ingestConversations } from "./chatgpt-core.mjs";
import { isClaudeAi, ingestClaudeAi } from "./claudeai-core.mjs";
import { zipEntries } from "./unzip.mjs";

// conversations.json, or the numbered parts a big export is split into (conversations-000.json, ...)
const PART = /(^|[\\/])conversations[^\\/]*\.json$/i;
const MAX_STRING = 0x1fffffe8; // the longest string Node can build (about 512 MB)

function text(buf, name) {
  if (buf.length > MAX_STRING) throw new Error(`${name} is too large to read (${Math.round(buf.length / 2 ** 20)} MB).`);
  return buf.toString("utf8");
}

function isZip(p) {
  const fd = fs.openSync(p, "r"), b = Buffer.alloc(4);
  try { fs.readSync(fd, b, 0, 4, 0); } finally { fs.closeSync(fd); }
  return b.toString("latin1") === "PK\u0003\u0004";
}

function zipParts(p) {
  const buf = fs.readFileSync(p);
  return zipEntries(buf).catch(() => { throw new Error("This file is not a readable zip (download it again?)."); }).then((entries) => {
    const parts = entries.filter((e) => !e.name.endsWith("/") && PART.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));
    if (!parts.length) throw new Error("No conversations.json in this zip.");
    return parts.map((e) => {
      if (e.flags & 1) throw new Error("This zip is encrypted.");
      if (buf.readUInt32LE(e.offset) !== 0x04034b50) throw new Error("This zip is damaged (download it again?).");
      const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
      const data = buf.subarray(start, start + e.compressedSize);
      if (e.method === 0) return text(data, e.name);
      if (e.method === 8) return text(zlib.inflateRawSync(data), e.name);
      throw new Error(`Unsupported zip compression (${e.method}).`);
    });
  });
}

export async function loadExport(p) {
  const st = fs.statSync(p);
  let raws;
  if (st.isDirectory()) {
    const parts = fs.readdirSync(p).filter((f) => PART.test(f)).sort();
    if (!parts.length) throw new Error("No conversations.json in this folder.");
    raws = parts.map((f) => text(fs.readFileSync(path.join(p, f)), f));
  } else if (/\.zip$/i.test(p) || isZip(p)) raws = await zipParts(p);
  else raws = [text(fs.readFileSync(p), path.basename(p))];
  return raws.flatMap((r) => parseConversations(r));
}

export async function collectChatGPT(acc, file) {
  return ingestConversations(acc, await loadExport(file));
}

// Routes an export to the right side: claude.ai goes with Claude, ChatGPT with GPT.
export async function collectExport(file, { claude, gpt }) {
  const convs = await loadExport(file);
  if (isClaudeAi(convs)) return ingestClaudeAi(claude, convs), "claude";
  return ingestConversations(gpt, convs), "gpt";
}
