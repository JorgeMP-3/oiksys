// Postgres de pruebas, con las migraciones del BFF ya aplicadas.
// - Por defecto, PGlite (Postgres real en WASM): una base plantilla por proceso y un clon por prueba.
// - Con OIKSYS_TEST_PG_URL (un Postgres de verdad, p. ej. oiksys-db en oiksys-test con contraseña
//   sintética), una base desechable por prueba: varias conexiones y bloqueos reales entre instancias.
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
  // Si migrate falla (p. ej., un hueco en las migraciones), se cierra todo: una conexión abierta cuelga la suite.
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
