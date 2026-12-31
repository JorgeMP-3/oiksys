// The whole path with the mail of Google, in the real portal: an agent reads what Luis wrote, its person allows the sending apart, and the answer that they approve in Inicio goes out once
// (docs/contracts/oiksys-mail-v1.md, «Google»). Somebody else of the same company goes on with their password.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { companyWithMail, registerGoogle } from "../test-support/company-with-mail.mjs";
import { ANSWER, LIST, mailAgency, PHOTOS, writingAgency } from "../test-support/mail-agency.mjs";

const start = await companyWithMail({ after }), KEY = "/api/buzon/_key/";

const withGoogle = async (t, agencyOf = mailAgency) => {
  let there;
  const agency = await agencyOf(t, async (options) => { const company = await start({ ...options, google: true }); there = company.google; return company; }), { owner, member, mail } = agency;
  await registerGoogle(owner.api);
  // This company told Google not to ask when an agent sends, until a test says otherwise.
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
  /** The yes to the letter, and how it comes back with what Google asks before it leaves. */
  const asked = async (one, text) => {
    assert.equal((await agency.approve(one, text)).status, 200);
    for (let n = 0; n < 120; n++) {
      const row = (await agency.list()).find(({ id }) => id === one.id);
      if (row?.parts[0].question) return row;
      assert.notEqual(row?.state, "ended", JSON.stringify(row));
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    throw Error("Google did not ask");
  };
  const answer = (row, label, who = member) => who.api(LIST, "POST", { id: row.id, decision: "answer", seen: row.seen, choice: row.parts[0].question.choices.find((one) => one.label === label)?.id ?? label });
  const sends = () => there.calls.filter(({ name }) => name === "send_message").map(({ choice }) => choice);
  return { ...agency, there, sign, poster, waiting, asked, answer, sends };
};

test("Marta reads by Google, allows the sending apart, and one yes sends one answer, while somebody else goes on with a password", async (t) => {
  const { there, owner, member, mail, smtp, connect, agentOf, read, prepare, approve, result, list, sign, poster, waiting, keep } = await withGoogle(t);
  assert.equal((await connect(owner, mail.mail.luis)).status, 200);
  const letter = await poster();
  assert.match(letter.written_outside.text, /Solo cambiaría la hora/);
  assert.deepEqual(there.calls.filter(({ name }) => name === "send_message"), []);
  // What could not leave is not prepared: her agent hears it before she reads anything.
  const refused = await prepare({ ref: letter.id });
  assert.deepEqual([refused.status, refused.body.reason, await list()], [409, "sending_off", []]);
  assert.equal((await member.api(KEY + "send", "PUT")).status, 409);
  assert.equal((await sign("send")).send, "connected");
  const one = await waiting();
  assert.deepEqual([one.subject, one.parts[0].reply.to, one.parts[0].reply.from, one.parts[0].reply.check, one.parts[0].reply.ready], ["Re: El cartel de Reyes", "luis@panaderia-sol.example", mail.mail.marta, "unknown", true]);
  assert.deepEqual([one.parts[0].reply.name, "own_name" in one.parts[0].reply], [null, false], "no name is promised: Google writes its own");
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

test("Google asks before it leaves and she says yes in its words: it goes out once, and with an answer that lasts the next ones need only the yes in Inicio", async (t) => {
  const { there, owner, db, sign, waiting, asked, answer, sends, approve, result, list, member, keep } = await withGoogle(t), TEXT = "El viernes lo tienes.";
  await sign("send");
  there.policy.send = "ask";
  const one = await waiting(), row = await asked(one, TEXT), [{ question, text, reply }] = row.parts;
  assert.deepEqual([row.state, text, reply.to, question.from, question.title, question.choices.map(({ label, denies, lasts = false }) => [label, denies, lasts])],
    ["prepared", TEXT, "luis@panaderia-sol.example", "Google", "¿Permitir que OikSys use send_message?", [["Permitir una vez", false, false], ["Permitir siempre esta herramienta", false, true], ["No permitir", true, false]]], "with every choice that Google gives");
  assert.match(question.text, /El cartel de Reyes.*\n?.*luis@panaderia-sol\.example/s);
  const [{ id: part }] = await db.query("SELECT id FROM oiksys_proposal_parts WHERE proposal_id=$1", [one.id]);
  assert.deepEqual([there.sent, sends(), keep.outcome(part, member.id)], [[], [null], null], "nothing has left, and nobody answered in her place");
  // Between the question and the answer nothing changes: not another text, nor the yes of before, nor another person, nor a choice that Google does not give.
  assert.deepEqual([(await approve(row, "Otra cosa")).status, (await approve(one, TEXT)).status, (await answer(row, "Permitir una vez", owner)).status, (await answer(row, "ALLOW_OWNER_ALWAYS")).status], [409, 409, 404, 400]);
  assert.deepEqual((await Promise.all([answer(row, "Permitir siempre esta herramienta"), answer(row, "Permitir siempre esta herramienta")])).map(({ status }) => status).sort(), [200, 404]);
  assert.deepEqual((await list()).find(({ id }) => id === one.id).parts[0].answer, { from: "Google", label: "Permitir siempre esta herramienta", denies: false });
  assert.deepEqual((await result(one.id)).outcome, ["done"]);
  assert.equal((await answer(row, "Permitir una vez")).status, 404);
  assert.deepEqual([there.sent.map(({ to, body }) => [to, body]), sends()], [[[["luis@panaderia-sol.example"], TEXT]], [null, "ALLOW_TOOL_ALWAYS"]]);
  // Buzón says that it was given, for how long Google keeps it and where it is taken back.
  const savedNow = async () => (await member.api(KEY + "me")).body.provider.saved;
  assert.deepEqual(await savedNow().then(({ answers, ...rest }) => [rest, answers.map(({ label }) => label)]), [{ days: 90, at: "https://studio.workspace.google.com/settings" }, ["Permitir siempre esta herramienta"]]);
  const next = await waiting("Y otra cosa.");
  assert.equal((await approve(next, "Y otra cosa.")).status, 200);
  assert.deepEqual([(await result(next.id)).outcome, there.sent.length], [["done"], 2]);
  // A long question arrives whole. One that does not fit says so, and nobody can answer it for ever, also by direct request: once is still possible.
  there.saved.clear();
  there.adds = "\n" + Array.from({ length: 40 }, (_, n) => `Condición ${n + 1}.`).join("\n");
  const long = await asked(await waiting("Larga."), "Larga."), [{ question: whole }] = long.parts;
  assert.deepEqual([whole.text.endsWith(there.adds), "cut" in whole, whole.choices.length], [true, false, 3]);
  assert.equal((await member.api(LIST, "POST", { id: long.id, decision: "discard" })).status, 200);
  there.adds = "\n" + "Más de lo que cabe. ".repeat(400);
  const over = await asked(await waiting("Cortada."), "Cortada."), [{ question: cut }] = over.parts;
  assert.deepEqual([cut.text.length, cut.cut, cut.choices.map(({ label }) => label)], [6000, true, ["Permitir una vez", "No permitir"]]);
  assert.equal((await answer(over, "ALLOW_TOOL_ALWAYS")).status, 400);
  assert.equal((await answer(over, "Permitir una vez")).status, 200);
  assert.deepEqual([(await result(over.id)).outcome, there.sent.length, there.saved.size], [["done"], 3, 0]);
  there.adds = "";
  // An answer to a question that is not there any more, as after a restart, sends nothing, and says so.
  const late = await asked(await waiting("Tarde."), "Tarde."), [{ shown }] = await db.query("SELECT shown FROM oiksys_proposal_parts WHERE proposal_id=$1", [late.id]), was = JSON.parse(shown);
  await db.run("UPDATE oiksys_proposal_parts SET shown=$2 WHERE proposal_id=$1", [late.id, JSON.stringify({ ...was, question: { ...was.question, id: randomUUID() } })]);
  assert.equal((await answer((await list()).find(({ id }) => id === late.id), "Permitir una vez")).status, 200);
  const { outcome, reason } = await result(late.id);
  assert.deepEqual([outcome, reason, there.sent.length, there.wrong], [["none"], "question_over", 3, undefined]);
});

test("Google asks before it leaves and she says no: nothing goes out, and it says so", async (t) => {
  const { there, sign, waiting, asked, answer, sends, result } = await withGoogle(t);
  await sign("send");
  there.policy.send = "ask";
  const row = await asked(await waiting("Mejor no."), "Mejor no.");
  assert.equal((await answer(row, "No permitir")).status, 200);
  const { outcome, reason } = await result(row.id);
  assert.deepEqual([outcome, reason, there.sent, sends()], [["none"], "denied", [], [null, "DENY_ONCE"]], "Google hears it too");
});
