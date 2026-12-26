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
const { ClientRegistry } = await import("../src/clients.mjs");

const issuer = INSTALLATION.loginIssuer, origin = INSTALLATION.origin;
const owner = randomUUID(), employee = randomUUID(), other = randomUUID(), guest = randomUUID(), unknown = randomUUID();
const LIST = "/api/work/v1/todos", sent = LIST + "?sent=1", later = "/api/work/v1/later", people = "/api/work/v1/people";
const prefix = id => LIST + "/" + id;
const tomorrow = "2026-07-08";

async function setup(t) {
  let time = Date.parse("2026-07-07T21:59:59Z");
  const now = () => time, db = await testDb(t), map = new IdentityMap({ db, now });
  await map.firstOwner(issuer, owner, owner);
  for (const [id, name] of [[owner, "Clara"], [employee, "Lucas"], [other, "Mar"], [guest, "Teo"], [unknown, "Eloy"]]) {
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
    membershipMode: "1", oidc: { client: { issuer }, signIn: true } };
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
  const create = async (id, fields = {}) => (await as(id, LIST, { title: "Lijar", ...fields }, 201)).item;
  const items = async (id, client) => (await as(id, client ? LIST + "?client=" + client : LIST)).items;
  const status = (id, value) => db.run("UPDATE oiksys_users SET status=$2 WHERE id=$1", [id, value]);
  const membership = (id, value) => db.run("UPDATE local_membership SET member_type=$2 WHERE user_id=$1", [id, value]);
  return { db, registry, a, b, scope, request, as, create, items, enter, sessions, servers, status, membership,
    midnight: () => { time += 1000; } };
}

test("only a team session with Inicio can read or write, using the portal origin and CSRF token", async t => {
  const { as, db, create } = await setup(t);
  for (const path of [LIST, later, people]) {
    await as(null, path, undefined, 401);
    for (const id of [guest, unknown]) await as(id, path, undefined, 403);
  }
  for (const headers of [{ origin: "https://other.invalid" }, { "x-csrf-token": "" }]) {
    assert.equal((await as(owner, LIST, { title: "X" }, 403, { headers })).error.code, "forbidden");
  }
  await as(owner, LIST + "?client=a&client=b", undefined, 422);
  await as(owner, people + "?user=" + guest, undefined, 422);
  await as(owner, later, {}, 405);
  await as(owner, "/api/work/v1/missing", undefined, 404);
  for (const body of [null, [], { title: " " }, { title: "a".repeat(201) }, { title: "X", due: "2027-02-29" },
    { title: "X", assignee_id: [] }, { title: "X", client_id: "bad" }, { title: "X\u0000" }, { title: "X", client: "cl_1" }]) {
    assert.equal((await as(owner, LIST, body, 422)).error.code, "invalid_request");
  }
  const { id } = await create(employee);
  await db.run("INSERT INTO role_access VALUES ('carpentry','home','none',$1,0)", [owner]);
  for (const path of [LIST, later, people]) await as(employee, path, undefined, 403);
  await as(employee, prefix(id) + "/done", { revision: 1, done: true }, 403);
  await as(employee, prefix(id) + "/later", { until: tomorrow }, 403);
  assert.equal((await as(owner, people)).people.some(p => p.id === employee), false);
  await as(owner, LIST, { title: "X", assignee_id: employee }, 403);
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
    client: { id: a, name: "Mesa" }, assignee: { id: employee, name: "Lucas" }, can: ["done", "assign", "edit", "delete"] });
  assert.deepEqual(await items(employee), [{ ...item, can: ["done", "assign", "edit"] }]);
  assert.deepEqual(await items(owner), []);
  assert.deepEqual(await items(owner, a), [item]);
  for (const to of [guest, unknown, other, randomUUID()]) {
    const denial = await as(owner, LIST, { title: "X", client_id: a, assignee_id: to }, 403);
    assert.equal(denial.error.code, "recipient_unavailable");
    assert.deepEqual(await as(owner, prefix(item.id) + "/assign", { revision: 1, person_id: to }, 403), denial);
  }
  await as(other, LIST + "?client=" + a, undefined, 404);
  await as(other, LIST, { title: "X", client_id: a }, 404);
  await as(employee, prefix(item.id) + "/later", { until: tomorrow });
  await scope(employee, []);
  assert.deepEqual(await items(employee), []);
  assert.deepEqual((await as(employee, later)).items, []);
  for (const [action, body] of [["done", { revision: 2, done: true }], ["assign", { revision: 2, person_id: owner }], ["later", { until: tomorrow }]]) {
    assert.deepEqual(await as(employee, prefix(item.id) + "/" + action, body, 404), { error: { code: "not_found" } });
  }
  assert.equal((await items(owner))[0].assignee, null);
  await as(owner, prefix(item.id) + "/assign", { revision: 1, person_id: employee }, 403);
  await scope(other, [a, b]);
  await as(owner, prefix(item.id) + "/assign", { revision: 1, person_id: other });
  assert.equal((await items(other))[0].revision, 2);
  await db.run("ALTER TABLE permisos_persona RENAME TO unreadable");
  await as(owner, LIST, undefined, 503);
  await as(owner, prefix(item.id) + "/done", { revision: 2, done: true }, 503);
  assert.equal((await db.query("SELECT done FROM work_todos"))[0].done, false);
});

test("a recipient whose client directory cannot be read is not offered, even with a separate personal grant", async t => {
  const { db, a, as, scope, create } = await setup(t);
  const item = await create(owner, { client_id: a });
  await scope(employee, [a]);
  await db.run("UPDATE permisos_rol SET clients=$1 WHERE role='carpentry'", [JSON.stringify(["invalid"])]);
  await as(employee, "/api/bff/v1/my-clients", undefined, 503);
  await as(employee, LIST, undefined, 503);
  assert.equal((await as(owner, people)).people.some(person => person.id === employee), false);
  const failed = await as(owner, prefix(item.id) + "/assign", { revision: 1, person_id: employee }, 403);
  assert.equal(failed.error.code, "recipient_unavailable");
  await db.run("DELETE FROM permisos_rol WHERE role='carpentry'");
  await as(owner, prefix(item.id) + "/assign", { revision: 1, person_id: employee });
  assert.equal((await as(employee, LIST)).items[0].id, item.id);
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
    assert.equal(conflict.item.revision, body.revision + 1);
    assert.equal(conflict.item.title, "Lijar");
    assert.equal(conflict.item.done, action === "done");
    assert.deepEqual(conflict.item.people, [{ id: employee, name: "Lucas" }]);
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
  await as(owner, LIST + "?client=" + a, undefined, 404);
  await as(owner, prefix(id) + "/done", { revision: 1, done: true }, 404);
  await update(2, { state: "active", name: "Mesa nueva" });
  assert.equal((await items(employee))[0].client.name, "Mesa nueva");
  await as(employee, prefix(id) + "/done", { revision: 1, done: true }, 409);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [employee]);
  await as(employee, LIST, undefined, 401);
  assert.deepEqual((await items(owner)).map(row => [row.id, row.assignee, row.revision]), [[id, null, 4]]);
  assert.equal((await as(owner, people)).people.some(p => p.id === employee), false);
  await db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [employee]);
  await as(employee, LIST, undefined, 401);
  await enter(employee);
  assert.deepEqual(await items(employee), []);
});

test("private work of somebody who is only away waits for them, and an owner reads it once they have left", async t => {
  const { db, as, items, create, status, membership } = await setup(t);
  const alone = await create(employee, { note: "Personal" }), given = await create(employee, { assignee_id: other });
  const done = id => as(owner, prefix(id) + "/done", { revision: 1, done: true }, 404);
  const hidden = async () => {
    assert.deepEqual(await items(owner), []);
    for (const { id } of [alone, given]) await done(id);
  };
  await hidden();
  // Another position without Inicio, somebody made a guest and a withdrawn sign-in can all be undone.
  await db.run("INSERT INTO role_access VALUES ('carpentry','home','none',$1,0)", [owner]);
  await membership(other, "client");
  await hidden();
  await db.run("DELETE FROM role_access");
  assert.deepEqual((await items(employee)).map(row => row.id).sort(), [alone.id, given.id].sort());
  await membership(other, "team");
  assert.deepEqual((await items(other)).map(row => row.id), [given.id]);
  await status(employee, "disabled");
  assert.deepEqual((await items(owner)).map(row => row.id), [alone.id]);
  await membership(other, "client");
  assert.deepEqual((await items(owner)).map(row => row.id), [alone.id]);
  await status(other, "disabled");
  assert.deepEqual((await items(owner)).map(row => row.id).sort(), [alone.id, given.id].sort());
  await as(owner, prefix(alone.id) + "/done", { revision: 1, done: true });
});

test("private work of two people who left stays with whoever passed it on, before any owner", async t => {
  const { as, items, create, status, membership, enter } = await setup(t);
  await status(guest, "active");
  await membership(guest, "team");
  await enter(guest);
  const { id } = await create(employee, { assignee_id: other });
  await as(other, prefix(id) + "/assign", { revision: 1, person_id: guest });
  await status(guest, "disabled");
  await status(employee, "disabled");
  assert.deepEqual(await items(owner), []);
  const [row] = await items(other);
  assert.deepEqual([row.id, row.assignee, row.can], [id, null, ["done", "assign", "edit"]]);
  await as(other, prefix(id) + "/delete", { revision: row.revision }, 403);
  await as(other, prefix(id) + "/done", { revision: row.revision, done: true });
});

test("client work of people who are away or left goes to the client's readers", async t => {
  const { db, as, items, create, a, scope, membership } = await setup(t);
  await scope(other, [a]);
  const { id } = await create(employee, { client_id: a, assignee_id: other });
  await membership(employee, "client");
  await db.run("DELETE FROM oiksys_identities WHERE user_id=$1", [other]);
  assert.deepEqual((await items(owner)).map(row => row.id), [id]);
  await as(owner, prefix(id) + "/assign", { revision: 1, person_id: owner });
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

test("creation is idempotent per person and attempt, including a lost reply, retries and deletion", async t => {
  const { as, a, db, create, items, request } = await setup(t);
  const body = { title: "Lijar", note: "Con cuidado.\nA mano.", client_id: a, assignee_id: employee, request_id: randomUUID() };
  const pair = await Promise.all([0, 1].map(index => request(owner, LIST, body, { index })));
  assert.deepEqual(pair.map(response => response.status).sort(), [200, 201]);
  assert.deepEqual(pair[0].body, pair[1].body);
  const { id } = pair[0].body.item;
  assert.equal((await as(owner, LIST, body, 200)).item.id, id);
  await as(owner, LIST, { ...body, request_id: "bad" }, 422);
  await as(owner, LIST, { ...body, note: "Not the same" }, 422);
  assert.equal((await items(employee)).length, 1);
  assert.equal((await as(employee, LIST)).notices.length, 1);
  assert.notEqual((await create(employee, body)).id, id);
  await as(employee, prefix(id) + "/later", { until: tomorrow });
  await as(owner, prefix(id) + "/delete", { revision: 1 });
  await as(employee, prefix(id) + "/delete", { revision: 1 }, 404);
  await as(owner, LIST, body, 404);
  assert.deepEqual((await as(employee, later)).items, []);
  assert.deepEqual((await as(employee, LIST)).notices, []);
  assert.equal((await db.query("SELECT id FROM work_todos")).length, 1);
  assert.equal((await db.query("SELECT user_id FROM work_later")).length, 0);
});

test("edit checks both clients and the recipient before changing anything, and delete cannot overtake an edit", async t => {
  const { as, create, items, a, b, scope } = await setup(t);
  const { id } = await create(owner, { client_id: a, assignee_id: employee });
  const edit = prefix(id) + "/edit", remove = prefix(id) + "/delete";
  for (const change of [{}, { title: "" }, { note: "x".repeat(2001) }, { due: "2026-02-29" }]) {
    await as(owner, edit, { revision: 1, ...change }, 422);
  }
  await as(employee, edit, { revision: 1, client_id: b }, 404);
  await as(employee, edit, { revision: 1, client_id: null }, 403);
  await as(other, edit, { revision: 1, client_id: b }, 404);
  const rejection = await as(owner, edit, { revision: 1, client_id: b }, 403);
  assert.equal(rejection.error.code, "recipient_unavailable");
  assert.equal((await items(employee))[0].revision, 1);
  await scope(other, [a, b]);
  const [view] = await items(other, a);
  assert.deepEqual(view.can, ["done", "assign"]);
  await as(other, remove, { revision: 1 }, 403);
  await as(other, edit, { revision: 1, title: "Changed" }, 403);
  const fields = { title: "Pulir", note: "Antes de pintar", due: "2027-01-21", client_id: b, assignee_id: other };
  const { item } = await as(owner, edit, { revision: 1, ...fields });
  assert.equal(item.revision, 2);
  assert.equal(item.note, fields.note);
  assert.equal(item.title, fields.title);
  assert.equal(item.due, fields.due);
  assert.equal(item.client.id, b);
  assert.equal(item.assignee.id, other);
  assert.deepEqual(await items(employee, a), []);
  await as(employee, remove, { revision: 1 }, 404);
  assert.equal((await as(owner, remove, { revision: 1 }, 409)).item.note, fields.note);
  assert.deepEqual(await items(other), [{ ...item, can: ["done", "assign", "edit"] }]);
  await as(other, edit, { revision: 2, due: null });
  await as(owner, remove, { revision: 3 });
  assert.deepEqual(await items(other), []);
});

test("sent items and current notices follow assignment, completion, undo and client revocation", async t => {
  const { as, items, create, a, scope } = await setup(t);
  const notices = async id => (await as(id, LIST)).notices;
  const { id } = await create(owner, { client_id: a });
  await as(owner, prefix(id) + "/assign", { revision: 1, person_id: employee });
  assert.deepEqual(await items(owner), []);
  assert.deepEqual((await as(owner, sent)).items.map(item => item.id), [id]);
  assert.deepEqual((await as(employee, sent)).items, []);
  await as(owner, sent + "&client=" + a, undefined, 422);
  const [assigned] = await notices(employee);
  assert.equal(assigned.from.id, owner);
  assert.equal(assigned.item.id, id);
  assert.equal(assigned.kind, "assigned");
  assert.deepEqual(assigned.can, ["seen"]);
  const seen = id => "/api/work/v1/todo-notices/" + id + "/seen";
  await as(owner, seen(assigned.id), { seen: true }, 404);
  await as(employee, seen(assigned.id), { seen: true });
  assert.equal((await notices(employee))[0].seen, true);
  await as(employee, seen(assigned.id), { seen: false });
  assert.equal((await notices(employee))[0].seen, false);
  await as(employee, prefix(id) + "/done", { revision: 2, done: true });
  assert.deepEqual(await notices(employee), []);
  await as(employee, seen(assigned.id), { seen: true }, 404);
  const [finished] = await notices(owner);
  assert.equal(finished.kind, "completed");
  assert.equal(finished.from.id, employee);
  assert.equal((await as(owner, sent)).items[0].done, true);
  await scope(owner, []);
  assert.deepEqual(await notices(owner), []);
  assert.deepEqual((await as(owner, sent)).items, []);
  await as(owner, seen(finished.id), { seen: true }, 404);
  await scope(owner, "*");
  await as(employee, prefix(id) + "/done", { revision: 3, done: false });
  assert.deepEqual(await notices(owner), []);
  await as(owner, prefix(id) + "/assign", { revision: 4, person_id: null });
  assert.deepEqual((await as(owner, sent)).items, []);
  assert.equal((await items(owner))[0].assignee, null);
});

test("what somebody finished can be read again and reopened, and a link to it says who did it", async t => {
  const { as, create, a, scope, db } = await setup(t);
  const done = "/api/work/v1/done", outcome = id => "/api/work/v1/outcome?source=todos&id=" + id;
  const { id } = await create(owner, { client_id: a, assignee_id: employee });
  await as(employee, outcome(id), undefined, 404);
  await as(employee, prefix(id) + "/done", { revision: 1, done: true });
  assert.deepEqual((await as(employee, done)).items, [{ source: "todos", id, title: "Lijar", client: { id: a, name: "Mesa" },
    done_at: "2026-07-07T21:59:59.000Z", revision: 2, can: ["done"] }]);
  // It is of whoever finished it. Whoever gave it learns by the notice, and by the link.
  assert.deepEqual((await as(owner, done)).items, []);
  assert.equal((await as(owner, LIST)).notices[0].at, "2026-07-07T21:59:59.000Z");
  const said = await as(owner, outcome(id));
  assert.deepEqual(said.outcome, { source: "todos", id, title: "Lijar", client: { id: a, name: "Mesa" }, action: "done",
    by: { id: employee, name: "Lucas" }, at: "2026-07-07T21:59:59.000Z" });
  // Said again by somebody else, it is still of whoever finished it.
  assert.equal((await as(owner, prefix(id) + "/done", { revision: 2, done: true })).revision, 2);
  assert.deepEqual((await as(owner, outcome(id))).outcome, said.outcome);
  await as(other, outcome(id), undefined, 404);
  for (const query of ["", "?source=todos", "?source=todos&id=" + id + "&more=1", "?source=todos&id=%00", "?source=todos&id=" + "a".repeat(513)]) await as(owner, "/api/work/v1/outcome" + query, undefined, 422);
  await as(owner, "/api/work/v1/outcome?source=tasks&id=" + id, undefined, 404);
  await scope(employee, []);
  assert.deepEqual((await as(employee, done)).items, []);
  await scope(employee, [a]);
  await as(employee, prefix(id) + "/done", { revision: 2, done: false });
  assert.deepEqual((await as(employee, done)).items, []);
  await as(owner, outcome(id), undefined, 404);
  // After two weeks it leaves the list, and what was finished before this was noted never enters it.
  await as(employee, prefix(id) + "/done", { revision: 3, done: true });
  await db.run("UPDATE work_todos SET done_at=done_at-$1", [14 * 86400_000]);
  assert.deepEqual((await as(employee, done)).items, []);
  await db.run("UPDATE work_todos SET done_at=NULL, done_by=NULL");
  assert.deepEqual((await as(employee, done)).items, []);
  assert.deepEqual([(await as(owner, outcome(id))).outcome.by, (await as(owner, outcome(id))).outcome.at], [null, null]);
});

test("private work handed on twice stays in sight of whoever created it, also once it is finished", async t => {
  const { as, create, items } = await setup(t);
  const notices = async id => (await as(id, LIST)).notices;
  const { id } = await create(owner, { assignee_id: employee });
  await as(employee, prefix(id) + "/assign", { revision: 1, person_id: other });
  const seenBy = async person => (await as(person, sent)).items.map(row => [row.id, row.assignee.name, row.done]);
  for (const person of [owner, employee]) assert.deepEqual(await seenBy(person), [[id, "Mar", false]]);
  assert.deepEqual(await seenBy(other), []);
  assert.deepEqual((await items(other)).map(row => row.id), [id]);
  await as(other, prefix(id) + "/done", { revision: 2, done: true });
  for (const person of [owner, employee]) {
    assert.deepEqual(await seenBy(person), [[id, "Mar", true]]);
    const [notice, ...rest] = await notices(person);
    assert.deepEqual([notice.kind, notice.from.id, notice.seen, rest], ["completed", other, false, []]);
    await as(person, "/api/work/v1/todo-notices/" + notice.id + "/seen", { seen: true });
  }
  await as(other, prefix(id) + "/done", { revision: 3, done: false });
  for (const person of [owner, employee]) assert.deepEqual(await notices(person), []);
});

test("repeating the current assignment keeps the revision, sender and notices", async t => {
  const { as, create } = await setup(t);
  const { id } = await create(owner, { assignee_id: employee });
  const assign = prefix(id) + "/assign";
  await as(employee, assign, { revision: 1, person_id: other });
  const [notice] = (await as(other, LIST)).notices;
  await as(other, "/api/work/v1/todo-notices/" + notice.id + "/seen", { seen: true });
  const inbox = await as(other, LIST), outbox = await as(employee, sent);
  await as(other, assign, { revision: 1, person_id: other }, 409);
  for (const actor of [other, owner, employee]) {
    const reply = await as(actor, assign, { revision: 2, person_id: other });
    assert.deepEqual([reply.id, reply.revision], [id, 2]);
    assert.deepEqual(await as(other, LIST), inbox);
    assert.deepEqual(await as(employee, sent), outbox);
  }
  await as(other, prefix(id) + "/done", { revision: 2, done: true });
  const completed = await as(employee, LIST);
  assert.equal(completed.notices[0].kind, "completed");
  assert.equal((await as(other, assign, { revision: 3, person_id: other })).revision, 3);
  assert.deepEqual(await as(employee, LIST), completed);
  const unassigned = await create(owner);
  assert.equal((await as(owner, prefix(unassigned.id) + "/assign", { revision: 1, person_id: null })).revision, 1);
});

test("the creator is told when a colleague takes and finishes shared work", async t => {
  const { as, create, a } = await setup(t);
  const { id } = await create(owner, { client_id: a });
  await as(employee, prefix(id) + "/assign", { revision: 1, person_id: employee });
  assert.deepEqual((await as(owner, sent)).items.map(row => row.id), [id]);
  await as(employee, prefix(id) + "/done", { revision: 2, done: true });
  assert.deepEqual((await as(owner, LIST)).notices.map(notice => [notice.kind, notice.item.id]), [["completed", id]]);
});

test("a retry finds what was saved although the recipient could not receive it today, and a refusal is not a receipt", async t => {
  const { db, as, create, items, a, b, scope } = await setup(t);
  const body = { title: "Lijar", client_id: a, assignee_id: employee, request_id: randomUUID() };
  const { id } = await create(owner, body);
  await scope(employee, []);
  const { item } = await as(owner, LIST, body, 200);
  assert.deepEqual([item.id, item.assignee], [id, null]);
  assert.deepEqual((await items(owner)).map(row => row.id), [id]);
  assert.equal((await db.query("SELECT id FROM work_todos")).length, 1);
  // The one who asked loses the client: the retry says nothing about it.
  await scope(owner, []);
  await as(owner, LIST, body, 404);
  await scope(owner, "*");
  const refused = { title: "Pulir", client_id: b, assignee_id: employee, request_id: randomUUID() };
  assert.equal((await as(owner, LIST, refused, 403)).error.code, "recipient_unavailable");
  await scope(employee, [b]);
  assert.equal((await create(owner, refused)).assignee.id, employee);
});

test("reopening the finished work of a deactivated person does not give it back to them", async t => {
  const { as, create, items, a, status, enter } = await setup(t);
  const { id } = await create(owner, { client_id: a, assignee_id: employee });
  await as(employee, prefix(id) + "/done", { revision: 1, done: true });
  await status(employee, "disabled");
  await as(owner, prefix(id) + "/done", { revision: 2, done: false });
  await status(employee, "active");
  await enter(employee);
  assert.deepEqual(await items(employee), []);
  assert.deepEqual((await items(owner)).map(row => [row.id, row.assignee]), [[id, null]]);
});

test("correcting the words says nothing about a person who is away and is not on the page", async t => {
  const { as, create, items, a, b, scope } = await setup(t);
  const { id } = await create(owner, { client_id: a, assignee_id: employee }), edit = prefix(id) + "/edit";
  await scope(employee, []);
  const { item } = await as(owner, edit, { revision: 1, title: "Pulir" });
  assert.deepEqual([item.title, item.assignee], ["Pulir", null]);
  // The page sends the whole form, with nobody chosen because it showed nobody.
  await as(owner, edit, { revision: 2, title: "Barnizar", due: null, client_id: a, assignee_id: null });
  await scope(employee, [a, b]);
  assert.deepEqual((await items(employee)).map(row => [row.id, row.title]), [[id, "Barnizar"]]);
  await scope(employee, [b]);
  assert.equal((await as(owner, edit, { revision: 3, client_id: b })).item.assignee, null);
  assert.deepEqual(await items(employee), []);
  await as(owner, prefix(id) + "/assign", { revision: 4, person_id: employee });
  await scope(employee, []);
  await as(owner, prefix(id) + "/assign", { revision: 5, person_id: null });
  await scope(employee, [b]);
  assert.deepEqual(await items(employee), []);
});

test("only the creator can delete client work", async t => {
  const { as, create, items, a, scope } = await setup(t);
  const can = async (person, client) => (await items(person, client))[0].can;
  const kept = ["done", "assign", "edit"], all = [...kept, "delete"];
  const { id } = await create(owner, { client_id: a, assignee_id: employee });
  await scope(other, [a]);
  const remove = (person, revision, expected) => as(person, prefix(id) + "/delete", { revision }, expected);
  await remove(employee, 1, 403);
  await as(employee, prefix(id) + "/assign", { revision: 1, person_id: other });
  await remove(employee, 2, 403);
  await as(other, prefix(id) + "/assign", { revision: 2, person_id: other });
  await remove(other, 2, 403);
  assert.deepEqual([await can(other), await can(owner, a), await can(employee, a)], [kept, all, kept]);
  await remove(owner, 2);
});

test("taking or passing on work never grants deletion after the creator leaves", async t => {
  const { as, create, a, items, status, scope } = await setup(t);
  await scope(other, [a]);
  const work = await Promise.all([null, a].map(client_id => create(employee, { client_id, assignee_id: other })));
  await status(employee, "disabled");
  for (const { id } of work) {
    const assign = prefix(id) + "/assign", remove = prefix(id) + "/delete";
    await as(other, assign, { revision: 1, person_id: other });
    await as(other, remove, { revision: 1 }, 403);
    await as(other, assign, { revision: 1, person_id: owner });
    await as(other, remove, { revision: 2 }, 403);
    await as(owner, remove, { revision: 2 }, 403);
    assert.equal((await items(owner))[0].can.includes("delete"), false);
    await as(owner, prefix(id) + "/done", { revision: 2, done: true });
    await as(other, remove, { revision: 3 }, 403);
  }
  const { notices } = await as(other, LIST);
  assert.deepEqual(notices.map(n => n.item.id).sort(), work.map(row => row.id).sort());
  assert.ok(notices.every(n => n.kind === "completed" && !n.item.can.includes("delete")));
});

for (const action of ["assign", "edit"]) {
  test(`only the creator sees private work taken back through ${action} after two hand-offs`, async t => {
    const { as, create, membership, items } = await setup(t);
    const creator = employee, sender = other, recipient = guest;
    await membership(recipient, "team");
    const { id } = await create(creator, { assignee_id: sender });
    const assign = prefix(id) + "/assign", edit = prefix(id) + "/edit";
    await as(sender, assign, { revision: 1, person_id: recipient });
    assert.equal((await as(sender, sent)).items[0].assignee.name, "Teo");
    if (action === "assign") await as(creator, assign, { revision: 2, person_id: creator });
    else await as(creator, edit, { revision: 2, assignee_id: creator });
    await as(creator, edit, { revision: 3, note: "Solo para mí" });
    assert.equal((await items(creator))[0].note, "Solo para mí");
    for (const person of [sender, recipient]) {
      assert.deepEqual((await as(person, sent)).items, []);
      assert.deepEqual(await items(person), []);
      await as(person, edit, { revision: 2, title: "Old" }, 404);
      await as(person, edit, { revision: 4, title: "New" }, 404);
      await as(person, assign, { revision: 4, person_id: recipient }, 404);
    }
    await as(creator, prefix(id) + "/done", { revision: 4, done: true });
    assert.deepEqual((await as(sender, LIST)).notices, []);
  });
}

test("whoever gives private work back can undo it until somebody else touches it", async t => {
  const { as, create, items } = await setup(t);
  const { id } = await create(owner, { assignee_id: employee }), assign = prefix(id) + "/assign";
  await as(employee, assign, { revision: 1, person_id: null });
  assert.deepEqual(await items(employee), []);
  assert.deepEqual((await items(owner)).map(row => row.id), [id]);
  await as(employee, assign, { revision: 2, person_id: employee });
  assert.deepEqual((await items(employee)).map(row => row.id), [id]);
  await as(employee, assign, { revision: 3, person_id: null });
  await as(owner, prefix(id) + "/edit", { revision: 4, note: "For later" });
  await as(employee, assign, { revision: 5, person_id: employee }, 404);
});

test("a client move cannot hide work from its creator, even while they are away", async t => {
  const { as, create, a, b, scope, db, membership, status } = await setup(t);
  const { id } = await create(employee, { client_id: a, assignee_id: owner });
  const edit = prefix(id) + "/edit";
  const refused = async () => assert.equal((await as(owner, edit, { revision: 1, client_id: b }, 403)).error.code, "forbidden");
  await refused();
  await membership(employee, "client");
  await refused();
  await membership(employee, "team");
  await db.run("INSERT INTO role_access VALUES ('carpentry','home','none',$1,0)", [owner]);
  await refused();
  await db.run("DELETE FROM role_access");
  await scope(employee, []);
  await refused();
  await scope(employee, [a, b]);
  assert.deepEqual((await as(employee, sent)).items.map(row => [row.id, row.client.id, row.revision]), [[id, a, 1]]);
  await as(owner, edit, { revision: 1, client_id: b });
  await status(employee, "disabled");
  await as(owner, edit, { revision: 2, client_id: a });
});

test("only the creator can share private work with a client or make it private again", async t => {
  const { as, create, items, a, b, scope, status } = await setup(t);
  await scope(other, [a]);
  const { id } = await create(employee, { assignee_id: owner, note: "Con cuidado" });
  const edit = prefix(id) + "/edit";
  for (const client_id of [a, b]) await as(owner, edit, { revision: 1, client_id }, 403);
  assert.deepEqual(await items(other, a), []);
  await as(employee, edit, { revision: 1, client_id: a });
  assert.deepEqual((await items(other, a)).map(row => [row.id, row.note]), [[id, "Con cuidado"]]);
  await as(owner, edit, { revision: 2, client_id: null }, 403);
  await as(employee, edit, { revision: 2, client_id: null });
  assert.deepEqual(await items(other, a), []);
  await as(other, prefix(id) + "/done", { revision: 3, done: true }, 404);
  await status(employee, "disabled");
  await as(owner, edit, { revision: 3, client_id: a }, 403);
});

test("a field that does not exist and a malformed address are refused, and nothing is saved", async t => {
  const { db, as, create, a } = await setup(t);
  const refused = async (path, body) => assert.equal((await as(owner, path, body, 422)).error.code, "invalid_request");
  await refused(LIST, { title: "X", client: a });
  assert.equal((await db.query("SELECT id FROM work_todos")).length, 0);
  const { id } = await create(owner);
  for (const [action, body] of [["edit", { title: "X", client: a }], ["assign", { person_id: owner, note: "X" }],
    ["done", { done: true, person_id: owner }], ["delete", { reason: "X" }]]) await refused(prefix(id) + "/" + action, { revision: 1, ...body });
  await refused(prefix(id) + "/later", { until: tomorrow, note: "X" });
  await refused("/api/work/v1/todo-notices/" + randomUUID() + "/seen", { seen: true, id });
  for (const action of ["done", "later"]) await refused(prefix("%E0%A4") + "/" + action, { revision: 1, done: true });
  assert.deepEqual(await db.query("SELECT title, done, revision FROM work_todos"), [{ title: "Lijar", done: false, revision: 1 }]);
});

test("an address used as a name is not shown to colleagues", async t => {
  const { db, as, create } = await setup(t);
  await db.run("UPDATE identities SET name='lucas@workshop.test' WHERE user_id=$1", [employee]);
  assert.equal((await as(owner, people)).people.find(row => row.id === employee).name, employee);
  const { id } = await create(owner, { assignee_id: employee });
  await as(employee, prefix(id) + "/done", { revision: 1, done: true });
  assert.deepEqual((await as(owner, prefix(id) + "/done", { revision: 1, done: true }, 409)).error, { code: "changed" });
});

test("a change that waits for a long invitation is refused, unsaved and soon, and the lists still answer", {
  skip: !process.env.OIKSYS_TEST_PG_URL && "requires independent PostgreSQL connections", timeout: 60_000,
}, async t => {
  const { db, as, create, items, request } = await setup(t);
  const { id } = await create(owner), invitation = Promise.withResolvers(), held = Promise.withResolvers();
  const holding = db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    held.resolve();
    await invitation.promise;
  });
  await held.promise;
  // More than the connections of the pool, as when several people tick at the same time.
  const ticks = await Promise.all(Array.from({ length: 10 }, () => request(owner, prefix(id) + "/done", { revision: 1, done: true })));
  for (const { status, body } of ticks) assert.deepEqual([status, body], [503, { error: { code: "unavailable" } }]);
  assert.deepEqual((await items(owner)).map(row => [row.id, row.revision]), [[id, 1]]);
  invitation.resolve();
  await holding;
  await as(owner, prefix(id) + "/done", { revision: 1, done: true });
});
