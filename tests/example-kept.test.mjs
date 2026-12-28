// What people write in the example company is there after another start (deploy/example/kept.mjs).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { keepWritten } from "../deploy/example/kept.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { ClientRegistry, newClientId } from "../src/clients.mjs";
import { ContextStore } from "../src/context.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { OWNER } from "../test-support/tools.mjs";

const LUIS = "00000000-0000-4000-8000-000000000001", BAKERY = newClientId(Buffer.alloc(16, 1));
/** A start: the clients the example always has, whoever asks may everything, and what the last one left. */
async function start(t, folder) {
  const db = await testDb(t), registry = new ClientRegistry(db);
  await registry.create(LUIS, { name: "Panadería Calamiga", plane_project_id: null }, async () => true, () => BAKERY);
  const kept = await keepWritten(db, folder), all = { lock: async () => {}, check: async () => ({ permitido: true }), snapshot: (read) => db.tx(read) };
  return { db, registry, kept, store: new ContextStore(db, all) };
}

test("a client, a text with its versions, who confirmed it, a deletion and what was asked are there after another start", async (t) => {
  const folder = join(await tempDir(t, "kept-"), "data"), one = await start(t, folder), pays = randomUUID(), gone = randomUUID();
  const office = await one.registry.create(LUIS, { name: "La oficina" }, async () => true), change = (store, work) => store.db.tx(work);
  await change(one.store, (tx) => one.store.write(tx, LUIS, true, office.id, pays, { version: 0, title: "Cómo paga", text: "A 30 días." }));
  await change(one.store, (tx) => one.store.confirm(tx, LUIS, true, office.id, pays, { version: 1 }));
  await change(one.store, (tx) => one.store.write(tx, LUIS, true, office.id, pays, { version: 1, title: "Cómo paga", text: "A 45 días." }));
  await change(one.store, (tx) => one.store.write(tx, LUIS, true, BAKERY, gone, { version: 0, title: "Sobra", text: "Sobra." }));
  await change(one.store, (tx) => one.store.remove(tx, LUIS, true, BAKERY, gone, { version: 1 }));
  const asked = randomUUID();
  await one.db.run("INSERT INTO oiksys_requests (id, kind, client_id, area, question, asked_by, asked_at) VALUES ($1, 'question', $2, 'paid', '¿Cómo pagan?', $3, 5)", [asked, office.id, LUIS]);
  for (const action of ["asked", "drafted"]) await one.db.run("INSERT INTO oiksys_request_log (request_id, action, person, at) VALUES ($1, $2, $3, 5)", [asked, action, LUIS]);
  const requests = async ({ db }) => [await db.query("SELECT * FROM oiksys_requests"), await db.query("SELECT request_id, action, person, at FROM oiksys_request_log ORDER BY id")], questions = await requests(one);
  await Promise.all([one.kept.save(), one.kept.save()]);
  const before = [await one.store.page(LUIS, true, office.id), await one.store.page(LUIS, true, BAKERY)];

  const two = await start(t, folder);
  assert.deepEqual([await two.store.page(LUIS, true, office.id), await two.store.page(LUIS, true, BAKERY)], before);
  assert.equal(before[0].texts[0].last_confirmed.text, "A 30 días.");
  assert.deepEqual([await requests(two), questions[1].map((row) => row.action)], [questions, ["asked", "drafted"]]);
  // And it goes on from there.
  await change(two.store, (tx) => two.store.confirm(tx, LUIS, true, office.id, pays, { version: 2 }));
  await two.kept.save();
  assert.equal((await (await start(t, folder)).store.page(LUIS, true, office.id)).texts[0].confirmed.by.id, LUIS);
});

test("a file that cannot be read stops the start and stays as it is", async (t) => {
  const folder = await tempDir(t, "kept-"), file = join(folder, "written.json");
  for (const text of ["{", '{"schema":"another"}']) {
    await writeFile(file, text);
    await assert.rejects(start(t, folder));
    assert.equal(await readFile(file, "utf8"), text);
  }
});

test("two starts on one folder: the second to save writes nothing over what the first has left", async (t) => {
  const folder = await tempDir(t, "kept-"), [one, two] = [await start(t, folder), await start(t, folder)], add = (from, name) => from.registry.create(LUIS, { name }, async () => true);
  await add(one, "La oficina");
  await one.kept.save();
  const file = await readFile(join(folder, "written.json"), "utf8");
  await two.kept.save();
  await add(two, "Otra");
  await assert.rejects(two.kept.save(), /written by another start/);
  assert.equal(await readFile(join(folder, "written.json"), "utf8"), file);
});

test("while the disk takes nothing, nobody is told that a text is written, confirmed or deleted, nor reads it as such", async (t) => {
  t.mock.method(console, "error", () => {});
  const dataDir = await tempDir(t, "kept-"), part = join(dataDir, "written.json.part"), demo = await startExample({ port: 0, signIn: true, person: OWNER, dataDir, samples: false }), jar = new Map();
  t.after(demo.close);
  const ask = async (path, method = "GET", body, headers = {}) => {
    const answer = await fetch(demo.address + path, { method, redirect: "manual", body: body && JSON.stringify(body), headers: { origin: demo.address, "content-type": "application/json", cookie: [...jar].map((one) => one.join("=")).join("; "), ...headers } });
    for (const one of answer.headers.getSetCookie()) { const [pair] = one.split(";"), at = pair.indexOf("="); jar.set(pair.slice(0, at), pair.slice(at + 1)); }
    return { status: answer.status, body: await answer.json().catch(() => null) };
  };
  await ask("/next/?rol=admin");
  const token = { "x-csrf-token": (await ask("/auth/session")).body.csrf_token }, [{ id: client }] = (await ask("/api/bff/v1/my-clients")).body.clients;
  const all = `/api/bff/v1/clients/${client}/context`, one = `${all}/${randomUUID()}`, does = async (...what) => (await ask(...what, token)).status, texts = async () => (await ask(all)).body?.texts?.map((text) => [text.text, Boolean(text.confirmed)]) ?? null;
  // Each one fails and cannot be read; once the disk takes it, the same thing asked again is done, and it is read.
  for (const [what, again, now] of [
    [[one, "PUT", { version: 0, title: "Cómo paga", text: "A 30 días." }], 200, [["A 30 días.", false]]],
    [[one + "/confirm", "POST", { version: 1 }], 200, [["A 30 días.", true]]],
    [[one, "DELETE", { version: 1 }], 404, []],
  ]) {
    await mkdir(part);
    assert.deepEqual([await does(...what), await does(...what), await texts()], [500, 500, null], what[1]);
    await rmdir(part);
    assert.deepEqual([await does(...what), await texts()], [again, now], what[1]);
  }
});
