// What changes, ends or does not answer while Microsoft is being asked, in the real way out of the mail (docs/contracts/oiksys-mail-v1.md): the faults that the reviews of the two providers with a
// page of their own found. The invented company is the one of mail-microsoft-company.test.mjs.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPLY, WRITE } from "../deploy/server/mail-out/mail-out.mjs";
import { REGISTRATIONS } from "../test-support/invented-microsoft.mjs";
import { ada, HERS, HIS, HOUR, INFO, installed, luis, OTHER, owner } from "../test-support/way-out-with-microsoft.mjs";

const pause = (ms) => new Promise((go) => setTimeout(go, ms)), code = ({ status, body }) => [status, body.error?.code], part = ({ status, body }) => [status, body.error?.part], INES = "ines@obrador.example";
/** Something that waits until it is said. */
const held = () => { let free; const wait = new Promise((go) => { free = go; }); return { wait, free }; };
const poster = async (world) => (await world.ask("/letters", owner)).body.letters.find(({ subject }) => subject === "El cartel de Reyes").ref;

test("whoever does not administer any more when Microsoft answers connects no mailbox of the company", async (t) => {
  const world = await installed(t), { there } = world, back = await world.go(ada, { use: "shared", address: INFO, as: INFO });
  there.signed = () => { there.signed = null; world.administers.delete(ada); };
  assert.deepEqual(code(await world.key("sign-in", ada, "PUT", back)), [403, "forbidden"]);
  assert.deepEqual(world.keep.connections(), []);
  world.administers.add(ada);
  assert.equal((await world.sign(ada, { use: "shared", address: INFO, as: INFO })).status, 200);
});

test("all the waits together are less than what the gateway allows, and what is told as not done is not done", async (t) => {
  const world = await installed(t, { times: { portal: 300, connect: 1000, whole: 1500 } }), { there } = world, back = await world.go(owner), began = performance.now();
  // Neither of the two is too slow by itself.
  there.signed = () => pause(900);
  assert.deepEqual(code(await world.key("sign-in", owner, "PUT", back)), [503, "outside_unavailable"]);
  assert.ok(performance.now() - began < 1500, String(performance.now() - began));
  await pause(900);
  assert.deepEqual(world.keep.connections(), []);
});

test("a registration that does not open ends what was connected, when there is another one", async (t) => {
  const world = await installed(t), { there } = world;
  await world.both();
  writeFileSync(join(world.folder, "registration-microsoft"), "x".repeat(60));
  assert.deepEqual([await world.read(owner), (await world.shown()).registration], [["registration_expired", []], null]);
  there.apps.read.client = OTHER;
  assert.equal((await world.register("read", { client: OTHER })).status, 200);
  assert.deepEqual([world.keep.connections(), (await world.me(owner)).state], [[], "not_connected"], "she reads that she has to connect it, and not that it is stopped");
  assert.equal((await world.sign(owner)).status, 200);
});

test("an identifier is the same one in capitals, and a word is not a secret", async (t) => {
  const world = await installed(t, { registered: [] }), { there } = world, CLIENT = REGISTRATIONS.read.client.toUpperCase();
  for (const secret of ["cartel", "short-as-this"]) assert.deepEqual(part(await world.register("read", { secret })), [422, "secret"]);
  assert.equal((await world.register("read", { client: CLIENT, tenant: REGISTRATIONS.read.tenant.toUpperCase() })).status, 200);
  assert.equal((await world.sign(owner)).status, 200);
  assert.deepEqual(part(await world.register("send", { client: CLIENT })), [422, "same"]);
  there.apps.read.secret = "new~of-the-test-0123456789";
  assert.equal((await world.register("read", { client: CLIENT, secret: there.apps.read.secret })).status, 200);
  world.clock += 2 * HOUR;
  assert.equal((await world.read(owner))[0], "complete", "with another secret nobody is disconnected");
});

test("what is wrong in the key of one person is not told as stopped for everybody", async (t) => {
  const world = await installed(t), { there } = world, wide = new Set([HIS]);
  there.signed = (said) => { if (said[0] === 200 && wide.has(there.grants.get(said[1].refresh_token)?.account)) said[1].scope += " https://graph.microsoft.com/Mail.Send"; };
  const told = async () => [(await world.me(owner)).provider.stopped, await world.home(ada)], again = () => { world.clock += 2 * HOUR; };
  wide.clear();
  await world.sign(owner);
  await world.sign(luis, { address: HIS });
  wide.add(HIS);
  again();
  for (let n = 0; n < 2; n++) assert.deepEqual([(await world.read(luis))[0], ...await told()], ["registration_expired", false, 404]);
  assert.equal((await world.read(owner))[0], "complete");
  // The one of somebody else says it too: it is the registration.
  wide.add(HERS);
  again();
  assert.equal((await world.read(luis))[0], "registration_expired");
  assert.equal((await world.read(owner))[0], "registration_expired");
  assert.deepEqual([(await told())[0], (await world.home(ada)).map(({ what, stopped }) => [what, stopped])], [true, [["read", true]]]);
  wide.clear();
  assert.equal((await world.read(owner))[0], "complete");
  assert.deepEqual(await told(), [false, 404]);
  // With nobody else to compare with, it is said at once.
  await world.key("me", luis, "DELETE");
  wide.add(HERS);
  again();
  assert.equal((await world.read(owner))[0], "registration_expired");
  assert.equal((await told())[0], true);
});

test("the questions of one person that Microsoft does not answer leave places for the others", async (t) => {
  const world = await installed(t, { times: { read: 2500 } }), { there } = world, { wait, free } = held();
  await world.sign(owner);
  await world.sign(ada, { address: INFO, as: INFO });
  assert.equal((await world.password(luis, HIS)).status, 200);
  world.clock += 2 * HOUR;
  await world.read(ada);
  there.signed = () => wait;
  // The access of Ada is still good, and hers do not need another one.
  const asked = Array.from({ length: 14 }, () => world.read(owner));
  await pause(300);
  const began = performance.now();
  assert.deepEqual((await Promise.all([luis, ada].map((who) => world.read(who)))).map(([status]) => status), ["complete", "complete"]);
  assert.ok(performance.now() - began < 1500, "at once, and not when the others give up");
  free();
  await Promise.all(asked);
});

test("an access that ends in the middle of a read is asked for again once", async (t) => {
  const world = await installed(t), { there } = world;
  await world.sign(owner);
  let n = 0;
  const { asked } = there;
  there.before = () => { if (++n === 2) there.tired(); };
  assert.deepEqual([(await world.read(owner))[0], there.asked - asked], ["complete", 1]);
  there.before = null;
  there.faults.letter = [401, "InvalidAuthenticationToken"];
  assert.deepEqual([(await world.read(owner))[0], there.asked - asked], ["not_allowed", 2], "one more and no other");
});

test("of two different answers to one letter the second one leaves if the first one did not, and only then", async (t) => {
  const world = await installed(t), { there } = world;
  await world.both();
  const seal = await world.prepare(owner, REPLY, { ref: await poster(world) }), both = () => Promise.all(["Uno", "Dos"].map((text) => world.submit(owner, seal, text)));
  there.before = (method) => (method === "POST" ? pause(150) : null);
  there.faults.sendMail = () => { delete there.faults.sendMail; return [429, { error: { code: "ApplicationThrottled" } }]; };
  assert.deepEqual([(await both()).sort(), there.sent.length], [["409 unavailable", "done"], 1]);
  world.db.exec("DELETE FROM submissions");
  assert.deepEqual([(await both()).sort(), there.sent.length], [["409 answered", "done"], 2]);
});

test("a letter that waits for its place at the door is asked about when it has it", async (t) => {
  const world = await installed(t), { there } = world, { wait, free } = held();
  await world.both();
  const seal = await world.prepare(owner, WRITE, { to: INES });
  let hung = 0, asked = 0;
  there.before = (method, path) => { if (method === "GET" && path.includes("/me/messages/")) { hung++; return wait; } };
  world.asked = () => { asked++; };
  const reads = [0, 1, 2].map(() => world.read(owner));
  while (hung < 4) await pause(20);
  const going = world.submit(owner, seal, "Hola, Inés.");
  await pause(400);
  assert.deepEqual([asked, world.db.prepare("SELECT * FROM submissions").all()], [1, []], "nothing is written down while it waits");
  world.approvals.clear();
  free();
  assert.deepEqual([await going, there.sent], ["403 forbidden", []]);
  await Promise.all(reads);
});

test("neither of her two keys leaves inside a letter", async (t) => {
  const world = await installed(t), { there } = world;
  await world.both();
  const letter = await world.prepare(owner, WRITE, { to: INES }), reply = await world.prepare(owner, REPLY, { ref: await poster(world) });
  for (const does of ["read", "send"]) {
    const text = "Mira: " + world.kept(does);
    assert.deepEqual([await world.submit(owner, letter, text), await world.submit(owner, reply, text)], ["409 has_key", "409 cannot_reply"], does);
  }
  assert.deepEqual(there.sent, []);
  assert.equal(await world.submit(owner, letter, "Hola, Inés."), "done");
});
