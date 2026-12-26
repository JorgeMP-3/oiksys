// OikSys frame v1 · what Ayuda remembers of the problems: the list, the open one, the form and, for who administers
// them, who may tell and read them. No DOM (tests/help-state.test.mjs): whoever draws it subscribes. The reads and the
// writes are those of the module `issues` (/api/issues/*), and the module checks each one again.
import { canRead, project, splitBody } from "./issues-model.js";
import { problemOf } from "./work-actions.js";
import { addressOf, keyOf, placeOf, problemAt } from "./help-model.js";

const API = "/api/issues/", PAGE = 20;

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts
 * @param {string[]} o.offered  the views this company has  @param {boolean} [o.installed]  whether it has the module of the problems
 */
export function createHelp({ read, send, address, drafts, offered, projects = {}, installed = true, uuid = () => crypto.randomUUID() }) {
  const listeners = new Set();
  let state = { ...placeOf(address.search(), offered), list: { kind: "loading", items: [], next: null }, me: null, admin: null, team: null, item: null, form: null, done: null, busy: null, problem: null, focus: null }, run = 0;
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
  async function load({ quiet = false } = {}) {
    if (!quiet && state.list.kind === "down") set({ list: { ...state.list, kind: "loading" } });
    try {
      const me = await read(API + "me"), page = me.grants.length ? await read(`${API}issues?offset=0`).catch((error) => { if (error.status === 403) throw error; return null; }) : { items: [], nextOffset: null };
      // One that GitHub does not give does not take the others away: the list that was there stays, and it is said.
      set({ me, list: page ? { kind: "ready", items: page.items, next: page.nextOffset } : { ...state.list, kind: "ready", part: true } });
      if (me.admin) await loadAdmin();
      const own = problemAt(state.open);
      if (state.view === "problems" && own && !canRead(me, own)) set({ item: { key: state.open, kind: "gone" } });
      else if (!quiet) openItem();
    } catch (error) { if (!quiet || error?.status === 403) set({ list: { kind: kindOf(error), items: [], next: null }, me: null, admin: null }); }
  }
  async function more() {
    const from = state.list.next, page = await read(`${API}issues?offset=${from}`).catch(() => null);
    set({ list: page ? { ...state.list, items: [...state.list.items, ...page.items.filter((item) => !state.list.items.some((one) => keyOf(one) === keyOf(item)))], next: page.nextOffset } : { ...state.list, part: true } });
  }
  async function loadAdmin() {
    const admin = await read(API + "admin").catch(() => null);
    if (admin) set({ admin });
    if (admin && !state.team) set({ team: await read("/api/admin/people").then(({ users }) => users.filter((one) => !one.is_guest), () => []) });
  }
  async function openItem() {
    const own = state.view === "problems" ? problemAt(state.open) : null, key = state.open, mine = ++run;
    if (!own) return state.item && set({ item: null });
    if (state.item?.key !== key) set({ item: { key, kind: "loading" } });
    const item = await read(`${API}issue?repo=${encodeURIComponent(own.repo)}&number=${own.number}`).then((body) => ({ key, kind: "ready", ...body, ...splitBody(body.body) }), (error) => ({ key, kind: error?.status === 403 || error?.status === 404 ? "gone" : "down" }));
    if (mine === run) set({ item });
  }

  // ── Telling one ──
  // The same request id goes with each try until it arrives, so that trying again never makes a second one.
  function tell({ title = "", page = null, kind = null } = {}) {
    const kept = JSON.parse(drafts.get(kind ?? "problem") ?? "null");
    set({ form: { title, body: "", repo: state.me?.createRepos[0] ?? null, kind, page: kind ? null : page, withPage: Boolean(page) && !kind, id: uuid(), ...(title ? {} : kept), problem: null, sending: false }, done: null });
  }
  function write(change) {
    const form = { ...state.form, ...change, problem: null };
    drafts.set(form.kind ?? "problem", form.title || form.body ? JSON.stringify({ title: form.title, body: form.body, repo: form.repo, id: form.id }) : null);
    set({ form });
  }
  async function submit(line, named = (title) => title) {
    const { form } = state, own = form.title.trim(), title = own && named(own).slice(0, 200);
    if (form.sending) return;
    if (!title) return set({ form: { ...form, problem: "missing" } });
    set({ form: { ...form, sending: true, problem: null } });
    const body = [form.body.trim(), form.withPage && line].filter(Boolean).join("\n\n");
    const answer = await send(API + "create", { repo: form.repo ?? state.me?.createRepos[0], title, body, requestId: form.id }).catch(() => null);
    if (!answer || answer.status < 200 || answer.status > 299) return set({ form: { ...state.form, sending: false, problem: !answer ? "unknown" : answer.status === 403 ? "denied" : "failed" } });
    drafts.set(form.kind ?? "problem", null);
    set({ form: null, done: { action: "tell", title, needs: installed ? "problemOwn" : "problems", key: keyOf(answer.body) } });
    await load({ quiet: true });
    if (state.view !== "problems") go({ ver: "problemas", abrir: null, buscar: null, tipo: null });
  }

  // ── What who administers does ──
  async function act(action, path, body, title) {
    if (state.busy) return false;
    set({ busy: action, problem: null, done: null });
    const answer = await send(API + path, body).catch(() => null), ok = answer?.status >= 200 && answer.status < 300;
    set({ busy: null, ...(ok ? { done: { action, title, ...(action === "solve" ? { needs: installed ? "problemSolve" : "problems" } : {}) } } : { problem: { action, of: body, ...(answer ? problemOf(answer.status, answer.body) : { kind: "unknown" }) } }) });
    if (ok || answer?.status === 409) await (action === "solve" ? load({ quiet: true }).then(openItem) : loadAdmin());
    return ok;
  }
  const userOf = (id) => state.admin?.users.find((user) => user.id === id) ?? null;
  const grant = (id, item, allow) => { const user = userOf(id); return act(allow ? "grant" : "revoke", "admin/grant", { id, revision: user.revision, repo: item.repo, number: item.number, allow }, `${nameOf(item.repo)} #${item.number}`); };

  return {
    state: () => state, subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); }, go, moved, load, more, openItem, tell, write, submit, userOf, grant, nameOf,
    closeForm: () => set({ form: null }), dismiss: () => set({ done: null }), forgive: () => set({ problem: null }),
    share: (id, item, name) => { const user = userOf(id); return act("share", "admin/grant", { id, revision: user.revision, repo: item.repo, number: item.number, allow: true }, name); },
    add: (person) => act("added", "admin/user", { id: person.id, label: person.display_name || person.id, active: false, createRepos: [], revision: 0 }, person.display_name || person.id),
    allow: (id, change) => { const user = userOf(id); return act("person", "admin/user", { id, label: user.label, revision: user.revision, ...change }, user.label); },
    drop: (email) => act("drop", "admin/pending", { email }, email),
    solve: (item, text) => act("solve", "close", { repo: item.repo, number: item.number, text }, item.title),
    peek: (item) => read(`${API}issue?repo=${encodeURIComponent(item.repo)}&number=${item.number}`).then(({ title }) => title, () => null),
    count: () => state.list.items.filter((item) => item.state === "open").length, PAGE,
  };
}
