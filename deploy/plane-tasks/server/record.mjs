// What is written down of each change made from OikSys («What is said of a change, and what is recorded»,
// docs/contracts/oiksys-plane-tasks-v1.md): who, what, on which task and what became of it. Never the title of a task.
const DAY = 86400_000;

/** @param {{ retention: number, now?: () => number }} o  `retention`, in days */
export function openRecord(db, { retention, now = Date.now }) {
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS changes (n INTEGER PRIMARY KEY, at INTEGER NOT NULL, person TEXT NOT NULL, action TEXT NOT NULL, client TEXT NOT NULL, project TEXT NOT NULL, task TEXT NOT NULL,
      receiver TEXT, result TEXT NOT NULL DEFAULT 'sent' CHECK (result IN ('sent', 'done', 'refused', 'unknown')), ended INTEGER);
    CREATE INDEX IF NOT EXISTS changes_by_moment ON changes (at)`);
  const add = db.prepare("INSERT INTO changes (at, person, action, client, project, task, receiver) VALUES (?, ?, ?, ?, ?, ?, ?)"), end = db.prepare("UPDATE changes SET result = ?, ended = ? WHERE n = ?"), old = db.prepare("DELETE FROM changes WHERE at < ?"),
    last = db.prepare("SELECT action FROM changes WHERE person = ? AND project = ? AND task = ? AND result <> 'refused' ORDER BY n DESC LIMIT 1");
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
    forget: () => { old.run(now() - retention * DAY); },
  };
}
