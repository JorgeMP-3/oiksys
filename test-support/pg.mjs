// Postgres for tests, with the migrations of the BFF already applied.
// - By default, PGlite (real Postgres in WASM): a snapshot per process and a private database per test.
// - With OIKSYS_TEST_PG_URL (a real Postgres, with a synthetic password), a disposable database per test: several
//   connections and real locks between instances.
import { randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";
import { BIGINT, fromPglite, fromPostgres, migrate } from "../src/db.mjs";

// A single connection to a small in-memory fixture needs little page cache.
const OPTIONS = { parsers: { 20: Number }, initDbStartParams: ["-c", "shared_buffers=8MB"] };
const IN_USE = "55006";
let snapshot;

async function realDb(t, url, empty) {
  const name = "bff_test_" + randomBytes(6).toString("hex");
  const admin = postgres(url, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE ${name}`);
  const target = new URL(url); target.pathname = "/" + name;
  const db = fromPostgres(postgres(target.href, { max: 8, onnotice: () => {}, types: { bigint: BIGINT } }));
  const drop = async () => {
    await db.close();
    // FORCE waits five seconds for the others to end. On a full machine one can be there longer, or come back: three times more, and
    // then that database stays, because the whole server is thrown away. What cannot stay is our own connection: it hangs the file.
    try {
      for (let left = 3; ; left--) try { await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); break; }
      catch (error) { if (error.code !== IN_USE) throw error; if (!left) break; }
    } finally { await admin.end({ timeout: 5 }); }
  };
  // If migrate fails (for example, a gap in the migrations), everything is closed: an open connection hangs the suite.
  try { if (!empty) await migrate(db); } catch (error) { await drop(); throw error; }
  t?.after?.(drop);
  return db;
}

// PGlite.clone() dumps the source on every call. Capture the migrated state
// once, before the first caller can write, then let that caller own the database.
async function memoryDb() {
  if (snapshot) return PGlite.create({ ...OPTIONS, loadDataDir: await snapshot });
  const first = PGlite.create(OPTIONS);
  snapshot = first.then(async base => {
    try {
      await migrate(fromPglite(base));
      return await base.dumpDataDir("none");
    } catch (error) {
      await base.close();
      throw error;
    }
  });
  await snapshot;
  return first;
}

// Migration tests start empty and install their own previous schema.
export async function testDb(t, { empty = false } = {}) {
  if (process.env.OIKSYS_TEST_PG_URL) return realDb(t, process.env.OIKSYS_TEST_PG_URL, empty);
  const db = fromPglite(empty ? await PGlite.create(OPTIONS) : await memoryDb());
  t?.after?.(() => db.close());
  return db;
}
