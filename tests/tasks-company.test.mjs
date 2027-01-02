// Tareas in a company just installed: the real portal, the real way out and the real application, with an invented Plane. What
// the portal gives to the way out (docs/contracts/oiksys-way-out-v1.md, section 9), and that a key only passes where it has to.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import { join } from "node:path";
import { after, test } from "node:test";
import { bookshop, cafe, companyWithTasks, firstTasks, ownerThere, memberThere, someTasks } from "../test-support/company-with-tasks.mjs";
import { connector } from "../test-support/connected-agents.mjs";
import { task, uuid } from "../test-support/invented-plane.mjs";
import { endAllAgents } from "../src/agents-generation.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const BESIDE = "appointments", start = await companyWithTasks({ after }, { beside: BESIDE }), APP = "plane-tasks", KEY = "clave:plane-tasks";
// What only lacks «Permitir», and a name of no client of theirs, once the read is allowed.
const LOOKS = [{ app: "Inicio", purpose: "Leer lo que me espera en Inicio y qué ha pasado con lo que me preparó" }, { app: "Inicio", purpose: "Dejar en mi Inicio, solo para mí, lo que lee y espera mi respuesta" }, { app: "Búsqueda", purpose: "Buscar en OikSys lo mismo que encuentro yo" }], OPEN = { app: "Plane", purpose: "Ver mis tareas abiertas con cliente, estado y fecha", id: "plane-tasks.mine@1", kind: "read" };
const TEAM = { app: "Plane", purpose: "Ver las tareas abiertas del equipo en mis clientes, quién las lleva y para cuándo son", id: "plane-tasks.team@1", kind: "read" };
// Only an agent of somebody who administers hears of it.
const TEAM_ACTIVITY = { app: "Actividad", purpose: "Ver qué ha hecho el equipo y qué han consultado o preparado sus agentes, sin correos ni mensajes privados" };
const nobody = { status: 404, body: { error: { code: "not_found" }, reason: "no_client" } };
const people = [{ id: ownerThere, name: "Lucía", email: "lucia@example.test", key: "plane_api_lucia" }, { id: memberThere, name: "Mateo", email: "mateo@example.test", key: "plane_api_marked" }];
const grant = (user_id, clients, action = "leer") => ({ kind: "persona", user_id, app: APP, action, clients });

async function opened(t, wire) {
  const company = await start({ wire, projects: someTasks(), people });
  t.after(company.close);
  const as = async (who) => {
    const enter = await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = enter.headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
    const session = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
    const api = async (url, method = "GET", body, headers = {}) => {
      const answer = await fetch(company.address + url, { method, redirect: "manual", headers: { cookie, "content-type": "application/json", "x-csrf-token": session.csrf_token, ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }), text = await answer.text();
      return { status: answer.status, location: answer.headers.get("location"), text, body: answer.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
    };
    const internal = async (path, headers = {}) => (await fetch(`${company.address}/__internal?${new URLSearchParams({ path, headers: JSON.stringify(headers) })}`, { headers: { cookie } })).json();
    return { api, internal, id: session.id ?? session.user?.id, verify: (module, uri, more = {}) => internal("/internal/auth/v1/verify", { "x-oiksys-module": module, "x-forwarded-uri": uri, "x-forwarded-method": "GET", ...more }) };
  };
  const [owner, member] = [await as("dueno"), await as("empleado")], users = (await owner.api("/api/admin/people")).body.users;
  [owner.id, member.id] = ["Lucía Roble", "Mateo Lino"].map((name) => users.find((one) => one.display_name === name).id);
  return { company, as, owner, member, set: async (changes) => { const { version } = (await owner.api("/api/admin/permisos")).body; assert.equal((await owner.api("/api/admin/permisos", "PUT", { version, changes })).status, 200); } };
}
const named = (who, person, account) => who.api(`/api/tareas/_key/people/${person.id}`, "PUT", { account });

test("each pass is good at its own addresses and at no other, and whoever has no permission has neither", { timeout: 60_000 }, async (t) => {
  const { owner, member, as, set } = await opened(t);
  const own = ["/tareas/", "/tareas/page.js", "/api/tareas/v1/lista", "/tareas/key/", "/tareas/_keys/"], key = ["/tareas/_key/", "/tareas/_key/page.js", "/api/tareas/_key/me", "/api/tareas/_key/people/x"];
  for (const uri of [...own, ...key]) for (const module of [APP, KEY]) assert.equal((await member.verify(module, uri)).status, 403, "without any permission: " + module + uri);
  assert.equal((await member.api("/api/tareas/_key/me")).status, 403);
  assert.equal((await member.verify(KEY, "/tareas/_key/", { accept: "text/html" })).location, "/_shell/sin-acceso/plane-tasks/");
  await firstTasks(owner.api, (a) => [grant(owner.id, "*"), grant(member.id, [a])]);
  for (const uri of own) assert.deepEqual([(await member.verify(APP, uri)).status, (await member.verify(KEY, uri)).status], [204, 403], uri);
  for (const uri of key) assert.deepEqual([(await member.verify(APP, uri)).status, (await member.verify(KEY, uri)).status], [403, 204], uri);
  // No other spelling goes to either.
  for (const uri of ["/tareas/_key", "/api/tareas/_key", "/tareas/_KEY/", "/api/tareas/_Key/me", "/tareas/%5Fkey/", "/tareas/_%6bey/", "/tareas//_key/", "//tareas/_key/", "/tareas/./_key/", "/tareas/x/../_key/", "/api/tareas/v1/../_key/me", "/tareas/_key/../"])
    for (const module of [APP, KEY]) { const { status, pass } = await member.verify(module, uri); assert.ok([400, 403].includes(status) && !pass, module + uri); }
  assert.equal((await member.verify(KEY, "/tareas/x/_key/")).status, 403);
  // Each one says which it is, and the application goes on being the one that the portal looks at.
  const [a, b] = [(await owner.verify(APP, "/tareas/")).pass, (await owner.verify(KEY, "/tareas/_key/")).pass], claims = (pass) => JSON.parse(Buffer.from(pass.split(".")[1], "base64url"));
  assert.deepEqual([claims(a).aud, claims(b).aud], [APP, KEY]);
  const { status, body: me } = await owner.internal("/internal/identity/v1/me", { "x-oiksys-identity": b });
  assert.deepEqual([status, me.user.id, me.capabilities.manage_people, me.clients, me.clientes.length], [200, owner.id, true, [], 2]);
  const pass = (await member.verify(KEY, "/tareas/_key/")).pass, asked = () => member.internal("/internal/identity/v1/me", { "x-oiksys-identity": pass });
  assert.deepEqual([(await asked()).body.capabilities.manage_people, (await asked()).body.clientes.length], [false, 1]);
  // Taken away while the pass still lasts.
  await set([grant(member.id, null)]);
  assert.equal((await asked()).status, 403);
  assert.equal((await member.verify(KEY, "/tareas/_key/")).status, 403);
  // A change needs the proof of the session, as any other.
  assert.equal((await owner.api("/api/tareas/_key/me", "PUT", { key: "x" }, { "x-csrf-token": "bad" })).status, 403);
  for (const who of ["invitado", "pendiente"]) assert.equal((await (await as(who)).verify(KEY, "/api/tareas/_key/me")).status, 403, who);
  assert.equal((await fetch((await opened(t)).company.address + "/api/tareas/_key/me")).status, 401);
});

test("the portal says the project of each client and until when a key is good, and only to an application that goes out", { timeout: 60_000 }, async (t) => {
  const { owner, member, company, set } = await opened(t), [a, b] = await firstTasks(owner.api, (first) => [grant(owner.id, "*"), grant(member.id, [first])]);
  const ask = (query, authorization = company.authorization) => member.internal("/internal/permisos/v1/clientes?" + new URLSearchParams({ app: APP, accion: "leer", ...query }), { authorization });
  assert.deepEqual((await ask({ persona: owner.id, con: "proyectos" })).body.proyectos, { [a]: bookshop, [b]: cafe });
  assert.deepEqual((await ask({ persona: member.id, con: "proyectos" })).body.proyectos, { [a]: bookshop });
  assert.deepEqual((await ask({ persona: member.id, con: "proyectos", accion: "terminar" })).body.proyectos, {});
  assert.equal("proyectos" in (await ask({ persona: member.id })).body, false);
  const office = (await owner.api("/api/admin/client-registry", "POST", { name: "La oficina" })).body.id;
  assert.ok(office);
  assert.equal((await ask({ persona: owner.id, con: "proyectos" })).body.office, office);
  assert.equal("office" in (await ask({ persona: member.id, con: "proyectos" })).body, false);
  assert.equal("office" in (await ask({ persona: owner.id })).body, false);
  // Citas is installed too, and does not go out: what it may ask is what it always could, and not where the clients are outside.
  await set([{ ...grant(member.id, [a]), app: BESIDE }]);
  const asBeside = (more) => ask({ persona: member.id, app: BESIDE, ...more }, company.besides), plain = await asBeside();
  assert.deepEqual([plain.status, plain.body.clientes, "proyectos" in plain.body], [200, [a], false]);
  for (const more of [{ con: "proyectos" }, { con: "proyectos", app: APP }]) { const { status, body } = await asBeside(more); assert.deepEqual([status, body], [403, { error: { code: "app_forbidden" } }]); }
  const one = async () => (await member.internal("/internal/permisos/v1/personas/" + member.id, { authorization: company.authorization })).body;
  const before = await one();
  assert.match(before.agents_generation, /^[0-9a-f-]{36}$/);
  assert.equal(before.name, "Mateo Lino");
  const beside = (await member.internal("/internal/permisos/v1/personas/" + member.id, { authorization: company.besides })).body;
  assert.deepEqual([beside.user_id, "name" in beside, "agents_generation" in beside], [member.id, false, false], "neither to an application that does not go out");
  await company.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [member.id]);
  const removed = await one();
  assert.deepEqual([removed.member_type, removed.name, removed.permisos, removed.agents_generation !== before.agents_generation], [null, null, {}, true]);
  assert.equal((await member.internal("/internal/permisos/v1/personas/" + randomUUID(), { authorization: company.authorization })).body.agents_generation, null);
});

test("a person connects, sees what is theirs, and the application never sees the key", { timeout: 60_000 }, async (t) => {
  const { owner, member, company, as } = await opened(t), [a] = await firstTasks(owner.api, (first) => [grant(owner.id, "*"), grant(member.id, [first])]);
  const list = async (who) => (await who.api("/api/tareas/v1/lista")).body, titles = ({ items }) => items.map(({ title }) => title);
  assert.equal((await list(member)).state, "not_named");
  assert.equal((await named(member, member, "mateo@example.test")).status, 403);
  assert.equal((await named(owner, member, "mateo@example.test")).status, 200);
  assert.equal((await list(member)).state, "named");
  assert.equal((await member.api("/api/tareas/_key/me", "PUT", { key: "plane_api_lucia" })).body.error.code, "another_account");
  assert.equal((await member.api("/api/tareas/_key/me", "PUT", { key: "plane_api_marked" })).status, 200);
  const seen = await list(member);
  assert.deepEqual([titles(seen), seen.items[0].client], [["Llamar al transportista"], a], "of the café he sees nothing: OikSys says no");
  await named(owner, owner, "lucia@example.test"); await owner.api("/api/tareas/_key/me", "PUT", { key: "plane_api_lucia" });
  assert.equal(titles(await list(owner)).length, 5);
  assert.ok((await member.api("/api/tareas/v1/inicio")).body.items.length === 1);
  assert.ok(company.received.length > 0 && !company.received.some((line) => line.includes("_key")), "nothing of the page of the key reaches the application");
  // Removed and invited again before anybody looked: neither the key nor the name is good.
  await company.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [member.id]);
  assert.notEqual((await member.api("/api/tareas/v1/lista")).status, 200);
  await company.db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [member.id]);
  assert.equal((await list(await as("empleado"))).state, "ended");
  assert.deepEqual([company.keys(), company.keep.left().map(({ reason }) => reason)], [[owner.id], ["access_ended"]]);
});

test("whoever may not hand over learns nothing of who could receive: it is refused before anybody is looked for", { timeout: 60_000 }, async (t) => {
  const { owner, member, company, as, set } = await opened(t);
  await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  await named(owner, owner, "lucia@example.test"); await owner.api("/api/tareas/_key/me", "PUT", { key: "plane_api_lucia" });
  await named(owner, member, "mateo@example.test"); await member.api("/api/tareas/_key/me", "PUT", { key: "plane_api_marked" });
  const mine = (await member.api("/api/tareas/v1/lista")).body.items.find(({ title }) => title === "Llamar al transportista"), who = (by = member) => by.api("/api/tareas/v1/personas?item=" + mine.id), hand = (to, by = member) => by.api("/api/tareas/v1/pasar", "POST", { item: mine.id, revision: mine.revision, to });
  const answers = async () => (await Promise.all([who(), hand(owner.id), hand(randomUUID())])).map(({ status, body }) => [status, body.error?.code]);
  // The way out gives the members of a project to whoever may read it, so this is of the application.
  assert.deepEqual(await answers(), [[403, "forbidden"], [403, "forbidden"], [403, "forbidden"]]);
  await set([grant(member.id, "*", "terminar")]);
  assert.deepEqual(await answers(), [[403, "forbidden"], [403, "forbidden"], [403, "forbidden"]]);
  await set([grant(member.id, "*", "pasar")]);
  // Another session: for the pass of this one, that lasts some seconds, the way out keeps what the portal answered to a reading.
  const again = await as("empleado");
  assert.deepEqual([(await who(again)).body, (await hand(randomUUID(), again)).body.error?.code, (await hand(owner.id, again)).body], [{ people: [{ id: owner.id, name: "Lucía" }] }, "cannot_receive", { done: true }]);
  assert.ok(company.plane.asked.filter(({ path }) => path.endsWith("/project-members-lite/")).length <= 3, "only the ones who may hand over were looked for");
  assert.equal(company.plane.asked.filter(({ method }) => method === "PATCH").length, 1);
});

test("the portal signs the pass of the key only for an application that goes out, through the peer it already has", async (t) => {
  const { loadIdentityConfig } = await import("../src/identity/config.mjs"), dir = await tempDir(t, "identity-");
  const file = join(dir, "signing");
  writeFileSync(file, generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  const env = { OIKSYS_IDENTITY_KEY_FILE: file, OIKSYS_IDENTITY_KID: "installation", OIKSYS_IDENTITY_PEERS: JSON.stringify({ proxy: ["10.0.0.1"], [APP]: ["10.0.0.2"] }) };
  const { signer, isInternalRequest } = await loadIdentityConfig(env, () => {});
  assert.deepEqual([...signer.modules].sort(), [BESIDE, KEY, APP], "Citas has no pass of the key");
  assert.ok(signer.allowsMember(KEY, "team") && !signer.allowsMember(KEY, "client"));
  const from = (ip) => ({ socket: { remoteAddress: ip }, headers: {} });
  assert.deepEqual([await isInternalRequest(from("10.0.0.2"), APP), await isInternalRequest(from("10.0.0.3"), APP), await isInternalRequest(from("10.0.0.2"), KEY)], [true, false, false]);
  const { ROUTES } = await import("../src/modules.mjs");
  assert.equal(ROUTES.find(({ id }) => id === APP).outside, "https://plane.example.test/demo");
});

async function taskConsent(member, mine, allowed = false, operation = "plane-tasks.mine@1") {
  const agent = (await member.api("/api/bff/v1/agents")).body.agents.find(one => one.id === mine.id);
  const read = agent.reads.find(one => one.id === operation);
  assert.equal(read.allowed, allowed);
  return "/api/bff/v1/agents/" + mine.id + "/reads/" + read.stamp;
}

test("the first start keeps earlier Citas and Tareas consent through reordered declarations", async t => {
  const wire = connector();
  const { owner, member, company: { db, signer, readApp, listReads }, set } = await opened(t, wire);
  const [a] = await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  await set([{ ...grant(member.id, "*"), app: BESIDE }]);
  const mine = await wire.connect(db, member.id), other = await wire.connect(db, member.id);
  const { AppReads } = await import("../src/app-reads.mjs");
  const { INSTALLED } = await import("../src/modules.mjs");
  const { PermissionsStore } = await import("../src/permissions.mjs");
  const { MATRIX } = await import("../src/installation-roles.mjs");
  const context = { db, permissions: new PermissionsStore(db, MATRIX) };
  const before = new Map(INSTALLED);
  const prior = (app, op) => createHash("sha256").update(JSON.stringify([
    app.readInstances[op.id + "@" + op.version], op, app.outside])).digest("hex");
  const reverse = obj => Object.fromEntries(Object.entries(obj).reverse());
  const start = async () => {
    const reads = new AppReads({ context, signer });
    await reads.prepare();
    return reads;
  };
  for (const app of before.values()) {
    const op = app.manifest.agent_operations[0], id = op.id + "@" + op.version;
    for (const connection of [mine, other]) {
      const earlier = app.id === BESIDE ? { ...op, purpose: "Ver la fecha y hora de la próxima cita de un cliente",
        input: { client: { type: "string", maxLength: 200 } }, output: { ...op.output, maxItems: 1, statuses: ["complete"] } }
        : { ...op, path: op.path + "/different" };
      const stamp = prior(app, connection === mine ? op : earlier);
      await db.run(`INSERT INTO oiksys_app_read_grants (person_id, connection_id, generation, operation, stamp, at)
        VALUES ($1,$2,$3,$4,$5,123)`, [member.id, connection.id, connection.agents_generation, id, stamp]);
    }
  }
  const saved = () => db.query("SELECT * FROM oiksys_app_read_grants ORDER BY id");
  const original = await saved(), first = await start(), converted = await saved();
  assert.deepEqual(converted, original.map(row => row.connection_id === mine.id
    ? { ...row, stamp: first.reads.get(row.operation).stamp } : row));
  assert.equal((await listReads(mine)).body.operations.length, 2);
  assert.deepEqual((await listReads(other)).body.operations, []);
  assert.equal((await readApp(other, { operation: "appointments.next@1", period: "week" })).status, 404, "the old next-only consent grants no calendar");
  assert.equal((await readApp(mine)).status, 200);
  assert.equal((await readApp(mine, { operation: "appointments.next@1", client: a })).status, 200);
  try {
    for (const [name, app] of before) {
      const op = app.manifest.agent_operations[0], fields = reverse(op.output.fields);
      const changed = reverse({ ...op, output: reverse({ ...op.output, fields }) });
      INSTALLED.set(name, { ...app, manifest: { ...app.manifest, agent_operations: [changed, ...app.manifest.agent_operations.slice(1)] } });
    }
    const next = await start();
    for (const [id, op] of first.reads) assert.equal(next.reads.get(id).stamp, op.stamp);
    assert.deepEqual(await saved(), converted);
    const tasks = INSTALLED.get(APP);
    INSTALLED.set(APP, { ...tasks, outside: "https://other.example.test/demo" });
    assert.notEqual((await start()).reads.get("plane-tasks.mine@1").stamp, first.reads.get("plane-tasks.mine@1").stamp);
  } finally { for (const [name, app] of before) INSTALLED.set(name, app); }
  assert.equal((await member.api(await taskConsent(member, mine, true), "DELETE")).status, 200);
  await start();
  assert.deepEqual((await listReads(mine)).body.operations.map(op => op.id), ["appointments.next@1"]);
  assert.equal((await readApp(mine)).status, 404);
});

test("persistent task reads for one connection: the same open rows as Inicio, with no buttons, and no trace of a client withdrawn", async t => {
  const wire = connector();
  const { owner, member, company: { db, plane, readApp, listReads }, set } = await opened(t, wire);
  const [a, b] = await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  const mine = await wire.connect(db, member.id), other = await wire.connect(db, member.id), theirs = await wire.connect(db, owner.id);
  const path = await taskConsent(member, mine);
  const hidden = { status: 404, body: { error: { code: "not_found" } } };
  assert.deepEqual(await readApp(mine), hidden);
  assert.deepEqual(await listReads(mine), { status: 200, body: { operations: [], changes: [], not_allowed: [...LOOKS, OPEN, TEAM] } });
  assert.equal((await owner.api(path, "PUT")).status, 404);
  assert.equal((await member.api(path, "PUT", undefined, { "x-csrf-token": "bad" })).status, 403);
  assert.equal((await member.api(path.slice(0, -2) + "xx", "PUT")).status, 404);
  const allowed = await member.api(path, "PUT");
  assert.equal(allowed.status, 200);
  assert.deepEqual(allowed.body, { allowed: true });
  assert.equal(await taskConsent(member, mine, true), path);
  const { AppReads } = await import("../src/app-reads.mjs");
  const { INSTALLED } = await import("../src/modules.mjs");
  const app = INSTALLED.get(APP), op = app.manifest.agent_operations[0], id = op.id + "@" + op.version;
  const context = { permissions: { snapshot: fn => db.tx(fn), person: async () => ({ role: "member", permisos: { clientes: { leer: true }, [APP]: { leer: true } } }) } };
  const afterRestart = async () => {
    const store = new AppReads({ context, signer: { allowsMember: () => true } });
    return (await store.offered(member.id))(mine, true).find(r => r.id === id);
  };
  assert.equal((await afterRestart()).allowed, true);
  try {
    const wider = { ...op, output: { ...op.output, fields: { ...op.output.fields, extra: { type: "date" } } } };
    INSTALLED.set(APP, { ...app, manifest: { ...app.manifest, agent_operations: [wider] } });
    assert.equal((await afterRestart()).allowed, false);
    INSTALLED.set(APP, { ...app, readInstances: { [id]: "a".repeat(32) } });
    assert.equal((await afterRestart()).allowed, false);
  } finally { INSTALLED.set(APP, app); }
  const { missing_permissions, not_allowed, ...listed } = (await listReads(mine)).body;
  assert.deepEqual(not_allowed, [...LOOKS, TEAM]);
  assert.deepEqual(listed, { operations: [
    { id: "plane-tasks.mine@1", purpose: "Ver mis tareas abiertas con cliente, estado y fecha", inputs: [] }], changes: [] });
  assert.ok(missing_permissions.some(row => row.permission === "Crear y copiar tareas"));
  assert.deepEqual((await listReads(other)).body.operations, []);
  assert.deepEqual(await readApp(other), hidden);
  assert.deepEqual(await readApp(theirs), hidden);
  assert.deepEqual(await readApp(mine, { operation: "absent" }), hidden);
  assert.equal((await readApp(mine, { client_id: a })).status, 400);
  assert.equal((await readApp(mine)).body.status, "no_key");
  await named(owner, member, people[1].email);
  assert.equal((await member.api("/api/tareas/_key/me", "PUT", { key: people[1].key })).status, 200);
  const home = (await member.api("/api/tareas/v1/inicio")).body.items;
  assert.equal(home.length, 2);
  const rows = home.map(({ id, title, due, context, revision, client }) => ({ id, title, due, state: context, revision,
    client: { id: client.id, name: client.id === a ? "Librería Papel de Río" : "Café de la Plazuela" } }));
  const answer = await readApp(mine);
  assert.deepEqual(answer, { status: 200, body: { operation: "plane-tasks.mine@1", status: "complete", items: rows } });
  assert.equal((await member.internal("/internal/identity/v1/me", { "x-oiksys-identity": wire.pass })).status, 404, "over even before expiry");
  const [record] = await db.query("SELECT * FROM oiksys_app_reads ORDER BY id DESC LIMIT 1");
  assert.deepEqual([record.person_id, record.connection_id, record.operation, JSON.parse(record.clients).sort()],
    [member.id, mine.id, "plane-tasks.mine@1", [a, b].sort()]);
  assert.ok(!JSON.stringify(record).includes(rows[0].title));
  await set([{ ...grant(member.id, [a]), app: "clientes" }]);
  assert.deepEqual(await readApp(mine), { status: 200, body: { ...answer.body, items: rows.filter(one => one.client.id === a) } });
  plane.projects[bookshop].tasks.length = 0;
  assert.deepEqual((await readApp(mine)).body, { ...answer.body, items: [] }, "fresh despite the page cache");
  plane.fault = () => 502;
  assert.equal((await readApp(mine)).status, 503);
  plane.fault = () => null;
  await db.run("ALTER TABLE oiksys_app_reads ADD CONSTRAINT full_disk CHECK (false) NOT VALID");
  assert.equal((await readApp(mine)).status, 503);
  await db.run("ALTER TABLE oiksys_app_reads DROP CONSTRAINT full_disk");
  assert.equal((await member.api(path, "DELETE")).status, 200);
  assert.deepEqual(await readApp(mine), hidden);
  assert.deepEqual(await listReads(mine), { status: 200, body: { operations: [], changes: [], not_allowed: [...LOOKS, OPEN, TEAM] } });
});

test("team tasks require a separate yes, this person's clients and their own view in Plane", async t => {
  const wire = connector(), { owner, member, company: { db, plane, readApp, listReads }, set } = await opened(t, wire);
  const [a, b] = await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  const all = await wire.connect(db, owner.id), one = await wire.connect(db, member.id), other = await wire.connect(db, member.id);
  const team = connection => readApp(connection, { operation: TEAM.id }), page = who => who.api("/api/tareas/v1/equipo");
  const yes = await taskConsent(member, one, false, TEAM.id);
  await member.api(await taskConsent(member, one), "PUT");
  assert.equal((await team(one)).status, 404);
  assert.ok((await listReads(one)).body.not_allowed.some(op => op.id === TEAM.id));
  assert.equal((await member.api(yes, "PUT")).status, 200);
  assert.equal((await team(other)).status, 404);
  assert.equal((await team(one)).body.status, "no_key");
  assert.equal((await readApp(one, { operation: TEAM.id, client: a })).status, 400);
  await owner.api(await taskConsent(owner, all, false, TEAM.id), "PUT");
  for (const [i, person] of [owner, member].entries()) {
    await named(owner, person, people[i].email);
    assert.equal((await person.api("/api/tareas/_key/me", "PUT", { key: people[i].key })).status, 200);
  }
  const books = plane.projects[bookshop], coffee = plane.projects[cafe];
  books.tasks.push(task(6, { name: "Sin dueño", target_date: "2020-03-01", created_by: memberThere }));
  coffee.tasks[0].target_date = "2020-02-01";
  const seen = (await team(all)).body;
  assert.equal(seen.status, "complete");
  assert.deepEqual(seen.items[0].assignees, ["Lucía", "Mateo"]);
  assert.deepEqual(seen.items[1].assignees, []);
  assert.equal(seen.items[0].client.name, "Café de la Plazuela");
  assert.equal(seen.items[1].client.name, "Librería Papel de Río");
  assert.ok(seen.items.every(row => row.url.startsWith(plane.address + "/demo/browse/") && !row.title.includes("Ya está hecha")));
  assert.ok(!JSON.stringify(seen).includes("@example.test"));
  assert.deepEqual((await page(owner)).body, { status: "complete", late: 3, assignees: ["Lucía", "Mateo"], unassigned: true });

  // Still in both projects in Plane. Only one in the portal, and even there a guest can see only what they created.
  await set([{ ...grant(member.id, [a]), app: "clientes" }]);
  books.members = { ...books.members, [memberThere]: 5 };
  const at = plane.asked.length;
  assert.deepEqual((await team(one)).body.items, [seen.items[1]]);
  assert.deepEqual((await page(member)).body, { status: "incomplete", unread: [a], late: 1, assignees: [], unassigned: true });
  assert.ok(plane.asked.slice(at).every(req => req.key === people[1].key && req.project !== cafe));
  assert.deepEqual((await readApp(one)).body.items, [], "the team list did not populate the personal one");
  const [record] = await db.query("SELECT * FROM oiksys_app_reads WHERE operation=$1 AND person_id=$2 ORDER BY id DESC LIMIT 1", [TEAM.id, member.id]);
  assert.deepEqual(JSON.parse(record.clients), [a]);
  assert.ok(!JSON.stringify(record).includes("Sin dueño"));

  // An owner of the portal cannot see a project Plane refuses. No partial total even when the remaining list is empty.
  delete coffee.members[ownerThere];
  books.members[memberThere] = 15;
  books.tasks.length = 0;
  assert.deepEqual((await team(all)).body, { operation: TEAM.id, status: "incomplete", items: [], unread: ["Café de la Plazuela"] });
  assert.deepEqual((await page(owner)).body, { status: "incomplete", unread: [b] });
  assert.deepEqual((await page(member)).body, { status: "complete", late: 0, assignees: [], unassigned: false });
  assert.equal((await team(one)).body.status, "complete");
  books.tasks.push(task(7, { name: "No entregar", created_by: memberThere }));
  plane.after = async ({ project }) => {
    if (project !== bookshop) return;
    await member.api(yes, "DELETE");
    await member.api(yes, "PUT");
  };
  assert.deepEqual(await team(one), { status: 404, body: { error: { code: "not_found" } } });
  plane.after = async ({ project }) => { if (project === bookshop) await set([{ ...grant(member.id, [b]), app: "clientes" }]); };
  assert.equal((await page(member)).status, 403, "losing the client mid-read withholds the entire line");
});

test("the team read keeps visible late tasks and names a restricted project even when the guest sees no rows", async t => {
  const wire = connector(), { owner, company: { db, plane, readApp } } = await opened(t, wire);
  const [, b] = await firstTasks(owner.api, () => [grant(owner.id, "*")]);
  assert.equal((await owner.api("/api/admin/client-registry", "POST", { name: "La oficina" })).status, 201);
  const agent = await wire.connect(db, owner.id);
  await owner.api(await taskConsent(owner, agent, false, TEAM.id), "PUT");
  await named(owner, owner, people[0].email);
  assert.equal((await owner.api("/api/tareas/_key/me", "PUT", { key: people[0].key })).status, 200);
  const team = async () => (await readApp(agent, { operation: TEAM.id })).body;
  const line = async () => (await owner.api("/api/tareas/v1/equipo")).body;
  const books = plane.projects[bookshop], coffee = plane.projects[cafe];
  books.tasks = [task(41, { name: "Entregar el pedido", target_date: "2020-06-02", assignees: [memberThere] })];
  coffee.tasks = [task(42, { name: "Avisar al reparto", target_date: "2020-06-01", created_by: memberThere })];
  coffee.members = { ...coffee.members, [ownerThere]: 5 };
  const partial = { status: "incomplete", unread: [b] }, gap = ["Café de la Plazuela"];
  const at = plane.asked.length, restricted = await team();
  assert.deepEqual([restricted.status, restricted.unread, restricted.items.map(row => row.title)], ["incomplete", gap, ["Entregar el pedido"]]);
  assert.deepEqual(await line(), { ...partial, late: 1, assignees: ["Mateo"], unassigned: false });
  assert.equal(plane.asked.slice(at).filter(req => req.path.endsWith("/projects/")).length, 2, "one role check for each read, even across projects");
  books.tasks = [];
  assert.deepEqual(await line(), partial, "no zero from the guest's apparently empty project");
  assert.deepEqual(await team(), { operation: TEAM.id, status: "incomplete", items: [], unread: gap });
  coffee.guest_view_all_features = true;
  assert.deepEqual(await line(), { status: "complete", late: 1, assignees: [], unassigned: true });
  const broad = await team();
  assert.deepEqual([broad.status, broad.items.map(row => row.title)], ["complete", ["Avisar al reparto"]]);
  coffee.reported = { member_role: undefined };
  assert.deepEqual(await line(), { ...partial, late: 1, assignees: [], unassigned: true });
  assert.deepEqual((await team()).unread, gap);
  delete coffee.reported;
  coffee.members[ownerThere] = 15;
  const unlinked = (await owner.api("/api/admin/client-registry", "POST", { name: "Otro cliente" })).body.id;
  assert.deepEqual((await line()).unread, [unlinked]);
  assert.deepEqual((await team()).unread, ["Otro cliente"]);
});

test("a withdrawal while waiting for Plane stops the whole answer, even its size", async t => {
  const wire = connector(), { owner, member, company: { db, plane, readApp }, set } = await opened(t, wire);
  const [a] = await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  const mine = await wire.connect(db, member.id);
  await named(owner, member, people[1].email);
  await member.api("/api/tareas/_key/me", "PUT", { key: people[1].key });
  assert.equal((await member.api(await taskConsent(member, mine), "PUT")).status, 200);
  plane.fault = ({ project }) => project === cafe ? 503 : null;
  assert.equal((await readApp(mine)).body.status, "incomplete");
  plane.fault = () => null;
  const path = await taskConsent(member, mine, true);
  plane.after = async ({ project }) => {
    if (project !== cafe) return;
    assert.equal((await member.api(path, "DELETE")).status, 200);
    assert.equal((await member.api(path, "PUT")).status, 200);
  };
  assert.equal((await readApp(mine)).status, 404, "a new choice cannot revive the call that was cut");
  plane.after = async ({ project }) => { if (project === cafe) await set([{ ...grant(member.id, [a]), app: "clientes" }]); };
  assert.deepEqual(await readApp(mine), { status: 404, body: { error: { code: "not_found" } } });
  assert.equal((await db.query("SELECT * FROM oiksys_app_reads")).length, 1);
});

test("task consent lasts on an open connection and cannot outlive its generation or MCP access", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const wire = connector(), { owner, member, company: { db, readApp } } = await opened(t, wire);
  await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  const mine = await wire.connect(db, member.id), path = await taskConsent(member, mine);
  assert.equal((await member.api(path, "PUT")).status, 200);
  t.mock.timers.tick(660000);
  assert.equal((await readApp(mine)).status, 200);
  mine.areas.mcp = "none";
  assert.equal((await readApp(mine)).status, 404);
  mine.areas.mcp = "read";
  await db.run("UPDATE oiksys_users SET agents_generation=$2 WHERE id=$1", [member.id, randomUUID()]);
  assert.equal((await readApp(mine)).status, 404);
  assert.equal((await member.api(path, "PUT")).status, 404);
});

test("Citas and Tareas share one connection but no consent and no hidden client", async t => {
  const wire = connector();
  const { owner, member, company: { db, visits, readApp, listReads }, set } = await opened(t, wire);
  const [a, b] = await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  await set([{ ...grant(owner.id, "*"), app: BESIDE }, { ...grant(member.id, [a]), app: BESIDE }]);
  const mine = await wire.connect(db, owner.id), other = await wire.connect(db, member.id, { program: "Codex" });
  const operation = "appointments.next@1", name = "Café de la Plazuela";
  const next = (who, client) => readApp(who, { operation, client });
  const allow = async (person, agent) => {
    const { reads } = (await person.api("/api/bff/v1/agents")).body.agents.find(one => one.id === agent.id);
    const choice = reads.find(one => one.id === operation);
    assert.equal(choice.allowed, false);
    assert.equal((await person.api("/api/bff/v1/agents/" + agent.id + "/reads/" + choice.stamp, "PUT")).status, 200);
  };
  const hidden = { status: 404, body: { error: { code: "not_found" } } };
  assert.equal((await owner.api(await taskConsent(owner, mine), "PUT")).status, 200);
  for (const id of [operation, "other.uninstalled@1"]) {
    wire.asked.length = 0;
    assert.deepEqual(await readApp(mine, { operation: id, client: b }), hidden);
    assert.deepEqual(wire.asked, ["GET people/" + owner.id]);
  }
  await allow(owner, mine);
  await allow(member, other);
  assert.deepEqual((await listReads(other)).body.operations.map(r => [r.id, r.inputs]), [[operation, ["client", "period", "from_date", "to_date"]]]);
  assert.equal((await listReads(mine)).body.operations.length, 2);
  assert.deepEqual(await readApp(other), hidden);
  assert.equal((await next(mine)).status, 400);
  assert.equal((await readApp(mine, { client: b })).status, 400);
  assert.deepEqual(await next(other, a), { status: 200, body: { operation, status: "complete", items: [], client: "Librería Papel de Río" } });
  const id = randomUUID(), reason = "Reunión privada";
  visits.make({ id, client: b, date: "2030-01-09", time: "15:20", reason }, owner.id);
  visits.make({ id: randomUUID(), client: b, date: "2030-01-07", time: "13:45", reason }, owner.id);
  const page = await owner.api("/api/citas/v1/cliente?client=" + b);
  assert.match(page.text, /15:20/);
  assert.match(page.text, /Reunión privada/);
  const expected = (date, time) => ({ status: 200, body: { operation, status: "complete", items: [{ date, time, client: { id: b, name } }], client: name } });
  assert.deepEqual(await next(mine, "  cafe   de la PLAZUELA "), expected("2030-01-09", "15:20"));
  visits.move({ id, revision: 0, date: "2030-01-10", time: "09:15" });
  assert.deepEqual(await next(mine, b), expected("2030-01-10", "09:15"));
  for (const client of [b, name, "la Plazuela", "Ausente", "cl_absent"]) assert.deepEqual(await next(other, client), nobody);
  await set([{ ...grant(owner.id, [a]), app: "clientes" }]);
  for (const client of [b, name]) assert.deepEqual(await next(mine, client), nobody);
  const records = await db.query("SELECT * FROM oiksys_app_reads ORDER BY id");
  assert.deepEqual(records.map(r => [r.person_id, r.connection_id, r.operation, JSON.parse(r.clients)]), [
    [member.id, other.id, operation, [a]], [owner.id, mine.id, operation, [b]], [owner.id, mine.id, operation, [b]]]);
  assert.doesNotMatch(JSON.stringify(records), /privada|15:20|09:15/);
  await set([{ ...grant(owner.id, "*"), app: "clientes" }]);
  assert.deepEqual(await next(mine, b), expected("2030-01-10", "09:15"), "the same grant is usable again");
  await db.run("UPDATE oiksys_clients SET name=$1 WHERE id=$2", ["Cafe  de la Plazuela", a]);
  assert.deepEqual(await next(mine, name), expected("2030-01-10", "09:15"));
  assert.deepEqual((await next(mine, " CAFE de la   PLAZUELA ")).body.items, []);
  assert.deepEqual(await next(mine, "Càfe de la Plazuela"), nobody, "two matches only after ignoring accents");
  assert.deepEqual((await next(other, name)).body.items, [], "only one visible match");
});

for (const waiting of ["session", "connector"]) test(`withdrawing a read wins over an earlier grant still waiting for the ${waiting}`, async t => {
  const wire = connector();
  const { owner, member, company: { db, readApp, listReads } } = await opened(t, wire);
  await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  const mine = await wire.connect(db, member.id), path = await taskConsent(member, mine);
  const started = Promise.withResolvers(), resume = Promise.withResolvers();
  const [service, method, match] = waiting === "session" ? [db, "query", "FROM sessions"] : [wire, "fetch", "/people/"];
  const original = service[method];
  service[method] = async (...args) => {
    if (args[0].includes(match)) {
      service[method] = original;
      started.resolve();
      await resume.promise;
    }
    return original.apply(service, args);
  };
  const granting = member.api(path, "PUT");
  await started.promise;
  try {
    assert.equal((await member.api(path, "DELETE")).status, 200);
  } finally { resume.resolve(); }
  assert.equal((await granting).status, 404);
  assert.deepEqual((await listReads(mine)).body.operations, []);
  assert.equal((await readApp(mine)).status, 404);
  assert.equal((await member.api(path, "PUT")).status, 200);
  assert.equal((await readApp(mine)).status, 200);
});

const MINE = "plane-tasks.mine@1", NEXT = "appointments.next@1", SEARCH = "oiksys.search@1", HOME = "oiksys-home.read@1", LEAVE = "oiksys-home.leave@1";
const missing = { status: 404, body: { error: { code: "not_found" } } };

async function allowBoth(person, agent) {
  // Inicio and the search of the portal have a line of their own, the first ones (agent-home.test.mjs, agent-search.test.mjs).
  const [home, leave, search, ...reads] = (await person.api("/api/bff/v1/agents")).body.agents.find(one => one.id === agent.id).reads
    .filter(one => one.id !== "oiksys-activity.read@1");
  assert.deepEqual([home, leave, search, ...reads].map(r => [r.id, r.allowed]), [[HOME, false], [LEAVE, false], [SEARCH, false], [MINE, false], [TEAM.id, false], [NEXT, false]]);
  assert.deepEqual(reads.map(row => row.app), ["Plane", "Plane", "Citas"]);
  const paths = {};
  for (const { id, stamp } of reads) {
    if (id === TEAM.id) continue;
    paths[id] = "/api/bff/v1/agents/" + agent.id + "/reads/" + stamp;
    assert.equal((await person.api(paths[id], "PUT")).status, 200);
  }
  return paths;
}

test("three projects and two accounts: the same open rows as Inicio and only each person's appointments", async t => {
  const wire = connector();
  const { owner, member, company: { db, plane, visits, readApp, listReads }, set } = await opened(t, wire);
  const [a, b] = await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  const third = uuid(3, 3), assignees = [ownerThere, memberThere];
  plane.projects[third] = { members: { [ownerThere]: 20, [memberThere]: 15 }, tasks: [
    task(31, { name: "Reponer los moldes", assignees }), task(32, { state: "Cancelada", assignees }),
    task(33, { name: "Revisar el horno", assignees: [memberThere], target_date: "2030-01-08" })] };
  const names = ["Librería Papel de Río", "Café de la Plazuela", "Panadería Nueva"];
  const c = (await owner.api("/api/admin/client-registry", "POST", { name: names[2], plane_project_id: third })).body.id;
  assert.ok(c);
  const clients = [a, b, c];
  await set([owner, member].map(person => ({ ...grant(person.id, "*"), app: BESIDE })));
  const date = "2030-01-09", reason = "Consulta privada";
  for (const [i, client] of clients.entries()) {
    visits.make({ id: randomUUID(), client, date, time: "1" + i + ":15", reason }, owner.id);
  }
  const next = (agent, client) => readApp(agent, { operation: NEXT, client });
  const compare = async (person, agent, expected) => {
    const home = (await person.api("/api/tareas/v1/inicio")).body.items;
    assert.equal(home.length, expected);
    const items = home.map(({ id, title, due, context, revision, client }) => ({ id, title, due, state: context, revision,
      client: { id: client.id, name: names[clients.indexOf(client.id)] } }));
    assert.deepEqual(await readApp(agent), { status: 200, body: { operation: MINE, status: "complete", items } });
    return items;
  };
  const [one, two] = await Promise.all([wire.connect(db, owner.id), wire.connect(db, member.id, { program: "Codex" })]);
  for (const [person, agent, account, count] of [[owner, one, people[0], 6], [member, two, people[1], 4]]) {
    await named(owner, person, account.email);
    assert.equal((await person.api("/api/tareas/_key/me", "PUT", { key: account.key })).status, 200);
    await allowBoth(person, agent);
    assert.deepEqual((await listReads(agent)).body.operations.map(r => r.id).sort(), [NEXT, MINE]);
    await compare(person, agent, count);
    for (const [i, client] of clients.entries()) {
      const time = "1" + i + ":15";
      const page = await person.api("/api/citas/v1/cliente?client=" + client);
      assert.ok(page.text.includes(time) && page.text.includes(reason));
      assert.deepEqual(await next(agent, names[i]), { status: 200, body: { operation: NEXT, status: "complete",
        items: [{ date, time, client: { id: client, name: names[i] } }], client: names[i] } });
    }
  }
  await set([{ ...grant(member.id, [a, b]), app: "clientes" }]);
  const before = plane.asked.length;
  assert.deepEqual((await compare(member, two, 2)).map(row => row.client.id).sort(), [a, b].sort());
  assert.equal(plane.asked.slice(before).some(request => request.project === third), false);
  for (const input of [c, names[2], "No existe"]) assert.deepEqual(await next(two, input), nobody);
  assert.equal((await next(one, c)).body.items[0].client.id, c);
  const records = await db.query("SELECT * FROM oiksys_app_reads ORDER BY id");
  assert.doesNotMatch(JSON.stringify(records), /moldes|horno|Consulta privada|12:15/);
  assert.deepEqual(JSON.parse(records.filter(row => row.connection_id === two.id).at(-1).clients).sort(), [a, b].sort());
});

// Observe the actual store the HTTP server prepared. Pause its gateway or reopen its catalogue,
// leaving the database, passes, application servers and all permission checks in place.
async function readingBoth(t) {
  const { AppReads } = await import("../src/app-reads.mjs");
  const boot = t.mock.method(AppReads.prototype, "prepare");
  const wire = connector();
  const { owner, member, company: { db, visits, readApp, listReads }, set } = await opened(t, wire);
  const store = boot.mock.calls[0].this;
  boot.mock.restore();
  const [a, b] = await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  await set([{ ...grant(member.id, "*"), app: BESIDE }]);
  visits.make({ id: randomUUID(), client: b, date: "2030-01-09", time: "15:20", reason: "Reunión privada" }, owner.id);
  await named(owner, member, people[1].email);
  assert.equal((await member.api("/api/tareas/_key/me", "PUT", { key: people[1].key })).status, 200);
  const mine = await wire.connect(db, member.id), paths = await allowBoth(member, mine);
  const next = agent => readApp(agent, { operation: NEXT, client: b });
  const list = async agent => (await listReads(agent)).body.operations.map(r => r.id).sort();
  assert.deepEqual(await list(mine), [NEXT, MINE]);
  return { store, wire, db, owner, member, set, a, b, mine, paths, next, readApp, list };
}

test("a prepared reply cannot pass a withdrawal, a lost client or a disconnection", async t => {
  const { store, db, member, set, a, mine, paths, next, readApp, list } = await readingBoth(t);
  const gateway = store.fetchImpl;
  async function during(read, withdraw, said = missing) {
    let ready;
    t.mock.method(store, "fetchImpl", async (...args) => {
      const response = await gateway(...args);
      ready = await response.clone().json();
      await withdraw();
      return response;
    }, { times: 1 });
    const answer = await read(mine);
    assert.deepEqual([ready.status, ready.items.length], ["complete", 1]);
    assert.deepEqual(answer, said);
  }
  await during(next, async () => {
    assert.equal((await member.api(paths[NEXT], "DELETE")).status, 200);
    assert.equal((await member.api(paths[NEXT], "PUT")).status, 200);
  });
  const week = agent => readApp(agent, { operation: NEXT, period: "week" });
  await during(week, () => set([{ ...grant(member.id, [a]), app: BESIDE }]));
  await set([{ ...grant(member.id, "*"), app: BESIDE }]);
  await during(next, () => set([{ ...grant(member.id, [a]), app: "clientes" }]), nobody);
  assert.deepEqual(await next(mine), nobody);
  await during(readApp, async () => {
    assert.equal((await member.api("/api/bff/v1/agents/" + mine.id, "DELETE")).status, 200);
  });
  assert.deepEqual(await list(mine), []);
  assert.deepEqual(await readApp(mine), missing);
  assert.deepEqual(await db.query("SELECT * FROM oiksys_app_reads"), []);
});

test("an update keeps the unchanged read alone, and a restored copy grants neither read", async t => {
  const { AppReads } = await import("../src/app-reads.mjs");
  const { INSTALLED } = await import("../src/modules.mjs");
  const { store, wire, db, owner, member, mine, paths, next, readApp, list, b } = await readingBoth(t);
  const original = INSTALLED.get(BESIDE);
  t.after(() => INSTALLED.set(BESIDE, original));
  const [op] = original.manifest.agent_operations;
  const wider = { ...op, output: { ...op.output, maxItems: 2 } };
  const added = { ...op, id: "appointments.last", path: "/api/citas/v1/last" };
  const fresh = () => randomUUID().replaceAll("-", "");
  const extra = added.id + "@" + added.version;
  INSTALLED.set(BESIDE, { ...original, manifest: { ...original.manifest, agent_operations: [wider, added] },
    readInstances: { [NEXT]: fresh(), [extra]: fresh() } });
  store.reads = new AppReads(store).reads;
  await store.prepare();
  const choices = async agent => {
    const { reads } = (await member.api("/api/bff/v1/agents")).body.agents.find(one => one.id === agent.id);
    return Object.fromEntries(reads.map(row => [row.id, row]));
  };
  const allow = (agent, choice) => member.api("/api/bff/v1/agents/" + agent.id + "/reads/" + choice.stamp, "PUT");
  assert.deepEqual(await list(mine), [MINE]);
  assert.equal((await readApp(mine)).body.items.length, 2);
  assert.deepEqual(await next(mine), missing);
  assert.deepEqual(await readApp(mine, { operation: extra, client: b }), missing);
  assert.equal((await member.api(paths[NEXT], "PUT")).status, 404);
  const update = await choices(mine);
  assert.deepEqual([update[MINE].allowed, update[NEXT].allowed, update[extra].allowed], [true, false, false]);
  assert.equal((await allow(mine, update[NEXT])).status, 200);
  assert.equal((await next(mine)).body.items[0].time, "15:20");
  assert.deepEqual(await list(mine), [NEXT, MINE]);

  // The restore command does this before opening the copy. Both grants and the old connector still exist.
  await endAllAgents(db);
  assert.equal((await db.query("SELECT * FROM oiksys_app_read_grants")).length, 2);
  assert.deepEqual(await list(mine), []);
  assert.deepEqual(await readApp(mine), missing);
  assert.deepEqual(await next(mine), missing);
  assert.equal((await allow(mine, update[NEXT])).status, 404);
  const replacement = await wire.connect(db, member.id), restored = await choices(replacement);
  assert.deepEqual(Object.values(restored).map(row => row.allowed), [false, false, false, false, false, false, false]);
  assert.deepEqual(await list(replacement), []);
  assert.deepEqual(await readApp(replacement), missing);
  assert.deepEqual(await next(replacement), missing);
  assert.equal((await allow(replacement, restored[MINE])).status, 200);
  assert.deepEqual(await readApp(replacement), { status: 200, body: { operation: MINE, status: "no_key", items: [] } });
  assert.equal((await member.api("/api/tareas/v1/lista")).body.state, "ended");
  assert.equal((await named(owner, member, people[1].email)).status, 200);
  assert.equal((await member.api("/api/tareas/_key/me", "PUT", { key: people[1].key })).status, 200);
  const items = (await member.api("/api/tareas/v1/inicio")).body.items;
  assert.equal(items.length, 2);
  assert.deepEqual((await readApp(replacement)).body.items.map(row => row.id), items.map(row => row.id));
  assert.deepEqual(await next(replacement), missing);
  assert.deepEqual(await list(replacement), [MINE]);
});

test("both reads use the current company's word for a client without changing any names or titles", async t => {
  const { owner, mine, next, readApp } = await readingBoth(t);
  const tasks = await readApp(mine), appointment = await next(mine);
  const { revision, company } = (await owner.api("/api/company/v1")).body;
  const noun = { singular: "alumno", plural: "alumnos", gender: "m" };
  assert.equal((await owner.api("/api/company/v1", "PUT", { revision, request_id: randomUUID(), company: { ...company, noun } })).status, 200);
  assert.deepEqual((await readApp(mine)).body, { ...tasks.body, client_noun: noun });
  assert.deepEqual((await next(mine)).body, { ...appointment.body, client_noun: noun });
});

const settingsPath = "/api/admin/config";
const off = { status: 409, body: { error: { code: "program_off" } } };
async function switchProgram(actor, enabled, program = APP) {
  const { version } = (await actor.api(settingsPath)).body;
  const response = await actor.api(settingsPath, "PUT", { version, values: { ["agent_program." + program]: enabled } });
  assert.equal(response.status, 200);
}

test("the agent can explain a missing permission only for a program this person lets it use", async t => {
  const wire = connector();
  const { owner, member, company: { db, plane, listReads, prepare }, set } = await opened(t, wire);
  const [a, b] = await firstTasks(owner.api, () => [grant(owner.id, "*"), grant(member.id, "*")]);
  const mine = await wire.connect(db, member.id), other = await wire.connect(db, member.id);
  const theirs = await wire.connect(db, owner.id);
  const path = await taskConsent(member, mine);
  const list = async agent => (await listReads(agent)).body;
  const empty = { operations: [], changes: [], not_allowed: [...LOOKS, OPEN, TEAM] };
  assert.deepEqual(await list(mine), empty);
  await member.api(path, "PUT");
  await set([grant(member.id, "*", "terminar"), grant(member.id, "*", "pasar")]);
  const before = plane.asked.length, { action_labels } = (await owner.api("/api/admin/permisos")).body;
  const required = { app: "Tareas", purpose: "Preparar copias de una pieza para otros clientes",
    permission: action_labels[APP].crear };
  const known = await list(mine);
  assert.deepEqual(known.missing_permissions, [required, { ...required, purpose: "Preparar una tarea nueva, para mí o para otra persona" }]);
  assert.deepEqual(known.changes, []);
  assert.equal(known.agent_read_only, undefined, "the connection itself only reads");
  mine.areas.mcp = "write";
  const both = await list(mine);
  assert.ok(both.agent_read_only.changes.some(one => one.purpose === known.missing_permissions[1].purpose));
  assert.deepEqual(both.missing_permissions, known.missing_permissions);
  mine.areas.mcp = "read";
  assert.deepEqual(await list(other), empty);
  assert.deepEqual(await list(theirs), { ...empty, not_allowed: [...LOOKS, TEAM_ACTIVITY, OPEN, TEAM] });
  assert.equal(plane.asked.length, before);
  await switchProgram(owner, false);
  assert.deepEqual(await list(mine), { ...empty, disabled: ["Plane"], not_allowed: LOOKS });
  await switchProgram(owner, true);
  // Neither a read-only connection nor withholding consent means the person lacks an application permission.
  await set([grant(member.id, [a], "crear"), { ...grant(member.id, "*", "editar"), app: "mcp" }]);
  assert.equal((await list(mine)).missing_permissions, undefined);
  mine.areas.mcp = "write";
  assert.equal((await list(mine)).missing_permissions, undefined);
  assert.deepEqual((await list(mine)).changes, []);
  const choices = async () => (await member.api("/api/bff/v1/agents")).body.agents.find(one => one.id === mine.id);
  const copy = (await choices()).proposals.find(one => one.id === "plane-tasks.copy@1");
  assert.equal((await member.api("/api/bff/v1/agents/" + mine.id + "/proposals/" + copy.stamp, "PUT")).status, 200);
  assert.deepEqual((await list(mine)).changes.map(op => op.id), [copy.id]);
  await switchProgram(owner, false);
  const paused = await choices();
  assert.deepEqual(paused.proposals.find(one => one.id === copy.id), { ...copy, allowed: true, disabled: "Plane" });
  await switchProgram(owner, true);
  await set([grant(member.id, [], "crear")]);
  // They may prepare changes by now, and these three they have not allowed.
  const waits = [["plane-tasks.finish@2", "Preparar tareas mías para darlas por terminadas"], ["plane-tasks.handover@2", "Preparar tareas mías para pasarlas a otra persona"], ["plane-tasks.reschedule@1", "Preparar un cambio de día de tareas mías"]].map(([id, purpose]) => ({ app: "Plane", purpose, id, kind: "change" }));
  assert.deepEqual(await list(mine), { ...known, not_allowed: [...LOOKS, TEAM, ...waits] });
  assert.equal((await prepare(mine, { item: bookshop + "." + randomUUID(), copies: [{ client: b }] })).status, 404);
  await switchProgram(owner, false);
  // The saved consent is still shown under Plane until the person withdraws it, even if they can only read now.
  assert.equal((await choices()).proposals.find(one => one.id === copy.id).disabled, "Plane");
  await set([grant(member.id, [])]);
  assert.deepEqual(await list(mine), { ...empty, not_allowed: LOOKS }, "what they may not see any more is not named");
  const revoked = await choices();
  const read = revoked.reads.find(one => one.id === MINE);
  assert.deepEqual([read.allowed, read.disabled], [true, undefined]);
  assert.equal(revoked.proposals[0].disabled, undefined);
});

test("company switches apply to every connection, spare the portal and never revive consent", async t => {
  const { store, wire, db, owner, member, b, mine, paths, next, readApp } = await readingBoth(t);
  const { preparePrograms, programState } = await import("../src/agent-programs.mjs");
  const key = "agent_program.appointments";
  const config = (await owner.api(settingsPath)).body;
  assert.deepEqual(config.settings.filter(s => s.group === "agent_programs").map(s => [s.label, s.value]).sort(),
    [["Actividad", true], ["Búsqueda", true], ["Citas", true], ["Inicio", true], ["Plane", true]]);
  const body = { version: config.version, values: { [key]: false } };
  assert.equal((await member.api(settingsPath, "PUT", body)).status, 403);
  assert.equal((await owner.api(settingsPath, "PUT", body, { "x-csrf-token": "" })).status, 403);
  const other = await wire.connect(db, owner.id);
  const pending = await wire.connect(db, member.id, { program: "Codex" });
  await owner.api(await taskConsent(owner, other), "PUT");
  const choices = async () => (await member.api("/api/bff/v1/agents")).body.agents.find(one => one.id === mine.id).reads;
  const original = await choices();
  await switchProgram(owner, false);
  const stopped = (await owner.api(settingsPath)).body.settings.find(one => one.key === "agent_program." + APP);
  assert.equal(stopped.stopped.by, owner.id);
  assert.ok(Number.isSafeInteger(stopped.stopped.at));
  assert.equal(stopped.proposals, true);
  assert.deepEqual(await choices(), original.map(row => [MINE, TEAM.id].includes(row.id) ? { ...row, disabled: "Plane" } : row));
  assert.equal((await owner.api(settingsPath, "PUT", body)).status, 409);
  const before = (await db.query("SELECT count(*) AS n FROM oiksys_app_reads"))[0].n;
  for (const agent of [mine, other]) {
    assert.deepEqual(await readApp(agent), off);
    const listed = (await readApp(agent, null)).body;
    assert.deepEqual(listed.disabled, ["Plane"]);
    assert.ok(!listed.operations.some(op => op.id === MINE));
  }
  assert.deepEqual(await readApp(pending), missing);
  assert.deepEqual((await readApp(pending, null)).body, { operations: [], changes: [], not_allowed: [...LOOKS, { app: "Citas", purpose: "Ver el día, la hora y el cliente de cada cita que veo en Citas", id: "appointments.next@1", kind: "read" }] });
  assert.equal((await db.query("SELECT count(*) AS n FROM oiksys_app_reads"))[0].n, before);
  assert.equal((await next(mine)).body.items.length, 1);
  assert.ok((await member.api("/api/tareas/v1/inicio")).body.items.length);
  await switchProgram(owner, false, BESIDE);
  await preparePrograms(db, Date.now);
  assert.deepEqual(await next(mine), off);
  assert.equal((await member.api("/api/citas/v1/cliente?client=" + b)).status, 200);
  assert.equal((await member.api(paths[MINE], "DELETE")).status, 200);
  assert.deepEqual((await readApp(mine, null)).body, { operations: [], changes: [], disabled: ["Citas"], not_allowed: LOOKS });
  await switchProgram(owner, true);
  assert.deepEqual(await choices(), original.map(row => row.id === MINE ? { ...row, allowed: false } : [HOME, LEAVE, SEARCH, TEAM.id].includes(row.id) ? row : { ...row, disabled: "Citas" }));
  assert.deepEqual(await readApp(mine), missing);
  assert.equal((await readApp(other)).status, 200);
  const audit = (await owner.api("/api/admin/audit")).body.entries.filter(e => e.key === "agent_program." + APP);
  assert.deepEqual(audit.map(e => e.after), [true, false]);
  assert.ok(audit.every(e => e.at > 0 && e.actor.id === owner.id));
  // A deleted or unreadable decision never restores access, even at startup.
  await db.run("DELETE FROM settings WHERE key=$1", [key]);
  await preparePrograms(db, Date.now);
  assert.deepEqual(await next(mine), off);
  await switchProgram(owner, true, BESIDE);
  await db.run("UPDATE settings SET value='broken' WHERE key=$1", [key]);
  assert.deepEqual(await next(mine), off);
  assert.equal((await programState(db, "missing")).enabled, false);
  assert.equal((await programState({ query: async () => { throw Error("offline"); } }, BESIDE)).enabled, false);
  await switchProgram(owner, true, BESIDE);
  const gateway = store.fetchImpl;
  t.mock.method(store, "fetchImpl", async (...args) => {
    const response = await gateway(...args);
    assert.equal((await response.clone().json()).items.length, 1);
    await switchProgram(owner, false, BESIDE);
    await switchProgram(owner, true, BESIDE);
    return response;
  }, { times: 1 });
  assert.deepEqual(await next(mine), off);
  assert.equal((await next(mine)).body.items.length, 1);
  await db.run("UPDATE role_assignments SET role='admin' WHERE user_id=$1", [member.id]);
  await switchProgram(member, false, BESIDE);
  assert.deepEqual(await next(mine), off);
  await switchProgram(member, true, BESIDE);
  assert.equal((await next(mine)).body.items.length, 1);
});
