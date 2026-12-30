// The one personal change. The agent chooses a reference and supplies the draft. Only the mailbox supplies the addresses.
import { exact } from "./app-read-schema.mjs";
import { JOINED, legible } from "./characters.mjs";
import { UUID } from "./roles.mjs";
import { fail, invalid } from "./context.mjs";

export const REPLY = "mail.reply@1", LETTERS = "mail.written-by@1";
/** The words as they will leave. What is pasted from a sheet brings tabs: each one is a space. */
export function replyText(given) {
  const text = typeof given === "string" ? given.replaceAll("\t", " ") : null;
  if (text === null || text.length > 2048 || !legible(text, /\n/g) || /\p{Cf}/u.test(text.replace(JOINED, ""))) invalid();
  return text;
}

export function replyInput(input) {
  if (!exact(input, ["ref", "text"]) || typeof input.ref !== "string" || !/^[a-zA-Z0-9_-]{1,1000}$/.test(input.ref)) invalid();
  return { ref: input.ref, text: replyText(input.text) };
}

export function replyOf(body, { ref, text }) {
  const address = value => typeof value === "string" && value.length <= 254 && /^[a-z0-9_+-][a-z0-9._+-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
  const day = value => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  if (!exact(body, ["from", "to", "subject", "check", "received_at", "answered", "answered_at", "stamp", "send"]) || !address(body.from) || !address(body.to)
    || !day(body.received_at) || !(["sent", "maybe"].includes(body.answered) ? day(body.answered_at) : [null, "outside"].includes(body.answered) && body.answered_at === null)
    || typeof body.subject !== "string" || body.subject.length > 610 || !legible(body.subject) || /\p{Cf}/u.test(body.subject)
    || !["passed", "failed", "unknown"].includes(body.check) || typeof body.stamp !== "string" || !/^[a-f0-9]{64}$/.test(body.stamp)
    || body.send !== null && (typeof body.send !== "string" || !UUID.test(body.send))) fail(503, "unavailable");
  const { from, to, subject, check, received_at, answered, answered_at } = body;
  // The text is sealed only on approval. The agent gets no view of that seal or of subsequent edits.
  return { subject, parts: [{ client: { id: null }, do: {}, text, without: [], reply: { from, to, check, received_at, answered, answered_at, ready: body.send !== null },
    items: [{ title: to, who: [], due: null, labels: [], seal: { ...body, ref } }] }] };
}
