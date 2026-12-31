// The words of a change of a client that its person can correct with their yes (docs/contracts/oiksys-proposals-v1.md#words-that-its-person-can-correct):
// one new thing whose title and text the agent wrote. That a card does one thing and asks for a `title` and a `text` is enough. They are in the seal as they are
// read, so what is made is what its person left there, and not what the agent had said.
import { fail, written } from "./context.mjs";

/** Whether the words of this change are of its person: `{ title, text }`, how long each one may be, or null. */
export const ownWords = op => (op?.por_cliente !== false && op?.maxItems === 1 && op.input.title?.type === "string" && op.input.text?.type === "string"
  ? { title: op.input.title.maxLength, text: op.input.text.maxLength } : null);
const straight = value => (typeof value === "string" ? value.replaceAll("\t", " ") : value), one = (field, read) => { try { return read(); } catch { return fail(400, "invalid_request", { field }); } };
/** A title is one line. */
export const titleOf = (most, value, field = "subject") => one(field, () => written(straight(value), most, ""));
/** A text may have several, or nothing at all. */
export const textOf = (most, value, field = "text") => (typeof value === "string" && !value.trim() ? null : one(field, () => written(straight(value), most, /\n/g)));

/** Whether what the program answered has the same words in its seal as its person is going to read. */
export const sealed = ({ parts }) => parts.length === 1 && parts[0].items.length === 1 && parts[0].items[0].seal.title === parts[0].items[0].title && (parts[0].items[0].seal.text ?? null) === parts[0].text;
/**
 * The part with the words of the yes: what is shown and its seal. `own`: they are still the ones that the agent prepared, and it can be told them (agent-home.mjs).
 * Once its person has changed any, never again. `untouched`: nobody has said yes to it yet.
 */
export function corrected({ shown, seals }, { title, text }, untouched) {
  const [seal] = seals, [item] = shown.items;
  return { shown: { ...shown, text, items: [{ ...item, title }], own: (untouched || shown.own === true) && title === item.title && text === shown.text }, seals: [{ ...seal, title, text }] };
}
