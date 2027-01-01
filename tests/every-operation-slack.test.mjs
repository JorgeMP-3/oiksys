import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { companyWithChat, SLACK, talking } from "../test-support/company-with-chat.mjs";
import { BAKERY, HIDDEN } from "../test-support/mail-agency.mjs";
import { allow, ok, refused, walk } from "../test-support/walk-operations.mjs";

const start = await companyWithChat({ after }, {}, SLACK), recent = "slack.recent@1";
test("Every operation · invented Slack", async t => {
  const { db, chat, wire, mine, member, owner, permit, connect, agentOf, read, prepare, list } = await talking(t, start);
  ok(await connect(owner, "nora"));
  for (const [id, label] of [[BAKERY, "Obrador Lumbre"], [HIDDEN, "Dirección"]])
    await db.run("INSERT INTO oiksys_clients VALUES ($1,$2,'active',1,0,0)", [id, label]);
  await permit([member.id, "clientes", "leer", [BAKERY]], [owner.id, "clientes", "leer"], [owner.id, "context", "leer"], [owner.id, "context", "editar"]);
  ok(await owner.api(`/api/bff/v1/clients/${BAKERY}/contacts/${randomUUID()}`, "PUT",
    { version: 0, name: "Luis Lumbre", role: null, phone: null, email: chat.people.luis.mail }));
  for (const [who, account] of [[owner, "nora"], [member, "marta"]]) ok(await connect(who, account, true));
  const other = await agentOf(owner);
  await allow(member.api, mine, recent);
  await allow(owner.api, other, recent);
  chat.write("C01OBRADOR", "luis", "El viernes", Date.now() - 60000);
  chat.write("C01OBRADOR", "marta", "A las diez", Date.now() - 4000);
  chat.write("C01OBRADOR", "nora", "A las once", Date.now() - 2000);
  chat.write("C02DIRECCION", "marta", "Presupuesto privado", Date.now() - 1000);
  const messages = (agent, client = BAKERY) => read(agent, undefined, { operation: recent, client });
  const texts = body => body.items.map(row => row.written_outside.text);
  const outside = () => chat.messages.length, before = outside();
  await walk(t, "slack", { db, wire, agent: mine, api: member.api, owner: owner.api, outside }, {
    [recent]: { ask: messages, hidden: async () => refused(await messages(mine, HIDDEN)),
      colleague: async () => assert.deepEqual(texts(ok(await messages(other))), ["A las once", "El viernes"]),
      allowed: body => assert.deepEqual(texts(body), ["A las diez", "El viernes"]) },
    [SLACK.READ]: { ask: agent => read(agent, "Dirección"),
      colleague: async () => assert.deepEqual(texts(ok(await read(other, "Dirección"))), []),
      allowed: body => assert.deepEqual(texts(body), ["Presupuesto privado"]) },
    [SLACK.SAY]: { ask: agent => prepare(agent, "Dirección", "Reunión el lunes"),
      colleague: async () => refused(await prepare(other, "Dirección", "Reunión el lunes")),
      allowed: async () => assert.deepEqual(await list(owner), []) },
  });
  assert.equal(outside(), before);
});
