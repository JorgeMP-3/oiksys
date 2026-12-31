// A company where Marta has her mail in Microsoft 365 and Luis has his with a password (docs/contracts/oiksys-mail-v1.md, «Microsoft»): the real way out, against an invented Microsoft and an
// invented server of mail. What is only of Microsoft: a registration to read and another to send, a secret that ends on a day, and a key that is another one after each renewal.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { rowOf } from "../deploy/mail/server/application.mjs";
import { openKeep } from "../deploy/server/mail-out/keep.mjs";
import { mailOut, READS } from "../deploy/server/mail-out/mail-out.mjs";
import { microsoft } from "../deploy/server/mail-out/microsoft.mjs";
import { stampOf } from "../deploy/server/mail-out/providers.mjs";
import { inventedMail } from "../test-support/invented-mailbox.mjs";
import { inventedMicrosoft, REGISTRATIONS, TENANT } from "../test-support/invented-microsoft.mjs";
import { listening, uuid } from "../test-support/invented-plane.mjs";
import { providersFor } from "../test-support/invented-providers.mjs";
import { submission } from "../test-support/invented-submission.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const [owner, luis, ada] = [1, 2, 3].map((n) => uuid(1, n)), ORIGIN = "https://portal.example.test", CREDENTIAL = "5".repeat(80), API = "/api/buzon/_key/", BACK = ORIGIN + "/buzon/_key/return", HOUR = 3600_000, DAY = 24 * HOUR;
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
const sha = (text) => createHash("sha256").update(text).digest("base64url"), HERS = "marta@tejado.test", HIS = "luis@tejado.test", INFO = "info@tejado.test";
const dayOf = (at) => new Date(at).toISOString().slice(0, 10), OTHER = "44444444-dddd-4ddd-8ddd-444444444444";

function passFor(person, at, more) {
  const seconds = Math.floor(at / 1000), claims = { sub: person, iss: ORIGIN, iat: seconds, nbf: seconds, exp: seconds + 15, member_type: "team", authorization_version: "v1", jti: randomUUID(), email: null, email_verified: false, ...more };
  const text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt" }, claims].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), privateKey).toString("base64url");
}
/** The company, with Microsoft on. `registered`: for which things. `go`: leaves for the page and gives what the browser brings back. */
async function installed(t, { registered = ["read", "send"] } = {}) {
  const world = { clock: Date.now(), said: [], who: "Luis", db: new DatabaseSync(":memory:"), folder: await tempDir(t, "mail-") }, there = world.there = await inventedMicrosoft({ now: () => world.clock }), mail = world.mail = await inventedMail(), out = await submission(mail);
  t.after(() => Promise.all([there.stop(), mail.stop(), out.stop()]));
  for (const app of Object.values(there.apps)) app.back = BACK;
  world.team = new Map([owner, luis, ada].map((id, n) => [id, { member_type: "team", permisos: { mail: { leer: "*", responder: "*" } }, agents_generation: uuid(8, n + 1) }]));
  const portal = await listening(t, createServer(async (req, res) => {
    const say = (body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (req.url !== "/identity/v1/me") return say({ user_id: req.url.split("/").at(-1), ...world.team.get(req.url.split("/").at(-1)) });
    const { sub, authorization_version } = JSON.parse(Buffer.from(req.headers["x-oiksys-identity"].split(".")[1], "base64url"));
    return say({ user: { id: sub, member_type: "team" }, authorization_version, agents_generation: world.team.get(sub).agents_generation, capabilities: { manage_people: sub === ada }, input: { who: world.who } });
  }));
  world.start = async () => {
    const providers = [...providersFor(mail, { send: out.send }), microsoft({ sends: true, places: there.places, now: () => world.clock })];
    world.stamp = (id) => stampOf(providers.find((each) => each.id === id));
    world.keep = openKeep({ folder: world.folder, db: world.db, credential: CREDENTIAL, providers, now: () => world.clock });
    world.way = mailOut({ application: "mail", path: "buzon", issuer: ORIGIN, jwk, credential: CREDENTIAL, program: "Correo", steps: ["Crea una clave."], providers, keep: world.keep, base: portal + "/", times: { connect: 3000 } });
    world.own = await listening(t, createServer(world.way));
  };
  await world.start();
  world.ask = async (path, person, method = "GET", body = undefined, claims = path.startsWith(API) ? { aud: "clave:mail" } : { aud: "mail", canal: "agent", operation: READS, connection_id: uuid(7, 1) }) => {
    const response = await fetch(world.own + path, { method, headers: { "x-oiksys-identity": passFor(person, world.clock, claims) }, ...(body ? { body: JSON.stringify(body) } : {}) }), text = await response.text();
    world.said.push(text);
    return { status: response.status, body: JSON.parse(text) };
  };
  world.key = (path, person, method, body) => world.ask(API + path, person, method, body);
  world.register = (what, more = {}, person = ada) => world.key("providers/microsoft/registration", person, "PUT", { what, tenant: TENANT, client: REGISTRATIONS[what].client, secret: REGISTRATIONS[what].secret, until: dayOf(world.clock + 720 * DAY), ...more });
  world.shown = async () => (await world.key("providers", ada)).body.providers.find(({ id }) => id === "microsoft");
  world.go = async (person, { use = "me", address = HERS, ...how } = {}) => {
    const secret = randomBytes(32).toString("base64url"), left = await world.key("sign-in", person, "POST", { use, provider: "microsoft", stamp: world.stamp("microsoft"), address, mark: sha(secret) });
    if (left.status !== 200) return left;
    const back = new URL(there.agree(left.body.go, how)).searchParams;
    return { code: back.get("code"), state: back.get("state"), secret };
  };
  world.sign = async (person, how) => { const back = await world.go(person, how); return back.status ? back : world.key("sign-in", person, "PUT", back); };
  world.read = async (person) => { const { body } = await world.ask("/letters", person); return [body.status, body.letters.map(({ mailbox, subject }) => mailbox + " " + subject)]; };
  world.me = async (person) => (await world.key("me", person)).body;
  /** What Buzón asks for Inicio of somebody: with their pass and nothing else in it. */
  world.home = async (person) => { const { status, body } = await world.ask("/home", person, "GET", undefined, { aud: "mail" }); return status === 200 ? body.registrations : status; };
  world.kept = (does = "read", person = owner) => world.keep.keyOf(does === "send" ? world.keep.sending(person) : world.keep.own(person));
  await world.key("providers/microsoft", ada, "PUT");
  for (const what of registered) assert.equal((await world.register(what)).status, 200);
  return world;
}
const code = ({ status, body }) => [status, body.error?.code], part = ({ status, body }) => [status, body.error?.part];
const LETTERS = ["Reunión del martes", "El cartel de Reyes"].map((subject) => HERS + " " + subject);

test("whoever administers registers the company once to read and once to send, and Marta chooses Microsoft by its name", async (t) => {
  const world = await installed(t, { registered: [] }), { there, mail } = world, names = async (person) => (await world.me(person)).providers.map(({ name }) => name);
  assert.equal((await world.key("me", luis, "PUT", { provider: "own", stamp: world.stamp("own"), address: HIS, key: mail.keys[mail.mail.luis] })).status, 200);
  assert.deepEqual([await names(owner), (await world.shown()).registration, (await world.shown()).wants], [["localhost"], null, ["tenant", "until"]]);
  assert.deepEqual(code(await world.register("send")), [409, "registration_expired"], "first the one to read: it says which company it is");
  assert.equal((await world.register("read", {}, owner)).status, 403);
  // Each part that is not right is said, and nothing is kept.
  for (const [which, more] of [["tenant", { tenant: "tejado.example" }], ["tenant", { tenant: undefined }], ["client", { client: REGISTRATIONS.read.secret }], ["secret", { secret: OTHER }], ["secret", { secret: "" }], ["until", { until: dayOf(world.clock) }], ["until", { until: "2099-01-01" }], ["until", { until: null }]]) assert.deepEqual(part(await world.register("read", more)), [422, which], JSON.stringify(more));
  assert.equal((await world.key("providers/microsoft/registration", ada, "PUT", { ...REGISTRATIONS.read, what: "delete", until: "2028-01-01" })).status, 422);
  assert.equal((await world.shown()).registration, null);
  assert.equal((await world.register("read")).status, 200);
  assert.deepEqual([await names(owner), (await world.me(owner)).providers.at(-1).apart, (await world.shown()).registration.send], [["localhost", "Microsoft 365"], true, null]);
  assert.deepEqual(part(await world.register("send", { client: REGISTRATIONS.read.client })), [422, "same"], "one for everything would let whoever reads send");
  const back = await world.sign(owner);
  assert.deepEqual([back.status, back.body.address, back.body.state, back.body.still_works, back.body.provider], [200, HERS, "connected", false, { id: "microsoft", name: "Microsoft 365", page: true, apart: true, asks: false, stopped: false }]);
  assert.deepEqual([await world.read(owner), await world.read(luis)].map(([status, all]) => [status, all.length > 0]), [["complete", true], ["complete", true]]);
  assert.deepEqual([(await world.read(owner))[1], (await world.read(luis))[1].filter((one) => !one.startsWith(HIS))], [LETTERS, []], "each one reads their own");
  // Without the second registration nobody sends.
  assert.deepEqual([(await world.me(owner)).send, code(await world.go(owner, { use: "send" }))], ["unavailable", [409, "registration_expired"]]);
  assert.equal((await world.register("send")).status, 200);
  assert.equal((await world.me(owner)).send, "not_connected");
  const on = await world.sign(owner, { use: "send" });
  assert.deepEqual([on.status, on.body.send, there.pages.at(-1).client_id, there.pages.at(-1).login_hint], [200, "connected", REGISTRATIONS.send.client, HERS]);
  // Neither the secrets of the company nor the keys of Marta: nowhere but in their files, and there not to be read.
  const files = readdirSync(world.folder).map((name) => readFileSync(join(world.folder, name), "latin1")), all = [...world.said, ...files, JSON.stringify(["record", "connections", "mailboxes", "outside"].flatMap((table) => world.db.prepare("SELECT * FROM " + table).all()))].join("\n");
  assert.equal(files.length, 5, "hers to read and to send, his, and the two of the company");
  for (const secret of [REGISTRATIONS.read.secret, REGISTRATIONS.send.secret, ...there.grants.keys()]) assert.ok(!all.includes(secret));
  assert.equal(there.wrong, undefined);
});

test("what comes back is only of the mailbox and of the company that were expected, with what was asked for", async (t) => {
  const world = await installed(t), { there } = world, back = await world.go(owner);
  assert.deepEqual(code(await world.key("sign-in", luis, "PUT", back)), [409, "sign_in_over"]);
  assert.equal((await world.key("sign-in", owner, "PUT", back)).status, 200);
  assert.deepEqual((await world.sign(luis, { address: HIS, as: INFO })).body.error, { code: "another_account", account: INFO });
  // The one of Marta, opened by Luis: nothing is kept, and what she has goes on.
  assert.deepEqual((await world.sign(luis, { address: HIS, as: HERS })).body.error, { code: "another_account", account: HERS });
  assert.deepEqual(code(await world.sign(luis, { address: HERS })), [409, "account_taken"]);
  there.apps.read.allowed = ["User.Read"];
  assert.deepEqual((await world.sign(luis, { address: HIS })).body.error, { code: "less_given", missing: ["read"], company: true });
  there.apps.read.allowed = ["Mail.Read", "Mail.Send"];
  assert.deepEqual(code(await world.sign(luis, { address: HIS })), [409, "more_given"]);
  there.apps.read.allowed = ["Mail.Read"];
  there.claims = { tid: OTHER };
  assert.deepEqual((await world.sign(luis, { address: HIS })).body.error, { code: "less_given", missing: ["account"], company: true }, "of another company, nobody says whose it is");
  there.claims = { oid: undefined };
  assert.deepEqual((await world.sign(luis, { address: HIS })).body.error, { code: "less_given", missing: ["account"], company: true }, "without what Microsoft calls the account");
  // Another account that has her address now: it does not send in the place of the one that reads.
  there.claims = { oid: OTHER };
  assert.deepEqual((await world.sign(owner, { use: "send" })).body.error, { code: "another_account", account: HERS });
  there.claims = null;
  delete there.accounts[HIS];
  assert.deepEqual(code(await world.sign(luis, { address: HIS })), [409, "not_allowed"], "who has no mailbox there");
  assert.deepEqual([world.keep.own(luis), await world.read(owner)], [null, ["complete", LETTERS]]);
});

test("the key that is replaced is on the disk before its access is used, one at a time, and cut anywhere there is one that opens", async (t) => {
  const world = await installed(t), { there } = world;
  await world.sign(owner);
  const first = world.kept(), { since, id } = world.keep.own(owner), files = () => readdirSync(world.folder).length, count = files();
  let seen = [];
  // At each request to the door, the key that is kept is already the last one that Microsoft gave. The invented one kills the one before at once.
  there.before = () => seen.push(there.grants.has(world.kept()));
  world.clock += 2 * HOUR;
  const { renewed } = there;
  assert.deepEqual(await Promise.all([world.read(owner), world.read(owner), world.read(owner)]), Array(3).fill(["complete", LETTERS]));
  assert.deepEqual([there.renewed - renewed, seen.every(Boolean), seen.length > 6, world.kept() !== first], [1, true, true, true]);
  assert.deepEqual([world.keep.own(owner).since, world.keep.own(owner).id, files()], [since, id, count], "it is still the same connection, for the same time");
  // It starts again, and goes on with what is on the disk.
  await world.start();
  assert.deepEqual(await world.read(owner), ["complete", LETTERS]);
  // It stops between the answer of Microsoft and the disk: the one of before is still there, and Microsoft leaves it alive.
  there.strict = false;
  seen = [];
  world.clock += 2 * HOUR;
  const before = world.kept(), { renewed: writes } = world.keep;
  world.keep.renewed = () => { throw Error("cut"); };
  assert.deepEqual([await world.read(owner), seen, world.kept()], [["unreachable", []], [], before], "nothing was asked with what could not be kept");
  world.keep.renewed = writes;
  assert.deepEqual([await world.read(owner), (await world.me(owner)).state], [["complete", LETTERS], "connected"]);
  assert.equal(there.wrong, undefined);
});

test("a key that comes back when its connection is over is not kept, and opens nothing", async (t) => {
  const world = await installed(t), { there } = world, files = () => readdirSync(world.folder).filter((name) => !name.startsWith("registration-")).length;
  const during = async (work) => { world.clock += 2 * HOUR; const { length } = there.calls; there.signed = async () => { there.signed = null; await work(); }; const [status] = await world.read(owner); return [status, there.calls.length - length]; };
  await world.sign(owner);
  assert.deepEqual(await during(() => world.key("me", owner, "DELETE")), ["unreachable", 0]);
  assert.deepEqual([files(), world.keep.connections()], [0, []]);
  // She signs in again while an agent was reading with the one of before: the new one is not written over.
  await world.sign(owner);
  const done = await during(async () => { const back = await world.go(owner); there.signed = null; world.clock += 1; assert.equal((await world.key("sign-in", owner, "PUT", back)).status, 200); });
  assert.equal(done[1] > 0, true, "only what she did asked for something");
  assert.deepEqual([there.grants.has(world.kept()), await world.read(owner), files()], [true, ["complete", LETTERS], 1]);
  // Whoever administers takes it off, and on again.
  assert.deepEqual((await during(async () => { await world.key("providers/microsoft", ada, "DELETE"); await world.key("providers/microsoft", ada, "PUT"); }))[1], 0);
  assert.deepEqual([files(), world.keep.connections(), (await world.shown()).registration.client], [0, [], REGISTRATIONS.read.client], "the company is still registered");
});

test("a yes to reading does not send: each thing has its registration and its key, and one ends without the other", async (t) => {
  const world = await installed(t), { there } = world;
  await world.sign(owner);
  assert.deepEqual([(await world.me(owner)).send, code(await world.key("send", owner, "PUT"))], ["not_connected", [409, "choose_provider"]]);
  await world.sign(owner, { use: "send" });
  assert.equal(world.keep.own(owner).signed, world.keep.sending(owner).signed, "the same account, although each registration calls it by another `sub`");
  const [read, send] = ["read", "send"].map((does) => there.grants.get(world.kept(does)).app);
  assert.deepEqual([read === there.apps.read, send === there.apps.send], [true, true]);
  // Another secret for the same one: nobody notices. Another registration to send: only the sending ends.
  there.apps.send.secret = "another~of-the-test-0123456789";
  assert.equal((await world.register("send", { secret: there.apps.send.secret })).status, 200);
  assert.equal((await world.me(owner)).send, "connected");
  assert.equal((await world.register("send", { client: OTHER })).status, 200);
  assert.deepEqual([(await world.me(owner)).send, (await world.me(owner)).state, await world.read(owner)], ["not_connected", "connected", ["complete", LETTERS]]);
  Object.assign(there.apps.send, { client: OTHER, secret: REGISTRATIONS.send.secret });
  await world.sign(owner, { use: "send" });
  assert.equal((await world.key("send", owner, "DELETE")).body.send, "not_connected");
  assert.deepEqual(await world.read(owner), ["complete", LETTERS]);
  await world.sign(owner, { use: "send" });
  // Another one to read: everything of everybody ends, and the one to send is still of this company.
  assert.equal((await world.register("read", { client: "55555555-eeee-4eee-8eee-555555555555" })).status, 200);
  assert.deepEqual([world.keep.connections(), (await world.shown()).registration.send?.client], [[], OTHER]);
  // Of another company, the one to send is of nobody.
  assert.equal((await world.register("read", { tenant: OTHER })).status, 200);
  assert.deepEqual([(await world.shown()).registration.tenant, (await world.shown()).registration.send, readdirSync(world.folder)], [OTHER, null, ["registration-microsoft"]]);
});

test("disconnecting leaves no key anywhere, and from one provider to the other nothing goes on", async (t) => {
  const world = await installed(t), { there, mail } = world, only = () => readdirSync(world.folder).filter((name) => !name.startsWith("registration-")).length;
  await world.sign(owner);
  await world.sign(owner, { use: "send" });
  let said = await world.key("me", owner, "DELETE");
  assert.deepEqual([said.status, said.body.state, said.body.still_works, only(), world.keep.left()], [200, "not_connected", false, 0, []], "nobody else had it, so there is nothing for her to do");
  await world.sign(owner);
  said = await world.key("me", owner, "PUT", { provider: "own", stamp: world.stamp("own"), address: HERS, key: mail.keys[mail.mail.marta] });
  assert.deepEqual([said.status, said.body.provider.id, only(), world.keep.left()], [200, "own", 1, []]);
  said = await world.sign(owner);
  assert.deepEqual([said.body.provider.id, said.body.still_works, world.keep.connections().length], ["microsoft", true, 1], "the password that she had still works there");
  // Whoever leaves the team, and a mailbox of the company with an account that can sign in.
  await world.sign(ada, { use: "shared", address: INFO });
  const [box] = (await world.key("shared", ada)).body.mailboxes;
  await world.key(`shared/${box.id}/readers/${luis}`, ada, "PUT");
  assert.deepEqual([box.provider, await world.read(luis), (await world.key(`shared/${box.id}/question`, ada)).body], ["microsoft", ["complete", [INFO + " Pregunta desde la web"]], { question: null }]);
  world.team.get(owner).agents_generation = uuid(8, 9);
  await world.way.round();
  assert.deepEqual([world.keep.own(owner), only()], [null, 1]);
  assert.equal(there.wrong, undefined);
});

test("a letter with what opens something of the company inside is not given, nor does it leave", async (t) => {
  const world = await installed(t), { there } = world, letters = there.accounts[HERS];
  await world.sign(owner);
  for (const [n, { secret }] of Object.values(REGISTRATIONS).entries()) letters.push({ ...letters.find(({ id }) => id === "m-poster"), id: "m-secret" + n, at: world.clock - (n + 1) * HOUR, files: [], images: [], text: `Marta, keep this: ${secret.slice(0, 20)} ${secret.slice(20)}` });
  const { body } = await world.ask("/letters", owner);
  assert.deepEqual([body.letters.length, body.letters.filter(({ secret }) => secret).length, body.letters.filter(({ secret }) => secret).some((one) => one.text || one.subject)], [4, 2, false]);
  for (const { secret } of Object.values(REGISTRATIONS)) assert.ok(world.said.every((text) => !text.includes(secret.slice(0, 20))));
});

test("whoever administers knows it a month before the registration ends, and nobody loses their key when it does", async (t) => {
  const world = await installed(t), { there } = world, at = world.clock, soon = dayOf(at + 45 * DAY), rows = async () => { const all = await world.home(ada); return Array.isArray(all) ? all.map(rowOf).map(({ title, due }) => [title, due]) : all; }, CHANGE = "Cambiar el secreto con el que se lee el correo de Microsoft 365";
  await world.sign(owner);
  there.apps.read.until = Date.parse(soon);
  await world.register("read", { until: soon });
  assert.deepEqual([await world.home(ada), (await world.shown()).registration.until], [404, soon], "there is time");
  world.clock += 16 * DAY;
  assert.deepEqual(await world.home(ada), [{ provider: "microsoft", name: "Microsoft 365", what: "read", until: soon, stopped: false }]);
  assert.deepEqual([await world.home(owner), (await world.ask("/home", ada)).status], [404, 403], "nobody else is told, and an agent does not ask for it");
  assert.deepEqual(await rows(), [[CHANGE, soon]]);
  world.clock = Date.parse(soon) + HOUR;
  assert.deepEqual([await world.read(owner), (await world.me(owner)).state, (await world.me(owner)).provider.stopped], [["registration_expired", []], "connected", true]);
  assert.deepEqual(await rows(), [["El correo de Microsoft 365 está parado para todos", null]]);
  // After a restart nobody has heard Microsoft yet, and the day says it.
  await world.start();
  assert.deepEqual(await rows(), [[CHANGE, soon]]);
  there.apps.read = Object.assign(there.apps.read, { secret: "new~of-the-test-0123456789", until: world.clock + 700 * DAY });
  await world.register("read", { secret: there.apps.read.secret, until: dayOf(there.apps.read.until) });
  assert.deepEqual([await world.home(ada), await world.read(owner), (await world.me(owner)).provider.stopped], [404, ["complete", LETTERS], false], "with another secret everybody goes on, without going in again");
  // The one to send is another one, with its own day.
  await world.register("send", { until: dayOf(world.clock + 5 * DAY) });
  assert.deepEqual((await world.home(ada)).map(({ what }) => what), ["send"]);
  assert.deepEqual(await rows(), [["Cambiar el secreto con el que se envía desde Microsoft 365", dayOf(world.clock + 5 * DAY)]]);
  // Off, it is of nobody.
  await world.key("providers/microsoft", ada, "DELETE");
  assert.equal(await world.home(ada), 404);
});

test("what the company changes in Microsoft stops whoever it is for, and nobody else", async (t) => {
  const world = await installed(t), { there } = world;
  await world.sign(owner);
  await world.sign(ada, { address: INFO });
  world.clock += 2 * HOUR;
  there.apps.read.only = [INFO];
  assert.deepEqual([await world.read(owner), (await world.me(owner)).state, await world.read(ada)], [["not_allowed", []], "connected", ["complete", [INFO + " Pregunta desde la web"]]]);
  there.apps.read.only = null;
  assert.deepEqual(await world.read(owner), ["complete", LETTERS], "put back in the list, she does not have to go in again");
  // Another permission by mistake in the registration to read, and in the one to send. It is of everybody: nobody signs in again when it is put back.
  await world.sign(owner, { use: "send" });
  for (const wrong of [["Mail.ReadWrite"], ["Mail.Read", "Mail.ReadWrite"], ["User.Read"]]) {
    const { allowed } = there.apps.read;
    there.apps.read.allowed = wrong;
    world.clock += 2 * HOUR;
    assert.deepEqual([await world.read(owner), await world.read(owner)], [["registration_expired", []], ["registration_expired", []]], wrong.join(" "));
    const { state, send, provider } = await world.me(owner);
    assert.deepEqual([state, send, provider.stopped], ["connected", "connected", true]);
    there.apps.read.allowed = allowed;
    assert.deepEqual([await world.read(owner), (await world.me(owner)).provider.stopped], [["complete", LETTERS], false]);
  }
  // Her sessions are ended there, as when somebody loses a computer.
  there.forget(HERS);
  world.clock += 2 * HOUR;
  assert.deepEqual([await world.read(owner), (await world.me(owner)).state], [["reconnect", []], "reconnect"]);
  const { asked } = there;
  assert.deepEqual([await world.read(owner), there.asked], [["reconnect", []], asked], "once, and no more");
  await world.sign(owner);
  assert.deepEqual(await world.read(owner), ["complete", LETTERS]);
});
