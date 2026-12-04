import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { readZipEntry, zipEntries } from "../src/unzip.mjs";
import { makeZip } from "./fixtures/rows.mjs";

const enc = new TextEncoder();

function sample() {
  const big = enc.encode(JSON.stringify([{ id: "x", text: "é ✦ ".repeat(5000) }]));
  return {
    big,
    zip: makeZip([
      { name: "hello.txt", method: 0, data: enc.encode("hello stored") },
      { name: "export/conversations.json", method: 8, data: big, deflated: zlib.deflateRawSync(big) },
    ]),
  };
}

test("unzip lists entries and reads stored and deflated ones", async () => {
  const { zip, big } = sample();
  const list = await zipEntries(zip);
  assert.deepEqual(list.map((e) => [e.name, e.method]), [["hello.txt", 0], ["export/conversations.json", 8]]);
  assert.equal(await readZipEntry(zip, "hello.txt"), "hello stored");
  assert.equal(await readZipEntry(new Blob([zip]), "conversations.json"), new TextDecoder().decode(big));
  assert.equal(await readZipEntry(zip.buffer, /\.json$/), new TextDecoder().decode(big));
  assert.equal(await readZipEntry(zip, "missing.json"), null);
});

test("unzip rejects something that is not a zip", async () => {
  await assert.rejects(readZipEntry(enc.encode("not a zip at all"), "x"), /Not a zip/);
});
