// What people write in the example company and has to be there after another start, and after another version: its clients
// and what is known of them, in one file of the folder in OIKSYS_EXAMPLE_DATA_DIR. The rest begins again as new.
import { mkdir, open, readFile, rename } from "node:fs/promises";
import { join } from "node:path";

// In the order in which they can be written back. A confirmation has its number from the database.
const TABLES = { oiksys_clients: "id", oiksys_context: "created_at, id", oiksys_context_versions: "context_id, version", oiksys_context_confirmations: "id", oiksys_context_deletions: "at, id" };
const AGAIN = {
  // Its own clients are there already, perhaps with another name since.
  oiksys_clients: "ON CONFLICT (id) DO UPDATE SET name=excluded.name, state=excluded.state, version=excluded.version, updated_at=excluded.updated_at",
};
const SCHEMA = "oiksys-example-kept.v1";

/**
 * Puts back what the last start left, and answers with how to keep what there is now. A file that cannot be read or put
 * back stops the start and stays as it is: nothing is written over what somebody wrote.
 * @returns {Promise<{ save: () => Promise<void> }>}
 */
export async function keepWritten(db, folder) {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, "written.json"), text = await readFile(file, "utf8").catch((error) => { if (error.code === "ENOENT") return null; throw error; });
  if (text !== null) {
    const kept = JSON.parse(text);
    if (kept.schema !== SCHEMA) throw new Error(`${file} is of another version of the example. It has not been touched`);
    await db.tx(async (tx) => {
      for (const [table, order] of Object.entries(TABLES)) {
        const rows = kept.tables[table] ?? [];
        if (!rows.length) continue;
        const columns = Object.keys(rows[0]).filter((name) => !(table === "oiksys_context_confirmations" && name === "id")).join(", ");
        await tx.query(`INSERT INTO ${table} (${columns}) SELECT ${columns} FROM json_populate_recordset(null::${table}, $1::json) ORDER BY ${order} ${AGAIN[table] ?? ""}`, [JSON.stringify(rows)]);
      }
      await tx.query("UPDATE oiksys_client_registry SET revision = revision + 1");
    });
  }
  let last = Promise.resolve();
  async function write() {
    const tables = await db.tx(async (tx) => {
      const all = {};
      for (const [table, order] of Object.entries(TABLES)) [{ rows: all[table] }] = await tx.query(`SELECT coalesce(json_agg(t ORDER BY ${order}), '[]') AS rows FROM ${table} t`);
      return all;
    });
    // Whole or not at all, also when the machine goes off half way.
    const part = await open(file + ".part", "w", 0o600);
    try { await part.writeFile(JSON.stringify({ schema: SCHEMA, tables })); await part.sync(); } finally { await part.close(); }
    await rename(file + ".part", file);
  }
  return { save: () => (last = last.catch(() => {}).then(write)) };
}
