// Where a person and their own agent meet: docs/contracts/oiksys-requests-my-agent-v1.md. On one side the page, by the
// route of the server, which has already said who the person is. On the other the door, which starts the turns and sees
// every action. In memory, like the rest of the example.
import { randomBytes } from "node:crypto";
import { Rejection } from "../requests/board.mjs";
import { AREAS, ERRANDS } from "./texts.mjs";

const SILENCE = 15_000, SHOWN = 20, REST = 15 * 60_000, LONGEST = 8 * 24 * 60 * 60_000, MODES = ["on", "off", "spent"];
const refuse = (status, code, extra) => { throw new Rejection(status, code, extra); };

export function openDesk({ budget, now = Date.now }) {
  const at = () => new Date(now()).toISOString(), stations = new Map(), turns = [], writing = new Set();
  // How many times the requests have begun or ended starting again. It is odd meanwhile, and then nobody starts.
  let round = 0;
  const station = area => { if (!stations.has(area)) stations.set(area, { program: null, model: null, seen: -Infinity, left: Infinity, mode: "on", switched: 0, rest: null }); return stations.get(area); };
  const ofArea = area => turns.filter(turn => turn.area === area);
  const silent = area => now() - station(area).seen > SILENCE, off = area => station(area).mode === "off" || silent(area);
  const resting = area => { const { rest } = station(area); return rest && now() < rest.until ? rest : null; };
  const underWay = area => ofArea(area).find(turn => turn.state === "working");

  /** What an agent that is off had under way, or was about to start, has ended there. */
  function tidy(area) { if (off(area)) for (const turn of ofArea(area)) desk.end(turn, { code: "stopped" }); }

  /** What is left today, with what the server's own limit leaves. Null when nobody can say. */
  async function quota(area) {
    if (off(area)) return null;
    try {
      const all = await budget.look(area), none = station(area).mode === "spent" && { remaining: 0 };
      return { day: all.day, errands: { ...all.errands, ...none }, starts: { ...all.starts, ...none }, writes: { ...all.writes, remaining: Math.min(all.writes.remaining, station(area).left) } };
    } catch { return null; }
  }
  function agent(area, left, clients) {
    const turn = underWay(area), { program, model } = station(area);
    const state = off(area) || !left ? "off" : turn ? "busy" : left.starts.remaining < 1 || left.writes.remaining < 1 ? "spent" : resting(area) ? "account_limit" : "ready";
    return { id: AREAS[area].agent_id, area, name: AREAS[area].agent, program, model, state, request_id: state === "busy" && clients.includes(turn.client) ? turn.request_id : null, back_at: state === "account_limit" ? resting(area).back : null };
  }
  /** Why an errand would not be taken now, or null. */
  function refusal(area, left) {
    if (!left) return [409, "agent_off"];
    if (ofArea(area).some(turn => turn.kind === "errand" && ["waiting", "working"].includes(turn.state))) return [409, "busy"];
    if ([left.errands, left.starts, left.writes].some(one => one.remaining < 1)) return [429, "daily_limit", { quota: left }];
    return null;
  }
  function add(area, fields) {
    const turn = { area, client: null, clients: new Set(), id: `t_${randomBytes(8).toString("hex")}`, kind: "errand", text: null, request_id: null, errand_id: null, state: "waiting", code: null, switched: false,
      created_at: at(), started_at: null, ended_at: null, steps: [], answer: null, usage: null, ...fields };
    turns.push(turn);
    // Only what can still be shown is kept.
    const old = ofArea(area).filter(one => !["waiting", "working"].includes(one.state)).slice(0, -SHOWN);
    for (const one of old) turns.splice(turns.indexOf(one), 1);
    return turn;
  }
  const shown = ({ area: _, client: _client, clients: _clients, switched: _switched, ...turn }) => structuredClone(turn);

  const desk = {
    // --- the page ---
    /** What the route answers. `area`: the one whose agent is this person's, or null. `clients`: what they may read now. */
    async page({ area, clients, command }) {
      if (command !== undefined) {
        if (!area) refuse(403, "forbidden");
        if (!command || typeof command !== "object" || Array.isArray(command) || Object.keys(command).join() !== "text") refuse(400, "invalid_request");
        return { turn: await desk.write(area, command.text) };
      }
      Object.keys(AREAS).forEach(tidy);
      const left = Object.fromEntries(await Promise.all(Object.keys(AREAS).map(async key => [key, await quota(key)])));
      const no = area ? refusal(area, left[area]) : [403, "forbidden"];
      return { agent: area ? agent(area, left[area], clients) : null, accepts: !no, code: no?.[1] ?? null, quota: area ? left[area] : null, example: ERRANDS.change ?? null,
        turns: area ? ofArea(area).filter(turn => [...turn.clients].every(client => clients.includes(client))).reverse().slice(0, SHOWN).map(shown) : [],
        agents: Object.keys(AREAS).map(key => agent(key, left[key], clients)) };
    },
    async write(area, text) {
      tidy(area);
      if (typeof text !== "string" || !text.trim() || text.length > 2000 || text.includes("\0")) refuse(400, "invalid_request");
      const since = round, { switched } = station(area), no = refusal(area, await quota(area));
      // While the count answered, the requests have started again: it was about the ones of before.
      if (since !== round || round % 2) refuse(503, "unavailable");
      // Or its agent has been switched: what it accepts now is another thing.
      if (switched !== station(area).switched) return desk.write(area, text);
      if (no) refuse(...no);
      return shown(add(area, { text: text.trim() }));
    },
    // --- the guide of the demonstration ---
    /**
     * `off`: nobody starts for that area, and what was under way ends there. `spent`: nobody starts, as when its day is used
     * up. `on`: as before, and it takes up what waits. When it answers, a turn it has ended writes nothing more. It only
     * takes away: it neither connects a program nor gives back what the day has spent.
     */
    async set(area, mode) {
      if (!Object.hasOwn(AREAS, area) || !MODES.includes(mode)) refuse(400, "invalid_request");
      Object.assign(station(area), { mode, switched: station(area).switched + 1 });
      if (mode === "on") return;
      for (const turn of ofArea(area)) if (mode === "off" || turn.state === "waiting") {
        if (turn.state === "working") turn.switched = true;
        desk.end(turn, { code: mode === "off" ? "stopped" : "daily_limit" });
      }
      await Promise.allSettled(writing);
    },
    /**
     * Before the requests start again, and with nothing between its end and theirs. It forgets the turns, and when it ends no
     * turn of before can write. All the agents are on again. What the day has spent stays spent.
     */
    async restart() {
      const mine = round += round % 2 ? 2 : 1;
      for (const turn of turns.splice(0)) desk.end(turn, { code: "stopped" });
      await Promise.allSettled(writing);
      for (const one of stations.values()) one.mode = "on";
      if (round === mine) round++;
    },
    // --- the door ---
    /** Which requests these are. What was read in another round starts nobody. */
    round: () => round,
    /** Whether somebody can start for that area, with what was read in the round `since`: a pass, or null. It lasts until somebody touches the guide. */
    pass: (area, since) => since === round && round % 2 === 0 && station(area).mode === "on" ? `${round} ${station(area).switched}` : null,
    /** What the server's own limit of writes leaves now. */
    left(area, remaining) { station(area).left = remaining; },
    /** The account of its program has no room until `back`, an ISO date, or nobody knows until when. Meanwhile no request starts it, only its person. */
    rest(area, back) {
      const at = Date.parse(back ?? ""), known = at > now() && at < now() + LONGEST;
      station(area).rest = { back: known ? new Date(at).toISOString() : null, until: known ? at : now() + REST };
    },
    rested(area) { station(area).rest = null; },
    resting: area => Boolean(resting(area)),
    /** A write of a turn, on its way to the server. */
    hold(write) { writing.add(write); return write.finally(() => writing.delete(write)); },
    /** An agent has asked what there is. `left`: what the server's own limit of writes leaves. */
    seen(area, { program, left } = {}) { Object.assign(station(area), { seen: now(), ...(program && { program }), ...(left !== undefined && { left }) }); },
    /** It has said that it leaves. */
    gone(area) { station(area).seen = -Infinity; },
    silent,
    tidy,
    waiting: area => ofArea(area).find(turn => turn.state === "waiting"),
    begin(area, turn, row) {
      const origin = row && turns.findLast(one => one.area === area && one.steps.some(step => step.action === "ask" && step.request_id === row.id));
      const errand = origin && (origin.kind === "errand" ? origin : turns.find(one => one.id === origin.errand_id));
      const one = turn ?? add(area, { kind: row.state, request_id: row.id, errand_id: errand?.id ?? null, client: row.client_id, clients: new Set([row.client_id]) });
      Object.assign(one, { state: "working", started_at: at() });
      return { turn: one, text: one.text ?? errand?.text ?? null };
    },
    /** An action has ended: what it was, and the clients of what the agent has read. */
    step(turn, { action, q, id, feedback }, { status, data }) {
      if (turn.state !== "working") return;
      for (const one of [data.item, ...(data.items ?? []), ...(data.guides ?? [])]) if (one?.client_id) turn.clients.add(one.client_id);
      turn.steps.push({ at: at(), action, ok: status === 200, code: data.error?.code ?? null, q: action === "search" && q ? String(q).slice(0, 160) : null, count: data.items?.length ?? (action === "search" && data.item ? 1 : null),
        request_id: data.item?.id ?? data.request_id ?? (typeof id === "string" ? id.slice(0, 80) : null), returned: action === "answer" && feedback !== undefined });
    },
    end(turn, { code = null, answer = null, usage = null, model } = {}) {
      if (["done", "failed"].includes(turn.state)) return;
      if (model) station(turn.area).model = model;
      Object.assign(turn, { state: code ? "failed" : "done", code, answer, usage, ended_at: at() });
      // The same request, tried again and again while the account has no room, is seen once.
      const vain = one => one.code === "account_limit" && one.kind !== "errand" && !one.steps.length;
      if (vain(turn)) for (const one of ofArea(turn.area)) if (one !== turn && vain(one) && one.request_id === turn.request_id) turns.splice(turns.indexOf(one), 1);
    },
  };
  return desk;
}
