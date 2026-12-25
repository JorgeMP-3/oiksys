// OikSys frame v1 · what Inicio remembers: what each source answered, the view and the open row, and what went wrong
// with each row. No DOM and no React: whoever draws it subscribes (tests/home-state.test.mjs).
// The view and the open row live in the address, so Back, a refresh and a copied link all lead to the same place.
import T from "./es-work.js";
import { listsOf, flat, nextTo, placeOf, addressOf } from "./home-model.js";
import { onTheWay, perform, LEAVES, TOGETHER } from "./work-actions.js";

/**
 * @param {object} o
 * @param {Record<string, (from?: string) => Promise<object[] & { next?: string }>>} o.sources  one read per source, that gives rows; each fails alone
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 */
export function createHome({ sources, send, address, now = () => new Date() }) {
  const { track, ended } = onTheWay();
  const listeners = new Set(), place = () => placeOf(address.search());
  let state = { ...place(), sources: Object.fromEntries(Object.keys(sources).map((id) => [id, { kind: "loading", rows: [] }])), together: false,
    busy: new Set(), problems: new Map(), done: null, gone: null, focus: null, read: null };
  let lists = listsOf([], { now: now() });
  const set = (change) => {
    state = { ...state, ...change };
    if (change.sources) lists = listsOf(rows(), { now: now() });
    for (const tell of listeners) tell();
  };
  const with_ = (map, key, value) => { const copy = new Map(map); value == null ? copy.delete(key) : copy.set(key, value); return copy; };
  const rows = () => Object.values(state.sources).flatMap((source) => source.rows);
  const find = (key) => rows().find((row) => row.key === key) ?? null;
  // The read a row came from: a row of Anuncios is `offers:…` or `ads:…`, and both come from `signals`.
  const sourceOf = (key) => { const id = key.slice(0, key.indexOf(":")); return state.sources[id] ? id : Object.keys(state.sources).find((one) => state.sources[one].rows.some((row) => row.key === key)); };
  const put = (key, change) => {
    const own = sourceOf(key);
    if (!own) return;
    const before = state.sources[own];
    set({ sources: { ...state.sources, [own]: { ...before, rows: change ? before.rows.map((row) => (row.key === key ? { ...row, ...change } : row)) : before.rows.filter((row) => row.key !== key) } } });
  };

  // 403 and 404: this person or this company does not have that source, and nothing is said about it. A 401 that
  // arrives here is of that module alone (`read` in work-frame.js has seen that the session is open): it is missing.
  const failed = (error, rows) => ([403, 404].includes(error?.status) ? { kind: "absent", rows: [] } : { kind: "down", rows });
  /** Reads a source; with `more`, what comes after what is already here («Ver más antiguas»). */
  async function load(id, more = false, first = false) {
    const before = more ? state.sources[id].rows : [], from = more ? state.sources[id].next : null;
    set({ sources: { ...state.sources, [id]: { ...state.sources[id], kind: state.sources[id].rows.length ? "ready" : "loading" } } });
    const answer = await sources[id](from).then((found) => ({ kind: "ready", rows: [...before, ...found.filter((row) => !before.some((one) => one.key === row.key))], next: found.next ?? null, all: found.all ?? null, pages: more ? (state.sources[id].pages ?? 1) + 1 : 1 }), (error) => (more ? { ...state.sources[id], failed: true } : failed(error, state.sources[id].rows)));
    set({ sources: { ...state.sources, [id]: first && pushes(answer) ? { kind: "held", rows: [], held: answer } : answer }, ...(answer.kind === "ready" ? { read: now() } : {}) });
    stillThere();
  }
  // What a slow source brings once the list is on screen does not push the rows that somebody is about to press: it is
  // held, and the page says how many there are until they ask to see them.
  const held = () => Object.values(state.sources).flatMap((source) => source.held?.rows ?? []);
  const withHeld = (more = []) => listsOf([...rows(), ...held(), ...more], { now: now() });
  const pushes = (answer) => state.together && flat(lists, state.view).length > 0 && !answer.rows.some((row) => row.key === state.open) && flat(withHeld(answer.rows), state.view).length > flat(lists, state.view).length;
  const letIn = () => (held().length ? { sources: Object.fromEntries(Object.entries(state.sources).map(([id, source]) => [id, source.held ?? source])) } : {});
  /** What is open and is in no list any more, once everything has answered: the list as always, and one line that says it. */
  function stillThere() {
    const kinds = Object.values(state.sources).map((source) => source.kind);
    if (!state.open || find(state.open) || kinds.includes("loading")) return;
    go({ open: null }, { replace: true });
    // What could not be read may still be waiting, and the list already says that something is missing.
    if (!kinds.includes("down")) set({ gone: {} });
  }
  async function start() {
    const show = () => state.together || set({ together: true }), limit = setTimeout(show, TOGETHER);
    await Promise.all(Object.keys(sources).map((id) => load(id, false, true)));
    clearTimeout(limit);
    show();
  }

  // One round at a time; whoever comes back during one gets another, because that one may have asked too early.
  let looking = null, again = false, strict = false;
  /** Reads everything again, when somebody comes back to the tab, and shows it at once: no row moves twice. With `sure`, what cannot be read again does not stay. */
  function fresh(sure = false) {
    // The first read may still be on its way: with `sure` it was asked for before they left, and it counts for nothing.
    if (!state.together && !sure) return Promise.resolve();
    again = true;
    strict ||= sure;
    return looking ??= (async () => { while (again) { again = false; await look(); } })().finally(() => { looking = null; strict = false; });
  }
  async function look() {
    // What was asked for before they left, or done, is answered first: it would put back what this is about to take away.
    if (strict) await ended();
    // The name in what was just done is of a minute ago.
    if (strict && state.done) set({ done: null });
    const before = state.sources, ids = Object.keys(sources).filter((id) => before[id].kind !== "loading");
    const found = await Promise.all(ids.map(async (id) => {
      try {
        // As many pages as there are on screen.
        const all = { kind: "ready", rows: [], next: null, all: null, pages: 0 };
        do { const some = await sources[id](all.next ?? undefined); Object.assign(all, { rows: [...all.rows, ...some.filter((row) => !all.rows.some((one) => one.key === row.key))], next: some.next ?? null, all: some.all ?? null, pages: all.pages + 1 }); } while (all.next && all.pages < (before[id].pages ?? 1));
        return all;
      } catch (error) { return failed(error, strict ? [] : before[id].rows); }
    }));
    // What the person has done meanwhile in a source is newer than what was read of it.
    const kept = ids.map((id, i) => [id, found[i]]).filter(([id]) => state.sources[id] === before[id] && !before[id].rows.some((row) => state.busy.has(row.key)));
    set({ sources: { ...state.sources, ...Object.fromEntries(kept) }, ...(kept.some(([, answer]) => answer.kind === "ready") ? { read: now() } : {}) });
    // Whether they may still see what they have just done, nobody says once it is in no list: it is not named any more.
    if (state.done && !find(state.done.key)) set({ done: null });
    stillThere();
  }

  function go(to, { replace = false } = {}) {
    const next = { view: state.view, open: null, ...to }, query = addressOf(address.search(), next);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    // What was said of the last thing goes when the next one opens: it would cover its buttons.
    const said = { gone: null, ...(next.open ? { done: null } : {}) };
    // Whoever closes a row goes back to it.
    set({ ...next, ...said, ...(next.view === state.view ? {} : letIn()), ...(state.open && !next.open ? { focus: { key: state.open, at: Date.now() } } : {}) });
  }

  /** Does an action on a row. The row stays, waiting, until the server says yes; if it says no, it stays with the reason. */
  async function act(action, key) {
    const row = find(key);
    if (!row || state.busy.has(key)) return false;
    // Nobody knows whether the last one was saved: it is looked at before anything else is sent.
    if (state.problems.get(key)?.kind === "unknown") { await check(key); return false; }
    set({ busy: new Set([...state.busy, key]), problems: with_(state.problems, key, null), done: null, gone: null });
    const result = await perform(send, action, row), busy = new Set(state.busy);
    busy.delete(key);
    if (!result.ok) {
      const { problem } = result;
      set({ busy, problems: with_(state.problems, key, { ...problem, action }) });
      // Somebody was first: it is read again.
      if (["changed", "gone"].includes(problem.kind)) {
        await load(sourceOf(key));
        if (!find(key)) set({ problems: with_(state.problems, key, null), gone: {} });
      }
      // What the server refuses is not offered again, and whether they may still see the row is asked again.
      if (problem.kind === "denied") {
        const refuse = () => find(key) && put(key, { actions: row.actions.filter((one) => one !== action && !(DECIDES.has(action) && DECIDES.has(one))) });
        refuse();
        const source = sourceOf(key);
        await load(source);
        refuse();
        // Nor could it be read whether they may still see it: until it can, it is not on screen.
        if (state.sources[source].kind === "down" && find(key)) {
          put(key, null);
          if (state.open === key) go({ open: null }, { replace: true });
          set({ problems: with_(state.problems, key, null), gone: { unsure: true } });
        }
      }
      return false;
    }
    const leaves = LEAVES.has(action), focus = leaves ? nextTo(flat(lists, state.view), key) : key, wasOpen = state.open === key;
    set({ busy, focus: { key: focus, at: Date.now() }, done: { key, action, title: row.title } });
    // What has been seen stays, among the ones already read.
    if (action === "seen") put(key, { unread: false, actions: row.actions.filter((one) => one !== "seen") });
    else put(key, null);
    if (wasOpen && leaves) { go({ open: null }, { replace: true }); set({ focus: { key: focus, at: Date.now() } }); }
    return true;
  }
  /** After an answer that never came: it reads again, and says whether it was saved. */
  async function check(key) {
    const row = find(key), problem = state.problems.get(key);
    if (!row || !problem || state.busy.has(key)) return;
    const { action } = problem, source = sourceOf(key), busy = new Set(state.busy).add(key);
    set({ busy });
    await load(source);
    const left = new Set(state.busy), now_ = find(key);
    left.delete(key);
    set({ busy: left });
    if (state.sources[source].kind !== "ready") return;
    const saved = action === "seen" && Boolean(now_) && !now_.unread;
    // A row that is no longer here may have gone for another reason: only that is known, and only that is said.
    const said = saved ? "checked" : now_ ? null : "left";
    set({ problems: with_(state.problems, key, said ? null : { kind: "notSaved", action }), ...(said ? { gone: null, done: { key, action: said, title: row.title } } : {}) });
  }

  return {
    start: track(start), load: track(load), fresh, go, act: track(act), check: track(check), find,
    state: () => state, lists: () => lists,
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => { set({ ...place(), ...letIn(), done: null, gone: null }); stillThere(); },
    dismiss: () => set({ done: null, gone: null }),
    /** How many rows of this view came late and wait to be seen, and showing them, with the focus in the first one. */
    late: () => flat(withHeld(), state.view).length - flat(lists, state.view).length,
    show: () => { const seen = new Set(flat(lists, state.view).map((row) => row.key)), first = flat(withHeld(), state.view).find((row) => !seen.has(row.key)); set({ ...letIn(), ...(first ? { focus: { key: first.key, at: Date.now() } } : {}) }); },
    /** The network is back: what could not be read is asked for again. */
    back: track(() => Promise.all(Object.keys(state.sources).filter((id) => state.sources[id].kind === "down").map((id) => load(id)))),
    /** Everything in the lists, for the search box. */
    found: () => ["mine", "arrived"].flatMap((view) => flat(lists, view).map((row) => ({ title: row.title, url: addressOf("", { view, open: row.key }), context: T.home.views[view] }))),
  };
}

// Looking at a piece to approve it and approving it are one permission.
const DECIDES = new Set(["review", "approve"]);
