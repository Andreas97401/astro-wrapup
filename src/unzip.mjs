// Minimal zip reader. Pure (no node: imports): runs in browsers and Node 18+.
// Reads the central directory, supports stored (0) and deflate (8) entries and ZIP64 sizes.
// Only the bytes of the requested entry are read, so a large export never sits in memory twice.

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const u64 = (b, o) => u32(b, o) + u32(b, o + 4) * 2 ** 32;
const MAX16 = 0xffff;
const MAX32 = 0xffffffff;

function toBlob(src) {
  if (typeof Blob !== "undefined" && src instanceof Blob) return src;
  if (src instanceof ArrayBuffer || ArrayBuffer.isView(src)) return new Blob([src]);
  throw new TypeError("readZipEntry expects a Blob, File, ArrayBuffer or Uint8Array");
}

async function bytesAt(blob, start, end) {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

// Lists entries: [{ name, method, flags, compressedSize, size, offset }]
export async function zipEntries(src) {
  const blob = toBlob(src);
  const tailStart = Math.max(0, blob.size - (22 + 65535 + 20));
  const tail = await bytesAt(blob, tailStart, blob.size);
  let e = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tail, i) === 0x06054b50) {
      e = i;
      break;
    }
  }
  if (e < 0) throw new Error("Not a zip file");
  let count = u16(tail, e + 10);
  let cdSize = u32(tail, e + 12);
  let cdOffset = u32(tail, e + 16);
  if (count === MAX16 || cdSize === MAX32 || cdOffset === MAX32) {
    const loc = e - 20;
    if (loc < 0 || u32(tail, loc) !== 0x07064b50) throw new Error("Broken ZIP64 archive");
    const recOffset = u64(tail, loc + 8);
    const rec = await bytesAt(blob, recOffset, recOffset + 56);
    if (u32(rec, 0) !== 0x06064b50) throw new Error("Broken ZIP64 archive");
    count = u64(rec, 32);
    cdSize = u64(rec, 40);
    cdOffset = u64(rec, 48);
  }
  const cd = await bytesAt(blob, cdOffset, cdOffset + cdSize);
  const dec = new TextDecoder();
  const out = [];
  for (let p = 0, n = 0; n < count && p + 46 <= cd.length; n++) {
    if (u32(cd, p) !== 0x02014b50) throw new Error("Broken zip central directory");
    const flags = u16(cd, p + 8);
    const method = u16(cd, p + 10);
    let compressedSize = u32(cd, p + 20);
    let size = u32(cd, p + 24);
    const nameLen = u16(cd, p + 28);
    const extraLen = u16(cd, p + 30);
    const commentLen = u16(cd, p + 32);
    let offset = u32(cd, p + 42);
    const name = dec.decode(cd.subarray(p + 46, p + 46 + nameLen));
    // ZIP64 extra field: only the values that overflowed are present, in this order.
    for (let x = p + 46 + nameLen, xe = x + extraLen; x + 4 <= xe; ) {
      const id = u16(cd, x);
      const len = u16(cd, x + 2);
      if (id === 0x0001) {
        let q = x + 4;
        if (size === MAX32) {
          size = u64(cd, q);
          q += 8;
        }
        if (compressedSize === MAX32) {
          compressedSize = u64(cd, q);
          q += 8;
        }
        if (offset === MAX32) offset = u64(cd, q);
      }
      x += 4 + len;
    }
    out.push({ name, method, flags, compressedSize, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function matcherOf(m) {
  if (typeof m === "function") return m;
  if (m instanceof RegExp) return (name) => m.test(name);
  return (name) => name === m || name.endsWith("/" + m);
}

// Bytes of one entry as a ReadableStream (already inflated), or null if no entry matches.
export async function zipEntryStream(src, nameMatcher) {
  const blob = toBlob(src);
  const match = matcherOf(nameMatcher);
  const entry = (await zipEntries(blob)).find((x) => !x.name.endsWith("/") && match(x.name));
  if (!entry) return null;
  if (entry.flags & 1) throw new Error(`Encrypted zip entry: ${entry.name}`);
  if (entry.size > MAX_TEXT) throw new Error("TOO_BIG");
  const head = await bytesAt(blob, entry.offset, entry.offset + 30);
  if (u32(head, 0) !== 0x04034b50) throw new Error("Broken zip local header");
  const start = entry.offset + 30 + u16(head, 26) + u16(head, 28);
  const data = blob.slice(start, start + entry.compressedSize).stream();
  if (entry.method === 0) return data;
  if (entry.method === 8) {
    if (typeof DecompressionStream === "undefined") throw new Error("OLD_BROWSER");
    try { return data.pipeThrough(new DecompressionStream("deflate-raw")); } catch { throw new Error("OLD_BROWSER"); } // Safari < 16.4
  }
  throw new Error(`Unsupported zip compression method ${entry.method} for ${entry.name}`);
}

const MAX_TEXT = 450 * 2 ** 20; // past ~512 MB a browser cannot hold the text as one string

// Texts of every entry whose name matches (a big export is split in numbered parts), in name order.
export async function readZipEntries(src, nameMatcher) {
  const blob = toBlob(src);
  const match = matcherOf(nameMatcher);
  const names = (await zipEntries(blob)).filter((x) => !x.name.endsWith("/") && match(x.name)).map((x) => x.name).sort();
  const out = [];
  for (const n of names) out.push(await readZipEntry(blob, n));
  return out;
}

// Text of the first entry whose name matches (exact name, "dir/name" suffix, RegExp or function), or null.
export async function readZipEntry(src, nameMatcher) {
  const stream = await zipEntryStream(src, nameMatcher);
  if (!stream) return null;
  let text = "";
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    text += value;
  }
  return text;
}
