// OikSys frame v1 · what Inicio remembers: what each source answered, the view and the open row, the to-do half written
// and what went wrong with each row. No DOM and no React: whoever draws it subscribes (tests/home-state.test.mjs).
// The view and the open row live in the address, so Back, a refresh and a copied link all lead to the same place; what
// is half written lives in this browser until it is sent.
import T from "./es-work.js";
import { about, countOf, DECIDES, isAbsent, listsOf, flat, mineToo, nextTo, placed, placeOf, addressOf, localDay, todoRows } from "./home-model.js";
import { copyOf, fieldsOf, onTheWay, overNow, perform, todoMaker, undoOf, wayOut, LEAVES, TOGETHER } from "./work-actions.js";

/**
 * @param {object} o
 * @param {Record<string, (from?: string) => Promise<object[] & { next?: string }>>} o.sources  one read per source, that gives rows; each fails alone
 * @param {() => Promise<Map<string, string>>} [o.later]  what was put off
 * @param {() => Promise<object[]>} [o.finished]  what this person has done already
 * @param {(key: string) => Promise<object | null>} [o.outcome]  who finished something that no longer waits
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} [o.drafts]
 * @param {boolean} [o.writes]  whether this person may write a to-do: without it, its form is not there, also when the address asks for it
 * @param {string} [o.me]  who this list is of: what is given to somebody else waits for them
 */
export function createHome({ sources, later, finished, outcome, send, address, me, writes = false, drafts = { get: () => null, set() {} }, now = () => new Date() }) {
  const { last, track, ended } = onTheWay();
  const listeners = new Set(), make = todoMaker(send, drafts), place = () => { const asked = placeOf(address.search()); return { ...asked, form: asked.form && writes }; };
  let state = { ...place(), sources: Object.fromEntries(Object.keys(sources).map((id) => [id, { kind: "loading", rows: [] }])), later: new Map(), laterDown: false, together: false,
    busy: new Set(), problems: new Map(), finished: null, done: null, gone: null, focus: null, drafts: {}, read: null };
  let lists = listsOf([], state.later, { now: now() });
  const set = (change) => {
    state = { ...state, ...change };
    if (change.sources || change.later) lists = listsOf(rows(), state.later, { now: now() });
    for (const tell of listeners) tell();
  };
  const with_ = (map, key, value) => { const copy = new Map(map); value == null ? copy.delete(key) : copy.set(key, value); return copy; };
  const rows = () => Object.values(state.sources).flatMap((source) => source.rows);
  const draftOf = (key) => state.drafts[key] ?? drafts.get(key) ?? "";
  // First that it is gone, which is known already, and then who finished it and when, if the server can tell this person.
  let goneKey = null;
  const decided = async (key) => { const known = await outcome?.(key); return known ? { ...known, mine: Boolean(me) && known.by_id === me } : null; };
  const leave = (key, change, sure = true) => {
    const still = last("outcome");
    goneKey = key;
    if (sure) set(change);
    // It may be in what has not been read: then it is said only when the server knows who finished it.
    decided(key).then((known) => { if (known && still() && (sure ? state.gone === change.gone : !state.gone && !find(key))) set({ gone: { ...change.gone, outcome: known } }); }, () => {});
  };
  // Who finished it and its title are of whoever may still see it. Without a yes, only that it is gone is said.
  async function leftAgain() {
    const { gone } = state;
    if (!gone || gone.unsure || gone.badly || gone.doubt) return;
    const { outcome: _, who: __, ...unnamed } = gone, sure = strict, still = last("outcome");
    const said = !outcome ? (sure ? unnamed : gone) : await decided(goneKey).then((known) => (known ? { ...unnamed, outcome: known } : unnamed), (error) => (sure || [403, 404].includes(error?.status) ? unnamed : gone));
    if (still() && state.gone === gone && said !== gone) set({ gone: said });
  }
  // So is the title of what was just done, with taking it back. Nobody can tell that of something given away or deleted,
  // which is in no list: then it is not named, and the server says whether it may be taken back. An application keeps to
  // itself what it has finished, so it is the same with its rows.
  async function doneAgain() {
    const { done } = state;
    if (!(done?.title || done?.past) || done.action === "unsaved" || find(done.key)) return;
    const said = done.past || ["given", "givenNew", "delete"].includes(done.action) ? { ...done, action: done.action === "delete" ? "delete" : "left", title: "", past: undefined, to: "" }
      : await decided(done.key).then((known) => (known ? done : null), (error) => ([403, 404].includes(error?.status) ? null : done));
    if (state.done === done && said !== done) set({ done: said });
  }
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
  // The read a row came from: a row of Anuncios is `offers:…` or `ads:…`, and both come from `signals`. The notices of the to-dos come with them.
  const sourceOf = (key) => { const id = key.slice(0, key.indexOf(":")); return state.sources[id] ? id : id === "todo-notices" ? "todos" : Object.keys(state.sources).find((one) => state.sources[one].rows.some((row) => row.key === key)); };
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
    const { stray: _, wrong, total, ...rest } = about(found), rows = [...before, ...known(found.filter((row) => !before.some((one) => one.key === row.key)))];
    return { kind: "ready", rows, ...rest, wrong: wrong.length, beyond: total === null ? 0 : Math.max(0, total - rows.filter((row) => row.kind !== "notice" || row.unread).length) };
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
      // Of two that cross, the one asked for last counts. And what this person has done meanwhile, a to-do that they have just
      // written, is newer than what was read: it is read again.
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
  // Whether what a row comes from sent something badly: that row may be among it, still waiting. A slow source has it in what is held.
  const cameBadly = (key) => Object.entries(state.sources).some(([id, source]) => key.startsWith(id + ":") && (source.wrong || source.held?.wrong));
  /** What is open and is in no list any more, once everything has answered: the list as always, and one line that says it. */
  function stillThere() {
    const kinds = Object.values(state.sources).map((source) => source.kind), key = state.open;
    if (!key || find(key) || kinds.includes("loading")) return;
    go({ open: null }, { replace: true });
    // What could not be read, was read by halves or came badly may still be waiting, and the list already says that something is missing.
    if (!kinds.includes("down") && !cameBadly(key)) leave(key, { gone: {} }, !partly(key));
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
    // The name in what was just done, and taking it back, are of a minute ago. What was not saved is their own, and is still said.
    if (strict && state.done && state.done.action !== "unsaved") set({ done: null });
    const before = state.sources, ids = Object.keys(sources).filter((id) => before[id].kind !== "loading");
    const [known, , , ...found] = await Promise.all([later ? askLater() : null, state.finished && readFinished(), leftAgain(), ...ids.map(async (id) => {
      try { return await whole(id, before[id].pages); } catch (error) { return failed(error, strict ? [] : before[id].rows); }
    })]);
    // What the person has done meanwhile in a source is newer than what was read of it.
    const kept = ids.map((id, i) => [id, found[i]]).filter(([id]) => state.sources[id] === before[id] && !before[id].rows.some((row) => state.busy.has(row.key)));
    set({ sources: { ...state.sources, ...Object.fromEntries(kept) }, ...(known && !state.busy.size ? known() : {}), ...(kept.some(([, answer]) => answer.kind === "ready") ? { read: now() } : {}) });
    await doneAgain();
    stillThere();
  }

  function go(to, { replace = false } = {}) {
    const next = { view: state.view, open: null, form: false, ...to }, query = addressOf(address.search(), next);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    // What was said of the last thing goes when the next one opens: it would cover its buttons.
    const said = { gone: null, ...(next.open || next.form ? { done: null } : {}) };
    // Whoever closes a row goes back to it.
    set({ ...next, ...said, ...(next.view === state.view ? {} : letIn()), ...(state.open && !next.open && !next.form ? { focus: { key: state.open, at: Date.now() } } : {}) });
  }

  /** Does an action on a row. The row stays, waiting, until the server says yes; if it says no, it stays with the reason. */
  async function act(action, key, input = {}) {
    if (!find(key) || state.busy.has(key)) return false;
    // Nobody knows whether the last one was saved: it is looked at before anything else is sent. If it was, what has been
    // written in a to-do since then goes on its way; there may be nothing left of it.
    const before = state.problems.get(key), unsure = before?.kind === "unknown";
    if (unsure) await check(key);
    const row = find(key);
    if (unsure && (action !== "edit" || !row || state.problems.has(key))) return false;
    if (action === "edit") {
      const { change, both, same } = overNow(row, input, before?.action === "edit" && ["unknown", "notSaved"].includes(before.kind) ? before.input : null);
      if (both.length) set({ problems: with_(state.problems, key, { kind: "changed", who: "", action, input }) }); else if (same) set({ problems: with_(state.problems, key, null) });
      if (both.length || same) return same;
      input = change;
    }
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
        // Of what comes badly only this is known: that it was not saved.
        if (!find(key)) cameBadly(key) ? set({ problems: with_(state.problems, key, null), gone: { badly: true } }) : leave(key, { problems: with_(state.problems, key, null), gone: problem.who ? { who: problem.who } : {} });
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
    // What is given to another person waits for them from now on.
    const given = (action === "assign" || (action === "edit" && input.people[0]?.id !== row.people[0]?.id)) && input.people.length > 0 && !input.people.some((person) => person.id === me), leaves = LEAVES.has(action) || given;
    // Opened with an address of before, it may not be in this list, and bringing it back puts it here.
    const focus = leaves && !(action === "back" && state.view !== "later") ? nextTo(flat(lists, state.view), key) : key, wasOpen = state.open === key, now_ = { ...row, revision: result.body?.revision ?? row.revision };
    // An application says in its own words what it has done.
    const said = row.completion ? { past: row.completion.past } : { title: input.title ?? row.title };
    set({ busy, focus: { key: focus, at: Date.now() }, done: { key, action: given ? "given" : action, ...said, to: input.name ?? input.until ?? "", free: action === "edit" && !input.people.length ? input.at?.name ?? "" : null,
      undo: sure && undoOf(action, row) ? { action, row: now_, until, input } : null } });
    if (action === "later") set(putOff(key, input.until));
    else if (action === "back") set(putOff(key, null));
    // A to-do stays in sight, also of whoever has just given it: it says who has it.
    else if (["assign", "edit"].includes(action)) put(key, placed({ ...now_, people: input.people, ...(action === "edit" ? { title: input.title, due: input.due, client: input.at ?? null } : {}) }, me));
    // What has been seen stays, among the ones already read.
    else if (action === "seen") put(key, { unread: false, actions: row.actions.filter((one) => !["seen", "later"].includes(one)) });
    else put(key, null);
    if (action === "done" && state.finished) readFinished();
    if (wasOpen && leaves) { go({ open: null }, { replace: true }); set({ focus: { key: focus, at: Date.now() } }); }
    return true;
  }
  /** Takes back the last thing done. The row returns when the server says so. */
  async function undo() {
    const said = state.done, last = said?.undo;
    if (!last) return;
    // Taken: the second of two presses finds nothing to take back.
    set({ done: { ...said, undo: null } });
    // It is offered again only if it can still go well. If somebody was first, what there is now is read.
    const not = (problem) => { const again = wayOut(problem), source = sourceOf(last.row.key); set({ done: { ...said, undo: again ? last : null, problem } }); return again || !source ? undefined : load(source); };
    const until = last.until > localDay(now()) ? last.until : null;
    if (last.action === "delete") {
      const made = await make(copyOf(last.row)), [again] = made?.ok ? todoRows({ schema_version: "oiksys-work.v1", items: [made.item] }) : [];
      if (!again) return not(made?.problem ?? { kind: "busy" });
      // It is another one for the server, which has to be told again until when it waits.
      const row = placed(again, me), waits = until && (await perform(send, "later", row, { until })).ok;
      return set({ done: until && !waits ? { key: row.key, action: "back", title: row.title, undo: null } : null, focus: { key: row.key, at: Date.now() }, ...withRow("todos", row), ...(waits ? putOff(row.key, until) : {}) });
    }
    const [action, input] = undoOf(last.action, last.row, last.input, until), result = await perform(send, action, last.row, input);
    if (!result.ok) return not(result.problem);
    // How it is now, only its application knows.
    if (last.row.completion) { await load(last.row.source); return set({ done: null, focus: { key: last.row.key, at: Date.now() } }); }
    set({ ...(last.action === "later" ? putOff(last.row.key, until) : withRow(sourceOf(last.row.key), { ...last.row, revision: result.body?.revision ?? last.row.revision })), done: null, focus: { key: last.row.key, at: Date.now() } });
    if (last.action === "done" && state.finished) readFinished();
  }
  /** That source with this row, once: the one it had with its key goes. */
  const withRow = (id, row) => ({ sources: { ...state.sources, [id]: withRows(id, (rows) => [...rows.filter((one) => one.key !== row.key), row]) } });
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
    const has = { later: () => state.later.get(key) === input.until, back: () => !state.later.has(key), seen: () => !now_.unread, assign: () => now_.people.some((person) => person.id === input.person),
      // Somebody else may have changed the rest of it since.
      edit: () => Object.entries(fieldsOf(now_)).every(([field, value]) => value === input[field] || input.was?.[field] === input[field]) };
    const saved = Boolean(["later", "back"].includes(action) || now_) && Boolean(has[action]?.());
    // It may be among what came badly: then nobody knows that it has gone, nor whether it was saved.
    if (!saved && !now_ && cameBadly(key)) {
      if (state.open === key) go({ open: null }, { replace: true });
      return set({ problems: with_(state.problems, key, null), gone: { doubt: true } });
    }
    // A row that is no longer here may have gone for another reason: only that is known, and only that is said.
    const said = saved ? "checked" : now_ ? null : "left";
    set({ problems: with_(state.problems, key, said ? null : { kind: "notSaved", action, input }), ...(said ? { gone: null, done: { key, action: said, title: row.title } } : {}) });
  }

  /**
   * «Nuevo pendiente»: saved once, however many times it is pressed. `key` is the draft it comes from: it goes with what
   * was saved, and what has been written in it meanwhile is another one, that stays with its form.
   * @returns the problem, or null
   */
  async function create(item, key) {
    const written = draftOf(key), made = await make(item);
    if (!made) return { kind: "busy" };
    if (!made.ok) {
      // Whoever has closed the form is told too, and what they wrote is still in it.
      if (!state.form) set({ done: { action: "unsaved", title: item.title, to: "", undo: null, problem: made.problem } });
      return made.problem;
    }
    const another = draftOf(key) !== written;
    if (!another) draft(key, "");
    const [row] = todoRows({ schema_version: "oiksys-work.v1", items: [made.item] }).map((one) => placed(one, me)), to = row?.sent ? row.people[0].name : "";
    if (state.form && !another) go({ view: "mine" }, { replace: true });
    set({ done: { key: `todos:${made.item.id}`, action: to ? "givenNew" : "saved", title: made.item.title, to, free: item.assignee_id ? null : made.item.client?.name ?? "", undo: null },
      ...(row && !to ? { focus: { key: row.key, at: Date.now() } } : {}), ...(row ? withRow("todos", row) : {}) });
    return null;
  }
  /** «Ver lo hecho»: asked for when it is opened. */
  async function readFinished(on = true) {
    if (!on) return set({ finished: null });
    if (state.finished?.kind !== "ready") set({ finished: { kind: "loading", rows: [] } });
    const still = last("finished"), answer = await finished().then((rows) => ({ kind: "ready", rows }), () => ({ kind: "down", rows: [] }));
    if (state.finished && still()) set({ finished: answer });
  }
  /** It was not done after all: it goes back to where it was, which the server knows. */
  async function reopen(row) {
    if (state.busy.has(row.key)) return;
    set({ busy: new Set([...state.busy, row.key]), done: null });
    const result = await perform(send, "done", row, { undo: true }), busy = new Set(state.busy);
    busy.delete(row.key);
    if (!result.ok) { set({ busy, done: { key: row.key, action: "notReopened", title: row.title, undo: null, problem: result.problem } }); return state.finished && readFinished(); }
    set({ busy });
    await Promise.all([load(row.source), state.finished && readFinished()]);
    set({ done: { key: row.key, action: "reopened", title: row.title, undo: null }, focus: { key: row.key, at: Date.now() } });
  }
  function draft(key, value) {
    drafts.set(key, value || null);
    set({ drafts: { ...state.drafts, [key]: value } });
  }

  return {
    start: track(start), load: track(load), fresh, go, act: track(act), undo: track(undo), check: track(check), finished: finished && track(readFinished), reopen: track(reopen), create: track(create), draft, draftOf, find,
    state: () => state, lists: () => lists,
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => { set({ ...place(), ...letIn(), done: null, gone: null }); stillThere(); },
    dismiss: () => set({ done: null, gone: null }),
    /** How many things are left in this view: of «Te toca», what its number says and what came badly and cannot be drawn. Null when there may be more that is not here. */
    left: () => (lacks().again.length || (state.view === "mine" && told().some(isShort)) ? null : state.view === "mine" ? countOf(lists) + Object.values(state.sources).reduce((sum, { wrong = 0 }) => sum + wrong, 0) : flat(lists, state.view).length),
    lacks,
    /** How many more wait in each view and have not come: conversations in «Te toca», what is unread in Plane in «Avisos». */
    beyond: () => Object.entries(state.sources).reduce((all, [id, { beyond = 0 }]) => { all[id === "reception" ? "mine" : "arrived"] += beyond; return all; }, { mine: 0, arrived: 0 }),
    /** How many rows of this view came late and wait to be seen, and showing them, with the focus in the first one. */
    late: () => flat(withHeld(), state.view).length - flat(lists, state.view).length,
    show: () => { const seen = new Set(flat(lists, state.view).map((row) => row.key)), first = flat(withHeld(), state.view).find((row) => !seen.has(row.key)); set({ ...letIn(), ...(first ? { focus: { key: first.key, at: Date.now() } } : {}) }); },
    /** Puts the focus on the first row of «Te toca» that is one of these, also when it is one that came late. */
    point: (is) => { const first = state.view === "mine" && !state.open && !state.form && flat(withHeld(), "mine").find(is); if (first) set({ ...letIn(), focus: { key: first.key, at: Date.now() } }); },
    /** The network is back: what could not be read is asked for again. */
    back: track(() => Promise.all([...Object.keys(state.sources).filter((id) => state.sources[id].kind === "down"), ...(state.laterDown ? ["later"] : [])].map((id) => load(id)))),
    /** Everything in the lists, for the search box: also what is not drawn. The address, only of what is found: there may be thousands. */
    found: () => ["mine", "arrived", "later"].flatMap((view) => flat(lists, view).map((row) => ({ title: row.title, get url() { return addressOf("", { view, open: row.key }); }, context: T.home.views[view] }))),
  };
}
