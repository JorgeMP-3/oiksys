// The agents of the example when no real one is connected. They take the same steps, through the same five actions and
// with the same permissions as a real one, but there is no model behind: they compare words and copy what is written.
// The page says so wherever one of them speaks. What the page reads and writes is the one of the real ones
// (docs/contracts/oiksys-requests-my-agent-v1.md, ../requests-agents/desk.mjs), with `acted: true` besides.
import { randomUUID } from "node:crypto";
import { Rejection } from "./board.mjs";
import { about, theOne } from "./public/find.js";
import { related } from "./public/words.js";
import T from "./public/texts.js";

const t = T.acted, LIMIT = { errands: 10, starts: 20 };
const saved = row => [row.subject, row.text + " " + row.answer.text];
const says = row => ({ title: row.subject, question: row.text, answer: row.answer.text + "\n" + row.answer.source }), sheetSays = guide => ({ title: guide.source, answer: guide.text });
/** The one that shares the most, and the best of the ones that share another word: of «qué barniz lleva la balda», one about the varnish and one about the shelf. */
const near = ([first, ...others]) => [first, others.find(one => one.shares.some(word => !first.shares.includes(word)))].filter(Boolean);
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
  const fresh = () => Object.fromEntries(withAgent.map(id => [id, { mode: "on", turns: [], starts: 0, errands: 0, asked: new Map(), line: Promise.resolve() }]));
  const later = ms => new Promise(done => setTimeout(done, ms).unref());
  // `errands`: the one each request comes from. `under`: the actions on their way to the requests.
  const errands = new Map(), under = new Set();
  const live = turn => ["waiting", "working"].includes(turn.state);
  /** A turn ends once: what it was doing does not change how somebody else has ended it. */
  const end = (turn, how) => { if (live(turn)) Object.assign(turn, how, { ended_at: now() }); };
  world = fresh();

  /** One after another, as a program that has a single session. A turn that has been ended reads and writes nothing more. */
  function start(area, own, job) {
    const mine = world, one = world[area];
    const record = { id: "t_" + randomUUID(), kind: "open", text: null, request_id: null, errand_id: null, state: "waiting", code: null,
      created_at: now(), started_at: null, ended_at: null, steps: [], answer: null, usage: null, clients: new Set(), ...own };
    one.turns.unshift(record);
    one.turns = one.turns.filter((turn, i) => i < 20 || live(turn));
    const step = (action, more = {}) => { if (live(record)) record.steps.push({ at: now(), action, ok: true, code: null, q: null, count: null, request_id: null, returned: false, ...more }); };
    const act = async command => {
      if (!live(record)) throw new Error("This turn has ended");
      const doing = perform(keyOf(area), command);
      under.add(doing);
      try {
        const result = await doing;
        if (mine !== world) throw new Error("The requests have started again");
        return result;
      } finally { under.delete(doing); }
    };
    one.line = one.line.then(async () => {
      if (!live(record)) return;
      one.starts++;
      Object.assign(record, { state: "working", started_at: now() });
      await later(pace);
      try {
        end(record, { answer: await job({ step, record, act }), state: "done" });
      } catch (error) {
        end(record, { state: "failed", code: error instanceof Rejection && error.body.error.code === "daily_limit" ? "daily_limit" : "failed" });
      }
    });
    return record;
  }

  /** What it would answer to a request that waits for its area, from the sheets of that area or from what is already saved.
   * If it is about a saved answer, where that one came from says which sheet to look at, and the answer itself is no news. */
  function prepare(item, guides, answers, area) {
    if (item.kind === "assignment") return item.text === order?.text ? { text: order.reply, source: order.source }
      : { text: t.notMine(team.lead(area).name), source: t.notMineSource };
    const cited = item.reference ?? item.cites, others = answers.filter(row => ![item.id, cited?.id].includes(row.id));
    // Without a saved answer to look beside, only what fits all that is asked: nobody checks which varnish it is with a measure.
    const words = [item.subject, item.text].join("\n"), more = words + " " + cited?.answer.source;
    const [sheet, old] = cited ? [related(more, guides, guide => [guide.source, guide.text])[0], related(more, others, saved)[0]] : [theOne(about(words, guides, sheetSays)), theOne(about(words, others, says))];
    if (sheet) return { text: sheet.text, source: sheet.source };
    return old ? { text: old.answer.text, source: t.savedSource(old.subject) } : null;
  }
  function asked(item) {
    const area = item.to;
    if (!world[area] || item.state !== "open" || item.needs_human) return;
    if (world[area].mode !== "on" || world[area].turns.some(turn => live(turn) && turn.kind === "open" && turn.request_id === item.id)) return;
    start(area, { kind: "open", request_id: item.id, clients: new Set([item.client_id]) }, async ({ step, act }) => {
      const { items, guides } = await act({ action: "pending" });
      step("pending", { count: items.length });
      const current = items.find(row => row.id === item.id);
      if (!current) return t.gone;
      const { items: answers } = await act({ action: "search", client_id: current.client_id });
      step("search", { count: answers.length });
      await later(pace);
      const reply = prepare(current, guides.filter(guide => guide.client_id === current.client_id), answers, area);
      if (!reply) return t.nothingWritten;
      await act({ action: "answer", id: item.id, ...reply });
      step("answer", { request_id: item.id });
      return t.prepared;
    });
  }

  function answered(item) {
    const errand = errands.get(item.id), area = item.requester.area;
    if (!errand || item.state !== "answered" || !world[area] || world[area].mode !== "on") return;
    start(area, { kind: "answered", request_id: item.id, errand_id: errand, clients: new Set([item.client_id]) }, async ({ step, act }) => {
      const { item: current } = await act({ action: "search", id: item.id });
      step("pending", { count: 1, request_id: item.id });
      const { answer, confirms, replaces } = current;
      return confirms ? t.stillHolds((answer.confirmed_by ?? answer.author).name, answer.text) : t.answered(answer.author.name, answer.text, answer.source, Boolean(replaces));
    });
  }

  function write(area, text) {
    const one = world[area];
    if (one.mode === "off") throw new Rejection(409, "agent_off");
    if (one.turns.some(turn => turn.kind === "errand" && live(turn))) throw new Rejection(409, "busy");
    if (one.mode === "spent" || one.errands >= LIMIT.errands || one.starts >= LIMIT.starts) throw new Rejection(429, "daily_limit", { quota: quotaOf(area) });
    one.errands++;
    return start(area, { kind: "errand", text }, async ({ step, record, act }) => {
      const { items, clients } = await act({ action: "search" }), nameOf = row => clients.find(({ id }) => id === row.client_id)?.name;
      const found = about(text, items, row => ({ ...says(row), client: nameOf(row) })), old = theOne(found), same = found.filter(one => one.fits && one.score === found[0].score);
      step("search", { count: old ? 1 : found[0]?.fits ? same.length : 0 });
      await later(pace);
      if (!old) {
        // It gives no answer that it is not sure of. It says why, and the words that it would find.
        const [say, rows] = found[0]?.fits ? [t.several, same.slice(0, 3)] : found[0]?.score ? [t.near, near(found)] : [t.nothingFound, items.filter(row => row.state !== "open").slice(0, 2).map(row => ({ row }))];
        for (const { row } of rows) record.clients.add(row.client_id);
        return rows.length ? say(rows.map(({ row }) => row.subject)) : t.nothingSaved;
      }
      record.clients.add(old.client_id);
      const place = areas[old.to].name;
      if (old.answer.holds_today) return t.confirmed((old.answer.confirmed_by ?? old.answer.author).name, old.answer.text);
      if (old.to === area) return t.ours(old.answer.text);
      // Asked with other words while the first question waits, it is still the same one.
      const waits = one.asked.has(old.id) && (await act({ action: "search", id: one.asked.get(old.id) })).item;
      if (["open", "waiting"].includes(waits?.state)) {
        step("pending", { request_id: waits.id });
        return t.alreadyAsked(old.answer.text, place);
      }
      const { item } = await act({ action: "ask", client_id: old.client_id, to: old.to, kind: "question", subject: old.subject,
        text, previous_id: old.id, due: madrid.format(new Date()) });
      errands.set(item.id, record.id);
      one.asked.set(old.id, item.id);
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
    const { mode, turns } = world[area], busy = turns.find(one => one.state === "working");
    return { id: areas[area].agent_id, area, name: areas[area].agent, program: null, model: null, state: mode === "off" ? "off" : busy ? "busy" : mode === "spent" ? "spent" : "ready",
      request_id: busy?.request_id && [...busy.clients].every(id => clients.includes(id)) ? busy.request_id : null };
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
      const code = !own ? "forbidden" : own.mode === "off" ? "agent_off" : own.turns.some(turn => turn.kind === "errand" && live(turn)) ? "busy"
        : own.mode === "spent" || own.errands >= LIMIT.errands || own.starts >= LIMIT.starts ? "daily_limit" : null;
      return { acted: true, agent: own ? shown(area, clients) : null, accepts: !code, code, quota: own ? quotaOf(area) : null, example: config.agents.errands.change,
        turns: mine.map(({ clients: _, ...turn }) => turn), agents: withAgent.map(id => shown(id, clients)) };
    },
    /**
     * Off, or without anything left for today, to see what happens then, with the rules of the real ones: off ends what was
     * under way, spent only what had not started, and when this answers nothing that has ended writes any more. What
     * waited is taken up again when it is back, but not an errand: its person writes it again.
     */
    async set(area, mode) {
      const one = Object.hasOwn(world, area) ? world[area] : null;
      if (!one || !["on", "off", "spent"].includes(mode)) throw new Rejection(400, "invalid_request");
      const back = one.mode !== "on" && mode === "on";
      one.mode = mode;
      if (mode !== "on") {
        for (const turn of one.turns) if (mode === "off" || turn.state === "waiting") end(turn, { state: "failed", code: mode === "off" ? "stopped" : "daily_limit" });
        await Promise.allSettled([...under]);
      }
      if (!back) return;
      const { items } = await perform(keyOf(area), { action: "pending" });
      if (one !== world[area]) return;
      const told = item => one.turns.some(turn => turn.kind === "answered" && turn.request_id === item.id && turn.state !== "failed" && turn.created_at >= item.updated_at);
      for (const item of items) if (!item.sample || item.updated_at) { if (item.state === "open") asked(item); else if (!told(item)) answered(item); }
    },
    /** Whether the requests take nothing more from it today. What it had started ends as usual, and it may still write. */
    spent: area => world[area]?.mode === "spent" && !world[area].turns.some(turn => turn.state === "working"),
    /** Before the requests start again. When it ends, no turn of before can write: they start right after, with nothing in between. */
    async restart() {
      for (;;) {
        for (const { turns } of Object.values(world)) for (const turn of turns) end(turn, { state: "failed", code: "stopped" });
        if (!under.size) break;
        await Promise.allSettled([...under]);
      }
      world = fresh();
      errands.clear();
    },
  };
}
