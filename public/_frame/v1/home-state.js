// OikSys frame v1 · what Inicio remembers: what each source answered, the view and the open row, and what went wrong
// with each row. No DOM and no React: whoever draws it subscribes (tests/home-state.test.mjs).
// The view and the open row live in the address, so Back, a refresh and a copied link all lead to the same place.
import T from "./es-work.js";
import { about, bareOf, cannotWait, countOf, isAbsent, isWithdrawn, listed, listsOf, flat, mayWake, nextTo, placeOf, addressOf } from "./home-model.js";
import { AGAIN, onTheWay, perform, pressOf, LEAVES, TOGETHER } from "./work-actions.js";

/**
 * @param {object} o
 * @param {Record<string, (from?: string) => Promise<object[] & { next?: string }>>} o.sources  one read per source, that gives rows; each fails alone
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {string} [o.timeZone]  the company's: today is its day
 * @param {(key: string) => boolean} [o.writing]  whether somebody is writing in that row: it stays until they close it
 * @param {() => boolean} [o.calm]  whether nobody has touched the page since it opened: there is no finger to surprise
 * @param {(row: object) => boolean} [o.later]  whether this person has left that row for later (later.js): it waits apart
 * @param {() => Promise<unknown>} [o.pause]  how long a source that did not answer is left before it is asked again
 */
export function createHome({ sources, send, address, timeZone, writing = () => false, calm = () => false, later = () => false, now = () => new Date(), pause = () => new Promise((done) => setTimeout(done, AGAIN)) }) {
  const { track, ended } = onTheWay();
  const listeners = new Set(), place = () => placeOf(address.search());
  let state = { ...place(), sources: Object.fromEntries(Object.keys(sources).map((id) => [id, { kind: "loading", rows: [] }])), together: false,
    busy: new Set(), problems: new Map(), done: null, gone: null, focus: null, read: null,
    // `came`: it changes when the list has changed by itself.
    // `lead`: the row that is in front while nobody has chosen another one. `aside`: the ones that have been answered and are about to be sent.
    came: 0, lead: null, aside: new Set() };
  let lists = listsOf([], { now: now(), timeZone });
  /** Whether a source has not answered yet: the list is not whole. */
  const waits = () => Object.values(state.sources).some((source) => source.kind === "loading");
  // `last`: the row that is open, or the last one that was, as it was seen: once it has gone, only here is its title.
  let last = null;
  const inFront = () => { last = (state.open && find(state.open)) || last; };
  /** Showing the first row does not open it in the address or acknowledge a notice. */
  const front = () => (state.open && find(state.open) ? state.open : state.together ? state.lead : null);
  /** It does not change by itself in front of somebody. When it goes, the next one takes its place. */
  const leading = (before) => {
    const keys = flat(lists, state.view).map((row) => row.key), at = before.indexOf(state.lead);
    if (!state.together || calm() || at < 0) return keys.includes(state.lead) && state.together && !calm() ? state.lead : keys[0] ?? null;
    return [state.lead, ...before.slice(at + 1), ...before.slice(0, at).reverse()].find((key) => keys.includes(key)) ?? keys[0] ?? null;
  };
  const waitsHere = (row) => !state.aside.has(row.key) && !(row.kind !== "notice" && later(row));
  const set = (change) => {
    const before = flat(lists, state.view).map((row) => row.key);
    state = { ...state, ...change };
    if (change.sources || change.aside) lists = listsOf(rows().filter(waitsHere), { now: now(), timeZone });
    state = { ...state, lead: leading(before) };
    inFront();
    for (const tell of listeners) tell();
  };
  const with_ = (map, key, value) => { const copy = new Map(map); value == null ? copy.delete(key) : copy.set(key, value); return copy; };
  const rows = () => Object.values(state.sources).flatMap((source) => source.rows);
  // What each source has answered, also while its rows are held.
  const told = () => Object.entries(state.sources).map(([id, source]) => [id, source.held ?? source]);
  /** What could not be read, by its name (`missingNames`), what was read by halves, where there is more, and which sources would have to be read again. */
  function lacks() {
    const sources = told(), of = ([id, source], field) => (source.kind === "down" ? (field === "missing" ? [id] : []) : source[field] ?? []), names = (field) => [...new Set(sources.flatMap((one) => of(one, field)))];
    return { missing: names("missing"), partial: names("partial"), more: sources.flatMap((one) => of(one, "more")), again: sources.filter((one) => of(one, "missing").length || of(one, "partial").length).map(([id]) => id) };
  }
  // Something of some client will not come (`lacking`): it is not said, and neither is that nothing is left.
  const lacking = () => told().filter(([, source]) => source.lacking?.length).map(([id]) => id);
  // Whether there is more than what is here, in every source or in the one of a row: that row may be in the rest.
  const isShort = ([, { next, missing = [], partial = [], more = [] }]) => Boolean(next || missing.length || partial.length || more.length);
  // The read that gives a row, also once the row is not here.
  const readOf = (key) => { const id = /^(app:)?[^:]*/.exec(key)[0]; return ["offers", "ads", "ready"].includes(id) ? "signals" : id; };
  const partly = (key) => told().some((one) => one[0] === readOf(key) && (isShort(one) || one[1].lacking?.length > 0));
  const find = (key) => rows().find((row) => row.key === key) ?? null;
  /** A row with what the list knows of it: the day it was compared with, and how near it is. Also one that is not in the list now. */
  const dressed = (key) => {
    const row = key && find(key), of = (all) => [...all.mine.flatMap((group) => group.rows), ...all.coming, ...all.past, ...all.withdrawn].find((one) => one.key === key);
    return row ? of(lists) ?? of(listsOf([row], { now: now(), timeZone })) ?? row : null;
  };
  // The read a row came from: a row of Anuncios is `offers:…` or `ads:…`, and both come from `signals`.
  const sourceOf = (key) => { const id = key.slice(0, key.indexOf(":")); return state.sources[id] ? id : Object.keys(state.sources).find((one) => state.sources[one].rows.some((row) => row.key === key)); };
  const put = (key, change) => {
    const own = sourceOf(key);
    if (!own) return;
    const before = state.sources[own];
    set({ sources: { ...state.sources, [own]: { ...before, rows: change ? before.rows.map((row) => (row.key === key ? { ...row, ...change } : row)) : before.rows.filter((row) => row.key !== key) } } });
  };

  // `isAbsent`: this person or this company does not have that source, and nothing is said about it. A 401 that
  // arrives here is of that module alone (`read` in work-frame.js has seen that the session is open): it is missing.
  const failed = (error, rows) => (isAbsent(error) ? { kind: "absent", rows: [] } : { kind: "down", rows });
  // An application that cannot finish a row from here, or take its answer, says it once too.
  const inside = new Set(), outside = (row) => ({ ...row, actions: row.actions.filter((one) => one !== "finish"), answering: undefined });
  const known = (rows) => rows.map((row) => (inside.has(row.key) ? outside(row) : row));
  // `beyond`: how many wait there and have not come, when the source says how many there are in all.
  const answered = (found, before = []) => {
    const { total, ...rest } = about(found), rows = [...before, ...known(found.filter((row) => !before.some((one) => one.key === row.key)))];
    return { kind: "ready", rows, ...rest, beyond: total === null ? 0 : Math.max(0, total - rows.filter((row) => row.kind !== "notice" || row.unread).length) };
  };
  // As many pages as there are on screen: a row of the second one is not gone because the first one is read again.
  const whole = async (id, pages = state.sources[id].pages ?? 1) => { let all = { rows: [], next: null, pages: 0 }; do all = { ...answered(await sources[id](all.next ?? undefined), all.rows), pages: all.pages + 1 }; while (all.next && all.pages < pages); return all; };
  /** Whoever comes first in the morning finds an application asleep, and that same question wakes it: it is asked once more before anything is said. `missed`: it did not answer, and the others do not wait for it. */
  const twice = async (asks, missed) => { try { return await asks(); } catch (error) { if (!mayWake(error)) throw error; missed?.(); await pause(); return asks(); } };
  /** Nobody lets them read that one any more. If they are writing in it, the row stays without what it said; if not, it goes with the next read. */
  function bare(key) {
    const own = sourceOf(key), source = state.sources[own];
    if (own && writing(key)) set({ sources: { ...state.sources, [own]: { ...source, rows: source.rows.map((row) => (row.key === key ? bareOf(row) : row)) } } });
  }
  /** The row where somebody is writing stays as it was, also when its source no longer sends it: closing it is theirs. `kept`: it goes with the next read, whatever it says. */
  const holding = (id, answer) => { const key = front(), row = key && writing(key) && readOf(key) === id && find(key); return row && !answer.rows.some(({ key }) => key === row.key) ? { ...answer, rows: [...answer.rows, { ...row, kept: true }] } : answer; };
  const unkept = (rows) => rows.filter((row) => !row.kept);
  // How many rows of each source have been finished from here.
  const finishedOf = new Map();
  // The readings of each source are counted, and which is the last one that has brought something. One that began before that one is older,
  // however late it comes: it would put back what they have just said yes to, and with it the button to say yes.
  const begun = new Map(), brought = new Map(), begins = (id) => { begun.set(id, (begun.get(id) ?? 0) + 1); return begun.get(id); };
  // That they may not read it any more is an answer too. That it does not answer is none.
  const brings = (id, turn, { kind }) => { if (["ready", "absent"].includes(kind)) brought.set(id, turn); };
  /** Reads a source; with `more`, what comes after what is already here («Ver más antiguas»). When that fails, what was here stays and `failed` says it. With `once`, it is not asked again. */
  async function load(id, more = false, first = false, { missed, once = false } = {}) {
    const turn = begins(id), finished = finishedOf.get(id), before = more ? state.sources[id].rows : [], from = more ? state.sources[id].next : null;
    set({ sources: { ...state.sources, [id]: { ...state.sources[id], kind: state.sources[id].rows.length ? "ready" : "loading" } } });
    const asks = () => (more ? sources[id](from).then((found) => ({ ...answered(found, before), pages: (state.sources[id].pages ?? 1) + 1 })) : whole(id));
    const answer = await (once ? asks() : twice(asks, missed)).catch((error) => (more ? { ...state.sources[id], failed: true } : failed(error, unkept(state.sources[id].rows)))).then((found) => holding(id, found));
    // It began before something of it was finished, and would put it back: it is asked for again.
    if (finishedOf.get(id) !== finished) return load(id, more, first, { missed, once });
    // What comes after what is here is asked for again, from where the newer one ends.
    if (brought.get(id) > turn) return more && state.sources[id].next ? load(id, more, first, { missed, once }) : undefined;
    brings(id, turn, answer);
    arrives(id, answer, first);
  }
  /** Puts what a source has answered in its place. `first`: nothing of it was on screen. */
  function arrives(id, answer, first) {
    // While nobody has touched anything there is no finger to surprise: what comes late goes to its place, and may be the one that leads.
    const late = first && !state.sources[id].rows.length && pushes(answer), enters = late && state.view === "mine" && calm();
    set({ sources: { ...(enters ? letIn().sources : null) ?? state.sources, [id]: late && !enters ? { kind: "held", rows: [], held: answer } : answer }, ...(answer.kind === "ready" ? { read: now() } : {}), ...(enters ? { came: state.came + 1 } : {}) });
    stillThere();
  }
  // What a slow source brings once the list is on screen does not push the rows that somebody is about to press: it is
  // held, and the page says how many there are until they ask to see them.
  const held = () => Object.values(state.sources).flatMap((source) => source.held?.rows ?? []);
  // What was left for later, or is on its way, is not one more.
  const withHeld = (more = []) => listsOf([...rows(), ...held(), ...more].filter(waitsHere), { now: now(), timeZone });
  /** What cannot wait of what came late: behind a line that only counts, nobody would hurry. It is looked at row by row: one that is on screen can change its group when another source brings it too. */
  const pressing = (more) => { const seen = new Set(flat(lists, "mine").map((row) => row.key)); return flat(withHeld(more), "mine").filter((row) => !seen.has(row.key) && cannotWait(row)); };
  const pushes = (answer) => state.together && listed(lists, state.view).length > 0 && !answer.rows.some((row) => row.key === state.open) && listed(withHeld(answer.rows), state.view).length > listed(lists, state.view).length;
  const waiting = () => listed(withHeld(), state.view).length - listed(lists, state.view).length;
  const letIn = () => (held().length ? { sources: Object.fromEntries(Object.entries(state.sources).map(([id, source]) => [id, source.held ?? source])) } : {});
  /** What is open and is in no list any more, once everything has answered: the list as always, and one line that says it. */
  function stillThere() {
    const kinds = Object.values(state.sources).map((source) => source.kind), key = state.open;
    if (!key || find(key) || kinds.includes("loading")) return;
    go({ open: null }, { replace: true });
    // What was withdrawn is told once, and they have read it.
    if (isWithdrawn(key)) return;
    // What could not be read, or was read by halves, may still be waiting, and the list already says that something is missing.
    if (!kinds.includes("down") && !partly(key)) lost(key);
  }
  /** What they had in front has gone by itself. Of a row of an application only that is known: it may be done, handed over or of a client that they no longer see. */
  const lost = (key, unsure = false) => (key.startsWith("app:") ? leftBy({ key, title: last?.key === key ? last.title : "" }) : set({ done: null, gone: unsure ? { unsure } : {} }));
  async function start() {
    const show = () => state.together || set({ together: true }), limit = setTimeout(show, TOGETHER);
    const all = [];
    await Promise.all(Object.keys(sources).map((id) => new Promise((tried) => { const own = load(id, false, true, { missed: tried }); all.push(own); own.then(tried, tried); })));
    clearTimeout(limit);
    show();
    await Promise.all(all);
  }

  // One round at a time; whoever comes back during one gets another, because that one may have asked too early.
  let looking = null, again = false, strict = false;
  // The sources that did not answer in a round and are being asked once more.
  const asking = new Set();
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
    const before = state.sources, ids = Object.keys(sources).filter((id) => before[id].kind !== "loading" && !asking.has(id)), sure = strict, late = [], turns = new Map(ids.map((id) => [id, begins(id)]));
    const found = await Promise.all(ids.map((id) => new Promise((tried) => {
      // The round ends without the one that is asked again. What it said before stays meanwhile, but for whoever has to be sure of all that is in front.
      const own = twice(() => whole(id, before[id].pages), () => { asking.add(id); late.push([id, own]); tried(sure ? { kind: "loading", rows: [] } : before[id]); }).catch((error) => failed(error, sure ? [] : unkept(before[id].rows)));
      own.then(tried);
    })));
    shows(ids, found, before, turns);
    // Whether they may still see what they have just done, nobody says once it is in no list: it is not named any more.
    if (state.done && !find(state.done.key)) set({ done: null });
    stillThere();
    const left = state.sources;
    for (const [id, own] of late) track(async () => {
      const answer = await own;
      asking.delete(id);
      // Somebody has done something in it, or it has been read since.
      if (state.sources[id] !== left[id]) return;
      if (sure) return arrives(id, holding(id, answer), true);
      shows([id], [answer], left, turns);
      stillThere();
    })();
  }
  /** What has been read again, all at once: no row moves twice. */
  function shows(ids, found, before, turns) {
    const keys = () => listed(lists, state.view).map((row) => row.key).join(" "), seen = keys();
    // What the person has done meanwhile in a source is newer than what was read of it.
    const kept = ids.map((id, i) => [id, holding(id, found[i])]).filter(([id]) => state.sources[id] === before[id] && !before[id].rows.some((row) => state.busy.has(row.key)));
    for (const [id, answer] of kept) if (answer !== before[id]) brings(id, turns.get(id), answer);
    set({ sources: { ...state.sources, ...Object.fromEntries(kept) }, ...(kept.some(([id, answer]) => answer.kind === "ready" && answer !== before[id]) ? { read: now() } : {}) });
    if (keys() !== seen) set({ came: state.came + 1 });
  }

  function go(to, { replace = false } = {}) {
    const next = { view: state.view, open: null, ...to }, query = addressOf(address.search(), next);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    // What was said of the last thing goes when the next one opens: it would cover its buttons.
    const said = { gone: null, ...(next.open ? { done: null } : {}) };
    // Whoever closes a row goes back to it.
    set({ ...next, ...said, ...(next.view === state.view ? {} : letIn()), ...(state.open && !next.open ? { focus: { key: state.open, at: Date.now() } } : {}) });
  }

  /**
   * Does an action on a row. The row stays, waiting, until the server says yes; if it says no, it stays with the reason.
   * `seen`: what they said yes to, when the row may have been read again since: how it is finished, or the answer that they gave
   * (`press`). An application that says no may be right about more than that row: it is read again.
   */
  async function act(action, key, seen) {
    const row = find(key);
    if (!row || state.busy.has(key)) return false;
    // Nobody knows whether the last one was saved: it is looked at before anything else is sent.
    if (state.problems.get(key)?.kind === "unknown") { await check(key); return false; }
    set({ busy: new Set([...state.busy, key]), problems: with_(state.problems, key, null), done: null, gone: null });
    const ofApplication = ["finish", "answer"].includes(action);
    if (action === "answer") pressed.set(key, seen);
    const result = await perform(send, action, action === "answer" ? { ...row, press: seen } : seen ? { ...row, finish: seen } : row), busy = new Set(state.busy);
    busy.delete(key);
    if (!result.ok) {
      const { problem } = result;
      set({ busy, problems: with_(state.problems, key, { ...problem, action }) });
      // Somebody was first: it is read again.
      if (["changed", "gone", "newer", "answered", "withdrawn"].includes(problem.kind)) {
        await load(sourceOf(key));
        if (!find(key)) set({ problems: with_(state.problems, key, null), gone: {}, done: null });
        if (ofApplication) leftBy(row, { answered: "decided", withdrawn: "withdrawn" }[problem.kind] ?? "left");
      }
      if (problem.kind === "inside" && find(key)) { inside.add(key); put(key, outside(row)); }
      // What the server refuses is not offered again, and whether they may still see the row is asked again.
      if (problem.kind === "denied") {
        const refuse = () => find(key) && put(key, { actions: row.actions.filter((one) => one !== action), ...(action === "answer" ? { answering: undefined } : {}) });
        refuse();
        const source = sourceOf(key);
        // Without a second look: until it is known whether they may still see it, it would be on screen.
        await load(source, false, false, { once: true });
        refuse();
        // Nor could it be read whether they may still see it: until it can, it is not on screen.
        if (state.sources[source].kind === "down" && find(key)) {
          put(key, null);
          if (state.open === key) go({ open: null }, { replace: true });
          set({ problems: with_(state.problems, key, null), gone: { unsure: true }, done: null });
        } else if (ofApplication) leftBy(row);
      }
      return false;
    }
    finishedOf.set(sourceOf(key), (finishedOf.get(sourceOf(key)) ?? 0) + 1);
    // One that had already left the list, while it could be undone, moves nothing now.
    const leaves = LEAVES.has(action), away = state.aside.has(key), focus = leaves ? nextTo(flat(lists, state.view), key) : key, wasOpen = state.open === key;
    set({ busy, ...(away ? {} : { focus: { key: focus, at: Date.now() } }), done: { key, action, title: row.shows?.name ?? row.title, ...(ofApplication ? { past: (seen ?? row.finish).past } : {}) }, gone: null });
    // What has been seen stays, among the ones already read.
    if (action === "seen") put(key, { unread: false, actions: row.actions.filter((one) => one !== "seen") });
    else put(key, null);
    if (away) set({ aside: new Set([...state.aside].filter((one) => one !== key)) });
    if (wasOpen && leaves) { go({ open: null }, { replace: true }); set({ focus: { key: focus, at: Date.now() } }); }
    return true;
  }
  /** An application no longer sends a row that somebody had in front. */
  function leftBy({ key, title }, action = "left") { if (!find(key)) set({ problems: with_(state.problems, key, null), gone: null, done: { key, action, title } }); }
  // The last answer that was sent about each row: the same one again is not another.
  const pressed = new Map();
  /** An answer about a row as it is in front of them now, or what it lacks (pressOf): also that it is not here any more. `seen`: the address of the picture that has loaded there. */
  const press = (key, answer, { words, seen } = {}) => pressOf(find(key), answer, { words, seen, last: pressed.get(key) });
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
    if (state.sources[source].kind === "absent") return leftBy(row);
    if (state.sources[source].kind !== "ready") return;
    const saved = action === "seen" && Boolean(now_) && !now_.unread;
    // A row that is no longer here may have gone for another reason: only that is known, and only that is said.
    // One that an application still sends may be saved outside a little later.
    const said = saved ? "checked" : now_ ? null : "left";
    set({ problems: with_(state.problems, key, said ? null : { kind: ["finish", "answer"].includes(action) ? "notYet" : "notSaved", action }), ...(said ? { gone: null, done: { key, action: said, title: row.title } } : {}) });
  }

  /** A row that has been finished in a panel of its own (requests.js): it leaves as the ones that are finished here, and what is left is read again. `title`: what it is called now, if they have just changed it. */
  function finished(key, action, title) {
    const row = find(key), focus = nextTo(flat(lists, state.view), key), wasOpen = state.open === key;
    if (!row) return load(readOf(key));
    finishedOf.set(sourceOf(key), (finishedOf.get(sourceOf(key)) ?? 0) + 1);
    set({ done: { key, action, title: title ?? row.title }, gone: null });
    put(key, null);
    if (wasOpen) go({ open: null }, { replace: true });
    set({ focus: { key: focus, at: Date.now() } });
    return load(readOf(key));
  }

  /** How many more wait in each view and have not come: conversations and texts without confirming in «Te toca», what is unread in Plane in «Avisos». */
  const beyond = () => Object.entries(state.sources).reduce((all, [id, { beyond = 0 }]) => { all[id === "notifications" ? "arrived" : "mine"] += beyond; return all; }, { mine: 0, arrived: 0 });
  return {
    finished: track(finished), bare, press, front, row: dressed, lost: leftBy,
    /** The rows that this person has left for later: they are not counted, and they can be brought back. */
    later: () => rows().filter((row) => row.kind !== "notice" && !state.aside.has(row.key) && later(row)),
    /** What has been answered is not in the list while it can still be undone; `again`, what was left for later has changed. */
    aside: (key, on) => { const aside = new Set(state.aside); on ? aside.add(key) : aside.delete(key); set({ aside, ...(on ? { gone: null, done: null } : {}) }); },
    again: () => set({ aside: state.aside }),
    start: track(start), load: track(load), fresh, go, act: track(act), check: track(check), find,
    /** The same row with other words, as the ones that this person writes over it (unsent.js). */
    rename: (key, words) => { const row = find(key); if (row && Object.entries(words).some(([name, value]) => row[name] !== value)) put(key, words); },
    state: () => state, waits,
    /** The two lists. */
    lists: () => lists,
    /** The heading, the tab and the installed icon count the same things, including the ones beyond the first page. */
    mine: () => countOf(lists) + beyond().mine,
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => {
      set({ ...place(), ...letIn(), done: null, gone: null });
      stillThere();
    },
    dismiss: () => set({ done: null, gone: null }),
    /** How many things are left in this view. Null when there may be more that is not here, also because a source has said nothing yet. */
    left: () => (lacks().again.length || lacking().length || Object.values(state.sources).some(({ kind, pages }) => kind === "loading" && !pages) || (state.view === "mine" && told().some(isShort)) ? null : flat(lists, state.view).length),
    lacks, lacking,
    /** What was done since yesterday, of every application that says it, the last one first. */
    recent: () => Object.values(state.sources).flatMap((source) => source.recent ?? []).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    beyond,
    /** How many rows of this view came late and wait to be seen, and showing them, with the focus in the first one. */
    late: waiting,
    /** How many of those are past their day, and how many more somebody marked as urgent. */
    overdue: () => (state.view === "mine" ? Math.min(pressing().filter((row) => row.urgency === "late").length, waiting()) : 0),
    urgent: () => (state.view === "mine" ? Math.min(pressing().filter((row) => row.urgency !== "late").length, waiting()) : 0),
    show: () => { const seen = new Set(listed(lists, state.view).map((row) => row.key)), first = listed(withHeld(), state.view).find((row) => !seen.has(row.key)); set({ ...letIn(), ...(first ? { focus: { key: first.key, at: Date.now() } } : {}) }); },
    /** Puts the focus on the first row of «Te toca» that is one of these, also when it is one that came late. */
    point: (is) => { const first = state.view === "mine" && !state.open && flat(withHeld(), "mine").find(is); if (first) set({ ...letIn(), focus: { key: first.key, at: Date.now() } }); },
    /** The network is back: what could not be read is asked for again. */
    back: track(() => Promise.all(Object.keys(state.sources).filter((id) => state.sources[id].kind === "down").map((id) => load(id)))),
  };
}
