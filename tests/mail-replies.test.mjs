// One letter chosen by the person. A stranger never supplies the recipient or the text to the proposal.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { ANSWER, LIST, mailAgency, REPLY } from "../test-support/mail-agency.mjs";

const start = await companyWithMail({ after });

test("only the holder of both consents prepares one personal reply, and only its person sees it", async t => {
  const { ask, mine, agentOf, member, owner, read, prepare, list, connect, mail } = await mailAgency(t, start);
  assert.deepEqual((await ask(mine)).body.changes.map(one => one.id), [REPLY]);
  const before = mail.look();
  for (const extra of [{ to: "other@example.test" }, { cc: [] }, { files: [] }, { text: "OK\u202e" }, { text: "\u2067" }, { text: " " }, { text: "a".repeat(2049) }])
    assert.equal((await prepare(extra)).status, 400);
  assert.deepEqual(await list(), []);
  const answer = await prepare();
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  assert.deepEqual(answer.body.clients, []);
  assert.doesNotMatch(JSON.stringify(answer.body), /martes|@panaderia|contactos/);
  const [one] = await list(), [part] = one.parts;
  assert.equal(one.subject, "Re: Reunión del martes");
  assert.deepEqual(part.reply, { from: mail.mail.marta, to: "luis@panaderia-sol.example", check: "unknown", ready: false });
  assert.equal(part.text, ANSWER);
  assert.equal(part.client, null);
  assert.deepEqual(mail.look(), before);
  const approval = { id: one.id, decision: "approve", seen: one.seen };
  assert.equal((await member.api(LIST, "POST", approval)).status, 409);
  assert.equal((await prepare({ ref: (await read())[0].id })).body.error.code, "already_proposed");
  assert.equal((await prepare({ ref: (await read("Iñigo"))[0].id })).body.reason, "cannot_reply");
  assert.deepEqual(await list(owner), []);
  assert.equal((await owner.api(LIST, "POST", approval)).status, 404);
  await connect(owner, mail.mail.luis);
  assert.equal((await prepare({}, await agentOf(owner, true))).status, 404);
  assert.equal((await member.api(mine.consent, "DELETE")).status, 200);
  assert.deepEqual((await ask(mine)).body.changes, []);
  assert.deepEqual(await list(), []);
  assert.equal((await member.api(mine.consent, "PUT")).status, 200);
  assert.deepEqual(await list(), [], "a new consent cannot restore a reply");
});
