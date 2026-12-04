// Pure maths behind the slides: merging Claude and GPT, streaks, persona, coverage, savings.
// Imported by the tests, and inlined into the page by render.mjs (the "export " words are stripped).
export const DAY = 864e5;
export const PLANS = [["Max 20x", 200], ["Max 5x", 100], ["Pro", 20]]; // USD per month, public list prices
export const keyToDate = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };

export function mergeTop(a = [], b = [], key = "count") {
  const m = new Map();
  for (const x of [...a, ...b]) {
    const cur = m.get(x.name) || { ...x, [key]: 0 };
    cur[key] += x[key] || 0;
    if (x.minutes) cur.minutes = (cur.minutes || 0) + (m.has(x.name) ? x.minutes : 0);
    m.set(x.name, cur);
  }
  return [...m.values()].sort((p, q) => q[key] - p[key]);
}

const best = (a, b, f) => (!a ? b : !b ? a : f(a) >= f(b) ? a : b);

export function merge(a, b) {
  if (!a) return b;
  if (!b) return a;
  const counts = {};
  for (const k of new Set([...Object.keys(a.counts), ...Object.keys(b.counts)])) counts[k] = k === "longestPrompt" ? Math.max(a.counts[k] || 0, b.counts[k] || 0) : (a.counts[k] || 0) + (b.counts[k] || 0);
  const daily = { ...a.daily };
  for (const [k, v] of Object.entries(b.daily)) daily[k] = (daily[k] || 0) + v;
  const dayHours = {};
  for (const src of [a.dayHours || {}, b.dayHours || {}]) for (const [k, v] of Object.entries(src)) { const t = (dayHours[k] ||= Array(24).fill(0)); v.forEach((n, h) => (t[h] += n)); }
  const tok = {};
  for (const k of ["input", "output", "cacheRead", "cacheWrite", "total"]) tok[k] = a.tokens[k] + b.tokens[k];
  tok.estimated = a.tokens.estimated || b.tokens.estimated;
  const sa = a.style, sb = b.style;
  const style = sa && sb ? {
    formats: Object.fromEntries(Object.keys({ ...sa.formats, ...sb.formats }).map((k) => [k, (sa.formats[k] || 0) + (sb.formats[k] || 0)])),
    qc: sa.qc + sb.qc, phrases: mergeTop(sa.phrases, sb.phrases).slice(0, 3),
  } : sa || sb;
  return {
    label: "both", first: Math.min(a.first, b.first), last: Math.max(a.last, b.last),
    sessions: a.sessions + b.sessions, activeMinutes: a.activeMinutes + b.activeMinutes, counts, tokens: tok,
    costUSD: a.costUSD, daily, dayHours, hours: a.hours.map((v, i) => v + b.hours[i]), weekdays: a.weekdays.map((v, i) => v + b.weekdays[i]),
    projects: mergeTop(a.projects, b.projects, "prompts").slice(0, 5), tools: mergeTop(a.tools, b.tools).slice(0, 6),
    models: [...a.models, ...b.models].sort((p, q) => q.tokens - p.tokens || q.replies - p.replies).slice(0, 5),
    slash: mergeTop(a.slash, b.slash).slice(0, 3), repeats: mergeTop(a.repeats, b.repeats).slice(0, 3), words: mergeTop(a.words, b.words).slice(0, 30),
    longestSession: (a.longestSession?.minutes || 0) >= (b.longestSession?.minutes || 0) ? a.longestSession : b.longestSession,
    portal: best(a.portal, b.portal, (x) => x.prompts), boss: best(a.boss, b.boss, (x) => x.count),
    shortAsk: best(a.shortAsk, b.shortAsk, (x) => x.ratio), season: best(a.season, b.season, (x) => x.days), style,
  };
}

// What the subscription saved you, against the API list price of the same usage.
export function savings(costUSD, days) {
  if (!(costUSD > 0)) return null;
  const months = Math.max(1, days / 30.4);
  for (const [plan, price] of PLANS) {
    const paid = price * months;
    if (costUSD > paid * 1.15) return { plan, price, paid: Math.round(paid), saved: Math.round(costUSD - paid), times: Math.round((costUSD / paid) * 10) / 10 };
  }
  return { plan: "Pro", price: 20, paid: Math.round(20 * months), saved: 0, times: Math.round((costUSD / (20 * months)) * 10) / 10 };
}

export function derive(S, now = Date.now()) {
  const days = Object.keys(S.daily).sort();
  let streak = { n: 0 }, run = 0, start = null, prev = null;
  for (const k of days) {
    const d = keyToDate(k);
    if (prev && (d - prev) / DAY < 1.5) run++;
    else { run = 1; start = d; }
    if (run > streak.n) streak = { n: run, from: start, to: d };
    prev = d;
  }
  const busiest = days.reduce((m, k) => (S.daily[k] > (m?.n || 0) ? { k, n: S.daily[k] } : m), null);
  const months = Array(12).fill(0);
  for (const k of days) months[keyToDate(k).getMonth()] += S.daily[k];
  const active = months.map((v, i) => [v, i]).filter(([v]) => v > 0);
  let record = null;
  if (active.length >= 3) {
    const [top, i] = active.reduce((m, x) => (x[0] > m[0] ? x : m));
    const others = active.filter(([, j]) => j !== i), avg = others.reduce((x, [v]) => x + v, 0) / others.length;
    record = { month: i, prompts: top, times: Math.round((top / Math.max(1, avg)) * 10) / 10 };
  }
  const spanDays = Math.max(1, Math.round((S.last - S.first) / DAY) + 1);
  const coverage = { days: spanDays, from: S.first, to: S.last, short: spanDays <= 40 && now - S.first < 45 * DAY };
  const P = Math.max(1, S.counts.prompts);
  const share = (from, to) => { let s = 0; for (let h = from; h !== to; h = (h + 1) % 24) s += S.hours[h]; return s / P; };
  const peak = S.hours.indexOf(Math.max(...S.hours));
  const nightS = share(22, 5), earlyS = share(5, 9), lunchS = share(12, 14);
  const clock = nightS > 0.25 ? "night" : earlyS > 0.22 ? "early" : peak >= 18 && peak < 22 ? "evening" : peak >= 12 && peak < 14 && lunchS > 0.2 ? "lunch" : "office";
  const avgChars = S.counts.promptChars / P;
  const scores = {
    conductor: (S.counts.agents / P) * 3,
    delegator: S.counts.toolCalls / P / 20,
    director: (S.counts.interrupts / P) * 15,
    diplomat: (S.counts.polite / P) * 4,
    night: nightS * 2.5,
    early: earlyS * 2.6,
    novelist: avgChars > 400 ? avgChars / 1000 : 0,
    sprinter: avgChars < 90 ? (90 - avgChars) / 90 : 0,
    machine: streak.n / 40,
    weekend: (S.counts.weekend / P) * 2,
    builder: 0.35,
  };
  const ranked = Object.entries(scores).sort((x, y) => y[1] - x[1]).map(([k]) => k);
  const fm = S.style?.formats || {};
  const format = Object.entries(fm).sort((x, y) => y[1] - x[1])[0];
  return {
    activeDays: days.length, streak, busiest, months, record, coverage, peak, clock, ranked, persona: ranked[0],
    hours: S.activeMinutes / 60, weekendPct: Math.round((S.counts.weekend / P) * 100),
    novels: Math.max(1, Math.round((S.tokens.output * 0.75) / 90000)),
    ratio: Math.max(1, Math.round(S.tokens.output / Math.max(1, S.counts.promptChars / 4))),
    savings: savings(S.costUSD, spanDays),
    format: format && format[1] >= 3 ? { name: format[0], count: format[1] } : null,
    qcPct: S.style ? Math.round((S.style.qc / P) * 100) : 0,
  };
}
