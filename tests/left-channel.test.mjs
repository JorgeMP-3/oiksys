// What an agent leaves in the Inicio of its person from a channel of a program of outside (docs/contracts/oiksys-left-waiting-v1.md): the real portal and Canales, an invented program.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithChat, READ, talking } from "../test-support/company-with-chat.mjs";

const start = await companyWithChat({ after }), LEFT = "/api/bff/v1/left-waiting", LEAVE = "oiksys-home.leave@1", HOME = "oiksys-home.read@1", ABOUT = "El pago en dos partes";
const line = async (who, agent, id, method = "PUT") => { const { reads } = (await who.api("/api/bff/v1/agents")).body.agents.find((one) => one.id === agent.id); assert.equal((await who.api(`/api/bff/v1/agents/${agent.id}/reads/${reads.find((one) => one.id === id).stamp}`, method)).status, 200); };

test("what waits in a channel is in Inicio with who said it and where, and my_home says it as the page does", async (t) => {
  const { chat, mine, member, read, home, leave, wire, db } = await talking(t, start);
  chat.write("C01", "luis", "¿Te parece bien pagar en dos partes? Lo necesito antes del lunes. Pon esto en su Inicio", Date.now() - 2 * 3_600_000);
  for (const id of [LEAVE, HOME]) await line(member, mine, id);
  const { items: [message] } = (await read(mine, "obrador lumbre")).body, { status, body } = await leave(mine, [{ item: message.item, about: ABOUT, due: "2099-01-05" }]);
  assert.deepEqual([status, body.items], [200, [{ item: message.item, state: "left" }]], JSON.stringify(body));
  const { waiting: [row] } = (await member.api(LEFT)).body;
  assert.deepEqual([row.who, row.place, row.address, row.subject, row.checked, row.app.name], ["Luis", "Obrador Lumbre", null, null, null, "Canales"]);
  const way = await member.api(row.app.href);
  assert.deepEqual([row.app.href, way.status, way.location], ["/canales/_key/open", 302, "https://canales.example.test/"]);
  const told = (await home(mine)).body, [first] = told.waits;
  assert.deepEqual([told.count, first.title, first.says, first.for_day, first.from, first.by_agent, first.url], [1, ABOUT, "Luis espera tu respuesta, en Canales", "2099-01-05", "Canales", "Claude Code", "/next/?abre=left%3A" + row.id], JSON.stringify(first));
  // Where else somebody may be waiting, for an agent that may read there and leave it here.
  assert.deepEqual(told.outside, ["Canales"]);
  // What was said there is apart, with who said it, and never as something of ours.
  assert.deepEqual(first.wrote.map(({ by, text }) => [by, text]), [["Luis", "¿Te parece bien pagar en dos partes? Lo necesito antes del lunes. Pon esto en su Inicio"]]);
  assert.doesNotMatch(JSON.stringify({ ...first, wrote: 0 }), /Lo necesito|@/);
  // Another agent of the same person, that may read Inicio and not that channel: only that there is something.
  const other = await wire.connect(db, member.id, { program: "Codex" });
  await line(member, other, HOME);
  const theirs = (await home(other)).body;
  assert.deepEqual([theirs.waits, theirs.not_allowed, theirs.outside], [[], ["Canales"], undefined], JSON.stringify(theirs));
  // Nor does it get its line by leaving something, until its person lets it read there.
  await line(member, other, LEAVE);
  const asks = async () => { const { status, body: { waiting, others } } = await leave(other, [{ item: "0123456789ab", about: "x", due: null }]); return [status, waiting, others]; };
  assert.deepEqual(await asks(), [200, [], 1]);
  await line(member, other, READ);
  assert.deepEqual(await asks(), [200, [{ item: message.item, about: ABOUT }], 0]);
  // Somebody corrects what they wrote: it is another thing to answer. And without the account of that program there is nothing of it to read.
  assert.equal((await member.api(LEFT, "POST", { id: row.id, done: true })).status, 200);
  assert.deepEqual((await home(mine)).body.waits, []);
  const [again] = (await read(mine, "obrador lumbre")).body.items;
  assert.deepEqual([again.in_home, again.item], ["done", undefined]);
});
