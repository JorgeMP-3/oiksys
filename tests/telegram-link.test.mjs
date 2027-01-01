// The bot of the company and the Telegram of each person (docs/contracts/oiksys-telegram-v1.md, sections 2, 3 and 6): with the real portal, the real way out and an invented Telegram.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { BOT, companyWithTelegram, linked, ME } from "../test-support/company-with-telegram.mjs";
import t from "../deploy/server/telegram-out/es.mjs";

const start = await companyWithTelegram(test);
const me = async (who) => (await who.api(ME)).body, codeOf = async (who) => new URL((await who.api(ME, "POST", {})).body.open).searchParams.get("start"), soon = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));
/** What the database and the folder of the keys have, as somebody who took them would read them. */
const kept = ({ keep, keys, folder }) => ["registration", "connections", "sends", "outside", "record"].map((table) => JSON.stringify(keep.db.prepare("SELECT * FROM " + table).all())).join() + keys().map((name) => readFileSync(join(folder, name), "latin1")).join();

test("The bot is put once Telegram says whose key it is, and nobody gets the key back", { timeout: 60_000 }, async (t_) => {
  const company = await start(), { owner, member, permit, phone, register } = company;
  t_.after(company.close);
  await permit([owner.id, "telegram", "leer"], [member.id, "telegram", "leer"]);
  assert.deepEqual([(await me(owner)).state, (await me(owner)).administers, (await me(member)).administers], ["not_ready", true, false]);
  assert.equal((await member.api(ME, "POST", {})).status, 409, "without a bot there is no code");
  for (const [who, method, body] of [[member, "GET"], [member, "PUT", { key: "x" }], [member, "DELETE"]]) assert.equal((await who.api(BOT, method, body)).status, 403);
  const key = phone.newBot(), refused = async (text, status, code) => { const said = await register(text); assert.deepEqual([said.status, said.body.error.code], [status, code]); assert.equal((await owner.api(BOT)).body.state, "none"); };
  await refused("not a key", 422, "key_refused");
  await refused(key.slice(0, -1), 422, "key_refused");
  phone.other = true;
  await refused(key, 409, "bot_in_use");
  phone.other = false;
  phone.faults.getMe = 500;
  await refused(key, 503, "outside_unavailable");
  phone.faults.getMe = (given, secret) => [200, { ok: true, result: { id: 8100000001, is_bot: true, first_name: secret, username: "AlamedaAvisosBot" } }];
  await refused(key, 503, "outside_unavailable");
  phone.faults = {};
  const answer = await register(` ${key}\n`);
  assert.deepEqual([answer.status, answer.body.state, answer.body.bot, answer.body.open], [200, "on", "Avisos de Alameda", "https://t.example.test/AlamedaAvisosBot"]);
  const everything = answer.text + (await owner.api(BOT)).text + (await owner.api(ME)).text + kept(company);
  assert.ok(!everything.includes(key.split(":")[1]));
  // Telegram does not take it any more: it is said, and nothing goes on.
  phone.revoke();
  await soon();
  assert.deepEqual([(await owner.api(BOT)).body.state, (await me(owner)).state], ["refused", "not_ready"]);
  assert.equal((await register()).status, 200);
  assert.deepEqual([(await owner.api(BOT)).body.state, (await me(owner)).state], ["on", "not_linked"]);
  assert.deepEqual(company.went, []);
});

test("A person links theirs with a code that is good once, and the bot says of whom it is", { timeout: 60_000 }, async (t_) => {
  let at = Date.now();
  const company = await start({ now: () => at }), { owner, member, permit, phone, register, keep } = company;
  t_.after(company.close);
  await permit([owner.id, "telegram", "leer"], [member.id, "telegram", "leer"]);
  await register();
  const { code, open, until } = (await owner.api(ME, "POST", {})).body, good = code.replace("-", "");
  assert.equal(open, "https://t.example.test/AlamedaAvisosBot?start=" + good);
  assert.match(good, /^[0-9A-HJKMNP-TV-Z]{8}$/);
  assert.equal(new Date(until) - at, 600_000);
  assert.deepEqual((await me(owner)).code, { until, state: "waiting" });
  assert.ok(!(await owner.api(ME)).text.includes(good), "the code is said once");
  assert.ok(!kept(company).includes(good) && !kept(company).includes(code), "it is only in the memory");
  // A stranger, with nothing and with what is not a code, gets the same sentence, once a minute, and learns nothing of the company.
  phone.write(666, "/start", "Nadie");
  assert.equal(await phone.said(666), t.bot.ask);
  phone.write(666, "hola, ¿quién trabaja ahí?", "Nadie");
  phone.write(666, "/start AAAAAAAA", "Nadie");
  await soon();
  assert.equal(phone.to(666).length, 1);
  assert.doesNotMatch(t.bot.ask, /Alameda/);
  // In a group, from a channel, or from a bot, a good code links nobody, and it is still good.
  for (const more of [{ chat: { id: -5, type: "group" } }, { from: { id: 77, is_bot: false } }, { from: { id: 10, is_bot: true } }, { date: Math.floor(at / 1000) - 700 }]) phone.write(10, "/start " + good, "Lucía", more);
  await soon();
  assert.equal((await me(owner)).state, "not_linked");
  // By hand, as people write it.
  phone.write(10, ` ${code.toLowerCase()} `, "Lucía\u202e\u2800 R.");
  assert.equal(await phone.said(10), t.bot.linked("Lucía Roble"));
  const mine = await me(owner);
  assert.deepEqual([mine.state, mine.account, mine.code, mine.bot], ["linked", "Lucía R.", null, "Avisos de Alameda"]);
  assert.ok(!kept(company).includes('"10"') && !/[^0-9]10[^0-9]/.test(JSON.stringify(keep.db.prepare("SELECT account,name FROM connections").all())), "the number of the chat is only in the encrypted file");
  // It was once. Another one with it gets nothing.
  phone.write(20, "/start " + good, "Otro");
  assert.equal(await phone.said(20), t.bot.ask);
  // What who is linked writes is read by nobody, and says so.
  phone.write(10, "vale", "Lucía");
  assert.equal(await phone.said(10, 1), t.bot.nobody);
  // Only the last one is good, and for ten minutes.
  const first = await codeOf(member), second = await codeOf(member);
  phone.write(21, "/start " + first);
  assert.equal(await phone.said(21), t.bot.ask);
  at += 600_001;
  phone.write(22, "/start " + second);
  assert.equal(await phone.said(22), t.bot.ask);
  assert.equal((await me(member)).state, "not_linked");
  // The Telegram of somebody else is not taken from them.
  assert.equal(await company.link(member, 10), t.bot.taken);
  assert.deepEqual([(await me(member)).code.state, (await me(member)).state, (await me(owner)).state], ["taken", "not_linked", "linked"]);
  assert.equal(await company.link(member, 30, "Mateo"), t.bot.linked("Mateo Lino"));
  assert.deepEqual(company.went, []);
});

test("After five wrong codes from one conversation its codes are not looked at for ten minutes", { timeout: 60_000 }, async (t_) => {
  let at = Date.now();
  const company = await start({ now: () => at }), { owner, member, permit, phone, register } = company;
  t_.after(company.close);
  await permit([owner.id, "telegram", "leer"], [member.id, "telegram", "leer"]);
  await register();
  for (let n = 0; n < 5; n++) phone.write(40, "/start AAAAAAA" + n);
  await soon();
  const code = await codeOf(member);
  phone.write(40, "/start " + code);
  await soon();
  assert.equal((await me(member)).state, "not_linked");
  phone.write(41, "/start " + code);
  assert.equal(await phone.said(41), t.bot.linked("Mateo Lino"), "nobody else pays for it");
});

test("A link ends when its person undoes it, loses the permission, has their agents ended or leaves", { timeout: 90_000 }, async (t_) => {
  const company = await linked(t_, start), { owner, member, permit, link, round, keep, phone, db } = company, there = () => keep.own(member.id) !== null;
  assert.equal((await member.api(ME, "DELETE")).body.state, "not_linked");
  assert.equal(company.keys().length, 2, "the bot and the owner");
  await link(member, 2);
  // Taking it away and giving it back in the same hour does not leave a link that nobody asked for again.
  await permit([member.id, "telegram", "leer", []]);
  assert.equal((await member.api(ME)).status, 403);
  await round();
  assert.equal(there(), false);
  await permit([member.id, "telegram", "leer"]);
  await link(member, 2);
  const { endAgents } = await import("../src/agents-generation.mjs");
  await endAgents(db, member.id);
  assert.equal((await me(member)).state, "not_linked");
  await link(member, 2);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [member.id]);
  await round();
  assert.equal(there(), false);
  assert.equal((await me(owner)).state, "linked");
  // Whoever leaves with a code in their hand does not link with it.
  await db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [member.id]);
  const code = await codeOf(member);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [member.id]);
  phone.write(3, "/start " + code);
  assert.equal(await phone.said(3), t.bot.ask);
  assert.equal(there(), false);
});

test("Another key of the same bot keeps the links, another bot ends them, and taking it out stops everything", { timeout: 60_000 }, async (t_) => {
  const company = await linked(t_, start), { owner, member, phone, register } = company;
  await register();
  assert.equal((await me(member)).state, "linked");
  const out = await owner.api(BOT, "DELETE"), polls = phone.polls;
  assert.deepEqual([out.body.state, out.body.bot, (await me(member)).state, company.keys().length], ["none", null, "not_ready", 2]);
  await soon(300);
  assert.ok(phone.polls <= polls + 1, "it does not listen any more");
  await register();
  assert.equal((await me(member)).state, "linked");
  await register(phone.newBot(8100000002, "OtroBot"));
  assert.deepEqual([(await me(member)).state, (await me(owner)).state, company.keys().length], ["not_linked", "not_linked", 1]);
});

test("Another program that reads the same bot is said, and what comes with the key inside links as nobody", { timeout: 60_000 }, async (t_) => {
  const company = await start({ times: { listen: 1 } }), { owner, permit, phone, register } = company;
  t_.after(company.close);
  await permit([owner.id, "telegram", "leer"]);
  const key = phone.newBot();
  await register(key);
  phone.other = true;
  for (let n = 0; n < 100 && (await owner.api(BOT)).body.state !== "taken"; n++) await soon(50);
  assert.equal((await owner.api(BOT)).body.state, "taken");
  phone.other = false;
  const { open } = (await owner.api(ME, "POST", {})).body;
  phone.write(50, "/start " + new URL(open).searchParams.get("start"), key.replace(/(.{9})/g, "$1\u200b"));
  await phone.said(50);
  const mine = await me(owner);
  assert.deepEqual([mine.state, mine.account], ["linked", null]);
  assert.equal((await owner.api(BOT)).body.state, "on");
});

/** Does something once, just before the way out asks for an address that has `part`: in this test nothing else asks with `fetch` for it. */
function meanwhile(t_, part, work) {
  const real = globalThis.fetch, back = () => { globalThis.fetch = real; };
  t_.after(back);
  globalThis.fetch = async (url, given) => { if (String(url).includes(part)) { back(); await work(); } return real(url, given); };
}

test("What moves while a Telegram is being linked, or a key put, is looked at again before it is kept", { timeout: 60_000 }, async (t_) => {
  const company = await start(), { owner, member, permit, phone, register, db } = company;
  t_.after(company.close);
  await permit([owner.id, "telegram", "leer"], [member.id, "telegram", "leer"]);
  // Whoever puts the key stops having the permission while Telegram answers.
  meanwhile(t_, "/getUpdates", () => permit([owner.id, "telegram", "leer", []]));
  assert.equal((await register()).status, 403);
  assert.equal(company.keys().length, 0);
  await permit([owner.id, "telegram", "leer"]);
  await register();
  // Another bot is put while the first one is linking: nobody has spoken to the new one, and it could not write to them.
  let code = await codeOf(member);
  meanwhile(t_, "/personas/" + member.id, async () => assert.equal((await register(phone.newBot(8100000002, "OtroBot"))).status, 200));
  phone.write(20, "/start " + code, "Mateo");
  assert.equal(await phone.said(20), t.bot.ask);
  assert.deepEqual([(await me(member)).state, (await me(member)).bot, company.keys().length], ["not_linked", "Avisos de Alameda", 1]);
  // Whoever is no longer of the team, with a code in their hand and by direct request.
  code = await codeOf(member);
  await db.run("UPDATE local_membership SET member_type='client' WHERE user_id=$1", [member.id]);
  phone.write(21, "/start " + code, "Mateo");
  assert.equal(await phone.said(21), t.bot.ask);
  for (const [address, method, body] of [[ME], [ME, "POST", {}], [ME, "DELETE"], [BOT]]) assert.equal((await member.api(address, method, body)).status, 403, method);
  assert.equal(company.keys().length, 1);
});

test("Cut half way, nobody is linked by half: the code is asked for again, and a link that was kept stays", { timeout: 60_000 }, async (t_) => {
  const company = await start(), { owner, member, permit, phone, register, link, restart, keep } = company;
  t_.after(company.close);
  await permit([owner.id, "telegram", "leer"], [member.id, "telegram", "leer"]);
  await register();
  const code = await codeOf(member);
  restart();
  assert.deepEqual([(await me(member)).state, (await me(member)).code], ["not_linked", null]);
  phone.write(20, "/start " + code, "Mateo");
  assert.equal(await phone.said(20), t.bot.ask);
  // It ends between the file of the chat and its row: the round takes the file away.
  const { prepare } = keep.db;
  keep.db.prepare = function (sql) { if (sql.startsWith("INSERT INTO connections")) throw Error("cut"); return prepare.call(this, sql); };
  assert.equal(await link(member, 20, "Mateo"), t.bot.ask);
  keep.db.prepare = prepare;
  assert.deepEqual([(await me(member)).state, company.keys().length], ["not_linked", 2]);
  await company.round();
  assert.equal(company.keys().length, 1);
  assert.equal(await link(member, 20, "Mateo"), t.bot.linked("Mateo Lino"));
  restart();
  assert.equal((await me(member)).state, "linked");
  // Telegram hands over again what nobody said they had: the same message a second time changes nothing.
  phone.write(20, "/start " + code, "Mateo");
  await soon();
  assert.deepEqual([(await me(member)).state, company.keys().length], ["linked", 2]);
});

test("After a week without a message Telegram numbers the next one lower, and a code links all the same", { timeout: 60_000 }, async (t_) => {
  const company = await linked(t_, start), { member, link, phone } = company;
  for (const chat of [20, 21, 22]) {
    await member.api(ME, "DELETE");
    // It has told Telegram what it had read, and asks for whatever comes.
    await phone.listens();
    phone.week();
    assert.equal(await link(member, chat, "Mateo"), t.bot.linked("Mateo Lino"));
    assert.equal((await me(member)).state, "linked");
  }
});

test("Undoing a link undoes the code that is being used, and a new code does not pay for the one before", { timeout: 60_000 }, async (t_) => {
  const company = await linked(t_, start), { owner, member, phone, link } = company;
  await member.api(ME, "DELETE");
  let code = await codeOf(member), said;
  meanwhile(t_, "/personas/" + member.id, async () => { said = (await member.api(ME, "DELETE")).body.state; });
  phone.write(20, "/start " + code, "Mateo");
  assert.equal(await phone.said(20), t.bot.ask);
  assert.deepEqual([said, (await me(member)).state, company.keys().length], ["not_linked", "not_linked", 2]);
  // The one before turns out to be of the Telegram of somebody else, when another one has been asked for.
  code = await codeOf(member);
  let fresh;
  meanwhile(t_, "/personas/" + member.id, async () => { fresh = await codeOf(member); });
  phone.write(1, "/start " + code, "Lucía");
  assert.equal(await phone.said(1, 1), t.bot.taken);
  assert.equal((await me(member)).code.state, "waiting");
  phone.write(21, "/start " + fresh, "Mateo");
  assert.equal(await phone.said(21), t.bot.linked("Mateo Lino"));
  assert.equal((await me(owner)).state, "linked");
  assert.equal(await link(member, 21), t.bot.linked("Mateo Lino"), "their own, again");
});

test("Another bot is put only by who still administers, and if its key cannot be kept every link stays", { timeout: 60_000 }, async (t_) => {
  const company = await linked(t_, start), { owner, member, phone, db, keep } = company, role = (name) => db.run("UPDATE role_assignments SET role=$2 WHERE user_id=$1", [member.id, name]);
  const same = async () => assert.deepEqual([(await owner.api(BOT)).body.open, (await me(owner)).state, (await me(member)).state], ["https://t.example.test/AlamedaAvisosBot", "linked", "linked"]);
  await role("admin");
  assert.equal((await member.api(BOT)).status, 200);
  const other = phone.newBot(8100000002, "OtroBot");
  meanwhile(t_, "/getUpdates", () => role("member"));
  assert.equal((await member.api(BOT, "PUT", { key: other })).status, 403);
  await same();
  const { prepare } = keep.db;
  keep.db.prepare = function (sql) { if (sql.startsWith("INSERT INTO registration")) throw Error("database or disk is full"); return prepare.call(this, sql); };
  assert.equal((await owner.api(BOT, "PUT", { key: other })).status, 503);
  keep.db.prepare = prepare;
  await same();
  // It ends between the new key and the links of the one before: they are of a bot that is not there, and the round takes them away.
  const { remove } = keep;
  keep.remove = () => { throw Error("cut"); };
  await owner.api(BOT, "PUT", { key: other });
  keep.remove = remove;
  assert.deepEqual([(await owner.api(BOT)).body.open, (await me(member)).state, keep.connections().length], ["https://t.example.test/OtroBot", "not_linked", 2]);
  await company.round();
  assert.equal(keep.connections().length, 0);
});

test("What Telegram asks to wait for is only for that, is said, and is not forgotten", { timeout: 60_000 }, async (t_) => {
  const company = await linked(t_, start), { owner, member, phone, link, restart } = company, wait = async () => (await owner.api(BOT)).body.wait;
  assert.deepEqual(await wait(), { messages: null, links: null });
  await member.api(ME, "DELETE");
  phone.faults.getUpdates = { status: 429, after: 8_000_000_000 };
  phone.write(9, "hola");
  for (let n = 0; n < 100 && !(await wait()).links; n++) await soon(30);
  phone.faults = {};
  const { messages, links } = await wait();
  assert.ok(messages === null && Date.parse(links) - Date.now() <= 86400_000, "a day at most: Telegram keeps nothing for longer");
  restart();
  assert.deepEqual(await wait(), { messages: null, links });
  // Putting the key of another bot begins again.
  await company.register(phone.newBot(8100000002, "OtroBot"));
  assert.deepEqual(await wait(), { messages: null, links: null });
  assert.equal(await link(member, 2, "Mateo"), t.bot.linked("Mateo Lino"));
});

test("With the disk full it goes on, and the codes that wait are still good", { timeout: 60_000 }, async (t_) => {
  const company = await linked(t_, start), { owner, member, phone, keep, went } = company, { prepare } = keep.db;
  await member.api(ME, "DELETE");
  const code = await codeOf(member);
  keep.db.prepare = function (sql) { if (/^(INSERT|UPDATE|DELETE)/.test(sql)) throw Error("database or disk is full"); return prepare.call(this, sql); };
  phone.other = true;
  phone.write(9, "hola");
  for (let n = 0; n < 100 && (await owner.api(BOT)).body.state !== "taken"; n++) await soon(30);
  assert.equal((await owner.api(BOT)).body.state, "taken");
  keep.db.prepare = prepare;
  phone.other = false;
  phone.write(20, "/start " + code, "Mateo");
  assert.equal(await phone.said(20), t.bot.linked("Mateo Lino"));
  assert.equal((await owner.api(BOT)).body.state, "on");
  assert.deepEqual(went, []);
});

test("A copy brings no Telegram back, not even its number, and holds none for whoever has it now", { timeout: 60_000 }, async (t_) => {
  const company = await linked(t_, start), { owner, member, keep, link, folder, credential } = company, mark = keep.own(owner.id).account;
  // What a copy takes: the database and the credential. The secret of the mark is with the keys.
  assert.notEqual(mark, createHmac("sha256", credential).update("oiksys.telegram.v1 1").digest("base64url"));
  assert.ok(!kept({ ...company, keys: () => [] }).includes(keep.ownSecret()));
  // A link from before it had one is marked again by the round, and stays.
  keep.marked(keep.own(owner.id), createHmac("sha256", credential).update("oiksys.telegram.v1 1").digest("base64url"));
  await company.round();
  assert.deepEqual([keep.own(owner.id).account, (await me(owner)).state], [mark, "linked"]);
  await member.api(ME, "DELETE");
  rmSync(join(folder, keep.own(owner.id).id));
  assert.equal((await me(owner)).state, "not_linked");
  assert.equal(await link(member, 1, "Mateo"), t.bot.linked("Mateo Lino"));
});
