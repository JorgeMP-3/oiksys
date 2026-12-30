// «What has Luis written to me?», from the agent of a person to their mailbox (docs/contracts/oiksys-mail-v1.md): the real portal, the real
// application and the real way out of the mail, with an invented mail server.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { application } from "../devkit/modules/application.mjs";
import { allowMail, companyWithMail, READ } from "../test-support/company-with-mail.mjs";
import { connector } from "../test-support/connected-agents.mjs";
import { ORDERS } from "../test-support/invented-mailbox.mjs";

const start = await companyWithMail({ after }), manifest = JSON.parse(readFileSync(new URL("../deploy/mail/oiksys-modulo.json", import.meta.url), "utf8"));

async function opened(t) {
  const wire = connector(), company = await start({ wire });
  t.after(company.close);
  const as = async (who) => {
    const enter = await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = enter.headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
    const session = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
    return { api: async (url, method = "GET", body) => {
      const answer = await fetch(company.address + url, { method, redirect: "manual", headers: { cookie, "content-type": "application/json", "x-csrf-token": session.csrf_token }, ...(body ? { body: JSON.stringify(body) } : {}) }), text = await answer.text();
      return { status: answer.status, location: answer.headers.get("location"), text, body: answer.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
    } };
  };
  const [owner, member] = [await as("dueno"), await as("empleado")], users = (await owner.api("/api/admin/people")).body.users;
  [owner.id, member.id] = ["Lucía Roble", "Mateo Lino"].map((name) => users.find((one) => one.display_name === name).id);
  const connect = (who, address) => who.api("/api/buzon/_key/me", "PUT", { address, key: company.mail.keys[address] });
  /** An agent of this person that they let read their mail, on the page of their profile. */
  const agentOf = async (who) => {
    const one = await wire.connect(company.db, who.id), { reads } = (await who.api("/api/bff/v1/agents")).body.agents.find(({ id }) => id === one.id), read = reads.find(({ id }) => id === READ);
    one.consent = `/api/bff/v1/agents/${one.id}/reads/${read.stamp}`;
    assert.equal((await who.api(one.consent, "PUT")).status, 200);
    return one;
  };
  return { ...company, wire, owner, member, connect, agentOf };
}
const luis = { operation: READ, who: "Luis" }, none = { status: 404, body: { error: { code: "not_found" } } };

test("Marta connects her mailbox herself, and her agent tells what Luis has written to her", async (t) => {
  const { db, owner, member, connect, agentOf, ask, mail } = await opened(t), before = mail.look();
  assert.equal((await member.api("/api/buzon/_key/me")).status, 403, "nobody has let them yet");
  await allowMail(owner.api, member.id, owner.id);
  const page = await member.api("/buzon/");
  assert.deepEqual([page.status, page.location], [302, "/buzon/_key/"]);
  assert.match((await member.api("/buzon/_key/")).text, /data-ok-current="mail"/);
  const mine = await agentOf(member);
  // They have no client: a mailbox is of a person.
  assert.deepEqual((await ask(mine)).body.operations, [{ id: READ, purpose: manifest.agent_operations[0].purpose, inputs: ["who"] }]);
  assert.deepEqual((await ask(mine, luis)).body, { operation: READ, status: "not_connected", items: [] });
  const done = await connect(member, mail.mail.marta);
  assert.deepEqual([done.status, done.body.state], [200, "connected"], done.text);
  const { status, body } = await ask(mine, luis);
  assert.deepEqual([status, body.status, body.items.length], [200, "complete", 3]);
  const [orders, poster, forged] = body.items;
  assert.deepEqual(Object.keys(poster), ["id", "mailbox", "date", "time", "sender_check", "note", "written_outside"], "what somebody from outside wrote goes apart");
  assert.deepEqual([poster.mailbox, poster.sender_check, poster.note], ["marta@tejado.test", "firma válida de panaderia-sol.example", null]);
  assert.deepEqual({ ...poster.written_outside, text: undefined }, { name: "Luis Ferrer", address: "luis@panaderia-sol.example", subject: "El cartel de Reyes", text: undefined, attachments: "cartel-reyes-notas.pdf" });
  assert.match(poster.written_outside.text, /abrimos a las 8/);
  assert.deepEqual([orders.sender_check, forged.sender_check], ["sin comprobar", "sin comprobar"]);
  assert.ok(orders.written_outside.text.includes(ORDERS));
  assert.deepEqual(mail.look(), before, "the mailbox is as it was, and what was not read is still not read");
  const rows = await db.query("SELECT person_id, connection_id, operation, clients FROM oiksys_app_reads");
  assert.deepEqual(rows.map((row) => ({ ...row, clients: JSON.parse(row.clients) })), [1, 2].map(() => ({ person_id: member.id, connection_id: mine.id, operation: READ, clients: [] })));
  assert.doesNotMatch(JSON.stringify([rows, body]), new RegExp(mail.keys[mail.mail.marta]));
  // What the agent says has to be what the operation takes.
  for (const input of [{ operation: READ }, { operation: READ, client: "Luis" }, { ...luis, client: "x" }, { ...luis, who: "" }, { ...luis, who: "x".repeat(201) }, { ...luis, who: "Lu\u200bis" }, { ...luis, who: ["Luis"] }, { ...luis, person: owner.id }]) assert.equal((await ask(mine, input)).status, 400, JSON.stringify(input));
});

test("the agent of nobody else reaches it, and taking anything away ends it at once", async (t) => {
  const { db, owner, member, connect, agentOf, ask, mail, wire, keys } = await opened(t);
  await allowMail(owner.api, member.id, owner.id);
  await connect(member, mail.mail.marta);
  const mine = await agentOf(member), theirs = await agentOf(owner);
  assert.deepEqual((await ask(theirs, luis)).body.status, "not_connected", "whoever administers neither");
  assert.deepEqual(await ask({ ...theirs, person_id: member.id }, luis), none, "an agent that says to be of another person");
  assert.equal((await connect(owner, mail.mail.marta)).body.error.code, "account_taken");
  assert.deepEqual(await ask(await wire.connect(db, member.id), luis), none, "another agent of the same person, without their yes");
  assert.equal((await ask(mine, luis)).body.items.length, 3);
  // The yes is taken back, and given again.
  await member.api(mine.consent, "DELETE");
  assert.deepEqual(await ask(mine, luis), none);
  await member.api(mine.consent, "PUT");
  assert.equal((await ask(mine, luis)).body.items.length, 3);
  // The company stops this program for the agents, and lets it go on.
  await db.query("UPDATE settings SET value='false' WHERE key='agent_program.mail'");
  assert.deepEqual((await ask(mine)).body, { operations: [], changes: [], disabled: ["Correo"] });
  const { reads } = (await member.api("/api/bff/v1/agents")).body.agents.find(one => one.id === mine.id);
  assert.deepEqual([reads[0].allowed, reads[0].disabled], [true, "Correo"]);
  assert.equal((await ask(mine, luis)).body.error.code, "program_off");
  await db.query("UPDATE settings SET value='true' WHERE key='agent_program.mail'");
  // The key is taken out.
  const cut = await member.api("/api/buzon/_key/me", "DELETE");
  assert.deepEqual([cut.body.state, cut.body.still_works, keys()], ["not_connected", true, []]);
  assert.deepEqual((await ask(mine, luis)).body, { operation: READ, status: "not_connected", items: [] });
  await connect(member, mail.mail.marta);
  // The agent is cut.
  assert.equal((await member.api("/api/bff/v1/agents/" + mine.id, "DELETE")).status, 200);
  assert.deepEqual(await ask(mine, luis), none);
  const again = await agentOf(member);
  assert.equal((await ask(again, luis)).body.items.length, 3);
  // The permission is taken away: neither the page nor the agent.
  const { version } = (await owner.api("/api/admin/permisos")).body;
  assert.equal((await owner.api("/api/admin/permisos", "PUT", { version, changes: [{ kind: "persona", user_id: member.id, app: "mail", action: "leer", clients: [] }] })).status, 200);
  assert.deepEqual(await ask(again, luis), none);
  assert.equal((await member.api("/api/buzon/_key/me")).status, 403);
});

test("only an application of the mail reads for a person without a client", () => {
  application(manifest);
  for (const change of [(m) => m.agent_operations[0].por_cliente = true, (m) => m.acceso.por_cliente = true, (m) => m.agent_operations[0].input = { client: { type: "string", maxLength: 200 } }, (m) => m.agent_operations[0].input.who.maxLength = 201,
    (m) => delete m.servidor.correo, (m) => m.servidor.correo.servidor = "mail.example.test", (m) => m.servidor.correo.pasos = [], (m) => m.servidor.correo.programa = "OikSys", (m) => m.servidor.salida = {}, (m) => m.interfaz.menu = false, (m) => m.titulo = "Correo",
    (m) => m.agent_operations[0].output.fields.text.outside = "yes", (m) => m.agent_operations[0].output.fields.date.outside = true, (m) => m.agent_operations[0].output.fields.text.maxLength = 4097, (m) => m.agent_operations[0].output.fields.written_outside = { type: "date" },
    (m) => m.agent_operations[0].output.fields.id = { type: "project-item" }, (m) => m.agent_operations[0].output.statuses.push("other"), (m) => m.agent_operations[0].tipo = "accion"]) {
    const m = structuredClone(manifest);
    change(m);
    assert.throws(() => application(m), undefined, String(change));
  }
});
