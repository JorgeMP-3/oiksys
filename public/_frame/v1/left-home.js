// OikSys frame v1 · what the agent of this person found in their mail or in a channel and left here, because somebody waits for their answer
// (docs/contracts/oiksys-left-waiting-v1.md). No DOM here (tests/left-home.test.mjs): home-view.js draws it, with left-paper.js, and home-words.js says its line.
import { programName } from "./agents-model.js";
import { row } from "./home-model.js";
import L from "./es-left.js";

export const LEFT = "/api/bff/v1/left-waiting";
const words = (value) => (typeof value === "string" ? value : "");

export function leftRows(body) {
  if (body?.schema_version !== "oiksys.left-waiting.v1" || !Array.isArray(body.waiting)) throw Object.assign(new Error("left_invalid"), { status: 502 });
  return body.waiting.map(({ id, app, who, address, checked, subject, place, words: quote, written_at: at, about, due, program, left_at: left, answered }) => {
    const mail = app.id === "mail";
    return row("left", id, answered ? "notice" : "decision", {
      // What it is about and until when are of the agent. The rest is what the portal read of that letter: `quote` is of whoever wrote it, and nothing else is said between quotes.
      title: about, due: answered ? null : due, at, label: app.name, icon: mail ? "mail" : "chat", shows: { person: { id: null, name: words(who) } },
      left: { mail, app: app.opens, program: programName(program, 60), at: left, answered: answered === true, place: words(place), subject: words(subject), address: words(address), check: words(checked), quote: words(quote) },
      // No address of a page comes from what somebody wrote: it goes by the page of its program here, that knows where that mailbox opens.
      href: app.href, out: true, opens: L.open(mail, app.opens),
      ...(answered ? { unread: true, actions: ["seen", "open"] } : { waits: true, actions: ["finish", "open"], finish: { url: LEFT, label: L.done, past: L.past, about: L.about } }) });
  });
}
export const readLeft = async (read) => leftRows(await read(LEFT));
/** The line of one of these rows: who waits, and in which program. */
export const lineOfLeft = ({ shows, left }) => L.where((left.answered ? L.answered : L.waits)(shows.person.name), left.mail, left.app);
/** Who wrote and when, and what they wrote, that the page has on its paper (`paper`) and an agent reads apart. */
export const talkOfLeft = ({ shows: { person }, left, at }, ago) => [{ person, text: (left.answered ? L.answered : L.waits)(person.name), small: L.wrote(ago(at)) },
  ...[left.quote || left.subject].filter(Boolean).map((quote) => ({ person, quote, small: ago(at), paper: true }))];
