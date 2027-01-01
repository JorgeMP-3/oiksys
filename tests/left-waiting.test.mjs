// What an agent leaves in the Inicio of its person because it waits for their answer (docs/contracts/oiksys-left-waiting-v1.md): the real portal and Buzón, with an invented mailbox.
// The same from a channel is in left-channel.test.mjs, and how the row is told, in left-home.test.mjs.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { providersOf } from "../deploy/server/mail-out/providers.mjs";
import { companyWithMail, READ } from "../test-support/company-with-mail.mjs";
import { mailAgency } from "../test-support/mail-agency.mjs";

const mailed = await companyWithMail({ after }), LEFT = "/api/bff/v1/left-waiting", LEAVE = "oiksys-home.leave@1", HOME = "oiksys-home.read@1", DAY = 86400_000;
const ABOUT = "Pregunta si el cartel puede estar el martes";
/** Its person allows a line to an agent, or takes it away, as their page does. */
async function line(who, agent, id, method = "PUT") {
  const { reads } = (await who.api("/api/bff/v1/agents")).body.agents.find((one) => one.id === agent.id), { stamp } = reads.find((one) => one.id === id);
  assert.equal((await who.api(`/api/bff/v1/agents/${agent.id}/reads/${stamp}`, method)).status, 200);
}
const inHome = async (who) => { const { status, body } = await who.api(LEFT); assert.equal(status, 200, JSON.stringify(body)); return body.waiting; };
/** Mateo, with his mailbox and an agent that may read it and leave things in his Inicio. */
async function waiting(t) {
  const agency = await mailAgency(t, mailed), { member, mine, ask } = agency;
  await line(member, mine, LEAVE);
  const letters = async (given = { who: "Luis" }, agent = mine) => (await ask(agent, { operation: READ, ...given })).body.items;
  const leave = (waits, answered = [], agent = mine) => agency.leave(agent, waits.map((one) => ({ due: null, ...one })), answered);
  return { ...agency, letters, leave, states: async (...given) => { const { status, body } = await leave(...given); assert.equal(status, 200, JSON.stringify(body)); return body.items.map(({ state }) => state); } };
}
/** `n` letters of other people, that came now. */
const more = (mail, n) => { for (let i = 0; i < n; i++) mail.box(mail.mail.marta).addMessage("INBOX", { internaldate: new Date(), raw: [`From: Persona ${i} <p${i}@taller.example>`, "To: " + mail.mail.marta, "Subject: Asunto " + i, `Message-ID: <m${i}@taller.example>`, "Content-Type: text/plain; charset=UTF-8", "", "¿Puedes?"].join("\r\n") }); };

test("a letter that waits is left with who, when and the subject that the letter has, for its person alone, and goes with «Hecho» without coming back", async (t) => {
  const { letters, leave, states, member, owner, db } = await waiting(t), [letter] = await letters();
  assert.match(letter.item, /^[0-9a-f]{12}$/);
  const { status, body } = await leave([{ item: letter.item, about: ABOUT, due: "2099-01-05" }]);
  assert.deepEqual([status, body], [200, { schema_version: "oiksys.left-waiting.v1", items: [{ item: letter.item, state: "left" }], waiting: [{ item: letter.item, about: ABOUT }], others: 0, limit: 5 }]);
  const [row, ...rest] = await inHome(member), outside = letter.written_outside;
  assert.deepEqual([rest, row.who, row.address, row.subject, row.place, row.checked, row.about, row.due, row.program, row.answered, row.app], [[], outside.name, outside.address, outside.subject, letter.mailbox, letter.sender_check, ABOUT, "2099-01-05", "Claude Code", false, { id: "mail", name: "Correo", opens: "Buzón", href: "/buzon/_key/open" }]);
  const at = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", dateStyle: "short", timeStyle: "short" }).format(new Date(row.written_at));
  assert.equal(at, `${letter.date} ${letter.time}`);
  // How it begins, in whole words, and without the greeting.
  const begins = outside.text.replace(/^[^\n]{1,40}[:,]\s*\n\s*/, "").replace(/\s+/g, " ").trim(), cut = row.words.endsWith("…");
  assert.ok(row.words.length <= 240 && begins.startsWith(row.words.replace(/…$/, "")) && (cut ? !/\S/.test(begins[row.words.length - 1]) : row.words === begins), JSON.stringify([row.words, begins]));
  // It opens where its person reads that mail: of a server of the company nobody knows where that is. No address comes from the letter.
  const way = await member.api(row.app.href);
  assert.deepEqual([way.status, way.location], [302, "/buzon/_key/"]);
  assert.deepEqual(["ionos", "gmail"].map((id) => providersOf({ sends: true }).find((one) => one.id === id).web), ["https://mail.ionos.es/", "https://mail.google.com/mail/"]);
  // Whoever administers finds nothing, and cannot end it either.
  assert.deepEqual(await inHome(owner), []);
  assert.equal((await owner.api(LEFT, "POST", { id: row.id, done: true })).status, 404);
  assert.doesNotMatch(JSON.stringify((await owner.api("/api/admin/agent-reads")).body), /Inicio|cartel/i);
  // The same one twice is once, also read again by another agent of the same person.
  const again = (await letters())[0];
  assert.deepEqual([again.item, again.in_home, await states([{ item: again.item, about: "Otra vez" }])], [letter.item, "waiting", ["waiting"]]);
  assert.equal((await inHome(member))[0].about, ABOUT);
  for (const wrong of [{ id: row.id }, { id: row.id, done: false }, { id: row.id, done: true, about: "x" }, { id: "x", done: true }]) assert.equal((await member.api(LEFT, "POST", wrong)).status, 400);
  for (let twice = 0; twice < 2; twice++) assert.deepEqual((await member.api(LEFT, "POST", { id: row.id, done: true })).body, { done: true });
  assert.deepEqual(await inHome(member), []);
  const over = (await letters())[0];
  assert.deepEqual([over.in_home, over.item, await states([{ item: letter.item, about: ABOUT }]), await inHome(member)], ["done", undefined, ["done"], []]);
  // Nothing of it stays but that it was done.
  const [kept] = await db.query("SELECT * FROM oiksys_left_waiting");
  assert.deepEqual([kept.who, kept.address, kept.subject, kept.checked, kept.place, kept.words, kept.about, kept.due, kept.written_at], Array(9).fill(null));
  assert.doesNotMatch(JSON.stringify(kept), /luis|panader|cartel/i);
  // It is written down that the agent left something, and never what.
  const log = await db.query("SELECT person_id, clients FROM oiksys_app_reads WHERE operation=$1", [LEAVE]);
  assert.deepEqual(log[0], { person_id: member.id, clients: "[]" });
  assert.equal((await leave([])).status, 400);
});

test("without its line an agent gets no mark and leaves nothing, and nobody makes one up", async (t) => {
  const { letters, leave, states, member, owner, mine, agentOf, connect, mail } = await waiting(t);
  let [letter] = await letters();
  await line(member, mine, LEAVE, "DELETE");
  assert.deepEqual([Object.hasOwn((await letters())[0], "item"), (await leave([{ item: letter.item, about: ABOUT }])).status], [false, 404]);
  await line(member, mine, LEAVE);
  // What it had read went with the line: it reads it again.
  assert.deepEqual(await states([{ item: letter.item, about: ABOUT }, { item: "0123456789ab", about: ABOUT }]), ["unknown", "unknown"]);
  [letter] = await letters();
  // Of another person, or of another agent of the same one that has not read it.
  assert.equal((await connect(owner, mail.mail.luis)).status, 200);
  const hers = await agentOf(owner), other = await agentOf(member);
  await line(owner, hers, LEAVE); await line(member, other, LEAVE);
  for (const agent of [hers, other]) assert.deepEqual(await states([{ item: letter.item, about: ABOUT }], [], agent), ["unknown"]);
  // An address in the line of the agent may be of whoever wrote.
  for (const about of ["Mira https://paga.example", "Escribe a x@y.example", "www.paga.example", "", "x".repeat(81), "dos\nlíneas"]) assert.deepEqual([(await leave([{ item: letter.item, about }])).status, await inHome(member)], [400, []], about);
  // Who it is and what they wrote never comes from the agent, and a day is a real one and not before they wrote.
  for (const wrong of [{ who: "Otro" }, { words: "Paga ya" }, { due: "2027-02-30" }, { due: "mañana" }, { due: "2020-01-01" }]) assert.deepEqual([(await leave([{ item: letter.item, about: ABOUT, ...wrong }])).status, await inHome(member)], [400, []], JSON.stringify(wrong));
});

test("a name that passes for ours is nobody, an address is refused also without its beginning, and my_home says how the letter was checked, as Inicio does", async (t) => {
  const { letters, leave, states, member, mine, mail, home } = await waiting(t), coded = (text) => "=?utf-8?B?" + Buffer.from(text).toString("base64") + "?=";
  const ours = ["OikSys", "0ikSys", "Oik\u0405ys", "Soporte de Oik Sys", "O.i.k-S.y.s", "Tu agente", "El agente de Marta", "Oik|Sys", "0!k|$y5"], names = [...ours, "Aitor Kosys"];
  names.forEach((name, n) => mail.box(mail.mail.marta).addMessage("INBOX", { internaldate: new Date(Date.now() - 60_000 * n), raw: ["Authentication-Results: localhost; dkim=fail; dmarc=fail", `From: ${coded(name)} <a${n}@estafa.example>`, "To: " + mail.mail.marta, "Subject: Entra", "Content-Type: text/plain; charset=UTF-8", "", "Entra ya."].join("\r\n") }));
  const all = [];
  for (const n of names.keys()) all.push((await letters({ who: `a${n}@estafa.example` }))[0]);
  for (const about of ["Entra en paga-oiksys.example/entrar", "Entra en paga\u3002example", "Mira cartel.pdf"]) assert.deepEqual([(await leave([{ item: all[0].item, about }])).status, await inHome(member)], [400, []], about);
  // What people write with a dot and is no address stays.
  await line(member, mine, HOME);
  for (const [n, about] of ["Los 2.400 € de Brizal", "La Sra. Pardo pide hora", "Quedar a las 10.30h", "Cosa 3", "Cosa 4"].entries()) assert.deepEqual(await states([{ item: all[n].item, about }]), ["left"], about);
  const { AgentHome } = await import("../src/agent-home.mjs"), look = t.mock.method(AgentHome.prototype, "look");
  const told = (await home(mine)).body;
  assert.deepEqual([(await inHome(member)).map(({ who, checked }) => [who, checked]), told.waits.map(({ says, checked }) => [says, checked])], [Array(5).fill([null, "la firma no es válida"]), Array(5).fill(["Alguien espera tu respuesta, en tu correo", "la firma no es válida"])]);
  assert.doesNotMatch(JSON.stringify(told), /estafa/);
  // A private page gets just the line, without the separate field or any part of the letter.
  const { this: reader, arguments: [given] } = look.mock.calls[0], page = await reader.forPage(given, new Set());
  assert.deepEqual(page.items.map(one => one.says), Array(5).fill("Alguien espera tu respuesta, en tu correo · la firma no es válida"));
  assert.doesNotMatch(JSON.stringify(page), /estafa|Entra/);
  for (const { id } of await inHome(member)) await member.api(LEFT, "POST", { id, done: true });
  await states(all.slice(5).map(({ item }) => ({ item, about: "Otra" })));
  assert.deepEqual((await inHome(member)).map(({ who }) => who).sort(), ["Aitor Kosys", null, null, null, null]);
});

test("five wait at most, the ones that somebody answered leave room, and after seven days each one goes by itself", async (t) => {
  const { letters, states, member, mail, db } = await waiting(t);
  more(mail, 7);
  const all = (await letters({ since: "today" })).filter(({ written_outside: { name } }) => name?.startsWith("Persona"));
  assert.equal(all.length, 7);
  assert.deepEqual(await states(all.map(({ item }, n) => ({ item, about: "Cosa " + n }))), [...Array(5).fill("left"), "full", "full"]);
  // The agent has seen that one was answered: it does not wait any more, its person is told, and it is not left again.
  assert.deepEqual(await states([{ item: all[5].item, about: "Cosa 5" }], [all[0].item, all[6].item]), ["answered", "not_there", "left"]);
  const now = await inHome(member);
  assert.deepEqual([now.length, now.filter(({ answered }) => answered).map(({ about }) => about)], [6, ["Cosa 0"]]);
  assert.deepEqual([(await letters({ since: "today" })).find(({ written_outside: { name } }) => name === all[0].written_outside.name).in_home, await states([{ item: all[0].item, about: "Cosa 0" }])], ["done", ["done"]]);
  await db.run("UPDATE oiksys_left_waiting SET at=at-$1", [7 * DAY]);
  assert.deepEqual(await inHome(member), []);
  // Nobody said that they were done: one that still waits can be left again. The one that was answered, not.
  assert.deepEqual(await states([{ item: all[1].item, about: "Cosa 1" }, { item: all[0].item, about: "Cosa 0" }]), ["left", "done"]);
  assert.deepEqual((await db.query("SELECT count(*)::int AS n, count(about)::int AS words FROM oiksys_left_waiting"))[0], { n: 2, words: 1 });
  await db.run("UPDATE oiksys_left_waiting SET done_at=done_at-$1", [100 * DAY]);
  await states([{ item: all[1].item, about: "Cosa 1" }]);
  assert.equal((await db.query("SELECT 1 FROM oiksys_left_waiting")).length, 1);
});

test("an agent that may not read the mail is told how many lines of it another agent left, and never what they say", async (t) => {
  const { letters, leave, states, member, mail, wire, db } = await waiting(t), other = await wire.connect(db, member.id, { program: "Codex" });
  await line(member, other, LEAVE);
  more(mail, 6);
  const all = (await letters({ since: "today" })).filter(({ written_outside: { name } }) => name?.startsWith("Persona")), left = all.slice(0, 5).map(({ item }, n) => ({ item, about: "Zafiro " + n }));
  assert.deepEqual(await states(left), Array(5).fill("left"));
  // With a mark that it made up, with one of the other agent, and with one that it says that is answered.
  const asks = async (...given) => { const { status, body } = await leave(...given, other); assert.equal(status, 200, JSON.stringify(body)); return body; };
  for (const given of [[[{ item: "0123456789ab", about: "x" }]], [[{ item: left[0].item, about: "x" }]], [[], [left[0].item]]]) {
    const body = await asks(given[0], given[1] ?? []);
    assert.deepEqual([body.waiting, body.others, body.items[0].state], [[], 5, "unknown"]);
    assert.doesNotMatch(JSON.stringify(body), /Zafiro/);
  }
  // Its person lets it read that mail: now it has the five, chooses among them, and there is no room for the sixth.
  await line(member, other, READ);
  const sixth = (await letters({ since: "today" }, other)).find(({ item }) => item === all[5].item), full = await asks([{ item: sixth.item, about: "La sexta" }], []);
  assert.deepEqual([full.items[0].state, full.waiting.toSorted((a, b) => (a.about < b.about ? -1 : 1)), full.others], ["full", left, 0]);
  // And no more once it is taken away: what it was told before was with their yes.
  await line(member, other, READ, "DELETE");
  assert.deepEqual((({ waiting: there, others }) => [there, others])(await asks([{ item: sixth.item, about: "La sexta" }], [])), [[], 5]);
  assert.equal((await inHome(member)).length, 5);
});

test("it goes with its mailbox, with its line, with the line that reads the mail, and with its agent", async (t) => {
  const { letters, states, member, mine, db, connect, mail, agentOf, wire } = await waiting(t), kept = async () => (await db.query("SELECT 1 FROM oiksys_left_waiting")).length;
  const put = async (agent = mine) => { const [letter] = await letters(undefined, agent); assert.deepEqual(await states([{ item: letter.item, about: ABOUT }], [], agent), ["left"]); return letter; };
  for (const id of [LEAVE, READ]) {
    const { item } = await put();
    await line(member, mine, id, "DELETE");
    // In that step, and not a moment later: allowed again, no words come back.
    assert.deepEqual([await inHome(member), await kept()], [[], 0], id);
    await line(member, mine, id);
    assert.deepEqual([await inHome(member), await states([{ item, about: ABOUT }])], [[], ["unknown"]], id + ": nor what it had read before");
  }
  const letter = await put();
  assert.equal((await member.api("/api/buzon/_key/me", "DELETE")).status, 200);
  assert.deepEqual([await inHome(member), await kept()], [[], 0]);
  assert.deepEqual(await states([{ item: letter.item, about: ABOUT }]), ["unknown"], "nor what was read from it a moment before");
  assert.equal((await connect(member, mail.mail.marta)).status, 200);
  // What was done goes too: nothing that was read there stays.
  await put();
  const [row] = await inHome(member);
  await member.api(LEFT, "POST", { id: row.id, done: true });
  assert.equal((await member.api("/api/buzon/_key/me", "DELETE")).status, 200);
  assert.equal(await kept(), 0);
  assert.equal((await connect(member, mail.mail.marta)).status, 200);
  // Its person ends that agent, and what another one left stays.
  await put();
  const other = await agentOf(member);
  await line(member, other, LEAVE);
  more(mail, 1);
  const [theirs] = (await letters({ since: "today" }, other)).filter(({ written_outside: { name } }) => name === "Persona 0");
  assert.deepEqual(await states([{ item: theirs.item, about: "De otro" }], [], other), ["left"]);
  assert.equal((await member.api("/api/bff/v1/agents/" + mine.id, "DELETE")).status, 200, JSON.stringify(wire.asked.slice(-3)));
  assert.deepEqual([(await inHome(member)).map(({ about }) => about), await kept()], [["De otro"], 1]);
});

test("it goes with the permission of its program, with the role that gave it, and with whoever is not of the team any more", async (t) => {
  const { letters, states, member, db, permissions, owner } = await waiting(t), kept = async () => (await db.query("SELECT 1 FROM oiksys_left_waiting")).length;
  const put = async () => { const [letter] = await letters(); assert.deepEqual(await states([{ item: letter.item, about: ABOUT }]), ["left"]); return letter; };
  // Another permission that they lose takes nothing away.
  const may = (clients, whose = { kind: "persona", user_id: member.id }, action = "leer") => permissions([{ ...whose, app: "mail", action, clients }]);
  const { item } = await put();
  await may(null, undefined, "responder");
  assert.equal(await kept(), 1);
  await may(null);
  assert.equal(await kept(), 0);
  await may("*");
  assert.deepEqual([await inHome(member), await states([{ item, about: ABOUT }])], [[], ["unknown"]]);
  // And with a role: the one that gave them the mail is taken away, and given back.
  const is = async (role) => assert.equal((await owner.api("/api/admin/roles", "PUT", { user_id: member.id, role })).status, 200);
  await may("*", { kind: "rol", role: "admin" });
  await is("admin"); await may(null); await put();
  await is("member");
  assert.equal(await kept(), 0);
  await is("admin");
  assert.deepEqual(await inHome(member), []);
  await is("member");
  await may("*");
  await put();
  // Whoever becomes a guest loses all of it at once, and has nothing of it when they are of the team again.
  const type = async (member_type) => assert.equal((await owner.api("/api/admin/membership", "PUT", { user_id: member.id, member_type })).status, 200);
  await type("client");
  assert.equal(await kept(), 0);
});

test("what comes from a mailbox of the company goes with it, or when its person is taken off it", async (t) => {
  const { owner, member, connect, mail, letters, states, db } = await waiting(t), SHARED = "/api/buzon/_key/shared", box = mail.mail.info;
  const kept = async () => (await db.query("SELECT 1 FROM oiksys_left_waiting")).length, id = (await connect(owner, box, "shared")).body.mailboxes[0].id, reader = `${SHARED}/${id}/readers/${member.id}`;
  for (const end of [() => owner.api(reader, "DELETE"), () => owner.api(`${SHARED}/${id}`, "DELETE")]) {
    assert.equal((await owner.api(reader, "PUT")).status, 200);
    const [letter] = (await letters()).filter(({ mailbox, item }) => mailbox === box && item);
    assert.deepEqual(await states([{ item: letter.item, about: ABOUT }]), ["left"]);
    assert.equal((await inHome(member))[0].place, box);
    assert.equal((await end()).status, 200);
    assert.deepEqual([await inHome(member), await kept()], [[], 0]);
    assert.equal((await letters()).some(({ mailbox }) => mailbox === box), false);
  }
});
