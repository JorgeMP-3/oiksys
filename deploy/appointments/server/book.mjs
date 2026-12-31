// What is kept of each appointment and what the portal shows of them. Who may see or change one is asked before (index.mjs).
import t from "./es.mjs";

const DAY = /^20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, CLIENT = /^cl_[A-Za-z0-9]{1,60}$/;
export const addDays = (day, n) => new Date(Date.parse(day + "T12:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
const real = day => DAY.test(day) && addDays(day, 0) === day;
/** Today where the company is: the installer sets TZ to its zone. */
export const localDay = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const short = day => new Date(day + "T12:00:00Z").toLocaleDateString("es-ES", { timeZone: "UTC", day: "numeric", month: "short" });

/** As it is looked for: small letters without accents. */
export const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** How many appointments a search gets. */
export const FOUND = 10;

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
  const ofClient = db.prepare("SELECT * FROM visits WHERE client = ? ORDER BY date, time, id");
  const occupied = db.prepare("SELECT 1 FROM visits WHERE date = ? AND time = ? LIMIT 1");
  const receipt = db.prepare("SELECT 1 FROM approved_moves WHERE part = ? AND person = ?");
  const moved = (part, person) => Boolean(receipt.get(part, person));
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
  /** As the portal draws it (docs/contracts/oiksys-work-v1.md): its hour, and who noted it. The title says the hour too, for a portal of before. */
  const seen = (visit) => ({ id: visit.id, title: t.row(visit.time, visit.reason), due: visit.date, time: visit.time, person: { id: visit.made_by } });
  return {
    today: day,
    next(client) {
      const visit = schedule(client).next;
      return visit ? { date: visit.date, time: visit.time } : null;
    },
    find: (id) => one.get(String(id)) ?? null,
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
        id: visit.id, client: visit.client, date: visit.date, time: visit.time, reason: visit.reason, revision: visit.revision, arrived: Boolean(visit.arrived_by), by: visit.made_by,
        can: [...(can.arrive.has(visit.client) && visit.date === today && mayUndo(visit, person) ? ["llegada"] : []), ...(can.edit.has(visit.client) ? ["editar"] : [])] })) };
    },
    /** The browser names each new one, so asking twice for the same makes one, and none once somebody has cancelled it. */
    make({ id, client, date, time, reason }, person) {
      const text = typeof reason === "string" ? reason.trim() : "";
      if (!UUID.test(id ?? "") || !CLIENT.test(client ?? "") || !real(date ?? "") || !TIME.test(time ?? "") || !text || text.length > 120) throw new Refused(422, "invalid_request");
      if (wasCancelled.get(id)) throw new Refused(410, "cancelled");
      const before = one.get(id);
      if (before && (before.made_by !== person || before.client !== client || before.date !== date || before.time !== time || before.reason !== text)) throw new Refused(409, "version_conflict");
      if (!before) db.prepare("INSERT INTO visits (id, client, date, time, reason, made_by, made_at, folded) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, client, date, time, text, person, now(), plain(text));
      return { id };
    },
    /** Its name stays, without the client or the reason: whoever noted it may still be asking again. */
    cancel({ id, revision }) {
      const { date, arrived_by } = known(id, revision);
      if (arrived_by) throw new Refused(409, "version_conflict");
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("INSERT INTO cancelled (id, date) VALUES (?, ?)").run(id, date);
        db.prepare("DELETE FROM visits WHERE id = ?").run(id);
        db.exec("COMMIT");
      } catch (error) { db.exec("ROLLBACK"); throw error; }
      return {};
    },
    /** Another day or another time. Asking twice for the same change makes it once. */
    move({ id, revision, date, time }) {
      if (!real(date ?? "") || !TIME.test(time ?? "") || !Number.isSafeInteger(revision)) throw new Refused(422, "invalid_request");
      const now = one.get(String(id));
      if (now?.revision === revision + 1 && now.date === date && now.time === time) return { revision: now.revision };
      if (known(id, revision).arrived_by) throw new Refused(409, "version_conflict");
      db.prepare("UPDATE visits SET date = ?, time = ?, revision = revision + 1 WHERE id = ?").run(date, time, id);
      return { revision: revision + 1 };
    },
    /** With no original slot, the same next appointment as in the read. Never choose between two at the same time. */
    prepareMove({ client, date, time, from_date: fromDate, from_time: fromTime }) {
      const { ahead } = clock(), specified = fromDate !== undefined || fromTime !== undefined;
      if (!real(date) || !TIME.test(time) || specified && (!real(fromDate) || !TIME.test(fromTime))) throw new Refused(422, "invalid_slot");
      if (!ahead({ date, time })) throw new Refused(409, "past_slot");
      const upcoming = ofClient.all(client).filter(v => !v.arrived_by && ahead(v));
      const visit = specified ? upcoming.find(v => v.date === fromDate && v.time === fromTime) : upcoming[0];
      if (!visit) throw new Refused(409, "no_appointment");
      if (upcoming.some(v => v.id !== visit.id && v.date === visit.date && v.time === visit.time)) throw new Refused(409, "ambiguous_slot");
      if (date === visit.date && time === visit.time) throw new Refused(409, "same_slot");
      const change = { id: visit.id, revision: visit.revision, date, time };
      return { change, from: { date: visit.date, time: visit.time, reason: visit.reason }, busy: Boolean(occupied.get(date, time)) };
    },
    moved,
    /** The receipt survives another move or cancellation. A move by hand to the proposed time is never our receipt. */
    approvedMove(part, person, client, { change, from, busy }) {
      db.exec("BEGIN IMMEDIATE");
      try {
        if (!moved(part, person)) {
          const visit = one.get(change.id);
          if (!visit && wasCancelled.get(change.id)) throw new Refused(409, "appointment_cancelled");
          if (!visit || visit.client !== client) throw new Refused(409, "changed");
          if (visit.arrived_by) throw new Refused(409, "appointment_arrived");
          if (visit.date !== from.date || visit.time !== from.time) throw new Refused(409, "appointment_moved");
          if (visit.revision !== change.revision || visit.reason !== from.reason) throw new Refused(409, "changed");
          if (!clock().ahead(change)) throw new Refused(409, "past_slot");
          // Citas allows simultaneous appointments. Only accept a clash the person saw before approving.
          if (busy !== true && occupied.get(change.date, change.time)) throw new Refused(409, "slot_taken");
          this.move(change);
          db.prepare("INSERT INTO approved_moves VALUES (?, ?, ?, ?)").run(part, person, visit.id, now());
        }
        db.exec("COMMIT");
      } catch (error) { db.exec("ROLLBACK"); throw error; }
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
    /** The block of a client's page: the last one they came to, the last one that passed without a mark and the next one, in words and, in `work`, as they are drawn. The next one goes first there. An arrival is marked on its day: after it, nothing waits in one without a mark. */
    record(client) {
      const { today, last, unmarked, next } = schedule(client);
      const said = (label, visit) => (visit ? [{ label, text: t.visit(short(visit.date), visit.time, visit.reason) }] : []), drawn = (state, visit, more) => (visit ? [{ ...seen(visit), state, ...more }] : []);
      return { ...work([...said(t.last, last), ...said(t.unmarked, unmarked), ...said(t.coming, next)]), work: [...drawn(t.coming, next), ...drawn(t.unmarked, unmarked, unmarked?.date < today && { done: true }), ...drawn(t.last, last, { done: true })], client_id: client };
    },
  };
}
