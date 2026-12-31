// The answer to a letter. The agent chooses a reference and supplies the draft. Only the mailbox supplies the addresses.
import { exact } from "./app-read-schema.mjs";
import { legible } from "./characters.mjs";
import { UUID } from "./roles.mjs";
import { fail, invalid, written } from "./context.mjs";

export const REPLY = "mail.reply@1", LETTERS = "mail.written-by@1", RECENT = "mail.recent@1";
/** Only for a client whose live permission was checked in this transaction. Never take names or addresses from the caller. */
export const mailContacts = (tx, client) => tx.query("SELECT name, email FROM oiksys_client_contacts WHERE client_id=$1 AND email IS NOT NULL ORDER BY id", [client]);
/** An address that the way out takes (deploy/server/mail-out/mail-out.mjs has the same one). */
export const mailAddress = value => typeof value === "string" && value.length <= 254 && !value.includes("..")
  && /^[a-z0-9_+-][a-z0-9._+-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
/** The words as they will leave, by the same rule as every text that somebody says yes to. What is pasted from a sheet brings tabs: each one is a space. */
export function replyText(given) {
  return written(typeof given === "string" ? given.replaceAll("\t", " ") : given, 2048, /\n/g);
}

export function replyInput(input) {
  if (!exact(input, ["ref", "text"]) || typeof input.ref !== "string" || !/^[a-zA-Z0-9_-]{1,1000}$/.test(input.ref)) invalid();
  return { ref: input.ref, text: replyText(input.text) };
}

/** What the way out says of a letter, and `own_name` apart: its provider writes the name of who sends by itself. Only one that does brings it. */
export function apart(body) {
  const { own_name, ...rest } = body ?? {};
  if (![undefined, true].includes(own_name)) fail(503, "unavailable");
  return { rest, own: own_name ? { own_name } : {} };
}

/**
 * What the provider of a mailbox asks its person before a letter leaves (oiksys-mail-v1.md, «Google»), in its own words, or null: it is not a question.
 * `denies`: the choice with which nothing leaves. `lasts`: it is for the next letters too. `cut`: it is not whole, and then no choice that lasts comes with it.
 */
export function questionOf(asked) {
  const said = (value, most) => typeof value === "string" && value.length <= most, choice = one => exact(one, ["id", "label", "denies", ...one?.lasts === true ? ["lasts"] : []]) && /^[A-Z_]{1,40}$/.test(one.id) && said(one.label, 200) && one.label.trim() !== "" && typeof one.denies === "boolean";
  const { cut, ...rest } = asked ?? {};
  return [undefined, true].includes(cut) && exact(rest, ["id", "from", "title", "text", "choices"]) && typeof asked.id === "string" && UUID.test(asked.id) && said(asked.from, 60) && asked.from.trim() !== "" && said(asked.title, 300) && said(asked.text, 6000)
    && Array.isArray(asked.choices) && asked.choices.length > 0 && asked.choices.length <= 10 && asked.choices.every(choice) ? asked : null;
}

/** What could not leave is not prepared: their agent hears it at once, and what to do first, and not its person after having read it. */
export const canLeave = ({ send }) => { if (send === null) fail(409, "refused", { reason: "sending_off" }); };
export function replyOf(body, { ref, text }) {
  const { rest, own } = apart(body);
  const day = value => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  if (!exact(rest, ["from", "to", "subject", "check", "received_at", "answered", "answered_at", "stamp", "send"]) || !mailAddress(body.from) || !mailAddress(body.to)
    || !day(body.received_at) || !(["sent", "maybe"].includes(body.answered) ? day(body.answered_at) : [null, "outside"].includes(body.answered) && body.answered_at === null)
    || typeof body.subject !== "string" || body.subject.length > 610 || !legible(body.subject) || /\p{Cf}/u.test(body.subject)
    || !["passed", "failed", "unknown"].includes(body.check) || typeof body.stamp !== "string" || !/^[a-f0-9]{64}$/.test(body.stamp)
    || body.send !== null && (typeof body.send !== "string" || !UUID.test(body.send))) fail(503, "unavailable");
  canLeave(body);
  const { from, to, subject, check, received_at, answered, answered_at } = body;
  // The text is sealed only on approval. The agent gets no view of that seal or of subsequent edits.
  return { subject, parts: [{ client: { id: null }, do: {}, text, without: [], reply: { from, to, check, received_at, answered, answered_at, ...own, ready: body.send !== null },
    items: [{ title: to, who: [], due: null, labels: [], seal: { ...body, ref } }] }] };
}
