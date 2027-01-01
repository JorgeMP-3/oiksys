// What the way out of the mail keeps (docs/contracts/oiksys-mail-v1.md, section 2): the mailboxes, how each one is connected and who may read it,
// which are three things. The keys are files in a folder of their own, which no copy of the installation takes. The rest is a database without a key.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { closeSync, fsyncSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeSync } from "node:fs";
import { join } from "node:path";
import { OWN } from "./providers.mjs";

export const DAY = 86400_000, YEAR = 365 * DAY, RECORD = 400 * DAY;
const NONCE = 12, TAG = 16;
/** The names of the files of the connections: the id of one, and the same while it is being written. */
const WRITTEN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(\.new)?$/;

/**
 * @param {{ folder: string, db: import("node:sqlite").DatabaseSync, credential: string, providers: { id: string, tie: string, accepted?: boolean }[], now?: () => number }} o
 *   `folder`, the one of the keys; `credential`, the one of the application, from which the encryption key comes; `providers`, the ones there are (providers.mjs)
 */
export function openKeep({ folder, db, credential, providers, now = Date.now }) {
  const ties = new Map(providers.map(({ id, tie }) => [id, tie]));
  const secret = Buffer.from(hkdfSync("sha256", credential, Buffer.alloc(0), "oiksys.mail.v1", 32));
  // `people`, `outside` and `rounds` are what the installer reads of any way out (deploy/server/way_out.py): who had a key, which may still work outside, and until when it is known.
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS mailboxes (id TEXT PRIMARY KEY, address TEXT NOT NULL UNIQUE, shared INTEGER NOT NULL CHECK (shared IN (0, 1)));
    CREATE TABLE IF NOT EXISTS connections (id TEXT PRIMARY KEY, mailbox TEXT NOT NULL REFERENCES mailboxes ON DELETE CASCADE, does TEXT NOT NULL CHECK (does IN ('read', 'send')),
      person TEXT, generation TEXT, key TEXT NOT NULL CHECK (key IN ('fixed', 'renewable', 'replaced')), state TEXT NOT NULL CHECK (state IN ('connected', 'refused')),
      since INTEGER NOT NULL, until INTEGER NOT NULL, UNIQUE (mailbox, does));
    CREATE UNIQUE INDEX IF NOT EXISTS one_mailbox_for_each_person ON connections (person, does) WHERE person IS NOT NULL;
    CREATE TABLE IF NOT EXISTS readers (mailbox TEXT NOT NULL REFERENCES mailboxes ON DELETE CASCADE, person TEXT NOT NULL, generation TEXT NOT NULL, PRIMARY KEY (mailbox, person));
    CREATE TABLE IF NOT EXISTS submissions (part TEXT PRIMARY KEY, person TEXT NOT NULL, message TEXT NOT NULL, at INTEGER NOT NULL,
      result TEXT NOT NULL CHECK (result IN ('unknown','accepted')));
    CREATE TABLE IF NOT EXISTS answers (part TEXT PRIMARY KEY REFERENCES submissions ON DELETE CASCADE, letter TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS answers_of_a_letter ON answers (letter);
    CREATE TABLE IF NOT EXISTS outside (n INTEGER PRIMARY KEY AUTOINCREMENT, person TEXT, email TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS record (at INTEGER NOT NULL, actor TEXT, mailbox TEXT NOT NULL, what TEXT NOT NULL, detail TEXT);
    CREATE TABLE IF NOT EXISTS rounds (one INTEGER PRIMARY KEY CHECK (one = 1), at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS connected_with (connection TEXT PRIMARY KEY REFERENCES connections ON DELETE CASCADE, provider TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS signed_as (connection TEXT PRIMARY KEY REFERENCES connections ON DELETE CASCADE, account TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS allowed (provider TEXT PRIMARY KEY, yes INTEGER NOT NULL CHECK (yes IN (0, 1)), person TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS gone (n INTEGER PRIMARY KEY AUTOINCREMENT, person TEXT NOT NULL, address TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lost (person TEXT PRIMARY KEY, address TEXT NOT NULL, provider TEXT NOT NULL, why TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lasting (connection TEXT NOT NULL REFERENCES connections ON DELETE CASCADE, label TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (connection, label));
    CREATE TABLE IF NOT EXISTS gone_by_others (n INTEGER PRIMARY KEY REFERENCES gone ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS outside_in (n INTEGER PRIMARY KEY REFERENCES outside ON DELETE CASCADE, provider TEXT NOT NULL, account TEXT, client TEXT);
    BEGIN IMMEDIATE;
    DROP VIEW IF EXISTS people;
    CREATE VIEW people AS SELECT m.address AS email, c.since AS since, c.state AS state FROM connections c JOIN mailboxes m ON m.id = c.mailbox WHERE c.does = 'read';
    COMMIT;`);
  const run = (sql, ...values) => db.prepare(sql).run(...values), all = (sql, ...values) => db.prepare(sql).all(...values);
  // An id that is written in another way now is still that provider: what was connected with it goes on. If the old one is the id of another, nobody
  // knows of which of the two it was, and the key only opens for the servers that it was given for.
  for (const { id, was } of providers) if (was && was !== id && !ties.has(was)) for (const table of ["connected_with", "allowed"]) db.prepare(`UPDATE OR IGNORE ${table} SET provider = ? WHERE provider = ?`).run(id, was);
  // Which provider each one is of goes apart, so that the version before this one goes on writing its connections. Without it, it is of the one that was alone then.
  const OF = `COALESCE(w.provider, '${OWN}') AS provider`, WITH = "LEFT JOIN connected_with w ON w.connection = c.id", CONNECTED = `SELECT c.*, m.address, m.shared, ${OF}, s.account AS signed FROM connections c JOIN mailboxes m ON m.id = c.mailbox ${WITH} LEFT JOIN signed_as s ON s.connection = c.id`;
  const isOf = (id, provider) => { if (provider !== OWN) run("INSERT INTO connected_with VALUES (?, ?)", id, provider); };
  // How the provider knows the account of a connection, if it said it. It goes apart for the same reason.
  const isBy = (id, signed) => { run("DELETE FROM signed_as WHERE connection = ?", id); if (signed) run("INSERT INTO signed_as VALUES (?, ?)", id, signed); };
  // The file of one connection is of no use to another one, to another mailbox, or in another server. Of a provider that is not here any more, it does not open.
  const tied = (one) => Buffer.from(JSON.stringify([ties.get(one.provider) ?? no(one.provider), one.id, one.mailbox, one.address, one.does, one.person]));
  const no = (provider) => { throw Error("unknown provider " + provider); };
  const settle = () => { const at = openSync(folder, "r"); try { fsyncSync(at); } finally { closeSync(at); } };
  function together(work) {
    db.exec("BEGIN IMMEDIATE");
    try { const done = work(); db.exec("COMMIT"); return done; } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  /** A file that opens only here and for what it is of (`tie`), whole or as it was before. */
  function seal(name, tie, text) {
    const nonce = randomBytes(NONCE), cipher = createCipheriv("aes-256-gcm", secret, nonce).setAAD(tie), body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
    const half = join(folder, name + ".new"), file = openSync(half, "w", 0o600);
    try { writeSync(file, Buffer.concat([nonce, cipher.getAuthTag(), body])); fsyncSync(file); } finally { closeSync(file); }
    renameSync(half, join(folder, name));
    settle();
  }
  function unseal(name, tie) {
    const bytes = readFileSync(join(folder, name)), decipher = createDecipheriv("aes-256-gcm", secret, bytes.subarray(0, NONCE));
    decipher.setAAD(tie).setAuthTag(bytes.subarray(NONCE, NONCE + TAG));
    return Buffer.concat([decipher.update(bytes.subarray(NONCE + TAG)), decipher.final()]).toString("utf8");
  }
  const write = (one, key) => seal(one.id, tied(one), key);
  // How the company is registered in a provider: one file, with the identifier and the secret, so that there is never one without the other. If it is there once for each thing, the one to send is another file.
  const REGISTERED = "registration-", registeredIn = ({ id, tie }, what) => [REGISTERED + id + (what === "send" ? "-send" : ""), Buffer.from(JSON.stringify([REGISTERED, id, tie, ...what === "send" ? [what] : []]))];

  return {
    now, db,
    connection: (id) => all(CONNECTED + " WHERE c.id = ?", id)[0] ?? null,
    connections: () => all(CONNECTED + " ORDER BY m.address"),
    /** The own mailbox of a person, connected to be read, or null. */
    own: (person) => all(CONNECTED + " WHERE c.person = ? AND c.does = 'read' AND m.shared = 0", person)[0] ?? null,
    sending: person => all(CONNECTED + " WHERE c.person = ? AND c.does = 'send' AND m.shared = 0", person)[0] ?? null,
    /** Only the receipt is retained. The unique insert commits before SMTP sees the body, even if the process dies. */
    claim: (part, person, message, letter) => together(() => {
      const mine = run("INSERT INTO submissions VALUES (?,?,?,?,'unknown') ON CONFLICT DO NOTHING", part, person, message, now()).changes === 1;
      // Apart, so that the version before this one goes on writing its receipts.
      if (mine && letter) run("INSERT INTO answers VALUES (?,?)", part, letter);
      return mine;
    }),
    /** What this person sent from here in answer to a letter: `{ at, result }`, the one that is known to have left before any other, or null. */
    answered: (person, letter) => all("SELECT s.at, s.result FROM answers a JOIN submissions s ON s.part = a.part WHERE a.letter = ? AND s.person = ? ORDER BY s.result = 'accepted' DESC, s.at DESC LIMIT 1", letter, person)[0] ?? null,
    /** The provider says that it did nothing with it: it is as if nobody had claimed it. */
    release: part => run("DELETE FROM submissions WHERE part=? AND result='unknown'", part),
    accepted: part => run("UPDATE submissions SET result='accepted' WHERE part=?", part),
    outcome: (part, person) => all("SELECT result FROM submissions WHERE part=? AND person=?", part, person)[0]?.result ?? null,
    /** The shared mailboxes that a person may read, each with the generation they had when it was given to them. */
    shared: (person) => all(`SELECT c.*, m.address, m.shared, r.generation AS given, ${OF} FROM readers r JOIN mailboxes m ON m.id = r.mailbox JOIN connections c ON c.mailbox = m.id AND c.does = 'read' ${WITH} WHERE r.person = ? ORDER BY m.address`, person),
    named: (box) => all("SELECT * FROM mailboxes WHERE address = ?", box)[0] ?? null,
    readers: (mailbox) => all("SELECT person, generation FROM readers WHERE mailbox = ? ORDER BY person", mailbox),
    allow: (mailbox, person, generation) => run("INSERT INTO readers VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET generation = excluded.generation", mailbox, person, generation),
    /** What an agent left in Inicio from a shared mailbox goes with it too: the portal hears of whoever does not read it any more. */
    forbid: (mailbox, person) => together(() => {
      run("INSERT INTO gone (person, address, at) SELECT r.person, m.address, ? FROM readers r JOIN mailboxes m ON m.id = r.mailbox WHERE r.mailbox = ? AND r.person = ?", now(), mailbox, person);
      run("DELETE FROM readers WHERE mailbox = ? AND person = ?", mailbox, person);
    }),

    /** The key of a connection, or null: there is none, or it does not open. */
    keyOf(one) {
      try { return unseal(one.id, tied(one)); } catch { return null; }
    },
    /** The key that a provider gave in the place of the one before, for the same thing: nothing else of the connection changes. */
    renewed: write,
    /** `{ client, secret, since }`, and what else that provider wants, how OikSys says who it is in a provider with a page of its own, or null: it is not registered, or it does not open. */
    registration(provider, what = "read") { try { return JSON.parse(unseal(...registeredIn(provider, what))); } catch { return null; } },
    register(provider, registration, what = "read") { const [name, tie] = registeredIn(provider, what); seal(name, tie, JSON.stringify({ ...registration, since: now() })); },
    /** What else opens something, to be looked for in what comes from outside, because somebody may have sent one by mail: the secrets of the company in every provider and, of the mailbox `one`, the key that sends. */
    secrets(one = null) {
      const sending = one?.person ? this.sending(one.person) : null;
      return [sending && this.keyOf(sending), ...providers.filter(({ page }) => page).flatMap((provider) => ["read", "send"].map((what) => this.registration(provider, what)?.secret))].filter(Boolean);
    },
    unregister(provider, what) { rmSync(join(folder, registeredIn(provider, what)[0]), { force: true }); settle(); },
    /** Connects a mailbox to be read. The file goes first: a cut before the row leaves one of nobody, which the round takes away. */
    connect({ address: box, provider, shared, person = null, generation = null, key, kind, signed = null }) {
      const found = this.named(box), mailbox = found?.id ?? randomUUID(), one = { id: randomUUID(), mailbox, address: box, provider, does: "read", person };
      write(one, key);
      together(() => {
        if (!found) run("INSERT INTO mailboxes VALUES (?, ?, ?)", mailbox, box, Number(shared));
        run("INSERT INTO connections VALUES (?, ?, 'read', ?, ?, ?, 'connected', ?, ?)", one.id, mailbox, person, generation, kind, now(), now() + YEAR);
        isOf(one.id, provider);
        isBy(one.id, signed);
        run("DELETE FROM lost WHERE person = ?", person);
      });
      return this.connection(one.id);
    },
    /** The key to send, after a separate sign-in: the same one, or another if the provider gives one for each thing. A new consent always has a new id. */
    enable(one, key, signed = null) {
      const id = randomUUID();
      write({ ...one, id, does: "send" }, key);
      together(() => {
        run("INSERT INTO connections VALUES (?, ?, 'send', ?, ?, ?, 'connected', ?, ?)", id, one.mailbox, one.person, one.generation, one.key, now(), one.until);
        isOf(id, one.provider);
        isBy(id, signed);
      });
    },
    /** The key of a connection that goes on, with the same provider: a new one in the place of the one before, in one step. */
    replace(one, key, signed = null) {
      if (!one.shared) this.disable(one.person);
      write(one, key);
      together(() => { run("UPDATE connections SET state = 'connected', since = ?, until = ? WHERE id = ?", now(), now() + YEAR, one.id); isBy(one.id, signed); });
      return this.connection(one.id);
    },
    refused(one) {
      if (!one.shared && one.does === "read") this.disable(one.person);
      run("UPDATE connections SET state = 'refused' WHERE id = ?", one.id);
    },
    disable(person) {
      const send = this.sending(person);
      if (send) this.remove(send);
    },
    /** Takes a connection away, with its key. A mailbox of a person goes with it: its address is free again. The ones who read a shared one stay. `why`, if it was not its person: they are told in Buzón until they connect one. */
    remove(one, why = null) {
      if (!one.shared && one.does === "read") this.disable(one.person);
      rmSync(join(folder, one.id), { force: true });
      settle();
      if (one.does === "send") return run("DELETE FROM connections WHERE id = ?", one.id);
      if (one.shared) return together(() => {
        run("DELETE FROM connections WHERE id = ?", one.id);
        run("INSERT INTO gone (person, address, at) SELECT person, ?, ? FROM readers WHERE mailbox = ?", one.address, now(), one.mailbox);
      });
      // What was prepared from it is in the portal, which hears of it afterwards (mail-out.mjs): both in one step, so that no cut leaves it there.
      return together(() => {
        run("DELETE FROM mailboxes WHERE id = ?", one.mailbox);
        const at = now(), { lastInsertRowid: n } = run("INSERT INTO gone (person, address, at) VALUES (?, ?, ?)", one.person, one.address, at);
        run("DELETE FROM lost WHERE person = ?", one.person);
        if (why) { run("INSERT INTO gone_by_others VALUES (?)", n); run("INSERT INTO lost VALUES (?, ?, ?, ?, ?)", one.person, one.address, one.provider, why, at); }
      });
    },
    /** An answer to a question of the provider that lasts, by the name that the provider gives it: Buzón says that it was given, and when. One that does not last is not written. */
    lasts(one, { label, lasts = false }) { if (lasts) run("INSERT INTO lasting VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET at = excluded.at", one.id, label, now()); },
    /** The ones that are still good in a provider that keeps them for so many days, the newest first. */
    lasting: (one, days) => all("SELECT label, at FROM lasting WHERE connection = ? AND at > ? ORDER BY at DESC, label", one.id, now() - days * 86400_000),
    /** The mailbox that this person had and that somebody or something else ended, `{ address, provider, why, at }`, or null: they have one, never had one or ended it themselves. */
    lost: (person) => all("SELECT address, provider, why, at FROM lost WHERE person = ? AND NOT EXISTS (SELECT 1 FROM connections c JOIN mailboxes m ON m.id = c.mailbox WHERE c.person = lost.person AND c.does = 'read' AND m.shared = 0)", person)[0] ?? null,
    /** The mailboxes of a person that are not connected any more, until the portal has deleted what was prepared from them (`told`). `by_others`: it was not that person who ended it. */
    gone: () => all("SELECT g.*, o.n IS NOT NULL AS by_others FROM gone g LEFT JOIN gone_by_others o ON o.n = g.n ORDER BY g.n"),
    told: (n) => run("DELETE FROM gone WHERE n = ?", n),
    forget: (mailbox) => run("DELETE FROM mailboxes WHERE id = ?", mailbox),
    /** Whether the people may choose this provider: what whoever administers said last or, until then, whether it came with the installation. */
    allowed: ({ id, accepted = false }) => { const [said] = all("SELECT yes FROM allowed WHERE provider = ?", id); return said ? said.yes === 1 : accepted; },
    decide: (provider, yes, person) => run("INSERT INTO allowed VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET yes = excluded.yes, person = excluded.person, at = excluded.at", provider, Number(yes), person, now()),
    mailboxes: () => all("SELECT * FROM mailboxes WHERE shared = 1 ORDER BY address"),
    /** Files of no connection, and a registration half written: a cut between a file and its row, before anybody was told that it was kept. Only the ones that `write` makes: another
     *  file here is of a later version, which keeps what a provider shows only once, and going back to this one must not lose it. */
    tidy() {
      const right = new Set(all("SELECT id FROM connections").map(({ id }) => id));
      for (const name of readdirSync(folder)) if (WRITTEN.test(name) && !right.has(name) || name.startsWith(REGISTERED) && name.endsWith(".new")) rmSync(join(folder, name), { force: true });
    },

    /** What may still work outside, until its owner changes it there, or its provider says that it ended (`unleave`, with what this gives). `client`, the registration of the company that it was given to. */
    leave({ person, address: email, provider = null, signed = null }, reason, client = null) {
      return together(() => {
        const { lastInsertRowid: n } = run("INSERT INTO outside (person, email, reason, at) VALUES (?, ?, ?, ?)", person, email, reason, now());
        if (provider) run("INSERT INTO outside_in VALUES (?, ?, ?, ?)", n, provider, signed, client);
        return n;
      });
    },
    /** A provider with a page of its own ends at once all that an account gave to one registration, so what was left of it before goes too. */
    unleave: (n) => run("DELETE FROM outside WHERE n = ? OR n IN (SELECT a.n FROM outside_in a JOIN outside_in b ON b.n = ? AND a.provider = b.provider AND a.account = b.account AND a.client = b.client)", n, n),
    left: () => all("SELECT o.*, i.provider FROM outside o LEFT JOIN outside_in i ON i.n = o.n ORDER BY o.n"),
    /** Its owner has ended it there, and whoever administers says so: the lines of that address in that provider, until the one that they read. */
    settled: (n) => run("DELETE FROM outside WHERE n IN (SELECT o.n FROM outside o LEFT JOIN outside_in i ON i.n = o.n WHERE o.n <= ? AND o.email = (SELECT email FROM outside WHERE n = ?) AND i.provider IS (SELECT provider FROM outside_in WHERE n = ?))", n, n, n),
    note: (actor, box, what, detail = null) => run("INSERT INTO record VALUES (?, ?, ?, ?, ?)", now(), actor, box, what, detail),
    record: () => all("SELECT * FROM record ORDER BY rowid"),
    rounded() {
      run("INSERT INTO rounds VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET at = excluded.at", now());
      run("DELETE FROM submissions WHERE at < ?", now() - RECORD);
      run("DELETE FROM record WHERE at < ?", now() - RECORD);
      run("DELETE FROM outside WHERE at < ?", now() - RECORD);
      run("DELETE FROM lost WHERE at < ?", now() - RECORD);
    },
  };
}
