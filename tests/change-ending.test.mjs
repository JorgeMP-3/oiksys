// What the agent of a person is told of how a change ended is what the page says of it (src/change-ending.mjs, oiksys.agent-home.v1), and nobody is named. With a real portal and an
// invented Telegram it is in telegram-message.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { kindOf, letterKind, messageKind } from "../public/_frame/v1/es-proposals.js";
import { endingOf, whyOf } from "../public/_frame/v1/proposals-model.js";
import { endingFor } from "../src/change-ending.mjs";

const NAME = "Mateo Lino", PLACE = "general", ACCOUNT = "lucia.roble", REASONS = ["access", "answered", "changed", "gone", "refused", "interrupted", "late", "client", "not_linked", "cannot_receive", "sender_name", "not_ready", "program_off", "try_later",
  "unavailable", "reconnect", "not_connected", "action_closed", "address_refused", "has_key", "contact", "something_new"];
// The words of the page, with the name of whoever gets it, and how each one is asked for here.
const SENT = [
  { page: messageKind({ program: "Telegram", from: "Lucía Roble", account: null, where: NAME }), change: { operation: "telegram.say@1", program: "Telegram", bot: true } },
  { page: messageKind({ program: "Canales", account: ACCOUNT, where: PLACE }), change: { operation: "canales.say@1", program: "Canales" } },
  { page: kindOf("mail.reply@1"), change: { operation: "mail.reply@1", program: "Buzón" } },
  // Without a contact in front, which is as the agent is told it: the page of whoever wrote it has the same sentences.
  { page: letterKind({ to: "ines@obrador-lumbre.example", contact: null, wrote: { name: "Inés" }, why: null }), change: { operation: "mail.write@1", program: "Buzón" } },
];
const INES = { to: "ines@obrador-lumbre.example", contact: { name: "Inés Lumbre", client: { name: "Obrador Lumbre" } }, wrote: null, why: null };
const ending = (change, state, outcome, reason) => endingFor({ ...change, personal: true, parts: [{ things: 1, state, outcome, reason }] });
const said = ({ result, why }) => [result, why].filter(Boolean).join(" ");

test("of a letter or a message the agent is told the sentence of the page, for every reason, without the name of anybody", () => {
  for (const { page, change } of SENT) for (const [state, outcome] of [["done", ["done"]], ["stopped", ["none"]], ["stopped", ["unknown"]], ["stopped", null]]) for (const reason of [null, ...REASONS]) {
    const { said: told, why } = endingOf(page, { outcome, reason }), own = said(ending(change, state, outcome, reason));
    assert.equal(own.toLowerCase(), [told, why].filter(Boolean).join(" ").replaceAll(NAME, "esa persona").toLowerCase(), `${change.operation} ${outcome} ${reason}`);
    assert.doesNotMatch(own, new RegExp(`${NAME}|${PLACE}|${ACCOUNT}|null|undefined|un día`));
  }
});

test("of a letter to a contact, what to do in each case without who it was for", () => {
  const page = letterKind(INES), why = reason => ending({ operation: "mail.write@1", program: "Buzón" }, "stopped", ["none"], reason).why;
  for (const reason of ["contact", "address_refused", "has_key", "client", "reconnect", "unavailable"]) assert.ok(why(reason) !== page.stopped && !/Inés|Lumbre/.test(why(reason)), reason);
  assert.equal(new Set(["contact", "address_refused", "has_key"].map(why)).size, 3);
  assert.match(endingOf(page, { outcome: ["none"], reason: "contact" }).why, /Inés Lumbre/, "its person does read who");
});

test("of what nobody knows there is no reason, and it says where to look: it would be sent twice", () => {
  for (const { change } of SENT) for (const reason of REASONS) {
    const { result, why } = ending(change, "stopped", ["unknown"], reason);
    assert.equal(why, undefined);
    assert.match(result, /^No sabemos si salió\. No se volverá a enviar\. (Compruébalo|Pregunta) /);
  }
  assert.deepEqual(ending(SENT[0].change, "stopped", ["none"], "unavailable"), { result: "No se ha enviado el mensaje.", why: "Telegram no responde. Pídelo de nuevo más tarde." });
  // While it has not ended there is nothing to say.
  for (const state of ["waiting", "stopping", null]) assert.deepEqual(ending(SENT[0].change, state, null, "interrupted"), {});
});

test("of a list, the reason is of what was not done, and what nobody knows is said apart", () => {
  const of = (operation, ...parts) => endingFor({ operation, personal: false, program: "Plane", parts: parts.map(([state, outcome, reason]) => ({ things: 2, state, outcome, reason })) }), COPY = "plane-tasks.copy@1", why = whyOf(COPY, "client", { leaves: "Plane" });
  assert.deepEqual(of(COPY, ["done", ["done", "done"], null], ["stopped", ["none", "none"], "client"]), { result: "2 están. 2 no están", why });
  const doubt = of(COPY, ["done", ["done", "done"], null], ["stopped", ["unknown", "unknown"], "unavailable"]);
  assert.deepEqual([doubt.why, doubt.result], [undefined, "2 están. De 2 no se sabe. Búscala antes de repetirla"]);
  assert.deepEqual(of(COPY, ["stopped", ["unknown", "none"], "client"]).why, why);
  // While the rest goes on, what stopped is already said.
  assert.deepEqual(of(COPY, ["waiting", null, null], ["stopped", ["none", "none"], "client"]), { why });
  const moved = endingFor({ operation: "appointments.move@1", personal: false, program: "Citas", parts: [{ things: 1, state: "stopped", outcome: ["unknown"], reason: "unavailable" }] });
  assert.deepEqual([moved.result, moved.why], ["No se sabe si se hizo. Comprueba en Citas si se ha movido", undefined]);
});
