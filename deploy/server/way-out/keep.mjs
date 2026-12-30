// What the way out keeps (oiksys.way-out.v1, sections 4 to 7): who is who, the key of each person, what is left to delete
// outside and the record. The keys are files in a folder of their own, which no copy of the installation takes. The rest is a
// database without a single key.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { closeSync, fsyncSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeSync } from "node:fs";
import { join } from "node:path";

export const DAY = 86400_000, YEAR = 365 * DAY, RECORD = 400 * DAY;
const NONCE = 12, TAG = 16;

/**
 * @param {{ folder: string, db: import("node:sqlite").DatabaseSync, credential: string | Buffer, application: string, address: string, now?: () => number }} o
 *   `folder`, the one of the keys; `credential`, the one of the application, from which the encryption key comes; `address`, the accepted one
 */
export function openKeep({ folder, db, credential, application, address, now = Date.now }) {
  const secret = Buffer.from(hkdfSync("sha256", credential, Buffer.alloc(0), "oiksys.way-out.v1", 32));
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS people (person TEXT PRIMARY KEY, email TEXT NOT NULL, account TEXT, generation TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('named', 'connected', 'refused', 'ended')), since INTEGER, until INTEGER, changed INTEGER NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS one_person_for_each_email ON people (email) WHERE state <> 'ended';
    CREATE UNIQUE INDEX IF NOT EXISTS one_person_for_each_account ON people (account) WHERE state <> 'ended';
    CREATE TABLE IF NOT EXISTS outside (n INTEGER PRIMARY KEY AUTOINCREMENT, person TEXT NOT NULL, email TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS record (at INTEGER NOT NULL, actor TEXT, person TEXT NOT NULL, what TEXT NOT NULL, detail TEXT);
    CREATE TABLE IF NOT EXISTS prepared (id TEXT PRIMARY KEY, item TEXT NOT NULL, state TEXT NOT NULL,
      account TEXT NOT NULL, receiver TEXT, destination TEXT, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS approvals (id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS created (part TEXT NOT NULL, n INTEGER NOT NULL, task TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY (part, n));
    CREATE TABLE IF NOT EXISTS rounds (one INTEGER PRIMARY KEY CHECK (one = 1), at INTEGER NOT NULL);`);
  const run = (sql, ...values) => db.prepare(sql).run(...values), all = (sql, ...values) => db.prepare(sql).all(...values);
  const row = (person) => db.prepare("SELECT * FROM people WHERE person = ?").get(person) ?? null;
  const fileOf = (person) => join(folder, person);
  // The file of one person is of no use to another one, to another account, or at another address.
  const tied = ({ person, account }) => Buffer.from(JSON.stringify([application, address, person, account]));
  const settle = () => { const at = openSync(folder, "r"); try { fsyncSync(at); } finally { closeSync(at); } };

  return {
    row, now, db,
    // Only the way out sees both the expanded Plane state and the connected accounts.
    // Re-reading a page must never rebind a proposal, even after a restart.
    prepare({ id, item, state, account, receiver = null, destination = null }) {
      run("INSERT OR IGNORE INTO prepared VALUES (?, ?, ?, ?, ?, ?, ?)", id, item, state, account, receiver, destination, now() + DAY);
      const saved = this.prepared(id);
      return saved?.item === item && saved.state === state && saved.account === account
        && saved.receiver === receiver && saved.destination === destination;
    },
    prepared: id => db.prepare("SELECT * FROM prepared WHERE id = ? AND expires > ?").get(id, now()),
    // Claim immediately before the PATCH. A retry or restart must not spend the same approval again.
    consume(id, expires) {
      run("DELETE FROM approvals WHERE expires <= ?", now());
      return expires > now() && run("INSERT OR IGNORE INTO approvals VALUES (?, ?)", id, expires).changes === 1;
    },
    // Which task is each thing of a part that was approved, in its order. It goes on for a day after the yes, and it is kept a little longer.
    creates: (part, n, task) => run("INSERT OR IGNORE INTO created VALUES (?, ?, ?, ?)", part, n, task, now() + 3 * DAY),
    created: (part) => all("SELECT n, task FROM created WHERE part = ?", part).reduce((these, { n, task }) => { these[n] = task; return these; }, []),
    rows: () => all("SELECT * FROM people ORDER BY email"),
    /** Whether somebody else has it: by the e-mail that was named or, once it is known, by the account. */
    taken: ({ person, email = null, account = null }) => all("SELECT 1 FROM people WHERE state <> 'ended' AND person <> ? AND (email = ? OR account = ?)", person, email, account).length > 0,
    name({ person, email, generation }) {
      run(`INSERT INTO people (person, email, generation, state, changed) VALUES (?, ?, ?, 'named', ?)
        ON CONFLICT (person) DO UPDATE SET email = excluded.email, account = NULL, generation = excluded.generation, state = 'named', since = NULL, until = NULL, changed = excluded.changed`, person, email, generation, now());
    },

    /** The key of a row, or null: there is none, or it does not open. */
    keyOf(one) {
      try {
        const bytes = readFileSync(fileOf(one.person)), decipher = createDecipheriv("aes-256-gcm", secret, bytes.subarray(0, NONCE));
        decipher.setAAD(tied(one)).setAuthTag(bytes.subarray(NONCE, NONCE + TAG));
        return Buffer.concat([decipher.update(bytes.subarray(NONCE + TAG)), decipher.final()]).toString("utf8");
      } catch { return null; }
    },
    /** The new file takes the place of the one before in one step: a cut leaves one or the other, whole. */
    connect({ person, account, key }) {
      const nonce = randomBytes(NONCE), cipher = createCipheriv("aes-256-gcm", secret, nonce).setAAD(tied({ person, account }));
      const body = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]), half = fileOf(person) + ".new", file = openSync(half, "w", 0o600);
      try { writeSync(file, Buffer.concat([nonce, cipher.getAuthTag(), body])); fsyncSync(file); } finally { closeSync(file); }
      renameSync(half, fileOf(person));
      settle();
      run("UPDATE people SET account = ?, state = 'connected', since = ?, until = ?, changed = ? WHERE person = ?", account, now(), now() + YEAR, now(), person);
    },
    state: (person, state) => run("UPDATE people SET state = ?, changed = ? WHERE person = ? AND state IN ('connected', 'refused')", state, now(), person),
    /** Deletes the file. `state`: `named`, they can connect again; `ended`, they have to be named again. */
    remove(person, state) {
      rmSync(fileOf(person), { force: true });
      settle();
      run("UPDATE people SET state = ?, since = NULL, until = NULL, changed = ? WHERE person = ?", state, now(), person);
    },
    /** Files of nobody who is connected: a cut between a file and its row, before anybody was told that it was kept. */
    strays() {
      const right = new Set(all("SELECT person FROM people WHERE state IN ('connected', 'refused')").map(({ person }) => person));
      return readdirSync(folder).filter((name) => !right.has(name));
    },
    discard: (name) => rmSync(join(folder, name), { force: true }),

    // What still works outside, until somebody deletes it there.
    leave: ({ person, email }, reason) => Number(run("INSERT INTO outside (person, email, reason, at) VALUES (?, ?, ?, ?)", person, email, reason, now()).lastInsertRowid),
    forgive: (n) => run("DELETE FROM outside WHERE n = ?", n),
    left: (person = null) => all("SELECT * FROM outside WHERE person = coalesce(?, person) ORDER BY n", person),

    note: (actor, person, what, detail = null) => { run("INSERT INTO record VALUES (?, ?, ?, ?, ?)", now(), actor, person, what, detail); },
    record: () => all("SELECT * FROM record ORDER BY rowid"),
    /** The end of a round: when it was, which a restored copy tells whoever restores it, and what is too old goes. */
    rounded() {
      run("INSERT INTO rounds VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET at = excluded.at", now());
      run("DELETE FROM prepared WHERE expires <= ?", now());
      run("DELETE FROM created WHERE expires <= ?", now());
      run("DELETE FROM record WHERE at < ?", now() - RECORD);
      run("DELETE FROM outside WHERE at < ?", now() - RECORD);
      run("DELETE FROM people WHERE state = 'ended' AND changed < ?", now() - RECORD);
    },
  };
}
