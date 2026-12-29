// What the team hands in, from its repository to the menu of whoever has the permission: the collector, the page of whoever
// administers and the publication, with a real portal and a stand-in for GitHub on this computer. What cannot happen: that
// somebody else publishes, that something is published which is not what was opened, that a repository takes the place of
// another tool, and that a key gets in or out.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after, before } from "node:test";
import { publishCopy } from "../deploy/example/repositories.mjs";
import { look } from "../deploy/herramientas/collector.mjs";
import { repositories } from "../deploy/herramientas/repositories.mjs";
import { rowOf } from "../public/_frame/v1/handed-in.js";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { build } from "../test-support/build.mjs";
import { gitHost } from "../test-support/git-host.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { ANA, BEA, OWNER, bff } from "../test-support/tools.mjs";

const KEY = "synthetic-key-of-the-collector", API = "/api/admin/handed-in", STUDIO = "00000000-0000-4000-8000-000000000009", ADMIN = "00000000-0000-4000-8000-000000000008";
const manifest = (name, version, more = {}) => JSON.stringify({ schema: "oiksys-modulo.v1", nombre: name, titulo: `Título de ${name}`, descripcion: "Lo que hace, inventado.", tipo: "herramienta-ligera", ruta: `/m/${name}/`, version,
  dueno: { nombre: "Nora Ejemplo", correo: "nora@oiksys.example" }, capacidades: [], permisos: [], datos_propios: null, publicacion: { nivel: "grupo", roles: ["paid"] }, ...more });
const files = (name, version, text, more) => ({ "oiksys-modulo.json": manifest(name, version, more), "src/App.tsx": "export {};",
  "dist/index.html": `<!doctype html><html lang="es"><title>x</title><script type="module" src="/m/${name}/assets/app-AbCd1234.js"></script>`, "dist/assets/app-AbCd1234.js": `document.body.append(${JSON.stringify(text)}, "/m/${name}/assets/x");` });

// The pages are built once for all: they are only read.
let built = null;
before(async () => { built = await mkdtemp(join(tmpdir(), "handed-in-dist-")); await build(join(built, "dist")); });
after(() => rm(built, { recursive: true, force: true }));

async function start(t) {
  const dir = await tempDir(t, "handed-in-"), host = await gitHost({ dir: join(dir, "host"), readers: [KEY] });
  t.after(() => host.close());
  // A version, as the kit leaves it: a commit with exactly those files, and its tag.
  let count = 0;
  async function hand(repository, version, content) {
    if (!host.repositories.has(repository)) host.create(repository);
    const work = join(dir, `work-${++count}`), env = { ...process.env, GIT_DIR: host.folder(repository), GIT_WORK_TREE: work, GIT_INDEX_FILE: join(dir, `index-${count}`), GIT_AUTHOR_NAME: "x", GIT_AUTHOR_EMAIL: "x@x.example", GIT_COMMITTER_NAME: "x", GIT_COMMITTER_EMAIL: "x@x.example" };
    for (const [path, text] of Object.entries(content)) { await mkdir(dirname(join(work, path)), { recursive: true }); await writeFile(join(work, path), text); }
    const git = (...args) => { const r = spawnSync("git", args, { env, cwd: work, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
    git("add", "--force", "--all");
    const commit = git("commit-tree", git("write-tree"), "-m", version);
    git("update-ref", `refs/tags/v${version}`, commit);
    return commit;
  }
  let env = null, source = repositories({ address: host.address, key: KEY });
  const kept = () => join(env.toolsRoot, ".handed-in");
  env = await bff(t, { dist: join(built, "dist"), members: { [STUDIO]: 15, [ADMIN]: 15 }, collector: { look: () => look({ dir: kept(), source }), publish: publishCopy(() => env) } });
  for (const id of [STUDIO, ADMIN]) await env.server.roleStore.seen({ id, display_name: "Persona", is_guest: false });
  await env.server.db.run("INSERT INTO role_assignments VALUES ($1,'studio',$3,0), ($2,'admin',$3,0)", [STUDIO, ADMIN, OWNER]);
  const as = async (id) => {
    const cookie = await env.signIn(id), { csrf_token: csrf } = await (await env.request("/auth/session", cookie)).json();
    const get = (path, headers = {}) => env.request(path, cookie, { headers });
    const post = async (path, body, headers = {}) => { const r = await env.request(path, cookie, { method: "POST", headers: { origin: PUBLIC_ORIGIN, "content-type": "application/json", "x-csrf-token": csrf, ...headers }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
    return { get, post, look: async () => (await post(API + "/look", {})).body, publish: (tool, more) => post(API + "/publish", { repository: tool.repository, digest: tool.digest, ...more }),
      document: async (base) => { const r = await get(`${base}index.html`, { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" }); return { status: r.status, text: await r.text(), csp: r.headers.get("content-security-policy") }; },
      menu: async () => (await (await get("/api/herramientas/v1")).json()).herramientas.map((one) => one.nombre) };
  };
  return { host, hand, env, as, kept, use: (next) => { source = next; } };
}

test("from the repository to Ana: opened, published with its permission, changed, and the permission stays", { timeout: 120_000 }, async (t) => {
  const { hand, env, as, kept } = await start(t), olga = await as(OWNER), ana = await as(ANA), studio = await as(STUDIO);
  assert.deepEqual(await (await olga.get(API)).json(), { schema_version: "oiksys-handed-in.v1", looked: null, state: "never", tools: [] });
  const commit = await hand("gasto", "0.1.0", files("gasto", "0.1.0", "Primera"));
  const [first] = (await olga.look()).tools;
  assert.equal(first.state, "new"); assert.equal(first.owner, "Nora Ejemplo"); assert.deepEqual(first.roles.map((role) => role.id), ["paid"]);
  assert.equal(rowOf(first).publish, "Publicar para Paid Media"); assert.equal(rowOf(first).open, first.open);

  // It opens in the same box, from an address of its own, and asks for its files there.
  const page = await olga.get(first.open), html = await page.text();
  assert.equal(page.status, 200); assert.match(html, /Estás probando la versión 0\.1\.0/); assert.match(html, /sandbox="allow-scripts"/); assert.ok(html.includes(`data-src="${first.open}index.html"`));
  const document = await olga.document(first.open);
  assert.ok(document.text.includes(`src="${first.open}assets/app-AbCd1234.js"`)); assert.match(document.csp, /connect-src 'none'/); assert.match(document.csp, /sandbox allow-scripts/);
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

test("only whoever administers sees, opens and publishes, and an administrator does not give a permission to those who administer", { timeout: 120_000 }, async (t) => {
  const { hand, env, as } = await start(t), olga = await as(OWNER), ana = await as(ANA), admin = await as(ADMIN);
  await hand("gasto", "0.1.0", files("gasto", "0.1.0", "x")); await hand("todos", "0.1.0", files("todos", "0.1.0", "x", { publicacion: { nivel: "general" } }));
  const tools = (await olga.look()).tools, [spending, everyone] = tools;
  assert.equal(tools.length, 2);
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
  for (const tool of answer.tools.filter((one) => one.state === "refused")) { const row = rowOf(tool); assert.deepEqual([row.open, row.publish], [null, null], tool.name); assert.ok(row.lines.at(-1).length > 20); }
  // Only the good one was kept: nothing of the others is on this computer.
  assert.equal((await readdir(kept())).filter((name) => /^[0-9a-f]{64}$/.test(name)).length, 1);
  assert.equal((await readdir(kept())).some((name) => name.startsWith(".incoming")), false);

  // The tag of a version that was already brought, moved to other files.
  const vale = answer.tools.find((tool) => tool.name === "vale");
  await hand("vale", "0.1.0", files("vale", "0.1.0", "Otra cosa"));
  const again = (await olga.look()).tools.find((tool) => tool.name === "vale");
  assert.equal(again.digest, vale.digest); assert.equal(again.moved, true); assert.match(rowOf(again).lines.at(-1), /Vale la primera/);
  // Published, and made public by somebody afterwards: it cannot be opened or published from there any more.
  host.repositories.get("vale").private = false;
  assert.equal((await olga.look()).tools.find((tool) => tool.name === "vale").reason, "public");
  assert.equal((await olga.get(vale.open)).status, 404); assert.deepEqual(await olga.publish(vale), { status: 409, body: { error: "public" } });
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
