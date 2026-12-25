// OikSys frame v1 · what «Te toca hoy» says, decided from the answer of GET /api/sections/plan (nexo-plan.v1).
// Same rules as today's Inicio (dailyPlan in /shell.js): at most seven actions in the order the BFF gives,
// Jev and offers only for who sees Paid Media, and the sources that did not answer are named. Those seven are
// then grouped by urgency, from the date each one already brings; only a deadline makes one late. No DOM here.
import { displayDate, displayRelativeDate } from "../../display-dates.js";

const SOURCE_OF = { hoy: "hoy", "hoy-jev": "jev", paid: "ofertas", recepcion: "recepcion" };
const MAX = 7;
// Sources Plane still lists in the plan but no longer serves: never named as missing.
const RETIRED = ["jev"];
// The sources whose date is the day something arrived, not a deadline: what came in before today is today's work.
const ARRIVED = ["recepcion", "jev"];

// A link of the plan is a path inside the person's workspace of the installation's Plane; anything else is no link.
export function planeLink(value, { plane, workspace }) {
  if (!plane || !workspace || typeof value !== "string" || value.includes("\\")) return null;
  const root = "/" + encodeURIComponent(workspace) + "/";
  if (!value.startsWith(root)) return null;
  let url, origin;
  try { origin = new URL(plane).origin; url = new URL(value, origin); } catch { return null; }
  return url.origin === origin && url.pathname.startsWith(root) ? url.href : null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// A day or an instant written inside a reason, as the sources write them (2026-06-23, 2026-11-09T10:15:32.873607+00:00).
const STAMP = /\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?(?![\d:])/g;

/**
 * A reason as a person reads it: every day or instant inside it in the same form as the row's own date
 * (23 jun 2026; 9 nov 2026, 11:15), in the plan's zone. What does not read as a date stays as it came.
 * @param {string} text
 * @param {{ timeZone?: string }} [o]
 */
export function readableReason(text, { timeZone } = {}) {
  // An unknown zone makes Intl throw: as urgencyOf does, read the instant in the browser's zone then, and leave what
  // cannot be read as it came, so that one reason never takes the whole list down.
  const read = (stamp, zone) => { try { return displayDate(stamp, zone ? { timeZone: zone } : {}); } catch { return ""; } };
  return text.replace(STAMP, (stamp) => read(stamp, timeZone) || (timeZone && read(stamp)) || stamp);
}
/** The groups of «Te toca hoy», from what cannot wait to what can. */
export const URGENCY = ["late", "today", "week", "later", "undated"];

/**
 * How urgent a date is: before today, today, up to this week's Sunday, after it, or no date at all. A day is
 * compared as a day; an instant, by its day in `timeZone` (the plan's own zone; the browser's without one).
 * @param {unknown} value  an item's date: YYYY-MM-DD or an instant
 * @param {{ today?: string, now?: Date, timeZone?: string }} [o]  `today` (YYYY-MM-DD) wins over `now`
 */
export function urgencyOf(value, { today, now = new Date(), timeZone } = {}) {
  if (!displayDate(value)) return "undated";
  let format;
  const options = { year: "numeric", month: "2-digit", day: "2-digit" };
  try { format = new Intl.DateTimeFormat("sv-SE", { ...options, ...(timeZone ? { timeZone } : {}) }); } catch { format = new Intl.DateTimeFormat("sv-SE", options); }
  const day = DAY.test(value) ? value : format.format(new Date(value)), first = DAY.test(today) ? today : format.format(now);
  if (day < first) return "late";
  if (day === first) return "today";
  const noon = Date.parse(first + "T12:00:00Z"), sunday = new Date(noon + ((7 - new Date(noon).getUTCDay()) % 7) * 86400_000).toISOString().slice(0, 10);
  return day <= sunday ? "week" : "later";
}

/**
 * @param {object} value                 the answer of /api/sections/plan
 * @param {{ seesPaid: boolean, plane: string, workspace: string, now?: Date }} o
 * @returns {{ kind: "down" } | { kind: "ready", rows: object[], groups: { key: string, rows: object[] }[], missing: string[], partial: boolean, more: boolean }}
 *   rows may be empty: with nothing missing that means «all done», otherwise «nothing from the sources that answered».
 *   `groups` holds the same rows by urgency (URGENCY), each group in the order the BFF gave; an empty group is not there.
 */
export function workBlock(value, { seesPaid, plane, workspace, now = new Date() }) {
  if (value?.schema_version !== "nexo-plan.v1" || !Array.isArray(value.items) || value.state === "unavailable") return { kind: "down" };
  const allowed = (source) => !["jev", "ofertas"].includes(source) || seesPaid;
  const sources = Object.entries(value.sources ?? {}).filter(([source]) => allowed(source));
  // The plan says which day it is and in which zone (`day`, `timezone`): its dates are read against those.
  const when = { today: value.day, now, timeZone: typeof value.timezone === "string" ? value.timezone : undefined };
  const items = value.items.filter((item) => allowed(SOURCE_OF[item?.source?.section])).slice(0, MAX);
  const rows = items.map((item) => ({
    title: typeof item.title === "string" && item.title ? item.title : null,
    reason: typeof item.reason === "string" && item.reason ? readableReason(item.reason, { timeZone: when.timeZone }) : null,
    href: planeLink(item.href, { plane, workspace }),
    urgent: item.urgent === true,
    source: SOURCE_OF[item.source?.section] ?? null,
    shared: item.scope === "shared",
    date: displayDate(item.date) ? { iso: item.date, text: displayRelativeDate(item.date, { now }), full: displayDate(item.date) } : null,
  }));
  // Only a deadline (a piece's due date, an offer's last day) makes something late.
  const urgency = items.map((item) => { const key = urgencyOf(item.date, when); return key === "late" && ARRIVED.includes(SOURCE_OF[item.source?.section]) ? "today" : key; });
  const groups = URGENCY.map((key) => ({ key, rows: rows.filter((_, i) => urgency[i] === key) })).filter((group) => group.rows.length);
  // Jev's source in Plane is off since r1063 (Analysis has no face in Plane; Jev's alerts reach Inicio from Anuncios), so
  // Plane answers it «unavailable» every time: that is a retired source, not one that «no responde ahora» (#1396).
  return { kind: "ready", rows, groups, missing: sources.filter(([source, part]) => part?.state === "unavailable" && !RETIRED.includes(source)).map(([source]) => source),
    partial: sources.some(([, part]) => part?.state === "partial"), more: value.more === true };
}
