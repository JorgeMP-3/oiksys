// Postgres for tests, with the migrations of the BFF already applied.
// - By default, PGlite (real Postgres in WASM): a template database per process and a clone per test.
// - With OIKSYS_TEST_PG_URL (a real Postgres, with a synthetic password), a disposable database per test: several
//   connections and real locks between instances.
import { randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";
import { BIGINT, fromPglite, fromPostgres, migrate } from "../src/db.mjs";

const OPTIONS = { parsers: { 20: Number } };
let template;

async function realDb(t, url) {
  const name = "bff_test_" + randomBytes(6).toString("hex");
  const admin = postgres(url, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE ${name}`);
  const target = new URL(url); target.pathname = "/" + name;
  const db = fromPostgres(postgres(target.href, { max: 8, onnotice: () => {}, types: { bigint: BIGINT } }));
  const drop = async () => {
    await db.close();
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end();
  };
  // If migrate fails (for example, a gap in the migrations), everything is closed: an open connection hangs the suite.
  try { await migrate(db); } catch (error) { await drop(); throw error; }
  t?.after?.(drop);
  return db;
}

export async function testDb(t) {
  if (process.env.OIKSYS_TEST_PG_URL) return realDb(t, process.env.OIKSYS_TEST_PG_URL);
  template ??= PGlite.create(OPTIONS).then(async base => {
    try { await migrate(fromPglite(base)); } catch (error) { await base.close(); throw error; }
    return base;
  });
  const base = await template;
  const db = fromPglite(await base.clone());
  t?.after?.(() => db.close());
  return db;
}
