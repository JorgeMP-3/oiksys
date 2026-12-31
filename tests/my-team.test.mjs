// Whom of the team a page may know of (docs/contracts/oiksys-bff-my-team-v1.md): as many as the person who is looking could
// already ask in the portal, and nobody else. The real portal over HTTP, with invented people.
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company } = await import("../test-support/context-company.mjs"), { MATRIX } = await import("../src/installation-roles.mjs");
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, [OWNER, READER, WRITER, OTHER, SECOND, GUEST, LOOSE] = [1, 2, 3, 4, 5, 6, 7].map(U);
const TEAM = "/api/bff/v1/my-team", NAME = "/api/bff/v1/my-name", ALL = ["clientes.leer", "context.leer", "context.editar", "context.confirmar"], READS = ALL.slice(0, 2);
const WRITES = ALL.slice(0, 3), CONFIRMS = [...READS, "context.confirmar"];

test("each person gets themselves and whom the portal lets them ask; whoever administers, everybody", async (t) => {
  const [area] = MATRIX.roles.filter((one) => !["admin", "client"].includes(one.id)), matrix = { ...MATRIX, roles: [...MATRIX.roles, { ...area, id: "sales", label: "Ventas" }] };
  const { db, as, give, client } = await company(t, { names: { [OWNER]: "Olga", [READER]: "Marta", [WRITER]: "Nora", [OTHER]: "Luis", [SECOND]: "Bea", [GUEST]: "Visita", [LOOSE]: "Pau" }, guests: [GUEST], matrix,
    roles: { [READER]: area.id, [WRITER]: area.id, [SECOND]: area.id, [OTHER]: "sales" } });
  const bakery = await client("Panadería"), hotel = await client("Hotel");
  // The people of the page beside those that the portal offers when that person is going to ask, client by client. They are the same.
  const seen = async (id, nameless = []) => {
    const { status, body, stored } = await as(id, "GET", TEAM);
    assert.deepEqual([status, stored, body.schema_version], [200, "private, no-store", "oiksys.bff-my-team.v1"]);
    for (const one of body.people) assert.deepEqual(Object.keys(one), ["id", "name"]);
    if (id !== OWNER) {
      const asked = new Set();
      for (const one of [bakery, hotel]) { const areas = await as(id, "GET", `/api/bff/v1/clients/${one}/request-areas`); if (areas.status === 200) for (const { people } of areas.body.areas) for (const each of people) asked.add(each.id); }
      assert.deepEqual([...body.people.map((one) => one.id).filter((one) => one !== id), ...nameless].sort(), [...asked].sort());
    }
    return body.people.map((one) => one.name).join(" ");
  };
  assert.equal(await seen(READER), "Marta", "with no client, nobody else");

  await give(READER, bakery, ...READS); await give(WRITER, bakery, ...ALL); await give(OTHER, hotel, ...ALL); await give(SECOND, bakery, ...READS);
  assert.equal(await seen(READER), "Marta Nora", "Bea only reads the same client, and Luis is of another one");
  assert.equal(await seen(WRITER), "Nora", "Marta and Bea write nothing about it");
  assert.equal(await seen(OTHER), "Luis");
  assert.equal(await seen(OWNER), "Bea Luis Marta Nora Olga Pau", "never the guest");
  await give(OTHER, bakery, ...ALL);
  assert.equal(await seen(READER), "Luis Marta Nora");

  // An area that cannot answer is not asked, so its people are not there: somebody has to write in it, and somebody to confirm.
  await give(WRITER, bakery, ...WRITES);
  assert.equal(await seen(READER), "Luis Marta", "she writes, and nobody of her area confirms");
  await give(WRITER, bakery, ...CONFIRMS);
  assert.equal(await seen(READER), "Luis Marta", "she confirms, and nobody of her area writes");
  await give(SECOND, bakery, ...WRITES);
  assert.equal(await seen(READER), "Bea Luis Marta Nora", "between the two they can");
  await give(SECOND, bakery, ...READS); await give(LOOSE, bakery, ...ALL);
  assert.equal(await seen(READER), "Luis Marta", "whoever has no role is of no area, and does not count for another");
  await give(WRITER, bakery, ...ALL); await give(LOOSE, bakery);
  // The area can answer for one client, and it is asked by who reads that one.
  await give(WRITER, hotel, ...ALL);
  assert.equal(await seen(READER), "Luis Marta");

  // What changes counts at once.
  await give(WRITER, bakery, "context.editar", "context.confirmar");
  assert.equal(await seen(READER), "Luis Marta", "to write about a client that one does not read is nothing");
  await give(READER, bakery, "context.leer");
  assert.equal(await seen(READER), "Marta", "nor does the client count without seeing it");
  await give(READER, bakery, ...READS); await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [OTHER]);
  assert.equal(await seen(READER), "Marta", "whoever has left is not there");

  // A name that is an address, or that turns round the words beside it.
  await give(WRITER, bakery, ...ALL); await db.run("UPDATE identities SET name=$1 WHERE user_id=$2", ["nora@example.test", WRITER]);
  assert.equal(await seen(READER, [WRITER]), "Marta", "the portal says of her that she has no name");
  await db.run("UPDATE identities SET name=$1 WHERE user_id=$2", ["No\u202era\nVidal", WRITER]);
  assert.equal(await seen(READER), "Marta Nora Vidal");

  for (const path of [TEAM, NAME]) {
    assert.equal((await as(GUEST, "GET", path)).status, 403, "a guest"); assert.equal((await as(READER, "GET", `${path}?persona=${OWNER}`)).status, 400);
    assert.equal((await as(READER, "POST", path, {})).status, 405);
  }
  assert.deepEqual((await as(READER, "GET", NAME)).body, { schema_version: "oiksys.bff-my-name.v1", id: READER, name: "Marta" });
  // What cannot be read is never a shorter list.
  await db.run("ALTER TABLE permisos_persona RENAME TO permisos_persona_away");
  assert.equal((await as(READER, "GET", TEAM)).status, 503);
});
