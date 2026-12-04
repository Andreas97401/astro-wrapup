// Accumulator: collectors feed it events, it keeps only aggregates.
// No prompt text is stored, only word counts and a few counters.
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

const dayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export class Acc {
  constructor({ from = -Infinity, to = Infinity } = {}) {
    this.from = from;
    this.to = to;
    this.sessions = new Map();
    this.daily = {};
    this.hours = Array(24).fill(0);
    this.weekdays = Array(7).fill(0);
    this.projects = new Map();
    this.tools = new Map();
    this.models = new Map();
    this.words = new Map();
    this.slash = new Map();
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
      s = { start: ts, end: ts, last: ts, active: 60e3, prompts: 0, project };
      this.sessions.set(session, s);
    } else {
      const gap = ts - s.last;
      if (gap > 0 && gap < GAP) s.active += gap;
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
    const c = this.c;
    c.prompts++;
    const d = new Date(ts);
    this.daily[dayKey(d)] = (this.daily[dayKey(d)] || 0) + 1;
    const h = d.getHours();
    this.hours[h]++;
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

  prune(map, keep) {
    const top = [...map].sort((a, b) => b[1] - a[1]).slice(0, keep);
    map.clear();
    for (const [k, v] of top) map.set(k, v);
  }

  finish(label) {
    if (!this.c.prompts && !this.c.replies) return null;
    const top = (map, n, f = (v) => v) =>
      [...map].map(([name, v]) => ({ name, count: f(v) })).sort((a, b) => b.count - a.count).slice(0, n);
    let longest = null;
    let activeMs = 0;
    for (const s of this.sessions.values()) {
      activeMs += s.active;
      if (!longest || s.active > longest.active) longest = s;
    }
    const minutesByProject = new Map();
    for (const s of this.sessions.values()) {
      if (s.project) minutesByProject.set(s.project, (minutesByProject.get(s.project) || 0) + s.active / 60e3);
    }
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
      longestSession: longest && {
        minutes: Math.round(longest.active / 60e3),
        project: longest.project || null,
        date: longest.start,
        prompts: longest.prompts,
      },
    };
  }
}
