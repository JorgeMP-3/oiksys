// A page is tried in the frame that the portal publishes it in (oiksys-caja.v1): the same scripts, policy and page around.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { OPEN_FONT, paperCsp, toolCsp, withGuard } from "../modules/box.mjs";
import { COPY, inCore, scripts, SOURCE } from "../scripts/frame.mjs";
import { documentHeaders, portalFile } from "../simulator/page.mjs";
import { start } from "../simulator/server.mjs";
import es from "../frame/es.js";

const DEVKIT = fileURLToPath(new URL("..", import.meta.url));
const FRAME = { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } };

test("the kit serves the scripts of the portal, byte for byte", { skip: !inCore && "needs the OikSys repository" }, () => {
  assert.deepEqual(readdirSync(COPY).filter((name) => /\.(js|css)$/.test(name)).sort(), scripts());
  for (const name of scripts()) assert.ok(readFileSync(path.join(COPY, name)).equals(readFileSync(path.join(SOURCE, name))), `${name}: run node devkit/scripts/frame.mjs`);
});

test("the simulator answers a tool as the portal does", async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "devkit-frame-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const manifest = JSON.parse(readFileSync(path.join(DEVKIT, "examples", "client-summary", "oiksys-modulo.json"), "utf8")), html = '<!doctype html><script src="a.js"></script><title>x</title>';
  mkdirSync(path.join(dir, "dist")); writeFileSync(path.join(dir, "dist", "index.html"), html); writeFileSync(path.join(dir, "dist", "a.js"), "export {};");
  writeFileSync(path.join(dir, "dist", "lookup.html"), '<!doctype html><link rel="dns-prefetch" href="https://outside.invalid">');
  writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify(manifest));
  const sim = await start({ port: 0, silent: true, tools: [dir] }); t.after(() => sim.close());
  const get = async (at, options) => { const r = await fetch(sim.url + at, options); return { status: r.status, text: await r.text(), csp: r.headers.get("content-security-policy"), headers: r.headers }; };

  const page = await get("/m/resumen-clientes/");
  assert.equal(page.status, 200);
  assert.match(page.text, /<iframe data-caja data-src="\/m\/resumen-clientes\/index\.html" sandbox="allow-scripts allow-forms" /);
  assert.match(page.csp, new RegExp(`frame-src ${sim.url}/m/resumen-clientes/;`), "the frame cannot go to another place");
  const config = JSON.parse(/data-caja-config>(.*?)<\/script>/.exec(page.text)[1]);
  assert.deepEqual(Object.keys({ ...config.capacidades, ...config.acciones }).sort(), manifest.capacidades.map((c) => c.id).sort(), "what it declares, and nothing else");

  const inside = await get("/m/resumen-clientes/index.html", FRAME);
  assert.deepEqual([inside.status, inside.text, inside.csp], [200, withGuard(html), toolCsp(sim.url, "resumen-clientes")]);
  assert.equal((await get("/m/resumen-clientes/index.html")).status, 404, "only its frame gets the document");
  assert.equal((await get("/m/resumen-clientes/lookup.html", FRAME)).status, 404, "what the portal does not serve is not served here either");
  const sheet = await get("/m/resumen-clientes/~paper.html", FRAME);
  assert.deepEqual([sheet.status, sheet.csp], [200, paperCsp(sim.url, "resumen-clientes")]);
  assert.equal((await get("/m/resumen-clientes/~paper.html")).status, 404);
  const file = await get("/m/resumen-clientes/a.js");
  assert.deepEqual([file.status, file.headers.get("access-control-allow-origin")], [200, "*"]);
  assert.match(file.csp, /^default-src 'none'; sandbox;/);
  assert.equal((await fetch(`${sim.url}/m/resumen-clientes`, { redirect: "manual" })).status, 302);
  assert.equal((await get("/m/resumen-clientes/..%2F..%2Foiksys-modulo.json")).status, 404);
  assert.equal((await get("/m/other/")).status, 404);

  // Before each request the page around asks whether the person may go on, with the version that it opened.
  const access = async (at) => { const r = await get(at); return [r.status, r.status === 200 ? JSON.parse(r.text) : null]; };
  assert.deepEqual(await access(config.acceso), [200, { id: config.id, nombre: config.nombre, version: config.version }]);
  assert.equal((await fetch(sim.url + config.acceso, { headers: { cookie: "oiksys_sim_persona=invitado" } })).status, 404, "tools are for the team");
});

test("while a page is written its policy only opens the connection of the development server", () => {
  const manifest = { nombre: "prueba" }, origin = "http://127.0.0.1:5173", nonce = "bm9uY2U=";
  const plain = toolCsp(origin, "prueba"), written = documentHeaders(manifest, { origin, development: { nonce } })["Content-Security-Policy"];
  assert.equal(written.replace("connect-src ws://127.0.0.1:5173", "connect-src 'none'").replaceAll(` 'nonce-${nonce}'`, ""), plain);
  assert.equal(documentHeaders(manifest, { origin })["Content-Security-Policy"], plain);
});

test("each notice says what to do instead, and the author hears all of them", () => {
  for (const [what, { said, instead, code }] of Object.entries(es.notices)) {
    assert.ok(code, what);
    assert.equal(Boolean(said), Boolean(instead), `${what}: a fact for the person comes with what to do`);
  }
  assert.equal(portalFile("/herramientas/LICENSE"), null); assert.equal(portalFile("/herramientas/..%2Fpage.js"), null);
  assert.ok(OPEN_FONT.test("/_frame/v1/fonts/a.woff2") && !OPEN_FONT.test("/_frame/v1/session.js"));
});
