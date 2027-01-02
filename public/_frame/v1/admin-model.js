// OikSys frame v1 · the rules of Administración: who there is, what each one can see and why, and what is sent to
// change it. No DOM, no requests and no text (tests/admin-model.test.mjs). A permission that cannot be read is a no.
import { isCompany } from "./known-topics.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, CLIENT = /^cl_[0-9a-hjkmnp-tv-z]{26}$/;
export const isUuid = (value) => typeof value === "string" && UUID.test(value);
const list = (value) => (Array.isArray(value) ? value : []);
const byName = (a, b) => a.name.localeCompare(b.name, "es") || String(a.id).localeCompare(String(b.id));
/** A name with an address in it is not shown. */
export const nameOf = (value) => (typeof value === "string" && value.trim() && !value.normalize("NFKC").includes("@") ? value.trim() : "");
export const same = (a, b) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a ?? null) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b ?? null);

// ── Where the page is ──
export const VIEWS = ["people", "programs", "agents", "roles", "record", "company"];
// Keep the old deep links to a setting. Its tab is now the page that holds it.
export const homeOf = (topic) => ["programs", "connected", "tokens", "agents"].includes(topic) ? "agents" : ["teamTools", "github", "jev"].includes(topic) ? "programs" : "roles";
const ASKED = { people: null, programs: "aplicaciones", agents: "agentes", roles: "puestos", record: "registro", settings: "ajustes", company: "empresa" };
/** The part of the record with what the agents read, as `open`: it is a list of its own, and no panel. */
export const READS = "agentes";
/** Of the open thing of the record: null, it is not the list of the agents; "", it is of every one; or the identifier of the one that is alone. */
export const agentIn = (open) => { const [list, id = ""] = String(open ?? "").split(":"); return list === READS && (!id || isUuid(id)) ? id : null; };
export function placeOf(search) {
  const params = new URLSearchParams(search);
  if (params.get("ver") === "ajustes") return { view: params.get("abre") ? "settings" : "roles", open: params.get("abre") || null };
  return { view: VIEWS.find((id) => ASKED[id] === params.get("ver")) ?? "people", open: params.get("abre") };
}
export function addressOf({ view, open }) {
  const params = new URLSearchParams();
  if (view === "settings" && !open) view = "roles";
  if (ASKED[view]) params.set("ver", ASKED[view]);
  if (open) params.set("abre", open);
  return params.size ? "?" + params : "?";
}
// The tabs of the page before this one: a kept link still leads to the same thing.
const TABS = { personas: ["people"], altas: ["people"], permisos: ["people"], acceso: ["roles"], registro: ["record"], ajustes: ["roles"], clientes: ["settings", "guests"], jev: ["settings", "jev"], agentes: ["settings", "connected"], adopcion: ["settings", "adoption"] };
export function placeOfTab(hash) { const [view, open = null] = TABS[String(hash ?? "").replace(/^#/, "")] ?? []; return view ? { view, open } : null; }

// ── What each application lets do ──
/** The clients that somebody sees: the limit of every other application. The server decides; this says the same, on time. */
export const LIST = "clientes";
/** What a permission covers: "*" (every client, or yes), a list of clients, or [] (nothing). */
const validValue = (value, app) => value === "*" || (Array.isArray(value) && value.every((id) => isUuid(id) || CLIENT.test(id)) && (app.byClient || !value.length));
export function permitsOf(body, { local = false, installed = [], clientsTitle, owners = new Map() } = {}) {
  if (body?.schema_version !== "oiksys.permisos.v1" || !Number.isInteger(body.version) || !Array.isArray(body.apps)) throw new Error("schema");
  const trees = [body.templates, body.exceptions, body.agent_grants], used = (id) => trees.some((tree) => Object.values(tree ?? {}).some((row) => row && Object.hasOwn(row, id)));
  const labels = body.action_labels ?? {};
  // A company without Plane has only some of the applications; what somebody already has stays in view. Every role starts
  // with the permission of the agents, so that one is there only where their door is open (`installed`).
  const apps = list(body.apps).filter((app) => typeof app?.id === "string" && typeof app.label === "string" && (!local || (app.id !== "mcp" && used(app.id)) || (app.id !== "plane" && (installed.includes(app.id) || Object.hasOwn(labels, app.id)))))
    // The list that is the limit of the others goes before them.
    .sort((a, b) => (b.id === LIST) - (a.id === LIST))
    .map((app) => ({ id: app.id, label: app.id === "clientes" && clientsTitle ? clientsTitle : app.label, byClient: app.por_cliente === true, roles: app.roles === undefined ? null : list(app.roles), names: labels[app.id] ?? {}, actions: list(body.app_actions?.[app.id] ?? body.actions).filter((action) => typeof action === "string"), agents: list(body.agent_apps).includes(app.id) }));
  const tools = list(body.herramientas).filter((tool) => typeof tool?.id === "string" && typeof tool.titulo === "string").map((tool) => ({ id: tool.id, label: tool.titulo, state: tool.state, tool: true, byClient: false, names: {}, actions: ["usar"] }));
  return { version: body.version, apps, tools, owners, start: body.team_default ?? {}, templates: body.templates ?? {}, exceptions: body.exceptions ?? {}, agents: body.agent_grants ?? {}, toolRoles: body.herramientas_roles ?? {}, toolPeople: body.herramientas_personas ?? {},
    invalid: new Set(list(body.invalid).map((one) => [one?.user_id ?? one?.role, one?.app, one?.action].join("|"))),
    agentList: list(body.agents).filter((agent) => typeof agent?.agent_id === "string" && typeof agent.name === "string").map((agent) => ({ id: agent.agent_id, name: agent.name, paused: agent.state === "paused" })) };
}
/** An installed application admits some roles. For any other, and for whoever has none, a permission of it gives nothing. */
export const admits = (thing, target) => target.kind === "agent" || !thing.roles || thing.roles.includes(target.kind === "role" ? target.id : target.role);
export const thingOf = (permits, id) => permits.apps.find((app) => app.id === id) ?? permits.tools.find((tool) => tool.id === id) ?? null;
const TREES = { person: ["exceptions", "toolPeople"], role: ["templates", "toolRoles"], agent: ["agents", null] };
/** What is written for this person, role or agent. `undefined`: nothing, so a person has what their role has. */
export function ownValue(permits, kind, id, thing, action) {
  const [apps, tools] = TREES[kind];
  if (thing.tool) { const value = tools ? permits[tools][id]?.[thing.id] : undefined; return value === undefined ? undefined : value === true ? "*" : []; }
  const value = permits[apps][id]?.[thing.id]?.[action];
  return value === undefined ? undefined : validValue(value, thing) ? value : [];
}
/** What holds now, and what their role gives. Somebody of the team without a role has what every role starts with. */
export function valueOf(permits, target, thing, action) {
  const own = ownValue(permits, target.kind, target.id, thing, action), start = () => { const value = permits.start[thing.id]?.[action]; return !target.guest && value !== undefined && validValue(value, thing) ? value : []; };
  const role = target.kind !== "person" ? [] : target.role ? ownValue(permits, "role", target.role, thing, action) ?? [] : thing.tool ? [] : start();
  return { own, role, value: own ?? role };
}
/** One switch per action. An unreadable entry gives nothing, even when the role would. */
const covers = (a, b) => a === "*" || (b !== "*" && b.every(id => a.includes(id)));

export function permissionLines(permits, one, thing) {
  return thing.actions.map(action => {
    const { own, value, role } = valueOf(permits, one, thing, action);
    const invalid = permits.invalid.has([one.id, thing.id, action].join("|")), now = invalid ? [] : value;
    return { action, own, value: now, role, invalid, on: Boolean(now.length), same: !invalid && same(now, role), more: covers(now, role), less: covers(role, now) };
  });
}

// A broken personal exception denies even if the role grants. A broken template matters
// only to the people who inherit it. Neither is repaired by handing somebody a client.
function unreadable(permits, target, app, action) {
  const broken = id => permits.invalid.has([id, app.id, action].join("|"));
  return broken(target.id) || (target.role && broken(target.role) && ownValue(permits, target.kind, target.id, app, action) === undefined);
}

/** What adding this client to the list would unlock. The list itself is the change, so look at
 * the independent actions before applying its limit. An exception can also deny a role action. */
export function actionsForClient(permits, target, id) {
  return permits.apps.flatMap(app => {
    if (!app.byClient || app.id === LIST || !admits(app, target)) return [];
    const actions = app.actions.filter(action => {
      if (unreadable(permits, target, app, action)) return false;
      const { value } = valueOf(permits, target, app, action);
      return value === "*" || value.some(each => (permits.owners.get(each) ?? each) === id);
    });
    return actions.length ? [{ app, actions }] : [];
  });
}

/** The recipient's own actions will apply with just the list. Only offer the difference
 * from the departed person's stored assignment, inside their list and the recipient's role. */
export function handoverOptions(permits, from, to, id) {
  const list = thingOf(permits, LIST), none = { base: [], extra: [] };
  if (!list || [from, to].some(one => one.kind !== "person" || one.guest || !one.role || unreadable(permits, one, list, "leer"))) return none;
  const sees = one => { const scope = listOf(permits, one); return scope === "*" || scope.includes(id); };
  if (!sees(from) || sees(to)) return none;
  const base = actionsForClient(permits, to, id);
  const extra = actionsForClient(permits, from, id).flatMap(({ app, actions }) => {
    if (!admits(app, to)) return [];
    const given = base.find(row => row.app === app);
    const missing = actions.filter(action => !given?.actions.includes(action) && !unreadable(permits, to, app, action));
    return missing.length ? [{ app, actions: missing }] : [];
  });
  return { base, extra };
}

/** One exception per person, application and action, even for several clients. Keep the
 * entire old scope (including inherited clients and old projects outside today's list). */
export function handoverChanges(permits, to, rows) {
  const additions = new Map();
  function add(app, action, id) {
    const key = [app.id, action].join("|");
    if (!additions.has(key)) additions.set(key, { app, action, ids: [] });
    additions.get(key).ids.push(id);
  }
  for (const { client, checked, extra } of rows) {
    add(thingOf(permits, LIST), "leer", client.id);
    if (checked) for (const { app, actions } of extra) for (const action of actions) add(app, action, client.id);
  }
  return [...additions.values()].map(({ app, action, ids }) =>
    permitChange(permits, to, app, action, union(valueOf(permits, to, app, action).value, ids)));
}

/** The list «Clientes» of a person or a role. An agent of the company has none: what it is given is its own. */
export function listOf(permits, target) { const thing = target.kind !== "agent" && thingOf(permits, LIST); return thing ? valueOf(permits, target, thing, "leer").value : "*"; }
/** Whether this person has a list of their own: a change of the one of their role does not reach them. */
export const ownsList = (permits, id) => permits.exceptions[id]?.[LIST]?.leer !== undefined;
export const followsRoleList = (permits, one) => one.kind === "person" && Boolean(one.role) && !ownsList(permits, one.id);
/** What is left of a permission inside the list. A project of Plane of no client known here is in no list, and stays. */
export function withinList({ owners }, value, limit) {
  if (limit === "*") return { value, outside: [] };
  if (value === "*") return { value: limit, outside: [] };
  const client = (id) => owners.get(id) ?? id, fits = (id) => limit.includes(client(id)) || !CLIENT.test(client(id));
  return { value: value.filter(fits), outside: value.filter((id) => !fits(id)) };
}
/** What the list does not let through of a permission: `empty`, all of it; `all`, «every client» is those of the list; `outside`, these ones. */
export function limitOf(permits, target, thing, value) {
  const scoped = thing.byClient && thing.id !== LIST && some(value);
  const limit = scoped ? listOf(permits, target) : "*", { value: left, outside } = withinList(permits, value, limit);
  // The template still decides what a new member gets. For the people already here
  // a personal list replaces it, so no single list describes the whole role.
  if (scoped && target.kind === "role" && target.people?.some(one => ownsList(permits, one.id))) return { value: left, kind: "each", clients: [] };
  return { value: left, kind: limit === "*" ? null : !limit.length ? "empty" : value === "*" ? "all" : outside.length ? "outside" : null, clients: limit === "*" ? [] : value === "*" ? limit : [...new Set(outside.map((id) => permits.owners.get(id) ?? id))] };
}
/**
 * Who has in an application a client that is not in their list, where it does not count: each role, and each person with
 * something of their own in one of the two. «Every client» is those of the list, so it only counts when the list is empty.
 */
export function outsideList(permits, roles, people) {
  if (!thingOf(permits, LIST)) return [];
  return [...roles, ...people].flatMap((one) => {
    const clients = new Set(), apps = new Set();
    for (const thing of permits.apps.filter((app) => app.byClient && app.id !== LIST && admits(app, one))) for (const action of thing.actions) {
      const { own, value } = valueOf(permits, one, thing, action), limit = limitOf(permits, one, thing, value);
      if ((one.kind === "person" && own === undefined && !ownsList(permits, one.id)) || !["empty", "outside"].includes(limit.kind)) continue;
      apps.add(thing.label);
      for (const id of value === "*" ? ["*"] : limit.clients) clients.add(id);
    }
    return clients.size ? [{ one, clients: clients.has("*") ? ["*"] : [...clients], apps: [...apps] }] : [];
  });
}
function seesClient(permits, one, thing, id) {
  if (unreadable(permits, one, thing, "leer")) return false;
  const { value } = valueOf(permits, one, thing, "leer");
  return value === "*" || value.some(each => (permits.owners.get(each) ?? each) === id);
}

/** A saved list alone cannot confirm a handover. Check the recipient and every client again. */
export function received({ permits, clients, has }, person, ids) {
  const thing = thingOf(permits, LIST);
  return Boolean(thing && has.clients === "ready" && person?.role && !person.guest && !person.unsure &&
    (person.status === "in" || (person.status === "plane" && person.plane?.active)) &&
    ids.every(id => clients.some(client => client.id === id) && seesClient(permits, person, thing, id)));
}

/**
 * The clients that only this person sees, apart from whoever administers: the ones that nobody would have without them, and who of the
 * team could be given them. Null while it is not known who administers or which clients there are: nothing is said then. Whoever has been
 * invited counts from that moment, as in `seen_by` of oiksys.context.v1. A permission that cannot be read gives nothing, and is not written over.
 */
export function onlyTheirs(permits, person, { people, clients, admins, ready }) {
  const thing = thingOf(permits, LIST), team = (one) => one.kind === "person" && !one.guest && !one.unknown && !one.waiting && Boolean(one.role);
  if (!thing || !admins || !ready) return null;
  const unread = (one) => unreadable(permits, one, thing, "leer"), sees = (one, id) => seesClient(permits, one, thing, id);
  const others = people.filter((one) => one.id !== person.id && team(one) && one.status !== "out"), rest = others.filter((one) => !administers(one, admins));
  const alone = team(person) && !administers(person, admins) ? clients.filter(({ id }) => sees(person, id) && !rest.some((one) => sees(one, id))) : [];
  return { clients: alone, people: rest.filter((one) => one.status !== "failed" && !unread(one)), admins: others.filter((one) => administers(one, admins) && alone.every(({ id }) => sees(one, id))) };
}
const some = (value) => value === "*" || value.length > 0;
export const union = (a, b) => (a === "*" || b === "*" ? "*" : [...new Set([...a, ...b])].sort());

/**
 * Everything somebody can see, by the reason: what was given to them, what comes with their role, and what was taken
 * away from them. A role and an agent only have what was given. `idle`: it is written, and it gives nothing, because the
 * application does not admit their role.
 */
export function reasons(permits, target) {
  const given = [], role = [], taken = [], idle = [];
  for (const thing of [...permits.apps.filter((app) => target.kind !== "agent" || app.agents), ...(target.kind === "agent" ? [] : permits.tools)]) for (const action of target.kind === "agent" ? ["leer"] : thing.actions) {
    const { own, role: theirs, value } = valueOf(permits, target, thing, action), line = { key: `${thing.id}|${action}`, thing, action, value, role: theirs, limit: limitOf(permits, target, thing, value), invalid: permits.invalid.has([target.id, thing.id, action].join("|")) };
    if (line.invalid) taken.push(line);
    else if (!admits(thing, target)) { if (own !== undefined && some(own)) idle.push(line); }
    else if (own === undefined) { if (some(theirs)) role.push(line); }
    else if (some(own)) given.push(line);
    // What their role does not give either is not something that was taken away.
    else if (target.kind === "person" && some(theirs)) taken.push(line);
  }
  return { given, role, taken, idle };
}
/** The applications by their name, once each: what the list says of a person. */
export const seen = ({ given, role }) => [...new Set([...given, ...role].filter((line) => some(line.limit.value)).map((line) => line.thing.label))];

/** Of each scoped application with named actions that a role gives something of: every action, also the ones it does not give. */
export function roleScopes(permits, id) {
  const role = { kind: "role", id };
  return permits.apps.filter(thing => thing.byClient && admits(thing, role) && Object.keys(thing.names).length)
    .map(thing => thing.actions.map(action => ({ thing, action, value: limitOf(permits, role, thing, valueOf(permits, role, thing, action).value).value })))
    .filter(scopes => scopes.some(({ value }) => value.length)).flat();
}

/** What the server is sent. For a person, the same as their role is «as their role»: it follows it from then on. */
export function permitChange(permits, target, thing, action, value) {
  const { role } = valueOf(permits, target, thing, action), who = { person: { kind: "persona", user_id: target.id }, role: { kind: "rol", role: target.id }, agent: { kind: "agente", agent_id: target.id } }[target.kind];
  const asRole = target.kind === "person" && same(value, role) && some(role), none = value === null || asRole || (target.kind !== "person" && !some(value)) || (target.kind === "person" && !some(value) && !some(role));
  const kept = none ? null : value;
  return thing.tool ? { ...who, herramienta: thing.id, action: "usar", permitido: kept === null ? null : kept === "*" } : { ...who, app: thing.id, action, clients: Array.isArray(kept) ? [...kept].sort() : kept };
}
/** How to go back to what there was before a change. */
export function permitBack(permits, target, thing, action) {
  const own = ownValue(permits, target.kind, target.id, thing, action), change = permitChange(permits, target, thing, action, null);
  if (own === undefined) return change;
  return thing.tool ? { ...change, permitido: own === "*" } : { ...change, clients: own };
}
export const changed = (permits, target, thing, action, value) => !same(permitBack(permits, target, thing, action), permitChange(permits, target, thing, action, value));

/** Whether this role administers. `admins`: the roles that do, or null when they could not be read. */
export const administers = (one, admins) => one.owner === true || one.manages === true || Boolean(admins?.includes(one.kind === "role" ? one.id : one.role));
/**
 * Only an owner decides about themselves, about another owner and about whoever administers, or about a role that does.
 * Without knowing which ones they are, only an owner changes anything.
 */
export const locked = (me, target, admins) => !me || (!me.owner && target.kind !== "agent" && (!admins || (target.kind === "role" ? target.id === me.role : target.id === me.id) || administers(target, admins)));
/** The roles that this person may give. */
export const givable = (roles, me, admins) => roles.filter((role) => role.id !== "client" && !locked(me, { kind: "role", id: role.id }, admins));

/** An invitation never opens a connection that the role has closed. */
export function invitationAgent({ agentsDoor, permits, roles, admins, has, stale }, { role, me, prepare }) {
  if (!agentsDoor || stale || has.invites !== "ready" || !givable(roles, me, admins).some(one => one.id === role)) return null;
  const agent = thingOf(permits, "mcp"), template = permits.templates[role]?.mcp;
  if (!agent?.actions.includes("editar") || !template || ["leer", "editar"].some(action => permits.invalid.has([role, "mcp", action].join("|")))) return null;
  if (template.leer !== "*") return { closed: true };
  if (template.editar === "*") return { inherited: true };
  return { choice: prepare === true ? { prepare: true, version: permits.version } : null };
}

/** Only offer the one active office the inviter can read, for a team role they may give. Use the same choice when sending. */
export function invitationOffice({ clients, revision, permits, roles, admins, has, stale }, { role, me, withOffice = true }) {
  if (stale || has.invites !== "ready" || has.clients !== "ready" || !Number.isSafeInteger(revision) || !givable(roles, me, admins).some(one => one.id === role)) return null;
  const offices = clients.filter(one => isCompany(one.name)), target = { kind: "person", ...me };
  if (offices.length !== 1) return null;
  const [{ id }] = offices;
  for (const app of [LIST, "context"]) {
    const thing = thingOf(permits, app);
    if (!thing || permits.invalid.has([role, app, "leer"].join("|")) || permits.invalid.has([me.id, app, "leer"].join("|"))) return null;
    const { value } = valueOf(permits, target, thing, "leer");
    if (value !== "*" && !value.some(each => (permits.owners.get(each) ?? each) === id)) return null;
  }
  return { id, read: withOffice, version: permits.version, revision };
}

/** The preview and the invitation use the same exceptions. Removing one from "*" keeps the others of today. */
export function officeChanges(template, { id, read }, active, owners) {
  const changes = [];
  for (const app of read ? [LIST, "context"] : [LIST]) {
    const before = template[app]?.leer ?? [];
    if (read === (before === "*" || before.some(each => (owners.get(each) ?? each) === id))) continue;
    const all = before === "*" ? active.map(one => one.id) : before;
    changes.push({ app, clients: read ? [...all, id] : all.filter(each => each !== id) });
  }
  return changes;
}

// ── People ──
const OPEN = new Set(["preparada", "enviando", "desconocida", "no_aplicada", "rechazada", "verificar_bff", "reactivada"]);
const BLOCKS = new Set(["preparada", "enviando", "desconocida", "no_aplicada", "rechazada"]);
const WAITING = new Set(["prepared", "pending", "sent", "resend_pending", "cancel_pending"]);
export const accountOf = (rows, id) => {
  const own = list(rows).filter((row) => row?.id === id && ["active", "disabled"].includes(row.status));
  return own.length ? { status: own[0].status, seen: own.some((row) => row.last_seen), seenAt: Math.max(...own.map((row) => row.last_seen ?? 0)) || null, links: own.filter((row) => typeof row.issuer === "string" && typeof row.subject === "string").map(({ issuer, subject, generation }) => ({ issuer, subject, generation: isUuid(generation) ? generation : null })) } : null;
};
/**
 * One row for each person, from everything that knows something of them. `answers`: the body of each source, or null
 * when it is not in this company or did not answer: what is not known is said, never supposed. `accounts: false`: the
 * company has no accounts of its own, so everybody comes in with Plane. `unread`: the company sends invitations and they
 * could not be read, so somebody who has not been seen to come in may be one of the invited (`unsure`).
 */
export function peopleOf(answers, { me, issuer = null, local = false, accounts: own = true, unread = false } = {}) {
  const users = list(answers.roles?.users).filter((user) => isUuid(user?.id) && typeof user.is_owner === "boolean" && typeof user.is_guest === "boolean" && !user.is_guest);
  const invites = new Map(), types = new Map(list(answers.membership?.people).map((row) => [row.user_id, row])), rows = new Map();
  for (const invite of list(answers.invites?.invitations)) if (!invites.has(invite.user_id)) invites.set(invite.user_id, invite);
  const plane = answers.plane?.plane ? new Map(list(answers.plane.plane.people).map((one) => [one.id, one])) : null;
  const add = (id, name, more) => {
    const invite = invites.get(id) ?? null, account = answers.accounts ? accountOf(answers.accounts.identities, id) : own ? undefined : null, adopted = list(answers.adopted?.people).find((one) => one.user_id === id) ?? null, departures = list(answers.departures?.bajas).filter((row) => row?.persona === id && OPEN.has(row.estado));
    // An invitation that was cancelled before anybody came in is not a person: the record keeps it.
    if (invite?.state === "cancelled" && account?.status === "disabled") return;
    const status = invite?.state === "rejected" ? "failed" : WAITING.has(invite?.state) ? "invited" : account === undefined ? "unknown" : account?.status === "disabled" ? "out" : adopted || more.waiting ? "waiting" : account?.links.length ? "in" : local ? "none" : "plane";
    const link = account?.links?.find((one) => one.issuer === issuer) ?? null, mine = id === me?.id;
    const whatsapp = list(answers.whatsapp?.people).find((one) => one.person_id === id) ?? null;
    const unsure = unread && !mine && !account?.seen && (["in", "none"].includes(status) || (status === "plane" && !plane?.get(id)?.active));
    rows.set(id, { kind: "person", id, name: nameOf(name), role: null, owner: false, manages: types.get(id)?.owner_only === true, guest: false, proposed: null, mine, status, seenAt: account?.seenAt ?? null, unsure, invite, link, departures, blocked: departures.some((row) => BLOCKS.has(row.estado)),
      required: list(answers.factor?.required_people).includes(id), type: types.get(id)?.member_type ?? null, plane: plane ? plane.get(id) ?? null : undefined,
      whatsapp: whatsapp?.state ? whatsapp : null, adopted, waiting: false, ...more });
  };
  for (const user of users) add(user.id, user.display_name, { role: typeof user.role === "string" ? user.role : null, owner: user.is_owner, manages: user.can_manage_roles === true || types.get(user.id)?.owner_only === true, proposed: typeof user.proposal?.proposed_role === "string" ? user.proposal.proposed_role : null });
  // The saved role is only for the question about coming back. It is never a guest's effective role.
  for (const guest of list(answers.guests?.clients)) if (isUuid(guest?.id)) add(guest.id, guest.display_name, { guest: true, storedRole: types.get(guest.id)?.stored_role });
  // Whoever has an account and has never come in is in no list of people: the accounts and those of Plane know them.
  const accounts = new Map(list(answers.accounts?.identities).map((row) => [row.id, row])), nameIn = (id) => nameOf(types.get(id)?.name) || planeName(plane?.get(id));
  for (const { user_id: id } of list(answers.adopted?.people)) if (isUuid(id) && !rows.has(id)) add(id, nameIn(id), { waiting: true });
  // Who has signed in and nobody has said whether they are of the team: they see nothing until then.
  for (const [id, row] of types) if (isUuid(id) && !rows.has(id)) {
    const account = accounts.get(id), unknown = row.member_type === null && (local || Boolean(account?.last_seen));
    if (unknown) add(id, row.name, { unknown: true, owner: row.is_owner === true });
    else if (!local && answers.guests && account?.status === "active") add(id, nameIn(id), { waiting: true, guest: row.member_type === "client" });
  }
  return [...rows.values()].sort(byName);
}
const planeName = (one) => nameOf(one?.display_name) || nameOf([one?.first_name, one?.last_name].filter(Boolean).join(" "));
/** Who is in Plane, working, and not here: nobody has let them in, or they have not come yet. */
export function onlyInPlane(body, people) {
  const known = new Set(people.map((one) => one.id));
  return list(body?.plane?.people).filter((one) => isUuid(one?.id) && one.active === true && !known.has(one.id)).map((one) => ({ id: one.id, name: planeName(one) })).sort(byName);
}
/** What somebody has to do about this person, or null. */
export function asks(person, permits) {
  if (person.status === "failed") return "failed";
  if (person.unknown) return "unknown";
  if (person.departures.length) return "departure";
  if (person.waiting) return null;
  if (!person.guest && !person.role && person.status !== "out") return "role";
  return permits && [...permits.invalid].some((key) => key.startsWith(person.id + "|")) ? "invalid" : null;
}
export const GROUPS = ["asks", "team", "invited", "guests", "agents", "out"];
/** `free`: this person may do something about them. What only an owner can do is not waiting for anybody else. */
export const groupOf = (one, permits, free = true) => (one.kind === "agent" ? "agents" : free && asks(one, permits) ? "asks" : one.status === "out" ? "out" : one.waiting || one.status === "invited" ? "invited" : one.guest ? "guests" : "team");
/** What may be done with a person. The server checks everything again: this only decides what is offered. */
export function mayDo(person, me, { admins, invites, accounts, factor, membership, whatsapp, adopted, departures, local }) {
  // Whoever has never come in is not in the server's list of people: there is no role nor permission to give them yet.
  const free = !locked(me, person, admins), other = free && !person.mine && !person.owner, team = !person.guest && !person.unknown && !person.waiting, waits = ["invited", "failed"].includes(person.status), comes = !person.waiting && ["in", "waiting"].includes(person.status), linked = comes || person.status === "out";
  // The role and the permissions of somebody without access can be changed too: before letting them in again.
  return { role: free && team, permit: free && team,
    off: other && accounts && comes, on: free && accounts && person.status === "out" && Boolean(person.link || local) && (local || departures), change: free,
    send: free && invites && person.invite?.state === "prepared", resend: free && invites && person.invite?.state === "sent" && person.status === "invited", retry: free && invites && person.invite?.retryable === true, cancel: free && invites && waits,
    // Whoever administers is always asked for it: there is nothing to require or to stop requiring.
    factor: free && factor && team && (linked || waits) && person.status !== "out" && !administers(person, admins), type: free && membership && (!person.owner || person.type !== "team"),
    link: free && accounts && !local && team && person.status === "plane", unlink: other && accounts && !local && Boolean(person.link?.generation) && comes,
    whatsapp: free && whatsapp && !local && team && !waits && person.status !== "out", adopted: free && adopted && Boolean(person.adopted) && person.adopted?.state !== "pending" };
}
export const found = (people, text) => { const plain = (value) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(), wanted = plain(text.trim()); return wanted ? people.filter((one) => plain(one.name).includes(wanted)) : people; };

// ── Roles, clients and settings ──
export const rolesOf = (body) => list(body?.roles).filter((role) => typeof role?.id === "string" && typeof role.label === "string").map(({ id, label }) => ({ id, label }));
/** The others the registry knows, by their identifier: a permission may still name them. */
export const archivedOf = (body) => new Map(list(body?.clients).filter((one) => one?.state !== "active" && nameOf(one?.name)).map(({ id, name }) => [id, nameOf(name)]));
export const clientsOf = (body) => list(body?.clients).filter((one) => CLIENT.test(one?.id ?? "") && one.state === "active" && nameOf(one.name)).map(({ id, name, created_at: since }) => ({ id, name, since: Date.parse(since) || null })).sort(byName);
/** The office stays in the grants and their editor. Only the client total shown for the role leaves it out. */
export const clientCount = (clients, limit) => clients.filter(({ id, name }) => !isCompany(name) && (limit === "*" || limit.includes(id))).length;
/** Which client each project of Plane is of: a permission given before can still name the project. */
export const ownersOf = (body) => new Map(list(body?.clients).flatMap((one) => list(one?.plane_history).map((project) => [project, one.id])));
/** How a client of a permission is called: by its name, as archived, or by its identifier. `unread`: the registry did not answer. */
export function clientNamed({ clients, archived, has, permits }, given) {
  const id = permits?.owners.get(given) ?? given, own = clients.find((one) => one.id === id);
  return own ? ["known", own.name] : archived.has(id) ? ["archived", archived.get(id)] : [has.clients === "ready" ? "other" : "unread", id.slice(0, 11)];
}
export const LEVELS = ["full", "partial", "none"];
export const levelOf = (access, role, section) => { const level = access?.access?.[role]?.[section]; return LEVELS.includes(level) ? level : "none"; };
export const settingOf = (config, key) => list(config?.settings).find((one) => one.key === key) ?? null;
/** The topics of Ajustes this company has, each with the settings it changes. */
export function topicsOf({ config, tokens, local, agents, connected = false, github = false }) {
  const topics = [["admins", ["administran.roles"]], ["factor", ["mfa.roles"]], ["guests", ["clientes.pueden_entrar", "personas.incluir_clientes"]], ["entry", ["entrada.un_boton"]], ["jev", ["jev.imagenes", "jev.fotogramas"]]];
  topics.push(["programs", list(config?.settings).filter(one => one.group === "agent_programs").map(one => one.key)]);
  return [...topics.map(([id, keys]) => ({ id, settings: keys.map((key) => settingOf(config, key)).filter(Boolean) })).filter((topic) => topic.settings.length),
    ...(["kept", "closed"].includes(config?.team_tools?.state) ? [{ id: "teamTools", settings: [], off: config.team_tools }] : []), ...(github ? [{ id: "github", settings: [] }] : []), ...(connected ? [{ id: "connected", settings: [] }] : []), ...(tokens ? [{ id: "tokens", settings: [] }] : []), ...(agents ? [{ id: "agents", settings: [], href: "/agentes/" }] : []), ...(local ? [] : [{ id: "adoption", settings: [] }])];
}
/** Only what is different is sent. */
export const settingChanges = (settings, draft) => Object.fromEntries(settings.filter((one) => Object.hasOwn(draft, one.key) && !same(one.value, draft[one.key])).map((one) => [one.key, draft[one.key]]));

// ── The agents of the people (oiksys.admin-agents.v1) ──
const RANK = ["none", "read", "write"];
/** What its person allowed it. Nothing goes beyond `mcp`, which the connector asks for on every call. */
export function agentMay({ areas, allow_delete: erase }) {
  const rank = (area) => RANK.indexOf(areas[area] ?? "none"), top = rank("mcp"), level = (area) => Math.min(rank(area), top);
  const apps = Object.keys(areas).filter((area) => area !== "mcp" && level(area) > 0), of = (wanted) => apps.filter((area) => area !== "context" && level(area) === wanted);
  // Of what is known of the clients it changes nothing: with that level it asks and drafts.
  return { top, alone: !apps.length, reads: of(1), writes: of(2), context: apps.includes("context") ? level("context") : 0, erases: erase === true && top === 2 && (!apps.length || of(2).length > 0) };
}
/** Everybody's. An answer that is not understood is an error, never «there are none». */
export function agentsOf(body) {
  if (body?.schema_version !== "oiksys.admin-agents.v1" || !Array.isArray(body.agents)) throw new Error("schema");
  const at = (seconds) => (Number.isSafeInteger(seconds) ? seconds * 1000 : null);
  return body.agents.map((one) => {
    if (!isUuid(one?.id) || typeof one.program !== "string" || typeof one.connected !== "boolean" || !isUuid(one.person?.id) || !one.areas) throw new Error("schema");
    return { id: one.id, program: one.program, connected: one.connected, person: { id: one.person.id, name: nameOf(one.person.display_name) }, verified: one.verified === true, goesTo: one.goes_to ?? null, since: at(one.created_at), last: at(one.last_used_at), ended: at(one.ended_at), by: one.ended_by ?? null, may: agentMay(one) };
  });
}

// ── Adoption of the accounts of Plane, from the plan of its kit: no addresses, only identifiers ──
const ISSUER = /^https:\/\/[a-z0-9.-]+(?::\d+)?\/[\x21-\x7e]*$/;
export function adoptionOf(text) {
  let plan;
  try { plan = JSON.parse(text); } catch { return null; }
  const links = plan?.schema === "oiksys-team.adopcion.v1" && /^[A-Za-z0-9._-]{1,64}$/.test(plan.ejecucion ?? "") ? list(plan.enlaces) : [], once = (key) => new Set(links.map(key)).size === links.length;
  const good = links.length > 0 && links.length <= 50 && links.every((one) => ISSUER.test(one?.issuer ?? "") && one.issuer.length <= 255 && typeof one.subject === "string" && one.subject.length > 0 && one.subject.length <= 255 && !/[\x00-\x1f@]/.test(one.subject) && isUuid(one.plane_user_id));
  return good && once((one) => one.plane_user_id) && once((one) => one.issuer + " " + one.subject) ? links.map(({ issuer, subject, plane_user_id }) => ({ issuer, subject, plane_user_id, ejecucion: plan.ejecucion })) : null;
}

// ── Jev: what it has spent, in whole nano-USD ──
export function jevOf(body) {
  if (body?.schema_version !== "oiksys.jev-lectura.v1") return null;
  const state = body.reciente === true && body.estado ? body.estado : null, row = (one, limit, of) => ({ id: one.id, of, spent: one.gastado_nano / 1e9, limit: limit / 1e9, used: limit > 0 ? one.gastado_nano / limit : one.gastado_nano > 0 ? 1 : 0, ceiling: of === "budget" && one.techo_nano != null ? one.techo_nano / 1e9 : null });
  return { at: typeof body.generado_en === "string" ? body.generado_en : null, hours: body.frescura_horas ?? 26, state, rows: state ? [...list(state.presupuestos).map((one) => row(one, one.limite_nano, "budget")), ...list(state.experimentos).map((one) => row(one, one.techo_nano, "trial"))] : [] };
}
