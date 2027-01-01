// «Escríbele a Inés», «más corto» and «mejor no lo mandes»: the letter that an agent prepared is the one that it changed, and none once it took it back (docs/contracts/oiksys-proposals-v1.md,
// «Changing it and taking it back»). The portal, Buzón and its way out are the real ones of an installation. With tasks, and after a yes, in tests/proposals-changed.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { PHOTOS, writingAgency } from "../test-support/mail-agency.mjs";

const letters = await companyWithMail({ after }), limit = { timeout: 120_000 }, OWN = "/api/bff/v1/agent-reads", SHORT = "Inés, las fotos, el viernes a las diez.";
const code = ({ status, body }) => [status, body.error?.code ?? body.error ?? null, body.became ?? body.reason ?? body.field ?? null], CHANGED = [409, "changed", null];
const good = ({ status, body }) => { assert.equal(status, 200, JSON.stringify(body)); return body; };
const logOf = async (db, id) => (await db.query("SELECT event, reason FROM oiksys_proposal_log WHERE proposal_id=$1 AND part_id IS NULL ORDER BY id", [id])).map(({ event, reason }) => [event, reason].filter(Boolean).join(" "));

test("«Escríbele a Inés», «más corto», «mejor no lo mandes»: one letter, the new one, and then none", limit, async (t) => {
  const { db, member, ask, mine, list, yes, withdraw, letHome, home, send } = await writingAgency(t, letters);
  await letHome();
  assert.equal((await send()).status, 200);
  const write = (input, replaces) => ask(mine, { operation: "mail.write@1", input: { ...PHOTOS, ...input }, ...(replaces === undefined ? {} : { replaces }) });
  const { id } = good(await write()), [old] = await list();
  assert.deepEqual([old.id, old.changed], [id, undefined]);
  // Its agent finds it in Inicio by its name, also in another conversation.
  const seen = good(await home(mine));
  assert.deepEqual([seen.waits.map(({ change, text }) => [change, text]), seen.prepared.map(({ change }) => change)], [[[id, PHOTOS.text]], [id]], "with the whole of what it wrote");

  // «Más corto», refused: a name of nobody, one that is the same as before, or one that is not read. The one before still waits, as it was.
  assert.deepEqual(code(await write({ to: "Nadie de Aquí", text: SHORT }, id)), [409, "refused", "no_contact"]);
  assert.deepEqual(code(await write({}, id)), [409, "already_proposed", null]);
  assert.deepEqual(code(await write({ text: "" }, id)).slice(0, 2), [400, "invalid_request"]);
  assert.deepEqual(await list(), [old]);

  // «Más corto»: there is only the new one, and a yes to the old one, from a page that was open, sends nothing.
  const next = good(await write({ text: SHORT }, id)), [now, ...others] = await list();
  assert.deepEqual([next.id, now.id, now.parts[0].text, now.changed, others], [id, id, SHORT, true, []]);
  assert.deepEqual(code(await yes(old)), CHANGED);
  assert.deepEqual([(await list())[0].state, now.seen === old.seen], ["prepared", false]);
  const record = async () => good(await member.api(OWN)).personal.changes.lines.map(({ state, changed, taken }) => ({ state, changed, taken }));
  assert.deepEqual(await record(), [{ state: "waiting", changed: true, taken: undefined }]);

  // «Mejor no lo mandes»: none waits, and it is said that it was the agent. Once more is the same answer, and nobody can say yes to it.
  assert.deepEqual(good(await withdraw(mine, id)), { result: "withdrawn", operation: "mail.write@1" });
  assert.deepEqual([await list(), await logOf(db, id)], [[], ["prepared", "prepared changed", "expired withdrawn"]]);
  assert.deepEqual([code(await withdraw(mine, id)), code(await write({ text: SHORT }, id)), code(await yes(now))], [[409, "decided", "withdrawn"], [409, "decided", "withdrawn"], [404, "not_found", null]]);
  assert.deepEqual(await record(), [{ state: "withdrawn", changed: true, taken: true }]);
  const end = good(await home(mine));
  assert.deepEqual([end.waits, end.prepared.map(({ change, waiting, answer, result }) => [change, waiting, answer.split(".")[0], result])], [[], [[undefined, undefined, "Lo retiró tu agente", "No enviado"]]]);
  const [row] = await db.query("SELECT l.subject, p.shown, p.body, p.seals FROM oiksys_proposals l JOIN oiksys_proposal_parts p ON p.proposal_id=l.id WHERE l.id=$1", [id]);
  // Only who it was for, until its day is over, for what its person may be writing at that moment (tests/words-after-a-change.test.mjs).
  const { shown, ...rest } = row;
  assert.deepEqual([rest, [PHOTOS.subject, PHOTOS.text, SHORT].filter(word => shown.includes(word))], [{ subject: null, body: null, seals: null }, []], "no word of it is kept");

  // The same with words of his own over it (oiksys.unsent.v1): they stay for him, and the agent reads what it read without them, in Inicio and in the record.
  const second = good(await write()).id, before = good(await home(mine)), [waits] = await list(), HIS = "Inés, mejor te llamo yo.";
  good(await member.api("/api/bff/v1/unsent", "PUT", { thing: "change:" + second, mark: randomUUID(), words: { seen: waits.seen, subject: "Las fotos", text: HIS } }));
  const plain = ({ prepared: [{ prepared, answer, ...one }], waits: all, count }) => ({ ...one, all: all.map(({ url, since, change, ...rest }) => rest), count });
  assert.deepEqual(plain(good(await home(mine))), plain(before));
  good(await withdraw(mine, second));
  const [left] = await list(), told = good(await home(mine));
  assert.deepEqual([left.state, left.subject, left.parts[0].text, left.parts[0].reason], ["ended", "Las fotos", HIS, "withdrawn"]);
  assert.deepEqual(plain(told), plain(end));
  assert.deepEqual([JSON.stringify(told).includes("te llamo yo"), told.notices.length, told.prepared.length], [false, end.notices.length, 2]);
  assert.deepEqual([(await record())[0], code(await withdraw(mine, second))], [{ state: "withdrawn", changed: undefined, taken: true }, [409, "decided", "withdrawn"]]);
  const { available } = good(await member.api("/api/bff/v1/proposal-card"));
  assert.ok(!available.includes(second), "what he had written is only in Inicio");
});

test("a letter is not replaced by an answer, that has no subject of its person, and the very words that its person had put are no others", limit, async (t) => {
  const { member, ask, mine, list, yes, letHome, send, read } = await writingAgency(t, letters), keep = (one, words) => member.api("/api/bff/v1/unsent", "PUT", { thing: "change:" + one.id, mark: randomUUID(), words: { seen: one.seen, ...words } });
  await letHome();
  assert.equal((await send()).status, 200);
  const write = (input, replaces) => ask(mine, { operation: "mail.write@1", input: { ...PHOTOS, ...input }, ...(replaces === undefined ? {} : { replaces }) });
  const { id } = good(await write()), [old] = await list(), [{ id: ref }] = await read();
  // On the card his subject would be over the one of the letter that is answered, which is the one that arrives.
  good(await keep(old, { subject: "Otro asunto", text: SHORT }));
  assert.deepEqual(code(await ask(mine, { operation: "mail.reply@1", input: { ref, text: "El viernes a las tres." }, replaces: id })), [409, "refused", "other_kind"]);
  assert.deepEqual([(await list()).map(({ id: one, operation }) => [one, operation])], [[[id, "mail.write@1"]]]);
  // His agent writes what he had already put. What is on the screen is the same for both, and one yes sends it.
  good(await keep(old, { subject: PHOTOS.subject, text: SHORT }));
  good(await write({ text: SHORT }, id));
  const [now] = await list();
  assert.deepEqual(code(await yes(now)).slice(0, 2), [200, null]);
});
