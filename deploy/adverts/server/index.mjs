// The installer mounts the portal's public key and this application's service credential.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { adverts } from "./application.mjs";

createServer(adverts({ app: process.env.OIKSYS_APPLICATION, issuer: process.env.OIKSYS_ORIGIN,
  jwk: JSON.parse(readFileSync("/run/identity.jwk")), authorization: "Bearer " + readFileSync("/run/secrets/service", "utf8") })).listen(8080, "0.0.0.0");
