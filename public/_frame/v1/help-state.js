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
 * @param {string[]} o.offered  the views this company has  @param {object | null} [o.done]  what the page before this one was saying
 */
export function createHelp({ read, send, address, drafts, offered, projects = {}, done = null, uuid = () => crypto.randomUUID() }) {
  const listeners = new Set();
  let state = { ...placeOf(address.search(), offered), list: { kind: "loading", items: [], next: null, pages: 1 }, me: null, admin: null, adminDown: false, team: null, item: null, form: null, done, busy: null, problem: null, picked: null, focus: null }, run = 0;
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };
  const kindOf = (error) => (error?.status === 403 ? "denied" : "down");
  const nameOf = (repo) => project(repo, projects), refOf = ({ repo, number }) => `${nameOf(repo)} #${number}`;

  // ── Where the page is ──
  /** `told`: it leads to what has just been done, and what the page says of it stays. */
  function go(change, { replace = false, told = false } = {}) {
    const before = state.open, query = addressOf(address.search(), change);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    const place = placeOf(query, offered), onward = place.view !== state.view || (place.open && place.open !== before);
    set({ ...place, ...leaving(place), ...(onward && !told ? { done: null } : {}), ...(before && !place.open ? { focus: { key: before, at: Date.now() } } : {}) });
    openItem();
  }
  /** What is said beside what is open, and the boxes changed there, leave with it. What is still being done there goes on, and holds nothing back in the next one. */
  const leaving = ({ open }) => ({ problem: null, ...(open === state.open ? {} : { picked: null, busy: null }) });
  const moved = () => { const place = placeOf(address.search(), offered); closeForm(); set({ ...place, ...leaving(place), done: null }); openItem(); };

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
  // What the page has read is not of who reads it: it goes as soon as they cannot see it, whatever the rest answers.
  /** What only who administers sees, the names in what was just done and the boxes changed there included. */
  const ofAdmin = () => ({ admin: null, team: null, adminDown: false, picked: null, problem: null, ...(state.done && state.done.action !== "tell" ? { done: null } : {}) });
  /** The open one is not theirs to read: it goes, and an answer that was on its way does not bring it back. */
  const gone = () => { run++; set({ item: { key: state.open, kind: "gone" } }); };
  /** `me`: what this person may do now. What it does not include leaves the list and the page. */
  function may(me) {
    const own = state.view === "problems" && problemAt(state.open);
    set({ me, list: { ...state.list, items: state.list.items.filter((item) => canRead(me, item)) }, ...(me.admin ? {} : ofAdmin()) });
    if (own && !canRead(me, own)) gone();
  }
  /** `quiet`: a failure takes nothing away. With `sure`, after a long while away, what cannot be read again does not stay either. */
  async function readList({ quiet = false, sure = false } = {}) {
    if (!quiet && state.list.kind === "down") set({ list: { ...state.list, kind: "loading" } });
    try {
      const me = await read(API + "me");
      may(me);
      const { items, next, pages } = state.list, page = me.grants.length ? await pagesInView() : { items: [], next: null };
      if (!page && sure) throw new Error("unread");
      // One that GitHub does not give does not take the others away: the list that was there stays, and it is said.
      set({ list: { kind: "ready", pages, ...(page ?? { items, next, [items.length ? "part" : "unread"]: true }) } });
      if (me.admin) await loadAdmin(sure);
      const own = state.view === "problems" && problemAt(state.open), again = state.item?.kind === "gone";
      if (own ? canRead(state.me, own) && (!quiet || again) : !quiet) openItem();
    } catch (error) {
      const denied = error?.status === 403;
      if (quiet && !sure && !denied) return;
      set({ list: { kind: kindOf(error), items: [], next: null, pages: 1 }, me: null, ...(denied ? ofAdmin() : { admin: null, team: null, adminDown: false }) });
      if (denied && state.view === "problems" && problemAt(state.open)) gone();
      else if (!denied && !quiet && state.item?.kind !== "ready") openItem();
    }
  }
  const more = () => inTurn(async () => {
    const { next, items, pages } = state.list;
    if (next == null) return;
    const page = await read(`${API}issues?offset=${next}`).catch(() => null);
    set({ list: page ? { kind: "ready", items: joined(items, page.items), next: page.nextOffset, pages: pages + 1 } : { ...state.list, part: true } });
  });
  /** Whoever was told that what somebody else had changed could not be read has it in front from now on. */
  const nowRead = ({ problem, done } = state) => ({ ...(problem?.unread ? { problem: { ...problem, unread: false } } : {}), ...(done?.problem?.unread ? { done: { ...done, problem: { ...done.problem, unread: false } } } : {}) });
  // Several of these may be on their way at once: one that was asked for before what is on screen puts nothing over it.
  let reads = 0, shown = 0, last;
  /** Whether it has been read. */
  const loadAdmin = (sure) => (last = readAdmin(++reads, sure));
  async function readAdmin(mine, sure) {
    const admin = await read(API + "admin").catch((error) => (error?.status === 403 ? false : null));
    if (admin === false) return may({ ...state.me, admin: false });
    if (mine < shown) return last;
    if (admin) shown = mine;
    set({ adminDown: !admin, ...(admin || sure === true ? { admin } : {}), ...(admin ? nowRead() : {}) });
    if (admin && !state.team) await loadTeam();
    return Boolean(admin);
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

  /** Reads again when they come back to the tab. What they are writing stays whatever answers: it is theirs. */
  async function fresh(sure = false) {
    if (state.busy && !sure) return;
    if (sure) set({ done: null });
    await load({ quiet: true, sure });
    if (sure && state.item?.kind !== "gone") await openItem();
  }

  // ── Telling one ──
  // Each one goes with an id, and the module makes one problem of each id: sent again, it says which one it made. With
  // another text it answers 409, because the one before may have arrived. So the id stays until it is known, with what has
  // gone with it (`sent`), and the module is asked for that. Only who writes decides to send one more.
  const anew = () => ({ id: uuid(), sent: [] });
  const keptOf = (kind) => JSON.parse(drafts.get(kind ?? "problem") ?? "null");
  const store = (kind, draft) => drafts.set(kind ?? "problem", draft && JSON.stringify(draft));
  /** What is written, until it arrives, and whether its form is open. */
  const keep = ({ kind, title, body, repo, id, sent, page, withPage }, open) => store(kind, title || body ? { title, body, repo, id, ...(sent.length ? { sent } : {}), ...(page ? { withPage } : {}), open } : null);
  /** `title`: the words of a search, to begin with. What was left half written goes before them: they are still in their box. */
  function tell({ title = "", page = null, kind = null } = {}) {
    if (state.form && state.form.kind !== kind) closeForm();
    const { open, ...kept } = keptOf(kind) ?? {}, form = { title, body: "", repo: state.me?.createRepos[0] ?? null, kind, page: kind ? null : page, withPage: Boolean(page) && !kind, ...anew(), ...kept, problem: null, said: null, before: null, sending: false };
    if (kept.id) keep(form, true);
    set({ form, done: null });
  }
  /** The page has been loaded again with the form open and something written in it: it goes on where it was. */
  const resume = (page) => { const kind = [null, "tool"].find((one) => keptOf(one)?.open); if (kind !== undefined) tell({ page, kind }); };
  function closeForm() {
    const { form } = state;
    if (form && keptOf(form.kind)?.id === form.id) keep(form, false);
    if (form) set({ form: null });
  }
  function write(change) {
    if (state.form.sending) return;
    const form = { ...state.form, ...change, problem: null, said: null };
    keep(form, true);
    set({ form });
  }
  const create = (requestId, what) => send(API + "create", { ...what, requestId }).catch(() => null);
  const yes = (answer) => answer?.status >= 200 && answer.status < 300;
  const words = ({ title, body, repo, withPage }) => JSON.stringify([title.trim(), body.trim(), repo, Boolean(withPage)]), alike = (one, two) => JSON.stringify(one) === JSON.stringify(two);
  /** `line`: the page they come from, as it is told. `named`: the title as it goes. `another`: whether the one before arrived is not known, and they send this one all the same. */
  async function submit(line, named = (title) => title, another = false) {
    const own = state.form.title.trim(), title = own && named(own).slice(0, 200);
    if (state.form.sending) return;
    if (!title) return set({ form: { ...state.form, problem: "missing" } });
    const form = another ? { ...state.form, ...anew() } : state.form, { id, kind } = form;
    const what = { repo: form.repo ?? state.me?.createRepos[0], title, body: [form.body.trim(), form.withPage && line].filter(Boolean).join("\n\n") }, others = form.sent.filter((one) => !alike(one, what));
    const waiting = { ...form, sent: [what, ...others], sending: true, problem: null, said: null, before: null };
    keep(waiting, true);
    set({ form: waiting });
    let which = what, answer = await create(id, what);
    // It is also what it answers when their permissions change on the way: asked again, it is of the id.
    if (answer?.status === 409) answer = await create(id, what);
    if (answer?.status === 409) for (const one of others) {
      const receipt = await create(id, one);
      if (yes(receipt)) { which = one; answer = receipt; break; }
    }
    if (!yes(answer)) {
      // Only a refusal says that it has not arrived. Of a failure of the module, or without an answer, nobody knows.
      const status = answer?.status ?? 0, problem = status === 403 ? "denied" : status === 409 || (status > 499 && sentence(answer)) ? "unsure" : !status || status > 499 ? "unknown" : "failed";
      if (state.form === waiting) set({ form: { ...waiting, sending: false, problem, said: problem === "failed" ? sentence(answer) : null } });
      // The permission may have changed while it was being written: the button goes with it.
      return problem === "denied" ? load({ quiet: true }) : undefined;
    }
    const { repo, number } = answer.body ?? {}, name = number ? `${nameOf(repo)} #${number} · ${which.title}` : which.title;
    // What is written and is not what arrived is another one from now on.
    const next = anew(), arrived = (one) => which === what && words(one) === words(form), kept = keptOf(kind), mine = state.form?.id === id ? state.form : null;
    if (kept?.id === id) store(kind, arrived(kept) ? null : { ...kept, ...next });
    set({ ...(mine ? { form: arrived(mine) ? null : { ...mine, ...next, sending: false, said: null, ...(mine.sending || mine.problem ? { problem: "arrived", before: { repo, number, name } } : {}) } } : {}), done: { action: "tell", title: name } });
    await load({ quiet: true });
    if (!state.form && state.view !== "problems") go({ ver: "problemas", abrir: null, buscar: null, tipo: null }, { told: true });
  }

  // ── What who administers does ──
  const wentWrong = (answer) => { const problem = problemOf(answer.status, answer.body); return problem.kind === "down" ? { ...problem, said: sentence(answer) } : problem; };
  const where = () => `${state.view} ${state.open}`;
  let turns = 0;
  /**
   * `yes`: what is known already from the yes, before it is read again. The answer is said where it was asked for. If they
   * are looking at something else when it comes, it goes in the line of what was done, with `whole`: whose it is, so that
   * nobody takes it for what they have in front.
   */
  async function act(action, path, body, title, { whole = title, yes = () => ({}) } = {}) {
    if (state.busy) return false;
    const from = where(), turn = ++turns;
    set({ busy: action, problem: null, done: null });
    const answer = await send(API + path, body).catch(() => null), ok = answer?.status >= 200 && answer.status < 300;
    // Somebody else had changed it: what there is now is read first, and then it is said to look at it. If it cannot be read, that is said.
    const unread = answer?.status === 409 && !await loadAdmin();
    const here = where() === from, problem = ok ? null : { action, of: body, ...(answer ? wentWrong(answer) : { kind: "unknown" }), ...(unread ? { unread } : {}) };
    // What was being read before the yes does not have it.
    if (ok) shown = reads + 1;
    // Another one pressed meanwhile is still waiting for its own. Whoever does not administer any more is told no names.
    set({ ...(turn === turns ? { busy: null, problem: null } : {}), ...(ok ? yes() : {}),
      ...(!state.me?.admin ? {} : problem && here ? { problem } : { done: { action, title: here ? title : whole, ...(problem ? { problem } : {}) } }) });
    if (ok) await loadAdmin();
    // The permission has changed: what they may see now is asked.
    else if (answer?.status === 403) await load({ quiet: true });
    return ok;
  }
  const userOf = (id) => state.admin?.users.find((user) => user.id === id) ?? null;
  // The boxes of a person: as they are, read again and again, with the ones changed here over them. What somebody else
  // changes meanwhile is seen, and saving never puts back what they took away.
  const ENTERS = "active", has = (user, box) => (box === ENTERS ? Boolean(user.active) : user.createRepos.includes(box));
  const changed = (id) => (state.picked?.id === id ? state.picked.boxes : new Map());
  const ticked = (id, box = ENTERS) => changed(id).get(box) ?? has(userOf(id), box);
  function pick(id, on, box = ENTERS) {
    const boxes = new Map(changed(id));
    if (on === has(userOf(id), box)) boxes.delete(box); else boxes.set(box, on);
    set({ picked: { id, boxes } });
  }
  function allow(id) {
    const { label, revision } = userOf(id), { picked } = state, now = { active: ticked(id), createRepos: state.admin.repositories.filter((repo) => ticked(id, repo)) };
    // It is known of the revision it was sent over. What has been read since then has it already, and whatever came after it.
    return act("person", "admin/user", { id, label, revision, ...now }, label, { yes: () => ({ admin: state.admin && { ...state.admin, users: state.admin.users.map((user) => (user.id === id && user.revision === revision ? { ...user, ...now } : user)) }, ...(state.picked === picked ? { picked: null } : {}) }) });
  }
  const grant = (id, item, allow) => { const user = userOf(id); return act(allow ? "grant" : "revoke", "admin/grant", { id, revision: user.revision, repo: item.repo, number: item.number, allow }, refOf(item), { whole: `${user.label} · ${refOf(item)}` }); };

  return {
    state: () => state, subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); }, go, moved, load, more, loadAdmin, loadTeam, openItem, fresh, tell, resume, write, submit, userOf, ticked, pick, allow, grant, nameOf,
    closeForm, dismiss: () => set({ done: null }), forgive: () => set({ problem: null }),
    share: (id, item, name) => { const user = userOf(id); return act("share", "admin/grant", { id, revision: user.revision, repo: item.repo, number: item.number, allow: true }, name, { whole: `${name} · ${refOf(item)}` }); },
    /** Then what they may do is said in their page, unless whoever added them has gone to do something else. */
    async add(person) {
      const from = where(), ok = await act("added", "admin/user", { id: person.id, label: person.display_name || person.id, active: false, createRepos: [], revision: 0 }, person.display_name || person.id);
      if (ok && where() === from) go({ abrir: `persona-${person.id}` }, { told: true });
      return ok;
    },
    drop: (email) => act("drop", "admin/pending", { email }, email),
    peek: (item) => read(`${API}issue?repo=${encodeURIComponent(item.repo)}&number=${item.number}`).then(({ title }) => title, () => null),
    /** The open ones. Of a list with more to read, at least those. */
    count: () => { const n = state.list.items.filter((item) => item.state === "open").length; return n && state.list.next != null ? T.least(n) : n; },
    /** Whether this person may tell one. Until it is known, or if it cannot be read, no. */
    mayTell: () => Boolean(state.me?.createRepos.length),
    /** What there is of the pages that only who administers opens: "ready", "loading", "down" or "denied". */
    administers: () => (state.admin ? "ready" : state.list.kind === "loading" || (state.me?.admin && !state.adminDown) ? "loading" : state.list.kind === "denied" || (state.me && !state.me.admin) ? "denied" : "down"),
  };
}
