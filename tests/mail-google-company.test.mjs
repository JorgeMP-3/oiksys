// A company where Marta has her mail in Google and Luis has his with a password (docs/contracts/oiksys-mail-v1.md, «With the page of the provider»): the real way out, against an invented
// Google and an invented server of mail. Who comes back from the page, what is looked at before anything is kept, whose each key is, and what the secret of the company may never do.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { google } from "../deploy/server/mail-out/google.mjs";
import { openKeep } from "../deploy/server/mail-out/keep.mjs";
import { mailOut, READS } from "../deploy/server/mail-out/mail-out.mjs";
import { stampOf } from "../deploy/server/mail-out/providers.mjs";
import { inventedGoogle, REGISTRATION } from "../test-support/invented-google.mjs";
import { inventedMail } from "../test-support/invented-mailbox.mjs";
import { listening, uuid } from "../test-support/invented-plane.mjs";
import { providersFor } from "../test-support/invented-providers.mjs";
import { submission } from "../test-support/invented-submission.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const [owner, luis, ada] = [1, 2, 3].map((n) => uuid(1, n)), ORIGIN = "https://portal.example.test", CREDENTIAL = "5".repeat(80), API = "/api/buzon/_key/", BACK = ORIGIN + "/buzon/_key/return";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
const sha = (text) => createHash("sha256").update(text).digest("base64url"), HERS = "marta@tejado.test", HIS = "luis@tejado.test", INFO = "info@tejado.test";

function passFor(person, at, more) {
  const seconds = Math.floor(at / 1000), claims = { sub: person, iss: ORIGIN, iat: seconds, nbf: seconds, exp: seconds + 15, member_type: "team", authorization_version: "v1", jti: randomUUID(), email: null, email_verified: false, ...more };
  const text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt" }, claims].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), privateKey).toString("base64url");
}
/** Many lines, and one longer than any window. */
const LONG = "\n" + Array.from({ length: 40 }, (_, n) => `Condición ${n + 1} de lo que se permite.`).join("\n") + "\n" + "Y todo esto en una sola línea. ".repeat(30);
/** The company, with the provider of Google on and registered, unless `bare`. `go`: leaves for the page and gives what the browser brings back. */
async function installed(t, { bare = false } = {}) {
  const there = await inventedGoogle(), mail = await inventedMail(), out = await submission(mail);
  t.after(() => Promise.all([there.stop(), mail.stop(), out.stop()]));
  there.registration.back = BACK;
  const world = { there, mail, out, clock: Date.now(), db: new DatabaseSync(":memory:"), folder: await tempDir(t, "mail-"), said: [], who: "Luis" };
  const may = { leer: "*", responder: "*" };
  world.team = new Map([owner, luis, ada].map((id, n) => [id, { member_type: "team", permisos: { mail: may }, agents_generation: uuid(8, n + 1) }]));
  const portal = await listening(t, createServer(async (req, res) => {
    const say = (body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (req.url !== "/identity/v1/me") { await world.between?.(); return say({ user_id: req.url.split("/").at(-1), ...world.team.get(req.url.split("/").at(-1)), manage_people: req.url.endsWith(ada) }); }
    const { sub, authorization_version } = JSON.parse(Buffer.from(req.headers["x-oiksys-identity"].split(".")[1], "base64url")), one = world.team.get(sub);
    return say({ user: { id: sub, member_type: "team" }, authorization_version, agents_generation: one.agents_generation, capabilities: { manage_people: sub === ada }, input: { who: world.who } });
  }));
  world.start = async (own = true) => {
    const providers = [...providersFor(mail, { send: out.send }), ...own ? [google({ sends: true, places: there.places, now: () => world.clock })] : []];
    world.stamp = (id) => { const one = providers.find((each) => each.id === id); return one && stampOf(one); };
    world.keep = openKeep({ folder: world.folder, db: world.db, credential: CREDENTIAL, providers, now: () => world.clock });
    world.way = mailOut({ application: "mail", path: "buzon", issuer: ORIGIN, jwk, credential: CREDENTIAL, program: "Correo", steps: ["Crea una clave."], providers, keep: world.keep, base: portal + "/", times: { connect: 3000 } });
    world.own = await listening(t, createServer(world.way));
  };
  await world.start();
  world.ask = async (path, person, method = "GET", body = undefined) => {
    const key = path.startsWith(API), pass = passFor(person, world.clock, key ? { aud: "clave:mail" } : { aud: "mail", canal: "agent", operation: READS, connection_id: uuid(7, 1) });
    const response = await fetch(world.own + path, { method, headers: { "x-oiksys-identity": pass }, ...(body ? { body: JSON.stringify(body) } : {}) }), text = await response.text();
    world.said.push(text);
    return { status: response.status, body: JSON.parse(text) };
  };
  world.key = (path, person, method, body) => world.ask(API + path, person, method, body);
  world.register = (registration = {}, person = ada) => world.key("providers/google/registration", person, "PUT", { client: REGISTRATION.client, secret: REGISTRATION.secret, ...registration });
  world.go = async (person, { use = "me", provider = "google", stamp = world.stamp(provider), address = HERS, ...how } = {}) => {
    const secret = randomBytes(32).toString("base64url"), left = await world.key("sign-in", person, "POST", { use, provider, stamp, address, mark: sha(secret) });
    if (left.status !== 200) return left;
    const back = new URL(there.agree(left.body.go, how)).searchParams;
    return { code: back.get("code"), state: back.get("state"), secret };
  };
  world.sign = async (person, how) => { const back = await world.go(person, how); return back.status ? back : world.key("sign-in", person, "PUT", back); };
  world.read = async (person) => { const { body } = await world.ask("/letters", person); return [body.status, body.letters.map(({ mailbox, subject }) => mailbox + " " + subject)]; };
  world.me = async (person) => (await world.key("me", person)).body;
  if (!bare) { await world.key("providers/google", ada, "PUT"); assert.equal((await world.register()).status, 200); }
  return world;
}
const pause = (time) => new Promise((go) => { setTimeout(go, time); }), code = ({ status, body }) => [status, body.error?.code];
const LETTERS = ["Reunión del martes", "El cartel de Reyes"].map((subject) => HERS + " " + subject);

test("Marta chooses Google by its name and her agent reads, while Luis goes on with his password", async (t) => {
  const world = await installed(t, { bare: true }), { there, mail } = world, names = async (person) => (await world.me(person)).providers.map(({ name, page }) => [name, page]);
  assert.equal((await world.key("me", luis, "PUT", { provider: "own", stamp: world.stamp("own"), address: HIS, key: mail.keys[mail.mail.luis] })).status, 200);
  assert.deepEqual(await names(owner), [["localhost", undefined]]);
  await world.key("providers/google", ada, "PUT");
  assert.deepEqual([await names(owner), code(await world.sign(owner))], [[["localhost", undefined]], [409, "registration_expired"]], "nobody can choose it before the company is registered");
  for (const person of [owner, luis]) assert.deepEqual([(await world.register({}, person)).status, (await world.key("providers", person)).status], [403, 403]);
  const { body } = await world.register(), shown = body.providers.find(({ id }) => id === "google");
  assert.deepEqual([body.return_address, shown.registration.client, shown.registration.stopped, shown.page, shown.connected], [BACK, REGISTRATION.client, false, true, 0]);
  assert.deepEqual(await names(owner), [["localhost", undefined], ["Google", true]]);
  const back = await world.sign(owner);
  assert.deepEqual([back.status, back.body.address, back.body.state, back.body.provider, back.body.send, back.body.use], [200, HERS, "connected", { id: "google", name: "Google", page: true, asks: false, stopped: false }, "not_connected", "me"]);
  assert.deepEqual([await world.read(owner), (await world.read(luis))[0]], [["complete", LETTERS], "complete"]);
  assert.deepEqual((await world.read(luis))[1].filter((one) => !one.startsWith(HIS)), [], "each one reads their own");
  // The secret of the company and the key of Marta: nowhere but in their files, and there not to be read.
  const files = readdirSync(world.folder).map((name) => readFileSync(join(world.folder, name), "latin1")), [key] = there.grants.keys();
  const all = [...world.said, ...files, JSON.stringify(["record", "connections", "mailboxes", "outside"].flatMap((table) => world.db.prepare("SELECT * FROM " + table).all()))].join("\n");
  assert.equal(files.length, 3, "hers, his, and the one of the company");
  for (const secret of [REGISTRATION.secret, key]) assert.ok(!all.includes(secret));
  // A password does not go in by here, nor anybody by there without the page.
  assert.deepEqual(code(await world.key("me", ada, "PUT", { provider: "google", stamp: world.stamp("google"), address: "ada@tejado.test", key: "something" })), [409, "choose_provider"]);
  assert.deepEqual(code(await world.go(ada, { provider: "own", address: "ada@tejado.test" })), [409, "choose_provider"]);
  assert.equal(there.wrong, undefined);
});

test("what comes back is only for whoever left, in their tab, once, and nothing of it is kept before it is looked at", async (t) => {
  const world = await installed(t), { there } = world, back = await world.go(owner), put = (person, body) => world.key("sign-in", person, "PUT", body), over = [409, "sign_in_over"];
  assert.deepEqual(code(await put(luis, back)), over);
  assert.deepEqual(code(await put(owner, { ...back, secret: "x".repeat(43) })), over);
  assert.deepEqual(code(await put(owner, { ...back, state: (await world.go(luis, { address: HIS })).state })), over);
  assert.deepEqual([world.keep.connections(), there.grants.size], [[], 0], "and Google was not asked for any key");
  assert.equal((await put(owner, back)).status, 200, "nobody spent it for her");
  assert.deepEqual(code(await put(owner, back)), over);
  // Another mailbox than the one that she said.
  const wrong = await world.sign(luis, { address: HIS, as: INFO });
  assert.deepEqual([wrong.status, wrong.body.error], [409, { code: "another_account", account: INFO }]);
  assert.equal([...there.grants.values()].filter(({ account }) => account === INFO).length, 0, "what is not kept is ended there");
  // The one of Marta, opened by Luis: it is not kept, and what she has goes on.
  assert.deepEqual((await world.sign(luis, { address: HIS, as: HERS })).body.error, { code: "another_account", account: HERS });
  assert.deepEqual(code(await world.sign(luis, { address: HERS })), [409, "account_taken"]);
  assert.deepEqual(await world.read(owner), ["complete", LETTERS]);
  // Less than what was asked for, and more.
  assert.deepEqual((await world.sign(luis, { address: HIS, without: ["gmail.readonly"] })).body.error, { code: "less_given", missing: ["read"] });
  assert.deepEqual((await world.sign(luis, { address: HIS, without: ["openid"] })).body.error, { code: "less_given", missing: ["account"] });
  there.extra = ["https://mail.google.com/"];
  assert.deepEqual(code(await world.sign(luis, { address: HIS })), [409, "more_given"]);
  there.extra = [];
  assert.deepEqual([world.keep.own(luis), readdirSync(world.folder).length], [null, 2], "nothing of Luis was kept");
  assert.deepEqual([(await world.key("sign-in", luis, "POST", { use: "me", provider: "google", stamp: world.stamp("google"), address: HIS, mark: "x" })).status, (await world.key("sign-in", luis, "POST", { use: "me", provider: "google", stamp: world.stamp("google"), address: "x", mark: sha("x") })).status, (await world.key("sign-in", luis)).status], [422, 422, 405]);
  // The way back is the page. With a pass that is not good, or with another address, what they brought does not stay in the address of the answer.
  const at = (address, pass = passFor(owner, world.clock, { aud: "clave:mail" })) => fetch(world.own + address, { redirect: "manual", headers: { "x-oiksys-identity": pass } }).then(async (one) => { await one.text(); return [one.status, one.headers.get("location")]; });
  assert.deepEqual([await at("/buzon/_key/return?code=x&state=y"), await at("/buzon/_key/return?code=x&state=y", "x"), await at("/buzon/_key/return", "x")], [[200, null], [302, "/buzon/_key/return"], [401, null]]);
  // The program starts again while somebody is there.
  const half = await world.go(luis, { address: HIS });
  await world.start();
  assert.deepEqual([code(await put(luis, half)), (await world.read(owner))[0]], [over, "complete"]);
});

test("what changes while somebody is in the page of Google counts when they come back", async (t) => {
  const world = await installed(t), { there } = world, team = world.team.get(luis), put = (back) => world.key("sign-in", luis, "PUT", back), leave = () => world.go(luis, { address: HIS });
  let back = await leave();
  world.team.set(luis, { ...team, agents_generation: uuid(8, 9) });
  assert.deepEqual(code(await put(back)), [409, "sign_in_over"], "their agents were ended meanwhile");
  world.team.set(luis, team);
  back = await leave();
  // It is lost while Google answers.
  there.signed = () => { world.team.set(luis, { ...team, permisos: {} }); };
  assert.deepEqual(code(await put(back)), [403, "forbidden"]);
  world.team.set(luis, team);
  back = await leave();
  there.signed = () => { world.team.set(luis, { ...team, agents_generation: uuid(8, 9) }); };
  assert.deepEqual([(await put(back)).status, world.keep.connections()], [403, []], "or all their agents were ended, and this was for the ones of before");
  there.signed = null;
  world.team.set(luis, team);
  back = await leave();
  await world.key("providers/google", ada, "DELETE");
  assert.deepEqual(code(await put(back)), [409, "sign_in_over"]);
  await world.key("providers/google", ada, "PUT");
  back = await leave();
  there.signed = async () => { there.signed = null; await world.key("providers/google", ada, "DELETE"); };
  assert.equal((await put(back)).status, 409);
  await world.key("providers/google", ada, "PUT");
  back = await leave();
  const other = there.registration.client = REGISTRATION.client.replace("oiksys", "another");
  assert.equal((await world.register({ client: other })).status, 200);
  assert.deepEqual(code(await put(back)), [409, "sign_in_over"], "it was for the registration of before");
  assert.deepEqual([world.keep.connections(), there.grants.size], [[], 0]);
});

test("a provider that is taken off is off for whoever was half way, also if it is on again", async (t) => {
  const world = await installed(t), { there } = world, over = [409, "sign_in_over"], put = (person, back) => world.key("sign-in", person, "PUT", back), turn = (method) => world.key("providers/google", ada, method), offOn = async () => { await turn("DELETE"); await turn("PUT"); };
  let asked = 0;
  const count = () => { asked++; };
  // A page that was open when a release changed where it goes: they have not read this one.
  assert.deepEqual([code(await world.go(owner, { stamp: "0".repeat(32) })), code(await world.go(owner, { stamp: null }))], [[409, "choose_provider"], [409, "choose_provider"]]);
  // Off and on again while she is in the page of Google.
  let back = await world.go(owner);
  there.signed = count;
  await offOn();
  assert.deepEqual([code(await put(owner, back)), asked, there.knocks], [over, 0, 0], "neither the secret of the company nor what she brought goes to Google");
  // While Google gives the key: it opens nothing, and it is given back.
  back = await world.go(owner);
  there.signed = async () => { there.signed = null; await offOn(); };
  assert.deepEqual([code(await put(owner, back)), there.knocks, there.grants.size, world.keep.connections()], [over, 0, 0, []]);
  // Whoever waits for a place, with the eight of them taken.
  const backs = [];
  for (const person of [owner, luis]) for (let n = 0; n < 4; n++) backs.push([person, await world.go(person, { address: person === owner ? HERS : HIS })]);
  const last = await world.go(ada, { address: INFO, as: INFO });
  let open;
  const held = new Promise((go) => { open = go; });
  asked = 0;
  there.signed = async () => { asked++; await held; };
  const those = backs.map(([person, one]) => put(person, one));
  while (asked < 8) await new Promise((resolve) => setTimeout(resolve, 5));
  const ninth = put(ada, last);
  await new Promise((resolve) => setTimeout(resolve, 50));
  await turn("DELETE");
  open();
  assert.deepEqual([(await Promise.all([...those, ninth])).map((one) => code(one)[1]), asked, there.knocks, world.keep.connections()], [Array(9).fill("sign_in_over"), 8, 0, []]);
  await turn("PUT");
  // An agent that reads: the key for now does not leave either.
  there.signed = null;
  assert.equal((await world.sign(owner)).status, 200);
  there.knocks = 0;
  there.signed = async () => { there.signed = null; await offOn(); };
  assert.deepEqual([(await world.read(owner))[1], there.knocks, world.keep.connections()], [[], 0, []]);
  // And what Google wants to ask, that is looked at with the same key.
  assert.equal((await world.sign(owner)).status, 200);
  there.knocks = 0;
  there.signed = async () => { there.signed = null; await offOn(); };
  assert.deepEqual([code(await world.key("question", owner)), there.knocks], [[409, "not_connected"], 0]);
  // The sending, with the reading on again from before.
  assert.equal((await world.sign(owner)).status, 200);
  back = await world.go(owner, { use: "send" });
  await offOn();
  assert.deepEqual([code(await put(owner, back)), world.keep.sending(owner)], [over, null]);
});

test("whoever proved an address takes it back by saying yes in Google, and her key goes on", async (t) => {
  const world = await installed(t), { there } = world;
  // Somebody who could enter in her account of Google.
  assert.equal((await world.sign(luis, { address: HERS, as: HERS })).status, 200);
  assert.deepEqual(code(await world.sign(owner)), [409, "account_taken"]);
  // Google ends all that was allowed of one account at once. What was refused was given back, so that would have ended the other: it is kept.
  assert.deepEqual(await world.read(luis), ["complete", LETTERS]);
  world.team.get(owner).email = HERS;
  const { status, body } = await world.sign(owner);
  assert.deepEqual([status, body.state, body.still_works, world.keep.own(luis), await world.read(owner)], [200, "connected", false, null, ["complete", LETTERS]]);
  assert.equal(world.keep.left().length, 0, "nobody has the one of before");
  assert.equal(there.wrong, undefined);
});

test("a yes to reading does not send: the sending is another yes, and taking it off leaves the reading", async (t) => {
  const world = await installed(t), { there } = world;
  await world.sign(owner);
  assert.deepEqual([(await world.me(owner)).send, code(await world.key("send", owner, "PUT")), world.keep.sending(owner)], ["not_connected", [409, "choose_provider"], null], "the key to read is not the one to send");
  assert.deepEqual(code(await world.go(luis, { use: "send" })), [409, "not_connected"]);
  assert.deepEqual((await world.sign(owner, { use: "send", without: ["gmail.send"] })).body.error, { code: "less_given", missing: ["send"] });
  assert.deepEqual((await world.sign(owner, { use: "send", as: INFO })).body.error, { code: "another_account", account: INFO });
  assert.equal(world.keep.sending(owner), null);
  assert.deepEqual(await world.read(owner), ["complete", LETTERS], "what she did not give there left the reading as it was");
  const on = await world.sign(owner, { use: "send", address: INFO });
  assert.deepEqual([on.status, on.body.send, on.body.use, there.pages.at(-1).scope, there.pages.at(-1).login_hint], [200, "connected", "send", "openid email https://www.googleapis.com/auth/gmail.send", HERS], "the mailbox is the one that she has, whatever comes in the request");
  const [read, send] = [world.keep.own(owner), world.keep.sending(owner)].map(world.keep.keyOf);
  assert.notEqual(read, send);
  assert.deepEqual([there.grants.get(read).scopes.at(-1).split("/").at(-1), there.grants.get(send).scopes.at(-1).split("/").at(-1)], ["gmail.readonly", "gmail.send"]);
  world.team.get(owner).permisos = { mail: { leer: "*" } };
  assert.deepEqual([code(await world.go(owner, { use: "send" })), (await world.me(owner)).send], [[403, "forbidden"], "not_allowed"]);
  world.team.get(owner).permisos = { mail: { leer: "*", responder: "*" } };
  assert.equal((await world.key("send", owner, "DELETE")).body.send, "not_connected");
  assert.deepEqual([world.keep.sending(owner), await world.read(owner)], [null, ["complete", LETTERS]]);
  // While she was there, she disconnected the mailbox that it was for.
  const back = await world.go(owner, { use: "send" });
  await world.key("me", owner, "DELETE");
  await world.sign(owner);
  assert.deepEqual([code(await world.key("sign-in", owner, "PUT", back)), world.keep.sending(owner)], [[409, "not_connected"], null]);
});

test("disconnecting ends it in Google too, and without its answer nobody says that it ended", async (t) => {
  const world = await installed(t), { there, mail } = world;
  await world.sign(owner);
  await world.sign(owner, { use: "send" });
  let said = await world.key("me", owner, "DELETE");
  assert.deepEqual([said.status, said.body.state, said.body.still_works, there.grants.size, world.keep.left(), readdirSync(world.folder).length], [200, "not_connected", false, 0, [], 1]);
  await world.sign(owner);
  there.faults.revoke = 503;
  said = await world.key("me", owner, "DELETE");
  assert.deepEqual([said.body.still_works, there.grants.size, world.keep.left().map(({ email, reason }) => [email, reason])], [true, 1, [[HERS, "disconnected"]]]);
  there.faults = {};
  // It says of which mail it is, and only whoever administers takes it off.
  const [line] = (await world.key("shared", ada)).body.left, at = "shared/left/" + line.id;
  assert.deepEqual([line.address, line.provider, line.reason], [HERS, "Google", "disconnected"]);
  assert.deepEqual([(await world.key(at, owner, "DELETE")).status, (await world.key("shared/left/999", ada, "DELETE")).status, (await world.key(at, ada, "PUT", {})).status, world.keep.left().length], [403, 404, 405, 1]);
  assert.deepEqual([(await world.key(at, ada, "DELETE")).body.left, world.keep.record().at(-1).what], [[], "settled"]);
  // When Google ends an account, it ends too what was left of it before, and nothing of the others or of another registration.
  for (const [address, signed, client] of [[HERS, "a", "one"], [HERS, "a", "one"], [HERS, "a", "two"], [HERS, null, "one"], [HIS, "b", "one"]]) world.keep.leave({ person: owner, address, provider: "google", signed }, "disconnected", client);
  const ids = world.keep.left().map(({ n }) => n);
  world.keep.unleave(ids[1]);
  assert.deepEqual(world.keep.left().map(({ n }) => ids.indexOf(n)), [2, 3, 4]);
  // Taken off by hand, the one that came after it was read stays.
  world.keep.settled(ids[2]);
  assert.deepEqual(world.keep.left().map(({ n }) => ids.indexOf(n)), [3, 4]);
  // One that the version before wrote does not say of which mail, and it is another line.
  world.keep.leave({ person: owner, address: HERS }, "disconnected");
  const [, , old] = (await world.key("shared", ada)).body.left;
  assert.equal(old.provider, null);
  assert.deepEqual((await world.key("shared/left/" + old.id, ada, "DELETE")).body.left.map(({ id }) => ids.indexOf(id)), [3, 4]);
  world.keep.settled(ids[4]);
  world.keep.settled(ids[3]);
  // From one to the other with the same address: what she had ends, and only that.
  await world.sign(owner);
  said = await world.key("me", owner, "PUT", { provider: "own", stamp: world.stamp("own"), address: HERS, key: mail.keys[mail.mail.marta] });
  assert.deepEqual([said.status, said.body.provider.id, said.body.still_works, there.grants.size], [200, "own", false, 0]);
  said = await world.sign(owner);
  assert.deepEqual([said.status, said.body.provider.id, said.body.still_works, world.keep.connections().length], [200, "google", true, 1], "the password that she had still works there");
  // The same one again is the same connection, and the one before is of no use to anybody.
  const { id } = world.keep.own(owner);
  said = await world.sign(owner);
  assert.deepEqual([said.status, said.body.still_works, world.keep.own(owner).id, await world.read(owner)], [200, false, id, ["complete", LETTERS]]);
  // Whoever administers takes Google off, and somebody who leaves the team.
  await world.sign(luis, { address: HIS });
  world.team.get(luis).agents_generation = uuid(8, 9);
  await world.way.round();
  assert.equal(world.keep.own(luis), null);
  await world.key("providers/google", ada, "DELETE");
  for (let n = 0; n < 50 && there.grants.size; n++) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual([world.keep.connections(), there.grants.size], [[], 0]);
});

test("an account is known by what Google calls it and not by its address, which can change or pass to another one", async (t) => {
  const world = await installed(t), { there, keep } = world, NEW = "marta.sol@tejado.test", { id } = (await world.sign(ada, { use: "shared", address: INFO }), keep.mailboxes()[0]);
  await world.key(`shared/${id}/readers/${owner}`, ada, "PUT");
  await world.sign(owner);
  const reads = await world.read(owner);
  // The one of the company is called another way in Google now. Luis has it open there and enters with it by mistake: it goes on.
  there.claims = { email: "hola@tejado.test" };
  assert.deepEqual((await world.sign(luis, { address: HIS, as: INFO })).body.error, { code: "another_account", account: "hola@tejado.test" });
  // And so does the one of Marta, when she writes the address of before, and when she writes the new one.
  there.claims = { email: NEW };
  assert.deepEqual((await world.sign(owner, { address: HERS, as: HERS })).body.error, { code: "another_account", account: NEW });
  assert.deepEqual([reads[0], reads[1].length, await world.read(owner)], ["complete", 3, reads]);
  const { status, body } = await world.sign(owner, { address: NEW, as: HERS });
  assert.deepEqual([status, body.address, body.still_works, keep.left()], [200, NEW, false, []]);
  await pause(50);
  assert.equal((await world.read(owner))[0], "complete", "her key goes on, and so does the one of the company");
  there.claims = null;
  // Somebody else's account that had her address, taken back by her: that one ends there.
  await world.key("me", owner, "DELETE");
  there.accounts["otra@tejado.test"] = there.accounts[HIS];
  there.claims = { email: HERS };
  assert.equal((await world.sign(luis, { address: HERS, as: "otra@tejado.test" })).status, 200);
  there.claims = null;
  world.team.get(owner).email = HERS;
  assert.equal((await world.sign(owner)).status, 200);
  await pause(50);
  assert.deepEqual([...new Set([...there.grants.values()].map(({ account }) => account))].toSorted(), [INFO, HERS].toSorted());
  assert.equal((await world.read(owner))[0], "complete");
  // Nobody knows whose the last one was, and it could be of any: whoever administers is told.
  assert.deepEqual((await world.sign(luis, { address: HIS, without: ["openid"] })).body.error.missing, ["account"]);
  assert.deepEqual(keep.left().map(({ person, email, reason }) => [person, email, reason]), [[luis, HIS, "not_kept"]]);
});

test("an end that comes late does not take the key that has just come", async (t) => {
  const world = await installed(t), { there } = world, put = (back) => world.key("sign-in", owner, "PUT", back);
  await world.sign(owner);
  const back = await world.go(owner), busy = await world.go(owner);
  let go, asked;
  const held = new Promise((free) => { go = free; }), arrived = new Promise((free) => { asked = free; });
  // The turn of her mailbox is taken for a while in Google. In another tab she disconnects what she had, and in a third one she comes back.
  there.before = async () => { there.before = null; asked(); await held; };
  const first = put(busy);
  await arrived;
  const second = world.key("me", owner, "DELETE");
  await pause(100);
  const third = put(back);
  await pause(100);
  go();
  assert.deepEqual([(await first).status, (await second).status, (await third).status], [200, 200, 200]);
  await pause(50);
  assert.deepEqual([await world.read(owner), (await world.me(owner)).state], [["complete", LETTERS], "connected"]);
});

test("less at the renewal is not lasting, and on disconnecting it ends there too", async (t) => {
  const world = await installed(t), { there, keep } = world;
  await world.sign(owner);
  const [grant] = there.grants.values(), all = grant.scopes;
  grant.scopes = all.filter((one) => !one.endsWith("gmail.readonly"));
  assert.equal((await world.read(owner))[0], "reconnect");
  assert.equal(there.grants.size, 1);
  assert.equal((await world.key("me", owner, "DELETE")).body.still_works, false);
  assert.deepEqual([there.grants.size, keep.left()], [0, []]);
});

test("the registration of the company: another secret changes nothing, another identifier ends what there was, and a bad one takes nobody's key for dead", async (t) => {
  const world = await installed(t), { there } = world;
  await world.sign(owner);
  for (const bad of [{ client: REGISTRATION.secret }, { client: "" }, { secret: "" }, { secret: "a b" }, { client: ["x"] }, { secret: undefined }]) assert.deepEqual(code(await world.register(bad)), [422, "invalid_registration"], JSON.stringify(bad));
  assert.equal((await world.key("providers/own/registration", ada, "PUT", REGISTRATION)).status, 404, "one of a password has none");
  // One that Google does not take: everybody waits, and nobody's key is given up.
  assert.deepEqual([code(await world.register({ secret: "GOCSPX-another-one-of-the-test" })), await world.read(owner)], [[409, "registration_refused"], ["complete", LETTERS]], "a secret that Google refuses is not kept, and the one of before goes on");
  const { secret } = there.registration;
  there.registration.secret = "GOCSPX-changed-there-afterwards";
  assert.deepEqual([await world.read(owner), (await world.me(owner)).state, (await world.me(owner)).provider.stopped], [["registration_expired", []], "connected", true]);
  assert.equal((await world.key("providers", ada)).body.providers.find(({ id }) => id === "google").registration.stopped, true);
  assert.deepEqual(code(await world.sign(luis, { address: HIS })), [409, "registration_expired"]);
  there.registration.secret = secret;
  await world.register();
  assert.deepEqual([await world.read(owner), (await world.me(owner)).provider.stopped], [["complete", LETTERS], false]);
  const other = there.registration.client = REGISTRATION.client.replace("oiksys", "another");
  assert.equal((await world.register({ client: other })).body.providers.find(({ id }) => id === "google").connected, 0);
  const { state, lost } = await world.me(owner);
  assert.deepEqual([world.keep.connections(), state, await world.read(owner), lost.address, lost.provider, lost.why, lost.offered], [[], "not_connected", ["reconnect", []], HERS, "Google", "registration", true]);
  assert.deepEqual(world.keep.record().filter(({ what }) => what === "registered").map(({ actor, detail }) => [actor, detail]), Array(3).fill([ada, null]), "who did it, and nothing of what it was, nor of the one that was not kept");
  // With nobody connected, the one who tells that Google refuses it is whoever comes in first: whoever administers sees it too.
  there.registration.secret = "GOCSPX-changed-there-again";
  assert.deepEqual([code(await world.sign(luis, { address: HIS })), (await world.key("providers", ada)).body.providers.find(({ id }) => id === "google").registration.stopped], [[409, "registration_expired"], true]);
  // It is a file with the keys, and a round leaves it there.
  await world.way.round();
  await world.start();
  assert.equal((await world.key("providers", ada)).body.providers.find(({ id }) => id === "google").registration.client, other);
});

test("what Google wants to ask is asked to its person in the page, and the agent does not wait", async (t) => {
  const world = await installed(t), { there } = world, q = "question";
  await world.sign(owner);
  assert.deepEqual([(await world.key(q, owner)).body, (await world.me(owner)).provider.asks], [{ question: null }, false]);
  there.policy.read = "ask";
  assert.deepEqual([await world.read(owner), (await world.me(owner)).provider.asks], [["needs_confirmation", []], true]);
  const { body: { question } } = await world.key(q, owner), answer = (body, person = owner) => world.key(q, person, "PUT", body);
  assert.deepEqual([question.title, question.more, question.choices], ["¿Permitir que OikSys use search_threads?", 2, [{ id: "ALLOW_TOOL_ALWAYS", label: "Permitir siempre esta herramienta" }]]);
  assert.equal(code(await answer({ question: question.id, choice: "ALLOW_TOOL_ALWAYS" }, luis))[0], 409);
  assert.deepEqual(code(await answer({ question: question.id, choice: "ALLOW_ONCE" })), [409, "question_over"], "one that was not in the page");
  const again = (await world.key(q, owner)).body.question, newer = (await world.key(q, owner)).body.question;
  assert.deepEqual(code(await answer({ question: again.id, choice: "ALLOW_TOOL_ALWAYS" })), [409, "question_over"], "the yes is for the one that is read");
  const last = (await world.key(q, owner)).body.question;
  assert.notEqual(last.id, newer.id);
  const second = (await answer({ question: last.id, choice: "ALLOW_TOOL_ALWAYS" })).body.question;
  assert.match(second.title, /get_thread/);
  const third = (await answer({ question: second.id, choice: "ALLOW_TOOL_ALWAYS" })).body.question;
  assert.match(third.title, /get_message/);
  assert.deepEqual([second.more, third.more], [1, 0]);
  assert.deepEqual([(await answer({ question: third.id, choice: "ALLOW_TOOL_ALWAYS" })).body, await world.read(owner), (await world.me(owner)).provider.asks], [{ question: null }, ["complete", LETTERS], false]);
  // It says that it was given, once, and until Google does not keep it any more.
  assert.deepEqual((await world.me(owner)).provider.saved.answers.map(({ label }) => label), ["Permitir siempre esta herramienta"]);
  assert.deepEqual([world.keep.lasting(world.keep.own(owner), 90).length, world.keep.lasting(world.keep.own(owner), 0)], [1, []]);
  there.saved.clear();
  there.policy.read = "each";
  assert.deepEqual((await world.key(q, owner)).body.question.choices, [], "the company wants one for each letter");
  // Her agent hears that it is of the company, and not that she answers it: she would go round in circles. Buzón still tells her why.
  assert.deepEqual([await world.read(owner), (await world.me(owner)).provider.asks], [["not_allowed", []], true]);
  // A long one is read whole. One that does not fit says so, and here every answer would be for ever: there is none, also by direct request.
  there.saved.clear();
  there.policy.read = "ask";
  there.adds = LONG;
  const long = (await world.key(q, owner)).body.question;
  assert.deepEqual([long.text.endsWith(LONG.trim()), "cut" in long, long.choices.length], [true, false, 1]);
  there.adds = "\n" + "Más de lo que cabe. ".repeat(400);
  const cut = (await world.key(q, owner)).body.question;
  assert.deepEqual([cut.text.length, cut.text.at(-1), cut.cut, cut.choices], [6000, "…", true, []]);
  assert.deepEqual([code(await answer({ question: cut.id, choice: "ALLOW_TOOL_ALWAYS" })), there.saved.size], [[409, "question_over"], 0]);
  there.adds = "";
  assert.deepEqual(code(await world.key(q, luis)), [409, "not_connected"]);
});

test("a mailbox of the company in Google: whoever administers signs in with its account and answers for it", async (t) => {
  const world = await installed(t), { there } = world;
  assert.deepEqual(code(await world.go(owner, { use: "shared", address: INFO })), [403, "forbidden"]);
  const back = await world.sign(ada, { use: "shared", address: INFO });
  assert.deepEqual([back.status, back.body.use], [200, "shared"]);
  const [box] = (await world.key("shared", ada)).body.mailboxes;
  assert.deepEqual([box.address, box.state, box.provider], [INFO, "connected", "google"]);
  await world.key(`shared/${box.id}/readers/${owner}`, ada, "PUT");
  assert.deepEqual(await world.read(owner), ["complete", [INFO + " Pregunta desde la web"]]);
  there.policy.read = "ask";
  assert.equal((await world.read(owner))[0], "needs_confirmation");
  assert.equal((await world.key("shared", ada)).body.mailboxes[0].asks, true);
  assert.equal((await world.key(`shared/${box.id}/question`, owner)).status, 403);
  let { question } = (await world.key(`shared/${box.id}/question`, ada)).body;
  while (question) ({ question } = (await world.key(`shared/${box.id}/question`, ada, "PUT", { question: question.id, choice: "ALLOW_TOOL_ALWAYS" })).body);
  assert.equal((await world.read(owner))[0], "complete");
  assert.deepEqual(code(await world.sign(owner, { address: INFO })), [409, "account_taken"]);
  assert.equal((await world.read(owner))[0], "complete", "and what she opened did not end the one of the company");
  assert.deepEqual([(await world.key("shared/" + box.id, ada, "DELETE")).body.still_works, there.grants.size], [false, 0]);
});

test("the version before does not open what is of Google, leaves it there, and going forward it goes on", async (t) => {
  const world = await installed(t);
  await world.sign(owner);
  await world.start(false);
  assert.deepEqual([(await world.me(owner)).state, await world.read(owner)], ["reconnect", ["reconnect", []]]);
  await world.way.round();
  await world.start();
  assert.deepEqual(await world.read(owner), ["complete", LETTERS]);
});
