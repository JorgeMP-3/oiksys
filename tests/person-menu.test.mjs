import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { createIdentitySigner } from "../src/identity/jwt.mjs";
import { ClientRegistry } from "../src/clients.mjs";
import { bff, publishTool, toolManifest, ANA, BEA, OWNER, GUEST } from "../test-support/tools.mjs";
import { MATRIX, validateMatrix } from "../src/installation-roles.mjs";
import { personMenu, preferences } from "../src/person-menu.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { writeFrame } from "../src/frame-person.mjs";
import ICONS from "../src/work-icons.mjs";
import { HELP } from "../public/_frame/v1/menu-model.js";
import { wholeList } from "../test-support/whole-list.mjs";

const template = '<nav><!--ok:tabs--></nav><footer><!--ok:foot--></footer><!--ok:name--><!--ok:role--><!--ok:data-->';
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

test("views, team links and tools share one deadline and can fail independently", async () => {
  const never = () => new Promise(() => {}), fails = () => { throw new Error("unavailable"); };
  assert.deepEqual(await preferences(never, () => ["home"], () => [2], 10), { links: [2], order: ["home"], tools: [], partial: ["tools"] });
  assert.deepEqual(await preferences(() => [1], fails, never, 10), { links: [], order: undefined, tools: [1], partial: ["order", "links"] });
  assert.deepEqual(await preferences(fails, never, fails, 10), { links: [], order: undefined, tools: [], partial: ["tools", "order", "links"] });
  assert.deepEqual(await preferences(() => [], () => undefined, () => [], 10), { links: [], order: undefined, tools: [], partial: [] }, "nothing of their own is not something missing");
});

test("every icon the frame asks for has its own drawing", async () => {
  const scripts = new URL("../public/_frame/v1/", import.meta.url), files = (await readdir(scripts)).filter(name => /^(work-|home|clients|all)[a-z-]*\.js$/.test(name)).map(name => new URL(name, scripts));
  const asked = new Set([...MATRIX.sections.map(section => section.icon ?? section.id), ...HELP.map(([, , icon]) => icon), "clients", "tools", "profile", "plane", "all", "help", "tool"]);
  for (const file of [...files, new URL("../src/frame-person.mjs", import.meta.url), new URL("../src/render-layout.mjs", import.meta.url)])
    for (const [, name] of (await readFile(file, "utf8")).matchAll(/(?:\b(?:icon|glyph)\(|icon: )"([a-z]+)"/g)) asked.add(name);
  assert.ok(asked.size > 25);
  assert.deepEqual([...asked].filter(name => !ICONS[name]), []);
  const pages = ["clients", "tools", "profile", "administration", "home", ...HELP.map(([, , icon]) => icon)].map(name => ICONS[name]);
  assert.equal(new Set(pages).size, pages.length);
});

test("on a phone applications light Aplicaciones and the pages under the face mark only their own link", () => {
  const one = id => ({ id, label: id, href: `/${id}/`, icon: "home" }), page = { person: { name: "Ana", role: "" }, menu: [], data: { catalogue: [{ id: "pages", items: [one("home"), one("clients")] }] }, foot: [one("all"), one("help"), one("administration")] };
  const marked = current => Array.from(writeFrame(`<body data-ok-current="${current}"><!--ok:foot-->|<!--ok:tabs-->`, page).matchAll(/href="([^"]+)"[^>]* aria-current="page"/g), found => found[1]);
  assert.deepEqual([marked("clients"), marked("help"), marked("perfil"), marked("administration")], [["/clients/"], ["/help/"], [], ["/administration/"]]);
  for (const id of ["all", "appointments", "campaigns", "plane-tasks"]) assert.deepEqual(marked(id), ["/all/"]);
  for (const id of ["guias", "conexiones"]) assert.deepEqual(marked(id), ["/help/"], "Ayuda opens it, and it is under it");
});

test("Recepción and the agents are asked for without the account of Plane, and with it, everything of Inicio", () => {
  const sources = (more, sees = () => true) => personMenu({ matrix: MATRIX, user: { id: ANA, is_guest: false, role: "admin" }, see: sees, readable: new Set(), workspace: "demo", events: true, tools: [], ...more }).data;
  assert.deepEqual(sources({ connected: true, leftWaiting: true }).sources, ["tasks", "reception", "requests", "proposed", "left", "context", "unconfirmed", "signals", "notifications", "agents", "clients"]);
  assert.ok(!sources({ connected: true }).sources.includes("left"), "without the agent service there is no left-waiting read");
  const ADMIN = { id: ANA, is_guest: false, role: "admin", can_manage_roles: true }, lists = (more) => sources(more).catalogue[0].items.some((item) => item.href === "/next/herramientas/");
  assert.deepEqual([lists({ handedIn: true, user: ADMIN }), lists({ handedIn: true }), lists({ user: ADMIN })], [true, false, false], "only whoever administers, and only in a company with a collector");
  assert.equal(sources({ connected: true, handedIn: true }).sources[1], "handed", "only in a company with a collector, and before what is long");
  const without = sources({ connected: false, leftWaiting: true });
  assert.deepEqual([without.sources, without.notes], [["reception", "requests", "proposed", "left", "context", "unconfirmed", "agents", "clients"], ["connect_plane"]]);
  assert.deepEqual(sources({ connected: true, leftWaiting: true }, id => id !== "home").sources, ["signals"], "whoever does not have Inicio has none of its lists");
});

test("Plane, the mail and the passwords are in Menú completo for everybody of the team, also before connecting an account", () => {
  const page = connected => personMenu({ matrix: MATRIX, user: { id: ANA, is_guest: false, role: null }, see: () => false, readable: new Set(), connected, workspace: "demo", tools: [] }).data;
  for (const connected of [true, false]) {
    const outside = page(connected).catalogue.find(group => group.id === "applications").items.filter(item => item.out);
    assert.ok(outside.every(item => item.kind === "link"));
    assert.deepEqual(outside.map(item => item.id), ["plane", "correo", "vault"]);
    assert.ok(outside.every(item => item.href.startsWith("https://") && item.about && ICONS[item.icon]), "each with its address, its words and its drawing");
  }
});

test("the bar lights its pages, and Ayuda stays in the face menu", () => {
  const bar = (current, title) => writeFrame(`<body data-ok-current="${current}"><h1 class="ok-band-title">${title}</h1><nav><!--ok:pages--></nav></body>`, { person: { name: "Ana", role: "Admin" }, menu: [], foot: [{ id: "all", href: "/next/todo/" }],
    data: { catalogue: [{ id: "pages", items: [{ id: "home", label: "Inicio", href: "/next/", icon: "home" }] }, { id: "applications", items: [{ id: "crm", label: "CRM", href: "/crm/", icon: "crm" }] }] } });
  const lit = (html) => Array.from(html.matchAll(/<(a|summary)[^>]* aria-current="page"[^>]*>(?:<svg.*?<\/svg>)?([^<]*)/g), ([, tag, name]) => [tag, name]);
  assert.deepEqual([lit(bar("home", "Inicio")), lit(bar("help", "Ayuda")), lit(bar("all", "Aplicaciones"))], [[["a", "Inicio"]], [], [["a", "Aplicaciones"]]]);
});

test("Menú completo says which module does not answer and why the tools are not there, and the pages that hang from Ayuda leave it marked", () => {
  const person = { name: "Ana", role: "Admin" }, foot = [{ id: "all", label: "Menú completo", href: "/next/todo/", icon: "all" }, { id: "help", label: "Ayuda", href: "/next/guias/", icon: "help" }];
  const items = [{ id: "crm", label: "CRM", href: "/crm/", icon: "crm", health: "crm" }, { id: "boards", label: "Tableros", href: "/tableros/", icon: "boards" }];
  const page = current => writeFrame(`<body data-ok-current="${current}"><nav><!--ok:pages--></nav><footer><!--ok:foot--></footer><main><!--ok:catalogue--></main></body>`, { person, menu: [], foot, data: { catalogue: [{ id: "applications", items }] } });
  const missing = writeFrame("<main><!--ok:catalogue--></main>", { person, menu: [], foot,
    data: { catalogue: [{ id: "applications", items: [] }], partial: ["links"] } });
  assert.match(missing, /enlaces del equipo.*Reintentar/);
  const main = page("all").split("<main>")[1];
  assert.match(main, /href="\/crm\/" data-ok-health="crm"/);
  assert.equal(main.match(/data-ok-health/g).length, 1);
  // The tools that are not there: none given yet, or a read that did not arrive. Where there are none for anybody, nothing.
  const tools = (data) => writeFrame("<main><!--ok:catalogue--></main>", { person, menu: [], foot, data: { catalogue: [{ id: "tools", items: data.items ?? [] }], ...data } });
  assert.match(tools({ can: ["tools"] }), /Todavía no tienes ninguna\. Quien administra da el permiso/);
  for (const can of [["tools"], []]) assert.match(tools({ can, partial: ["tools"] }), /no se han podido leer ahora\. <a href="\/next\/todo\/">Reintentar<\/a>/);
  assert.doesNotMatch(tools({ can: ["tools"], items: [{ id: "tool:x", label: "X", href: "/m/x/", icon: "tool" }] }), /ok-all-note/);
  assert.doesNotMatch(tools({}), /<section/);
  for (const current of ["guias", "aplicaciones", "conexiones", "help"]) assert.match(page(current).split("<main>")[0], /href="\/next\/guias\/"[^>]*aria-current="page"/, current);
});

test("the place of Clientes has the look of its list from the first paint, and not where the address names one client", () => {
  const page = (more) => writeFrame('<div class="ok-topbar"></div><div data-ok-clients><!--ok:list--></div>', { person: { name: "Ana", role: "Admin" }, menu: [], foot: [], ...more });
  assert.equal(page({ list: true }), '<div class="ok-topbar" data-ok-ground="hero"></div><div data-ok-clients><section class="ok-list-area is-directory" aria-busy="true"></section></div>');
  assert.equal(page(), '<div class="ok-topbar"></div><div data-ok-clients></div>');
  // The server says it of every page whose address names no client: one without that place keeps its bar, or its names would be white on white.
  const other = '<div class="ok-topbar"></div><main></main>';
  assert.equal(writeFrame(other, { person: { name: "Ana", role: "Admin" }, menu: [], foot: [], list: true }), other);
});

test("Todo lists first what a person uses, and last the administration and their account", () => {
  const page = personMenu({ matrix: MATRIX, user: { id: ANA, is_guest: false, role: "admin", can_manage_roles: true }, see: () => true, readable: new Set(["anuncios", "crm"]), connected: true, workspace: "demo", gallery: true, tools: [], order: ["clients", "home"] });
  const [pages] = page.data.catalogue;
  assert.deepEqual(pages.items.slice(0, 2).map(item => item.id), ["clients", "home"]);
  assert.deepEqual(pages.items.slice(-2).map(item => item.id), ["administration", "perfil"]);
  assert.equal(page.data.guides, true, "this company has the sheets and the written guides");
  assert.equal(page.data.news, true, "and it has published news");
});

test("only an owner is said to be able to give themselves a permission", () => {
  const can = (more) => personMenu({ matrix: MATRIX, user: { id: ANA, is_guest: false, role: "admin", can_manage_roles: true, ...more }, see: () => true, readable: new Set(), workspace: "demo", tools: [] }).data.can;
  assert.deepEqual([can({ is_owner: true }), can({ is_owner: false }), can({})], [["clients", "own_permissions"], ["clients"], ["clients"]]);
});

for (const panel of ["0", "sombra", "1"]) test("the page follows the module's identity scope with client panel " + panel, async t => {
  const project = { id: "11111111-1111-4111-8111-111111111111", name: "Uno", identifier: "UNO" };
  const signer = createIdentitySigner({ privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey, kid: "test" });
  const f = await bff(t, { signer, clientsPanel: panel, projects: () => [project] });
  await mkdir(join(f.dist, "next"));
  await writeFile(join(f.dist, "next/index.html"), template);
  const { db } = f.server;
  const client = await new ClientRegistry(db).create(OWNER, { name: "Uno", plane_project_id: project.id }, async () => true);
  await db.run("UPDATE role_assignments SET role='agile' WHERE user_id=$1", [BEA]);
  await wholeList(db, { people: [BEA] });
  async function check(person, grant) {
    const cookie = await f.signIn(person);
    const html = await (await f.request("/next/", cookie)).text();
    for (const [module, section] of [["anuncios", "ads"], ["tableros", "boards"], ["crm", "crm"]]) {
      const pass = await f.request("/internal/auth/v1/verify", cookie, { headers: {
        "x-oiksys-module": module, "x-forwarded-method": "GET", "x-forwarded-uri": "/" + module + "/",
      } });
      assert.equal(pass.status, 204);
      const identity = await (await f.request("/internal/identity/v1/me", null, { headers: {
        "x-oiksys-identity": pass.headers.get("x-oiksys-identity"),
      } })).json();
      const scope = panel === "1" ? identity.clientes : identity.clients;
      assert.deepEqual(scope.map(c => c.id), panel !== "1" ? [project.id] : grant && section === "ads" ? [client.id] : []);
      assert.equal(ids(html).includes(section), scope.length > 0, module);
      if (section !== "boards") assert.equal(data(html).blocks.some(b => b.id === section), scope.length > 0);
      if (section === "ads") {
        assert.ok(links(html).includes("/next/todo/"));
        const applications = data(html).catalogue.find(group => group.id === "applications");
        assert.equal(applications.items.some(item => item.href === "/anuncios/"), scope.length > 0);
      }
    }
  }
  await check(ANA, false);
  await check(BEA, false);
  await db.run("INSERT INTO permisos_persona VALUES ($1,'anuncios','leer',$2,$3,0)", [BEA, JSON.stringify([client.id]), OWNER]);
  await check(BEA, true);
  await db.run("DELETE FROM role_assignments WHERE user_id=$1", [BEA]);
  await check(BEA, true);
});

test("the frame reads the grants for twenty published tools in one snapshot", async t => {
  const f = await bff(t);
  await mkdir(join(f.dist, "next"));
  await writeFile(join(f.dist, "next/index.html"), template);
  const names = Array.from({ length: 20 }, (_, i) => "tool-" + i).sort();
  for (const name of names) await publishTool(f.toolsRoot, toolManifest(name));
  const { db, permisosStore } = f.server;
  await db.run("INSERT INTO permisos_herramientas_rol SELECT 'paid',id,true,$1,0 FROM tool_registry", [OWNER]);
  const cookie = await f.signIn(ANA);
  const snapshots = t.mock.method(permisosStore, "snapshot");
  const tools = async () => data(await (await f.request("/next/", cookie)).text()).catalogue[2].items.map(t => t.id);
  assert.deepEqual(await tools(), names.map(n => "tool:" + n));
  assert.equal(snapshots.mock.callCount(), 1);
  await db.run("INSERT INTO permisos_herramientas_persona SELECT $1,id,false,$2,0 FROM tool_registry WHERE name='tool-0'", [ANA, OWNER]);
  assert.deepEqual(await tools(), names.slice(1).map(n => "tool:" + n));
  assert.equal(snapshots.mock.callCount(), 2);
});

test("the first document uses this session and the current panel, even with a chosen view", async t => {
  const name = 'Ana </script><img src=x> & "';
  const f = await bff(t, { views: true, search: true, clientsPanel: "1", names: { [ANA]: name, [OWNER]: "Olga", [BEA]: "Bea" } });
  const { db } = f.server;
  for (const dir of ["next", "next/clientes", "next/invitado", "next/entrada"]) {
    await mkdir(join(f.dist, dir), { recursive: true });
    await writeFile(join(f.dist, dir, "index.html"), dir.includes("entrada") || dir.includes("invitado") ? "public" : template);
  }
  await publishTool(f.toolsRoot, toolManifest("propia"));
  const [{ id: tool }] = await db.query("SELECT id FROM tool_registry WHERE name='propia'");
  await db.run("INSERT INTO permisos_herramientas_persona VALUES ($1,$2,true,$3,0)", [ANA, tool, OWNER]);
  await db.run("INSERT INTO permisos_rol VALUES ('paid','anuncios','leer',$1,$2,0)", [JSON.stringify("*"), OWNER]);
  await db.run("DELETE FROM role_assignments WHERE user_id=$1", [BEA]);
  await db.run("INSERT INTO permisos_persona VALUES ($1,'crm','leer',$2,$3,0)", [BEA, JSON.stringify("*"), OWNER]);
  await wholeList(db, { roles: ["paid"], people: [BEA] });
  const [ana, bea, admin, guest] = await Promise.all([ANA, BEA, OWNER, GUEST].map(f.signIn));
  async function write(cookie, path, method, body) {
    const session = await (await f.request("/auth/session", cookie)).json();
    const res = await f.request(path, cookie, { method, headers: { origin: PUBLIC_ORIGIN, "x-csrf-token": session.csrf_token, "content-type": "application/json" }, body: JSON.stringify(body) });
    assert.ok(res.ok, path + " " + res.status);
    return res.json();
  }
  async function open(cookie, path = "/next/", options) {
    const res = await f.request(path, cookie, options);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("etag"), null);
    return res.text();
  }
  const first = await open(ana);
  assert.deepEqual(links(first), ["/next/", "/next/clientes/", "/next/todo/"]);
  assert.equal(data(first).person.name, name);
  assert.equal(data(first).search, true);
  assert.ok(ids(first).includes("tool:propia"));
  assert.doesNotMatch(first, /<img src=x>|<!--ok:|administration/);
  assert.match(first, /Ana &lt;\/script&gt;/);
  assert.ok(!first.includes(tool));
  const { view } = await write(ana, "/api/views/v1", "POST", { name: "Mine", menu: ["home", "clients", "tool:" + tool, "ads"] });
  await write(ana, "/api/views/v1/active", "PUT", { view_id: view.id });
  const ordered = await open(ana);
  assert.deepEqual(links(ordered), links(first));
  assert.ok(ids(ordered).includes("tool:propia") && ids(ordered).includes("ads"));
  await write(admin, "/api/admin/access", "PUT", { version: 0, changes: [{ role: "paid", section: "paid", level: "none" }] });
  await db.run("UPDATE permisos_herramientas_persona SET permitido=false WHERE user_id=$1", [ANA]);
  await db.run("INSERT INTO permisos_persona VALUES ($1,'anuncios','leer','[]',$2,0)", [ANA, OWNER]);
  const closed = await open(ana, "/next/clientes/", { headers: { range: "bytes=0-9", "if-none-match": "*" } });
  assert.deepEqual(links(closed), ["/next/", "/next/clientes/", "/next/todo/"]);
  assert.ok(!data(closed).sources.includes("signals"));
  assert.doesNotMatch(closed, /"studio"|"ads"|tool:propia/);
  assert.equal((await f.request("/api/sections/paid", ana)).status, 403);
  const query = db.query.bind(db);
  const failLevels = t.mock.method(db, "query", (sql, ...args) => {
    if (sql.includes("FROM role_access")) throw new Error("Cannot read the current levels");
    return query(sql, ...args);
  });
  const unavailable = await f.request("/next/clientes/", ana);
  assert.equal(unavailable.status, 503);
  assert.doesNotMatch(await unavailable.text(), /id="ok-data"|Ana|"studio"/);
  failLevels.mock.restore();
  const own = await open(bea);
  assert.equal(data(own).person.id, BEA);
  assert.deepEqual(links(own), ["/next/", "/next/clientes/", "/next/todo/"]);
  assert.doesNotMatch(own, /Ana|propia|administration|"ads"|"boards"/);
  assert.ok(!ids(await open(bea)).includes("webs"));
  assert.ok(!ids(await open(admin)).includes("webs"));
  assert.match(await open(admin), /Olga/);
  assert.ok(ids(await open(admin)).includes("administration"));
  assert.equal(await open(guest), "public");
  await write(ana, "/auth/logout", "POST", {});
  assert.equal(await open(ana), "public");
  assert.equal(await open(bea, "/next/clientes/", { method: "HEAD" }), "");
});
