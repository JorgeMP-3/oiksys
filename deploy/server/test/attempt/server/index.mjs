// Standalone entry for the hostile application on the real server (add-app). It mounts the handler of app.mjs with what
// the installer gives any installed application: its name, the portal's origin, the portal's public key and its own service
// credential. Behind the gateway, network, disk and user of deploy/server/applications.py.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { attacker } from "./app.mjs";

const jwk = existsSync("/run/identity.jwk") ? JSON.parse(readFileSync("/run/identity.jwk", "utf8")) : null;
const authorization = existsSync("/run/secrets/service") ? "Bearer " + readFileSync("/run/secrets/service", "utf8").trim() : null;

createServer(attacker({ app: process.env.OIKSYS_APPLICATION, issuer: process.env.OIKSYS_ORIGIN, jwk, authorization })).listen(8080, "0.0.0.0");
