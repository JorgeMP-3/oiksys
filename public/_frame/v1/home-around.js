// OikSys frame v1 · what is around the one that leads in Inicio, without drawing it (home-beside.js does): where each hour of today
// goes, which clients come first and the one line under each. No DOM here (tests/home-around.test.mjs).
import I from "./es-home.js";
import { forDay, namedDay } from "./work-dates.js";

// The day of a company, and how many clients and pieces are in one look.
const FROM = 9, TO = 20;
export const FIVE = 5;
export const hoursOf = (text) => Number(text.slice(0, 2)) + Number(text.slice(3, 5)) / 60;
/** Where each hour of today goes, from 0 to 100, and in which line: two that are close do not cover each other. */
export function rulerOf(rows, now, gap = 24) {
  const all = rows.map((row) => ({ row, at: hoursOf(row.shows.hour) })).sort((a, b) => a.at - b.at), from = Math.min(FROM, ...all.map(({ at }) => Math.floor(at))), to = Math.max(TO, ...all.map(({ at }) => Math.ceil(at))), place = (at) => Math.round((at - from) / (to - from) * 1000) / 10;
  const ends = [], events = all.map(({ row, at }) => { const left = Math.min(place(at), 100 - gap), found = ends.findIndex((end) => left >= end), lane = found < 0 ? ends.length : found; ends[lane] = left + gap; return { row, at: place(at), left, lane }; });
  return { hours: Array.from({ length: to - from + 1 }, (_, i) => ({ hour: from + i, at: place(from + i) })), events, lanes: ends.length, now: now >= from && now <= to ? place(now) : null, past: Math.min(100, Math.max(0, place(now))),
    // The hour under its mark, when nothing is written there.
    says: now >= from && now <= to && !events.some(({ left, lane }) => !lane && place(now) > left - 5 && place(now) < left + gap) };
}

/**
 * The clients that come first: whoever has something now, in the order of Inicio, and then the rest as they came.
 * @param {{ id: string, name: string }[]} clients
 */
export function firstClients(clients, rows, many = FIVE) {
  const now = [...new Set(rows.map(({ client }) => client?.id).filter(Boolean))].flatMap((id) => clients.find((one) => one.id === id) ?? []);
  return [...now, ...clients.filter((one) => !now.includes(one))].slice(0, many);
}
/** Count the same rows as Inicio. Only a client with nothing waiting gives the appointment instead. */
export function lineOfClient({ rows, today, works }) {
  const waiting = rows.filter((one) => one.pending), [one] = waiting;
  if (waiting.length === 1 && one.urgency === "late" && !one.shows?.picture) return I.has.late(forDay(one.due, one.today));
  if (waiting.length) return waiting.every((row) => row.shows?.picture) ? I.has.piece(waiting.length) : I.has.other(waiting.length);
  const dated = rows.find((row) => row.shows?.hour && row.due >= row.today);
  if (dated) return I.has.date(namedDay(dated.due, today), dated.shows.hour);
  return works === "none" ? I.has.nothing : "";
}
