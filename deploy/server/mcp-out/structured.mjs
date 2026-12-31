// Structured answers of read-only operations. The card supplies paths, never code or prose to interpret.
import { UNSEEN } from "../mail-out/letter.mjs";
import { Failure } from "./failure.mjs";
import t from "./es.mjs";

const start = (text, most) => (text.length <= most ? text : text.slice(0, most).replace(/[\uD800-\uDBFF]$/, ""));
/** Without what is not seen or changes the order of what is read. `lines`: with its lines. */
export function cleaned(value, most, lines = false) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).toWellFormed().replace(/\r\n?/g, "\n").replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, (one) => (lines && one === "\n" ? one : " ")).replace(UNSEEN, "");
  const clean = (lines ? text : text.replace(/\s+/gu, " ")).trim();
  return clean ? { text: clean.length > most ? start(clean, most - 1) + "…" : clean, cut: clean.length > most } : null;
}
/** The field of an answer that the card names, with dots if it is inside another one. */
export const pick = (from, path) => path.split(".").reduce((at, name) => (at !== null && typeof at === "object" && Object.hasOwn(at, name) ? at[name] : undefined), from);
/** The day and the hour in the zone of the company, which the installer gives to each container. */
export const when = (ms) => { const at = new Date(ms), two = (n) => String(n).padStart(2, "0"); return { date: `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`, time: `${two(at.getHours())}:${two(at.getMinutes())}` }; };

const requireShape = (ok) => { if (!ok) throw new Failure("unreachable"); };
export const exactName = (text) => text.normalize("NFC").trim().toLowerCase();

/** A single equality on a field of the card. Only the literal is supplied by the person. */
export function findArgs({ equals }, where) {
  if (!equals) return {};
  const literal = where.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
  return { [equals.argument]: equals.field + " = '" + literal + "'" };
}

/** Local midnight to local midnight. A week containing a clock change need not last 168 hours. */
export function weekOf(now) {
  const first = new Date(now);
  first.setDate(first.getDate() - (first.getDay() + 6) % 7);
  const next = new Date(first);
  next.setDate(next.getDate() + 7);
  return { weekStart: when(first).date + "T00:00:00", weekEnd: when(next).date + "T00:00:00", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}

function checkAnswer(said) {
  requireShape(said && typeof said === "object" && !Array.isArray(said) && !Object.hasOwn(said, "error") && said.ok !== false);
}

/** Only the primary search cursor can be followed. Other signs of a partial result rule out an exact choice. */
export function structuredList(said, how) {
  checkAnswer(said);
  requireShape(typeof how.more === "string");
  const rows = pick(said, how.list), cursor = pick(said, how.more);
  requireShape(Array.isArray(rows));
  if (how.next) requireShape(cursor === undefined || typeof cursor === "string" && cursor.length <= 4096);
  const marks = [cursor, ...(how.incomplete ?? []).map(path => pick(said, path))];
  requireShape(marks.every(value => value === undefined || typeof value === "boolean" || typeof value === "string"));
  const next = how.next && cursor && !marks.slice(1).some(Boolean) ? cursor : null;
  return { rows, more: marks.some(Boolean), next };
}

function documentOf(said, how, fields, name, place) {
  checkAnswer(said);
  const value = pick(said, how.document), id = how.id && pick(said, how.id);
  requireShape(typeof value === "string" && how.title && pick(said, how.title) === name && (id === undefined || id === place?.id));
  if (how.unsupported) requireShape([false, undefined].includes(pick(said, how.unsupported)));
  const text = cleaned(value, fields.text.maxLength, true), more = how.more && pick(said, how.more);
  requireShape(more === undefined || typeof more === "boolean");
  const cut = text?.cut || more;
  const note = [place?.shared && t.shared, cut ? t.cut : text ? null : t.empty].filter(Boolean).join(" ") || null;
  return { status: cut ? "incomplete" : "complete", items: [{ where: name, text: text?.text ?? null, note }] };
}

const day = (value) => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
function timestamp(value) {
  requireShape(typeof value === "string" && day(value.slice(0, 10)) && /^.{10}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)$/.test(value));
  const ms = Date.parse(value);
  requireShape(Number.isFinite(ms));
  return ms;
}
function offset(minutes) {
  const absolute = Math.abs(minutes), two = n => String(n).padStart(2, "0");
  return (minutes > 0 ? "-" : "+") + two(Math.floor(absolute / 60)) + ":" + two(absolute % 60);
}
function eventOf(row, week, range, cancelled) {
  const date = pick(row, week.date), endDate = pick(row, week.endDate), time = pick(row, week.time), endTime = pick(row, week.endTime);
  if (cancelled && [date, endDate, time, endTime].every(value => value === undefined)) return null;
  if (date !== undefined || endDate !== undefined) {
    requireShape(day(date) && day(endDate) && date < endDate && time === undefined && endTime === undefined);
    if (date >= range.weekEnd.slice(0, 10) || endDate <= range.weekStart.slice(0, 10)) return null;
    return { date, time: null, endDate, endTime: null };
  }
  const start = timestamp(time), end = timestamp(endTime);
  requireShape(start <= end);
  const first = Date.parse(range.weekStart);
  if (start >= Date.parse(range.weekEnd) || (start === end ? start < first : end <= first)) return null;
  const from = new Date(start).getTimezoneOffset(), to = new Date(end).getTimezoneOffset();
  return { ...when(start), endDate: when(end).date, endTime: when(end).time, note: from !== to && t.clock(offset(from), offset(to)) };
}

function columnsOf(row, columns, fields) {
  requireShape(row && typeof row === "object" && !Array.isArray(row));
  const item = { note: null };
  for (const [name, { from, type, equals }] of Object.entries(columns)) {
    const value = pick(row, from), spec = fields[name];
    if (value === null && spec.nullable) { item[name] = null; continue; }
    requireShape(typeof value === "string" && (equals === undefined || value === equals));
    if (type === "text") {
      const text = cleaned(value, spec.maxLength, true);
      requireShape(text);
      item[name] = text.text;
      if (text.cut) item.note = t.cut;
    } else {
      // Never round, localize, convert through a floating-point number or truncate an amount.
      requireShape(value.length <= spec.maxLength && (type === "date" ? day(value) : /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)));
      item[name] = value;
    }
  }
  return item;
}

/** Validate every row before applying a limit. Nobody receives a plausible partial answer to a malformed list. */
export function structured(said, { mcp: { read }, output: { fields, maxItems } }, name, range, place) {
  if (read.document) return documentOf(said, read, fields, name, place);
  const { rows, more } = structuredList(said, read);
  const items = [], seen = new Set();
  let partial = false;
  for (const row of rows) {
    if (read.columns) {
      const item = columnsOf(row, read.columns, fields);
      if (read.unique) {
        const key = item[read.unique];
        requireShape(key === pick(row, read.columns[read.unique].from) && !seen.has(key));
        seen.add(key);
      }
      if (item.note) partial = true;
      items.push(item);
      continue;
    }
    const cancelled = read.cancelled && pick(row, read.fields.status) === read.cancelled;
    const event = eventOf(row, read.week, range, cancelled), outside = {};
    if (cancelled && !event) continue;
    let cut = false;
    for (const [key, path] of Object.entries(read.fields)) {
      const value = pick(row, path), spec = fields[key];
      requireShape(typeof value === "string" || spec.nullable && value == null);
      const text = cleaned(value, spec.maxLength, true);
      requireShape(text || spec.nullable);
      outside[key] = text?.text ?? null;
      cut ||= text?.cut;
    }
    if (!event) continue;
    if (cut) partial = true;
    const note = [cancelled && t.cancelled, !event.time && t.allDay, event.note, cut && t.cut].filter(Boolean).join(" ") || null;
    items.push({ ...event, where: name, note, ...outside });
  }
  return { status: more || items.length > maxItems || partial ? "incomplete" : "complete", items: items.slice(0, maxItems) };
}
