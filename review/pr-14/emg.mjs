// Is the cause the missing membership in the command? Same call, with it set. Prints no code.
import { loadConfig } from "/srv/realsrc/src/config.mjs"; import { connect } from "/srv/realsrc/src/db.mjs"; import { SettingsStore } from "/srv/realsrc/src/ajustes.mjs"; import { RoleStore } from "/srv/realsrc/src/roles.mjs"; import { Membership } from "/srv/realsrc/src/membership.mjs"; import { emit } from "/srv/realsrc/src/auth-oidc/emergencia.mjs"; import { readFileSync } from "node:fs";
const c = await loadConfig(), db = connect(c.database), id = readFileSync("/root/sec/uid", "utf8").trim();
for (const withMembership of [false, true]) { const roles = new RoleStore(db, c.matrix, c.ownerIds, Date.now, new SettingsStore(db, c.matrix)); if (withMembership) roles.membership = new Membership(db, "1");
  console.log("membership set:", withMembership, "->", await emit({ db, roles, userId: id }).then(r => "issued " + (typeof r.code), e => "refused: " + e.message)); }
await db.close();
