import { test } from "node:test";
import assert from "node:assert/strict";
import { Acc, mask } from "../src/acc.mjs";
import { anonymize } from "../src/render.mjs";

const T0 = new Date(2026, 2, 1, 10).getTime();
const min = (m) => T0 + m * 60e3;

test("mask hides emails, links, keys, paths and long numbers", () => {
  const out = mask("mail me at jo@acme.io, see https://x.y/z, key sk-ant-abcdefghijklmnop1234, file /Users/jo/secret/app.js, card 4111 1111 1111 1111");
  for (const bad of ["jo@acme.io", "https://", "sk-ant", "/Users/jo", "4111"]) assert.ok(!out.includes(bad), bad);
  assert.ok(mask("a ".repeat(200)).length <= 140);
});

test("portal, boss fight, short ask, season 2 and style", () => {
  const a = new Acc();
  a.prompt({ ts: min(0), session: "big", project: "shop", text: "build me a checkout page with stripe" });
  for (let i = 1; i <= 6; i++) a.prompt({ ts: min(i * 2), session: "big", project: "shop", text: i <= 4 ? "non, recommence" : "fais-moi un tableau et vérifie les tests" });
  a.prompt({ ts: min(20), session: "s2", project: "shop", text: "explain monads quickly" });
  a.reply({ ts: min(21), session: "s2", project: "shop", text: "word ".repeat(600) });
  a.prompt({ ts: min(22), session: "s2", project: "shop", text: "thanks" });
  a.prompt({ ts: min(60 * 24 * 80), session: "s3", project: "shop", text: "back on this project after the summer" });
  const s = a.finish("Claude");
  assert.equal(s.portal.text, "build me a checkout page with stripe");
  assert.equal(s.portal.prompts, 7);
  assert.equal(s.boss.count, 4);
  assert.equal(s.shortAsk.words, 3);
  assert.equal(s.shortAsk.replyWords, 600);
  assert.equal(s.season.project, "shop");
  assert.ok(s.season.days >= 79);
  assert.equal(s.style.formats.table, 2);
  assert.equal(s.style.qc, 2);
  const anon = anonymize(s);
  assert.equal(anon.portal.text, null);
  assert.equal(anon.shortAsk.text, null);
  assert.deepEqual(anon.style.phrases, []);
});

test("active time does not depend on the order events arrive in", () => {
  const evs = [0, 5, 9, 14, 200, 204].map((m) => ({ ts: min(m), session: "s", project: "p", text: "go on with the work" }));
  const a = new Acc(), b = new Acc();
  evs.forEach((e) => a.prompt(e));
  [...evs].reverse().forEach((e) => b.prompt(e));
  assert.equal(a.finish("x").activeMinutes, 19);
  assert.equal(b.finish("x").activeMinutes, 19);
});
