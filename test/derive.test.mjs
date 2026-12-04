import { test } from "node:test";
import assert from "node:assert/strict";
import { derive, merge, savings, DAY } from "../src/derive.mjs";
import { render } from "../src/render.mjs";
import { demoStats } from "../src/demo.mjs";

const NOW = new Date(2026, 11, 4).getTime();
function stats({ days, perDay = 10, agents = 0, toolCalls = 0, hour = 11, cost = 0, from = NOW - 300 * DAY }) {
  const daily = {}, hours = Array(24).fill(0);
  let prompts = 0;
  for (const d of days) {
    const dt = new Date(from + d * DAY);
    daily[`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`] = perDay;
    hours[hour] += perDay;
    prompts += perDay;
  }
  return {
    first: from + Math.min(...days) * DAY, last: from + Math.max(...days) * DAY, costUSD: cost, activeMinutes: 600, sessions: 10,
    daily, hours, weekdays: Array(7).fill(0), tokens: { input: 0, output: 1e6, cacheRead: 0, cacheWrite: 0, total: 1e6 },
    counts: { prompts, agents, toolCalls, interrupts: 0, polite: 0, weekend: 0, promptChars: prompts * 200, afterMidnight: 0 },
  };
}
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);

test("streak, record month and persona", () => {
  const s = stats({ days: [...range(0, 30), ...range(100, 105), ...range(200, 210)], agents: 0 });
  const d = derive(s, NOW);
  assert.equal(d.streak.n, 30);
  assert.equal(d.persona, "machine");
  assert.ok(d.record.times >= 1.3);
  const busy = derive(stats({ days: range(0, 20), agents: 80 }), NOW);
  assert.equal(busy.persona, "conductor");
});

test("short history is flagged so the copy says 'last month'", () => {
  const recent = stats({ days: range(0, 25), from: NOW - 26 * DAY });
  assert.equal(derive(recent, NOW).coverage.short, true);
  assert.equal(derive(stats({ days: range(0, 25) }), NOW).coverage.short, false);
});

test("savings pick the biggest plan the usage beats", () => {
  assert.deepEqual(savings(2400, 61), { plan: "Max 20x", price: 200, paid: 401, saved: 1999, times: 6 });
  assert.equal(savings(150, 30).plan, "Max 5x");
  assert.equal(savings(10, 30).saved, 0);
  assert.equal(savings(0, 30), null);
});

test("merge keeps the best story moments from both sources", () => {
  const c = demoStats(2026, "claude"), g = demoStats(2026, "gpt");
  const m = merge(c, g);
  assert.equal(m.boss.count, Math.max(c.boss.count, g.boss.count));
  assert.equal(m.shortAsk.replyWords, Math.max(c.shortAsk.replyWords, g.shortAsk.replyWords));
  assert.equal(m.style.qc, c.style.qc + g.style.qc);
  assert.equal(m.counts.prompts, c.counts.prompts + g.counts.prompts);
});

test("render inlines the derive module without export keywords", () => {
  const html = render({ year: 2026, lang: "fr", source: "claude", sources: { claude: demoStats(2026, "claude"), gpt: null } });
  assert.ok(html.includes("function derive(S"));
  assert.ok(!/^export /m.test(html));
  assert.ok(!html.includes("/*__DERIVE__*/"));
});
