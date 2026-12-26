// OikSys frame v1 · what Inicio remembers: what each source answered, the view and the open row, and what went wrong
// with each row. No DOM and no React: whoever draws it subscribes (tests/home-state.test.mjs).
// The view and the open row live in the address, so Back, a refresh and a copied link all lead to the same place.
import T from "./es-work.js";
import { about, DECIDES, isAbsent, listsOf, flat, mineToo, nextTo, placeOf, addressOf, localDay } from "./home-model.js";
import { onTheWay, perform, undoOf, LEAVES, TOGETHER } from "./work-actions.js";

/**
 * @param {object} o
 * @param {Record<string, (from?: string) => Promise<object[] & { next?: string }>>} o.sources  one read per source, that gives rows; each fails alone
 * @param {() => Promise<Map<string, string>>} [o.later]  what was put off
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 */
export function createHome({ sources, later, send, address, now = () => new Date() }) {
  const { track, ended } = onTheWay();
  const listeners = new Set(), place = () => placeOf(address.search());
  let state = { ...place(), sources: Object.fromEntries(Object.keys(sources).map((id) => [id, { kind: "loading", rows: [] }])), later: new Map(), laterDown: false, together: false,
    busy: new Set(), problems: new Map(), done: null, gone: null, focus: null, read: null };
  let lists = listsOf([], state.later, { now: now() });
  const set = (change) => {
    state = { ...state, ...change };
    if (change.sources || change.later) lists = listsOf(rows(), state.later, { now: now() });
    for (const tell of listeners) tell();
  };
  const with_ = (map, key, value) => { const copy = new Map(map); value == null ? copy.delete(key) : copy.set(key, value); return copy; };
  const rows = () => Object.values(state.sources).flatMap((source) => source.rows);
  // What each source has answered, also while its rows are held.
  const told = () => Object.entries(state.sources).map(([id, source]) => [id, source.held ?? source]);
  /** What could not be read, by its name (`missingNames`), what was read by halves, where there is more, and which sources would have to be read again. */
  function lacks() {
    const sources = told(), of = ([id, source], field) => (source.kind === "down" ? (field === "missing" ? [id] : []) : source[field] ?? []), names = (field) => [...new Set(sources.flatMap((one) => of(one, field)))];
    const unread = state.laterDown ? ["later"] : [];
    return { missing: [...names("missing"), ...unread], partial: names("partial"), more: sources.flatMap((one) => of(one, "more")), again: [...sources.filter((one) => of(one, "missing").length || of(one, "partial").length).map(([id]) => id), ...unread] };
  }
  // Whether there is more than what is here, in every source or in the one of a row: that row may be in the rest.
  const isShort = ([, { next, missing = [], partial = [], more = [] }]) => Boolean(next || missing.length || partial.length || more.length);
  const partly = (key) => { const id = key.slice(0, key.indexOf(":")); return told().some((one) => one[0] === (["offers", "ads", "ready"].includes(id) ? "signals" : id) && isShort(one)); };
  const find = (key) => rows().find((row) => row.key === key) ?? null;
  // The read a row came from: a row of Anuncios is `offers:…` or `ads:…`, and both come from `signals`.
  const sourceOf = (key) => { const id = key.slice(0, key.indexOf(":")); return state.sources[id] ? id : Object.keys(state.sources).find((one) => state.sources[one].rows.some((row) => row.key === key)); };
  const put = (key, change) => {
    const own = sourceOf(key);
    if (!own) return;
    set({ sources: { ...state.sources, [own]: withRows(own, (rows) => (change ? rows.map((row) => (row.key === key ? { ...row, ...change } : row)) : rows.filter((row) => row.key !== key))) } });
  };
  // What this person does with a row is also done in what is held.
  const withRows = (id, of) => { const { held, ...source } = state.sources[id]; return { ...source, rows: of(source.rows), ...(held ? { held: { ...held, rows: of(held.rows) } } : {}) }; };

  // `isAbsent`: this person or this company does not have that source, and nothing is said about it. A 401 that
  // arrives here is of that module alone (`read` in work-frame.js has seen that the session is open): it is missing.
  const failed = (error, rows) => (isAbsent(error) ? { kind: "absent", rows: [] } : { kind: "down", rows });
  // What a source answered: its rows, and what there is to say of them. Whoever made a piece may not approve it: what the
  // server said once is not offered again by an answer that comes later.
  const refused = new Set(), known = (rows) => rows.map((row) => (refused.has(row.key) ? mineToo(row) : row));
  // `beyond`: how many wait there and have not come, when the source says how many there are in all.
  const answered = (found, before = []) => {
    const { total, ...rest } = about(found), rows = [...before, ...known(found.filter((row) => !before.some((one) => one.key === row.key)))];
    return { kind: "ready", rows, ...rest, beyond: total === null ? 0 : Math.max(0, total - rows.filter((row) => row.kind !== "notice" || row.unread).length) };
  };
  // As many pages as there are on screen: a row of the second one is not gone because the first one is read again.
  const whole = async (id, pages = state.sources[id].pages ?? 1) => { let all = { rows: [], next: null, pages: 0 }; do all = { ...answered(await sources[id](all.next ?? undefined), all.rows), pages: all.pages + 1 }; while (all.next && all.pages < pages); return all; };
  // Without knowing what was put off, everything is in its list as if nothing were, and the page says that it could not be read.
  // Two reads of it may cross, and somebody may put something off meanwhile: an answer asked for before the one that is here
  // does not count, and what this person has put off or brought back since it was asked for goes over it. It is looked at
  // when it is shown, because the rest of what is read may take longer.
  const moved = [];
  let asked = 0, shown = 0;
  const putOff = (key, until) => { moved.push([key, until]); return { later: with_(state.later, key, until) }; };
  const askLater = () => {
    const turn = ++asked, from = moved.length;
    return later().then((known) => () => {
      if (turn < shown) return {};
      shown = turn;
      return { later: moved.slice(from).reduce((all, [key, until]) => with_(all, key, until), known), laterDown: false };
    }, () => () => (turn < shown ? {} : { laterDown: true }));
  };
  const readLater = () => askLater().then((change) => { set(change()); return !state.laterDown; });
  const latest = new Map();
  /** Reads a source; with `more`, what comes after what is already here («Ver más antiguas»). When that fails, what was here stays and `failed` says it. */
  function load(id, more = false, first = false) {
    if (id === "later") return readLater();
    const from = more ? state.sources[id].next : null;
    set({ sources: { ...state.sources, [id]: { ...state.sources[id], kind: state.sources[id].rows.length ? "ready" : "loading" } } });
    const here = state.sources[id], show = (answer) => {
      set({ sources: { ...state.sources, [id]: first && pushes(answer) ? { kind: "held", rows: state.sources[id].rows, held: answer } : answer }, ...(answer.kind === "ready" ? { read: now() } : {}) });
      stillThere();
    };
    if (more) return sources[id](from).then((found) => ({ ...answered(found, state.sources[id].rows), pages: (state.sources[id].pages ?? 1) + 1 })).catch(() => ({ ...state.sources[id], failed: true })).then(show);
    const reading = whole(id).catch((error) => failed(error, state.sources[id].rows)).then((answer) => {
      // Of two that cross, the one asked for last counts. And what this person has done meanwhile, what they have just
      // seen, is newer than what was read: it is read again.
      if (latest.get(id) !== reading) return latest.get(id);
      return state.sources[id] === here ? show(answer) : load(id, false, first);
    });
    latest.set(id, reading);
    return reading;
  }
  // What a slow source brings once the list is on screen does not push the rows that somebody is about to press: it is
  // held, and the page says how many there are until they ask to see them.
  const held = () => Object.values(state.sources).flatMap((source) => source.held?.rows ?? []);
  const withHeld = (more = []) => listsOf([...new Map([...more, ...held(), ...rows()].map((row) => [row.key, row])).values()], state.later, { now: now() });
  const pushes = (answer) => state.together && flat(lists, state.view).length > 0 && !answer.rows.some((row) => row.key === state.open) && flat(withHeld(answer.rows), state.view).length > flat(lists, state.view).length;
  const letIn = () => (held().length ? { sources: Object.fromEntries(Object.entries(state.sources).map(([id, source]) => [id, source.held ?? source])) } : {});
  /** What is open and is in no list any more, once everything has answered: the list as always, and one line that says it. */
  function stillThere() {
    const kinds = Object.values(state.sources).map((source) => source.kind), key = state.open;
    if (!key || find(key) || kinds.includes("loading")) return;
    go({ open: null }, { replace: true });
    // What could not be read, or was read by halves, may still be waiting, and the list already says that something is missing.
    if (!kinds.includes("down") && !partly(key)) set({ gone: {} });
  }
  async function start() {
    const show = () => state.together || set({ together: true }), limit = setTimeout(show, TOGETHER);
    await Promise.all([...Object.keys(sources).map((id) => load(id, false, true)), later && readLater()]);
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
    // The name in what was just done, and taking it back, are of a minute ago.
    if (strict && state.done) set({ done: null });
    const before = state.sources, ids = Object.keys(sources).filter((id) => before[id].kind !== "loading");
    const [known, ...found] = await Promise.all([later ? askLater() : null, ...ids.map(async (id) => {
      try { return await whole(id, before[id].pages); } catch (error) { return failed(error, strict ? [] : before[id].rows); }
    })]);
    // What the person has done meanwhile in a source is newer than what was read of it.
    const kept = ids.map((id, i) => [id, found[i]]).filter(([id]) => state.sources[id] === before[id] && !before[id].rows.some((row) => state.busy.has(row.key)));
    set({ sources: { ...state.sources, ...Object.fromEntries(kept) }, ...(known && !state.busy.size ? known() : {}), ...(kept.some(([, answer]) => answer.kind === "ready") ? { read: now() } : {}) });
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
  async function act(action, key, input = {}) {
    const row = find(key);
    if (!row || state.busy.has(key)) return false;
    // Nobody knows whether the last one was saved: it is looked at before anything else is sent.
    if (state.problems.get(key)?.kind === "unknown") { await check(key); return false; }
    // The day it already had, to go back to it. Until it has been read what was put off, nobody knows whether it had one.
    const until = state.later.get(key) ?? null, sure = action !== "later" || shown > 0;
    set({ busy: new Set([...state.busy, key]), problems: with_(state.problems, key, null), done: null, gone: null });
    const result = await perform(send, action, row, input), busy = new Set(state.busy);
    busy.delete(key);
    if (!result.ok) {
      const { problem } = result;
      set({ busy, problems: with_(state.problems, key, { ...problem, action, input }) });
      // Somebody was first: it is read again.
      if (["changed", "gone"].includes(problem.kind)) {
        await load(sourceOf(key));
        if (!find(key)) set({ problems: with_(state.problems, key, null), gone: {} });
      }
      if (problem.kind === "author" && find(key)) { refused.add(key); put(key, mineToo(row)); }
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
    // Opened with an address of before, it may not be in this list, and bringing it back puts it here.
    const leaves = LEAVES.has(action), focus = leaves && !(action === "back" && state.view !== "later") ? nextTo(flat(lists, state.view), key) : key, wasOpen = state.open === key;
    set({ busy, focus: { key: focus, at: Date.now() }, done: { key, action, title: row.title, to: input.until ?? "", undo: sure && undoOf(action) ? { action, row, until } : null } });
    if (action === "later") set(putOff(key, input.until));
    else if (action === "back") set(putOff(key, null));
    // What has been seen stays, among the ones already read.
    else if (action === "seen") put(key, { unread: false, actions: row.actions.filter((one) => !["seen", "later"].includes(one)) });
    else put(key, null);
    if (wasOpen && leaves) { go({ open: null }, { replace: true }); set({ focus: { key: focus, at: Date.now() } }); }
    return true;
  }
  /** Takes back the last thing done. The row returns when the server says so. */
  async function undo() {
    const last = state.done?.undo;
    if (!last) return;
    // Taken: the second of two presses finds nothing to take back.
    set({ done: { ...state.done, undo: null } });
    const until = last.until > localDay(now()) ? last.until : null, [action, input] = undoOf(last.action, until), result = await perform(send, action, last.row, input);
    if (!result.ok) return set({ done: { ...state.done, undo: last, problem: result.problem } });
    set({ ...putOff(last.row.key, until), done: null, focus: { key: last.row.key, at: Date.now() } });
  }
  /** After an answer that never came: it reads again, and says whether it was saved. */
  async function check(key) {
    const row = find(key), problem = state.problems.get(key);
    if (!row || !problem || state.busy.has(key)) return;
    const { action, input } = problem, source = sourceOf(key), busy = new Set(state.busy).add(key);
    set({ busy });
    const [read] = await Promise.all([!["later", "back"].includes(action) || readLater(), load(source)]);
    const left = new Set(state.busy), now_ = find(key);
    left.delete(key);
    set({ busy: left });
    if (!read || state.sources[source].kind !== "ready") return;
    const saved = action === "later" ? state.later.get(key) === input.until : action === "back" ? !state.later.has(key) : action === "seen" && Boolean(now_) && !now_.unread;
    // A row that is no longer here may have gone for another reason: only that is known, and only that is said.
    const said = saved ? "checked" : now_ ? null : "left";
    set({ problems: with_(state.problems, key, said ? null : { kind: "notSaved", action, input }), ...(said ? { gone: null, done: { key, action: said, title: row.title } } : {}) });
  }

  return {
    start: track(start), load: track(load), fresh, go, act: track(act), undo: track(undo), check: track(check), find,
    state: () => state, lists: () => lists,
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => { set({ ...place(), ...letIn(), done: null, gone: null }); stillThere(); },
    dismiss: () => set({ done: null, gone: null }),
    /** How many things are left in this view. Null when there may be more that is not here. */
    left: () => (lacks().again.length || (state.view === "mine" && told().some(isShort)) ? null : flat(lists, state.view).length),
    lacks,
    /** How many more wait in each view and have not come: conversations in «Te toca», what is unread in Plane in «Avisos». */
    beyond: () => Object.entries(state.sources).reduce((all, [id, { beyond = 0 }]) => { all[id === "reception" ? "mine" : "arrived"] += beyond; return all; }, { mine: 0, arrived: 0 }),
    /** How many rows of this view came late and wait to be seen, and showing them, with the focus in the first one. */
    late: () => flat(withHeld(), state.view).length - flat(lists, state.view).length,
    show: () => { const seen = new Set(flat(lists, state.view).map((row) => row.key)), first = flat(withHeld(), state.view).find((row) => !seen.has(row.key)); set({ ...letIn(), ...(first ? { focus: { key: first.key, at: Date.now() } } : {}) }); },
    /** Puts the focus on the first row of «Te toca» that is one of these, also when it is one that came late. */
    point: (is) => { const first = state.view === "mine" && !state.open && flat(withHeld(), "mine").find(is); if (first) set({ ...letIn(), focus: { key: first.key, at: Date.now() } }); },
    /** The network is back: what could not be read is asked for again. */
    back: track(() => Promise.all([...Object.keys(state.sources).filter((id) => state.sources[id].kind === "down"), ...(state.laterDown ? ["later"] : [])].map((id) => load(id)))),
    /** Everything in the lists, for the search box. */
    found: () => ["mine", "arrived", "later"].flatMap((view) => flat(lists, view).map((row) => ({ title: row.title, url: addressOf("", { view, open: row.key }), context: T.home.views[view] }))),
  };
}
