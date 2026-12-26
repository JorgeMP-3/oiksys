// What Administración remembers and how each request can end, with invented answers: nothing here reaches a server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdmin } from "../public/_frame/v1/admin-state.js";

const ME = "11111111-1111-4111-8111-111111111111", ANA = "22222222-2222-4222-8222-222222222222", NORTH = "cl_" + "a".repeat(26), SOUTH = "cl_" + "b".repeat(26);
/** A page over a server that keeps what it is sent. `fail`: how the next write ends. */
function page({ search = "", down = [], fail = null, more = {}, pages, local = true, kept, uuid = () => "r" } = {}) {
  const server = { version: 1, exceptions: {}, writes: [], invitations: [], fail };
  const answers = {
    "/roles.json": () => ({ roles: [{ id: "admin", label: "Administrador" }, { id: "studio", label: "Estudio" }], sections: [] }),
    "/api/admin/roles": () => ({ users: [{ id: ME, display_name: "Olga", role: "admin", is_owner: true, is_guest: false }, { id: ANA, display_name: "Ana", role: "studio", is_owner: false, is_guest: false }, ...server.invitations.map((one) => ({ id: one.user_id, display_name: "Nora", role: "studio", is_owner: false, is_guest: false }))] }),
    "/api/admin/permisos": () => ({ schema_version: "oiksys.permisos.v1", version: server.version, actions: ["leer", "editar", "borrar"], apps: [{ id: "crm", label: "CRM", por_cliente: true }], templates: {}, exceptions: structuredClone(server.exceptions) }),
    "/api/admin/client-registry": () => ({ clients: [{ id: NORTH, name: "Norte", state: "active" }, { id: SOUTH, name: "Sur", state: "active" }] }),
    "/api/admin/identities": () => ({ identities: [] }), "/api/admin/invitations": () => ({ invitations: server.invitations }), ...more,
  };
  const read = async (url) => { if (down.includes(url)) throw Object.assign(new Error(), { status: 503 }); if (!answers[url]) throw Object.assign(new Error(), { status: 404 }); return answers[url](); };
  const send = async (url, body, method = "POST") => {
    server.writes.push([method, url, body]);
    const how = server.fail; server.fail = null;
    if (how === "conflict") { server.version++; server.exceptions = { [ANA]: { crm: { leer: [SOUTH] } } }; return { status: 409, body: { error: "version_conflict" } }; }
    if (typeof how === "number") return { status: how, body: { error: { code: "x" } } };
    if (url === "/api/admin/permisos") { server.version++; for (const change of body.changes) { const own = server.exceptions[change.user_id] ??= {}; if (change.clients === null) delete own[change.app]; else own[change.app] = { [change.action]: change.clients }; } }
    if (url === "/api/admin/invitations") server.invitations.push({ id: "44444444-4444-4444-8444-444444444444", user_id: "33333333-3333-4333-8333-333333333333", state: "sent", email: body.correo });
    if (how === "lost") throw new Error("no answer");
    return { status: 200, body: url === "/api/admin/invitations" ? { user_id: "33333333-3333-4333-8333-333333333333" } : {} };
  };
  let query = search, hash = "";
  const address = { search: () => query, hash: () => hash, push: (next) => (query = next), replace: (next) => { query = next; hash = ""; } };
  return { server, admin: createAdmin({ read, send, address, kept, me: { id: ME, owner: true, role: "admin" }, where: { local, issuer: "", installed: ["crm"], uuid, pages } }), query: () => query, paste: (tab) => { [query, hash] = ["", tab]; } };
}
const ana = (admin) => admin.state().people.find((one) => one.id === ANA);
const give = (admin, clients) => { admin.pick(null, { target: ana(admin), give: true }); admin.pick("crm"); admin.change({ clients }); };

test("a kept link to a tab of the page before opens it also with the page already open", async () => {
  const { admin, query, paste } = page();
  await admin.start();
  for (const [tab, view, open] of [["#registro", "record", null], ["#jev", "settings", "jev"], ["#acceso", "roles", null], ["#personas", "people", null]]) {
    paste(tab);
    admin.turned();
    assert.deepEqual([admin.state().view, admin.state().open, query().includes("#")], [view, open, false], tab);
  }
  admin.go({ view: "roles", open: null });
  paste("#other");
  admin.turned();
  assert.equal(admin.state().view, "roles", "what is not one of them moves nothing");
});

test("the pages have the name of the menu, whoever looks", async () => {
  const matrix = { roles: [{ id: "admin", label: "Administrador" }], sections: [], menuLabels: { Planificador: "Plan", Estudio: "Piezas" } };
  const access = { sections: [{ id: "plan", label: "Planificador", editable: true }, { id: "studio", label: "Estudio", editable: true }, { id: "paid", label: "Paid Media", editable: true }, { id: "home", label: "Inicio", editable: true }], access: {} };
  const { admin } = page({ more: { "/roles.json": () => matrix, "/api/admin/access": () => access }, pages: { paid: "Alertas de los anuncios" } });
  await admin.start();
  assert.deepEqual(admin.state().access.sections.map((one) => one.label), ["Plan", "Piezas", "Alertas de los anuncios", "Inicio"]);
  const without = page({ down: ["/api/admin/access"] });
  await without.admin.start();
  assert.equal(without.admin.state().access, null);
});

test("a permission is given, it can be taken back, and only what was ticked is sent", async () => {
  const { admin, server } = page();
  await admin.start(); give(admin, [NORTH]); await admin.save();
  assert.deepEqual(server.writes[0][2].changes[0].clients, [NORTH]);
  assert.equal(admin.state().form, null);
  assert.equal(admin.state().done.action, "permit");
  await admin.undo();
  assert.deepEqual(server.exceptions[ANA], {});
  assert.equal(admin.state().done, null);
});

test("opening the form ticks nothing by itself, also for somebody who has something", async () => {
  const { admin, server } = page();
  server.exceptions = { [ANA]: { crm: { leer: [SOUTH] } } };
  await admin.start(); give(admin, []);
  assert.deepEqual(admin.state().form.clients, []);
  await admin.save();
  assert.equal(admin.state().form.problem.field, "clients");
  assert.equal(server.writes.length, 0);
});

test("somebody was first: nothing is overwritten and what was chosen stays, over what there is now", async () => {
  const { admin, server } = page({ fail: "conflict" });
  await admin.start(); give(admin, [NORTH]); await admin.save();
  assert.equal(admin.state().form.problem.kind, "changed");
  assert.deepEqual(admin.state().form.clients, [NORTH]);
  await admin.save();
  assert.equal(server.writes[1][2].version, 2);
  assert.deepEqual(server.exceptions[ANA].crm.leer, [NORTH, SOUTH]);
});

test("a lost answer is never sent again: it is checked", async () => {
  const { admin, server } = page({ fail: "lost" });
  await admin.start(); admin.ask("invite", { name: "Nora", email: "Nora@Ejemplo.example", role: "studio" }); await admin.save();
  assert.equal(admin.state().form.problem.kind, "unknown");
  await admin.check();
  assert.equal(server.writes.length, 1);
  assert.equal(admin.state().form, null);
  assert.equal(admin.one().name, "Nora");
});

test("a refusal and a server that is down keep the form", async () => {
  for (const [status, kind] of [[403, "denied"], [503, "down"]]) {
    const { admin } = page({ fail: status });
    await admin.start(); give(admin, [NORTH]); await admin.save();
    assert.equal(admin.state().form.saving, false);
    assert.equal(admin.state().form.problem.kind, kind);
    assert.equal(admin.state().done, null);
  }
});

test("what does not answer is said, and without the permissions there is no list", async () => {
  const some = page({ down: ["/api/admin/identities"] });
  await some.admin.start();
  assert.deepEqual([some.admin.state().kind, some.admin.state().missing, ana(some.admin).status], ["ready", ["accounts"], "unknown"]);
  const none = page({ down: ["/api/admin/permisos"] });
  await none.admin.start();
  assert.equal(none.admin.state().kind, "down");
});

test("the open person is in the address", async () => {
  const { admin, query } = page({ search: "?abre=" + ANA });
  await admin.start();
  assert.equal(admin.one().name, "Ana");
  admin.go({ view: "roles", open: "studio" });
  assert.equal(query(), "?ver=puestos&abre=studio");
  assert.deepEqual(admin.one().people.map((one) => one.name), ["Ana"]);
});

const PLANE = "/api/equipo/v1/personas";
test("each view says what it lacks, and reading again brings it back", async () => {
  const down = ["/api/admin/access", "/api/admin/identities", "/api/admin/clients"], { admin } = page({ down, more: { "/api/admin/access": () => ({ sections: [], access: {} }), "/api/admin/clients": () => ({ clients: [] }) } });
  await admin.start();
  assert.deepEqual(admin.lacks().down, ["access", "accounts", "guests"]);
  admin.go({ view: "roles", open: null });
  assert.deepEqual(admin.lacks().down, ["access"]);
  admin.go({ view: "settings", open: null });
  assert.deepEqual(admin.lacks().down, ["guests"]);
  down.length = 0;
  await admin.start();
  assert.deepEqual(admin.lacks(), { down: [], factor: false });
});

test("the invitations that only a second factor shows are not silently missing", async () => {
  const refused = () => { throw Object.assign(new Error(), { status: 403, code: "mfa_required" }); };
  const { admin } = page({ more: { "/api/admin/invitations": refused } });
  await admin.start();
  assert.deepEqual(admin.lacks(), { down: [], factor: true });
  assert.deepEqual([admin.state().people.find((one) => one.id === ANA).unsure, admin.state().people.find((one) => one.id === ME).unsure], [true, false]);
  admin.go({ view: "settings", open: null });
  assert.equal(admin.lacks().factor, false);
});

test("Plane that does not answer is said; a company without the service that asks it lacks nothing", async () => {
  const kinds = [];
  for (const more of [{}, { [PLANE]: () => { throw Object.assign(new Error(), { status: 424 }); } }, { [PLANE]: () => ({ schema_version: "oiksys-team.personas.v1", plane: { people: [{ id: "55555555-5555-4555-8555-555555555555", display_name: "Pol", active: true }] } }) }]) {
    const { admin } = page({ more, local: false });
    await admin.start();
    kinds.push([admin.state().has.plane, admin.state().inPlane.map((one) => one.name)]);
  }
  assert.deepEqual(kinds, [["absent", []], ["down", []], ["ready", ["Pol"]]]);
});

test("a change of the record without a date does not take the others with it", async () => {
  const { admin } = page({ search: "?ver=registro", more: { "/api/admin/audit": () => ({ entries: [{ at: null, kind: "rol" }, { at: 5, kind: "rol", action: "role_confirmed" }], next: null }) } });
  await admin.start();
  assert.deepEqual(admin.state().record.rows.map((one) => one.at), [5]);
});

test("the mail to come in is asked for once: the same request goes again until the server says what it did", async () => {
  const store = new Map(), kept = { get: (key) => store.get(key) ?? null, set: (key, value) => (value ? store.set(key, value) : store.delete(key)) };
  let n = 0;
  const uuid = () => `r${++n}`, one = { id: ANA, name: "Ana" }, sent = [];
  for (const fail of ["lost", 503, null, null]) {
    // Each time as if the page had been opened again.
    const { admin, server } = page({ fail, kept, uuid });
    await admin.start(); admin.ask("adopted", { person: one }); await admin.save();
    sent.push(server.writes[0][2].request_id);
  }
  assert.deepEqual([sent[0] === sent[1], sent[1] === sent[2], sent[2] === sent[3]], [true, true, false]);
});
