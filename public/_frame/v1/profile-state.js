// OikSys frame v1 · what Mi perfil remembers: which part is open, what each read answered and what has just been done. No
// DOM (tests/profile-state.test.mjs): whoever draws it subscribes. Each part is read alone and fails alone, and every
// write is checked again by the server.
import { patchMissing, permissionsView, proposalPatch, whatsappBlock, withProposal } from "./profile-model.js";
import { bodyOf, draftOf, move, toggle, writeOutcome } from "./views-model.js";
import { addressOf, freeName, openOf } from "./profile-rows.js";

const VIEWS = "/api/views/v1", KEYS = "/api/bff/v1/personal-tokens", PROFILE = "/api/profile", WHATSAPP = "/api/whatsapp-binding";
const good = (answer) => answer?.status >= 200 && answer.status < 300;

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  @param {(url: string, body?: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {() => Promise<object>} o.session
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {{ local: boolean, guides: object[] | null }} o.about  what the build knows of the installation
 * @param {() => void} o.menuChanged  the menu of the page is written by the server: it is asked again
 */
export function createProfile({ read, send, session, address, about, ownName = "Mi menú", menuChanged = () => {} }) {
  const listeners = new Set(), waiting = { kind: "loading" };
  let state = { open: openOf(address.search()), ready: false, session: null, profile: waiting, can: waiting, clients: waiting, keys: about.local ? { kind: "off" } : waiting, whatsapp: null, menu: waiting, secret: null, busy: null, problem: null, done: null, focus: null };
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };
  const quiet = (url) => read(url).then((body) => ({ status: 200, body }), (error) => ({ status: error?.status ?? 0, body: null }));

  // ── Where the page is ──
  function show(open, before = state.open) {
    set({ open, problem: null, ...(open === before ? {} : { secret: null }), ...(before && !open ? { focus: { key: before, at: Date.now() } } : {}) });
    if (open === "menu" && state.menu.kind === "down") readMenu();
  }
  function go(open, { replace = false } = {}) {
    const query = addressOf(address.search(), open);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    show(open);
  }

  // ── What is read ──
  const readProfile = async () => { const { status, body } = await quiet(PROFILE); set({ profile: status === 200 ? { kind: "ready", value: body?.profile ?? null } : { kind: "down" } }); };
  async function readCan() {
    if (state.can.kind === "down") set({ can: waiting });
    const [clients, permissions, tools] = await Promise.all(["/api/bff/v1/my-clients", "/api/bff/v1/my-permissions", "/api/bff/v1/my-tools"].map(quiet));
    set({ clients: clients.status === 200 && Array.isArray(clients.body?.clients) ? { kind: "ready", items: clients.body.clients } : { kind: "down" },
      // Without Plane the answer still names the applications of the product: the ones this person cannot use are not said.
      can: permissionsView({ permissions, tools, clients, alone: about.local }) });
  }
  async function readKeys() {
    if (about.local) return;
    // Asked for only where the installation has them.
    if (state.session?.capabilities && state.session.capabilities.personal_tokens !== true) return set({ keys: { kind: "off" } });
    const { status, body } = await quiet(KEYS);
    set({ keys: status === 404 ? { kind: "off" } : status !== 200 ? { kind: status === 403 ? "denied" : "down" } : { kind: "ready", items: body.tokens, next: body.tokens_next, log: body.audit, logNext: body.audit_next } });
  }
  const readWhatsapp = async () => { if (!about.guides) return; const { status, body } = await quiet(WHATSAPP); set({ whatsapp: status === 200 ? whatsappBlock(body) : null }); };
  async function readMenu() {
    if (state.menu.kind === "down") set({ menu: waiting });
    const [active, catalogue, all] = await Promise.all([VIEWS + "/active", VIEWS + "/catalogue", VIEWS].map(quiet));
    if (active.status === 404) return set({ menu: { kind: "off" } });
    if (!good(active) || !good(catalogue) || !good(all)) return set({ menu: { kind: "down" } });
    const view = active.body.view, own = all.body.own ?? [], mine = own.some((one) => one.id === view.id), draft = draftOf(view, catalogue.body);
    set({ menu: { kind: "ready", entries: catalogue.body.entries, view, mine, source: active.body.source, own, shared: all.body.shared ?? [], order: draft.menu, saved: draft.menu, inicio: draft.inicio } });
  }
  async function start() {
    if (state.session?.down) set({ session: null });
    const known = session().then((value) => set({ session: value }), () => set({ session: { down: true } }));
    const rest = [readCan(), readMenu()];
    // The rows of the list are drawn once it is known which ones there are: one that is slow does not hold the others.
    await Promise.race([Promise.allSettled([known.then(readKeys), readProfile(), readWhatsapp()]), new Promise((done) => setTimeout(done, 900))]);
    set({ ready: true });
    await Promise.allSettled(rest);
  }

  // ── What is written ──
  /** One at a time. `text` names what went wrong, beside what it went wrong with. */
  async function act(action, work, { title = "", needs = null } = {}) {
    if (state.busy) return false;
    set({ busy: action, problem: null, done: null });
    const wrong = await work().catch(() => "down");
    set({ busy: null, ...(wrong ? { problem: { action, kind: wrong } } : { done: { action, title, needs } }) });
    return !wrong;
  }

  // The menu.
  const order = (change) => set({ menu: { ...state.menu, order: change(state.menu.order) }, problem: null });
  const outcome = (answer) => { const kind = answer ? writeOutcome(answer.status, answer.body?.error?.code) : "down"; return kind === "ok" ? null : kind; };
  const after = async () => { await readMenu(); menuChanged(); return null; };
  /** The menu in use is theirs: it changes. It is the role's, or somebody else's: they get one of their own. */
  const saveMenu = (needs, { over = null } = {}) => act("menu", async () => {
    const { menu } = state, { view, mine } = menu;
    const fields = { name: mine ? view.name : freeName(ownName, menu.own), description: mine ? view.description : "", shared: mine && view.shared, menu: menu.order, inicio: menu.inicio };
    const saved = await send(mine ? `${VIEWS}/${view.id}` : VIEWS, bodyOf({ id: mine ? view.id : null, revision: over ?? view.revision, ...fields }), mine ? "PUT" : "POST"), wrong = outcome(saved);
    if (wrong === "conflict" && saved.body?.view) set({ menu: { ...menu, now: saved.body.view.revision } });
    if (wrong) return wrong;
    if (!mine || menu.source !== "chosen") { const chosen = outcome(await send(`${VIEWS}/active`, { view_id: saved.body.view?.id ?? saved.body.id }, "PUT")); if (chosen) return chosen; }
    return after();
  }, { needs });
  const useMenu = (id, title) => act(id ? "use" : "reset", async () => outcome(await send(`${VIEWS}/active`, { view_id: id }, "PUT")) ?? after(), { title });
  const copyMenu = (view) => act("copy", async () => outcome(await send(`${VIEWS}/${view.id}/copy`, {})) ?? after(), { title: view.name });
  const changeMenu = (action, view, change) => act(action, async () => outcome(await send(`${VIEWS}/${view.id}`, { ...bodyOf({ ...view, ...change }), revision: view.revision }, "PUT")) ?? after(), { title: change.name ?? view.name });
  const removeMenu = (view) => act("remove", async () => outcome(await send(`${VIEWS}/${view.id}`, undefined, "DELETE")) ?? after(), { title: view.name });

  // The role they ask for. Only an older server lacks PATCH: then the whole document is read again and put back.
  let patch = true;
  const askPost = (chosen, title) => act("post", async () => {
    let answer = patch ? await send(PROFILE, proposalPatch(chosen), "PATCH") : null;
    if (answer && patchMissing(answer.status)) patch = false;
    if (!patch) { const { profile } = await read(PROFILE); answer = await send(PROFILE, withProposal(profile ?? null, chosen), "PUT"); }
    if (!good(answer)) return "failed";
    set({ profile: { kind: "ready", value: answer.body?.profile ?? null } });
    return null;
  }, { title });
  const forget = () => act("forget", async () => { if (!good(await send(PROFILE, undefined, "DELETE"))) return "failed"; set({ profile: { kind: "ready", value: null } }); return null; });

  // The keys. A new one is shown once, and it is gone when the part is closed.
  const createKey = () => act("create", async () => {
    const answer = await send(KEYS, {});
    if (!good(answer)) return answer.body?.error?.code === "mfa_required" ? "factor" : { 403: "again", 409: "limit" }[answer.status] ?? "failed";
    set({ secret: answer.body.token });
    await readKeys();
    return null;
  });
  const withdrawKey = (key) => act("withdraw", async () => { if (!good(await send(`${KEYS}/${key.id}`, undefined, "DELETE"))) return "notWithdrawn"; set({ secret: state.secret?.startsWith(key.prefix) ? null : state.secret }); await readKeys(); return null; }, { title: `${key.prefix}…` });
  async function more(part) {
    const { keys } = state, [list, next] = part === "tokens" ? ["items", "next"] : ["log", "logNext"];
    const page = await quiet(`${KEYS}?${new URLSearchParams({ part, cursor: keys[next] })}`);
    if (page.status !== 200) return set({ done: null, problem: { action: "more", kind: "notMore" } });
    set({ problem: null, keys: { ...keys, [list]: [...keys[list], ...page.body[part]], [next]: page.body[`${part}_next`] } });
  }
  const whatsapp = (block) => act(block.action, async () => { if (!good(await send(WHATSAPP, block.request))) return "failed"; await readWhatsapp(); return null; }, { title: "WhatsApp" });

  return {
    state: () => state, subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); }, start, go, moved: () => show(openOf(address.search())), dismiss: () => set({ done: null }),
    readProfile, readCan, readKeys, readMenu, more, askPost, forget, createKey, withdrawKey, whatsapp, saveMenu, useMenu, copyMenu, changeMenu, removeMenu,
    put: (id, on) => order((list) => toggle(list, id, on)), step: (id, by) => order((list) => move(list, id, by)),
  };
}
