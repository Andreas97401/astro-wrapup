// Public API list prices in USD per million tokens, used only for a clearly
// labelled estimate. Subscriptions are billed differently: this is the price
// the same tokens would cost on the pay-as-you-go API.
// cacheRead defaults to 10% of input, cacheWrite to 125% of input.
const TABLE = [
  ["fable-5-2", { input: 8, output: 40, cacheRead: 0.2 }],
  ["mythos-5-2", { input: 8, output: 40, cacheRead: 0.2 }],
  ["fable", { input: 10, output: 50 }],
  ["mythos", { input: 10, output: 50 }],
  ["opus-5-5", { input: 4, output: 20, cacheRead: 0.2 }],
  ["opus-5", { input: 5, output: 25 }],
  ["opus-4-8", { input: 5, output: 25 }],
  ["opus-4-7", { input: 5, output: 25 }],
  ["opus-4-6", { input: 5, output: 25 }],
  ["opus-4-5", { input: 5, output: 25 }],
  ["opus", { input: 15, output: 75 }],
  ["sonnet-5-5", { input: 2, output: 10, cacheRead: 0.1 }],
  ["sonnet-5", { input: 2, output: 10 }],
  ["sonnet", { input: 3, output: 15 }],
  ["haiku-5-5", { input: 0.1, output: 0.5 }],
  ["haiku-4-5", { input: 1, output: 5 }],
  ["haiku-3-5", { input: 0.8, output: 4 }],
  ["haiku", { input: 0.25, output: 1.25 }],
];

export function priceFor(model = "") {
  const m = String(model).toLowerCase();
  if (!m.includes("claude")) return null;
  for (const [key, p] of TABLE) {
    if (m.includes(key)) return { cacheRead: p.input * 0.1, cacheWrite: p.input * 1.25, ...p };
  }
  return null;
}

export function costOf(model, t) {
  const p = priceFor(model);
  if (!p) return 0;
  return (
    (t.input * p.input + t.output * p.output + t.cacheRead * p.cacheRead + t.cacheWrite * p.cacheWrite) / 1e6
  );
}
