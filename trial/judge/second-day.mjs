// The second day of a company that has just been installed: the installer's own roles, no Plane, no application.
// What reaches Marta when Luis works? Two invented people. Only the sign-in and the directory are simulated.
// Run with OIKSYS_INSTALLATION_DIR=/day/site, from the product folder. PORT keeps it open for the browser.
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { DEMO_SESSION_MS, demoTransport, listenDemo, respond } from "/work/deploy/demo.mjs";
import { build } from "/work/src/build.mjs";
import { createBffServer } from "/work/src/server.mjs";
import { IdentityMap } from "/work/src/auth-oidc/identity-map.mjs";
import { INSTALLATION, SERVICES } from "/work/src/installation.mjs";
import { MATRIX } from "/work/src/installation-roles.mjs";
import { testDb } from "/work/test-support/pg.mjs";
import { tempDir } from "/work/test-support/tmp.mjs";

const LUIS = "00000000-0000-4000-8000-0000000000a1", MARTA = "00000000-0000-4000-8000-0000000000a2";
const people = { luis: { id: LUIS, name: "Luis Encina" }, marta: { id: MARTA, name: "Marta Olmedo" } };
const closers = [], t = { after: fn => closers.push(fn) };
const issuer = INSTALLATION.loginIssuer, db = await testDb(t), dist = `${await tempDir(t, "day-")}/portal`;
await build(dist);
const map = new IdentityMap({ db });
await map.firstOwner(issuer, "luis", LUIS);
await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [MARTA]);
await map.bind(db, issuer, "marta", MARTA, LUIS);
for (const { id, name } of Object.values(people)) await db.run("INSERT INTO identities VALUES ($1,$2,true)", [id, name]);
await db.run("INSERT INTO local_membership VALUES ($1,'team')", [MARTA]);
await db.run("INSERT INTO role_assignments VALUES ($1,'member',$2,0)", [MARTA, LUIS]);
const server = createBffServer({ key: randomBytes(32), dist, ownerIds: [LUIS], matrix: MATRIX, membershipMode: "1", clientsPanel: "1",
  eventsOutbox: { hash: Buffer.alloc(32) }, search: true,
  accountsGateway: { send: async order => order === "invitar" ? { subject: randomUUID() } : { ok: true } }, oidc: { signIn: true, client: { issuer } },
}, { db, fetchImpl: async () => { throw new Error("Unexpected external request"); } });
await server.membershipReady;
server.listen(0, "127.0.0.1"); await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
const { enter, forward } = demoTransport("day", async ({ id, name }) => (await server.sessionStore.create({ provider: "oidc", issuer,
  subject: Object.keys(people).find(k => people[k].id === id), user: { id }, name, mfa: true }, DEMO_SESSION_MS)).cookie);
const demo = await listenDemo(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (await enter(req, res, url, { roles: { luis: people.luis, marta: people.marta }, signIn: true, plane: false, person: people.luis }, people)) return;
  const { upstream, headers } = await forward(req, base); return respond(req, res, url, upstream, headers);
}, Number(process.env.PORT ?? 0), "0.0.0.0", closers);

async function as(who) {
  const cookie = (await fetch(`${demo.address}/__entrar?quien=${who}`, { redirect: "manual" })).headers.get("set-cookie").split(";")[0];
  const ask = async (path, body, method = body ? "POST" : "GET") => {
    const r = await fetch(demo.address + path, { method, headers: { cookie, accept: "application/json", ...(body ? { "content-type": "application/json", "x-csrf-token": csrf } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text };
  };
  let csrf = ""; const me = await ask("/auth/session"); csrf = me.json?.csrf_token ?? "";
  return { ask, csrf: Boolean(csrf), me };
}
const luis = await as("luis"), marta = await as("marta");
console.log("Plane:", SERVICES.plane ? "on" : "off", "· roles:", MATRIX.roles.map(r => r.label).join(", "), "· signed in:", luis.csrf && marta.csrf);
const dataOf = html => JSON.parse(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "null");
const addresses = { tasks: "/api/sections/plan", pieces: "/api/sections/studio", reception: "/api/reception/v1/summary", signals: "/api/sections/paid",
  notifications: "/api/sections/notifications", clients: "/api/inicio/avisos", agents: "/api/agent-notices" };
async function look(when) {
  const page = await marta.ask("/next/"), data = dataOf(page.text), out = {};
  for (const [id, path] of Object.entries(addresses)) { const r = await marta.ask(path); out[id] = r.status + (r.json ? ` ${(r.json.items ?? r.json.avisos ?? r.json.notices ?? []).length} rows` : ""); }
  console.log(`\n${when}\n  sources the page offers Marta: ${JSON.stringify(data?.sources ?? null)}\n  asked one by one: ${JSON.stringify(out)}`);
}
await look("BEFORE Luis does anything");
const say = (what, r) => console.log("  Luis", what, "→", r.status, r.status >= 400 ? r.text.slice(0, 160) : "");
console.log("\nLUIS WORKS");
const names = Array.from({ length: 60 }, (_, i) => `Cliente inventado ${String(i + 1).padStart(2, "0")}`), made = [], from = Date.now();
for (const name of names) made.push(await luis.ask("/api/admin/client-registry", { name }));
console.log("  60 clients, one request each:", made.filter(r => r.status === 201).length, "created,", Date.now() - from, "ms of machine");
const again = await luis.ask("/api/admin/client-registry", { name: names[0] });
console.log("  the same name a second time →", again.status, "(a repeated name", again.status === 201 ? "is accepted)" : "is refused)");
const all = await luis.ask("/api/admin/client-registry", names.map(name => ({ name }))); say("sends the 60 in one list", all);
const perms = await luis.ask("/api/admin/permisos");
say("lets Equipo see every client", await luis.ask("/api/admin/permisos", { version: perms.json?.version, changes: [{ kind: "rol", role: "member", app: "clientes", action: "leer", clients: "*" }] }, "PUT"));
const one = made[0].json;
say("renames a client of Marta's", await luis.ask(`/api/admin/client-registry/${one.id}`, { version: one.version, name: "Panadería inventada" }, "PATCH"));
await look("AFTER");
const [{ n }] = await db.query("SELECT count(*)::int AS n FROM eventos_salida"), kinds = await db.query("SELECT DISTINCT tipo FROM eventos_salida");
console.log("\nEvents OikSys itself wrote:", n, "· kinds:", kinds.map(k => k.tipo).join(", ") || "none");

if (process.env.SCHOOL) {
  // Only in the version that was used in the invented school: telling a problem, and passing a to-do.
  console.log("\nMARTA ASKS FOR HELP, LUIS ANSWERS, AND LUIS PASSES HER A TO-DO");
  const id = () => randomUUID(), P = "/api/problems/v1", W = "/api/work/v1";
  const told = await marta.ask(P, { request_id: id(), kind: "problem", title: "No encuentro la lista de precios", text: "¿Dónde está?", page: null, device: null, picture: null });
  console.log("  Marta tells a problem →", told.status, told.status >= 400 ? told.text.slice(0, 200) : "");
  const item = told.json?.item;
  const reply = await luis.ask(`${P}/${item?.id}/messages`, { request_id: id(), revision: item?.revision, text: "En la carpeta de tarifas.", picture: null, state: "solved" });
  console.log("  Luis answers →", reply.status, reply.status >= 400 ? reply.text.slice(0, 200) : "");
  const todo = await luis.ask(`${W}/todos`, { request_id: id(), title: "Llama a la panadería", assignee_id: MARTA });
  console.log("  Luis passes her a to-do →", todo.status, todo.status >= 400 ? todo.text.slice(0, 200) : "");
  const home = await marta.ask(P + "/home"), list = await marta.ask(W + "/todos"), data = dataOf((await marta.ask("/next/")).text);
  console.log("  Marta's Inicio: sources", JSON.stringify(data?.sources), "· answers to her problem:", home.json?.items?.length, "· to-dos:", list.json?.items?.length, "· notices of to-dos:", list.json?.notices?.length);
}
console.log("open:", demo.address);
if (!process.env.PORT) { await demo.close(); process.exit(0); }
