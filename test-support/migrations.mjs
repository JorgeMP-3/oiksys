// What the tests that update an old company ask of the migrations. It is read from their folder, so that a new one changes no test.
import { available, readMigrations } from "../src/db.mjs";

/** The numbers of the migrations, from one on. */
export const migrationsFrom = async first => (await available()).map(({ version }) => version).filter(version => version >= first);

/** Takes a company of today back to before a migration: the tables, functions, triggers, indexes and columns that it and the later ones add go. */
export async function backTo(db, first) {
  const later = (await readMigrations()).filter(({ version }) => version >= first).flatMap(({ statements }) => statements);
  const made = later.flatMap(statement => /^\s*CREATE TABLE (?:IF NOT EXISTS )?(\w+)/im.exec(statement)?.[1] ?? []);
  for (const table of made) await db.run(`DROP TABLE ${table} CASCADE`);
  // One that is replaced was there before, and stays.
  for (const statement of later) {
    const [, kind, name] = /^\s*CREATE (?:UNIQUE )?(FUNCTION|TRIGGER|INDEX) (?:IF NOT EXISTS )?(\w+)/im.exec(statement) ?? [];
    if (kind === "FUNCTION") await db.run(`DROP FUNCTION ${name} CASCADE`);
    if (kind === "TRIGGER") await db.run(`DROP TRIGGER IF EXISTS ${name} ON ${/\bON (\w+)/.exec(statement.slice(statement.indexOf(name)))[1]}`);
    if (kind === "INDEX") await db.run(`DROP INDEX IF EXISTS ${name}`);
  }
  for (const statement of later) {
    const [, table] = /^\s*ALTER TABLE (\w+)/im.exec(statement) ?? [];
    if (!table || made.includes(table)) continue;
    for (const [, column] of statement.matchAll(/ADD COLUMN (?:IF NOT EXISTS )?(\w+)/gi)) await db.run(`ALTER TABLE ${table} DROP COLUMN ${column}`);
  }
  await db.run("DELETE FROM schema_migrations WHERE version >= $1", [first]);
}
