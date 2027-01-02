// What Administración remembers and how each request can end, with invented answers: nothing here reaches a server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdmin } from "../public/_frame/v1/admin-state.js";

const ME = "11111111-1111-4111-8111-111111111111", ANA = "22222222-2222-4222-8222-222222222222", NORTH = "cl_" + "a".repeat(26), SOUTH = "cl_" + "b".repeat(26);
/** A page over a server that keeps what it is sent. `fail`: how the next write ends. */
function page({ search = "", down = [], fail = null, more = {}, pages, local = true, kept, uuid = () => "r", me = { id: ME, owner: true, role: "admin" }, agents = false } = {}) {
  const server = { version: 1, exceptions: {}, writes: [], invitations: [], fail };
  const answers = {
    "/roles.json": () => ({ roles: [{ id: "admin", label: "Administrador" }, { id: "studio", label: "Estudio" }], sections: [] }),
    "/api/admin/roles": () => ({ users: [{ id: ME, display_name: "Olga", role: "admin", is_owner: true, is_guest: false }, { id: ANA, display_name: "Ana", role: "studio", is_owner: false, is_guest: false }, ...server.invitations.map((one) => ({ id: one.user_id, display_name: "Nora", role: "studio", is_owner: false, is_guest: false }))] }),
    "/api/admin/permisos": () => ({ schema_version: "oiksys.permisos.v1", version: server.version, actions: ["leer", "editar", "borrar"], apps: [{ id: "crm", label: "CRM", por_cliente: true }], templates: structuredClone(server.templates ?? {}), exceptions: structuredClone(server.exceptions) }),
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
    if (server.wait) await server.wait;
    if (how === "lost") throw new Error("no answer");
    return { status: 200, body: url === "/api/admin/invitations" ? { user_id: "33333333-3333-4333-8333-333333333333" } : {} };
  };
  let query = search, hash = "";
  const address = { search: () => query, hash: () => hash, push: (next) => (query = next), replace: (next) => { query = next; hash = ""; } };
  return { server, admin: createAdmin({ read, send, address, kept, me, where: { agents, local, issuer: "", installed: agents ? ["crm", "mcp"] : ["crm"], uuid, pages } }), query: () => query, paste: (tab) => { [query, hash] = ["", tab]; } };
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
  const matrix = { roles: [{ id: "admin", label: "Administrador" }], sections: [], menuLabels: { Planificador: "Plan", Estudio: "Piezas", "Paid Media": "Resumen" } };
  const access = { sections: [{ id: "plan", label: "Planificador", editable: true }, { id: "studio", label: "Estudio", editable: true }, { id: "paid", label: "Paid Media", editable: true }, { id: "home", label: "Inicio", editable: true }], access: {} };
  const { admin } = page({ more: { "/roles.json": () => matrix, "/api/admin/access": () => access } });
  await admin.start();
  assert.deepEqual(admin.state().access.sections.map((one) => one.label), ["Inicio"]);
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

test("undo cannot restore a role that now gives more clients than the ones taken away", async () => {
  const { admin, server } = page();
  server.templates = { studio: { crm: { leer: [NORTH] } } };
  await admin.start();
  admin.pick("crm", { target: ana(admin), give: false });
  admin.change({ scope: "none" });
  await admin.save();
  assert.deepEqual(server.exceptions[ANA].crm.leer, []);
  server.templates.studio.crm.leer = "*";
  server.version++;
  await admin.undo();
  assert.equal(admin.state().done.problem.kind, "undoMoved");
  assert.equal(server.writes.length, 1);
  assert.deepEqual(server.exceptions[ANA].crm.leer, []);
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

test("a client confirmation waits for the fresh reading, including when a reply was lost or the read failed", async () => {
  for (const outcome of ["saved", "lost", "stale"]) {
    const down = [], { admin, server } = page({ fail: outcome === "lost" ? "lost" : null, down });
    await admin.start();
    give(admin, [NORTH]);
    admin.change({ receipt: read => [read, admin.state().permits.version] });
    const seen = [];
    admin.subscribe(() => { if (admin.state().done) seen.push(admin.state().done.form.did); });
    if (outcome === "stale") down.push("/api/admin/permisos");
    await admin.save();
    if (outcome === "lost") {
      assert.deepEqual(seen, []);
      await admin.check();
    }
    assert.deepEqual(seen, [outcome === "stale" ? [false, 1] : [true, 2]]);
    assert.equal(server.writes.length, 1);
  }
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
  admin.go({ view: "settings", open: "guests" });
  assert.deepEqual(admin.lacks().down, ["guests"]);
  down.length = 0;
  await admin.start();
  assert.deepEqual(admin.lacks(), { down: [], factor: false });
});

test("preparing changes is an explicit choice for a team role that only grants reading", async () => {
  const mcp = { leer: "*" }, more = {
    "/api/admin/permisos": () => ({ schema_version: "oiksys.permisos.v1", version: 5, actions: ["leer", "editar"],
      apps: [{ id: "mcp", label: "Agentes" }], templates: { studio: { mcp }, admin: { mcp } } }),
  };
  const invite = async (prepare, role = "studio", options = {}) => {
    const { admin, server } = page({ agents: true, more, ...options });
    await admin.start();
    admin.ask("invite", { name: "Nora", email: "nora@example.test", role, prepare });
    await admin.save();
    return server.writes.at(-1)[2].agent;
  };
  assert.equal(await invite(), undefined);
  assert.deepEqual(await invite(true), { prepare: true, version: 5 });
  assert.equal(await invite(true, "client"), undefined);
  assert.equal(await invite(true, "admin", { me: { id: ME, role: "admin", owner: false } }), undefined);
  assert.equal(await invite(true, "studio", { agents: false }), undefined);
  mcp.editar = "*";
  assert.equal(await invite(true), undefined);
  mcp.leer = [];
  delete mcp.editar;
  assert.equal(await invite(true), undefined);
});

test("the invitation offers one office to the team only, with the choice and the versions the inviter saw", async () => {
  const office = { id: NORTH, name: "La oficina", state: "active" }, list = [office], mine = { clientes: { leer: "*" }, context: { leer: [NORTH] } };
  const { admin, server } = page({ more: {
    "/api/admin/client-registry": () => ({ revision: 3, clients: list }),
    "/api/admin/permisos": () => ({ schema_version: "oiksys.permisos.v1", version: 5, actions: ["leer"],
      apps: ["clientes", "context"].map(id => ({ id, label: id, por_cliente: true })), exceptions: { [ME]: mine } }),
  } });
  const invite = async (choice = {}) => {
    admin.ask("invite", { name: "Nora", email: "nora@example.test", role: "studio" });
    admin.change(choice);
    await admin.save();
    return server.writes.at(-1)[2].office;
  };
  await admin.start();
  const shown = { id: NORTH, read: true, version: 5, revision: 3 };
  assert.deepEqual(await invite(), shown);
  assert.deepEqual(await invite({ withOffice: false }), { ...shown, read: false });
  assert.equal(await invite({ role: "client", withOffice: true }), undefined);
  mine.context.leer = [];
  await admin.start();
  assert.equal(await invite(), undefined);
  mine.context.leer = "*";
  list.push({ ...office, id: SOUTH });
  await admin.start();
  assert.equal(await invite(), undefined);
  list[0].state = "archived";
  await admin.start();
  assert.deepEqual(await invite(), { ...shown, id: SOUTH });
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

test("older departures can be unavailable without blocking a new cut", async () => {
  const refused = () => { throw Object.assign(new Error(), { status: 404 }); }, mine = { "/api/equipo/v1/bajas": refused };
  for (const [local, down] of [[false, ["departures"]], [true, []]]) {
    const { admin, server } = page({ more: mine, local });
    await admin.start();
    assert.deepEqual(admin.lacks().down, down);
    admin.ask("off", { person: ana(admin) });
    await admin.save();
    assert.deepEqual(server.writes, [["POST", "/api/admin/identities", { orden: "desactivar", user_id: ANA }]]);
  }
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

test("what somebody else changed after me is not taken back, and it is said", async () => {
  const { admin, server } = page();
  await admin.start(); give(admin, [NORTH]); await admin.save();
  // Somebody else decides something else about the same thing before «Deshacer».
  server.version++; server.exceptions = { [ANA]: { crm: { leer: [NORTH, SOUTH] } } };
  await admin.undo();
  assert.deepEqual([server.writes.length, admin.state().done.problem.kind, admin.state().done.undo], [1, "undoMoved", null]);
  assert.deepEqual(server.exceptions[ANA].crm.leer, [NORTH, SOUTH]);
  // What they changed of somebody else does not stop it.
  const other = page();
  await other.admin.start(); give(other.admin, [NORTH]); await other.admin.save();
  other.server.version++; other.server.exceptions[ME] = { crm: { leer: [SOUTH] } };
  await other.admin.undo();
  assert.deepEqual([other.admin.state().done, other.server.exceptions[ANA]], [null, {}]);
});

test("the receipt reflects a change during undo, a lost reply or an unreadable result", async () => {
  for (const [fail, problem, expected] of [["conflict", "undoMoved", [SOUTH]], ["lost", "undoUnknown", []], ["unread", "undoUnread", null]]) {
    const down = [], { admin, server } = page({ down });
    await admin.start(); give(admin, [NORTH]);
    admin.change({ receipt: read => read ? admin.state().permits.exceptions[ANA]?.crm?.leer ?? [] : null });
    await admin.save();
    assert.deepEqual(admin.state().done.form.did, [NORTH]);
    if (fail === "unread") down.push("/api/admin/permisos");
    else server.fail = fail;
    await admin.undo();
    const { done } = admin.state();
    assert.deepEqual([done.problem.kind, done.form.did], [problem, expected]);
    assert.equal(server.writes.length, fail === "unread" ? 1 : 2);
  }
});

test("without knowing how things are now nothing is taken back, and it can be tried again", async () => {
  const down = [], { admin, server } = page({ down });
  await admin.start(); give(admin, [NORTH]); await admin.save();
  down.push("/api/admin/permisos");
  await admin.undo();
  assert.deepEqual([server.writes.length, admin.state().done.problem.kind, Boolean(admin.state().done.undo), admin.state().stale], [1, "undoUnread", true, true]);
  down.length = 0;
  await admin.undo();
  assert.deepEqual([admin.state().done, admin.state().stale, server.exceptions[ANA]], [null, false, {}]);
});

test("a question that is closed while it is being saved says how it ended", async () => {
  const closing = async (fail) => {
    let answer;
    const { admin, server } = page({ fail });
    await admin.start(); give(admin, [NORTH]);
    server.wait = new Promise((done) => { answer = done; });
    const saving = admin.save();
    admin.closeForm(); answer(); await saving;
    assert.equal(admin.state().form, null);
    return admin.state().done;
  };
  const [good, refused, lost] = [await closing(null), await closing(403), await closing("lost")];
  assert.deepEqual([good.failed, Boolean(good.undo)], [undefined, true]);
  assert.deepEqual([refused.failed, refused.problem.kind, refused.undo], [true, "denied", null]);
  // Its answer was lost and it had been saved: it is read again, and it can be taken back.
  assert.deepEqual([lost.failed, Boolean(lost.undo)], [undefined, true]);
});

test("a lost answer of something that was not saved says so, and sends nothing", async () => {
  const { admin, server } = page();
  await admin.start(); give(admin, [NORTH]);
  const { exceptions } = server;
  server.fail = "lost"; await admin.save();
  assert.equal(admin.state().form.problem.kind, "unknown");
  server.exceptions = {};
  await admin.check();
  assert.deepEqual([admin.state().form.problem.kind, server.writes.length, Boolean(exceptions[ANA])], ["notDone", 1, true]);
});

test("what cannot be read again after a change is said, and whoever stops administering is left without the list", async () => {
  const down = [], more = {}, { admin } = page({ down, more });
  await admin.start(); give(admin, [NORTH]);
  down.push("/api/admin/roles");
  await admin.save();
  assert.deepEqual([admin.state().kind, admin.state().stale], ["ready", true]);
  down.length = 0;
  await admin.start();
  assert.equal(admin.state().stale, false);
  const gone = page({ more: { "/api/admin/roles": () => { if (gone.over) throw Object.assign(new Error(), { status: 403 }); return { users: [] }; } } });
  await gone.admin.start(); gone.over = true; await gone.admin.start();
  assert.equal(gone.admin.state().kind, "denied");
});

test("an administrator who is not an owner is offered only what they can do, and is told who can do the rest", async () => {
  const config = () => ({ version: 1, settings: [{ key: "administran.roles", type: "roles", value: ["admin"], options: [] }] }), BEA = "33333333-3333-4333-8333-333333333333";
  const users = () => ({ users: [{ id: ME, display_name: "Marta", role: "admin", is_owner: false, is_guest: false, can_manage_roles: true }, { id: ANA, display_name: "Ana", role: "studio", is_owner: false, is_guest: false }, { id: BEA, display_name: "Olga", role: "admin", is_owner: true, is_guest: false }] });
  const { admin } = page({ me: { id: ME, owner: false, role: "admin" }, more: { "/api/admin/config": config, "/api/admin/roles": users } });
  await admin.start();
  const of = (id) => admin.state().people.find((one) => one.id === id);
  assert.deepEqual([ME, BEA, ANA].map((id) => admin.locked(of(id))), [true, true, false]);
  assert.deepEqual([admin.givable().map((role) => role.id), admin.owners()], [["studio"], ["Olga"]]);
  // The settings do not answer: nobody knows who administers, and nothing is offered.
  const blind = page({ me: { id: ME, owner: false, role: "admin" }, more: { "/api/admin/roles": users } });
  await blind.admin.start();
  assert.deepEqual([blind.admin.state().admins, blind.admin.locked(ana(blind.admin)), blind.admin.givable()], [null, true, []]);
});

test("taking one client away from somebody who has them all starts from the ones they have", async () => {
  const permits = () => ({ schema_version: "oiksys.permisos.v1", version: 1, app_actions: { clientes: ["leer"] }, apps: [{ id: "clientes", label: "Clientes", por_cliente: true }], templates: { studio: { clientes: { leer: "*" } } }, exceptions: {} });
  const { admin } = page({ more: { "/api/admin/permisos": permits } });
  await admin.start();
  admin.pick("clientes", { target: ana(admin), give: false, actions: ["leer"] });
  assert.deepEqual([admin.state().form.scope, admin.state().form.clients], ["all", []]);
  admin.change({ scope: "some" });
  assert.deepEqual(admin.state().form.clients, [NORTH, SOUTH]);
  admin.change({ clients: [NORTH] }); admin.change({ scope: "all" }); admin.change({ scope: "some" });
  assert.deepEqual(admin.state().form.clients, [NORTH], "what was chosen is not started again");
});

test("an agent whose end is not known is looked for again, and only the list says how it ended", async () => {
  let connected = true;
  const agent = () => ({ id: "55555555-5555-4555-8555-555555555555", program: "Codex", verified: false, goes_to: null, areas: { mcp: "read" }, allow_delete: false, created_at: 1, last_used_at: null, connected, ended_at: null, ended_by: null, person: { id: ANA, display_name: "Ana", active: true } });
  const { admin, server, query } = page({ search: "?ver=ajustes&abre=connected", agents: true, fail: 503, more: { "/api/admin/agents": () => ({ schema_version: "oiksys.admin-agents.v1", agents: [agent()] }) } });
  await admin.start();
  await admin.readConnected();
  assert.deepEqual([admin.one().id, query()], ["connected", "?ver=ajustes&abre=connected"]);
  admin.ask("disconnect", { agent: admin.state().connected.agents[0], name: "Ana" });
  await admin.save();
  assert.equal(admin.state().form.problem.kind, "notDone", "nobody has to ask");
  connected = false;
  await admin.check();
  assert.deepEqual([admin.state().form, admin.state().done.action, server.writes.map(([method]) => method)], [null, "disconnect", ["DELETE"]]);
});

test("the two new tabs only show their own topics and settings keeps both", async () => {
  const { admin } = page({ agents: true, more: {
    "/api/admin/config": () => ({ settings: [{ key: "agent_program.sample", group: "agent_programs" }, { key: "mfa.roles" }] }),
  } });
  await admin.start();
  for (const [view, ids] of [["programs", ["programs"]], ["agents", ["connected"]], ["settings", ["factor", "programs", "connected"]]]) {
    admin.go({ view, open: view === "settings" ? "factor" : null });
    assert.deepEqual(admin.topics().map(topic => topic.id), ids);
    assert.equal(admin.one("factor")?.id, view === "settings" ? "factor" : undefined);
  }
});

test("the agent cards and settings use the installed page names, without renaming outside services", async () => {
  const settings = [{ key: "agent_program.mail", label: "Correo" }, { key: "agent_program.plane-tasks", label: "Plane" },
    { key: "agent_program.oiksys", label: "Búsqueda" }].map(one => ({ ...one, group: "agent_programs" }));
  const { admin } = page({ more: {
    "/api/admin/config": () => ({ settings }),
    "/roles.json": () => ({ roles: [], sections: [{ id: "mail", label: "Buzón" }, { id: "plane-tasks", label: "Tareas" }] }),
  } });
  await admin.start();
  assert.deepEqual(admin.state().config.settings.map(one => one.label), ["Buzón", "Tareas", "Búsqueda"]);
  assert.deepEqual(admin.state().topics.find(topic => topic.id === "programs").settings, admin.state().config.settings);
  assert.equal(settings[0].label, "Correo");
});

test("a double press only asks once to stop the selected program, and the answer decides", async () => {
  let release;
  const key = "agent_program.example", config = { version: 3, settings: [{ key, value: true, group: "agent_programs" }] };
  const { admin, server } = page({ more: { "/api/admin/config": () => structuredClone(config) } });
  await admin.start();
  server.wait = new Promise(resolve => { release = resolve; });
  const first = admin.switchSetting("programs", key, false, 3);
  await admin.switchSetting("programs", key, false, 3);
  assert.equal(admin.state().config.settings[0].value, true);
  assert.equal(admin.state().done, null);
  config.settings[0].value = false;
  config.version++;
  release();
  await first;
  assert.equal(admin.state().config.settings[0].value, false);
  await admin.switchSetting("programs", key, false, 3);
  assert.deepEqual(server.writes, [["PUT", "/api/admin/config", { version: 3, values: { [key]: false } }]]);
});

test("the old settings address leads to roles and a detail closes on its own tab", async () => {
  const { admin, query, paste } = page({ search: "?ver=ajustes&rol=admin" });
  await admin.start();
  assert.equal(admin.state().view, "roles");
  assert.equal(query(), "?ver=puestos&rol=admin");
  for (const [open, parent] of [["admins", "roles"], ["guests", "roles"], ["connected", "agents"], ["tokens", "agents"], ["github", "programs"]]) {
    admin.go({ view: "settings", open });
    admin.go({ view: "settings", open: null });
    assert.equal(admin.state().view, parent);
  }
  paste("#ajustes");
  admin.turned();
  assert.equal(query(), "?ver=puestos");
});

test("an uncertain change of role is checked from the server with no second write", async () => {
  const key = "administran.roles", setting = { key, type: "roles", value: ["admin"] };
  const { admin, server } = page({ fail: "lost", more: { "/api/admin/config": () => ({ version: 3, can_edit: true, settings: [structuredClone(setting)] }) } });
  await admin.start();
  const next = ["admin", "studio"];
  await admin.switchSetting("admins", key, next, 3, "studio");
  assert.equal(admin.state().form.subject, "studio");
  assert.equal(admin.state().form.problem.kind, "unknown");
  assert.deepEqual(admin.state().admins, ["admin"]);
  assert.equal(admin.state().done, null);
  await admin.switchSetting("admins", key, next, 3, "studio");
  setting.value = next;
  await admin.check();
  assert.deepEqual(admin.state().admins, next);
  assert.equal(admin.state().done.action, "config");
  assert.deepEqual(server.writes, [["PUT", "/api/admin/config", { version: 3, values: { [key]: next } }]]);
});

function rolePage(grants, more = {}) {
  const snapshot = { schema_version: "oiksys.permisos.v1", version: 5, actions: ["leer", "editar", "borrar"],
    apps: [{ id: "crm", label: "CRM", por_cliente: true }], templates: { studio: { crm: grants } }, exceptions: { [ANA]: { crm: { editar: [SOUTH] } } } };
  return { snapshot, ...page({ search: "?ver=puestos&abre=studio", more: { "/api/admin/permisos": () => structuredClone(snapshot) }, ...more }) };
}
const roleWrite = (action, clients) => ({ kind: "rol", role: "studio", app: "crm", action, clients });

test("one role switch follows the visible scope, and a double press or an obsolete version never gives more", async () => {
  const { admin, server, snapshot } = rolePage({ leer: [NORTH] });
  await admin.start();
  let finish;
  server.wait = new Promise(resolve => { finish = resolve; });
  const start = () => admin.switchRole("studio", 5, "crm", "editar"), first = start();
  await start();
  assert.equal(admin.state().done, null);
  assert.deepEqual(admin.state().permits.templates.studio.crm, { leer: [NORTH] });
  snapshot.templates.studio.crm.editar = [NORTH];
  snapshot.version++;
  finish();
  await first;
  assert.deepEqual(admin.state().permits.templates.studio.crm, { leer: [NORTH], editar: [NORTH] });
  assert.deepEqual(admin.state().permits.exceptions[ANA].crm, { editar: [SOUTH] });
  await start();
  admin.go({ view: "roles", open: "admin" });
  await admin.switchRole("studio", 6, "crm", "editar");
  assert.deepEqual(server.writes, [["PUT", "/api/admin/permisos", { version: 5, changes: [roleWrite("editar", [NORTH])] }]]);
});

test("one role switch closes the active actions together, checks a lost answer without resending and can restore each scope", async () => {
  const { admin, server, snapshot } = rolePage({ leer: "*", editar: [NORTH] }, { fail: "lost" });
  await admin.start();
  await admin.switchRole("studio", 5, "crm", "leer");
  assert.equal(admin.state().form.problem.kind, "unknown");
  assert.equal(admin.state().done, null);
  await admin.switchRole("studio", 5, "crm", "editar");
  snapshot.templates.studio.crm = {};
  snapshot.version++;
  await admin.check();
  assert.deepEqual(server.writes, [["PUT", "/api/admin/permisos", { version: 5, changes: [roleWrite("leer", null), roleWrite("editar", null)] }]]);
  await admin.undo();
  assert.deepEqual(server.writes.at(-1), ["PUT", "/api/admin/permisos", { version: 6, changes: [roleWrite("leer", "*"), roleWrite("editar", [NORTH])] }]);
});

test("one role switch without a single scope asks for clients, after a refusal the picker never reuses the failed write", async () => {
  for (const grants of [{}, { leer: [NORTH], editar: [SOUTH] }]) {
    const { admin, server } = rolePage(grants);
    await admin.start();
    await admin.switchRole("studio", 5, "crm", "borrar");
    const { actions, scope, clients } = admin.state().form;
    assert.deepEqual([actions, scope, clients, server.writes], [["borrar"], "some", [], []]);
  }
  const { admin, server } = rolePage({ editar: "*" }, { fail: 403 });
  await admin.start();
  await admin.switchRole("studio", 5, "crm", "editar");
  assert.equal(admin.state().form.quiet, true);
  admin.pick("crm", { target: admin.one(), give: false, actions: ["editar"] });
  admin.change({ scope: "some", clients: [SOUTH] });
  await admin.save();
  assert.deepEqual(server.writes[1][2].changes, [roleWrite("editar", [SOUTH])]);
});

test("one role switch cannot change the role of the administrator or a role whose administrators are unknown", async () => {
  for (const role of ["studio", "admin"]) {
    const { admin, server } = rolePage({ leer: "*" }, { me: { id: ME, role: "studio", owner: false } });
    await admin.start();
    admin.go({ view: "roles", open: role });
    await admin.switchRole(role, 5, "crm", "leer");
    assert.deepEqual(server.writes, []);
  }
});
