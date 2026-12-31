// The company of a file, the bar over a page that is being tried, and a new version put without stopping.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const root = mkdtempSync(path.join(tmpdir(), "oiksys-company-"));
const COMPANY = {
  name: "Taller Roldán", default: "sara",
  people: [{ alias: "sara", name: "Sara Roldán", from: "Dirección", role: "admin", clients: "*" }, { alias: "pablo", name: "Pablo <b>Gil</b>", from: "Taller", clients: ["faro"] }],
  clients: [{ alias: "duna", name: "Bodega Duna" }, { alias: "faro", name: "Hotel Faro" }, { alias: "lince", name: "Zapatería Lince" }],
};
writeFileSync(path.join(root, "company.json"), JSON.stringify(COMPANY));
process.env.OIKSYS_SIM_COMPANY = path.join(root, "company.json"); // read when the simulator loads: each test file has its own process
const { companyOf } = await import("../simulator/company.mjs");
const { start } = await import("../simulator/server.mjs");

const manifest = { schema: "oiksys-modulo.v1", nombre: "a-page", titulo: "A page", descripcion: "", tipo: "herramienta-ligera", ruta: "/m/a-page/", capacidades: [{ id: "bff.clientes", version: "1" }] };
/** The folder of a version, as a build leaves it. */
function version(text, more = {}, server) {
  const dir = mkdtempSync(path.join(root, "version-"));
  mkdirSync(path.join(dir, "dist"));
  writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify({ ...manifest, ...more }));
  writeFileSync(path.join(dir, "dist/index.html"), `<!doctype html><html lang="es"><head><title>${text}</title></head><body><main>${text}</main></body></html>`);
  if (server) {
    mkdirSync(path.join(dir, "server"));
    mkdirSync(path.join(dir, "node_modules/@electric-sql/pglite"), { recursive: true });
    writeFileSync(path.join(dir, "node_modules/@electric-sql/pglite/package.json"), '{ "name": "@electric-sql/pglite", "version": "0.0.0", "type": "module", "exports": "./index.js" }');
    // What the simulator needs of the database: here only who has the folder, so that two at once are seen.
    writeFileSync(path.join(dir, "node_modules/@electric-sql/pglite/index.js"), `import { rmSync, writeFileSync } from "node:fs";
export class PGlite { constructor(dir) { this.lock = dir + "/lock"; writeFileSync(this.lock, "", { flag: "wx" }); } async close() { rmSync(this.lock); } }`);
    writeFileSync(path.join(dir, "server/index.ts"), server);
  }
  return dir;
}
const serves = (text) => `import { createServer } from "node:http";
export async function start() { const s = createServer((q, r) => r.end(${JSON.stringify(text)})); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); return { port: s.address().port, close: () => new Promise((ok) => s.close(ok)) }; }`;

let sim;
before(async () => { sim = await start({ port: 0, silent: true, bar: true }); await sim.mount(version("First"), { version: "1" }); });
after(async () => { await sim.close(); rmSync(root, { recursive: true, force: true }); });
const get = (route, headers = {}) => fetch(sim.url + route, { headers, redirect: "manual" });
const FRAME = { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" };
const documentOf = async () => (await get("/m/a-page/index.html", FRAME)).text();
const clientsOf = async (person) => { const r = await get("/api/bff/v1/clientes", { "x-oiksys-sim-persona": person }); return r.status === 200 ? (await r.json()).clients.map((c) => c.name) : r.status; };

test("each person sees the clients of the file, and the people of the checks follow them", async () => {
  assert.deepEqual(await clientsOf("sara"), ["Bodega Duna", "Hotel Faro", "Zapatería Lince"]);
  assert.deepEqual(await clientsOf("pablo"), ["Hotel Faro"]);
  assert.deepEqual(await clientsOf("ana"), ["Bodega Duna", "Hotel Faro", "Zapatería Lince"]);
  assert.deepEqual(await clientsOf("bruno"), ["Bodega Duna"]);
  assert.deepEqual(await clientsOf("carla"), []);
  assert.equal(await clientsOf("invitado"), 403);
  assert.equal(await clientsOf("nobody"), 401);
});

test("a tab keeps its person, also with another one in the cookie", async () => {
  const r = await get("/api/bff/v1/clientes", { cookie: "oiksys_sim_persona=sara", "x-oiksys-sim-persona": "pablo" });
  assert.deepEqual((await r.json()).clients.map((c) => c.name), ["Hotel Faro"]);
});

test("a company that cannot be read whole stops the start", () => {
  const people = COMPANY.people;
  for (const wrong of [null, { ...COMPANY, name: "" }, { ...COMPANY, clients: COMPANY.clients.slice(0, 1) }, { ...COMPANY, default: "ana" }, { ...COMPANY, clients: [...COMPANY.clients, COMPANY.clients[0]] },
    ...[{ clients: ["duna", "other"] }, { clients: undefined }, { alias: "ana" }, { alias: "../x" }, { from: undefined }].map((change) => ({ ...COMPANY, people: [people[0], { ...people[1], ...change }] }))])
    assert.throws(() => companyOf(wrong), /company\.json/, JSON.stringify(wrong));
});

test("the bar says whom the page is seen as, and offers only the people of the company", async () => {
  const r = await get("/m/a-page/?persona=pablo");
  const html = await r.text();
  assert.match(html, /La ves como <strong>Pablo &lt;b&gt;Gil&lt;\/b&gt;, de Taller<\/strong>/);
  assert.match(html, /\?persona=sara/);
  assert.doesNotMatch(html, /ana|bruno|carla|invitado|<b>/);
  assert.ok(html.indexOf("sim-bar") < html.indexOf("<iframe data-caja"), "over the frame, where the page cannot touch it");
  assert.doesNotMatch(await documentOf(), /sim-bar|persona/);
  for (const [route, cookie, person] of [["/m/a-page/", "", "sara"], ["/m/a-page/?persona=carla", "", "sara"], ["/m/a-page/?x=1", "oiksys_sim_persona=pablo", "pablo"]]) {
    const other = await get(route, { cookie });
    assert.equal(other.status, 302);
    assert.equal(new URL(other.headers.get("location"), sim.url).searchParams.get("persona"), person);
  }
});

test("behind https, the frame is of that same address, and so is what the page loads", async () => {
  const https = { "x-forwarded-proto": "https" }, address = sim.url.replace("http:", "https:");
  assert.ok((await get("/m/a-page/?persona=sara", https)).headers.get("content-security-policy").includes(`frame-src ${address}/m/a-page/`));
  assert.ok((await get("/m/a-page/index.html", { ...FRAME, ...https })).headers.get("content-security-policy").includes(`script-src ${address}/`));
  assert.equal((await get("/m/a-page/index.html")).status, 404, "outside its frame there is no page");
});

test("a new version takes the place of the one before, and the open tabs can know it", async () => {
  assert.deepEqual(await (await get("/_sim/version/a-page")).json(), { version: "1" });
  await sim.mount(version("Second"), { version: "2" });
  assert.deepEqual(await (await get("/_sim/version/a-page")).json(), { version: "2" });
  assert.match(await documentOf(), /Second/);
  assert.equal(sim.mounted().length, 1);
  assert.equal((await get("/_sim/version/another")).status, 404);
});

test("the data has one owner at a time, and a version that does not start gives it back", async () => {
  const dataDir = mkdtempSync(path.join(root, "data-")), full = { nombre: "with-data", ruta: "/m/with-data/", tipo: "modulo-completo" };
  const ask = async () => { const r = await get("/api/m/with-data/notes", { "x-oiksys-sim-persona": "sara" }); return r.status === 200 ? r.text() : r.status; };
  await sim.mount(version("One", full, serves("one")), { version: "1", dataDir });
  assert.equal(await ask(), "one");
  const steps = [];
  const change = sim.mount(version("Two", full, serves("two")), { version: "2", dataDir, keepData: () => { steps.push("kept"); return new Promise((resolve) => setTimeout(resolve, 200)); } });
  assert.equal(await ask(), "two", "what is asked meanwhile waits for the new one");
  await change;
  await assert.rejects(sim.mount(version("Three", full, "export async function start() { throw new Error('broken'); }"), {
    version: "3", dataDir, keepData: () => steps.push("kept"), restoreData: () => { steps.push("restored"); rmSync(path.join(dataDir, "lock"), { force: true }); },
  }), /broken/);
  assert.deepEqual(steps, ["kept", "kept", "restored"]);
  assert.equal(await ask(), "two");
  assert.deepEqual(await (await get("/_sim/version/with-data")).json(), { version: "2" });
});
