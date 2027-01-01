// «What has Luis written to me?», from the agent of a person to their mailbox (docs/contracts/oiksys-mail-v1.md): the real portal, the real
// application and the real way out of the mail, with an invented mail server.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer, get } from "node:http";
import { after, test } from "node:test";
import { mailbox } from "../deploy/mail/server/application.mjs";
import { application } from "../devkit/modules/application.mjs";
import { allowMail, companyWithMail, READ } from "../test-support/company-with-mail.mjs";
import { opened } from "../test-support/mail-agency.mjs";
import { ORDERS } from "../test-support/invented-mailbox.mjs";
import { REGISTRATIONS } from "../test-support/invented-microsoft.mjs";

const start = await companyWithMail({ after }), manifest = JSON.parse(readFileSync(new URL("../deploy/mail/oiksys-modulo.json", import.meta.url), "utf8"));

const luis = { operation: READ, who: "Luis" }, none = { status: 404, body: { error: { code: "not_found" } } };

test("Marta connects her mailbox herself, and her agent tells what Luis has written to her", async (t) => {
  const { db, owner, member, connect, agentOf, ask, mail } = await opened(t, start), before = mail.look();
  assert.equal((await member.api("/api/buzon/_key/me")).status, 403, "nobody has let them yet");
  assert.equal((await member.api("/api/buzon/v1/inicio")).status, 403);
  await allowMail(owner.api, member.id, owner.id);
  const home = await member.api("/api/buzon/v1/inicio");
  assert.deepEqual([home.status, home.body], [200, { schema_version: "oiksys-work.v1", items: [] }]);
  const page = await member.api("/buzon/");
  assert.deepEqual([page.status, page.location], [302, "/buzon/_key/"]);
  assert.match((await member.api("/buzon/_key/")).text, /data-ok-current="mail"/);
  const mine = await agentOf(member);
  // They have no client: a mailbox is of a person.
  assert.deepEqual((await ask(mine)).body.operations, [{ id: READ, purpose: manifest.agent_operations[0].purpose, inputs: ["who", "since"], help: Object.fromEntries(["who", "since"].map((name) => [name, manifest.agent_operations[0].input[name].help])) }]);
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

test("one letter with many emoji, or too long, does not keep the others from being read", async (t) => {
  const { owner, member, connect, agentOf, ask, mail } = await opened(t, start), word = (text) => `=?utf-8?B?${Buffer.from(text).toString("base64")}?=`;
  await allowMail(owner.api, member.id, owner.id);
  await connect(member, mail.mail.marta);
  const mine = await agentOf(member), first = (await ask(mine, luis)).body, files = Array.from({ length: 20 }, (_, n) => `${n}${"📎".repeat(100)}.pdf`);
  const put = (n, from, subject, text, more = "") => mail.box(mail.mail.marta).addMessage("INBOX", { internaldate: new Date(Date.now() - n * 1000), raw: `From: ${from}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\n${more ? 'Content-Type: multipart/mixed; boundary="x"\r\n\r\n--x\r\n' : ""}Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(text).toString("base64")}\r\n${more}` });
  put(1, word("Luis " + "👍".repeat(190)) + " <uno@b.example>", "Hola", "Hola.");
  put(2, "Luis <dos@b.example>", "Rebajas", ("👍" + "x".repeat(38)).repeat(200));
  put(3, "Luis <tres@b.example>", word("a" + "👍".repeat(290)), "👍".repeat(7900));
  put(4, "Luis <cuatro@b.example>", "Fotos", "Van.", files.map((name) => `--x\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename="${word(name)}"\r\n\r\nx\r\n`).join("") + "--x--\r\n");
  const { status, body } = await ask(mine, luis), { fields } = manifest.agent_operations[0].output;
  assert.deepEqual([status, body.status, body.items.length], [200, "complete", 7], JSON.stringify(body).slice(0, 300));
  assert.deepEqual(body.items.slice(4).map(({ id, ...one }) => one), first.items.map(({ id, ...one }) => one), "the three of Luis, as they were");
  for (const { written_outside: one } of body.items) for (const [name, value] of Object.entries(one)) if (value) assert.ok(value.isWellFormed() && value.length <= fields[name].maxLength, name);
  assert.deepEqual(body.items.slice(0, 4).map(({ note, written_outside: one }) => [note !== null, one.name.length, one.subject.length, one.text.length]), [[false, 200, 4, 5], [true, 4, 7, 4000], [true, 4, 300, 4000], [false, 4, 5, 4]]);
});

test("the agent of nobody else reaches it, and taking anything away ends it at once", async (t) => {
  const { db, owner, member, connect, agentOf, ask, mail, wire, keys } = await opened(t, start);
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
  assert.deepEqual((await ask(mine)).body, { operations: [], changes: [], disabled: ["Correo"],
    not_allowed: [{ app: "Inicio", purpose: "Leer lo que me espera en Inicio y qué ha pasado con lo que me preparó" }, { app: "Inicio", purpose: "Dejar en mi Inicio, solo para mí, lo que lee y espera mi respuesta" }, { app: "Búsqueda", purpose: "Buscar en OikSys lo mismo que encuentro yo" }] });
  const { reads } = (await member.api("/api/bff/v1/agents")).body.agents.find(one => one.id === mine.id);
  assert.deepEqual(reads.filter(one => one.disabled).map(one => [one.allowed, one.disabled]), [[true, "Correo"]]);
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

test("the installer can try a new Buzón with its gateway away, and through the gateway its health says when the portal is out of reach", async (t) => {
  const jwk = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ format: "jwk" }), app = createServer(mailbox({ app: "mail", issuer: "https://portal.example.test", jwk, authorization: "Bearer x", base: "http://127.0.0.1:1/internal/" }));
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  t.after(() => app.close());
  // As deploy/server/probe.mjs asks for it, and as whoever comes from outside does: the gateway passes the name of the portal.
  const health = (host) => new Promise((resolve, reject) => get({ port: app.address().port, path: manifest.servidor.salud, headers: { host } }, (response) => { response.resume(); resolve(response.statusCode); }).on("error", reject));
  assert.deepEqual([await health("app-mail:8080"), await health("portal.example.test"), await health("app-other:8080")], [200, 503, 503]);
});

test("Inicio says something of Buzón only to whoever administers and while there is something, and nobody's agent says that it cannot read it", async (t) => {
  const { owner, member, agentOf, home } = await opened(t, options => start({ ...options, microsoft: true })), said = async (agent) => {
    const { status, body } = await home(agent);
    assert.equal(status, 200, JSON.stringify(body));
    return [body.waits.filter(({ from }) => from === "Buzón").map(({ title, for_day }) => [title, for_day]), ...["failed", "partial", "disabled", "not_allowed", "not_offered"].map(key => body[key].filter(name => ["Buzón", "Correo"].includes(name)))];
  }, nothing = [[], [], [], [], [], []];
  await allowMail(owner.api, member.id, owner.id);
  const line = async (who, agent, id) => { const { reads } = (await who.api("/api/bff/v1/agents")).body.agents.find(one => one.id === agent.id); return `/api/bff/v1/agents/${agent.id}/reads/${reads.find(one => one.id === id).stamp}`; };
  const [hers, his] = [await agentOf(owner), await agentOf(member)];
  for (const [who, agent] of [[owner, hers], [member, his]]) assert.equal((await who.api(await line(who, agent, "oiksys-home.read@1"), "PUT")).status, 200);
  assert.deepEqual([await said(hers), await said(his)], [nothing, nothing], "both read their mailbox, and nothing waits there");
  const until = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  for (const [path, body] of [[""], ["/registration", { ...REGISTRATIONS.read, what: "read", until }]]) assert.equal((await owner.api("/api/buzon/_key/providers/microsoft" + path, "PUT", body)).status, 200, path);
  const ends = ["Cambiar el secreto con el que se lee el correo de Microsoft 365", until];
  assert.deepEqual([await said(hers), await said(his)], [[[ends], [], [], [], [], []], nothing]);
  // It is of the company and not of the mailbox: without the line that reads the mail, Inicio is the same.
  for (const [who, agent] of [[owner, hers], [member, his]]) assert.equal((await who.api(agent.consent, "DELETE")).status, 200);
  assert.deepEqual([await said(hers), await said(his)], [[[ends], [], [], [], [], []], nothing]);
  // Turned off for the agents, it is said to whoever could have something there, and to nobody else.
  const { version } = (await owner.api("/api/admin/config")).body;
  assert.equal((await owner.api("/api/admin/config", "PUT", { version, values: { "agent_program.mail": false } })).status, 200);
  assert.deepEqual([await said(hers), await said(his)], [[[], [], [], ["Correo"], [], []], nothing]);
});

test("only an application of the mail reads for a person without a client", () => {
  application(manifest);
  for (const change of [(m) => m.agent_operations[0].por_cliente = true, (m) => m.acceso.por_cliente = true, (m) => m.agent_operations[0].input = { client: { type: "string", maxLength: 200 } }, (m) => m.agent_operations[0].input.who.maxLength = 201,
    (m) => delete m.servidor.correo, (m) => m.servidor.correo.servidor = "mail.example.test", (m) => m.servidor.correo.pasos = [], (m) => m.servidor.correo.programa = "OikSys", (m) => m.servidor.salida = {}, (m) => m.interfaz.menu = false, (m) => m.titulo = "Correo",
    (m) => m.agent_operations[0].output.fields.text.outside = "yes", (m) => m.agent_operations[0].output.fields.date.outside = true, (m) => m.agent_operations[0].output.fields.text.maxLength = 4097, (m) => m.agent_operations[0].output.fields.written_outside = { type: "date" },
    (m) => m.agent_operations[1].smtp = 587, (m) => m.agent_operations[1].input.to = { type: "string", maxLength: 200 }, (m) => m.agent_operations[1].maxItems = 2,
    // A new letter: no address comes from the agent, and it has a permission of its own.
    (m) => delete m.agent_operations[2].smtp, (m) => m.agent_operations[2].input.address = { type: "string", maxLength: 254 }, (m) => delete m.agent_operations[2].input.to.optional, (m) => m.agent_operations[2].input.text.optional = true,
    (m) => m.agent_operations[2].permisos = ["mail:responder"], (m) => m.agent_operations[2].maxItems = 2, (m) => delete m.acceso.acciones.escribir,
    // What it puts in Inicio is of the company, so nothing in it is personal.
    (m) => m.agent_operations[3].datos_personales = true, (m) => m.agent_operations[3].path = "/api/buzon/v1/cartas", (m) => m.agent_operations[3].id = "mail.start",
    (m) => m.agent_operations[1].id = "mail.send", (m) => m.agent_operations[1].leaves = false, (m) => m.agent_operations.shift(),
    (m) => m.agent_operations[0].output.fields.id = { type: "project-item" }, (m) => m.agent_operations[0].output.statuses.push("other"), (m) => m.agent_operations[0].tipo = "accion"]) {
    const m = structuredClone(manifest);
    change(m);
    assert.throws(() => application(m), undefined, String(change));
  }
});
