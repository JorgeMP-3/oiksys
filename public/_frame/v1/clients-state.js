// OikSys frame v1 · what Clientes remembers: the list, the open client, what each application answered about it, and what
// went wrong. No DOM and no React: whoever draws it subscribes (tests/clients-state.test.mjs). The open client, the
// filter and the period live in the address, so Back, a refresh and a copied link lead to the same place.
import { blockFailure, chosenOf, clientOf, clientPeriodOf, clientsAddress, listFailure, listFilterOf, matching } from "./clients-model.js";
import { perform, problemOf } from "./work-actions.js";

const REGISTRY = "/api/admin/client-registry";

/**
 * @param {object} o
 * @param {ReturnType<typeof import("./clients-reads.js").clientReads>} o.reads
 * @param {{ id: string }[]} o.blocks  what the server says this person has in a client's page, in order
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {{ figures?: boolean, todos?: boolean }} [o.beside]  what the list says of each client beside its name
 */
export function createClients({ reads, blocks, send, address, beside = {} }) {
  const listeners = new Set(), answers = new Map(), runs = new Map();
  const place = () => { const search = address.search(); return { chosen: chosenOf(search), period: clientPeriodOf(search) }; };
  let state = { ...place(), filter: listFilterOf(address.search()), list: { kind: "loading", clients: [] }, figures: { kind: beside.figures ? "loading" : "absent", of: new Map() }, todos: { kind: beside.todos ? "loading" : "absent", rows: [] },
    busy: new Set(), problems: new Map(), form: null, done: null, focus: null };
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };
  const query = (changes) => { const params = new URLSearchParams(address.search()); for (const [name, value] of Object.entries(changes)) value ? params.set(name, value) : params.delete(name); const text = params.toString(); return text ? "?" + text : ""; };
  const client = () => clientOf(state.list.clients, state.chosen);
  const keyOf = (one, id) => `${one.id} ${id} ${reads.block(id)?.periodic ? state.period.key : ""}`;

  // ── The list ──
  async function readList() {
    try { set({ list: { kind: "ready", ...await reads.clients() } }); return true; } catch (error) { if (state.list.kind !== "ready") set({ list: { kind: listFailure(error), clients: [] } }); return false; }
  }
  async function readBeside() {
    await Promise.all([
      beside.figures && reads.figures(state.list.clients.filter((one) => !one.directoryOnly)).then((of) => set({ figures: { kind: of.size ? "ready" : "absent", of } }), (error) => set({ figures: { kind: error?.status === 403 ? "absent" : "down", of: new Map() } })),
      beside.todos && reads.todos().then((rows) => set({ todos: { kind: "ready", rows } }), () => set({ todos: { kind: "absent", rows: [] } })),
    ]);
  }
  async function start() {
    if (state.list.kind === "down") set({ list: { kind: "loading", clients: [] } });
    if (await readList()) { readBlocks(); await readBeside(); }
  }

  // ── The open client ──
  /** Reads a block again. What it said stays on screen meanwhile, and an answer that another one overtook is dropped. */
  async function readBlock(one, id) {
    const block = reads.block(id);
    if (!block || (block.plane && !one.plane) || (one.directoryOnly && id !== "todos" && id !== "reception" && !id.startsWith("app:"))) return;
    const key = keyOf(one, id), run = (runs.get(key) ?? 0) + 1;
    runs.set(key, run);
    if (!answers.has(key) || answers.get(key).kind === "down") { answers.set(key, { kind: "loading" }); set({}); }
    const answer = await block.read(one, state.period).catch((error) => ({ kind: blockFailure(error, block) }));
    if (runs.get(key) !== run) return;
    answers.set(key, answer);
    set({});
  }
  const readBlocks = (only = () => true) => { const one = client(); if (one) for (const { id } of blocks) if (only(reads.block(id))) readBlock(one, id); };

  function open(id) {
    const before = state.chosen.id;
    if ((id ?? undefined) === before) return;
    address.push(query({ cliente: id }));
    set({ ...place(), form: null, problems: new Map(), ...(id ? {} : { focus: { key: before, at: Date.now() } }) });
    readBlocks();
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
  const versionOf = async (id) => (await reads.registry()).find((one) => one.id === id) ?? null;
  /** Opens a form. What is sent carries the version the person was seeing, so whoever changed it first is not undone. */
  async function ask(kind) {
    const one = client();
    set({ form: { kind, name: kind === "rename" ? one.name : "", problem: null, saving: false, version: null }, done: null });
    if (kind === "create") return;
    const now = await versionOf(one.id).catch(() => null);
    if (state.form?.kind === kind) set({ form: { ...state.form, version: now?.version ?? null } });
  }
  const say = (change) => set({ form: { ...state.form, ...change } });
  const problem = async (answer) => {
    if (!answer) return { kind: "unknown" };
    if (answer.status !== 409) return answer.status === 400 ? { kind: "invalid" } : problemOf(answer.status, answer.body);
    // Somebody was first: the name it has now, and its version for the next try.
    const now = await versionOf(client()?.id).catch(() => null);
    return { kind: now?.state === "archived" ? "archived" : "changed", name: now?.name ?? null, version: now?.version ?? null };
  };
  async function save() {
    const { kind, version } = state.form, one = client(), name = state.form.name.trim();
    if (state.form.saving) return;
    if (kind !== "archive" && !name) return say({ problem: { kind: "missing" } });
    if (kind === "rename" && name === one.name) return say({ problem: { kind: "same" } });
    say({ saving: true, problem: null });
    const answer = await (kind === "create" ? send(REGISTRY, { name }) : send(`${REGISTRY}/${encodeURIComponent(one.id)}`, { version: version ?? 0, ...(kind === "rename" ? { name } : { state: "archived" }) }, "PATCH")).catch(() => null);
    if (answer && answer.status >= 200 && answer.status < 300) return saved(kind, one, answer.body);
    const why = await problem(answer);
    if (state.form) say({ saving: false, problem: why, version: why.version ?? version });
    if (why.kind === "changed" && why.name) set({ list: { ...state.list, clients: state.list.clients.map((other) => (other.id === one.id ? { ...other, name: why.name } : other)) } });
  }
  async function saved(kind, one, body) {
    const undo = kind === "create" ? null : { id: one.id, version: body.version, ...(kind === "rename" ? { name: one.name } : { state: "active" }) };
    set({ form: null, done: { action: kind, title: body.name ?? one.name, undo } });
    if (kind === "archive") { address.replace(query({ cliente: null })); set({ ...place(), focus: { key: null, at: Date.now() } }); }
    await readList();
    if (kind === "create") open(body.id);
  }
  async function undo() {
    const { id, ...change } = state.done.undo;
    const answer = await send(`${REGISTRY}/${encodeURIComponent(id)}`, change, "PATCH").catch(() => null);
    if (answer?.status !== 200) return set({ done: { ...state.done, problem: answer ? problemOf(answer.status, answer.body) : { kind: "unknown" } } });
    set({ done: null });
    await readList();
    if (change.state) open(id);
  }

  // ── The to-dos of the open client, where they are of OikSys ──
  const again = (one) => Promise.all([readBlock(one, "todos"), beside.todos && reads.todos().then((rows) => set({ todos: { kind: "ready", rows } }), () => {})]);
  async function finish(row) {
    const one = client();
    if (state.busy.has(row.key)) return;
    set({ busy: new Set([...state.busy, row.key]), problems: new Map([...state.problems].filter(([key]) => key !== row.key)), done: null });
    const result = await perform(send, "done", row), busy = new Set(state.busy);
    busy.delete(row.key);
    if (!result.ok) return set({ busy, problems: new Map([...state.problems, [row.key, result.problem]]) });
    set({ busy, done: { action: "done", title: row.title, needs: "todos", todo: { ...row, revision: result.body?.revision ?? row.revision }, client: one } });
    await again(one);
  }
  async function unfinish() {
    const { todo, client: one } = state.done, result = await perform(send, "done", todo, { undo: true });
    if (!result.ok) return set({ done: { ...state.done, problem: result.problem } });
    set({ done: null });
    await again(one);
  }
  /** @returns {Promise<{ kind: string } | null>} the problem, or null when it was saved */
  async function add(title, me) {
    const one = client(), answer = await send("/api/work/v1/todos", { title, client_id: one.id, due: null, assignee_id: me ?? null }).catch(() => null);
    if (answer?.status !== 201) return answer ? problemOf(answer.status, answer.body) : { kind: "unknown" };
    set({ done: { action: "todo", title, needs: "todos" } });
    await again(one);
    return null;
  }

  return {
    start, open, choosePeriod, filter, ask, save, finish, add, client,
    type: (name) => say({ name, problem: null }), closeForm: () => set({ form: null }), dismiss: () => set({ done: null }), tell: (action, title) => set({ done: { action, title } }),
    undo: () => (state.done?.todo ? unfinish() : undo()),
    state: () => state, shown: () => matching(state.list.clients, state.filter),
    answer: (id) => { const one = client(); return one ? answers.get(keyOf(one, id)) ?? null : null; },
    retry: (id) => readBlock(client(), id),
    todosOf: (id) => state.todos.rows.filter((row) => row.client?.id === id),
    href: (id) => query({ cliente: id }) || "?",
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => { set({ ...place(), filter: listFilterOf(address.search()), form: null }); readBlocks(); },
  };
}
