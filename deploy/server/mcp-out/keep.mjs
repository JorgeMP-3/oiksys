// What the way out of a program with an MCP keeps (docs/contracts/oiksys-outside-mcp-v1.md): who is connected, how OikSys is registered there, which actions
// were accepted and what was sent. The keys are files in a folder of their own, which no copy of the installation takes. The rest is a database without a key.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { closeSync, fsyncSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeSync } from "node:fs";
import { join } from "node:path";

export const DAY = 86400_000, YEAR = 365 * DAY, RECORD = 400 * DAY;
const NONCE = 12, TAG = 16;

/**
 * @param {{ folder: string, db: import("node:sqlite").DatabaseSync, credential: string, addresses: string[], now?: () => number }} o
 *   `folder`, the one of the keys; `credential`, the one of the application, from which the encryption key comes; `addresses`, the accepted ones
 */
export function openKeep({ folder, db, credential, addresses, now = Date.now }) {
  const secret = Buffer.from(hkdfSync("sha256", credential, Buffer.alloc(0), "oiksys.outside-mcp.v1", 32));
  // `people`, `outside` and `rounds` are what the installer reads of any way out (deploy/server/way_out.py).
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS registration (one INTEGER PRIMARY KEY CHECK (one = 1), id TEXT NOT NULL, client TEXT NOT NULL, since INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS connections (id TEXT PRIMARY KEY, person TEXT NOT NULL UNIQUE, generation TEXT NOT NULL, account TEXT UNIQUE, name TEXT,
      state TEXT NOT NULL CHECK (state IN ('connected', 'refused')), since INTEGER NOT NULL, until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS actions (name TEXT PRIMARY KEY, state TEXT NOT NULL CHECK (state IN ('off', 'on', 'changed')), accepted TEXT, accepted_at INTEGER, seen TEXT);
    CREATE TABLE IF NOT EXISTS lists (one INTEGER PRIMARY KEY CHECK (one = 1), at INTEGER NOT NULL, others INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sends (part TEXT PRIMARY KEY, person TEXT NOT NULL, at INTEGER NOT NULL, result TEXT NOT NULL CHECK (result IN ('unknown', 'sent', 'none')));
    CREATE TABLE IF NOT EXISTS outside (n INTEGER PRIMARY KEY AUTOINCREMENT, person TEXT, email TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS record (at INTEGER NOT NULL, actor TEXT, what TEXT NOT NULL, detail TEXT);
    CREATE TABLE IF NOT EXISTS rounds (one INTEGER PRIMARY KEY CHECK (one = 1), at INTEGER NOT NULL);
    BEGIN IMMEDIATE;
    DROP VIEW IF EXISTS people;
    CREATE VIEW people AS SELECT COALESCE(name, account, person) AS email, since, state FROM connections;
    COMMIT;`);
  const run = (sql, ...values) => db.prepare(sql).run(...values), all = (sql, ...values) => db.prepare(sql).all(...values);
  const settle = () => { const at = openSync(folder, "r"); try { fsyncSync(at); } finally { closeSync(at); } };
  function together(work) {
    db.exec("BEGIN IMMEDIATE");
    try { const done = work(); db.exec("COMMIT"); return done; } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  // A file is of no use to another connection, to another person or with other addresses.
  const tied = (id, person) => Buffer.from(JSON.stringify([addresses, id, person]));
  function write(id, person, value) {
    const nonce = randomBytes(NONCE), cipher = createCipheriv("aes-256-gcm", secret, nonce).setAAD(tied(id, person)), body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
    const half = join(folder, id + ".new"), file = openSync(half, "w", 0o600);
    try { writeSync(file, Buffer.concat([nonce, cipher.getAuthTag(), body])); fsyncSync(file); } finally { closeSync(file); }
    renameSync(half, join(folder, id));
    settle();
  }
  function open(id, person) {
    try {
      const bytes = readFileSync(join(folder, id)), decipher = createDecipheriv("aes-256-gcm", secret, bytes.subarray(0, NONCE));
      decipher.setAAD(tied(id, person)).setAuthTag(bytes.subarray(NONCE, NONCE + TAG));
      return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(NONCE + TAG)), decipher.final()]).toString("utf8"));
    } catch { return null; }
  }
  const erase = (id) => { rmSync(join(folder, id), { force: true }); settle(); };
  const OWN = "own";

  return {
    now, db,
    // ---- How OikSys is registered in the program
    registration: () => all("SELECT * FROM registration")[0] ?? null,
    secretOf: (one) => open(one.id, null)?.secret ?? null,
    register(client, value) {
      const before = this.registration(), id = randomUUID();
      write(id, null, { secret: value });
      run("INSERT INTO registration VALUES (1, ?, ?, ?) ON CONFLICT (one) DO UPDATE SET id = excluded.id, client = excluded.client, since = excluded.since", id, client, now());
      if (before) erase(before.id);
    },
    /** Erases the secret. Whose it was stays, so that the same one is known when it comes back. */
    forget() { const one = this.registration(); if (one) erase(one.id); },
    /** A secret of this server that is with the keys, so no copy takes it. The first time it is made. */
    ownSecret() {
      const there = open(OWN, null)?.secret;
      if (there) return there;
      const made = randomBytes(32).toString("base64url");
      write(OWN, null, { secret: made });
      return made;
    },

    // ---- The account of each person
    connections: () => all("SELECT * FROM connections ORDER BY since"),
    own: (person) => all("SELECT * FROM connections WHERE person = ?", person)[0] ?? null,
    holder: (account) => all("SELECT * FROM connections WHERE account = ?", account)[0] ?? null,
    /** `{ access, refresh, ends }`, or null: there are none, or they do not open. */
    keysOf: (one) => open(one.id, one.person),
    /** The file goes first: a cut before the row leaves one of nobody, that the round takes away. */
    connect({ person, generation, account, name, keys }) {
      const id = randomUUID(), before = this.own(person);
      write(id, person, keys);
      together(() => {
        if (before) run("DELETE FROM connections WHERE id = ?", before.id);
        run("INSERT INTO connections VALUES (?, ?, ?, ?, ?, 'connected', ?, ?)", id, person, generation, account, name, now(), now() + YEAR);
      });
      if (before) erase(before.id);
      return this.own(person);
    },
    renewed: (one, keys) => write(one.id, one.person, keys),
    marked: (one, account) => run("UPDATE connections SET account = ? WHERE id = ?", account, one.id),
    refused: (one) => run("UPDATE connections SET state = 'refused' WHERE id = ?", one.id),
    remove(one) { erase(one.id); run("DELETE FROM connections WHERE id = ?", one.id); },
    tidy() {
      const right = new Set([OWN, ...all("SELECT id FROM connections UNION SELECT id FROM registration").map(({ id }) => id)]);
      for (const name of readdirSync(folder)) if (!right.has(name)) rmSync(join(folder, name), { force: true });
    },

    // ---- The actions, for everybody
    actions: () => new Map(all("SELECT * FROM actions").map((one) => [one.name, { ...one, accepted: JSON.parse(one.accepted), seen: JSON.parse(one.seen) }])),
    listed: () => all("SELECT at, others FROM lists")[0] ?? null,
    /** What the program says now of the actions of the card. One that was accepted and is not the same closes here, and stays closed. */
    saw(found, names) {
      const closed = [];
      together(() => {
        for (const name of names) {
          const one = found.get(name), known = all("SELECT * FROM actions WHERE name = ?", name)[0];
          if (!one) continue;
          run("INSERT INTO actions VALUES (?, 'off', NULL, NULL, ?) ON CONFLICT (name) DO UPDATE SET seen = excluded.seen", name, JSON.stringify(one));
          if (known?.state === "on" && JSON.parse(known.accepted).print !== one.print) { run("UPDATE actions SET state = 'changed' WHERE name = ?", name); closed.push(name); }
        }
        run("INSERT INTO lists VALUES (1, ?, ?) ON CONFLICT (one) DO UPDATE SET at = excluded.at, others = excluded.others", now(), [...found.keys()].filter((name) => !names.includes(name)).length);
      });
      return closed;
    },
    accept: (name) => run("UPDATE actions SET state = 'on', accepted = seen, accepted_at = ? WHERE name = ?", now(), name),
    close: (name) => run("UPDATE actions SET state = 'off', accepted = NULL, accepted_at = NULL WHERE name = ?", name),

    // ---- What was sent. Only the receipt, without a word: the row is on the disk before the program sees the message.
    claim: (part, person) => run("INSERT INTO sends VALUES (?, ?, ?, 'unknown') ON CONFLICT DO NOTHING", part, person, now()).changes === 1,
    settled: (part, result) => run("UPDATE sends SET result = ? WHERE part = ? AND result = 'unknown'", result, part),
    outcome: (part, person) => all("SELECT result FROM sends WHERE part = ? AND person = ?", part, person)[0]?.result ?? null,

    // ---- The record
    /** What may still be allowed there, until its owner takes it away. */
    leave: ({ person, name, account }, reason) => run("INSERT INTO outside (person, email, reason, at) VALUES (?, ?, ?, ?)", person, name ?? account ?? person, reason, now()),
    note: (actor, what, detail = null) => run("INSERT INTO record VALUES (?, ?, ?, ?)", now(), actor, what, detail),
    record: () => all("SELECT * FROM record ORDER BY rowid"),
    rounded() {
      run("INSERT INTO rounds VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET at = excluded.at", now());
      for (const table of ["sends", "record", "outside"]) run(`DELETE FROM ${table} WHERE at < ?`, now() - RECORD);
    },
  };
}
