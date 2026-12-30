// What the mail of every Friday counts (docs/weekly-count.md): its own queries, on what the real portal writes in two weeks of an invented
// company. The sign-ins are of the accounts service, so here two tables stand in for its own, with the columns that the query reads.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { MATRIX } = await import("../src/installation-roles.mjs"), { DAY, company } = await import("../test-support/context-company.mjs");
const { testDb } = await import("../test-support/pg.mjs");

const [OWNER, ASKER, ANSWERER] = [1, 2, 3].map(n => `00000000-0000-4000-8000-00000000000${n}`), NAMES = { [OWNER]: "Luis Pardo", [ASKER]: "Lucía Ramos", [ANSWERER]: "Marta Gil" };
const role = (id, label) => ({ ...MATRIX.roles.find(one => one.id === "carpentry"), id, label }), matrix = { ...MATRIX, roles: [...MATRIX.roles, role("paid", "Paid Media"), role("studio", "Estudio")] };
const EVERYTHING = ["clientes.leer", "context.leer", "context.editar", "context.confirmar"];

/** One of the queries of weekly.py, with its values in place. */
function query(name, values) {
  const made = spawnSync("python3", ["-c", `import json, sys; sys.path.insert(0, "deploy/server"); sys.dont_write_bytecode = True; import weekly; print(getattr(weekly, sys.argv[1]).format(**json.loads(sys.argv[2])))`,
    name, JSON.stringify(values)], { cwd: fileURLToPath(new URL("..", import.meta.url)), encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  return made.stdout;
}
const ask = async (db, name, values) => { const [row] = await db.query(query(name, values)); return Object.values(row)[0]; };

test("two weeks of a company: what is written, read by an agent, asked and answered, each once and in its week", async t => {
  const f = await company(t, { names: NAMES, roles: { [ASKER]: "studio", [ANSWERER]: "paid" }, matrix });
  const cafe = await f.client("Café de la Plazuela"), empty = await f.client("Panadería Calamiga"), start = f.clock.now;
  // Any stretch of time is counted the same, and the sessions of this company last seven days.
  const week = 3 * DAY;
  for (const id of [ASKER, ANSWERER]) await f.give(id, [cafe, empty], ...EVERYTHING);
  const ok = ({ status, body }) => { assert.ok(status < 300, JSON.stringify(body)); return body; };
  const request = (who, method, path, body) => f.as(who, method, "/api/bff/v1/requests/" + path, body);
  const question = async id => ok(await request(ASKER, "PUT", id, { client_id: cafe, area: "paid", question: "¿Cuándo pagan?", about: null }));
  const draft = async id => ok(await request(ANSWERER, "PUT", id + "/draft", { draft_id: null, title: "Cuándo pagan", text: "El día 5." })).request.draft.id;
  const approve = async (id, draft_id) => ok(await request(ANSWERER, "POST", id + "/approve", { draft_id, choice: "new", text_id: null, known: ok(await request(ANSWERER, "GET", id)).request.review.known }));

  // The first week: two texts, one of them deleted, and a question whose draft waits for the next one.
  const first = randomUUID(), wrong = randomUUID(), [slow, quick, dropped] = [randomUUID(), randomUUID(), randomUUID()];
  ok(await f.write(ASKER, cafe, first, 0)); ok(await f.write(ASKER, cafe, wrong, 0)); ok(await f.remove(ASKER, cafe, wrong, 1));
  await question(slow);
  const waiting = await draft(slow);
  ok(await f.agent(ANSWERER, cafe));
  // The second one, from its first instant: a correction, another text, the draft approved, one more question whole and another that is deleted.
  f.clock.now = start + week;
  ok(await f.write(ASKER, cafe, first, 1, { title: "Cómo paga", text: "A 45 días." })); ok(await f.write(ANSWERER, cafe, randomUUID(), 0));
  await approve(slow, waiting);
  await question(quick); await approve(quick, await draft(quick));
  await question(dropped); ok(await request(ASKER, "DELETE", dropped));
  // Two readings with texts. The list of clients and a client without texts are not of any answer.
  ok(await f.agent(ANSWERER, cafe)); ok(await f.agent(ASKER, cafe)); ok(await f.agent(ASKER, null)); ok(await f.agent(ASKER, empty));
  // Whom to call is no answer either: read with nothing written, and still not one when that contact is taken away.
  const someone = `/api/bff/v1/clients/${empty}/contacts/${randomUUID()}`;
  ok(await f.as(ASKER, "PUT", someone, { version: 0, name: "Ana Molino", role: null, phone: "600 000 001", email: null }));
  assert.equal(ok(await f.agent(ASKER, empty)).card.contacts.length, 1);

  const used = (since, until) => ask(f.db, "USED", { since, until });
  assert.deepEqual(await used(start, start + week), { written: 1, read: 1, asked: 1, answered: 0 });
  assert.deepEqual(await used(start + week, start + 2 * week), { written: 3, read: 2, asked: 2, answered: 2 });
  ok(await f.as(ASKER, "DELETE", someone, { version: 1 }));
  assert.equal((await used(start + week, start + 2 * week)).read, 2);
  assert.deepEqual(await used(start + 2 * week, start + 3 * week), { written: 0, read: 0, asked: 0, answered: 0 });

  const people = await ask(f.db, "OWNERS", { owners: `'${OWNER}'` });
  assert.deepEqual(people, [{ subject: "s-" + OWNER, active: true }]);
});

test("the people who came in: by days of the company, without the owner, and nothing but how many", async t => {
  const db = await testDb(t), accounts = [OWNER, ASKER, ANSWERER], owners = `'${OWNER}'`;
  await db.run("CREATE TABLE authentik_core_user (id integer, uuid uuid, email text, is_active boolean)");
  await db.run(`CREATE TABLE authentik_events_event (action text, created timestamptz, "user" jsonb)`);
  for (const [n, uuid] of accounts.entries()) await db.run("INSERT INTO authentik_core_user VALUES ($1, $2, $3, $4)", [n + 1, uuid, `person${n}@workshop.test`, true]);
  const at = (pk, created, action = "login") => db.run(`INSERT INTO authentik_events_event VALUES ($1, $2, jsonb_build_object('pk', $3::int, 'email', 'x'))`, [action, created, pk]);
  const came = (since, until, zone = "Europe/Madrid") => ask(db, "CAME", { since: Date.parse(since), until: Date.parse(until), zone, owners });
  const week = ["2027-01-01T17:00:00Z", "2027-01-08T17:00:00Z"];
  assert.deepEqual(await came(...week), { came: 0, again: 0 });
  // The owner every day. Lucía twice on one evening, on both sides of midnight in Greenwich but not in Madrid. Marta only fails to enter.
  for (const day of [4, 5, 6]) await at(1, `2027-01-0${day}T09:00:00Z`);
  await at(2, "2027-01-04T23:30:00Z"); await at(2, "2027-01-05T00:30:00Z"); await at(3, "2027-01-05T09:00:00Z", "login_failed");
  assert.deepEqual(await came(...week), { came: 1, again: 0 });
  assert.deepEqual(await came(...week, "Atlantic/Azores"), { came: 1, again: 0 });
  assert.deepEqual(await came(...week, "Etc/UTC"), { came: 1, again: 1 });
  // Marta on the first instant of the week and on its last one, which is already of the next.
  await at(3, week[0]); await at(3, week[1]);
  assert.deepEqual(await came(...week), { came: 2, again: 0 });
  await at(3, "2027-01-08T16:59:59Z");
  assert.deepEqual(await came(...week), { came: 2, again: 1 });
  assert.deepEqual(await came(week[1], "2027-01-15T17:00:00Z"), { came: 1, again: 0 });

  await db.run("UPDATE authentik_core_user SET is_active = false WHERE id = 3");
  assert.deepEqual(await ask(db, "ADDRESSES", { owners: accounts.map(one => `'${one}'`).join(", ") }), ["person0@workshop.test", "person1@workshop.test"]);
});
