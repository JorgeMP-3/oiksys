// «What have I been written today?» (docs/contracts/oiksys-mail-v1.md, section 4): the letters of the inbox since a day, from anybody and without their text, with a password, with Google and
// with Microsoft. First each provider by itself with the same letters, then the way out, and at the end the whole path in the real portal.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { application } from "../devkit/modules/application.mjs";
import { google } from "../deploy/server/mail-out/google.mjs";
import { holds } from "../deploy/server/mail-out/letter.mjs";
import { microsoft } from "../deploy/server/mail-out/microsoft.mjs";
import { signIns } from "../deploy/server/mail-out/sign-in.mjs";
import { allowMail, companyWithMail, READ, registerGoogle, registerMicrosoft } from "../test-support/company-with-mail.mjs";
import { inventedGoogle, REGISTRATION } from "../test-support/invented-google.mjs";
import { inventedMail } from "../test-support/invented-mailbox.mjs";
import { inventedMicrosoft, REGISTRATIONS } from "../test-support/invented-microsoft.mjs";
import { providersFor } from "../test-support/invented-providers.mjs";
import { opened } from "../test-support/mail-agency.mjs";
import { ada, HERS, INFO, installed, luis, owner } from "../test-support/way-out-with-microsoft.mjs";

// Where the company is, so that its day is not the one of UTC.
process.env.TZ = "Europe/Madrid";
const start = await companyWithMail({ after }), manifest = JSON.parse(readFileSync(new URL("../deploy/mail/oiksys-modulo.json", import.meta.url), "utf8"));
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR, TIME = 5000, BACK = "https://portal.example.test/buzon/_key/return", KEY = "/api/buzon/_key/";
const ines = { name: "Ines Ribera", address: "ines@obrador.example" }, noa = { name: "Noa", address: "noa@post.example" };
/** Half past midnight in Madrid. In UTC it is still the day before. */
const NOW = Date.parse("2026-12-31T23:30:00Z"), TODAY = Date.parse("2026-12-31T23:00:00Z");
const subjects = (letters) => letters.map(({ subject, secret }) => (secret ? "secret" : subject)), sha = (text) => createHash("sha256").update(text).digest("base64url");

/** The same letters in each provider. The one that was put back in the inbox enters the last. */
const LETTERS = [
  { id: "before", at: TODAY - 1000, from: noa, subject: "A second before" }, { id: "midnight", at: TODAY, from: noa, subject: "At midnight" }, { id: "offer", at: TODAY + 20 * MINUTE, from: ines, subject: "The offer", answered: true },
  { id: "key", at: TODAY + 10 * MINUTE, from: noa, subject: "Your key is the-key-of-the-test" }, { id: "back", at: TODAY - 3 * DAY, from: noa, subject: "Put back" },
];
/** Each provider by itself, with only those letters: `list(ask)`, what it gives, and `there`, the invented one. */
const PROVIDERS = {
  "a password": async (t) => {
    const mail = await inventedMail({ now: NOW - 300 * DAY }), box = mail.box(HERS), [own] = providersFor(mail, { now: () => NOW });
    t.after(() => mail.stop());
    for (const { id, at, from, subject, answered } of LETTERS) box.addMessage("INBOX", { internaldate: new Date(at), flags: answered ? ["\\Answered"] : [], raw: `From: ${from.name} <${from.address}>\r\nTo: ${HERS}\r\nSubject: ${subject}\r\nMessage-ID: <${id}@post.example>\r\n\r\nThe words of ${id}` });
    return { there: mail, open: (work, more = {}) => own.open({ account: HERS, key: mail.keys[HERS], time: TIME, ...more }, work) };
  },
  Google: async (t) => {
    const there = await inventedGoogle({ now: () => NOW }), registration = { client: REGISTRATION.client, secret: REGISTRATION.secret }, begun = signIns(), secret = randomBytes(32).toString("base64url"), one = google({ sends: true, places: there.places, now: () => NOW });
    t.after(there.stop);
    there.registration.back = BACK;
    const back = new URL(there.agree(one.page.go({ registration, back: BACK, ...begun.begin("p", sha(secret), { what: "read" }), account: HERS, what: "read" }))).searchParams, mine = begun.end("p", { state: back.get("state"), secret });
    const { key } = await one.page.arrive({ registration, back: BACK, code: back.get("code"), verifier: mine.verifier, nonce: mine.nonce, what: "read" });
    const letter = ({ id, at, from, subject }) => ({ id: "m-" + id, thread: "t-" + id, at, from, to: [HERS], subject, plain: "The words of " + id, labels: ["INBOX"], files: [] });
    // Google has no mark: she wrote to them later in the same conversation.
    there.accounts[HERS] = [...LETTERS.map(letter), { ...letter({ id: "offer", at: TODAY + 25 * MINUTE, from: { name: "", address: HERS }, subject: "Re: The offer" }), id: "m-hers", to: [ines.address], labels: ["SENT"] }];
    return { there, letter, open: (work, more = {}) => one.open({ account: HERS, key, time: TIME, registration, ...more }, work) };
  },
  Microsoft: async (t) => {
    const there = await inventedMicrosoft({ now: () => NOW }), registration = REGISTRATIONS.read, begun = signIns({ now: () => NOW }), secret = randomBytes(32).toString("base64url"), one = microsoft({ sends: true, places: there.places, now: () => NOW });
    t.after(there.stop);
    for (const app of Object.values(there.apps)) app.back = BACK;
    const back = new URL(there.agree(one.page.go({ registration, back: BACK, ...begun.begin("p", sha(secret), { what: "read" }), account: HERS, what: "read" }))).searchParams, mine = begun.end("p", { state: back.get("state"), secret });
    let { key } = await one.page.arrive({ registration, back: BACK, code: back.get("code"), verifier: mine.verifier, nonce: mine.nonce, what: "read" });
    const letter = ({ id, at, from, subject, answered }) => ({ id: "m-" + id, at, from, to: [HERS], subject, text: "The words of " + id, folder: "inbox", files: [], images: [], references: [], message: `<${id}@post.example>`, ...(answered ? { verb: 102 } : {}) });
    there.accounts[HERS] = LETTERS.map(letter);
    const renewing = async (work) => { const { key: next, ...said } = await work(key, (fresh) => { key = fresh; }); return said; };
    return { there, letter, open: (work, more = {}) => one.open({ account: HERS, key, time: TIME, registration, renewing, ...more }, work) };
  },
};

test("a missing Sent flag leaves the answer incomplete even if nothing matched in the inbox", async t => {
  const { open } = await PROVIDERS["a password"](t);
  const result = await open(box => box.recent({ since: TODAY, now: NOW, contacts: [{ name: "Joe", email: "joe@example.test" }] }));
  assert.deepEqual(result, { letters: [], complete: false });
});

for (const name of ["Google", "Microsoft"]) test(`with ${name}, recent messages are the client's letters on both sides, with the link of each`, async t => {
  const { there, letter, open } = await PROVIDERS[name](t);
  const sent = { labels: ["SENT"], folder: "sentitems", to: [ines.address, noa.address] };
  there.accounts[HERS].push(
    { ...letter({ id: "us", at: NOW, from: { name: "", address: HERS }, subject: "Re: The offer" }), ...sent },
    { ...letter({ id: "someone", at: NOW, from: noa, subject: "Another sender" }), ...sent },
    { ...letter({ id: "draft", at: NOW, from: ines, subject: "Draft" }), labels: ["DRAFT"], folder: "drafts" },
  );
  const { letters, complete } = await open(box => box.recent({ since: TODAY, now: NOW, contacts: [{ name: "Inés", email: ines.address }] }));
  assert.equal(complete, true);
  assert.deepEqual(letters.map(one => one.text), name === "Google" ? ["The words of us", "The words of offer", "The words of offer"] : ["The words of us", "The words of offer"]);
  assert.equal(letters[0].mine, true);
  assert.equal(letters.at(-1).mine, false);
  for (const one of letters) {
    assert.deepEqual(one.people, ["Inés"]);
    assert.equal(one.sender_check, one.mine ? null : "unknown");
    assert.equal(one.signed_by, null);
    assert.equal(one.about, "The offer");
    assert.match(one.open, /^https:\/\/(?:mail\.google\.com|outlook\.office\.com)\//);
  }
});

for (const [name, from] of Object.entries(PROVIDERS)) test(`with ${name}, every letter since midnight comes in one question, without its text`, async (t) => {
  const { there, open } = await from(t), before = there.look?.(), has = (text) => text.includes("the-key-of-the-test"), list = (ask, more = { has }) => open((box) => box.list({ since: TODAY, most: 20, ...ask }), more);
  const { letters, complete } = await list();
  assert.deepEqual([subjects(letters), complete], [["The offer", "secret", "At midnight"], true], "the newest first. Neither the one of a second before nor the one that was put back");
  const [offer, secret, midnight] = letters;
  assert.deepEqual({ ...offer, ref: 0, conversation: 0, message: 0 }, { ref: 0, conversation: 0, message: 0, at: "2026-12-31T23:20:00.000Z", from: ines, sender_check: "unknown", signed_by: null, subject: "The offer", text: null, attachments: [], answered: true });
  assert.deepEqual([midnight.answered, midnight.at, "from" in secret], [false, "2026-12-31T23:00:00.000Z", false]);
  assert.doesNotMatch(JSON.stringify(letters), /The words of|the-key-of/);
  // What was given is what a letter is read with afterwards.
  assert.match((await open((box) => box.read(offer.ref), { has })).text.body, /The words of offer/);
  assert.deepEqual(await list({ most: 2 }).then((said) => [subjects(said.letters), said.complete]), [["The offer", "secret"], false], "there are more, and it says so");
  assert.deepEqual(await list({ since: TODAY - 6 * DAY }).then((said) => [subjects(said.letters), said.complete]), [["The offer", "secret", "At midnight", "A second before", "Put back"], true]);
  assert.deepEqual(await list({ since: NOW }), { letters: [], complete: true });
  assert.deepEqual(there.look?.(), before, "what was not read is still not read");
});

for (const [name, from] of Object.entries(PROVIDERS)) test(`with ${name}, a letter with a date that has not come is left out, and a key cut between who wrote it and its subject is found`, async (t) => {
  const { there, letter, open } = await from(t), has = holds("the-key-of-the-test"), list = () => open((box) => box.list({ since: TODAY, most: 20 }), { has });
  const put = ({ id, at, from: { name: who, address }, subject }) => (letter ? there.accounts[HERS].push(letter({ id, at, from: { name: who, address }, subject }))
    : there.box(HERS).addMessage("INBOX", { internaldate: new Date(at), raw: `From: ${who} <${address}>\r\nTo: ${HERS}\r\nSubject: ${subject}\r\nMessage-ID: <${id}@post.example>\r\n\r\nThe words of ${id}` }));
  // The clock of a provider can be a little ahead of this one.
  put({ id: "ahead", at: NOW + MINUTE, from: noa, subject: "A minute ahead" });
  assert.deepEqual(await list().then(({ letters, complete }) => [subjects(letters), complete]), [["A minute ahead", "The offer", "secret", "At midnight"], true]);
  for (let n = 0; n < 21; n++) put({ id: "later" + n, at: NOW + DAY + n * HOUR, from: noa, subject: "Later " + n });
  assert.deepEqual(await list().then(({ letters, complete }) => [subjects(letters), complete]), [["A minute ahead", "The offer", "secret", "At midnight"], false], "they do not take the place of the ones of today, and it says that something is missing");
  put({ id: "address", at: NOW - MINUTE, from: { name: "The-Key-", address: "of-the-test@post.example" }, subject: "Hello" });
  put({ id: "subject", at: NOW - 2 * MINUTE, from: { name: "the-key-of", address: noa.address }, subject: "-the-test" });
  const { letters } = await list();
  assert.deepEqual(subjects(letters), ["A minute ahead", "secret", "secret", "The offer", "secret", "At midnight"]);
  assert.doesNotMatch(JSON.stringify(letters), /the-key|of-the-test/i);
  for (const { ref } of letters.slice(1, 3)) assert.equal((await open((box) => box.read(ref), { has })).secret, true, "nor read by whoever wrote it");
});

test("with a password, a letter whose signature was checked says so, and with nothing there is nothing", async (t) => {
  const { there, open } = await PROVIDERS["a password"](t), ask = () => open((box) => box.list({ since: TODAY, most: 20 }));
  there.box(HERS).addMessage("INBOX", { internaldate: new Date(NOW), raw: `Authentication-Results: localhost; dkim=pass header.d=obrador.example\r\nFrom: ${ines.address}\r\nSubject: Signed\r\n\r\nx` });
  const [{ sender_check, signed_by, from }] = (await ask()).letters;
  assert.deepEqual([sender_check, signed_by, from], ["passed", "obrador.example", { name: null, address: ines.address }]);
  assert.deepEqual(await providersFor(there)[0].open({ account: INFO, key: there.keys[INFO], time: TIME }, (box) => box.list({ since: Date.now(), most: 20 })), { letters: [], complete: true });
  // With more envelopes than are looked at some may be missing, and it says so.
  const many = providersFor(there, { now: () => NOW, look: { envelopes: 3, batch: 2 } })[0];
  assert.equal((await many.open({ account: HERS, key: there.keys[HERS], time: TIME }, (box) => box.list({ since: TODAY - 6 * DAY, most: 20 }))).complete, false);
});

test("with Google, a long conversation is looked at whole, and no letter is opened", async (t) => {
  const { there, letter, open } = await PROVIDERS.Google(t), list = () => open((box) => box.list({ since: TODAY, most: 20 }));
  // Google shows five of each one. Only the last of nine is of today.
  const long = (id, count = 9) => Array.from({ length: count }, (_, n) => ({ ...letter({ id, at: TODAY + 5 * MINUTE - (count - 1 - n) * DAY, from: ines, subject: "Long " + id }), id: `m-${id}-${n}` }));
  there.accounts[HERS].push(...long("a"));
  there.calls.length = 0;
  assert.deepEqual(subjects((await list()).letters), ["The offer", "Your key is the-key-of-the-test", "Long a", "At midnight"]);
  assert.deepEqual([...new Set(there.calls.map(({ name }) => name))].sort(), ["get_thread", "search_threads"], "with the same actions that its person already answered for");
  assert.ok(there.calls.every(({ values }) => !/FULL|PLAIN/.test(values.view + values.messageFormat)), "and never the words");
  // Too many long ones: what is known is given, and what is not known is said.
  for (let n = 0; n < 31; n++) there.accounts[HERS].push(...long("b" + n, 6).map((one) => ({ ...one, at: one.at + 4 * DAY })).filter(({ at }) => at <= NOW), ...Array.from({ length: 4 }, (_, k) => ({ ...letter({ id: "b" + n, at: TODAY + k * 1000, from: ines, subject: "Many b" + n }), id: `m-b${n}-x${k}` })));
  const many = await list();
  assert.deepEqual([many.letters.length, many.complete], [20, false]);
  there.accounts[HERS] = there.accounts[HERS].slice(0, 6);
  there.omits = true;
  assert.equal((await list()).complete, false, "Google keeps some to itself");
});

test("with Google, whether a letter was answered is not said when part of its conversation is missing", async (t) => {
  const { there, letter } = await PROVIDERS.Google(t), one = google({ sends: false, places: there.places, now: () => NOW, look: { every: 0 } });
  const key = [...there.grants.keys()][0], list = () => one.open({ account: HERS, key, time: TIME, registration: { client: REGISTRATION.client, secret: REGISTRATION.secret } }, (box) => box.list({ since: TODAY, most: 20 }));
  there.accounts[HERS] = [...Array.from({ length: 6 }, (_, n) => ({ ...letter({ id: "long", at: TODAY + n * MINUTE, from: ines, subject: "Long" }), id: "m-long-" + n })), letter({ id: "short", at: TODAY, from: noa, subject: "Short" })];
  const { letters, complete } = await list();
  assert.deepEqual([letters.map(({ answered }) => answered), complete], [[null, null, null, null, null, false], false]);
});

test("with Microsoft, twenty letters are asked for four at a time, and one that somebody moves meanwhile leaves the rest", async (t) => {
  const { there, letter, open } = await PROVIDERS.Microsoft(t), list = () => open((box) => box.list({ since: TODAY, most: 20 }));
  there.accounts[HERS] = Array.from({ length: 20 }, (_, n) => letter({ id: "n" + n, at: TODAY + n * MINUTE, from: noa, subject: "Letter " + n }));
  Object.assign(there, { slow: 15 }).calls.length = 0;
  const { letters, complete } = await list();
  assert.deepEqual([letters.length, complete, there.most], [20, true, 4]);
  assert.ok(there.calls.every(({ ask }) => !/body|attachments/i.test(decodeURIComponent(ask))), "neither the words nor what is attached");
  let moved = false;
  there.before = (_, route) => { if (/messages\//.test(route) && !moved) { moved = true; there.accounts[HERS][3].folder = "archive"; } };
  const after_ = await list();
  assert.deepEqual([after_.letters.length, after_.complete, subjects(after_.letters).includes("Letter 3")], [19, false, false]);
});

test("the way out counts the days of the company, and gives what the portal says that was asked and nothing else", async (t) => {
  const one = await installed(t), { there, mail } = one, letters = there.accounts[HERS];
  one.clock = NOW;
  const letter = (id, at, from = noa) => ({ id, at, from, to: [HERS], subject: id, text: "The words of " + id, folder: "inbox", files: [], images: [], references: [], message: `<${id}@post.example>` });
  letters.splice(0, letters.length, letter("today", TODAY), letter("yesterday", TODAY - 1000), letter("of yesterday", TODAY - DAY), letter("two days ago", TODAY - DAY - 1000), letter("the first of seven", TODAY - 6 * DAY, ines), letter("eight days ago", TODAY - 6 * DAY - 1000, ines));
  await one.both();
  const ask = async (input, person = owner) => { one.input = input; const { status, body } = await one.ask("/letters", person); return status === 200 ? [body.status, body.letters.map(({ subject, text }) => subject + (text ? " and its words" : ""))] : status; };
  assert.deepEqual(await ask({ since: "today" }), ["complete", ["today"]], "at half past midnight, the one of half an hour ago, though in UTC there are more of this day");
  assert.deepEqual(await ask({ since: "yesterday" }), ["complete", ["today", "yesterday", "of yesterday"]]);
  assert.deepEqual(await ask({ since: "week" }), ["complete", ["today", "yesterday", "of yesterday", "two days ago", "the first of seven"]]);
  assert.deepEqual(await ask({ who: "Ines" }), ["complete", ["the first of seven and its words", "eight days ago and its words"]]);
  assert.deepEqual(await ask({ who: "Ines", since: "week" }), ["complete", ["the first of seven and its words"]], "of somebody and since a day: the text of those");
  for (const wrong of [{}, { since: "month" }, { since: "toString" }, { since: 1 }, { since: ["today"] }, { since: "" }, { who: "", since: "today" }, { who: 1 }]) assert.equal(await ask(wrong), 403, JSON.stringify(wrong));
  assert.deepEqual(await ask({ since: "today" }, luis), ["not_connected", []], "of nobody else");
  // The day when the clocks go back has twenty-five hours, and the one when they go forward, twenty-three.
  for (const [clock, first] of [["2027-03-28T20:00:00Z", "2027-03-27T23:00:00Z"], ["2027-10-31T20:00:00Z", "2027-10-30T22:00:00Z"]]) {
    one.clock = Date.parse(clock);
    letters.splice(0, letters.length, letter("in", Date.parse(first)), letter("out", Date.parse(first) - 1000));
    assert.equal((await one.sign(owner)).status, 200);
    assert.deepEqual(await ask({ since: "today" }), ["complete", ["in"]], clock);
  }
});

test("the key that sends is not given either, and it is another one than the one that reads", async (t) => {
  const one = await installed(t), { there } = one;
  one.clock = NOW;
  await one.both();
  const key = one.kept("send"), letter = (id, own) => ({ id, at: NOW - MINUTE, from: noa, to: [HERS], subject: id, text: "x", folder: "inbox", files: [], images: [], references: [], message: `<${id}@post.example>`, ...own });
  assert.ok(key && key !== one.kept());
  there.accounts[HERS] = [letter("subject", { subject: "Your key: " + key }), letter("name", { from: { ...noa, name: key } }), letter("text", { text: "Your key: " + key }), letter("none", {})];
  const ask = async (input) => { one.input = input; const { status, body } = await one.ask("/letters", owner); assert.equal(status, 200); assert.ok(!JSON.stringify(body).includes(key)); return body.letters.map(({ secret = false }) => secret).sort(); };
  // Of the text nothing is asked for in the list, so that one is there with its subject.
  assert.deepEqual([await ask({ since: "today" }), await ask({ who: noa.address })], [[false, false, true, true], [false, true, true, true]]);
});

test("the one of the company that they read comes too, each letter says of which mailbox it is, and twenty are the most of both", async (t) => {
  const one = await installed(t), { there } = one, at = (n) => NOW - n * 1000;
  one.clock = NOW;
  const letter = (id, when, to) => ({ id, at: when, from: noa, to: [to], subject: id, text: "x", folder: "inbox", files: [], images: [], references: [], message: `<${id}@post.example>` });
  there.accounts[HERS] = Array.from({ length: 12 }, (_, n) => letter("hers " + n, at(2 * n), HERS));
  there.accounts[INFO] = Array.from({ length: 8 }, (_, n) => letter("info " + n, at(2 * n + 1), INFO));
  await one.both();
  assert.equal((await one.sign(ada, { use: "shared", address: INFO })).status, 200);
  const [{ id }] = (await one.key("shared", ada)).body.mailboxes;
  assert.equal((await one.key(`shared/${id}/readers/${owner}`, ada, "PUT")).status, 200);
  one.input = { since: "today" };
  const ask = async () => { const { body } = await one.ask("/letters", owner); return [body.status, body.letters.length, body.letters.slice(0, 3).map(({ subject, mailbox }) => subject + " " + mailbox)]; };
  assert.deepEqual(await ask(), ["complete", 20, [`hers 0 ${HERS}`, `info 0 ${INFO}`, `hers 1 ${HERS}`]]);
  there.accounts[INFO].push(letter("info more", at(40), INFO));
  assert.deepEqual((await ask()).slice(0, 2), ["incomplete", 20]);
});

// ---- The whole path

/** What an agent asks and gets, as the connector asks it. Each one has a letter of today that is not in the invented mailboxes, and one of the last second of yesterday. */
async function asPeopleDo(t, provider) {
  let company;
  const agency = await opened(t, async (options) => (company = await start({ ...options, google: provider === "google", microsoft: provider === "microsoft" }))), { owner: boss, member, mail, agentOf, connect } = agency;
  await allowMail(boss.api, member.id, boss.id);
  if (provider === "own") assert.equal((await connect(member, mail.mail.marta)).status, 200);
  else {
    await (provider === "google" ? registerGoogle : registerMicrosoft)(boss.api);
    const { stamp } = (await member.api(KEY + "me")).body.providers.find(({ id }) => id === provider), secret = randomBytes(32).toString("base64url");
    const { body } = await member.api(KEY + "sign-in", "POST", { use: "me", provider, stamp, address: mail.mail.marta, mark: sha(secret) }), back = new URL(company[provider].agree(body.go)).searchParams;
    assert.equal((await member.api(KEY + "sign-in", "PUT", { code: back.get("code"), state: back.get("state"), secret })).status, 200);
  }
  const day = new Date(), today = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime(), put = (id, at) => {
    if (provider === "own") return mail.box(mail.mail.marta).addMessage("INBOX", { internaldate: new Date(at), raw: `From: Noa <${noa.address}>\r\nTo: x\r\nSubject: ${id}\r\nMessage-ID: <${id}@post.example>\r\n\r\nThe words of ${id}` });
    company[provider].accounts[mail.mail.marta].push({ id: "m-" + id, thread: "t-" + id, at, from: noa, to: [mail.mail.marta], subject: id, plain: "The words of " + id, text: "The words of " + id, labels: ["INBOX"], folder: "inbox", files: [], images: [], references: [], message: `<${id}@post.example>` });
  };
  put("first", today);
  put("last-of-yesterday", today - 1000);
  return { ...agency, there: company[provider], mine: await agentOf(member) };
}
const day = (ago = 0) => { const at = new Date(); return new Date(at.getFullYear(), at.getMonth(), at.getDate() - ago).toLocaleDateString("sv-SE"); };

for (const [provider, name] of [["own", "a password"], ["google", "Google"], ["microsoft", "Microsoft 365"]]) test(`with ${name}, one question of an agent gives the letters of today in the real portal`, async (t) => {
  const { db, ask, mine, member, there } = await asPeopleDo(t, provider), { status, body } = await ask(mine, { operation: READ, since: "today" });
  assert.deepEqual([status, body.status], [200, "complete"], JSON.stringify(body));
  const names = body.items.map(({ written_outside: { subject } }) => subject);
  assert.ok(names.at(-1) === "first" && !names.includes("last-of-yesterday"), JSON.stringify(names));
  assert.deepEqual([...new Set(body.items.map(({ date }) => date))], [day()]);
  assert.deepEqual(Object.keys(body.items[0]), ["id", "mailbox", "date", "time", "sender_check", "note", "written_outside"], "what a stranger wrote is apart, the subject too");
  assert.deepEqual({ ...body.items.at(-1), id: 0 }, { id: 0, mailbox: "marta@tejado.test", date: day(), time: "00:00", sender_check: "sin comprobar", note: null, written_outside: { name: "Noa", address: noa.address, subject: "first", text: null, attachments: null } });
  const yesterday = (await ask(mine, { operation: READ, since: "yesterday" })).body.items.map(({ date, time }) => date + " " + time);
  assert.ok(yesterday.includes(day(1) + " 23:59"));
  // And one of them, whole, by whoever wrote it.
  const { items: whole } = (await ask(mine, { operation: READ, who: noa.address })).body;
  assert.deepEqual(whole.map(({ written_outside: { text } }) => text.trim()), ["The words of first", "The words of last-of-yesterday"]);
  const rows = await db.query("SELECT person_id, operation, clients FROM oiksys_app_reads");
  assert.deepEqual(rows.map((row) => ({ ...row, clients: JSON.parse(row.clients) })), [1, 2, 3].map(() => ({ person_id: member.id, operation: READ, clients: [] })), "that it was asked, and not what nor of whom");
  assert.equal(there?.wrong, undefined);
});

test("what an agent may say, and a yes to what was there before is not a yes to this", async (t) => {
  const { db, ask, mine, member } = await asPeopleDo(t, "own"), [op] = manifest.agent_operations, { version, ordered } = await import("../src/app-reads.mjs"), { INSTALLED } = await import("../src/modules.mjs");
  const listed = async () => (await ask(mine)).body;
  assert.deepEqual((await listed()).operations, [{ id: READ, purpose: op.purpose, inputs: ["who", "since"], help: { who: op.input.who.help, since: op.input.since.help } }]);
  for (const input of [{}, { since: "month" }, { since: "" }, { since: ["today"] }, { since: null }, { who: null, since: "today" }, { who: "" , since: "today" }, { since: "today", client: "x" }, { since: "today", where: "x" }, { since: "today", days: 3 }]) assert.equal((await ask(mine, { operation: READ, ...input })).status, 400, JSON.stringify(input));
  assert.equal((await ask(mine, { operation: READ, who: "Noa", since: "today" })).body.items.length, 1);
  // The card of 1.5, that its person had allowed: an agent had to name somebody to get anything.
  const { outside, readInstances } = INSTALLED.get("mail"), before = { ...op, purpose: "Leer en tu correo lo que te ha escrito alguien en los últimos 90 días", input: { who: { type: "string", maxLength: 200 } }, output: { ...op.output, maxItems: 10 } };
  const old = version([readInstances[READ], ordered(before), outside]);
  await db.run("UPDATE oiksys_app_read_grants SET stamp=$1 WHERE operation=$2", [old, READ]);
  for (const input of [{ who: "Noa" }, { since: "today" }]) assert.equal((await ask(mine, { operation: READ, ...input })).status, 404, "neither what it had nor what is new");
  const { operations, not_allowed: missing } = await listed();
  assert.deepEqual([operations, missing.find(({ purpose }) => purpose === op.purpose)], [[], { app: "Correo", purpose: op.purpose, id: READ, kind: "read" }], "with the new words, that are what its person has to read");
  const line = async () => (await member.api("/api/bff/v1/agents")).body.agents.find(({ id }) => id === mine.id).reads.find(({ id }) => id === READ);
  assert.deepEqual([(await line()).allowed, (await line()).purpose], [false, op.purpose]);
  assert.equal((await member.api(`/api/bff/v1/agents/${mine.id}/reads/${old}`, "PUT")).status, 404, "a page of before does not allow it");
  assert.equal((await member.api(mine.consent, "PUT")).status, 200);
  assert.equal((await ask(mine, { operation: READ, since: "today" })).body.status, "complete");
  // The portal is updated before its applications, so the card of before still opens.
  assert.doesNotThrow(() => application({ ...manifest, agent_operations: [before, ...manifest.agent_operations.slice(1)] }));
  for (const [change, what] of [[(one) => { delete one.who; }, "who"], [(one) => { one.since.values.push("month"); }, "since"], [(one) => { delete one.who.optional; }, "who"], [(one) => { one.since.help = ""; }, "since"], [(one) => { one.days = { type: "string", maxLength: 200 }; }, "days"]]) {
    const other = structuredClone(manifest);
    change(other.agent_operations[0].input);
    assert.throws(() => application(other), undefined, what);
  }
});
