// An application changes what a permission of the agents says, and its person has to give it again (docs/contracts/oiksys-app-reads-v1.md). What an agent had prepared with the words of before does not go on, and it
// does not disappear without a word either: it stays in Inicio with its draft, says which permission it was and where it is given again, until its person has read it (docs/contracts/oiksys-proposals-v1.md, «When a permission has new words»).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail, READ } from "../test-support/company-with-mail.mjs";
import { ANSWER, LIST, PHOTOS, REPLY, WRITE, writingAgency } from "../test-support/mail-agency.mjs";

const start = await companyWithMail({ after }), READING = "Ver en tu correo quién te ha escrito en la última semana y con qué asunto, y leer lo que te ha escrito alguien en los últimos 90 días";
// The words of the page, that read the installation as the portal does.
const { changeRows, endingOf, rewordedIn } = await import("../public/_frame/v1/proposals-model.js"), { default: T, kindOf, letterKind } = await import("../public/_frame/v1/es-proposals.js");
const BEFORE = "b".repeat(64);
const short = ({ operation, state, waited = false, parts: [{ state: how, outcome, reason, lines, text }] }) => [operation, state, how, outcome, reason, lines, waited, text];

/** The agency, with the mailbox that sends too. `update(operation)`: an update has changed what that permission says, so what is kept is the yes to other words. */
async function open(t) {
  const agency = await writingAgency(t, start), { db, member, mine, send } = agency;
  assert.equal((await send()).status, 200);
  const update = (...operations) => db.run("UPDATE oiksys_app_read_grants SET stamp=$1 WHERE operation=ANY($2)", [BEFORE, operations]);
  const grants = async () => (await db.query("SELECT operation FROM oiksys_app_read_grants WHERE person_id=$1 AND connection_id=$2 ORDER BY operation", [member.id, mine.id])).map(({ operation }) => operation);
  return { ...agency, update, grants };
}

test("what waited says that the permission has new words, which one it is and where it is given again, and keeps the draft until it is read", async (t) => {
  const { db, member, mine, ask, prepare, write, list, yes, approve, update, smtp, letHome } = await open(t);
  await letHome();
  const [{ id: ref }] = (await ask(mine, { operation: READ, who: "Luis" })).body.items;
  for (const one of [await prepare(), await write(), await write({ to: undefined, ref, subject: "Otra cosa", text: "Hola, Luis: otra cosa." })]) assert.equal(one.status, 200, JSON.stringify(one.body));
  const before = await list();
  assert.deepEqual(before.map(({ state }) => state), Array(3).fill("prepared"));
  await update(READ);
  // An Inicio that was left open.
  const [reply, first, other] = before;
  assert.deepEqual([(await approve(reply)).status, (await yes(other)).status], [404, 404]);
  const now = await list();
  assert.deepEqual(now.map(short), [
    [REPLY, "ended", "stopped", ["none"], "words_changed", [READING], true, ANSWER],
    [WRITE, "prepared", undefined, undefined, undefined, undefined, false, PHOTOS.text],
    [WRITE, "ended", "stopped", ["none"], "words_changed", [READING], true, "Hola, Luis: otra cosa."],
  ], "the new letter that answers nobody does not hang from reading, and goes on waiting");
  assert.deepEqual([now[2].subject, now[1].id], ["Otra cosa", first.id]);
  const card = (await member.api("/api/bff/v1/proposal-card?id=" + reply.id)).body;
  assert.deepEqual([card.decision, card.subject, card.parts[0].text, card.parts[0].result], ["unanswered", reply.subject, ANSWER, "none"]);
  // What is read in Inicio.
  const rows = changeRows({ proposals: now }, "Europe/Madrid"), said = `Un permiso de tu agente tiene palabras nuevas y hay que darlo otra vez: «${READING}». Está en Mi perfil, en «Tu agente». Después, pídeselo de nuevo.`;
  assert.deepEqual(rows.map(({ label, over = false }) => [label, over]), [["No enviada", true], ["Correo preparado", false], ["No enviado", true]]);
  assert.deepEqual([endingOf(kindOf(REPLY), rows[0].list.parts[0]), endingOf(letterKind(rows[2].list.parts[0].letter), rows[2].list.parts[0])], [{ said: "No se ha enviado la respuesta.", why: said }, { said: "No se ha enviado el correo.", why: said }]);
  assert.deepEqual(rows.map(({ list: one }) => rewordedIn(one)), [[READING], null, [READING]]);
  // Its agent hears the same, and what the line is it already has among what it lacks.
  const told = (await ask(mine)).body.not_allowed.map(({ purpose }) => purpose);
  assert.ok(told.includes(READING));
  // Asked again it says the same, and its log says it once.
  assert.deepEqual((await list()).map(short), now.map(short));
  assert.deepEqual((await db.query("SELECT event, reason FROM oiksys_proposal_log WHERE proposal_id=$1 AND part_id IS NULL ORDER BY id", [reply.id])), [{ event: "prepared", reason: null }, { event: "expired", reason: "words_changed" }]);
  // A yes to it does nothing, and once it is read nothing of it is kept.
  assert.deepEqual([(await approve({ ...now[0], seen: reply.seen })).status, (await yes({ ...now[2], seen: other.seen })).status, (await member.api(LIST, "POST", { id: reply.id, decision: "discard" })).status, (await member.api(LIST, "POST", { id: reply.id, decision: "undo" })).status], [404, 404, 404, 404]);
  assert.equal((await member.api(LIST, "POST", { id: reply.id, decision: "read" })).status, 200);
  assert.deepEqual((await db.query("SELECT subject FROM oiksys_proposals WHERE id=$1", [reply.id])).concat(await db.query("SELECT shown, body, seals, people FROM oiksys_proposal_parts WHERE proposal_id=$1", [reply.id])), [{ subject: null }, { shown: null, body: null, seals: null, people: null }]);
  assert.equal((await list()).length, 2);
  // With the new words allowed, the same answer can be asked for again and goes out.
  assert.equal((await prepare()).status, 404);
  assert.equal((await member.api(mine.consent, "PUT")).status, 200);
  assert.deepEqual([(await prepare()).status, (await list()).map(({ state }) => state), smtp.received], [200, ["prepared", "ended", "prepared"], []]);
});

test("one with its yes and still in its six seconds does not leave, and says the same", async (t) => {
  const { prepare, list, approve, result, update, smtp } = await open(t);
  assert.equal((await prepare()).status, 200);
  const [one] = await list();
  assert.equal((await approve(one)).status, 200);
  await update(READ);
  const { state, outcome, reason, lines, text } = await result(one.id);
  assert.deepEqual([state, outcome, reason, lines, text], ["stopped", ["none"], "words_changed", [READING], ANSWER]);
  assert.equal((await list())[0].waited, undefined, "it had its yes");
  assert.deepEqual(smtp.received, []);
});

test("whoever gives the new permission before they open Inicio reads it too, with every line that changed", async (t) => {
  const { member, mine, prepare, list, update, ask } = await open(t);
  assert.equal((await prepare()).status, 200);
  await update(READ, REPLY);
  assert.equal((await member.api(mine.consent, "PUT")).status, 200);
  const [one] = await list(), purposes = one.parts[0].lines;
  assert.deepEqual([one.state, one.parts[0].reason, purposes.length, purposes[1]], ["ended", "words_changed", 2, READING]);
  assert.match(T.reworded(purposes), /^Dos permisos de tu agente tienen palabras nuevas y hay que darlos otra vez: «[^»]+» y «Ver en tu correo [^»]+»\. Están en Mi perfil/);
  assert.equal((await ask(mine, { operation: READ, who: "Luis" })).status, 200, "and the read goes on with the new words");
});

test("what its person took off, or lost with something else, goes as it always has", async (t) => {
  const { member, mine, prepare, write, list, sees, update, permissions, allow, db } = await open(t), ready = async (make = prepare) => { const { status, body } = await make(); assert.equal(status, 200, JSON.stringify(body)); };
  await ready();
  assert.equal((await member.api(mine.consent, "DELETE")).status, 200);
  assert.deepEqual(await list(), [], "taken off by its person");
  assert.equal((await member.api(mine.consent, "PUT")).status, 200);
  assert.deepEqual(await list(), []);
  // The words changed, and they may not do it any more either.
  await ready();
  await update(READ);
  const may = (clients) => permissions([{ kind: "persona", user_id: member.id, app: "mail", action: "responder", clients }]);
  await may([]);
  assert.deepEqual(await list(), []);
  await may("*");
  assert.deepEqual((await list()).map(({ state }) => state), ["ended"], "with only the words between, it is said");
  // A new letter for a client that they do not see any more: nothing of it is said, and what stops it is the client.
  await ready(write);
  await sees([]);
  await update(WRITE);
  const lost = (await list()).find(({ operation }) => operation === WRITE);
  assert.doesNotMatch(JSON.stringify(lost ?? null), /obrador|Inés|viernes/i);
  await sees("*");
  assert.equal((await allow()).status, 200);
  // After a day it is over, as anything that waits.
  await ready(write);
  await db.run("UPDATE oiksys_proposals SET made=made-86400001 WHERE result='prepared'");
  await update(WRITE);
  assert.ok((await list()).every(({ state }) => state === "ended"));
  assert.equal((await db.query("SELECT 1 FROM oiksys_proposals WHERE result='prepared'")).length, 1);
});

test("a page of the permissions that was open during the update takes off the yes of before, and gives nothing", async (t) => {
  const { owner, member, mine, ask, update, grants } = await open(t), old = mine.consent.replace(/[^/]+$/, BEFORE);
  assert.ok((await grants()).includes(READ));
  await update(READ);
  assert.equal((await member.api(old, "PUT")).status, 404, "it does not give the words that it does not show");
  assert.equal((await owner.api(old, "DELETE")).status, 404, "nor does anybody else take it off");
  assert.ok((await grants()).includes(READ));
  assert.equal((await member.api(old, "DELETE")).status, 200);
  assert.deepEqual([(await grants()).includes(READ), (await ask(mine, { operation: READ, who: "Luis" })).status], [false, 404]);
  assert.equal((await member.api(old, "DELETE")).status, 404, "there is nothing left to take off");
  assert.equal((await member.api(mine.consent, "DELETE")).status, 200, "and with the words of now it is as before");
});
