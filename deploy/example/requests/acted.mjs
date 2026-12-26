// The agents of the example when no real one is connected. They take the same steps, through the same five actions and
// with the same permissions as a real one, but there is no model behind: they compare words and copy what is written.
// The page says so wherever one of them speaks. What the page reads and writes is the one of the real ones
// (docs/contracts/oiksys-requests-my-agent-v1.md, ../requests-agents/desk.mjs), with `acted: true` besides.
import { randomUUID } from "node:crypto";
import { Rejection } from "./board.mjs";
import { related } from "./public/words.js";
import T from "./public/texts.js";

const t = T.acted, LIMIT = { errands: 10, starts: 20 };
const saved = row => [row.subject, row.text + " " + row.answer.text];
const madrid = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });

/**
 * @param {{ config: object, team: object, perform: (key: string, command: object) => Promise<object>, pace?: number }} o
 *   perform: one of the five actions, as the agent of whoever is responsible for an area. It rejects like the route does.
 */
export function actedDesk({ config, team, perform, pace = 2600 }) {
  const { areas, order } = config;
  let world;
  const keyOf = area => areas[area].lead, now = () => new Date().toISOString();
  const withAgent = Object.keys(areas).filter(id => areas[id].agent_id);
  const fresh = () => Object.fromEntries(withAgent.map(id => [id, { mode: "on", busy: null, turns: [], starts: 0, errands: 0, line: Promise.resolve() }]));
  const later = ms => new Promise(done => setTimeout(done, ms).unref());
  const errands = new Map();
  world = fresh();

  /** One after another, as a program that has a single session. After a restart, what was under way is of no one. */
  function start(area, own, job) {
    const mine = world, one = world[area];
    const record = { id: "t_" + randomUUID(), kind: "open", text: null, request_id: null, errand_id: null, state: "waiting", code: null,
      created_at: now(), started_at: null, ended_at: null, steps: [], answer: null, usage: null, clients: new Set(), ...own };
    one.turns.unshift(record);
    one.turns.length = Math.min(one.turns.length, 20);
    const alive = () => mine === world;
    const step = (action, more = {}) => record.steps.push({ at: now(), action, ok: true, code: null, q: null, count: null, request_id: null, returned: false, ...more });
    one.line = one.line.then(async () => {
      if (!alive()) return;
      if (one.mode !== "on") return Object.assign(record, { state: "failed", code: one.mode === "spent" ? "daily_limit" : "stopped", ended_at: now() });
      one.starts++;
      one.busy = { request_id: record.request_id };
      Object.assign(record, { state: "working", started_at: now() });
      await later(pace);
      try {
        if (!alive()) return;
        const answer = await job({ step, record, alive });
        Object.assign(record, { state: "done", answer });
      } catch (error) {
        Object.assign(record, { state: "failed", code: error instanceof Rejection && error.body.error.code === "daily_limit" ? "daily_limit" : "failed" });
      }
      record.ended_at = now();
      one.busy = null;
    });
    return record;
  }

  /** What it would answer to a request that waits for its area, from the sheets of that area or from what is already saved.
   * If it is about a saved answer, where that one came from says which sheet to look at, and the answer itself is no news. */
  function prepare(item, guides, answers, area) {
    if (item.kind === "assignment") return item.text === order?.text ? { text: order.reply, source: order.source }
      : { text: t.notMine(team.lead(area).name), source: t.notMineSource };
    const cited = item.reference ?? item.cites, about = [item.subject, item.text, cited?.answer.source].join(" ");
    const [sheet] = related(about, guides, guide => [guide.source, guide.text]);
    if (sheet) return { text: sheet.text, source: sheet.source };
    const [old] = related(about, answers.filter(row => ![item.id, cited?.id].includes(row.id)), saved);
    return old ? { text: old.answer.text, source: t.savedSource(old.subject) } : null;
  }
  function asked(item) {
    const area = item.to;
    if (!world[area] || item.state !== "open" || item.needs_human) return;
    if (world[area].mode !== "on") return;
    start(area, { kind: "open", request_id: item.id, clients: new Set([item.client_id]) }, async ({ step }) => {
      const { items, guides } = await perform(keyOf(area), { action: "pending" });
      step("pending", { count: items.length });
      const current = items.find(row => row.id === item.id);
      if (!current) return t.gone;
      const { items: answers } = await perform(keyOf(area), { action: "search", client_id: current.client_id });
      step("search", { count: answers.length });
      await later(pace);
      const reply = prepare(current, guides.filter(guide => guide.client_id === current.client_id), answers, area);
      if (!reply) return t.nothingWritten;
      await perform(keyOf(area), { action: "answer", id: item.id, ...reply });
      step("answer", { request_id: item.id });
      return t.prepared;
    });
  }

  function answered(item) {
    const errand = errands.get(item.id), area = item.requester.area;
    if (!errand || errand.world !== world || item.state !== "answered" || !world[area] || world[area].mode !== "on") return;
    start(area, { kind: "answered", request_id: item.id, errand_id: errand.id, clients: new Set([item.client_id]) }, async ({ step }) => {
      const { item: current } = await perform(keyOf(area), { action: "search", id: item.id });
      step("pending", { count: 1, request_id: item.id });
      const { answer, confirms, replaces } = current;
      return confirms ? t.stillHolds((answer.confirmed_by ?? answer.author).name, answer.text) : t.answered(answer.author.name, answer.text, answer.source, Boolean(replaces));
    });
  }

  function write(area, text) {
    const key = keyOf(area), one = world[area];
    if (one.mode === "off") throw new Rejection(409, "agent_off");
    const busy = one.turns.find(turn => turn.kind === "errand" && ["waiting", "working"].includes(turn.state));
    if (busy) throw new Rejection(409, "busy");
    if (one.mode === "spent" || one.errands >= LIMIT.errands || one.starts >= LIMIT.starts) throw new Rejection(429, "daily_limit", { quota: quotaOf(area) });
    one.errands++;
    const mine = world;
    return start(area, { kind: "errand", text }, async ({ step, record }) => {
      const { items } = await perform(key, { action: "search" }), [old] = related(text, items, saved);
      step("search", { count: items.length ? related(text, items, saved).length : 0 });
      await later(pace);
      if (!old) return t.nothingFound;
      record.clients.add(old.client_id);
      const place = areas[old.to].name;
      if (old.answer.holds_today) return t.confirmed((old.answer.confirmed_by ?? old.answer.author).name, old.answer.text);
      if (old.to === area) return t.ours(old.answer.text);
      const { item } = await perform(key, { action: "ask", client_id: old.client_id, to: old.to, kind: "question", subject: old.subject,
        text, previous_id: old.id, due: madrid.format(new Date()) });
      errands.set(item.id, { id: record.id, world: mine });
      step("ask", { request_id: item.id });
      asked(item);
      return t.askedFor(old.answer.text, place);
    });
  }

  function quotaOf(area) {
    const { mode, starts, errands, writes } = world[area], left = (limit, used) => ({ limit, remaining: mode === "spent" ? 0 : Math.max(0, limit - used) });
    return mode === "off" ? null : { day: madrid.format(new Date()), errands: left(LIMIT.errands, errands), starts: left(LIMIT.starts, starts), writes: writes ?? left(20, 0) };
  }
  const shown = (area, clients) => {
    const { mode, busy, turns } = world[area], turn = busy && turns.find(one => one.state === "working");
    return { id: areas[area].agent_id, area, name: areas[area].agent, program: null, model: null, state: mode === "off" ? "off" : busy ? "busy" : mode === "spent" ? "spent" : "ready",
      request_id: busy?.request_id && [...turn?.clients ?? []].every(id => clients.includes(id)) ? busy.request_id : null };
  };

  return {
    acted: true, asked, answered,
    /** The page of one's own agent. `area`: the one whose agent is this person's, or null. `clients`: what they may read now. */
    async page({ area, clients, command }) {
      const own = area ? world[area] : null;
      if (command !== undefined) {
        if (!own) throw new Rejection(403, "forbidden");
        if (Object.keys(command ?? {}).join() !== "text" || typeof command.text !== "string" || !command.text.trim() || command.text.length > 2000) throw new Rejection(400, "invalid_request");
        const { clients: _, ...turn } = write(area, command.text.trim());
        return { turn };
      }
      if (own) own.writes = await perform(keyOf(area), { action: "search" }).then(({ quota: { limit, remaining } }) => ({ limit, remaining }), () => null);
      const mine = own ? own.turns.filter(turn => [...turn.clients].every(id => clients.includes(id))) : [];
      const code = !own ? "forbidden" : own.mode === "off" ? "agent_off" : own.mode === "spent" || own.errands >= LIMIT.errands || own.starts >= LIMIT.starts ? "daily_limit"
        : own.turns.some(turn => turn.kind === "errand" && ["waiting", "working"].includes(turn.state)) ? "busy" : null;
      return { acted: true, agent: own ? shown(area, clients) : null, accepts: !code, code, quota: own ? quotaOf(area) : null, example: config.agents.errands.change,
        turns: mine.map(({ clients: _, ...turn }) => turn), agents: withAgent.map(id => shown(id, clients)) };
    },
    /** Off, or without anything left for today, to see what happens then. What waited is taken up again when it is back. */
    async set(area, mode) {
      if (!world[area] || !["on", "off", "spent"].includes(mode)) throw new Rejection(400, "invalid_request");
      const back = world[area].mode !== "on" && mode === "on";
      world[area].mode = mode;
      if (back) for (const item of (await perform(keyOf(area), { action: "pending" })).items) if (item.state === "open" && item.to === area && !item.sample) asked(item);
    },
    spent: area => world[area]?.mode === "spent",
    restart() { world = fresh(); errands.clear(); },
  };
}
