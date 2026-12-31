// Starts the way out of one application with what the installer mounts (docs/contracts/oiksys-way-out-v1.md). Its container has
// the network of the application, where it listens, and one of its own to go out.
import { lookup } from "node:dns/promises";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { openKeep } from "./keep.mjs";
import { wayOut } from "./way-out.mjs";

const { OIKSYS_APPLICATION: application, OIKSYS_ORIGIN: issuer, OIKSYS_OUTSIDE: address } = process.env, HOUR = 3600_000;
const { ruta, servidor, agent_operations } = JSON.parse(readFileSync("/run/application.json", "utf8")), credential = readFileSync("/run/secrets/service", "utf8").trim();
const keep = openKeep({ folder: "/keys", db: new DatabaseSync("/keep/accounts.db"), credential, application, address });
const answer = wayOut({ application, path: ruta.slice(1, -1), issuer, jwk: JSON.parse(readFileSync("/run/identity.jwk", "utf8")), credential, address, salida: servidor.salida, operations: agent_operations, keep });

// During update-app the private health probe must not read into a disposable copy.
const trial = existsSync("/keep/.trial");
const round = () => { if (!trial) answer.round().catch(() => {}); };
setInterval(round, HOUR).unref();
// Only on the network of the application: its name there is this one, and the other network does not have it.
createServer(answer).listen(8082, (await lookup("way-out")).address, round);
