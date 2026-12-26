// Administración: who somebody is, what they can see and why, and what a change sends. Rules only, without a page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addressOf, admits, adoptionOf, asks, groupOf, locked, mayDo, peopleOf, permitBack, permitChange, permitsOf, placeOf, placeOfTab, reasons, roleScopes, seen, settingChanges, thingOf, topicsOf } from "../public/_frame/v1/admin-model.js";
import { ACTIONS, permitValues, whyNot } from "../public/_frame/v1/admin-actions.js";

const id = (n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`, client = (letter) => "cl_" + letter.repeat(26), ME = id(1), ANA = id(2), NEW = id(3);
const NORTH = client("a"), SOUTH = client("b");
const permitsWith = (exceptions) => permitsOf({
  schema_version: "oiksys.permisos.v1", version: 4, actions: ["leer", "editar", "borrar"], apps: [{ id: "crm", label: "CRM", por_cliente: true }, { id: "tableros", label: "Tableros", por_cliente: true }],
  templates: { studio: { crm: { leer: [NORTH] } } }, exceptions: { [ANA]: exceptions },
});
const permits = permitsWith({ crm: { leer: [NORTH, SOUTH] }, tableros: { editar: [SOUTH] } });
const ana = { kind: "person", id: ANA, name: "Ana", role: "studio", status: "in", departures: [] };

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

test("what did not answer is «not known», never «without an account»", () => {
  const [one] = peopleOf({ roles: { users: [{ id: ANA, display_name: "Ana", role: "studio", is_owner: false, is_guest: false }] }, accounts: null }, { me: { id: ME } });
  assert.equal(one.status, "unknown");
  assert.equal(one.plane, undefined);
});

test("nobody changes their own permissions unless they own the portal", () => {
  const target = { kind: "person", id: ME };
  assert.equal(locked({ id: ME, owner: false, role: "management" }, target), true);
  assert.equal(locked({ id: ME, owner: true, role: "admin" }, target), false);
  assert.equal(locked(null, target), true);
});

test("the settings of a company are the ones it has", () => {
  const config = { settings: [{ key: "administran.roles", type: "roles", value: ["admin"] }] };
  assert.deepEqual(topicsOf({ config, tokens: false, local: true, agents: false }).map((one) => one.id), ["admins"], "a page that this server does not have is not named");
  assert.deepEqual(topicsOf({ config, tokens: false, local: true, agents: false, company: "/next/empresa/" })[0], { id: "company", settings: [], href: "/next/empresa/" });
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
