// What people write in the example company is there after another start (deploy/example/kept.mjs).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { keepWritten } from "../deploy/example/kept.mjs";
import { ClientRegistry, newClientId } from "../src/clients.mjs";
import { ContextStore } from "../src/context.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const LUIS = "00000000-0000-4000-8000-000000000001", BAKERY = newClientId(Buffer.alloc(16, 1));
/** A start: the clients the example always has, whoever asks may everything, and what the last one left. */
async function start(t, folder) {
  const db = await testDb(t), registry = new ClientRegistry(db);
  await registry.create(LUIS, { name: "Panadería Calamiga", plane_project_id: null }, async () => true, () => BAKERY);
  const kept = await keepWritten(db, folder), all = { lock: async () => {}, check: async () => ({ permitido: true }), snapshot: (read) => db.tx(read) };
  return { db, registry, kept, store: new ContextStore(db, all) };
}

test("a client, a text with its versions, who confirmed it and a deletion are there after another start", async (t) => {
  const folder = join(await tempDir(t, "kept-"), "data"), one = await start(t, folder), pays = randomUUID(), gone = randomUUID();
  const office = await one.registry.create(LUIS, { name: "La oficina" }, async () => true), change = (store, work) => store.db.tx(work);
  await change(one.store, (tx) => one.store.write(tx, LUIS, true, office.id, pays, { version: 0, title: "Cómo paga", text: "A 30 días." }));
  await change(one.store, (tx) => one.store.confirm(tx, LUIS, true, office.id, pays, { version: 1 }));
  await change(one.store, (tx) => one.store.write(tx, LUIS, true, office.id, pays, { version: 1, title: "Cómo paga", text: "A 45 días." }));
  await change(one.store, (tx) => one.store.write(tx, LUIS, true, BAKERY, gone, { version: 0, title: "Sobra", text: "Sobra." }));
  await change(one.store, (tx) => one.store.remove(tx, LUIS, true, BAKERY, gone, { version: 1 }));
  await Promise.all([one.kept.save(), one.kept.save()]);
  const before = [await one.store.page(LUIS, true, office.id), await one.store.page(LUIS, true, BAKERY)];

  const two = await start(t, folder);
  assert.deepEqual([await two.store.page(LUIS, true, office.id), await two.store.page(LUIS, true, BAKERY)], before);
  assert.equal(before[0].texts[0].last_confirmed.text, "A 30 días.");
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
