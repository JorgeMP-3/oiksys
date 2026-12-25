// The connector's own PermissionClient (Python, unchanged) against the real portal: what it sees when the grant is given and withdrawn.
import { spawn } from "node:child_process"; import { createInterface } from "node:readline"; import * as H from "./h27.mjs"; const { PEOPLE, P } = H, f = await H.start(), { c } = f; await Promise.all(Object.keys(H.PEOPLE).map(k => f.as(k, "/auth/session")));
const py = spawn("/root/v/bin/python", ["/root/p27/conn.py"], { env: { ...process.env, BASE: f.base, TOKEN: f.secret, MCP: H.ROOT + "/mcp" }, stdio: ["pipe", "pipe", "inherit"] }), lines = createInterface({ input: py.stdout })[Symbol.asyncIterator]();
const ask = async (...q) => { py.stdin.write(JSON.stringify(q) + "\n"); return JSON.parse((await lines.next()).value); };
const D = { app: "clientes", action: "leer" }, per = (k, app, clients) => ({ kind: "persona", user_id: PEOPLE[k], app, action: "leer", clients }), S = JSON.stringify, names = Object.fromEntries(Object.entries(c).map(([k, v]) => [v, k])), n = v => S(v).replace(/cl_[0-9a-z]{26}/g, x => names[x]);
const show = async (t, k = "carla") => { const id = PEOPLE[k]; const cs = {}; for (const [m, v] of Object.entries(c)) cs[m] = [await ask("check", id, "clientes", "leer", v), await ask("allows", id, "clientes", "leer", v), await ask("check", id, "anuncios", "leer", v), await ask("check", id, "plane", "leer", v)].map(Number).join("");
  console.log(t, "| photo", n(await ask("snapshot", id)), "| fresh check·allows·ads·plane", S(cs), "| project id", await ask("check", id, "clientes", "leer", P(1)), "| editar", await ask("check", id, "clientes", "editar", c.Bare)); };
const g = async (...x) => { const r = await f.grant(...x); if (r.s !== 200) console.log("PUT", r.s, S(r.b)); await ask("forget"); };
await show("nobody has it   "); await g(per("carla", "clientes", [c.Bare])); await show("Bare, no mcp     "); await g(per("carla", "mcp", "*")); await show("Bare and mcp     "); await g(per("carla", "clientes", "*")); await show("all and mcp      ");
await show("bea, same moment ", "bea"); await show("guest            ", "guest");
// at once: the photo has no memory; a check may keep a yes for the 15 s of the contract
await ask("check", PEOPLE.carla, "clientes", "leer", c.Bare); const r = await f.grant(per("carla", "clientes", null)); const t0 = Date.now();
console.log("withdrawn", r.s, "| photo now", n(await ask("snapshot", PEOPLE.carla)), "| remembered check now", await ask("check", PEOPLE.carla, "clientes", "leer", c.Bare));
for (;;) { await new Promise(r => setTimeout(r, 1000)); if (!await ask("check", PEOPLE.carla, "clientes", "leer", c.Bare)) break; if (Date.now() - t0 > 30000) break; } console.log("remembered check says no after", Math.round((Date.now() - t0) / 1000), "s");
py.stdin.end(); await f.close(); process.exit(0);
