// OikSys frame v1 · what Ayuda remembers of the problems: the list, the open one, the form and, for who administers
// them, who may tell and read them. No DOM (tests/help-state.test.mjs): whoever draws it subscribes. The reads and the
// writes are those of the module `issues` (/api/issues/*), and the module checks each one again.
import { canRead, project, said, splitBody } from "./issues-model.js";
import { problemOf } from "./work-actions.js";
import { addressOf, keyOf, placeOf, problemAt } from "./help-model.js";
import T from "./es-help.js";

const API = "/api/issues/";
/** The sentence that the module itself gives, if it gives one: a code («unavailable») is of the proxy, and is not said. */
const sentence = (answer) => (answer ? said(answer.status, answer.body, { down: null, failed: null }) : null);

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts
 * @param {string[]} o.offered  the views this company has
 */
export function createHelp({ read, send, address, drafts, offered, projects = {}, uuid = () => crypto.randomUUID() }) {
  const listeners = new Set();
  let state = { ...placeOf(address.search(), offered), list: { kind: "loading", items: [], next: null, pages: 1 }, me: null, admin: null, adminDown: false, team: null, item: null, form: null, done: null, busy: null, problem: null, focus: null }, run = 0;
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };
  const kindOf = (error) => (error?.status === 403 ? "denied" : "down");
  const nameOf = (repo) => project(repo, projects);

  // ── Where the page is ──
  function go(change, { replace = false } = {}) {
    const before = state.open, query = addressOf(address.search(), change);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    const place = placeOf(query, offered);
    set({ ...place, problem: null, ...(before && !place.open ? { focus: { key: before, at: Date.now() } } : {}) });
    openItem();
  }
  const moved = () => { set({ ...placeOf(address.search(), offered), form: null, problem: null }); openItem(); };

  // ── The problems ──
  // One reading of the list at a time: «Ver más» and the page that reads again by itself would undo each other.
  let line = Promise.resolve();
  const inTurn = (work) => (line = line.then(work, work));
  const joined = (items, more) => [...items, ...more.filter((item) => !items.some((one) => keyOf(one) === keyOf(item)))];
  /** As many pages as there are in view, so that reading again takes none away. `null`: one of them did not come. */
  async function pagesInView() {
    let items = [], next = 0, left = state.list.pages;
    try {
      do { const page = await read(`${API}issues?offset=${next}`); items = joined(items, page.items); next = page.nextOffset; } while (next != null && --left > 0);
    } catch (error) { if (error?.status === 403) throw error; return null; }
    return { items, next };
  }
  const load = (how) => inTurn(() => readList(how));
  async function readList({ quiet = false } = {}) {
    if (!quiet && state.list.kind === "down") set({ list: { ...state.list, kind: "loading" } });
    try {
      const me = await read(API + "me"), { pages, items } = state.list, page = me.grants.length ? await pagesInView() : { items: [], next: null };
      // One that GitHub does not give does not take the others away: the list that was there stays, and it is said.
      set({ me, list: page ? { kind: "ready", ...page, pages } : { ...state.list, kind: "ready", [items.length ? "part" : "unread"]: true } });
      if (me.admin) await loadAdmin();
      const own = problemAt(state.open);
      if (state.view === "problems" && own && !canRead(me, own)) set({ item: { key: state.open, kind: "gone" } });
      else if (!quiet) openItem();
    } catch (error) { if (!quiet || error?.status === 403) set({ list: { kind: kindOf(error), items: [], next: null, pages: 1 }, me: null, admin: null, adminDown: false }); }
  }
  const more = () => inTurn(async () => {
    const { next, items, pages } = state.list;
    if (next == null) return;
    const page = await read(`${API}issues?offset=${next}`).catch(() => null);
    set({ list: page ? { kind: "ready", items: joined(items, page.items), next: page.nextOffset, pages: pages + 1 } : { ...state.list, part: true } });
  });
  async function loadAdmin() {
    const admin = await read(API + "admin").catch(() => null);
    set({ adminDown: !admin, ...(admin ? { admin } : {}) });
    if (admin && !state.team) await loadTeam();
  }
  /** A team that did not come is not an empty one: it stays `null`, and it is asked for again. */
  const loadTeam = () => read("/api/admin/people").then(({ users }) => set({ team: users.filter((one) => !one.is_guest) }), () => {});
  async function openItem() {
    const own = state.view === "problems" ? problemAt(state.open) : null, key = state.open, mine = ++run;
    if (!own) return state.item && set({ item: null });
    if (state.item?.key !== key) set({ item: { key, kind: "loading" } });
    const item = await read(`${API}issue?repo=${encodeURIComponent(own.repo)}&number=${own.number}`).then((body) => ({ key, kind: "ready", ...body, ...splitBody(body.body) }), (error) => ({ key, kind: error?.status === 403 || error?.status === 404 ? "gone" : "down" }));
    if (mine === run) set({ item });
  }

  // ── Telling one ──
  // The same request id goes with each try until it arrives, so that trying again never makes a second one. What is
  // written while one is on its way, after closing it, is another one: no answer of the first touches it.
  const going = new Set();
  function tell({ title = "", page = null, kind = null } = {}) {
    const kept = JSON.parse(drafts.get(kind ?? "problem") ?? "null");
    set({ form: { title, body: "", repo: state.me?.createRepos[0] ?? null, kind, page: kind ? null : page, withPage: Boolean(page) && !kind, id: uuid(), ...(title ? {} : kept), problem: null, said: null, sending: false }, done: null });
  }
  function write(change) {
    if (state.form.sending) return;
    const form = { ...state.form, ...change, problem: null, said: null };
    if (going.has(form.id)) form.id = uuid();
    drafts.set(form.kind ?? "problem", form.title || form.body ? JSON.stringify({ title: form.title, body: form.body, repo: form.repo, id: form.id }) : null);
    set({ form });
  }
  async function submit(line, named = (title) => title) {
    const { form } = state, own = form.title.trim(), title = own && named(own).slice(0, 200);
    if (form.sending) return;
    if (!title) return set({ form: { ...form, problem: "missing" } });
    const waiting = { ...form, sending: true, problem: null, said: null }, body = [form.body.trim(), form.withPage && line].filter(Boolean).join("\n\n"), key = form.kind ?? "problem";
    set({ form: waiting });
    going.add(form.id);
    const answer = await send(API + "create", { repo: form.repo ?? state.me?.createRepos[0], title, body, requestId: form.id }).catch(() => null);
    going.delete(form.id);
    if (!answer || answer.status < 200 || answer.status > 299) {
      const problem = !answer ? "unknown" : answer.status === 403 ? "denied" : "failed";
      if (state.form === waiting) set({ form: { ...form, problem, said: problem === "failed" ? sentence(answer) : null } });
      // The permission may have changed while it was being written: the button goes with it.
      return problem === "denied" ? load({ quiet: true }) : undefined;
    }
    if (JSON.parse(drafts.get(key) ?? "null")?.id === form.id) drafts.set(key, null);
    const which = answer.body?.number ? `${nameOf(answer.body.repo)} #${answer.body.number} · ${title}` : title;
    set({ ...(state.form?.id === form.id ? { form: null } : {}), done: { action: "tell", title: which, needs: "problemOwn", key: keyOf(answer.body) } });
    await load({ quiet: true });
    if (!state.form && state.view !== "problems") go({ ver: "problemas", abrir: null, buscar: null, tipo: null });
  }

  // ── What who administers does ──
  const wentWrong = (answer) => { const problem = problemOf(answer.status, answer.body); return problem.kind === "down" ? { ...problem, said: sentence(answer) } : problem; };
  async function act(action, path, body, title) {
    if (state.busy) return false;
    set({ busy: action, problem: null, done: null });
    const answer = await send(API + path, body).catch(() => null), ok = answer?.status >= 200 && answer.status < 300;
    set({ busy: null, ...(ok ? { done: { action, title, ...(action === "solve" ? { needs: "problemSolve" } : {}) } } : { problem: { action, of: body, ...(answer ? wentWrong(answer) : { kind: "unknown" }) } }) });
    if (ok || answer?.status === 409) await (action === "solve" ? load({ quiet: true }).then(openItem) : loadAdmin());
    return ok;
  }
  const userOf = (id) => state.admin?.users.find((user) => user.id === id) ?? null;
  const grant = (id, item, allow) => { const user = userOf(id); return act(allow ? "grant" : "revoke", "admin/grant", { id, revision: user.revision, repo: item.repo, number: item.number, allow }, `${nameOf(item.repo)} #${item.number}`); };

  return {
    state: () => state, subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); }, go, moved, load, more, loadAdmin, loadTeam, openItem, tell, write, submit, userOf, grant, nameOf,
    closeForm: () => set({ form: null }), dismiss: () => set({ done: null }), forgive: () => set({ problem: null }),
    /** One that OikSys keeps, told there as well. `requestId` is its own, so it is never there twice. */
    pass: async (one) => { const answer = await send(API + "create", one).catch(() => null), { number, repo } = answer?.body ?? {}; if (answer && answer.status < 300 && number) { load({ quiet: true }); return { ref: `${nameOf(repo)} #${number}` }; } return { problem: sentence(answer) ?? (answer ? T.told.why.failed : T.told.why.unknown) }; },
    share: (id, item, name) => { const user = userOf(id); return act("share", "admin/grant", { id, revision: user.revision, repo: item.repo, number: item.number, allow: true }, name); },
    add: (person) => act("added", "admin/user", { id: person.id, label: person.display_name || person.id, active: false, createRepos: [], revision: 0 }, person.display_name || person.id),
    allow: (id, change) => { const user = userOf(id); return act("person", "admin/user", { id, label: user.label, revision: user.revision, ...change }, user.label); },
    drop: (email) => act("drop", "admin/pending", { email }, email),
    solve: (item, text) => act("solve", "close", { repo: item.repo, number: item.number, text }, item.title),
    peek: (item) => read(`${API}issue?repo=${encodeURIComponent(item.repo)}&number=${item.number}`).then(({ title }) => title, () => null),
    /** The open ones. Of a list with more to read, at least those. */
    count: () => { const n = state.list.items.filter((item) => item.state === "open").length; return n && state.list.next != null ? T.least(n) : n; },
    /** Whether this person may tell one. Until it is known, or if it cannot be read, the button is there and the server decides. */
    mayTell: () => state.list.kind !== "denied" && (!state.me || state.me.createRepos.length > 0),
    /** What there is of the pages that only who administers opens: "ready", "loading", "down" or "denied". */
    administers: () => (state.admin ? "ready" : state.list.kind === "loading" || (state.me?.admin && !state.adminDown) ? "loading" : state.list.kind === "denied" || (state.me && !state.me.admin) ? "denied" : "down"),
  };
}
