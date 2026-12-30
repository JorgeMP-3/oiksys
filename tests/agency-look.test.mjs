// What puts the look of the clients and the faces of the people in an installed agency may be run again, and never touches what somebody did there.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company } = await import("../test-support/context-company.mjs"), { MATRIX } = await import("../src/installation-roles.mjs");
const { CLIENTS, agencyPictures, giveLook } = await import("../test-support/agency-look.mjs");
const [OWNER, WORKER, LEAVER] = ["1", "2", "3"].map(end => "30000000-0000-4000-8000-00000000000" + end), WRITES = ["clientes.leer", "context.leer", "context.editar"];

async function agency(t, names = CLIENTS.map(({ name }) => name)) {
  const f = await company(t, { names: { [OWNER]: "Marta Roble", [WORKER]: "Luis Pardo", [LEAVER]: "Hugo Ferrer" }, roles: { [WORKER]: "member", [LEAVER]: "member" } }), ids = {}, pictures = await agencyPictures();
  for (const name of names) ids[name] = await f.client(name);
  await f.give(OWNER, Object.values(ids), ...WRITES);
  const run = (more = {}) => giveLook({ db: f.db, config: { matrix: MATRIX, ownerIds: [OWNER], membershipMode: "1" }, portal: new URL("../src/", import.meta.url), pictures: { ...pictures, ...more } });
  const card = name => f.as(OWNER, "GET", `/api/bff/v1/clients/${ids[name]}/card`).then(({ body }) => body), all = () => Promise.all(Object.keys(ids).map(card));
  const faces = async () => (await f.db.query("SELECT i.name FROM oiksys_photos p JOIN identities i USING (user_id) ORDER BY i.name")).map(({ name }) => name);
  return { ...f, ids, run, card, all, faces };
}

test("the first time puts it all, and the second time nothing", async t => {
  const f = await agency(t);
  assert.equal((await f.run()).length, CLIENTS.length + 2);
  const after = await f.all();
  assert.deepEqual(after.map(({ card, contacts }) => [card.line, card.colour?.value, Boolean(card.logo), contacts.map(({ name }) => name)]),
    CLIENTS.map(({ line, colour, logo, contacts }) => [line, colour, Boolean(logo), contacts.map(({ name }) => name)]));
  assert.deepEqual(await f.faces(), ["Luis Pardo", "Marta Roble"]);
  assert.ok((await f.run()).every(line => line.endsWith("already there, 0 contacts put")));
  assert.deepEqual(await f.all(), after);
});

test("what somebody changed, removed or wrote there stays as they left it", async t => {
  const f = await agency(t), [bakery, kitchens] = ["Obrador Lumbre", "Cocinas Brizal"], at = f.ids[bakery];
  await f.as(OWNER, "PUT", `/api/bff/v1/clients/${f.ids[kitchens]}/card`, { version: 0, line: "Mía", colour: null, logo: null });
  await f.run();
  assert.equal((await f.card(kitchens)).card.line, "Mía");
  const [first, second] = (await f.card(bakery)).contacts, { version, line, changed, ...words } = second;
  await f.as(OWNER, "DELETE", `/api/bff/v1/clients/${at}/contacts/${first.id}`, { version: 1 });
  await f.as(OWNER, "PUT", `/api/bff/v1/clients/${at}/contacts/${second.id}`, { version: 1, name: words.name, role: "Otra tienda", phone: null, email: null });
  await f.as(OWNER, "PUT", `/api/bff/v1/clients/${at}/card`, { version: 1, line: null, colour: null, logo: null });
  assert.equal((await f.as(WORKER, "DELETE", "/api/bff/v1/my-photo")).status, 200);
  const left = await f.all();
  await f.run();
  assert.deepEqual([await f.all(), await f.faces()], [left, ["Marta Roble"]]);
});

test("cut half way it leaves nothing, and a client that is not there does not stop the others", async t => {
  const f = await agency(t, ["Obrador Lumbre", "Librería Papel de Río"]);
  await assert.rejects(f.run({ "libreria-papel-de-rio": "no" }), { code: "picture_invalid" });
  assert.deepEqual([(await f.all()).map(({ card, contacts }) => [card.version, contacts.length]), await f.faces()], [[[0, 0], [0, 0]], []]);
  assert.deepEqual((await f.run()).filter(line => line.endsWith("not found")).length, 3);
  assert.deepEqual((await f.all()).map(({ card }) => card.version), [1, 1]);
});
