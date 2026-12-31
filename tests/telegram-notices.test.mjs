// A notice in Telegram (docs/contracts/oiksys-telegram-v1.md, section 4): the portal, with a way out that answers what the test says. The way out itself is in
// tests/telegram-way-out.test.mjs.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import test from "node:test";
import { writeSite } from "../test-support/just-installed.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const dir = await tempDir(test, "telegram-notices-"), API = "https://api.telegram.example.test", PAGE = "https://t.example.test";
await writeSite(dir, { applications: ["telegram"], outside: { telegram: API }, signIn: { telegram: [PAGE, API] } });
process.env.OIKSYS_INSTALLATION_DIR = dir;
const { company } = await import("../test-support/context-company.mjs"), { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs");

const [ASKER, READER, OTHER] = Array.from({ length: 3 }, () => randomUUID()), names = { [ASKER]: "Lucía Roble", [READER]: "Mateo Lino", [OTHER]: "Pilar Costa" };
const MINE = "/api/bff/v1/work-notices", ALL = "/api/bff/v1/requests", NOTICE = "http://gateway-telegram:8080/internal/notice", PROGRAM = "agent_program.telegram", CONFIG = "/api/admin/config";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: { telegram: ["team"] } });

async function agency(t) {
  const letters = [], notices = [], way = { say: { sent: true } };
  const fetchImpl = async (url, given) => {
    if (url !== NOTICE) throw Error("nobody accepted " + url);
    const [, claims] = given.headers["X-Oiksys-Identity"].split(".").map((one, n) => (n < 2 ? JSON.parse(Buffer.from(one, "base64url")) : one));
    notices.push([given.method, claims.sub]);
    assert.deepEqual([claims.iss, claims.aud, claims.exp - claims.iat, given.body, given.redirect], [IDENTITY_ISSUER, "telegram", 15, undefined, "error"]);
    if (way.say instanceof Error) throw way.say;
    return new Response(JSON.stringify(way.say), { status: way.status ?? 200, headers: { "content-type": "application/json" } });
  };
  const f = await company(t, { names, roles: { [READER]: "member", [OTHER]: "member" }, signer, fetchImpl, accountsGateway: { notices: true, async send(...one) { letters.push(one[1].email); return { retry: false }; } } });
  const { db, clock, as, server: { notices: sender } } = f, client = await f.client("Café del Sol");
  const verify = (id, mail = id.slice(0, 8) + "@alameda.test") => db.run("UPDATE oiksys_identities SET email=$2,email_verified_at=$3,last_seen=$4 WHERE user_id=$1", [id, mail, mail && clock.now, clock.now]);
  for (const id of [ASKER, READER]) { await verify(id); }
  for (const id of [ASKER, READER, OTHER]) await f.give(id, client, "clientes.leer", "context.leer", "context.editar", "context.confirmar");
  /** Telegram, for a person: `*`, or taken away. */
  const permit = (id, on = true) => db.run(`INSERT INTO permisos_persona VALUES ($1,'telegram','leer',$2,$3,0) ON CONFLICT (user_id, app, action) DO UPDATE SET clients=excluded.clients`, [id, on ? '"*"' : "[]", ASKER]);
  const ask = async () => { const id = randomUUID(), { status, body } = await as(ASKER, "PUT", ALL + "/" + id, { client_id: client, area: "member", question: "¿Sale el jueves?", about: null }); assert.equal(status, 200, JSON.stringify(body)); return id; };
  const drain = async (minutes = 10) => { clock.now += minutes * 60_000; await sender.drain(); };
  const program = async (on) => { const { version } = (await as(ASKER, "GET", CONFIG)).body, said = await as(ASKER, "PUT", CONFIG, { version, values: { [PROGRAM]: on } }); assert.equal(said.status, 200, JSON.stringify(said.body)); };
  return { ...f, letters, notices, way, verify, permit, ask, drain, program, sender, address: READER.slice(0, 8) + "@alameda.test" };
}

test("Only whoever may have Telegram is offered it, and a choice keeps what the other one said", { timeout: 60_000 }, async (t) => {
  const f = await agency(t), get = async (id = READER) => (await f.as(id, "GET", MINE)).body, put = (body, id = READER) => f.as(id, "PUT", MINE, body);
  assert.deepEqual(await get(), { enabled: true });
  assert.equal((await put({ enabled: true, way: "telegram" })).status, 403);
  await f.permit(READER);
  assert.deepEqual(await get(), { enabled: true, way: "mail", telegram: "on", mail: true });
  assert.deepEqual((await put({ enabled: true, way: "telegram" })).body, { enabled: true, way: "telegram", telegram: "on", mail: true });
  for (const wrong of [{ enabled: false, way: "telegram" }, { enabled: true, way: "whatsapp" }, { way: "telegram" }, { enabled: true, way: "mail", person: OTHER }]) assert.equal((await put(wrong)).status, 400);
  // As the version before writes it: it turns them off and on, and where is still what they said.
  await put({ enabled: false });
  assert.deepEqual((await put({ enabled: true })).body, { enabled: true, way: "telegram", telegram: "on", mail: true });
  await f.program(false);
  assert.equal((await get()).telegram, "off");
  await f.permit(READER, false);
  assert.deepEqual(await get(), { enabled: true }, "their choice stays, and it is not shown");
  await f.permit(READER);
  assert.equal((await get()).way, "telegram");
  assert.deepEqual(await get(ASKER), { enabled: true });
});

test("After its ten minutes the notice goes once by the way that its person chose", { timeout: 60_000 }, async (t) => {
  const f = await agency(t);
  await f.permit(READER);
  await f.ask();
  await f.drain(9);
  // Changing where does not lose what was already waiting.
  await f.as(READER, "PUT", MINE, { enabled: true, way: "telegram" });
  await Promise.all([f.drain(1), f.sender.drain()]);
  await f.drain(30);
  assert.deepEqual([f.notices, f.letters], [[["POST", READER]], []]);
  await f.as(READER, "PUT", MINE, { enabled: true, way: "mail" });
  await f.drain(1);
  assert.deepEqual(f.letters, [], "and it does not come again by the other");
  await f.ask();
  await f.drain();
  assert.deepEqual([f.notices.length, f.letters], [1, [f.address]]);
});

test("What surely did not leave goes by mail in the same attempt or waits, and what nobody knows is never sent again", { timeout: 60_000 }, async (t) => {
  const f = await agency(t);
  await f.permit(READER);
  await f.as(READER, "PUT", MINE, { enabled: true, way: "telegram" });
  const one = async (say, status) => { Object.assign(f.way, { say, status }); f.notices.length = f.letters.length = 0; await f.ask(); await f.drain(); };
  await one({ mail: true });
  assert.deepEqual([f.notices.length, f.letters], [1, [f.address]]);
  await one({ retry: true });
  assert.deepEqual([f.notices.length, f.letters], [1, []]);
  for (const minutes of [2, 5, 15, 15]) await f.drain(minutes);
  assert.deepEqual([f.notices.length, f.letters], [4, [f.address]], "after 2, 5 and 15 minutes, and then by mail, once");
  await f.drain(30);
  assert.deepEqual([f.notices.length, f.letters.length], [4, 1]);
  for (const [say, status] of [[Error("cut"), 200], [{ error: { code: "unknown" } }, 503], [{ sent: true }, 500], [{ sent: "yes" }, 200], [{ sent: true, mail: true }, 200], [null, 200]]) {
    await one(say, status);
    await f.drain(20);
    assert.deepEqual([f.notices.length, f.letters], [1, []], JSON.stringify(say));
  }
});

test("Turned off for everybody, or without the permission, the notice goes by mail and nobody asks the bot", { timeout: 60_000 }, async (t) => {
  const f = await agency(t), choose = (id) => f.as(id, "PUT", MINE, { enabled: true, way: "telegram" });
  await f.permit(READER);
  await choose(READER);
  await f.program(false);
  await f.ask();
  await f.drain();
  assert.deepEqual([f.notices, f.letters], [[], [f.address]]);
  await f.program(true);
  await f.permit(READER, false);
  await f.ask();
  await f.drain();
  assert.deepEqual([f.notices, f.letters], [[], [f.address, f.address]]);
  // Whoever has no verified address gets them there and nowhere else.
  await f.permit(OTHER);
  await f.verify(OTHER, null);
  await f.ask();
  await f.drain();
  assert.deepEqual(f.notices, []);
  await choose(OTHER);
  await f.ask();
  await f.drain();
  assert.deepEqual(f.notices, [["POST", OTHER]]);
  assert.deepEqual((await f.as(OTHER, "GET", MINE)).body, { enabled: true, way: "telegram", telegram: "on", mail: false }, "what does not reach their Telegram goes nowhere, and the page says it");
  f.way.say = { mail: true };
  const before = f.letters.length;
  await f.as(READER, "PUT", MINE, { enabled: false });
  await f.ask();
  await f.drain();
  assert.deepEqual([f.notices.length, f.letters.length], [2, before]);
  // Whoever leaves has none.
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [OTHER]);
  await f.ask();
  await f.drain();
  assert.equal(f.notices.length, 2);
});
