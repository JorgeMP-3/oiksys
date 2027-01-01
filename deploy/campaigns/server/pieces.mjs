// What is kept of each piece, and what the portal shows of them. Who may see or change one is asked before (application.mjs).
// Everything is in one file of SQLite, pictures too: a version and its picture are written together or not at all, and a copy of
// the installation never has one without the other.
import t from "./es.mjs";

const API = "/api/campanas/v1/";
const DAY = /^20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, CLIENT = /^cl_[A-Za-z0-9]{1,60}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const addDays = (day, n) => new Date(Date.parse(day + "T12:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
// Text and nothing else: a list with one inside would pass the pattern too, and reach the database.
const uuid = (id) => typeof id === "string" && UUID.test(id), clientId = (id) => typeof id === "string" && CLIENT.test(id);
const real = (day) => DAY.test(day) && addDays(day, 0) === day;
/** Today where the company is: the installer sets TZ to its zone. */
export const localDay = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
// Without what does not show and changes how the rest is read: a name that says «cartel.psd» is the one that was written. What
// joins two drawings into one, as in many of a phone, stays. With nothing to see in it, nothing has been written.
const SEEN = /[^\p{Cc}\p{Cf}\p{Z}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u;
const clean = (text, most, lines = false) => {
  if (typeof text !== "string") return "";
  const said = text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[^\P{Cf}\u200d]/gu, "").replace(lines ? /[^\P{Cc}\n]/gu : /\p{Cc}/gu, " ").replace(/[\p{Zl}\p{Zp}]/gu, " ").trim();
  return said.length <= most && SEEN.test(said) ? said : "";
};

/** As it is looked for: small letters without accents. */
export const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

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

/** What somebody asked for is not right (422), is not theirs (404), has changed meanwhile (409) or has to be uploaded again (410). */
export class Refused extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
export const HALF_WAY = 86400_000, WAITING = 5;
const HOUR = 3600_000, WEEK = 7 * 24 * HOUR;
/** How many pieces of a client the portal shows on its page, and how many it says that are more. `RECENT`: how many of the last approved ones Inicio gets, and of the ones withdrawn today. `FOUND`: how many a search. */
export const SHOWN = 12, RECENT = 20, FOUND = 10;

export function pieces(db, { retention, day = localDay, now = Date.now }) {
  // Another process may have it for a moment, as when root takes a piece away (remove.mjs): it is waited for.
  db.exec("PRAGMA busy_timeout = 3000");
  // Before the first table, or never: what is deleted gives its room back to the disk, which the database of the portal shares.
  db.exec("PRAGMA auto_vacuum = INCREMENTAL; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON");
  // `pictures` is also where an upload waits: until a version names it, it is nobody's but of whoever sent it.
  // `person`, `made_by`: the identifier. An application does not know the names of people: the portal says them (oiksys-bff-people-v1.md).
  db.exec(`CREATE TABLE IF NOT EXISTS pieces (id TEXT PRIMARY KEY, client TEXT NOT NULL, name TEXT NOT NULL, due TEXT,
      made_by TEXT NOT NULL, made_at INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS pictures (id TEXT PRIMARY KEY, person TEXT NOT NULL, client TEXT NOT NULL, sent_at INTEGER NOT NULL,
      width INTEGER NOT NULL, height INTEGER NOT NULL, small BLOB NOT NULL, picture BLOB NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS versions (piece TEXT NOT NULL REFERENCES pieces (id), n INTEGER NOT NULL,
      picture TEXT NOT NULL UNIQUE REFERENCES pictures (id), file TEXT NOT NULL,
      made_by TEXT NOT NULL, made_at INTEGER NOT NULL, PRIMARY KEY (piece, n)) STRICT;
    CREATE TABLE IF NOT EXISTS decisions (piece TEXT NOT NULL, n INTEGER NOT NULL, id TEXT NOT NULL UNIQUE, what TEXT NOT NULL,
      text TEXT NOT NULL, person TEXT NOT NULL, made_at INTEGER NOT NULL, PRIMARY KEY (piece, n),
      FOREIGN KEY (piece, n) REFERENCES versions (piece, n)) STRICT;
    CREATE TABLE IF NOT EXISTS work_opened (picture TEXT NOT NULL REFERENCES pictures (id) ON DELETE CASCADE,
      person TEXT NOT NULL, PRIMARY KEY (picture, person)) STRICT;
    CREATE TABLE IF NOT EXISTS withdrawn (id TEXT PRIMARY KEY, client TEXT NOT NULL, name TEXT NOT NULL, due TEXT,
      person TEXT NOT NULL, made_at INTEGER NOT NULL, versions TEXT NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS by_arrival ON versions (made_at);
    PRAGMA user_version = 1`);
  // `folded`: the name as it is looked for. A version of before 1.7.2 opens this file, and what it writes has none until this one is back.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('pieces') WHERE name = 'folded'").get()) db.exec("ALTER TABLE pieces ADD COLUMN folded TEXT");
  db.exec(`CREATE INDEX IF NOT EXISTS pieces_by_client ON pieces (client);
    CREATE INDEX IF NOT EXISTS pieces_to_fold ON pieces (id) WHERE folded IS NULL`);
  db.function("plain", { deterministic: true }, plain);
  const toFold = db.prepare("SELECT 1 FROM pieces WHERE folded IS NULL LIMIT 1"), fold = db.prepare("UPDATE pieces SET folded = plain(name) WHERE folded IS NULL");
  const foldAll = () => { if (toFold.get()) fold.run(); };
  foldAll();
  // Each piece with its last version, what was decided of it, and which one is good: the last one that was approved. `owner`, who
  // uploaded the piece; `shared`, whether somebody else has uploaded a version of it.
  const LAST = `SELECT p.id, p.client, p.name, p.due, v.n, v.picture, v.file, v.made_by, v.made_at, d.what, d.text, d.person, d.made_at AS decided_at,
      g.n AS good, g.file AS good_file, p.made_by AS owner, EXISTS (SELECT 1 FROM versions WHERE piece = p.id AND made_by <> p.made_by) AS shared
    FROM pieces p JOIN versions v ON v.piece = p.id AND v.n = (SELECT max(n) FROM versions WHERE piece = p.id)
    LEFT JOIN decisions d ON d.piece = v.piece AND d.n = v.n
    LEFT JOIN versions g ON g.piece = p.id AND g.n = (SELECT max(n) FROM decisions WHERE piece = p.id AND what = 'approve')`;
  // The same as stateOf, for a search.
  const STATE = "CASE d.what WHEN 'approve' THEN 'approved' WHEN 'changes' THEN 'changes' ELSE 'review' END";
  const byDay = " ORDER BY p.due IS NULL, p.due, p.name, p.id";
  const forClient = db.prepare(LAST + " WHERE p.client = ?" + byDay);
  const every = db.prepare(LAST + byDay), one = db.prepare(LAST + " WHERE p.id = ?");
  const history = db.prepare(`SELECT v.n, v.picture, v.file, v.made_by, v.made_at, i.width, i.height, d.what, d.text, d.person, d.made_at AS decided_at
    FROM versions v JOIN pictures i ON i.id = v.picture LEFT JOIN decisions d ON d.piece = v.piece AND d.n = v.n WHERE v.piece = ? ORDER BY v.n DESC`);
  const whose = db.prepare("SELECT p.client, v.piece, v.n, v.made_by FROM versions v JOIN pieces p ON p.id = v.piece WHERE v.picture = ?");
  // The portal needs neither the name nor the image. Never return an old version or a decided one.
  const pending = db.prepare(`SELECT p.id, p.client, v.n, v.made_by, v.made_at,
      (SELECT json_group_array(person) FROM work_opened WHERE picture=v.picture) AS opened
    FROM versions v JOIN pieces p ON p.id = v.piece
    WHERE v.made_at >= ? AND v.n = (SELECT max(n) FROM versions WHERE piece = p.id)
      AND NOT EXISTS (SELECT 1 FROM decisions WHERE piece=v.piece AND n=v.n)
    ORDER BY v.made_at DESC LIMIT 2000`);
  const saw = db.prepare(`INSERT OR IGNORE INTO work_opened (picture, person)
    SELECT picture, ? FROM versions v WHERE picture=? AND made_by<>? AND made_at>=?
      AND NOT EXISTS (SELECT 1 FROM decisions WHERE piece=v.piece AND n=v.n)`);
  const saidBefore = db.prepare(`SELECT v.n, v.picture, d.what, d.text, d.person, d.made_at AS decided_at FROM decisions d JOIN versions v ON v.piece = d.piece AND v.n = d.n
    WHERE d.piece = ? AND d.n < ? ORDER BY d.n DESC LIMIT 1`);
  // What was withdrawn is in no other table, so that nothing that reads the pieces has to remember to leave it out. This is its record.
  const withdrawal = db.prepare("SELECT id, client, name, due, person, made_at, versions FROM withdrawn WHERE id = ?");
  const lately = db.prepare("SELECT id, client, name, due, person, made_at FROM withdrawn WHERE made_at >= ? ORDER BY made_at DESC, id");
  /**
   * What was withdrawn today and waited for this person, with whoever withdrew it and when: it is no longer in their Inicio, and nobody
   * else tells them. Only of a client where they decide now. One whose last version had an answer already waited for nobody.
   */
  function takenFrom({ reads, can, person: who }) {
    const today = localDay(new Date(now())), told = [];
    for (const { id, client, name, due, person, made_at: at } of lately.all(now() - 2 * 86400_000)) {
      if (told.length === RECENT) break;
      if (!reads.has(client) || !can.approve.has(client) || person === who || localDay(new Date(at)) !== today) continue;
      const [last] = JSON.parse(withdrawal.get(id).versions);
      if (!last.decision) told.push({ id, title: name, due, client: { id: client }, person: { id: person }, since: iso(last.made_at), at: iso(at) });
    }
    return told;
  }
  /** For whoever comes after it: a change to what is no longer there says why, and nothing brings it back. */
  function mustStay(id) { if (withdrawal.get(String(id))) throw new Refused(409, "withdrawn"); }
  const waits = db.prepare("SELECT person, client FROM pictures WHERE id = ? AND NOT EXISTS (SELECT 1 FROM versions WHERE picture = pictures.id)");

  const stateOf = ({ what }) => (what === "approve" ? "approved" : what === "changes" ? "changes" : "review");
  const sizeOf = db.prepare("SELECT width, height FROM pictures WHERE id = ?");
  const work = (items) => ({ schema_version: "oiksys-work.v1", items }), iso = (time) => new Date(time).toISOString();
  /** Its last version as the portal draws it (docs/contracts/oiksys-work-v1.md): the addresses check whose client it is each time. */
  const pictureOf = ({ name, n, picture }) => ({ src: API + "imagen?v=" + picture, small: API + "miniatura?v=" + picture, ...sizeOf.get(picture), alt: t.picture(name, n) });
  /** What was said of it the last time, when it was a change: whoever looks at the new one sees what it answers. */
  function beforeOf(piece) {
    const last = saidBefore.get(piece.id, piece.n);
    return last?.what === "changes" ? { before: { picture: pictureOf({ ...last, name: piece.name }), person: { id: last.person }, text: last.text, at: iso(last.decided_at) } } : {};
  }
  const readable = (reads) => every.all().filter(({ client }) => reads.has(client));
  /** What this person can do with it now. Whoever uploaded a version does not decide on it: another one has to have seen it. */
  const doable = (piece, person, can) => ({ upload: can.edit.has(piece.client), decide: can.approve.has(piece.client) && !piece.what && piece.made_by !== person,
    withdraw: can.edit.has(piece.client) && piece.owner === person && !piece.shared && !piece.good });
  const said = (row, person) => (row.what ? { what: row.what, text: row.text, at: row.decided_at, own: row.person === person, by: row.person } : null);
  const shown = (piece, person, can) => ({ id: piece.id, client: piece.client, name: piece.name, due: piece.due, state: stateOf(piece), n: piece.n, picture: piece.picture, ...sizeOf.get(piece.picture), file: piece.file,
    at: piece.made_at, own: piece.made_by === person, by: piece.made_by, decision: said(piece, person), good: piece.good ? { n: piece.good, file: piece.good_file } : null, can: doable(piece, person, can) });

  /**
   * What waits for this person in a piece, as Inicio says it, or null. For whoever may decide, a version that nobody has decided on, with
   * what they can answer and which version they answer about; for whoever uploaded one, the change that was asked for.
   */
  function rowOf(piece, person, can) {
    const { upload, decide } = doable(piece, person, can), changes = !decide && upload && piece.what === "changes" && piece.made_by === person;
    if (!decide && !changes) return null;
    // `context` says it to a portal of before, that knows neither who nor what is asked.
    const row = { id: piece.id, title: piece.name, due: piece.due, client: { id: piece.client }, picture: pictureOf(piece) };
    return decide ? { ...row, context: t.home.review(piece.n), text: t.home.look, person: { id: piece.made_by }, asks: t.home.asks, since: iso(piece.made_at), revision: piece.n, answers: t.home.answers(piece.n, piece.file), ...beforeOf(piece) }
      : { ...row, context: t.home.changes(piece.n), text: piece.text, person: { id: piece.person }, asks: t.home.asksChange, since: iso(piece.decided_at) };
  }

  function together(write) {
    db.exec("BEGIN IMMEDIATE");
    try { const done = write(); db.exec("COMMIT"); return done; } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  /** The version that this upload already made, for whoever asks again because the answer was lost. */
  function madeBefore({ id, picture }, person) {
    const made = whose.get(picture);
    return made?.piece === id && made.made_by === person ? { id, n: made.n } : null;
  }
  /** Looked at first: whoever names a picture that is not theirs reads the same, whether there is one or not. */
  function mustWait(picture, client, person) {
    const waiting = waits.get(picture);
    if (!waiting || waiting.person !== person || waiting.client !== client) throw new Refused(410, "upload_again");
  }
  function write({ id, picture, file }, n, person) {
    db.prepare("INSERT INTO versions (piece, n, picture, file, made_by, made_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, n, picture, clean(file, 160), person, now());
    return { id, n };
  }
  const named = ({ id, picture, file }) => uuid(id) && uuid(picture) && clean(file, 160);
  /** A piece with everything that is of it. */
  function away(id) {
    const pictures = history.all(id).map(({ picture }) => picture);
    for (const table of ["decisions", "versions"]) db.prepare(`DELETE FROM ${table} WHERE piece = ?`).run(id);
    db.prepare("DELETE FROM pieces WHERE id = ?").run(id);
    for (const picture of pictures) db.prepare("DELETE FROM pictures WHERE id = ?").run(picture);
  }
  /** The room of what was deleted goes back to the disk. */
  const giveBack = () => db.exec("PRAGMA incremental_vacuum; PRAGMA wal_checkpoint(TRUNCATE)");

  return {
    today: day,
    find: (id) => one.get(String(id)) ?? null,
    // A thumbnail, the home list and the gallery never come here. Each upload has its own picture.
    opened(picture, person) { saw.run(person, picture, person, now() - WEEK); },
    waiting(history) {
      return pending.all(now() - (history ? WEEK : HOUR)).map(row => ({ ...row, opened: JSON.parse(row.opened) }));
    },
    /** Whose client a piece is, also when it has been withdrawn: whoever changes it is asked for their permission before being told so. */
    clientOfPiece: (id) => (one.get(String(id)) ?? withdrawal.get(String(id)))?.client ?? null,
    /** Whose client a picture is, when a version has it. */
    clientOf: (picture) => whose.get(String(picture))?.client ?? null,
    picture: (id) => db.prepare("SELECT picture FROM pictures WHERE id = ?").get(id).picture,
    small: (id) => db.prepare("SELECT small FROM pictures WHERE id = ?").get(id).small,

    /** First step of an upload: it waits here, and nobody sees it. Sent again, it takes the place of the one before. */
    keep({ id, client, small, picture }, person) {
      if (!uuid(id) || !clientId(client) || !small || !picture) throw new Refused(422, "invalid_picture");
      const before = db.prepare("SELECT person FROM pictures WHERE id = ?").get(id);
      if (before && before.person !== person) throw new Refused(409, "version_conflict");
      if (whose.get(id)) return { id };
      return together(() => {
        db.prepare("INSERT OR REPLACE INTO pictures (id, person, client, sent_at, width, height, small, picture) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .run(id, person, client, now(), picture.width, picture.height, small.bytes, picture.bytes);
        // Whoever uploads again and again without finishing does not fill the disk: only their last ones wait.
        db.prepare(`DELETE FROM pictures WHERE id IN (SELECT id FROM pictures WHERE person = ? AND NOT EXISTS (SELECT 1 FROM versions WHERE picture = pictures.id)
          ORDER BY sent_at DESC, rowid DESC LIMIT -1 OFFSET ?)`).run(person, WAITING);
        return { id };
      });
    },
    /** Second step: a new piece, with its first version. The browser names both, so asking twice makes one. */
    make(asked, person) {
      const name = clean(asked.name, 120);
      if (!named(asked) || !clientId(asked.client) || !name || !real(asked.due ?? "")) throw new Refused(422, "invalid_request");
      return together(() => {
        // Their permission is for the client that they name. That it was withdrawn is only for whoever names its own; for the rest it is one more that is there.
        const withdrawn = withdrawal.get(String(asked.id));
        if (withdrawn?.client === asked.client) mustStay(asked.id);
        const before = madeBefore(asked, person);
        if (before) return before;
        mustWait(asked.picture, asked.client, person);
        if (withdrawn || one.get(asked.id)) throw new Refused(409, "version_conflict");
        db.prepare("INSERT INTO pieces (id, client, name, due, made_by, made_at, folded) VALUES (?, ?, ?, ?, ?, ?, ?)").run(asked.id, asked.client, name, asked.due, person, now(), plain(name));
        return write(asked, 1, person);
      });
    },
    /** Or another version of one. `after`: the last one that this person was seeing. */
    add(asked, person) {
      if (!named(asked) || !Number.isSafeInteger(asked.after)) throw new Refused(422, "invalid_request");
      return together(() => {
        const before = madeBefore(asked, person), piece = one.get(asked.id);
        if (before) return before;
        mustStay(asked.id);
        if (!piece) throw new Refused(404, "not_found");
        if (piece.n !== asked.after) throw new Refused(409, "version_conflict");
        mustWait(asked.picture, piece.client, person);
        return write(asked, piece.n + 1, person);
      });
    },
    /**
     * One write says whether it was in time: the version is still the last one, nobody has decided on it, and it is of somebody
     * else. `key` names the press: the same one again, because the answer was lost, is not another decision.
     */
    decide({ id, n, key, decision, text }, person) {
      const words = clean(text ?? "", 2000, true);
      if (!uuid(id) || !uuid(key) || !Number.isSafeInteger(n) || !["approve", "changes"].includes(decision) || (decision === "changes" ? !words : Boolean(text))) throw new Refused(422, "invalid_request");
      const before = db.prepare("SELECT * FROM decisions WHERE id = ?").get(key);
      if (before) {
        if (before.piece === id && before.n === n && before.what === decision && before.text === words && before.person === person) return { id, n };
        throw new Refused(409, "version_conflict");
      }
      const { changes } = db.prepare(`INSERT INTO decisions (piece, n, id, what, text, person, made_at)
        SELECT v.piece, v.n, ?, ?, ?, ?, ? FROM versions v WHERE v.piece = ? AND v.n = ? AND v.made_by <> ?
          AND v.n = (SELECT max(n) FROM versions WHERE piece = v.piece) AND NOT EXISTS (SELECT 1 FROM decisions WHERE piece = v.piece AND n = v.n)`)
        .run(key, decision, words, person, now(), id, n, person);
      if (changes) return { id, n };
      mustStay(id);
      const piece = one.get(id);
      if (!piece) throw new Refused(404, "not_found");
      if (piece.n === n && !piece.what && piece.made_by === person) throw new Refused(403, "own_version");
      // Which of the two it was: whoever pressed looks at the new one, or is told that it is already said.
      throw new Refused(409, piece.n > n ? "newer_version" : piece.n === n && piece.what ? "already_answered" : "version_conflict");
    },

    /**
     * Whoever uploaded a piece by mistake takes it back, while nobody has approved it and every version is theirs. `n`: the last one that
     * they were seeing. Its pictures go at once. What it was, and who withdrew it and when, stays as long as a piece does.
     * Asked for again, because the answer was lost, it is the same one.
     */
    withdraw({ id, n }, person) {
      if (!uuid(id) || !Number.isSafeInteger(n)) throw new Refused(422, "invalid_request");
      const done = together(() => {
        if (withdrawal.get(id)?.person === person) return false;
        mustStay(id);
        const piece = one.get(id);
        if (!piece) throw new Refused(404, "not_found");
        if (piece.owner !== person) throw new Refused(403, "not_yours");
        if (piece.good) throw new Refused(409, "already_answered");
        if (piece.n !== n) throw new Refused(409, "newer_version");
        if (piece.shared) throw new Refused(403, "not_yours");
        const versions = history.all(id).map(({ n, file, made_by, made_at, what, text, person, decided_at }) => ({ n, file, made_by, made_at, ...(what && { decision: { what, text, person, made_at: decided_at } }) }));
        db.prepare("INSERT INTO withdrawn (id, client, name, due, person, made_at, versions) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, piece.client, piece.name, piece.due, person, now(), JSON.stringify(versions));
        away(id);
        return true;
      });
      if (done) giveBack();
      return { id };
    },

    /** `reads`: the clients whose pieces this person sees; `can`: the ones where they upload or decide. `approved`: how many of the ones that are done. */
    list({ reads, can, person, client = null, approved = 30 }) {
      if (!Number.isInteger(approved) || approved < 1 || approved > 3000) throw new Refused(422, "invalid_request");
      const all = readable(reads).filter((piece) => client === null || piece.client === client), open = all.filter((piece) => piece.what !== "approve");
      const done = all.filter((piece) => piece.what === "approve").sort((a, b) => b.decided_at - a.decided_at);
      return { today: day(), me: person, items: [...open, ...done.slice(0, approved)].map((piece) => shown(piece, person, can)), more: Math.max(0, done.length - approved) };
    },
    /** The clients of the pieces whose last version is of this person and nobody has decided on. */
    waitingFrom: (person) => new Set(every.all().filter(({ what, made_by }) => !what && made_by === person).map(({ client }) => client)),
    detail(id, person, can) {
      const piece = one.get(String(id));
      return { ...shown(piece, person, can), today: day(), versions: history.all(piece.id).map((row) => ({ n: row.n, picture: row.picture, file: row.file, width: row.width, height: row.height, at: row.made_at, own: row.made_by === person, by: row.made_by, decision: said(row, person) })) };
    },
    /**
     * The rows of Inicio: what waits for this person. `recent`, what was approved since yesterday began, and `withdrawn`, what waited for them and was withdrawn today. They never carry `completion`: that one does not wait until the picture has been seen.
     */
    home({ reads, can, person }) {
      const all = readable(reads), yesterday = addDays(day(), -1);
      const approved = all.filter((piece) => piece.what === "approve").sort((a, b) => b.decided_at - a.decided_at);
      const recent = approved.slice(0, RECENT).filter((piece) => localDay(new Date(piece.decided_at)) >= yesterday);
      const items = all.map((piece) => rowOf(piece, person, can)).filter(Boolean);
      // Only a finished version can stand in for the empty queue. No draft or answer text.
      const preview = (piece) => ({ id: piece.id, title: piece.name, client: { id: piece.client }, picture: pictureOf(piece), person: { id: piece.person }, state: t.state.approved, at: iso(piece.decided_at) });
      return { ...work(items), recent: recent.map(preview), ...(!items.length && { latest: approved.slice(0, 3).map(preview) }), withdrawn: takenFrom({ reads, can, person }) };
    },
    /**
     * What somebody looks for, approved or not: `words`, each one with the clients that are called so. First what waits, by day, and then
     * what was approved, the last one first. One that waits for this person says it as in Inicio, and can be answered there.
     * SQLite reads only what is of their clients, and gives one more than what is shown: everybody else waits while it looks.
     */
    found({ reads, can, person, words }) {
      foldAll();
      const asked = words.filter(({ word }) => !plain(t.kind).includes(word)), saying = (word) => JSON.stringify(Object.keys(t.state).filter((state) => plain(t.state[state]).includes(word)));
      const first = "ORDER BY d.what IS 'approve', CASE d.what WHEN 'approve' THEN -d.made_at END, p.due IS NULL, p.due, p.name, p.id LIMIT ?";
      const some = byWords(reads, asked).flatMap(({ left, clients }) => db.prepare(`SELECT p.id FROM pieces p INDEXED BY pieces_by_client JOIN versions v ON v.piece = p.id AND v.n = (SELECT max(n) FROM versions WHERE piece = p.id)
        LEFT JOIN decisions d ON d.piece = v.piece AND d.n = v.n WHERE p.client IN (SELECT value FROM json_each(?))
        ${left.map((word) => `AND (instr(p.folded, ?) ${saying(word) === "[]" ? "" : `OR ${STATE} IN (SELECT value FROM json_each(?))`})`).join(" ")} ${first}`)
        .all(JSON.stringify(clients), ...left.flatMap((word) => (saying(word) === "[]" ? [word] : [word, saying(word)])), FOUND + 1));
      const hits = db.prepare(`${LAST} WHERE p.id IN (SELECT value FROM json_each(?)) ${first}`).all(JSON.stringify(some.map(({ id }) => id)), FOUND + 1);
      return { schema_version: "oiksys-work.v1", more: hits.length > FOUND, found: hits.slice(0, FOUND).map((piece) => ({ ...(rowOf(piece, person, can) ?? { id: piece.id, title: piece.name, due: piece.due, client: { id: piece.client }, picture: pictureOf(piece) }), state: t.state[stateOf(piece)], done: piece.what === "approve" })) };
    },
    /**
     * The block of a client's page: what waits, and which file is the good one of the last piece that was approved. `work`, the pieces
     * themselves: first what waits, by day, and then what was approved, the last one first. `more`, how many are not there.
     */
    record(client) {
      const all = forClient.all(client), of = (state) => all.filter((piece) => stateOf(piece) === state);
      const line = (label, list) => (list.length ? [{ label, text: t.several(list.map(({ name }) => name)) }] : []), done = of("approved").sort((a, b) => b.decided_at - a.decided_at), [last] = done;
      const pieces = [...of("review"), ...of("changes"), ...done], seen = pieces.slice(0, SHOWN).map((piece) => {
        const state = stateOf(piece);
        return { id: piece.id, title: piece.name, due: piece.due, picture: pictureOf(piece), person: { id: piece.person ?? piece.made_by }, state: t.state[state], since: iso(piece.decided_at ?? piece.made_at), ...(state === "approved" && { done: true, text: piece.good_file }) };
      });
      return { ...work([...line(t.groups.review, of("review")), ...line(t.groups.changes, of("changes")), ...(last ? [{ label: t.lastGood, text: t.goodOf(last.name, last.good_file) }] : [])]), work: seen, more: pieces.length - seen.length, client_id: client };
    },

    /** What was left half way goes after a day; a piece, whole and with its pictures, when nothing has happened to it for the declared time. */
    forget() {
      const last = addDays(day(), -retention), before = now() - retention * 86400_000;
      const gone = together(() => {
        const old = db.prepare(`SELECT id FROM pieces p WHERE (due IS NULL OR due < ?) AND NOT EXISTS (SELECT 1 FROM versions WHERE piece = p.id AND made_at >= ?)
          AND NOT EXISTS (SELECT 1 FROM decisions WHERE piece = p.id AND made_at >= ?)`).all(last, before, before);
        for (const { id } of old) away(id);
        db.prepare("DELETE FROM withdrawn WHERE made_at < ?").run(before);
        db.prepare("DELETE FROM work_opened WHERE picture IN (SELECT picture FROM versions WHERE made_at < ?)").run(now() - WEEK);
        db.prepare("DELETE FROM pictures WHERE sent_at < ? AND NOT EXISTS (SELECT 1 FROM versions WHERE picture = pictures.id)").run(now() - HALF_WAY);
        return old.length;
      });
      giveBack();
      return gone;
    },
    /** Only for root (remove.mjs): what each piece takes, the heaviest first, and one taken away for good. */
    weights: () => db.prepare(`SELECT p.id, p.client, p.name, count(*) AS versions, sum(length(i.picture) + length(i.small)) AS bytes, max(v.made_at) AS at
      FROM pieces p JOIN versions v ON v.piece = p.id JOIN pictures i ON i.id = v.picture GROUP BY p.id ORDER BY bytes DESC`).all(),
    remove(id) { together(() => { away(id); db.prepare("DELETE FROM withdrawn WHERE id = ?").run(id); }); giveBack(); },
    /** Only for root too: the record of what was withdrawn, the last one first. */
    withdrawals: () => db.prepare("SELECT id, client, name, due, person, made_at, versions FROM withdrawn ORDER BY made_at DESC, id").all().map((one) => ({ ...one, versions: JSON.parse(one.versions) })),
  };
}
