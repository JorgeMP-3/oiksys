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
  const every = db.prepare("SELECT * FROM visits ORDER BY date, time, id");
  const work = (items) => ({ schema_version: "oiksys-work.v1", items });
  const known = (id, revision) => {
    const visit = one.get(String(id));
    if (!visit) throw new Refused(404, "not_found");
    if (visit.revision !== revision) throw new Refused(409, "version_conflict");
    return visit;
  };
  const mayUndo = (visit, person) => !visit.arrived_by || visit.arrived_by === person;
  // The client page, its link and the agent use the same local minute. An unmarked slot is not proof of arrival.
  function schedule(client) {
    const current = new Date(now()), today = day(current), time = current.toTimeString().slice(0, 5);
    const visits = ofClient.all(client), ahead = v => v.date > today || (v.date === today && v.time > time);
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
    /** What somebody looks for, of any day: `words`, each one with the clients that are called so. First what is to come, and then the last ones. */
    found({ reads, words }) {
      const today = day(), all = every.all().filter((visit) => reads.has(visit.client) && words.every(({ word, clients }) => clients.has(visit.client) || plain(`${t.found.kind} ${visit.reason} ${visit.time}`).includes(word)));
      const hits = [...all.filter(({ date }) => date >= today), ...all.filter(({ date }) => date < today).reverse()];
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
