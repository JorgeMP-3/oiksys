// Where a password goes, with several providers of mail in one company (docs/contracts/oiksys-mail-v1.md, section 3): the real way out against two invented
// providers with encryption, one with a server to read and another to send, and one with the same for both. Each server writes down who came with which key.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { openKeep } from "../deploy/server/mail-out/keep.mjs";
import { mailOut, READS } from "../deploy/server/mail-out/mail-out.mjs";
import { LIST, providersOf } from "../deploy/server/mail-out/providers.mjs";
import { inventedMail } from "../test-support/invented-mailbox.mjs";
import { listening, uuid } from "../test-support/invented-plane.mjs";
import { providersFor } from "../test-support/invented-providers.mjs";
import { submission } from "../test-support/invented-submission.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const [owner, luis, ada] = [1, 2, 3].map((n) => uuid(1, n)), ORIGIN = "https://portal.example.test", CREDENTIAL = "5".repeat(80), API = "/api/buzon/_key/";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
const MILL = "Correo del Molino";

function passFor(person, at, more) {
  const seconds = Math.floor(at / 1000), claims = { sub: person, iss: ORIGIN, iat: seconds, nbf: seconds, exp: seconds + 15, member_type: "team", authorization_version: "v1", jti: randomUUID(), email: null, email_verified: false, ...more };
  const text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt" }, claims].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), privateKey).toString("base64url");
}
/** Marta and Luis, with Ada, who administers. `house`, the server of before; `mill`, another provider, accepted by its name, that sends with another server. The same person has another key in each. */
async function installed(t) {
  const house = await inventedMail(), mill = await inventedMail({ keys: { marta: "molino-marta-5678", luis: "molino-luis-5678", info: "molino-info-5678" } }), out = await submission(house), post = await submission(mill);
  t.after(() => Promise.all([house.stop(), mill.stop(), out.stop(), post.stop()]));
  const world = { house, mill, out, post, clock: Date.now(), db: new DatabaseSync(":memory:"), folder: await tempDir(t, "mail-"), sent: { house: [], mill: [] } };
  for (const [name, one] of Object.entries({ house, mill })) one.rule({ on: "command", command: ["LOGIN", "AUTHENTICATE"], when: ({ raw, line } = {}) => { world.sent[name].push(String(raw ?? line ?? "")); return false; }, delay: 0 });
  world.team = new Map([owner, luis, ada].map((id, n) => [id, { member_type: "team", permisos: { mail: { leer: "*", responder: "*" } }, agents_generation: uuid(8, n + 1) }]));
  const portal = await listening(t, createServer(async (req, res) => {
    const say = (body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (req.url !== "/identity/v1/me") return say({ user_id: req.url.split("/").at(-1), ...world.team.get(req.url.split("/").at(-1)) });
    const { sub, authorization_version } = JSON.parse(Buffer.from(req.headers["x-oiksys-identity"].split(".")[1], "base64url")), one = world.team.get(sub);
    return say({ user: { id: sub, member_type: "team" }, authorization_version, agents_generation: one.agents_generation, capabilities: { manage_people: sub === ada }, input: { who: "Luis" } });
  }));
  const more = [{ name: MILL, read: mill.address, send: `smtps://localhost:${post.port}` }];
  /** `these`: the providers of that start. By default, both. */
  world.start = async (these = providersFor(house, { send: out.send, more })) => {
    world.providers = these;
    world.keep = openKeep({ folder: world.folder, db: world.db, credential: CREDENTIAL, providers: these, now: () => world.clock });
    world.way = mailOut({ application: "mail", path: "buzon", issuer: ORIGIN, jwk, credential: CREDENTIAL, program: "Correo", steps: ["Crea una clave."], providers: these, keep: world.keep, base: portal + "/", times: { connect: 3000 } });
    world.own = await listening(t, createServer(world.way));
  };
  await world.start();
  world.at = world.providers[1].id;
  world.ask = async (path, person, method = "GET", body = undefined) => {
    const key = path.startsWith(API), pass = passFor(person, world.clock, key ? { aud: "clave:mail" } : { aud: "mail", canal: "agent", operation: READS, connection_id: uuid(7, 1) });
    const response = await fetch(world.own + path, { method, headers: { "x-oiksys-identity": pass }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  };
  world.allow = (id = world.at, method = "PUT", who = ada) => world.ask(API + "providers/" + id, who, method);
  world.connect = (person, provider, address, key) => world.ask(API + "me", person, "PUT", { provider, address, key });
  world.read = async (person) => { const { body } = await world.ask("/letters", person); return [body.status, [...new Set(body.letters.map(({ mailbox }) => mailbox))]]; };
  return world;
}
const code = ({ status, body }) => [status, body.error?.code], HOUSE = "marta@tejado.test";
const keyOf = (one, who) => one.keys[one.mail[who]];

test("whoever administers allows a provider by its name, and each person chooses theirs", async (t) => {
  const world = await installed(t), { house, mill } = world;
  const me = async (person) => (await world.ask(API + "me", person)).body;
  assert.deepEqual((await me(owner)).providers, [{ id: "own", name: "localhost", servers: ["localhost"], limit: "oiksys" }], "the one that the company had, and nothing new until somebody says so");
  assert.deepEqual(code(await world.connect(luis, world.at, mill.mail.luis, keyOf(mill, "luis"))), [409, "choose_provider"]);
  for (const id of ["own", "", "gmail", "imaps://evil.example.test", undefined]) assert.equal((await world.ask(API + "providers/" + (id ?? ""), owner, "PUT")).status, 403, "nobody else decides it");
  for (const id of ["gmail", "imaps:", "", world.at + "/x"]) assert.equal((await world.allow(id)).status, 404, id);
  assert.deepEqual((await world.allow()).body.providers.map(({ name, allowed, connected }) => [name, allowed, connected]), [["localhost", true, 0], [MILL, true, 0]]);
  assert.deepEqual((await me(luis)).providers.map(({ name }) => name), ["localhost", MILL]);
  // Without saying which one, or with one that is not of here, nothing goes anywhere.
  for (const provider of [undefined, "", "gmail", mill.address, { id: "own" }, ["own"], "__proto__"]) assert.deepEqual(code(await world.connect(luis, provider, mill.mail.luis, "x")), [409, "choose_provider"], String(provider));
  assert.deepEqual([house.look(), world.keep.connections()], [house.look(), []]);
  assert.equal((await world.connect(owner, "own", HOUSE, keyOf(house, "marta"))).status, 200);
  const connected = await world.connect(luis, world.at, mill.mail.luis, keyOf(mill, "luis"));
  assert.deepEqual([connected.status, connected.body.provider, connected.body.state], [200, { id: world.at, name: MILL }, "connected"]);
  assert.deepEqual([await world.read(owner), await world.read(luis)], [["complete", [HOUSE]], ["complete", ["luis@tejado.test"]]]);
  // Each one sends by the server of its own, which is another one than where it reads.
  for (const who of [owner, luis]) assert.equal((await world.ask(API + "send", who, "PUT")).body.send, "connected");
  assert.deepEqual([world.out.logins, world.post.logins], [1, 1]);
  assert.deepEqual((await world.ask(API + "providers", ada)).body.providers.map(({ connected: n }) => n), [1, 1]);
  assert.equal((await world.ask(API + "providers", owner)).status, 403);
});

test("a key opens for the servers it was given for and for no others, and changing of provider ends it", async (t) => {
  const world = await installed(t), { house, mill } = world;
  await world.allow();
  await world.connect(owner, "own", HOUSE, keyOf(house, "marta"));
  await world.ask(API + "send", owner, "PUT");
  const before = world.keep.own(owner), [read, sends] = [before, world.keep.sending(owner)];
  assert.equal(world.keep.keyOf(read), keyOf(house, "marta"));
  for (const one of [read, sends]) assert.equal(world.keep.keyOf({ ...one, provider: world.at }), null, "read as of the other one, the file does not open");
  // The same address with the other one and, by chance, the same key: it is another connection, tried there, and the one of before is over.
  mill.server.users[HOUSE].password = keyOf(house, "marta");
  const moved = await world.connect(owner, world.at, HOUSE, keyOf(house, "marta")), now = world.keep.own(owner);
  assert.deepEqual([moved.status, moved.body.still_works, moved.body.provider.name, moved.body.send], [200, true, MILL, "not_connected"], "and the sending has to be asked for again");
  assert.notEqual(now.id, before.id);
  assert.deepEqual([readdirSync(world.folder), world.keep.connections().map(({ provider }) => provider)], [[now.id], [world.at]]);
  // One that does not work there leaves the one there was, untouched.
  assert.deepEqual(code(await world.connect(owner, "own", HOUSE, "wrong")), [422, "key_refused"]);
  assert.deepEqual([world.keep.own(owner).id, await world.read(owner)], [now.id, ["complete", [HOUSE]]]);
  // A mailbox of the company goes to another provider with whoever reads it.
  const shared = (provider, from) => world.ask(API + "shared", ada, "PUT", { provider, address: from.mail.info, key: keyOf(from, "info") }), { body: { mailboxes: [box] } } = await shared("own", house);
  await world.ask(`${API}shared/${box.id}/readers/${luis}`, ada, "PUT");
  assert.deepEqual((await shared(world.at, mill)).body.mailboxes.map(({ id, provider, readers }) => [id, provider, readers]), [[box.id, world.at, [luis]]]);
  assert.deepEqual(await world.read(luis), ["complete", ["info@tejado.test"]]);
});

test("taking a provider off ends what was connected with it, also in the middle, and nothing of the others", async (t) => {
  const world = await installed(t), { house, mill } = world;
  await world.allow();
  await world.connect(owner, "own", HOUSE, keyOf(house, "marta"));
  await world.connect(luis, world.at, mill.mail.luis, keyOf(mill, "luis"));
  await world.ask(API + "send", luis, "PUT");
  // While Luis's letters are being read.
  let off;
  mill.rule({ on: "command", command: "UID FETCH", times: 1, when: () => { off ??= world.allow(world.at, "DELETE"); return false; }, delay: 0 });
  mill.rule({ on: "response", command: "UID FETCH", untagged: false, times: 1, delay: 300 });
  assert.deepEqual(await world.read(luis), ["reconnect", []]);
  assert.deepEqual((await off).body.providers.map(({ allowed, connected }) => [allowed, connected]), [[true, 1], [false, 0]]);
  assert.deepEqual([world.keep.connections().map(({ person }) => person), readdirSync(world.folder)], [[owner], [world.keep.own(owner).id]], "no key of it is left here");
  assert.deepEqual(world.keep.left().map(({ email, reason }) => [email, reason]), [["luis@tejado.test", "provider_off"]], "and it is told that it may still work there");
  assert.deepEqual([await world.read(owner), await world.read(luis)], [["complete", [HOUSE]], ["not_connected", []]]);
  // While somebody is connecting with it.
  await world.allow();
  let once = null;
  mill.rule({ on: "command", command: ["LOGIN", "AUTHENTICATE"], when: () => { once ??= world.allow(world.at, "DELETE"); return false; }, delay: 0 });
  mill.rule({ on: "response", command: ["LOGIN", "AUTHENTICATE"], times: 1, delay: 300 });
  assert.deepEqual(code(await world.connect(luis, world.at, mill.mail.luis, keyOf(mill, "luis"))), [409, "choose_provider"]);
  await once;
  assert.equal(readdirSync(world.folder).length, 1);
  // The program was cut between the decision and the keys: it does not open any more, and the round ends it.
  await world.allow();
  await world.connect(luis, world.at, mill.mail.luis, keyOf(mill, "luis"));
  world.keep.decide(world.at, false, ada);
  await world.start(world.providers);
  assert.deepEqual([await world.read(luis), (await world.ask(API + "me", luis)).body.state], [["reconnect", []], "reconnect"]);
  await world.way.round();
  assert.deepEqual([world.keep.connections().length, readdirSync(world.folder).length], [1, 1]);
});

test("what was connected before there were several goes on, and the version before does not open what is of another", async (t) => {
  const world = await installed(t), { house, mill } = world;
  // As it was kept until now: nothing says of which provider it is, and its file is tied to the only server.
  await world.connect(owner, "own", HOUSE, keyOf(house, "marta"));
  await world.ask(API + "send", owner, "PUT");
  const files = () => Object.fromEntries(readdirSync(world.folder).map((name) => [name, readFileSync(join(world.folder, name), "hex")])), before = files();
  world.db.exec("DROP TABLE connected_with; DROP TABLE allowed");
  await world.start();
  assert.deepEqual([(await world.ask(API + "me", owner)).body.state, (await world.ask(API + "me", owner)).body.send, await world.read(owner), files()], ["connected", "connected", ["complete", [HOUSE]], before]);
  await world.allow();
  await world.connect(luis, world.at, mill.mail.luis, keyOf(mill, "luis"));
  // The version before ties everything to its only server, and writes its rows without a provider.
  const tied = { ...world.providers[0] }, old = openKeep({ folder: world.folder, db: world.db, credential: CREDENTIAL, providers: [tied], now: () => world.clock });
  assert.equal(old.keyOf({ ...old.own(luis), provider: "own" }), null);
  assert.equal(old.keyOf(old.own(owner)), keyOf(house, "marta"));
  // One that is not in this version is not used, and nobody has said that it ends: with it again, it goes on.
  await world.start([tied]);
  await world.way.round();
  assert.deepEqual([await world.read(luis), (await world.ask(API + "me", luis)).body.provider], [["reconnect", []], { id: world.at, name: null }]);
  await world.start();
  assert.deepEqual(await world.read(luis), ["complete", ["luis@tejado.test"]]);
});

test("the authority of the private servers never says who a provider of the list is, and nobody guesses who signs", async (t) => {
  const world = await installed(t), { house } = world, look = { id: "listed", name: "Uno público", read: house.address, send: `smtps://localhost:${world.out.port}`, signs: null, spaces: false };
  await world.start(providersFor(house, { send: world.out.send, list: [look] }));
  await world.allow("listed");
  let came = 0;
  house.rule({ on: "command", command: ["LOGIN", "AUTHENTICATE"], when: () => { came++; return false; }, delay: 0 });
  assert.deepEqual(code(await world.connect(owner, "listed", HOUSE, keyOf(house, "marta"))), [503, "outside_unavailable"]);
  assert.equal(came, 0, "the key did not leave");
  // The same servers, with an authority that is trusted: what they write of the sender counts for nothing while nobody has seen how they sign.
  const trusted = providersOf({ more: [], outside: null, list: [], pages: [], sends: true }).length, [seen] = providersOf({ more: [{ name: MILL, read: house.address, send: look.send }], list: [], sends: true, tls: { ca: house.ca } });
  assert.equal(trusted, 0);
  const checks = (one) => one.open({ account: HOUSE, key: keyOf(house, "marta"), time: 5000 }, async ({ search, read }) => (await read((await search({ who: "Luis", days: 90, most: 10 })).refs[1])).sender_check);
  assert.deepEqual([await checks(world.providers[0]), await checks(seen)], ["passed", "unknown"]);
  // As its page shows it, in groups, and with spaces that are not the usual one.
  const [listed] = providersOf({ list: [look], sends: true });
  assert.deepEqual([listed.tidy("abcd\u00a0efgh ijkl mnop"), seen.tidy("a b")], ["abcdefghijklmnop", "a b"]);
});

test("the list of the release: names and not numbers, encrypted from the first byte, and nobody has seen how any of them signs", () => {
  assert.deepEqual(LIST.map(({ id, name, read, send, signs }) => [id, name, read, send, signs]), [
    ["ionos", "IONOS", "imaps://imap.ionos.es", "smtps://smtp.ionos.es", null], ["gmail", "Gmail", "imaps://imap.gmail.com", "smtps://smtp.gmail.com", null]]);
  const made = providersOf({ outside: "imaps://mail.example.test", more: [{ name: MILL, read: "imaps://imap.example.test:1993" }], sends: false });
  assert.deepEqual(made.map(({ id, accepted, servers, tie, send }) => [id, accepted, servers, tie, send]), [
    ["own", true, ["mail.example.test"], "imaps://mail.example.test", null], ["at-imap.example.test-1993", false, ["imap.example.test"], "imaps://imap.example.test:1993 smtps://imap.example.test", null],
    ["ionos", false, ["imap.ionos.es", "smtp.ionos.es"], "imaps://imap.ionos.es smtps://smtp.ionos.es", null], ["gmail", false, ["imap.gmail.com", "smtp.gmail.com"], "imaps://imap.gmail.com smtps://smtp.gmail.com", null],
    ["google", false, ["accounts.google.com", "oauth2.googleapis.com", "gmailmcp.googleapis.com"], "https://oauth2.googleapis.com https://gmailmcp.googleapis.com", null]]);
});
