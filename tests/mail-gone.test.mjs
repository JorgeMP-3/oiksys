// When a mailbox is disconnected, nothing of what an agent prepared from it is kept in the portal (docs/contracts/oiksys-mail-v1.md, «Disconnecting»): neither what waits nor what is over.
// The log stays: its person still sees that a letter went out, and when.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { companyWithMail, READ } from "../test-support/company-with-mail.mjs";
import { LIST, mailAgency, writingAgency } from "../test-support/mail-agency.mjs";

const start = await companyWithMail({ after }), ME = "/api/buzon/_key/me";
// The words of the page, that read the installation as the portal does.
const { changeRows } = await import("../public/_frame/v1/proposals-model.js");
/** Everything that the portal has of these letters, but the log. */
const keptOf = async (db, ids) => JSON.stringify([await db.query("SELECT * FROM oiksys_proposals WHERE id = ANY($1)", [ids]), await db.query("SELECT * FROM oiksys_proposal_parts WHERE proposal_id = ANY($1)", [ids])]);
const said = /luis@|ines@|panaderia|obrador|cartel|Fotos|martes a las doce|@tejado/i;

test("disconnecting a mailbox deletes what waits and what already went out, of that person and of nobody else, and the log goes on", async (t) => {
  const agency = await writingAgency(t, start), { db, owner, member, mail, connect, agentOf, prepare, list, approve, result, write, read, send, keep } = agency;
  assert.equal((await send()).status, 200);
  await prepare({ text: "First" });
  const [first] = await list();
  assert.equal((await approve(first, "First")).status, 200);
  assert.deepEqual((await result(first.id)).outcome, ["done"]);
  await prepare({ text: "Second" });
  assert.equal((await write()).status, 200);
  const mine = (await list()).map(({ id }) => id);
  assert.equal(mine.length, 3);
  // Somebody else, with another mailbox.
  assert.equal((await connect(owner, mail.mail.luis)).status, 200);
  assert.equal((await owner.api("/api/buzon/_key/send", "PUT")).status, 200);
  const other = await agentOf(owner, true), [letter] = await read("Luis", other);
  assert.equal((await prepare({ ref: letter.id, text: "Hers" }, other)).status, 200);
  const before = await keptOf(db, (await list(owner)).map(({ id }) => id)), log = await db.query("SELECT * FROM oiksys_proposal_log ORDER BY id");
  assert.match(await keptOf(db, mine), said);

  assert.equal((await member.api(ME, "DELETE")).status, 200);
  assert.deepEqual([await list(), keep.gone()], [[], []], "Inicio has nothing of it when she comes back to it");
  assert.doesNotMatch(await keptOf(db, mine), said);
  assert.equal(await keptOf(db, (await list(owner)).map(({ id }) => id)), before);
  const now = await db.query("SELECT * FROM oiksys_proposal_log ORDER BY id");
  assert.deepEqual([now.slice(0, log.length), now.slice(log.length).map(({ proposal_id, event }) => [mine.indexOf(proposal_id), event])], [log, [[1, "expired"], [2, "expired"]]]);
  const { status, body } = await owner.api("/api/admin/agent-reads");
  assert.equal(status, 200, JSON.stringify(body));
  // She connects it again, and what is prepared from then on is hers.
  assert.equal((await connect(member, mail.mail.marta)).status, 200);
  const [again] = await read();
  assert.equal((await send()).status, 200);
  assert.equal((await prepare({ ref: again.id, text: "Third" })).status, 200);
  await agency.round();
  assert.equal((await list()).length, 1);
});

test("what is leaving at that moment ends first, a yes that has not begun does not leave, and a portal that does not answer is asked again", async (t) => {
  const { db, member, mail, smtp, prepare, list, approve, send, keep, round, tell } = await mailAgency(t, start);
  assert.equal((await send()).status, 200);
  await prepare({ text: "Held" });
  const [held] = await list();
  assert.equal((await approve(held, "Held")).status, 200);
  // The yes waits its six seconds, and the portal does not hear it now.
  const { gone } = keep;
  keep.gone = () => [];
  assert.equal((await member.api(ME, "DELETE")).status, 200);
  assert.deepEqual([(await list()).map(({ state }) => state), gone().map(({ person, address }) => [person, address])], [["approved"], [[member.id, mail.mail.marta]]]);
  // Its preparing ended after the mailbox did, and before the portal heard it: it goes too.
  await db.run("UPDATE oiksys_proposals SET made=$2 WHERE id=$1", [held.id, Date.now()]);
  keep.gone = gone;
  await round();
  assert.deepEqual([await list(), keep.gone(), smtp.received], [[], [], []]);
  assert.doesNotMatch(await keptOf(db, [held.id]), said);
  // One that its program is already doing is not touched: its answer has to be written down.
  const [{ id: part }] = await db.query("SELECT id FROM oiksys_proposal_parts WHERE proposal_id=$1", [held.id]), at = Date.now();
  await db.run("UPDATE oiksys_proposals SET result='approved', subject='x' WHERE id=$1", [held.id]);
  await db.run("UPDATE oiksys_proposal_parts SET tries=1, next=NULL, shown=$2 WHERE id=$1", [part, JSON.stringify({ reply: { from: mail.mail.marta } })]);
  assert.deepEqual(await tell(member.id, mail.mail.marta, at), { status: 200, body: { left: 1 } });
  // And the way out keeps it written down, to ask for it again.
  const { told } = keep, heard = [];
  Object.assign(keep, { gone: () => [{ n: 7, person: member.id, address: mail.mail.marta, at }], told: (n) => heard.push(n) });
  await round();
  assert.deepEqual(heard, []);
  Object.assign(keep, { gone, told });
  await db.run("UPDATE oiksys_proposals SET result='ended' WHERE id=$1", [held.id]);
  // Of another person, of another address and of what was prepared later, nothing.
  for (const [person, address, when] of [["11111111-1111-4111-8111-111111111111", mail.mail.marta, at], [member.id, mail.mail.luis, at], [member.id, mail.mail.marta, 1]]) assert.deepEqual((await tell(person, address, when)).body, { left: 0 });
  assert.match(await keptOf(db, [held.id]), said);
  assert.deepEqual((await tell(member.id, mail.mail.marta, at)).body, { left: 0 });
  assert.doesNotMatch(await keptOf(db, [held.id]), said);
  // Only the application that keeps the mailboxes says it.
  assert.deepEqual([(await tell(member.id, mail.mail.marta, at, "x")).status, (await tell(member.id, mail.mail.marta, at, "mcp")).status], [401, 403]);
});

test("whoever loses their mailbox because the company took its provider off is told in Buzón, in Inicio and by their agent, without a word of what waited", async (t) => {
  const { db, owner, member, mail, mine, ask, prepare, list, send, write, keep, connect, round } = await writingAgency(t, start), own = "/api/buzon/_key/providers/own";
  assert.equal((await send()).status, 200);
  for (const one of [await prepare({ text: "First" }), await write()]) assert.equal(one.status, 200, JSON.stringify(one.body));
  const ids = (await list()).map(({ id }) => id), before = Date.now();
  const cards = "/api/bff/v1/proposal-card";
  assert.deepEqual(new Set((await member.api(cards)).body.available), new Set(ids));
  assert.equal((await owner.api(own, "DELETE")).status, 200);
  await round();
  const { lost, state } = (await member.api(ME)).body;
  assert.deepEqual([state, lost.address, lost.why, lost.offered, Date.parse(lost.at) >= before, keep.gone()], ["not_connected", mail.mail.marta, "provider_off", false, true, []]);
  // The two of Inicio say that they waited and are not there any more, and nothing else of them is kept.
  const rows = await list();
  assert.deepEqual([rows.map(({ id }) => id).sort(), rows.map(({ state: how, parts: [{ state: part, outcome, reason }] }) => [how, part, outcome, reason])], [ids.sort(), Array(2).fill(["ended", "stopped", ["none"], "mailbox_gone"])]);
  assert.deepEqual((await member.api(cards)).body.available, []);
  for (const id of ids) assert.equal((await member.api(cards + "?id=" + id)).status, 404, "an erasure notice is not the card");
  assert.doesNotMatch(await keptOf(db, ids), said);
  assert.deepEqual(changeRows({ proposals: rows }, "Europe/Madrid").map(({ title, context, label, over }) => [title, context, label, over]).sort(), [["Un correo que esperaba tu sí", "No enviado", "No enviado", true], ["Una respuesta que esperaba tu sí", "No enviada", "No enviada", true]]);
  // Her agent hears that it ended, and not that she never connected it.
  assert.equal((await ask(mine, { operation: READ, who: "Luis" })).body.status, "reconnect");
  assert.deepEqual([(await write()).body.reason, (await prepare({ text: "Second" })).body.reason], ["reconnect", "reconnect"]);
  assert.equal((await member.api(LIST, "POST", { id: ids[0], decision: "read" })).status, 200);
  assert.equal((await list()).length, 1);
  // Once she has one again, nothing says that she lost it.
  assert.equal((await owner.api(own, "PUT")).status, 200);
  assert.equal((await connect(member, mail.mail.marta)).status, 200);
  assert.equal((await member.api(ME)).body.lost, null);
  // What she ends herself is not told to her.
  assert.equal((await member.api(ME, "DELETE")).status, 200);
  assert.equal((await member.api(ME)).body.lost, null);
});

test("another application that keeps mailboxes too deletes nothing that was prepared with this one", async (t) => {
  const { Proposals } = await import("../src/proposals.mjs"), born = t.mock.method(Proposals.prototype, "follow");
  const { db, member, mail, prepare, list, send, keep, tell } = await mailAgency(t, start), portal = born.mock.calls[0].this;
  born.mock.restore();
  assert.equal((await send()).status, 200);
  await prepare({ text: "Hers" });
  const [{ id }] = await list(), before = await keptOf(db, [id]), at = Date.now();
  assert.deepEqual(await portal.mailGone({ person_id: member.id, address: mail.mail.marta, at }, "another"), { left: 0 });
  assert.deepEqual([await keptOf(db, [id]), (await list()).length, keep.own(member.id).address], [before, 1, mail.mail.marta]);
  // The door says who asks: the one that prepared it deletes it with the same words.
  assert.equal((await tell(member.id, mail.mail.marta, at)).status, 200);
  assert.deepEqual(await list(), []);
});

// In an installed company what keeps the mailboxes has no other way to the portal. The rest of these tests speak to the portal without them.
test("the two gateways of an installed company let through what the way out of the mail asks the portal, and only so", async () => {
  const at = (path) => readFile(new URL("../deploy/server/" + path, import.meta.url), "utf8"), program = await at("mail-out/mail-out.mjs");
  const asked = [...program.matchAll(/portal\("([\w/-]+)"(?: \+ (id|query))?, \{[^}]*\}(, \{)?/g)].map(([, path, more, body]) => [body ? "POST" : "GET", "/internal/" + path + (more === "id" ? "x" : "")]);
  assert.deepEqual([...new Set(asked.map(String))].sort(), ["GET,/internal/identity/v1/me", "GET,/internal/permisos/v1/personas/x", "POST,/internal/proposals/v1/mail-gone"]);
  assert.equal(asked.length, program.match(/await portal\(|\[portal\(/g).length, "one that is written another way is not read here");
  for (const file of ["Gatewayfile", "Caddyfile"]) {
    const inside = (await at(file)).split(/^:8081 \{$/m)[1], open = [...inside.matchAll(/method (\w+)\n\s*path (.+)/g)].map(([, method, paths]) => [method, paths.split(" ")]);
    for (const [method, path] of asked) assert.ok(open.some(([one, paths]) => one === method && paths.some((each) => each === path || each.endsWith("*") && path.startsWith(each.slice(0, -1)))), `${file}: ${method} ${path}`);
  }
});
