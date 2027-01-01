// What a client looks like, what it is and who to talk to there (docs/contracts/oiksys-client-card-v1.md): over HTTP, by the portal and by the
// agent of a person, in an invented company.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { crc32 } from "node:zlib";
import { PNG } from "pngjs";
import { GROUNDS, colours, contrast, goodEmail, goodPhone } from "../public/_frame/v1/client-card-model.js";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company: invented } = await import("../test-support/context-company.mjs");

const [OWNER, WRITER, READER, OTHER, GUEST] = [1, 2, 3, 4, 5].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const NAMES = { [OWNER]: "Luis Pardo", [WRITER]: "Marta Gil", [READER]: "Ana Olmo", [OTHER]: "Leo Vega", [GUEST]: "Clara Prado" };
const MISSING = "cl_" + "0".repeat(26), WRITES = ["clientes.leer", "context.leer", "context.editar"], NOT_FOUND = [404, { error: { code: "not_found" } }];
const BAKER = { name: "Rosa Calamiga", role: "la dueña", phone: "+34 600 000 000", email: "rosa@calamiga.example" }, NOTHING = { line: null, colour: null, logo: null };
const refused = ({ status, body }) => [status, body.error?.code ?? body.error, body.version ?? body.field].filter(one => one !== undefined);

/** A square of one colour, as the browser sends it. `edge`: how much of it is transparent around. */
function picture([r, g, b], { size = 40, edge = 0 } = {}) {
  const image = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const inside = Math.min(x, y, size - 1 - x, size - 1 - y) >= edge;
    image.data.set([r, g, b, inside ? 255 : 0], (y * size + x) * 4);
  }
  return PNG.sync.write(image);
}
const sent = bytes => ({ png: bytes.toString("base64") }), RED = picture([178, 60, 20]);
/** The same picture with a text inside, as a camera or a drawing program leaves it. */
function withText(png, text) {
  const body = Buffer.from("tEXtComment\0" + text), length = Buffer.alloc(4), crc = Buffer.alloc(4);
  length.writeUInt32BE(body.length - 4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([png.subarray(0, 33), length, body, crc, png.subarray(33)]);
}

async function company(t) {
  const f = await invented(t, { names: NAMES, guests: [GUEST] }), at = (client, rest = "card") => `/api/bff/v1/clients/${client}/${rest}`;
  const look = async (id, src) => {
    const response = await fetch(f.base + src, { headers: id ? { cookie: "__Host-nexo=" + (await f.session(id)).cookie } : {} }), bytes = Buffer.from(await response.arrayBuffer());
    return { status: response.status, headers: response.headers, bytes, body: response.headers.get("content-type").includes("json") ? JSON.parse(bytes) : null };
  };
  return { ...f, look,
    card: (id, client) => f.as(id, "GET", at(client)),
    write: (id, client, version, change) => f.as(id, "PUT", at(client), { version, ...NOTHING, ...change }),
    contact: (id, client, one, version, words = BAKER) => f.as(id, "PUT", at(client, "contacts/" + one), { version, ...words }),
    remove: (id, client, one, version) => f.as(id, "DELETE", at(client, "contacts/" + one), { version }),
    mine: async id => (await f.as(id, "GET", "/api/bff/v1/my-clients")).body.clients };
}

test("Marta writes the card of the bakery, whoever sees the bakery sees all of it, and whoever loses it finds nothing on the next request", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), baker = randomUUID(), when = new Date(f.clock.now).toISOString(), writer = { id: WRITER, display_name: "Marta Gil" };
  await f.give(WRITER, bakery, ...WRITES); await f.give(READER, bakery, "clientes.leer");
  assert.deepEqual((await f.card(READER, bakery)).body, { schema_version: "oiksys.client-card.v1", client: { id: bakery, name: "Panadería Calamiga" }, may_write: false,
    card: { version: 0, line: null, logo: null, colour: null, changed: null }, contacts: [] });
  assert.deepEqual(await f.mine(READER), [{ id: bakery, name: "Panadería Calamiga", plane_project_id: null, directory_only: true }]);

  const written = await f.write(WRITER, bakery, 0, { line: " Panadería con tres tiendas ", colour: "#B23C14", logo: sent(RED) });
  assert.equal(written.status, 200, JSON.stringify(written.body));
  const { card } = written.body, { src } = card.logo;
  assert.deepEqual(card, { version: 1, line: "Panadería con tres tiendas", colour: colours("#b23c14"), logo: { src, width: 40, height: 40, on: "any" }, changed: { by: writer, at: when } });
  assert.match(src, new RegExp(`^/api/bff/v1/clients/${bakery}/logo/[0-9a-f-]{36}\\.png$`));
  assert.deepEqual((await f.contact(WRITER, bakery, baker, 0)).body, { schema_version: "oiksys.client-card.v1", contact: { id: baker, version: 1, ...BAKER, changed: { by: writer, at: when } } });

  // Ana only has the client in her list.
  const page = await f.card(READER, bakery), logo = await f.look(READER, src);
  assert.deepEqual([page.body.may_write, page.body.card, page.body.contacts.map(({ name, phone }) => [name, phone]), page.stored], [false, card, [[BAKER.name, BAKER.phone]], "private, no-store"]);
  assert.deepEqual(await f.mine(READER), [{ id: bakery, name: "Panadería Calamiga", plane_project_id: null, directory_only: true, line: card.line, logo: card.logo, colour: card.colour }]);
  assert.deepEqual([logo.status, ...["content-type", "cache-control", "x-content-type-options", "cross-origin-resource-policy"].map(name => logo.headers.get(name))], [200, "image/png", "private, no-store", "nosniff", "same-origin"]);
  assert.deepEqual([...PNG.sync.read(logo.bytes).data.subarray(0, 4)], [178, 60, 20, 255]);
  assert.deepEqual([(await f.look(null, src)).status, (await f.look(GUEST, src)).status, (await f.card(GUEST, bakery)).status], [401, 403, 403]);

  // The same words for a client that is hidden, one that does not exist and one that was taken away with its page open.
  await f.give(READER, bakery);
  assert.deepEqual(await f.mine(READER), []);
  for (const client of [bakery, MISSING, "cl_no"]) for (const got of [await f.card(READER, client), await f.look(READER, src.replace(bakery, client)), await f.write(READER, client, 1, {}), await f.contact(READER, client, baker, 1), await f.remove(READER, client, baker, 1)])
    assert.deepEqual([got.status, got.body], NOT_FOUND, client);
  // An archived one, for whoever writes in it. What was kept is there when it comes back.
  const archive = async (version, state) => assert.equal((await f.as(OWNER, "PATCH", "/api/admin/client-registry/" + bakery, { version, state })).status, 200);
  await archive(1, "archived");
  assert.deepEqual([(await f.card(WRITER, bakery)).status, (await f.look(WRITER, src)).status, (await f.write(WRITER, bakery, 1, {})).status], [404, 404, 404]);
  await archive(2, "active");
  assert.deepEqual([(await f.card(WRITER, bakery)).body.card, (await f.look(WRITER, src)).status], [card, 200]);
});

test("writing asks for the same as writing what is known of the client, and administering gives nothing by itself", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), id = randomUUID();
  const three = async person => [await f.write(person, bakery, 0, {}), await f.contact(person, bakery, id, 0), await f.remove(person, bakery, id, 1)].map(one => one.status);
  assert.deepEqual(await three(OWNER), [404, 404, 404]);
  for (const [allowed, expected] of [[["context.leer", "context.editar"], [404, 404, 404]], [["clientes.leer"], [403, 403, 403]], [["clientes.leer", "context.leer", "context.confirmar"], [403, 403, 403]],
    [["clientes.leer", "context.editar"], [403, 403, 403]], [WRITES, [200, 200, 200]]]) {
    await f.give(OTHER, bakery, ...allowed);
    assert.deepEqual(await three(OTHER), expected, allowed.join(" "));
  }
  const path = `/api/bff/v1/clients/${bakery}/card`, body = { version: 0, ...NOTHING, line: "Otra" };
  assert.equal((await f.as(OTHER, "PUT", path, body, { "x-csrf-token": "no" })).status, 403);
  assert.equal((await f.as(OTHER, "PUT", path, body, { origin: "https://otra.example" })).status, 403);
  assert.deepEqual([(await f.as(OTHER, "POST", path, body)).status, (await f.as(OTHER, "GET", path + "?x=1")).status, (await f.as(OTHER, "GET", path.replace("card", "contacts/" + id))).status], [405, 400, 405]);
  assert.equal((await f.card(OTHER, bakery)).body.card.version, 0, "nothing of all that was written");
});

test("two people writing at once: the second one is told, a save that is sent again writes nothing, and what was removed does not come back", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), baker = randomUUID();
  for (const person of [WRITER, OTHER]) await f.give(person, bakery, ...WRITES);
  const first = { line: "Panadería", colour: "#b23c14", logo: sent(RED) }, one = (await f.write(WRITER, bakery, 0, first)).body.card;
  assert.deepEqual((await f.write(WRITER, bakery, 0, first)).body.card, one, "the answer was lost, and it is sent again");
  assert.deepEqual(refused(await f.write(OTHER, bakery, 0, { line: "Horno" })), [409, "version_conflict", 1]);
  assert.deepEqual((await f.card(OTHER, bakery)).body.card, one);
  // The logo is kept by its identifier, and another one has another address: the one of before is over.
  const own = { id: one.logo.src.match(/([^/]+)\.png$/)[1] }, two = (await f.write(OTHER, bakery, 1, { line: "Horno", colour: "#b23c14", logo: own })).body.card;
  assert.deepEqual([two.version, two.logo, two.changed.by.display_name], [2, one.logo, "Leo Vega"]);
  const three = (await f.write(OTHER, bakery, 2, { line: "Horno", colour: null, logo: sent(picture([20, 60, 178])) })).body.card;
  assert.deepEqual([three.colour, (await f.look(WRITER, one.logo.src)).status, (await f.look(WRITER, three.logo.src)).status], [null, 404, 200]);
  assert.deepEqual(refused(await f.write(OTHER, bakery, 3, { logo: own })), [400, "invalid_request", "logo"], "the logo of before");
  const none = (await f.write(OTHER, bakery, 3, {})).body.card;
  assert.deepEqual([none.version, none.logo, none.line, (await f.look(WRITER, three.logo.src)).status], [4, null, null, 404]);

  // At the same time, and not one after the other: one of them is written and the other is told.
  const both = await Promise.all([f.write(WRITER, bakery, 4, { line: "De Marta" }), f.write(OTHER, bakery, 4, { line: "De Leo" })]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 409]);

  await f.contact(WRITER, bakery, baker, 0);
  assert.equal((await f.contact(WRITER, bakery, baker, 0)).body.contact.version, 1);
  assert.equal((await f.contact(OTHER, bakery, baker, 1, { ...BAKER, phone: "600 000 001" })).body.contact.version, 2);
  assert.deepEqual([refused(await f.contact(WRITER, bakery, baker, 1, { ...BAKER, role: null })), refused(await f.remove(WRITER, bakery, baker, 1))], [[409, "version_conflict", 2], [409, "version_conflict", 2]]);
  assert.deepEqual((await f.remove(WRITER, bakery, baker, 2)).body, { schema_version: "oiksys.client-card.v1", removed: baker });
  assert.deepEqual([refused(await f.remove(WRITER, bakery, baker, 2)), refused(await f.contact(OTHER, bakery, baker, 2)), refused(await f.contact(WRITER, bakery, baker, 0))], [[404, "not_found"], [404, "not_found"], [404, "not_found"]]);
  // Nothing of a person outside is left anywhere, in whatever table.
  const tables = await f.db.query("SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')");
  assert.ok(tables.length > 50);
  for (const { name } of tables) for (const secret of ["Calamiga'", "Rosa", "rosa@", "600 000"]) assert.equal((await f.db.query(`SELECT 1 FROM ${name} x WHERE position($1 in x::text) > 0 LIMIT 1`, [secret])).length, 0, `${name} keeps ${secret}`);
});

test("what is of one client is not changed, read or taken from another", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), shop = await f.client("Óptica Faro"), baker = randomUUID();
  await f.give(WRITER, [bakery, shop], ...WRITES); await f.give(OTHER, shop, ...WRITES);
  const { logo } = (await f.write(WRITER, bakery, 0, { logo: sent(RED) })).body.card, own = { id: logo.src.match(/([^/]+)\.png$/)[1] };
  await f.contact(WRITER, bakery, baker, 0);
  assert.deepEqual((await f.look(OTHER, logo.src.replace(bakery, shop))).body, { error: { code: "not_found" } });
  assert.deepEqual(refused(await f.write(OTHER, shop, 0, { logo: own })), [400, "invalid_request", "logo"]);
  for (const version of [0, 1]) assert.deepEqual(refused(await f.contact(OTHER, shop, baker, version)), [404, "not_found"]);
  assert.deepEqual(refused(await f.remove(OTHER, shop, baker, 1)), [404, "not_found"]);
  assert.deepEqual([(await f.card(OTHER, shop)).body.contacts, (await f.card(WRITER, bakery)).body.contacts.length], [[], 1]);
});

test("what is refused: a colour, a telephone or an address that is none, what cannot be seen, and a file that is not the picture of a browser", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), id = randomUUID();
  await f.give(WRITER, bakery, ...WRITES);
  const large = picture([1, 2, 3], { size: 400 }), hidden = "Tienda \u202egro.live", tag = "Tienda \u{e0041}";
  for (const [change, code, field] of [[{ colour: "red" }, "invalid_request", "colour"], [{ colour: "#12345" }, "invalid_request", "colour"], [{ colour: "#000000;}" }, "invalid_request", "colour"],
    [{ line: hidden }, "invalid_request", "line"], [{ line: tag }, "invalid_request", "line"], [{ line: "a\nb" }, "invalid_request", "line"], [{ line: "a".repeat(101) }, "invalid_request", "line"], [{ line: 3 }, "invalid_request", "line"],
    [{ logo: { png: "no" } }, "picture_invalid", "logo"], [{ logo: sent(Buffer.from("<svg onload='x()'/>")) }, "picture_invalid", "logo"], [{ logo: sent(large) }, "picture_invalid", "logo"], [{ logo: sent(RED.subarray(0, -9)) }, "picture_invalid", "logo"],
    [{ logo: { png: 3 } }, "picture_invalid", "logo"], [{ logo: { id: "x" } }, "invalid_request"], [{ logo: "x" }, "invalid_request"], [{ logo: { id: randomUUID() } }, "invalid_request", "logo"], [{ more: 1 }, "invalid_request"], [{ version: -1 }, "invalid_request"]])
    assert.deepEqual(refused(await f.write(WRITER, bakery, 0, change)), [400, code, field].filter(Boolean), JSON.stringify(change).slice(0, 80));
  for (const [change, field] of [[{ name: " " }, "name"], [{ name: null }, "name"], [{ name: hidden }, "name"], [{ role: tag }, "role"], [{ phone: "llámala" }, "phone"], [{ phone: "12" }, "phone"], [{ phone: "600;ext=1" }, "phone"], [{ phone: "9".repeat(21) }, "phone"],
    [{ email: "rosa" }, "email"], [{ email: "rosa@calamiga.example?bcc=a@b.example" }, "email"], [{ email: "a@b.example,c@d.example" }, "email"], [{ email: "javascript:x" }, "email"]])
    assert.deepEqual(refused(await f.contact(WRITER, bakery, id, 0, { ...BAKER, ...change })), [400, "invalid_request", field], JSON.stringify(change));
  assert.deepEqual(refused(await f.contact(WRITER, bakery, "x", 0)), [400, "invalid_request"]);
  // More than fits is cut while it arrives, so the answer may be lost with the connection. Nothing of it is kept.
  assert.equal(await f.as(WRITER, "PUT", `/api/bff/v1/clients/${bakery}/card`, { version: 0, ...NOTHING, logo: { png: "A".repeat(500_000) } }).then(({ status }) => status, () => 413), 413);
  assert.deepEqual([(await f.card(WRITER, bakery)).body.card.version, (await f.card(WRITER, bakery)).body.contacts], [0, []]);
  for (const good of ["600000000", "+34 954 00 00 00", "(954) 00-00.00"]) assert.ok(goodPhone(good), good);
  for (const good of ["rosa@calamiga.example", "r.c+tienda@montaña.example"]) assert.ok(goodEmail(good), good);
  // Nothing of the file that was sent goes out, only what is seen in it.
  const { src } = (await f.write(WRITER, bakery, 0, { logo: sent(withText(RED, "Calle Falsa 1")) })).body.card.logo, { bytes } = await f.look(WRITER, src);
  assert.ok(!bytes.includes("Calle Falsa") && PNG.sync.read(bytes).width === 40);
  // A contact needs no more than a name.
  assert.deepEqual((await f.contact(WRITER, bakery, id, 0, { name: "Rosa", role: "", phone: null, email: " " })).body.contact, { id, version: 1, name: "Rosa", role: null, phone: null, email: null,
    changed: { by: { id: WRITER, display_name: "Marta Gil" }, at: new Date(f.clock.now).toISOString() } });
});

test("a logo is drawn only for whoever may write it, and one at a time for each person, so that the others do not wait", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), { drawInTurn } = await import("../src/pixel-png.mjs");
  await f.give(READER, bakery, "clientes.leer");
  // A picture that is none would be 400 if it were looked at first.
  for (const [who, status] of [[OTHER, 404], [READER, 403]]) assert.equal((await f.write(who, bakery, 0, { logo: { png: "no" } })).status, status);
  const order = [], one = (person, name) => drawInTurn(person, () => { order.push(name); if (name === "bad") throw new Error("bad"); return name; });
  const all = await Promise.allSettled([one(WRITER, "a"), one(WRITER, "bad"), one(WRITER, "c"), one(OTHER, "other")]);
  assert.deepEqual(all.map(({ value, reason }) => value ?? reason.message), ["a", "bad", "c", "other"]);
  assert.ok(order.indexOf("other") < order.indexOf("c"), "one person with many does not hold the next one: " + order);
});

test("the agent of a person reads who to talk to as its page has it, and the record never keeps the words", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), baker = randomUUID();
  await f.give(WRITER, bakery, ...WRITES); await f.give(READER, bakery, "clientes.leer", "context.leer");
  await f.write(WRITER, bakery, 0, { line: "Panadería con tres tiendas", colour: "#b23c14", logo: sent(RED) }); await f.contact(WRITER, bakery, baker, 0);
  const told = await f.agent(READER, bakery), page = (await f.card(READER, bakery)).body;
  assert.deepEqual(told.body, { schema_version: "oiksys.context.v1", client: page.client, card: { line: page.card.line, contacts: page.contacts.map(({ changed, ...contact }) => contact) }, texts: [],
    seen_by: { names: [NAMES[WRITER]], administer: [], more: 0 } });
  assert.deepEqual((await f.records()).map(({ client_id, versions }) => [client_id, JSON.parse(versions)]), [[bakery, [[baker, 1]]]]);
  // Without what is known of the client, the person has the page and the agent has nothing: it never reads more than its person.
  await f.give(READER, bakery, "clientes.leer");
  assert.deepEqual([(await f.card(READER, bakery)).status, (await f.agent(READER, bakery)).status], [200, 403]);
  await f.give(READER, bakery);
  assert.deepEqual([(await f.agent(READER, bakery)).status, (await f.records()).length], [404, 1]);
});

test("any colour can be read: what goes over it, and itself over every ground of the portal, in light and in dark", async () => {
  const luminous = colour => contrast(colour, "#000000"), grounds = { light: [], dark: [] };
  const tokens = (await Promise.all(["public/_frame/v1/tokens.css", "deploy/example/theme.css"].map(file => readFile(new URL("../" + file, import.meta.url), "utf8")))).join("\n");
  for (const [, theme, mode, body] of tokens.matchAll(/:root\[data-ok-theme="([a-z]+)"\](\[data-ok-mode="dark"\])? \{([^}]+)\}/g))
    for (const [, colour] of body.matchAll(/--ok-(?:bg|surface|surface-2|raised):\s*(#[0-9a-f]{6});/gi)) grounds[mode ? "dark" : "light"].push([theme, colour]);
  assert.ok(grounds.light.length >= 4 && grounds.dark.length >= 4);
  for (const [theme, colour] of grounds.light) assert.ok(luminous(colour) >= luminous(GROUNDS.light), `${theme}: ${colour} is a darker ground than GROUNDS.light`);
  for (const [theme, colour] of grounds.dark) assert.ok(luminous(colour) <= luminous(GROUNDS.dark), `${theme}: ${colour} is a lighter ground than GROUNDS.dark`);
  const steps = [0, 51, 102, 119, 128, 153, 204, 255].map(n => n.toString(16).padStart(2, "0"));
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const { value, ink, on_light, on_dark } = colours("#" + r + g + b);
    for (const [over, under] of [[ink, value], [on_light, GROUNDS.light], [on_dark, GROUNDS.dark]]) assert.ok(contrast(over, under) >= 4.5, `${over} over ${under}, from ${value}`);
  }
  // A yellow: white letters are not read over it, nor itself over a light ground.
  const yellow = colours("#f2b705");
  assert.deepEqual([yellow.ink, yellow.on_light === yellow.value, yellow.on_dark === yellow.value], ["#000000", false, true]);
  assert.deepEqual(colours("#0b3bd0"), { ...colours("#0b3bd0"), ink: "#ffffff", on_light: "#0b3bd0" }, "a colour that is read already stays as it is");
});

test("a logo says over which ground it is seen, from its own pixels", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga");
  await f.give(WRITER, bakery, ...WRITES);
  let version = 0;
  for (const [colour, edge, on] of [[[255, 255, 255], 8, "dark"], [[10, 10, 12], 8, "light"], [[255, 255, 255], 0, "any"], [[200, 60, 40], 8, "any"]])
    assert.equal((await f.write(WRITER, bakery, version++, { logo: sent(picture(colour, { edge })) })).body.card.logo.on, on, colour.join());
});

test("The directory is exactly the contacts on the pages I can open, including after a revocation and an archive", async t => {
  const f = await company(t), bakery = await f.client("Calamiga"), cafe = await f.client("Café Taza"), both = [bakery, cafe];
  const directory = id => f.as(id, "GET", "/api/bff/v1/my-contacts"), archive = id => f.as(id, "GET", "/api/bff/v1/archived-clients");
  await f.give(WRITER, both, ...WRITES);
  await f.give(READER, bakery, "clientes.leer");
  for (const id of both) assert.equal((await f.contact(WRITER, id, randomUUID(), 0, { ...BAKER, name: id === bakery ? BAKER.name : "Luis Taza" })).status, 200);
  const own = await directory(READER);
  assert.deepEqual([own.status, own.stored, own.body], [200, "private, no-store", { schema_version: "oiksys.my-contacts.v1", may_write: [], contacts: [{ client_id: bakery, ...BAKER }] }]);
  const writable = (await directory(WRITER)).body;
  assert.equal(writable.contacts.length, 2);
  assert.deepEqual(writable.may_write.sort(), both.sort());
  assert.deepEqual([(await directory(GUEST)).status, (await archive(WRITER)).status, (await archive(GUEST)).status], [403, 403, 403]);
  await f.give(READER, bakery);
  assert.deepEqual((await directory(READER)).body.contacts, []);
  const change = async (version, patch) => assert.equal((await f.as(OWNER, "PATCH", "/api/admin/client-registry/" + bakery, { version, ...patch })).status, 200);
  const at = new Date(f.clock.now).toISOString();
  await change(1, { state: "archived" });
  f.clock.now += 1000;
  await change(2, { name: "Calamiga Dos" });
  const past = await archive(OWNER);
  assert.deepEqual([past.stored, past.body], ["private, no-store", { schema_version: "oiksys.archived-clients.v1", clients: [
    { id: bakery, name: "Calamiga Dos", version: 3, state: "archived", archived: { by: { id: OWNER, display_name: NAMES[OWNER] }, at } },
  ] }]);
  assert.deepEqual((await directory(WRITER)).body.contacts.map(one => one.client_id), [cafe]);
  await change(3, { state: "active" });
  assert.deepEqual((await archive(OWNER)).body.clients, []);
  assert.equal((await directory(WRITER)).body.contacts.length, 2);
});

test("The optional line on a new client is one write with the registry and needs the same access as any card edit", async t => {
  const f = await company(t), path = "/api/admin/client-registry";
  const add = line => f.as(OWNER, "POST", path, { name: "Taza", line });
  const invalid = await add("Dos\nlíneas");
  assert.deepEqual(refused(invalid), [400, "client_line"]);
  const change = async clients => {
    const { version } = (await f.as(OWNER, "GET", "/api/admin/permisos")).body;
    const changes = WRITES.map(item => {
      const [app, action] = item.split(".");
      return { kind: "persona", user_id: OWNER, app, action, clients };
    });
    assert.equal((await f.as(OWNER, "PUT", "/api/admin/permisos", { version, changes })).status, 200);
  };
  await change("*");
  const made = await add(" Café y té ");
  assert.equal(made.status, 201);
  assert.equal((await f.card(OWNER, made.body.id)).body.card.line, "Café y té");
  await change([]);
  assert.deepEqual(refused(await add("Otra tienda")), [403, "client_line"]);
  assert.deepEqual((await f.as(OWNER, "GET", path)).body.clients.map(item => item.id), [made.body.id]);
  assert.equal((await f.as(OWNER, "POST", path, { name: "Taza chica" })).status, 201);
});

test("client sharing gives one client only, once, and can restore the role without touching the rest", async t => {
  const f = await company(t), name = "Taller Candela", id = await f.client(name), keep = await f.client("Taller antiguo");
  const path = "/api/bff/v1/clients/" + id + "/sharing", see = () => f.as(OWNER, "GET", path), put = (body, actor = OWNER) => f.as(actor, "PUT", path, body);
  await f.give(OWNER, id, ...WRITES);
  await f.give(READER, keep, "clientes.leer");
  await f.give(WRITER, id, ...WRITES);
  const { body, status } = await see();
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.schema_version, "oiksys.client-sharing.v1");
  assert.deepEqual(body.client, { id, name });
  assert.equal(body.created_by_me_at, new Date(f.clock.now).toISOString());
  assert.deepEqual(body.people.map(one => one.id).sort(), [WRITER, READER, OTHER]);
  const person = user => body.people.find(one => one.id === user);
  assert.deepEqual(person(READER), { id: READER, display_name: NAMES[READER], role: null, inherited: false, sees: false, all: false, editable: true, opens: [], in_plane_project: false });
  assert.equal(person(OTHER).inherited, true);
  const give = { version: body.version, user_id: READER, display_name: NAMES[READER], client_name: name, role: null, give: true, inherit: false };
  for (const actor of [GUEST, READER, WRITER]) {
    assert.equal((await f.as(actor, "GET", path)).status, 403);
    assert.equal((await put(give, actor)).status, 403);
  }
  for (const user of [OWNER, GUEST]) assert.equal((await put({ ...give, user_id: user, display_name: NAMES[user] })).status, 403);
  assert.equal((await put({ ...give, user_id: [READER] })).status, 400);
  assert.equal((await put({ ...give, clients: "*" })).status, 400);
  for (const change of [{ display_name: "Ana" }, { client_name: "Taller" }, { role: "admin" }, { inherit: true }]) assert.equal((await put({ ...give, ...change })).status, 409);
  const both = await Promise.all([put(give), put(give)]);
  assert.deepEqual(both.map(one => one.status).sort(), [200, 409]);
  assert.deepEqual((await f.mine(READER)).map(one => one.id).sort(), [id, keep].sort());
  assert.equal((await f.page(READER, id)).status, 403, "reading the card does not give access to its texts");
  const undo = await put({ ...give, version: both.find(one => one.status === 200).body.version, give: false });
  assert.equal(undo.status, 200);
  assert.deepEqual((await f.mine(READER)).map(one => one.id), [keep]);
  const once = { ...give, version: undo.body.version, user_id: OTHER, display_name: NAMES[OTHER] };
  const yes = await put(once);
  assert.equal(yes.status, 200);
  assert.equal((await put({ ...once, version: yes.body.version, give: false, inherit: true })).status, 200);
  assert.deepEqual((await see()).body.people.find(one => one.id === OTHER), person(OTHER));
  assert.equal((await put(once)).status, 409);
  const changes = [{ kind: "persona", user_id: READER, app: "clientes", action: "leer", clients: "*" }];
  assert.equal((await f.as(OWNER, "PUT", "/api/admin/permisos", { version: (await see()).body.version, changes })).status, 200);
  const latest = (await see()).body, all = latest.people.find(one => one.id === READER);
  assert.ok(all.all && all.sees && !all.editable);
  assert.equal((await put({ ...give, version: latest.version, give: false })).status, 403);
  assert.equal((await f.card(READER, id)).status, 200);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [OTHER]);
  assert.equal((await see()).body.people.some(one => one.id === OTHER), false);
  assert.equal((await put({ ...once, version: latest.version })).status, 403);
  await f.give(OWNER, id);
  assert.equal((await see()).status, 404);
  assert.equal((await put(once)).status, 404);
});

test("client sharing previews the recipient's application actions before the directory opens them", async t => {
  const f = await company(t), name = "Taller Candela", id = await f.client(name), keep = await f.client("Taller antiguo");
  await f.give(OWNER, id, ...WRITES);
  await f.give(READER, keep, "clientes.leer");
  const path = "/api/bff/v1/clients/" + id + "/sharing", read = async () => (await f.as(OWNER, "GET", path)).body;
  const person = body => body.people.find(one => one.id === READER);
  const grant = (app, action, clients) => ({ kind: "persona", user_id: READER, app, action, clients });
  const put = async changes => assert.equal((await f.as(OWNER, "PUT", "/api/admin/permisos", { version: (await read()).version, changes })).status, 200);
  assert.deepEqual(person(await read()).opens, []);
  await put(["anuncios", "crm", "context"].map(app => grant(app, "leer", "*")).concat(grant("crm", "editar", [keep]), grant("context", "editar", [id])));
  const before = await read(), opens = person(before).opens;
  assert.equal(person(before).sees, false);
  assert.deepEqual(Object.fromEntries(opens.map(app => [app.id, app.actions.map(action => action.id)])), { anuncios: ["leer"], crm: ["leer"], context: ["leer", "editar"] });
  assert.equal(opens.find(app => app.id === "context").label, "Lo que sabemos");
  assert.equal(JSON.stringify(opens).includes(keep), false);
  assert.equal((await f.page(READER, id)).status, 404);
  const give = { version: before.version, user_id: READER, display_name: NAMES[READER], role: null, client_name: name, give: true, inherit: false };
  assert.equal((await f.as(OWNER, "PUT", path, give)).status, 200);
  assert.equal((await f.page(READER, id)).status, 200);
  const after = person(await read());
  assert.equal(after.sees, true);
  assert.deepEqual(after.opens, opens);
  for (const app of opens) for (const action of app.actions) assert.equal((await f.server.permisosStore.check(READER, app.id, action.id, id)).permitido, true);
});
