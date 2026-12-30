// Starts Buzón with what the installer mounts for an application of the standalone server («Package for the standalone server», docs/contracts/oiksys-modulo-v1.md).
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { mailbox } from "./application.mjs";

createServer(mailbox({ app: process.env.OIKSYS_APPLICATION, issuer: process.env.OIKSYS_ORIGIN, jwk: JSON.parse(readFileSync("/run/identity.jwk")),
  authorization: "Bearer " + readFileSync("/run/secrets/service", "utf8").trim() })).listen(8080, "0.0.0.0");
