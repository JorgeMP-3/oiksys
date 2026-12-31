// OikSys frame v1 · the page of a client, from what each application says of it and from what Inicio has for whoever looks: what leads,
// the work, what comes next and what is left to do. No DOM here (tests/client-model.test.mjs): client-view.js draws it.
import { displayDate } from "../../display-dates.js";
import { namedDay, shortDay } from "./work-dates.js";
import T from "./es-client.js";
import { noteLinks } from "./note-links.js";

/** Only the last confirmation with this exact title counts, even when it supersedes a working link. */
export function folderOf(texts) {
  let latest = null;
  for (const note of texts) {
    const one = note.confirmed ? note : note.last_confirmed;
    if (one?.title === T.folder && one.confirmed?.by?.id && one.confirmed.at &&
        (!latest || one.confirmed.at >= latest.confirmed.at)) latest = one;
  }
  if (!latest?.text?.startsWith("https://")) return null;
  const { value } = noteLinks(latest.text).next();
  return value?.start === 0 ? value.href : null;
}

/** Where the tasks come from: the plan of the portal, or «Tareas» where it is installed. */
export const TASKS = new Set(["tasks", "app:plane-tasks"]);
const NEAR = new Set(["ayer", "hoy", "mañana"]);
/** The day of a moment, where the company is. */
export function dayOf(iso, timeZone) {
  const at = new Date(iso ?? NaN);
  return Number.isNaN(at.getTime()) ? "" : new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
const first = (name) => String(name ?? "").trim().split(/\s+/)[0];
/** How each of these people is called in a sentence: by their first name, or whole where two of them share it. */
export function callsOf(names) {
  const whole = new Map();
  for (const name of names) if (first(name)) whole.set(first(name), (whole.get(first(name)) ?? new Set()).add(name.trim()));
  return (name) => (whole.get(first(name))?.size === 1 ? first(name) : String(name ?? "").trim());
}
/** Inside a sentence: «ayer», «el 22 dic». */
export const onDay = (day, today) => { const said = shortDay(day, today); return !said || NEAR.has(said) ? said : "el " + shortDay(day, today).replace(/^\p{L}+$/u, () => namedDay(day, today).slice(3)); };
/** «Hace 20 minutos», and after an hour the day and the hour. `moment`: momentOf(). */
export function ago(iso, moment, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(iso ?? "")) / 60_000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return T.ago.now;
  const said = minutes < 60 ? T.ago.minutes(minutes) : moment(iso);
  return said && said[0].toUpperCase() + said.slice(1);
}

const isVisit = ({ hour, picture }) => Boolean(hour) && !picture;
/** How a piece is, in words: what was done, on its day; what waits, for when it is. */
export function lineOf({ state, done, due, since }, today, timeZone) {
  if (!done && due) return due < today ? T.piece.late(state, onDay(due, today)) : T.piece.due(state, namedDay(due, today));
  const day = onDay(dayOf(since, timeZone), today);
  return day ? T.piece.on(state, day) : state;
}

/**
 * @param {object} o
 * @param {{ key: string, place: "mine" | "arrived", title: string, label: string, due: string | null, late: boolean, urgent: boolean, href: string | null, row: object }[]} o.rows
 *   what Inicio has for this person about this client, in its order, each one with its whole row
 * @param {{ id: string, label: string, href: string, answer: object | null }[]} o.blocks  what each application says of the client
 * @param {string} o.today  the day of the company
 */
export function clientPage({ rows, blocks, today, timeZone }) {
  const pieces = [], visits = new Map(), more = [];
  for (const { id: app, label, href, answer } of blocks) {
    for (const item of answer?.work ?? []) {
      const key = `${app}:${item.id}`, one = { ...item, key, app: label, line: lineOf(item, today, timeZone) };
      isVisit(item) ? visits.set(key, one) : pieces.push(one);
    }
    if (answer?.more) more.push({ app: label, href, n: answer.more });
  }
  const mine = rows.filter(({ place }) => place === "mine"), waits = [], tasks = [];
  for (const one of mine) {
    const { row } = one;
    // What is known and nobody has confirmed is in this same page, with its button.
    if (one.href) continue;
    if (TASKS.has(row.source) && !row.from) tasks.push(one);
    else if (row.shows && isVisit(row.shows)) { if (!visits.has(one.key)) visits.set(one.key, { ...row.shows, key: one.key, due: row.due, href: row.href, done: false, app: row.label }); }
    else waits.push(one);
  }
  // What has a picture leads: it is seen, and it is decided about. If nothing has one, the first thing that waits, in words. Not a question that their own
  // agent has prepared: nobody has seen it, and large over the page it would be read as asked to them.
  const lead = waits.find(({ row }) => row.shows?.picture) ?? waits.find(({ row }) => !row.prepared) ?? null;
  const next = [...visits.values()].filter(({ done, due }) => !done && due).sort((a, b) => (a.due + a.hour < b.due + b.hour ? -1 : 1));
  // What waits and is in the wall is seen there, before the rest, with how it is in words.
  const waiting = new Set(waits.map(({ key }) => key)), drawn = new Set(pieces.map(({ key }) => key)), order = [...pieces.filter(({ key }) => waiting.has(key)), ...pieces.filter(({ key }) => !waiting.has(key))];
  // Its day or, if it is today, its hour, and what it is.
  const placed = (one) => ({ ...one, late: one.due < today, when: one.due === today ? one.hour : shortDay(one.due, today), said: one.due === today ? one.name : T.next.at(one.name, one.hour.replace(/^0/, "")) });
  return { lead, others: waits.filter((one) => one !== lead && !drawn.has(one.key)), arrived: rows.filter(({ place }) => place === "arrived"), tasks, more,
    // What leads is not said twice.
    pieces: order.filter(({ key }) => key !== lead?.key),
    next: next.map(placed),
    // One that somebody ended and was still to come: whoever looks for it reads who did it.
    off: [...visits.values()].filter(({ done, due, last }) => done && last && due >= today).slice(0, 1).map(placed),
    last: [...visits.values()].filter(({ done, due, last }) => done && due && !(last && due >= today)).sort((a, b) => (a.due + a.hour > b.due + b.hour ? -1 : 1)).map((one) => ({ ...one, said: T.next.last(one.name, onDay(one.due, today)) })) };
}

/** What Inicio says beside a thing, without the name of this client. What it puts together says there the names of all of them, which are not for here. */
const besides = ({ source, context, client }) => (["ads", "ready"].includes(source) ? "" : (context ?? "").split(" · ").filter((part) => part !== client?.name).join(" · "));
/** What leads, in words: its name with its day, and who asks for it. */
export function leadOf({ row, title, due, late }, today) {
  const shows = row.shows ?? null, name = shows?.name || title, person = shows?.person?.name ? shows.person : null, day = due && displayDate(due) ? (late ? onDay(due, today) : namedDay(due, today)) : "";
  return { name, title: !day ? name : late ? T.lead.late(name, day) : T.lead.due(name, day), picture: shows?.picture ?? null, person, since: shows?.since ?? row.at ?? null,
    asks: person && shows.asks ? T.lead.asks(callsOf([person.name])(person.name), shows.asks) : ((row.source === "requests" || !shows) && besides(row)) || (row.label ?? "") };
}

const fold = (letter) => letter.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase() || letter;
/** The words that are looked for, as they are compared: without accents or capitals. */
export const wordsOf = (text) => [...text.trim()].map(fold).join("").split(/\s+/).filter(Boolean);
/** Whether every word is in what is known. */
export const says = ({ title, text }, words) => { const all = [...`${title} ${text}`].map(fold).join(""); return words.every((word) => all.includes(word)); };
/** A text in parts, `[words, found]`, to mark in it what is looked for. */
export function marked(text, words) {
  const letters = [...text], folded = letters.map(fold), at = []; let line = "";
  for (const [i, one] of folded.entries()) { for (let n = 0; n < one.length; n++) at.push(i); line += one; }
  const on = new Set();
  for (const word of words) for (let from = line.indexOf(word); word && from >= 0; from = line.indexOf(word, from + word.length)) for (let n = from; n < from + word.length; n++) on.add(at[n]);
  const parts = [];
  for (const [i, letter] of letters.entries()) { const found = on.has(i), last = parts.at(-1); last && last[1] === found ? last[0] += letter : parts.push([letter, found]); }
  return parts;
}
