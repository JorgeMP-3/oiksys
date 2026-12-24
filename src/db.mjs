// The BFF's PostgreSQL (#164): the `bff` database of oiksys-db. Use: `node src/db.mjs migrar|version`. The same pattern
// as Anuncios: migrations numbered with no gaps, each one in its transaction and under an advisory lock; the code asks
// for a minimum version and accepts a newer database (two times).
import { readdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import postgres from "postgres";

export const REQUIRED_SCHEMA = 32;
const MIGRATIONS = new URL("./migraciones/", import.meta.url);

// Both implementations give the same: query → rows, run → affected rows, tx → the same interface.
function adapter(query, run, tx, close) { return { query, run, tx, close }; }

export function fromPostgres(sql) {
  const wrap = (handle, transactional) => adapter(
    (text, params = []) => handle.unsafe(text, params).then(rows => [...rows]),
    (text, params = []) => handle.unsafe(text, params).then(rows => rows.count),
    callback => transactional ? callback(wrap(handle, true)) : sql.begin(inner => callback(wrap(inner, true))),
    () => sql.end({ timeout: 5 }));
  return wrap(sql, false);
}

export function fromPglite(db) {
  const wrap = (handle, transactional) => adapter(
    (text, params = []) => handle.query(text, params).then(result => result.rows),
    (text, params = []) => handle.query(text, params).then(result => result.affectedRows ?? 0),
    // PGlite has a single connection: inside a transaction it goes on in the same one.
    callback => transactional ? callback(wrap(handle, true)) : db.transaction(inner => callback(wrap(inner, true))),
    () => db.close());
  return wrap(db, false);
}

// bigint (ms and counters) as Number in both: they fit easily in 2^53.
export const BIGINT = { to: 20, from: [20], serialize: String, parse: Number };

export function connect({ host, port, database, user, password }) {
  return fromPostgres(postgres({ host, port, database, username: user, password, max: 8, idle_timeout: 60,
    connect_timeout: 5, onnotice: () => {}, types: { bigint: BIGINT } }));
}

export async function available() {
  const found = (await readdir(MIGRATIONS)).filter(name => name.endsWith(".sql")).sort((a, b) => parseInt(a) - parseInt(b));
  if (found.some((name, index) => !/^\d+_/.test(name) || parseInt(name) !== index + 1))
    throw new Error("las migraciones tienen que ir numeradas 1, 2, 3… sin huecos");
  return found.map(name => ({ version: parseInt(name), name }));
}

export async function schemaVersion(db) {
  const [{ exists }] = await db.query("SELECT to_regclass('schema_migrations') IS NOT NULL AS exists");
  if (!exists) return 0;
  return (await db.query("SELECT coalesce(max(version), 0) AS version FROM schema_migrations"))[0].version;
}

export async function migrate(db) {
  const applied = [];
  await db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.migraciones'))");
    await tx.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const current = await schemaVersion(tx);
    for (const { version, name } of await available()) {
      if (version <= current) continue;
      for (const statement of splitStatements(await readFile(new URL(name, MIGRATIONS), "utf8"))) await tx.query(statement);
      await tx.query("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [version, name]);
      applied.push(version);
    }
  });
  return applied;
}

// An extended query admits a single statement: it is split by «;» outside $$…$$ bodies and comments.
export function splitStatements(text) {
  const out = []; let current = "", dollar = false;
  for (const line of text.split("\n")) {
    if (!dollar && /^\s*--/.test(line)) continue;
    current += line + "\n";
    dollar = ((line.match(/\$\$/g) ?? []).length % 2 === 1) !== dollar;
    if (!dollar && /;\s*$/.test(line)) { out.push(current.trim().replace(/;$/, "")); current = ""; }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

// Readiness: the database answers and its schema is at least the one this code needs.
export async function ready(db) { return await schemaVersion(db) >= REQUIRED_SCHEMA; }

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { loadDatabaseConfig } = await import("./config.mjs");
  const order = process.argv[2];
  if (!["migrar", "version"].includes(order)) { console.error("uso: node src/db.mjs migrar|version"); process.exit(2); }
  const db = connect(await loadDatabaseConfig());
  try {
    if (order === "version") console.log(await schemaVersion(db));
    else { const applied = await migrate(db); console.log("aplicadas:", applied.length ? applied.join(", ") : "ninguna; el esquema ya estaba al día"); }
  } finally { await db.close(); }
}
