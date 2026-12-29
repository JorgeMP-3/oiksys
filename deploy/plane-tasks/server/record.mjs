// What is written down of each change made from OikSys («What is said of a change, and what is recorded»,
// docs/contracts/oiksys-plane-tasks-v1.md): who, what, on which task and what became of it. Never the title of a task, except
// the one of a piece that was left half way, until it is whole or a week has passed.
const DAY = 86400_000, HALF_WAY = 7 * DAY;

/** @param {{ retention: number, now?: () => number }} o  `retention`, in days */
export function openRecord(db, { retention, now = Date.now }) {
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS changes (n INTEGER PRIMARY KEY, at INTEGER NOT NULL, person TEXT NOT NULL, action TEXT NOT NULL, client TEXT NOT NULL, project TEXT NOT NULL, task TEXT NOT NULL,
      receiver TEXT, result TEXT NOT NULL DEFAULT 'sent' CHECK (result IN ('sent', 'done', 'refused', 'unknown')), ended INTEGER);
    CREATE INDEX IF NOT EXISTS changes_by_moment ON changes (at);
    CREATE TABLE IF NOT EXISTS creations (person TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, client TEXT NOT NULL, project TEXT NOT NULL, source TEXT, digest TEXT NOT NULL, asked TEXT, over INTEGER, PRIMARY KEY (person, id));
    CREATE TABLE IF NOT EXISTS parts (person TEXT NOT NULL, id TEXT NOT NULL, part INTEGER NOT NULL, sent INTEGER, task TEXT, result TEXT CHECK (result IN ('sent', 'done', 'refused', 'unknown')), PRIMARY KEY (person, id, part))`);
  const add = db.prepare("INSERT INTO changes (at, person, action, client, project, task, receiver) VALUES (?, ?, ?, ?, ?, ?, ?)"), end = db.prepare("UPDATE changes SET result = ?, ended = ? WHERE n = ?"), old = db.prepare("DELETE FROM changes WHERE at < ?"),
    last = db.prepare("SELECT action FROM changes WHERE person = ? AND project = ? AND task = ? AND result <> 'refused' ORDER BY n DESC LIMIT 1");
  const begin = db.prepare("INSERT INTO creations (person, id, at, client, project, source, digest, asked) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"), part = db.prepare("INSERT INTO parts (person, id, part) VALUES (?, ?, ?)"),
    one = db.prepare("SELECT * FROM creations WHERE person = ? AND id = ?"), its = db.prepare("SELECT sent, task FROM parts WHERE person = ? AND id = ? ORDER BY part"), half = db.prepare("SELECT id FROM creations WHERE person = ? AND over IS NULL ORDER BY at"),
    leaves = db.prepare("UPDATE parts SET sent = ?, result = 'sent' WHERE person = ? AND id = ? AND part = ?"), came = db.prepare("UPDATE parts SET result = ?, sent = CASE WHEN ? = 'refused' THEN NULL ELSE sent END WHERE person = ? AND id = ? AND part = ?"),
    made = db.prepare("UPDATE parts SET task = ?, result = 'done' WHERE person = ? AND id = ? AND part = ?"), over = db.prepare("UPDATE creations SET over = ?, asked = NULL WHERE person = ? AND id = ?"),
    late = db.prepare("UPDATE creations SET over = ?, asked = NULL WHERE over IS NULL AND at < ?"), gone = ["creations WHERE at < ?", "parts WHERE NOT EXISTS (SELECT 1 FROM creations c WHERE c.person = parts.person AND c.id = parts.id)"].map((what) => db.prepare("DELETE FROM " + what)),
    never = db.prepare("DELETE FROM creations WHERE person = ? AND id = ?");
  const together = (work) => { db.exec("BEGIN"); try { work(); db.exec("COMMIT"); } catch (error) { db.exec("ROLLBACK"); throw error; } };
  /** A piece that was asked for, or null. `sent`, when each part left, and `tasks`, which ones are in Plane; `asked`, only while something is missing. */
  function creation(person, id) {
    const row = one.get(person, id), rows = row ? its.all(person, id) : [];
    return row ? { ...row, asked: row.asked && JSON.parse(row.asked), sent: rows.map(({ sent }) => sent), tasks: rows.map(({ task }) => task) } : null;
  }
  return {
    /**
     * Before it is sent. If it cannot be written it throws, and the change is not sent. What it gives writes the result: one
     * that cannot be written stays as `sent`, that nobody knows what became of it.
     */
    sent({ person, action, client, project, task, receiver = null }) {
      const { lastInsertRowid: n } = add.run(now(), person, action, client, project, task, receiver);
      return (result) => { try { end.run(result, now(), n); } catch { /* it stays as sent */ } };
    },
    /** Whether the last thing this person did to a task from here was to hand it over, also when nobody knows if it was saved. */
    handedOver: ({ person, project, id }) => last.get(person, project, id)?.action === "pasar",
    creation,
    begin: ({ person, id, client, project, source, asked, digest, parts }) => together(() => { begin.run(person, id, now(), client, project, source, digest, JSON.stringify(asked)); for (let n = 0; n < parts; n++) part.run(person, id, n); }),
    /** As `sent`, for one part of a piece. */
    sending({ person, id, part: n }) { leaves.run(now(), person, id, n); return (result) => { try { came.run(result, result, person, id, n); } catch { /* it stays as sent */ } }; },
    made({ person, id, part: n, task }) { made.run(task, person, id, n); },
    /** Nothing else is going to be created of it, and what was written is not needed. */
    over(person, id) { over.run(now(), person, id); },
    /** Nothing of it was created. */
    never(person, id) { together(() => { never.run(person, id); gone[1].run(); }); },
    unfinished: (person) => half.all(person).map(({ id }) => creation(person, id)),
    forget: () => { const before = now() - retention * DAY; old.run(before); late.run(now(), now() - HALF_WAY); gone[0].run(before); gone[1].run(); },
  };
}
