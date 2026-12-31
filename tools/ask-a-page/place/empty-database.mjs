// An empty database, to start each one from a copy: making it takes ten seconds, and copying it none.
import { existsSync, renameSync, rmSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const to = process.env.OIKSYS_SIM_DATABASE;
if (!existsSync(to)) {
  rmSync(`${to}.new`, { recursive: true, force: true });
  const db = new PGlite(`${to}.new`);
  await db.waitReady;
  await db.close();
  renameSync(`${to}.new`, to);
}
