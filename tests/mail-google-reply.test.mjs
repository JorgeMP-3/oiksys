// The whole path with the mail of Google, in the real portal: an agent reads what Luis wrote, its person allows the sending apart, and the answer that they approve in Inicio goes out once
// (docs/contracts/oiksys-mail-v1.md, «Google»). Somebody else of the same company goes on with their password.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { companyWithMail, registerGoogle } from "../test-support/company-with-mail.mjs";
import { ANSWER, mailAgency, PHOTOS, writingAgency } from "../test-support/mail-agency.mjs";

const start = await companyWithMail({ after }), KEY = "/api/buzon/_key/";

const withGoogle = async (t, agencyOf = mailAgency) => {
  let there;
  const agency = await agencyOf(t, async (options) => { const company = await start({ ...options, google: true }); there = company.google; return company; }), { owner, member, mail } = agency;
  await registerGoogle(owner.api);
  // This company told Google not to ask when an agent sends.
  there.policy.send = "allow";
  const sign = async (use, who = member) => {
    const { stamp } = (await who.api(KEY + "me")).body.providers.find(({ id }) => id === "google");
    const secret = randomBytes(32).toString("base64url"), { body } = await who.api(KEY + "sign-in", "POST", { use, provider: "google", stamp, address: mail.mail.marta, mark: createHash("sha256").update(secret).digest("base64url") });
    const back = new URL(there.agree(body.go)).searchParams, said = await who.api(KEY + "sign-in", "PUT", { code: back.get("code"), state: back.get("state"), secret });
    assert.equal(said.status, 200, said.text);
    return said.body;
  };
  await sign("me");
  const poster = async () => (await agency.read()).find((one) => one.written_outside.subject === "El cartel de Reyes");
  /** Prepares an answer to Luis and gives how it waits in Inicio. */
  const waiting = async (text = ANSWER) => { const { status, body } = await agency.prepare({ ref: (await poster()).id, text }); assert.equal(status, 200, JSON.stringify(body)); return (await agency.list()).find((one) => one.state === "prepared"); };
  return { ...agency, there, sign, poster, waiting };
};

test("Marta reads by Google, allows the sending apart, and one yes sends one answer, while somebody else goes on with a password", async (t) => {
  const { there, owner, member, mail, smtp, connect, agentOf, read, approve, result, list, sign, poster, waiting, keep } = await withGoogle(t);
  assert.equal((await connect(owner, mail.mail.luis)).status, 200);
  const letter = await poster();
  assert.match(letter.written_outside.text, /Solo cambiaría la hora/);
  assert.deepEqual(there.calls.filter(({ name }) => name === "send_message"), []);
  let one = await waiting();
  assert.deepEqual([one.subject, one.parts[0].reply.to, one.parts[0].reply.from, one.parts[0].reply.check, one.parts[0].reply.ready], ["Re: El cartel de Reyes", "luis@panaderia-sol.example", mail.mail.marta, "unknown", false], "she sees it, and it cannot leave yet");
  assert.deepEqual([one.parts[0].reply.name, "own_name" in one.parts[0].reply], [null, false], "no name is promised: Google writes its own");
  assert.equal((await approve(one)).status, 409);
  assert.equal((await member.api(KEY + "send", "PUT")).status, 409);
  assert.equal((await sign("send")).send, "connected");
  assert.equal((await member.api("/api/bff/v1/proposals", "POST", { id: one.id, decision: "discard" })).status, 200);
  one = await waiting();
  assert.equal(one.parts[0].reply.ready, true);
  const text = "Hola, Luis:\n\nEl viernes lo tienes, con las 8.";
  assert.deepEqual((await Promise.all([approve(one, text), approve(one, text)])).map(({ status }) => status).sort(), [200, 404]);
  assert.deepEqual((await result(one.id)).outcome, ["done"]);
  assert.deepEqual(there.sent, [{ account: mail.mail.marta, to: ["luis@panaderia-sol.example"], subject: "Re: El cartel de Reyes", body: text, replyThreadId: "t-poster" }], "once, with what she corrected");
  assert.deepEqual(smtp.received, [], "and nothing by the server of the passwords");
  assert.match((await poster()).note, /Ya se respondió desde OikSys/);
  assert.equal(there.saved.size, 0);
  const other = await agentOf(owner);
  assert.equal((await read("Luis", other)).every(({ written_outside: { text: words } }) => !/cartel/i.test(words)), true);
  assert.deepEqual([keep.own(owner.id).provider, keep.own(member.id).provider], ["own", "google"]);
  assert.equal(there.wrong, undefined);
});

test("a new letter goes by Google too, with what its person read", async (t) => {
  const { there, sign, write, list, yes, result, db, smtp } = await withGoogle(t, writingAgency), last = async () => (await list()).filter(({ state }) => state === "prepared").at(-1);
  await sign("send");
  assert.equal((await write()).status, 200);
  const one = await last(), { letter } = one.parts[0];
  assert.deepEqual([letter.to, letter.name, letter.ready], ["ines@obrador-lumbre.example", null, true]);
  // A yes to a screen that promised another name of who sends is not for this letter.
  const [{ id, seals }] = await db.query("SELECT id, seals FROM oiksys_proposal_parts WHERE proposal_id=$1", [one.id]), [{ own_name, ...before }] = JSON.parse(seals);
  assert.equal(own_name, true);
  await db.run("UPDATE oiksys_proposal_parts SET seals=$2 WHERE id=$1", [id, JSON.stringify([before])]);
  assert.equal((await yes(one)).status, 200);
  assert.deepEqual([(await result(one.id)).outcome, there.calls.filter(({ name }) => name === "send_message").length], [["none"], 0]);
  assert.equal((await write({ subject: "Las fotos" })).status, 200);
  const again = await last();
  assert.equal((await yes(again)).status, 200);
  assert.deepEqual((await result(again.id)).outcome, ["done"]);
  assert.deepEqual(there.sent.map(({ to, subject, body }) => [to, subject, body]), [[["ines@obrador-lumbre.example"], "Las fotos", PHOTOS.text]]);
  assert.deepEqual([smtp.received, there.wrong], [[], undefined]);
});

test("what Google did not do ends as not sent, and what nobody knows is never sent again", async (t) => {
  const { there, db, result, approve, sign, waiting, keep, member } = await withGoogle(t), partOf = async ({ id }) => (await db.query("SELECT id FROM oiksys_proposal_parts WHERE proposal_id=$1", [id]))[0].id;
  await sign("send");
  there.policy.send = "block";
  let one = await waiting("First");
  assert.equal((await approve(one, "First")).status, 200);
  assert.deepEqual([(await result(one.id)).outcome, there.sent.length, keep.outcome(await partOf(one), member.id)], [["none"], 0, null], "its administrator does not let agents: the receipt is taken back");
  there.policy.send = "ask";
  one = await waiting("Asked");
  assert.equal((await approve(one, "Asked")).status, 200);
  assert.deepEqual([(await result(one.id)).outcome, there.sent.length, there.calls.at(-1).choice, keep.outcome(await partOf(one), member.id)], [["none"], 0, null, null], "nobody answers Google in her place");
  there.policy.send = "allow";
  there.faults.send_message = "cut";
  one = await waiting("Second");
  assert.equal((await approve(one, "Second")).status, 200);
  assert.deepEqual([(await result(one.id)).outcome, there.sent.length, keep.outcome(await partOf(one), member.id)], [["unknown"], 1, "unknown"]);
  const calls = there.calls.filter(({ name }) => name === "send_message").length;
  assert.equal((await approve(one, "Second")).status, 404);
  assert.equal(there.calls.filter(({ name }) => name === "send_message").length, calls);
  // It says that it got tired of waiting for a letter that it may have taken.
  there.faults.send_message = 408;
  one = await waiting("Third");
  assert.equal((await approve(one, "Third")).status, 200);
  assert.deepEqual([(await result(one.id)).outcome, keep.outcome(await partOf(one), member.id)], [["unknown"], "unknown"]);
});
