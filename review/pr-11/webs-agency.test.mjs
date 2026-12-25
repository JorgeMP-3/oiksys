import test from "node:test";
import { bff, ANA, GUEST } from "../test-support/herramientas.mjs";
import { MATRIX } from "../src/installation-roles.mjs";
test("Webs in the agency, for each role", async t => {
  const f = await bff(t), out = []; const cookie = await f.sesion(ANA);
  for (const { id } of MATRIX.roles.filter(r => r.id !== "client")) { await f.server.db.run("UPDATE role_assignments SET role=$2 WHERE user_id=$1", [ANA, id]); out.push(`${id} ${(await f.pedir("/api/webs", cookie)).status}`); }
  await f.server.db.run("DELETE FROM role_assignments WHERE user_id=$1", [ANA]); out.push(`no role ${(await f.pedir("/api/webs", cookie)).status}`, `guest ${(await f.pedir("/api/webs", await f.sesion(GUEST))).status}`);
  console.log("webs:", out.join(", "));
});
