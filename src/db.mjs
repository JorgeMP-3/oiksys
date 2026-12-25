// Numbered portal migrations run in one transaction under an advisory lock.
// A previous release can still read a newer schema.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import postgres from "postgres";

export const REQUIRED_SCHEMA = 38;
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

export async function available(directory = MIGRATIONS) {
  const found = (await readdir(directory)).filter(name => name.endsWith(".sql")).sort((a, b) => parseInt(a) - parseInt(b));
  if (found.some((name, index) => !/^\d+_/.test(name) || parseInt(name) !== index + 1))
    throw new Error("las migraciones tienen que ir numeradas 1, 2, 3… sin huecos");
  return found.map(name => ({ version: parseInt(name), name }));
}

export async function schemaVersion(db) {
  const [{ exists }] = await db.query("SELECT to_regclass('schema_migrations') IS NOT NULL AS exists");
  if (!exists) return 0;
  return (await db.query("SELECT coalesce(max(version), 0) AS version FROM schema_migrations"))[0].version;
}

// Hash exactly what we send, preserving statement boundaries. Paths and the
// standalone -- comments discarded by splitStatements can be translated.
export async function readMigrations(directory = MIGRATIONS) {
  const files = await available(directory);
  return Promise.all(files.map(async ({ version, name }) => {
    const sql = await readFile(new URL(name, directory), "utf8");
    const statements = splitStatements(sql.replaceAll("\r\n", "\n"));
    const fingerprint = createHash("sha256").update(JSON.stringify(statements)).digest("hex");
    return { version, name, statements, fingerprint };
  }));
}

// Safe to show at bootstrap. Database driver errors may include queries and private values.
export class MigrationHistoryError extends Error {}

// COPY can fail and pg_restore can continue. Never recreate a missing checkpoint.
async function outboxCheckpoint(db) {
  const [checkpoint] = await db.query(`SELECT txid::text, seq, pg_snapshot_xmax(pg_current_snapshot())::text AS upper_txid FROM eventos_salida_poda
    WHERE cluster_id = (pg_control_system()).system_identifier`);
  return checkpoint;
}

function invalidOutbox() {
  return new MigrationHistoryError("El registro de eventos no corresponde a este clúster de PostgreSQL. " +
    "Restaura la copia física completa del instalador. No uses pg_dump.");
}

export async function requireOutboxCheckpoint(db) {
  const checkpoint = await outboxCheckpoint(db);
  if (!checkpoint) throw invalidOutbox();
  return checkpoint;
}

export async function migrate(db, directory = MIGRATIONS) {
  const migrations = await readMigrations(directory);
  const applied = [];
  await db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.migraciones'))");
    await tx.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY, name text NOT NULL, fingerprint text, applied_at timestamptz NOT NULL DEFAULT now())`);
    // Even ADD COLUMN IF NOT EXISTS requests an exclusive lock behind readers
    // such as pg_dump. Only the first legacy upgrade needs that lock.
    const columns = await tx.query(`SELECT 1 FROM pg_attribute
      WHERE attrelid = 'schema_migrations'::regclass AND attname = 'fingerprint' AND NOT attisdropped`);
    if (!columns.length) await tx.query("ALTER TABLE schema_migrations ADD COLUMN fingerprint text");
    const rows = await tx.query("SELECT version, fingerprint FROM schema_migrations ORDER BY version");
    const current = rows.at(-1)?.version ?? 0;
    const history = new Map(rows.map(row => [row.version, row.fingerprint]));

    // Check the whole shared history before backfilling legacy rows or running new SQL.
    for (const { version, name, fingerprint } of migrations) {
      if (version > current) break;
      const recorded = history.get(version);
      if (recorded !== null && recorded !== fingerprint)
        throw new MigrationHistoryError(`La migración ${name} no coincide con el historial de esta base de datos. ` +
          "Restaura el archivo original y añade una migración nueva para cualquier cambio.");
    }
    for (const { version, name, fingerprint, statements } of migrations) {
      if (version <= current) {
        if (history.get(version) === null)
          await tx.query("UPDATE schema_migrations SET fingerprint = $1 WHERE version = $2", [fingerprint, version]);
        continue;
      }
      for (const statement of statements) await tx.query(statement);
      await tx.query("INSERT INTO schema_migrations (version, name, fingerprint) VALUES ($1, $2, $3)", [version, name, fingerprint]);
      applied.push(version);
    }
    if (applied.includes(34)) {
      // Older dumps have no marker. No previously committed ID in this snapshot
      // can reach xmax, even when a long transaction holds xmin far behind.
      const future = await tx.query(`SELECT 1 FROM eventos_salida WHERE txid >= pg_snapshot_xmax(pg_current_snapshot())
        UNION ALL SELECT 1 FROM eventos_salida_poda WHERE txid >= pg_snapshot_xmax(pg_current_snapshot()) LIMIT 1`);
      if (future.length) throw invalidOutbox();
    } else if (current >= 34) await requireOutboxCheckpoint(tx);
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

// A restored database can already have the required schema without having run migrate here.
export async function ready(db) {
  return await schemaVersion(db) >= REQUIRED_SCHEMA && Boolean(await outboxCheckpoint(db));
}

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
