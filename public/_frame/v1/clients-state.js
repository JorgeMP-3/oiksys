// OikSys frame v1 · what Clientes remembers: the list, the open client, what each application answered about it, and what
// went wrong. No DOM and no React: whoever draws it subscribes (tests/clients-state.test.mjs). The open client, the
// filter and the period live in the address, so Back, a refresh and a copied link lead to the same place.
import { blockFailure, chosenOf, clientOf, clientPeriodOf, clientsAddress, listFailure, listFilterOf, matching, ofAnyClient } from "./clients-model.js";
import { about, activeIn, byClient, isAbsent, listsOf, unclear } from "./home-model.js";
import { isCompany } from "./known-topics.js";
import { refsOf } from "./client-id.js";
import { changeProblem, onTheWay, TOGETHER } from "./work-actions.js";

const REGISTRY = "/api/admin/client-registry", TASKS = "app:plane-tasks", UNCONNECTED = ["aviso.nombrar", "aviso.conectar"];

/**
 * @param {object} o
 * @param {ReturnType<typeof import("./clients-reads.js").clientReads>} o.reads
 * @param {{ id: string }[]} o.blocks  what the server says this person has in a client's page, in order
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {boolean} [o.manages]  whether this person registers the clients
 * @param {string} [o.timeZone]  the company's: today is its day
 * @param {boolean} [o.figures]  whether the list has the figures of Anuncios. What waits for this person is in `reads.work`
 * @param {object | null} [o.done]  what the page was saying of what had been done, when it was loaded again
 */
export function createClients({ reads, blocks, send, address, manages = false, figures = false, timeZone, drafts, done = null }) {
  const { last, track, ended } = onTheWay();
  const listeners = new Set(), answers = new Map(), runs = new Map();
  const place = () => { const search = address.search(); return { chosen: chosenOf(search), period: clientPeriodOf(search) }; };
  const WORK = Object.keys(reads.work ?? {}), unread = () => Object.fromEntries(WORK.map((id) => [id, { kind: "loading", rows: [] }]));
  let beside = new Map(), rows = new Map(), recent = new Map(), same = new Set(), refs = new Map();
  let state = { contacts: { kind: "loading", of: new Map() }, ...place(), filter: listFilterOf(address.search()), list: { kind: "loading", clients: [] }, figures: { kind: figures ? "loading" : "absent", of: new Map() }, work: unread(), together: false, archived: null, registered: null,
    // Whoever may no longer change it is not offered to take it back.
    busy: new Set(), form: null, done: done && !manages ? { ...done, undo: null } : done, focus: null };
  const set = (change) => {
    state = { ...state, ...change };
    if (change.work || change.list) {
      const sources = Object.values(state.work), all = sources.flatMap((source) => source.rows), lists = listsOf(all, { timeZone }), { clients } = state.list;
      rows = new Map(all.map((row) => [row.key, row]));
      recent = new Map();
      for (const piece of sources.flatMap((source) => source.rows.recent ?? [])) {
        const id = piece.client?.id;
        if (id) recent.set(id, [...recent.get(id) ?? [], piece]);
      }
      beside = byClient(lists, clients);
      same = unclear(lists, clients);
      if (change.list) refs = refsOf(clients);
    }
    for (const tell of listeners) tell();
  };
  const query = (changes) => {
    const params = new URLSearchParams(address.search());
    // A link to another client, or a copy of the client's address, leaves the match behind.
    if ("cliente" in changes) for (const name of ["texto", "version", "desde", "hasta", "corregir", "propuestas"]) params.delete(name);
    for (const [name, value] of Object.entries(changes)) value ? params.set(name, value) : params.delete(name);
    const text = params.toString();
    return text ? "?" + text : "";
  };
  const client = () => clientOf(state.list.clients, state.chosen);
  const keyOf = (one, id) => `${one.id} ${id} ${reads.block(id)?.periodic ? state.period.key : ""}`;

  // ── The list ──
  const has = (id) => state.list.clients.some((one) => one.id === id);
  // `owed`: this person has changed something since the last list that came.
  let reason = null, owed = false;
  /** What the registry had said is of before, also what it has not answered yet. */
  const unsaid = () => { last("registered"); return { registered: null }; };
  // A single directory read in parallel with the list. Never carry a contact across a refusal or a changed list.
  let directory, officeRead, calendar;
  async function readCalendar() {
    const still = last("calendar");
    if (!reads.coming || state.chosen.kind !== "list") return;
    const coming = await reads.coming().then((of) => ({ kind: "ready", of }), () => ({ kind: "down" }));
    if (still()) set({ coming });
  }
  async function readDirectory() {
    const still = last("contacts");
    if (state.chosen.kind !== "list" || !reads.contacts) return;
    const contacts = await reads.contacts().then(({ of, writes }) => ({ kind: "ready", of, writes }), () => ({ kind: "down", of: new Map() }));
    if (still()) set({ contacts });
  }
  function office() {
    const one = state.list.clients.find(({ name }) => isCompany(name));
    if (one && state.chosen.kind === "list") return readBlock(one, "context");
  }
  const inList = () => { if (!hidden()) { directory = readDirectory(); calendar = readCalendar(); officeRead = office(); } };
  let newest;
  const readList = (...how) => (newest = askList(...how));
  /**
   * With `sure`, what cannot be read again is not left on screen either: somebody has just been told no. With `wrote`, this
   * person has just changed something, and until a list comes the one on screen is of before: whichever read fails says so,
   * also one that overtook the first. What somebody is writing is theirs, and no failure takes it from them. One that was
   * overtaken ends with the one that overtook it: whoever has just created a client needs the list to open it.
   */
  async function askList(sure = false, wrote = false) {
    const still = last("list");
    directory = readDirectory();
    calendar = readCalendar();
    if (sure) {
      // A new scope may still include the client but no longer its application or its texts.
      answers.clear();
      runs.clear();
    }
    if (wrote) { owed = true; set(unsaid()); }
    try {
      const found = await reads.clients();
      if (!still()) return newest.then(() => true);
      owed = false;
      for (const key of answers.keys()) if (!found.clients.some((one) => key.startsWith(one.id + " "))) { answers.delete(key); runs.delete(key); }
      set({ list: { kind: "ready", ...found } });
      officeRead = office();
      // Only a list that has answered says that a client is no longer theirs, or its name of now.
      const { form } = state, about = form?.of && found.clients.find(({ id }) => id === form.of.id);
      if (form?.of) set({ form: about ? { ...form, of: { id: about.id, name: about.name } } : null });
      settle();
      reason = why();
      return true;
    } catch (error) {
      if (!sure && !still()) return newest.then(() => true);
      const kind = listFailure(error), gone = sure || kind === "denied";
      // A list with somebody in it stays. An empty one says that there is nobody, and that is no longer known.
      if (gone || !state.list.clients.length) {
        answers.clear(); runs.clear(); last("contacts"); last("calendar");
        set({ list: { kind, clients: [] }, coming: null, contacts: { kind: "down", of: new Map() }, ...unsaid(), figures: { kind: "absent", of: new Map() }, work: unread(), archived: null, ...(gone ? { form: written(kind), done: null } : {}) });
      } else if (owed) set({ list: { ...state.list, old: true } });
      return false;
    }
  }
  /** The form as it stays when the list goes. Of a client, only with something written in it: the rest of it is a name this page had read. */
  const written = (kind) => (state.form?.of && (kind === "denied" || state.form.name === state.form.given) ? null : state.form);
  /**
   * An empty list does not say why: whoever registers the clients may see none of them, and only the registry knows whether
   * there is any. It is asked apart, and what it answers, or does not, changes nothing else: neither the list, nor what has
   * just been done, nor what is being written.
   */
  async function why() {
    const still = last("registered");
    if (!manages || state.list.clients.some((one) => !isCompany(one.name))) return void (state.registered !== null && set({ registered: null }));
    const registered = await reads.registry().then((list) => activeIn(list.filter((one) => !isCompany(one.name)))).catch(() => "down");
    if (still()) set({ registered });
  }
  /** Registering a client lets nobody see it: that is another permission. Until a list has it, `waits`, the last one read says whether they do. */
  function settle() {
    const { waits, problem, ...done } = state.done ?? {};
    if (waits) set({ done: has(done.of) ? done : { ...done, waits, problem: { kind: "unseen" } } });
  }
  // What waits for this person, each source alone, as in Inicio: the page of a client begins with it, and in the list it goes
  // beside the names, with the figures. With a client open the list has only the names (work.css), and the figures are not
  // asked for. Two at a time, so that the next page somebody opens does not wait for all of them. Only the last answer that
  // was asked for counts.
  const BESIDE = [...(figures ? ["figures"] : []), ...WORK], due = new Set(), lanes = new Map(), hidden = () => state.chosen.kind !== "list", next_ = () => [...due].find((id) => id !== "figures" || !hidden());
  async function readOne(id) {
    const still = last("beside " + id);
    if (id === "figures") return reads.figures(state.list.clients.filter((one) => !one.directoryOnly && !isCompany(one.name))).then(({ of, totals }) => still() && set({ figures: { kind: of.size ? "ready" : "absent", of, totals } }), (error) => still() && set({ figures: { kind: error?.status === 403 ? "denied" : "down", of: new Map() } }));
    const answer = await reads.work[id]().then((rows) => { const { missing, partial, lacking, more, next } = about(rows); return { kind: "ready", rows, short: [...missing, ...partial], lacking, more: more.length > 0 || Boolean(next) }; }, (error) => (isAbsent(error) ? { kind: "absent", rows: [] } : { kind: "down", rows: strict ? [] : state.work[id].rows }));
    if (still()) set({ work: { ...state.work, [id]: answer } });
  }
  async function readBeside(ids = BESIDE) {
    for (const id of ids) due.add(id);
    // After a long while away, the figures, that have to wait for the list to be back, do not keep what they said: they may be of nobody here any more.
    if (strict && hidden() && due.has("figures")) set({ figures: { kind: "loading", of: new Map() } });
    if (!next_()) return;
    // All at once the first time: the lines do not come in one by one under the finger.
    const show = () => state.together || set({ together: true }), limit = setTimeout(show, TOGETHER), lane = () => {
      if (lanes.size > 1 || !next_()) return;
      const own = {};
      lanes.set(own, (async () => { try { for (let id = next_(); id; id = next_()) { due.delete(id); await readOne(id); } } finally { lanes.delete(own); } })());
    };
    lane();
    lane();
    await Promise.all(lanes.values());
    clearTimeout(limit);
    show();
  }
  async function start() {
    if (state.list.kind === "down") set({ list: { kind: "loading", clients: [] } });
    if (state.registered === "down") set({ registered: null });
    if (await readList()) {
      // The list is ready independently. A slow block can still need the same names as the list.
      const blocks = readBlocks();
      await Promise.all([readBeside(), reason, directory, calendar, officeRead]);
      return { blocks };
    }
  }
  // One round at a time; whoever comes back during one gets another, because that one may have asked too early.
  let looking = null, more = false, strict = false;
  /** Reads again what this person may see, when they come back to the tab: a client that was taken from them leaves, and with `sure`, what cannot be read again. */
  function fresh(sure = false) {
    // The first read may still be on its way: with `sure` it was asked for before they left, and it counts for nothing.
    if (state.list.kind === "loading" && !sure) return Promise.resolve();
    more = true;
    strict ||= sure;
    return looking ??= (async () => {
      while (more) {
        more = false;
        // What was asked for before they left, or done, is answered first: it would put back what this is about to take away.
        if (strict) await ended();
        await Promise.all([look(), recheck(strict)]);
      }
    })().finally(() => { looking = null; strict = false; });
  }
  async function look() {
    if (state.list.kind !== "ready") {
      if (strict) set({ done: null });
      return start();
    }
    if (!await readList(strict)) return;
    // The name in what was just done is of a minute ago.
    if (strict && state.done) set({ done: null });
    // `of`: the client it is about. Once it is not theirs, neither its name nor taking it back stays. What was archived is in
    // no list: it is not named, and the server says whether it may be taken back.
    const { done } = state;
    if (done?.of && !done.waits && !has(done.of)) set({ done: done.action === "archive" ? { ...done, title: "" } : null });
    await Promise.all([readBlocks(), readBeside(), reason, directory, calendar, officeRead, state.archived && readArchived()]);
  }

  /**
   * With a form open, whether they may still save it, and still read the names that a notice in it has from the registry. It
   * is asked apart from the list, and what they have written is not touched.
   */
  async function recheck(sure) {
    const own = state.form;
    if (!own || own.saving) return;
    const current = await reads.registry().then((rows) => ({ rows, status: 200 }), (error) => ({ status: error?.status ?? 0 }));
    const { status } = current;
    const { saving, problem } = state.form ?? {};
    // That nobody knows whether it was saved is still so.
    if (!stays(own) || saving) return;
    if (own.kind === "create" && reads.archived) { last("similar"); say({ similar: current.rows ?? null }); }
    if (problem?.kind === "unknown") return;
    if (status === 403) say({ problem: { kind: "denied" } });
    else if (status !== 200 && sure && problem?.name) say({ problem: own.of ? { kind: "unread" } : null });
  }

  // ── The open client ──
  /** Reads a block again. Except for current permissions, what it said stays on screen meanwhile, and an answer that another one overtook is dropped. */
  async function readBlock(one, id) {
    const block = reads.block(id);
    if (!block || (one.directoryOnly && !ofAnyClient(id))) return;
    const key = keyOf(one, id), run = Symbol();
    runs.set(key, run);
    if (block.current || !answers.has(key) || answers.get(key).kind === "down") { answers.set(key, { kind: "loading" }); set({}); }
    const answer = await block.read(one, state.period).catch((error) => ({ kind: blockFailure(error, block), refused: [403, 404].includes(error?.status) }));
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
    set({ ...place(), form: null, ...(id ? {} : { focus: { key: before, at: Date.now() } }) });
    readBlocks();
    inList();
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
    address.replace(clientsAddress(address.search(), { buscar: text }));
    set({ filter: text });
  }

  // ── Writing: the registry checks again who asks ──
  let forms = 0;
  /** Whether the form that asked is still the open one: an answer that comes late touches no other. */
  const stays = ({ id }) => state.form?.id === id;
  const versionOf = async (id) => (await reads.registry()).find((one) => one.id === id) ?? null;
  // What was sent about each client and got no answer. It may have been saved, and then the registry says to the next change
  // that somebody was first: it was this person, and nobody else is to be named.
  const doubts = new Map();
  /** Whether what the registry has now there, its name or its state, is what this person sent. */
  const theirs = (id, now, what) => (doubts.get(id) ?? []).some(({ version, change }) => version < now.version && change[what] === now[what]);
  /** Changes a client over the version that this person was seeing: `body`, as it is once saved, or the `problem`, with what there is `now`. */
  async function patch(id, version, change) {
    const answer = await send(`${REGISTRY}/${encodeURIComponent(id)}`, { version, ...change }, "PATCH").catch(() => null);
    const kept = (body) => { doubts.delete(id); return { body }; }, sent = doubts.get(id) ?? [];
    if (answer && answer.status >= 200 && answer.status < 300) return kept(answer.body);
    const problem = answer?.status === 400 ? { kind: "invalid" } : changeProblem(answer);
    if (problem.kind === "unknown") doubts.set(id, [...sent, { version, change }]);
    if (problem.kind !== "changed") return { problem };
    const now = await versionOf(id).catch(() => null), [what, value] = Object.entries(change)[0];
    if (!now) return { problem: !sent.length ? problem : { kind: sent.some((one) => one.change[what] === value) ? "unknown" : "unread" } };
    if (now[what] === value && theirs(id, now, what)) return kept(now);
    // This one was refused, so it is not saved twice: it goes over what they had changed themselves.
    if (now.version > version && now.state === "active" && theirs(id, now, "name")) return patch(id, now.version, change);
    return { problem, now };
  }
  /** Opens a form. What is sent carries the version the person was seeing, so whoever changed it first is not undone.
   * `of`: the client it is about, with the last name it is known by, because the list may go. `given`: what the page wrote in it. */
  const draftKey = "clients:create";
  function starting() {
    try { return JSON.parse(drafts?.get(draftKey)) ?? {}; } catch { return {}; }
  }
  async function ask(kind, target, preset = "") {
    const one = kind === "create" ? null : target ?? client(), initial = kind === "create" ? starting() : {};
    const given = kind === "rename" ? one.name : initial.name || preset;
    set({ form: { id: ++forms, kind, of: one && { id: one.id, name: one.name }, name: given, given, line: initial.line ?? "", problem: null, saving: false, version: null }, done: null });
    if (one) await seeNow();
    else if (manages && reads.archived) {
      const own = state.form, still = last("similar");
      const similar = await Promise.all([reads.registry(), reads.archived().catch(() => null)]).then(([all, archived]) =>
        archived ? [...all.filter((one) => one.state === "active"), ...archived] : all, () => null);
      if (still() && stays(own) && !state.form.saving) say({ similar });
    }
  }
  async function seeNow() {
    const own = state.form, one = own.of;
    say({ problem: null });
    const now = await versionOf(one.id).catch(() => null);
    if (!stays(own)) return;
    if (now) named(one.id, now.name);
    if (now?.state === "archived" && theirs(one.id, now, "state")) return saved({ ...own, kind: "archive" }, one, now);
    // What this page was showing is no longer so: it says it before anything is written over it.
    const other = now && now.name !== one.name, why = !now ? "unread" : now.state === "archived" ? "archived" : other && !theirs(one.id, now, "name") ? "renamed" : null;
    say({ version: now?.version ?? null, ...(why ? { problem: { kind: why, name: now?.name } } : {}), ...(other && why !== "archived" && state.form.name === own.given ? { name: now.name, given: now.name } : {}) });
  }
  const named = (id, name) => set({ list: { ...state.list, clients: state.list.clients.map((other) => (other.id === id ? { ...other, name } : other)) }, ...(state.form?.of?.id === id ? { form: { ...state.form, of: { id, name } } } : {}) });
  const fold = (name) => name.trim().toLocaleLowerCase("es");
  /** Another with this name, before there are two: also what a lost answer may have created. */
  const twinOf = async (name) => { const same = (await reads.registry()).filter((one) => fold(one.name) === fold(name)); return same.find((one) => one.state !== "archived") ?? same[0] ?? null; };
  const say = (change) => set({ form: { ...state.form, ...change } });
  async function register(name, line) {
    const answer = await send(REGISTRY, { name, ...(line ? { line } : {}) }).catch(() => null);
    if (answer && answer.status >= 200 && answer.status < 300) return { body: answer.body };
    if (answer?.body?.error?.code === "client_line") return { problem: { kind: answer.status === 400 ? "invalidLine" : "deniedLine" } };
    return { problem: answer?.status === 400 ? { kind: "invalid" } : changeProblem(answer) };
  }
  async function save() {
    const own = state.form, { kind, version, of: one } = own, name = state.form.name.trim(), before = state.form.problem;
    if (state.form.saving) return;
    if (kind !== "archive" && !name) return say({ problem: { kind: "missing" } });
    if (kind === "rename" && name === one.name && !doubts.has(one.id)) return say({ problem: { kind: "same" } });
    say({ saving: true, problem: null });
    // Whoever has read that there is one and presses again wants another one.
    let unread = null;
    const twin = kind === "create" && before?.kind !== "repeated" ? await twinOf(name).catch(({ status }) => { unread = { kind: status === 403 ? "denied" : "down" }; }) : null;
    // Cancelled meanwhile: nothing has been sent yet, and nothing is.
    if (!stays(own)) return;
    // Without knowing which ones there are, nothing is sent: it could be the second one. Whoever may not read them may register none.
    if (unread) { say({ saving: false, problem: before?.kind === "unknown" ? before : unread }); return refused(unread); }
    if (twin && before?.kind === "unknown" && twin.state === "active") return saved(own, null, twin);
    if (twin) return say({ saving: false, problem: { kind: "repeated", name: twin.name, id: twin.id, archived: twin.state === "archived", version: twin.version } });
    const { body, problem, now } = await (kind === "create" ? register(name, own.line.trim()) : patch(one.id, version ?? 0, kind === "rename" ? { name } : { state: "archived" }));
    if (!problem) return saved(own, one, body);
    // Somebody was first: the name it has now, and its version for the next try.
    const why = problem.kind === "changed" ? { kind: now?.state === "archived" ? "archived" : "changed", name: now?.name ?? null, version: now?.version ?? null } : problem;
    if (stays(own)) say({ saving: false, problem: why, version: why.version ?? version });
    // It was cancelled when it had already gone: only that nobody knows is worth saying.
    else if (why.kind === "unknown") set({ done: { of: one?.id, action: "unsure", title: name || one.name, undo: null, problem: why } });
    await refused(why);
    if (why.kind === "changed" && why.name) named(one.id, why.name);
  }
  async function saved(own, one, body) {
    const { kind } = own, open_ = stays(own);
    if (kind === "create" && open_) drafts?.set(draftKey, null);
    const undo = kind === "create" ? null : { id: one.id, version: body.version, ...(kind === "rename" ? { name: one.name } : { state: "active" }) };
    set({ ...(open_ ? { form: null } : {}), done: { of: one?.id ?? body.id, action: kind, title: body.name ?? one.name, undo, ...(kind === "create" ? { waits: true } : {}) } });
    // The registry has just said its name: the list may take a while, or not come.
    if (kind === "rename" && body.name) named(one.id, body.name);
    if (kind === "archive" && state.chosen.id === one.id) { address.replace(query({ cliente: null })); set({ ...place(), focus: { key: null, at: Date.now() } }); }
    await readList(false, true);
    if (kind === "archive" && state.archived) readArchived();
    // The page of one it cannot show would say that it does not exist.
    if (kind === "create" && open_ && !state.form && has(body.id)) open(body.id);
  }

  // ── What was archived, and its way back ──
  async function readArchived() {
    if (!state.archived) set({ archived: { kind: "loading", rows: [] } });
    const still = last("archived"), archived = await (reads.archived ?? reads.registry)().then((all) => ({ kind: "ready", rows: all.filter((one) => one.state === "archived") }), () => ({ kind: "down", rows: [] }));
    if (state.archived && still()) set({ archived });
  }
  // Archive only the client with the name and version the person chose. A later change still goes through the conflict dialog.
  async function archive(one, version) {
    if (state.busy.has(one.id)) return;
    set({ busy: new Set([...state.busy, one.id]), done: null });
    const target = await version, busy = new Set(state.busy);
    busy.delete(one.id);
    if (!target || target.name !== one.name || target.state !== "active") {
      set({ busy });
      if (!state.form && has(one.id)) await ask("archive", one);
      return;
    }
    const { problem, body } = await patch(one.id, target.version, { state: "archived" });
    set({ busy });
    if (!problem) return saved({ kind: "archive" }, one, body);
    if (!state.form && has(one.id)) {
      await ask("archive", one);
      if (state.form?.of?.id === one.id && !state.form.problem) say({ problem });
    }
    await refused(problem);
  }
  async function recover({ id, name, version }) {
    if (state.busy.has(id)) return;
    const from = state.form?.id;
    set({ busy: new Set([...state.busy, id]), done: null });
    const { problem } = await patch(id, version, { state: "active" }), busy = new Set(state.busy), ok = !problem;
    busy.delete(id);
    set({ busy, form: ok && state.form?.id === from ? null : state.form, done: { of: id, action: ok ? "recover" : problem.kind === "unknown" ? "unsure" : "notRecovered", title: name, undo: null, ...(ok ? { waits: true } : { problem }) } });
    await Promise.all([readList(false, ok), state.archived && readArchived()]);
    if (ok && !state.form && has(id)) open(id);
  }
  async function undo() {
    if (!state.done?.undo) return;
    const { id, version, ...change } = state.done.undo;
    set({ done: { ...state.done, undo: null } });
    const { body, problem } = await patch(id, version, change);
    if (problem) return set({ done: { ...state.done, undo: { id, version, ...change }, problem } });
    set({ done: null });
    if (change.name && body?.name) named(id, body.name);
    await readList(false, true);
    if (change.state) { if (!state.form && has(id)) open(id); if (state.archived) readArchived(); }
  }

  /** A no because of who asks: they may no longer see this client, and then nothing of it stays here. */
  const refused = async ({ kind }) => {
    if (!["denied", "gone"].includes(kind)) return;
    if (state.form?.kind === "create" && reads.archived) {
      last("similar");
      say({ similar: null });
    }
    await readList(true);
  };

  // A source that has not answered, or that says that a part of it is missing.
  const unsure = (id) => state.work[id].kind === "down" || Boolean(state.work[id].short?.length);
  // The row in which Tareas says that this person has not connected Plane (oiksys-plane-tasks-v1.md). Nothing failed.
  const unconnected = () => (state.work[TASKS] && !unsure(TASKS) && state.work[TASKS].rows.find(({ id }) => UNCONNECTED.includes(id))) || null;
  return {
    start: track(start), fresh, open, choosePeriod, filter, ask, again: seeNow, save: track(save), client, recover: track(recover),
    archived: track(async (on) => (on ? readArchived() : set({ archived: null }))),
    type(name, line = state.form.line) {
      if (state.form.saving) return;
      if (state.form.kind === "create") drafts?.set(draftKey, name || line ? JSON.stringify({ name, line }) : null);
      say({ name, line, problem: null });
    },
    closeForm: () => set({ form: null }), dismiss: () => set({ done: null }), /** `past`: how it is said, when it is an application that says it. Of a client that is not theirs any more, only that is, and with no name. */
    tell(action, title, of = client()?.id, past = null) { const gone = Boolean(of) && !has(of); set({ done: gone && !past ? null : { of, action, title: gone ? "" : title, ...(past ? { past } : {}) } }); },
    undo: track(undo),
    archive: track(archive), versionOf,
    state: () => state, shown: () => matching(state.list.clients, state.filter),
    answer: (id) => { const one = client(); return one ? answers.get(keyOf(one, id)) ?? null : null; },
    /** What a block says of a client, open or not, and what the server has just said of it: what was asked for before that counts for nothing. */
    said: (one, id) => answers.get(keyOf({ id: one }, id)) ?? null,
    say(one, id, answer) { const key = keyOf({ id: one }, id); runs.set(key, Symbol()); answers.set(key, answer); set({}); },
    retry: (id) => readBlock(client(), id), readFigures: () => readBeside(["figures"]),
    /** What Inicio has for this person about a client, in its order. */
    workOf: (id) => (state.together ? beside.get(id) ?? [] : []),
    /** The same, each one with its whole row: what the page of the client draws of it. */
    rowsOf: (id) => (state.together ? beside.get(id) ?? [] : []).filter(({ key }) => rows.has(key)).map((one) => ({ ...one, row: rows.get(one.key) })),
    recent: () => (state.together ? recent : new Map()),
    readDirectory, readCalendar, office,
    preview: (one, id) => has(one.id) && readBlock(one, id),
    /** Whether something waits that is of this client or of another one with the same name: the source says only the name. */
    workUnclear: ({ name }) => state.together && same.has(name),
    /** The end of the reference of a client, when another one has the same name. */
    refOf: (id) => refs.get(id) ?? "",
    /** Whether something of that could not be read: what is missing is not said to be nothing. */
    workDown: () => WORK.some(unsure),
    /** Which parts, by the name each one has in `missingNames` (es-work.js). */
    workLacks: () => [...new Set(WORK.filter(unsure).flatMap((id) => (state.work[id].kind === "down" ? [id] : state.work[id].short)))],
    /** Which parts will not come of this client, however many times they are asked for. In the list nothing is said of it. */
    workUnseen: (id) => WORK.filter((one) => !unsure(one) && !(one === TASKS && unconnected()) && state.work[one].lacking?.includes(id)),
    /** Why there are no tasks of this client, when it is only that their account is not connected: it is said as what it is. */
    workUnconnected: (id) => (state.work[TASKS]?.lacking?.includes(id) ? unconnected() : null),
    /** Something of what waits has been done in the page of the client: those sources are read again. */
    ended: (...ids) => readBeside(ids.filter((id) => WORK.includes(id))),
    /** Reads again what could not be read. What was read of it stays meanwhile. */
    readWork: () => { const again = WORK.filter(unsure); if (!again.length) return; set({ work: { ...state.work, ...Object.fromEntries(again.map((id) => [id, { ...state.work[id], kind: "loading", short: [] }])) } }); return readBeside(again); },
    /** Whether a source has not answered yet, and whether this person has any. */
    workReading: () => WORK.length > 0 && (!state.together || WORK.some((id) => state.work[id].kind === "loading")), 
    // The questions of the others are of no application: with nothing else, there is a part for them only when there is one.
    hasWork: () => WORK.some((id) => !["requests", "context", "unconfirmed"].includes(id) && state.work[id].kind !== "absent") || Boolean(client() && beside.get(client().id)?.length),
    /** Whether a source has more than what it has given: the rest is where Inicio says. */
    workMore: () => WORK.some((id) => state.work[id].more),
    href: (id) => address.href?.(query({ cliente: id })) ?? (query({ cliente: id }) || "?"),
    // For another person: the client and its period, and not what this one was filtering.
    link: (id) => query({ cliente: id, buscar: null }),
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => { set({ ...place(), filter: listFilterOf(address.search()), form: null }); readBlocks(); inList(); readBeside([]); },
  };
}
