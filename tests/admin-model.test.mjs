// Administración: who somebody is, what they can see and why, and what a change sends. Rules only, without a page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handoverOptions, handoverChanges, actionsForClient, addressOf, admits, adoptionOf, agentsOf, archivedOf, asks, clientCount, clientNamed, clientsOf, givable, groupOf, limitOf, listOf, locked, mayDo, officeChanges, onlyInPlane, onlyTheirs, outsideList, ownersOf, ownsList, peopleOf, permitBack, permitChange, permitsOf, placeOf, placeOfTab, reasons, received, roleScopes, seen, settingChanges, thingOf, topicsOf, valueOf, withinList } from "../public/_frame/v1/admin-model.js";
import A from "../public/_frame/v1/es-admin.js";
import { sentenceOf } from "../public/_frame/v1/admin-record.js";
import { ACTIONS, departureOf, perform, permitValues, whyNot } from "../public/_frame/v1/admin-actions.js";

const id = (n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`, client = (letter) => "cl_" + letter.repeat(26), ME = id(1), ANA = id(2), NEW = id(3);
const NORTH = client("a"), SOUTH = client("b");
const permitsWith = (exceptions) => permitsOf({
  schema_version: "oiksys.permisos.v1", version: 4, actions: ["leer", "editar", "borrar"], apps: [{ id: "crm", label: "CRM", por_cliente: true }, { id: "tableros", label: "Tableros", por_cliente: true }],
  templates: { studio: { crm: { leer: [NORTH] } } }, exceptions: { [ANA]: exceptions },
});
const ISSUER = "https://login.example/", all = { invites: true, accounts: true, factor: true, membership: true, whatsapp: true, adopted: true, departures: true, local: false };
const permits = permitsWith({ crm: { leer: [NORTH, SOUTH] }, tableros: { editar: [SOUTH] } });
const ana = { kind: "person", id: ANA, name: "Ana", role: "studio", status: "in", departures: [] };

test("the invitation preview and the server change only the lists needed for the office", () => {
  const project = id(7), owners = new Map([[project, NORTH]]), clients = [{ id: NORTH }, { id: SOUTH }];
  const changes = (read, listed, known) => officeChanges({ clientes: { leer: listed }, context: { leer: known } }, { id: NORTH, read }, clients, owners);
  assert.deepEqual(changes(true, [SOUTH], [project]), [{ app: "clientes", clients: [SOUTH, NORTH] }]);
  assert.deepEqual(changes(true, "*", [SOUTH]), [{ app: "context", clients: [SOUTH, NORTH] }]);
  assert.deepEqual(changes(false, "*", "*"), [{ app: "clientes", clients: [SOUTH] }]);
  assert.deepEqual(changes(false, [SOUTH], "*"), []);
});

test("what somebody sees says why: theirs, by their role, or taken away", () => {
  const why = reasons(permits, ana);
  assert.deepEqual(why.given.map((line) => [line.thing.id, line.action, line.value]), [["crm", "leer", [NORTH, SOUTH]], ["tableros", "editar", [SOUTH]]]);
  assert.deepEqual(why.role, []);
  assert.deepEqual(seen(why), ["CRM", "Tableros"]);
  const taken = reasons(permitsWith({ crm: { leer: [] } }), ana);
  assert.deepEqual(taken.taken.map((line) => line.thing.id), ["crm"]);
  assert.deepEqual(taken.given, []);
  // Nothing written: they have what their role has. Something that cannot be understood gives nothing.
  assert.deepEqual(reasons(permitsWith({}), ana).role.map((line) => line.value), [[NORTH]]);
  assert.deepEqual(reasons(permitsWith({ crm: { leer: "everything" } }), ana).given, []);
});

test("a permission that cannot be read is named where it is: in its role or in its person", () => {
  const body = { schema_version: "oiksys.permisos.v1", version: 4, actions: ["leer"], apps: [{ id: "crm", label: "CRM", por_cliente: true }], templates: { studio: {} }, exceptions: {} };
  const read = (invalid) => permitsOf({ ...body, invalid }), role = { kind: "role", id: "studio" }, named = (permits, one) => reasons(permits, one).taken.map((line) => [line.thing.id, line.invalid]);
  const ofRole = read([{ role: "studio", app: "crm", action: "leer" }]), ofAna = read([{ user_id: ANA, app: "crm", action: "leer" }]);
  assert.deepEqual([named(ofRole, role), named(ofRole, ana), asks(ana, ofRole)], [[["crm", true]], [], null]);
  assert.deepEqual([named(ofAna, role), named(ofAna, ana), asks(ana, ofAna)], [[], [["crm", true]], "invalid"]);
});

test("giving a permission adds what is ticked and nothing else", () => {
  const form = { target: ana, thing: "tableros", actions: ["editar"], scope: "some", clients: [NORTH], give: true };
  assert.deepEqual(permitValues(permits, form).map(({ action, value }) => [action, [...value].sort()]), [["editar", [NORTH, SOUTH]]]);
  const [, sent, method] = ACTIONS.permit.ask(form, { permits });
  assert.equal(method, "PUT");
  assert.deepEqual(sent, { version: 4, changes: [{ kind: "persona", user_id: ANA, app: "tableros", action: "editar", clients: [NORTH, SOUTH] }] });
});

test("the same as the role is kept as «like the role», and every change knows its way back", () => {
  const crm = thingOf(permits, "crm");
  assert.equal(permitChange(permits, ana, crm, "leer", [NORTH]).clients, null);
  assert.deepEqual(permitBack(permits, ana, crm, "leer").clients, [NORTH, SOUTH]);
  const take = { target: ana, thing: "crm", actions: ["leer"], changes: [permitChange(permits, ana, crm, "leer", null)] };
  assert.deepEqual(ACTIONS.permit.undo(take, { permits }), ["permit", { target: ana, changes: [permitBack(permits, ana, crm, "leer")] }]);
});

test("the people: who owns, who waits for a role, who has not come in and who lost their access", () => {
  const people = peopleOf({
    roles: { users: [{ id: ME, display_name: "Olga", role: "admin", is_owner: true, is_guest: false }, { id: ANA, display_name: "Ana", role: null, is_owner: false, is_guest: false }, { id: NEW, display_name: "Nora", role: "studio", is_owner: false, is_guest: false }, { id: id(4), display_name: "Iván", role: "studio", is_owner: false, is_guest: false }] },
    accounts: { identities: [{ id: ME, status: "active", issuer: "https://login.example/", subject: "1" }, { id: id(4), status: "disabled", issuer: "https://login.example/", subject: "4" }] },
    invites: { invitations: [{ id: id(5), user_id: NEW, state: "sent", email: "nora@ejemplo.example" }] },
  }, { me: { id: ME }, issuer: "https://login.example/", local: false });
  assert.deepEqual(people.map((one) => [one.name, one.status, groupOf(one, null)]), [["Ana", "plane", "asks"], ["Iván", "out", "out"], ["Nora", "invited", "invited"], ["Olga", "in", "team"]]);
  assert.equal(asks(people[0], null), "role");
  // Nobody takes away their own access nor that of the owner, whose account only another owner links.
  const titular = { ...people[0], owner: true }, links = (owner) => mayDo(titular, { id: ME, owner, role: "admin" }, { accounts: true, local: false }).link;
  assert.deepEqual([links(false), links(true)], [false, true]);
  assert.equal(mayDo(people[3], { id: ME, owner: true, role: "admin" }, { accounts: true, departures: true, local: false }).off, false);
});

test("somebody who came in a list and has not been written to is waiting, can be invited or taken away, and nothing else is offered of their invitation", () => {
  const of = (state) => peopleOf({
    roles: { users: [{ id: ANA, display_name: "Ana", role: "member", is_owner: false, is_guest: false }] }, accounts: { identities: [{ id: ANA, status: "active" }] },
    invites: { invitations: [{ id: id(5), user_id: ANA, state, email: "ana@ejemplo.example", retryable: false }] },
  }, { me: { id: ME }, local: true })[0], may = (state) => mayDo(of(state), { id: ME, owner: true, role: "admin" }, { ...all, local: true, admins: ["admin"] });
  assert.deepEqual([of("prepared").status, groupOf(of("prepared"), null), asks(of("prepared"), null)], ["invited", "invited", null]);
  const offered = ({ send, resend, retry, cancel, off, role, permit }) => ({ send, resend, retry, cancel, off, role, permit });
  assert.deepEqual(offered(may("prepared")), { send: true, resend: false, retry: false, cancel: true, off: false, role: true, permit: true });
  assert.deepEqual([may("sent").send, may("sent").resend, may("pending").send], [false, true, false]);
  assert.deepEqual(ACTIONS.send.ask({ person: of("prepared") }), ACTIONS.resend.ask({ person: of("prepared") }));
});

test("what did not answer is «not known», never «without an account»", () => {
  const [one] = peopleOf({ roles: { users: [{ id: ANA, display_name: "Ana", role: "studio", is_owner: false, is_guest: false }] }, accounts: null }, { me: { id: ME } });
  assert.equal(one.status, "unknown");
  assert.equal(one.plane, undefined);
});

test("without the invitations, whoever was never seen to come in is «not known», and nothing is taken from what can be done", () => {
  const user = (one, name) => ({ id: one, display_name: name, role: "studio", is_owner: false, is_guest: false }), account = (one, last_seen) => ({ id: one, status: "active", issuer: "https://login.example/", subject: name(one), generation: id(9), last_seen }), name = (one) => "s" + one[0];
  const answers = { roles: { users: [user(ME, "Olga"), user(ANA, "Ana"), user(NEW, "Nora"), user(id(4), "Hugo"), user(id(5), "Eva")] },
    accounts: { identities: [account(ME, null), account(ANA, 7), account(NEW, null)] }, plane: { plane: { people: [{ id: id(5), active: true }] } } };
  const of = (unread) => peopleOf(answers, { me: { id: ME }, issuer: "https://login.example/", unread });
  assert.deepEqual(of(true).filter((one) => one.unsure).map((one) => one.name), ["Hugo", "Nora"]);
  assert.deepEqual(of(false).filter((one) => one.unsure), []);
  const guessed = of(true).find((one) => one.name === "Nora");
  assert.equal(mayDo(guessed, { id: ME, owner: true, role: "admin" }, { accounts: true, departures: true, local: false }).off, true);
});

test("only an owner decides about themselves, about another owner, and about whoever administers or a role that does", () => {
  const admins = ["admin", "management"], paid = { id: ME, owner: false, role: "management" }, owner = { ...paid, owner: true };
  const person = (more) => ({ ...ana, ...more }), role = (id) => ({ kind: "role", id });
  const refused = [person({ id: ME }), person({ owner: true }), person({ role: "admin" }), person({ role: null, manages: true }), role("management"), role("admin")];
  assert.deepEqual(refused.map((target) => locked(paid, target, admins)), refused.map(() => true));
  assert.deepEqual([...refused, ana].map((target) => locked(owner, target, null)), [...refused, ana].map(() => false));
  assert.deepEqual([locked(paid, ana, admins), locked(paid, role("studio"), admins), locked(paid, { kind: "agent", id: "x" }, null)], [false, false, false]);
  // Without knowing which roles administer, only an owner changes anything. Without a person, nobody.
  assert.deepEqual([locked(paid, ana, null), locked(null, ana, admins)], [true, true]);
  const roles = ["admin", "management", "studio", "client"].map((id) => ({ id }));
  assert.deepEqual([paid, owner].map((me) => givable(roles, me, admins).map((one) => one.id)), [["studio"], ["admin", "management", "studio"]]);
  // Nothing is offered of whoever administers, and what the others may be asked for stays.
  const has = { ...all, admins }, protectedOne = person({ role: "admin", link: { issuer: ISSUER, generation: NEW }, whatsapp: null, invite: null });
  assert.deepEqual(Object.values(mayDo(protectedOne, paid, has)).filter(Boolean), []);
  assert.deepEqual([mayDo({ ...protectedOne, role: "studio" }, paid, has).off, mayDo(protectedOne, owner, has).off], [true, true]);
  // Whoever administers is always asked for a second factor: there is nothing to require.
  assert.deepEqual([mayDo(protectedOne, owner, has).factor, mayDo({ ...protectedOne, role: "studio" }, owner, has).factor], [false, true]);
  // What only an owner can do is not waiting for anybody else.
  assert.deepEqual([groupOf({ ...ana, status: "failed" }, null, false), groupOf({ ...ana, status: "failed" }, null)], ["team", "asks"]);
});

test("the settings of a company are the ones it has", () => {
  const config = { settings: [{ key: "administran.roles", type: "roles", value: ["admin"] }] };
  assert.deepEqual(topicsOf({ config, tokens: false, local: true, agents: false }).map((one) => one.id), ["admins"]);
  assert.deepEqual(settingChanges(config.settings, { "administran.roles": ["admin"] }), {});
});

test("the address leads to the same place, also from the tabs of the old page", () => {
  assert.deepEqual(placeOf(addressOf({ view: "roles", open: "studio" })), { view: "roles", open: "studio" });
  assert.equal(placeOfTab("#permisos").view, "people");
  assert.equal(placeOfTab("#registro").view, "record");
});

test("a plan of adoption that is not right does nothing", () => {
  assert.equal(adoptionOf("{"), null);
  const link = { issuer: "https://login.example/", subject: "a", plane_user_id: ANA };
  assert.equal(adoptionOf(JSON.stringify({ schema: "oiksys-team.adopcion.v1", ejecucion: "e1", enlaces: [link, link] })), null);
  assert.equal(adoptionOf(JSON.stringify({ schema: "oiksys-team.adopcion.v1", ejecucion: "e1", enlaces: [link] })).length, 1);
});

test("the reason of a refusal is read in both shapes of error", () => {
  assert.equal(whyNot(403, { error: "own_permissions" }).kind, "own");
  assert.equal(whyNot(403, { error: "agent_grant_out_of_scope" }).kind, "agentScope");
  assert.equal(whyNot(403, { error: { code: "mfa_required" } }).kind, "secondFactor");
  assert.deepEqual(whyNot(400, { error: { code: "invalid_invitation", field: "correo" } }), { kind: "invalid", field: "email" });
});

test("Administración uses the current menu title for the registry alone", () => {
  const body = { schema_version: "oiksys.permisos.v1", version: 1, apps: [{ id: "clientes", label: "Pacientes" }, { id: "citas", label: "Citas" }] };
  for (const clientsTitle of ["Animales", "Obras"]) {
    assert.deepEqual(permitsOf(body, { clientsTitle }).apps.map(app => app.label), [clientsTitle, "Citas"]);
  }
  assert.equal(permitsOf(body).apps[0].label, "Pacientes");
});

test("an invitation describes the current scope of every named action, including those withheld", () => {
  const permits = permitsOf({ schema_version: "oiksys.permisos.v1", version: 1,
    apps: [{ id: "visits", label: "Visitas", por_cliente: true }],
    app_actions: { visits: ["leer", "notes"] }, action_labels: { visits: { leer: "Ver citas", notes: "Ver notas" } },
    templates: { assistant: { visits: { leer: [NORTH] } } },
  });
  const scopes = () => roleScopes(permits, "assistant").map(({ action, value }) => [action, value]);
  assert.deepEqual(scopes(), [["leer", [NORTH]], ["notes", []]]);
  permits.templates.assistant.visits = { leer: "*", notes: [SOUTH] };
  assert.deepEqual(scopes(), [["leer", "*"], ["notes", [SOUTH]]]);
  permits.templates.assistant.visits = {};
  assert.deepEqual(scopes(), [], "of what a role gives nothing of there is nothing to say");
});

test("a permission of an application that does not admit the role gives nothing, and the page says so", () => {
  const permits = permitsOf({ schema_version: "oiksys.permisos.v1", version: 1,
    apps: [{ id: "deadlines", label: "Plazos", por_cliente: true, roles: ["advisor"] }, { id: "crm", label: "CRM", por_cliente: true }],
    app_actions: { deadlines: ["leer", "done"], crm: ["leer"] }, action_labels: { deadlines: { leer: "Ver plazos", done: "Marcar hechos" } },
    templates: { advisor: { deadlines: { leer: "*" } }, trainee: { deadlines: { leer: "*" }, crm: { leer: "*" } } },
    exceptions: { [ANA]: { deadlines: { done: [NORTH] } } },
  });
  const [deadlines, crm] = permits.apps, role = (id) => ({ kind: "role", id }), person = (id) => ({ ...ana, role: id });
  // What is said before inviting somebody is what the server will do.
  assert.deepEqual(seen(reasons(permits, role("trainee"))), ["CRM"]);
  assert.deepEqual(roleScopes(permits, "trainee"), []);
  assert.deepEqual(seen(reasons(permits, role("advisor"))), ["Plazos"]);
  assert.deepEqual(roleScopes(permits, "advisor").map(({ action, value }) => [action, value]), [["leer", "*"], ["done", []]]);
  // What was already saved is still there to be taken away.
  assert.deepEqual(reasons(permits, role("trainee")).idle.map((line) => [line.thing.id, line.action]), [["deadlines", "leer"]]);
  for (const id of ["trainee", null]) {
    const why = reasons(permits, person(id));
    assert.deepEqual([seen(why), why.taken, why.idle.map((line) => line.action)], [id ? ["CRM"] : [], [], ["done"]]);
  }
  assert.deepEqual(permitChange(permits, person("trainee"), deadlines, "done", null), { kind: "persona", user_id: ANA, app: "deadlines", action: "done", clients: null });
  const works = reasons(permits, person("advisor"));
  assert.deepEqual([works.role, works.given, works.idle].map((lines) => lines.map((line) => line.action)), [["leer"], ["done"], []]);
  // An agent has no role, and an application of the product admits them all.
  assert.deepEqual([admits(deadlines, { kind: "agent", id: "ag" }), admits(crm, person(null)), admits(deadlines, person(null))], [true, true, false]);
});

const known = (...rest) => ({ users: [{ id: ME, display_name: "Olga", role: "admin", is_owner: true, is_guest: false }, ...rest] });
const agency = { me: { id: ME }, issuer: ISSUER, local: false }, boss = { id: ME, owner: true, role: "admin" };
test("whoever has an account and has never come in is in the list, with the mail to come in ready to be sent again", () => {
  const people = peopleOf({ roles: known(), guests: { clients: [] }, accounts: { identities: [{ id: ANA, status: "active", issuer: ISSUER, subject: "2", last_seen: null }] },
    adopted: { people: [{ user_id: ANA, state: "ready", request_id: null }] }, plane: { plane: { people: [{ id: ANA, display_name: null, first_name: "Ana", last_name: "Ruiz", role: "member", active: true }] } } }, agency);
  const one = people.find((person) => person.id === ANA), may = mayDo(one, boss, all);
  assert.deepEqual([one.name, one.status, asks(one, null), groupOf(one, null)], ["Ana Ruiz", "waiting", null, "invited"]);
  // The server has nobody with this name to give a role or a permission to.
  assert.deepEqual([may.adopted, may.role, may.permit, may.off, may.factor], [true, false, false, false, false]);
  // Somebody who came in with Plane and has not used the new account yet is of the team, with everything that can be done.
  const [bea] = peopleOf({ roles: { users: [{ id: ANA, display_name: "Bea", role: "studio", is_owner: false, is_guest: false }] }, accounts: { identities: [{ id: ANA, status: "active", issuer: ISSUER, subject: "2" }] }, adopted: { people: [{ user_id: ANA, state: "sent" }] } }, agency), does = mayDo(bea, boss, all);
  assert.deepEqual([bea.status, groupOf(bea, null), does.adopted, does.role, does.off], ["waiting", "team", true, true, true]);
});

test("the role shown before a guest returns grants them nothing while they are outside", () => {
  const [guest] = peopleOf({ guests: { clients: [{ id: ANA, display_name: "Ana" }] },
    membership: { people: [{ user_id: ANA, member_type: "client", stored_role: "studio" }] } }, agency);
  assert.deepEqual([guest.storedRole, guest.role, mayDo(guest, boss, all).permit], ["studio", null, false]);
  assert.deepEqual(listOf(listed(), guest), []);
});

test("who has come in and nobody has said where they are from waits for somebody to say it, with Plane too", () => {
  const read = { roles: known(), guests: { clients: [] }, accounts: { identities: [{ id: ANA, status: "active", issuer: ISSUER, subject: "2", last_seen: 5 }, { id: NEW, status: "disabled" }] }, membership: { people: [{ user_id: ANA, name: "Ana", is_owner: false, member_type: null }, { user_id: NEW, name: "", member_type: null }] } };
  assert.deepEqual(peopleOf(read, agency).map((one) => [one.name, asks(one, null)]), [["Ana", "unknown"], ["Olga", null]]);
  // An owner who is not classified can only be of the team, and somebody has to be able to say it.
  const owner = { ...peopleOf(read, agency)[0], owner: true, type: null };
  assert.deepEqual([mayDo(owner, boss, all).type, mayDo({ ...owner, type: "team" }, boss, all).type], [true, false]);
});

test("who works in Plane and is not here is said by name, and who left Plane is not", () => {
  const plane = { plane: { people: [{ id: ME, display_name: "Olga", active: true }, { id: ANA, display_name: "Ana", active: true }, { id: NEW, display_name: "Nora", active: false }] } };
  assert.deepEqual(onlyInPlane(plane, peopleOf({ roles: known() }, agency)).map((one) => one.name), ["Ana"]);
  assert.deepEqual(onlyInPlane(null, []), []);
});

test("without accounts of its own everybody comes in with Plane: that is known, not a service that does not answer", () => {
  assert.equal(peopleOf({ roles: known(), accounts: null }, { ...agency, accounts: false })[0].status, "plane");
});

test("what somebody without access will have is changed before they come back", () => {
  const may = mayDo({ ...ana, status: "out", link: { issuer: ISSUER } }, boss, all);
  assert.deepEqual([may.role, may.permit, may.on, may.off], [true, true, true, false]);
});

test("role totals leave out the office by its exact name, while it remains available to grant", () => {
  const clients = clientsOf({ clients: [NORTH, SOUTH, client("c")].map((id, i) => ({ id, name: ["La oficina", "La Oficina", "La oficina del barrio"][i], state: "active" })) });
  assert.equal(clients.length, 3);
  assert.equal(clientCount(clients, "*"), 2);
  assert.equal(clientCount(clients, [NORTH, SOUTH]), 1);
  assert.equal(clientCount(clients, [NORTH]), 0);
});

test("a client of a permission has its name, says it is archived, and is never invented", () => {
  const body = { clients: [{ id: NORTH, name: "Norte", state: "active" }, { id: SOUTH, name: "Sur", state: "archived" }] }, other = client("c");
  const read = { clients: clientsOf(body), archived: archivedOf(body), has: { clients: "ready" } };
  assert.deepEqual([NORTH, SOUTH, other].map((id) => clientNamed(read, id)), [["known", "Norte"], ["archived", "Sur"], ["other", other.slice(0, 11)]]);
  assert.equal(clientNamed({ clients: [], archived: archivedOf(null), has: { clients: "down" } }, NORTH)[0], "unread");
});

test("without the list of clients a permission by client is not given, and one that is there can be taken away", () => {
  const form = { target: ana, thing: "tableros", actions: ["editar"], scope: "all", clients: [], give: true };
  assert.equal(ACTIONS.permit.missing(form, { permits, has: { clients: "down" } }), "registry");
  assert.equal(ACTIONS.permit.missing(form, { permits, has: { clients: "ready" } }), null);
  assert.equal(ACTIONS.permit.missing({ target: ana, changes: [{}] }, { permits, has: { clients: "down" } }), null);
});

test("every setting of the server has its place in Ajustes", async () => {
  const { descriptor } = await import("../src/admin-settings.mjs"), { MATRIX } = await import("../src/installation-roles.mjs"), settings = descriptor(MATRIX);
  assert.deepEqual(topicsOf({ config: { settings }, tokens: true, local: false, agents: true }).flatMap((topic) => topic.settings.map((one) => one.key)).sort(), settings.map((one) => one.key).sort());
});

test("how the leaving of somebody has ended is said, and that an account was already theirs", async () => {
  assert.deepEqual([{ estado: "hecha", resultado: "aplicada" }, { estado: "reactivada", resultado: "vinculo_cambiado" }, { estado: "rechazada", resultado: "conflicto_clave" }, { estado: "reactivada" }].map(departureOf), ["hecha", "moved", "clash", "reactivada"]);
  const answer = (body) => async () => ({ status: 200, body });
  assert.equal((await perform(answer({ baja: { estado: "cancelada" } }), "departure", { row: { id: "x", estado: "rechazada" }, me: boss }, {})).note, "cancelada");
  const link = { person: ana, subject: ANA, issuer: ISSUER };
  assert.deepEqual([(await perform(answer({ resultado: { id: ANA, created: false } }), "link", link, {})).note, (await perform(answer({ resultado: { id: ANA, created: true } }), "link", link, {})).note], ["already", null]);
});

const PROJECT = id(6), OTHER = id(7), EAST = client("c");
const listed = (more = {}) => permitsOf({ schema_version: "oiksys.permisos.v1", version: 1, actions: ["leer", "editar", "borrar"], app_actions: { clientes: ["leer"] },
  apps: [{ id: "crm", label: "CRM", por_cliente: true }, { id: "tableros", label: "Tableros", por_cliente: true }, { id: "clientes", label: "Clientes", por_cliente: true }, { id: "mcp", label: "Agentes", por_cliente: false }],
  templates: { studio: { clientes: { leer: [NORTH, SOUTH] }, crm: { leer: "*" } } }, team_default: { mcp: { leer: "*" } }, ...more }, { owners: new Map([[PROJECT, NORTH]]) });

test("the list «Clientes» is the limit of the others, and the page says it as the server does", () => {
  const read = listed({ exceptions: { [ANA]: { tableros: { leer: [SOUTH, EAST, PROJECT, OTHER] } } } }), [list, crm, boards] = read.apps, own = (value) => withinList(read, value, listOf(read, ana));
  assert.equal(list.id, "clientes", "the limit goes before what it limits");
  assert.deepEqual([listOf(read, ana), listOf(read, { ...ana, role: null }), listOf(read, { kind: "role", id: "paid" }), listOf(read, { kind: "agent", id: "x" })], [[NORTH, SOUTH], [], [], "*"]);
  // A project of a client of the list goes in with it. One of nobody known is in no list, and goes on where it was given.
  assert.deepEqual(own([SOUTH, EAST, PROJECT, OTHER]), { value: [SOUTH, PROJECT, OTHER], outside: [EAST] });
  assert.deepEqual([own("*"), withinList(read, [EAST], "*"), withinList(read, [PROJECT], [SOUTH])], [{ value: [NORTH, SOUTH], outside: [] }, { value: [EAST], outside: [] }, { value: [], outside: [PROJECT] }]);
  assert.deepEqual(limitOf(read, ana, crm, "*"), { value: [NORTH, SOUTH], kind: "all", clients: [NORTH, SOUTH] });
  assert.deepEqual(limitOf(read, ana, boards, [SOUTH, EAST]), { value: [SOUTH], kind: "outside", clients: [EAST] });
  assert.equal(limitOf(read, { ...ana, role: null }, crm, "*").kind, "empty");
  assert.equal(limitOf(read, ana, list, [EAST]).kind, null, "the list does not limit itself");
  // An application that gives none of its clients is not one that somebody sees.
  assert.deepEqual(seen(reasons(listed({ templates: { studio: { crm: { leer: "*" } } } }), ana)), []);
  assert.deepEqual([...ownersOf({ clients: [{ id: NORTH, plane_history: [PROJECT] }, { id: SOUTH }] })], [[PROJECT, NORTH]]);
  assert.equal(clientNamed({ clients: [{ id: NORTH, name: "Norte" }], archived: new Map(), has: { clients: "ready" }, permits: read }, PROJECT)[1], "Norte");
});

test("a role with personal lists describes each person's scope without giving a new member their clients", () => {
  for (const id of ["studio", "admin"]) {
    const role = { kind: "role", id, people: [{ ...ana, role: id }] };
    const read = listed({ templates: { [id]: { crm: { leer: "*" } } }, exceptions: { [ANA]: { clientes: { leer: [NORTH] } } } });
    const [list, crm, , agent] = read.apps;
    assert.equal(limitOf(read, role, crm, "*").kind, "each");
    assert.equal(limitOf(read, role, crm, [NORTH]).kind, "each");
    assert.equal(limitOf(read, role, list, "*").kind, null);
    assert.equal(limitOf(read, role, agent, "*").kind, null);
    assert.deepEqual(limitOf(read, role.people[0], crm, "*").value, [NORTH]);
    assert.deepEqual(outsideList(read, [role], role.people), []);
    assert.deepEqual(limitOf(read, { kind: "role", id }, crm, "*"), { kind: "empty", value: [], clients: [] });
  }
});

test("who has a client outside their list is named, once: the role, and each person with something of their own", () => {
  const templates = { studio: { clientes: { leer: [NORTH] }, tableros: { leer: [NORTH, SOUTH] }, crm: { leer: "*" } } }, role = { kind: "role", id: "studio" }, bea = { ...ana, id: NEW, name: "Bea" };
  const who = (exceptions, over = templates) => outsideList(listed({ templates: over, exceptions }), [role], [ana, bea]).map(({ one, clients, apps }) => [one.id, clients, apps]);
  const own = { [NEW]: { crm: { leer: [EAST, PROJECT], editar: [EAST] } } }, first = ["studio", [SOUTH], ["Tableros"]];
  // Ana has what her role has, so she is not repeated. «Every client» names nobody.
  assert.deepEqual(who(own), [first, [NEW, [EAST], ["CRM"]]]);
  assert.deepEqual(who({ [ANA]: { clientes: { leer: [EAST] } } })[1], [ANA, [NORTH, SOUTH], ["Tableros"]]);
  assert.deepEqual(who({ [ANA]: { clientes: { leer: [] } } })[1], [ANA, ["*"], ["CRM", "Tableros"]]);
  assert.deepEqual(who(own, { studio: { ...templates.studio, clientes: { leer: "*" } } }), []);
  assert.deepEqual([ANA, NEW].map((one) => ownsList(listed({ exceptions: { [ANA]: { clientes: { leer: [] } } } }), one)), [true, false]);
});

test("a role that gives nothing of an application has nothing taken away from it", () => {
  assert.deepEqual(reasons(permitsWith({ tableros: { leer: [] } }), ana).taken, []);
});

test("the permission of the agents is there only where their door is open, and somebody without a role starts with it", () => {
  const body = { schema_version: "oiksys.permisos.v1", version: 1, actions: ["leer"], apps: [{ id: "mcp", label: "Agentes", por_cliente: false }, { id: "crm", label: "CRM", por_cliente: true }], templates: { studio: { mcp: { leer: "*" }, crm: { leer: "*" } } }, team_default: { mcp: { leer: "*" } } };
  const apps = (installed, local = true) => permitsOf(body, { local, installed }).apps.map((app) => app.id);
  assert.deepEqual([apps([]), apps(["mcp"]), apps([], false)], [["crm"], ["mcp", "crm"], ["mcp", "crm"]]);
  const read = permitsOf(body), [mcp] = read.apps, nobody = { ...ana, role: null };
  assert.deepEqual([valueOf(read, nobody, mcp, "leer").value, valueOf(read, { ...nobody, guest: true }, mcp, "leer").value], ["*", []]);
  assert.deepEqual(permitChange(read, nobody, mcp, "leer", []).clients, [], "taking it away is something of their own");
});

test("the agents of the people: what each one may do goes no further than `mcp`, and an answer that is not understood is an error", () => {
  const none = { plane: "none", anuncios: "none", crm: "none", tableros: "none", mcp: "none" };
  const one = { id: ANA, program: "Codex", verified: false, goes_to: null, areas: { ...none, mcp: "read" }, allow_delete: false, created_at: 1_800_000_000, last_used_at: null, connected: false, ended_at: null, ended_by: "access", person: { id: ANA, display_name: "", active: false } };
  const read = (agents) => agentsOf({ schema_version: "oiksys.admin-agents.v1", agents }), may = (areas, allow_delete = false) => A.connected.may(read([{ ...one, areas: { ...none, ...areas }, allow_delete }])[0].may);
  assert.deepEqual([may({}), may({ plane: "write" }), may({ mcp: "read" }), may({ mcp: "read" }, true), may({ mcp: "write" }), may({ mcp: "write" }, true)],
    ["No puede hacer nada", "No puede hacer nada", "Solo lee", "Solo lee", "Lee y cambia", "Lee, cambia y borra"]);
  assert.equal(may({ plane: "read", anuncios: "write", crm: "read", mcp: "write" }, true), "Lee Plane y CRM; lee, cambia y borra en Anuncios");
  assert.equal(may({ plane: "write", mcp: "read" }, true), "Lee Plane");
  assert.equal(may({ context: "read", mcp: "read" }), "Lee lo que sabemos");
  assert.equal(may({ context: "write", plane: "write", crm: "read", mcp: "write" }), "Lee CRM; lee y cambia Plane; lee lo que sabemos y prepara preguntas y respuestas");
  assert.deepEqual([read([]), read([one])[0].since, read([one])[0].last, read([one])[0].person.name], [[], 1_800_000_000_000, null, ""]);
  for (const wrong of [null, {}, { schema_version: "oiksys.admin-agents.v1" }, { schema_version: "oiksys.bff-agents.v1", agents: [] }]) assert.throws(() => agentsOf(wrong));
  for (const change of [{ connected: undefined }, { person: null }, { program: 7 }, { id: "x" }, { areas: null }]) assert.throws(() => read([{ ...one, ...change }]), JSON.stringify(change));
});

test("an agent is disconnected when the server says so, and nobody knows when its connector does not answer", async () => {
  const end = (status, body) => perform(async () => ({ status, body }), "disconnect", { agent: { id: ANA } }, {});
  assert.equal((await end(200, { agent: { id: ANA, connected: false } })).ok, true);
  assert.deepEqual([(await end(503, { error: { code: "agents_unavailable" } })).problem.kind, (await end(200, {})).problem.kind, (await end(403, {})).problem.kind], ["unknown", "unknown", "denied"]);
});

test("a list that is too long says how long it may be", () => {
  assert.deepEqual([whyNot(400, { error: "too_many_clients", max: 1000 }), whyNot(413, null)], [{ kind: "tooMany", max: 1000 }, { kind: "tooBig" }]);
  assert.match(A.problems.tooMany(1000), /hasta 1000 clientes/);
});

test("the record says what the update wrote and what was done with the agents", () => {
  const read = { permits: listed(), who: (one, nobody) => one?.display_name || nobody, roleName: (role) => role, scope: (thing, value) => (value.length ? "de Norte" : ""), verb: (thing, action) => action };
  assert.deepEqual(sentenceOf({ kind: "permiso", action: "permission_changed", actor: { id: "bff:clients-list", display_name: null }, target: null, scope: "rol", role: "studio", app: "clientes", operation: "leer", before: null, after: [NORTH] }, read), { text: "La actualización del portal cambió lo que el puesto studio puede leer en Clientes", detail: "Antes, nada. Ahora, de Norte" });
  assert.equal(sentenceOf({ kind: "agente", action: "agent_ended", program: "Codex", actor: { id: ME, display_name: "Olga" }, target: { id: ANA, display_name: "Ana" } }, read).text, "Olga desconectó «Codex», el agente de Ana");
});

test("the program and agent tabs have their own addresses and keep old settings links", () => {
  for (const [view, query, open] of [["programs", "aplicaciones", "programs"], ["agents", "agentes", "connected"], ["settings", "ajustes", "connected"]]) {
    const url = "?ver=" + query + "&abre=" + open;
    assert.deepEqual(placeOf(url), { view, open });
    assert.equal(addressOf({ view, open }), url);
  }
});

test("a saved client list only confirms access after a fresh read of an active person and all the clients", () => {
  const view = { permits: listed(), clients: [{ id: NORTH }, { id: SOUTH }, { id: EAST }], has: { clients: "ready" } };
  assert.equal(received(view, ana, [NORTH, SOUTH]), true);
  assert.equal(received(view, ana, [NORTH, EAST]), false);
  for (const person of [undefined, { ...ana, status: "out" }, { ...ana, guest: true }, { ...ana, status: "unknown" }]) assert.equal(received(view, person, [NORTH]), false);
  assert.equal(received({ ...view, has: { clients: "down" } }, ana, [NORTH]), false);
  assert.equal(received({ ...view, clients: [] }, ana, [NORTH]), false);
  view.permits.invalid.add("studio|clientes|leer");
  assert.equal(received(view, ana, [NORTH]), false);
});

test("the clients that only somebody who leaves can see, and to whom of the team they can be given", () => {
  const list = (which) => ({ clientes: { leer: which } }), person = (n, more = {}) => ({ kind: "person", id: id(n), name: "P" + n, role: "studio", status: "in", departures: [], ...more });
  const from = (exceptions, invalid = []) => permitsOf({ schema_version: "oiksys.permisos.v1", version: 4, actions: ["leer"], apps: [{ id: "clientes", label: "Clientes", por_cliente: true }], templates: { studio: list([]), admin: list("*") }, exceptions, invalid });
  const people = [person(1, { role: "admin" }), person(2), person(4), person(5, { status: "out" }), person(6, { guest: true })], clients = [{ id: NORTH }, { id: SOUTH }], all = { people, clients, admins: ["admin"], ready: true };
  const found = (exceptions, more = {}, who = people[1], invalid) => { const one = onlyTheirs(from(exceptions, invalid), who, { ...all, ...more }); return one && { clients: one.clients.map((each) => each.id), people: one.people.map((each) => each.id), admins: one.admins.length }; };
  // Neither whoever administers, nor whoever has already left, counts as somebody who has them.
  assert.deepEqual(found({ [id(2)]: list([NORTH, SOUTH]), [id(4)]: list([SOUTH]), [id(5)]: list("*") }), { clients: [NORTH], people: [id(4)], admins: 1 });
  assert.deepEqual(found({ [id(2)]: list([NORTH]), [id(4)]: list("*") }).clients, []);
  // A list that cannot be read gives nothing, and is not written over.
  assert.deepEqual(found({ [id(2)]: list([NORTH]), [id(4)]: list("*") }, {}, people[1], [{ user_id: id(4), app: "clientes", action: "leer" }]), { clients: [NORTH], people: [], admins: 1 });
  // Whoever administers leaves nobody without them, and without knowing who does, nothing is said.
  assert.deepEqual(found({}, {}, people[0]).clients, []);
  assert.equal(found({ [id(2)]: list([NORTH]) }, { admins: null }), null);
  assert.equal(found({ [id(2)]: list([NORTH]) }, { ready: false }), null);
});

test("a handover exposes only the actions that apply to that client and recipient", () => {
  const app = (id, roles) => ({ id, label: id, roles, por_cliente: true });
  const permits = permitsOf({
    schema_version: "oiksys.permisos.v1", version: 4, actions: ["leer", "editar", "aprobar"],
    apps: [app("clientes"), app("campaigns"), app("visits"), app("other", ["admin"]), { id: "global", label: "Global" }],
    templates: { studio: { campaigns: { leer: "*", editar: "*" }, visits: { leer: [SOUTH] }, other: { leer: "*" }, global: { leer: "*" } } },
    exceptions: { [ANA]: { clientes: { leer: [] }, campaigns: { editar: [], aprobar: [NORTH] } } },
  });
  const actions = (client) => actionsForClient(permits, ana, client).map(({ app, actions }) => [app.id, actions]);
  assert.deepEqual(actions(NORTH), [["campaigns", ["leer", "aprobar"]]]);
  assert.deepEqual(actions(SOUTH), [["campaigns", ["leer"]], ["visits", ["leer"]]]);
  permits.invalid.add([ANA, "campaigns", "leer"].join("|"));
  assert.deepEqual(actions(client("c")), []);
});

test("whoever leaves loses the access first, and giving their clients never holds it back", async () => {
  const lending = { version: 4, changes: [{ kind: "persona", user_id: ANA, app: "clientes", action: "leer", clients: [NORTH] }] }, sent = [];
  const does = (off, put) => { sent.length = 0; return perform(async (url, body, method) => { sent.push([url, method ?? "POST"]); const answer = method === "PUT" ? put : off; if (!answer) throw new Error("cut"); return answer; }, "off", { person: ana, lending }, {}); };
  const yes = { status: 200, body: { resultado: true } };
  assert.equal((await does(yes, { status: 200, body: {} })).note, "given");
  assert.deepEqual(sent, [["/api/admin/identities", "POST"], ["/api/admin/permisos", "PUT"]]);
  // It was not given: the access has been taken away all the same. Of an answer that was lost, nothing is said.
  assert.deepEqual([(await does(yes, { status: 409, body: {} })).ok, (await does(yes, { status: 409, body: {} })).note], [true, "moved"]);
  assert.deepEqual([(await does(yes, null)).ok, (await does(yes, null)).note], [true, null]);
  // Without the access taken away, nothing is given.
  for (const off of [{ status: 503, body: {} }, { status: 200, body: { resultado: false } }]) { assert.equal((await does(off, { status: 200, body: {} })).ok, false); assert.equal(sent.length, 1); }
});

test("an unticked handover adds the list alone and a tick adds only the missing actions of that client", () => {
  const app = (id, roles) => ({ id, label: id, roles, por_cliente: true });
  const third = client("c"), project = id(8), other = id(9), from = { ...ana, id: NEW, role: "writer", status: "out" };
  const permits = permitsOf({
    schema_version: "oiksys.permisos.v1", version: 5, actions: ["leer", "editar"],
    apps: [app("clientes"), app("tasks"), app("notes"), app("onlyFrom", ["writer"]), app("onlyTo", ["studio"]), { id: "mcp", label: "MCP" }],
    templates: { writer: { clientes: { leer: [NORTH, SOUTH] }, tasks: { leer: "*", editar: "*" }, notes: { leer: [project] },
      onlyFrom: { leer: "*" }, onlyTo: { leer: "*" }, mcp: { leer: "*" } },
      studio: { tasks: { leer: [other], editar: "*" } } },
    exceptions: { [NEW]: { tasks: { editar: [SOUTH] } }, [ANA]: { clientes: { leer: [third] }, tasks: { editar: [] } } },
  }, { owners: new Map([[project, NORTH], [other, third]]) });
  const row = (id, checked = false) => ({ client: { id }, checked, ...handoverOptions(permits, from, ana, id) });
  const changes = (...rows) => handoverChanges(permits, ana, rows).map(({ app, action, clients }) => [app, action, clients]);
  const list = ["clientes", "leer", [NORTH, SOUTH, third]];
  assert.deepEqual(changes(row(NORTH), row(SOUTH)), [list]);
  assert.deepEqual(changes(row(NORTH, true), row(SOUTH)), [list, ["tasks", "leer", [other, NORTH]], ["notes", "leer", [NORTH]]]);
  assert.deepEqual(changes(row(NORTH, true), row(SOUTH, true)), [list, ["tasks", "leer", [other, NORTH, SOUTH]], ["notes", "leer", [NORTH]], ["tasks", "editar", [SOUTH]]]);
  for (const to of [{ ...ana, guest: true }, { ...ana, kind: "agent" }, { ...ana, role: null }]) assert.deepEqual(handoverOptions(permits, from, to, NORTH).extra, []);
  assert.deepEqual(row(client("d")).extra, []);
  permits.templates.studio.notes = { leer: [project] };
  permits.invalid.add("writer|tasks|leer");
  permits.invalid.add(ANA + "|tasks|editar");
  assert.deepEqual(changes(row(NORTH, true), row(SOUTH, true)), [list]);
  assert.deepEqual(row(NORTH).base.map(({ app }) => app.id), ["notes"]);
});
