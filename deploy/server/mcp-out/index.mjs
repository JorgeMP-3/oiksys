// Starts the way out of a program with an MCP with what the installer mounts (docs/contracts/oiksys-outside-mcp-v1.md, section 7). Its container is the one of the
// application: it answers the portal in :8080 and the page of the key in :8082, and has a network of its own to go out (deploy/server/way_out.py).
import { existsSync, readFileSync, writeSync } from "node:fs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { openKeep } from "./keep.mjs";
import { mcpOut } from "./mcp-out.mjs";
import { lookup } from "node:dns/promises";

const { OIKSYS_ORIGIN: issuer, OIKSYS_OUTSIDE: outside, OIKSYS_SIGN_IN } = process.env, signIn = OIKSYS_SIGN_IN.split(" "), HOUR = 3600_000;
const manifest = JSON.parse(readFileSync("/run/application.json", "utf8")), credential = readFileSync("/run/secrets/service", "utf8").trim();
const keep = openKeep({ folder: "/keys", db: new DatabaseSync("/keep/accounts.db"), credential, addresses: [outside, ...signIn] });
// The log of the container is the descriptor 3 and nothing else (diagnose.mjs). What arrives here is already covered: only the words that the card has are left in it.
const tell = (line) => writeSync(3, line + "\n");
const answer = mcpOut({ manifest, issuer, jwk: JSON.parse(readFileSync("/run/identity.jwk", "utf8")), credential, outside, signIn, keep, tell });

// While an update is tried nothing is looked at by itself.
const round = () => { if (!existsSync("/keep/.trial")) answer.round().catch(() => {}); };
setInterval(round, HOUR).unref();
// Only in the network of the application, and not in the one to go out.
const { address } = await lookup("way-out");
createServer(answer).listen(8080, address);
createServer(answer).listen(8082, address, round);
