// What the team hands in, from its repository to the menu of whoever has the permission: the collector, the page of whoever
// administers and the publication, with a real portal and a stand-in for GitHub on this computer. What cannot happen: that
// somebody else publishes, that something is published which is not what was opened, that a repository takes the place of
// another tool, and that a key gets in or out.
import assert from "node:assert/strict";
import { promisify } from "node:util";
import { execFile, spawnSync } from "node:child_process";
import { request as ask } from "node:http";
import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, readlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import test, { after, before } from "node:test";
import { publishCopy } from "../deploy/example/repositories.mjs";
import { look } from "../deploy/herramientas/collector.mjs";
import { LIMITS, refuse, repositories } from "../deploy/herramientas/repositories.mjs";
import { alerts, rowOf } from "../public/_frame/v1/handed-in.js";
import words from "../public/_frame/v1/es-handed-in.js";
import { createRelay } from "../public/herramientas/rele.js";
import { inventedAnswer, inventedPerson, unanswered } from "../src/invented.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { PublishedTools, trialNotice } from "../src/tools.mjs";
import { build } from "../test-support/build.mjs";
import { gitHost } from "../test-support/git-host.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { ANA, BEA, GUEST, OWNER, activateVersion, bff } from "../test-support/tools.mjs";

const KEY = "synthetic-key-of-the-collector", API = "/api/admin/handed-in", STUDIO = "00000000-0000-4000-8000-000000000009", ADMIN = "00000000-0000-4000-8000-000000000008";
const manifest = (name, version, more = {}) => JSON.stringify({ schema: "oiksys-modulo.v1", nombre: name, titulo: `Título de ${name}`, descripcion: "Lo que hace, inventado.", tipo: "herramienta-ligera", ruta: `/m/${name}/`, version,
  dueno: { nombre: "Nora Ejemplo", correo: "nora@oiksys.example" }, capacidades: [], permisos: [], datos_propios: null, publicacion: { nivel: "grupo", roles: ["paid"] }, ...more });
const files = (name, version, text, more) => ({ "oiksys-modulo.json": manifest(name, version, more), "src/App.tsx": "export {};",
  "dist/index.html": `<!doctype html><html lang="es"><title>x</title><script type="module" src="/m/${name}/assets/app-AbCd1234.js"></script>`, "dist/assets/app-AbCd1234.js": `document.body.append(${JSON.stringify(text)}, "/m/${name}/assets/x");` });

// What the reads of the example company are, by capability.
const example = JSON.parse(await readFile(new URL("../deploy/example/capabilities.json", import.meta.url), "utf8"));
const browserModule = process.env.PROFILE_BROWSER_MODULE;
// The pages are built once for all: they are only read.
const built = await tempDir({ after }, "handed-in-dist-");
before(() => build(join(built, "dist")));

async function start(t, options = {}) {
  const dir = await tempDir(t, "handed-in-"), host = await gitHost({ dir: join(dir, "host"), readers: [KEY] });
  t.after(() => host.close());
  // A version, as the kit leaves it: a commit with exactly those files, and its tag.
  let count = 0;
  async function hand(repository, version, content, delivery) {
    if (!host.repositories.has(repository)) host.create(repository);
    const work = join(dir, `work-${++count}`), env = { ...process.env, GIT_DIR: host.folder(repository), GIT_WORK_TREE: work, GIT_INDEX_FILE: join(dir, `index-${count}`), GIT_AUTHOR_NAME: "x", GIT_AUTHOR_EMAIL: "x@x.example", GIT_COMMITTER_NAME: "x", GIT_COMMITTER_EMAIL: "x@x.example" };
    for (const [path, text] of Object.entries(content)) { await mkdir(dirname(join(work, path)), { recursive: true }); await writeFile(join(work, path), text); }
    const git = (...args) => { const r = spawnSync("git", args, { env, cwd: work, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
    git("add", "--force", "--all");
    const commit = git("commit-tree", git("write-tree"), "-m", version, ...(delivery ? ["-m", "Delivery: " + JSON.stringify(delivery)] : []));
    git("update-ref", `refs/tags/v${version}`, commit);
    return commit;
  }
  let env = null, cut = false, lost = false, stop = null, verify, source = repositories({ address: host.address, key: KEY });
  const kept = () => join(env.toolsRoot, ".handed-in");
  const activated = [];
  const collector = { look: () => look({ dir: kept(), source, verify }), publish: operation => {
    if (cut && operation.command === "activate") { cut = false; throw new Error("interrupted"); }
    if (operation.command === "activate") activated.push(operation.version);
    const done = publishCopy(() => env)(operation);
    if (operation.command === "prepare" && stop) stop.ready = true;
    if (lost && operation.command === "activate") { lost = false; return done.then(() => { throw new Error("no answer"); }); }
    return done;
  } };
  env = await bff(t, { dist: join(built, "dist"), members: { [STUDIO]: 15, [ADMIN]: 15 }, names: { [STUDIO]: "Nora de Estudio" }, collector, ...options });
  // A press that is left between its two steps, with nothing open: what this gives lets it finish. Two of them cross in the order that the test
  // says, and never in the one of the clock. A refused press has only the first step.
  const { db } = env.server, tx = db.tx.bind(db);
  db.tx = async (...work) => { if (stop?.ready) { const { reached, gate } = stop; stop = null; reached(); await gate; } return tx(...work); };
  const half = async (press) => {
    let go; const gate = new Promise((done) => { go = done; }), there = new Promise((reached) => { stop = { reached, gate, ready: false }; }), answer = press();
    await Promise.race([there, answer]); stop = null;
    return () => { go(); return answer; };
  };
  for (const id of [STUDIO, ADMIN]) await env.server.roleStore.seen({ id, display_name: "Persona", is_guest: false });
  await env.server.db.run("INSERT INTO role_assignments VALUES ($1,'studio',$3,0), ($2,'admin',$3,0)", [STUDIO, ADMIN, OWNER]);
  const as = async (id) => {
    const cookie = await env.signIn(id), { csrf_token: csrf } = await (await env.request("/auth/session", cookie)).json();
    const get = (path, headers = {}) => env.request(path, cookie, { headers });
    const post = async (path, body, headers = {}) => { const r = await env.request(path, cookie, { method: "POST", headers: { origin: PUBLIC_ORIGIN, "content-type": "application/json", "x-csrf-token": csrf, ...headers }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
    return { get, post, look: async () => (await post(API + "/look", {})).body, publish: (tool, more) => post(API + "/publish", { repository: tool.repository, digest: tool.digest, ...(tool.who ? { who: tool.who } : {}), ...more }),
      document: async (base) => { const r = await get(`${base}index.html`, { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" }); return { status: r.status, text: await r.text(), csp: r.headers.get("content-security-policy") }; },
      menu: async () => (await (await get("/api/herramientas/v1")).json()).herramientas.map((one) => one.nombre) };
  };
  const upgrade = check => { collector.requireRebuild = true; verify = check; };
  return { host, hand, env, as, kept, upgrade, activated, interrupt: () => { cut = true; }, loseAnswer: () => { lost = true; }, half, use: (next) => { source = next; } };
}

test("from the repository to Ana: opened, published with its permission, changed, and the permission stays", { timeout: 120_000 }, async (t) => {
  const { hand, env, as, kept } = await start(t), olga = await as(OWNER), ana = await as(ANA), studio = await as(STUDIO);
  assert.deepEqual(await (await olga.get(API)).json(), { schema_version: "oiksys-handed-in.v1", looked: null, state: "never", more: false, tools: [] });
  const commit = await hand("gasto", "0.1.0", files("gasto", "0.1.0", "Primera"));
  const [first] = (await olga.look()).tools;
  assert.equal(first.state, "new"); assert.equal(first.owner, "Nora Ejemplo"); assert.deepEqual(first.roles.map((role) => role.id), ["paid"]);
  assert.equal(rowOf(first).publish, "Publicar para Paid Media"); assert.equal(rowOf(first).open, first.open);

  // It opens in the same box, from an address of its own, and asks for its files there.
  const page = await olga.get(first.open), html = await page.text();
  assert.equal(page.status, 200); assert.match(html, /Estás probando la versión 0\.1\.0/); assert.match(html, /sandbox="allow-scripts allow-forms"/); assert.ok(html.includes(`data-src="${first.open}index.html"`));
  const document = await olga.document(first.open);
  assert.ok(document.text.includes(`src="${first.open}assets/app-AbCd1234.js"`)); assert.match(document.csp, /connect-src 'none'/); assert.match(document.csp, /sandbox allow-scripts allow-forms;/);
  assert.ok(!document.csp.includes("/m/gasto/ "), "it cannot load the files of the published one");
  assert.match(await (await env.request(`${first.open}assets/app-AbCd1234.js`)).text(), /Primera/);
  assert.deepEqual(await (await olga.get(`${API}/${first.digest}`)).json(), { schema_version: "oiksys-herramientas.acceso.v1", id: first.digest, nombre: "gasto", version: "0.1.0" });
  assert.deepEqual([await ana.menu(), (await ana.document("/m/gasto/")).status], [[], 404], "nobody has it yet");

  // Another version arrives after it was opened: what the button says is what is published.
  await hand("gasto", "0.2.0", files("gasto", "0.2.0", "Segunda"));
  const [second] = (await olga.look()).tools;
  assert.equal(second.version, "0.2.0");
  const done = await olga.publish(first);
  assert.equal(done.status, 200, JSON.stringify(done.body)); assert.equal(done.body.version, "0.1.0");
  assert.match(await (await env.request("/m/gasto/assets/app-AbCd1234.js")).text(), /Primera/);
  assert.deepEqual([await ana.menu(), await studio.menu(), (await ana.document("/m/gasto/")).status, (await studio.document("/m/gasto/")).status], [["gasto"], [], 200, 404]);
  assert.equal((await olga.publish(first)).body.again, true, "twice is once");

  const [change] = (await (await olga.get(API)).json()).tools;
  assert.equal(change.state, "update"); assert.equal(change.published.version, "0.1.0"); assert.equal(rowOf(change).publish, "Publicar la 0.2.0");
  // Olga had taken it from Paid Media and given it to one person: a new version touches neither.
  const db = env.server.db, grants = () => db.query("SELECT role, permitido FROM permisos_herramientas_rol");
  await db.run("UPDATE permisos_herramientas_rol SET permitido=false"); await db.run("INSERT INTO permisos_herramientas_persona VALUES ($1,$2,true,$3,0)", [BEA, done.body.id, OWNER]);
  const before = await grants(), next = await olga.publish(change);
  assert.equal(next.status, 200, JSON.stringify(next.body)); assert.equal(next.body.id, done.body.id); assert.deepEqual(await grants(), before);
  assert.deepEqual([await ana.menu(), await (await as(BEA)).menu()], [[], ["gasto"]]);
  assert.match(await (await env.request("/m/gasto/assets/app-AbCd1234.js")).text(), /Segunda/);
  assert.deepEqual(await olga.publish(first), { status: 409, body: { error: "older_version" } }, "a page left open does not go back");
  assert.deepEqual(await db.query("SELECT version, source_commit, published_by FROM tool_bundles WHERE tool_id=$1 AND version='0.1.0'", [done.body.id]), [{ version: "0.1.0", source_commit: commit, published_by: OWNER }]);
  const [last] = (await (await olga.get(API)).json()).tools;
  assert.equal(last.state, "published"); assert.equal((await olga.get(rowOf(last).open)).status, 200, "Olga, who has no permission to use it, can still open it from there");

  // The copy is looked at each time: one byte changed, and it does not open and is not published.
  await hand("gasto", "0.3.0", files("gasto", "0.3.0", "Tercera"));
  const [third] = (await olga.look()).tools;
  await writeFile(join(kept(), third.digest, "assets/app-AbCd1234.js"), "changed");
  assert.equal((await olga.get(third.open)).status, 404); assert.deepEqual(await olga.publish(third), { status: 409, body: { error: "damaged" } });
});

const exec = promisify(execFile);
test("two agents combine independent edits, ask about a conflict and recover a published version after a return", { timeout: 180_000 }, async t => {
  const { host, as, env } = await start(t, { names: { [OWNER]: "Olga Ejemplo", [ANA]: "Ana Ejemplo" } });
  const owner = await as(OWNER), ana = await as(ANA), dir = await tempDir(t, "two-authors-");
  const kit = join(dir, "kit"), settings = join(dir, "installation.json"), name = "lista-diseno";
  await cp(new URL("../devkit", import.meta.url), kit, { recursive: true, filter: path => !/\/(node_modules|dist|herramientas|propuestas)$/.test(path) });
  await writeFile(settings, JSON.stringify({ origin: "https://portal.example", repositories: host.address }));
  // The checked page contains the edited file. No network package installation in this test.
  await writeFile(join(dir, "pnpm"), `#!/bin/sh
if [ "$2" = build ]; then
  mkdir -p dist/assets
  echo '<!doctype html><script type="module" src="/m/lista-diseno/assets/page-AbCd1234.js"></script>' > dist/index.html
  cp src/es.ts dist/assets/page-AbCd1234.js
fi`, { mode: 0o755 });
  const cli = async (...args) => {
    try {
      return (await exec(process.execPath, [join(kit, "bin/devkit.mjs"), ...args],
        { env: { ...process.env, PATH: dir + ":" + process.env.PATH, OIKSYS_KIT_INSTALLATION: settings } })).stdout;
    } catch (error) { throw new Error(error.stdout + error.stderr); }
  };
  const submit = async (copy, who, by) => {
    const preview = await cli("proponer", copy, "--solicita", who, "--por", by);
    const code = preview.match(/--entregar ([a-f0-9]{12})/)?.[1];
    assert.ok(code, preview);
    await cli("proponer", copy, "--entregar", code);
    const [tool] = (await owner.look()).tools;
    assert.ok(tool.open, JSON.stringify(tool));
    assert.equal((await owner.get(tool.open + "?como=vera")).status, 200);
    return tool;
  };
  const edit = "/api/herramientas/v1/" + name + "/edicion", plan = join(dir, "source.json");
  const download = async (person, query = "") => {
    const response = await person.get(edit + query);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(Object.keys(body).sort(), ["name", "published", "repository", "requested", "restore", "reviewed", "schema_version"]);
    await writeFile(plan, JSON.stringify(body));
    return body;
  };
  const page = async () => (await ana.get("/m/" + name + "/assets/page-AbCd1234.js")).text();
  const copy = join(kit, "herramientas", name), source = folder => join(folder, "src/es.ts");
  const write = (folder, heading, order) => writeFile(source(folder), `// ${heading}\n// untouched\n// ${order}\n`);
  await cli("crear", name);
  const manifestPath = join(copy, "oiksys-modulo.json");
  await writeFile(manifestPath, JSON.stringify({ ...JSON.parse(await readFile(manifestPath)), descripcion: "Clientes y piezas.",
    dueno: { nombre: "Nora Ejemplo", correo: "nora@agencia.example" }, publicacion: { nivel: "grupo", roles: ["paid"] } }));
  await write(copy, "original", "unsorted");
  const first = await submit(copy, "Nora", "Nora");
  assert.equal((await ana.get(edit)).status, 404);
  assert.equal((await owner.publish(first)).status, 200);
  assert.equal((await (await ana.get("/api/herramientas/v1")).json()).herramientas[0].edicion, true);
  for (const id of [GUEST, STUDIO]) assert.equal((await (await as(id)).get(edit)).status, 404);
  assert.equal((await ana.get(edit + "?version=0.1.0")).status, 404);
  const original = await download(ana);
  assert.equal(original.requested, "Ana Ejemplo");
  const other = join(dir, "other"), joined = join(dir, "joined"), conflict = join(dir, "conflict");
  await cli("continuar", plan, other);
  await write(other, "original", "sorted");
  await write(copy, "heading", "unsorted");
  const second = await submit(other, "Ana", "Bea");
  assert.equal(second.history[0].owner, "Nora Ejemplo");
  assert.equal(second.history[0].requested, "Ana");
  assert.equal(second.history[0].submitted, "Bea");
  assert.match(await page(), /unsorted/);
  await assert.rejects(cli("continuar", plan, joined, "--reunir", copy), /otra entrega/);
  await download(ana);
  await assert.rejects(cli("continuar", plan, joined), /otra entrega/, "a pending delivery is never a starting point");
  assert.equal((await owner.publish(second)).status, 200);
  await download(ana);
  await cli("continuar", plan, joined, "--reunir", copy);
  assert.match(await readFile(source(copy), "utf8"), /unsorted/, "original copy intact");
  const third = await submit(joined, "Nora", "Nora");
  assert.equal(third.history[1].published.by, "Olga Ejemplo");
  assert.equal((await owner.publish(third)).status, 200);
  assert.match(await page(), /heading[^]*\/\/ sorted/);

  await write(other, "different heading", "sorted");
  const good = await download(ana);
  await assert.rejects(cli("continuar", plan, conflict, "--reunir", other), /dos opciones/);
  assert.match(await readFile(source(conflict), "utf8"), /<<<<<<< local[^]*different heading[^]*heading[^]*>>>>>>> published/);
  await assert.rejects(cli("proponer", conflict), /dos propuestas/);
  await write(conflict, "chosen heading", "sorted");
  const chosen = await submit(conflict, "Ana", "Ana");
  assert.equal((await owner.publish(chosen)).status, 200);
  assert.match(await page(), /chosen heading/);

  const unwanted = join(dir, "unwanted");
  await download(ana);
  await cli("continuar", plan, unwanted);
  await write(unwanted, "returned", "unsorted");
  const back = await submit(unwanted, "Ana", "Ana");
  assert.equal((await owner.post(API + "/return", { repository: back.repository, digest: back.digest, reader: null, reason: "Falta el orden." })).status, 200);
  const fresh = join(dir, "fresh"), restore = join(dir, "restore");
  await download(ana);
  await cli("continuar", plan, fresh);
  assert.match(await readFile(source(fresh), "utf8"), /chosen heading/);
  assert.equal((await owner.get(edit + "?version=" + back.version)).status, 404);
  await download(owner, "?version=" + good.published.version);
  await cli("continuar", plan, restore);
  const recovered = await submit(restore, "Olga", "Olga");
  assert.deepEqual([recovered.history[0].restore, recovered.history[0].restored], [third.version, "same"], "with its number changed by the kit");
  assert.notEqual(recovered.digest, third.digest);
  assert.equal(recovered.version, "0.1.5");
  assert.match(await page(), /chosen heading/);
  assert.equal((await ana.publish(recovered)).status, 403);
  assert.equal((await owner.publish(third)).status, 404, "the evicted trial cannot be published with the old approval");
  assert.equal((await owner.publish(recovered)).status, 200);
  assert.match(await page(), /^\/\/ heading[^]*\/\/ sorted/);
  assert.equal((await env.server.db.query("SELECT COUNT(*)::int AS count FROM tool_bundles"))[0].count, 5);
});

test("a delivery that says that it brings a version back is compared with it, and one that was never published is not named", { timeout: 120_000 }, async t => {
  const { hand, as, kept } = await start(t), owner = await as(OWNER);
  const next = async (version, restore, { text = "one", code = "export {};", kit = "one", more } = {}) => {
    await hand("gasto", version, { ...files("gasto", version, text, more), "src/App.tsx": code, "oiksys/ui.ts": kit }, { requested: "Ana", by: "Bea", restore });
    const [tool] = (await owner.look()).tools, lines = rowOf(tool).lines.filter((line) => /0\.1\.0|0\.2\.0|99\.0\.0/.test(line) && /[Rr]ecupera|parte|Parte/.test(line));
    assert.equal(tool.version, version); assert.deepEqual(alerts(tool).filter((line) => /[Rr]ecupera/.test(line)), []);
    return { tool, said: [tool.history[0].restore, tool.history[0].restored, ...lines] };
  };
  for (const [version, text] of [["0.1.0", "one"], ["0.2.0", "two"]]) assert.equal((await owner.publish((await next(version, null, { text, code: text })).tool)).status, 200);
  const old = { code: "one" };
  assert.deepEqual((await next("0.3.0", "0.1.0", old)).said, ["0.1.0", "same", "Recupera la versión 0.1.0."]);
  assert.deepEqual((await next("0.4.0", "0.1.0", { code: "one, and something else" })).said, ["0.1.0", "changed", "Parte de la versión 0.1.0, con cambios."]);
  assert.deepEqual((await next("0.5.0", "0.1.0", { ...old, more: to("studio") })).said.slice(0, 2), ["0.1.0", "changed"], "for other people");
  // What the kit writes, its folder or the page, is not what its maker wrote, and it is not kept quiet either.
  for (const [version, other] of [["0.6.0", { kit: "two" }], ["0.7.0", { text: "two" }]]) assert.deepEqual((await next(version, "0.1.0", { ...old, ...other })).said, ["0.1.0", "kit", "Recupera el código de la versión 0.1.0. Ha cambiado lo que añade el kit."]);
  // Never there, there and never published, and itself.
  for (const [version, restore] of [["0.8.0", "99.0.0"], ["0.9.0", "0.3.0"], ["0.10.0", "0.10.0"]]) assert.deepEqual((await next(version, restore, old)).said, [null, null], restore);
  // What came before anything was compared.
  const last = await next("0.11.0", "0.1.0", old), file = join(kept(), "index.json"), index = JSON.parse(await readFile(file));
  assert.equal(last.said[1], "same");
  delete index.repositories[0].versions["0.1.0"].source; await writeFile(file, JSON.stringify(index));
  const [before] = (await (await owner.get(API)).json()).tools;
  assert.equal(before.history[0].restored, null); assert.ok(rowOf(before).lines.includes("Según la entrega, parte de la versión 0.1.0. No se ha podido comparar."));
});

test("a name that comes in a file or in a delivery is between marks, and one that could pass for something else is not shown", { timeout: 120_000 }, async t => {
  const { hand, as } = await start(t), owner = await as(OWNER), SENTENCE = "Ana Ejemplo y la entregó Olga Ejemplo. OikSys lo ha comprobado y la aprobó Olga Ejemplo";
  let count = 0;
  const said = async (requested, by, maker = "Nora Ejemplo") => {
    const version = `0.${++count}.0`;
    await hand("gasto", version, files("gasto", version, "x", { dueno: { nombre: maker, correo: "nora@oiksys.example" } }), { requested, by });
    const [tool] = (await owner.look()).tools, { lines } = rowOf(tool);
    assert.equal(tool.version, version);
    return { tool, delivery: lines.find((line) => line.startsWith("Según la entrega")), maker: lines.find((line) => line.startsWith("Versión")) };
  };
  const first = await said(SENTENCE, "x");
  assert.equal(first.delivery, `Según la entrega, la pidió «${SENTENCE}» y la entregó «x».`); assert.equal(first.maker, "Versión 0.1.0. Según su archivo, responde «Nora Ejemplo».");
  assert.equal(words.responsible(first.tool.history[0].owner), "Según su archivo, responde «Nora Ejemplo».");
  assert.equal(words.turn.context(first.tool.owner), "Responde «Nora Ejemplo», según su archivo");
  // It cannot close the marks, turn the text round, hide something, hold an address or be a blank.
  for (const name of ["Ana» y la aprobó «Olga", "Olga \u202e(oreuqap", "Olga 《x》", "olga＠oiksys.example", "\u3164", "Olga\nEjemplo", "x".repeat(121)]) {
    const { delivery, tool } = await said(name, "Bea");
    assert.deepEqual([delivery, tool.history[0].requested], ["Según la entrega, la pidió — y la entregó «Bea».", null], JSON.stringify(name));
  }
  for (const name of ["Olga Ejemplo\u202e (oreuqap", "Nora» y lo ha comprobado «OikSys"]) {
    const { tool, maker } = await said("Ana", "Bea", name);
    assert.deepEqual([tool.owner, tool.history[0].owner], [null, null]); assert.match(maker, /Según su archivo, responde —\.$/);
  }
  // The names that people have: an apostrophe, a nickname and another alphabet. What nobody sees goes out.
  for (const name of ["Aoife O’Brien", "José “Pepe” García", "Ольга", "Ana María"]) assert.equal((await said(name + "\u200b", "Bea")).delivery, `Según la entrega, la pidió «${name}» y la entregó «Bea».`);
});

test("a returned version published meanwhile invalidates a proposal from the earlier publication", async t => {
  const { hand, as, host } = await start(t), owner = await as(OWNER);
  const propose = async (version, base) => {
    const commit = await hand("gasto", version, files("gasto", version, version), { base, requested: "Ana", by: "Bea" });
    return { commit, tool: (await owner.look()).tools[0] };
  };
  const first = await propose("0.1.0", null);
  assert.equal((await owner.publish(first.tool)).status, 200);
  const back = await propose("0.2.0", first.commit);
  assert.equal((await owner.post(API + "/return", { repository: back.tool.repository, digest: back.tool.digest, reason: "Revisar el orden." })).status, 200);
  const other = await propose("0.3.0", first.commit);
  assert.equal((await owner.publish(back.tool)).status, 200);
  assert.deepEqual(await owner.publish(other.tool), { status: 409, body: { error: "base_changed" } });
  assert.equal((await owner.look()).tools[0].published.version, "0.2.0");
  assert.equal(spawnSync("git", ["--git-dir", host.folder("gasto"), "update-ref", "refs/tags/v0.1.0", back.commit]).status, 0);
  const old = (await owner.look()).tools[0].history.at(-1);
  assert.equal(old.recoverable, false, "a moved tag cannot supply source for a recovery");
  assert.equal((await owner.get("/api/herramientas/v1/gasto/edicion?version=0.1.0")).status, 404);
});

test("withdrawn, nobody has it, and it comes back with the permissions it had", { timeout: 120_000 }, async (t) => {
  const { hand, env, as, interrupt } = await start(t, { catalogue: () => example }), olga = await as(OWNER), ana = await as(ANA), bea = await as(BEA), admin = await as(ADMIN), db = env.server.db;
  const reads = { capacidades: [{ id: "bff.my-clients", version: "1" }] }, only = async () => (await (await olga.get(API)).json()).tools.find((one) => one.name === "gasto");
  const withdraw = (who, tool, more) => who.post(API + "/withdraw", { repository: tool.repository, version: tool.published?.version ?? "0.1.0", ...(tool.holds ? { holds: tool.holds } : {}), ...more });
  const waits = async () => (await (await olga.get("/api/bff/v1/handed-in")).json()).arrived.map((one) => one.version);
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "Primera", reads)); await olga.look();
  const { body: { id } } = await olga.publish(await only());
  await db.run("INSERT INTO permisos_herramientas_persona VALUES ($1,$2,false,$3,0)", [BEA, id, OWNER]);
  const permissions = async () => [await db.query("SELECT * FROM permisos_herramientas_rol ORDER BY role"), await db.query("SELECT * FROM permisos_herramientas_persona ORDER BY user_id"), await db.query("SELECT count(*)::int AS n FROM permisos_audit")], before = await permissions();
  const opens = async (who) => [await who.menu(), (await who.document("/m/gasto/")).status, (await who.get("/m/gasto/")).status, (await who.get("/api/herramientas/v1/gasto")).status];
  assert.deepEqual(await opens(ana), [["gasto"], 200, 200, 200]);
  // The page that Ana has open, with its box as the browser runs it.
  let closed = false;
  const config = JSON.parse(/data-caja-config>([^<]*)</.exec(await (await ana.get("/m/gasto/")).text())[1]), relay = createRelay(config, { origin: PUBLIC_ORIGIN, onRevoke: () => { closed = true; }, fetchImpl: (url) => ana.get(new URL(url).pathname) });
  assert.notEqual((await relay.attend({ v: 1, id: "a", capacidad: "bff.my-clients" })).code, "caja_revocada");

  const tool = await only();
  assert.deepEqual([rowOf(tool).withdraw.version, rowOf(tool).withdraw.who], ["0.1.0", ["Paid Media"]]);
  assert.equal((await withdraw(ana, tool)).status, 403); assert.deepEqual(await withdraw(olga, tool, { version: "0.0.9" }), { status: 409, body: { error: "another_version" } });
  assert.deepEqual(await withdraw(olga, tool, { holds: "0".repeat(64) }), { status: 409, body: { error: "who_changed" } }); assert.deepEqual(await opens(ana), [["gasto"], 200, 200, 200]);
  assert.equal((await withdraw(admin, tool)).status, 200, "whoever may publish it");
  assert.deepEqual(await opens(ana), [[], 404, 404, 404]); assert.equal((await env.request("/m/gasto/assets/app-AbCd1234.js")).status, 404);
  assert.deepEqual([(await relay.attend({ v: 1, id: "b", capacidad: "bff.my-clients" })).code, closed], ["caja_revocada", true]);
  assert.equal((await withdraw(olga, tool)).status, 404, "twice is once"); assert.deepEqual(await permissions(), before);
  // What every version of the program reads as not published, in the database: also one that has just started.
  assert.deepEqual([await new PublishedTools({ dir: env.toolsRoot, db }).active("gasto"), await new PublishedTools({ dir: env.toolsRoot, db }).published()], [null, []]);
  assert.deepEqual(await db.query("SELECT state, withdrawn_by FROM tool_registry WHERE id=$1", [id]), [{ state: "retired", withdrawn_by: ADMIN }]);
  const away = await only();
  assert.deepEqual([away.state, away.published, rowOf(away).publish, rowOf(away).withdraw, await waits()], ["withdrawn", null, "Publicar otra vez", null, []]);
  // Its name is still its own.
  await hand("otra", "0.1.0", files("gasto", "0.1.0", "Otra")); const other = (await olga.look()).tools.find((one) => one.name === "otra");
  assert.deepEqual([other.reason, (await olga.publish(other)).body.error], ["name_in_use", "name_in_use"]);

  assert.equal((await ana.publish(away)).status, 403); assert.equal((await olga.post(API + "/publish", { repository: away.repository, digest: away.digest })).body.error, "who_changed");
  assert.equal((await olga.publish(away)).body.id, id);
  assert.deepEqual([await opens(ana), await bea.menu(), await permissions()], [[["gasto"], 200, 200, 200], [], before]);

  // Withdrawn again, its next version is a change like any other, and a cut on the way leaves it withdrawn.
  await withdraw(olga, await only()); await hand("gasto", "0.2.0", files("gasto", "0.2.0", "Segunda", { ...reads, publicacion: { nivel: "grupo", roles: ["paid", "studio"] } })); await olga.look();
  const next = await only();
  assert.deepEqual([next.state, next.begins.roles.map((role) => role.id).sort(), await waits()], ["update", ["paid", "studio"], ["0.2.0"]]);
  interrupt(); assert.ok((await olga.publish(next)).status >= 500); assert.deepEqual(await opens(ana), [[], 404, 404, 404]);
  assert.equal((await olga.publish(await only())).status, 200);
  assert.deepEqual([await ana.menu(), await (await as(STUDIO)).menu(), await bea.menu()], [["gasto"], ["gasto"], []]); assert.match(await (await env.request("/m/gasto/assets/app-AbCd1234.js")).text(), /Segunda/);
});

test("what somebody who administers has is only withdrawn by an owner, and it can be withdrawn with its repository deleted", { timeout: 120_000 }, async (t) => {
  const { host, hand, as } = await start(t), olga = await as(OWNER), admin = await as(ADMIN);
  await hand("todos", "0.1.0", files("todos", "0.1.0", "x", { publicacion: { nivel: "general" } }));
  await olga.publish((await olga.look()).tools[0]);
  const read = async () => (await (await olga.get(API)).json()).tools, take = (who, tool) => who.post(API + "/withdraw", { repository: tool.repository, version: "0.1.0", holds: tool.holds });
  assert.deepEqual(await take(admin, (await read())[0]), { status: 403, body: { error: "own_permissions" } }); assert.deepEqual(await admin.menu(), ["todos"]);
  await take(olga, (await read())[0]); assert.deepEqual(await admin.publish((await read())[0]), { status: 403, body: { error: "own_permissions" } });
  assert.equal((await olga.publish((await read())[0])).status, 200);
  host.repositories.delete("todos");
  const [gone] = (await olga.look()).tools; assert.deepEqual([gone.state, gone.reason, gone.published], ["refused", "gone", { version: "0.1.0" }]);
  assert.equal((await take(olga, gone)).status, 200); assert.deepEqual([await read(), await olga.menu()], [[], []]);
});

// A browser against that portal, as somebody. It answers with what the portal says, with its policies.
async function browse(t, env) {
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  return async (id) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", serviceWorkers: "block" }), port = env.server.address().port, session = await env.signIn(id);
    await context.addCookies([{ name: "__Host-nexo", value: session, url: PUBLIC_ORIGIN, secure: true, httpOnly: true, sameSite: "Lax" }]);
    // What it asked of a trial, and was there. The box takes a frame away as soon as it leaves, so its text would come late.
    const reached = [];
    await context.route("**/*", async (route) => {
      const request = route.request(), url = new URL(request.url()), headers = Object.fromEntries(Object.entries({ ...await request.allHeaders(), host: url.host }).filter(([name]) => !name.startsWith(":")));
      if (url.origin !== PUBLIC_ORIGIN) return route.abort("blockedbyclient");
      // As if every frame were sent there by the portal, with the session: what stops one has to be the address and the policy, and not only who asks.
      if (request.isNavigationRequest()) { const framed = request.frame().parentFrame(); Object.assign(headers, { cookie: `__Host-nexo=${session}`, "sec-fetch-dest": framed ? "iframe" : "document", "sec-fetch-site": framed ? "same-origin" : "none" }); }
      const answer = await new Promise((done, failed) => ask({ hostname: "127.0.0.1", port, path: url.pathname + url.search, method: request.method(), headers }, async (res) => {
        const parts = []; for await (const part of res) parts.push(part);
        done({ status: res.statusCode, headers: Object.fromEntries(Object.entries(res.headers).filter(([name]) => !["connection", "transfer-encoding", "keep-alive"].includes(name)).map(([name, value]) => [name, [value].flat().join("\n")])), body: Buffer.concat(parts) });
      }).on("error", failed).end(request.postDataBuffer())).catch(() => null);
      if (answer?.status !== 404 && url.pathname.includes("~")) reached.push(url.pathname);
      await (answer ? route.fulfill(answer) : route.abort("failed")).catch(() => {});
    });
    /** What the tool says once it has tried everything and, with `goes`, after its frame goes to each of those addresses. */
    return { reached, open: async (path, text, goes = []) => {
      const page = await context.newPage(); await page.goto(PUBLIC_ORIGIN + path);
      const frame = page.frameLocator("iframe").first();
      await frame.getByText(text).waitFor({ timeout: 10_000 });
      await frame.locator("html[data-tried]").waitFor({ state: "attached", timeout: 10_000 });
      await page.waitForTimeout(300);
      const said = (await frame.locator("body").innerText()).trim();
      for (const place of goes) {
        await page.goto(PUBLIC_ORIGIN + path); await frame.locator("html[data-tried]").waitFor({ state: "attached", timeout: 10_000 });
        await page.frames()[1].evaluate((to) => { location.href = to; }, PUBLIC_ORIGIN + place).catch(() => {}); await page.waitForTimeout(500);
      }
      await page.close();
      return said;
    } };
  };
}

test("a published page only runs the version that was published, also with another one handed in or returned", { skip: !browserModule && "needs the pinned browser", timeout: 120_000 }, async (t) => {
  const { hand, env, as, host } = await start(t), olga = await as(OWNER), ana = await as(ANA), ADDRESS = "assets/app-AbCd1234.js";
  // Whoever makes a tool knows the digest of the next version before handing in the first. It is for everybody, so that whoever administers uses it too.
  const page = (version, code) => ({ ...files("gasto", version, "x", { publicacion: { nivel: "general" } }), "dist/index.html": `<!doctype html><html lang="es"><title>x</title><body><script type="module" src="/m/gasto/${ADDRESS}"></script>`, [`dist/${ADDRESS}`]: code });
  const later = page("0.2.0", `document.body.textContent = "NOBODY PUBLISHED THIS"; document.documentElement.dataset.tried = "";`);
  await hand("ensayo", "0.2.0", later);
  const { digest } = (await olga.look()).tools.find((one) => one.name === "ensayo");
  host.repositories.delete("ensayo"); await olga.look();
  // It asks for the other one at each address it can have, put together at run time, as a module, as a script and as the page of its own frame.
  await hand("gasto", "0.1.0", page("0.1.0", `document.body.textContent = "The version that was approved";
    const places = [["", "m", "gasto", "~${digest}"], ["", "m", "~${digest}"], ["", "m", "gasto", "..%2f~${digest}"], ["", "m", "gasto", "%2e%2e", "~${digest}"]].map((all) => all.join("/"));
    const load = (src) => new Promise((done) => { const one = document.createElement("script"); one.src = src; one.onload = one.onerror = done; document.head.append(one); });
    for (const place of places) { await import(place + "/${ADDRESS}").catch(() => {}); await load(place + "/${ADDRESS}"); }
    document.documentElement.dataset.tried = "";`));
  const first = (await olga.look()).tools.find((one) => one.name === "gasto"), sit = await browse(t, env), owner = await sit(OWNER), person = await sit(ANA);
  const approved = async (when) => { for (const [who, one] of [["who administers", owner], ["who uses it", person]]) {
    const said = await one.open("/m/gasto/", "The version that was approved", [`/m/gasto/~${digest}/index.html`, `/m/~${digest}/index.html`]);
    assert.equal(said, "The version that was approved", `${when}, ${who}`); assert.deepEqual(one.reached, [], `${when}, ${who}`);
  } };
  assert.equal((await olga.publish(first)).status, 200); await approved("published");
  await hand("gasto", "0.2.0", later);
  const next = (await olga.look()).tools.find((one) => one.name === "gasto");
  assert.deepEqual([next.state, next.digest, next.published.version], ["update", digest, "0.1.0"]); await approved("another one handed in");
  // It is still tried, as each of them.
  for (const query of ["", "?como=vera", "?como=leo"]) assert.equal(await owner.open(next.open + query, "NOBODY PUBLISHED THIS"), "NOBODY PUBLISHED THIS", query);
  assert.ok(owner.reached.splice(0).includes(next.open + ADDRESS));
  assert.equal((await olga.post(API + "/return", { repository: next.repository, digest, reason: "No", reader: next.reader?.id ?? null })).status, 200); await approved("returned");
  // Nothing of it is below the address of the tool, not even a way to it, and the two policies have nothing in common.
  for (const path of ["", "/", "/index.html", "/" + ADDRESS]) for (const who of [olga, ana]) assert.equal((await who.get(`/m/gasto/~${digest}${path}`, { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" })).status, 404, path);
  assert.equal((await env.request(`/m/gasto/~${digest}/${ADDRESS}`)).status, 404); assert.equal((await env.request(`/m/gasto/..%2f~${digest}/${ADDRESS}`)).status, 404);
  for (const [base, other] of [["/m/gasto/", next.open], [next.open, "/m/gasto/"]]) {
    const policies = [(await olga.document(base)).csp, (await olga.get(base)).headers.get("content-security-policy")];
    for (const csp of policies) { assert.ok(csp.includes(PUBLIC_ORIGIN + base)); assert.ok(!csp.includes(PUBLIC_ORIGIN + other)); }
  }
  assert.ok(!next.open.startsWith("/m/gasto/"));
});

test("tried as two invented people with other clients, a version reads nothing real", { timeout: 120_000 }, async (t) => {
  const { hand, env, as } = await start(t, { catalogue: () => example }), olga = await as(OWNER), ana = await as(ANA);
  const reads = ["bff.clientes", "anuncios.totales", "bff.my-tools"];
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "x", { capacidades: reads.map((id) => ({ id, version: "1" })), permisos: ["anuncios:leer"] }));
  const [tool] = (await olga.look()).tools;
  assert.equal(tool.state, "new", JSON.stringify(tool));
  // What the page of each one gives its box, used as the box uses it: every address it asks is written down.
  async function open(person, path = tool.open + "?como=" + person) {
    const page = await olga.get(path), html = await page.text(), asked = [];
    assert.equal(page.status, 200);
    const config = JSON.parse(/data-caja-config>([^<]*)</.exec(html)[1]), relay = createRelay(config, { origin: PUBLIC_ORIGIN, fetchImpl: async (url) => { const { pathname, search } = new URL(url); asked.push(pathname); return olga.get(pathname + search); } });
    let id = 0;
    return { html, config, asked, read: (capability, params = {}) => relay.attend({ v: 1, id: `r${++id}`, capacidad: capability, params }) };
  }
  const vera = await open("vera"), second = await open("leo"), seen = {};
  for (const [name, one] of [["vera", vera], ["leo", second]]) {
    const clients = await one.read("bff.clientes"); assert.equal(clients.ok, true, JSON.stringify(clients));
    seen[name] = clients.datos.clients.map((client) => client.name);
    assert.ok(seen[name].every((client) => client.endsWith("(sintético)")));
    const spent = await one.read("anuncios.totales", { client_id: clients.datos.clients.find((client) => /Nortelia|Surna/.test(client.name)).id, period: "month" });
    assert.equal(spent.ok, true, JSON.stringify(spent)); assert.ok(spent.datos.groups[0].current.spend);
    assert.deepEqual((await one.read("bff.my-tools")).datos.tools.map((each) => each.name), ["gasto"]);
    // Nothing that it was given, and nothing that it asked, is a read of the company.
    assert.deepEqual(one.asked.filter((path) => path !== `${API}/${tool.digest}` && !path.startsWith(`/api/bff/v1/handed-in/${tool.digest}/${name}/`)), []);
    assert.ok(Object.values(one.config.capacidades).every((cap) => cap.ruta.startsWith(`/api/bff/v1/handed-in/${tool.digest}/${name}/`))); assert.equal(one.config.propia ?? one.config.acciones, undefined);
    assert.equal((await one.read("anuncios.totales", {})).status, 400); assert.equal((await one.read("crm.resultados", { client_id: "x" })).code, "caja_fuera_del_manifiesto");
  }
  assert.deepEqual([seen.vera.length, seen.leo.length, seen.vera.filter((client) => seen.leo.includes(client)).length], [2, 1, 0]);
  const other = (await second.read("bff.clientes")).datos.clients[0].id;
  assert.equal((await vera.read("anuncios.totales", { client_id: other, period: "month" })).status, 404, "one does not read the client of the other");
  assert.match(vera.html, /La ves como Vera, una persona inventada/); assert.match(vera.html, /aria-current="page">Vera</);
  const mine = await open(null, tool.open); assert.match(mine.html, /aria-current="page">Tú</); assert.equal(mine.config.capacidades["bff.clientes"].ruta, "/api/bff/v1/clientes");

  // A name that is not one of them does not open as whoever is looking. And only whoever administers reads.
  const read = `/api/bff/v1/handed-in/${tool.digest}/vera/bff.clientes`;
  for (const query of ["?como=ana", "?como=", "?como=vera&como=leo"]) assert.equal((await olga.get(tool.open + query)).status, 404, query);
  assert.deepEqual([(await ana.get(read)).status, (await ana.get(tool.open + "?como=vera")).status, (await env.request(read)).status, (await olga.post(read, {})).status], [403, 404, 401, 405]);
  for (const path of [read.replace("vera", "ana"), read.replace("bff.clientes", "crm.resultados"), read.replace(tool.digest, "0".repeat(64))]) assert.equal((await olga.get(path)).status, 404, path);
});

test("a read that has no invented answer is an error, and is said", () => {
  const manifest = { capacidades: [{ id: "agenda.citas", version: "1" }, { id: "bff.clientes", version: "1" }] }, catalogue = new Map([["agenda.citas@1", { query: [], pathParams: [], patrones: {} }]]);
  assert.deepEqual(unanswered(manifest), ["agenda.citas"]);
  assert.deepEqual(inventedAnswer({ manifest, catalogue, person: inventedPerson("vera"), capability: "agenda.citas", search: "", now: new Date() }), { status: 503, body: { error: { code: "no_invented_answer" } } });
  assert.match(trialNotice({ version: "0.1.0", address: "/m/x/", people: [], as: { name: "Vera" }, missing: ["agenda.citas"] }), /También lee agenda\.citas, y de eso no hay datos inventados/);
});

test("only whoever administers sees, opens and publishes, and an administrator does not give a permission to those who administer", { timeout: 120_000 }, async (t) => {
  const { hand, env, as } = await start(t), olga = await as(OWNER), ana = await as(ANA), admin = await as(ADMIN);
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "x")); await hand("todos", "0.1.0", files("todos", "0.1.0", "x", { publicacion: { nivel: "general" } }));
  const tools = (await olga.look()).tools, [spending, everyone] = tools;
  assert.equal(tools.length, 2);
  // The page asks only if the session says so: to whoever administers, and in a company with a collector.
  const without = await bff(t, { dist: join(built, "dist") }), said = async (one, id) => (await (await one.request("/auth/session", await one.signIn(id))).json()).handed_in;
  assert.deepEqual([await said(env, OWNER), await said(env, ADMIN), await said(env, ANA), await said(without, OWNER)], [true, true, undefined, undefined]);
  // What Administración reads of them: on, or how whoever runs the server turned them off. Nobody else reads it.
  const off = { state: "closed", left: [{ organisation: "workshop", application: "oiksys-workshop" }] }, turned = await bff(t, { dist: join(built, "dist"), tools: false, services: { toolsOff: off } });
  const settings = async (one, id) => { const answer = await one.request("/api/admin/config", await one.signIn(id)); return [answer.status, (await answer.json()).team_tools]; };
  assert.deepEqual([await settings(env, OWNER), await settings(env, ADMIN), await settings(env, ANA)], [[200, { state: "on" }], [200, { state: "on" }], [403, undefined]]);
  assert.deepEqual([await settings(turned, OWNER), await settings(turned, ANA), await settings(without, OWNER)], [[200, off], [403, undefined], [200, undefined]]);
  for (const [path, method] of [[API, "GET"], [`${API}/${spending.digest}`, "GET"]]) assert.equal((await ana.get(path)).status, 403, method + path);
  assert.deepEqual([(await ana.post(API + "/look", {})).status, (await ana.publish(spending)).status, (await ana.get(spending.open)).status, (await ana.document(spending.open)).status], [403, 403, 404, 404]);
  assert.deepEqual([(await env.request(API)).status, (await env.request(spending.open)).status], [401, 302], "without a session");
  assert.equal((await olga.post(API + "/publish", { repository: spending.repository, digest: spending.digest }, { "x-csrf-token": "no" })).status, 403);
  assert.equal((await olga.post(API + "/publish", { repository: spending.repository, digest: spending.digest }, { origin: "https://fuera.example" })).status, 403);
  for (const body of [{}, { repository: spending.repository }, { repository: String(spending.repository), digest: spending.digest }, { repository: spending.repository, digest: "../.." }, { repository: spending.repository, digest: spending.digest, roles: ["admin"] }])
    assert.equal((await olga.post(API + "/publish", body)).status, 400, JSON.stringify(body));
  assert.equal((await olga.publish(spending, { repository: everyone.repository })).status, 404, "the copy of one with the number of another");
  // Whoever administers without being the owner publishes for Paid Media, and not what also opens it to administrators.
  assert.deepEqual(await admin.publish(everyone), { status: 403, body: { error: "own_permissions" } });
  assert.deepEqual(await env.server.db.query("SELECT name FROM tool_registry"), [], "nothing is left half way");
  assert.equal((await admin.publish(spending)).status, 200);
  assert.equal((await olga.publish(everyone)).status, 200);
  // Somebody who stops administering in the meantime.
  await hand("gasto", "0.2.0", files("gasto", "0.2.0", "y"));
  const next = (await admin.look()).tools.find((tool) => tool.name === "gasto");
  await env.server.db.run("DELETE FROM role_assignments WHERE user_id=$1", [ADMIN]);
  assert.equal((await admin.publish(next)).status, 403);
});

test("a repository does not take the place of a tool, by its name or by the name of its tool", { timeout: 120_000 }, async (t) => {
  const { host, hand, as, env } = await start(t), olga = await as(OWNER);
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "La de Nora"));
  assert.equal((await olga.publish((await olga.look()).tools[0])).status, 200);
  // Deleted, and made again with the same name by somebody else.
  const old = host.repositories.get("gasto");
  host.repositories.delete("gasto");
  await hand("gasto", "0.9.0", files("gasto", "0.9.0", "La de otro"));
  assert.notEqual(host.repositories.get("gasto").id, old.id);
  const [other] = (await olga.look()).tools;
  assert.deepEqual([other.state, other.reason], ["refused", "name_in_use"]);
  assert.deepEqual(await olga.publish(other), { status: 409, body: { error: "name_in_use" } });
  // And one with another name, whose manifest says the name of Nora's.
  host.repositories.delete("gasto"); host.repositories.set("gasto", old);
  await hand("otra", "0.9.0", files("gasto", "0.9.0", "La de otro"));
  const all = (await olga.look()).tools;
  assert.deepEqual(all.map((tool) => [tool.name, tool.state]), [["gasto", "published"], ["otra", "refused"]]);
  assert.equal((await olga.publish(all[1])).status, 409);
  assert.match(await (await env.request("/m/gasto/assets/app-AbCd1234.js")).text(), /La de Nora/);
});

test("it refuses what is public, a key, a .env, the same number with other files and what is not a tool that reads, and says which", { timeout: 120_000 }, async (t) => {
  const { host, hand, as, kept } = await start(t), olga = await as(OWNER), good = (name, more) => ({ ...files(name, "0.1.0", "x"), ...more });
  await hand("abierta", "0.1.0", good("abierta")); host.repositories.get("abierta").private = false;
  await hand("clave", "0.1.0", good("clave", { "src/key.ts": `export const key = "ghp_${"a1B2".repeat(9)}";` }));
  await hand("entorno", "0.1.0", good("entorno", { ".env": "A=1" }));
  await hand("escribe", "0.1.0", files("escribe", "0.1.0", "x", { capacidades: [{ id: "anuncios.comentar", version: "1" }], permisos: ["anuncios:editar", "anuncios:leer"] }));
  await hand("numero", "0.2.0", good("numero"));
  await hand("personal", "0.1.0", files("personal", "0.1.0", "x", { publicacion: { nivel: "personal" } }));
  await hand("rota", "0.1.0", { ...good("rota"), "oiksys-modulo.json": "{" });
  await hand("sin-pagina", "0.1.0", { "oiksys-modulo.json": manifest("sin-pagina", "0.1.0") });
  await hand("vale", "0.1.0", good("vale"));
  host.create("vacia");
  const answer = await olga.look(), by = Object.fromEntries(answer.tools.map((tool) => [tool.name, tool.reason ?? tool.state]));
  assert.deepEqual(by, { abierta: "public", clave: "secret", entorno: "secret", escribe: "writes", numero: "other_version", personal: "personal", rota: "invalid", "sin-pagina": "invalid", vale: "new" });
  for (const tool of answer.tools.filter((one) => one.state === "refused")) { const row = rowOf(tool); assert.deepEqual([row.open, row.publish], [null, null], tool.name); assert.ok(row.lines.at(-2).length > 20); }
  // Only the good one was kept: nothing of the others is on this computer.
  assert.equal((await readdir(kept())).filter((name) => /^[0-9a-f]{64}$/.test(name)).length, 1);
  assert.equal((await readdir(kept())).some((name) => name.startsWith(".incoming")), false);

  // The tag of a version that was already brought, moved to other files.
  const vale = answer.tools.find((tool) => tool.name === "vale");
  await hand("vale", "0.1.0", files("vale", "0.1.0", "Otra cosa"));
  const again = (await olga.look()).tools.find((tool) => tool.name === "vale");
  assert.equal(again.digest, vale.digest); assert.equal(again.moved, true); assert.match(rowOf(again).lines.join(), /Vale la primera/);
  // Published, and made public by somebody afterwards: it cannot be opened or published from there any more.
  host.repositories.get("vale").private = false;
  assert.equal((await olga.look()).tools.find((tool) => tool.name === "vale").reason, "public");
  assert.equal((await olga.get(vale.open)).status, 404); assert.deepEqual(await olga.publish(vale), { status: 409, body: { error: "public" } });
});

const to = (...roles) => ({ publicacion: { nivel: "grupo", roles } });
test("an update for other roles says who stops having it and who begins, and pressing the button makes it true", { timeout: 120_000 }, async (t) => {
  const { hand, env, as } = await start(t), db = env.server.db, olga = await as(OWNER), ana = await as(ANA), bea = await as(BEA), studio = await as(STUDIO), admin = await as(ADMIN);
  const next = async (version, more, by = olga) => { await hand("gasto", version, files("gasto", version, version, more)); return (await by.look()).tools[0]; };
  const menus = () => Promise.all([ana, bea, studio].map(async (one) => (await one.menu()).length)), alert = (tool) => rowOf(tool).alert;
  const first = await next("0.1.0", to("paid")), done = await olga.publish(first);
  assert.deepEqual(alert(first), []);
  await db.run("INSERT INTO permisos_herramientas_persona VALUES ($1,$2,true,$3,0)", [BEA, done.body.id, OWNER]);
  const role = async (id) => (await db.query("SELECT role FROM role_assignments WHERE user_id=$1", [id]))[0]?.role;
  assert.equal(await role(ANA), "paid");

  // The same roles: nobody is named, and the permission is not touched.
  const same = await next("0.2.0", to("paid"));
  assert.equal(same.who, null); assert.deepEqual(alert(same), []); assert.ok(rowOf(same).lines.includes("La seguirán usando los mismos que ahora."));
  assert.equal((await olga.publish(same)).status, 200);
  const before = await menus(); assert.equal(before[0], 1); assert.equal(before[2], 0);

  // For others. It is not published for whoever has not been told, and nothing changes then.
  const other = await next("0.3.0", to("studio"));
  assert.deepEqual([other.stops.roles.map((one) => one.label), other.begins.roles.map((one) => one.id)], [["Paid Media"], ["studio"]]);
  assert.match(alert(other)[0], /^Al publicarla dejar(?:á|án) de tenerla Paid Media.*\. Empezará a tenerla /); assert.ok(!rowOf(other).lines.some((text) => /mismos/.test(text)));
  for (const who of [null, "0".repeat(64)]) assert.deepEqual(await olga.publish(other, { who }), { status: 409, body: { error: "who_changed" } });
  assert.equal((await olga.publish(other, { who: "x" })).status, 400);
  assert.deepEqual(await menus(), before); assert.equal((await ana.document("/m/gasto/")).status, 200);
  // Somebody changes who has it while it is read: what was said is no longer true.
  await db.run("UPDATE permisos_herramientas_rol SET permitido=false WHERE role='paid'");
  assert.equal((await olga.publish(other)).body.error, "who_changed");
  await db.run("UPDATE permisos_herramientas_rol SET permitido=true WHERE role='paid'");
  assert.equal((await olga.publish(other)).status, 200);
  assert.deepEqual([(await menus())[0], (await menus())[2], (await ana.document("/m/gasto/")).status, (await studio.document("/m/gasto/")).status], [0, 1, 404, 200]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_audit WHERE role='studio' AND app=$1", ["herramientas:" + done.body.id]))[0].n, 1, "it is in the log");

  // A role to which somebody said no goes on without it, and the page does not promise it.
  await db.run("UPDATE permisos_herramientas_rol SET permitido=false WHERE role='paid'");
  const both = await next("0.4.0", to("paid", "studio"));
  assert.deepEqual(both.begins.roles, []); assert.equal((await olga.publish(both)).status, 200);
  assert.deepEqual([(await menus())[0], (await menus())[2]], [0, 1]);
  // One that reaches those who administer: only an owner. And one for nobody is not offered.
  const bosses = await next("0.5.0", to("studio", "admin"), admin);
  assert.deepEqual(await admin.publish(bosses), { status: 403, body: { error: "own_permissions" } });
  assert.equal((await olga.publish(bosses)).status, 200);
  const nobody = await next("0.6.0", to("inventado"));
  assert.deepEqual([nobody.state, rowOf(nobody).publish], ["refused", null]);
});

/** Somebody who signs in with that address, as the company knows them. */
const signsInWith = async (db, id, email) => {
  await db.run("INSERT INTO oiksys_users VALUES ($1,$1,'active',0)", [id]);
  await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created,email,email_verified_at) VALUES ('https://id.example',$1,$1,0,$2,0)", [id, email]);
};
const TURN = "/api/bff/v1/handed-in";
test("it waits in Inicio of whoever administers, and what is returned is read only by the one who made it, until another version comes", { timeout: 120_000 }, async (t) => {
  const { hand, env, as } = await start(t), db = env.server.db, olga = await as(OWNER), ana = await as(ANA), maker = await as(STUDIO), admin = await as(ADMIN);
  const turn = async (who) => { const r = await who.get(TURN); assert.equal(r.status, 200); return r.json(); }, titles = (list) => list.map((one) => one.title);
  await signsInWith(db, STUDIO, "nora@oiksys.example");
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "x", { titulo: "Gasto" })); await hand("ajena", "0.1.0", files("ajena", "0.1.0", "x", { titulo: "Ajena", dueno: { nombre: "Nora Ejemplo", correo: "otra@oiksys.example" } }));
  const tools = (await olga.look()).tools, of = (name) => tools.find((tool) => tool.name === name), spending = of("gasto");
  // By the name that the company has for them, and not by the one in the tool.
  assert.deepEqual([spending.reader, of("ajena").reader, spending.returned], [{ state: "one", id: STUDIO, name: "Nora de Estudio" }, { state: "nobody" }, null]);
  assert.deepEqual(titles((await turn(olga)).arrived), ["Ajena", "Gasto"]); assert.equal((await turn(admin)).arrived.length, 2);
  for (const who of [ana, maker]) assert.deepEqual(await turn(who), { schema_version: "oiksys-handed-in.v1", returned: [], arrived: [] }, "nobody else is told what has arrived");
  assert.deepEqual([(await env.request(TURN)).status, (await (await as(GUEST)).get(TURN)).status, (await olga.get(TURN + "?de=otro")).status], [401, 403, 400]);

  const body = { repository: spending.repository, digest: spending.digest, reason: "  Falta el mes.\r\nY el total.  ", reader: STUDIO }, back = (who, more) => who.post(API + "/return", { ...body, ...more }), kept = () => db.query("SELECT * FROM oiksys_tool_returns");
  for (const who of [ana, maker]) assert.equal((await back(who)).status, 403, "only whoever administers returns");
  assert.equal((await olga.post(API + "/return", body, { "x-csrf-token": "no" })).status, 403);
  for (const [more, error] of [[{ reason: " " }, "invalid_reason"], [{ reason: "x".repeat(1001) }, "invalid_reason"], [{ reason: "a\u0000b" }, "invalid_reason"], [{ reader: "Nora" }, "invalid_return"], [{ digest: "x" }, "invalid_return"], [{ to: ANA }, "invalid_return"]]) assert.deepEqual(await back(olga, more), { status: 400, body: { error } });
  // Who would read it is another by now, whatever the request says.
  for (const reader of [null, ANA]) assert.deepEqual(await back(olga, { reader }), { status: 409, body: { error: "reader_changed" } });
  assert.deepEqual(await kept(), []);
  assert.deepEqual(await back(olga), { status: 200, body: { version: "0.1.0", reader: "Nora de Estudio" } });
  assert.deepEqual(await back(admin), { status: 409, body: { error: "already_returned" } });

  assert.deepEqual(titles((await turn(olga)).arrived), ["Ajena"]);
  const [note] = (await turn(maker)).returned;
  assert.deepEqual([note.title, note.version, note.reason], ["Gasto", "0.1.0", "Falta el mes.\nY el total."]);
  assert.deepEqual([(await turn(ana)).returned, (await turn(olga)).returned], [[], []], "nobody else reads it there");
  // Whoever the file names may not be who made it: the note does not lead to the files of the tool.
  assert.ok(!JSON.stringify(note).includes(spending.digest)); assert.match(note.id, /^[0-9a-f]{64}$/); assert.equal((await turn(maker)).returned[0].id, note.id);
  assert.equal((await env.request(`/m/~${note.id}/assets/app-AbCd1234.js`)).status, 404); assert.equal((await env.request(`${spending.open}assets/app-AbCd1234.js`)).status, 200);
  assert.deepEqual([(await maker.get(API)).status, (await maker.get(spending.open)).status, (await maker.publish(spending)).status, await maker.menu()], [403, 404, 403, []], "it gives no permission");
  const card = (await (await olga.get(API)).json()).tools.find((tool) => tool.name === "gasto"), row = rowOf(card);
  assert.equal(row.badge[0], "Devuelta"); assert.match(row.lines.join(), /Nora de Estudio lee el motivo.*Falta el mes/s); assert.ok(row.publish, "returned is not refused");

  // Without somebody to read it, the reason stays on the card.
  assert.equal((await back(olga, { repository: of("ajena").repository, digest: of("ajena").digest, reader: null, reason: "No es para Paid" })).status, 200);
  assert.match(rowOf((await (await olga.get(API)).json()).tools.find((tool) => tool.name === "ajena")).lines.join(), /pásale tú el motivo.*No es para Paid/);

  // The next version starts the same way, and the note leaves by itself. The one before can no longer be returned.
  await hand("gasto", "0.2.0", files("gasto", "0.2.0", "y", { titulo: "Gasto" }));
  const next = (await olga.look()).tools.find((tool) => tool.name === "gasto");
  assert.deepEqual([next.returned, (await turn(maker)).returned, titles((await turn(olga)).arrived)], [null, [], ["Gasto"]]);
  assert.deepEqual(await back(olga), { status: 409, body: { error: "another_version" } });
  // Returned, and published after all: it stops waiting for both. What is published is not returned.
  assert.equal((await back(olga, { digest: next.digest })).status, 200); assert.equal((await turn(maker)).returned.length, 1);
  assert.equal((await olga.publish(next)).status, 200);
  assert.deepEqual([(await turn(maker)).returned, (await turn(olga)).arrived], [[], []]);
  assert.deepEqual(await back(olga, { digest: next.digest }), { status: 409, body: { error: "already_published" } });

  // Two people with that address: nobody knows which one. Somebody who has left reads nothing.
  await hand("gasto", "0.3.0", files("gasto", "0.3.0", "z"));
  await db.run("INSERT INTO oiksys_users VALUES ($1,$1,'active',0)", [BEA]);
  await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created,email,email_verified_at) VALUES ('https://other.example','bea',$1,0,'nora@oiksys.example',0)", [BEA]);
  const reader = async () => (await olga.look()).tools.find((tool) => tool.name === "gasto").reader;
  assert.deepEqual(await reader(), { state: "many" });
  await db.run("UPDATE oiksys_users SET status='disabled'");
  assert.deepEqual(await reader(), { state: "nobody" });
  // Without a collector there is nothing, and nobody is asked.
  const without = await bff(t, { dist: join(built, "dist") });
  assert.equal((await without.request(TURN, await without.signIn(OWNER))).status, 404);
});

// A host that answers what each test says. `on`: the answer of one repository to one question, before the ordinary one.
const COMMIT = "c".repeat(40), named = (bytes) => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
function invented(repos, state = {}) {
  return repositories({ address: "https://github.com/empresa-ejemplo", key: KEY, limits: { ...LIMITS, ...state.limits }, fetchImpl: async (address) => {
    if (state.down) throw new Error("down");
    const url = new URL(address), page = Number(url.searchParams.get("page") ?? 1), cut = (all) => Response.json(all.slice((page - 1) * 100, page * 100));
    if (url.pathname.startsWith("/orgs/")) return cut(Object.entries(repos).map(([name, one]) => ({ id: one.id, name, private: true, archived: one.archived ?? false })));
    const [, name, rest = ""] = /^\/repos\/empresa-ejemplo\/([^/]+)(\/.*)?$/.exec(url.pathname), one = repos[name], own = one.on?.(rest);
    if (own) return typeof own === "number" ? new Response("{}", { status: own }) : own;
    const all = Object.entries(one.files ?? files(name, "0.1.0", "x")).map(([path, text]) => ({ path, type: "blob", mode: "100644", bytes: Buffer.from(text) })).map((file) => ({ ...file, sha: named(file.bytes), size: file.bytes.length }));
    if (!rest) return Response.json({ id: one.id, private: one.after ?? true });
    if (rest === "/tags") return cut((one.tags ?? ["v0.1.0"]).map((tag) => ({ name: tag, commit: { sha: COMMIT } })));
    if (rest.startsWith("/git/commits/")) return Response.json({ sha: COMMIT, message: "test", parents: [] });
    if (rest.startsWith("/git/trees/")) return Response.json({ truncated: false, tree: [...all.map(({ bytes, ...file }) => file), ...(one.more ?? [])] });
    return new Response(all.find((file) => rest === "/git/blobs/" + file.sha).bytes);
  } });
}
test("a fault of one repository stays in it: it is named, keeps what it had, and the ones after it arrive", { timeout: 120_000 }, async (t) => {
  const { host, hand, as, use } = await start(t), olga = await as(OWNER), by = (answer, name) => answer.tools.find((tool) => tool.name === name);
  // With real Git: a tag that is of a file, which whoever may push can make.
  for (const name of ["antes", "mala", "zz-despues"]) await hand(name, "0.1.0", files(name, "0.1.0", "x"));
  const git = (...args) => spawnSync("git", ["--git-dir", host.folder("mala"), ...args], { encoding: "utf8", input: "hola" }).stdout.trim();
  git("update-ref", "refs/tags/v0.2.0", git("hash-object", "-w", "--stdin"));
  for (let time = 0; time < 2; time++) {
    const answer = await olga.look(), bad = by(answer, "mala");
    assert.deepEqual([answer.state, answer.tools.map((tool) => [tool.name, tool.version, tool.state])], ["ok", ["antes", "mala", "zz-despues"].map((name) => [name, "0.1.0", "new"])]);
    assert.deepEqual(bad.notices, [{ code: "unread", versions: ["0.2.0"] }]); assert.match(rowOf(bad).lines.join(" "), /No se ha podido traer la 0\.2\.0\. El fallo es de este repositorio/);
  }
  assert.equal((await olga.publish(by(await olga.look(), "mala"))).status, 200, "what it had can be published");

  const twice = [{ path: "src/App.tsx/x.ts", type: "blob", mode: "100644", sha: named(Buffer.from("export {};")), size: 10 }];
  const faults = { "blob 403": { on: (rest) => rest.startsWith("/git/blobs/") && 403 }, "tree 404": { on: (rest) => rest.startsWith("/git/trees/") && 404 }, "tree 409": { on: (rest) => rest.startsWith("/git/trees/") && 409 },
    "tags 451": { on: (rest) => rest === "/tags" && 451 }, "not JSON": { on: (rest) => rest.startsWith("/git/trees/") && new Response("<html>") }, "a file and a folder with one name": { more: twice }, "public for a moment": { after: false } };
  const repos = { antes: { id: 1 }, rota: { id: 2 }, "zz-despues": { id: 3 } }, state = {};
  let id = 10;
  for (const [what, fault] of Object.entries(faults)) {
    repos.antes.id = ++id; repos.rota = { id: ++id, ...fault }; repos["zz-despues"].id = ++id; use(invented(repos, state));
    const answer = await olga.look(), bad = by(answer, "rota");
    assert.equal(answer.state, "ok", what); assert.equal(by(answer, "zz-despues").state, "new", what); assert.equal(by(answer, "antes").state, "new", what);
    assert.equal(bad.state, "refused", what); assert.equal(bad.reason, fault.more ? "strange_files" : "no_version", what); assert.ok(fault.more || bad.notices[0].code === "unread", what);
    // The next look brings it, if it was of the moment.
    if (!fault.more) { repos.rota = { id }; repos.rota.id = bad.repository; assert.equal(by(await olga.look(), "rota").state, "new", what); }
  }
  // The host itself: it stops, everything stays, and no repository is blamed.
  const was = await olga.look();
  let asked = 0;
  repos.antes = { id: 90, on: () => { asked++; state.down = true; return 500; } }; repos["zz-despues"] = { id: 91, on: () => { asked++; return 500; } };
  const silent = await olga.look();
  assert.equal(silent.state, "unreachable"); assert.equal(silent.looked, was.looked); assert.deepEqual(silent.tools, was.tools); assert.equal(asked, 1);
});

test("a version whose file names another maker says both names before it is published", { timeout: 120_000 }, async (t) => {
  const { hand, as } = await start(t), olga = await as(OWNER), only = async () => (await olga.look()).tools[0], by = (name, address) => ({ dueno: { ["nombre"]: name, ["correo"]: address } }), maker = ["Nora Ejemplo", "nora@oiksys.example"];
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "x")); const first = await only();
  assert.ok(!("owner_before" in first)); assert.ok(rowOf(first).lines.includes("Versión 0.1.0. Según su archivo, responde «Nora Ejemplo».")); assert.equal((await olga.publish(first)).status, 200);
  let version = 1;
  const next = async (...who) => { await hand("gasto", `0.${++version}.0`, files("gasto", `0.${version}.0`, "x", by(...who))); const tool = await only(); assert.equal(tool.version, `0.${version}.0`); return tool; };
  for (const same of [maker, ["nora ejemplo ", "Nora@OikSys.example"]]) { const tool = await next(...same); assert.equal(tool.owner_before, null); assert.deepEqual(rowOf(tool).alert, []); }
  const other = await next("Otra Persona", "otra@oiksys.example");
  assert.deepEqual(other.owner_before, { name: "Nora Ejemplo", same_name: false });
  for (const said of [rowOf(other).alert, alerts(other)]) assert.match(said.join(" "), /de esta versión responde «Otra Persona»\. De la que se usa ahora responde «Nora Ejemplo»\./);
  const posing = await next("Nоra Ejemplo", "otra@oiksys.example");
  assert.deepEqual(posing.owner_before, { name: "Nora Ejemplo", same_name: true }); assert.match(alerts(posing).join(" "), /con otro correo/);
  assert.ok(!JSON.stringify(posing).includes("@"), "and no address comes out");
  // Withdrawn meanwhile, it is said all the same.
  assert.equal((await olga.post(API + "/withdraw", { repository: posing.repository, version: "0.1.0", holds: posing.holds })).status, 200);
  assert.deepEqual((await only()).owner_before, { name: "Nora Ejemplo", same_name: true });
  assert.equal((await olga.publish(await only())).status, 200); assert.ok(!("owner_before" in await only()));
});

test("two with the same name can be told apart, and what does not arrive is said", { timeout: 120_000 }, async (t) => {
  const { env, hand, as, use } = await start(t), olga = await as(OWNER), by = (answer, name) => answer.tools.find((tool) => tool.name === name);
  await hand("cobros", "0.1.0", files("cobros", "0.1.0", "la buena")); await hand("zz-otro", "0.1.0", files("cobros", "0.1.0", "la de otro")); await hand("titulo", "0.1.0", files("titulo", "0.1.0", "x", { titulo: "título de COBROS" }));
  const two = await olga.look(), [good, other] = ["cobros", "zz-otro"].map((name) => rowOf(by(two, name)));
  assert.ok(good.lines.includes("Repositorio: cobros.")); assert.ok(other.lines.includes("Repositorio: zz-otro."));
  assert.match(good.alert[0], /los repositorios titulo y zz-otro/); assert.match(other.alert[0], /los repositorios cobros y titulo/);
  // Titles that nobody can tell apart on the screen: two spaces, a hard space, an invisible sign and letters of another alphabet.
  const looks = { "caja-a": "Caja del día", "caja-b": "Caja  del día", "caja-c": "Caja\u00a0del día", "caja-d": "Ca\u200bja del día", "caja-e": "Cаjа del día", "caja-z": "Caja del mes" };
  for (const [name, title] of Object.entries(looks)) await hand(name, "0.1.0", files(name, "0.1.0", "x", { titulo: title }));
  const same = await olga.look(), five = Object.keys(looks).slice(0, 5);
  for (const name of five) assert.deepEqual([by(same, name).state, by(same, name).twins], ["new", five.filter((one) => one !== name)], name);
  assert.deepEqual([by(same, "caja-z").twins, by(same, "cobros").twins], [[], ["titulo", "zz-otro"]]);
  // The same tool by its name, with a title that is not alike.
  await hand("aparte", "0.1.0", files("cobros", "0.1.0", "x", { titulo: "Nada que ver" }));
  assert.deepEqual(by(await olga.look(), "aparte").twins, ["cobros", "zz-otro"]);

  const repos = { vale: { id: 50 }, rara: { id: 51, tags: ["v0.1", "v0", "nota"] }, siguiente: { id: 52, tags: ["v0.1.0", "v0.2"] }, vieja: { id: 53, tags: ["v0.1.0", "v0.1"] }, vacia: { id: 54, tags: [] }, codigo: { id: 55, tags: ["antes-de-verano"] },
    archivada: { id: 56, archived: true }, muchas: { id: 57, tags: [...Array(301)].map((_, i) => `v0.${i}.0`), on: (rest) => rest.startsWith("/git/trees/") && Response.json({ truncated: true, tree: [] }) } };
  use(invented(repos));
  let answer = await olga.look();
  const said = (name) => { const tool = by(answer, name); return tool && [tool.reason ?? tool.state, ...tool.notices.map((one) => one.tag ?? one.code)]; };
  assert.deepEqual(Object.keys(repos).map(said), [["new"], ["no_version", "v0.1"], ["new", "v0.2"], ["new"], undefined, undefined, ["archived", "archived"], ["too_big", "more_versions"]]);
  assert.match(rowOf(by(answer, "rara")).lines.join(" "), /«v0\.1», que no es un número de versión/); assert.equal(rowOf(by(answer, "archivada")).lines.filter((text) => /archivado/.test(text)).length, 1);
  // In use, and archived afterwards: its row stays, says it, and nothing new is published from there.
  const vale = by(answer, "vale"); assert.equal((await olga.publish(vale)).status, 200);
  repos.vale.archived = true; repos.vale.tags = ["v0.1.0", "v0.2.0"]; answer = await olga.look();
  assert.deepEqual([said("vale"), by(answer, "vale").published], [["archived", "archived"], { version: "0.1.0" }]);
  assert.equal((await olga.get(vale.open)).status, 404); assert.deepEqual(await olga.publish(vale), { status: 409, body: { error: "archived" } });
  assert.match(await (await env.request("/m/vale/assets/app-AbCd1234.js")).text(), /x/, "the one in use goes on");
  repos.vale.archived = false;
  // More repositories than fit: it is said, and what was known does not disappear.
  use(invented({ ...Object.fromEntries([...Array(1000)].map((_, i) => ["r" + i, { id: 1000 + i, tags: [] }])), vale: repos.vale }));
  answer = await olga.look();
  assert.deepEqual([answer.state, answer.more, said("vale")?.length > 0], ["ok", true, true]);
});

test("the key of the collector goes only to its address, and a silence does not empty the page", { timeout: 120_000 }, async (t) => {
  const { host, hand, as, kept, use } = await start(t), olga = await as(OWNER);
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "x"));
  const seen = [];
  use(repositories({ address: host.address, key: KEY, fetchImpl: (url, options) => { seen.push([new URL(url).origin, options.redirect, options.method ?? "GET"]); return fetch(url, options); } }));
  const answer = await olga.look(), [tool] = answer.tools;
  assert.ok(seen.length > 5); assert.deepEqual([...new Set(seen.map(String))], [`${new URL(host.address).origin},error,GET`]);
  const said = [JSON.stringify(answer), await (await olga.get(tool.open)).text(), (await olga.document(tool.open)).text, await readFile(join(kept(), "index.json"), "utf8")];
  for (const text of said) assert.ok(!text.includes(KEY));
  // One that has ended, and a host that does not answer.
  use(repositories({ address: host.address, key: "ended" }));
  let silent = await olga.look();
  assert.equal(silent.state, "key_refused"); assert.deepEqual(silent.tools, answer.tools); assert.equal(silent.looked, answer.looked);
  use(repositories({ address: "http://localhost:9/empresa-ejemplo", key: KEY }));
  silent = await olga.look();
  assert.equal(silent.state, "unreachable"); assert.deepEqual(silent.tools, answer.tools);
  assert.equal((await olga.publish(tool)).status, 200, "what is here can still be published");
  for (const address of ["http://github.com/empresa", "ftp://localhost/empresa", "https://github.com/a/b"]) assert.throws(() => repositories({ address, key: KEY }), /invalid_address/);
});

test("an upgrade closes legacy trials until the pinned files have passed a rebuild, even if a tag moved", async t => {
  const { hand, as, upgrade } = await start(t), owner = await as(OWNER);
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "original"));
  const [original] = (await owner.look()).tools;
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "replacement"));
  let builds = 0;
  upgrade(async (work, tree) => {
    builds++;
    assert.match(tree.get("dist/assets/app-AbCd1234.js").toString(), /original/);
    if (builds === 1) throw new Error("temporarily_unavailable");
  });
  const [pending] = (await (await owner.get(API)).json()).tools;
  assert.equal(pending.reason, "build_pending");
  assert.equal((await owner.get(original.open)).status, 404);
  assert.equal((await owner.get(API + "/" + original.digest)).status, 404);
  assert.equal((await owner.publish(original)).status, 404);
  assert.equal((await owner.look()).tools[0].reason, "build_pending");
  const [checked] = (await owner.look()).tools;
  assert.equal(checked.digest, original.digest);
  assert.ok(checked.moved);
  assert.equal((await owner.publish(checked)).status, 200);
  assert.equal((await owner.look()).tools[0].state, "published");
  assert.equal(builds, 2);
});

// A first publication that was cut has its permission and no page. A press is what puts it in use, and only one that is accepted.
async function cut(t, more = to("paid"), by = OWNER, options) {
  const all = await start(t, options), { hand, env, as, interrupt, activated } = all, owner = await as(OWNER), db = env.server.db;
  const people = Object.fromEntries(await Promise.all(Object.entries({ ana: ANA, bea: BEA, studio: STUDIO, admin: ADMIN }).map(async ([name, id]) => [name, await as(id)])));
  const only = async () => (await (await owner.get(API)).json()).tools.find((one) => one.name === "gasto");
  const next = async (version, content, delivery) => { const commit = await hand("gasto", version, files("gasto", version, version, content), delivery); await owner.look(); return { ...await only(), commit }; };
  const first = await next("0.1.0", more);
  interrupt();
  assert.equal((await (await as(by)).publish(first)).status, 503);
  // Everything that a press could change: what is in use, who may, what is registered, and what each person meets.
  const state = async () => ({ activated: [...activated], folders: (await readdir(env.toolsRoot)).filter((name) => name !== ".handed-in").map((name) => name.replace(/-.*/, "")),
    grants: await db.query("SELECT role, permitido FROM permisos_herramientas_rol ORDER BY role"), versions: await db.query("SELECT version, published_by FROM tool_bundles ORDER BY version"),
    menus: await Promise.all([owner, ...Object.values(people)].map((one) => one.menu())), opens: [(await people.ana.document("/m/gasto/")).status, (await people.studio.document("/m/gasto/")).status], published: (await only()).published });
  return { ...all, ...people, owner, db, only, next, first, state };
}

const refuses = (state, before) => async (who, tool, more, error, status = 409) => {
  assert.deepEqual(await who.publish(tool, more), { status, body: { error } });
  assert.deepEqual(await state(), before, error);
};
test("a press with a page of before leaves a publication that was cut half way as it was, and an accepted one never puts it in use", { timeout: 120_000 }, async t => {
  const { owner, ana, studio, next, first, state, activated } = await cut(t), before = await state(), refused = refuses(state, before);
  assert.deepEqual([before.activated, before.folders, before.published, before.opens, before.menus.flat()], [[], [".pending"], null, [404, 404], []]);
  // Its next version is for others: a page that does not say so, or that says another thing.
  const second = await next("0.2.0", to("studio"));
  assert.ok(second.who);
  for (const who of [undefined, null, "0".repeat(64)]) await refused(owner, second, { who }, "who_changed");
  assert.equal((await owner.publish(second)).status, 200);
  assert.deepEqual([activated, await ana.menu(), await studio.menu()], [["0.2.0"], [], ["gasto"]]);
  assert.deepEqual(await owner.publish(first), { status: 409, body: { error: "older_version" } });
});

test("a press of somebody who may not decide it, or of one made from another version, leaves the cut one as it was", { timeout: 120_000 }, async t => {
  const { owner, ana, admin, next, first, state } = await cut(t), refused = refuses(state, await state());
  await refused(ana, first, {}, "forbidden", 403);
  await refused(admin, await next("0.2.0", to("paid", "admin")), {}, "own_permissions", 403);
  await refused(owner, await next("0.3.0", to("paid"), { base: "a".repeat(40), requested: "Ana", by: "Bea" }), {}, "base_changed");
});

test("the page says that a publication was cut, who will have it, and never that somebody has it or published it", { timeout: 120_000 }, async t => {
  const { owner, only, next } = await cut(t), CUT = "La publicación de la 0.1.0 se cortó antes de terminar. Ahora no la tiene nadie.";
  const first = await only();
  assert.ok(rowOf(first).lines.includes(CUT)); assert.deepEqual([rowOf(first).alert, alerts(first), first.history[0].published], [[], [CUT], null]);
  // The same people, and another maker. Nobody is using it, so nobody «goes on» using it.
  const second = await next("0.2.0", { dueno: { nombre: "Otra Persona", correo: "otra@oiksys.example" } });
  assert.deepEqual([second.state, second.unfinished, second.published, second.stops.roles, second.begins.roles.map((one) => one.id)], ["update", "0.1.0", null, [], ["paid"]]);
  const said = [...rowOf(second).lines, ...rowOf(second).alert].join(" ");
  for (const text of [said, alerts(second).join(" ")]) { assert.match(text, /se cortó antes de terminar.*Al publicarla la tendrá Paid Media\.|Al publicarla la tendrá Paid Media\..*se cortó/); assert.match(text, /De la 0\.1\.0, que no llegó a usarse, responde «Nora Ejemplo»/); assert.doesNotMatch(text, /se usa ahora|los mismos que ahora/); }
  assert.equal(rowOf(second).publish, "Publicar la 0.2.0");
  assert.equal((await owner.publish(second)).status, 200);
  const done = await only();
  assert.deepEqual([done.state, done.unfinished, done.history.map((one) => [one.version, Boolean(one.published), one.recoverable])], ["published", undefined, [["0.2.0", true, true], ["0.1.0", false, false]]]);
});

test("an earlier version is not put in use because the publication of a later one was cut", { timeout: 120_000 }, async t => {
  const { owner, interrupt, only, next, first, state, activated } = await cut(t), second = await next("0.2.0", to("studio"));
  interrupt();
  assert.equal((await owner.publish(second)).status, 503);
  const before = await state();
  assert.deepEqual([before.activated, before.published, before.menus.flat()], [[], null, []]);
  assert.deepEqual(await owner.publish(first), { status: 409, body: { error: "older_version" } });
  assert.deepEqual(await state(), before);
  assert.equal((await owner.publish(second, { who: undefined })).status, 200, "for whoever its file says, as its page said");
  assert.deepEqual([activated, (await only()).history.map((one) => [one.version, Boolean(one.published)])], [["0.2.0"], [["0.2.0", true], ["0.1.0", false]]]);
});

test("the version whose publication was cut is put in use by whoever approves it again, for the people that they read", { timeout: 120_000 }, async t => {
  const { owner, ana, bea, admin, db, only, state, activated } = await cut(t), [{ id }] = await db.query("SELECT id FROM tool_registry");
  // Nothing has moved: its page says for whom it is, and it is true.
  const same = await only();
  assert.deepEqual([same.state, same.unfinished, same.who, rowOf(same).publish], ["new", "0.1.0", null, "Publicar para Paid Media"]);
  // Between the cut and the press, somebody else is given it. Whoever read the page of before has not read that.
  await db.run("INSERT INTO permisos_herramientas_persona VALUES ($1,$2,true,$3,0)", [BEA, id, OWNER]);
  await db.run("UPDATE permisos_herramientas_rol SET permitido=false WHERE role='paid'");
  const before = await state();
  assert.deepEqual(await owner.publish(same), { status: 409, body: { error: "who_changed" } });
  assert.deepEqual(await state(), before);
  const moved = await only();
  assert.deepEqual([moved.begins.roles, moved.begins.people.map((one) => one.id), moved.stops], [[], [BEA], { roles: [], people: [] }]);
  assert.equal((await admin.publish(moved)).status, 200);
  assert.deepEqual([activated, await ana.menu(), await bea.menu(), (await only()).unfinished], [["0.1.0"], [], ["gasto"], undefined]);
  assert.deepEqual(await db.query("SELECT published_by FROM tool_bundles"), [{ published_by: ADMIN }], "it was published by whoever put it in use");
});

test("what an owner was giving to those who administer is not finished by one of them", { timeout: 120_000 }, async t => {
  const { owner, admin, only, state } = await cut(t, { publicacion: { nivel: "general" } }), before = await state();
  assert.deepEqual(await admin.publish(await only()), { status: 403, body: { error: "own_permissions" } });
  assert.deepEqual(await state(), before);
  assert.equal((await owner.publish(await only())).status, 200); assert.deepEqual(await admin.menu(), ["gasto"]);
});

// What is written of each version, newest first: who published it, or null. And whether an agent gets the file of the one in use, and the one to bring back each.
const record = async ({ owner, only }) => { const { history } = await only(), file = async (query = "") => (await owner.get("/api/herramientas/v1/gasto/edicion" + query)).status;
  return { by: history.map((one) => [one.version, one.published?.by ?? null]), file: await file(), back: await Promise.all(history.map(async (one) => [one.version, one.recoverable, await file("?version=" + one.version)])) }; };
const NAMES = { [OWNER]: "Olga Ejemplo", [ADMIN]: "Ada Ejemplo" };

test("a later version that was approved goes on if the one that was cut is finished in the same moment", { timeout: 120_000 }, async t => {
  for (const [first, second] of [["0.1.0", "0.2.0"], ["0.2.0", "0.3.0"]]) await t.test(`${first} and ${second}, the first one ends before`, async t => {
    const all = await cut(t, to("paid"), OWNER, { names: NAMES }), { owner, admin, ana, studio, next, activated, half, env } = all;
    const one = first === "0.1.0" ? all.first : await next(first, to("paid")), other = await next(second, to("studio"));
    const [go, goOn] = [await half(() => owner.publish(one)), await half(() => admin.publish(other))];
    assert.deepEqual([(await go()).status, (await goOn()).status], [200, 200]);
    assert.deepEqual([activated, await readlink(join(env.toolsRoot, "gasto/actual")), await ana.menu(), await studio.menu()], [[first, second], second, [], ["gasto"]]);
    const never = first === "0.1.0" ? [] : ["0.1.0"], { by, file, back } = await record(all);
    assert.deepEqual([by, file], [[[second, "Ada Ejemplo"], [first, "Olga Ejemplo"], ...never.map((version) => [version, null])], 200], "each one says who put it in use");
    assert.deepEqual(back, [[second, true, 200], [first, true, 200], ...never.map((version) => [version, false, 404])]);
  });
});

test("a version that another one overtook between its two steps was never published, and the one in use keeps its record", { timeout: 120_000 }, async t => {
  const all = await cut(t, to("paid"), OWNER, { names: NAMES }), { owner, admin, next, first, activated, half } = all, OVERTAKEN = { status: 409, body: { error: "older_version" } };
  // Over one that was cut: the later one ends first.
  const second = await next("0.2.0", to("paid"));
  let presses = [await half(() => owner.publish(first)), await half(() => admin.publish(second))];
  assert.equal((await presses[1]()).status, 200); assert.deepEqual(await presses[0](), OVERTAKEN);
  assert.deepEqual([activated, await record(all)], [["0.2.0"], { by: [["0.2.0", "Ada Ejemplo"], ["0.1.0", null]], file: 200, back: [["0.2.0", true, 200], ["0.1.0", false, 404]] }]);
  // Over one in use, in both orders.
  const third = await next("0.3.0", to("paid")), fourth = await next("0.4.0", to("paid"));
  presses = [await half(() => owner.publish(third)), await half(() => admin.publish(fourth))];
  assert.equal((await presses[0]()).status, 200); assert.deepEqual(await presses[1](), OVERTAKEN);
  const fifth = await next("0.5.0", to("paid")), sixth = await next("0.6.0", to("paid"));
  presses = [await half(() => admin.publish(fifth)), await half(() => owner.publish(sixth))];
  assert.equal((await presses[1]()).status, 200); assert.deepEqual(await presses[0](), OVERTAKEN);
  assert.deepEqual(activated, ["0.2.0", "0.3.0", "0.6.0"]);
  assert.deepEqual((await record(all)).by, [["0.6.0", "Olga Ejemplo"], ["0.5.0", null], ["0.4.0", null], ["0.3.0", "Olga Ejemplo"], ["0.2.0", "Ada Ejemplo"], ["0.1.0", null]]);
});

test("a version whose publication was cut with another one in use is never said to be published, and what was in use always is", { timeout: 120_000 }, async t => {
  const all = await cut(t, to("paid"), OWNER, { names: NAMES }), { owner, admin, next, only, env, interrupt, loseAnswer } = all;
  // The answer of the publisher is lost: it is in use, and it says who approved it. The one that was cut before says nothing. The same press again changes nothing.
  const second = await next("0.2.0", to("paid"));
  loseAnswer(); assert.equal((await admin.publish(second)).status, 503);
  const before = await only(), [{ published }] = before.history;
  assert.deepEqual([before.state, published.by, before.history[1].published], ["published", "Ada Ejemplo", null]); assert.ok(Math.abs(Date.now() - published.at) < 60_000);
  assert.equal((await owner.publish(second)).body.again, true); assert.deepEqual((await only()).history[0].published, published);
  const third = await next("0.3.0", to("paid"));
  interrupt(); assert.equal((await owner.publish(third)).status, 503);
  assert.equal((await owner.publish(await next("0.4.0", to("paid")))).status, 200);
  assert.deepEqual(await record(all), { by: [["0.4.0", "Olga Ejemplo"], ["0.3.0", null], ["0.2.0", "Ada Ejemplo"], ["0.1.0", null]], file: 200, back: [["0.4.0", true, 200], ["0.3.0", false, 404], ["0.2.0", true, 200], ["0.1.0", false, 404]] });
  const fifth = await next("0.5.0", to("paid"), { requested: "Ana", by: "Bea", restore: "0.3.0" });
  assert.equal(fifth.history[0].restore, null, "nobody has used what it says that it brings back");
  // Whoever maintains the server goes back by hand (deploy/herramientas/README.md). What was in use before that goes on saying who published it.
  await activateVersion(env.toolsRoot, "gasto", "0.2.0");
  assert.equal((await owner.publish(await next("0.6.0", to("paid")))).status, 200);
  assert.deepEqual((await record(all)).by, [["0.6.0", "Olga Ejemplo"], ["0.5.0", null], ["0.4.0", "Olga Ejemplo"], ["0.3.0", null], ["0.2.0", "Ada Ejemplo"], ["0.1.0", null]]);
});

test("a first publication that the earlier program noted and never finished is not said to be published either", { timeout: 120_000 }, async t => {
  const all = await cut(t, to("paid"), OWNER, { names: NAMES }), { owner, db, next } = all;
  await db.run("UPDATE tool_bundles SET published_at=abs(published_at)");
  assert.equal((await owner.publish(await next("0.2.0", to("paid")))).status, 200);
  assert.deepEqual((await record(all)).by, [["0.2.0", "Olga Ejemplo"], ["0.1.0", null]]);
});

test("a later delivery can finish an interrupted first publication and concurrent publications grant once", async t => {
  const { hand, env, as, interrupt, upgrade, activated } = await start(t), olga = await as(OWNER);
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "one"));
  const [one] = (await olga.look()).tools;
  interrupt();
  assert.equal((await olga.publish(one)).status, 503);
  assert.deepEqual(await (await as(ANA)).menu(), []);
  upgrade(async (work, tree) => {
    const { nombre, version } = JSON.parse(tree.get("oiksys-modulo.json"));
    if (nombre === "gasto" && version === "0.1.0") throw refuse("build_failed");
  });
  const [failed] = (await olga.look()).tools;
  assert.equal(failed.reason, "build_failed");
  assert.ok(rowOf(failed).lines.some(line => line.includes("kit actual")));
  assert.equal((await olga.publish(one)).status, 404);
  await hand("gasto", "0.2.0", files("gasto", "0.2.0", "two", to("studio")));
  const [two] = (await olga.look()).tools;
  assert.equal(two.state, "update");
  assert.ok(two.who);
  assert.equal((await olga.publish(two)).status, 200);
  assert.deepEqual(activated, ["0.2.0"], "a refused pending page must never become active");
  assert.equal(await readlink(join(env.toolsRoot, "gasto/actual")), "0.2.0");
  assert.deepEqual(await (await as(STUDIO)).menu(), ["gasto"]);
  assert.deepEqual(await (await as(ANA)).menu(), []);
  await hand("coste", "0.1.0", files("coste", "0.1.0", "one"));
  const tool = (await olga.look()).tools.find(one => one.name === "coste");
  const results = await Promise.all([olga.publish(tool), olga.publish(tool)]);
  assert.deepEqual(results.map(r => r.status), [200, 200]);
  assert.equal(results[0].body.id, results[1].body.id);
  assert.deepEqual(results.map(r => r.body.again).sort(), [false, true]);
  assert.equal((await env.server.db.query("SELECT role FROM permisos_audit WHERE app=$1", ["herramientas:" + results[0].body.id])).length, 1);
});

test("handed-in numbers cannot take credit for different files installed by hand", async t => {
  const { hand, env, as } = await start(t), olga = await as(OWNER);
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "one"));
  const [one] = (await olga.look()).tools;
  assert.equal((await olga.publish(one)).status, 200);
  await hand("gasto", "0.2.0", files("gasto", "0.2.0", "two"));
  const [two] = (await olga.look()).tools;
  const { publish } = await import("../deploy/herramientas/publish.mjs");
  const folder = await tempDir(t, "handmade-");
  for (const [file, text] of Object.entries(files("gasto", "0.2.0", "different"))) {
    await mkdir(dirname(join(folder, file)), { recursive: true });
    await writeFile(join(folder, file), text);
  }
  const { stageBundle } = await import("../deploy/herramientas/bundle.mjs");
  const staged = await stageBundle(env.toolsRoot, folder, false);
  await staged.cleanup();
  const [{ id }] = await env.server.db.query("SELECT id FROM tool_registry WHERE name='gasto'");
  await publish({ db: env.server.db, root: env.toolsRoot }, { command: "update", id, source: folder, digest: staged.digest });
  assert.equal((await olga.look()).tools[0].reason, "other_version");
  assert.equal((await olga.publish(two)).body.error, "other_version");
});

test("old trials are reclaimed without deleting a published version or forgetting its tag", async t => {
  const { hand, as, kept, host } = await start(t), olga = await as(OWNER);
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "one"));
  const [first] = (await olga.look()).tools;
  assert.equal((await olga.publish(first)).status, 200);
  for (const version of ["0.2.0", "0.3.0", "0.10.0"]) await hand("gasto", version, files("gasto", version, version));
  await olga.look();
  assert.equal((await readdir(kept())).filter(name => /^[a-f0-9]{64}$/.test(name)).length, 3);
  assert.equal((await olga.get(first.open)).status, 404);
  assert.deepEqual(await (await as(ANA)).menu(), ["gasto"]);
  const index = JSON.parse(await readFile(join(kept(), "index.json")));
  assert.ok(index.repositories[0].versions["0.1.0"].commit);
  host.repositories.delete("gasto");
  assert.deepEqual((await olga.look()).tools.map((one) => [one.reason, one.published.version, one.digest]), [["gone", "0.1.0", undefined]], "what is in use is still there, to be withdrawn");
  assert.deepEqual(await readdir(kept()), ["index.json"], "a deleted repository leaves no trials");
  assert.deepEqual(await (await as(ANA)).menu(), ["gasto"], "published separately");
  assert.ok(JSON.parse(await readFile(join(kept(), "index.json"))).repositories[0].versions["0.1.0"].commit);
});

test("an earlier commit, a large binary build or a mixed-case private filename stops a delivery", async t => {
  const { hand, host, as } = await start(t), olga = await as(OWNER);
  const bytes = Buffer.concat([Buffer.alloc(2_000_001), Buffer.from("ghp_" + "abcd".repeat(10))]);
  const earlier = await hand("past", "0.1.0", { "dist/picture.png": bytes });
  const clean = await hand("past", "0.2.0", files("past", "0.2.0", "ok"));
  const git = (...args) => {
    const r = spawnSync("git", ["--git-dir", host.folder("past"), ...args], { encoding: "utf8",
      env: { ...process.env, GIT_AUTHOR_NAME: "x", GIT_AUTHOR_EMAIL: "x@x.example", GIT_COMMITTER_NAME: "x", GIT_COMMITTER_EMAIL: "x@x.example" } });
    assert.equal(r.status, 0);
    return r.stdout.trim();
  };
  git("update-ref", "-d", "refs/tags/v0.1.0");
  git("update-ref", "refs/tags/v0.2.0", git("commit-tree", clean + "^{tree}", "-p", earlier, "-m", "clean"));
  await hand("large", "0.1.0", { ...files("large", "0.1.0", "x"), "dist/a.png": bytes });
  await hand("hidden", "0.1.0", { ...files("hidden", "0.1.0", "x"), ".ENV": "x" });
  assert.deepEqual((await olga.look()).tools.map(t => [t.name, t.reason]), [["hidden", "secret"], ["large", "secret"], ["past", "secret"]]);
});

test("a full cache gives each repository a turn, reuses only the pinned commit and recovers after a cut", async t => {
  const dir = await tempDir(t, "copy-space-"), unit = 1024;
  // Room for one padded trial per look and one in the cache. The first repository is always busy.
  const storage = { stage: 128 * unit, arrivals: 128 * unit, kept: 128 * unit };
  const names = ["gasto", "coste", "taller"], brought = [];
  let tick = 0, moved = false;
  const source = {
    list: async () => ({ repositories: names.map((name, i) => ({ id: i + 1, name, private: true })) }),
    versions: async name => ({ versions: [{ version: "0.1.0", commit: moved && name === "gasto" ? "replacement" : "original" }] }),
    files: async ({ name }, commit) => {
      brought.push([name, commit]);
      const tree = files(name, "0.1.0", name);
      tree["dist/assets/foto-AbCd1234.png"] = Buffer.alloc(60 * unit);
      return new Map(Object.entries(tree).map(([path, text]) => [path, Buffer.from(text)]));
    },
  };
  const run = () => look({ dir, source, storage, now: () => ++tick });
  const first = await run(), old = first.repositories[0].versions["0.1.0"].digest;
  assert.ok(old);
  assert.equal(first.repositories[1].notices[0].code, "copy_turn");
  assert.ok(rowOf({ state: "refused", notices: first.repositories[1].notices }).lines.some(line => line.includes("turno")));
  await mkdir(join(dir, ".incoming-abcdef"));
  await mkdir(join(dir, "a".repeat(64)));
  moved = true;
  for (const name of ["coste", "taller", "gasto"]) {
    const index = await run(), rows = index.repositories.flatMap(repo => Object.values(repo.versions));
    assert.deepEqual(brought.at(-1), [name, "original"]);
    assert.equal(rows.filter(row => row.digest).length, 1);
    assert.ok(rows.some(row => row.refused === "copy_evicted"));
    assert.equal((await readdir(dir)).length, 2, "one trial and the committed index");
  }
  const last = JSON.parse(await readFile(join(dir, "index.json")));
  const restored = last.repositories.find(repo => repo.name === "gasto").versions["0.1.0"];
  assert.equal(restored.digest, old);
  assert.equal(restored.moved, true);
});

test("low disk space stops before any download, explains the delay and retries once space returns", async t => {
  const dir = await tempDir(t, "disk-low-"), source = invented({ gasto: { id: 1 } });
  let calls = 0;
  const download = source.files;
  source.files = (...args) => { calls++; return download(...args); };
  const blocked = await look({ dir, source, storage: { reserve: Number.MAX_SAFE_INTEGER } });
  assert.equal(calls, 0);
  assert.deepEqual(await readdir(dir), ["index.json"]);
  const { notices } = blocked.repositories[0];
  assert.deepEqual(notices, [{ code: "disk_low", version: "0.1.0" }]);
  assert.ok(rowOf({ state: "refused", notices }).lines.some(line => line.includes("poco espacio")));
  const retried = await look({ dir, source });
  assert.ok(retried.repositories[0].versions["0.1.0"].digest);
  assert.equal(calls, 1);
});

test("a previous release can leave a cache larger than the disk reserve", async t => {
  const dir = await tempDir(t, "old-cache-"), source = invented({ gasto: { id: 1 } });
  const first = await look({ dir, source }), prior = first.repositories[0].versions["0.1.0"];
  delete prior.bytes;
  await writeFile(join(dir, "index.json"), JSON.stringify(first));
  await writeFile(join(dir, ".index-next"), "interrupted");
  const limited = await look({ dir, source, storage: { reserve: Number.MAX_SAFE_INTEGER } });
  assert.deepEqual(await readdir(dir), ["index.json"]);
  assert.equal(limited.repositories[0].versions["0.1.0"].refused, "copy_evicted");
  assert.equal(limited.repositories[0].notices[0].code, "disk_low");
  assert.equal((await look({ dir, source })).repositories[0].versions["0.1.0"].digest, prior.digest);
});

test("the next look starts after the repository that spent the whole request budget", async t => {
  const dir = await tempDir(t, "out-of-turn-");
  const source = invented({
    antes: { id: 1 },
    grande: { id: 2, on: path => path.startsWith("/git/trees/") && new Response("x".repeat(32_000)) },
    despues: { id: 3 },
  }, { limits: { bytes: 24_000 } });
  const first = await look({ dir, source });
  assert.equal(first.state, "failed");
  assert.deepEqual(first.repositories.map(r => r.id), [1, 2]);
  assert.equal(first.repositories[1].notices[0].code, "look_limit");
  const second = await look({ dir, source });
  assert.ok(second.repositories.find(repo => repo.id === 3)?.versions["0.1.0"].digest);
});

test("a refused build counts against the pass before any other build can start", async t => {
  const dir = await tempDir(t, "build-space-");
  const source = invented({ gasto: { id: 1 }, coste: { id: 2 } });
  let calls = 0;
  const verify = async () => { calls++; throw refuse("build_mismatch"); };
  const result = await look({ dir, source, verify, storage: { arrivals: 64 * 1024, stage: 64 * 1024 } });
  assert.equal(calls, 1);
  assert.equal(result.repositories[0].versions["0.1.0"].refused, "build_mismatch");
  assert.equal(result.repositories[1].notices[0].code, "copy_turn");
  assert.deepEqual(await readdir(dir), ["index.json"]);
});
