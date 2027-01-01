// One letter chosen by the person. A stranger never supplies the recipient or the text to the proposal.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail, READ } from "../test-support/company-with-mail.mjs";
import { ANSWER, LIST, mailAgency, REPLY, twoQuotes } from "../test-support/mail-agency.mjs";

const start = await companyWithMail({ after });
const { changeRows } = await import("../public/_frame/v1/proposals-model.js");

test("only the holder of both consents prepares one personal reply, and only its person sees it", async t => {
  const { ask, mine, agentOf, member, owner, read, prepare, list, connect, mail, send, db } = await mailAgency(t, start);
  assert.deepEqual((await ask(mine)).body.changes.map(one => one.id), [REPLY]);
  const key = mail.keys[mail.mail.marta];
  mail.box(mail.mail.marta).addMessage("INBOX", { internaldate: new Date(), raw: `From: Avisos <avisos@correo.example>\r\nMessage-ID: <w1@correo.example>\r\nSubject: Bienvenida\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>Tu clave es ${key.slice(0, 5)}<wbr>${key.slice(5)}</p>` });
  const before = mail.look();
  const secret = [..."4.200 euros"].flatMap(one => [one.charCodeAt() >> 4, one.charCodeAt() & 15]).map(one => String.fromCodePoint(0xfe00 + one)).join("");
  for (const extra of [{ to: "other@example.test" }, { received_at: new Date().toISOString() }, { cc: [] }, { files: [] }, { text: "OK\u202e" }, { text: "\u2067" }, { text: "Hola" + secret }, { text: "Hola ❤️" + secret }, { text: "Hola\u034f" }, { text: " " }, { text: "\t" }, { text: "a".repeat(2049) }])
    assert.equal((await prepare(extra)).status, 400);
  // With only the reading connected it could not leave: her agent is told it, and there is nothing in Inicio. It is not one more of what she did not want.
  const early = await prepare();
  assert.deepEqual([early.status, early.body.reason, await list(), await db.query("SELECT event FROM oiksys_proposal_log")], [409, "sending_off", [], []]);
  assert.equal((await send()).status, 200);
  const answer = await prepare();
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  assert.deepEqual(answer.body.clients, []);
  assert.doesNotMatch(JSON.stringify(answer.body), /martes|@panaderia|contactos/);
  const [one] = await list(), [part] = one.parts;
  assert.equal(one.subject, "Re: Reunión del martes");
  const { received_at, ...reply } = part.reply;
  assert.equal(new Date(received_at).toISOString(), received_at);
  assert.deepEqual(reply, { from: mail.mail.marta, name: "Mateo Lino", to: "luis@panaderia-sol.example", check: "unknown", answered: null, answered_at: null, ready: true });
  assert.equal(part.text, ANSWER);
  assert.equal(part.client, null);
  assert.deepEqual(mail.look(), before);
  const approval = { id: one.id, decision: "approve", seen: one.seen };
  assert.equal((await member.api(LIST, "POST", approval)).status, 400, "the yes is for the words that she read");
  assert.equal((await prepare({ ref: (await read())[0].id })).body.error.code, "already_proposed");
  assert.equal((await prepare({ ref: (await read("Iñigo"))[0].id })).body.reason, "cannot_reply");
  // One that has the key of the mailbox inside, as a page writes it, is not read and is not answered.
  assert.equal((await prepare({ ref: (await read("Avisos"))[0].id })).body.reason, "cannot_reply");
  assert.deepEqual(await list(owner), []);
  assert.equal((await owner.api(LIST, "POST", approval)).status, 404);
  await connect(owner, mail.mail.luis);
  assert.equal((await prepare({}, await agentOf(owner, true))).status, 404);
  assert.equal((await member.api(mine.consent, "DELETE")).status, 200);
  assert.deepEqual((await ask(mine)).body.changes, []);
  assert.deepEqual(await list(), []);
  assert.equal((await member.api(mine.consent, "PUT")).status, 200);
  assert.deepEqual(await list(), [], "a new consent cannot restore a reply");
});

test("which quote is answered is visible, bound to approval and checked against the mailbox", async t => {
  const agency = await mailAgency(t, start), { send, approve, list, result, smtp, db } = agency;
  await send();
  const [{ proposal: low }, { proposal: high }] = await twoQuotes(agency);
  const text = "Sí, adelante.";
  assert.doesNotMatch(JSON.stringify([low, high]), /euros|Hacemos/i);
  assert.equal((await approve(low, text, agency.member, { seen: high.seen })).status, 409);
  assert.equal((await approve(low, text, agency.member, { received_at: high.parts[0].reply.received_at })).status, 400);
  // An older portal had no arrival time in its drafts. They must not be approved even with a fresh view.
  const [{ shown, seals }] = await db.query("SELECT shown, seals FROM oiksys_proposal_parts WHERE proposal_id=$1", [high.id]);
  const old = JSON.parse(shown), [seal] = JSON.parse(seals);
  delete old.reply.received_at;
  delete seal.received_at;
  await db.run("UPDATE oiksys_proposal_parts SET shown=$2, seals=$3 WHERE proposal_id=$1", [high.id, JSON.stringify(old), JSON.stringify([seal])]);
  const legacy = (await list()).find(row => row.id === high.id);
  assert.equal(legacy.parts[0].reply.ready, false);
  assert.equal((await approve(legacy, text)).status, 409);
  assert.deepEqual(smtp.received, []);
  assert.equal((await approve(low, text)).status, 200);
  assert.deepEqual((await result(low.id)).outcome, ["done"]);
  assert.equal(smtp.received.length, 1);
  assert.match(smtp.received[0].headers, /In-Reply-To: <low@post\.example>/);
});

test("one approval sends the corrected message to the author alone, in the same conversation", async t => {
  const { member, owner, prepare, mail, smtp, send, list, approve, result, keep, db } = await mailAgency(t, start);
  const before = mail.look();
  assert.equal((await send()).body.send, "connected");
  assert.equal((await prepare()).status, 200);
  const [one] = await list();
  assert.equal(one.parts[0].reply.ready, true);
  const text = "Sí, el martes a las doce.\n.\nGracias, Luis.\nMarta";
  const cards = "/api/bff/v1/proposal-card", path = cards + "?id=" + one.id;
  assert.deepEqual((await member.api(cards)).body, { schema_version: "oiksys.proposal-card.v1", available: [one.id] });
  assert.deepEqual((await owner.api(cards)).body.available, []);
  const denied = await owner.api(path);
  assert.deepEqual([denied.status, denied.body], [404, { error: { code: "not_found" } }]);
  assert.deepEqual((await owner.api(cards + "?id=00000000-0000-4000-8000-000000000000")).body, denied.body);
  for (const url of [cards + "?id=bad", path + "&id=" + one.id, path + "&person=" + member.id]) assert.equal((await owner.api(url)).status, 400);
  assert.equal((await member.api(path, "POST", {})).status, 405);
  const card = { schema_version: "oiksys.proposal-card.v1", id: one.id, operation: REPLY, subject: one.subject, decision: "unanswered",
    parts: [{ to: one.parts[0].reply.to, text: ANSWER, result: null }] };
  assert.deepEqual((await member.api(path)).body, card);
  assert.equal((await approve(one, text, owner)).status, 404);
  assert.equal((await approve(one, text, member, { to: "other@example.test" })).status, 400);
  assert.equal((await approve(one, text, member, { seen: "different" })).status, 409);
  for (const bad of [" ", false, "Hola\u202e", "x".repeat(2049)]) assert.equal((await approve(one, bad)).status, 400);
  assert.deepEqual(smtp.received, []);
  assert.deepEqual((await Promise.all([approve(one, text), approve(one, text)])).map(x => x.status).sort(), [200, 404]);
  const part = await result(one.id);
  assert.deepEqual([part.text, part.outcome], [text, ["done"]], JSON.stringify(part));
  assert.deepEqual((await member.api(path)).body, { ...card, decision: "yes", parts: [{ ...card.parts[0], text, result: "done" }] });
  assert.equal((await owner.api(path)).status, 404);
  assert.doesNotMatch((await member.api("/api/bff/v1/agent-reads")).text, /martes|Gracias|panaderia-sol/i);
  const [letter] = smtp.received;
  assert.equal(smtp.received.length, 1);
  assert.deepEqual([letter.from, letter.to, letter.text], [mail.mail.marta, "luis@panaderia-sol.example", text]);
  assert.match(letter.headers, /In-Reply-To: <a2@panaderia-sol.example>\r\nReferences: <a2@panaderia-sol.example>/);
  assert.doesNotMatch(letter.headers, /Reply-To: otro|Cc:|Bcc:|multipart|contactos/i);
  assert.deepEqual(mail.look(), before);
  const [{ id }] = await db.query("SELECT id FROM oiksys_proposal_parts WHERE proposal_id=$1", [one.id]);
  assert.equal(keep.outcome(id, member.id), "accepted");
  assert.equal(keep.claim(id, member.id, "again"), false);
  assert.equal((await member.api(LIST, "POST", { id: one.id, decision: "read" })).status, 200);
  assert.deepEqual((await db.query("SELECT body, shown, seals FROM oiksys_proposal_parts WHERE id=$1", [id]))[0], { body: null, shown: null, seals: null });
  assert.deepEqual((await member.api(cards)).body.available, []);
  assert.equal((await member.api(path)).status, 404);
  // In the record, its person has the reply and that the mail was read. Whoever administers has neither.
  const { personal } = (await member.api("/api/bff/v1/agent-reads")).body, record = await owner.api("/api/admin/agent-reads"), { total, asked, changes, agents } = record.body;
  assert.deepEqual([personal.asked.lines.map(one => [one.app.name, one.read]), personal.changes.lines.map(one => [one.app.name, one.change, one.state])], [[["Buzón", READ]], [["Buzón", REPLY, "done"]]]);
  assert.deepEqual([record.status, total, asked.total, changes.total, agents], [200, 0, 0, 0, []]);
  assert.doesNotMatch(record.text, /personal|mail|Buz/);
});

test("an emoji made of several is sent whole, and a tab as a space", async t => {
  const { prepare, smtp, send, list, approve, result } = await mailAgency(t, start);
  await send();
  const family = "👩‍👩‍👧 👩🏽‍💻 🏳️‍🌈";
  assert.equal((await prepare({ text: "Venimos\ttodas " + family })).status, 200);
  const [one] = await list();
  assert.equal(one.parts[0].text, "Venimos todas " + family);
  assert.equal((await approve(one, "Lunes\t10:00\n" + family)).status, 200);
  const part = await result(one.id);
  assert.deepEqual([part.outcome, part.text], [["done"], "Lunes 10:00\n" + family]);
  assert.equal(smtp.received[0].text, "Lunes 10:00\n" + family);
});

test("a letter that was already answered says so to the agent and to the person before the yes", async t => {
  const { member, prepare, read, mail, smtp, send, list, approve, result, keep } = await mailAgency(t, start);
  await send();
  const note = async who => (await read(who))[0].note, waiting = async () => (await list()).find(one => one.state === "prepared");
  assert.equal(await note(), null);
  // Two agents, or the same one twice, prepare before anybody has answered.
  assert.equal((await prepare({ text: "First" })).body.answered, undefined);
  assert.equal((await prepare({ text: "Second" })).status, 200);
  const [first, second] = await list();
  assert.deepEqual([first, second].map(one => one.parts[0].reply.answered), [null, null]);
  assert.equal((await approve(first, "First")).status, 200);
  assert.deepEqual((await result(first.id)).outcome, ["done"]);
  // Their yes to the second one is for what they read, and it did not say that there was another.
  assert.equal((await approve(second, "Second")).status, 200);
  const stopped = await result(second.id);
  assert.deepEqual([stopped.outcome, stopped.reason], [["none"], "answered"]);
  assert.equal(smtp.received.length, 1);
  assert.match(await note(), /^Ya se respondió desde OikSys el \d{4}-\d\d-\d\d a las \d\d:\d\d\.$/);
  // Asked for again, it says it, and the person may still send it.
  assert.equal((await prepare({ text: "Third" })).body.answered, true);
  const third = await waiting(), { answered, answered_at } = third.parts[0].reply;
  assert.deepEqual([answered, new Date(answered_at).toISOString()], ["sent", answered_at]);
  assert.equal((await approve(third, "Third")).status, 200);
  assert.deepEqual((await result(third.id)).outcome, ["done"]);
  assert.equal(smtp.received.length, 2);
  // One that nobody knows whether it left, and one answered with another program.
  const [{ letter: mark }] = keep.db.prepare("SELECT letter FROM answers").all();
  keep.db.exec("DELETE FROM submissions");
  assert.equal(await note(), null);
  assert.equal((await prepare({ text: "Fourth" })).status, 200);
  const fourth = await waiting();
  // Another answer to the same letter goes out while this one is already talking to the server.
  smtp.beforeData = () => { keep.claim("another", member.id, "<x@tejado.test>", mark); };
  assert.equal((await approve(fourth, "Fourth")).status, 200);
  assert.deepEqual([(await result(fourth.id)).reason, smtp.received.length], ["answered", 2]);
  smtp.beforeData = null;
  assert.match(await note(), /^Puede que ya se respondiera desde OikSys/);
  keep.db.exec("DELETE FROM submissions");
  const box = mail.box(mail.mail.marta);
  box.setFlags("INBOX", box.listMessages("INBOX").map(({ uid }) => uid), ["\\Answered"], "add");
  assert.equal(await note(), "Ya se respondió desde el correo.");
  assert.equal((await prepare({ text: "Fifth" })).body.answered, true);
  assert.equal((await waiting()).parts[0].reply.answered, "outside");
});

test("a lost acceptance is unknown forever and repeated approvals never submit again", async t => {
  const { member, prepare, smtp, send, list, approve, result, keep, db } = await mailAgency(t, start);
  await send();
  await prepare();
  const [one] = await list();
  smtp.cut = true;
  assert.equal((await approve(one)).status, 200);
  const part = await result(one.id);
  assert.deepEqual(part.outcome, ["unknown"], JSON.stringify(part));
  const [{ id }] = await db.query("SELECT id FROM oiksys_proposal_parts WHERE proposal_id=$1", [one.id]);
  assert.equal(keep.outcome(id, member.id), "unknown");
  assert.equal(keep.claim(id, member.id, "again"), false);
  assert.equal((await approve(one)).status, 404);
  assert.equal(smtp.received.length, 1);
  // The same if the server takes the letter whole and then says that it does not, for now or for ever.
  smtp.cut = false;
  for (const said of ["421 4.4.2 timeout", "451 4.3.0 try again later", "554 5.7.1 refused"]) {
    smtp.after = said;
    assert.equal((await prepare({ text: said })).status, 200);
    const next = (await list()).find(({ state }) => state === "prepared");
    assert.equal((await approve(next, said)).status, 200);
    assert.deepEqual((await result(next.id)).outcome, ["unknown"], said);
  }
  assert.equal(smtp.received.length, 4);
});

test("a reply cannot leave after the letter, connection or permission changes, even during DATA", async t => {
  const { member, mine, permissions, mail, prepare, smtp, send, list, approve, result, keep, keys } = await mailAgency(t, start);
  const draft = async text => {
    assert.equal((await prepare({ text })).status, 200);
    return (await list()).find(one => one.state === "prepared");
  };
  const stopped = async one => {
    assert.equal((await approve(one)).status, 200);
    const part = await result(one.id);
    assert.deepEqual(part.outcome, ["none"], JSON.stringify(part));
    assert.deepEqual(smtp.received, []);
  };
  smtp.refuse = true;
  assert.equal((await send()).body.error.code, "send_refused");
  assert.equal(keep.sending(member.id), null);
  smtp.refuse = false;
  await send();
  const first = await draft("First");
  await send("DELETE");
  assert.equal(keys().length, 1, "disconnecting submission leaves the read key");
  await send();
  await stopped(first);

  const consent = await draft("Second");
  smtp.beforeData = () => member.api(mine.propose, "DELETE");
  await stopped(consent);
  assert.equal((await member.api(mine.propose, "PUT")).status, 200);

  const access = await draft("Third");
  const reply = clients => permissions([{ kind: "persona", user_id: member.id, app: "mail", action: "responder", clients }]);
  smtp.beforeData = () => reply([]);
  await stopped(access);
  await reply("*");

  const unplugged = await draft("Fourth");
  smtp.beforeData = () => send("DELETE");
  await stopped(unplugged);
  assert.equal((await send()).body.send, "connected");

  smtp.beforeData = null;
  const last = await draft("Fifth");
  mail.box(mail.mail.marta).resetUidValidity("INBOX");
  await stopped(last);
  await member.api("/api/buzon/_key/me", "DELETE");
  assert.deepEqual(keys(), []);
});

test("an agent disconnected after the yes and before the words leave cannot submit them", async t => {
  const { mine, prepare, smtp, send, list, approve, result } = await mailAgency(t, start);
  await send();
  await prepare();
  const [one] = await list();
  smtp.beforeData = () => Object.assign(mine, { ended_at: 1_800_000_500, ended_by: "person" });
  assert.equal((await approve(one)).status, 200);
  assert.deepEqual((await result(one.id)).outcome, ["none"]);
  assert.deepEqual(smtp.received, []);
});

test("shared mail is readable but never the source of a reply", async t => {
  const { member, owner, prepare, mail, read, connect } = await mailAgency(t, start);
  const address = mail.mail.info;
  const { body } = await connect(owner, address, "shared");
  const path = "/api/buzon/_key/shared/" + body.mailboxes[0].id + "/readers/" + member.id;
  assert.equal((await owner.api(path, "PUT")).status, 200);
  const shared = (await read()).find(letter => letter.mailbox === address);
  assert.equal((await prepare({ ref: shared.id })).status, 404);
});

test("Luis reads Marta's answer in his inbox under the original message id", async t => {
  const { owner, mail, agentOf, connect, smtp, send, prepare, list, approve, result, read } = await mailAgency(t, start);
  const { marta, luis } = mail.mail, id = "<visit@tejado.test>";
  mail.box(marta).addMessage("INBOX", { internaldate: new Date(), raw: [
    "From: Luis <" + luis + ">", "To: " + marta, "Subject: Re: Visita", "Message-ID: " + id,
    "References: <first@tejado.test>", "Reply-To: other@example.test", "", "Tuesday at noon?",
  ].join("\r\n") });
  await connect(owner, luis);
  const other = await agentOf(owner);
  assert.deepEqual(await read(marta, other), []);
  await send();
  assert.equal((await prepare({ ref: (await read(luis))[0].id })).status, 200);
  const [one] = await list();
  const text = "Sí, nos vemos el martes a las doce.";
  assert.equal((await approve(one, text)).status, 200);
  assert.deepEqual((await result(one.id)).outcome, ["done"]);
  assert.ok(smtp.received[0].headers.includes("In-Reply-To: " + id + "\r\nReferences: <first@tejado.test>\r\n " + id));
  const [letter, ...rest] = await read(marta, other);
  assert.deepEqual(rest, []);
  assert.equal(letter.written_outside.subject, "Re: Visita");
  assert.equal(letter.written_outside.text, text);
  assert.deepEqual(await list(owner), [], "receiving a reply gives no access to the proposal");
});

test("a yes that was on its way when another one was taken back sends nothing, and the list that is read again can be approved", async t => {
  const { Proposals } = await import("../src/proposals.mjs"), { member, smtp, send, prepare, list, approve, result } = await mailAgency(t, start);
  await send();
  assert.equal((await prepare()).status, 200);
  const [one] = await list(), arrived = Promise.withResolvers(), gate = Promise.withResolvers(), connection = Proposals.prototype.connection;
  // The first of two devices is slow inside the portal, before anything is decided.
  let slow = true;
  const held = t.mock.method(Proposals.prototype, "connection", async function (...args) {
    const found = await connection.apply(this, args);
    if (slow) { slow = false; arrived.resolve(); await gate.promise; }
    return found;
  });
  const late = approve(one);
  await arrived.promise;
  assert.equal((await approve(one)).status, 200);
  assert.equal((await member.api(LIST, "POST", { id: one.id, decision: "undo" })).body.result, "undone");
  gate.resolve();
  const { status, body } = await late, [again] = await list();
  held.mock.restore();
  assert.deepEqual([status, body.error.code, again.state, again.parts[0].text], [409, "changed", "prepared", ANSWER]);
  assert.equal((await approve(again)).status, 200);
  assert.deepEqual((await result(one.id)).outcome, ["done"]);
  assert.equal(smtp.received.length, 1);
});

test("the signature warning stays with a reply in both parts of my_home, and goes with the subject", async t => {
  const { mine, mail, home, letHome, read, prepare, list, send, withdraw } = await mailAgency(t, start);
  await letHome();
  await send();
  mail.box(mail.mail.marta).addMessage("INBOX", { internaldate: new Date(), raw: [
    "Authentication-Results: localhost; dkim=fail; dmarc=fail", "From: Ines <ines@lumbre.example>", "To: " + mail.mail.marta,
    "Subject: Cambio de cuenta", "Message-ID: <cambio@lumbre.example>", "", "Pagad a este otro numero de cuenta.",
  ].join("\r\n") });
  const [forged] = await read("Ines");
  assert.equal(forged.sender_check, "la firma no es válida");
  const { body: { id } } = await prepare({ ref: forged.id });
  assert.equal((await list())[0].parts[0].reply.check, "failed");
  const { body } = await home(mine);
  for (const [one] of [body.waits, body.prepared]) {
    assert.deepEqual([one.wrote[0].text, one.checked], ["Re: Cambio de cuenta", "La firma no es válida"]);
  }
  assert.doesNotMatch(JSON.stringify(body), /@|Pagad/);
  assert.equal((await withdraw(mine, id)).status, 200);
  assert.doesNotMatch(JSON.stringify((await home(mine)).body), /Cambio de cuenta|checked/);
});

test("the agent of whoever reads their mail is told which letter each answer is for and how it begins, and never the address nor what was corrected", async t => {
  const agency = await mailAgency(t, options => start({ ...options, hold: 1500 })), { member, mine, home, letHome, agentOf, read, prepare, list, send, approve, result } = agency;
  await letHome();
  await send();
  // Two with the same subject and the same words: only when each letter came tells them apart, as in the page.
  const [{ proposal: low }, { proposal: high }] = await twoQuotes(agency), page = changeRows({ proposals: await list() }, "Europe/Madrid"), hers = "Esto lo escribo yo.";
  const look = async (agent = mine) => { const { status, body } = await home(agent); assert.equal(status, 200, JSON.stringify(body)); assert.doesNotMatch(JSON.stringify(body), /@|\.example|euros|Luis|escribo yo/); return body; };
  const by = (body, id) => body.waits.find(({ url }) => decodeURIComponent(url).includes(id)), wrote = id => { const { title, list: { parts: [{ reply }] } } = page.find(one => one.id === id); return [{ text: title, when: `Asunto del correo al que contesta, que llegó el ${reply.received}` }]; };
  const first = await look();
  assert.notEqual(wrote(low.id)[0].when, wrote(high.id)[0].when);
  for (const { id, title, context } of page) {
    const one = by(first, id);
    assert.deepEqual([one.title, one.says, one.wrote, title], ["Preparar una respuesta para que la revises antes de enviarla al remitente", "«Sí, adelante.»", wrote(id), "Re: Presupuesto"]);
    assert.ok(context.startsWith(one.says + " · "), context);
  }
  const sorted = all => all.map(one => JSON.stringify(one)).sort();
  assert.deepEqual(sorted(first.prepared.map(({ waiting, about, says, wrote }) => [waiting, about, says, wrote])), sorted([low, high].map(({ id }) => [true, undefined, "«Sí, adelante.»", wrote(id)])));

  // Another agent of the same person that only reads their mail is told the same, but for what changes it or takes it back, which is only for the one that prepared it. One without that line, that there is something.
  const reader = await agentOf(member), other = await agentOf(member, true);
  await letHome(reader); await letHome(other);
  assert.deepEqual(first.waits.map(({ change, text }) => [change, text]).sort(), [low, high].map(({ id }) => [id, "Sí, adelante."]).sort());
  assert.deepEqual((await look(reader)).waits, first.waits.map(({ change, text, ...one }) => one));
  assert.equal((await member.api(other.consent, "DELETE")).status, 200);
  const closed = await look(other);
  assert.deepEqual([closed.waits, closed.prepared, closed.not_allowed.includes("Buzón")], [[], [], true]);
  assert.doesNotMatch(JSON.stringify(closed), /Presupuesto|adelante/);

  // Corrected and taken back: its own words, which are the ones that wait again. Corrected and sent: which letter it answers, and not how it begins.
  assert.equal((await approve(low, hers)).status, 200);
  assert.equal((await member.api(LIST, "POST", { id: low.id, decision: "undo" })).status, 200);
  assert.equal((await approve(high, hers)).status, 200);
  assert.deepEqual((await result(high.id)).outcome, ["done"]);
  // One that left with the words of the agent is told whole.
  assert.equal((await prepare({ ref: (await read("Luis")).find(({ written_outside: { text } }) => !/euros/.test(text)).id })).status, 200);
  const whole = (await list()).find(({ parts: [{ text }] }) => text === ANSWER);
  assert.equal((await approve(whole)).status, 200);
  assert.deepEqual((await result(whole.id)).outcome, ["done"]);
  const last = await look();
  assert.deepEqual(last.prepared.map(one => one.checked), Array(3).fill("Remitente sin comprobar"));
  assert.deepEqual([by(last, low.id).says, by(last, low.id).wrote], ["«Sí, adelante.»", wrote(low.id)]);
  assert.deepEqual(sorted(last.prepared.map(({ waiting, says, wrote: [{ text }], result }) => [waiting, says, text, result])), sorted([[undefined, "Enviada · «Sí, el martes a las doce.»", "Re: Reunión del martes", "Tu servidor de correo ha aceptado la respuesta."], [undefined, "Enviada", "Re: Presupuesto", "Tu servidor de correo ha aceptado la respuesta."], [true, "«Sí, adelante.»", "Re: Presupuesto", "Aún no ha salido"]]));
});
