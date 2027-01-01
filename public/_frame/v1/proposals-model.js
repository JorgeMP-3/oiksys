// OikSys frame v1 · the lists of changes that an agent has prepared and its person decides once (oiksys.proposals.v1): their rows
// in Inicio, what a button does and how it goes on. No DOM here (tests/proposals-model.test.mjs): proposals.js draws it.
import { programName } from "./agents-model.js";
import { row } from "./home-model.js";
import W from "./es-work.js";
import { clean as typed, JOINED, visible } from "./typed.js";
import { longDay, shortDay } from "./work-dates.js";
import { unsentHere } from "./unsent.js";
import T, { kindOf, letterKind, messageKind } from "./es-proposals.js";

/** A day as it is read before a yes. It is part of what they say yes to: also its year, when it is not this one. */
export const dayOf = (due) => { const year = due.slice(0, 4); return longDay(due) + (year === String(new Date().getFullYear()) ? "" : ` de ${year}`); };
export const PROPOSALS = "/api/bff/v1/proposals";
const STATES = ["prepared", "approved", "ended"], PARTS = ["waiting", "stopping", "done", "stopped"], OUTCOMES = ["done", "differs", "unknown", "none"];
const whole = (value) => Number.isSafeInteger(value) && value >= 0, moment = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));
const words = (value) => typeof value === "string" && value.trim() !== "";
/** The reason of what hung from a permission whose words an application changed (oiksys.proposals.v1): its part says which ones, `lines`. */
const REWORDED = "words_changed";
/** The reason of what the agent took back while there were words of this person over it: they stay, until they have read it. */
const WITHDRAWN = "withdrawn";
export const withdrawnIn = ({ state, parts }) => state === "ended" && parts.some(({ reason }) => reason === WITHDRAWN);
/** Which permissions have to be given again for what this list was, or null: that is not why it was not done. */
export const rewordedIn = ({ state, parts }) => (state === "ended" ? parts.find(({ reason }) => reason === REWORDED)?.lines ?? null : null);
// A character that is not seen, or that turns the line round, could make a text say something else. What joins several emojis in one stays, as when it is sent.
const UNSEEN = new RegExp(`(?!${JOINED.source})[\\p{Cc}\\p{Cf}]`, "gu"), clean = (value) => value.replace(UNSEEN, " ").trim(), lines = (value) => visible(value.replace(/[^\P{Cc}\n]/gu, " "));
/** What will be written as it is, in one line: as the program that gets it draws it. A name keeps the gap, that says that it is not the one that it looks like. */
const drawn = (value) => typed(value.replace(/\p{Cc}/gu, " "));
/** The record must show the exact same visible characters as the card in Inicio. */
export const proposalWords = { title: drawn, text: lines, name: clean };
/** A name of the program, and who it is here, for their face: `{ name, id, photo }`. */
const whoOf = (one) => ({ name: clean(one.name), id: words(one.id) ? one.id : null, photo: words(one.photo?.src) ? one.photo : null });
const invalid = () => { throw Object.assign(new Error("proposals_invalid"), { status: 502 }); };

const arrival = (iso, timeZone) => iso && new Intl.DateTimeFormat("es-ES", { timeZone, dateStyle: "long", timeStyle: "short" }).format(new Date(iso));
/** The same in the line of a list, as the other lines say a day: «hoy, 7:25», «30 dic, 13:20». */
function arrivalInLine(iso, timeZone, now) {
  const day = (at) => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(at), at = new Date(iso);
  return iso && `${shortDay(day(at), day(now))}, ${new Intl.DateTimeFormat("es-ES", { timeZone, timeStyle: "short" }).format(at)}`;
}
/** Where a message goes in a program of outside, and the words that call everybody there, or somebody. What was written in that program is only a name. */
function messageOf({ program, from, account, place, where, everybody, somebody = [], adds } = {}) {
  if (![program, place, where].every(words) || account !== null && !words(account) || [from, adds].some((one) => one !== undefined && !words(one)) || ![everybody, somebody].every((all) => Array.isArray(all) && all.every(words))) invalid();
  // `from`: it leaves by the bot of the company, with that name, for somebody who works here.
  return { ...(from === undefined ? {} : { from: clean(from) }), program: clean(program), account: account && clean(account), place: clean(place), where: clean(where), everybody, ...(somebody.length ? { somebody } : {}), ...(adds === undefined ? {} : { adds }) };
}
/** The beginning of the words, for a list where many go to the same place. */
const brief = (text, most = 48) => { const all = [...drawn((text ?? "").replace(/\s+/g, " "))]; return all.length > most ? all.slice(0, most - 1).join("").replace(/[\s,;:]+\S*$/, "").replace(/\.$/, "") + "…" : all.join(""); };
/** A letter without the line of its greeting, «Hola, Inés:», that is the same in all the ones for that person. */
const ungreeted = (text) => text.replace(/^[^\n]{1,40}[:,]\s*\n\s*(?=\S)/u, "");
const folded = (text) => text.normalize("NFKC").toLowerCase();
/** The words of a message that call everybody in its place, or somebody, compared as the server does. */
export const callsIn = ({ everybody, somebody = [] }, text) => [...everybody, ...somebody].filter((one) => folded(text).includes(folded(one)));
/** Whether it calls everybody: a person or a group is another thing. */
export const callsAll = ({ everybody }, calls) => calls.some((one) => everybody.includes(one));
/** What the provider of a mailbox asks before a letter leaves, in its words, and what it can be answered. */
function questionOf({ id, from, title, text, choices, cut } = {}) {
  if (!words(id) || !words(from) || typeof title !== "string" || typeof text !== "string" || !Array.isArray(choices) || !choices.length || !choices.every((one) => words(one?.id) && words(one.label))) invalid();
  return { id, from: clean(from), title: clean(title), text: lines(text), cut: cut === true, choices: choices.map((one) => ({ id: one.id, label: clean(one.label), denies: one.denies === true, lasts: one.lasts === true })) };
}
/** A letter that answers none: who it is for, by the card of a client or because they wrote. With `why` it cannot go any more, and of a client that is not seen there is nothing else. */
function letterOf({ from, name = null, to, contact, wrote, ready, why, repeats = null } = {}, timeZone) {
  const client = (one) => words(one?.id) && words(one.name), lost = why === "client";
  if (!words(from) || name !== null && !words(name) || typeof ready !== "boolean" || ![null, "contact", "client"].includes(why) || (lost ? to !== null || contact !== null || wrote !== null : !words(to) || (contact === null) === (wrote === null))
    || contact && (!words(contact.name) || contact.role !== null && !words(contact.role) || !client(contact.client))
    || wrote && (wrote.name !== null && typeof wrote.name !== "string" || !["passed", "failed", "unknown"].includes(wrote.check) || !moment(wrote.received_at) || wrote.known !== null && ![wrote.known, ...wrote.known?.also ?? []].every((one) => words(one?.name) && client(one.client)))
    || repeats && !(["sent", "maybe"].includes(repeats.state) && moment(repeats.at))) invalid();
  const named = (one) => one && { name: clean(one.name), role: one.role ? clean(one.role) : null, client: { id: one.client.id, name: clean(one.client.name) } };
  return { from, name, to, contact: named(contact), wrote: wrote && { ...wrote, name: clean(wrote.name ?? ""), known: wrote.known && { ...named(wrote.known), also: (wrote.known.also ?? []).map(named) }, received: arrival(wrote.received_at, timeZone) }, ready, why,
    repeats: repeats && { state: repeats.state, on: arrival(repeats.at, timeZone) } };
}
function partOf(part, waits, mail, timeZone) {
  const reply = mail ? part?.reply : null, message = part?.message ? messageOf(part.message) : null, letter = part?.letter ? letterOf(part.letter, timeZone) : null, lost = letter?.why === "client";
  if (letter && (mail || message || part.client !== null || part.things !== 1 || !lost && !words(part.text))) invalid();
  if (message && (mail || part.client !== null || part.things !== 1 || waits && !words(part.text))) invalid();
  if (mail && (!words(reply?.from) || reply.name != null && !words(reply.name) || !words(reply.to) || !words(part.text) || part.client !== null
    || reply.received_at != null && !moment(reply.received_at)
    || ![undefined, null, "outside"].includes(reply.answered) && !(["sent", "maybe"].includes(reply.answered) && moment(reply.answered_at))
    || !["passed", "failed", "unknown"].includes(reply.check) || typeof reply.ready !== "boolean")) invalid();
  const received = arrival(reply?.received_at, timeZone);
  const { client, things, items, text, without, state, made, outcome, reason } = part ?? {};
  if (client !== null && !(words(client?.id) && words(client.name)) || !whole(things) || !things
    || items !== null && !(Array.isArray(items) && items.length === things && items.every((one) => words(one?.title) && Array.isArray(one.who) && one.who.every((who) => words(who?.name)) && Array.isArray(one.labels) && (one.due === null || words(one.due)) && (one.was === undefined || one.was === null || words(one.was)) && (one.notes === undefined || Array.isArray(one.notes) && one.notes.every(words))))
    || without !== null && !Array.isArray(without) || text !== null && typeof text !== "string"
    || (waits ? !client && !mail && !message && !letter || !items && !lost : !PARTS.includes(state) || !whole(made) || outcome !== null && !(Array.isArray(outcome) && outcome.length === things && outcome.every((one) => OUTCOMES.includes(one))))) invalid();
  return { ...(reply ? { reply: { ...reply, received, answered: reply.answered ?? null, answered_on: arrival(reply.answered_at, timeZone), ready: Boolean(received && reply.ready) } } : {}), ...(message ? { message } : {}), ...(letter ? { letter } : {}), question: waits && part.question ? questionOf(part.question) : null, answer: words(part.answer?.label) && words(part.answer.from) ? { from: clean(part.answer.from), label: clean(part.answer.label), denies: part.answer.denies === true } : null, client, things, state: waits ? null : state, made: made ?? 0, outcome: outcome ?? null, reason: reason ?? null, text: text && lines(text),
    items: items?.map((one) => ({ title: drawn(one.title), who: one.who.map(whoOf), labels: one.labels.map(clean), due: one.due, ...(one.was === undefined ? {} : { was: one.was }), notes: one.notes?.map(clean) ?? [] })) ?? null,
    lines: Array.isArray(part.lines) ? part.lines.filter(words).map(clean) : [],
    without: without?.map((one) => ({ ...one, ...(one.name ? { name: clean(one.name) } : {}) })) ?? [] };
}

/**
 * Why something of a list was not done, in a sentence. `reason`: what its part says. `leaves`: how the program where it goes is called.
 * What goes to one person or place has reasons of its own: `endingOf`.
 */
export function whyOf(operation, reason, { leaves } = {}) {
  if (reason === REWORDED) return T.reworded();
  const said = T.stops[reason] ?? T.stops.other;
  return typeof said === "function" ? said(leaves ?? kindOf(operation).app) : said;
}
/**
 * What became of what goes to one person or place, a letter or a message, for its page (mail-reply.js) and for the agent of its person (src/change-ending.mjs): `said`, and `why` it was not done.
 * Of what nobody knows there is no reason. `kind`: its words (es-proposals.js).
 */
export function endingOf(kind, { outcome, reason, lines }) {
  const what = outcome?.[0] ?? "unknown";
  return what === "done" ? { said: kind.done() } : what === "none" ? { said: kind.part(), why: whyIn(kind, reason, lines) } : { said: kind.unknown };
}
/** The reasons of what goes to one person or place. */
export const whyIn = (kind, reason, lines) => reason === REWORDED ? T.reworded(lines) : reason === WITHDRAWN ? T.stops.withdrawn : kind.why?.[reason] ?? { access: kind.access, answered: kind.already, changed: kind.changed, gone: kind.changed }[reason] ?? kind.stopped;

// A number with its euros is one word: what changes is the price, and not only its figure.
const WORD = /\d+(?:[.,]\d+)*(?:\s?€)?|[\p{L}\p{N}]+|\s+|[^\p{L}\p{N}\s]/gu, MOST = 1_000_000, blank = (word) => !word.trim();
/** Which words of the first are not in the second, in their order: true or false for each one. */
function missing(mine, other) {
  const marks = mine.map(() => false);
  let from = 0, to = mine.length, end = other.length;
  while (from < to && from < end && mine[from] === other[from]) from++;
  while (to > from && end > from && mine[to - 1] === other[end - 1]) { to--; end--; }
  const rows = to - from, columns = end - from;
  // Two long texts that share nearly nothing are not compared word by word: all of what is between is another text.
  if (rows * columns > MOST) return marks.fill(true, from, to);
  const best = Array.from({ length: rows + 1 }, () => new Uint32Array(columns + 1));
  for (let i = rows - 1; i >= 0; i--) for (let j = columns - 1; j >= 0; j--) best[i][j] = mine[from + i] === other[from + j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  for (let i = 0, j = 0; i < rows;) {
    if (j < columns && mine[from + i] === other[from + j]) { i++; j++; } else if (j < columns && best[i][j + 1] >= best[i + 1][j]) j++; else marks[from + i++] = true;
  }
  return marks;
}
/** A text in pieces, `{ text, apart }`: `apart`, the words that are not the same in one of the others. */
export function apartIn(text, others) {
  const words_ = text.match(WORD) ?? [], marks = words_.map(() => false);
  for (const other of others) missing(words_, other.match(WORD) ?? []).forEach((is, n) => { if (is) marks[n] = true; });
  const pieces = [];
  words_.forEach((word, n) => {
    // The space between two words that change goes with them, and the one at an edge does not.
    const apart = blank(word) ? Boolean(marks[n - 1] && marks[n + 1]) : marks[n];
    if (pieces.length && pieces.at(-1).apart === apart) pieces.at(-1).text += word; else pieces.push({ text: word, apart });
  });
  return pieces;
}

/** Whether its person can correct its words: one thing with a title, and how long the title and the text may be (docs/contracts/oiksys-proposals-v1.md). */
const wordsIn = (words_, waits, parts, subject) => (words_ === undefined ? null : waits && parts.length === 1 && parts[0].items?.length === 1 && [words_?.title, words_?.text].every((most) => whole(most) && most) && subject ? { title: words_.title, text: words_.text } : invalid());
/** How a list ended if not all of it is there, or null: it waits, it is on its way or it is there. */
const cutOf = ({ state, good, parts }) => (state === "ended" && !good ? parts[0].outcome?.[0] ?? "unknown" : null);
const wordsFor = ({ operation, for_you: own, parts: [{ message, letter }] }) => (message ? messageKind(message) : letter ? letterKind(letter) : kindOf(operation, own));
/** What waited when somebody else ended its mailbox: nothing is left of it but that (oiksys-mail-v1.md, «Disconnecting»). */
const isWiped = ({ state, parts: [{ reason }] }) => state === "ended" && reason === "mailbox_gone";
/** The line of what goes to one person or place, without its address: first how it ended, if it did. Without `own`, only that and by which program. */
function lineFor(list, own = true) {
  const { message, letter, text } = list.parts[0], kind = wordsFor(list), begins = !own ? "" : message ? brief(text) : brief(ungreeted(text ?? ""), 32), ended = list.good ? "done" : cutOf(list);
  return [ended && (kind.ends[ended] ?? kind.ends.unknown), isWiped(list) ? "" : letter ? kind.line(own ? list.subject ?? "" : "", begins) : kind.line(begins)].filter(Boolean).join(" · ");
}
/**
 * What the row of something that goes to one person or place says to the agent of whoever has it (src/agent-home.mjs): `title`, who it is for, and `says`, both as in the page and never with an address.
 * The page calls an answer by the subject of the letter that it answers. Somebody else wrote it, so it is in `wrote`, with the signature check beside it, and there is no `title`.
 * `own`: its words are still the ones that the agent prepared. What its person corrected is only theirs.
 */
export function toldOf({ title, list, checked }, own) {
  const { reply } = list.parts[0], says = lineFor(list, own);
  return reply && !isWiped(list) ? { says, checked, wrote: [{ text: list.subject, when: T.answers(reply.received) }] } : { title, says };
}
// How each list is named in a row, with the words of its agent or with others.
const NAMES = new WeakMap();
/** What its person has written over the words of its agent and has not sent (unsent.js): `{ seen, text, subject }`, or null. */
function ownOf(unsent, list) {
  if (list.state !== "prepared") return null;
  try { const one = JSON.parse(unsent.get("change:" + list.id) ?? "null"); return typeof one?.text === "string" ? one : null; } catch { return null; }
}
const namedWith = (list, unsent) => NAMES.get(list)?.(ownOf(unsent, list)) ?? {};
/** The rows say the words that would leave: the ones of their person, where they have written others. An agent has them without this. */
export const rowsWithOwn = (rows, unsent) => rows.map((row) => ({ ...row, ...namedWith(row.list, unsent) }));
/** One row for each list. What has been done whole is a notice; what waits for a yes, what is being done and what was left half done are for this person. */
export function changeRows(body, timeZone, now = new Date()) {
  if (!Array.isArray(body?.proposals)) invalid();
  return body.proposals.map((one) => {
    const waits = one?.state === "prepared";
    if (!words(one?.id) || !words(one.operation) || !words(one.program) || !STATES.includes(one.state) || !moment(one.at) || waits && !words(one.seen) || !Array.isArray(one.parts) || !one.parts.length || !waits && !(moment(one.yes_at) && moment(one.begins_at))) invalid();
    const parts = one.parts.map((part, n) => ({ n, ...partOf(part, waits, one.operation === "mail.reply@1", timeZone) })), { message, letter } = parts[0], for_you = one.for_you === true, kind = wordsFor({ operation: one.operation, for_you, parts }), all = parts.reduce((n, part) => n + part.things, 0), made = parts.reduce((n, part) => n + part.made, 0);
    const over = one.state === "ended", good = over && parts.every((part) => part.state === "done" && part.outcome?.every((what) => what === "done")), running = one.state === "approved";
    const names = [...new Set(parts.map(({ client }) => client?.name).filter(Boolean))], ids = new Set(parts.map(({ client }) => client?.id ?? null));
    // One for each client, also when two have the same name, and an empty one for whoever is not in sight.
    const clients = [...new Map(parts.map(({ client }) => [client?.id, client?.name ?? ""])).values()], people = [...new Set(parts.flatMap(({ items }) => (items ?? []).flatMap(({ who }) => who.map(({ name }) => name))))];
    if (one.operation === "mail.reply@1" && (all !== 1 || !words(one.subject)) || (message || letter) && all !== 1 || one.operation === "mail.write@1" && !letter || letter && letter.why !== "client" && !words(one.subject)) invalid();
    const leaves = one.leaves ? clean(one.leaves) : null, disabled = waits && one.disabled === true, reply = parts[0].reply, subject = words(one.subject) ? drawn(one.subject) : null;
    const own = wordsIn(one.words, waits, parts, subject), due = parts[0].items?.[0].due ?? null;
    const list = { id: one.id, at: one.at, state: one.state, seen: one.seen ?? null, yes: one.yes_at ?? null, begins: running ? one.begins_at : null, operation: one.operation, for_you, subject, leaves, disabled, parts, all, made, good, words: own, waited: one.waited === true, changed: waits && one.changed === true };
    const named = (mine) => {
      const its = mine ? { ...list, subject: typeof mine.subject === "string" ? drawn(mine.subject) : subject, parts: [{ ...parts[0], text: lines(mine.text) }, ...parts.slice(1)] } : list;
      return { title: isWiped(list) ? T.wiped[letter ? "letter" : "reply"] : kind.title(its.subject, clients, all, people),
        context: message || letter ? lineFor(its) : (reply ? [lineFor(its), ...isWiped(list) ? [] : [arrivalInLine(reply.received_at, timeZone, now), reply.to]] : [waits ? kind.when?.(due && dayOf(due)) ?? kind.things(all) : kind.made(made, all), T.list(names)]).filter(Boolean).join(" · ") };
    };
    NAMES.set(list, named);
    return row("changes", one.id, good ? "notice" : "decision", { ...named(null), at: one.at, icon: kind.icon ?? "task", label: disabled ? T.off.label(leaves ?? kind.app) : waits && parts[0].question ? T.question.label(parts[0].question.from) : waits ? kind.label : running ? parts[0].answer?.denies ? T.refusing : T.running : kind.ends ? kind.ends[good ? "done" : cutOf(list)] ?? kind.ends.unknown : good ? T.over : T.half,
      ...(good ? { unread: true } : { waits: true }), ...(over ? { over } : {}), client: ids.size === 1 ? parts[0].client : null, actions: [waits ? "review" : "see"],
      proposal: { program: W.proposal.agent(programName(one.program, 60), one.verified === true) },
      ...(reply && !isWiped(list) ? { checked: kind.check[reply.check] } : {}),
      list });
  });
}

const SOON = 1500, CALM = 10_000, FIRST = 60_000;
/**
 * What its person does with the one in front, and following what is being done until it ends.
 * @param {object} o
 * @param {(url: string, body: object) => Promise<{ status: number, body: any }>} o.send
 * @param {{ find: (key: string) => object | null, rename: (key: string, words: object) => void, load: (id: string) => Promise<unknown>, finished: (key: string, what: string) => unknown, fresh: () => unknown, state: () => object }} o.home
 * @param {() => boolean} [o.away]  whether nobody is looking at the page
 * @param {ReturnType<typeof import("./unsent.js").createUnsent>} [o.unsent]  where what they correct is until they send it
 */
export function createChanges({ send, home, away = () => false, unsent = unsentHere(), wait = setTimeout, now = Date.now }) {
  const listeners = new Set(), busy = new Set(), problems = new Map(), tell = () => { for (const one of listeners) one(); };
  // What its person writes over the words of the agent, until they decide, in any page of theirs (unsent.js): `{ seen, text, subject }`, with what was on the screen
  // when they began, and `subject` only where it is corrected too. Whatever else changes meanwhile, reading the list again never brings back the words of the agent.
  // `moved`: that something did, and the page says it. With the very words of the agent nothing of theirs is there.
  const keyOf = list => "change:" + list.id, titled = list => Boolean(list.words || list.parts[0].letter), said = list => list.parts[0].text ?? "", back = new Map();
  const own = list => ownOf(unsent, list), rename = list => home.rename("changes:" + list.id, namedWith(list, unsent));
  const draft = list => own(list)?.text ?? said(list), subject = list => own(list)?.subject ?? list.subject, theirs = list => draft(list) !== said(list) || subject(list) !== list.subject;
  // Over what they were written. The ones of a yes that was taken back say when it was prepared (`at`); of others that do not say it, nobody knows, and that is another one.
  const over = list => { const one = own(list); return !one || !one.seen && one.at === list.at ? list.seen : one.seen ?? ""; };
  function keep(list, words) {
    const before = theirs(list), next = { seen: over(list), text: draft(list), ...(titled(list) ? { subject: subject(list) } : {}), ...words };
    unsent.set(keyOf(list), next.text === said(list) && (next.subject ?? list.subject) === list.subject ? null : JSON.stringify(next));
    back.delete(list.id);
    rename(list);
    // Whose they are is said under them, and it is the first letter that changes it.
    if (theirs(list) !== before) tell();
  }
  const edit = (list, text) => keep(list, { text }), retitle = (list, title) => keep(list, { subject: title });
  const moved = list => over(list) !== list.seen && theirs(list);
  /** The words of the agent again. Theirs are at hand until they write others or leave the page. */
  function restore(list) { const mine = unsent.get(keyOf(list)); unsent.set(keyOf(list), null); back.set(list.id, mine); rename(list); tell(); }
  function mineAgain(list) { unsent.set(keyOf(list), back.get(list.id)); back.delete(list.id); rename(list); tell(); }
  /** What is under the words before the yes: `mine`, that they are of this person and not of the agent; `failed`, that they are only in this page; `back`, that theirs can come back. */
  const whose = list => ({ mine: theirs(list), failed: unsent.failed(keyOf(list)), back: back.has(list.id) });
  let timer = null, since = 0, pending = new Set();
  const load = () => home.load("changes"), stateOf = (key) => home.find(key)?.list.state;
  /** Until it begins, its person can take the yes back. The page only shows it: who decides is the server. */
  const holds = ({ list }) => list.state === "approved" && Date.parse(list.begins) > now();
  /** The yes is for what is on the screen (`seen`). `choice`, what they answer (`answer`) to the question of the provider of their mailbox. Whatever is answered, or nothing, the list is read again, and that is what is shown. */
  async function decide({ key, id, list }, decision, choice = null) {
    if (busy.has(key)) return;
    busy.add(key); problems.delete(key); tell();
    try {
      const { reply, message, letter } = decision === "approve" ? list.parts[0] : {}, kind = message ? "message" : letter ? "letter" : reply ? "reply" : decision === "approve" && list.words ? "words" : null, text = kind && typed(draft(list));
      // With the words of the agent again, the server has to know that nothing of theirs is over them.
      if (kind) await unsent.ready(keyOf(list));
      const answer = await send(PROPOSALS, { id, decision, ...(decision === "approve" || decision === "answer" ? { seen: list.seen } : decision === "discard" ? { at: list.at } : {}), ...(decision === "answer" ? { choice } : {}), ...(kind ? { text } : {}), ...(letter || kind === "words" ? { subject: typed(subject(list)) } : {}), ...(message && callsIn(message, text).length ? { everybody: true } : {}) }).catch(() => null), good = answer?.status === 200;
      if (good) { unsent.gone(keyOf(list)); back.delete(list.id); }
      if (decision === "approve" || decision === "answer") {
        since = now();
        await load();
        // If the company has turned the program off, the list that has just been read says it.
        if (!good && stateOf(key) === "prepared" && !home.find(key).list.disabled) problems.set(key, kind && answer?.status === 400 ? kind : answer?.status === 409 ? (answer.body?.error?.code === "calls_everybody" ? "everybody" : "changed") : "unsent");
      } else if (decision === "undo") {
        await load();
        if (!good && stateOf(key) === "approved") problems.set(key, answer?.status === 409 ? "begun" : "unsent");
      } else if (decision === "discard" && answer?.status === 409) {
        // Their agent has changed it, and this no was for the one before: what there is now is shown.
        await load();
        if (stateOf(key) === "prepared") problems.set(key, "changed");
      } else if (good || answer?.status === 404) await home.finished(key, decision === "read" ? "seen" : good ? "proposalDiscarded" : "proposalGone");
      else problems.set(key, "unsent");
    } finally { busy.delete(key); tell(); }
  }
  /** A move can finish between reads, even while another change is running. Refresh the rest of Inicio when each one ends. */
  function follow() {
    const rows = home.state().sources.changes?.rows ?? [];
    const ended = rows.some(row => row.list.state === "ended" && pending.has(row.key));
    pending = new Set(rows.filter(row => row.list.state !== "ended").map(row => row.key));
    if (ended) home.fresh();
    if (timer || !rows.some(row => row.list.state === "approved")) return;
    since ||= now();
    timer = wait(async () => { if (!away()) await Promise.resolve(load()).catch(() => {}); timer = null; follow(); }, now() - since < FIRST ? SOON : CALM);
  }
  return { draft, edit, subject, retitle, moved, whose, restore, mineAgain, keep: list => unsent.again(keyOf(list)), decide, follow, holds, busy: (key) => busy.has(key), problem: (key) => problems.get(key) ?? null, again: tell, subscribe(one) { listeners.add(one); return () => listeners.delete(one); } };
}
