// Run once, offline, after migrations. The operator verifies the subject with the issuer first.
// Do not pass an account reference on the command line or log it on failure.
import { text } from "node:stream/consumers";
import { loadConfig } from "../config.mjs";
import { connect } from "../db.mjs";
import { SERVICES } from "../installation.mjs";
import { IdentityMap } from "./identity-map.mjs";

if (SERVICES.plane) throw new Error("First owner setup requires a fresh installation without Plane");
const config = await loadConfig();
if (config.ownerIds.length !== 1) throw new Error("Configure exactly one initial owner");
const subject = (await text(process.stdin)).replace(/\r?\n$/, "");
if (!subject || subject !== subject.trim()) throw new Error("Provide one verified subject on standard input");
const db = connect(config.database);
try {
  await new IdentityMap({ db }).firstOwner(config.oidc.client.issuer, subject, config.ownerIds[0]);
  console.log("Created the first owner. Sign in with a second factor.");
} catch {
  console.error("First owner setup failed. Check migrations, the empty directory and the verified subject.");
  process.exitCode = 1;
} finally { await db.close(); }
