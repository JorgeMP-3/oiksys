// Starts the way out of the bot of the company with what the installer mounts (docs/contracts/oiksys-telegram-v1.md, section 7). Its container is the one of the
// application, as in a program with an MCP: it answers in :8080 and in :8082, and has a network of its own to go out (deploy/server/way_out.py).
import { lookup } from "node:dns/promises";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { openKeep } from "../mcp-out/keep.mjs";
import { telegramOut } from "./telegram-out.mjs";

const { OIKSYS_ORIGIN: issuer, OIKSYS_OUTSIDE: outside, OIKSYS_SIGN_IN } = process.env, [page] = OIKSYS_SIGN_IN.split(" "), HOUR = 3600_000;
const manifest = JSON.parse(readFileSync("/run/application.json", "utf8")), credential = readFileSync("/run/secrets/service", "utf8").trim();
const keep = openKeep({ folder: "/keys", db: new DatabaseSync("/keep/accounts.db"), credential, addresses: [outside, page] });
// While an update is tried nothing is done by itself: the version before may still be the one that stays.
const answer = telegramOut({ manifest, issuer, jwk: JSON.parse(readFileSync("/run/identity.jwk", "utf8")), credential, outside, page, keep, idle: () => existsSync("/keep/.trial") });

const round = () => { if (!existsSync("/keep/.trial")) answer.round().catch(() => {}); };
setInterval(round, HOUR).unref();
// Told to end, it leaves the question that it has open there. What is being sent goes on.
process.on("SIGTERM", () => answer.stop());
// Only in the network of the application, and not in the one to go out.
const { address } = await lookup("way-out");
createServer(answer).listen(8080, address);
createServer(answer).listen(8082, address, round);
answer.listen();
