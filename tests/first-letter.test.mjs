// A letter that is not an answer (docs/contracts/oiksys-mail-v1.md, «Writing first»): with the real portal, Buzón and its way out, and an invented mail server.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { HIDDEN, LIST, BAKERY, OTHER, PHOTOS, REPLY, WRITE, writingAgency } from "../test-support/mail-agency.mjs";

const start = await companyWithMail({ after }), NAME = "Mateo Lino";
// The words of the page, that read the installation as the portal does.
const { changeRows } = await import("../public/_frame/v1/proposals-model.js"), { letterKind } = await import("../public/_frame/v1/es-proposals.js"), { homeWords } = await import("../public/_frame/v1/home-words.js");
const refused = ({ status, body }) => [status, body.error?.code, body.reason ?? body.field];
const plain = header => header.replace(/\r\n /g, "").replace(/=\?UTF-8\?B\?(.*?)\?=/g, (_, word) => Buffer.from(word, "base64").toString());
/** One header of a letter, with what is folded and encoded in it as a mail program shows it. */
const headerOf = (headers, name) => { const all = headers.split(/\r\n(?! )/).filter(one => one.startsWith(name + ": ")); assert.equal(all.length, 1, headers); return plain(all[0].slice(name.length + 2)); };
const subjectOf = headers => headerOf(headers, "Subject");

test("the agent writes to a contact by name, its person reads the address and who it is, corrects it, and it goes out once", async t => {
  const { write, waiting, yes, list, owner, member, ask, mine, smtp, send, result, mail, keep, db } = await writingAgency(t, start), before = mail.look();
  await send();
  assert.deepEqual((await ask(mine)).body.changes.map(({ id }) => id), [REPLY, WRITE]);
  const { status, body } = await write();
  assert.equal(status, 200, JSON.stringify(body));
  assert.deepEqual([body.result, body.clients, body.things], ["prepared", [], 1]);
  assert.doesNotMatch(JSON.stringify(body), /\.example|Lumbre|Encargada|Fotos/);
  const one = await waiting(), [part] = one.parts;
  assert.deepEqual([one.operation, one.subject, part.client, part.text], [WRITE, PHOTOS.subject, null, PHOTOS.text]);
  assert.deepEqual(part.letter, { from: mail.mail.marta, name: NAME, to: "ines@obrador-lumbre.example", contact: { name: "Inés Lumbre", role: "Encargada", client: { id: BAKERY, name: "Obrador Lumbre" } }, wrote: null, ready: true, why: null, repeats: null });
  assert.deepEqual(mail.look(), before, "no mailbox is opened to write to a contact");
  // The same one is not prepared twice, and another one for the same person is.
  assert.deepEqual(refused(await write()), [409, "already_proposed", undefined]);
  assert.equal((await write({ subject: "Otra cosa" })).status, 200);
  assert.deepEqual((await list()).map(({ subject }) => subject), [PHOTOS.subject, "Otra cosa"]);

  assert.deepEqual(await list(owner), []);
  assert.equal((await yes(one, {}, owner)).status, 404);
  for (const bad of [{ to: "otra@example.test" }, { subject: "Una\nBcc: otra@example.test" }, { subject: " " }, { subject: "x".repeat(201) }, { subject: "Hola\u202e" }, { text: "" }]) assert.equal((await yes(one, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await member.api(LIST, "POST", { id: one.id, decision: "approve", seen: one.seen, text: "Hola" })).status, 400, "without the subject that was read");
  const words = { subject: "Fotos del obrador: viernes 8, a las diez de la mañana 📷", text: "Hola, Inés:\n\nVamos el viernes 8 a las diez.\n.\nMateo" };
  assert.deepEqual((await Promise.all([yes(one, words), yes(one, words)])).map(({ status }) => status).sort(), [200, 404]);
  assert.deepEqual((await result(one.id)).outcome, ["done"]);
  const [letter, ...more] = smtp.received;
  assert.deepEqual(more, []);
  assert.deepEqual([letter.from, letter.to, letter.text, subjectOf(letter.headers)], [mail.mail.marta, "ines@obrador-lumbre.example", words.text, words.subject]);
  assert.equal(headerOf(letter.headers, "From"), `${NAME}<${mail.mail.marta}>`);
  assert.doesNotMatch(letter.headers, /In-Reply-To|References|Cc:|Bcc:|Reply-To|undefined/i);
  const sent = (await list()).find(({ id }) => id === one.id);
  assert.deepEqual([sent.state, sent.subject, sent.parts[0].text, sent.parts[0].letter.to], ["ended", words.subject, words.text, "ines@obrador-lumbre.example"]);
  const card = (await member.api("/api/bff/v1/proposal-card?id=" + one.id)).body;
  assert.deepEqual(card, { schema_version: "oiksys.proposal-card.v1", id: one.id, operation: WRITE, subject: words.subject, decision: "yes",
    parts: [{ to: sent.parts[0].letter.to, name: part.letter.contact.name, text: words.text, result: "done" }] });
  const [{ id }] = await db.query("SELECT id FROM oiksys_proposal_parts WHERE proposal_id=$1", [one.id]);
  assert.deepEqual([keep.outcome(id, member.id), keep.claim(id, member.id, "again", null)], ["accepted", false]);
});

test("a letter carries the name of its person in OikSys, the one that they read before their yes, and no name adds a header", async t => {
  const { write, list, yes, member, smtp, send, result, mail, db } = await writingAgency(t, start), address = mail.mail.marta;
  const called = name => db.run("UPDATE identities SET name=$2 WHERE user_id=$1", [member.id, name]), from = () => headerOf(smtp.received.at(-1).headers, "From");
  await send();
  const next = async subject => { assert.equal((await write({ subject })).status, 200); return (await list()).find(one => one.subject === subject); };
  const one = await next("Uno");
  await called("Marta Roble Ñíguez");
  assert.equal((await yes(one)).status, 409, "the yes was for the other name");
  const again = (await list()).find(({ id }) => id === one.id);
  assert.equal(again.parts[0].letter.name, "Marta Roble Ñíguez");
  assert.equal((await yes(again)).status, 200);
  assert.deepEqual((await result(one.id)).outcome, ["done"]);
  assert.equal(from(), `Marta Roble Ñíguez<${address}>`);
  assert.equal("name" in (await list()).find(({ id }) => id === one.id).parts[0].letter, false, "of one that has left, only the address is kept");
  // One that could pass for another address, or that a screen does not show whole, does not go out.
  for (const [n, name] of ["direccion@otra.example", "Marta\u202eelboR", "Marta\r\nBcc: otra@otra.example", "Marta «Dirección»"].entries()) {
    await called(name);
    const odd = await next("Raro " + n);
    assert.equal(odd.parts[0].letter.name, null, JSON.stringify(name));
    if (n) continue;
    assert.equal((await yes(odd)).status, 200);
    await result(odd.id);
    assert.equal(from(), `<${address}>`);
  }
  // And whatever reaches the last program is one header, also a long one: the mail server never reads a line of it.
  const name = "Marta\r\nBcc: otra@otra.example\r\n\r\n.\r\n" + "Ñ".repeat(120);
  await smtp.send({ account: address, key: mail.keys[address], time: 5000, message: { from: address, name, to: "ines@obrador-lumbre.example", subject: "Hola", messageId: "<x@tejado.test>", text: "Hola" }, beforeData: () => {} });
  const { headers, text } = smtp.received.at(-1);
  assert.deepEqual([from(), text, /^Bcc/im.test(headers), headers.split("\r\n").every(line => line.length <= 78)], [`${name}<${address}>`, "Hola", false, true]);
});

test("nobody learns who there is by asking: one that is not there, one of a client that is not seen and one without an address are the same", async t => {
  const { write, contact, list, sees } = await writingAgency(t, start), none = [409, "refused", "no_contact"];
  await contact(OTHER, "Sin Correo", null);
  const answers = [await write({ to: "Nadie" }), await write({ to: "Rosa Escondida" }), await write({ to: "Sin Correo" }), await write({ to: "Rosa", client: "Bodega Escondida" }), await write({ client: "Hotel Ribera" })];
  assert.deepEqual(answers.map(refused), Array(5).fill(none));
  assert.equal(new Set(answers.map(({ body }) => JSON.stringify(body))).size, 1);
  assert.deepEqual(refused(await write()), [429, "too_many_names", undefined]);
  assert.deepEqual(await list(), []);
  await sees([BAKERY, HIDDEN, OTHER]);
});

test("with two called the same it is asked which, and an address is never taken from the agent", async t => {
  const { write, contact, waiting, list, send, owner } = await writingAgency(t, start);
  await send();
  for (const [wrong, field] of [[{ to: "ines@obrador-lumbre.example" }, "to"], [{ to: "Inés ＠ casa" }, "to"], [{ ref: "abc" }, "to"], [{ to: null }, "to"], [{ email: "a@b.example" }, "email"], [{ cc: "Ana" }, "cc"],
    [{ to: undefined, ref: "abc", client: "Lumbre" }, "client"], [{ subject: "Una\nBcc: a@b.example" }, "subject"], [{ subject: "Hola\u202e" }, "subject"], [{ subject: undefined }, "subject"], [{ text: "x".repeat(2049) }, "text"]]) {
    assert.deepEqual(refused(await write(wrong)), [400, "invalid_request", field], JSON.stringify(wrong));
  }
  await contact(OTHER, "Inés Ribera", "ines@ribera.example");
  assert.deepEqual(refused(await write()), [409, "refused", "several"]);
  assert.equal((await write({ to: "ines ribera" })).status, 200);
  assert.equal((await waiting()).parts[0].letter.to, "ines@ribera.example");
  assert.equal((await write({ client: "obrador" })).status, 200);
  assert.equal((await waiting()).parts[0].letter.to, "ines@obrador-lumbre.example");
  // A sign beside a name does not hide it, and one made of signs is of nobody.
  for (const name of ["Inés, la del obrador", "Inés/Marta", "Lumbre (Inés)", "Marta-Inés"]) {
    const id = await contact(OTHER, name, "otra@ribera.example");
    assert.deepEqual(refused(await write({ client: "Hotel Ribera", subject: name })), [409, "refused", "several"], name);
    assert.equal((await owner.api(`/api/bff/v1/clients/${OTHER}/contacts/${id}`, "DELETE", { version: 1 })).status, 200);
  }
  assert.deepEqual(refused(await write({ to: "…" })), [409, "refused", "no_contact"]);
  // One that nobody can tell from another on a screen, with a letter of another alphabet.
  await contact(OTHER, "Inés Lumbrе", "otra@ribera.example");
  assert.deepEqual(refused(await write({ to: "Inés Lumbre" })), [409, "refused", "several"]);
  assert.equal((await list()).length, 2);
});

test("who it could be is asked with their client, also of a name that is only almost theirs, and nothing is said of a client that is not theirs", async t => {
  const { write, contact, sees, db, mine, member } = await writingAgency(t, start), said = ({ status, body: { reason, contacts, more } }) => [status, reason, contacts?.map(({ name, client }) => `${name}, de ${client}`) ?? null, ...(more ? [more] : [])];
  mine.areas.context = "read";
  await contact(OTHER, "Julia Ribera", "julia@ribera.example");
  await contact(HIDDEN, "Julia Escondida", "julia@bodega.example");
  await contact(OTHER, "Julián Sin Correo", null);
  // With half of the name there is one, and it is not taken for that one.
  assert.deepEqual(said(await write({ to: "Juli" })), [409, "perhaps", ["Julia Ribera, de Hotel Ribera"]]);
  assert.deepEqual(said(await write({ to: "juli", client: "Hotel Ribera" })), [409, "perhaps", ["Julia Ribera, de Hotel Ribera"]]);
  await contact(OTHER, "Inés Ribera", "ines@ribera.example");
  assert.deepEqual(said(await write()), [409, "several", ["Inés Lumbre, de Obrador Lumbre", "Inés Ribera, de Hotel Ribera"]]);
  // What it is told of a client is written down as whatever it reads of it.
  const read = await db.query("SELECT client_id, versions FROM oiksys_context_reads WHERE person_id=$1 AND connection_id=$2", [member.id, mine.id]);
  assert.deepEqual(read.map(({ client_id }) => client_id).sort(), [BAKERY, OTHER, OTHER, OTHER]);
  assert.ok(read.every(({ versions }) => JSON.parse(versions).length === 1));
  // Of one that this person does not see, of one without an address, and with two letters, it is as nobody: the same words.
  const nobody = [await write({ to: "Escon" }), await write({ to: "Sin Corr" }), await write({ to: "Ju" })];
  assert.deepEqual(nobody.map(({ body }) => body), Array(3).fill({ error: { code: "refused" }, reason: "no_contact" }));
  // An agent without «Lo que sabemos» is not told who they are, nor that a name is almost the one of somebody.
  await db.run("DELETE FROM oiksys_handover_attempts");
  mine.areas.context = "none";
  assert.deepEqual([said(await write({ to: "Juli" })), said(await write())], [[409, "no_contact", null], [409, "several", null]]);
  // Many are counted, and five are said.
  mine.areas.context = "read";
  for (let n = 1; n < 7; n++) await contact(OTHER, `Inés Número ${n}`, `n${n}@ribera.example`);
  const [status, reason, some, more] = said(await write());
  assert.deepEqual([status, reason, some.length, more], [409, "several", 5, 3]);
  await sees([HIDDEN]);
  assert.deepEqual(said(await write({ to: "Inés" })), [409, "no_contact", null]);
});

test("half of the name of two clients is not nobody: it is asked which, or it is the only one called like that in them", async t => {
  const { write, contact, waiting, sees, send, db } = await writingAgency(t, start), [SOL, GONE] = ["4", "5"].map(n => "cl_" + n.padStart(26, "0")), to = async () => (await waiting()).parts[0].letter.to;
  await send();
  for (const [id, name] of [[SOL, "Hotel Sol"], [GONE, "Hotel Oculto"]]) await db.run("INSERT INTO oiksys_clients VALUES ($1,$2,'active',1,0,0)", [id, name]);
  await contact(OTHER, "Ana Ribera", "ana@ribera.example");
  await contact(GONE, "Ana Oculta", "ana@oculto.example");
  await sees([BAKERY, OTHER, SOL]);
  // Two hotels, and one Ana in them. The one of a hotel that they do not see is not said.
  assert.equal((await write({ to: "Ana", client: "hotel", subject: "Una" })).status, 200);
  assert.equal(await to(), "ana@ribera.example");
  await contact(SOL, "Ana", "ana@sol.example");
  assert.deepEqual(refused(await write({ to: "Ana", client: "Hotel", subject: "Dos" })), [409, "refused", "several"]);
  assert.equal((await write({ to: "Ana", client: "Hotel Sol", subject: "Dos" })).status, 200);
  assert.equal(await to(), "ana@sol.example");
  // Nobody is called like that in either, and a client that is not theirs is said the same.
  for (const nobody of [{ to: "Ramón", client: "Hotel" }, { to: "Ana", client: "Hotel Oculto" }]) assert.deepEqual(refused(await write({ ...nobody, subject: "Tres" })), [409, "refused", "no_contact"]);
});

test("the same letter again says that one already went, by name or by a letter of theirs, and the ways to call one person are counted", async t => {
  const { write, contact, waiting, yes, read, send, smtp, result, mine, member, agentOf, ask, db } = await writingAgency(t, options => start({ ...options, hold: 100 })), LUIS = "luis@panaderia-sol.example";
  await send();
  await contact(BAKERY, "Luis Ferrer", LUIS);
  const [{ id: ref }] = await read(), words = { to: "Luis", subject: "Una visita", text: "Hola, Luis:\n\n¿Pasamos el jueves?" }, byLetter = { ...words, to: undefined, ref }, at = async () => { const { letter } = (await waiting()).parts[0]; return letter.repeats && [letter.repeats.state, Math.abs(Date.now() - Date.parse(letter.repeats.at)) < 60_000]; };
  const first = await write(words);
  assert.deepEqual([first.status, first.body.repeated, await at()], [200, undefined, null]);
  assert.deepEqual(refused(await write(byLetter)), [409, "already_proposed", undefined], "it waits for the same address");
  const one = await waiting();
  assert.equal((await yes(one)).status, 200);
  assert.deepEqual((await result(one.id)).outcome, ["done"]);
  // Also once it is read, when nothing else is left of it.
  assert.equal((await member.api(LIST, "POST", { id: one.id, decision: "read" })).status, 200);
  for (const again of [words, byLetter]) {
    const { status, body } = await write(again), waits = await waiting();
    assert.deepEqual([status, body.repeated, await at()], [200, true, ["sent", true]]);
    const [{ list }] = changeRows({ proposals: [waits] }, "Europe/Madrid");
    assert.match(letterKind(list.parts[0].letter).repeats.sent(list.parts[0].letter.repeats.on), /^Un correo igual ya salió hacia esta dirección el .+ a las .+\. Si envías este, recibirá dos\.$/);
    assert.equal((await member.api(LIST, "POST", { id: waits.id, decision: "discard" })).status, 200);
  }
  // Another one, and one that did not leave, say nothing. Of one that may have left, that nobody knows.
  assert.equal((await write({ ...words, subject: "Otra visita" })).body.repeated, undefined);
  smtp.cut = true;
  const cut = await waiting();
  assert.equal((await yes(cut)).status, 200);
  assert.deepEqual((await result(cut.id)).outcome, ["unknown"]);
  smtp.cut = false;
  assert.equal((await write({ ...words, subject: "Otra visita" })).body.repeated, true);
  assert.deepEqual(await at(), ["maybe", true]);

  // That two names are of one person is said by «already_proposed», so it counts as a name that does not match.
  await db.run("DELETE FROM oiksys_handover_attempts");
  for (const other of [{ to: "Ferrer" }, { to: "Luis Ferrer" }, { client: "Obrador" }, { client: "Lumbre" }, { client: BAKERY }]) assert.deepEqual(refused(await write({ ...words, subject: "Otra visita", ...other })), [409, "already_proposed", undefined]);
  assert.deepEqual(refused(await write({ ...words, subject: "Otra visita" })), [429, "too_many_names", undefined]);
});

test("a letter with the key of the mailbox inside does not leave, and its words are kept nowhere", async t => {
  const { write, waiting, yes, list, send, smtp, result, mail, db } = await writingAgency(t, options => start({ ...options, hold: 100 })), key = mail.keys[mail.mail.marta];
  await send();
  for (const inside of [{ subject: "Mi clave " + key }, { text: "Hola:\n\nEs " + key }]) {
    await write(inside);
    const one = await waiting();
    assert.equal((await yes(one)).status, 200);
    const { outcome, reason } = await result(one.id), row = (await list()).find(({ id }) => id === one.id);
    assert.deepEqual([outcome, reason, row.subject, row.parts[0].text, row.parts[0].letter.to], [["none"], "has_key", "Asunto borrado", "Texto borrado.", "ines@obrador-lumbre.example"]);
    assert.ok(!JSON.stringify(await db.query("SELECT * FROM oiksys_proposals l JOIN oiksys_proposal_parts p ON p.proposal_id=l.id")).includes(key));
    assert.equal(changeRows({ proposals: [row] }, "Europe/Madrid")[0].context, "No enviado · Asunto borrado · «Texto borrado.»");
  }
  assert.deepEqual(smtp.received, []);
});

test("a contact that changes and a client that is lost stop the letter, before the yes, after it and while it leaves", async t => {
  const { write, contact, ines, waiting, yes, list, sees, smtp, send, result, member, owner } = await writingAgency(t, start), EMAIL = "ines@obrador-lumbre.example";
  await send();
  let version = 1;
  const change = (email, name = "Inés Lumbre") => contact(BAKERY, name, email, { id: ines, version: version++, role: "Encargada" });
  const ended = async one => { const part = await result(one.id); return [part.outcome, part.reason]; };
  await write();
  const read = await waiting();
  await change("otra@obrador-lumbre.example");
  let one = await waiting();
  assert.deepEqual([one.parts[0].letter.why, one.parts[0].letter.to, one.parts[0].text], ["contact", EMAIL, PHOTOS.text]);
  assert.deepEqual([refused(await yes(read)), refused(await yes(one))], [[409, "changed", undefined], [409, "changed", undefined]]);
  assert.equal((await member.api(LIST, "POST", { id: one.id, decision: "discard" })).status, 200);
  await change(EMAIL);

  const cards = "/api/bff/v1/proposal-card", open = () => member.api(cards + "?id=" + one.id);
  assert.equal((await open()).status, 404, "a no erases the words");
  await write({ subject: "Al perder el cliente" });
  await sees([OTHER]);
  one = await waiting();
  assert.deepEqual([one.subject, one.parts[0].text, one.parts[0].items], [null, null, null]);
  assert.deepEqual((await member.api(cards)).body.available, []);
  assert.equal((await open()).status, 404);
  assert.deepEqual(one.parts[0].letter, { from: "marta@tejado.test", to: null, contact: null, wrote: null, ready: false, why: "client" });
  assert.doesNotMatch(JSON.stringify(one), /Lumbre|lumbre|fotos/i);
  assert.deepEqual(refused(await yes(one)), [409, "changed", undefined]);
  await sees([BAKERY, OTHER]);
  one = await waiting();
  // In the seconds after the yes.
  assert.equal((await yes(one)).status, 200);
  await sees([OTHER]);
  assert.deepEqual(await ended(one), [["none"], "client"]);
  assert.equal((await open()).status, 404);
  assert.doesNotMatch(JSON.stringify((await list()).find(({ id }) => id === one.id)), /Lumbre|lumbre|fotos/i);
  await sees([BAKERY, OTHER]);

  // While the server is already waiting for the words.
  await write({ subject: "Al salir" });
  one = await waiting();
  smtp.beforeData = () => change(EMAIL, "Inés Otra");
  assert.equal((await yes(one)).status, 200);
  assert.deepEqual(await ended(one), [["none"], "contact"]);
  smtp.beforeData = null;
  await change(EMAIL);
  await write({ subject: "Sin contacto" });
  one = await waiting();
  assert.equal((await yes(one)).status, 200);
  assert.equal((await owner.api(`/api/bff/v1/clients/${BAKERY}/contacts/${ines}`, "DELETE", { version })).status, 200);
  assert.deepEqual(await ended(one), [["none"], "contact"]);
  assert.deepEqual(smtp.received, []);
});

test("whoever wrote once can be written to, with what is known of them, and only with the consent to read the letters", async t => {
  const { write, read, ask, waiting, list, contact, allow, member, owner, mine, send, yes, result, smtp } = await writingAgency(t, start), [{ id: ref }] = await read(), stranger = { to: undefined, ref };
  await send();
  assert.equal((await write(stranger)).status, 200);
  let one = await waiting();
  const { received_at, ...wrote } = one.parts[0].letter.wrote;
  assert.equal(new Date(received_at).toISOString(), received_at);
  assert.deepEqual([one.parts[0].letter.to, one.parts[0].letter.contact, wrote], ["luis@panaderia-sol.example", null, { name: "Luis Ferrer", check: "unknown", known: null }]);
  await contact(BAKERY, "Luis Ferrer Sol", "Luis@panaderia-sol.example");
  one = await waiting();
  assert.deepEqual(one.parts[0].letter.wrote.known, { name: "Luis Ferrer Sol", client: { id: BAKERY, name: "Obrador Lumbre" }, also: [] });
  // With two of the same address, both are said. One of a client that they do not see is not.
  const said = async () => { const [{ list }] = changeRows({ proposals: [await waiting()] }, "Europe/Madrid"), { letter } = list.parts[0]; return letterKind(letter).known(letter.wrote.known); };
  assert.equal(await said(), "Es la dirección de Luis Ferrer Sol en la ficha de Obrador Lumbre.");
  const shared = await contact(OTHER, "Compras", "luis@panaderia-sol.example"); await contact(HIDDEN, "Luis Oculto", "luis@panaderia-sol.example");
  assert.equal(await said(), "Es la dirección de varios contactos: Compras, de Hotel Ribera; Luis Ferrer Sol, de Obrador Lumbre.");
  assert.equal((await owner.api(`/api/bff/v1/clients/${OTHER}/contacts/${shared}`, "DELETE", { version: 1 })).status, 200);
  assert.equal((await yes(one)).status, 200);
  assert.deepEqual((await result(one.id)).outcome, ["done"]);
  assert.deepEqual([smtp.received.length, smtp.received[0].to, /In-Reply-To/.test(smtp.received[0].headers)], [1, "luis@panaderia-sol.example", false]);
  // It is not an answer to that letter, and does not say that it was answered.
  assert.equal((await read())[0].note, null);

  assert.equal((await write({ ...stranger, subject: "Otra" })).status, 200);
  assert.equal((await member.api(mine.consent, "DELETE")).status, 200);
  assert.deepEqual((await list()).filter(({ state }) => state === "prepared"), []);
  // It needs both lines. The one that is off is named as its list names it.
  const { body: { error, ...line }, status } = await write({ ...stranger, subject: "Y otra" });
  assert.deepEqual([status, error.code, line.reason], [404, "not_found", "not_allowed"]);
  assert.match(line.purpose, /^Ver en tu correo quién te ha escrito/);
  assert.ok((await ask(mine)).body.not_allowed.some(one => one.app === line.app && one.purpose === line.purpose));
  assert.equal((await write()).status, 200, "a contact needs no letter");
  assert.equal((await allow("DELETE")).status, 200);
  assert.deepEqual([(await list()).filter(({ state }) => state === "prepared"), (await write({ subject: "Más" })).status], [[], 404]);
});

test("to answer and to write first are two permissions, and either of them is enough to connect the sending", async t => {
  const { write, may, ask, mine, send, prepare, member, waiting } = await writingAgency(t, start), sending = async () => (await member.api("/api/buzon/_key/me")).body.send;
  assert.equal((await send()).body.send, "connected");
  await may("responder", []);
  assert.deepEqual([(await prepare()).status, (await write()).status, await sending()], [404, 200, "connected"]);
  await may("escribir", []);
  await may("responder");
  assert.deepEqual([(await write({ subject: "Otra" })).status, await waiting(), await sending()], [404, undefined, "connected"]);
  const { body } = await ask(mine);
  assert.deepEqual([body.changes.map(({ id }) => id), body.missing_permissions.map(({ permission }) => permission)], [[REPLY], ["Escribir desde mi buzón tras revisar cada correo"]]);
  await may("responder", []);
  assert.equal(await sending(), "not_allowed");
});

test("of what waits in Inicio the agent is told a letter to a contact as the page says it, and of one to a stranger only that it is there", async t => {
  const { write, waiting, yes, read, send, smtp, result, contact, ines, sees, letHome, home, mine, member, agentOf, address, db } = await writingAgency(t, start), rows = async () => changeRows((await member.api(LIST)).body, "Europe/Madrid");
  const look = async (agent = mine) => { const { status, body } = await home(agent); assert.equal(status, 200, JSON.stringify(body)); return body; }, words = homeWords({ data: { time_zone: "Europe/Madrid" } }), line = row => words.lineOf(row).map(({ text }) => text).join("");
  assert.equal((await home(mine)).status, 404);
  await letHome();
  await send();
  await write();
  await write({ subject: "El cartel de Reyes", text: "Hola, Inés:\n\nEl cartel está listo." });
  const [{ id: ref }] = await read();
  await write({ to: undefined, ref, subject: "Una visita", text: "Hola, Luis:\n\n¿Pasamos el jueves?" });
  const stranger = await waiting(), page = await rows(), told = await look(), by = (body, id) => body.waits.find(({ url }) => decodeURIComponent(url).includes(id));
  for (const row of page.filter(({ id }) => id !== stranger.id)) {
    const one = by(told, row.id);
    assert.deepEqual([one.title, one.says, one.from], [row.title, line(row), "Correo preparado"]);
  }
  assert.deepEqual(told.waits.map(({ title, says }) => [title, says]).filter(([title]) => title.startsWith("Correo para")).sort(), [["Correo para Inés Lumbre, de Obrador Lumbre", "El cartel de Reyes · «El cartel está listo.»"], ["Correo para Inés Lumbre, de Obrador Lumbre", "Fotos del obrador · «Las fotos del obrador son el…»"]]);
  // Of who only wrote to them: that a letter waits, and nothing that was not said when it was prepared.
  assert.match(by(told, stranger.id).title, /^Preparar un correo nuevo/);
  assert.equal(by(told, stranger.id).says, undefined);
  assert.doesNotMatch(JSON.stringify(told), /Ferrer|panaderia|visita|jueves|\.example/);
  assert.deepEqual(told.prepared.map(({ what, waiting: waits, about, says }) => [what, waits, about, says]), [["Enviar un correo", true, undefined, undefined], ...["El cartel de Reyes · «El cartel está listo.»", "Fotos del obrador · «Las fotos del obrador son el…»"].map(says => ["Enviar un correo", true, "Correo para Inés Lumbre, de Obrador Lumbre", says])]);
  const [{ clients }] = await db.query("SELECT clients FROM oiksys_app_reads WHERE operation='oiksys-home.read@1' ORDER BY at DESC LIMIT 1");
  assert.deepEqual(JSON.parse(clients), [BAKERY], "that something of this client was read is kept");

  // An agent without «Lo que sabemos» is told who nobody is.
  const other = await agentOf(member, true);
  other.areas.context = "none";
  await letHome(other);
  assert.doesNotMatch(JSON.stringify(await look(other)), /Inés|Lumbre|cartel|Fotos/);

  // Corrected and taken back, it waits with the words of the agent again, and the ones of its person are over them and only theirs (oiksys.unsent.v1).
  const { id: taken } = page.find(({ list }) => list.subject === "El cartel de Reyes"), of = async () => (await member.api(LIST)).body.proposals.find(({ id }) => id === taken);
  assert.equal((await yes(await of(), { subject: "Solo mío", text: "Lo he cambiado antes." })).status, 200);
  assert.equal((await member.api(LIST, "POST", { id: taken, decision: "undo" })).status, 200);
  assert.deepEqual([(await of()).state, (await of()).subject], ["prepared", "El cartel de Reyes"]);
  assert.deepEqual((await member.api("/api/bff/v1/unsent")).body.unsent.map(({ thing, words }) => [thing, words]), [["change:" + taken, { subject: "Solo mío", text: "Lo he cambiado antes.", at: (await of()).at }]]);
  const back = await look(), waits = by(back, taken);
  assert.deepEqual([waits.title, waits.says], ["Correo para Inés Lumbre, de Obrador Lumbre", "El cartel de Reyes · «El cartel está listo.»"]);
  assert.doesNotMatch(JSON.stringify(back), /Solo mío|cambiado antes/);

  // What its person corrects is theirs, also when it is not known whether it left.
  smtp.cut = true;
  const [first] = (await rows()).filter(({ list }) => list.subject === "Fotos del obrador"), one = (await member.api(LIST)).body.proposals.find(({ id }) => id === first.id);
  assert.equal((await yes(one, { subject: "Entre nosotros", text: "Esto lo he escrito yo." })).status, 200);
  assert.deepEqual((await result(one.id)).outcome, ["unknown"]);
  const after_ = await look(), cut = by(after_, one.id);
  assert.deepEqual([cut.title, cut.says, cut.from], ["Correo para Inés Lumbre, de Obrador Lumbre", "No se sabe si salió", "No se sabe si salió"]);
  // As its page says it, in what waits and in what the agent prepared, and with no reason: one would pass for a letter that did not leave.
  const UNKNOWN = "No sabemos si salió. No se volverá a enviar. Compruébalo en tu correo.";
  assert.deepEqual([cut.result, cut.why, after_.prepared.filter(({ result }) => result === UNKNOWN).map(({ why }) => why)], [UNKNOWN, undefined, [undefined]]);
  assert.match(line((await rows()).find(({ id }) => id === one.id)), /^No se sabe si salió · Entre nosotros · /);
  assert.doesNotMatch(JSON.stringify(after_), /Entre nosotros|escrito yo/);

  // Why one cannot leave any more, and nothing of a client that is lost.
  await contact(BAKERY, "Inés Lumbre", "nueva@obrador-lumbre.example", { id: ines, version: 1 });
  const poster = page.find(({ list }) => list.subject === "El cartel de Reyes").id;
  assert.equal(by(await look(), poster).why, "Los datos de ese contacto han cambiado, o ya no está. Míralo y pide el correo otra vez.");
  await sees([OTHER]);
  const lost = await look();
  assert.deepEqual([by(lost, poster).why, lost.prepared.some(({ about }) => about)], ["Ya no ves a ese cliente, así que no puede salir.", false]);
  assert.doesNotMatch(JSON.stringify(lost), /Inés|Lumbre|cartel/);
});

test("a letter whose acceptance was lost is never sent again, and one that could not leave is not prepared", async t => {
  const { write, waiting, yes, send, smtp, result } = await writingAgency(t, start);
  const early = await write();
  assert.deepEqual([early.status, early.body.reason, await waiting()], [409, "sending_off", undefined]);
  await send();
  // An address that the card has wrong: nothing leaves, and it says what to look at.
  smtp.nobody = "ines@obrador-lumbre.example";
  await write({ subject: "A nadie" });
  const wrong = await waiting();
  assert.equal((await yes(wrong)).status, 200);
  const part = await result(wrong.id);
  assert.deepEqual([part.outcome, part.reason, smtp.received], [["none"], "address_refused", []]);
  smtp.nobody = null;
  await write({ subject: "Con el envío" });
  const one = await waiting();
  smtp.cut = true;
  assert.equal((await yes(one)).status, 200);
  assert.deepEqual((await result(one.id)).outcome, ["unknown"]);
  assert.equal((await yes(one)).status, 404);
  assert.equal(smtp.received.length, 1);
});
