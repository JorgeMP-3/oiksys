// Starts Campañas with what the installer mounts for an application of the standalone server («Package for the standalone server»,
// docs/contracts/oiksys-modulo-v1.md).
import { createServer } from "node:http";
import { readdirSync, readFileSync, statfsSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { campaigns } from "./application.mjs";
import { pieces } from "./pieces.mjs";

const RETENTION = 730, HOUR = 3600_000;
const kept = pieces(new DatabaseSync("/data/campaigns.db"), { retention: RETENTION });
kept.forget();
setInterval(kept.forget, HOUR).unref();
const free = () => { const { bavail, bsize } = statfsSync("/data"); return bavail * bsize; };
const size = () => readdirSync("/data").reduce((sum, name) => sum + (statSync("/data/" + name, { throwIfNoEntry: false })?.size ?? 0), 0);

createServer(campaigns({ app: process.env.OIKSYS_APPLICATION, issuer: process.env.OIKSYS_ORIGIN, pieces: kept, free, size,
  jwk: JSON.parse(readFileSync("/run/identity.jwk")), authorization: "Bearer " + readFileSync("/run/secrets/service", "utf8") })).listen(8080, "0.0.0.0");
