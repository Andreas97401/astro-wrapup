// Same fixtures as the reader tests in wrapup.test.mjs, shared by the browser tests.
export const T0 = new Date(2026, 4, 10, 23, 30).getTime();
export const iso = (min) => new Date(T0 + min * 60e3).toISOString();
export const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join("\n") + "\n";

const base = { sessionId: "abc", cwd: "/Users/me/code/shop/.claude/worktrees/w1" };
export const claudeRows = [
  { type: "api-request-blob", message: { role: "user", content: "ignored" } },
  { ...base, type: "user", uuid: "u1", timestamp: iso(0), origin: { kind: "human" }, message: { role: "user", content: "add a cart page please" } },
  { ...base, type: "assistant", uuid: "a1", requestId: "r1", timestamp: iso(1), message: { id: "m1", model: "claude-opus-5-5", content: [{ type: "text", text: "On it." }], usage: { input_tokens: 10, output_tokens: 5 } } },
  { ...base, type: "assistant", uuid: "a2", requestId: "r1", timestamp: iso(1), message: { id: "m1", model: "claude-opus-5-5", content: [{ type: "tool_use", id: "t1", name: "Bash" }], usage: { input_tokens: 10, output_tokens: 50000 } } },
  { ...base, type: "user", uuid: "u2", timestamp: iso(2), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "[Request interrupted by user for tool use]" }] } },
  { ...base, type: "user", uuid: "u3", timestamp: iso(3), message: { role: "user", content: "<command-message>review</command-message>\n<command-name>/review</command-name>" } },
  { ...base, type: "user", uuid: "u4", timestamp: iso(4), origin: { kind: "task-notification" }, message: { role: "user", content: "background task done" } },
  { ...base, type: "user", uuid: "u5", timestamp: iso(5), entrypoint: "sdk-cli", message: { role: "user", content: "scripted run" } },
  { ...base, type: "system", subtype: "compact_boundary", timestamp: iso(6) },
  { ...base, type: "user", uuid: "u1", timestamp: iso(0), message: { role: "user", content: "add a cart page please" } },
];

export const codexRows = [
  { timestamp: iso(0), type: "session_meta", payload: { id: "sess-1", cwd: "/home/me/api" } },
  { timestamp: iso(0), type: "turn_context", payload: { model: "gpt-6.2" } },
  { timestamp: iso(0), type: "event_msg", payload: { type: "item_completed", item: { type: "UserMessage", content: [{ type: "text", text: "write tests for the parser" }] } } },
  { timestamp: iso(1), type: "response_item", payload: { type: "function_call", name: "shell" } },
  { timestamp: iso(1), type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 100, cached_input_tokens: 60, output_tokens: 20 } } } },
  { timestamp: iso(2), type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "Done" }] } },
  { timestamp: iso(2), type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 300, cached_input_tokens: 200, output_tokens: 50 } } } },
];

export const chatgptConvs = [{ id: "c1", title: "Trip", mapping: {
  a: { message: { author: { role: "user" }, create_time: T0 / 1000, content: { parts: ["plan a trip to Lisbon, thanks"] } } },
  b: { message: { author: { role: "assistant" }, create_time: T0 / 1000 + 5, metadata: { model_slug: "gpt-5" }, content: { parts: ["Here is a plan."] } } },
} }];

// Hand-built zip (no library): entries = [{ name, data: Uint8Array, method: 0|8, deflated?: Uint8Array }]
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

export function makeZip(entries) {
  const enc = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const body = e.method === 8 ? e.deflated : e.data;
    const crc = crc32(e.data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(8, e.method, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, body.length, true);
    lh.setUint32(22, e.data.length, true);
    lh.setUint16(26, name.length, true);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(10, e.method, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, body.length, true);
    ch.setUint32(24, e.data.length, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    locals.push(new Uint8Array(lh.buffer), name, body);
    centrals.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const cdSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((n, b) => n + b.length, 0));
  let p = 0;
  for (const b of parts) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}
