// The provider of Microsoft 365 (docs/contracts/oiksys-mail-v1.md, «Microsoft»), by itself, against an invented Microsoft: going to its page and coming back, what each key opens, how a letter is
// read by Graph, that the key that is replaced is never lost, and that a letter goes out once. Nothing of here has met the true one.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PLACES, microsoft } from "../deploy/server/mail-out/microsoft.mjs";
import { signIns } from "../deploy/server/mail-out/sign-in.mjs";
import { inventedMicrosoft, REGISTRATIONS, TENANT } from "../test-support/invented-microsoft.mjs";
import { ORDERS } from "../test-support/invented-mailbox.mjs";

const BACK = "https://portal.example.test/buzon/_key/return", DAY = 86400_000, HOUR = 3600_000, TIME = 5000;
const sha = (text) => createHash("sha256").update(text).digest("base64url"), secretOf = () => randomBytes(32).toString("base64url");
const failsWith = (work, code, more = {}) => assert.rejects(work, (error) => { assert.deepEqual([error.code, ...Object.keys(more).map((name) => error[name] === true)], [code, ...Object.values(more)]); return true; });

/** What is kept of a connection: one key, and one renewal at a time, as the way out does it (mail-out.mjs). */
function keptOf(first) {
  const one = { key: first, all: [first], broken: false };
  let last = Promise.resolve();
  one.renewing = (work) => {
    const mine = last.then(async () => {
      const { key, ...said } = await work(one.key, (next) => { if (one.broken) throw Error("disk"); one.key = next; one.all.push(next); });
      return said;
    });
    last = mine.catch(() => {});
    return mine;
  };
  return one;
}
async function world(t, { look, sends = true, now, ...more } = {}) {
  const there = await inventedMicrosoft({ now, ...more }), one = { there, mail: there.mail, registrations: structuredClone(REGISTRATIONS), begun: signIns({ now }) };
  t.after(there.stop);
  for (const app of Object.values(there.apps)) app.back = BACK;
  one.office = microsoft({ sends, places: there.places, look, now });
  /** Leaves for the page and comes back with what came, without looking at it. */
  one.arrive = async (what, account, how, registration = one.registrations[what]) => {
    const secret = secretOf(), left = one.begun.begin("p", sha(secret), { what }), { page } = one.office;
    const back = new URL(there.agree(page.go({ registration, back: BACK, ...left, account, what }), how)).searchParams, mine = one.begun.end("p", { state: back.get("state"), secret });
    return page.arrive({ registration, back: BACK, code: back.get("code"), verifier: mine.verifier, nonce: mine.nonce, what });
  };
  /** A connection as it is kept: what came is good, and it is the one that was left after trying it. */
  one.connected = async (what, account = there.mail.marta) => {
    const said = await one.arrive(what, account), given = { account, key: said.key, time: TIME, registration: one.registrations[what] };
    assert.deepEqual([said.account, said.missing, said.extra], [account, [], false]);
    const { key } = what === "send" ? await one.office.send(given) : await one.office.connect(given);
    assert.notEqual(key, said.key, "the one to keep is already another");
    return keptOf(key);
  };
  one.open = (kept, work, more = {}) => one.office.open({ account: there.mail.marta, key: kept.key, renewing: kept.renewing, time: TIME, registration: one.registrations.read, ...more }, work);
  /** What an agent would be given: every letter found, read. */
  one.letters = (kept, ask, more) => one.open(kept, async ({ search, read }) => { const { refs, complete } = await search({ days: 30, most: 10, ...ask }), all = []; for (const ref of refs) all.push(await read(ref)); return { complete, all }; }, more);
  one.send = (kept, message, beforeData = async () => {}, more = {}) => one.office.send({ account: there.mail.marta, key: kept.key, renewing: kept.renewing, time: TIME, registration: one.registrations.send, message, beforeData, ...more });
  return one;
}
const MESSAGE = { from: "marta@tejado.test", name: "Marta", to: "luis@panaderia-sol.example", subject: "Re: El cartel de Reyes", text: "Hola, Luis:\n\nEl viernes lo tienes. ñ €", thread: { id: "<m-poster@panaderia-sol.example>", references: ["<first@panaderia-sol.example>"] }, messageId: "<one@tejado.test>" };
const id = (name) => "AAkALg-" + name + "=";

test("Marta goes to the page of Microsoft, enters, and her letters of Luis are read by Graph", async (t) => {
  const one = await world(t), { there, mail } = one, kept = await one.connected("read"), [asked] = there.pages;
  assert.deepEqual([asked.tenant, asked.client_id, asked.scope, asked.response_mode, asked.code_challenge_method, asked.login_hint, asked.redirect_uri, "prompt" in asked, "include_granted_scopes" in asked],
    [TENANT, REGISTRATIONS.read.client, "openid profile email offline_access https://graph.microsoft.com/Mail.Read", "query", "S256", mail.marta, BACK, false, false], "one permission, in the page of the company");
  const { complete, all: [orders, poster, ...rest] } = await one.letters(kept, { who: "Luis" });
  assert.deepEqual([complete, rest, orders.subject, poster.subject], [true, [], "Reunión del martes", "El cartel de Reyes"], "the newest first, and neither the one that she put away nor the one of the summer");
  assert.deepEqual(poster, { ref: { message: id("m-poster") }, conversation: "c-m-poster", at: poster.at, from: { name: "Luis Ferrer", address: "luis@panaderia-sol.example" }, sender_check: "unknown", signed_by: null, subject: "El cartel de Reyes",
    text: poster.text, attachments: ["cartel-reyes-notas.pdf"], message: "<m-poster@panaderia-sol.example>", answered: false });
  assert.match(poster.text.body, /^Hola, Marta:\n\nEl cartel de Reyes nos gusta\. .*las 9\.\n¿Puede estar el viernes\?/s);
  assert.ok(orders.text.body.includes(ORDERS), "what a letter orders is one more line of it");
  const { all: [photos] } = await one.letters(kept, { who: "Carmen Núñez" });
  assert.match(photos.text.body, /Hola, Marta\.\s+Las fotos están listas:\s+tres del escaparate\./);
  assert.doesNotMatch(photos.text.body, /OCULTO|No se ve|color/);
  assert.equal(photos.text.origin, "html");
  const { all: [inside] } = await one.letters(kept, { who: "Inés" });
  assert.equal(inside.answered, true, "she answered it with her own program");
  assert.equal(there.wrong, undefined);
});

test("nothing of whom she asks about goes to Microsoft, and whose letter it is, is decided here", async (t) => {
  const one = await world(t), { there, mail } = one, kept = await one.connected("read"), said = async (who) => (await one.letters(kept, { who })).all.map(({ ref }) => ref.message.slice(7, -1));
  assert.deepEqual([await said("nuñez"), await said("NÚÑEZ"), await said("luis@panaderia-sol.example"), await said("Ferrer Luis"), await said("Luisa"), await said("*")], [["m-page"], ["m-page"], ["m-orders", "m-poster"], ["m-orders", "m-poster"], [], []]);
  there.accounts[mail.marta].push({ ...there.accounts[mail.marta][0], id: "m-look", at: Date.now() - 1000, from: { name: "Luis Ferrer", address: "luis@otra.example" } }, { ...there.accounts[mail.marta][0], id: "m-nobody", at: Date.now() - 2000, from: null });
  assert.deepEqual(await said("luis@panaderia-sol.example"), ["m-orders", "m-poster"]);
  assert.ok(there.calls.length > 10 && there.calls.every(({ ask, account }) => !/luis|n[uú][nñ]ez|search/i.test(decodeURIComponent(ask)) && account === mail.marta));
  assert.deepEqual([...new Set(there.calls.map(({ action }) => action))].sort(), ["attachments", "inbox", "letter", "list"], "and only four things are asked for, all of them to read");
  assert.equal(there.wrong, undefined);
});

test("page after page until there are no more, and what is not known is said", async (t) => {
  const one = await world(t), { there, mail } = one, kept = await one.connected("read");
  there.page = 2;
  assert.deepEqual((await one.letters(kept, { who: "Tomás" })).complete, true, "three pages, with the one of Tomás in the third");
  assert.equal(there.calls.filter(({ action }) => action === "list").length, 3);
  assert.equal((await one.letters(kept, { who: "Luis", most: 1 })).complete, false, "more than were asked for");
  const short = microsoft({ sends: false, places: there.places, look: { envelopes: 2, page: 2 } });
  assert.equal(short.send, null, "without a way to send there is none");
  const find = () => short.open({ account: mail.marta, key: kept.key, renewing: kept.renewing, time: TIME, registration: one.registrations.read }, ({ search }) => search({ who: "Tomás", days: 30, most: 10 }));
  assert.deepEqual(await find(), { refs: [], complete: false }, "not found among the ones that were looked at, and there are more");
  // The next page is of the same door, or the key does not go.
  let knocks = 0;
  const { createServer } = await import("node:http"), elsewhere = createServer((_, res) => { knocks++; res.end("{}"); }).listen(0, "127.0.0.1");
  t.after(() => elsewhere.close());
  await new Promise((go) => elsewhere.once("listening", go));
  for (const next of [`http://127.0.0.1:${elsewhere.address().port}/v1.0/me/messages`, new URL("/v1.0x/me", there.places.door).href, "not an address"]) { there.next = next; await failsWith(one.letters(kept, { who: "Tomás" }), "unreachable"); }
  assert.equal(knocks, 0);
  // One that never ends, with nothing in it.
  there.next = undefined;
  there.faults.list = () => [200, { value: [], "@odata.nextLink": there.places.door + "/me/mailFolders/inbox/messages?again" }];
  assert.deepEqual(await one.letters(kept, { who: "Luis" }), { complete: false, all: [] });
  there.faults.list = () => [200, { value: [{ id: "x", receivedDateTime: "never", from: { emailAddress: { name: "Luis" } } }] }];
  await failsWith(one.letters(kept, { who: "Luis" }), "unreachable");
});

test("a very long letter is cut and says so, and one that does not fit gives how it begins", async (t) => {
  const one = await world(t), { there, mail } = one, kept = await one.connected("read"), { all: [long] } = await one.letters(kept, { who: "Tomás" });
  assert.ok(long.text.truncated && Buffer.byteLength(long.text.body) <= 128 * 1024 && long.text.body.startsWith("Línea 0:"));
  there.accounts[mail.marta].find((each) => each.id === "m-long").text = "Principio. " + "x ".repeat(2 * 1024 * 1024);
  const { all: [huge] } = await one.letters(kept, { who: "Tomás" });
  assert.match(huge.text.body, /^Principio\. (?:x ?){20}/);
  assert.deepEqual([huge.text.truncated, huge.text.origin], [true, "plain"]);
});

test("four requests at a time in one mailbox and no more, also with several questions at once", async (t) => {
  const one = await world(t), { there, mail } = one, kept = await one.connected("read"), [base] = there.accounts[mail.marta];
  there.accounts[mail.marta].push(...Array.from({ length: 12 }, (_, n) => ({ ...base, id: "m-many-" + n, at: Date.now() - n * 60_000 })));
  there.slow = 15;
  const all = await Promise.all(Array.from({ length: 5 }, () => one.letters(kept, { who: "Luis" })));
  assert.deepEqual([all.map(({ all: { length } }) => length), there.most], [[10, 10, 10, 10, 10], 4]);
  assert.equal(there.wrong, undefined);
});

test("a letter that is no longer in the inbox is gone, and one with the key inside is given to nobody", async (t) => {
  const one = await world(t), { there, mail } = one, kept = await one.connected("read"), letters = there.accounts[mail.marta], refs = await one.open(kept, async ({ search }) => (await search({ who: "Luis", days: 30, most: 10 })).refs), [orders, poster] = refs;
  const again = await one.open(kept, ({ read }) => read(poster, true));
  assert.deepEqual([again.message, again.thread], ["<m-poster@panaderia-sol.example>", { id: "<m-poster@panaderia-sol.example>", references: ["<first@panaderia-sol.example>", "<second@panaderia-sol.example>"] }], "another day, by its reference, with what a reply is tied to");
  letters.find((each) => each.id === "m-poster").folder = "archive";
  letters.splice(letters.findIndex((each) => each.id === "m-orders"), 1);
  for (const ref of [orders, poster, { message: "../../users/luis@tejado.test/messages/m-l1" }]) await failsWith(one.open(kept, ({ read }) => read(ref)), "gone");
  assert.ok(there.calls.every(({ route }) => route.startsWith("/v1.0/me/")), "a reference never leaves the mailbox");
  letters.find((each) => each.id === "m-page").html += "<p>THE-KEY</p>";
  const [secret] = (await one.letters(kept, { who: "Carmen" }, { has: (text) => text.includes("THE-KEY") })).all;
  assert.deepEqual([secret.secret, secret.text, secret.subject], [true, undefined, undefined]);
  // One that somebody moves while it is looked for takes away only itself.
  there.faults.letter = [404, "ErrorItemNotFound"];
  await failsWith(one.open(kept, async ({ search, read }) => read((await search({ who: "Tomás", days: 30, most: 10 })).refs[0])), "gone");
});

test("a reply is only tied to a letter with one author and one good identifier", async (t) => {
  const one = await world(t), { there, mail } = one, kept = await one.connected("read"), letter = there.accounts[mail.marta].find((each) => each.id === "m-poster"), thread = async (headers) => { letter.headers = headers; return (await one.open(kept, ({ read }) => read({ message: id("m-poster") }, true))).thread; };
  const from = { name: "from", value: "Luis Ferrer <luis@panaderia-sol.example>" }, mark = { name: "MESSAGE-ID", value: " <a1@panaderia-sol.example>" };
  assert.deepEqual(await thread([from, mark]), { id: "<a1@panaderia-sol.example>", references: [] });
  for (const headers of [[], [from], [mark], [from, from, mark], [from, mark, mark], [{ ...from, value: "Otro <otro@otro.example>" }, mark], [{ ...from, value: "luis@panaderia-sol.example, otro@otro.example" }, mark], [from, { ...mark, value: "<a b>" }], [from, { ...mark, value: "<" + "a".repeat(300) + "@x>" }]]) assert.equal(await thread(headers), undefined, JSON.stringify(headers));
  delete letter.headers;
});

test("a yes to reading does not send, one to sending does not read, and each key is of one mailbox and of one registration", async (t) => {
  const one = await world(t), { there, mail } = one, read = await one.connected("read"), send = await one.connected("send"), luis = await one.connected("read", mail.luis), { calls } = there, before = calls.length;
  // As they are: each one with the registration of the other.
  await failsWith(one.send(read, MESSAGE), "reconnect", { ended: true });
  await failsWith(one.letters(send, { who: "Luis" }), "reconnect", { ended: true });
  // And if somebody mixed the registrations up: the key says what it opens, and it is not the fault of who has it.
  await failsWith(one.send(read, MESSAGE, async () => {}, { registration: one.registrations.read }), "registration_expired", { ended: false });
  await failsWith(one.letters(send, { who: "Luis" }, { registration: one.registrations.send }), "registration_expired", { ended: false });
  assert.deepEqual([there.sent, calls.length], [[], before], "not even the door hears of it");
  const loose = microsoft({ sends: true, places: there.places, fetchImpl: async (to, how) => { const said = await fetch(to, how); return String(to).endsWith("/token") ? new Response(JSON.stringify({ ...await said.json(), scope: undefined })) : said; } });
  await failsWith(loose.send({ account: mail.marta, key: (await one.connected("read")).key, time: TIME, registration: one.registrations.read, message: MESSAGE, beforeData: async () => {} }), "not_allowed", { undone: true });
  assert.deepEqual(there.sent, [], "and the door says no as well");
  assert.deepEqual((await one.letters(luis, { who: "Luis" }, { account: mail.luis })).all.map(({ ref }) => ref.message), [id("m-l1")]);
  const { asked } = there;
  assert.deepEqual([await one.office.page.end({ key: read.key }), there.asked], [true, asked], "Microsoft has no way to end one key: the only copy is the one that is deleted here");
});

test("a registration that was allowed something else is not good, and nobody loses their key for it", async (t) => {
  const one = await world(t), { there, mail } = one, read = await one.connected("read");
  there.apps.read.allowed = ["Mail.Read", "Mail.Send", "User.Read"];
  const said = await one.arrive("read", mail.marta);
  assert.deepEqual([said.missing, said.extra], [[], true], "nobody is connected with it");
  there.tired();
  await failsWith(one.letters(read, { who: "Luis" }), "registration_expired", { ended: false });
  // One thing in the place of the other, or nothing. Microsoft kills the key of before each time, and the one that came with the refusal is the one that is kept.
  for (const allowed of [["Mail.ReadWrite"], ["Mail.Send"], ["User.Read"]]) {
    there.apps.read.allowed = allowed;
    const { key } = read;
    await failsWith(one.letters(read, { who: "Luis" }), "registration_expired", { ended: false });
    assert.notEqual(read.key, key);
  }
  there.apps.read.allowed = ["Mail.Read", "User.Read"];
  assert.equal((await one.letters(read, { who: "Luis" })).all.length, 2, "put back as it was, it opens without signing in again");
});

test("the key is another one after each renewal: the new one is kept before it is used, one at a time, and none is lost", async (t) => {
  let clock = Date.now();
  const one = await world(t, { now: () => clock }), { there } = one, kept = await one.connected("read"), read = () => one.letters(kept, { who: "Luis" }), { renewed } = there;
  const seen = [], order = [];
  there.before = () => order.push("door");
  there.signed = () => order.push("key");
  // Microsoft gives an access for an hour, and does not want to be asked for one each time.
  for (let n = 0; n < 5; n++) { assert.equal((await read()).all.length, 2); seen.push(kept.key); }
  assert.deepEqual([there.renewed - renewed, new Set(seen).size], [0, 1], "the access of when it was connected is still good");
  clock += HOUR;
  const all = await Promise.all([read(), read(), read()]);
  assert.deepEqual([all.map((said) => said.all.length), there.renewed - renewed, kept.all.length], [[2, 2, 2], 1, 2], "three at once, and one renewal");
  assert.ok(order.indexOf("key") > 0);
  for (let n = 0; n < 3; n++) { clock += 2 * HOUR; assert.equal((await read()).all.length, 2); }
  assert.deepEqual([new Set(kept.all).size, there.renewed - renewed, there.grants.size], [5, 4, 1], "the invented one kills the one before each time, and there is always one that opens");
  // If it cannot be written, the access that came with it is not used.
  clock += 2 * HOUR;
  there.strict = false;
  kept.broken = true;
  const { calls: { length } } = there;
  await assert.rejects(read(), /disk/);
  assert.equal(there.calls.length, length);
  kept.broken = false;
  assert.equal((await read()).all.length, 2, "and the one of before, that Microsoft leaves alive, opens it again");
  // Ninety days without being used.
  clock += 91 * DAY;
  await failsWith(read(), "reconnect", { ended: true });
});

test("an access that ends before its time is asked for again once, and with a dead key it says so", async (t) => {
  const one = await world(t), { there, mail } = one, kept = await one.connected("read"), { asked } = there;
  there.tired();
  assert.equal((await one.letters(kept, { who: "Luis" })).all.length, 2);
  assert.equal(there.asked - asked, 1);
  there.forget(mail.marta);
  await failsWith(one.letters(kept, { who: "Luis" }), "reconnect", { ended: true });
  assert.equal(there.asked - asked, 2, "one refusal and no more");
  const other = await one.connected("read");
  there.faults.inbox = [401, "InvalidAuthenticationToken"];
  const before = there.asked;
  await failsWith(one.letters(other, { who: "Luis" }), "not_allowed");
  assert.equal(there.asked - before, 1);
});

test("what they gave is compared with what was asked for, and whose mailbox it was is said by the company", async (t) => {
  const one = await world(t), { there, mail } = one, said = async (...how) => { const { account, missing, extra, key } = await one.arrive(...how); return [account, missing, extra, Boolean(key)]; };
  assert.deepEqual(await said("read", mail.marta), [mail.marta, [], false, true]);
  there.short = true;
  assert.deepEqual(await said("send", mail.marta), [mail.marta, [], false, true], "with the short names of the permissions");
  there.short = false;
  assert.deepEqual(await said("read", mail.marta, { as: mail.luis }), [mail.luis, [], false, true], "another account than the one that was expected: whoever asked compares");
  there.apps.read.allowed = ["User.Read"];
  assert.deepEqual(await said("read", mail.marta), [mail.marta, ["read"], false, true]);
  there.apps.read.allowed = ["Mail.Read"];
  // Another company, somebody else's token, or an account without an address: the name with which they enter is not an address.
  for (const claims of [{ tid: REGISTRATIONS.read.client }, { iss: `https://login.microsoftonline.com/${REGISTRATIONS.read.client}/v2.0` }, { iss: "https://evil.example" }, { aud: REGISTRATIONS.send.client }, { nonce: "another" }, { exp: 1 }, { email: undefined }, { email: ["x"] }, { tid: undefined }]) {
    there.claims = claims;
    assert.deepEqual((await said("read", mail.marta)).slice(0, 2), [null, ["account"]], JSON.stringify(claims));
  }
  there.claims = null;
  // Who is not in the list of the company, or before it is allowed there, does not come back.
  there.apps.read.only = [mail.luis];
  await assert.rejects(one.arrive("read", mail.marta), /50105/);
  Object.assign(there.apps.read, { only: null, consented: false });
  await assert.rejects(one.arrive("read", mail.marta), /90094/);
  assert.equal(new URL(there.agree(one.office.page.go({ registration: one.registrations.send, back: BACK, state: "s", nonce: "n", challenge: "c", account: mail.marta, what: "send" }), { no: true })).searchParams.get("error"), "access_denied");
});

test("somebody who enters in Microsoft and has no mailbox there is not connected", async (t) => {
  const one = await world(t), { there, mail } = one, { key } = await one.arrive("read", mail.info);
  delete there.accounts[mail.info];
  await failsWith(one.office.connect({ account: mail.info, key, time: TIME, registration: one.registrations.read }), "not_allowed");
  there.faults.inbox = () => [200, {}];
  await failsWith(one.office.connect({ account: mail.marta, key: (await one.arrive("read", mail.marta)).key, time: TIME, registration: one.registrations.read }), "unreachable");
});

test("what is of the company is never taken for a dead key", async (t) => {
  let clock = Date.now();
  const one = await world(t, { now: () => clock }), { there, mail } = one, kept = await one.connected("read"), { read: app } = there.apps, ask = () => { clock += HOUR; return one.letters(kept, { who: "Luis" }); };
  for (const [change, code] of [[{ secret: "another" }, "registration_expired"], [{ until: 0 }, "registration_expired"], [{ off: true }, "registration_expired"], [{ only: [mail.luis] }, "not_allowed"], [{ consented: false }, "not_allowed"]]) {
    const before = { ...app };
    Object.assign(app, change);
    await failsWith(ask(), code, { ended: false });
    Object.assign(app, before);
  }
  there.tenant = REGISTRATIONS.read.client;
  await failsWith(ask(), "registration_expired", { ended: false });
  there.tenant = TENANT;
  for (const [refuses, code, ended = false] of [[["invalid_grant", 53003], "not_allowed"], [["interaction_required", 53000], "not_allowed"], [["invalid_grant", 50196], "try_later"], [["temporarily_unavailable", 90033], "try_later"], [["consent_required", 1], "not_allowed"], [["invalid_resource", 1], "registration_expired"], [["something_new", 1], "unreachable"], [["__proto__", "__proto__"], "unreachable"],
    [["interaction_required", 50076], "reconnect"], [["invalid_grant", 50173], "reconnect", true], [["invalid_grant", 700082], "reconnect", true]]) { there.faults.refuses = refuses; await failsWith(ask(), code, { ended }); }
  delete there.faults.refuses;
  for (const [status, code] of [[429, "try_later"], [500, "unreachable"], [503, "unreachable"], [302, "unreachable"]]) { there.faults.token = status; await failsWith(ask(), code); }
  delete there.faults.token;
  for (const action of ["inbox", "list", "letter", "attachments"]) for (const [status, code] of [[403, "not_allowed"], [429, "try_later"], [500, "unreachable"], [503, "unreachable"], [302, "unreachable"], [400, "unreachable"]]) { there.faults = { [action]: [status, "invented"] }; await failsWith(one.letters(kept, { who: "Luis" }), code); }
  there.faults = { cut: "before" };
  await failsWith(one.letters(kept, { who: "Luis" }), "unreachable");
  there.faults = {};
  assert.equal((await ask()).all.length, 2, "and all that time her key was good");
});

test("an approved reply goes out once, as she read it, and the name is of Microsoft", async (t) => {
  const one = await world(t), { there, mail } = one, kept = await one.connected("send"), marks = [];
  assert.deepEqual([there.calls, there.sent], [[], []], "without a letter it only signs in");
  await one.send(kept, MESSAGE, async () => marks.push(there.sent.length));
  const [{ account, mime }] = there.sent, [head, body] = mime.split("\r\n\r\n");
  assert.deepEqual([marks, there.sent.length, account], [[0], 1, mail.marta]);
  assert.deepEqual(head.split("\r\n").filter((line) => !line.startsWith("Date: ")), ["From: <marta@tejado.test>", "To: <luis@panaderia-sol.example>", "Message-ID: <one@tejado.test>", "In-Reply-To: <m-poster@panaderia-sol.example>", "References: <first@panaderia-sol.example>", " <m-poster@panaderia-sol.example>",
    `Subject: =?UTF-8?B?${Buffer.from(MESSAGE.subject).toString("base64")}?=`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64"]);
  assert.equal(Buffer.from(body, "base64").toString(), MESSAGE.text.replaceAll("\n", "\r\n"), "letter for letter, and nothing after it");
  await one.send(kept, { ...MESSAGE, thread: undefined });
  assert.doesNotMatch(there.sent[1].mime, /In-Reply-To|References/);
  assert.deepEqual([one.office.names, one.office.asks, await one.office.question()], [true, undefined, null], "it writes the name of who sends, and asks nothing");
  assert.equal(new Set(kept.all).size, 3, "each sending has an access of its own");
});

test("a letter that did not go out is told from one that nobody knows about", async (t) => {
  const one = await world(t), { there, mail } = one, kept = await one.connected("send"), claimed = [], send = (message = MESSAGE, more = {}) => one.send(kept, message, async () => { claimed.push(1); }, more);
  for (const [status, code] of [[400, "unreachable"], [401, "not_allowed"], [403, "not_allowed"], [404, "gone"], [413, "unreachable"], [429, "try_later"]]) { there.faults.sendMail = [status, "invented"]; await failsWith(send(), code, { undone: true }); }
  assert.deepEqual([there.sent, claimed.length], [[], 6]);
  // Microsoft keeps quiet about these: it may have gone out, and nobody says that it did not.
  for (const status of [408, 409, 421, 499, 500, 503, 504, 302, 200, 204]) { there.faults.sendMail = [status, "invented"]; await failsWith(send(), "unreachable", { undone: false }); }
  there.faults = { cut: "after" };
  await failsWith(send(), "unreachable", { undone: false });
  assert.equal(there.sent.length, 1, "this one did go out");
  there.faults = {};
  // Without the note of before, nothing goes. Nor if it was disconnected after it.
  await assert.rejects(one.send(kept, MESSAGE, async () => { throw Error("disk"); }), /disk/);
  let may = true;
  await failsWith(one.send(kept, MESSAGE, async () => { may = false; }, { may: () => may }), "unreachable", { undone: true });
  const closed = new AbortController();
  await failsWith(one.send(kept, MESSAGE, async () => closed.abort(), { signal: closed.signal }), "unreachable", { undone: true });
  // What was not claimed yet is not in question.
  there.apps.send.until = 0;
  const before = claimed.length;
  await failsWith(send(), "registration_expired");
  assert.deepEqual([there.sent.length, claimed.length], [1, before]);
  assert.equal(mail.marta, there.sent[0].account);
});

test("it goes only to the places of Microsoft, and never follows it elsewhere", async (t) => {
  const seen = [], elsewhere = async (address, { redirect, method }) => { seen.push([String(address), redirect, method]); return new Response("", { status: 302, headers: { location: "https://evil.example.test/" } }); };
  const real = microsoft({ sends: true, fetchImpl: elsewhere }), registration = REGISTRATIONS.read;
  await failsWith(real.open({ account: "marta@tejado.test", key: "k", time: 100, registration }, () => null), "unreachable");
  assert.deepEqual(seen, [[`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`, "manual", "POST"]]);
  assert.deepEqual([real.servers, real.tie, real.key, real.limit, real.accepted], [["login.microsoftonline.com", "graph.microsoft.com"], "https://login.microsoftonline.com https://graph.microsoft.com", "replaced", "provider", false]);
  assert.ok(Object.values(PLACES).every((one) => one.startsWith("https://")));
  // What the installer says of it is what it does.
  assert.deepEqual(JSON.parse(readFileSync(new URL("../deploy/server/mail-out/pages.json", import.meta.url), "utf8")).filter((one) => one.id === real.id), [{ id: real.id, name: real.name, servers: real.servers }]);
  // Which company it is goes in the address, so nothing else fits there.
  for (const tenant of ["common", "../evil", "", undefined, TENANT + "/x", "evil.example"]) await failsWith(real.open({ account: "x", key: "k", time: 100, registration: { ...registration, tenant } }, () => null), "registration_expired");
  assert.equal(seen.length, 1);
  // Each part of a registration, and what people copy in the place of it.
  const at = Date.parse("2026-12-31T12:00:00Z"), good = { ...registration, until: "2028-12-30" }, wrong = (more) => real.page.wrongIn({ ...good, ...more }, at);
  assert.deepEqual([wrong(), wrong({ until: "2027-01-01" }), real.page.apart, real.page.wants], [null, null, true, ["tenant", "until"]]);
  for (const [part, all] of Object.entries({ tenant: ["common", "tejado.onmicrosoft.com", ""], client: [registration.secret, "x"], secret: ["33333333-cccc-4ccc-8ccc-333333333333"], until: ["2026-12-31", "2026-12-01", "2029-02-01", "30/12/2028", "2028-13-01", "2028-02-31x", ""] })) for (const one of all) assert.equal(wrong({ [part]: one }), part, one);
  const go = new URL(real.page.go({ registration, back: BACK, state: "s", nonce: "n", challenge: "c", account: "marta@tejado.test", what: "send" }));
  assert.deepEqual([go.origin, go.pathname, go.searchParams.has("client_secret"), go.searchParams.get("scope")], ["https://login.microsoftonline.com", `/${TENANT}/oauth2/v2.0/authorize`, false, "openid profile email offline_access https://graph.microsoft.com/Mail.Send"]);
});
