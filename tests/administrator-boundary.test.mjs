import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { connector } from "../test-support/connected-agents.mjs";
import { fileURLToPath } from "node:url";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company } = await import("../test-support/context-company.mjs");
const { MATRIX } = await import("../src/installation-roles.mjs");

test("only the invited person can prepare, until the administrator withdraws the exception", async t => {
  const [owner, admin, member] = [randomUUID(), randomUUID(), randomUUID()], sent = [];
  const f = await company(t, { names: { [owner]: "Marta", [admin]: "Luz", [member]: "Leo" }, wire: connector(),
    roles: { [admin]: "admin", [member]: "carpentry" },
    accountsGateway: { async send(order, body) { sent.push(body.correo); return { subject: randomUUID() }; } } });
  const office = await f.client("La oficina"), hotel = await f.client("Hotel");
  await f.give(owner, [office, hotel], "clientes.leer", "context.leer", "context.editar", "context.confirmar");
  await f.give(admin, office, "clientes.leer", "context.leer", "context.editar", "context.confirmar");
  const permissions = async () => (await f.as(owner, "GET", "/api/admin/permisos")).body;
  const grant = async change => assert.equal((await f.as(owner, "PUT", "/api/admin/permisos", { version: (await permissions()).version,
    changes: [{ app: "mcp", action: "editar", ...change }] })).status, 200);
  const choice = async () => ({ prepare: true, version: (await permissions()).version });
  const invite = (name, agent, role = "carpentry", who = owner, extra = {}) => f.as(who, "POST", "/api/admin/invitations",
    { nombre: name, correo: name + "@example.test", role, agent, ...extra });
  const ask = (id, client = office) => f.agent(id, client, { path: "/internal/requests/v1/ask", area: "admin",
    question: "¿Cómo se piden vacaciones?", about: null, another: false });
  const initial = await choice();
  for (const bad of [null, {}, false, { ...initial, prepare: "true" }, { ...initial, action: "borrar" }])
    assert.equal((await invite("ana", bad)).status, 400);
  assert.equal((await invite("ana", initial, "client")).status, 400);
  assert.equal((await invite("ana", initial, "admin", admin)).status, 403);
  assert.equal((await invite("ana", initial, "carpentry", member)).status, 403);
  const role = { kind: "rol", role: "carpentry" };
  await grant({ ...role, action: "leer", clients: [] });
  assert.equal((await invite("ana", initial)).status, 409);
  assert.equal((await invite("ana", await choice())).status, 409);
  await grant({ ...role, action: "leer", clients: "*" });
  const only = (await invite("noa", await choice(), "carpentry", admin)).body.user_id;
  assert.deepEqual((await permissions()).exceptions[only], { mcp: { editar: "*" } });
  assert.equal((await ask(only, hotel)).status, 404);
  assert.deepEqual(await f.db.query("SELECT actor_id FROM permisos_audit WHERE target_id=$1", [only]), [{ actor_id: admin }]);
  const agent = await choice(), both = { office: { id: office, read: true, version: agent.version,
    revision: (await f.as(owner, "GET", "/api/admin/client-registry")).body.revision } };
  const together = () => invite("ana", agent, "carpentry", owner, both);
  await f.db.run("ALTER TABLE invitations ADD CONSTRAINT stop_here CHECK (name <> 'ana')");
  assert.ok((await together()).status >= 500);
  assert.deepEqual([sent, await choice(), await f.db.query("SELECT name FROM identities WHERE name='ana'")], [["noa@example.test"], agent, []]);
  await f.db.run("ALTER TABLE invitations DROP CONSTRAINT stop_here");
  const result = await together(), id = result.body.user_id;
  assert.equal(result.status, 202);
  assert.equal((await together()).status, 409);
  assert.deepEqual(sent, ["noa@example.test", "ana@example.test"]);
  assert.deepEqual((await permissions()).exceptions[id], { clientes: { leer: [office] }, context: { leer: [office] }, mcp: { editar: "*" } });
  assert.equal((await ask(id)).body.request.state, "prepared");
  assert.equal((await ask(id, hotel)).status, 404);
  const other = (await invite("isa")).body.user_id;
  assert.equal((await permissions()).exceptions[other], undefined);
  assert.equal((await ask(other)).body.error.code, "agent_only_reads");
  await grant({ kind: "persona", user_id: id, clients: null });
  assert.equal((await ask(id)).body.error.code, "agent_only_reads");
  await grant({ ...role, clients: "*" });
  const inherited = (await invite("vera", await choice())).body.user_id;
  assert.ok(inherited);
  assert.equal((await permissions()).exceptions[inherited], undefined);
});

test("the office goes with an explicit invitation choice, in the same transaction, for team members only", async t => {
  const [owner, admin] = [randomUUID(), randomUUID()], sent = [];
  const f = await company(t, { names: { [owner]: "Sol", [admin]: "Luz" }, roles: { [admin]: "admin" },
    accountsGateway: { async send(order, body) { sent.push(body.correo); return { subject: randomUUID() }; } } });
  const office = await f.client("La oficina"), shop = await f.client("Tienda"), hotel = await f.client("Hotel");
  await f.give(owner, [office, shop, hotel], "clientes.leer", "context.leer", "context.editar");
  await f.give(admin, [office, shop], "clientes.leer");
  await f.write(owner, office, randomUUID(), 0, { title: "Vacaciones", text: "Pídelas con dos semanas." });
  const version = async () => (await f.as(owner, "GET", "/api/admin/permisos")).body.version;
  const choose = async read => ({ id: office, read, version: await version(), revision: (await f.as(owner, "GET", "/api/admin/client-registry")).body.revision });
  const invite = (name, choice, role = "carpentry", who = owner) => f.as(who, "POST", "/api/admin/invitations",
    { nombre: name, correo: name + "@example.test", role, ...(choice !== undefined ? { office: choice } : {}) });
  const grant = async clients => {
    const changes = ["clientes", "context"].map(app => ({ kind: "rol", role: "carpentry", app, action: "leer", clients }));
    assert.equal((await f.as(owner, "PUT", "/api/admin/permisos", { changes, version: await version() })).status, 200);
  };
  const initial = await choose(true);
  assert.equal((await f.as(owner, "POST", "/api/admin/invitations", { nombre: "Ana", correo: "ana@example.test", role: "carpentry",
    agent: { prepare: true, version: initial.version } })).status, 400, "no personal agents in this company");
  assert.equal((await invite("ana", initial, "client")).status, 400);
  assert.equal((await invite("ana", { ...initial, read: "false" })).status, 400);
  assert.equal((await invite("ana", { ...initial, id: shop })).status, 409);
  assert.equal((await invite("ana", initial, "carpentry", admin)).status, 403, "the inviter cannot read the office");
  await grant([shop]);
  assert.equal((await invite("ana", initial)).status, 409, "the role changed");
  assert.deepEqual(sent, []);
  const exceptions = async id => (await f.as(owner, "GET", "/api/admin/permisos")).body.exceptions[id];
  const first = await choose(true);
  // A cut after writing the lists, before the invitation is saved. No email, person, grant or audit row survives.
  await f.db.run("ALTER TABLE invitations ADD CONSTRAINT stop_here CHECK (name <> 'ana')");
  assert.ok((await invite("ana", first)).status >= 500);
  assert.deepEqual([sent, await version(), await f.db.query("SELECT name FROM identities WHERE name='ana'")], [[], first.version, []]);
  await f.db.run("ALTER TABLE invitations DROP CONSTRAINT stop_here");
  const result = await invite("ana", first), id = result.body.user_id, list = [office, shop].sort();
  assert.equal(result.status, 202);
  assert.deepEqual(await exceptions(id), { clientes: { leer: list }, context: { leer: list } });
  assert.deepEqual((await f.db.query("SELECT actor_id FROM permisos_audit WHERE target_id=$1", [id])).map(row => row.actor_id), [owner, owner]);
  assert.equal((await f.agent(id, office)).body.texts[0].title, "Vacaciones");
  assert.equal((await f.agent(id, hotel)).status, 404);
  assert.equal((await invite("ana", first)).status, 409, "a lost answer does not send twice");
  assert.deepEqual(sent, ["ana@example.test"]);
  for (const [name, choice, role] of [["ida", undefined], ["rosa", await choose(false)], ["luna", undefined, "client"]]) {
    const other = await invite(name, choice, role);
    assert.equal(other.status, 202);
    assert.equal(await exceptions(other.body.user_id), undefined);
    assert.ok([403, 404].includes((await f.agent(other.body.user_id, office)).status));
  }
  await grant("*");
  const same = await invite("nora", await choose(true)), minus = await invite("leo", await choose(false));
  assert.equal(await exceptions(same.body.user_id), undefined, "no exception when the role already gives it");
  assert.deepEqual(await exceptions(minus.body.user_id), { clientes: { leer: [shop, hotel].sort() } });
  assert.equal((await f.agent(minus.body.user_id, office)).status, 404);
  assert.equal((await f.agent(minus.body.user_id, shop)).status, 200);
  assert.deepEqual(await exceptions(id), { clientes: { leer: list }, context: { leer: list } }, "other invitations leave this one alone");
  const before = await choose(true);
  await f.client("La oficina");
  assert.equal((await invite("ines", before)).status, 409);
  assert.equal((await invite("ines", await choose(true))).status, 409, "two offices with the same name");
});

test("invitations, changes of role and removal check the current assignment and the original invitation", async t => {
  const [owner, admin] = [randomUUID(), randomUUID()], calls = [];
  const f = await company(t, {
    names: { [owner]: "Sol", [admin]: "Luz" }, roles: { [admin]: "admin" },
    accountsGateway: { async send(order) { calls.push(order); return order === "invitar" ? { subject: randomUUID() } : { ok: true }; } },
  });
  const invite = (who, role, name) => f.as(who, "POST", "/api/admin/invitations", { nombre: name, correo: name + "@example.test", role });
  const action = (who, id, order) => f.as(who, "POST", `/api/admin/invitations/${id}/${order}`, {});
  const assign = (who, user_id, role) => f.as(who, "PUT", "/api/admin/roles", { user_id, role });
  const status = (who, user_id, order) => f.as(who, "POST", "/api/admin/identities", { user_id, orden: order });
  assert.equal((await invite(admin, "admin", "luna")).status, 403);
  assert.deepEqual(calls, []);
  const original = await invite(owner, "admin", "luna"), normal = await invite(admin, "carpentry", "alma");
  assert.deepEqual([original.status, normal.status], [202, 202]);
  const { id, user_id } = original.body;
  assert.equal((await assign(admin, user_id, "carpentry")).status, 403);
  assert.equal((await assign(admin, normal.body.user_id, "admin")).status, 403);
  assert.equal((await assign(owner, normal.body.user_id, "admin")).status, 200);
  const before = [...calls];
  for (const target of [original.body, normal.body]) {
    assert.equal((await status(admin, target.user_id, "desactivar")).status, 403);
    for (const name of ["cancel", "resend"]) assert.equal((await action(admin, target.id, name)).status, 403);
  }
  assert.deepEqual(calls, before);
  assert.equal((await action(owner, id, "resend")).status, 202);
  await f.db.run("UPDATE invitations SET state='rejected',attempts=5,failure_reason='unavailable' WHERE id=$1", [id]);
  assert.equal((await action(admin, id, "retry")).status, 403);
  assert.equal((await action(owner, id, "retry")).status, 202);
  assert.equal((await status(owner, user_id, "desactivar")).status, 200);
  assert.equal((await status(admin, user_id, "activar")).status, 403);
  assert.equal((await status(owner, user_id, "activar")).status, 200);
  assert.equal((await assign(owner, user_id, "carpentry")).status, 200);
  assert.equal((await action(admin, id, "cancel")).status, 403);
  assert.equal((await action(owner, id, "cancel")).status, 202);
  assert.equal((await assign(owner, normal.body.user_id, "carpentry")).status, 200);
  assert.equal((await action(admin, normal.body.id, "resend")).status, 202);
  assert.equal((await status(admin, normal.body.user_id, "desactivar")).status, 200);
  assert.equal((await status(admin, normal.body.user_id, "activar")).status, 200);
  assert.equal((await action(admin, normal.body.id, "cancel")).status, 202);

  // The same login now belongs to an administrator. The old ID must not suspend that account.
  const old = (await invite(admin, "carpentry", "abril")).body;
  const [link] = await f.db.query("SELECT issuer, subject FROM oiksys_identities WHERE user_id=$1", [old.user_id]);
  const identity = order => f.as(owner, "POST", "/api/admin/identities", { orden: order, ...link });
  assert.equal((await identity("retirar")).status, 200);
  const current = (await identity("crear")).body.resultado.id;
  assert.equal((await f.as(owner, "PUT", "/api/admin/membership", { user_id: current, member_type: "team" })).status, 200);
  assert.equal((await assign(owner, current, "admin")).status, 200);
  const count = calls.length;
  assert.equal((await status(admin, old.user_id, "desactivar")).status, 403);
  assert.equal((await action(admin, old.id, "resend")).status, 403);
  assert.equal((await action(admin, old.id, "cancel")).status, 403);
  assert.equal(calls.length, count);
  assert.equal((await f.db.query("SELECT status FROM oiksys_users WHERE id=$1", [old.user_id]))[0].status, "active");
});

test("only an owner puts, confirms or takes away the phone of an owner or of an administrator", async t => {
  const [owner, admin, peer, member] = Array.from({ length: 4 }, () => randomUUID());
  const f = await company(t, {
    names: { [owner]: "Sol", [admin]: "Luz", [peer]: "Mar", [member]: "Mel" },
    roles: { [admin]: "admin", [peer]: "admin", [member]: "carpentry" }, whatsappBinding: { key: Buffer.alloc(32, 21) },
    accountsGateway: { async send() { return { ok: true }; } },
  });
  const ask = (who, body) => f.as(who, "POST", "/api/admin/whatsapp-binding", body);
  const phone = last => "+" + "1".repeat(9) + last, enroll = (who, person_id, last) => ask(who, { action: "enroll", person_id, sender: phone(last) });
  const rows = () => f.db.query("SELECT person_id, binding_id, version, state, last_four FROM whatsapp_bindings ORDER BY person_id, binding_id");
  const own = async who => (await f.as(who, "GET", "/api/whatsapp-binding")).body;
  const accept = async who => { const { binding_id, version } = await own(who); return f.as(who, "POST", "/api/whatsapp-binding", { action: "opt_in", binding_id, version }); };
  const confirm = async (who, person_id) => { const { binding_id, version } = await own(person_id); return ask(who, { action: "confirm", person_id, binding_id, version }); };

  assert.equal((await enroll(owner, owner, 1)).status, 200);
  assert.equal((await enroll(owner, peer, 2)).status, 200);
  const before = await rows();
  // `person_id` in capitals is the same person, or nobody.
  for (const person of [owner, owner.toUpperCase(), peer, peer.toUpperCase(), admin]) {
    const { binding_id, version } = await own(person.toLowerCase());
    assert.equal((await enroll(admin, person, 9)).status, 403);
    assert.equal((await ask(admin, { action: "revoke", person_id: person })).status, 403);
    if (binding_id) assert.equal((await ask(admin, { action: "confirm", person_id: person, binding_id, version })).status, 403);
  }
  assert.deepEqual(await rows(), before);
  assert.equal((await confirm(owner, owner)).status, 200);
  assert.equal((await accept(owner)).status, 200);
  assert.equal((await enroll(admin, owner, 9)).status, 403, "the one in use stays");
  assert.deepEqual([(await own(owner)).state, (await own(owner)).last_four], ["opted_in", "1111"]);

  // The people that whoever administers may manage, as before.
  assert.equal((await enroll(admin, member, 3)).status, 200);
  assert.equal((await confirm(admin, member)).status, 200);
  assert.equal((await accept(member)).status, 200);
  assert.equal((await ask(admin, { action: "revoke", person_id: member })).status, 200);
  assert.equal((await enroll(admin, member, 4)).status, 200);
  assert.equal((await f.as(owner, "PUT", "/api/admin/roles", { user_id: member, role: "admin" })).status, 200);
  assert.equal((await confirm(admin, member)).status, 403, "administers since the number was put");
  assert.equal((await f.as(admin, "POST", "/api/whatsapp-binding", { action: "revoke" })).status, 403, "there was none of theirs");
  assert.equal((await f.as(peer, "POST", "/api/whatsapp-binding", { action: "revoke" })).status, 200, "one's own goes with one's own yes");
});

test("company agents: first linking a Plane project checks any client it would add", async t => {
  const [owner, admin, peer, project] = Array.from({ length: 4 }, () => randomUUID());
  const f = await company(t, { names: { [owner]: "Sol", [admin]: "Luz", [peer]: "Mar" }, roles: { [admin]: "admin", [peer]: "admin" } });
  const registry = "/api/admin/client-registry", permissions = "/api/admin/permisos";
  const agent_id = "ag_aaaaaaaaaaaaaaaaaaaa", store = f.server.permisosStore;
  await store.setAgent(agent_id, "Informe", "active");
  const home = await f.client("Taller"), other = await f.client("Escuela");
  const grant = { kind: "agente", agent_id, app: "plane", action: "leer", clients: [project] };
  const write = async (who, ...changes) => f.as(who, "PUT", permissions, { version: await store.version(), changes });
  const link = (who, client, version = 1) => f.as(who, "PATCH", registry + "/" + client, { version, plane_project_id: project });
  const before = (await f.as(admin, "GET", registry)).body;
  assert.equal((await write(owner, grant)).status, 200);
  assert.equal((await store.checkAgent(agent_id, "plane", "leer", other)).permitido, false);
  assert.equal((await link(admin, other, 0)).status, 409);
  for (const result of [await link(admin, other), await f.as(admin, "POST", registry, { name: "Nueva", plane_project_id: project })]) {
    assert.equal(result.status, 403);
    assert.equal(result.body.error.code, "agent_grant_out_of_scope");
  }
  assert.deepEqual((await f.as(admin, "GET", registry)).body, before);
  const own = app => ({ kind: "persona", user_id: admin, app, action: "leer", clients: [home] });
  assert.equal((await write(owner, own("clientes"), own("plane"))).status, 200);
  assert.equal((await link(peer, home)).status, 403, "same role, different clients");
  assert.equal((await link(admin, home)).status, 200);
  assert.equal((await store.checkAgent(agent_id, "plane", "leer", home)).permitido, true);
  assert.equal((await link(admin, other)).status, 409, "a project belongs to one client for good");
  const second = randomUUID();
  assert.equal((await write(owner, { ...grant, clients: [project, second] })).status, 200);
  assert.equal((await f.as(owner, "PATCH", registry + "/" + other, { version: 1, plane_project_id: second })).status, 200);
  assert.equal((await store.checkAgent(agent_id, "plane", "leer", other)).permitido, true);
});

test("company agents: a project of no client reaches an agent through its client only when an owner, or whoever reads all, links it", async t => {
  const [owner, admin, reader] = Array.from({ length: 3 }, () => randomUUID());
  const f = await company(t, { names: { [owner]: "Sol", [admin]: "Luz", [reader]: "Mar" }, roles: { [admin]: "admin", [reader]: "admin" } });
  const registry = "/api/admin/client-registry", agent_id = "ag_aaaaaaaaaaaaaaaaaaaa", store = f.server.permisosStore;
  await store.setAgent(agent_id, "Informe", "active");
  const [home, hidden, free] = [await f.client("Taller"), await f.client("Escuela"), await f.client("Museo")];
  const write = async (...changes) => { const saved = await f.as(owner, "PUT", "/api/admin/permisos", { version: await store.version(), changes }); assert.equal(saved.status, 200, JSON.stringify(saved.body)); };
  const agent = (...clients) => ({ kind: "agente", agent_id, app: "plane", action: "leer", clients }), person = (user_id, app, clients) => ({ kind: "persona", user_id, app, action: "leer", clients });
  const read = async () => (await f.as(owner, "GET", registry)).body, version = async id => (await read()).clients.find(one => one.id === id).version;
  const link = async (who, id, plane_project_id, more = {}) => f.as(who, "PATCH", registry + "/" + id, { version: await version(id), plane_project_id, ...more });
  const reads = async project => (await store.checkAgent(agent_id, "plane", "leer", project)).permitido;
  const [first, loose, other, last] = Array.from({ length: 4 }, () => randomUUID());
  await write(agent(home, hidden), person(admin, "clientes", [home]), person(admin, "plane", [home]), person(reader, "clientes", "*"), person(reader, "plane", "*"));

  // Whether they see that client or not, and also in capitals or with a new name in the same request.
  for (const [id, project, more] of [[home, loose], [hidden, loose], [hidden, loose.toUpperCase()], [home, loose, { name: "Otro" }]]) {
    const before = await read(), refused = await link(admin, id, project, more);
    assert.deepEqual([refused.status, refused.body.error.code], [403, "agent_grant_out_of_scope"]);
    assert.deepEqual(await read(), before, "nothing is written");
    assert.equal(await reads(loose), false);
  }
  // Of a client that no agent has, as always.
  assert.equal((await link(admin, free, other)).status, 200);
  assert.equal(await reads(other), false);
  assert.equal((await link(owner, home, first)).status, 200);
  assert.equal(await reads(first), true);
  // The agent may have the client by a project it had. One that was already its own gives nothing new.
  await write(agent(first));
  assert.equal((await link(admin, home, loose)).status, 403);
  assert.equal((await link(admin, home, null)).status, 200);
  assert.equal((await link(admin, home, first)).status, 200);
  assert.equal((await link(reader, home, loose)).status, 200, "whoever reads all could give it by hand");
  assert.equal(await reads(loose), true);
  // An agent that has all has this one too, whoever links it.
  await write({ ...agent(), clients: "*" });
  assert.equal((await link(admin, home, last)).status, 200);
});

test("only owners change administrators, including older grants, exceptions and the access of a person's agent", async t => {
  const [owner, admin, peer, member] = Array.from({ length: 4 }, () => randomUUID());
  const f = await company(t, {
    names: { [owner]: "Sol", [admin]: "Luz", [peer]: "Mar", [member]: "Mel" },
    matrix: { ...MATRIX, roles: [...MATRIX.roles, { id: "office", label: "Oficina", access: { home: "full" } }] },
    roles: { [admin]: "admin", [peer]: "office", [member]: "carpentry" },
    accountsGateway: { async send() { return { ok: true }; } },
  });
  const put = (who, path, body) => f.as(who, "PUT", "/api/admin/" + path, body);
  const role = (who, user_id, role) => put(who, "roles", { user_id, role, is_owner: true });
  const assign = (who, user_id, member_type) => put(who, "membership", { user_id, member_type });
  const settings = (who, version, roles) => put(who, "config", { version, values: { "administran.roles": roles } });
  const permissions = async () => (await f.as(owner, "GET", "/api/admin/permisos")).body;
  const [a, b] = [await f.client("Taller"), await f.client("Escuela")];
  const personal = (user_id, clients) => ({ kind: "persona", user_id, app: "clientes", action: "leer", clients });
  const template = (role, clients) => ({ kind: "rol", role, app: "clientes", action: "leer", clients });
  const grants = (who, version, ...changes) => put(who, "permisos", { version, changes });
  // The exceptions limit a broader role grant. Removing one would reveal the other client.
  await f.give(admin, a, "clientes.leer", "context.leer");
  await f.give(peer, b, "clientes.leer", "context.leer");
  assert.equal((await grants(owner, (await permissions()).version, template("admin", "*"), template("office", "*"))).status, 200);
  // Make a previously ordinary role administer, without changing its assignments or grants.
  assert.equal((await settings(owner, 0, ["admin", "office"])).status, 200);
  const before = await permissions();
  for (const who of [admin, peer]) {
    const view = await f.as(who, "GET", "/auth/session?view_as=carpentry");
    assert.equal(view.body.user.can_manage_roles, true);
    assert.equal(view.body.user.is_owner, false);
    assert.deepEqual((await f.as(who, "GET", "/api/bff/v1/administrators")).body.administrators, [{ name: "Sol" }]);
    assert.equal((await settings(who, 1, ["carpentry"])).status, 403);
    for (const user of [owner, admin, peer]) {
      assert.equal((await role(who, user, "carpentry")).status, 403);
      for (const clients of ["*", null, [], [a, b]]) {
        const change = personal(user.toUpperCase(), clients);
        assert.equal((await grants(who, before.version, personal(member, "*"), change)).status, 403);
      }
    }
    for (const target of ["admin", "office"]) {
      assert.equal((await role(who, member, target)).status, 403);
      assert.equal((await grants(who, before.version, template(target, null))).status, 403);
      assert.equal((await put(who, "access", { version: 0, changes: [{ role: target, section: "home", level: "none" }] })).status, 403);
    }
    assert.equal((await assign(who, admin, "client")).status, 403);
    assert.equal((await assign(who, peer, "client")).status, 403);
  }
  assert.deepEqual(await permissions(), before);
  for (const [who, visible, hidden] of [[admin, a, b], [peer, b, a]]) {
    assert.deepEqual((await f.as(who, "GET", "/api/bff/v1/my-clients")).body.clients.map(c => c.id), [visible]);
    for (const read of [f.page, f.agent]) {
      assert.equal((await read(who, visible)).status, 200);
      assert.equal((await read(who, hidden)).status, 404, "a hidden client does not exist for this person");
    }
  }
  assert.equal((await grants(peer, before.version, personal(member, [a]), template("carpentry", [b]))).status, 200);
  assert.equal((await assign(admin, member, "client")).status, 200);
  assert.equal((await assign(admin, member, "team")).status, 200);
  assert.equal((await assign(owner, peer, "client")).status, 200);
  assert.equal((await assign(admin, peer, "team")).status, 403, "the stored assignment would be restored");
  assert.equal((await settings(owner, 1, ["admin"])).status, 200);
  assert.equal((await assign(admin, peer, "team")).status, 200, "office no longer administers");
  assert.equal((await role(admin, member, "office")).status, 200);
  assert.equal((await grants(admin, (await permissions()).version, template("office", [b]), personal(peer, [a]))).status, 200);
});
