import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { createBffServer } = await import("../src/server.mjs");
const { INSTALLATION } = await import("../src/installation.mjs");
const { MATRIX } = await import("../src/installation-roles.mjs");
const { IdentityMap } = await import("../src/auth-oidc/identity-map.mjs");
const { ClientRegistry } = await import("../src/clientes.mjs");

const issuer = INSTALLATION.loginIssuer, origin = INSTALLATION.origin;
const owner = randomUUID(), employee = randomUUID(), other = randomUUID(), guest = randomUUID(), unknown = randomUUID();
const todos = "/api/work/v1/todos", later = "/api/work/v1/later", people = "/api/work/v1/people";
const prefix = id => todos + "/" + id;
const tomorrow = "2026-07-08";

async function setup(t) {
  let time = Date.parse("2026-07-07T21:59:59Z");
  const now = () => time, db = await testDb(t), map = new IdentityMap({ db, now });
  await map.firstOwner(issuer, owner, owner);
  for (const [id, name] of [[owner, "Clara"], [employee, "Lucas"], [other, "Mar"], [guest, "Rosa"], [unknown, "Eloy"]]) {
    if (id !== owner) {
      await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [id]);
      await map.bind(db, issuer, id, id, owner);
      if (id !== unknown) await db.run("INSERT INTO local_membership VALUES ($1,$2)", [id, id === guest ? "client" : "team"]);
    }
    await db.run("INSERT INTO identities VALUES ($1,$2,true)", [id, name]);
  }
  await db.run("INSERT INTO role_assignments VALUES ($1,'carpentry',$2,0)", [employee, owner]);
  const registry = new ClientRegistry(db, now), add = name => registry.create(owner, { name }, async () => true);
  const a = (await add("Mesa")).id, b = (await add("Silla")).id;
  await db.run(`INSERT INTO permisos_rol VALUES ('admin','clientes','leer','"*"', $1,0),
    ('carpentry','clientes','leer',$2,$1,0)`, [owner, JSON.stringify([a])]);
  async function scope(id, clients) {
    await db.run(`INSERT INTO permisos_persona VALUES ($1,'clientes','leer',$2,$3,0)
      ON CONFLICT (user_id,app,action) DO UPDATE SET clients=excluded.clients`, [id, JSON.stringify(clients), owner]);
  }
  await scope(other, [b]);
  const config = { key: randomBytes(32), dist: await tempDir(t, "work-"), matrix: MATRIX, ownerIds: [owner],
    membershipMode: "1", oidc: { client: { issuer }, entrada: true } };
  const servers = [];
  for (let i = 0; i < 2; i++) {
    const server = createBffServer(config, { db, now, fetchImpl: () => assert.fail("unexpected network call") });
    assert.ok(await server.membershipReady);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    servers.push(server);
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  }
  const sessions = new Map();
  const enter = async id => sessions.set(id, await servers[0].sessionStore.create({
    provider: "oidc", issuer, subject: id, user: { id }, mfa: true,
  }));
  for (const id of [owner, employee, other, guest, unknown]) await enter(id);
  async function request(id, path, body, { index = 0, headers = {}, method = body === undefined ? "GET" : "POST" } = {}) {
    const session = sessions.get(id);
    const response = await fetch("http://127.0.0.1:" + servers[index].address().port + path, {
      method, headers: { cookie: "__Host-nexo=" + (session?.cookie ?? ""), "x-csrf-token": session?.csrf ?? "",
        origin, "content-type": "application/json", ...headers }, body: JSON.stringify(body),
    });
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return { status: response.status, body: await response.json() };
  }
  async function as(id, path, body, expected = 200, options) {
    const response = await request(id, path, body, options);
    assert.equal(response.status, expected, path + " " + JSON.stringify(response.body));
    if (expected < 300 && path.startsWith("/api/work/")) assert.equal(response.body.schema_version, "oiksys-work.v1");
    return response.body;
  }
  const create = async (id, fields = {}) => (await as(id, todos, { title: "Lijar", ...fields }, 201)).item;
  const items = async (id, client) => (await as(id, client ? todos + "?client=" + client : todos)).items;
  return { db, registry, a, b, scope, request, as, create, items, enter, sessions, servers, midnight: () => { time += 1000; } };
}

test("only a team session with Inicio can read or write, using the portal origin and CSRF token", async t => {
  const { as, db, create } = await setup(t);
  for (const path of [todos, later, people]) {
    await as(null, path, undefined, 401);
    for (const id of [guest, unknown]) await as(id, path, undefined, 403);
  }
  for (const headers of [{ origin: "https://other.invalid" }, { "x-csrf-token": "" }]) {
    assert.equal((await as(owner, todos, { title: "X" }, 403, { headers })).error.code, "forbidden");
  }
  await as(owner, todos + "?client=a&client=b", undefined, 422);
  await as(owner, people + "?user=" + guest, undefined, 422);
  await as(owner, later, {}, 405);
  await as(owner, "/api/work/v1/missing", undefined, 404);
  for (const body of [null, [], { title: " " }, { title: "a".repeat(201) }, { title: "X", due: "2027-02-29" },
    { title: "X", assignee_id: [] }, { title: "X", client_id: "bad" }, { title: "X\u0000" }]) {
    assert.equal((await as(owner, todos, body, 422)).error.code, "invalid_request");
  }
  const { id } = await create(employee);
  await db.run("INSERT INTO role_access VALUES ('carpentry','home','none',$1,0)", [owner]);
  for (const path of [todos, later, people]) await as(employee, path, undefined, 403);
  await as(employee, prefix(id) + "/done", { revision: 1, done: true }, 403);
  await as(employee, prefix(id) + "/later", { until: tomorrow }, 403);
  assert.equal((await as(owner, people)).people.some(p => p.id === employee), false);
  await as(owner, todos, { title: "X", assignee_id: employee }, 403);
});

test("people and writes use the intersection of live clients, even with no role or a personal denial", async t => {
  const { a, b, as, items, create, scope, db } = await setup(t);
  for (const id of [owner, employee, other]) {
    const mine = (await as(id, "/api/bff/v1/my-clients")).clients.map(c => c.id);
    const recipients = (await as(id, people)).people;
    assert.deepEqual(recipients.map(p => p.id).sort(), [owner, employee, other].sort());
    for (const person of recipients) {
      const theirs = (await as(person.id, "/api/bff/v1/my-clients")).clients.map(c => c.id);
      assert.deepEqual(person.client_ids, mine.filter(client => theirs.includes(client)));
    }
  }
  const item = await create(owner, { client_id: a, due: "2028-02-29", assignee_id: employee });
  assert.deepEqual(item, { id: item.id, revision: 1, title: "Lijar", note: "", done: false, due: "2028-02-29",
    client: { id: a, name: "Mesa" }, assignee: { id: employee, name: "Lucas" }, can: ["done", "assign"] });
  assert.deepEqual(await items(employee), [item]);
  assert.deepEqual(await items(owner), []);
  assert.deepEqual(await items(owner, a), [item]);
  for (const to of [guest, unknown, other, randomUUID()]) {
    const denial = await as(owner, todos, { title: "X", client_id: a, assignee_id: to }, 403);
    assert.equal(denial.error.code, "recipient_unavailable");
    assert.deepEqual(await as(owner, prefix(item.id) + "/assign", { revision: 1, person_id: to }, 403), denial);
  }
  await as(other, todos + "?client=" + a, undefined, 404);
  await as(other, todos, { title: "X", client_id: a }, 404);
  await as(employee, prefix(item.id) + "/later", { until: tomorrow });
  await scope(employee, []);
  assert.deepEqual(await items(employee), []);
  assert.deepEqual((await as(employee, later)).items, []);
  for (const action of ["done", "assign", "later"]) {
    assert.deepEqual(await as(employee, prefix(item.id) + "/" + action,
      { revision: 2, done: true, person_id: owner, until: tomorrow }, 404), { error: { code: "not_found" } });
  }
  assert.equal((await items(owner))[0].assignee, null);
  await as(owner, prefix(item.id) + "/assign", { revision: 1, person_id: employee }, 403);
  await scope(other, [a, b]);
  await as(owner, prefix(item.id) + "/assign", { revision: 1, person_id: other });
  assert.equal((await items(other))[0].revision, 2);
  await db.run("ALTER TABLE permisos_persona RENAME TO unreadable");
  await as(owner, todos, undefined, 503);
  await as(owner, prefix(item.id) + "/done", { revision: 2, done: true }, 503);
  assert.equal((await db.query("SELECT done FROM work_todos"))[0].done, false);
});

test("a revocation after authentication but before the last byte prevents the write", async t => {
  const { as, create, a, db, sessions, servers, scope } = await setup(t);
  const { id } = await create(employee, { client_id: a });
  const whileReading = change => servers[0].prependOnceListener("request", req => {
    const stream = req[Symbol.asyncIterator].bind(req);
    req[Symbol.asyncIterator] = async function* () {
      for await (const chunk of stream()) {
        await change();
        yield chunk;
      }
    };
  });
  whileReading(() => scope(employee, []));
  await as(employee, prefix(id) + "/done", { revision: 1, done: true }, 404);
  await scope(employee, [a]);
  whileReading(() => scope(employee, []));
  await as(owner, prefix(id) + "/assign", { revision: 1, person_id: employee }, 403);
  whileReading(() => db.run("DELETE FROM sessions WHERE id=$1", [sessions.get(owner).id]));
  await as(owner, prefix(id) + "/done", { revision: 1, done: true }, 403);
  assert.deepEqual(await db.query("SELECT done, revision FROM work_todos"), [{ done: false, revision: 1 }]);
});

test("two servers race to assign and finish, the loser sees the latest visible revision, undo restores it", async t => {
  const { request, as, create, items, a } = await setup(t);
  const { id } = await create(owner, { client_id: a });
  for (const [action, body] of [["assign", { revision: 1, person_id: employee }], ["done", { revision: 2, done: true }]]) {
    const pair = await Promise.all([owner, employee].map((actor, index) => request(actor, prefix(id) + "/" + action, body, { index })));
    assert.deepEqual(pair.map(r => r.status).sort(), [200, 409]);
    const conflict = pair.find(r => r.status === 409).body;
    assert.equal(conflict.error.code, "changed");
    assert.equal(conflict.error.by, pair[0].status === 200 ? "Clara" : "Lucas");
    assert.deepEqual(conflict.item, { title: "Lijar", revision: body.revision + 1, due: null,
      people: [{ id: employee, name: "Lucas" }] });
    assert.equal(pair.find(r => r.status === 200).body.revision, conflict.item.revision);
  }
  assert.deepEqual(await items(employee), []);
  assert.equal((await items(employee, a))[0].done, true);
  await as(employee, prefix(id) + "/done", { revision: 3, done: false });
  assert.equal((await items(employee))[0].revision, 4);
  await as(employee, prefix(id) + "/done", { revision: 4, done: 0 }, 422);
  await as(owner, prefix(id) + "/assign", { person_id: owner }, 422);
});

test("an archive follows its client, restoration invalidates the old page, and disabled people release work", async t => {
  const { db, a, registry, as, create, items, enter } = await setup(t);
  const { id } = await create(owner, { client_id: a, assignee_id: employee });
  const update = (version, fields) => registry.update(owner, a, { version, ...fields }, async () => true);
  await update(1, { state: "archived" });
  assert.deepEqual(await items(employee), []);
  await as(owner, todos + "?client=" + a, undefined, 404);
  await as(owner, prefix(id) + "/done", { revision: 1, done: true }, 404);
  await update(2, { state: "active", name: "Mesa nueva" });
  assert.equal((await items(employee))[0].client.name, "Mesa nueva");
  await as(employee, prefix(id) + "/done", { revision: 1, done: true }, 409);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [employee]);
  await as(employee, todos, undefined, 401);
  assert.deepEqual((await items(owner)).map(row => [row.id, row.assignee, row.revision]), [[id, null, 4]]);
  assert.equal((await as(owner, people)).people.some(p => p.id === employee), false);
  await db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [employee]);
  await as(employee, todos, undefined, 401);
  await enter(employee);
  assert.deepEqual(await items(employee), []);
});

test("if both people leave, only the client's readers or a private item's owner can recover it", async t => {
  const { as, items, create, db, a, scope } = await setup(t);
  const privateItem = await create(employee, { assignee_id: other });
  await as(owner, prefix(privateItem.id) + "/done", { revision: 1, done: true }, 404);
  await scope(other, [a]);
  const shared = await create(employee, { client_id: a, assignee_id: other });
  await db.run("UPDATE local_membership SET member_type='client' WHERE user_id=$1", [employee]);
  await db.run("DELETE FROM oiksys_identities WHERE user_id=$1", [other]);
  assert.deepEqual((await items(owner)).map(row => row.id).sort(), [shared.id, privateItem.id].sort());
  await as(owner, prefix(shared.id) + "/assign", { revision: 1, person_id: owner });
  await as(owner, prefix(privateItem.id) + "/done", { revision: 1, done: true });
});

test("Later is personal, durable across servers, reversible and expires at local midnight without deleting a row", async t => {
  const { as, items, create, db, a, midnight } = await setup(t);
  const item = await create(employee, { client_id: a });
  const path = prefix(item.id) + "/later";
  for (const until of ["2026-07-07", "2026-07-06", "2027-02-29", "", 0, undefined]) await as(employee, path, { until }, 422);
  await as(owner, path, { until: tomorrow }, 404);
  const answer = await as(employee, path, { until: tomorrow });
  assert.equal(answer.revision, 1);
  assert.deepEqual((await as(owner, later)).items, []);
  const expected = [{ source: "todos", id: item.id, until: tomorrow }];
  assert.deepEqual((await as(employee, later, undefined, 200, { index: 1 })).items, expected);
  await as(employee, path, { until: null });
  assert.deepEqual((await as(employee, later)).items, []);
  await as(employee, path, { until: tomorrow });
  midnight();
  assert.deepEqual((await as(employee, later)).items, []);
  assert.equal((await db.query("SELECT * FROM work_later")).length, 1);
  assert.deepEqual(await items(employee), [item]);
});
