// The preview harness (test-support/frame-dev.mjs) answers the module reads of Administración and of the CRM with
// synthetic data in the shapes of the modules' APIs, with an empty and a failing mode each, and serves the team's
// tools through its real BFF.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import { tempDir } from "../test-support/tmp.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("la vista previa responde las lecturas de /equipo/ y /crm/ con la forma de sus APIs, y sirve las herramientas del equipo como el BFF", async (t) => {
  const port = await new Promise((resolve) => { const probe = createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });
  const tmp = await tempDir(t, "frame-dev-");
  const child = spawn(process.execPath, ["--import", "./test-support/tmp.mjs", "test-support/frame-dev.mjs", String(port)], { cwd: root, stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, TMPDIR: tmp } });
  // The harness is stopped by killing it: what it leaves goes with its own temporary folder.
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) { const gone = new Promise((resolve) => child.once("exit", resolve)); child.kill(); await gone; } await rm(tmp, { recursive: true, force: true }); });
  await new Promise((resolve, reject) => { child.stdout.on("data", (chunk) => String(chunk).includes(`:${port}/next/`) && resolve()); child.once("exit", (code) => reject(new Error(`frame-dev exited: ${code}`))); });
  const base = `http://127.0.0.1:${port}`;
  const entered = await fetch(base + "/__entrar?quien=dueno", { redirect: "manual" });
  const cookie = entered.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
  const get = async (path) => { const answer = await fetch(base + path, { headers: { cookie } }); return [answer.status, await answer.json()]; };

  // The CRM: GET /api/crm/v1/clients, the schema the module answers and the fields its page reads.
  const [status, crm] = await get("/api/crm/v1/clients?crm=ok");
  assert.equal(status, 200);
  assert.equal(crm.schema, "oiksys-crm.sources.v1");
  assert.ok(crm.clients.length >= 4 && crm.sources.length >= 4 && crm.denied_clients > 0);
  const states = new Set(crm.clients.map((client) => client.client_state));
  assert.deepEqual([...states].sort(), ["active", "archived"]);
  assert.ok(crm.clients.some((client) => client.sources_total === 0), "un cliente sin fuente");
  assert.ok(crm.clients.some((client) => client.sources_without_data.length > 0), "una fuente sin datos todavía");
  for (const client of crm.clients) assert.match(client.client_id, /^cl_[0-9a-z]{26}$/);
  for (const source of crm.sources) {
    assert.ok(crm.clients.some((client) => client.client_id === source.client_id && client.client_name === source.client_name), source.source_id);
    assert.deepEqual(Object.keys(source).sort(), ["appointments_observed", "appointments_provisional", "client_id", "client_name", "client_state", "leads_observed", "observed_at", "provider", "sales_observed", "sales_provisional", "source_id", "source_name"]);
    assert.ok(!Number.isNaN(Date.parse(source.observed_at)));
  }
  assert.deepEqual(await get("/api/crm/v1/clients?crm=vacio"), [200, { schema: "oiksys-crm.sources.v1", sources: [], clients: [], denied_clients: 0 }]);
  assert.deepEqual(await get("/api/crm/v1/clients?crm=403"), [403, { error: { code: "forbidden" } }]);
  assert.deepEqual(await get("/api/crm/v1/clients?crm=503"), [503, { error: { code: "module_unavailable" } }]);
  // The mode stays until it is changed, as the other modes of the harness do.
  assert.equal((await get("/api/crm/v1/clients"))[0], 503);
  assert.equal((await get("/api/crm/v1/clients?crm=ok"))[0], 200);

  // Administración: Plane's side of Personas, crossed with the people of the harness's own BFF.
  const ours = (await get("/api/admin/people"))[1].users;
  assert.ok(ours.length >= 2);
  const [, personas] = await get("/api/equipo/v1/personas?equipo=ok");
  assert.equal(personas.schema_version, "oiksys-team.personas.v1");
  const people = personas.plane.people;
  for (const user of ours) assert.ok(people.some((person) => person.id === user.id), "cada persona de OikSys está en Plane");
  assert.equal(people.filter((person) => !person.active).length, 1, "una, desactivada en Plane");
  assert.equal(people.filter((person) => !ours.some((user) => user.id === person.id)).length, 2, "dos, solo en Plane");
  for (const person of people) assert.deepEqual(Object.keys(person).sort(), ["active", "display_name", "first_name", "id", "last_name", "role"]);
  assert.deepEqual(await get("/api/equipo/v1/bajas"), [200, { schema_version: "oiksys-team.bajas.v1", bajas: [] }]);
  assert.deepEqual((await get("/api/equipo/v1/personas?equipo=vacio"))[1].plane.people, []);
  assert.deepEqual(await get("/api/equipo/v1/personas?equipo=plane"), [424, { error: { code: "plane_unavailable" } }]);
  assert.equal((await get("/api/equipo/v1/bajas"))[0], 200, "con Plane caído, las bajas se leen");
  assert.deepEqual(await get("/api/equipo/v1/personas?equipo=503"), [503, { error: { code: "module_unavailable" } }]);
  assert.equal((await get("/api/equipo/v1/bajas"))[0], 503);

  // The team's tools, served by the harness's real BFF as in production: the page of the shell with the tool in a
  // sandboxed frame, the tool's document only for that frame, and the policy with this address as its origin.
  const page = async (path, extra = {}) => { const answer = await fetch(base + path, { headers: { cookie, ...extra }, redirect: "manual" }); return [answer.status, await answer.text(), answer.headers.get("content-security-policy") ?? ""]; };
  const asFrame = { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" };
  for (const name of ["ejemplo", "muestra"]) {
    const [status, html, policy] = await page(`/m/${name}/?herramientas=ok`);
    assert.equal(status, 200, name);
    assert.match(html, new RegExp(`<iframe data-caja data-src="/m/${name}/index\\.html" sandbox="allow-scripts"`));
    assert.match(html, /<link rel="stylesheet" href="\/_shell\/v1\/shell\.css">[\s\S]*<script type="module" src="\/_shell\/v1\/shell\.js">/);
    assert.ok(policy.includes(`frame-src ${base}/m/${name}/`) && !policy.includes("oiksys.example"), policy);
    const [inside, document, own] = await page(`/m/${name}/index.html`, asFrame);
    assert.equal(inside, 200);
    assert.ok(document.includes('<script src="/herramientas/guarda.js"></script>') && document.includes("/_shell/v1/shell.css"));
    assert.ok(own.includes("sandbox allow-scripts") && own.includes(`${base}/_shell/v1/`) && !own.includes("oiksys.example"), own);
    assert.equal((await page(`/m/${name}/index.html`))[0], 404, "el documento de la herramienta no se abre suelto");
  }
  // The stand-in has the pieces a tool is made of, with classes the v1 shell really has.
  const [, standIn] = await page("/m/muestra/index.html", asFrame), { readFile } = await import("node:fs/promises"), shell = await readFile(join(root, "public/_shell/v1/shell.css"), "utf8");
  for (const piece of ["ox-btn is-primary", "ox-btn is-secondary", "ox-btn is-ghost", "ox-chip", "ox-seg", "ox-sel", "ox-table", "ox-card", "ox-empty", "ox-error"]) {
    assert.ok(standIn.includes(`class="${piece}`), piece);
    for (const name of piece.split(" ")) assert.ok(shell.includes(`.${name}`), `${name} no está en shell.css`);
  }
  assert.doesNotMatch(standIn, /<style|style=|<script(?! src=)/);
  const menu = async () => (await get("/api/herramientas/v1"))[1].herramientas.map((tool) => tool.nombre).sort();
  assert.deepEqual(await menu(), ["ejemplo", "muestra"]);
  // 403: the panel does not let the person use them. The BFF answers as if they were not there.
  assert.deepEqual((await page("/m/ejemplo/?herramientas=403")).slice(0, 2), [404, "No encontrado"]);
  assert.equal((await page("/m/muestra/index.html", asFrame))[0], 404);
  assert.deepEqual(await menu(), []);
  // ninguna: nothing published.
  assert.deepEqual((await page("/m/ejemplo/?herramientas=ninguna")).slice(0, 2), [404, "No encontrado"]);
  assert.deepEqual(await menu(), []);
  assert.equal((await page("/m/ejemplo/?herramientas=ok"))[0], 200);

  // The shapes are the modules': the names the harness answers with are the ones their code writes.
  const grep = async (dir, word) => { const { execFile } = await import("node:child_process"); return new Promise((resolve) => execFile("grep", ["-rlF", word, join(root, dir), "--include=*.mjs", "--include=*.js", "--include=*.jsx", "--include=*.ts", "--include=*.tsx", "--exclude-dir=node_modules", "--exclude-dir=app"], (error, out) => resolve(out.trim()))); };
  for (const [dir, word] of [["modulos/crm", "oiksys-crm.sources.v1"], ["modulos/crm", "sources_without_data"], ["modulos/crm", "denied_clients"], ["modulos/equipo", "oiksys-team.personas.v1"], ["modulos/equipo", "oiksys-team.bajas.v1"], ["modulos/equipo", "plane_unavailable"]])
    assert.notEqual(await grep(dir, word), "", `${word} no está en ${dir}`);
});
