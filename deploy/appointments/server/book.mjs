// What is kept of each appointment and what the portal shows of them. Who may see or change one is asked before (index.mjs).
import t from "./es.mjs";

const DAY = /^20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, CLIENT = /^cl_[A-Za-z0-9]{1,60}$/;
export const addDays = (day, n) => new Date(Date.parse(day + "T12:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
const real = day => DAY.test(day) && addDays(day, 0) === day;
/** Whether the clock of the company passes by that minute: when it goes forward, an hour of that day is not there. */
function onClock(day, time) {
  if (!real(day) || !TIME.test(time)) return false;
  const at = new Date(`${day}T${time}:00`);
  return localDay(at) === day && at.toTimeString().slice(0, 5) === time;
}
/** Today where the company is: the installer sets TZ to its zone. */
export const localDay = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const short = day => new Date(day + "T12:00:00Z").toLocaleDateString("es-ES", { timeZone: "UTC", day: "numeric", month: "short" });

/** As it is looked for: small letters without accents. */
export const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** How many appointments a search gets. */
export const FOUND = 10;

const WEEK = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const MAX_SLOTS = 200;
// Start with the company's calendar date. Counting calendar days in UTC avoids losing a day at a clock change.
function dates(input, today) {
  const { period, from_date: from, to_date: to } = input;
  if (Object.keys(input).length === 2 && real(from) && real(to) && from <= to) return [from, to];
  if (Object.keys(input).length === 1 && period) {
    const weekday = (new Date(today).getUTCDay() + 6) % 7;
    if (period === "week") return [addDays(today, -weekday), addDays(today, 6 - weekday)];
    if (period === "today") return [today, today];
    if (period === "tomorrow" || WEEK.includes(period)) {
      const date = addDays(today, period === "tomorrow" ? 1 : (WEEK.indexOf(period) - weekday + 7) % 7);
      return [date, date];
    }
  }
  throw new Refused(422, "invalid_request");
}

/**
 * The clients of `reads`, together the ones with the same words left to look for in what is written: everything of a client that is called as a
 * word has that word already. Each word once.
 */
function byWords(reads, words) {
  const groups = new Map();
  for (const client of reads) {
    const left = [...new Set(words.filter(({ clients }) => !clients.has(client)).map(({ word }) => word))], key = JSON.stringify(left);
    if (!groups.has(key)) groups.set(key, { left, clients: [] });
    groups.get(key).clients.push(client);
  }
  return [...groups.values()];
}

/** What somebody asked for is not right (422), is no longer there (404), has changed meanwhile (409) or was cancelled (410). */
export class Refused extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

export function book(db, { retention, day = localDay, now = Date.now }) {
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS visits (id TEXT PRIMARY KEY, client TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL,
      reason TEXT NOT NULL, made_by TEXT NOT NULL, made_at INTEGER NOT NULL, arrived_by TEXT, revision INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS visits_by_day ON visits (date, time);
    CREATE TABLE IF NOT EXISTS cancelled (id TEXT PRIMARY KEY, date TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS approved_moves (part TEXT PRIMARY KEY, person TEXT NOT NULL, visit TEXT NOT NULL, at INTEGER NOT NULL)`);
  // Who moved one the last time and who cancelled it, and when. It is not known of what was changed before 1.9.0, and nothing is made up.
  // Only new columns, that may be empty: the version before opens this file too. `moved_to` is where it was left: if that version moves it again, who did it is not known.
  for (const [table, more] of [["visits", ["moved_by TEXT", "moved_at INTEGER", "moved_to TEXT"]], ["cancelled", ["client TEXT", "time TEXT", "reason TEXT", "cancelled_by TEXT", "cancelled_at INTEGER"]]]) {
    const there = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(({ name }) => name));
    for (const column of more) if (!there.has(column.split(" ")[0])) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column}`);
  }
  // `folded`: the reason as it is looked for. A version of before 1.7.1 opens this file, and what it notes has none until this one is back.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('visits') WHERE name = 'folded'").get()) db.exec("ALTER TABLE visits ADD COLUMN folded TEXT");
  db.exec(`CREATE INDEX IF NOT EXISTS visits_by_client ON visits (client, date, time);
    CREATE INDEX IF NOT EXISTS visits_to_fold ON visits (id) WHERE folded IS NULL`);
  db.function("plain", { deterministic: true }, plain);
  const toFold = db.prepare("SELECT 1 FROM visits WHERE folded IS NULL LIMIT 1"), fold = db.prepare("UPDATE visits SET folded = plain(reason) WHERE folded IS NULL");
  const foldAll = () => { if (toFold.get()) fold.run(); };
  foldAll();
  const one = db.prepare("SELECT * FROM visits WHERE id = ?"), wasCancelled = db.prepare("SELECT 1 FROM cancelled WHERE id = ?");
  const between = db.prepare("SELECT * FROM visits WHERE date >= ? AND date <= ? ORDER BY date, time, id");
  const times = db.prepare(`SELECT client, date, time FROM visits WHERE date BETWEEN ? AND ?
    AND client IN (SELECT value FROM json_each(?)) ORDER BY date, time, id LIMIT ?`);
  const off = db.prepare("SELECT * FROM cancelled WHERE date >= ? AND date <= ? AND cancelled_by IS NOT NULL ORDER BY date, time, id");
  const offOf = db.prepare("SELECT * FROM cancelled WHERE client = ? AND cancelled_by IS NOT NULL ORDER BY cancelled_at DESC, id"), offOne = db.prepare("SELECT * FROM cancelled WHERE id = ? AND cancelled_by IS NOT NULL");
  const ofClient = db.prepare("SELECT * FROM visits WHERE client = ? ORDER BY date, time, id");
  const occupied = db.prepare("SELECT id, client FROM visits WHERE date = ? AND time = ?");
  // `approved_moves` has the receipt of everything that was approved, also of what was made: the version before 1.10.0 has this name and opens this file.
  const written = db.prepare("SELECT 1 FROM approved_moves WHERE part = ? AND person = ?"), write = db.prepare("INSERT INTO approved_moves VALUES (?, ?, ?, ?)");
  const receipt = (part, person) => Boolean(written.get(part, person));
  /** What a person approved and its receipt, or neither: `change` does it and gives which appointment it is. The receipt survives whatever is done with it later, so asking again writes nothing. */
  function once(part, person, change) {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!receipt(part, person)) write.run(part, person, change(), now());
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  const beginning = ({ id }) => id.slice(0, 8);
  /** Which ones are at that time, for the seal. The beginning of each identifier is enough, and two hundred fit in what the portal keeps: with more, one is missing and it stops. `busy` alone is what the version before reads. */
  const clash = (there) => (there.length ? { busy: true, others: there.slice(0, 200).map(beginning) } : { busy: false });
  /** Citas allows simultaneous appointments. Only accept the ones that were there when the person was told: another one, also of a yes of a moment ago, stops it. A seal without `others` is of the version before. */
  function stillAsSeen({ change, busy, others }) {
    if (!clock().ahead(change)) throw new Refused(409, "past_slot");
    const there = occupied.all(change.date, change.time);
    if (busy === true ? others && there.some((visit) => !others.includes(beginning(visit))) : there.length) throw new Refused(409, "slot_taken");
  }
  const work = (items) => ({ schema_version: "oiksys-work.v1", items });
  const known = (id, revision) => {
    const visit = one.get(String(id));
    if (!visit) throw new Refused(404, "not_found");
    if (visit.revision !== revision) throw new Refused(409, "version_conflict");
    return visit;
  };
  const mayUndo = (visit, person) => !visit.arrived_by || visit.arrived_by === person;
  // The client page, its link and the agent use the same local minute. An unmarked slot is not proof of arrival.
  function clock() {
    const current = new Date(now()), today = day(current), time = current.toTimeString().slice(0, 5);
    return { today, time, ahead: v => v.date > today || (v.date === today && v.time > time) };
  }
  function schedule(client) {
    const { today, ahead } = clock(), visits = ofClient.all(client);
    return { today, next: visits.find(v => !v.arrived_by && ahead(v)), last: visits.findLast(v => v.arrived_by),
      unmarked: visits.findLast(v => !v.arrived_by && !ahead(v)), latest: visits.at(-1) };
  }
  const mover = ({ moved_by, moved_to, date, time }) => (moved_to === date + time ? moved_by : null);
  /** Who did the last thing with it, and when it was where the company is. */
  const did = (by, at) => { if (!by) return null; const on = new Date(at); return { by, date: day(on), time: on.toTimeString().slice(0, 5) }; };
  /** The same, as the portal says it, that writes the name. */
  const last = (text, by, at) => (by ? { last: { person: { id: by }, did: text, at: new Date(at).toISOString() } } : {});
  /** As the portal draws it (docs/contracts/oiksys-work-v1.md): its hour, and who noted it. The title says the hour too, for a portal of before. */
  const seen = (visit) => ({ id: visit.id, title: t.row(visit.time, visit.reason), due: visit.date, time: visit.time, person: { id: visit.made_by } });
  return {
    today: day,
    // Same local minute and ordering as schedule(). No reasons leave the book.
    nextFor(clients) {
      const { today, time } = clock();
      return db.prepare(`SELECT client, date, time FROM (
        SELECT client, date, time, row_number() OVER (PARTITION BY client ORDER BY date, time, id) AS position
        FROM visits WHERE client IN (SELECT value FROM json_each(?)) AND arrived_by IS NULL
          AND (date > ? OR (date = ? AND time > ?))
      ) WHERE position = 1 ORDER BY client`).all(JSON.stringify(clients), today, today, time)
        .map(({ client, date, time }) => ({ client: { id: client }, date, time }));
    },
    next(client) {
      const visit = schedule(client).next;
      return visit ? { date: visit.date, time: visit.time } : null;
    },
    // Apply the bound only after selecting the permitted clients, including the row that tells us there are more.
    times(clients, input) {
      const [from, to] = dates(input, clock().today);
      const rows = times.all(from, to, JSON.stringify(clients), MAX_SLOTS + 1);
      return { status: rows.length > MAX_SLOTS ? "incomplete" : "complete",
        items: rows.slice(0, MAX_SLOTS).map(({ client, date, time }) => ({ client: { id: client }, date, time })) };
    },
    find: (id) => one.get(String(id)) ?? null,
    /** One that was cancelled, to open the week where it was: only its client and its day. */
    cancelledOne(id) { const visit = offOne.get(String(id)); return visit ? { id: visit.id, client: visit.client, date: visit.date } : null; },
    ofClient(client) { const { next, latest } = schedule(client); return next ?? latest ?? null; },
    forget() {
      const last = addDays(day(), -retention);
      db.prepare("DELETE FROM approved_moves WHERE at < ?").run(now() - retention * 86400_000);
      db.prepare("DELETE FROM cancelled WHERE date < ?").run(last);
      return db.prepare("DELETE FROM visits WHERE date < ?").run(last).changes;
    },
    /** `reads`: the clients whose appointments this person sees; `can`: the ones they change, by action. `now`: the hour in the company. */
    list({ from, days = 7, reads, can, person }) {
      if (!real(from) || !Number.isInteger(days) || days < 1 || days > 31) throw new Refused(422, "invalid_request");
      const today = day();
      return { today, now: clock().time, from, days, items: between.all(from, addDays(from, days - 1)).filter(({ client }) => reads.has(client)).map((visit) => ({
        id: visit.id, client: visit.client, date: visit.date, time: visit.time, reason: visit.reason, revision: visit.revision, arrived: Boolean(visit.arrived_by), by: visit.made_by, moved: did(mover(visit), visit.moved_at),
        can: [...(can.arrive.has(visit.client) && visit.date === today && mayUndo(visit, person) ? ["llegada"] : []), ...(can.edit.has(visit.client) ? ["editar"] : [])] })),
        cancelled: off.all(from, addDays(from, days - 1)).filter(({ client }) => reads.has(client)).map((visit) => ({ id: visit.id, client: visit.client, date: visit.date, time: visit.time, reason: visit.reason, cancelled: did(visit.cancelled_by, visit.cancelled_at) })) };
    },
    /** The browser names each new one, so asking twice for the same makes one, and none once somebody has cancelled it. */
    make({ id, client, date, time, reason }, person) {
      const text = typeof reason === "string" ? reason.trim() : "";
      if (!UUID.test(id ?? "") || !CLIENT.test(client ?? "") || !onClock(date ?? "", time ?? "") || !text || text.length > 120) throw new Refused(422, "invalid_request");
      if (wasCancelled.get(id)) throw new Refused(410, "cancelled");
      const before = one.get(id);
      if (before && (before.made_by !== person || before.client !== client || before.date !== date || before.time !== time || before.reason !== text)) throw new Refused(409, "version_conflict");
      if (!before) db.prepare("INSERT INTO visits (id, client, date, time, reason, made_by, made_at, folded) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, client, date, time, text, person, now(), plain(text));
      return { id };
    },
    /** It stays as it was, with who cancelled it: whoever sees that client reads it in its day, and whoever noted it may still be asking again. */
    cancel({ id, revision }, person = null) {
      const { date, arrived_by, client, time, reason } = known(id, revision);
      if (arrived_by) throw new Refused(409, "version_conflict");
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("INSERT INTO cancelled (id, date, client, time, reason, cancelled_by, cancelled_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, date, client, time, reason, person, now());
        db.prepare("DELETE FROM visits WHERE id = ?").run(id);
        db.exec("COMMIT");
      } catch (error) { db.exec("ROLLBACK"); throw error; }
      return {};
    },
    /** Another day or another time. Asking twice for the same change makes it once. */
    move({ id, revision, date, time }, person = null) {
      if (!onClock(date ?? "", time ?? "") || !Number.isSafeInteger(revision)) throw new Refused(422, "invalid_request");
      const there = one.get(String(id));
      if (there?.revision === revision + 1 && there.date === date && there.time === time) return { revision: there.revision };
      if (known(id, revision).arrived_by) throw new Refused(409, "version_conflict");
      db.prepare("UPDATE visits SET date = ?, time = ?, moved_by = ?, moved_at = ?, moved_to = ?, revision = revision + 1 WHERE id = ?").run(date, time, person, now(), date + time, id);
      return { revision: revision + 1 };
    },
    /** With no original slot, the same next appointment as in the read. Never choose between two at the same time. */
    prepareMove({ client, date, time, from_date: fromDate, from_time: fromTime }) {
      const { ahead } = clock(), specified = fromDate !== undefined || fromTime !== undefined;
      if (!onClock(date, time) || specified && (!real(fromDate) || !TIME.test(fromTime))) throw new Refused(422, "invalid_slot");
      if (!ahead({ date, time })) throw new Refused(409, "past_slot");
      const upcoming = ofClient.all(client).filter(v => !v.arrived_by && ahead(v));
      const visit = specified ? upcoming.find(v => v.date === fromDate && v.time === fromTime) : upcoming[0];
      if (!visit) throw new Refused(409, "no_appointment");
      if (upcoming.some(v => v.id !== visit.id && v.date === visit.date && v.time === visit.time)) throw new Refused(409, "ambiguous_slot");
      if (date === visit.date && time === visit.time) throw new Refused(409, "same_slot");
      const change = { id: visit.id, revision: visit.revision, date, time };
      return { change, from: { date: visit.date, time: visit.time, reason: visit.reason }, ...clash(occupied.all(date, time)) };
    },
    /**
     * One that is not there yet. If one of `reads`, the clients that this person sees, has another at that time, the agent asks them first:
     * `both` is that time, and says that they want both. Of any other client nothing is said to the agent, and its person reads it before the yes.
     */
    prepareMake({ client, date, time, reason, both_at: both }, reads) {
      if (!onClock(date, time)) throw new Refused(422, "invalid_slot");
      if (!clock().ahead({ date, time })) throw new Refused(409, "past_slot");
      const there = occupied.all(date, time);
      if (both !== time && there.some((visit) => reads.has(visit.client))) throw new Refused(409, "slot_busy");
      return { change: { date, time, reason }, ...clash(there) };
    },
    /** Whether one of `reads`, the clients that this person sees, has one at that time: if not, they do not find it in Citas. */
    sees: ({ date, time }, reads) => occupied.all(date, time).some((visit) => reads.has(visit.client)),
    receipt,
    /** A move by hand to the proposed time is never our receipt. */
    approvedMove(part, person, client, seal) {
      once(part, person, () => {
        const { change, from } = seal, visit = one.get(change.id);
        if (!visit && wasCancelled.get(change.id)) throw new Refused(409, "appointment_cancelled");
        if (!visit || visit.client !== client) throw new Refused(409, "changed");
        if (visit.arrived_by) throw new Refused(409, "appointment_arrived");
        if (visit.date !== from.date || visit.time !== from.time) throw new Refused(409, "appointment_moved");
        if (visit.revision !== change.revision || visit.reason !== from.reason) throw new Refused(409, "changed");
        stillAsSeen(seal);
        this.move(change, person);
        return visit.id;
      });
    },
    /** It is called as its part, that never changes, and noted by whoever said yes. */
    approvedMake(part, person, client, seal) {
      once(part, person, () => {
        stillAsSeen(seal);
        return this.make({ id: part, client, ...seal.change }, person).id;
      });
    },
    arrive({ id, revision, done }, person) {
      if (typeof done !== "boolean" || !Number.isSafeInteger(revision)) throw new Refused(422, "invalid_request");
      const visit = known(id, revision);
      if (visit.date !== day()) throw new Refused(404, "not_found");
      if (Boolean(visit.arrived_by) === done) throw new Refused(409, "version_conflict");
      if (!mayUndo(visit, person)) throw new Refused(403, "forbidden");
      db.prepare("UPDATE visits SET arrived_by = ?, revision = revision + 1 WHERE id = ?").run(done ? person : null, id);
      return { revision: visit.revision + 1, done };
    },
    /** The rows of Inicio: who is still to come today. The portal puts the name of each client. */
    home: ({ reads, can }) => work(between.all(day(), day()).filter((visit) => reads.has(visit.client) && !visit.arrived_by).map((visit) => ({
      ...seen(visit), client: { id: visit.client },
      ...(can.arrive.has(visit.client) && { completion: { label: t.arrived, past: t.registered }, revision: visit.revision }) }))),
    /**
     * What somebody looks for, of any day: `words`, each one with the clients that are called so. First what is to come, and then the last ones.
     * SQLite reads only what is of their clients, and gives one more than what is shown: everybody else waits while it looks.
     */
    found({ reads, words }) {
      foldAll();
      const today = day(), groups = byWords(reads, words.filter(({ word }) => !plain(t.found.kind).includes(word))), when = ({ date, time, id }) => date + time + id;
      const look = (side, order) => groups.flatMap(({ left, clients }) => db.prepare(`SELECT * FROM visits INDEXED BY visits_by_client WHERE client IN (SELECT value FROM json_each(?)) AND date ${side} ?
        ${left.map(() => "AND (instr(folded, ?) OR instr(time, ?))").join(" ")} ORDER BY date ${order}, time ${order}, id ${order} LIMIT ?`)
        .all(JSON.stringify(clients), today, ...left.flatMap((word) => [word, word]), FOUND + 1)).sort((a, b) => (when(a) < when(b) ? -1 : 1));
      const ahead = look(">=", "ASC"), hits = ahead.length > FOUND ? ahead : [...ahead, ...look("<", "DESC").reverse()];
      return { schema_version: "oiksys-work.v1", more: hits.length > FOUND, found: hits.slice(0, FOUND).map((visit) => ({ ...seen(visit), client: { id: visit.client },
        ...(visit.arrived_by ? { state: t.found.came, done: true } : visit.date < today && { state: t.found.unmarked, done: true }) })) };
    },
    /** The block of a client's page: the last one they came to, the last one that passed without a mark, the last one cancelled that was still to come and the next one, in words and, in `work`, as they are drawn. The next one goes first there. An arrival is marked on its day: after it, nothing waits in one without a mark. */
    record(client) {
      const { today, last: came, unmarked, next } = schedule(client), { ahead } = clock(), gone = offOf.all(client).find(ahead);
      const said = (label, visit) => (visit ? [{ label, text: t.visit(short(visit.date), visit.time, visit.reason) }] : []), drawn = (state, visit, more) => (visit ? [{ ...seen(visit), state, ...more }] : []);
      return { ...work([...said(t.last, came), ...said(t.unmarked, unmarked), ...said(t.off, gone), ...said(t.coming, next)]), work: [...drawn(t.coming, next, next && last(t.didMove, mover(next), next.moved_at)),
        ...drawn(t.off, gone, gone && { done: true, person: undefined, ...last(t.didCancel, gone.cancelled_by, gone.cancelled_at) }), ...drawn(t.unmarked, unmarked, unmarked?.date < today && { done: true }), ...drawn(t.last, came, { done: true })], client_id: client };
    },
  };
}
