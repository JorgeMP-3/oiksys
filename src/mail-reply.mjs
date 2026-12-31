// The answer to a letter. The agent chooses a reference and supplies the draft. Only the mailbox supplies the addresses.
import { exact } from "./app-read-schema.mjs";
import { legible } from "./characters.mjs";
import { UUID } from "./roles.mjs";
import { fail, invalid, written } from "./context.mjs";

export const REPLY = "mail.reply@1", LETTERS = "mail.written-by@1";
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

/** What the way out says of a letter, and `asks` apart: the provider that may ask this person again before an agent sends, by its name. Only one that does brings it. */
export function apart(body) {
  const { asks, ...rest } = body ?? {};
  if (asks !== undefined && !(typeof asks === "string" && asks.length <= 60 && legible(asks))) fail(503, "unavailable");
  return { rest, asks: asks === undefined ? {} : { asks } };
}

export function replyOf(body, { ref, text }) {
  const { rest, asks } = apart(body);
  const day = value => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  if (!exact(rest, ["from", "to", "subject", "check", "received_at", "answered", "answered_at", "stamp", "send"]) || !mailAddress(body.from) || !mailAddress(body.to)
    || !day(body.received_at) || !(["sent", "maybe"].includes(body.answered) ? day(body.answered_at) : [null, "outside"].includes(body.answered) && body.answered_at === null)
    || typeof body.subject !== "string" || body.subject.length > 610 || !legible(body.subject) || /\p{Cf}/u.test(body.subject)
    || !["passed", "failed", "unknown"].includes(body.check) || typeof body.stamp !== "string" || !/^[a-f0-9]{64}$/.test(body.stamp)
    || body.send !== null && (typeof body.send !== "string" || !UUID.test(body.send))) fail(503, "unavailable");
  const { from, to, subject, check, received_at, answered, answered_at } = body;
  // The text is sealed only on approval. The agent gets no view of that seal or of subsequent edits.
  return { subject, parts: [{ client: { id: null }, do: {}, text, without: [], reply: { from, to, check, received_at, answered, answered_at, ...asks, ready: body.send !== null },
    items: [{ title: to, who: [], due: null, labels: [], seal: { ...body, ref } }] }] };
}
