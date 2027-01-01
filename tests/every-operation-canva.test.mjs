import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithChat, talking } from "../test-support/company-with-chat.mjs";
import { inventedCanva } from "../test-support/invented-canva.mjs";
import { ok, refused, walk } from "../test-support/walk-operations.mjs";

const canva = {
  APP: "canva", PACKAGE: "deploy/canva", READ: "canva.comments@1", SAY: "canva.comment@1",
  MCP: "https://api.canva.com/connect/v1/mcp", SIGN_IN: ["https://www.canva.com", "https://api.canva.com"],
  invented: inventedCanva, registered: (chat, back) => chat.create(back),
};
const start = await companyWithChat({ after }, {}, canva);
test("Every operation · invented Canva", async t => {
  const { db, chat, wire, mine, member, owner, connect, agentOf, read, prepare, list } = await talking(t, start);
  ok(await connect(owner, "nora"));
  const other = await agentOf(owner), shared = "Cartel de Brizal", personal = "Boceto privado";
  chat.write("DA_SHARED", "nora", "Quitar el fondo");
  chat.write("DA_PRIVATE", "marta", "Usar el boceto");
  const outside = () => chat.threads.length, before = outside();
  await walk(t, "canva", { db, wire, agent: mine, api: member.api, owner: owner.api, outside }, {
    [canva.READ]: { ask: agent => read(agent, personal),
      colleague: async () => assert.deepEqual(ok(await read(other, personal)).items, []),
      allowed: body => assert.deepEqual(body.items.map(row => row.written_outside.text), ["Usar el boceto"]) },
    [canva.SAY]: { ask: agent => prepare(agent, shared, "El viernes"),
      colleague: async () => refused(await prepare(other, personal, "El viernes")),
      allowed: async () => assert.deepEqual(await list(owner), []) },
  });
  assert.equal(outside(), before);
});
