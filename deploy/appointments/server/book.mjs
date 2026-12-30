// What is kept of each appointment and what the portal shows of them. Who may see or change one is asked before (index.mjs).
import t from "./es.mjs";

const DAY = /^20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, CLIENT = /^cl_[A-Za-z0-9]{1,60}$/;
export const addDays = (day, n) => new Date(Date.parse(day + "T12:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
const real = day => DAY.test(day) && addDays(day, 0) === day;
/** Today where the company is: the installer sets TZ to its zone. */
export const localDay = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const short = day => new Date(day + "T12:00:00Z").toLocaleDateString("es-ES", { timeZone: "UTC", day: "numeric", month: "short" });

/** What somebody asked for is not right (422), is no longer there (404), has changed meanwhile (409) or was cancelled (410). */
export class Refused extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

export function book(db, { retention, day = localDay, now = Date.now }) {
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS visits (id TEXT PRIMARY KEY, client TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL,
      reason TEXT NOT NULL, made_by TEXT NOT NULL, made_at INTEGER NOT NULL, arrived_by TEXT, revision INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS visits_by_day ON visits (date, time);
    CREATE TABLE IF NOT EXISTS cancelled (id TEXT PRIMARY KEY, date TEXT NOT NULL)`);
  const one = db.prepare("SELECT * FROM visits WHERE id = ?"), wasCancelled = db.prepare("SELECT 1 FROM cancelled WHERE id = ?");
  const between = db.prepare("SELECT * FROM visits WHERE date >= ? AND date <= ? ORDER BY date, time, id");
  const ofClient = db.prepare("SELECT * FROM visits WHERE client = ? ORDER BY date, time, id");
  const work = (items) => ({ schema_version: "oiksys-work.v1", items });
  const known = (id, revision) => {
    const visit = one.get(String(id));
    if (!visit) throw new Refused(404, "not_found");
    if (visit.revision !== revision) throw new Refused(409, "version_conflict");
    return visit;
  };
  const mayUndo = (visit, person) => !visit.arrived_by || visit.arrived_by === person;
  const came = (visit) => visit.date < day() || Boolean(visit.arrived_by);
  const coming = visits => visits.find(visit => !came(visit));
  /** As the portal draws it (docs/contracts/oiksys-work-v1.md): its hour, and who noted it. The title says the hour too, for a portal of before. */
  const seen = (visit) => ({ id: visit.id, title: t.row(visit.time, visit.reason), due: visit.date, time: visit.time, person: { id: visit.made_by } });
  return {
    today: day,
    next(client) {
      // Someone may still mark an earlier arrival on the page. The agent only sees future slots.
      const current = new Date(now()), today = day(current), time = current.toTimeString().slice(0, 5);
      const visit = ofClient.all(client).find(v => !v.arrived_by && (v.date > today || v.date === today && v.time > time));
      return visit ? { date: visit.date, time: visit.time } : null;
    },
    find: (id) => one.get(String(id)) ?? null,
    /** Which one is opened from the page of a client: the next one, or the last one they came to. */
    ofClient(client) { const visits = ofClient.all(client); return coming(visits) ?? visits.at(-1) ?? null; },
    forget() {
      const last = addDays(day(), -retention);
      db.prepare("DELETE FROM cancelled WHERE date < ?").run(last);
      return db.prepare("DELETE FROM visits WHERE date < ?").run(last).changes;
    },
    /** `reads`: the clients whose appointments this person sees; `can`: the ones they change, by action. */
    list({ from, days = 7, reads, can, person }) {
      if (!real(from) || !Number.isInteger(days) || days < 1 || days > 31) throw new Refused(422, "invalid_request");
      const today = day();
      return { today, from, days, items: between.all(from, addDays(from, days - 1)).filter(({ client }) => reads.has(client)).map((visit) => ({
        id: visit.id, client: visit.client, date: visit.date, time: visit.time, reason: visit.reason, revision: visit.revision, arrived: Boolean(visit.arrived_by),
        can: [...(can.arrive.has(visit.client) && visit.date === today && mayUndo(visit, person) ? ["llegada"] : []), ...(can.edit.has(visit.client) ? ["editar"] : [])] })) };
    },
    /** The browser names each new one, so asking twice for the same makes one, and none once somebody has cancelled it. */
    make({ id, client, date, time, reason }, person) {
      const text = typeof reason === "string" ? reason.trim() : "";
      if (!UUID.test(id ?? "") || !CLIENT.test(client ?? "") || !real(date ?? "") || !TIME.test(time ?? "") || !text || text.length > 120) throw new Refused(422, "invalid_request");
      if (wasCancelled.get(id)) throw new Refused(410, "cancelled");
      const before = one.get(id);
      if (before && (before.made_by !== person || before.client !== client || before.date !== date || before.time !== time || before.reason !== text)) throw new Refused(409, "version_conflict");
      if (!before) db.prepare("INSERT INTO visits (id, client, date, time, reason, made_by, made_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, client, date, time, text, person, now());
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
    /** The block of a client's page: the last one they came to and the next one, in words and, in `work`, as they are drawn. The next one goes first there. */
    record(client) {
      const visits = ofClient.all(client), last = visits.findLast(came), next = coming(visits);
      const said = (label, visit) => (visit ? [{ label, text: t.visit(short(visit.date), visit.time, visit.reason) }] : []);
      return { ...work([...said(t.last, last), ...said(t.coming, next)]), work: [...(next ? [{ ...seen(next), state: t.coming }] : []), ...(last ? [{ ...seen(last), state: t.last, done: true }] : [])], client_id: client };
    },
  };
}
