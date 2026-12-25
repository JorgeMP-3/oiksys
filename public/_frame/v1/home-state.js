// OikSys frame v1 · what Inicio remembers: what each source answered, the view and the open row, what is half written
// and what went wrong with each row. No DOM and no React: whoever draws it subscribes (tests/home-state.test.mjs).
// The view and the open row live in the address, so Back, a refresh and a copied link all lead to the same place; what
// is half written lives in this browser until it is sent.
import { listsOf, flat, nextTo, placeOf, addressOf } from "./home-model.js";
import { perform, needsOf, undoable, undoOf, LEAVES } from "./work-actions.js";

// Each source answers when it can. What arrives in this time is shown at once, so that no row moves under a finger;
// what takes longer joins the list when it comes, and nobody waits for it.
const TOGETHER = 900;

/**
 * @param {object} o
 * @param {Record<string, (from?: string) => Promise<object[] & { next?: string }>>} o.sources  one read per source, that gives rows; each fails alone
 * @param {() => Promise<Map<string, string>>} [o.later]  what was put off
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} [o.drafts]
 */
export function createHome({ sources, later, send, address, drafts = { get: () => null, set() {} }, now = () => new Date() }) {
  const listeners = new Set();
  let state = { ...placeOf(address.search()), sources: Object.fromEntries(Object.keys(sources).map((id) => [id, { kind: "loading", rows: [] }])), later: new Map(), together: false,
    busy: new Set(), problems: new Map(), done: null, focus: null, drafts: {} };
  let lists = listsOf([], state.later, { now: now() });
  const set = (change) => {
    state = { ...state, ...change };
    if (change.sources || change.later) lists = listsOf(Object.values(state.sources).flatMap((source) => source.rows), state.later, { now: now() });
    for (const tell of listeners) tell();
  };
  const with_ = (map, key, value) => { const copy = new Map(map); value == null ? copy.delete(key) : copy.set(key, value); return copy; };
  const rows = () => Object.values(state.sources).flatMap((source) => source.rows);
  const find = (key) => rows().find((row) => row.key === key) ?? null;
  const put = (key, change) => {
    const source = key.slice(0, key.indexOf(":")), own = state.sources[source] ? source : Object.keys(state.sources).find((id) => state.sources[id].rows.some((row) => row.key === key));
    if (!own) return;
    const before = state.sources[own];
    set({ sources: { ...state.sources, [own]: { ...before, rows: change ? before.rows.map((row) => (row.key === key ? { ...row, ...change } : row)) : before.rows.filter((row) => row.key !== key) } } });
  };

  /** Reads a source; with `more`, what comes after what is already here («Ver más antiguas»). */
  async function load(id, more = false) {
    const before = more ? state.sources[id].rows : [], from = more ? state.sources[id].next : null;
    set({ sources: { ...state.sources, [id]: { ...state.sources[id], kind: state.sources[id].rows.length ? "ready" : "loading" } } });
    // 403 and 404: this person or this company does not have that source, and nothing is said about it. A 401 that
    // arrives here is of that module alone (`read` in work-frame.js has seen that the session is open): it is missing.
    const answer = await sources[id](from).then((found) => ({ kind: "ready", rows: [...before, ...found.filter((row) => !before.some((one) => one.key === row.key))], next: found.next ?? null }), (error) => (more ? { ...state.sources[id], failed: true } : { kind: [403, 404].includes(error?.status) ? "absent" : "down", rows: [] }));
    set({ sources: { ...state.sources, [id]: answer } });
  }
  async function start() {
    const show = () => state.together || set({ together: true }), limit = setTimeout(show, TOGETHER);
    await Promise.all([...Object.keys(sources).map((id) => load(id)), later?.().then((known) => set({ later: known }), () => {})]);
    clearTimeout(limit);
    show();
  }

  function go(place, { replace = false } = {}) {
    const next = { view: state.view, open: null, form: false, ...place }, query = addressOf(address.search(), next);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    // Whoever closes a row goes back to it.
    set(state.open && !next.open && !next.form ? { ...next, focus: { key: state.open, at: Date.now() } } : next);
  }

  /** Does an action on a row. The row stays, waiting, until the server says yes; if it says no, it stays with the reason. */
  async function act(action, key, input = {}) {
    const row = find(key);
    if (!row || state.busy.has(key)) return false;
    set({ busy: new Set([...state.busy, key]), problems: with_(state.problems, key, null), done: null });
    const result = await perform(send, action, row, input), busy = new Set(state.busy);
    busy.delete(key);
    if (!result.ok) {
      // Somebody was first: the row as it is now, when the answer brings it.
      if (result.problem.item) put(key, itemOf(result.problem.item));
      set({ busy, problems: with_(state.problems, key, { ...result.problem, action, input }) });
      return false;
    }
    const focus = LEAVES.has(action) ? nextTo(flat(lists, state.view), key) : key, wasOpen = state.open === key, now_ = { ...row, revision: result.body?.revision ?? row.revision };
    if (action === "changes") draft(key, "");
    set({ busy, focus: { key: focus, at: Date.now() }, done: { action, title: row.title, needs: needsOf(action, row), undo: undoable(action, row) ? { action, row: now_, until: state.later.get(key) ?? null } : null } });
    if (action === "later") set({ later: with_(state.later, key, input.until) });
    else if (action === "back") set({ later: with_(state.later, key, null) });
    else if (action === "assign") put(key, { people: input.people ?? row.people, revision: result.body?.revision ?? row.revision });
    // What has been seen stays, among the ones already read.
    else if (action === "seen") put(key, { unread: false, actions: row.actions.filter((one) => !["seen", "later"].includes(one)) });
    else put(key, null);
    if (wasOpen && LEAVES.has(action)) { go({ open: null }, { replace: true }); set({ focus: { key: focus, at: Date.now() } }); }
    return true;
  }
  /** Takes back the last thing done. The row returns when the server says so. */
  async function undo() {
    const last = state.done?.undo;
    if (!last) return;
    const [action, input] = undoOf(last.action), result = await perform(send, action, last.row, input);
    if (!result.ok) return set({ done: { ...state.done, undo: last, problem: result.problem } });
    if (last.action === "later") set({ later: with_(state.later, last.row.key, last.until) });
    else {
      const { source, key } = last.row, back = { ...last.row, revision: result.body?.revision ?? last.row.revision };
      set({ sources: { ...state.sources, [source]: { ...state.sources[source], rows: [...state.sources[source].rows.filter((row) => row.key !== key), back] } } });
    }
    set({ done: null, focus: { key: last.row.key, at: Date.now() } });
  }
  function draft(key, value) {
    drafts.set(key, value || null);
    set({ drafts: { ...state.drafts, [key]: value } });
  }

  return {
    start, load, go, act, undo, draft, find,
    state: () => state, lists: () => lists,
    draftOf: (key) => state.drafts[key] ?? drafts.get(key) ?? "",
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => set(placeOf(address.search())),
    /** Reads again the source of a row, after an answer that never came. */
    check: async (key) => { const row = find(key); set({ problems: with_(state.problems, key, null) }); if (row) await load(Object.keys(state.sources).find((id) => state.sources[id].rows.some((one) => one.key === key))); },
    forget: (key) => set({ problems: with_(state.problems, key, null) }),
    dismiss: () => set({ done: null }),
    /** A row that this page has just created. */
    add: (source, row, done = null) => set({ sources: { ...state.sources, [source]: { ...state.sources[source], rows: [...state.sources[source].rows, row] } }, done, focus: { key: row.key, at: Date.now() } }),
  };
}

// The row as the answer of a 409 says it is now (oiksys-work.v1, «If somebody was first»).
const itemOf = (item) => ({ ...(typeof item.title === "string" ? { title: item.title } : {}), ...("due" in item ? { due: item.due } : {}), ...(item.revision != null ? { revision: item.revision } : {}),
  ...(Array.isArray(item.people) ? { people: item.people } : {}) });
