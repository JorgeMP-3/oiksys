// The way out of the mail and the keys it uses (docs/contracts/oiksys-mail-v1.md): the real program against a real IMAP server with encryption,
// with an invented portal and three invented mailboxes: the one of Marta, the one of Luis, who works with her, and `info`, of the company.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { imap } from "../deploy/server/mail-out/imap.mjs";
import { openKeep, YEAR } from "../deploy/server/mail-out/keep.mjs";
import { holds, isFrom, readable, senderCheck } from "../deploy/server/mail-out/letter.mjs";
import { mailOut, READS } from "../deploy/server/mail-out/mail-out.mjs";
import { stampOf } from "../deploy/server/mail-out/providers.mjs";
import { inventedMail, ORDERS } from "../test-support/invented-mailbox.mjs";
import { providersFor } from "../test-support/invented-providers.mjs";
import { listening, uuid } from "../test-support/invented-plane.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const [owner, luis, ada, guest] = [1, 2, 3, 4].map((n) => uuid(1, n)), ORIGIN = "https://portal.example.test", CREDENTIAL = "5".repeat(80);
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), other = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
const API = "/api/buzon/_key/";

function passFor(person, at, more = {}, key = privateKey) {
  const seconds = Math.floor(at / 1000), claims = { sub: person, aud: "mail", iss: ORIGIN, iat: seconds, nbf: seconds, exp: seconds + 15, member_type: "team", authorization_version: "v1", jti: randomUUID(), email: null, email_verified: false, ...more };
  const text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt" }, claims].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), key).toString("base64url");
}
const byAgent = { canal: "agent", operation: READS, connection_id: uuid(7, 1) };

/** The way out of the mail of an invented company. `world.who` is the one asked about: it is the portal who says it. */
async function installed(t, { look, times, keys, others } = {}) {
  const mail = await inventedMail({ keys }), world = { mail, clock: Date.now(), who: "Luis", asked: [], team: new Map([owner, luis, ada].map((id, n) => [id, { member_type: "team", role: id === ada ? "admin" : "member", permisos: { mail: { leer: "*" } }, agents_generation: uuid(8, n + 1), email: id === ada ? null : (n ? "luis" : "marta") + "@tejado.test" }])) };
  t.after(() => mail.stop());
  world.team.set(guest, { member_type: "client", role: null, permisos: {}, agents_generation: uuid(8, 9) });
  const portal = await listening(t, createServer(async (req, res) => {
    const say = (body, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    world.asked.push(req.url);
    const wrong = await world.portal?.(req.url);
    if (wrong) return say({ error: {} }, wrong);
    if (req.url === "/identity/v1/me") {
      const { sub, authorization_version } = JSON.parse(Buffer.from(req.headers["x-oiksys-identity"].split(".")[1], "base64url")), one = world.team.get(sub);
      return Object.keys(one.permisos).length ? say({ user: { id: sub, member_type: one.member_type }, authorization_version, agents_generation: one.agents_generation, capabilities: { manage_people: one.role === "admin" }, input: { who: world.who } }) : say({ error: {} }, 403);
    }
    assert.equal(req.headers.authorization, "Bearer " + CREDENTIAL);
    const person = req.url.split("/").at(-1);
    return say({ schema_version: "oiksys.permisos.v1", user_id: person, ...world.team.get(person) ?? { member_type: null, role: null, permisos: {}, agents_generation: null }, manage_people: world.team.get(person)?.role === "admin" });
  }));
  world.folder = await tempDir(t, "mail-");
  world.db = new DatabaseSync(":memory:");
  world.start = async ({ credential = CREDENTIAL, tie = mail.address, others: these = others } = {}) => {
    const providers = providersFor(mail, { look, ...these }).map((one) => (one.id === "own" ? { ...one, tie } : one));
    world.stamp = stampOf(providers[0]);
    world.keep = openKeep({ folder: world.folder, db: world.db, credential, providers, now: () => world.clock });
    world.way = mailOut({ application: "mail", path: "buzon", issuer: ORIGIN, jwk, credential: CREDENTIAL, program: "Correo", steps: ["Crea una clave.", "Cópiala."], providers, keep: world.keep, base: portal + "/", times });
    world.own = await listening(t, createServer(world.way));
  };
  await world.start();
  world.ask = async (path, { person = owner, method = "GET", body, pass = passFor(person, world.clock, path.includes("/_key/") ? { aud: "clave:mail" } : byAgent), signal } = {}) => {
    const response = await fetch(world.own + path, { method, redirect: "manual", signal, headers: { "x-oiksys-identity": pass }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }), text = await response.text();
    return { status: response.status, headers: response.headers, text, body: response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
  };
  world.connect = (person, address, key = mail.keys[address], provider = "own") => world.ask(API + "me", { person, method: "PUT", body: { provider, stamp: world.stamp, address, key } });
  world.ready = async () => { const done = await world.connect(owner, mail.mail.marta); assert.equal(done.status, 200, done.text); return done.body; };
  world.read = async (who = "Luis", person = owner, more = {}) => { world.who = who; const { status, body, text } = await world.ask("/letters", { person, ...more }); assert.equal(status, 200, text); return body; };
  world.share = async (address = mail.mail.info, readers = []) => {
    const done = await world.ask(API + "shared", { person: ada, method: "PUT", body: { provider: "own", stamp: world.stamp, address, key: mail.keys[address] } }), box = done.body?.mailboxes?.find((one) => one.address === address);
    assert.equal(done.status, 200, done.text);
    for (const id of readers) assert.equal((await world.ask(`${API}shared/${box.id}/readers/${id}`, { person: ada, method: "PUT" })).status, 200);
    return box;
  };
  /** Once the first time that a command arrives, before it is answered. */
  world.before = (command, work) => { let done = false; mail.rule({ on: "command", command, times: 1, when: () => { if (!done) { done = true; work(); } return false; }, delay: 0 }); };
  return world;
}
const subjects = ({ letters }) => letters.map(({ subject }) => subject), code = ({ status, body }) => [status, body?.error?.code];

test("Marta connects her mailbox and her agent reads what Luis has written to her, and the mailbox is as it was", async (t) => {
  const world = await installed(t), before = world.mail.look();
  assert.equal((await world.read()).status, "not_connected", "and not an empty list");
  const first = (await world.ask(API + "me")).body;
  assert.deepEqual([first.state, first.address, first.suggested, first.administers, first.providers[0].limit], ["not_connected", null, "marta@tejado.test", false, "oiksys"]);
  const me = await world.ready();
  assert.deepEqual([me.state, me.address, me.still_works], ["connected", "marta@tejado.test", false]);
  const twice = await world.connect(owner, world.mail.mail.marta);
  assert.deepEqual([twice.status, twice.body.state, twice.body.since, twice.body.still_works, world.keep.left()], [200, "connected", me.since, false, []], "the same key again changes nothing");
  const { status, letters } = await world.read();
  assert.equal(status, "complete");
  assert.deepEqual(letters.map(({ subject, sender_check, signed_by, attachments, mailbox }) => [subject, sender_check, signed_by, attachments, mailbox]), [
    ["Reunión del martes", "unknown", null, [], "marta@tejado.test"], ["El cartel de Reyes", "passed", "panaderia-sol.example", ["cartel-reyes-notas.pdf"], "marta@tejado.test"],
    ["Cambio de cuenta", "unknown", null, [], "marta@tejado.test"]], "the newest first, the one of two hundred days ago is not there, and a forged signature is none");
  assert.match(letters[1].text.body, /abrimos a las 8, no a las 9/);
  assert.ok(letters[0].text.body.includes(ORDERS), "what gives orders goes as it is: it is the reader who is told that somebody from outside wrote it");
  assert.doesNotMatch(JSON.stringify(letters), /INSIDE THE ATTACHMENT|INBOX|"uid"|"message"|a2@panaderia/);
  for (const [who, subject, text] of [["Carmen Núñez", "Fotos del escaparate", /^Hola, Marta\.\n\nLas fotos están listas:\ntres del escaparate\.\n\nCarmen$/], ["iñigo", "Señal de la tienda", /^Mañana pasará el señor/]]) {
    const { letters: [one, ...more] } = await world.read(who);
    assert.deepEqual([one.subject, more.length], [subject, 0]);
    assert.match(one.text.body, text);
  }
  assert.deepEqual(subjects(await world.read("Rosa")), ["Lista segunda", "Lista primera"], "two with the same identifier are two");
  const [long] = (await world.read("Tomás")).letters;
  assert.deepEqual([long.text.truncated, long.text.body.length], [true, 4000]);
  assert.deepEqual(await world.read("Nadie"), { status: "complete", letters: [] });
  assert.deepEqual(world.mail.look(), before, "what was not read is still not read");
});

test("nobody else reads it, and one mailbox is of one person", async (t) => {
  const world = await installed(t), { mail } = world;
  await world.ready();
  assert.equal((await world.read("Luis", luis)).status, "not_connected");
  assert.equal((await world.read("Luis", ada)).status, "not_connected", "not even whoever administers");
  assert.deepEqual(code(await world.connect(luis, mail.mail.marta)), [409, "account_taken"], "also with its true key");
  assert.equal((await world.connect(luis, mail.mail.luis)).status, 200);
  assert.deepEqual(subjects(await world.read("Luis", luis)), ["Solo para Luis Mora"]);
  assert.equal((await world.read("Luis", owner)).letters.length, 3);
  // The reference of a letter is of the person who got it, and says nothing.
  const [{ ref }] = (await world.read("Luis", owner)).letters;
  assert.equal(world.way.refersTo(owner, ref).ref.folder, "INBOX");
  for (const [who, what] of [[luis, ref], [owner, ref.slice(0, -4) + "AAAA"], [owner, "x"]]) assert.throws(() => world.way.refersTo(who, what), { code: "gone" });
});

test("whoever has an address learns that somebody else connected it", async (t) => {
  const world = await installed(t), { mail } = world, taken = async (person = owner, email = "marta@tejado.test") => { world.team.get(person).email = email; return (await world.ask(API + "me", { person })).body.taken; };
  await world.ready();
  assert.equal(await taken(), null, "it is hers and she connected it");
  assert.equal((await world.ask(API + "me", { method: "DELETE" })).status, 200);
  assert.equal(await taken(), null);
  assert.equal((await world.connect(luis, mail.mail.marta)).status, 200, "Luis knows her key");
  assert.deepEqual(await taken(), { address: "marta@tejado.test", by: "person" });
  // An address that nobody has checked, or of another person, says nothing of who connected what.
  assert.equal(await taken(owner, null), null);
  assert.equal(await taken(owner, "ada@tejado.test"), null);
  assert.equal(await taken(luis), null, "nor to the one who connected it");
  // The one of the company says so, but not to whoever reads it.
  await world.share(mail.mail.info, [luis]);
  const info = "info@tejado.test";
  assert.deepEqual([await taken(owner, info), await taken(luis, info)], [{ address: "info@tejado.test", by: "company" }, null]);
});

test("a mailbox of the company is read by whoever was given it, and by nobody else", async (t) => {
  const world = await installed(t), { mail } = world, shared = API + "shared";
  await world.ready();
  const box = await world.share(mail.mail.info, [luis]);
  assert.deepEqual(subjects(await world.read("Luis", luis)), ["Pregunta desde la web"]);
  assert.equal((await world.read("Luis", luis)).letters[0].mailbox, "info@tejado.test");
  assert.equal((await world.read("Luis", owner)).letters.length, 3, "nothing of it for Marta");
  assert.deepEqual((await world.ask(API + "me", { person: luis })).body.shared, [{ address: "info@tejado.test", state: "connected" }]);
  assert.deepEqual((await world.ask(API + "me", { person: owner })).body.shared, []);
  for (const [path, method, body] of [["", "GET"], ["", "PUT", { provider: "own", stamp: world.stamp, address: mail.mail.luis, key: mail.keys[mail.mail.luis] }], [`/${box.id}`, "DELETE"], [`/${box.id}/readers/${owner}`, "PUT"]]) assert.deepEqual(code(await world.ask(shared + path, { person: owner, method, body })), [403, "forbidden"], "only whoever administers");
  // The one of a person is not put in the list of the company, and the one of the company is not taken by a person.
  assert.deepEqual(code(await world.ask(shared, { person: ada, method: "PUT", body: { provider: "own", stamp: world.stamp, address: mail.mail.marta, key: mail.keys[mail.mail.marta] } })), [409, "account_taken"]);
  assert.deepEqual(code(await world.connect(luis, mail.mail.info)), [409, "account_taken"]);
  assert.equal((await world.ask(`${shared}/${box.id}/readers/${guest}`, { person: ada, method: "PUT" })).status, 404, "a guest reads none");
  // With their own and the shared one, both.
  assert.equal((await world.connect(luis, mail.mail.luis)).status, 200);
  assert.deepEqual(subjects(await world.read("Luis", luis)), ["Solo para Luis Mora", "Pregunta desde la web"]);
  assert.equal((await world.ask(`${shared}/${box.id}/readers/${luis}`, { person: ada, method: "DELETE" })).status, 200);
  assert.deepEqual(subjects(await world.read("Luis", luis)), ["Solo para Luis Mora"], "taken from them, it ends at once");
  // Whoever left and came back is another one: it has to be given again.
  await world.ask(`${shared}/${box.id}/readers/${luis}`, { person: ada, method: "PUT" });
  world.team.get(luis).agents_generation = randomUUID();
  assert.equal((await world.read("Luis", luis)).status, "reconnect", "and of their own, that they had, they are not told that they never connected it");
  const gone = (await world.ask(`${shared}/${box.id}`, { person: ada, method: "DELETE" })).body;
  assert.deepEqual([gone.mailboxes, gone.still_works, gone.left.map(({ address }) => address).sort()], [[], true, ["info@tejado.test", "luis@tejado.test"]]);
});

test("the agent never sees the key, and nothing that is kept says it", async (t) => {
  const world = await installed(t), { mail } = world, key = mail.keys[mail.mail.marta];
  mail.box(mail.mail.marta).addMessage("INBOX", { internaldate: new Date(), raw: `From: Correo <avisos@tejado.test>\r\nSubject: Tu clave\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nLa clave de tu buzón es ${key}\r\n` });
  await world.ready();
  const { letters: [letter] } = await world.read("Correo");
  assert.deepEqual([letter.secret, letter.text, letter.subject], [true, undefined, undefined], "a letter with the key inside is not given");
  const files = readdirSync(world.folder), kept = JSON.stringify([world.keep.connections(), world.keep.record(), (await world.ask(API + "me")).body]);
  assert.equal(files.length, 1);
  for (const what of [kept, readFileSync(join(world.folder, files[0]), "latin1")]) assert.ok(!what.includes(key));
  assert.equal(world.keep.keyOf(world.keep.own(owner)), key);
  // With another credential, for another server or moved to another connection, the file is of no use.
  const one = world.keep.own(owner);
  for (const change of [{ credential: "6".repeat(80) }, { tie: "imaps://other.example.test" }]) { await world.start(change); assert.equal(world.keep.keyOf(one), null); assert.equal((await world.read()).status, "reconnect"); }
  await world.start();
  assert.equal(world.keep.keyOf({ ...one, person: luis }), null);
  writeFileSync(join(world.folder, files[0]), "x");
  assert.equal((await world.ask(API + "me")).body.state, "reconnect");
});

/** The ways in which a letter has the key of its owner inside, by name: `[type, encoding, body, subject, the name of what is attached]`. */
const inside = (key) => {
  const b64 = (text) => Buffer.from(text).toString("base64"), page = (text) => ["text/html; charset=utf-8", "8bit", `<html><body><p>Te damos la bienvenida.</p><p>Contraseña: ${text}</p></body></html>`];
  const plain = (text) => ["text/plain; charset=utf-8", "8bit", "Contraseña: " + text], escaped = key.replaceAll("&", "&amp;"), [start, end] = [key.slice(0, 4), key.slice(4)], rest = end.replaceAll("&", "&amp;"), utf8 = (text) => `=?utf-8?B?${b64(text)}?=`;
  return {
    plain: plain(key), "in base64": ["text/plain; charset=utf-8", "base64", b64("Contraseña: " + key)], "in the letters of Windows": ["text/plain; charset=windows-1252", "8bit", Buffer.from("Contraseña: " + key.replace("€", "\x80"), "latin1")],
    "a character that is not seen": plain(start + "\u200b" + end), "another, that no list of controls has": plain(start + "\ufe0f" + end), "in two lines": plain(start + "\r\n" + end), "with its accents apart": plain(key.normalize("NFD")),
    "a page inside a text": plain("<b>" + escaped.replace("-", "&#45;") + "</b>"), "a page": page(`<b>${escaped}</b>`), "a mark inside": page(`${start}<span>${rest}</span>`), "a place to cut": page(`${start}<wbr>${rest}`),
    "letters by number": page([...key].map((one) => `&#${one.codePointAt(0)};`).join("")), "something hidden inside": page(`${start}<i style="display:none">x</i>${rest}`), "in two cells": page(`<table><tr><td>${start}</td><td>${rest}</td></tr></table>`),
    "a page written twice": page(escaped.replaceAll("&", "&amp;")), "after what is given": page("Hola. ".repeat(900) + `${start}<wbr>${rest}`),
    subject: [...plain("Nada."), utf8("Tu clave " + key)], "a subject with what is not seen": [...plain("Nada."), utf8("Tu clave " + start + "\u200b" + end)], "what is attached": [...plain("Nada."), undefined, start + "\u200b" + end + ".pdf"],
  };
};
for (const [what, key] of [["with an &", "Sol&Mar-2026-xk"], ["with an ñ and a €", "Peña-y-Sol-20€"], ["of plain letters", "clave-inventada-marta-1234"], ["as long as a program makes them", "A7".repeat(9) + "-ñ&" + "q3Z".repeat(9)]])
  test(`a key ${what} is not given, however a letter has it inside`, async (t) => {
    const cases = Object.entries(inside(key)), world = await installed(t, { keys: { marta: key }, times: { read: 60_000 } }), box = world.mail.box(world.mail.mail.marta);
    cases.forEach(([, [type, encoding, body, subject, name]], n) => {
      const part = ["Content-Type: " + type, "Content-Transfer-Encoding: " + encoding, "", ""].join("\r\n"), file = name && `--x\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename="=?utf-8?B?${Buffer.from(name).toString("base64")}?="\r\n\r\nx\r\n--x--\r\n`;
      box.addMessage("INBOX", { internaldate: new Date(Date.now() - n * 1000), raw: Buffer.concat([Buffer.from(`From: Avisos <avisos${n}@tejado.test>\r\nMessage-ID: <k${n}@tejado.test>\r\nSubject: ${subject ?? "Bienvenida"}\r\nMIME-Version: 1.0\r\n${file ? "Content-Type: multipart/mixed; boundary=x\r\n\r\n--x\r\n" : ""}${part}`), Buffer.from(body), Buffer.from("\r\n" + (file ?? ""))]) });
      // Another letter after each one, with almost the key: that one is given.
      box.addMessage("INBOX", { internaldate: new Date(Date.now() - n * 1000 - 500), raw: `From: Rosa <rosa${n}@tejado.test>\r\nMessage-ID: <r${n}@tejado.test>\r\nSubject: Pedido\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>Sol &amp; Mar abre en 2026. La clave es otra: ${key.slice(0, 12).replaceAll("&", "&amp;")}</p>` });
    });
    await world.ready();
    const provider = imap({ address: world.mail.address, tls: { ca: world.mail.ca } }), said = {}, expected = {};
    await Promise.all(cases.map(([name], n) => provider.open({ account: world.mail.mail.marta, key, time: 60_000, has: holds(key) }, async ({ search, read }) => {
      for (const [who, held] of [["avisos", true], ["rosa", false]]) {
        const { refs: [ref] } = await search({ who: `${who}${n}@tejado.test`, days: 90, most: 10 });
        const [one, answered] = [await read(ref), await read(ref, true)];
        said[`${name}, ${who}`] = [one.secret === true, answered.secret === true, Object.keys(one).length, one.subject ?? null];
        expected[`${name}, ${who}`] = held ? [true, true, 4, null] : [false, false, 11, "Pedido"];
      }
    })));
    assert.deepEqual(said, expected);
    // And as an agent asks for it, by the whole way out.
    const { letters } = await world.read("avisos");
    assert.equal(letters.length, 10);
    for (const letter of letters) assert.deepEqual([letter.secret, letter.text, letter.subject, letter.from], [true, undefined, undefined, undefined]);
  });

test("only the live call of an agent reads, once for each pass, and it is the portal who says of whom", async (t) => {
  const world = await installed(t);
  await world.ready();
  const now = () => world.clock, bad = [[401, "", "none"], [401, "a.b.c", "nonsense"], [401, passFor(owner, now(), byAgent, other.privateKey), "signed by somebody else"], [401, passFor(owner, now(), { ...byAgent, aud: "plane-tasks" }), "of another application"],
    [401, passFor(owner, now(), { ...byAgent, aud: "clave:mail" }), "of the page"], [401, passFor(owner, now() - 16_000, byAgent), "old"], [401, passFor(owner, now(), { ...byAgent, exp: Math.floor(now() / 1000) + 3600 }), "too long"], [403, passFor(owner, now()), "of a browser"],
    [403, passFor(owner, now(), { ...byAgent, operation: "mail.other@1" }), "for something else"], [403, passFor(owner, now(), { ...byAgent, connection_id: null }), "of no connection"], [403, passFor(owner, now(), { ...byAgent, herramienta: randomUUID() }), "of a tool"], [403, passFor(owner, now(), { ...byAgent, member_type: "client" }), "of a guest"]];
  for (const [status, pass, why] of bad) assert.equal((await world.ask("/letters", { pass })).status, status, why);
  const pass = passFor(owner, now(), byAgent);
  assert.equal((await world.ask("/letters", { pass })).status, 200);
  assert.equal((await world.ask("/letters", { pass })).status, 403, "the same one again");
  for (const [path, method] of [["/letters?who=Carmen", "GET"], ["/letters", "POST"], ["/out/api", "GET"], ["/", "GET"]]) assert.equal((await world.ask(path, { method })).status, 404, method + path);
  // The page does not open for an agent, a tool, a guest or without the permission.
  for (const more of [byAgent, { herramienta: randomUUID() }, { canal: "token_personal" }, { member_type: "client" }]) assert.equal((await world.ask(API + "me", { pass: passFor(owner, now(), { ...more, aud: "clave:mail" }) })).status, 403);
  world.team.get(luis).permisos = {};
  assert.equal((await world.ask(API + "me", { person: luis })).status, 403);
  world.who = " ";
  assert.equal((await world.ask("/letters")).status, 403, "without a who there is nothing to read");
  world.portal = () => 503;
  assert.equal((await world.ask("/letters")).status, 503, "without the portal nobody reads");
});

test("taking the key out, cutting the agents or leaving ends it at once, also in the middle", async (t) => {
  const world = await installed(t);
  await world.ready();
  const gone = (await world.ask(API + "me", { method: "DELETE" })).body;
  assert.deepEqual([gone.state, gone.still_works, readdirSync(world.folder)], ["not_connected", true, []], "it is told that the key still works there");
  assert.equal((await world.read()).status, "not_connected");
  await world.ready();
  // The key is taken out while the letters are being read.
  let taken;
  world.before("UID FETCH", () => { taken = world.ask(API + "me", { method: "DELETE" }); });
  world.mail.rule({ on: "response", command: "UID FETCH", untagged: false, times: 1, delay: 300 });
  const during = await world.read();
  await taken;
  assert.deepEqual([during.status, during.letters], ["reconnect", []]);
  await world.ready();
  // The agents are cut while it reads: what was read is given to nobody.
  world.before("UID FETCH", () => { world.team.get(owner).agents_generation = randomUUID(); });
  assert.deepEqual((await world.read()).letters, []);
  assert.equal(world.keep.own(owner), null, "and the connection of before ends");
  await world.ready();
  world.team.get(owner).permisos = {};
  await world.way.round();
  assert.equal(world.keep.own(owner), null, "whoever may not any more has no key here");
  assert.deepEqual(world.keep.left().map(({ reason }) => reason), ["disconnected", "disconnected", "access_ended", "no_permission"]);
});

test("a round ends what is of nobody and what is a year old, and with a portal that does not answer it takes nothing away", async (t) => {
  const world = await installed(t);
  await world.ready();
  const cut = randomUUID();
  for (const name of [cut, cut + ".new", "registration-later", "registration-google.new"]) writeFileSync(join(world.folder, name), "x");
  world.portal = () => 503;
  await world.way.round();
  assert.ok(world.keep.own(owner), "nobody could be asked");
  assert.deepEqual(readdirSync(world.folder).sort(), [world.keep.own(owner).id, "registration-later"].sort(), "a file that a cut left is taken away, and one that this version does not write stays");
  world.portal = null;
  world.clock += YEAR + 1000;
  assert.equal((await world.read()).status, "reconnect");
  await world.way.round();
  assert.equal(world.keep.own(owner), null);
});

test("a wrong key is tried once and nothing is kept, and a refused one is not tried again", async (t) => {
  const world = await installed(t), { mail } = world, tries = [];
  mail.rule({ on: "command", command: ["LOGIN", "AUTHENTICATE"], when: () => { tries.push(1); return false; }, delay: 0 });
  assert.deepEqual(code(await world.connect(owner, mail.mail.marta, "wrong")), [422, "key_refused"]);
  assert.deepEqual([tries.length, readdirSync(world.folder), world.keep.connections()], [1, [], []]);
  for (const [address, key, said] of [["marta", "x", "invalid_address"], ['"a b"@tejado.test', "x", "invalid_address"], [mail.mail.marta, "", "key_refused"], [mail.mail.marta, "a\r\nb", "key_refused"], [mail.mail.marta, "x".repeat(300), "key_refused"]]) assert.deepEqual(code(await world.connect(owner, address, key)), [422, said]);
  assert.equal(tries.length, 1, "what cannot be a key does not go out");
  await world.ready();
  tries.length = 0;
  // Its owner changes it there.
  mail.server.users[mail.mail.marta].password = "another";
  assert.equal((await world.read()).status, "reconnect");
  assert.equal((await world.read()).status, "reconnect");
  assert.equal(tries.length, 1, "one refusal, and no more tries");
  assert.equal((await world.ask(API + "me")).body.state, "reconnect");
  const again = await world.connect(owner, mail.mail.marta, "another");
  assert.deepEqual([again.body.state, again.body.still_works], ["connected", false]);
  assert.equal((await world.read()).letters.length, 3);
});

test("a server that is slow, breaks or counts again never says that there is nothing", async (t) => {
  const world = await installed(t, { times: { read: 2500 } }), { mail } = world, box = mail.box(mail.mail.marta);
  await world.ready();
  mail.rule({ on: "command", command: ["LOGIN", "AUTHENTICATE"], times: 1, send: "$TAG NO [UNAVAILABLE] Later\r\n" });
  assert.equal((await world.read()).status, "try_later");
  assert.equal((await world.ask(API + "me")).body.state, "connected", "busy is not a refusal");
  mail.rule({ on: "response", command: "UID FETCH", untagged: true, times: 1, truncate: 40 });
  assert.equal((await world.read()).status, "unreachable", "cut half way");
  mail.rule({ on: "command", command: ["UID SEARCH", "SEARCH"], times: 1, drop: true });
  const began = performance.now();
  assert.equal((await world.read()).status, "unreachable", "slow");
  assert.ok(performance.now() - began < 4000);
  mail.rule({ on: "command", command: ["UID SEARCH", "SEARCH"], times: 1, send: "$TAG NO not now\r\n" });
  assert.equal((await world.read()).status, "unreachable");
  // Somebody moves one and deletes another between looking for them and reading them.
  const { uid } = box.listMessages("INBOX").at(-1);
  let fetched = 0;
  mail.rule({ on: "command", command: "UID FETCH", when: () => { if (++fetched === 2) box.expungeMessages("INBOX", [uid]); return false; }, delay: 0 });
  const part = await world.read();
  assert.deepEqual([part.status, subjects(part)], ["incomplete", ["El cartel de Reyes", "Cambio de cuenta"]], "the rest is read, and it says that something is missing");
  box.resetUidValidity("INBOX");
  assert.deepEqual([(await world.read()).status, (await world.read()).letters.length], ["complete", 2], "it counts again from the beginning");
  box.expungeMessages("INBOX", box.listMessages("INBOX").map((one) => one.uid));
  assert.deepEqual(await world.read(), { status: "complete", letters: [] }, "truly empty: this one yes");
});

test("the reference of a letter of before the server counted again is gone", async (t) => {
  const mail = await inventedMail();
  t.after(() => mail.stop());
  const provider = imap({ address: mail.address, tls: { ca: mail.ca } }), open = (work) => provider.open({ account: mail.mail.marta, key: mail.keys[mail.mail.marta], time: 5000 }, work);
  const { refs: [ref] } = await open(({ search }) => search({ who: "Luis", days: 90, most: 10 }));
  assert.equal((await open(({ read }) => read(ref))).subject, "Reunión del martes");
  mail.box(mail.mail.marta).resetUidValidity("INBOX");
  await assert.rejects(open(({ read }) => read(ref)), { code: "gone" });
  await assert.rejects(imap({ address: mail.address }).connect({ account: mail.mail.marta, key: "x", time: 5000 }), { code: "unreachable" }, "with a certificate of nobody known, the key does not leave");
});

test("one who takes everything: twenty in a minute, ten letters each time, and the others go on", async (t) => {
  const world = await installed(t), { mail } = world;
  await world.ready();
  await world.connect(luis, mail.mail.luis);
  for (let n = 0; n < 15; n++) mail.box(mail.mail.marta).addMessage("INBOX", { internaldate: new Date(Date.now() - n * 1000), raw: `From: Pesado <pesado@otra-cosa.example>\r\nSubject: Aviso ${n}\r\n\r\nhola\r\n` });
  world.who = "Pesado";
  const all = await Promise.all(Array.from({ length: 24 }, () => world.ask("/letters"))), said = all.map(({ body }) => body.status);
  assert.deepEqual([said.filter((one) => one === "incomplete").length, said.filter((one) => one === "try_later").length], [20, 4]);
  assert.ok(all.every(({ body }) => body.letters.length <= 10));
  assert.equal((await world.read("Luis", luis)).letters.length, 1);
  world.clock += 60_000;
  assert.equal((await world.read()).status, "complete");
});

test("whose name is it, and what a signature says", () => {
  const luisFerrer = { name: "Luis Ferrer", address: "luis@panaderia-sol.example" };
  for (const who of ["Luis", "luis ferrer", "Ferrer", "LUIS", "Luís", "luis@panaderia-sol.example"]) assert.ok(isFrom(who, luisFerrer), who);
  for (const who of ["Luisa", "Lui", "Luis Mora", "ana@panaderia-sol.example", "", "@", "."]) assert.ok(!isFrom(who, luisFerrer), who);
  const check = (header, address = "luis@panaderia-sol.example") => senderCheck(address, Buffer.from(header), "mail.tejado.test");
  const good = "Authentication-Results: mail.tejado.test; dkim=pass header.d=panaderia-sol.example\r\n";
  assert.deepEqual(check(good), { sender_check: "passed", signed_by: "panaderia-sol.example" });
  assert.equal(check(good, "luis@tienda.panaderia-sol.example").sender_check, "passed", "the ones under a name are of that name");
  for (const [header, address] of [[good.replace("mail.tejado.test", "mail.otra-cosa.example")], [good.replace("panaderia-sol", "otra-cosa")], [good.replace("panaderia-sol.example", "example")], [good, "luis@otra-panaderia-sol.example"], [good, "sin-arroba"], [good.replace("dkim=pass", "dkim=none (dkim=pass)")],
    [good.replace("dkim=pass", 'x="; dkim=pass" dkim=none')], ["Authentication-Results: mail.tejado.test; none\r\n" + good], [""]]) assert.notEqual(check(header, address).sender_check, "passed", header + address);
  assert.equal(check(good.replace("pass", "fail")).sender_check, "failed");
  // Nothing invisible, and nothing that makes a text look like another one.
  assert.equal(readable(Buffer.from("ho\u200bla\u202e \u0007mundo"), { type: "text/plain", charset: "utf-8" }).body, "hola mundo");
});

test("a submission receipt survives process loss, without the body and without allowing a second claim", async t => {
  const folder = await tempDir(t, "submission-"), file = join(folder, "receipts.db"), part = randomUUID();
  const open = () => openKeep({ folder, db: new DatabaseSync(file), credential: CREDENTIAL, providers: [{ id: "own", tie: "imaps://mail.example.test" }] });
  let keep = open();
  assert.ok(keep.claim(part, owner, "<first@example.test>"));
  keep.db.close();
  keep = open();
  assert.equal(keep.outcome(part, owner), "unknown");
  assert.equal(keep.outcome(part, luis), null);
  assert.equal(keep.claim(part, owner, "<other@example.test>"), false);
  keep.accepted(part);
  keep.db.close();
  keep = open();
  assert.equal(keep.outcome(part, owner), "accepted");
  assert.equal(keep.claim(part, owner, "<again@example.test>"), false);
  keep.db.close();
});
