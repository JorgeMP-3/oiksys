// OikSys frame v1 · the rules of Administración: who there is, what each one can see and why, and what is sent to
// change it. No DOM, no requests and no text (tests/admin-model.test.mjs). A permission that cannot be read is a no.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, CLIENT = /^cl_[0-9a-hjkmnp-tv-z]{26}$/;
export const isUuid = (value) => typeof value === "string" && UUID.test(value);
const list = (value) => (Array.isArray(value) ? value : []);
const byName = (a, b) => a.name.localeCompare(b.name, "es") || String(a.id).localeCompare(String(b.id));
/** A name with an address in it is not shown. */
export const nameOf = (value) => (typeof value === "string" && value.trim() && !value.includes("@") ? value.trim() : "");
export const same = (a, b) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a ?? null) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b ?? null);

// ── Where the page is ──
export const VIEWS = ["people", "roles", "record", "settings"];
const ASKED = { people: null, roles: "puestos", record: "registro", settings: "ajustes" };
export function placeOf(search) {
  const params = new URLSearchParams(search);
  return { view: VIEWS.find((id) => ASKED[id] === params.get("ver")) ?? "people", open: params.get("abre") };
}
export function addressOf({ view, open }) {
  const params = new URLSearchParams();
  if (ASKED[view]) params.set("ver", ASKED[view]);
  if (open) params.set("abre", open);
  return params.size ? "?" + params : "?";
}
// The tabs of the page before this one: a kept link still leads to the same thing.
const TABS = { personas: ["people"], altas: ["people"], permisos: ["people"], acceso: ["roles"], registro: ["record"], ajustes: ["settings"], clientes: ["settings", "guests"], jev: ["settings", "jev"], adopcion: ["settings", "adoption"] };
export function placeOfTab(hash) { const [view, open = null] = TABS[String(hash ?? "").replace(/^#/, "")] ?? []; return view ? { view, open } : null; }

// ── What each application lets do ──
/** What a permission covers: "*" (every client, or yes), a list of clients, or [] (nothing). */
const validValue = (value, app) => value === "*" || (Array.isArray(value) && value.every((id) => isUuid(id) || CLIENT.test(id)) && (app.byClient || !value.length));
export function permitsOf(body, { local = false, installed = [], clientsTitle } = {}) {
  if (body?.schema_version !== "oiksys.permisos.v1" || !Number.isInteger(body.version) || !Array.isArray(body.apps)) throw new Error("schema");
  const trees = [body.templates, body.exceptions, body.agent_grants], used = (id) => trees.some((tree) => Object.values(tree ?? {}).some((row) => row && Object.hasOwn(row, id)));
  const labels = body.action_labels ?? {};
  // A company without Plane has only some of the applications; what somebody already has stays in view.
  const apps = list(body.apps).filter((app) => typeof app?.id === "string" && typeof app.label === "string" && (!local || used(app.id) || (app.id !== "plane" && (installed.includes(app.id) || Object.hasOwn(labels, app.id)))))
    .map((app) => ({ id: app.id, label: app.id === "clientes" && clientsTitle ? clientsTitle : app.label, byClient: app.por_cliente === true, roles: app.roles === undefined ? null : list(app.roles), names: labels[app.id] ?? {}, actions: list(body.app_actions?.[app.id] ?? body.actions).filter((action) => typeof action === "string"), agents: list(body.agent_apps).includes(app.id) }));
  const tools = list(body.herramientas).filter((tool) => typeof tool?.id === "string" && typeof tool.titulo === "string").map((tool) => ({ id: tool.id, label: tool.titulo, state: tool.state, tool: true, byClient: false, names: {}, actions: ["usar"] }));
  return { version: body.version, apps, tools, templates: body.templates ?? {}, exceptions: body.exceptions ?? {}, agents: body.agent_grants ?? {}, toolRoles: body.herramientas_roles ?? {}, toolPeople: body.herramientas_personas ?? {},
    invalid: new Set(list(body.invalid).map((one) => [one?.user_id, one?.app, one?.action].join("|"))),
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
/** What holds now, and what their role gives. */
export function valueOf(permits, target, thing, action) {
  const own = ownValue(permits, target.kind, target.id, thing, action), role = target.kind === "person" && target.role ? ownValue(permits, "role", target.role, thing, action) ?? [] : [];
  return { own, role, value: own ?? role };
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
    const { own, role: theirs, value } = valueOf(permits, target, thing, action), line = { key: `${thing.id}|${action}`, thing, action, value, role: theirs, invalid: permits.invalid.has([target.id, thing.id, action].join("|")) };
    if (line.invalid) taken.push(line);
    else if (!admits(thing, target)) { if (own !== undefined && some(own)) idle.push(line); }
    else if (own === undefined) { if (some(theirs)) role.push(line); }
    else if (some(own)) given.push(line);
    else if (target.kind === "person") taken.push(line);
  }
  return { given, role, taken, idle };
}
/** The applications by their name, once each: what the list says of a person. */
export const seen = ({ given, role }) => [...new Set([...given, ...role].map((line) => line.thing.label))];

/** In a role preview include each named action of a scoped application that admits it, even the ones the role cannot use. */
export function roleScopes(permits, id) {
  const role = { kind: "role", id };
  return permits.apps.filter(thing => thing.byClient && admits(thing, role) && Object.keys(thing.names).length)
    .flatMap(thing => thing.actions.map(action => ({ thing, action, value: valueOf(permits, role, thing, action).value })));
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

/** Nobody changes their own permissions, nor those of their own role, unless they own the portal or their role is admin. */
export const locked = (me, target) => !me || (!me.owner && (target.kind === "person" ? target.id === me.id : target.kind === "role" && me.role !== "admin" && target.id === me.role));

// ── People ──
const OPEN = new Set(["preparada", "enviando", "desconocida", "no_aplicada", "rechazada", "verificar_bff", "reactivada"]);
const BLOCKS = new Set(["preparada", "enviando", "desconocida", "no_aplicada", "rechazada"]);
const WAITING = new Set(["pending", "sent", "resend_pending", "cancel_pending"]);
export const accountOf = (rows, id) => {
  const own = list(rows).filter((row) => row?.id === id && ["active", "disabled"].includes(row.status));
  return own.length ? { status: own[0].status, seen: own.some((row) => row.last_seen), links: own.filter((row) => typeof row.issuer === "string" && typeof row.subject === "string").map(({ issuer, subject, generation }) => ({ issuer, subject, generation: isUuid(generation) ? generation : null })) } : null;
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
    rows.set(id, { kind: "person", id, name: nameOf(name), role: null, owner: false, guest: false, proposed: null, mine, status, unsure, invite, link, departures, blocked: departures.some((row) => BLOCKS.has(row.estado)),
      required: list(answers.factor?.required_people).includes(id), type: types.get(id)?.member_type ?? null, plane: plane ? plane.get(id) ?? null : undefined,
      whatsapp: whatsapp?.state ? whatsapp : null, adopted, waiting: false, ...more });
  };
  for (const user of users) add(user.id, user.display_name, { role: typeof user.role === "string" ? user.role : null, owner: user.is_owner, proposed: typeof user.proposal?.proposed_role === "string" ? user.proposal.proposed_role : null });
  for (const guest of list(answers.guests?.clients)) if (isUuid(guest?.id)) add(guest.id, guest.display_name, { guest: true });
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
export const groupOf = (one, permits) => (one.kind === "agent" ? "agents" : asks(one, permits) ? "asks" : one.status === "out" ? "out" : one.waiting || one.status === "invited" ? "invited" : one.guest ? "guests" : "team");
/** What may be done with a person. The server checks everything again: this only decides what is offered. */
export function mayDo(person, me, { invites, accounts, factor, membership, whatsapp, adopted, departures, local }) {
  // Whoever has never come in is not in the server's list of people: there is no role nor permission to give them yet.
  const other = Boolean(me) && !person.mine && !person.owner, team = !person.guest && !person.unknown && !person.waiting, waits = ["invited", "failed"].includes(person.status), comes = !person.waiting && ["in", "waiting"].includes(person.status), linked = comes || person.status === "out";
  // The role and the permissions of somebody without access can be changed too: before letting them in again.
  return { role: Boolean(me) && team && (!person.owner || me.owner), permit: team && !locked(me, person),
    off: other && accounts && comes && (local || departures) && !person.blocked, on: Boolean(me) && accounts && person.status === "out" && Boolean(person.link || local) && (local || departures),
    resend: Boolean(me) && invites && person.invite?.state === "sent" && person.status === "invited", retry: Boolean(me) && invites && person.invite?.retryable === true, cancel: Boolean(me) && invites && waits,
    factor: Boolean(me) && factor && team && (linked || waits) && person.status !== "out", type: Boolean(me) && membership && (!person.owner || person.type !== "team"),
    // Only an owner links the account of an owner: anybody else is refused.
    link: Boolean(me) && accounts && !local && team && person.status === "plane" && (!person.owner || me.owner), unlink: other && accounts && !local && Boolean(person.link?.generation) && comes,
    whatsapp: Boolean(me) && whatsapp && !local && team && !waits && person.status !== "out", adopted: Boolean(me) && adopted && Boolean(person.adopted) && person.adopted?.state !== "pending" };
}
/** Whoever has all of it in their name or, with `also`, in what else is known of them. */
export const found = (people, text, also = () => "") => { const plain = (value) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(), wanted = plain(text.trim()); return wanted ? people.filter((one) => plain(one.name).includes(wanted) || plain(also(one)).includes(wanted)) : people; };

// ── Roles, clients and settings ──
export const rolesOf = (body) => list(body?.roles).filter((role) => typeof role?.id === "string" && typeof role.label === "string").map(({ id, label }) => ({ id, label }));
/** The others the registry knows, by their identifier: a permission may still name them. */
export const archivedOf = (body) => new Map(list(body?.clients).filter((one) => one?.state !== "active" && nameOf(one?.name)).map(({ id, name }) => [id, nameOf(name)]));
export const clientsOf = (body) => list(body?.clients).filter((one) => CLIENT.test(one?.id ?? "") && one.state === "active" && nameOf(one.name)).map(({ id, name }) => ({ id, name })).sort(byName);
/** How a client of a permission is called: by its name, as archived, or by its identifier. `unread`: the registry did not answer. */
export function clientNamed({ clients, archived, has }, id) {
  const own = clients.find((one) => one.id === id);
  return own ? ["known", own.name] : archived.has(id) ? ["archived", archived.get(id)] : [has.clients === "ready" ? "other" : "unread", id.slice(0, 11)];
}
export const LEVELS = ["full", "partial", "none"];
export const levelOf = (access, role, section) => { const level = access?.access?.[role]?.[section]; return LEVELS.includes(level) ? level : "none"; };
export const settingOf = (config, key) => list(config?.settings).find((one) => one.key === key) ?? null;
/** The topics of Ajustes this company has, each with the settings it changes. */
export function topicsOf({ config, tokens, local, agents, company }) {
  const topics = [["admins", ["administran.roles"]], ["factor", ["mfa.roles"]], ["guests", ["clientes.pueden_entrar", "personas.incluir_clientes"]], ["entry", ["entrada.un_boton"]], ["jev", ["jev.imagenes", "jev.fotogramas"]]];
  return [{ id: "company", settings: [], ...(company ? { href: company } : { needs: true }) }, ...topics.map(([id, keys]) => ({ id, settings: keys.map((key) => settingOf(config, key)).filter(Boolean) })).filter((topic) => topic.settings.length),
    ...(tokens ? [{ id: "tokens", settings: [] }] : []), ...(agents ? [{ id: "agents", settings: [], href: "/agentes/" }] : []), ...(local ? [] : [{ id: "adoption", settings: [] }])];
}
/** Only what is different is sent. */
export const settingChanges = (settings, draft) => Object.fromEntries(settings.filter((one) => Object.hasOwn(draft, one.key) && !same(one.value, draft[one.key])).map((one) => [one.key, draft[one.key]]));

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
