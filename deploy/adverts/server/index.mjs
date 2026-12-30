// The installer mounts the portal's public key and this application's service credential.
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { nightStore } from "./night.mjs";
import { adverts } from "./application.mjs";

const authorization = "Bearer " + readFileSync("/run/secrets/service", "utf8").trim();
const { receive, figures } = nightStore(new DatabaseSync("/data/adverts.db"), {
  authorization, sampleAgency: existsSync("/data/sample-agency"),
});
// Only the application network reaches this port. The gateway always uses 8080.
createServer(receive).listen(8083, "0.0.0.0");
createServer(adverts({ app: process.env.OIKSYS_APPLICATION, issuer: process.env.OIKSYS_ORIGIN,
  jwk: JSON.parse(readFileSync("/run/identity.jwk")), authorization, figures })).listen(8080, "0.0.0.0");
