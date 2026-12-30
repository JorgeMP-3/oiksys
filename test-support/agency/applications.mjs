// Runs in each application, which has its own SQLite file. Nothing waits between a read of an old poster
// and its replacement except writes in this transaction. A previous release ignores the sample's receipt.
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export async function together(db, day, items, write, ready) {
  db.exec("PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
  try {
    // Removing a piece removes every trace of it. Keep a single receipt with the batch, even when all were left alone.
    db.exec("CREATE TABLE IF NOT EXISTS agency_day (day TEXT PRIMARY KEY)");
    const before = db.prepare("SELECT day FROM agency_day").get();
    const lines = before ? items.map(item => `${item.label}: left as found (installed ${before.day})`) : write();
    if (!before) db.prepare("INSERT INTO agency_day VALUES (?)").run(day);
    const result = await ready(lines);
    db.exec("COMMIT");
    return result;
  } catch (error) { db.exec("ROLLBACK"); throw error; }
}

export function putVisits(db, book, visits) {
  const match = db.prepare("SELECT 1 FROM visits WHERE id=? OR (client=? AND reason IN (?, ?)) UNION ALL SELECT 1 FROM cancelled WHERE id=?");
  return visits.map(({ original, client, date, time, reason, alias, by, label, allowed }) => {
    if (match.get(original, client, reason, alias ?? reason, original)) return label + ": left as found";
    if (!allowed) throw Error("No permission to book: " + label);
    book.make({ id: randomUUID(), client, date, time, reason }, by);
    return label + ": added";
  });
}

// Never run keep() on a real uploader's queue. It would discard their oldest waiting picture if all five slots were full.
// Make the history with the application's own checks in an empty store and copy only complete rows into the transaction.
export function putPieces(db, { pieces, MOST, cleanJpeg }, items, pictures) {
  const scratch = new DatabaseSync(":memory:"), lines = [];
  let clock;
  try {
    const store = pieces(scratch, { retention: 730, now: () => clock });
    for (const { original, client, name, due, label, versions } of items) {
      if (original) {
        const first = db.prepare(`SELECT p.client, p.name, v.file, v.made_by, v.picture FROM pieces p JOIN versions v ON v.piece=p.id
          WHERE p.id=? AND v.n=1 AND NOT EXISTS (SELECT 1 FROM versions WHERE piece=p.id AND n>1)
          AND NOT EXISTS (SELECT 1 FROM decisions WHERE piece=p.id)`).get(original.id);
        if (!first || first.client !== client || first.name !== name || first.file !== original.file ||
            first.picture !== original.picture || first.made_by !== versions[0].by) {
          lines.push(label + ": original changed or removed, left as found");
          continue;
        }
        // A new ID: a yes from a still-open page showing the old picture must not approve the new one.
        db.prepare("DELETE FROM versions WHERE piece=?").run(original.id);
        db.prepare("DELETE FROM pictures WHERE id=?").run(original.picture);
        db.prepare("DELETE FROM pieces WHERE id=?").run(original.id);
      } else if (db.prepare("SELECT 1 FROM pieces WHERE client=? AND name=?").get(client, name)) {
        lines.push(label + ": already there");
        continue;
      }

      const id = randomUUID();
      for (const { n, by, at, file, image, decision, allowed } of versions) {
        if (!allowed) throw Error("No permission to put: " + label);
        const picture = randomUUID(), jpeg = (value, limit) => cleanJpeg(Buffer.from(value, "base64"), limit);
        const { small, large } = pictures[image];
        clock = at;
        store.keep({ id: picture, client, small: jpeg(small, MOST.small), picture: jpeg(large ?? small, MOST.picture) }, by);
        if (n === 1) store.make({ id, name, due, client, picture, file }, by);
        else store.add({ id, picture, file, after: n - 1 }, by);
        if (decision) {
          clock = decision.at;
          store.decide({ id, n, key: randomUUID(), decision: decision.what, text: decision.text }, decision.by);
        }
      }
      lines.push(`${label}: ${original ? "replaced" : "added"}, v${versions.length} · ${versions.at(-1).decision?.what ?? "review"}`);
    }
    for (const table of ["pieces", "pictures", "versions", "decisions"]) {
      const rows = scratch.prepare("SELECT * FROM " + table).all();
      if (!rows.length) continue;
      const fields = Object.keys(rows[0]), insert = db.prepare(`INSERT INTO ${table} (${fields.join()}) VALUES (${fields.map(() => "?").join()})`);
      for (const row of rows) insert.run(...fields.map(field => row[field]));
    }
    return lines;
  } finally { scratch.close(); }
}

export async function installedApplication(app, { day, items, pictures }, ready) {
  const { access } = await import("node:fs/promises");
  const path = "/data/" + app + ".db";
  await access(path);
  const db = new DatabaseSync(path);
  try {
    if (app === "appointments") {
      const { book } = await import("./book.mjs"), store = book(db, { retention: 730 });
      return await together(db, day, items, () => putVisits(db, store, items), ready);
    }
    const { pieces } = await import("./pieces.mjs"), { MOST } = await import("./application.mjs"), { cleanJpeg } = await import("./jpeg.mjs");
    return await together(db, day, items, () => putPieces(db, { pieces, MOST, cleanJpeg }, items, pictures), ready);
  } finally { db.close(); }
}
