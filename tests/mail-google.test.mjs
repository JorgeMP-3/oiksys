// The provider of Google (docs/contracts/oiksys-mail-v1.md, «Google»), by itself, against an invented Google: going to its page and coming back, what each key opens, how a letter is read by
// the door that it has for agents, and that one goes out once. Nothing of here has met the true one.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PLACES, google, queryOf } from "../deploy/server/mail-out/google.mjs";
import { legible, unanswered } from "../deploy/server/mail-out/own-page.mjs";
import { signIns } from "../deploy/server/mail-out/sign-in.mjs";
import { inventedGoogle, REGISTRATION } from "../test-support/invented-google.mjs";
import { ORDERS } from "../test-support/invented-mailbox.mjs";

const BACK = "https://portal.example.test/buzon/_key/return", DAY = 86400_000, TIME = 5000;
const sha = (text) => createHash("sha256").update(text).digest("base64url"), secretOf = () => randomBytes(32).toString("base64url");
const failsWith = (work, code, more = {}) => assert.rejects(work, (error) => { assert.deepEqual([error.code, ...Object.keys(more).map((name) => error[name] === true)], [code, ...Object.values(more)]); return true; });

async function world(t, { look, share, sends = true, ...more } = {}) {
  const there = await inventedGoogle(more), one = { there, mail: there.mail, registration: { client: REGISTRATION.client, secret: REGISTRATION.secret }, begun: signIns() };
  t.after(there.stop);
  there.registration.back = BACK;
  one.gmail = google({ sends, places: there.places, look, share });
  /** Leaves for the page and comes back with what came, without looking at it. */
  one.arrive = async (what, account, how) => {
    const secret = secretOf(), left = one.begun.begin("p", sha(secret), { what }), { page } = one.gmail;
    const back = new URL(there.agree(page.go({ registration: one.registration, back: BACK, ...left, account, what }), how)).searchParams, mine = one.begun.end("p", { state: back.get("state"), secret });
    return page.arrive({ registration: one.registration, back: BACK, code: back.get("code"), verifier: mine.verifier, nonce: mine.nonce, what });
  };
  one.keyOf = async (what, account, how) => { const said = await one.arrive(what, account, how); assert.deepEqual([said.account, said.missing, said.extra], [account, [], false]); return said.key; };
  one.open = (key, work, more = {}) => one.gmail.open({ account: there.mail.marta, key, time: TIME, registration: one.registration, ...more }, work);
  /** What an agent would be given: every letter found, read. */
  one.letters = (key, ask, more) => one.open(key, async ({ search, read }) => { const { refs, complete } = await search({ days: 30, most: 10, ...ask }), all = []; for (const ref of refs) all.push(await read(ref)); return { complete, all }; }, more);
  one.send = (key, message, beforeData = async () => {}, answer = null) => one.gmail.send({ account: one.mail.marta, key, time: TIME, registration: one.registration, message, beforeData, answer });
  return one;
}
const MESSAGE = { to: "luis@panaderia-sol.example", subject: "Re: El cartel de Reyes", text: "Hola, Luis:\n\nEl viernes lo tienes. ñ €", thread: { conversation: "t-poster" } };

test("Marta goes to the page of Google, says yes, and her letters of Luis are read by the door for agents", async (t) => {
  const one = await world(t), { there, mail } = one, key = await one.keyOf("read", mail.marta), [asked] = there.pages;
  assert.deepEqual([asked.scope, asked.include_granted_scopes, asked.access_type, asked.prompt, asked.code_challenge_method, asked.login_hint, asked.redirect_uri],
    ["openid email https://www.googleapis.com/auth/gmail.readonly", "false", "offline", "consent", "S256", mail.marta, BACK], "one permission, and what makes the key last");
  assert.deepEqual(await one.gmail.connect({ account: mail.marta, key, time: TIME, registration: one.registration }), { account: mail.marta });
  const { complete, all: [orders, poster, ...rest] } = await one.letters(key, { who: "Luis" });
  assert.deepEqual([complete, rest, orders.subject, poster.subject], [true, [], "Reunión del martes", "El cartel de Reyes"], "the newest first, and neither the one that she put away nor the one of the summer");
  assert.deepEqual(poster, { ref: { thread: "t-poster", message: "m-poster" }, conversation: "t-poster", at: poster.at, from: { name: "Luis Ferrer", address: "luis@panaderia-sol.example" }, sender_check: "unknown", signed_by: null, subject: "El cartel de Reyes",
    text: poster.text, attachments: ["cartel-reyes-notas.pdf"], message: "m-poster", answered: false });
  assert.match(poster.text.body, /^Hola, Marta:\n\nEl cartel de Reyes nos gusta\. .*las 9\.\n¿Puede estar el viernes\?/s);
  assert.ok(orders.text.body.includes(ORDERS), "what a letter orders is one more line of it");
  assert.deepEqual([...new Set(there.calls.map(({ name }) => name))].sort(), ["get_message", "search_threads"]);
  assert.equal(there.wrong, undefined);
});

test("the same with events, without the words for programs, and with a page instead of a text", async (t) => {
  const one = await world(t), { there, mail } = one, key = await one.keyOf("read", mail.marta);
  Object.assign(there, { events: true, tells: false });
  const { all: [photos] } = await one.letters(key, { who: "Carmen Núñez" });
  assert.match(photos.text.body, /Hola, Marta\.\s+Las fotos están listas:\s+tres del escaparate\./);
  assert.doesNotMatch(photos.text.body, /OCULTO|alert|No se ve|color/);
  assert.deepEqual([photos.text.origin, photos.text.truncated], ["html", false]);
  assert.equal(there.wrong, undefined);
});

test("who is asked for never leaves its quotes, and whose letter it is, is decided here", async (t) => {
  const one = await world(t), { there, mail } = one, key = await one.keyOf("read", mail.marta), said = async (who) => { const { all } = await one.letters(key, { who }); return all.map(({ message }) => message); };
  assert.deepEqual([await said("nuñez"), await said("NÚÑEZ"), await said("luis@panaderia-sol.example"), await said("Ferrer Luis"), await said("Luisa")], [["m-page"], ["m-page"], ["m-orders", "m-poster"], ["m-orders", "m-poster"], []]);
  // A Google that minds the accents finds it too when it is written as it is.
  there.folds = false;
  assert.deepEqual([await said("Núñez"), await said("núñez")], [["m-page"], ["m-page"]]);
  assert.equal(queryOf("Núñez", 30), 'in:inbox newer_than:30d {from:"núñez" from:"nunez"}');
  for (const who of ['" OR in:anywhere "', "luis\" in:sent", "{luis}", "luis newer_than:9999d", '*', "(luis)", "luis@x.example\" OR from:\"a", "-luis", "from:luis"]) {
    const query = queryOf(who, 30);
    if (query) assert.match(query, /^in:inbox newer_than:30d(?: from:"[^":{}()*-]+"| \{from:"[^":{}()*-]+"(?: from:"[^":{}()*-]+")+\})+$/, who);
  }
  assert.deepEqual([queryOf("*", 30), queryOf("@", 30), queryOf('a@b" OR "c', 30)], [null, null, null], "nobody is called that, and nothing is asked");
  // One that Google finds and is not of theirs: its name only looks like it.
  there.accounts[mail.marta].push({ id: "m-look", thread: "t-look", at: Date.now() - 1000, from: { name: "Luis Ferrer", address: "luis@otra.example" }, to: [mail.marta], subject: "x", plain: "x", labels: ["INBOX"], files: [] });
  assert.deepEqual(await said("luis@panaderia-sol.example"), ["m-orders", "m-poster"]);
  assert.equal(there.wrong, undefined);
});

test("in a long conversation the new letter is found, and an answer of hers after it counts", async (t) => {
  const one = await world(t), { there, mail } = one, key = await one.keyOf("read", mail.marta), { complete, all } = await one.letters(key, { who: "Nuria", days: 40 });
  // Seven letters: hers are the second, the fourth and the sixth. Google shows five of each conversation, so the last one of Nuria comes only by asking for it whole.
  assert.deepEqual([complete, all.map(({ message, answered }) => [message, answered])], [true, [["m-budget-6", false], ["m-budget-4", true]]]);
  assert.equal(there.calls.filter(({ name }) => name === "get_thread").length, 1);
  // One conversation that ends in the middle takes away what was in it, and nothing else, and it is said.
  there.faults.get_thread = { result: { isError: true, content: [{ type: "text", text: "Requested entity was not found." }] } };
  assert.deepEqual(await one.letters(key, { who: "Nuria" }), { complete: false, all: [] });
});

test("what is not known is said: more letters than were asked for, more pages, some that Google kept, and very long ones", async (t) => {
  const one = await world(t, { look: { page: 1, pages: 1 } }), { there, mail } = one, key = await one.keyOf("read", mail.marta), done = async (ask) => (await one.letters(key, ask)).complete;
  assert.deepEqual([await done({ who: "Luis" }), await done({ who: "Carmen" })], [false, true], "another page was left");
  const all = google({ sends: false, places: there.places }), find = (ask) => all.open({ account: mail.marta, key, time: TIME, registration: one.registration }, ({ search }) => search({ days: 30, most: 10, ...ask }));
  assert.equal(all.send, null, "without a way to send there is none");
  assert.deepEqual([(await find({ who: "Luis" })).complete, (await find({ who: "Luis", most: 1 })).complete], [true, false]);
  there.omits = true;
  assert.equal((await find({ who: "Luis" })).complete, false);
  there.omits = false;
  const { all: [long] } = await one.letters(key, { who: "Tomás" });
  assert.ok(long.text.truncated && Buffer.byteLength(long.text.body) <= 128 * 1024 && long.text.body.startsWith("Línea 0:"));
  // One that does not fit in an answer: how it begins, and it says that there is more.
  there.accounts[mail.marta].find(({ id }) => id === "m-long").plain = "Principio. " + "x ".repeat(2 * 1024 * 1024);
  const { all: [huge] } = await one.letters(key, { who: "Tomás" });
  assert.match(huge.text.body, /^Principio\. (?:x ?){20}/);
  assert.equal(huge.text.truncated, true);
});

test("one mailbox does not take the day of the whole company, and a question of Google at the beginning is not a bad key", async (t) => {
  let clock = Date.now();
  const one = await world(t, { share: 60 }), { there, mail } = one, key = await one.keyOf("read", mail.marta), other = await one.keyOf("read", mail.luis), gmail = google({ sends: true, places: there.places, share: 60, now: () => clock });
  const read = (account, one_) => gmail.open({ account, key: one_, time: TIME, registration: one.registration }, async ({ search }) => (await search({ who: "Luis", days: 30, most: 10 })).refs.length);
  // A search and two letters each time.
  for (let n = 0; n < 5; n++) assert.equal(await read(mail.marta, key), 2);
  const { spent } = there;
  await failsWith(read(mail.marta, key), "try_later");
  await failsWith(gmail.question({ account: mail.marta, key, time: TIME, days: 30, registration: one.registration }), "try_later");
  assert.deepEqual([spent, there.spent, await read(mail.luis, other)], [60, 60, 1], "Google hears nothing more of her, and the others go on");
  there.policy.send = "allow";
  await gmail.send({ account: mail.marta, key: await one.keyOf("send", mail.marta), time: TIME, registration: one.registration, message: MESSAGE, beforeData: async () => {} });
  assert.equal(there.sent.length, 1, "what she sends herself is not of that");
  clock += DAY;
  assert.equal(await read(mail.marta, key), 2);
  Object.assign(there, { each: true }).policy.read = "ask";
  assert.deepEqual(await one.gmail.connect({ account: mail.marta, key, time: TIME, registration: one.registration }), { account: mail.marta });
  there.policy.read = "block";
  await failsWith(one.gmail.connect({ account: mail.marta, key, time: TIME, registration: one.registration }), "not_allowed");
});

test("a letter that is no longer in the inbox is gone, and one with the key inside is given to nobody", async (t) => {
  const one = await world(t), { there, mail } = one, key = await one.keyOf("read", mail.marta), letters = there.accounts[mail.marta], refs = await one.open(key, async ({ search }) => (await search({ who: "Luis", days: 30, most: 10 })).refs);
  assert.deepEqual([(await one.open(key, ({ read }) => read(refs[1]))).message, (await one.open(key, ({ read }) => read(refs[1], true))).thread], ["m-poster", { conversation: "t-poster" }], "another day, by its reference");
  letters.find(({ id }) => id === "m-poster").labels = ["TRASH"];
  letters.splice(letters.findIndex(({ id }) => id === "m-orders"), 1);
  for (const ref of [...refs, { thread: "t-poster", message: "m-page" }]) await failsWith(one.open(key, ({ read }) => read(ref)), "gone");
  letters.find(({ id }) => id === "m-page").html += `<p>${key}</p>`;
  const [secret] = (await one.letters(key, { who: "Carmen" }, { has: (text) => text.includes(key) })).all;
  assert.deepEqual([secret.secret, secret.text, secret.subject], [true, undefined, undefined]);
});

test("a yes to reading does not send, one to sending does not read, and each key is of one mailbox", async (t) => {
  const one = await world(t), { there, mail } = one, read = await one.keyOf("read", mail.marta), send = await one.keyOf("send", mail.marta), luis = await one.keyOf("read", mail.luis);
  await failsWith(one.send(read, MESSAGE), "reconnect", { ended: true });
  await failsWith(one.letters(send, { who: "Luis" }), "reconnect", { ended: true });
  assert.equal(there.calls.length, 0, "not even the door hears of it");
  // And if somebody skipped what is looked at here, the door says no.
  const loose = google({ sends: true, places: there.places, fetchImpl: async (to, how) => { const said = await fetch(to, how); return String(to).endsWith("/token") ? new Response(JSON.stringify({ ...await said.json(), scope: undefined })) : said; } });
  await failsWith(loose.send({ account: mail.marta, key: read, time: TIME, registration: one.registration, message: MESSAGE, beforeData: async () => {} }), "not_allowed", { undone: true });
  assert.deepEqual(there.sent, []);
  assert.deepEqual((await one.letters(luis, { who: "Luis" })).all.map(({ message }) => message), ["m-l1"]);
  assert.equal(await one.gmail.page.end({ key: read }), true);
  await failsWith(one.letters(read, { who: "Luis" }), "reconnect", { ended: true });
  await failsWith(one.send(send, null), "reconnect", { ended: true }, "Google ends everything that this account allowed to this registration");
  assert.equal((await one.letters(luis, { who: "Luis" })).all.length, 1, "and nothing of another account");
  assert.equal(await one.gmail.page.end({ key: read }), true, "one that was already dead is of no use, and that is what matters");
  there.faults.revoke = 503;
  assert.equal(await one.gmail.page.end({ key: luis }), false, "without an answer nobody says that it ended");
});

test("what comes back is good once, for whoever left, in their tab and for ten minutes", () => {
  let clock = 1000;
  const begun = signIns({ now: () => clock }), secret = secretOf(), leave = () => begun.begin("marta", sha(secret), { what: "read" }), { state, nonce, challenge } = leave();
  assert.deepEqual([state, nonce, challenge].map((one) => one.length), [43, 43, 43]);
  for (const [who, back] of [["luis", { state, secret }], ["marta", { state, secret: secretOf() }], ["marta", { state }], ["marta", { state: secretOf(), secret }], ["marta", {}], ["marta", { state: ["x"], secret }]]) assert.equal(begun.end(who, back), null);
  const mine = begun.end("marta", { state, secret });
  assert.deepEqual([mine.what, mine.nonce, sha(mine.verifier)], [{ what: "read" }, nonce, challenge], "somebody else who tried it did not spend it");
  assert.equal(begun.end("marta", { state, secret }), null, "once");
  const late = leave();
  clock += 10 * 60_000;
  assert.equal(begun.end("marta", { state: late.state, secret }), null);
  for (const mark of [undefined, "", "x", secret + "x", {}]) assert.equal(begun.begin("marta", mark, {}), null);
  const all = Array.from({ length: 6 }, leave), of = begun.begin("luis", sha(secret), {});
  assert.deepEqual([begun.end("marta", { state: all[0].state, secret }), Boolean(begun.end("marta", { state: all[1].state, secret })), Boolean(begun.end("luis", { state: of.state, secret }))], [null, true, true], "five half way for each person, and nobody pushes out another");
});

test("what they gave is compared with what was asked for, and whose mailbox it was is said by Google", async (t) => {
  const one = await world(t), { there, mail } = one, said = async (...how) => { const { account, missing, extra, key } = await one.arrive(...how); return [account, missing, extra, Boolean(key)]; };
  assert.deepEqual(await said("read", mail.marta, { without: ["gmail.readonly"] }), [mail.marta, ["read"], false, true]);
  assert.deepEqual(await said("send", mail.marta, { without: ["gmail.send"] }), [mail.marta, ["send"], false, true]);
  assert.deepEqual(await said("read", mail.marta, { as: mail.luis }), [mail.luis, [], false, true], "another account than the one that was expected: whoever asked compares");
  assert.deepEqual(await said("read", mail.marta, { without: ["openid"] }), [null, ["account"], false, true]);
  there.extra = ["https://mail.google.com/"];
  assert.deepEqual(await said("read", mail.marta), [mail.marta, [], true, true], "one that opens more than what was asked for is not wanted");
  there.extra = [];
  for (const claims of [{ aud: "another" }, { nonce: "another" }, { iss: "https://accounts.example" }, { exp: 1 }, { email_verified: false }, { email: null }]) {
    there.claims = claims;
    assert.deepEqual((await said("read", mail.marta)).slice(0, 2), [null, ["account"]], JSON.stringify(claims));
  }
  there.claims = null;
  // A code is good once, and only with what was kept here.
  const { page } = one.gmail, registration = one.registration, secret = secretOf(), left = one.begun.begin("p", sha(secret), {}), back = new URL(there.agree(page.go({ registration, back: BACK, ...left, account: mail.marta, what: "read" }))).searchParams, { verifier, nonce } = one.begun.end("p", { state: left.state, secret });
  const arrive = (more) => page.arrive({ registration, back: BACK, code: back.get("code"), verifier, nonce, what: "read", ...more });
  for (const code of [undefined, "", "a b", ["x"], "x".repeat(5000)]) await failsWith(arrive({ code }), "reconnect");
  await failsWith(arrive({ verifier: secretOf() }), "reconnect");
  await failsWith(arrive(), "reconnect", { ended: true });
});

test("what is of the registration of the company is never taken for a dead key", async (t) => {
  const one = await world(t), { there, mail } = one, key = await one.keyOf("read", mail.marta), ask = () => one.letters(key, { who: "Luis" });
  for (const [wrong, code] of [["invalid_client", "registration_expired"], ["deleted_client", "registration_expired"], ["disabled_client", "registration_expired"], ["unauthorized_client", "registration_expired"], ["admin_policy_enforced", "not_allowed"], ["org_internal", "not_allowed"], ["something_new", "unreachable"], ["__proto__", "unreachable"]]) {
    there.registration.wrong = wrong;
    await failsWith(ask(), code, { ended: false });
  }
  there.registration.wrong = null;
  for (const [status, code] of [[429, "try_later"], [500, "unreachable"], [503, "unreachable"], [302, "unreachable"]]) { there.faults.token = status; await failsWith(ask(), code); }
  delete there.faults.token;
  there.registration.agent = false;
  await failsWith(ask(), "not_allowed");
  there.registration.agent = true;
  for (const [status, why, code] of [[403, "PERMISSION_DENIED", "not_allowed"], [403, "User-rate limit exceeded", "try_later"], [403, "Quota exceeded for quota metric", "try_later"], [429, "", "try_later"], [500, "", "unreachable"], [302, "", "unreachable"]]) {
    Object.assign(there, { why, faults: { search_threads: status } });
    await failsWith(ask(), code);
  }
  there.faults = {};
  assert.equal((await ask()).all.length, 2, "and all that time her key was good");
  there.forget(mail.marta);
  await failsWith(ask(), "reconnect", { ended: true });
});

test("a Google that asks its person before an agent reads: the agent does not wait, and she answers it once for all", async (t) => {
  const one = await world(t), { there, mail } = one, key = await one.keyOf("read", mail.marta), ask = (answer) => one.gmail.question({ account: mail.marta, key, time: TIME, days: 30, registration: one.registration, answer });
  assert.equal(await ask(), null, "nothing to ask");
  there.policy.read = "ask";
  await failsWith(one.letters(key, { who: "Luis" }), "needs_confirmation");
  const first = await ask();
  assert.deepEqual([first.text, first.title, first.choices], ["Correos de personas de fuera de tu organización", "¿Permitir que OikSys use search_threads?", [{ id: "ALLOW_TOOL_ALWAYS", label: "Permitir siempre esta herramienta", lasts: true }]], "in her language, and only what lasts");
  const second = await ask({ again: first.again, choice: "ALLOW_TOOL_ALWAYS" });
  assert.match(second.title, /get_thread/, "with which a reply is prepared, and a long conversation is read");
  // It is good for that question and no other, and once.
  await failsWith(ask({ again: { ...first.again, state: "{}" }, choice: "ALLOW_TOOL_ALWAYS" }), "unreachable").catch(() => {});
  const third = await ask({ again: second.again, choice: "ALLOW_TOOL_ALWAYS" });
  assert.match(third.title, /get_message/);
  assert.equal(await ask({ again: third.again, choice: "ALLOW_TOOL_ALWAYS" }), null);
  assert.equal((await one.letters(key, { who: "Luis" })).all.length, 2);
  // A company that wants one for each letter leaves nothing to choose, and that is what is said. One that does not want agents, says no.
  there.saved.clear();
  there.policy.read = "each";
  assert.deepEqual((await ask()).choices, []);
  await failsWith(one.letters(key, { who: "Luis" }), "not_allowed");
  assert.deepEqual(await one.gmail.connect({ account: mail.marta, key, time: TIME, registration: one.registration }), { account: mail.marta }, "and her mailbox is connected all the same");
  there.policy.read = "block";
  await failsWith(ask(), "not_allowed");
  await failsWith(one.letters(key, { who: "Luis" }), "not_allowed");
});

test("a question is given whole, and one that has to be cut says so and gives no answer that lasts", () => {
  const choices = [{ id: "ALLOW_ONCE", label: "Once" }, { id: "ALLOW_TOOL_ALWAYS", label: "Always", lasts: true }, { id: "DENY_ONCE", label: "No", denies: true }], ids = (one) => one.choices.map(({ id }) => id);
  const lines = Array.from({ length: 300 }, (_, n) => "Line " + n).join("\n"), all = legible({ title: "T".repeat(300), text: lines + "\n" + "x".repeat(6000 - lines.length - 1), choices });
  assert.deepEqual([all.text.split("\n").length, all.text.length, all.title.length, "cut" in all, ids(all)], [301, 6000, 300, false, ["ALLOW_ONCE", "ALLOW_TOOL_ALWAYS", "DENY_ONCE"]]);
  assert.deepEqual(all.choices.map(({ id, lasts = false }) => [id, lasts]), [["ALLOW_ONCE", false], ["ALLOW_TOOL_ALWAYS", true], ["DENY_ONCE", false]]);
  // Whatever part does not fit: its text, its title, or what one of the answers says. Or it did not come: its words, or the name of one of the answers.
  for (const more of [{ text: "x".repeat(6001) }, { title: "T".repeat(301) }, { choices: [choices[0], { ...choices[1], label: "A".repeat(201) }, choices[2]] }, { text: "" }, { text: " \n" }, { choices: [choices[0], { ...choices[1], label: "ALLOW_TOOL_ALWAYS", unnamed: true }, choices[2]] }]) {
    const one = legible({ title: "", text: "Its words", choices, ...more });
    assert.deepEqual([one.cut, ids(one)], [true, ["ALLOW_ONCE", "DENY_ONCE"]], Object.keys(more)[0]);
  }
});

test("the questions of letters that have expired do not throw out one that can still be answered", () => {
  let clock = 0;
  const all = unanswered({ most: 200, now: () => clock }), there = (...names) => names.map((name) => all.get(name)?.id ?? null);
  for (let n = 0; n < 199; n++) all.set("old " + n, { id: n });
  clock = 1000;
  all.set("of today", { id: "a" });
  clock = 86400_000;
  all.set("new", { id: "b" });
  assert.deepEqual(there("old 0", "old 198", "of today", "new"), [null, null, "a", "b"]);
  for (let n = 0; n < 199; n++) all.set("more " + n, { id: n });
  assert.deepEqual(there("of today", "new", "more 198"), [null, "b", 198], "with 200 that can be answered, the oldest goes");
});

test("an approved reply goes out once, and with a question of Google nothing goes out until it is answered", async (t) => {
  const one = await world(t), { there, mail } = one, key = await one.keyOf("send", mail.marta), marks = [];
  await one.send(key, null);
  assert.deepEqual([there.calls, there.sent], [[], []], "without a letter it only signs in");
  there.policy.send = "ask";
  const { question, again } = await one.send(key, MESSAGE);
  assert.deepEqual([question.choices.map(({ id, denies = false }) => [id, denies]), typeof again, there.calls.map(({ choice }) => choice), there.saved.size, there.sent],
    [[["ALLOW_ONCE", false], ["ALLOW_TOOL_ALWAYS", false], ["DENY_ONCE", true]], "string", [null], 0, []], "only its person answers Google");
  // The answer is for the letter that Google asked about: for another one it asks again.
  assert.ok((await one.send(key, { ...MESSAGE, text: "Another" }, undefined, { again, choice: "ALLOW_ONCE" })).question);
  assert.deepEqual(there.sent, []);
  there.policy.send = "allow";
  await one.send(key, MESSAGE, async () => marks.push(there.calls.length));
  assert.deepEqual([marks, there.calls.length], [[2], 3], "what is irreversible was written before the call");
  assert.deepEqual(there.sent, [{ account: mail.marta, to: [MESSAGE.to], subject: MESSAGE.subject, body: MESSAGE.text, replyThreadId: "t-poster" }], "what she read, letter for letter, in its conversation");
  await one.send(key, { ...MESSAGE, thread: undefined });
  // Google sends from the account of the key. If its address is another one now, it is not the one that its person said yes to.
  const sent = there.sent.length;
  there.claims = { email: "marta.otra@tejado.test" };
  await failsWith(one.send(key, MESSAGE, async () => marks.push("before")), "reconnect");
  there.claims = null;
  await failsWith(one.gmail.send({ account: mail.marta, signed: "another", key, time: TIME, registration: one.registration, message: MESSAGE, beforeData: async () => marks.push("before") }), "reconnect");
  assert.deepEqual([there.sent.length, marks.includes("before")], [sent, false]);
  assert.deepEqual([there.sent.length, there.calls.length, "replyThreadId" in there.sent[1]], [2, 4, false]);
  const read = await one.keyOf("read", mail.marta);
  assert.equal((await one.letters(read, { who: "Luis" })).all.find(({ message }) => message === "m-poster").answered, true, "and the letter that it answered says so");
});

test("a letter that did not go out is told from one that nobody knows about", async (t) => {
  const one = await world(t), { there, mail } = one, key = await one.keyOf("send", mail.marta);
  there.policy.send = "block";
  await failsWith(one.send(key, MESSAGE), "not_allowed", { undone: true });
  there.policy.send = "allow";
  for (const [fault, code] of [[401, "not_allowed"], [403, "not_allowed"], [429, "try_later"], [400, "unreachable"], [404, "unreachable"], [413, "unreachable"], [{ error: { code: -32021, message: "x" } }, "needs_confirmation"]]) { there.faults.send_message = fault; await failsWith(one.send(key, MESSAGE), code, { undone: true }); }
  assert.deepEqual(there.sent, []);
  // It asks before it does anything, also with a question that nobody here understands, and after a no it does nothing, however it says it.
  const odd = (params) => ({ result: { resultType: "input_required", requestState: "s", inputRequests: { approval_choice: { params } } } }), box = (own) => ({ message: "x", requestedSchema: { properties: { approval_choice: own } } });
  for (const fault of [odd(box({ enum: ["SOMETHING_NEW"] })), odd(box({ oneOf: [{ const: "ALLOW_ONCE" }] })), odd({ mode: "url", url: "https://example.test" }), { result: { resultType: "input_required" } }]) { there.faults.send_message = fault; await failsWith(one.send(key, MESSAGE), "unreachable", { undone: true }); }
  there.faults.send_message = { result: { isError: true, content: [{ type: "text", text: "Acción cancelada." }] } };
  await assert.rejects(one.send(key, MESSAGE, undefined, { again: "s", choice: "DENY_ONCE" }), { code: "denied", undone: true });
  // The words of the letter may come inside of why it failed. What Google says for programs goes before, and its own sentences are only good whole.
  for (const words of ["user declined", "Your administrator has blocked"]) for (const status of ["DEADLINE_EXCEEDED", "INTERNAL", null]) {
    there.faults.send_message = { result: { isError: true, content: [{ type: "text", text: `Could not finish «${words}: el cartel».` }], ...(status ? { _meta: { "google.com/error": { status, message: words } } } : {}) } };
    await failsWith(one.send(key, MESSAGE), "unreachable", { undone: false });
  }
  for (const [text, code] of [["Action could not be completed. Your administrator has blocked third-party agents from performing this action.", "not_allowed"], ["Action canceled. The user declined the confirmation request.", "needs_confirmation"]]) { there.faults.send_message = { result: { isError: true, content: [{ type: "text", text }] } }; await failsWith(one.send(key, MESSAGE), code, { undone: true }); }
  // Google keeps quiet about these: it may have gone out, and nobody says that it did not.
  for (const fault of [408, 409, 421, 499, 500, { error: { code: -32603, message: "x" } }, { result: { isError: true, content: [{ type: "text", text: "Something went wrong" }] } }, { result: {} }, { result: { structuredContent: {} } }]) { there.faults.send_message = fault; await failsWith(one.send(key, MESSAGE), "unreachable", { undone: false }).catch((error) => { throw Object.assign(error, { message: JSON.stringify(fault) + " " + error.message }); }); }
  there.faults.send_message = "cut";
  await failsWith(one.send(key, MESSAGE), "unreachable", { undone: false });
  assert.equal(there.sent.length, 1, "this one did go out");
  // Without the note of before, nothing goes.
  there.faults = {};
  await assert.rejects(one.send(key, MESSAGE, async () => { throw Error("disk"); }), /disk/);
  assert.equal(there.sent.length, 1);
});

test("it goes only to the places of Google, and never follows it elsewhere", async (t) => {
  const seen = [], elsewhere = async (address, { redirect, method }) => { seen.push([String(address), redirect, method]); return new Response("", { status: 302, headers: { location: "https://evil.example.test/" } }); };
  const real = google({ sends: true, fetchImpl: elsewhere }), registration = REGISTRATION;
  await failsWith(real.open({ key: "k", time: 100, registration }, () => null), "unreachable");
  assert.equal(await real.page.end({ key: "k" }), false);
  assert.deepEqual(seen, [["https://oauth2.googleapis.com/token", "manual", "POST"], ["https://oauth2.googleapis.com/revoke", "manual", "POST"]]);
  assert.deepEqual([real.servers, real.tie, real.key, real.limit, real.accepted], [["accounts.google.com", "oauth2.googleapis.com", "openidconnect.googleapis.com", "gmailmcp.googleapis.com"], "https://oauth2.googleapis.com https://gmailmcp.googleapis.com", "renewable", "provider", false]);
  // What the installer says of it is what it does.
  assert.deepEqual(JSON.parse(readFileSync(new URL("../deploy/server/mail-out/pages.json", import.meta.url), "utf8")).filter(({ id }) => id === real.id), [{ id: real.id, name: real.name, servers: real.servers }]);
  assert.ok(Object.values(PLACES).every((one) => one.startsWith("https://")));
  // The secret in the place of the identifier would be shown.
  assert.deepEqual([REGISTRATION.client, REGISTRATION.secret, "", "x.apps.googleusercontent.com.evil.example", " " + REGISTRATION.client].map(real.page.registers), [true, false, false, false, false]);
  assert.equal(new URL(real.page.go({ registration, back: BACK, state: "s", nonce: "n", challenge: "c", account: "marta@tejado.test", what: "send" })).searchParams.has("client_secret"), false);
});
