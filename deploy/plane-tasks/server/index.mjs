// Starts Tareas with what the installer mounts for an application of the standalone server («Package for the standalone server»,
// docs/contracts/oiksys-modulo-v1.md) and the address of Plane that whoever installs accepted (docs/contracts/oiksys-way-out-v1.md).
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { planeTasks } from "./application.mjs";

createServer(planeTasks({ app: process.env.OIKSYS_APPLICATION, issuer: process.env.OIKSYS_ORIGIN, outside: process.env.OIKSYS_OUTSIDE,
  jwk: JSON.parse(readFileSync("/run/identity.jwk")), authorization: "Bearer " + readFileSync("/run/secrets/service", "utf8") })).listen(8080, "0.0.0.0");
