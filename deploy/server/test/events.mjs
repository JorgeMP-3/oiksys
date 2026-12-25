// Feed this script to the lab portal over docker exec. Enable outgoing events only for this process.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { loadConfig } from "./src/config.mjs";
import { connect } from "./src/db.mjs";
import { ClientRegistry } from "./src/clientes.mjs";
import { leerSalida } from "./src/eventos-salida.mjs";

const config = await loadConfig();
assert.ok(config.eventosSalida);
const db = connect(config.database);
try {
  const cursor = process.argv[2] || null;
  const registry = new ClientRegistry(db, Date.now, Boolean(config.eventosSalida));
  const client = await registry.create(config.ownerIds[0],
    { name: cursor ? "Taller después" : "Taller antes" }, async () => true);
  // An older transaction can keep a committed change invisible to the reader for a short time.
  let page;
  for (let attempt = 0; attempt < 60; attempt++) {
    page = await leerSalida(db, cursor, 2);
    if (page.eventos.length) break;
    await wait(250);
  }
  assert.deepEqual(page.eventos.map(event => event.entidad.id), [client.id]);
  assert.notEqual(page.cursor, cursor);
  assert.deepEqual((await leerSalida(db, page.cursor, 2)).eventos, []);
  process.stdout.write(page.cursor);
} finally {
  await db.close();
}
