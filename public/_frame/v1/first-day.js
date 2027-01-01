// OikSys frame v1 · somebody's first days, without drawing them (first-day-view.js does): which clients they were given and what is the last
// of each, who works with them there and what they have just done, and what was last confirmed. No DOM here (tests/first-day.test.mjs).
//
// Nothing is made up: everything is a sentence about something that OikSys, or an application, keeps with who did it and when.
import I from "./es-home.js";
import T from "./es-first-day.js";
import { firstClients } from "./home-around.js";
import { asksToRepair, flat, notedBy } from "./home-model.js";
import { isCompany } from "./known-topics.js";
import { agoMoment, forDay } from "./work-dates.js";

/** How many clients, people and facts are in one look. */
export const CLIENTS = 4, PEOPLE = 4, FACTS = 3;
// Beyond a week, when somebody did something says nothing of today.
const RECENT = 7 * 86_400_000;
export const firstName = (name) => (name ?? "").trim().split(/\s+/)[0];
const dayIn = (at, timeZone) => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date(at));
/** The day of something past, after a verb: «hoy», «ayer», «el 28 de diciembre». */
export function onDay(at, now, timeZone) {
  const day = dayIn(at, timeZone), today = dayIn(now, timeZone), days = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  return days <= 0 ? "hoy" : days === 1 ? "ayer" : "el " + new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "UTC", ...(day.slice(0, 4) !== today.slice(0, 4) && days > 60 ? { year: "numeric" } : {}) }).format(new Date(day + "T12:00:00Z"));
}

/** The answer of `my-arrival`, or null when they are not new. One that is not understood is not believed by halves. */
export function arrivalOf(body) {
  if (body?.schema_version !== "oiksys.bff-my-arrival.v1") throw new Error("invalid_arrival");
  const one = body.arrival;
  if (one === null) return null;
  if (!Array.isArray(one?.given)) throw new Error("invalid_arrival");
  const before = one.before_clients;
  if (before !== undefined && (!Array.isArray(before?.givers) || before.givers.some(name => typeof name !== "string") || typeof before.sent !== "boolean")) throw new Error("invalid_arrival");
  return { invited: one.invited, ask: one.ask, before, given: new Map(one.given.map(({ client, by }) => [client, by])) };
}

/** What the company knows of itself is in the same list, and nobody was given it as a client. */
export const givenOf = (clients) => (clients ?? []).filter(({ name }) => !isCompany(name));
/** The welcome leads only while nothing waits for this person. Connecting an application can wait beside it. */
export function calmFor(lists, person, beyond, later = []) {
  return flat(lists, "mine").every(asksToRepair) && !lists.withdrawn.length && !later.length && !beyond && [...lists.coming, ...lists.past].every((row) => notedBy(row, person));
}
/** The ones in large: whoever has something today goes first. */
export const inFront = (clients, rows) => firstClients(clients, rows, CLIENTS);
/** «Marta te ha dado cuatro clientes», when it was one person who gave all of them. */
export function titleOf(clients, given) {
  const by = clients.map(({ id }) => given.get(id)), one = by[0] && by.every((each) => each?.id === by[0].id) ? firstName(by[0].name) : "";
  return T.title(clients.length, one);
}

/** What somebody did with a piece, by how it is: an application says who did what its state says. Null when that cannot be told. */
const didOf = ({ state, done }) => (/^aprobad/i.test(state) ? "approved" : /^cambio/i.test(state) ? "change" : done ? null : "up");
/** The last thing of a client that can be seen, or null. */
export const lastPiece = (works) => works.filter((one) => one.picture).sort((a, b) => (Date.parse(b.since) || 0) - (Date.parse(a.since) || 0))[0] ?? null;
const appointment = (rows, id, clock) => rows.filter((row) => row.client?.id === id && row.shows?.hour >= clock).sort((a, b) => a.shows.hour.localeCompare(b.shows.hour))[0];

/**
 * The line under a client, the first of these that is true: its appointment of today, the day of its piece, who approved it, how it is.
 * @param {{ id: string, today: object[], piece: object | null, whole: boolean, now: Date, clock: string, day: string, timeZone: string }} o  `today`: the appointments of the day, `whole`: Campañas confirmed there are no pieces for this client
 */
export function lineOf({ id, today, piece, whole, now, clock, day, timeZone }) {
  const date = appointment(today, id, clock);
  if (date) return I.has.date("hoy", date.shows.hour);
  if (!piece) return whole ? I.has.nothing : "";
  if (!piece.done && piece.due && piece.due >= day) return T.piece(forDay(piece.due, day));
  if (!piece.since) return piece.state;
  const when = onDay(piece.since, now, timeZone);
  return didOf(piece) === "approved" && piece.person?.name ? T.approved(firstName(piece.person.name), when) : I.was(piece.state, when);
}

/**
 * Who works with them on those clients: of each one, the appointment that they noted for today, or the last thing that they did. Whoever gives
 * access goes last, and says that.
 * @param {{ clients: object[], today: object[], works: Map<string, object[]>, texts: Map<string, object[]>, ask: { id?: string, name: string } | null, here: (person: object) => boolean, askable: object[], me: string, now: Date, clock: string, timeZone: string }} o
 *   `here`: whether it is known that somebody is still in the company, `askable`: whom they can ask about those clients
 */
export function teamOf({ clients, today, works, texts, ask, here, askable, me, now, clock, timeZone }) {
  const found = new Map(), mine = new Set(clients.map(({ id }) => id));
  const add = (person, one) => { if (!person?.name || !person.id || person.id === me || person.id === ask?.id || !here(person)) return; const before = found.get(person.id); if (!before || one.at > before.at) found.set(person.id, { person, ...one }); };
  const ago = (at) => { if (now - at > RECENT) return ""; const said = agoMoment(new Date(at).toISOString(), now, timeZone); return said === "ahora mismo" ? "now" : said; };
  const deed = (person, did, name, since, client, text = null) => { const at = Date.parse(since); if (did && at <= +now + 60_000) add(person, { at, client, text, line: T.did(did, name, ago(at)) }); };
  // Today's come first, and the nearest one before the others.
  for (const row of today) if (mine.has(row.client?.id) && row.shows.hour >= clock) add(row.shows.person, { at: Infinity, hour: row.shows.hour, client: row.client.id, text: null, line: T.date(row.shows.hour, row.shows.name || row.title) });
  for (const { id } of clients) {
    for (const one of works.get(id) ?? []) deed(one.person, didOf(one), one.name, one.since, id);
    for (const one of texts.get(id) ?? []) { deed(one.wrote, "wrote", one.title, one.wrote.at, id, one); deed(one.by, "confirmed", one.title, one.at, id, one); }
  }
  const order = [...found.values()].sort((a, b) => (a.hour && b.hour ? a.hour.localeCompare(b.hour) : b.at === a.at ? 0 : b.at > a.at ? 1 : -1)), many = PEOPLE - (ask ? 1 : 0), rows = order.slice(0, many);
  for (const person of askable) if (rows.length < many && person.id !== me && person.id !== ask?.id && !rows.some((one) => one.person.id === person.id)) rows.push({ person, client: null, text: null, line: T.askable });
  return [...rows, ...(ask ? [{ person: ask, client: null, text: null, line: T.gives }] : [])];
}

/** The texts of a client as they were last confirmed, with who wrote them. What was changed after it and nobody has confirmed is not what is known. */
export function confirmedOf(body) {
  const who = (one) => ({ id: one?.id ?? null, name: one?.display_name ?? "" });
  return (Array.isArray(body?.texts) ? body.texts : []).flatMap((text) => {
    const one = text.confirmed ? text : text.last_confirmed;
    return one?.confirmed?.at ? [{ id: text.id, version: one.version, title: one.title, text: one.text, by: who(one.confirmed.by), at: one.confirmed.at, wrote: { ...who(one.written_by), at: one.written_at } }] : [];
  });
}
/** The last thing known of each client, and then whatever else was confirmed last, until there are enough. */
export function factsOf(clients, texts, many = FACTS) {
  const newest = (some) => [...some].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)), all = clients.flatMap((client) => (texts.get(client.id) ?? []).map((one) => ({ ...one, client })));
  const each = newest(clients.flatMap(({ id }) => newest(all.filter((one) => one.client.id === id))[0] ?? [])), rest = newest(all.filter((one) => !each.includes(one)));
  return newest([...each, ...rest].slice(0, many));
}
