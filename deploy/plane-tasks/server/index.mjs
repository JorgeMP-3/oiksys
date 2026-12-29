// Starts Tareas with what the installer mounts for an application of the standalone server («Package for the standalone server»,
// docs/contracts/oiksys-modulo-v1.md) and the address of Plane that whoever installs accepted (docs/contracts/oiksys-way-out-v1.md).
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { planeTasks } from "./application.mjs";
import { kindsIn } from "./kinds.mjs";
import { openRecord } from "./record.mjs";

const RETENTION = 730;
const record = openRecord(new DatabaseSync("/data/tasks.db"), { retention: RETENTION });
record.forget();
setInterval(record.forget, 12 * 3600_000).unref();

// Whoever installs reads here why nobody can create. The names in the file are of the company, and are not written.
try { kindsIn(); } catch (error) { console.error(error.message); }

createServer(planeTasks({ app: process.env.OIKSYS_APPLICATION, issuer: process.env.OIKSYS_ORIGIN, outside: process.env.OIKSYS_OUTSIDE, record, kinds: kindsIn,
  jwk: JSON.parse(readFileSync("/run/identity.jwk")), authorization: "Bearer " + readFileSync("/run/secrets/service", "utf8") })).listen(8080, "0.0.0.0");
