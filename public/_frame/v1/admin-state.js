// OikSys frame v1 · what Administración remembers: what each source answered, what is open, the form being filled in and
// what went wrong. No DOM: whoever draws it subscribes (tests/admin-state.test.mjs). What is open lives in the address,
// so Back, a refresh and a copied link lead to the same place.
import { LIST, admits, permissionLines, permitChange, same, homeOf, addressOf, agentIn, agentsOf, archivedOf, asks, clientsOf, found, givable, groupOf, jevOf, locked, mayDo, onlyInPlane, outsideList, ownersOf, peopleOf, permitsOf, placeOf, placeOfTab, rolesOf, settingOf, thingOf, topicsOf, valueOf } from "./admin-model.js";
import { ACTIONS, URLS, perform } from "./admin-actions.js";
import { createGithub, saidIn } from "./admin-github.js";
import { addressesOf, createPrograms } from "./admin-programs.js";
import { everybodysAt, readsOf, twins } from "./agent-reads.js";
import { RETIRED } from "./pages.js";
import { longMoment } from "./work-dates.js";

// Without these there is no list. The others fill it in, and when one does not answer the page says what is missing: also of a
// company with Plane that has no `departures`, because older departures might still need attention.
const NEEDED = ["roles", "permits", "matrix"], REST = ["access", "config", "clients", "accounts", "factor", "invites", "membership", "guests"], WITH_PLANE = ["whatsapp", "adopted", "departures", "tokens"];

/** What each view needs of what is read: only what it lacks is said there. */
const SHOWS = { people: [...REST, ...WITH_PLANE], programs: ["config"], agents: ["config"], roles: ["access", "config", "clients"], settings: ["config", "guests"], record: ["access", "config", "clients"], company: [] };

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with the status
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, hash: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {{ id: string, owner: boolean, role: string | null }} o.me
 * @param {{ local: boolean, clientsTitle?: string, issuer: string, installed: string[], agents?: boolean, uuid?: () => string }} o.where  local: a company without Plane; agents: people connect theirs here
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} [o.kept]  survives a refresh
 */
export function createAdmin({ read, send, address, me, where, kept = { get: () => null, set() {} } }) {
  const listeners = new Set(), { local, uuid = () => crypto.randomUUID() } = where;
  /** An address with a tab of the page before is turned into the one of now, on arriving and with the page already open. */
  const fromTab = () => {
    const old = placeOfTab(address.hash());
    if (old) return address.replace(addressOf(old));
    const query = new URLSearchParams(address.search());
    if (query.get("ver") === "ajustes" && !query.get("abre")) {
      query.set("ver", "puestos");
      address.replace("?" + query);
    }
  };
  fromTab();
  let state = { ...placeOf(address.search()), kind: "loading", agentsDoor: where.agents === true, filter: "", people: [], inPlane: [], roles: [], clients: [], archived: new Map(), permits: null, access: null, config: null, missing: [], has: {}, plane: undefined, form: null, done: null, focus: null,
    record: { kind: "loading", rows: [], next: null }, reads: { kind: "loading", lines: [], total: 0, asked: { lines: [], total: 0 }, changes: { lines: [], total: 0 }, agents: [], clients: [], agent: "" }, topics: [], tokens: null, jev: null, github: null, programs: {}, connected: null, stale: false, admins: null, agentsPage: false, adoption: null, adoptionBack: false };
  let round = 0, readsRound = 0, bodies = {};
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };
  const settled = (id) => read(URLS[id]).then((body) => ({ body }), (error) => ({ fail: error?.status === 404 ? "absent" : error?.code === "mfa_required" ? "secondFactor" : error?.status === 403 ? "denied" : "down" }));

  /** From the answers to what is drawn. Plane answers last and only adds a word: nothing moves when it comes. */
  function derive(answers) {
    const permits = permitsOf(answers.permits, { local, installed: where.installed, clientsTitle: where.clientsTitle, owners: ownersOf(answers.clients) }), body = (id) => answers[id] ?? null;
    const people = peopleOf({ ...answers, plane: state.plane }, { me, issuer: where.issuer, local, accounts: state.has.accounts !== "absent", unread: ["down", "denied", "secondFactor"].includes(state.has.invites) }), raw = body("config"), known = clientsOf(body("clients"));
    // A program opened by an agent is named after its page. Only the departure checklist names the outside service.
    const programs = new Map([...(answers.matrix?.sections ?? []), ...permits.apps].map(app => ["agent_program." + app.id, app.label]));
    const config = raw && { ...raw, settings: (raw.settings ?? []).map(one => programs.has(one.key) ? { ...one, label: programs.get(one.key) } : one) };
    // The pages go with the name they have in the menu, whoever looks: the matrix keeps the ones they had before.
    const names = answers.matrix?.menuLabels ?? {}, named = (one) => ({ ...one, label: Object.hasOwn(names, one.label) ? names[one.label] : one.label });
    const access = body("access") && { ...body("access"), sections: (body("access").sections ?? []).filter(one => !Object.hasOwn(RETIRED, one.id)).map(named) };
    return { kind: "ready", permits, people, projects: new Set(body("clients")?.clients?.filter(one => one.plane?.project_id).map(one => one.id)), inPlane: onlyInPlane(state.plane, people), roles: rolesOf(answers.matrix), clients: known, revision: body("clients")?.revision, archived: archivedOf(body("clients")), access, config, sections: answers.matrix?.sections ?? [], admins: settingOf(config, "administran.roles")?.value ?? null, topics: topicsOf({ config, tokens: !local && state.has.tokens !== "absent", local, agents: state.agentsPage, connected: where.agents, github: where.tools }) };
  }
  async function load() {
    const run = ++round, ids = [...NEEDED, ...REST, ...(local ? [] : WITH_PLANE)], answers = await Promise.all(ids.map(settled));
    if (run !== round) return false;
    const failed = Object.fromEntries(ids.map((id, i) => [id, answers[i].fail]).filter(([, fail]) => fail)), lost = NEEDED.map((id) => failed[id]).find(Boolean);
    // What was on the screen stays there, saying that it may not be how things are now: only a first reading that fails
    // leaves the page without its list. Whoever does not administer any more is left without it too.
    if (lost) { set(lost === "denied" ? { kind: "denied", open: null, form: null } : state.kind === "ready" ? { stale: true } : { kind: "down" }); return false; }
    bodies = Object.fromEntries(ids.map((id, i) => [id, answers[i].body ?? null]));
    try { set({ has: { ...state.has, ...Object.fromEntries(ids.map((id) => [id, failed[id] ?? "ready"])) } }); set({ ...derive(bodies), stale: false, missing: ids.filter((id) => failed[id] === "down" || (id === "departures" && failed[id] === "absent")) }); } catch { set(state.kind === "ready" ? { stale: true } : { kind: "down" }); return false; }
    return true;
  }
  const again = () => { if (state.kind === "ready") set(derive(bodies)); };
  async function readPlane() {
    if (local) return;
    // A company can have no service that asks Plane: then there is nothing missing.
    const { body, fail } = await settled("plane"), good = body?.schema_version === "oiksys-team.personas.v1";
    set({ plane: good ? body : null, has: { ...state.has, plane: good ? "ready" : ["absent", "denied"].includes(fail) ? fail : "down" } });
    again();
  }
  async function readAgents() { if (local) return; const can = await read("/api/agentes/v2/catalogue").then((body) => ["crear", "contexto", "administrar"].some((action) => body?.actions?.[action] === true), () => false); if (can) { set({ agentsPage: true }); again(); } }

  async function readRecord({ more = false } = {}) {
    const { next, rows } = state.record;
    if (more && !next) return;
    set({ record: { ...state.record, kind: rows.length ? "more" : "loading" } });
    try { const body = await read(URLS.record + (more ? "?before=" + encodeURIComponent(next) : "")), good = body.entries.filter((entry) => Number.isInteger(entry?.at)); set({ record: { kind: "ready", rows: more ? [...rows, ...good] : good, next: body.next ?? null } }); }
    catch { set({ record: { ...state.record, kind: "down" } }); }
  }
  /** What the agents have done, or only the one that is open: alone, more of its own fits. What there is stays until the other comes, if it has it. */
  async function readReads() {
    const run = ++readsRound, agent = agentIn(state.open) ?? "", has = state.reads.agents.length > 0 && readsKind() !== "loading";
    set({ reads: { ...state.reads, kind: has ? "more" : "loading" } });
    const now = readsOf(await read(everybodysAt({ agent })).then((body) => ({ status: 200, body }), (error) => ({ status: error?.status ?? 0 })));
    if (run !== readsRound) return;
    set({ reads: { ...now, agent } });
    // Two of one person with the same name are told apart by since when each one is connected, and only the connector knows it.
    if (where.agents && [...twins(now.agents).keys()].some((id) => !agentSince(id))) await readConnected();
  }
  /** How what is there goes with what is open: what was read of one agent alone is not everybody's. */
  const readsKind = () => (["", agentIn(state.open) ?? ""].includes(state.reads.agent) ? state.reads.kind : "loading");
  /** Since when an agent is connected, in words, or nothing when it is not known. */
  const agentSince = (id) => { const since = state.connected?.agents.find((one) => one.id === id)?.since; return since ? longMoment(new Date(since).toISOString()) : ""; };
  /** One page more of the tokens, or of what was done with them. */
  async function readTokens(part = null) {
    const before = state.tokens, cursor = part && before?.[part + "_next"];
    try { const body = await read(URLS.tokens + (cursor ? "?" + new URLSearchParams({ part, cursor }) : "")); set({ tokens: cursor ? { ...before, [part]: [...before[part], ...body[part]], [part + "_next"]: body[part + "_next"] ?? null } : { kind: "ready", ...body } }); }
    catch (error) { set(error?.status === 404 ? { tokens: null, has: { ...state.has, tokens: "absent" } } : { tokens: { ...(before ?? { tokens: [], audit: [] }), kind: "down" } }); if (error?.status === 404) again(); }
  }
  async function readJev() { try { set({ jev: jevOf(await read(URLS.jev)) ?? { rows: [], state: null } }); } catch { set({ jev: { down: true, rows: [], state: null } }); } }
  /** The agents of the people. When they do not answer nobody knows which ones there are: the ones of before are not kept. */
  async function readConnected() {
    const { body, fail } = await settled("agents");
    let agents = null;
    try { if (body) agents = agentsOf(body); } catch { /* not understood */ }
    set({ connected: agents ? { kind: "ready", agents } : { kind: fail === "denied" ? "denied" : "down", agents: [] }, has: { ...state.has, agents: agents ? "ready" : fail ?? "down" } });
    return Boolean(agents);
  }
  /** GitHub, from where the tools arrive. Who comes back from there has in the address how it went, and it is said once. */
  const github = createGithub({ read, send, leave: where.leave, get: () => state.github ?? {}, set: (change) => set({ github: { ...state.github, ...change } }) });
  function readGithub() {
    const back = saidIn(address.search());
    if (back) address.replace(back.search);
    return github.arrive(back?.said ?? null);
  }
  /** The actions of the programs of outside, that say themselves which ones they have. Their list says that one has changed, without opening it. */
  const programs = createPrograms({ read, send, get: () => state.programs, set: (all) => set({ programs: all }) });
  const readPrograms = () => { if (["settings", "programs", "agents", "roles"].includes(state.view) && [null, "programs"].includes(state.open)) for (const address of addressesOf(state.topics.find(({ id }) => id === "programs")?.settings ?? [])) programs.load(address); };
  /** What only one place needs is read when somebody goes there. */
  function readHere() {
    // Without a door for the agents, what they read when there was one is still there: whether there is any is asked too.
    if (state.view === "record" && (agentIn(state.open) !== null || !where.agents)) readReads();
    if (state.view === "record" && agentIn(state.open) === null) readRecord();
    // What an agent may do, and since when, is known by the connector.
    if (state.view === "record" && agentIn(state.open) && where.agents) readConnected();
    if (["settings", "agents"].includes(state.view) && state.open === "tokens") readTokens();
    if (["settings", "programs"].includes(state.view) && state.open === "jev") readJev();
    if (where.agents && ((state.view === "agents" && !state.open) || (["settings", "agents"].includes(state.view) && state.open === "connected"))) readConnected();
    if (["settings", "programs"].includes(state.view) && state.open === "github" && where.tools) readGithub();
    readPrograms();
  }
  async function start() {
    if (state.kind === "down") set({ kind: "loading" });
    readHere();
    if (!await load()) return;
    // Which programs there are comes with the settings.
    readPrograms();
    await Promise.all([readPlane(), readAgents()]);
  }

  // One setting at a time. Keep the saved switch on screen until the fresh read, including on double press.
  let changing = false;
  async function switchSetting(topic, key, value, version, subject) {
    if (changing || state.stale || state.config?.version !== version || state.form?.saving || state.form?.problem?.kind === "unknown") return;
    changing = true;
    try {
      ask("config", { topic, subject, values: { [key]: value }, quiet: true });
      await save();
    } finally { changing = false; }
  }

  /** The version and role are those that the administrator saw. Personal exceptions are never written here. */
  async function switchRole(role, version, id, action) {
    const { permits, stale, view, open, form } = state;
    if (changing || stale || view !== "roles" || open !== role || permits?.version !== version || form?.saving || form?.problem?.kind === "unknown") return;
    const target = one(), thing = thingOf(permits, id);
    if (!target || locked(me, target, state.admins) || !thing || !admits(thing, target) || (thing.tool && thing.state !== "published")) return;
    const lines = permissionLines(permits, target, thing), line = lines.find(each => each.action === action);
    if (!line || line.invalid) return;
    // Turning off the first action removes all the active ones in one write. Turning it on gives only itself.
    const active = lines.filter(each => each.on), affected = line === lines[0] && line.on ? active : [line];
    let value = line.on ? null : "*";
    if (!line.on && thing.byClient) {
      // Only inherit a scope that is unambiguous and already shown. Never widen a named list to every client.
      if (!active.length || active.some(each => !same(each.value, active[0].value)) || state.has.clients !== "ready") {
        pick(id, { target, give: false, actions: [action] });
        return change({ scope: "some" });
      }
      value = active[0].value;
    }
    changing = true;
    try {
      ask("permit", { target, thing: id, actions: affected.map(each => each.action), changes: affected.map(each => permitChange(permits, target, thing, each.action, value)),
        taking: line.on, give: !line.on, title: `${thing.label}, ${target.label}`, quiet: true });
      await save();
    } finally { changing = false; }
  }

  function go(place) {
    const before = state.open;
    if (place.view === "settings" && !place.open) place = { view: homeOf(state.view === "settings" ? before : null), open: null };
    address.push(addressOf(place));
    set({ ...place, form: null, ...(place.view === state.view ? {} : { filter: "", done: null }), ...(place.open ? {} : { focus: { key: before, at: Date.now() } }) });
    readHere();
  }
  // A link to one of the former settings still opens its detail, even after its controls moved to a card.
  const topics = () => state.topics.filter(({ id }) => state.view === "settings" ||
    (state.view === "programs" && ["programs", "teamTools", "github", "jev"].includes(id)) ||
    (state.view === "agents" && ["connected", "agents", "tokens"].includes(id)));
  const one = (id = state.open) => (state.view === "people" ? state.people.find((person) => person.id === id) ?? agents().find((agent) => agent.id === id) : state.view === "roles" ? roles().find((role) => role.id === id) : topics().find((topic) => topic.id === id)) ?? null;
  const agents = () => (state.permits?.agentList ?? []).map((agent) => ({ kind: "agent", ...agent }));
  // The role of a guest comes by itself: nobody has it to change.
  const roles = () => state.roles.filter((role) => role.id !== "client").map((role) => ({ kind: "role", ...role, name: role.label, people: state.people.filter((person) => person.role === role.id && !["out", "failed"].includes(person.status)) }));

  // ── The form that is open, and doing what it says ──
  /** The mail to come in is sent once for each request: the same one goes again until the server says what it did with it. */
  const KEPT = (person) => "adopted:" + person.id;
  function requestOf(action, { person }) {
    if (action !== "adopted") return uuid();
    const own = kept.get(KEPT(person)) ?? uuid();
    kept.set(KEPT(person), own);
    return own;
  }
  function ask(action, input = {}) { set({ form: { action, ...input, problem: null, saving: false, request: requestOf(action, input) }, done: null }); }
  // Taking one client away from somebody who has forty is one tick: their list starts with the ones they have now.
  const change = (input) => set({ form: { ...state.form, ...(state.form.starts && input.scope === "some" ? { clients: state.clients.map((one) => one.id), starts: false } : {}), ...input, problem: null } });
  /** Changing starts from what there is now. Giving starts from nothing: only what somebody ticks is given. */
  function pick(thing, { target = state.form.target, give = state.form?.give ?? false, actions: fixed } = {}) {
    const own = thingOf(state.permits, thing), actions = own ? fixed ?? [own.actions[0]] : [], value = own ? valueOf(state.permits, target, own, actions[0]).value : [];
    const scope = value === "*" ? "all" : value.length || give ? (own?.byClient ? "some" : "all") : "none";
    const input = { target, give, thing, actions, scope, clients: give || value === "*" ? [] : value, starts: !give && thing === LIST && value === "*" };
    state.form?.action === "permit" && !state.form.quiet ? change(input) : ask("permit", input);
  }
  async function save() {
    const form = state.form;
    if (form.saving) return;
    const field = ACTIONS[form.action].missing?.(form, state);
    if (field) return set({ form: { ...form, problem: { kind: "missing", field } } });
    set({ form: { ...form, saving: true, problem: null } });
    const { undo, left } = ACTIONS[form.action], back = { undo: undo?.(form, state), left: left?.(form, state) };
    back.inherited = inheritedBy(back.undo);
    const result = await perform(send, form.action, { ...form, me, local, issuer: where.issuer }, state);
    if (form.action === "adopted" && !["unknown", "down", "login"].includes(result.problem?.kind)) kept.set(KEPT(form.person), null);
    if (!result.ok) {
      // Somebody was first: what there is now, with its version for the next try, and what was chosen stays.
      if (["changed", "already"].includes(result.problem.kind)) await load();
      if (!isOpen(form)) return unseen(form, back, result.problem);
      set({ form: { ...state.form, back, saving: false, problem: result.problem } });
      // Whether an agent has ended is in the list, and nobody has to ask for it.
      return form.action === "disconnect" && result.problem.kind === "unknown" ? check() : undefined;
    }
    if (form.action === "adopt") { set({ ...shut(form), adoption: result.results, adoptionBack: form.back }); return void await load(); }
    await done(form, back, result);
  }
  /** A question can be closed while it is being saved, and another one opened: the answer only touches its own. */
  const isOpen = (form) => state.form?.request === form.request, shut = (form) => (isOpen(form) ? { form: null } : {});
  // A handover receipt describes current access, including after a lost reply or a refused undo.
  function withReceipt(done, read) {
    const { form, note } = done;
    return form.receipt ? { ...done, form: { ...form, did: form.receipt(read, note) }, note: null } : done;
  }
  function completed(form, back, note = null, read = true) {
    return withReceipt({ action: form.action, form, ...back, note }, read);
  }
  /** It went wrong, or nobody knows, and its question is no longer there to say it: the bar below does. */
  async function unseen(form, back, problem) {
    const { read, sent, there } = problem.kind === "unknown" ? await look(form, back) : {};
    set({ done: there ? completed(form, back) : { action: form.action, form, undo: null, note: null, ...(sent ? {} : { failed: true, problem: read ? { kind: back.left ? "notDone" : "checked" } : problem }) } });
  }
  async function done(form, back, { body, note = null }) {
    const waited = isOpen(form);
    const read = form.receipt && await load();
    set({ ...shut(form), done: completed(form, back, note, read) });
    if (!form.receipt) await load();
    // Whoever has gone on to something else is not taken away from it.
    if (waited && !state.form && form.action === "invite" && body?.user_id) go({ view: "people", open: body.user_id });
    if (form.action === "token") await readTokens();
    if (form.action === "disconnect") await readConnected();
    if (form.action === "githubOff") { set({ github: { ...state.github, done: false, problem: null } }); await github.load(); }
    if (["cancelInvite", "off"].includes(form.action) && !state.form && state.open && !one()) go({ view: "people", open: null });
    if (state.view === "record") await readRecord();
  }
  /** Reads again what nobody knows whether it was saved. `sent`: the invitation that is there now. `there`: it was saved, because it is as this one left it. */
  async function look(form, { left } = {}) {
    const before = new Set(state.people.map((person) => person.id)), read = await reread(ACTIONS[form.action].needs);
    return { read, there: Boolean(read && left?.(state)), sent: form.action === "invite" ? state.people.find((person) => !before.has(person.id) && person.invite?.email === form.email.trim().toLowerCase()) : null };
  }
  const reread = async (needs) => (needs === "agents" ? readConnected() : needs === "github" ? github.load() : (await load()) && (!needs || state.has[needs] === "ready"));
  /** It is not known whether it was saved: it reads again, and the person sees what there is. Nothing is sent. */
  async function check() {
    const { form } = state;
    set({ form: { ...form, saving: true } });
    const { read, sent, there } = await look(form, form.back), problem = { kind: !read ? "unknown" : form.back?.left ? "notDone" : "checked" };
    if (there) return set({ ...shut(form), done: completed(form, form.back) });
    if (!isOpen(form)) return set({ done: { action: form.action, form, undo: null, note: null, ...(sent ? {} : { failed: true, problem }) } });
    if (sent) { set({ form: null, done: { action: "invite", form, undo: null } }); return go({ view: "people", open: sent.id }); }
    set({ form: { ...state.form, saving: false, problem } });
  }
  // Undoing a personal exception with null restores the current role. Check its scope too, even
  // when the exception itself has not changed. This also covers clients lent after a departure.
  function inheritedBy(undo) {
    const { people, permits } = state;
    return (undo?.[1].changes ?? []).filter(change => change.kind === "persona" && change.clients === null).map(({ user_id, app, action }) => {
      const person = people.find(one => one.id === user_id), thing = thingOf(permits, app);
      return person && thing?.byClient ? valueOf(permits, person, thing, action).role : null;
    });
  }
  /** Takes back what this person did, only while it is still as they left it: what somebody else decided later stays. */
  async function undo() {
    const before = state.done;
    if (!before?.undo) return;
    const [action, input] = before.undo, { needs } = ACTIONS[before.action], doing = { ...before, undo: null, problem: null };
    set({ done: doing });
    let fresh = await reread(needs);
    const end = (problem, more) => set({ done: { ...withReceipt(before, fresh), undo: more ? before.undo : null, problem } });
    if (!fresh) return end({ kind: "undoUnread" }, true);
    if (!before.left(state) || inheritedBy(before.undo).some((scope, i) => !same(scope, before.inherited[i]))) return end({ kind: "undoMoved" }, false);
    const result = await perform(send, action, { ...input, me, local }, state);
    if (result.ok) { if (state.done === doing) set({ done: null }); return void await load(); }
    if (["changed", "unknown"].includes(result.problem.kind)) fresh = await reread(needs);
    if (result.problem.kind === "changed") return end({ kind: "undoMoved" }, false);
    if (result.problem.kind === "unknown") return end({ kind: "undoUnknown" }, !fresh || before.left(state));
    end(result.problem, true);
  }

  /** The address changed under the page: Back, Forward, or a kept link pasted in the same tab. */
  function moved() {
    fromTab();
    const before = state.open;
    set({ ...placeOf(address.search()), form: null });
    if (before && !state.open) set({ focus: { key: before, at: Date.now() } });
    readHere();
  }
  return {
    start, go, topics, switchSetting, switchRole, ask, change, pick, save, check, undo, one, agents, roles, readRecord, readReads, readsKind, readTokens, readJev, github, programs, me, local, agentsDoor: state.agentsDoor, agentSince,
    readConnected, state: () => state, filter: (filter) => set({ filter }), closeForm: () => set({ form: null }), dismiss: () => set({ done: null }), forget: () => set({ adoption: null }),
    /** The list of this view, by groups, with what was written in the filter. */
    groups() { const rows = found([...state.people, ...agents()], state.filter), of = new Map(); for (const row of rows) { const id = groupOf(row, state.permits, !locked(me, row, state.admins)); of.set(id, [...(of.get(id) ?? []), row]); } return of; },
    /** What the open view lacks: `down`, what did not answer; `factor`, who comes in with it sees the invitations. */
    lacks: () => ({ down: state.missing.filter((id) => SHOWS[state.view].includes(id)), factor: state.view === "people" && [state.has.invites, state.has.adopted].includes("secondFactor") }),
    asks: (person) => (locked(me, person, state.admins) ? null : asks(person, state.permits)), locked: (target) => locked(me, target, state.admins), givable: () => givable(state.roles, me, state.admins), owners: () => state.people.filter((person) => person.owner).map((person) => person.name).filter(Boolean),
    /** Who has a client in an application that is not in their list. Without the list of clients nobody can be told which. */
    outside: () => (state.has.clients === "ready" ? outsideList(state.permits, roles(), state.people.filter((person) => !person.guest && !person.unknown && !person.waiting)) : []),
    may: (person) => mayDo(person, me, { admins: state.admins, ...Object.fromEntries(Object.entries(state.has).map(([id, kind]) => [id, kind === "ready"])), local }),
    href: (open, view = state.view) => addressOf({ view, open }),
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    moved, turned: () => { if (placeOfTab(address.hash())) moved(); },
  };
}
