// What is written down of each change made from OikSys («What is said of a change, and what is recorded»,
// docs/contracts/oiksys-plane-tasks-v1.md): who, what, on which task and what became of it. Never the title of a task, except
// the one of a piece that was left half way, until it is whole or a week has passed. Apart, and without any person, what each thing created
// here is: of which kind, which step, and of which one it is a copy. That lasts as long as the application.
import { DatabaseSync } from "node:sqlite";

// A missing record makes the application read-only. Never substitute a temporary history for a durable one.
export function recordAt(path, options) {
  let db;
  try {
    db = new DatabaseSync(path);
    const record = openRecord(db, options);
    record.forget();
    return record;
  } catch {
    db?.close();
    return null;
  }
}

const DAY = 86400_000, HALF_WAY = 7 * DAY;

/** @param {{ retention: number, now?: () => number }} o  `retention`, in days */
export function openRecord(db, { retention, now = Date.now }) {
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS changes (n INTEGER PRIMARY KEY, at INTEGER NOT NULL, person TEXT NOT NULL, action TEXT NOT NULL, client TEXT NOT NULL, project TEXT NOT NULL, task TEXT NOT NULL,
      receiver TEXT, result TEXT NOT NULL DEFAULT 'sent' CHECK (result IN ('sent', 'done', 'refused', 'unknown')), ended INTEGER);
    CREATE INDEX IF NOT EXISTS changes_by_moment ON changes (at);
    CREATE TABLE IF NOT EXISTS creations (person TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, client TEXT NOT NULL, project TEXT NOT NULL, source TEXT, digest TEXT NOT NULL, asked TEXT, over INTEGER, PRIMARY KEY (person, id));
    CREATE TABLE IF NOT EXISTS parts (person TEXT NOT NULL, id TEXT NOT NULL, part INTEGER NOT NULL, sent INTEGER, task TEXT, result TEXT CHECK (result IN ('sent', 'done', 'refused', 'unknown')), PRIMARY KEY (person, id, part));
    CREATE TABLE IF NOT EXISTS pieces (project TEXT NOT NULL, task TEXT NOT NULL, client TEXT NOT NULL, piece TEXT NOT NULL, part INTEGER NOT NULL, step TEXT, kind TEXT, origin TEXT, PRIMARY KEY (project, task));
    CREATE INDEX IF NOT EXISTS pieces_by_piece ON pieces (project, piece)`);
  grow(db);
  const add = db.prepare("INSERT INTO changes (at, person, action, client, project, task, receiver, part) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"), end = db.prepare("UPDATE changes SET result = ?, ended = ? WHERE n = ?"), old = db.prepare("DELETE FROM changes WHERE at < ?"),
    last = db.prepare("SELECT action FROM changes WHERE person = ? AND project = ? AND task = ? AND result <> 'refused' ORDER BY n DESC LIMIT 1");
  const going = db.prepare("SELECT 1 FROM changes WHERE person = ? AND part = ? AND result IN ('sent', 'unknown') AND at > ?"), ofPart = db.prepare("SELECT result FROM changes WHERE person = ? AND part = ? ORDER BY n DESC"), is = db.prepare("UPDATE changes SET result = 'done', ended = ? WHERE n = (SELECT max(n) FROM changes WHERE person = ? AND part = ? AND result <> 'refused')");
  const begin = db.prepare("INSERT INTO creations (person, id, at, client, project, source, digest, asked, kind, origin, list) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"), part = db.prepare("INSERT INTO parts (person, id, part, step) VALUES (?, ?, ?, ?)"),
    one = db.prepare("SELECT * FROM creations WHERE person = ? AND id = ?"), its = db.prepare("SELECT sent, task, step, people FROM parts WHERE person = ? AND id = ? ORDER BY part"), half = db.prepare("SELECT id FROM creations WHERE person = ? AND over IS NULL AND list IS NULL ORDER BY at"),
    leaves = db.prepare("UPDATE parts SET sent = ?, result = 'sent', people = ? WHERE person = ? AND id = ? AND part = ?"), came = db.prepare("UPDATE parts SET result = ?, sent = CASE WHEN ? = 'refused' THEN NULL ELSE sent END WHERE person = ? AND id = ? AND part = ?"),
    made = db.prepare("UPDATE parts SET task = ?, result = 'done' WHERE person = ? AND id = ? AND part = ?"), over = db.prepare("UPDATE creations SET over = ?, asked = NULL WHERE person = ? AND id = ?"),
    late = db.prepare("UPDATE creations SET over = ?, asked = NULL WHERE over IS NULL AND at < ?"), gone = ["creations WHERE at < ?", "parts WHERE NOT EXISTS (SELECT 1 FROM creations c WHERE c.person = parts.person AND c.id = parts.id)"].map((what) => db.prepare("DELETE FROM " + what)),
    named = db.prepare("UPDATE parts SET people = ? WHERE person = ? AND id = ? AND part = ?"), origin = db.prepare("SELECT origin FROM pieces WHERE project = ? AND task = ?"), kind = db.prepare("SELECT kind FROM pieces WHERE project = ? AND task = ?"), stepIs = db.prepare("SELECT piece, step, kind FROM pieces WHERE project = ? AND task = ? AND part > 0"), others = db.prepare("SELECT task, step FROM pieces WHERE project = ? AND piece = ? AND part > 0 AND task <> ?"),
    keep = db.prepare(KEEP + " AND p.person = ? AND p.id = ? AND p.part = ?"),
    never = db.prepare("DELETE FROM creations WHERE person = ? AND id = ?"),
    copied = db.prepare(`SELECT c.at, count(p.task) AS made, count(*) AS total FROM creations c JOIN parts p ON p.person = c.person AND p.id = c.id
      WHERE c.source = ? AND c.client = ? AND c.digest = coalesce(?, c.digest) GROUP BY c.person, c.id HAVING max(p.part = 0 AND p.task IS NOT NULL) ORDER BY c.at DESC LIMIT 1`);
  const going_ = db.prepare(`SELECT json_extract(c.asked, '$.title') AS title FROM creations c JOIN parts p ON p.person = c.person AND p.id = c.id AND p.part = 0
    WHERE c.project = ? AND c.asked IS NOT NULL AND p.task IS NULL AND p.sent > ? AND NOT (c.person = ? AND c.id = ?)`);
  const together = (work) => { db.exec("BEGIN"); try { work(); db.exec("COMMIT"); } catch (error) { db.exec("ROLLBACK"); throw error; } };
  /**
   * A piece that was asked for, or null. `sent`, when each part left, and `tasks`, which ones are in Plane; `asked`, only while something is missing.
   * `people`, of each step that was created without its people: `due`, they have to be set; `sent`, nobody knows whether they are; `done`; `kept`, they could not be. `kept`, the names of these.
   */
  function creation(person, id) {
    const row = one.get(person, id), rows = row ? its.all(person, id) : [];
    return row ? { ...row, asked: row.asked && JSON.parse(row.asked), sent: rows.map(({ sent }) => sent), tasks: rows.map(({ task }) => task), people: rows.map(({ people }) => people), kept: rows.filter(({ people }) => people === "kept").map(({ step }) => step) } : null;
  }
  return {
    /**
     * Before it is sent. If it cannot be written it throws, and the change is not sent. What it gives writes the result: one
     * that cannot be written stays as `sent`, that nobody knows what became of it. `part`, the one of the list that its person approved in Inicio.
     */
    sent({ person, action, client, project, task, receiver = null, part = null }) {
      const { lastInsertRowid: n } = add.run(now(), person, action, client, project, task, receiver, part);
      return (result) => { try { end.run(result, now(), n); } catch { /* it stays as sent */ } };
    },
    /** What became of the task of a part: `done`, `unknown` or `none`, as the portal is told. Nothing, if it was never sent. */
    became(person, part) {
      const said = ofPart.all(person, part).map(({ result }) => result);
      return said.length ? [said.includes("done") ? "done" : said.some((one) => one !== "refused") ? "unknown" : "none"] : [];
    },
    /** Whether the change of a part left after that moment, and nobody knows what became of it. */
    waits: (person, part, after) => Boolean(going.get(person, part, after)),
    /** The task of a part is as it was asked, whatever was known of it before. */
    settled(person, part) { is.run(now(), person, part); },
    /** Whether the last thing this person did to a task from here was to hand it over, also when nobody knows if it was saved. */
    handedOver: ({ person, project, id }) => last.get(person, project, id)?.action === "pasar",
    creation,
    /** `steps`, the name of each one; `kind`, if it is known; `origin`, the task it is a copy of; `list`, the one that its person approved in Inicio, and then the portal is who goes on with it. */
    begin: ({ person, id, client, project, source, asked, digest, steps, kind = null, origin = null, list = null }) => together(() => { begin.run(person, id, now(), client, project, source, digest, JSON.stringify(asked), kind, origin, list); for (const [n, step] of [null, ...steps].entries()) part.run(person, id, n, step); }),
    /** What is in Plane of a piece that an older copy of this record knows nothing of. `tasks`, each part, or null; `people`, as in `creation`. Nothing else is going to be created of it. */
    recovered: ({ person, id, client, project, source, kind, origin, list, tasks, people }) => together(() => {
      begin.run(person, id, now(), client, project, source, "", null, kind, origin, list);
      for (const [n, task] of tasks.entries()) { part.run(person, id, n, null); if (task) { made.run(task, person, id, n); named.run(people[n], person, id, n); keep.run(person, id, n); } }
      over.run(now(), person, id);
    }),
    /** As `sent`, for one part of a piece. `people`: `due`, when its people go afterwards. */
    sending({ person, id, part: n, people = null }) { leaves.run(now(), people, person, id, n); return (result) => { try { came.run(result, result, person, id, n); } catch { /* it stays as sent */ } }; },
    made({ person, id, part: n, task }) { together(() => { made.run(task, person, id, n); keep.run(person, id, n); }); },
    /** What became of the people of a step that was created without them. */
    people({ person, id, part: n, is }) { named.run(is, person, id, n); },
    /** The first one of which this task, or the piece that it is a step of, is a copy: `project.task`, or null. */
    origin: (project, task) => origin.get(project, task)?.origin ?? null,
    /** The last time that a task was copied to a client, whoever did it, or null: when, and how many of its tasks are there (`made`, of `total`). `digest`, only one that was asked for with the same words. */
    copied: (source, client, digest = null) => copied.get(source, client, digest) ?? null,
    kindOf: (project, task) => kind.get(project, task)?.kind ?? null,
    /** Which step of which kind this task was created as, with the `others` of its piece, or null: it was not created here, or it is no step. */
    stepOf(project, task) { const one = stepIs.get(project, task); return one ? { step: one.step, kind: one.kind, others: others.all(project, one.piece, task) } : null; },
    /** Nothing else is going to be created of it, and what was written is not needed. */
    over(person, id) { over.run(now(), person, id); },
    /** Nothing of it was created. */
    never(person, id) { together(() => { never.run(person, id); gone[1].run(); }); },
    /** What was sent to be created in a project after that moment, whoever did it, and nobody knows whether it is there: how each one is called. Not the one that is asked for. */
    going: (project, after, person, id) => going_.all(project, after, person, id).map(({ title }) => title),
    unfinished: (person) => half.all(person).map(({ id }) => creation(person, id)),
    forget: () => { const before = now() - retention * DAY; old.run(before); late.run(now(), now() - HALF_WAY); gone[0].run(before); gone[1].run(); },
  };
}
// What is kept of each part that is in Plane, once its piece is.
const KEEP = `INSERT OR IGNORE INTO pieces (project, task, client, piece, part, step, kind, origin)
  SELECT c.project, p.task, c.client, first.task, p.part, p.step, c.kind, c.origin FROM parts p JOIN creations c ON c.person = p.person AND c.id = p.id JOIN parts first ON first.person = p.person AND first.id = p.id AND first.part = 0
  WHERE p.task IS NOT NULL AND first.task IS NOT NULL`;
/** A record of 1.3.0 had no kind, step nor origin: what it still says of them is taken. One of 1.7.3 had no list, and one of 1.8.0, no part of it. */
function grow(db) {
  kindsAndSteps(db);
  if (!db.prepare("PRAGMA table_info(creations)").all().some(({ name }) => name === "list")) db.exec("ALTER TABLE creations ADD COLUMN list TEXT");
  if (!db.prepare("PRAGMA table_info(changes)").all().some(({ name }) => name === "part")) db.exec("ALTER TABLE changes ADD COLUMN part TEXT");
}
function kindsAndSteps(db) {
  if (db.prepare("PRAGMA table_info(parts)").all().some(({ name }) => name === "people")) return;
  db.exec(`BEGIN;
    ALTER TABLE creations ADD COLUMN kind TEXT; ALTER TABLE creations ADD COLUMN origin TEXT;
    ALTER TABLE parts ADD COLUMN step TEXT; ALTER TABLE parts ADD COLUMN people TEXT;
    UPDATE creations SET kind = json_extract(asked, '$.kind'), origin = source;
    UPDATE parts SET step = (SELECT json_extract(c.asked, '$.steps[' || (parts.part - 1) || '].name') FROM creations c WHERE c.person = parts.person AND c.id = parts.id) WHERE part > 0;`);
  try {
    // A copy of a copy leads to the first one.
    const up = db.prepare("UPDATE creations SET origin = (SELECT o.origin FROM creations o JOIN parts f ON f.person = o.person AND f.id = o.id AND f.part = 0 WHERE o.project || '.' || f.task = creations.origin AND o.origin IS NOT NULL) WHERE EXISTS (SELECT 1 FROM creations o JOIN parts f ON f.person = o.person AND f.id = o.id AND f.part = 0 WHERE o.project || '.' || f.task = creations.origin AND o.origin IS NOT NULL)");
    while (up.run().changes);
    db.exec(KEEP + "; COMMIT");
  } catch (error) { db.exec("ROLLBACK"); throw error; }
}
