import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { bff, publicar, manifiesto, ANA, BEA, OWNER, GUEST } from "../test-support/herramientas.mjs";
import { MATRIX, validateMatrix } from "../src/installation-roles.mjs";
import { personMenu, preferences } from "../src/person-menu.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";

const template = '<nav><!--ok:menu--></nav><footer><!--ok:foot--></footer><!--ok:name--><!--ok:role--><!--ok:data-->';
const data = html => JSON.parse(/<script type="application\/json" id="ok-data">([^<]+)<\/script>/.exec(html)[1]);
const ids = html => data(html).catalogue.flatMap(group => group.items.map(item => item.id));
const links = html => Array.from(html.split("</nav>")[0].matchAll(/href="([^"]+)"/g), m => m[1]);

test("an order may name only installed destinations, clients and published tool names", () => {
  for (const menu of [["home", "home"], ["home", "team"], ["clients"], ["home", "absent"], ["home", "tool:api"], ["home", "tool:../a"], ["home", "administration"]]) {
    const matrix = structuredClone(MATRIX);
    matrix.roles[0].menu = menu;
    assert.throws(() => validateMatrix(matrix), /menu for/);
  }
  for (const is_guest of [true, null, undefined]) assert.equal(personMenu({ user: { is_guest } }), null);
});

test("views and tools share one deadline and can fail independently", async () => {
  const never = () => new Promise(() => {}), fails = () => { throw new Error("unavailable"); };
  assert.deepEqual(await preferences(never, () => ["home"], 10), { order: ["home"], tools: [] });
  assert.deepEqual(await preferences(() => [1], fails, 10), { order: undefined, tools: [1] });
  assert.deepEqual(await preferences(fails, never, 10), { order: undefined, tools: [] });
});

test("the first document uses this session and the current panel, even with a chosen view", async t => {
  const name = 'Ana </script><img src=x> & "';
  const f = await bff(t, { newFrame: true, views: true, buscador: true, names: { [ANA]: name, [OWNER]: "Olga", [BEA]: "Bea" } });
  const { db } = f.server;
  for (const dir of ["next", "next/clientes", "tu-proyecto", "next/entrada"]) {
    await mkdir(join(f.dist, dir), { recursive: true });
    await writeFile(join(f.dist, dir, "index.html"), dir.includes("entrada") || dir === "tu-proyecto" ? "public" : template);
  }
  await publicar(f.raiz, manifiesto("propia"));
  const [{ id: tool }] = await db.query("SELECT id FROM tool_registry WHERE name='propia'");
  await db.run("INSERT INTO permisos_herramientas_persona VALUES ($1,$2,true,$3,0)", [ANA, tool, OWNER]);
  await db.run("INSERT INTO permisos_rol VALUES ('paid','anuncios','leer',$1,$2,0)", [JSON.stringify("*"), OWNER]);
  await db.run("DELETE FROM role_assignments WHERE user_id=$1", [BEA]);
  await db.run("INSERT INTO permisos_persona VALUES ($1,'crm','leer',$2,$3,0)", [BEA, JSON.stringify("*"), OWNER]);
  const [ana, bea, admin, guest] = await Promise.all([ANA, BEA, OWNER, GUEST].map(f.sesion));
  async function write(cookie, path, method, body) {
    const session = await (await f.pedir("/auth/session", cookie)).json();
    const res = await f.pedir(path, cookie, { method, headers: { origin: PUBLIC_ORIGIN, "x-csrf-token": session.csrf_token, "content-type": "application/json" }, body: JSON.stringify(body) });
    assert.ok(res.ok, path + " " + res.status);
    return res.json();
  }
  async function open(cookie, path = "/next/", options) {
    const res = await f.pedir(path, cookie, options);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("etag"), null);
    return res.text();
  }
  const first = await open(ana);
  assert.deepEqual(links(first), ["/next/", "/next/resultados/", "/anuncios/", "/next/estudio/", "/next/clientes/", "/next/planificador/"]);
  assert.equal(data(first).person.name, name);
  assert.equal(data(first).search, true);
  assert.ok(ids(first).includes("tool:propia"));
  assert.doesNotMatch(first, /<img src=x>|<!--ok:|administration/);
  assert.match(first, /Ana &lt;\/script&gt;/);
  assert.ok(!first.includes(tool));
  const { view } = await write(ana, "/api/views/v1", "POST", { name: "Mine", menu: ["home", "clients", "studio", "tool:" + tool, "ads"] });
  await write(ana, "/api/views/v1/active", "PUT", { view_id: view.id });
  assert.deepEqual(links(await open(ana)), ["/next/", "/next/clientes/", "/next/estudio/", "/m/propia/", "/anuncios/"]);
  await write(admin, "/api/admin/access", "PUT", { version: 0, changes: [{ role: "paid", section: "studio", level: "none" }] });
  await db.run("UPDATE permisos_herramientas_persona SET permitido=false WHERE user_id=$1", [ANA]);
  await db.run("INSERT INTO permisos_persona VALUES ($1,'anuncios','leer','[]',$2,0)", [ANA, OWNER]);
  const closed = await open(ana, "/next/clientes/", { headers: { range: "bytes=0-9", "if-none-match": "*" } });
  assert.deepEqual(links(closed), ["/next/", "/next/clientes/"]);
  assert.doesNotMatch(closed, /"studio"|"ads"|tool:propia/);
  assert.equal((await f.pedir("/api/sections/studio", ana)).status, 403);
  const query = db.query.bind(db);
  const failLevels = t.mock.method(db, "query", (sql, ...args) => {
    if (sql.includes("FROM role_access")) throw new Error("Cannot read the current levels");
    return query(sql, ...args);
  });
  const unavailable = await f.pedir("/next/clientes/", ana);
  assert.equal(unavailable.status, 503);
  assert.doesNotMatch(await unavailable.text(), /id="ok-data"|Ana|"studio"/);
  failLevels.mock.restore();
  const own = await open(bea);
  assert.equal(data(own).person.id, BEA);
  assert.deepEqual(links(own), ["/next/", "/next/resultados/", "/crm/", "/next/estudio/", "/next/paid-media/", "/next/webs/"]);
  assert.doesNotMatch(own, /Ana|propia|administration|"ads"|"boards"/);
  const { permissions } = await f.server.websStore.settings();
  permissions.read = { all_internal: false, roles: [], user_ids: [] };
  await db.run("UPDATE webs_settings SET permissions=$1 WHERE id=1", [JSON.stringify(permissions)]);
  assert.ok(!ids(await open(bea)).includes("webs"));
  assert.ok(ids(await open(admin)).includes("webs"));
  assert.match(await open(admin), /Olga/);
  assert.ok(ids(await open(admin)).includes("administration"));
  assert.equal(await open(guest), "public");
  await write(ana, "/auth/logout", "POST", {});
  assert.equal(await open(ana), "public");
  assert.equal(await open(bea, "/next/clientes/", { method: "HEAD" }), "");
});
