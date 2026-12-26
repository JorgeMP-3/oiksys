// OikSys frame v1 · what Piezas remembers: what each read answered, where the person is, which pieces they have marked and
// what went wrong with each one. No DOM here: whoever draws it subscribes (tests/pieces-state.test.mjs). The view, the
// step, the filters and the open piece live in the address, so Back, a refresh and a copied link lead to the same place.
import { SECTION, SOURCE, addPage, addressOf, clientsIn, datesOf, emptyList, peopleIn, periodOf, placeOf, queries, validDates } from "./pieces-model.js";
import { blockOf } from "./dept-model.js";
import { ORG_READS, dayOf, orgBlock, orgFold, orgNext, orgQuery } from "./org-model.js";
import { needsOf, perform } from "./work-actions.js";

const APPROVE = "/api/sections/studio/format-approvals", MOST = 20;
const LISTS = { pending: "pending", review: "to_review", approved: "ready_to_publish" }, LIST_OF = { todo: "pending", doing: "pending", review: "review", approved: "approved" };
// How many pages more of each list are read to find the piece an address opens, and how often the lists are read again by themselves.
const SEEK = 3, OFTEN = 20_000;

/**
 * @param {object} o
 * @param {{ studio: (query: string, options?: object) => Promise<any>, paid: (query: string) => Promise<any> }} o.reads
 * @param {{ studio: boolean, paid: boolean, approves: boolean }} o.sees  what this person may read, as the server says it
 * @param {string | null} [o.me]  who is looking: a link to their own pieces is «Mías»
 * @param {Function} o.send
 * @param {(lists: object, today: string) => object[]} o.group  the lists turned into groups of rows (groupsOf, with its words)
 */
export function createPieces({ reads, sees, send, group, address, me = null, drafts = { get: () => null, set() {} }, today = dayOf, uuid = () => crypto.randomUUID() }) {
  const listeners = new Set();
  // An address may ask for what this person has not: a view that nobody reads for them, a step that is not in their list or
  // approving. It opens what they do have, and not a page that stays empty or waiting.
  const theirs = ({ view, step, filters, sheet, ...place }) => ({ ...place, view: sees.studio ? view : "flow", step: sees.studio && (step !== "approved" || sees.paid) ? step : "", sheet: Boolean(sheet && sees.studio && sees.approves), filters: { ...filters, ...(me && filters.who === me ? { who: "1" } : {}), ...(sees.studio ? {} : { kind: "all" }) } });
  const here = () => theirs(placeOf(address.search()));
  let state = { ...here(), flow: { kind: "loading" }, performance: { kind: "loading" }, team: { kind: "loading" }, people: new Map(), clients: new Map(), seeking: false, marked: new Set(), busy: new Set(), problems: new Map(), done: null, focus: null, drafts: {}, custom: false, more: null };
  let groups = [], run = 0, turn = 0, others = 0;
  // How many pages of each list are on screen, and what the server has said no to: neither is forgotten when they are read again.
  let pages = { pending: 1, review: 1, approved: 1 };
  const refused = new Map(), known = (item) => ({ author: { ...item, blocked: "author" }, denied: { ...item, can: [] } })[refused.get(item.approval?.execution_id)] ?? item;
  const set = (change) => { state = { ...state, ...change }; if (change.flow) { const { lists } = state.flow; groups = lists ? group(lists.review ? { ...lists, review: { ...lists.review, rows: lists.review.rows.map(known) } } : lists, today()) : []; } for (const tell of listeners) tell(); };
  const with_ = (map, key, value) => { const copy = new Map(map); value == null ? copy.delete(key) : copy.set(key, value); return copy; };
  const rows = () => groups.flatMap((one) => one.rows), find = (key) => rows().find((row) => row.key === key) ?? null;
  const waiting = () => (groups.find((one) => one.key === "review")?.rows ?? []), approvable = () => waiting().filter((row) => row.actions.includes("approve"));
  // Nobody knows whether the last one was saved: it is looked at (`check`) before anything else is sent of that piece.
  const unsure = (key) => state.problems.get(key)?.kind === "unknown", onlyUnsure = () => new Map([...state.problems].filter(([key]) => unsure(key)));
  /** The open piece as the person has it in front: a version that arrives meanwhile does not change under their eyes. */
  let opened = null, read = 0, readFor = null;
  function shown() {
    const row = state.open ? find(state.open) ?? rows().find((one) => opened?.key === state.open && one.step === "review" && one.work && one.work === opened.work) : null;
    if (!row) return { row: opened = null, newer: null };
    if (opened?.key === state.open && opened.step === "review" && row.step === "review" && opened.version && row.version && row.version.n > opened.version.n) return { row: opened, newer: { key: row.key, n: row.version.n } };
    return { row: opened = row, newer: null };
  }
  const now = () => queries(state.filters), filters = () => addressOf("", { filters: state.filters });
  const failed = (error) => (error?.status === 403 ? { kind: "denied" } : error?.status === 409 && error.code === "plane_link_required" ? { kind: "link", connect: error.connect ?? null } : { kind: "down" });

  // ── Reading ──
  const named = (lists) => ({ people: peopleIn(lists, state.people), clients: clientsIn(lists, state.clients) });
  /** The pages that follow in a list, `most` of them. The ones it could not read are left for later, and it says so. */
  async function onwards(id, list, query, most) {
    const source = LISTS[id], own = SECTION[source];
    let got = 0;
    for (; list?.cursor && got < most; got++) {
      const params = new URLSearchParams(query[own]);
      params.set("cursor_" + source, list.cursor);
      const value = await reads[own](params.toString()).catch(() => null);
      if (!value) return { list, got, failed: true };
      list = addPage(list, value[source], value.next_cursor?.[source]);
    }
    return { list, got, failed: false };
  }
  /**
   * The lists with the filters of the address. What was on screen stays there meanwhile, and in a `quiet` read, that nobody
   * has asked for, also when it fails: only a no takes it away, or `sure`, that nothing may stay that cannot be read again.
   */
  async function readFlow({ quiet = false, sure = false } = {}) {
    readFor = filters();
    // With neither permission there is nothing to ask for: it is a no, not an empty list.
    if (!sees.studio && !sees.paid) return set({ flow: { kind: "denied" } });
    const mine = ++run, query = now(), { chosen } = query, before = state.flow, wanted = quiet ? pages : { pending: 1, review: 1, approved: 1 };
    read = Date.now();
    if (!quiet) set({ flow: before.kind === "ready" ? { ...before, waiting: true } : { kind: "loading" } });
    const [studio, paid] = await Promise.allSettled([sees.studio ? reads.studio(query.studio) : null, sees.paid ? reads.paid(query.paid) : null]);
    if (mine !== run) return;
    // Studio is most of the page: when it fails, the page says so. The last column fails alone, or is not there.
    const main = sees.studio ? studio : paid;
    if (main.status === "rejected") {
      const why = failed(main.reason);
      if (quiet && !sure && why.kind === "down") return seek(mine), false;
      set({ seeking: false, flow: { ...why, chosen } });
      // The team is everybody: what stopped the list may be one of its filters.
      if (sees.studio && chosen && others++ === 0) readTeam();
      return false;
    }
    const page = (value, id) => addPage(emptyList(), value?.[LISTS[id]], value?.next_cursor?.[LISTS[id]]), barred = paid.status === "rejected" && failed(paid.reason).kind === "denied";
    const first = { pending: sees.studio ? page(studio.value, "pending") : null, review: sees.studio ? page(studio.value, "review") : null, approved: !sees.paid || barred ? null : page(paid.value, "approved") };
    // As many pages as there were on screen: what was further down has not gone because the first one is read again.
    const whole = await Promise.all(Object.entries(first).map(async ([id, list]) => [id, await onwards(id, list, query, wanted[id] - 1)]));
    if (mine !== run) return false;
    if (quiet && !sure && whole.some(([, { failed }]) => failed)) return seek(mine), false;
    const lists = Object.fromEntries(whole.map(([id, { list }]) => [id, list]));
    pages = Object.fromEntries(whole.map(([id, { got }]) => [id, got + 1]));
    set({ flow: { kind: "ready", lists, chosen }, ...named(lists), ...(barred && state.step === "approved" ? { step: "" } : {}) });
    if (sees.studio && others++ === 0) readTeam(chosen ? null : studio.value);
    seek(mine);
    return true;
  }
  /** An address opens a piece that is not among the first ones: a few pages more are read before anything is said of it. */
  async function seek(mine) {
    if (state.flow.kind !== "ready") return;
    for (let more = 0; more < SEEK && state.open && !shown().row; more++) {
      const ids = Object.keys(LISTS).filter((id) => state.flow.lists?.[id]?.cursor), query = now();
      if (!ids.length) break;
      if (!state.seeking) set({ seeking: true });
      const found = await Promise.all(ids.map((id) => onwards(id, state.flow.lists[id], query, 1)));
      if (mine !== run) return;
      const lists = { ...state.flow.lists, ...Object.fromEntries(ids.map((id, i) => [id, found[i].list])) };
      ids.forEach((id, i) => { pages[id] += found[i].got; });
      set({ flow: { ...state.flow, lists }, ...named(lists) });
      if (found.every(({ failed }) => failed)) break;
    }
    if (state.seeking) set({ seeking: false });
  }
  /**
   * What is known of an open piece that is in none of the lists. That it is not there is only said when they have been read
   * whole: it may be further down, in a list that did not answer, or be left out by the filters.
   * @returns {"looking" | "filtered" | "unread" | "gone" | null}  null: it is there, or nothing has been read yet
   */
  function astray() {
    if (!state.open || state.view !== "flow" || state.flow.kind !== "ready" || state.flow.waiting || shown().row) return null;
    return state.seeking ? "looking" : state.flow.chosen ? "filtered" : groups.some((one) => one.state === "down" || one.more) ? "unread" : "gone";
  }
  /** The next page of the list of a step, added to what is there, with the focus in the first one that has arrived. */
  async function more(step) {
    const id = LIST_OF[step], mine = run, list = state.flow.lists?.[id];
    if (!list?.cursor || state.more?.loading) return;
    const own = () => groups.find((one) => one.key === step)?.rows ?? [], had = new Set(own().map((row) => row.key)), source = SOURCE[step], params = new URLSearchParams(now()[SECTION[source]]);
    params.set("cursor_" + source, list.cursor);
    set({ more: { step, loading: true } });
    const value = await reads[SECTION[source]](params.toString()).catch((error) => ({ failure: failed(error) }));
    if (mine !== run) return set({ more: null });
    // Without the link with Plane nothing can be read any more: the page says that, and not that these did not come.
    if (value.failure) return set(value.failure.kind === "link" ? { more: null, flow: value.failure } : { more: { step, failed: true } });
    const lists = { ...state.flow.lists, [id]: addPage(state.flow.lists[id], value[source], value.next_cursor?.[source]) };
    pages[id]++;
    set({ more: null, flow: { ...state.flow, lists }, ...named(lists) });
    const arrived = own().find((row) => !had.has(row.key));
    if (arrived && !state.open) set({ focus: { key: arrived.key, at: Date.now() } });
  }
  /** The open pieces of each person, of the whole team whatever the filters say: up to ORG_READS pages. */
  async function readTeam(first = null) {
    let team = first ? orgFold(null, first) : null;
    try {
      for (let count = team ? 1 : 0, from = Date.now(); count < ORG_READS; count++) {
        const query = team ? orgQuery(team) : "", timeout = orgNext(count, Date.now() - from);
        if ((team && !query) || timeout == null) break;
        const folded = await reads.studio(query, { timeout }).then((value) => orgFold(team, value)).catch((error) => { if (!team) throw error; return null; });
        if (!folded) break;
        team = folded;
      }
    } catch (error) { return set({ team: { kind: "down", denied: error?.status === 403 } }); }
    const block = orgBlock(team, { today: today() });
    set({ team: block, people: new Map([...state.people, ...(block.people ?? []).filter((one) => one.id && one.name).map((one) => [one.id.toLowerCase(), one.name])]) });
  }
  async function readPerformance({ cursor = null, quiet = false, sure = false } = {}) {
    const mine = ++turn, query = now(), again = cursor || quiet, before = cursor ? state.performance : { items: [], pages: 0 }, most = quiet ? state.performance.pages ?? 1 : 1;
    let own = { ...before, kind: "ready", cursor, chosen: query.chosen };
    set({ performance: again ? { ...state.performance, failed: false } : { kind: "loading" } });
    for (let got = 0; got < most && (!got || own.cursor); got++) {
      const params = new URLSearchParams(query.studio);
      if (own.cursor) params.set("cursor_performance", own.cursor);
      const value = await reads.studio(params.toString()).catch((error) => ({ failure: failed(error) }));
      // Another filter was asked for meanwhile: this answer is not of what the page says now.
      if (mine !== turn) return;
      const block = value.failure ? null : blockOf(value.performance), next = value.next_cursor?.performance;
      if (block?.kind !== "ready") {
        const why = value.failure ?? { kind: "down" };
        if (quiet && !sure && why.kind === "down") return;
        return set({ performance: cursor && why.kind === "down" ? { ...before, failed: true } : { ...why, chosen: query.chosen } });
      }
      // Every row counts, also when a piece has several adverts and comes several times.
      own = { ...own, items: [...own.items, ...block.items], cursor: typeof next === "string" && next ? next : null, pages: own.pages + 1 };
      if (!got) set(named({ pending: addPage(emptyList(), value.pending), review: addPage(emptyList(), value.to_review) }));
    }
    set({ performance: own });
  }
  const readView = () => (state.view === "performance" ? readPerformance() : readFlow());

  // ── Where the person is ──
  function go(place, { replace = false } = {}) {
    const before = state, next = theirs({ view: before.view, step: before.step, filters: before.filters, sheet: before.sheet, open: null, ...place }), query = addressOf(address.search(), next);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    set({ ...next, problems: before.sheet && !next.sheet ? onlyUnsure() : before.problems, marked: next.sheet ? before.marked : new Set(),
      // Whoever closes a piece goes back to its row.
      ...(before.open && !next.open ? { focus: { key: before.open, at: Date.now() } } : {}) });
    settle(before);
  }
  function settle(before) {
    // Another view may have changed the filters: the lists are of the ones they were read with.
    if (state.view === "performance" ? before.view !== "performance" || addressOf("", { filters: before.filters }) !== filters() : readFor !== filters()) readView();
    if (state.view === "team" && before.view !== "team" && sees.studio && state.flow.kind !== "loading") readTeam();
    if (state.open && state.flow.kind === "ready" && !state.flow.waiting && !state.seeking) seek(run);
  }
  const filter = (change) => go({ filters: { ...state.filters, ...change } });

  // ── Doing ──
  /** Takes off the list what has just been decided, before the lists are read again. */
  function drop(keys) {
    const lists = state.flow.lists, out = new Set(keys), names = new Set(lists.review.rows.filter((item) => out.has(item.approval?.execution_id)).map((item) => item.work_item?.id));
    set({ flow: { ...state.flow, lists: { ...lists, review: { ...lists.review, rows: lists.review.rows.filter((item) => !out.has(item.approval?.execution_id)) }, pending: { ...lists.pending, rows: lists.pending.rows.filter((item) => !names.has(item.work_item?.id)) } } } });
  }
  const next = (key) => { const all = approvable(), at = all.findIndex((row) => row.key === key); return (all[at + 1] ?? all[at - 1])?.key ?? null; };

  // Whoever made a piece may not approve it, and whoever may not any more, neither: it is not offered again.
  const refuse = (row, problem) => { if (["author", "denied"].includes(problem?.kind)) refused.set(row.key, problem.kind); };

  /** «Aprobar» or «Pedir cambios» on the open piece. The row stays, waiting, until the server says yes. */
  async function act(action, key, input = {}) {
    const own = state.open === key ? shown() : null, row = own?.row ?? find(key);
    // Only the version that is seen is decided: with a newer one, it has to be opened first.
    if (!row || own?.newer || state.busy.has(key)) return false;
    if (unsure(key)) { await check(key); return false; }
    set({ busy: new Set([...state.busy, key]), problems: with_(state.problems, key, null), done: null });
    const result = await perform(send, action, row, input, { uuid }), busy = new Set(state.busy);
    busy.delete(key);
    if (!result.ok) {
      refuse(row, result.problem);
      set({ busy, problems: with_(state.problems, key, { ...result.problem, action, input }), flow: { ...state.flow } });
      // Somebody else was first: what is said next to the piece is what there is now.
      if (["changed", "gone"].includes(result.problem.kind)) readFlow({ quiet: true });
      return false;
    }
    // Whoever is reviewing goes on with the next one; after the last, back to the list.
    const following = next(key), wasOpen = state.open === key;
    if (action === "changes") draft(key, "");
    set({ busy, marked: new Set([...state.marked].filter((one) => one !== key)), done: { action, title: row.title, needs: needsOf(action, row), ...undoable([row], result.body?.results) } });
    drop([key]);
    if (wasOpen) go({ open: action === "approve" ? following : null }, { replace: true });
    if (!state.open) set({ focus: { key: following, at: Date.now() } });
    readFlow({ quiet: true });
    return true;
  }
  /** Approves what is marked, in one request. The answer says it piece by piece: the ones that fail stay, with the reason. */
  async function approveMarked() {
    const chosen = approvable().filter((row) => state.marked.has(row.key) && !unsure(row.key)).slice(0, MOST), keys = chosen.map((row) => row.key);
    if (!chosen.length || keys.some((key) => state.busy.has(key))) return;
    set({ busy: new Set([...state.busy, ...keys]), problems: onlyUnsure(), done: null });
    const request = uuid(), answer = await send(APPROVE, { request_id: request, items: chosen.map((row) => row.approval) }).catch(() => null), all = answer?.body?.results;
    // The rule that reads an answer is the one of a single piece (work-actions.js): each one gets its own part of it.
    const own = (row) => { const results = Array.isArray(all) && all.length === chosen.length ? all.filter((one) => one?.execution_id === row.id) : []; return { ...answer, body: answer.status === 200 ? { ...answer.body, results } : answer.body }; };
    const results = await Promise.all(chosen.map((row) => perform(async () => { if (!answer) throw new Error("no_answer"); return own(row); }, "approve", row, {}, { uuid: () => request })));
    const yes = keys.filter((_, i) => results[i].ok), no = new Map(keys.map((key, i) => [key, results[i].problem && { ...results[i].problem, action: "approve" }]).filter(([, problem]) => problem));
    chosen.forEach((row) => refuse(row, no.get(row.key)));
    set({ flow: { ...state.flow }, busy: new Set([...state.busy].filter((key) => !keys.includes(key))), problems: new Map([...state.problems, ...no]), marked: new Set(), done: yes.length ? { action: "approve", many: yes.length, left: no.size, title: chosen.find((row) => row.key === yes[0]).title, ...undoable(chosen, all) } : null });
    if (yes.length) drop(yes);
    if (yes.length && !no.size) go({ sheet: false }, { replace: true });
    if (yes.length) readFlow({ quiet: true });
  }
  const mark = (key) => { if (!find(key)?.actions.includes("approve") || unsure(key)) return; const marked = new Set(state.marked); if (!marked.delete(key) && marked.size < MOST) marked.add(key); set({ marked, problems: with_(state.problems, key, null) }); };
  /** Which approvals the server lets take back. It is not promised when it does not say until when. */
  const undoable = (some, results) => { const undo = some.map((row) => row.id).filter((id) => (results ?? []).some((one) => one?.execution_id === id && one.undo_until)); return undo.length ? { undo, needs: "undo" } : {}; };
  async function undo(ids = state.done?.undo ?? [], title = state.done?.title) {
    if (!ids.length || ids.some((id) => state.busy.has(id))) return;
    set({ busy: new Set([...state.busy, ...ids]) });
    const problems = await Promise.all(ids.map((id) => perform(send, "unapprove", { source: "pieces", id }).then(({ problem }) => problem ?? null)));
    const left = ids.filter((_, i) => problems[i] && problems[i].kind !== "taken"), problem = problems.find(Boolean) ?? null;
    set({ busy: new Set([...state.busy].filter((id) => !ids.includes(id))), done: { action: problems.some((one) => !one) ? "undo" : "approve", title, problem, undo: left, needs: "undo" } });
    if (state.open) go({ open: null }, { replace: true });
    set({ focus: { key: ids[0], at: Date.now() } });
    readFlow({ quiet: true });
  }
  /** The ones of «Aprobar varias»: what may be approved, and what the last answer said no to, with its reason. */
  const forSheet = () => waiting().filter((row) => row.actions.includes("approve") || state.problems.has(row.key));
  // What has something new is not marked with the rest: it has to be looked at.
  const calm = () => approvable().filter((row) => !row.news.length && !unsure(row.key));
  const markAll = () => { const all = calm().slice(0, MOST); set({ marked: state.marked.size >= all.length ? new Set() : new Set(all.map((row) => row.key)) }); };
  function draft(key, value) { drafts.set(key, value || null); set({ drafts: { ...state.drafts, [key]: value } }); }

  /**
   * After an answer that never came: the lists are read again, and nothing is sent twice. What is no longer waiting is only
   * said to be approved, or sent back, when that is where it is now: somebody else may have decided it.
   */
  async function check(key) {
    const asked = [...state.problems].filter(([, { kind }]) => kind === "unknown").map(([one, problem]) => ({ problem, row: find(one) })).filter(({ row }) => row), first = asked.find(({ row }) => row.key === key);
    if (!first || !await readFlow({ quiet: true })) return;
    const left = asked.filter(({ row }) => !find(row.key)), problems = new Map(state.problems), at = (row, step) => row.work && groups.find((one) => one.key === step)?.rows.some((one) => one.work === row.work && (step === "approved" || one.asked));
    for (const { row, problem } of asked) find(row.key) ? problems.set(row.key, { ...problem, kind: "down" }) : problems.delete(row.key);
    const saved = left.filter(({ row, problem }) => at(row, problem.action === "approve" ? "approved" : "doing")), one = saved[0] ?? left[0];
    set({ problems, ...(one ? { done: { action: saved.length ? one.problem.action : "left", title: one.row.title, needs: saved.length ? needsOf(one.problem.action, one.row) : null, ...(saved.length > 1 ? { many: saved.length } : {}) } } : {}) });
    if (state.open === key && !find(key)) go({ open: null }, { replace: true });
  }
  /** Back in this tab: what is in front is read again, at most every twenty seconds or, with `sure`, always. */
  async function fresh(sure = false) {
    if (!sure && Date.now() - read < OFTEN) return;
    await Promise.all([state.flow.kind !== "loading" && readFlow({ quiet: true, sure }), state.view === "performance" && state.performance.kind !== "loading" && readPerformance({ quiet: true, sure }), sure && state.view === "team" && readTeam()]);
  }

  return {
    me, go, filter, more, act, undo, check, fresh, shown, astray, search: () => seek(run), calm, forSheet, mark, markAll, approveMarked, draft, find, waiting, approvable, most: MOST,
    start: () => readView(), retry: () => readView(), retryTeam: () => readTeam(), morePerformance: () => readPerformance({ cursor: state.performance.cursor }),
    /** The names of the clients have arrived: the rows say them. */
    renamed: () => set({ flow: { ...state.flow } }),
    /** How many are left to approve; null while there may be more that has not been read. */
    left: () => (groups.find((one) => one.key === "review")?.count?.bound === "exact" ? approvable().length : null),
    state: () => state, groups: () => groups, draftOf: (key) => state.drafts[key] ?? drafts.get(key) ?? "",
    /** The period: a known one is applied at once; the person's own days, when the read takes them. */
    period: () => (state.custom ? "own" : periodOf(state.filters, today())),
    choosePeriod(id) { set({ custom: id === "own" }); filter(datesOf(id, today(), state.filters)); },
    chooseDates(dates) { const next = { from: state.filters.from, to: state.filters.to, ...dates }; if (!validDates(next)) return false; set({ custom: true }); filter(next); return true; },
    dismiss: () => set({ done: null }),
    /** The newer version, to look at it: only then can it be decided. */
    newest(key) { opened = null; if (key === state.open) set({}); else go({ open: key }, { replace: true }); },
    href: (place) => addressOf(address.search(), { view: state.view, step: state.step, filters: state.filters, sheet: state.sheet, ...place }) || "?",
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved() { const before = state; set({ ...here(), ...(before.open ? { focus: { key: before.open, at: Date.now() } } : {}) }); settle(before); },
  };
}
