// A message to somebody of the company by its bot (docs/contracts/oiksys-telegram-v1.md, section 5): with the real portal, the real way out and an invented Telegram.
import assert from "node:assert/strict";
import test from "node:test";
import { companyWithTelegram, linked, ME } from "../test-support/company-with-telegram.mjs";

const start = await companyWithTelegram(test), WORDS = "El cartel está listo";
const { changeRows } = await import("../public/_frame/v1/proposals-model.js");
const refused = (reason) => ({ error: { code: "refused" }, reason }), soon = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Everything ready, and the agent of Lucía. `hold`: what is waited after the yes. */
async function writing(t, options = {}) {
  const company = await linked(t, start, { hold: 300, ...options }), mine = await company.agentOf(company.owner), before = company.phone.sent.length;
  const said = () => company.phone.sent.slice(before).map(({ chat_id: chat, text }) => [chat, text]);
  const one = async (to = "Mateo", text = WORDS) => { const answer = await company.prepare(mine, to, text); assert.equal(answer.status, 200, JSON.stringify(answer.body)); return (await company.list()).find(({ state }) => state === "prepared"); };
  return { ...company, mine, said, one };
}

test("Lucía reads the words and who gets them, says yes, and Mateo has it once with her name", { timeout: 60_000 }, async (t) => {
  const { prepare, mine, list, approve, ended, said, db, owner, member, phone, went, keep } = await writing(t);
  const answer = await prepare(mine, "mateo", WORDS);
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  // The agent learns that it waits, and not how whoever gets it is called.
  assert.ok(!JSON.stringify(answer.body).includes("Mateo"));
  const [row] = await list(), { message, items, text } = row.parts[0];
  assert.deepEqual(message, { program: "Telegram", from: "Lucía Roble", account: null, place: "Para", where: "Mateo Lino", everybody: [] });
  assert.deepEqual([text, items[0].title, items[0].who.map(({ name, id }) => [name, id]), row.leaves], [WORDS, "Mateo Lino", [["Mateo Lino", member.id]], "Telegram"]);
  assert.ok(!JSON.stringify(row).includes(mine.agents_generation));
  assert.deepEqual(said(), []);
  assert.equal((await prepare(mine, "Mateo Lino", WORDS)).body.error.code, "already_proposed");
  assert.equal((await approve(row, { text: WORDS + "\n<b>Pásate</b> *hoy*" })).status, 200);
  assert.deepEqual([(await ended(row.id)).state, said()], ["done", [[2, `Lucía Roble te escribe:\n\n${WORDS}\n<b>Pásate</b> *hoy*`]]]);
  assert.deepEqual(Object.keys(phone.sent.at(-1)).sort(), ["chat_id", "link_preview_options", "text"]);
  // It is in the record, with who got it, and without a word of it in the way out.
  assert.deepEqual((await db.query("SELECT DISTINCT person_id, receiver_id FROM oiksys_proposal_log WHERE event='done'")), [{ person_id: owner.id, receiver_id: member.id }]);
  assert.ok(!JSON.stringify(keep.db.prepare("SELECT * FROM sends").all()).includes("cartel"));
  // She finds it in what her agent has done, without for whom. Whoever administers, as she does too, does not find it in everybody's.
  const own = (await owner.api("/api/bff/v1/agent-reads")).body, { change, state } = own.personal.changes.lines[0];
  assert.deepEqual([own.personal.changes.total, change, state], [1, "telegram.say@1", "done"]);
  for (const text of [JSON.stringify(own.personal), (await owner.api("/api/admin/agent-reads")).text]) assert.doesNotMatch(text, /Mateo|cartel/);
  assert.doesNotMatch((await owner.api("/api/admin/agent-reads")).text, /telegram/);
  assert.deepEqual(went, []);
});

test("a name that is of a contact of a client is said with its client, whoever it is of in the company", { timeout: 90_000 }, async (t) => {
  const { prepare, mine, owner, member, db } = await writing(t), [HERS, HIDDEN] = ["1", "2"].map((n) => "cl_" + n.padStart(26, "0"));
  for (const [id, name] of [[HERS, "Obrador Lumbre"], [HIDDEN, "Bodega Escondida"]]) await db.run("INSERT INTO oiksys_clients VALUES ($1,$2,'active',1,0,0)", [id, name]);
  const contacts = [["1", HERS, "Inés Lumbre", "ines@obrador-lumbre.example"], ["2", HIDDEN, "Inés Escondida", "ines@bodega.example"], ["3", HERS, "Mateo Horno", "mateo@obrador-lumbre.example"], ["4", HERS, "Inés Sin Correo", null]];
  for (const [n, client, name, email] of contacts) await db.run("INSERT INTO oiksys_client_contacts (id, client_id, version, name, role, phone, email, created_at, person, at) VALUES ($1,$2,1,$3,NULL,NULL,$4,0,$5,0)", [`00000000-0000-4000-8000-00000000000${n}`, client, name, email, owner.id]);
  const { version } = (await owner.api("/api/admin/permisos")).body;
  assert.equal((await owner.api("/api/admin/permisos", "PUT", { version, changes: [{ kind: "persona", user_id: owner.id, app: "clientes", action: "leer", clients: [HERS] }] })).status, 200);
  mine.areas.context = "read";
  const who = (name) => [{ name, client: "Obrador Lumbre" }];
  assert.deepEqual((await prepare(mine, "Inés", WORDS)).body, { ...refused("not_linked"), contacts: who("Inés Lumbre") });
  // It is the same when somebody of the company is called like that and has not linked theirs: nobody learns it by asking.
  await member.api(ME, "DELETE");
  assert.deepEqual((await prepare(mine, "Mateo", WORDS)).body, { ...refused("not_linked"), contacts: who("Mateo Horno") });
  mine.areas.context = "none";
  assert.deepEqual((await prepare(mine, "Inés", WORDS)).body, refused("not_linked"));
});

test("A name of nobody, of two, of a guest and of who has not linked theirs get the same answer, and each one counts", { timeout: 90_000 }, async (t) => {
  const { prepare, mine, member, phone, db, said, link } = await writing(t);
  await member.api(ME, "DELETE");
  // The last one has a Cyrillic letter.
  for (const name of ["Mateo Lino", "Nadie De Aquí", "Mateo", "M\u0430teo Lino"]) { const answer = await prepare(mine, name, WORDS); assert.deepEqual([answer.status, answer.body], [409, refused("not_linked")], name); }
  await prepare(mine, "Otra Persona", WORDS);
  assert.deepEqual([(await prepare(mine, "Otra Persona", WORDS)).status, (await prepare(mine, "Mateo Lino", WORDS)).body.error.code], [429, "too_many_names"]);
  assert.deepEqual(said(), []);
  // A guest who is called like nobody else, and whoever has lost the permission.
  await db.run("DELETE FROM oiksys_handover_attempts");
  const guest = "00000000-0000-4000-8000-0000000000bb";
  for (const [sql, ...values] of [["INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)"], ["INSERT INTO local_membership VALUES ($1,'client')"], ["INSERT INTO identities VALUES ($1,'Nora Vidal',true)"]]) await db.run(sql, [guest, ...values]);
  assert.deepEqual((await prepare(mine, "Nora Vidal", WORDS)).body, refused("not_linked"));
  // Linked again, the same words go on, and blocking the bot is told as not having it.
  await link(member, 2, "Mateo");
  assert.equal((await prepare(mine, "Mateo", WORDS)).status, 200);
  phone.blocked.add(2);
});

test("What moves between the message and the yes, or in the six seconds, stops it, and it says why", { timeout: 120_000 }, async (t) => {
  const company = await writing(t, { hold: 700 }), { one, approve, ended, said, member, owner, link, permit, db, phone, register } = company;
  const config = "/api/admin/config", program = async (on) => { const { version } = (await owner.api(config)).body; assert.equal((await owner.api(config, "PUT", { version, values: { "agent_program.telegram": on } })).status, 200); };
  /** Says yes, does something inside the seconds, and gives how it ended. */
  const during = async (work, text) => { const row = await one("Mateo", text); assert.equal((await approve(row)).status, 200); await work(); const { state, reason, outcome } = await ended(row.id); return [state, reason, outcome[0]]; };
  assert.deepEqual(await during(() => member.api(ME, "DELETE"), "uno"), ["stopped", "not_linked", "none"]);
  await link(member, 2, "Mateo");
  assert.deepEqual(await during(() => program(false), "dos"), ["stopped", "program_off", "none"]);
  // While it is off nobody prepares and nobody says yes.
  assert.deepEqual((await company.prepare(company.mine, "Mateo", "tres")).body, { error: { code: "program_off" } });
  await program(true);
  assert.deepEqual(await during(() => { phone.blocked.add(2); }, "cuatro"), ["stopped", "not_linked", "none"]);
  phone.blocked.clear();
  assert.equal((await member.api(ME)).body.state, "blocked");
  assert.deepEqual((await company.prepare(company.mine, "Mateo", "cuatro bis")).body, refused("not_linked"));
  await link(member, 2, "Mateo");
  assert.deepEqual(await during(() => permit([member.id, "telegram", "leer", []]), "cinco"), ["stopped", "cannot_receive", "none"]);
  await permit([member.id, "telegram", "leer"]);
  await link(member, 2, "Mateo");
  assert.deepEqual(await during(() => permit([owner.id, "telegram", "escribir", []]), "seis"), ["stopped", "access", "none"]);
  await permit([owner.id, "telegram", "escribir"]);
  // Whoever gets it is called another way, or whoever writes: it is not what was read.
  const named = (person, name) => db.run("INSERT INTO identities VALUES ($1,$2,true) ON CONFLICT (user_id) DO UPDATE SET name=excluded.name", [person.id, name]);
  assert.deepEqual(await during(() => named(member, "Mateo Lago"), "siete"), ["stopped", "cannot_receive", "none"]);
  await named(member, "Mateo Lino");
  assert.deepEqual(await during(() => named(owner, "Lucía Robles"), "ocho"), ["stopped", "sender_name", "none"]);
  await named(owner, "Lucía Roble");
  // Before the yes, it is not there to say yes to.
  const waits = await one("Mateo", "nueve");
  await named(member, "Mateo Lago");
  assert.equal((await approve(waits)).status, 404);
  await named(member, "Mateo Lino");
  await owner.api("/api/bff/v1/proposals", "POST", { id: waits.id, decision: "discard" });
  assert.deepEqual(await during(() => phone.revoke(), "diez"), ["stopped", "not_ready", "none"]);
  await register();
  // Somebody leaves the company.
  assert.deepEqual(await during(() => db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [member.id]), "once"), ["stopped", "cannot_receive", "none"]);
  assert.deepEqual(said().filter(([, text]) => text.includes("te escribe")), []);
});

test("What nobody knows whether it left is said so, and never sent again", { timeout: 90_000 }, async (t) => {
  const company = await writing(t), { one, approve, ended, said, phone } = company, results = {};
  for (const [name, fault] of Object.entries({ cut: "cut", error: 500, echo: "echo", proxy: () => [404, { hello: true }], limit: { status: 429, after: 6 }, refused: 400 })) {
    phone.faults.sendMessage = fault;
    const row = await one("Mateo", name);
    await approve(row);
    const { state, reason, outcome } = await ended(row.id);
    results[name] = [state, reason, outcome[0]];
    phone.faults = {};
    if (name === "limit") {
      const next = await one("Mateo", "justo después");
      await approve(next);
      assert.equal((await ended(next.id)).reason, "try_later");
      await soon(6100);
    }
  }
  const unknown = ["stopped", "interrupted", "unknown"];
  assert.deepEqual(results, { cut: unknown, error: unknown, echo: unknown, proxy: unknown, limit: ["stopped", "try_later", "none"], refused: ["stopped", "unavailable", "none"] });
  await soon(300);
  // The two that arrived, once each, and nothing else.
  assert.deepEqual(said().map(([, text]) => text.split("\n\n")[1]), ["cut", "echo"]);
});

test("A name that is read as another one does not get a message, nor sends one", { timeout: 60_000 }, async (t) => {
  const { prepare, mine, db, said } = await writing(t), id = "00000000-0000-4000-8000-0000000000aa";
  await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [id]);
  await db.run("INSERT INTO local_membership VALUES ($1,'team')", [id]);
  await db.run("INSERT INTO identities VALUES ($1,'Mate\u043e Lino',true)", [id]);
  assert.deepEqual((await prepare(mine, "Mateo Lino", WORDS)).body, refused("not_linked"));
  await db.run("UPDATE identities SET name='Lucía Roble' WHERE user_id=$1", [id]);
  assert.deepEqual((await prepare(mine, "Mateo Lino", WORDS)).body, refused("sender_name"));
  assert.deepEqual(said(), []);
  // Whoever is only prepared is not there yet: «Mateo» is still one person, until the other one is invited.
  await db.run("UPDATE identities SET name='Dani Mateo' WHERE user_id=$1", [id]);
  await db.run("INSERT INTO invitations (id, user_id, name, email, role, actor, operation_id, state, next_attempt, created, updated) VALUES ('one', $1, 'Dani Mateo', 'dani@taller.test', 'member', 'bff:list', 'one', 'sent', 0, 0, 0)", [id]);
  assert.deepEqual((await prepare(mine, "Mateo", WORDS)).body, refused("not_linked"));
  await db.run("UPDATE invitations SET state='prepared'");
  assert.equal((await prepare(mine, "Mateo", WORDS)).status, 200);
});

test("A name of nobody and a colleague who has not linked theirs cost the same, and two names of one person count", { timeout: 60_000 }, async (t) => {
  const { prepare, mine, member, db } = await writing(t);
  assert.equal((await prepare(mine, "Mateo", WORDS)).status, 200);
  for (let n = 0; n < 5; n++) assert.equal((await prepare(mine, "Lino", WORDS)).body.error.code, "already_proposed");
  assert.equal((await prepare(mine, "Lino", WORDS)).body.error.code, "too_many_names");
  await member.api(ME, "DELETE");
  // What the portal asks its database for, with each name.
  let asked = 0;
  const { tx: real, query, run } = db, counted = (one) => new Proxy(one, { get: (from, name) => { const what = Reflect.get(from, name); return typeof what !== "function" ? what : (...given) => { if (["query", "run"].includes(name)) asked++; return what.apply(from, given); }; } });
  db.tx = (work, ...more) => real.call(db, (tx) => work(counted(tx)), ...more);
  db.query = (...given) => { asked++; return query.apply(db, given); };
  db.run = (...given) => { asked++; return run.apply(db, given); };
  const cost = async (name) => { await run.call(db, "DELETE FROM oiksys_handover_attempts"); asked = 0; assert.deepEqual((await prepare(mine, name, "otra cosa")).body, refused("not_linked")); return asked; };
  await cost("Mateo Lino");
  const each = []; for (const name of ["Mateo Lino", "Nadie De Aquí", "Mateo Lino", "Nadie De Aquí"]) each.push(await cost(name));
  assert.deepEqual(new Set(each).size, 1, each.join());
  Object.assign(db, { tx: real, query, run });
});

test("Of each message her agent is told what her page says: who it is for, how it begins and how it ended, and never what she corrected", { timeout: 60_000 }, async (t) => {
  const { post, mine, owner, one, prepare, list, approve, ended, phone, wire, db } = await writing(t, { hold: 1500 }), decide = (id, decision) => owner.api("/api/bff/v1/proposals", "POST", { id, decision });
  const letHome = async ({ id: agent }) => { const { reads } = (await owner.api("/api/bff/v1/agents")).body.agents.find(({ id }) => id === agent); assert.equal((await owner.api(`/api/bff/v1/agents/${agent}/reads/${reads.find(({ purpose }) => purpose.startsWith("Leer lo que me espera en Inicio")).stamp}`, "PUT")).status, 200); };
  const look = async (agent = mine) => { const { status, body } = await post("/internal/app-reads/v1/home", agent, {}); assert.equal(status, 200, JSON.stringify(body)); return body; };
  await letHome(mine);
  // Two for the same person are told apart, as in the page, in what waits and in what was prepared.
  for (const words of [WORDS, "¿Pasas tú por la imprenta?"]) assert.equal((await prepare(mine, "Mateo", words)).status, 200);
  const page = changeRows((await owner.api("/api/bff/v1/proposals")).body, "Europe/Madrid").map(({ title, context }) => [title, context]).sort(), two = await look();
  assert.deepEqual(page, [["Mensaje para Mateo Lino", "«El cartel está listo» · Telegram"], ["Mensaje para Mateo Lino", "«¿Pasas tú por la imprenta?» · Telegram"]].sort());
  assert.deepEqual([two.waits.map(({ title, says }) => [title, says]).sort(), two.prepared.map(({ about, says }) => [about, says]).sort()], [page, page]);
  // An agent of hers that may not prepare here is told that there is something, and nothing of it.
  const other = await wire.connect(db, owner.id);
  await letHome(other);
  const closed = await look(other);
  assert.deepEqual([closed.waits, closed.prepared, closed.not_allowed], [[], [], ["Telegram"]]);
  assert.doesNotMatch(JSON.stringify(closed), /Mateo|cartel|imprenta/);
  // One that she corrects, says yes to and takes back waits as her agent wrote it, with her words over it (oiksys.unsent.v1), and they are only hers.
  const [first, second] = await list(), hers = "Esto lo he escrito yo", unsent = async () => (await owner.api("/api/bff/v1/unsent")).body.unsent.map(({ thing, words }) => [thing, words.text]);
  assert.equal((await decide(second.id, "discard")).status, 200);
  assert.deepEqual([(await approve(first, { text: hers })).status, (await decide(first.id, "undo")).status], [200, 200]);
  const back = await look(), begins = `«${first.parts[0].text.replace(/\.$/, "")}» · Telegram`;
  assert.deepEqual([back.waits.map(({ title, says }) => [title, says]), back.prepared.map(({ about, says, waiting }) => [waiting, about, says]).sort()], [[["Mensaje para Mateo Lino", begins]], [[undefined, undefined, undefined], [true, "Mensaje para Mateo Lino", begins]].sort()]);
  const [again] = await list();
  assert.deepEqual([again.parts[0].text, await unsent()], [first.parts[0].text, [["change:" + first.id, hers]]]);
  assert.equal((await approve(again)).status, 409, "the ones of the agent do not go over hers");
  phone.faults.sendMessage = "cut";
  assert.equal((await approve(again, { text: hers })).status, 200);
  const held = await look();
  assert.deepEqual(await unsent(), []);
  assert.deepEqual((await ended(again.id)).outcome, ["unknown"]);
  const gone = await look();
  assert.deepEqual([gone.waits[0].title, gone.waits[0].says], ["Mensaje para Mateo Lino", "No se sabe si salió · Telegram"]);
  assert.doesNotMatch(JSON.stringify([held, back, gone]), /escrito yo/);
  await decide(again.id, "read");
  // How each one ended. Of what nobody knows there is no reason: it would pass for one that did not arrive.
  const UNKNOWN = ["No sabemos si salió. No se volverá a enviar. Pregunta a esa persona si lo tiene.", undefined], REFUSED = ["No se ha enviado el mensaje.", "Telegram no responde. Pídelo de nuevo más tarde."];
  for (const [fault, outcome, words, begins] of [["cut", "unknown", UNKNOWN, "No se sabe si salió"], [500, "unknown", UNKNOWN, "No se sabe si salió"], [400, "none", REFUSED, "No enviado"]]) {
    const row = await one("Mateo Lino", `${WORDS}, ${fault}`);
    phone.faults.sendMessage = fault;
    assert.equal((await approve(row)).status, 200);
    assert.deepEqual((await ended(row.id)).outcome, [outcome], String(fault));
    phone.faults = {};
    const { waits: [waits, ...more], prepared: [prepared] } = await look(), says = `${begins} · «${WORDS}, ${fault}» · Telegram`;
    assert.deepEqual([[waits.title, waits.says, waits.result, waits.why], [prepared.about, prepared.says, prepared.result, prepared.why], more], [["Mensaje para Mateo Lino", says, ...words], ["Mensaje para Mateo Lino", says, ...words], []], String(fault));
    await decide(row.id, "read");
  }
});
