// Fake but plausible data, to preview the page without any logs.
import { Acc } from "./acc.mjs";

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const PROMPTS = [
  "please fix the failing test in the checkout flow",
  "continue",
  "why does the build break on node 22?",
  "refactor this component, it's way too long",
  "thanks! now add dark mode",
  "go",
  "write the README in plain english",
  "the deploy still not working, check the logs",
  "add a migration for the invoices table",
  "make the landing page feel less generic",
  "explain this regex like I'm five",
  "sorry, I meant the mobile layout",
  "summarize the changes in a table",
  "keep it simple and test it",
];

export function demoStats(year, which) {
  const r = rng(which === "claude" ? 42 : 7);
  const acc = new Acc({ from: new Date(year, 0, 1).getTime(), to: new Date(year + 1, 0, 1).getTime() - 1 });
  const projects = which === "claude" ? ["saas-dashboard", "portfolio", "invoice-bot", "mobile-app", "dotfiles"] : ["data-scripts", "portfolio", "side-quest"];
  const tools = which === "claude"
    ? [["Bash", 9], ["Edit", 6], ["Read", 5], ["Grep", 2], ["Agent", 1.2], ["WebSearch", 0.6]]
    : [["shell", 9], ["apply_patch", 5], ["web_search", 1]];
  const models = which === "claude" ? ["claude-opus-5-5", "claude-opus-5-5", "claude-sonnet-5-5"] : ["gpt-6.2", "gpt-6.2-mini"];
  const days = which === "claude" ? 210 : 70;
  const end = Math.min(Date.now(), new Date(year, 11, 31).getTime());
  for (let d = 0; d < days; d++) {
    const day = new Date(end - Math.floor(r() * 330) * 864e5);
    const sessions = 1 + Math.floor(r() * 3);
    for (let s = 0; s < sessions; s++) {
      const session = `${which}-${d}-${s}`;
      const project = projects[Math.floor(Math.pow(r(), 1.8) * projects.length)];
      const hour = r() < 0.3 ? 21 + Math.floor(r() * 4) : 9 + Math.floor(r() * 10);
      let ts = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour % 24, Math.floor(r() * 60)).getTime();
      const n = 3 + Math.floor(r() * 9);
      for (let i = 0; i < n; i++) {
        ts += (1 + r() * 6) * 60e3;
        acc.prompt({ ts, session, project, text: PROMPTS[Math.floor(r() * PROMPTS.length)] });
        const model = models[Math.floor(r() * models.length)];
        const calls = Math.floor(r() * 9);
        for (let k = 0; k < calls; k++) {
          let x = r() * tools.reduce((a, b) => a + b[1], 0);
          const tool = tools.find(([, w]) => (x -= w) < 0) || tools[0];
          acc.tool({ ts, session, project, name: tool[0] });
        }
        acc.reply({ ts: ts + 30e3, session, project, model, text: r() < 0.02 ? "You're absolutely right." : "Done." });
        acc.tokens({ ts, model, input: 40, output: 900 + r() * 2500, cacheRead: 40000 + r() * 90000, cacheWrite: 2000 + r() * 6000 });
        if (r() < 0.02) acc.interrupt({ ts });
        if (r() < 0.01) acc.compaction({ ts });
      }
    }
  }
  // A few moments that make the story slides show up.
  const at = (daysAgo, h) => new Date(new Date(end - daysAgo * 864e5).setHours(h, 0, 0, 0)).getTime();
  const p0 = projects[0], s1 = `${which}-short`, s2 = `${which}-boss`;
  acc.prompt({ ts: at(40, 15), session: s1, project: p0, text: "explain kubernetes quickly" });
  acc.reply({ ts: at(40, 15) + 60e3, session: s1, project: p0, text: "word ".repeat(which === "claude" ? 1240 : 640) });
  acc.prompt({ ts: at(40, 15) + 120e3, session: s1, project: p0, text: "ok thanks" });
  ["the deploy still not working", "no, start over", "still not working", "no, that's wrong", "try again", "wrong file", "still not working"].slice(0, which === "claude" ? 7 : 4)
    .forEach((text, i) => acc.prompt({ ts: at(61, 22) + i * 180e3, session: s2, project: p0, text }));
  const side = which === "claude" ? "retro-game" : "old-scripts";
  acc.prompt({ ts: at(250, 11), session: `${which}-s2a`, project: side, text: "set up the config files" });
  acc.prompt({ ts: at(25, 11), session: `${which}-s2b`, project: side, text: "back to this, finish the setup" });
  return acc.finish(which === "claude" ? "Claude" : "GPT");
}
