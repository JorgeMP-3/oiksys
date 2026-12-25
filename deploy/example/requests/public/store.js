// Peticiones: what has been read, where one is and what is sent. Nothing is drawn here (view.js, my-agent.js), and nothing
// is decided about who may do what: the server says it with each request (`next_action`, `grants`).
import { drafts, read, send } from "./frame.js";
import T from "./texts.js";

const API = "/api/requests/v1/", VIEWS = { respondidas: "saved", agente: "agent" }, NAMES = { saved: "respondidas", agent: "agente" };
const EVERY = { board: 4000, mine: 15_000, busy: 2000 };
const listeners = new Set();
export const watch = (tell) => { listeners.add(tell); };
export const state = { kind: "loading", stale: false, board: null, mine: null, extra: null, place: placeOf(), q: "", busy: false, problem: null, done: null, guides: null, lost: false };
export const draw = () => listeners.forEach((tell) => tell());
const set = (change) => { Object.assign(state, change); draw(); };

function placeOf() {
  const query = new URLSearchParams(location.search);
  return { view: VIEWS[query.get("ver")] ?? "open", open: query.get("item"), form: query.get("nueva"), client: query.get("client") };
}
export function hrefOf(place) {
  const query = new URLSearchParams();
  for (const [name, value] of [["ver", NAMES[place.view]], ["item", place.open], ["nueva", place.form], ["client", place.client]]) if (value) query.set(name, value);
  return location.pathname + (query.size ? "?" + query : "");
}

// ── Reading ──
const rowOf = (id) => state.board?.items.find((row) => row.id === id) ?? state.board?.changes.find((row) => row.id === id) ?? null;
/** The open request. An answer that another one has replaced is no longer in the list, and it is read apart. */
export const current = () => { const { open } = state.place; return !open ? null : rowOf(open) ?? (state.extra?.id === open ? state.extra.row : null); };

let turn = 0, last = { board: 0, mine: 0 };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function readBoard() {
  const mine = ++turn;
  last.board = Date.now();
  let board;
  try { board = await read(API + "board"); }
  catch (error) {
    if (mine !== turn) return;
    // Without permission nothing that had been read stays. If nobody answers, what there was does, and it says so.
    if ([403, 404].includes(error?.status)) return set({ kind: "denied", board: null, mine: null, extra: null });
    return set(state.board ? { stale: true } : { kind: "down" });
  }
  if (mine !== turn) return;
  const before = state.kind + state.stale, changed = !same(board, state.board);
  Object.assign(state, { kind: "ready", stale: false, board });
  if (changed || before !== "readyfalse") draw();
  await readExtra();
}
async function readExtra() {
  const { open } = state.place;
  if (!open || rowOf(open)) return state.extra ? set({ extra: null }) : undefined;
  let row = null;
  try { row = (await read(API + "threads/" + encodeURIComponent(open))).item; }
  catch (error) { if (![400, 404].includes(error?.status)) return; }
  if (state.place.open === open && !same(state.extra, { id: open, row })) set({ extra: { id: open, row } });
}
async function readMine() {
  last.mine = Date.now();
  let mine = null;
  try { mine = await read(API + "my-agent"); }
  // 404: no agents are connected, and the page has no such part. Anything else is that nobody answers now.
  catch (error) { if (error?.status !== 404 && state.mine) return; }
  const sent = drafts.get("errand"), lost = Boolean(sent && mine && !mine.turns.some(({ id }) => id === sent));
  if (lost) drafts.set("errand", "");
  if (!same(mine, state.mine) || (lost && !state.lost)) set({ mine, lost: lost || state.lost });
}
const working = () => Boolean(state.mine && (state.mine.turns.some((one) => ["waiting", "working"].includes(one.state)) || state.mine.agents.some((agent) => agent.state === "busy")));
export const again = () => Promise.all([readBoard(), readMine()]);
setInterval(() => {
  if (document.hidden || state.kind === "denied") return;
  const now = Date.now();
  if (now - last.board >= EVERY.board) readBoard();
  if (now - last.mine >= (working() ? EVERY.busy : EVERY.mine)) readMine();
}, 1000);
addEventListener("requests:moved", again);

// ── Moving ──
export function go(place, { replace = false } = {}) {
  const next = { ...state.place, open: null, form: null, ...place };
  const href = hrefOf(next);
  if (href !== location.pathname + location.search) history[replace ? "replaceState" : "pushState"](null, "", href);
  Object.assign(state, { place: next, problem: null, done: place.keep ? state.done : null, guides: null, extra: null });
  delete state.place.keep;
  draw();
  if (state.board) readExtra();
}
addEventListener("popstate", () => { Object.assign(state, { place: placeOf(), problem: null, done: null, guides: null, extra: null }); draw(); readExtra(); });

// ── Sending ──
const kindOf = (status, code) => (code === "human_required" ? "human" : status === 409 ? "changed" : status === 404 ? "gone" : status === 403 ? "denied" : "down");
/** One write, once. When nobody knows whether it was saved it says so, and it is never sent again by itself. */
async function post(route, body) {
  let answer;
  try { answer = await send(API + route, body); } catch { return { problem: "unknown" }; }
  // The guide of the demonstration listens to this, to say what comes next without waiting for its own turn.
  dispatchEvent(new Event("requests:changed"));
  return answer.status === 200 ? { value: answer.body } : { problem: kindOf(answer.status, answer.body?.error?.code), code: answer.body?.error?.code };
}
export async function act(command, { done, more = "", undo = null, open, view } = {}) {
  if (state.busy) return false;
  set({ busy: true, problem: null, done: null });
  const { value, problem } = await post("person", command);
  state.busy = false;
  if (problem) { set({ problem }); await readBoard(); return false; }
  state.done = done ? { name: T.done[done], more, undo } : null;
  if (open !== undefined || view) go({ view: view ?? state.place.view, open: open === true ? value.item.id : open ?? null, keep: true });
  await again();
  return value;
}
/** What the area has written about the clients that wait for it, to answer by hand. */
export async function readGuides() {
  const { value } = await post("person", { action: "pending" });
  if (value) set({ guides: value.guides });
}
export async function writeToAgent(text) {
  if (state.busy) return "busy";
  set({ busy: true, lost: false });
  const { value, problem, code } = await post("my-agent", { text });
  state.busy = false;
  if (value) { drafts.set("errand", value.turn.id); drafts.set("agent", ""); }
  await again();
  draw();
  return value ? null : T.agent.problems[code] ? code : "down";
}
/** The order that the guide offers, to see what becomes of it. */
export const readOrder = () => read(API + "guide").then(({ order, agent }) => ({ ...order, to: agent?.area }), () => null);

export const me = () => state.board?.actor;
