import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithTelegram, linked } from "../test-support/company-with-telegram.mjs";
import { walk } from "../test-support/walk-operations.mjs";

const start = await companyWithTelegram({ after });
test("Every operation · invented Telegram", async t => {
  const { db, wire, phone, owner, member, prepare, agentOf, list } = await linked(t, start);
  const agent = await agentOf(owner), outside = () => phone.sent.length, before = outside();
  const privateDraft = async () => assert.deepEqual(await list(member), []);
  await walk(t, "telegram", { db, wire, agent, api: owner.api, owner: owner.api, outside }, {
    "telegram.say@1": { ask: who => prepare(who, "Mateo", "El cartel está listo"), colleague: privateDraft, allowed: privateDraft },
  });
  assert.equal(outside(), before);
});
