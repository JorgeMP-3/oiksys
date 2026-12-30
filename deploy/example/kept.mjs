// What people write in the example company and has to be there after another start, and after another version: its clients,
// what is known of them, what an agent proposed of them and what was asked about them, in one file of the folder in OIKSYS_EXAMPLE_DATA_DIR. The rest begins
// again as new.
import { mkdir, open, readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { INVENTED_QUESTION } from "./agents.mjs";

// In the order in which they can be written back.
const TABLES = { oiksys_clients: "id", oiksys_context: "created_at, id", oiksys_context_versions: "context_id, version", oiksys_context_confirmations: "id", oiksys_context_deletions: "at, id", oiksys_proposed_texts: "at, place, id",
  oiksys_requests: "asked_at, id", oiksys_request_messages: "request_id, position, id", oiksys_request_log: "id" };
// What the example invents of them is there again at each start, and is not what somebody wrote.
const INVENTED = { oiksys_requests: "id", oiksys_request_messages: "request_id", oiksys_request_log: "request_id" };
// These have their number from the database.
const NUMBERED = ["oiksys_context_confirmations", "oiksys_request_log"];
const AGAIN = {
  // Its own clients are there already, perhaps with another name since.
  oiksys_clients: "ON CONFLICT (id) DO UPDATE SET name=excluded.name, state=excluded.state, version=excluded.version, updated_at=excluded.updated_at",
};
const SCHEMA = "oiksys-example-kept.v1";
const inFile = (file) => readFile(file, "utf8").catch((error) => { if (error.code === "ENOENT") return null; throw error; });

/**
 * Puts back what the last start left, and answers with how to keep what there is now. A file that cannot be read or put
 * back stops the start and stays as it is: nothing is written over what somebody wrote.
 * @returns {Promise<{ save: () => Promise<void> }>}  `save` fails while the file does not have all that there is now
 */
export async function keepWritten(db, folder) {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, "written.json"), text = await inFile(file);
  if (text !== null) {
    const kept = JSON.parse(text);
    if (kept.schema !== SCHEMA) throw new Error(`${file} is of another version of the example. It has not been touched`);
    await db.tx(async (tx) => {
      for (const [table, order] of Object.entries(TABLES)) {
        const rows = kept.tables[table] ?? [];
        if (!rows.length) continue;
        const columns = Object.keys(rows[0]).filter((name) => !(NUMBERED.includes(table) && name === "id")).join(", ");
        // As text first: the driver of a real PostgreSQL writes as JSON what goes to a `json`, and this one is written already.
        await tx.query(`INSERT INTO ${table} (${columns}) SELECT ${columns} FROM json_populate_recordset(null::${table}, $1::text::json) ORDER BY ${order} ${AGAIN[table] ?? ""}`, [JSON.stringify(rows)]);
      }
      await tx.query("UPDATE oiksys_client_registry SET revision = revision + 1");
    });
  }
  const now = async () => {
    const tables = await db.tx(async (tx) => {
      const all = {};
      for (const [table, order] of Object.entries(TABLES)) [{ rows: all[table] }] = await tx.query(`SELECT coalesce(json_agg(t ORDER BY ${order}), '[]') AS rows FROM ${table} t${INVENTED[table] ? ` WHERE ${INVENTED[table]} IS DISTINCT FROM '${INVENTED_QUESTION}'` : ""}`);
      return all;
    });
    return JSON.stringify({ schema: SCHEMA, tables });
  };
  // `had`: what there was here when the file was right. `there`: what this start knows that the file says.
  let last = Promise.resolve(), had = await now(), there = text;
  async function write() {
    const all = await now();
    if (all === had) return;
    if (await inFile(file) !== there) throw new Error(`${file} has been written by another start of the example. Start this one again: it has not been touched`);
    // Whole or not at all, also when the machine goes off half way.
    const part = await open(file + ".part", "w", 0o600);
    try { await part.writeFile(all); await part.sync(); } finally { await part.close(); }
    await rename(file + ".part", file);
    had = there = all;
  }
  return { save: () => (last = last.catch(() => {}).then(write)) };
}
