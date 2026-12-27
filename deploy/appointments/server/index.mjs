// Starts Citas with what the installer mounts for an application of the standalone server («Package for the standalone server»,
// docs/contracts/oiksys-modulo-v1.md).
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { appointments } from "./application.mjs";
import { book } from "./book.mjs";

const RETENTION = 730;
const visits = book(new DatabaseSync("/data/appointments.db"), { retention: RETENTION });
visits.forget();
setInterval(visits.forget, 12 * 3600_000).unref();

createServer(appointments({ app: process.env.OIKSYS_APPLICATION, issuer: process.env.OIKSYS_ORIGIN, visits,
  jwk: JSON.parse(readFileSync("/run/identity.jwk")), authorization: "Bearer " + readFileSync("/run/secrets/service", "utf8") })).listen(8080, "0.0.0.0");
