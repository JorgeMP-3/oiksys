// OikSys frame v1 · what Clientes remembers: the list, the open client, what each application answered about it, and what
// went wrong. No DOM and no React: whoever draws it subscribes (tests/clients-state.test.mjs). The open client, the
// filter and the period live in the address, so Back, a refresh and a copied link lead to the same place.
import { blockFailure, chosenOf, clientOf, clientPeriodOf, clientsAddress, listFailure, listFilterOf, matching } from "./clients-model.js";
import { about, byClient, isAbsent, listsOf } from "./home-model.js";
import { copyOf, onTheWay, overNow, perform, problemOf, todoMaker, undoOf, wayOut, TOGETHER } from "./work-actions.js";

const REGISTRY = "/api/admin/client-registry";
const today = () => new Intl.DateTimeFormat("sv-SE").format(new Date());

/**
 * @param {object} o
 * @param {ReturnType<typeof import("./clients-reads.js").clientReads>} o.reads
 * @param {{ id: string }[]} o.blocks  what the server says this person has in a client's page, in order
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {boolean} [o.figures]  whether the list has the figures of Anuncios. What waits for this person is in `reads.work`
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} [o.drafts]
 */
export function createClients({ reads, blocks, send, address, figures = false, drafts }) {
  const { last, track, ended } = onTheWay();
  const listeners = new Set(), answers = new Map(), runs = new Map(), make = todoMaker(send, drafts);
  const place = () => { const search = address.search(); return { chosen: chosenOf(search), period: clientPeriodOf(search) }; };
  const WORK = Object.keys(reads.work ?? {}), unread = () => Object.fromEntries(WORK.map((id) => [id, { kind: "loading", rows: [] }]));
  let beside = new Map();
  let state = { ...place(), filter: listFilterOf(address.search()), list: { kind: "loading", clients: [] }, figures: { kind: figures ? "loading" : "absent", of: new Map() }, work: unread(), later: new Map(), laterDown: false, together: false, archived: null,
    busy: new Set(), problems: new Map(), form: null, done: null, focus: null };
  const set = (change) => {
    state = { ...state, ...change };
    if (change.work || change.later || change.list) beside = byClient(listsOf(Object.values(state.work).flatMap((source) => source.rows), state.later), state.list.clients);
    for (const tell of listeners) tell();
  };
  const query = (changes) => { const params = new URLSearchParams(address.search()); for (const [name, value] of Object.entries(changes)) value ? params.set(name, value) : params.delete(name); const text = params.toString(); return text ? "?" + text : ""; };
  const client = () => clientOf(state.list.clients, state.chosen);
  const keyOf = (one, id) => `${one.id} ${id} ${reads.block(id)?.periodic ? state.period.key : ""}`;

  // ── The list ──
  /** With `sure`, what cannot be read again is not left on screen either: somebody has just been told no. */
  async function readList(sure = false) {
    const still = last("list");
    try {
      const found = await reads.clients();
      if (still()) set({ list: { kind: "ready", ...found } });
      return true;
    } catch (error) {
      if (!sure && !still()) return true;
      const kind = listFailure(error);
      if (sure || kind === "denied" || state.list.kind !== "ready") {
        answers.clear();
        set({ list: { kind, clients: [] }, figures: { kind: "absent", of: new Map() }, work: unread(), archived: null, form: null, done: null, problems: new Map() });
      }
      return false;
    }
  }
  // What goes beside the names: the figures, and what waits for this person, each source alone, as in Inicio. With
  // a client open the list has only the names (work.css), and it is not asked for. Two at a time, so that the next page
  // somebody opens does not wait for all of them. Only the last answer that was asked for counts.
  const BESIDE = [...(figures ? ["figures"] : []), ...(reads.later ? ["later"] : []), ...WORK], due = new Set(), hidden = () => state.chosen.kind !== "list";
  async function readOne(id) {
    const still = last("beside " + id);
    if (id === "figures") return reads.figures(state.list.clients.filter((one) => !one.directoryOnly)).then(({ of, totals }) => still() && set({ figures: { kind: of.size ? "ready" : "absent", of, totals } }), (error) => still() && set({ figures: { kind: error?.status === 403 ? "denied" : "down", of: new Map() } }));
    if (id === "later") return reads.later().then((later) => still() && set({ later, laterDown: false }), () => still() && set({ laterDown: true }));
    const answer = await reads.work[id]().then((rows) => { const { missing, partial, more, next } = about(rows); return { kind: "ready", rows, short: missing.length + partial.length > 0, more: more.length > 0 || Boolean(next) }; }, (error) => (isAbsent(error) ? { kind: "absent", rows: [] } : { kind: "down", rows: strict ? [] : state.work[id].rows }));
    if (still()) set({ work: { ...state.work, [id]: answer } });
  }
  /** After a long while away, what has to wait for the list to be back does not keep what it said: it may be of nobody here any more. */
  function drop() {
    const has = (id) => due.has(id);
    if (strict && due.size) set({ work: { ...state.work, ...Object.fromEntries(WORK.filter(has).map((id) => [id, { kind: "loading", rows: [] }])) }, ...(has("later") ? { later: new Map() } : {}), ...(has("figures") ? { figures: { kind: "loading", of: new Map() } } : {}), together: state.together && !WORK.every(has) });
  }
  async function readBeside(ids = BESIDE) {
    for (const id of ids) due.add(id);
    if (hidden()) {
      // What was put off is also said beside the to-dos of the open client, and it is known from nowhere else.
      const days = due.has("later") && blocks.some(({ id }) => id === "todos") && due.delete("later") && readOne("later");
      drop();
      return days;
    }
    if (!due.size) return drop();
    // All at once the first time: the lines do not come in one by one under the finger.
    const show = () => state.together || set({ together: true }), limit = setTimeout(show, TOGETHER), next = async () => { for (const id of due) { if (hidden()) return drop(); due.delete(id); await readOne(id); } };
    await Promise.all([next(), next()]);
    clearTimeout(limit);
    // With a client open too, when nothing is left to read: the list is then whole when they come back to it.
    if (!due.size) show();
  }
  async function start() {
    if (state.list.kind === "down") set({ list: { kind: "loading", clients: [] } });
    if (await readList()) { readBlocks(); await readBeside(); }
  }
  // One round at a time; whoever comes back during one gets another, because that one may have asked too early.
  let looking = null, more = false, strict = false;
  /** Reads again what this person may see, when they come back to the tab: a client that was taken from them leaves, and with `sure`, what cannot be read again. */
  function fresh(sure = false) {
    // The first read may still be on its way: with `sure` it was asked for before they left, and it counts for nothing.
    if (state.list.kind === "loading" && !sure) return Promise.resolve();
    more = true;
    strict ||= sure;
    return looking ??= (async () => { while (more) { more = false; await look(); } })().finally(() => { looking = null; strict = false; });
  }
  async function look() {
    // What was asked for before they left, or done, is answered first: it would put back what this is about to take away.
    if (strict) await ended();
    if (state.list.kind !== "ready") return start();
    if (!await readList(strict)) return;
    // The name in what was just done is of a minute ago. What was not saved is their own, and is still said.
    if (strict && state.done && state.done.action !== "unsaved") set({ done: null });
    // `of`: the client it is about, and `at`: the one a to-do went to. Once it is not theirs, neither its name nor taking it
    // back stays. What was archived is in no list: it is not named, and the server says whether it may be taken back.
    const { done } = state;
    if ([done?.of, done?.at].some((id) => id && !state.list.clients.some((one) => one.id === id))) set({ done: done.action === "archive" ? { ...done, title: "" } : null });
    for (const key of answers.keys()) if (!state.list.clients.some((one) => key.startsWith(one.id + " "))) answers.delete(key);
    if (state.form && state.form.kind !== "create" && !client()) set({ form: null });
    await Promise.all([readBlocks(), readBeside(), state.archived && readArchived()]);
  }

  // ── The open client ──
  /** Reads a block again. What it said stays on screen meanwhile, and an answer that another one overtook is dropped. */
  async function readBlock(one, id) {
    const block = reads.block(id);
    if (!block || (block.plane && !one.plane) || (one.directoryOnly && id !== "todos")) return;
    const key = keyOf(one, id), run = (runs.get(key) ?? 0) + 1;
    runs.set(key, run);
    if (!answers.has(key) || answers.get(key).kind === "down") { answers.set(key, { kind: "loading" }); set({}); }
    const answer = await block.read(one, state.period).catch((error) => ({ kind: blockFailure(error, block) }));
    if (runs.get(key) !== run) return;
    answers.set(key, answer);
    set({});
  }
  const readBlocks = (only = () => true) => { const one = client(); return Promise.all(one ? blocks.filter(({ id }) => only(reads.block(id))).map(({ id }) => readBlock(one, id)) : []); };

  function open(id) {
    const before = state.chosen.id;
    // An address that is of no client has no identifier either, and the way back from it is the list.
    if (id ? id === before : state.chosen.kind === "list") return;
    address.push(query({ cliente: id }));
    set({ ...place(), form: null, problems: new Map(), ...(id ? {} : { focus: { key: before, at: Date.now() } }) });
    readBlocks();
    readBeside([]);
  }
  function choosePeriod(key) {
    address.push(clientsAddress(address.search(), { periodo: key }) || location_());
    set(place());
    readBlocks((block) => block?.periodic);
  }
  // An empty query is not «the same address» for the browser: it needs the path.
  const location_ = () => query({ periodo: null });
  function filter(text) {
    set({ filter: text });
    address.replace(clientsAddress(address.search(), { buscar: text }));
  }

  // ── Writing: the registry checks again who asks ──
  let forms = 0;
  /** Whether the form that asked is still the open one: an answer that comes late touches no other. */
  const stays = ({ id }) => state.form?.id === id;
  const versionOf = async (id) => (await reads.registry()).find((one) => one.id === id) ?? null;
  /** Opens a form. What is sent carries the version the person was seeing, so whoever changed it first is not undone. */
  async function ask(kind) {
    const one = client();
    set({ form: { id: ++forms, kind, name: kind === "rename" ? one.name : "", problem: null, saving: false, version: null }, done: null });
    if (kind !== "create") await seeNow();
  }
  async function seeNow() {
    const one = client(), { kind } = state.form, own = state.form;
    say({ problem: null });
    const now = await versionOf(one.id).catch(() => null);
    if (!stays(own)) return;
    if (now) named(one.id, now.name);
    // What this page was showing is no longer so: it says it before anything is written over it.
    const why = !now ? "unread" : now.state === "archived" ? "archived" : now.name !== one.name ? "renamed" : null;
    say({ version: now?.version ?? null, ...(why ? { problem: { kind: why, name: now?.name } } : {}), ...(why === "renamed" && state.form.name === one.name ? { name: now.name } : {}) });
  }
  const named = (id, name) => set({ list: { ...state.list, clients: state.list.clients.map((other) => (other.id === id ? { ...other, name } : other)) } });
  const fold = (name) => name.trim().toLocaleLowerCase("es");
  /** Another with this name, before there are two: also what a lost answer may have created. */
  const twinOf = async (name) => { const same = (await reads.registry()).filter((one) => fold(one.name) === fold(name)); return same.find((one) => one.state !== "archived") ?? same[0] ?? null; };
  const say = (change) => set({ form: { ...state.form, ...change } });
  const problem = async (answer, one) => {
    if (!answer) return { kind: "unknown" };
    if (answer.status !== 409) return answer.status === 400 ? { kind: "invalid" } : problemOf(answer.status, answer.body);
    // Somebody was first: the name it has now, and its version for the next try.
    const now = await versionOf(one?.id).catch(() => null);
    return { kind: now?.state === "archived" ? "archived" : "changed", name: now?.name ?? null, version: now?.version ?? null };
  };
  async function save() {
    const own = state.form, { kind, version } = own, one = client(), name = state.form.name.trim(), before = state.form.problem;
    if (state.form.saving) return;
    if (kind !== "archive" && !name) return say({ problem: { kind: "missing" } });
    if (kind === "rename" && name === one.name) return say({ problem: { kind: "same" } });
    say({ saving: true, problem: null });
    // Whoever has read that there is one and presses again wants another one.
    const twin = kind === "create" && before?.kind !== "repeated" ? await twinOf(name).catch(() => "unread") : null;
    // Cancelled meanwhile: nothing has been sent yet, and nothing is.
    if (!stays(own)) return;
    // Without knowing which ones there are, nothing is sent: it could be the second one.
    if (twin === "unread") return say({ saving: false, problem: before?.kind === "unknown" ? before : { kind: "down" } });
    if (twin && before?.kind === "unknown" && twin.state === "active") return saved(own, null, twin);
    if (twin) return say({ saving: false, problem: { kind: "repeated", name: twin.name, id: twin.id, archived: twin.state === "archived", version: twin.version } });
    const answer = await (kind === "create" ? send(REGISTRY, { name }) : send(`${REGISTRY}/${encodeURIComponent(one.id)}`, { version: version ?? 0, ...(kind === "rename" ? { name } : { state: "archived" }) }, "PATCH")).catch(() => null);
    if (answer && answer.status >= 200 && answer.status < 300) return saved(own, one, answer.body);
    const why = await problem(answer, one);
    if (stays(own)) say({ saving: false, problem: why, version: why.version ?? version });
    // It was cancelled when it had already gone: only that nobody knows is worth saying.
    else if (why.kind === "unknown") set({ done: { of: one?.id, action: "unsure", title: name || one.name, undo: null, problem: why } });
    await refused(why);
    if (kind !== "create" && !client() && stays(own)) set({ form: null });
    if (why.kind === "changed" && why.name) named(one.id, why.name);
  }
  async function saved(own, one, body) {
    const { kind } = own, open_ = stays(own);
    const undo = kind === "create" ? null : { id: one.id, version: body.version, ...(kind === "rename" ? { name: one.name } : { state: "active" }) };
    set({ ...(open_ ? { form: null } : {}), done: { of: one?.id ?? body.id, action: kind, title: body.name ?? one.name, undo } });
    if (kind === "archive" && state.chosen.id === one.id) { address.replace(query({ cliente: null })); set({ ...place(), focus: { key: null, at: Date.now() } }); }
    await readList();
    if (kind === "archive" && state.archived) readArchived();
    if (kind !== "create") return;
    // Registering a client does not let anybody see it: that is another permission, and the page of one it cannot show would say that it does not exist.
    if (state.list.kind === "ready" && !state.list.clients.some((other) => other.id === body.id)) set({ done: { action: kind, title: body.name, undo: null, problem: { kind: "unseen" } } });
    else if (open_ && !state.form) open(body.id);
  }

  // ── What was archived, and its way back ──
  async function readArchived() {
    if (!state.archived) set({ archived: { kind: "loading", rows: [] } });
    const still = last("archived"), archived = await reads.registry().then((all) => ({ kind: "ready", rows: all.filter((one) => one.state === "archived") }), () => ({ kind: "down", rows: [] }));
    if (state.archived && still()) set({ archived });
  }
  async function recover({ id, name, version }) {
    if (state.busy.has(id)) return;
    const from = state.form?.id;
    set({ busy: new Set([...state.busy, id]), done: null });
    const answer = await send(`${REGISTRY}/${encodeURIComponent(id)}`, { version, state: "active" }, "PATCH").catch(() => null), busy = new Set(state.busy), ok = answer?.status === 200;
    busy.delete(id);
    set({ busy, form: state.form?.id === from ? null : state.form, done: { of: id, action: ok ? "recover" : "notRecovered", title: name, undo: null, ...(ok ? {} : { problem: answer ? problemOf(answer.status, answer.body) : { kind: "unknown" } }) } });
    await Promise.all([readList(), state.archived && readArchived()]);
    if (ok && !state.form) open(id);
  }
  async function undo() {
    if (!state.done?.undo) return;
    const { id, ...change } = state.done.undo;
    set({ done: { ...state.done, undo: null } });
    const answer = await send(`${REGISTRY}/${encodeURIComponent(id)}`, change, "PATCH").catch(() => null);
    if (answer?.status !== 200) return set({ done: { ...state.done, undo: { id, ...change }, problem: answer ? problemOf(answer.status, answer.body) : { kind: "unknown" } } });
    set({ done: null });
    await readList();
    if (change.state) { if (!state.form) open(id); if (state.archived) readArchived(); }
  }

  // ── The to-dos of the open client, where they are of OikSys ──
  const again = (one) => Promise.all([readBlock(one, "todos"), reads.work?.todos && readBeside(["todos"])]);
  /** A no because of who asks: they may no longer see this client, and then nothing of it stays here. */
  const refused = async ({ kind }) => { if (["denied", "gone"].includes(kind)) await readList(true); };
  async function finish(row) {
    const one = client();
    if (state.busy.has(row.key)) return;
    // Nobody knows whether the last one was saved: it is looked at, and it is not sent again.
    if (state.problems.get(row.key)?.kind === "unknown") {
      set({ busy: new Set([...state.busy, row.key]) });
      await again(one);
      const answer = answers.get(keyOf(one, "todos")), left = new Set(state.busy), problems = new Map(state.problems);
      left.delete(row.key);
      if (!["ready", "empty"].includes(answer?.kind)) return set({ busy: left });
      const still = answer.rows?.some((other) => other.key === row.key);
      still ? problems.set(row.key, { kind: "notSaved" }) : problems.delete(row.key);
      return set({ busy: left, problems, ...(still ? {} : { done: { of: one.id, action: "left", title: row.title } }) });
    }
    set({ busy: new Set([...state.busy, row.key]), problems: new Map([...state.problems].filter(([key]) => key !== row.key)), done: null });
    const result = await perform(send, "done", row), busy = new Set(state.busy);
    busy.delete(row.key);
    if (!result.ok) {
      set({ busy, problems: new Map([...state.problems, [row.key, result.problem]]) });
      await refused(result.problem);
      // Somebody was first: what there is now takes its place.
      if (result.problem.kind === "changed" && client()?.id === one.id) await again(one);
      return;
    }
    set({ busy, done: { of: one.id, action: "done", title: row.title, todo: { ...row, revision: result.body?.revision ?? row.revision }, client: one } });
    await again(one);
  }
  /** A to-do of the open client as it is now, or null. */
  const todo = (key) => answers.get(keyOf(client(), "todos"))?.rows?.find((other) => other.key === key) ?? null;
  /** `edit` with what changes, or `delete`. @returns the problem, or null when it was saved */
  async function alter(action, { key }, change = {}) {
    const one = client(), read = () => ["ready", "empty"].includes(answers.get(keyOf(one, "todos"))?.kind);
    if (state.busy.has(key)) return { kind: "busy" };
    // Nobody knows whether the last one was saved: it is looked at before anything else is sent.
    if (change.lost) {
      set({ busy: new Set([...state.busy, key]) });
      await again(one);
      const left = new Set(state.busy);
      left.delete(key);
      set({ busy: left });
      if (!read()) return { kind: "unknown" };
    }
    const row = todo(key);
    if (!row) return { kind: read() ? "gone" : "down" };
    if (action === "edit") {
      const over = overNow(row, change, change.lost);
      if (over.both.length) return { kind: "changed", who: "" };
      if (over.same) return null;
      change = over.change;
    }
    let until = state.later.get(key);
    set({ busy: new Set([...state.busy, key]), done: null });
    // The day until which it waits: the server forgets it with what is deleted, and it is asked for before.
    if (action === "delete" && reads.later) await reads.later().then((days) => { until = days.get(key); }, () => {});
    const result = await perform(send, action, row, change), busy = new Set(state.busy);
    busy.delete(key);
    set({ busy });
    if (!result.ok) {
      await refused(result.problem);
      // Somebody was first, or nobody knows: what there is now is behind the question.
      if (["changed", "unknown"].includes(result.problem.kind) && client()?.id === one.id) await again(one);
      return result.problem;
    }
    const given = change.person && change.person !== row.people[0]?.id;
    set({ done: { of: one.id, action: given ? "given" : action, title: change.title ?? row.title, to: change.name, free: action === "edit" && !change.person ? change.at?.name ?? "" : null, did: action, input: change, until, at: change.at?.id, todo: { ...row, revision: result.body?.revision ?? row.revision }, client: one } });
    await again(one);
    return null;
  }
  async function unfinish() {
    const said = state.done, { todo, client: one, did = "done", input: before, until } = said, [action, input] = undoOf(did, todo, before);
    set({ done: { ...said, todo: null } });
    const result = did === "delete" ? await make(copyOf(todo)) ?? { ok: false, problem: { kind: "busy" } } : await perform(send, action, todo, input);
    if (!result.ok) {
      // It is offered again only if it can still go well. If somebody was first, what there is now is read.
      const more = wayOut(result.problem);
      set({ done: { ...said, todo: more ? todo : null, problem: result.problem } });
      await refused(result.problem);
      if (!more && client()?.id === one.id) await again(one);
      return;
    }
    // What was deleted is another one for the server, which has to be told again until when it waits.
    const row = { source: "todos", id: result.item?.id }, waits = did === "delete" && until > today();
    if (waits) {
      const key = "todos:" + row.id, { ok, problem } = await perform(send, "later", row, { until });
      const kept = ok || (problem.kind === "unknown" && await reads.later().then((days) => days.get(key) === until, () => false));
      set({ done: kept ? null : { of: one.id, action: "back", title: todo.title }, ...(kept ? { later: new Map([...state.later, [key, until]]) } : {}) });
    } else set({ done: null });
    await again(one);
  }
  /** @returns {Promise<{ kind: string } | null>} the problem, or null when it was saved; `twice`: this very one is on its way */
  async function add(title, me) {
    const one = client(), made = await make({ title, client_id: one.id, due: null, assignee_id: me ?? null });
    if (!made) return { kind: "twice" };
    if (!made.ok) {
      // Whoever is already in another client is told too, and what they wrote waits in the first one.
      if (client()?.id !== one.id) set({ done: { action: "unsaved", title, problem: made.problem } });
      await refused(made.problem);
      return made.problem;
    }
    // The draft goes with what was saved, in the client it was of. What was written meanwhile is another one, and stays.
    if (draftOf(one.id).trim() === title) drafts?.set(`todo:${one.id}`, null);
    set({ done: { of: one.id, action: "todo", title } });
    await again(one);
    return null;
  }

  // A source that has not answered, or that says that a part of it is missing.
  const unsure = (id) => state.work[id].kind === "down" || Boolean(state.work[id].short);
  const draftOf = (id) => drafts?.get(`todo:${id}`) ?? "";
  return {
    start: track(start), fresh, open, choosePeriod, filter, ask, again: seeNow, save: track(save), client, recover: track(recover),
    finish: track(finish), edit: track((row, change) => alter("edit", row, change)), remove: track((row) => alter("delete", row)), add: track(add), todo, people: reads.people,
    draft: (text) => drafts?.set(`todo:${client()?.id}`, text || null),
    /** What was half written for the client of the address, also when it is not of this person any more. */
    draftOf: () => draftOf(state.chosen.id),
    /** A to-do with the day it comes back, when this person has put it off. */
    withLater: (row) => { const until = state.later.get(row.key); return until > today() ? { ...row, until } : row; },
    /** How many to-dos the open client has, of everybody; null while nobody knows. */
    waiting: () => { const one = client(), answer = one && answers.get(keyOf(one, "todos")); return answer?.kind === "ready" ? answer.rows.length : answer?.kind === "empty" ? 0 : null; },
    archived: track(async (on) => (on ? readArchived() : set({ archived: null }))),
    type: (name) => say({ name, problem: null }), closeForm: () => set({ form: null }), dismiss: () => set({ done: null }), tell: (action, title) => set({ done: { of: client()?.id, action, title } }),
    undo: track(() => (state.done?.todo ? unfinish() : undo())),
    state: () => state, shown: () => matching(state.list.clients, state.filter),
    answer: (id) => { const one = client(); return one ? answers.get(keyOf(one, id)) ?? null : null; },
    retry: (id) => readBlock(client(), id), readFigures: () => readBeside(["figures"]),
    /** What Inicio has for this person about a client, in its order. */
    workOf: (id) => (state.together ? beside.get(id) ?? [] : []),
    /** Whether something of that could not be read: what is missing is not said to be nothing. */
    workDown: () => state.laterDown || WORK.some(unsure), readWork: () => readBeside([...(state.laterDown ? ["later"] : []), ...WORK.filter(unsure)]),
    /** Whether a source has more than what it has given: the rest is where Inicio says. */
    workMore: () => WORK.some((id) => state.work[id].more),
    href: (id) => query({ cliente: id }) || "?",
    // For another person: the client and its period, and not what this one was filtering.
    link: (id) => query({ cliente: id, buscar: null }),
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => { set({ ...place(), filter: listFilterOf(address.search()), form: null }); readBlocks(); readBeside([]); },
  };
}
