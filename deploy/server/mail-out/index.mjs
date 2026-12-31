// Starts the way out of the mail with what the installer mounts (docs/contracts/oiksys-mail-v1.md). Its container has the network of the
// application, where it listens, and one of its own to go out, as any way out has (deploy/server/way_out.py).
import { lookup } from "node:dns/promises";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { imap } from "./imap.mjs";
import { smtp } from "./smtp.mjs";
import { openKeep } from "./keep.mjs";
import { mailOut } from "./mail-out.mjs";

const { OIKSYS_APPLICATION: application, OIKSYS_ORIGIN: issuer, OIKSYS_OUTSIDE: address } = process.env, HOUR = 3600_000;
const { ruta, servidor: { correo }, agent_operations } = JSON.parse(readFileSync("/run/application.json", "utf8")), credential = readFileSync("/run/secrets/service", "utf8").trim();
const keep = openKeep({ folder: "/keys", db: new DatabaseSync("/keep/accounts.db"), credential, address });
// Only the reviewed operations that send enable submission. Old installations and update trials stay read-only.
const trial = existsSync("/keep/.trial");
const enabled = !trial && agent_operations?.some(op => ["mail.reply", "mail.write"].includes(op.id) && op.version === "1" && op.smtp === 465);
const answer = mailOut({ application, send: enabled ? smtp({ host: new URL(address).hostname }) : null, path: ruta.slice(1, -1), issuer, jwk: JSON.parse(readFileSync("/run/identity.jwk", "utf8")), credential, program: correo.programa, steps: correo.pasos, provider: imap({ address }), keep });

// While an update is tried, it looks at a copy that is thrown away.
const round = () => { if (!trial) answer.round().catch(() => {}); };
setInterval(round, HOUR).unref();
createServer(answer).listen(8082, (await lookup("way-out")).address, round);
