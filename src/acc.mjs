// Accumulator: collectors feed it events, it keeps only aggregates.
// Prompt text is not kept, except two short masked excerpts (the prompt that opened
// your biggest session, your shortest ask with the longest answer). --anonymize drops them.
import { costOf } from "./pricing.mjs";

const GAP = 15 * 60e3; // a pause longer than this ends an "active" stretch
const STOP = new Set(
  (
    // EN
    "the and that this with you for are was have not but what all can your just from they will would there their about which when make like into then them than some could also only more other these over such because should here where while does done dont doesnt isnt its it's i'm im ive you're youre can't cant won't wont didnt please thanks thank need want sure okay yeah good great still very much many each every been being were has had how why who whom any let lets use using used file files code line lines work works working now next first last same into onto make made get got add new one two three see look also back know think going something thing things right well even really" +
    // FR
    " les des une est que qui pour pas dans sur avec par mais plus tout tous toute toutes son ses sont aux elle ils elles nous vous leur leurs cette ces cet mon mes ton tes notre votre comme fait faire faut peux peut veux veut avoir être etre suis était etait sera ont aussi donc alors bien très tres encore déjà deja juste rien quoi quand comment pourquoi chaque autre autres même meme sans sous entre vers chez après apres avant ici mettre met mets fais voir voila voilà merci stp svp oui non ça cela ceci ceux celui celle quel quelle quels quelles dont lui moi toi elle sais sait dire dis dit parce vois voit soit avais avait aurais aurait était étais fais allez aller veut voulais pense crois cest c'est peut-être leur genre-de pasted content"
  ).split(/\s+/)
);
const POLITE = /\b(please|pls|plz|thanks|thank you|thx|merci|s'il te pla[iî]t|stp|svp)\b/i;
const SORRY = /\b(sorry|my bad|pardon|d[ée]sol[ée]e?)\b/i;
const RAGE = /\b(wtf|fuck\w*|shit|damn|crap|putain|merde|bordel|chiant|wrong|still not|toujours pas|encore une fois|ça marche pas|doesn'?t work|not working)\b/i;
const ABS_RIGHT = /(you('| a)re absolutely right|vous avez (tout à fait|parfaitement|absolument) raison|tu as (tout à fait|parfaitement|absolument) raison)/gi;
const REPEATABLE = /^(continue|go|go on|vas-y|vas y|ok|okay|oui|yes|next|suite|continue please|keep going|do it|fais-le|fais le|lance|go ahead)[\s.!]*$/i;

const CORRECTION = /^(non|no|nope|nah|pas ça|pas comme ça|recommence|redo|again|try again|toujours pas|still|wrong|faux|encore|ça marche pas|ça ne marche|doesn'?t work|not working|it'?s broken|c'est cassé|annule|revert|undo)\b/i;
const FORMATS = {
  table: /\b(tableaux?|(in|as|into) a table|markdown table|table format)\b/i, list: /\b(listes?|lists?|bullets?|puces)\b/i, json: /\bjson\b/i,
  summary: /\b(résumés?|resume|summary|summarize|tl;?dr|synthèse)\b/i, steps: /\b(étapes?|steps?|step by step|pas à pas)\b/i,
  short: /\b(courte?s?|short|concise?|brief|bref|brève)\b/i,
};
const QC = /\b(tests?|teste[rz]?|vérifie[rz]?|verify|check|relis|relire|review|revois|critique|audit)\b/i;
const WORD = /[\p{L}][\p{L}'’-]*/gu;
const DAY = 864e5;

// Masks what should never end up on a shared card: emails, URLs, keys, paths, long numbers.
export function mask(text, max = 140) {
  let t = String(text).slice(0, 4000) // only 140 characters are kept: never run the regexes on a 100 KB paste
    .replace(/<[^>]{1,80}>/g, " ")
    .replace(/\[(pasted|image)[^\]]*\]/gi, " ")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "•••@•••")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[lien]")
    .replace(/\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|dev|app|ai|co|fr|be|ch|au|uk|de|ca|me|xyz|sh|cloud|tech|site)\b(?:\/\S*)?/gi, "[lien]")
    .replace(/\b(sk|pk|rk|ghp|gho|xox[abp]|AKIA|AIza)[-_A-Za-z0-9]{12,}\b/g, "[clé]")
    .replace(/\b[A-Za-z0-9_\-]{32,}\b/g, "[clé]")
    .replace(/(~|\/Users|\/home|[A-Za-z]:\\)[^\s"'`]*/g, "[chemin]")
    .replace(/(^|[^\w.~\\/])(?:[A-Za-z]:[\\/]|\\\\|\/)(?:[^\s\\/"'`]+[\\/])+[^\s"'`]*/g, "$1[chemin]") // /srv/app/.env, \\server\share\x, d:/work/x (no lookbehind: old Safari)
    .replace(/\b\d[\d\s-]{6,}\d\b/g, "•••")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length > max) t = t.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
  return t;
}
const wordCount = (t) => (String(t).match(WORD) || []).length;

const dayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export class Acc {
  constructor({ from = -Infinity, to = Infinity } = {}) {
    this.from = from;
    this.to = to;
    this.sessions = new Map();
    this.daily = {};
    this.dayHours = {}; // day -> prompts per hour, drawn as the year trace (counts only)
    this.hours = Array(24).fill(0);
    this.weekdays = Array(7).fill(0);
    this.projects = new Map();
    this.tools = new Map();
    this.models = new Map();
    this.words = new Map();
    this.slash = new Map();
    this.formats = Object.fromEntries(Object.keys(FORMATS).map((k) => [k, 0]));
    this.qc = 0;
    this.phrases = new Map();
    this.shortAsk = null;
    this.boss = null;
    this.repeats = new Map();
    this.tok = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    this.tokByModel = new Map();
    this.cost = 0;
    this.estimatedTokens = false;
    this.c = {
      prompts: 0, replies: 0, toolCalls: 0, promptChars: 0, replyChars: 0,
      polite: 0, sorry: 0, rage: 0, caps: 0, questions: 0, interrupts: 0,
      absolutelyRight: 0, afterMidnight: 0, weekend: 0, compactions: 0,
      agents: 0, longestPrompt: 0, automated: 0,
    };
    this.first = Infinity;
    this.last = -Infinity;
  }

  ok(ts) {
    return Number.isFinite(ts) && ts >= this.from && ts <= this.to;
  }

  touch(ts, session, project) {
    let s = this.sessions.get(session);
    if (!s) {
      s = { start: ts, end: ts, last: ts, times: [ts], prompts: 0, project, opener: null, streak: 0, pending: null };
      this.sessions.set(session, s);
    } else {
      // Active time is computed in finish() from sorted timestamps, so file order never matters.
      s.times.push(ts);
      if (ts > s.last) s.last = ts;
      if (ts < s.start) s.start = ts;
      if (ts > s.end) s.end = ts;
      if (!s.project && project) s.project = project;
    }
    if (ts < this.first) this.first = ts;
    if (ts > this.last) this.last = ts;
    return s;
  }

  prompt({ ts, session, project, text = "" }) {
    if (!this.ok(ts)) return;
    const s = this.touch(ts, session, project);
    s.prompts++;
    this.settle(s);
    const c = this.c;
    c.prompts++;
    const d = new Date(ts);
    this.daily[dayKey(d)] = (this.daily[dayKey(d)] || 0) + 1;
    const h = d.getHours();
    this.hours[h]++;
    (this.dayHours[dayKey(d)] ||= Array(24).fill(0))[h]++;
    this.weekdays[d.getDay()]++;
    if (h < 5) c.afterMidnight++;
    if (d.getDay() === 0 || d.getDay() === 6) c.weekend++;
    if (project) {
      const p = this.projects.get(project) || { prompts: 0, sessions: new Set() };
      p.prompts++;
      p.sessions.add(session);
      this.projects.set(project, p);
    }
    const t = String(text).trim();
    c.promptChars += t.length;
    if (t.length > c.longestPrompt) c.longestPrompt = t.length;
    if (t.length > 3000) return; // pasted logs: counted, not analysed
    if (!s.opener && t.length >= 12 && !REPEATABLE.test(t)) s.opener = { text: mask(t), ts };
    const words = wordCount(t);
    s.pending = words && words <= 8 && !REPEATABLE.test(t) ? { text: mask(t, 80), words, replyWords: 0, ts, project } : null;
    if (CORRECTION.test(t) || RAGE.test(t)) {
      s.streak++;
      if (!this.boss || s.streak > this.boss.count) this.boss = { count: s.streak, ts, project: project || null };
    } else s.streak = 0;
    for (const k in FORMATS) if (FORMATS[k].test(t)) this.formats[k]++;
    if (QC.test(t)) this.qc++;
    if (t.length < 400 && !REPEATABLE.test(t)) {
      const ws = (t.toLowerCase().match(WORD) || []).map((w) => w.replace(/[’]/g, "'"));
      const seen = new Set();
      for (let n = 2; n <= 3; n++)
        for (let i = 0; i + n <= ws.length; i++) {
          const g = ws.slice(i, i + n);
          if (!g.some((w) => w.length >= 4 && !STOP.has(w))) continue;
          const k = g.join(" ");
          if (seen.has(k)) continue;
          seen.add(k);
          this.phrases.set(k, (this.phrases.get(k) || 0) + 1);
        }
      if (this.phrases.size > 80000) this.prune(this.phrases, 30000);
    }
    if (POLITE.test(t)) c.polite++;
    if (SORRY.test(t)) c.sorry++;
    if (RAGE.test(t)) c.rage++;
    const letters = t.replace(/[^\p{L}]/gu, "");
    if (letters.length >= 8 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) c.caps++;
    if (t.endsWith("?")) c.questions++;
    if (REPEATABLE.test(t)) {
      const k = t.toLowerCase().replace(/[\s.!]+$/, "");
      this.repeats.set(k, (this.repeats.get(k) || 0) + 1);
    }
    for (const w of t.toLowerCase().replace(/<[^>]{1,80}>/g, " ").replace(/\[(pasted|image)[^\]]*\]/g, " ").replace(/https?:\/\/\S+/g, " ").match(/\p{L}{4,}/gu) || []) {
      if (STOP.has(w) || w.length > 24) continue;
      this.words.set(w, (this.words.get(w) || 0) + 1);
    }
    if (this.words.size > 60000) this.prune(this.words, 20000);
  }

  slashCommand({ ts, session, project, name }) {
    if (!this.ok(ts)) return;
    this.touch(ts, session, project);
    this.slash.set(name, (this.slash.get(name) || 0) + 1);
  }

  interrupt({ ts }) {
    if (this.ok(ts)) this.c.interrupts++;
  }

  automated({ ts }) {
    if (this.ok(ts)) this.c.automated++;
  }

  compaction({ ts }) {
    if (this.ok(ts)) this.c.compactions++;
  }

  reply({ ts, session, project, model, text = "" }) {
    if (!this.ok(ts)) return;
    this.touch(ts, session, project);
    this.c.replies++;
    if (model) this.models.set(model, (this.models.get(model) || 0) + 1);
    if (text) {
      this.c.replyChars += text.length;
      const s = this.sessions.get(session);
      if (s?.pending) s.pending.replyWords += wordCount(text);
      const m = text.match(ABS_RIGHT);
      if (m) this.c.absolutelyRight += m.length;
    }
  }

  tool({ ts, session, project, name }) {
    if (!this.ok(ts)) return;
    this.touch(ts, session, project);
    this.c.toolCalls++;
    if (/^(Agent|Task)$/.test(name) || /spawn_agent|subagent/i.test(name)) this.c.agents++;
    this.tools.set(name, (this.tools.get(name) || 0) + 1);
  }

  tokens({ ts, model = "", input = 0, output = 0, cacheRead = 0, cacheWrite = 0, estimated = false }) {
    if (!this.ok(ts)) return;
    const t = { input, output, cacheRead, cacheWrite };
    for (const k in t) this.tok[k] += t[k] || 0;
    const m = this.tokByModel.get(model) || { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    for (const k in t) m[k] += t[k] || 0;
    this.tokByModel.set(model, m);
    this.cost += costOf(model, t);
    if (estimated) this.estimatedTokens = true;
  }

  // Closes the "short ask, long answer" candidate of a session.
  settle(s) {
    const p = s.pending;
    s.pending = null;
    if (!p || p.replyWords < 150) return;
    const ratio = p.replyWords / p.words;
    if (!this.shortAsk || ratio > this.shortAsk.ratio) this.shortAsk = { text: p.text, words: p.words, replyWords: p.replyWords, ratio, ts: p.ts, project: p.project || null };
  }

  prune(map, keep) {
    const top = [...map].sort((a, b) => b[1] - a[1]).slice(0, keep);
    map.clear();
    for (const [k, v] of top) map.set(k, v);
  }

  finish(label) {
    if (!this.c.prompts && !this.c.replies) return null;
    const top = (map, n, f = (v) => v) =>
      [...map].map(([name, v]) => ({ name, count: f(v) })).sort((a, b) => b.count - a.count).slice(0, n);
    let longest = null, portal = null;
    let activeMs = 0;
    const starts = new Map();
    for (const s of this.sessions.values()) {
      if (s.times) {
        const ts = s.times.sort((a, b) => a - b);
        s.active = 60e3;
        for (let i = 1; i < ts.length; i++) { const gap = ts[i] - ts[i - 1]; if (gap < GAP) s.active += gap; }
        s.times = null;
      }
      this.settle(s);
      if (s.opener && s.prompts >= 5 && (!portal || s.prompts > portal.prompts)) portal = { text: s.opener.text, prompts: s.prompts, ts: s.opener.ts, project: s.project || null };
      if (s.project) (starts.get(s.project) || starts.set(s.project, []).get(s.project)).push(s.start);
      activeMs += s.active;
      if (!longest || s.active > longest.active) longest = s;
    }
    const minutesByProject = new Map();
    for (const s of this.sessions.values()) {
      if (s.project) minutesByProject.set(s.project, (minutesByProject.get(s.project) || 0) + s.active / 60e3);
    }
    let season = null;
    for (const [project, list] of starts) {
      list.sort((a, b) => a - b);
      for (let i = 1; i < list.length; i++) {
        const gap = (list[i] - list[i - 1]) / DAY;
        if (gap >= 45 && (!season || gap > season.days)) season = { project, paused: list[i - 1], resumed: list[i], days: Math.round(gap) };
      }
    }
    const phrases = [...this.phrases].filter(([, n]) => n >= 5).map(([name, n]) => ({ name, count: n, score: n * (name.split(" ").length === 3 ? 1.4 : 1) }));
    const phraseTop = phrases.sort((a, b) => b.score - a.score).reduce((kept, p) => {
      const w = new Set(p.name.split(" "));
      const clash = (q) => q.name.split(" ").some((x) => w.has(x) && x.length >= 4 && !STOP.has(x)) || Math.abs(q.count - p.count) <= q.count * 0.05;
      if (!kept.some(clash) && kept.length < 3) kept.push(p);
      return kept;
    }, []).map(({ name, count }) => ({ name, count }));
    const tokTotal = this.tok.input + this.tok.output + this.tok.cacheRead + this.tok.cacheWrite;
    const models = [...this.tokByModel]
      .map(([name, t]) => ({ name, tokens: t.input + t.output + t.cacheRead + t.cacheWrite, replies: this.models.get(name) || 0 }))
      .concat([...this.models].filter(([n]) => !this.tokByModel.has(n)).map(([name, replies]) => ({ name, tokens: 0, replies })))
      .filter((m) => m.name && m.name !== "<synthetic>")
      .sort((a, b) => b.tokens - a.tokens || b.replies - a.replies)
      .slice(0, 5);
    return {
      label,
      first: this.first,
      last: this.last,
      sessions: this.sessions.size,
      activeMinutes: Math.round(activeMs / 60e3),
      counts: { ...this.c },
      tokens: { ...this.tok, total: tokTotal, estimated: this.estimatedTokens },
      costUSD: Math.round(this.cost * 100) / 100,
      daily: this.daily,
      dayHours: this.dayHours,
      hours: this.hours,
      weekdays: this.weekdays,
      projects: [...this.projects]
        .map(([name, p]) => ({ name, prompts: p.prompts, sessions: p.sessions.size, minutes: Math.round(minutesByProject.get(name) || 0) }))
        .sort((a, b) => b.prompts - a.prompts)
        .slice(0, 5),
      tools: top(this.tools, 6),
      models,
      slash: top(this.slash, 3),
      repeats: top(this.repeats, 3),
      words: top(this.words, 30),
      portal,
      boss: this.boss && this.boss.count >= 3 ? this.boss : null,
      shortAsk: this.shortAsk,
      season,
      style: { formats: { ...this.formats }, qc: this.qc, phrases: phraseTop },
      longestSession: longest && {
        minutes: Math.round(longest.active / 60e3),
        project: longest.project || null,
        date: longest.start,
        prompts: longest.prompts,
      },
    };
  }
}
