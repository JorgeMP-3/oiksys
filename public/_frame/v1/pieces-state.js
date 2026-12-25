// OikSys frame v1 · what Piezas remembers: what each read answered, where the person is, which pieces they have marked and
// what went wrong with each one. No DOM here: whoever draws it subscribes (tests/pieces-state.test.mjs). The view, the
// step, the filters and the open piece live in the address, so Back, a refresh and a copied link lead to the same place.
import { SECTION, SOURCE, addPage, addressOf, datesOf, emptyList, peopleIn, periodOf, placeOf, queries, validDates } from "./pieces-model.js";
import { ORG_READS, dayOf, orgBlock, orgFold, orgNext, orgQuery } from "./org-model.js";
import { needsOf, perform, problemOf } from "./work-actions.js";

const APPROVE = "/api/sections/studio/format-approvals", MOST = 20;
const LISTS = { pending: "pending", review: "to_review", approved: "ready_to_publish" }, LIST_OF = { todo: "pending", doing: "pending", review: "review", approved: "approved" };

/**
 * @param {object} o
 * @param {{ studio: (query: string, options?: object) => Promise<any>, paid: (query: string) => Promise<any> }} o.reads
 * @param {{ studio: boolean, paid: boolean, approves: boolean }} o.sees  what this person may read, as the server says it
 * @param {Function} o.send
 * @param {(lists: object, today: string) => object[]} o.group  the lists turned into groups of rows (groupsOf, with its words)
 */
export function createPieces({ reads, sees, send, group, address, drafts = { get: () => null, set() {} }, today = dayOf, uuid = () => crypto.randomUUID() }) {
  const listeners = new Set();
  let state = { ...placeOf(address.search()), flow: { kind: "loading" }, performance: { kind: "loading" }, team: { kind: "loading" }, people: new Map(), marked: new Set(), busy: new Set(), problems: new Map(), done: null, focus: null, drafts: {}, custom: false, more: null };
  let groups = [], run = 0, others = 0;
  const set = (change) => { state = { ...state, ...change }; if (change.flow) groups = state.flow.lists ? group(state.flow.lists, today()) : []; for (const tell of listeners) tell(); };
  const with_ = (map, key, value) => { const copy = new Map(map); value == null ? copy.delete(key) : copy.set(key, value); return copy; };
  const rows = () => groups.flatMap((one) => one.rows), find = (key) => rows().find((row) => row.key === key) ?? null;
  const waiting = () => (groups.find((one) => one.key === "review")?.rows ?? []), approvable = () => waiting().filter((row) => row.actions.includes("approve"));
  /** The open piece as the person has it in front: a version that arrives meanwhile does not change under their eyes. */
  let opened = null, read = 0;
  function shown() {
    const row = state.open ? find(state.open) ?? rows().find((one) => opened?.key === state.open && one.step === "review" && one.work && one.work === opened.work) : null;
    if (!row) return { row: opened = null, newer: null };
    if (opened?.key === state.open && opened.step === "review" && row.step === "review" && opened.version && row.version && row.version.n > opened.version.n) return { row: opened, newer: { key: row.key, n: row.version.n } };
    return { row: opened = row, newer: null };
  }
  const now = () => queries(state.filters);
  const failed = (error) => (error?.status === 403 ? { kind: "denied" } : error?.status === 409 && error.code === "plane_link_required" ? { kind: "link", connect: error.connect ?? null } : { kind: "down" });

  // ── Reading ──
  /** The first page of each list with the filters of the address. What was on screen stays there meanwhile. */
  async function readFlow({ quiet = false } = {}) {
    // With neither permission there is nothing to ask for: it is a no, not an empty list.
    if (!sees.studio && !sees.paid) return set({ flow: { kind: "denied" } });
    const mine = ++run, query = now(), before = state.flow;
    read = Date.now();
    if (!quiet) set({ flow: before.kind === "ready" ? { ...before, waiting: true } : { kind: "loading" } });
    const [studio, paid] = await Promise.allSettled([sees.studio ? reads.studio(query.studio) : null, sees.paid ? reads.paid(query.paid) : null]);
    if (mine !== run) return;
    // Studio is most of the page: when it fails, the page says so. The last column fails alone, or is not there.
    const main = sees.studio ? studio : paid;
    if (main.status === "rejected") return quiet ? false : (set({ flow: failed(main.reason) }), false);
    const page = (value, id) => addPage(emptyList(), value?.[LISTS[id]], value?.next_cursor?.[LISTS[id]]), refused = paid.status === "rejected" && failed(paid.reason).kind === "denied";
    const lists = { pending: sees.studio ? page(studio.value, "pending") : null, review: sees.studio ? page(studio.value, "review") : null, approved: !sees.paid || refused ? null : page(paid.value, "approved") };
    set({ flow: { kind: "ready", lists, chosen: query.chosen }, people: peopleIn(lists, state.people) });
    if (sees.studio && others++ === 0) readTeam(query.chosen ? null : studio.value);
    return true;
  }
  /** The next page of the list of a step, added to what is there. */
  async function more(step) {
    const list = LIST_OF[step], source = SOURCE[step], cursor = state.flow.lists?.[list]?.cursor, mine = run;
    if (!cursor || state.more?.loading) return;
    const params = new URLSearchParams(now()[SECTION[source]]);
    params.set("cursor_" + source, cursor);
    set({ more: { step, loading: true } });
    const value = await reads[SECTION[source]](params.toString()).catch(() => null);
    if (mine !== run) return set({ more: null });
    if (!value) return set({ more: { step, failed: true } });
    const lists = { ...state.flow.lists, [list]: addPage(state.flow.lists[list], value[source], value.next_cursor?.[source]) };
    set({ more: null, flow: { ...state.flow, lists }, people: peopleIn(lists, state.people) });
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
  async function readPerformance(cursor = null) {
    const params = new URLSearchParams(now().studio), before = cursor ? state.performance.items : [];
    if (cursor) params.set("cursor_performance", cursor);
    else set({ performance: { kind: "loading" } });
    const value = await reads.studio(params.toString()).catch((error) => ({ failure: failed(error) }));
    const list = value.failure ? null : addPage(emptyList(), value.performance, value.next_cursor?.performance);
    if (list && !list.down) return set({ performance: { kind: "ready", items: [...before, ...list.rows], cursor: list.cursor } });
    set({ performance: cursor ? { ...state.performance, failed: true } : value.failure ?? { kind: "down" } });
  }
  const readView = () => (state.view === "performance" ? readPerformance() : readFlow());

  // ── Where the person is ──
  function go(place, { replace = false } = {}) {
    const before = state, next = { view: before.view, step: before.step, filters: before.filters, sheet: before.sheet, open: null, ...place }, query = addressOf(address.search(), next);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    set({ ...next, problems: before.sheet && !next.sheet ? new Map() : before.problems, marked: next.sheet ? before.marked : new Set(),
      // Whoever closes a piece goes back to its row.
      ...(before.open && !next.open ? { focus: { key: before.open, at: Date.now() } } : {}) });
    settle(before);
  }
  function settle(before) {
    const filtered = addressOf("", { filters: before.filters }) !== addressOf("", { filters: state.filters });
    if (state.view === "performance" ? before.view !== "performance" || filtered : filtered || state.flow.kind === "loading") readView();
    if (state.view === "team" && before.view !== "team" && sees.studio && state.flow.kind !== "loading") readTeam();
  }
  const filter = (change) => go({ filters: { ...state.filters, ...change } });

  // ── Doing ──
  /** Takes off the list what has just been decided, before the lists are read again. */
  function drop(keys) {
    const lists = state.flow.lists, out = new Set(keys), names = new Set(lists.review.rows.filter((item) => out.has(item.approval?.execution_id)).map((item) => item.work_item?.id));
    set({ flow: { ...state.flow, lists: { ...lists, review: { ...lists.review, rows: lists.review.rows.filter((item) => !out.has(item.approval?.execution_id)) }, pending: { ...lists.pending, rows: lists.pending.rows.filter((item) => !names.has(item.work_item?.id)) } } } });
  }
  const next = (key) => { const all = approvable(), at = all.findIndex((row) => row.key === key); return (all[at + 1] ?? all[at - 1])?.key ?? null; };

  /** «Aprobar» or «Pedir cambios» on the open piece. The row stays, waiting, until the server says yes. */
  async function act(action, key, input = {}) {
    const own = state.open === key ? shown() : null, row = own?.row ?? find(key);
    // Only the version that is seen is decided: with a newer one, it has to be opened first.
    if (!row || own?.newer || state.busy.has(key)) return false;
    set({ busy: new Set([...state.busy, key]), problems: with_(state.problems, key, null), done: null });
    const result = await perform(send, action, row, input, { uuid }), busy = new Set(state.busy);
    busy.delete(key);
    if (!result.ok) {
      set({ busy, problems: with_(state.problems, key, { ...result.problem, action, input }) });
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
    const chosen = approvable().filter((row) => state.marked.has(row.key)).slice(0, MOST), keys = chosen.map((row) => row.key);
    if (!chosen.length || keys.some((key) => state.busy.has(key))) return;
    set({ busy: new Set([...state.busy, ...keys]), problems: new Map(), done: null });
    const request = uuid(), answer = await send(APPROVE, { request_id: request, items: chosen.map((row) => row.approval) }).catch(() => null), all = answer?.body?.results;
    // The rule that reads an answer is the one of a single piece (work-actions.js): each one gets its own part of it.
    const own = (row) => { const results = Array.isArray(all) && all.length === chosen.length ? all.filter((one) => one?.execution_id === row.id) : []; return { ...answer, body: answer.status === 200 ? { ...answer.body, results } : answer.body }; };
    const results = await Promise.all(chosen.map((row) => perform(async () => { if (!answer) throw new Error("no_answer"); return own(row); }, "approve", row, {}, { uuid: () => request })));
    const yes = keys.filter((_, i) => results[i].ok), no = new Map(keys.map((key, i) => [key, results[i].problem && { ...results[i].problem, action: "approve" }]).filter(([, problem]) => problem));
    set({ busy: new Set([...state.busy].filter((key) => !keys.includes(key))), problems: no, marked: new Set(), done: yes.length ? { action: "approve", many: yes.length, left: no.size, title: chosen.find((row) => row.key === yes[0]).title, ...undoable(chosen, all) } : null });
    if (yes.length) drop(yes);
    if (yes.length && !no.size) go({ sheet: false }, { replace: true });
    if (yes.length) readFlow({ quiet: true });
  }
  const mark = (key) => { const marked = new Set(state.marked); if (!marked.delete(key) && marked.size < MOST) marked.add(key); set({ marked, problems: with_(state.problems, key, null) }); };
  /** Which approvals the server lets take back. It is not promised when it does not say until when. */
  const undoable = (some, results) => { const undo = some.map((row) => row.id).filter((id) => (results ?? []).some((one) => one?.execution_id === id && one.undo_until)); return undo.length ? { undo, needs: "undo" } : {}; };
  async function undo(ids = state.done?.undo ?? [], title = state.done?.title) {
    if (!ids.length || ids.some((id) => state.busy.has(id))) return;
    set({ busy: new Set([...state.busy, ...ids]) });
    const problems = await Promise.all(ids.map((id) => send(`/api/work/v1/pieces/${id}/undo`, {}).then(({ status, body }) => (status === 200 ? null : status === 409 ? { kind: "taken" } : problemOf(status, body)), () => ({ kind: "unknown" }))));
    const left = ids.filter((_, i) => problems[i] && problems[i].kind !== "taken"), problem = problems.find(Boolean) ?? null;
    set({ busy: new Set([...state.busy].filter((id) => !ids.includes(id))), done: { action: problems.some((one) => !one) ? "undo" : "approve", title, problem, undo: left } });
    if (state.open) go({ open: null }, { replace: true });
    set({ focus: { key: ids[0], at: Date.now() } });
    readFlow({ quiet: true });
  }
  // What has something new is not marked with the rest: it has to be looked at.
  const calm = () => approvable().filter((row) => !row.news.length);
  const markAll = () => { const all = calm().slice(0, MOST); set({ marked: state.marked.size >= all.length ? new Set() : new Set(all.map((row) => row.key)) }); };
  function draft(key, value) { drafts.set(key, value || null); set({ drafts: { ...state.drafts, [key]: value } }); }

  return {
    go, filter, more, act, undo, shown, calm, mark, markAll, approveMarked, draft, find, waiting, approvable, most: MOST,
    start: () => readView(), retry: () => readView(), retryTeam: () => readTeam(), morePerformance: () => readPerformance(state.performance.cursor),
    state: () => state, groups: () => groups, draftOf: (key) => state.drafts[key] ?? drafts.get(key) ?? "",
    /** The period: a known one is applied at once; the person's own days, when the read takes them. */
    period: () => (state.custom ? "own" : periodOf(state.filters, today())),
    choosePeriod(id) { set({ custom: id === "own" }); filter(datesOf(id, today())); },
    chooseDates(dates) { const next = { from: state.filters.from, to: state.filters.to, ...dates }; if (!validDates(next)) return false; set({ custom: true }); filter(next); return true; },
    /** After an answer that never came: reads again, never sends twice, and says what it has found. */
    async check(key) {
      const row = find(key), problem = state.problems.get(key);
      if (!row || !problem || !await readFlow({ quiet: true })) return;
      if (find(key)) return set({ problems: with_(state.problems, key, { ...problem, kind: "down" }) });
      set({ problems: with_(state.problems, key, null), done: { action: problem.action, title: row.title, needs: needsOf(problem.action, row) } });
      if (state.open === key) go({ open: null }, { replace: true });
    },
    dismiss: () => set({ done: null }),
    /** The newer version, to look at it: only then can it be decided. */
    newest(key) { opened = null; if (key === state.open) set({}); else go({ open: key }, { replace: true }); },
    /** Back in this tab: what has arrived meanwhile is read, at most every twenty seconds. */
    refresh: () => { if (state.view === "flow" && state.flow.kind === "ready" && Date.now() - read > 20_000) readFlow({ quiet: true }); },
    href: (place) => addressOf(address.search(), { view: state.view, step: state.step, filters: state.filters, sheet: state.sheet, ...place }) || "?",
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved() { const before = state; set({ ...placeOf(address.search()), ...(before.open ? { focus: { key: before.open, at: Date.now() } } : {}) }); settle(before); },
  };
}
