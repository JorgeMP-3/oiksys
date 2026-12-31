// The whole path with the mail of Microsoft 365, in the real portal: an agent reads what Luis wrote, its person allows the sending apart, and the answer that they approve in Inicio goes out
// once (docs/contracts/oiksys-mail-v1.md, «Microsoft»). Somebody else of the same company goes on with their password, and whoever administers reads in Inicio when the registration ends.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { companyWithMail, registerMicrosoft } from "../test-support/company-with-mail.mjs";
import { REGISTRATIONS } from "../test-support/invented-microsoft.mjs";
import { ANSWER, mailAgency, PHOTOS, writingAgency } from "../test-support/mail-agency.mjs";

const start = await companyWithMail({ after }), KEY = "/api/buzon/_key/", HOME = "/api/buzon/v1/inicio";
/** What travels in a letter: who sends it, to whom, its subject and its words. */
const inside = ({ account, mime }) => {
  const [head, body] = mime.split("\r\n\r\n"), of = (name) => new RegExp(`^${name}: (.*(?:\\r\\n .*)*)`, "m").exec(head)?.[1];
  return { account, from: of("From"), to: of("To"), subject: of("Subject").split(/\r\n /).map((one) => Buffer.from(one.slice(10, -2), "base64")).join(""), text: Buffer.from(body, "base64").toString().replaceAll("\r\n", "\n"), answers: of("In-Reply-To") ?? null };
};

const withMicrosoft = async (t, agencyOf = mailAgency) => {
  let there;
  const agency = await agencyOf(t, async (options) => { const company = await start({ ...options, microsoft: true }); there = company.microsoft; return company; }), { owner, member, mail } = agency;
  await registerMicrosoft(owner.api);
  const sign = async (use, who = member) => {
    const { stamp } = (await who.api(KEY + "me")).body.providers.find(({ id }) => id === "microsoft");
    const secret = randomBytes(32).toString("base64url"), { body } = await who.api(KEY + "sign-in", "POST", { use, provider: "microsoft", stamp, address: mail.mail.marta, mark: createHash("sha256").update(secret).digest("base64url") });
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

test("Marta reads by Microsoft, allows the sending apart, and one yes sends one answer, while somebody else goes on with a password", async (t) => {
  const { there, owner, member, mail, smtp, connect, agentOf, read, approve, result, sign, poster, waiting, keep } = await withMicrosoft(t);
  assert.equal((await connect(owner, mail.mail.luis)).status, 200);
  const letter = await poster();
  assert.match(letter.written_outside.text, /Solo cambiaría la hora/);
  let one = await waiting();
  assert.deepEqual([one.subject, one.parts[0].reply.to, one.parts[0].reply.from, one.parts[0].reply.check, one.parts[0].reply.ready, one.parts[0].reply.name], ["Re: El cartel de Reyes", "luis@panaderia-sol.example", mail.mail.marta, "unknown", false, null], "she sees it, it cannot leave yet, and no name is promised: Microsoft writes its own");
  assert.equal((await approve(one)).status, 409);
  assert.equal((await sign("send")).send, "connected");
  assert.equal((await member.api("/api/bff/v1/proposals", "POST", { id: one.id, decision: "discard" })).status, 200);
  one = await waiting();
  assert.equal(one.parts[0].reply.ready, true);
  const text = "Hola, Luis:\n\nEl viernes lo tienes, con las 8.", before = keep.keyOf(keep.sending(member.id));
  assert.deepEqual((await Promise.all([approve(one, text), approve(one, text)])).map(({ status }) => status).sort(), [200, 404]);
  assert.deepEqual((await result(one.id)).outcome, ["done"]);
  assert.deepEqual(there.sent.map(inside), [{ account: mail.mail.marta, from: `<${mail.mail.marta}>`, to: "<luis@panaderia-sol.example>", subject: "Re: El cartel de Reyes", text, answers: "<m-poster@panaderia-sol.example>" }], "once, with what she corrected");
  assert.deepEqual([smtp.received, keep.keyOf(keep.sending(member.id)) === before], [[], false], "nothing by the server of the passwords, and the key to send is already another");
  assert.match((await poster()).note, /Ya se respondió desde OikSys/);
  const other = await agentOf(owner);
  assert.equal((await read("Luis", other)).every(({ written_outside: { text: words } }) => !/cartel/i.test(words)), true);
  assert.deepEqual([keep.own(owner.id).provider, keep.own(member.id).provider], ["own", "microsoft"]);
  assert.equal(there.wrong, undefined);
});

test("whoever comes back from Microsoft without a session here is not left with the code in the address", async (t) => {
  const { stranger, member, mail, there, keep } = await withMicrosoft(t), { stamp } = (await member.api(KEY + "me")).body.providers.find(({ id }) => id === "microsoft"), before = keep.connections().length;
  for (const [use, no] of [["me", false], ["send", false], ["me", true]]) {
    const { body } = await member.api(KEY + "sign-in", "POST", { use, provider: "microsoft", stamp, address: mail.mail.marta, mark: createHash("sha256").update(randomBytes(32)).digest("base64url") }), { pathname, search } = new URL(there.agree(body.go, { no }));
    assert.match(search, no ? /error=access_denied/ : /code=.*state=.*session_state=/);
    const [said, clean] = await Promise.all([pathname + search, pathname].map((uri) => stranger(uri, "clave:mail")));
    assert.deepEqual([said.status, said.headers.get("location"), await said.text()], [302, "/buzon/_key/return", ""], "the same address, and nothing of what it brought");
    assert.deepEqual([clean.status, clean.headers.get("location")], [302, "/?next=%2Fbuzon%2F_key%2F"], "and from there to the sign-in, that comes back to the page");
  }
  assert.equal(keep.connections().length, before);
});

test("a new letter goes by Microsoft too, and answers none", async (t) => {
  const { there, sign, write, list, yes, result, smtp } = await withMicrosoft(t, writingAgency);
  await sign("send");
  assert.equal((await write()).status, 200);
  const one = (await list()).filter(({ state }) => state === "prepared").at(-1), { letter } = one.parts[0];
  assert.deepEqual([letter.to, letter.name, letter.ready], ["ines@obrador-lumbre.example", null, true]);
  assert.equal((await yes(one)).status, 200);
  assert.deepEqual((await result(one.id)).outcome, ["done"]);
  assert.deepEqual(there.sent.map(inside).map(({ to, text, answers }) => [to, text, answers]), [["<ines@obrador-lumbre.example>", PHOTOS.text, null]]);
  assert.deepEqual([smtp.received, there.wrong], [[], undefined]);
});

test("what Microsoft did not do ends as not sent, and what nobody knows is never sent again", async (t) => {
  const { there, db, result, approve, sign, poster, waiting, keep, member } = await withMicrosoft(t), partOf = async ({ id }) => (await db.query("SELECT id FROM oiksys_proposal_parts WHERE proposal_id=$1", [id]))[0].id, submitted = () => there.calls.filter(({ action }) => action === "sendMail").length;
  await sign("send");
  const { apps: { send: app } } = there;
  let one = await waiting("Zero");
  app.until = 0;
  assert.equal((await approve(one, "Zero")).status, 200);
  assert.deepEqual([(await result(one.id)).outcome, submitted(), keep.outcome(await partOf(one), member.id), Boolean(keep.sending(member.id))], [["none"], 0, null, true], "the registration is over: nothing left, and her key is not to blame");
  app.until = Date.now() + 86400_000;
  there.faults.sendMail = [403, "ErrorAccessDenied"];
  one = await waiting("First");
  assert.equal((await approve(one, "First")).status, 200);
  assert.deepEqual([(await result(one.id)).outcome, there.sent.length, keep.outcome(await partOf(one), member.id)], [["none"], 0, null], "it says that it did nothing: the receipt is taken back");
  one = await waiting("Second");
  // Only what is sent is cut: before it, the letter is opened again.
  there.faults = {};
  there.before = (method) => { if (method === "POST") there.faults = { cut: "after" }; };
  assert.equal((await approve(one, "Second")).status, 200);
  assert.deepEqual([(await result(one.id)).outcome, there.sent.length, keep.outcome(await partOf(one), member.id)], [["unknown"], 1, "unknown"]);
  Object.assign(there, { before: null, faults: {} });
  const calls = submitted();
  assert.equal((await approve(one, "Second")).status, 404);
  assert.equal(submitted(), calls);
  // It took the letter, and says that it got tired of waiting for it.
  keep.db.exec("DELETE FROM submissions");
  assert.equal((await poster()).note, null);
  there.faults.sendMail = () => [408, { error: { code: "invented" } }];
  one = await waiting("Third");
  assert.equal((await approve(one, "Third")).status, 200);
  assert.deepEqual([(await result(one.id)).outcome, submitted(), keep.outcome(await partOf(one), member.id), keep.sending(member.id).state], [["unknown"], calls + 1, "unknown", "connected"]);
  assert.match((await poster()).note, /^Puede que ya se respondiera desde OikSys/, "and her agent does not take it for a letter without an answer");
});

test("Inicio tells whoever administers that a registration ends, and is as it was for everybody else", async (t) => {
  const { owner, member } = await withMicrosoft(t), day = (days) => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10), register = (until) => owner.api(KEY + "providers/microsoft/registration", "PUT", { ...REGISTRATIONS.read, what: "read", until });
  assert.deepEqual([(await owner.api(HOME)).status, (await member.api(HOME)).status], [404, 404]);
  assert.equal((await register(day(20))).status, 200);
  const { status, body } = await owner.api(HOME);
  assert.deepEqual([status, body.schema_version, body.items.length, Object.keys(body.items[0]).sort()], [200, "oiksys-work.v1", 1, ["context", "due", "id", "title"]]);
  assert.deepEqual([body.items[0].title, body.items[0].due], ["Cambiar el secreto con el que se lee el correo de Microsoft 365", day(20)]);
  assert.equal((await member.api(HOME)).status, 404);
  const { applicationRows, asksToRepair } = await import("../public/_frame/v1/home-model.js"), [row] = applicationRows(body, { id: "mail", name: "Buzón", href: "/buzon/", home: HOME });
  assert.deepEqual([row.title, asksToRepair(row)], [body.items[0].title, true], "Inicio takes it for something to repair");
  assert.equal((await register(day(600))).status, 200);
  assert.equal((await owner.api(HOME)).status, 404);
});
