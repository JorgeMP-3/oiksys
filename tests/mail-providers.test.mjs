// Where a password goes, with several providers of mail in one company (docs/contracts/oiksys-mail-v1.md, section 3): the real way out against two invented
// providers with encryption, one with a server to read and another to send, and one with the same for both. Each server writes down who came with which key.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createServer as createTls } from "node:tls";
import es from "../deploy/server/mail-out/es.mjs";
import { openKeep } from "../deploy/server/mail-out/keep.mjs";
import { mailOut, READS } from "../deploy/server/mail-out/mail-out.mjs";
import { LIST, providersOf, stampOf } from "../deploy/server/mail-out/providers.mjs";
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
    if (req.url !== "/identity/v1/me") return say({ user_id: req.url.split("/").at(-1), ...world.team.get(req.url.split("/").at(-1)), manage_people: req.url.endsWith(ada) });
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
  /** `stamp`: the one of what the page showed. By default, the one of now. */
  world.stamp = (id) => { const one = world.providers.find((each) => each.id === id); return one && stampOf(one); };
  world.connect = (person, provider, address, key, stamp = world.stamp(provider)) => world.ask(API + "me", person, "PUT", { provider, stamp, address, key });
  world.read = async (person) => { const { body } = await world.ask("/letters", person); return [body.status, [...new Set(body.letters.map(({ mailbox }) => mailbox))]]; };
  return world;
}
const code = ({ status, body }) => [status, body.error?.code], HOUSE = "marta@tejado.test";
const keyOf = (one, who) => one.keys[one.mail[who]];

test("whoever administers allows a provider by its name, and each person chooses theirs", async (t) => {
  const world = await installed(t), { house, mill } = world;
  const me = async (person) => (await world.ask(API + "me", person)).body;
  assert.deepEqual((await me(owner)).providers, [{ id: "own", name: "localhost", servers: ["localhost"], limit: "oiksys", stamp: world.stamp("own") }], "the one that the company had, and nothing new until somebody says so");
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
  const shared = (provider, from) => world.ask(API + "shared", ada, "PUT", { provider, stamp: world.stamp(provider), address: from.mail.info, key: keyOf(from, "info") }), { body: { mailboxes: [box] } } = await shared("own", house);
  await world.ask(`${API}shared/${box.id}/readers/${luis}`, ada, "PUT");
  assert.deepEqual((await shared(world.at, mill)).body.mailboxes.map(({ id, provider, readers }) => [id, provider, readers]), [[box.id, world.at, [luis]]]);
  assert.deepEqual(await world.read(luis), ["complete", ["info@tejado.test"]]);
});

test("no two addresses are the same provider, and what was connected with the id of before goes on", async (t) => {
  const world = await installed(t), { house, mill, out, post } = world, ids = (...reads) => providersOf({ more: reads.map((read, n) => ({ name: "N" + n, read })), list: [], pages: [], sends: true }).map(({ id }) => id);
  const all = ids("imaps://a.test:1993", "imaps://a.test-1993", "imaps://a.test", "imaps://a.test:993", "imaps://a.test-1993:1993", "imaps://a.test-1993-1993");
  assert.throws(() => ids("imaps://a.test", "imaps://a.test"), /one id/, "and with two that are the same it does not start");
  assert.deepEqual([new Set(all).size, all.every((id) => !["own", ...LIST.map((one) => one.id)].includes(id))], [6, true], all.join());
  // With the hyphen of before: Luis is connected, and may send.
  const [own, now] = world.providers, before = { ...now, id: now.was, was: null };
  assert.notEqual(now.id, now.was);
  await world.start([own, before]);
  await world.allow(before.id);
  await world.connect(luis, before.id, mill.mail.luis, keyOf(mill, "luis"));
  await world.ask(API + "send", luis, "PUT");
  const files = readdirSync(world.folder), { since } = world.keep.own(luis);
  await world.start();
  const { body } = await world.ask(API + "me", luis);
  assert.deepEqual([body.state, body.send, body.provider, world.keep.own(luis).since, readdirSync(world.folder)], ["connected", "connected", { id: now.id, name: MILL }, since, files]);
  assert.deepEqual(await world.read(luis), ["complete", ["luis@tejado.test"]]);
  // If another one has that id by right, nobody knows of which it was, and its key does not go to it.
  world.db.prepare("UPDATE connected_with SET provider = ?").run(now.was);
  const other = providersFor(house, { send: out.send, more: [{ name: "Otro", read: house.address, send: `smtps://localhost:${out.port}` }] })[1], came = [house, mill].map((_, n) => world.sent[n ? "mill" : "house"].length), logins = [out.logins, post.logins];
  await world.start([own, now, { ...other, id: now.was }]);
  await world.allow(now.was);
  assert.deepEqual([await world.read(luis), (await world.ask(API + "me", luis)).body.state], [["reconnect", []], "reconnect"]);
  assert.deepEqual([[world.sent.house.length, world.sent.mill.length], [out.logins, post.logins]], [came, logins]);
});

test("a page left open sends no key to servers that it did not show", async (t) => {
  const world = await installed(t), { house, mill, out } = world, key = keyOf(mill, "luis"), read = world.stamp(world.at), [own, now] = world.providers;
  await world.allow();
  // The same id, and other servers, another port or another name since the page was painted. Also without the stamp, as the page of before.
  const [elsewhere] = providersFor(house, { send: out.send, more: [{ name: MILL, read: house.address, send: `smtps://localhost:${out.port}` }] }).slice(1);
  for (const [what, one, stamp] of [["servers", { ...elsewhere, id: world.at }, read], ["port", { ...now, tie: now.tie + "1" }, read], ["name", { ...now, name: "Otro" }, read], ["none", now, null], ["a list", now, [read]]]) {
    await world.start([own, one]);
    const came = [world.sent.house.length, world.sent.mill.length];
    assert.deepEqual(code(await world.connect(luis, world.at, mill.mail.luis, key, stamp)), [409, "choose_provider"], what);
    assert.deepEqual([[world.sent.house.length, world.sent.mill.length], world.keep.connections(), readdirSync(world.folder)], [came, [], []], what);
  }
  await world.start();
  assert.equal((await world.connect(luis, world.at, mill.mail.luis, key, read)).status, 200, "and with the ones that it showed, it goes on");
});

/** A server that says that it is there and takes its time before it asks for the key. `asks`: when it does. `lines`: what came. */
async function slow(t, ca) {
  const key = readFileSync(join(createRequire(import.meta.url).resolve("imapkit/package.json"), "../cert/server.key")), state = { lines: [], waits: null };
  const sockets = new Set(), server = createTls({ cert: ca, key }, (socket) => {
    sockets.add(socket.on("error", () => {}));
    socket.write("* OK [CAPABILITY IMAP4rev1 AUTH=PLAIN] ready\r\n");
    socket.on("data", (data) => { for (const line of String(data).split("\r\n").filter(Boolean)) {
      state.lines.push(line);
      if (/AUTHENTICATE/i.test(line)) state.waits?.(() => socket.write("+ \r\n")); else if (/CAPABILITY/i.test(line)) socket.write(`* CAPABILITY IMAP4rev1 AUTH=PLAIN\r\n${line.split(" ")[0]} OK\r\n`);
    } });
  });
  await new Promise((go) => { server.listen(0, "127.0.0.1", go); });
  t.after(() => { for (const socket of sockets) socket.destroy(); server.close(); });
  state.address = `imaps://localhost:${server.address().port}`;
  state.asked = () => new Promise((go) => { state.waits = go; });
  return state;
}
test("from the moment that it is taken off no key leaves for it, wherever it was waiting", async (t) => {
  const world = await installed(t), { house, mill, post } = world, pause = (time) => new Promise((go) => { setTimeout(go, time); }), off = () => world.allow(world.at, "DELETE");
  const slowly = (server, times) => server.rule({ on: "response", command: ["LOGIN", "AUTHENTICATE"], times, delay: 700 }), mine = (key = keyOf(mill, "luis")) => world.connect(luis, world.at, mill.mail.luis, key);
  // Behind another one of the same address.
  await world.allow();
  slowly(mill, 1);
  const first = mine(), second = pause(200).then(() => mine("la-segunda"));
  await pause(400);
  assert.equal((await off()).status, 200);
  assert.deepEqual([code(await first), code(await second), world.sent.mill.length], [[409, "choose_provider"], [409, "choose_provider"], 1]);
  // Behind eight of other people, that fill the program: to connect, to read and to connect the sending.
  const full = async () => { slowly(house, 8); const eight = Array.from({ length: 8 }, (_, n) => world.connect(owner, "own", `nadie${n}@tejado.test`, "x" + n)); await pause(250); return Promise.all(eight); };
  await world.allow();
  let eight = full(), asked = pause(300).then(() => mine());
  await pause(450);
  await off();
  assert.deepEqual([code(await asked), world.sent.mill.length], [[409, "choose_provider"], 1]);
  await eight;
  for (const ask of [() => world.read(luis), async () => code(await world.ask(API + "send", luis, "PUT"))]) {
    await world.allow();
    assert.equal((await mine()).status, 200);
    const came = [world.sent.mill.length, post.logins];
    eight = full(); asked = pause(300).then(ask);
    await pause(450);
    await off();
    assert.ok(["reconnect", 409].includes((await asked)[0]));
    assert.deepEqual([world.sent.mill.length, post.logins], came);
    await eight;
  }
  // And with the server already open, which has not asked for the key yet.
  const late = await slow(t, house.ca), [own] = world.providers, [one] = providersFor(house, { more: [{ name: "Lento", read: late.address }] }).slice(1);
  await world.start([own, one]);
  for (const taken of [true, false]) {
    await world.allow(one.id);
    const asks = late.asked(), said = world.connect(luis, one.id, mill.mail.luis, "la-clave-de-luis"), go = await asks;
    late.lines.length = 0;
    if (taken) await world.allow(one.id, "DELETE");
    go();
    if (taken) assert.deepEqual([code(await said), late.lines], [[409, "choose_provider"], []]);
    else { await pause(200); assert.match(Buffer.from(late.lines[0], "base64").toString(), /la-clave-de-luis$/, "it would have left there"); await said; }
  }
});

test("taken off and on again, what was connected before ends", async (t) => {
  const world = await installed(t), { mill } = world, mine = () => world.connect(luis, world.at, mill.mail.luis, keyOf(mill, "luis"));
  await world.allow();
  await mine();
  mill.rule({ on: "response", command: ["LOGIN", "AUTHENTICATE"], times: 1, delay: 600 });
  const again = world.connect(luis, world.at, mill.mail.luis, "mala"), off = new Promise((go) => { setTimeout(go, 200); }).then(() => world.allow(world.at, "DELETE"));
  await new Promise((go) => { setTimeout(go, 350); });
  await world.allow();
  await Promise.all([again, off]);
  assert.deepEqual([world.keep.connections(), readdirSync(world.folder)], [[], []]);
  assert.equal((await mine()).status, 200);
});

test("an address goes back to its person, also if another provider let somebody else in with it", async (t) => {
  const world = await installed(t), { house, mill } = world, proved = (who, email) => { world.team.get(who).email = email; }, mine = (key = keyOf(house, "marta")) => world.connect(owner, "own", HOUSE, key);
  await world.allow();
  assert.equal((await world.connect(luis, world.at, HOUSE, keyOf(mill, "marta"))).status, 200, "this one lets him");
  assert.equal((await world.ask(API + "send", luis, "PUT")).body.send, "connected");
  // Only with the address that she proved to the portal, and with a key that opens it.
  for (const [email, key, said] of [[null, undefined, [409, "account_taken"]], ["otra@tejado.test", undefined, [409, "account_taken"]], [HOUSE, "mala", [422, "key_refused"]]]) {
    proved(owner, email);
    assert.deepEqual(code(await mine(key)), said);
  }
  assert.equal(world.keep.own(luis).address, HOUSE);
  assert.deepEqual((await world.ask(API + "me", owner)).body.taken, { address: HOUSE, by: "person" });
  const { status, body } = await mine();
  assert.deepEqual([status, body.state, body.taken, body.still_works], [200, "connected", null, false]);
  assert.deepEqual([await world.read(owner), await world.read(luis)], [["complete", [HOUSE]], ["reconnect", []]], "whoever lost it is not told that they never had one");
  assert.deepEqual([world.keep.connections().map(({ person }) => person), readdirSync(world.folder), world.keep.left().map(({ person, email, reason }) => [person, email, reason])], [[owner], [world.keep.own(owner).id], [[luis, HOUSE, "taken_back"]]], "nothing of his is left, and his key may still work there");
  assert.deepEqual(code(await world.connect(luis, world.at, HOUSE, keyOf(mill, "marta"))), [409, "account_taken"]);
  // One of the company is of the company.
  await world.ask(API + "shared", ada, "PUT", { provider: "own", stamp: world.stamp("own"), address: house.mail.info, key: keyOf(house, "info") });
  proved(luis, house.mail.info);
  assert.deepEqual(code(await world.connect(luis, world.at, house.mail.info, keyOf(mill, "info"))), [409, "account_taken"]);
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
  assert.deepEqual([await world.read(owner), await world.read(luis)], [["complete", [HOUSE]], ["reconnect", []]]);
  const lostBy = async (person) => { const { lost } = (await world.ask(API + "me", person)).body; return lost && [lost.address, lost.provider, lost.why, lost.offered]; };
  assert.deepEqual([await lostBy(owner), await lostBy(luis)], [null, [mill.mail.luis, MILL, "provider_off", false]]);
  // While somebody is connecting with it.
  await world.allow();
  assert.equal((await lostBy(luis))[3], true, "and they can connect it again");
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
    ["own", true, ["mail.example.test"], "imaps://mail.example.test", null], ["at-imap.example.test_1993", false, ["imap.example.test"], "imaps://imap.example.test:1993 smtps://imap.example.test", null],
    ["ionos", false, ["imap.ionos.es", "smtp.ionos.es"], "imaps://imap.ionos.es smtps://smtp.ionos.es", null], ["gmail", false, ["imap.gmail.com", "smtp.gmail.com"], "imaps://imap.gmail.com smtps://smtp.gmail.com", null],
    ["google", false, ["accounts.google.com", "oauth2.googleapis.com", "openidconnect.googleapis.com", "gmailmcp.googleapis.com"], "https://oauth2.googleapis.com https://gmailmcp.googleapis.com", null],
    ["microsoft", false, ["login.microsoftonline.com", "graph.microsoft.com"], "https://login.microsoftonline.com https://graph.microsoft.com", null]]);
  // Whoever administers reads what each one needs. The sentence of a password is false for one with a page of its own.
  assert.deepEqual(made.filter(({ page }) => page).map(({ id }) => id).filter((id) => !es.allowing.needs[id]), []);
});
