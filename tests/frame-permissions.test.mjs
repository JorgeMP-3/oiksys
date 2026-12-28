// Mi perfil → «Lo que puedes ver y hacer» (oiksys-frame.v1): the person's own grants and tools, read from
// GET /api/bff/v1/my-permissions, /my-tools and /my-clients. Read only; what cannot be read is never shown as «No».
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { profilePage } from "../src/render-frame.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled, signIn } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";
import { PERMISSION_APPS, permissionRows, permissionScope, permissionsView, toolsBlock } from "../public/_frame/v1/profile-model.js";

// The texts as the build publishes them, with the visible name in.
const P = { ...ES.permissions, ...JSON.parse(JSON.stringify(ES.permissions).replaceAll("{marca}", "OikSys")) }, F = ES.frame;
const grant = (all, clients = []) => ({ all, clients }), none = grant(false);
const app = (id, per_client, read = none, edit = none, remove = none) => ({ id, per_client, actions: { leer: read, editar: edit, borrar: remove } });
const PERMISSIONS = { schema_version: "oiksys.bff-my-permissions.v1", apps: [
  app("anuncios", true, grant(false, ["cl_a", "cl_b", "cl_x"]), grant(false, ["cl_a"])), app("mcp", false, grant(true)),
  app("plane", true, grant(true, ["cl_a"]), grant(false, ["cl_b", "cl_b"])), app("crm", true), app("tableros", false, grant(true), grant(true)), app("futura", true, grant(true))] };
const CLIENTS = { schema_version: "oiksys.bff-my-clients.v1", clients: [{ id: "cl_b", name: "Beta Jardín" }, { id: "cl_a", name: "Alfa Yoga" }, { id: "cl_c", name: "Otro" }] };
const TOOLS = { schema_version: "oiksys.bff-my-tools.v1", tools: [{ name: "resumen", title: "Resumen", description: "Lo de la semana.", path: "/m/resumen/" }, { name: "sola", title: "", description: "", path: "/m/sola/" }] };
const ok = (body) => ({ status: 200, body }), failed = (status) => ({ status, body: null });

test("the scope of a permission: all, N clients with their names, none; yes or no where there is no scope per client", () => {
  assert.deepEqual(permissionScope(true, grant(true, ["cl_a"]), CLIENTS.clients), { scope: "all" });
  assert.deepEqual(permissionScope(true, none, CLIENTS.clients), { scope: "none" });
  // The count is the grant's own: a client the list does not name is counted, and a repeated id is one client.
  assert.deepEqual(permissionScope(true, grant(false, ["cl_a", "cl_b", "cl_x", "cl_a"]), CLIENTS.clients), { scope: "some", count: 3, names: ["Beta Jardín", "Alfa Yoga"], unnamed: 1 });
  assert.deepEqual(permissionScope(true, grant(false, ["cl_a"]), null), { scope: "some", count: 1, names: null, unnamed: 1 });
  assert.deepEqual([permissionScope(false, grant(true)), permissionScope(false, none)], [{ scope: "yes" }, { scope: "no" }]);
  // What is not a grant is not «No».
  for (const bad of [undefined, null, {}, { all: "true", clients: [] }, { all: false }, { all: false, clients: "cl_a" }]) assert.equal(permissionScope(true, bad, []), null);
});

test("the rows: the applications by name, in the order of the page; an answer that is not the contract gives no rows", () => {
  const rows = permissionRows(PERMISSIONS, CLIENTS.clients);
  assert.deepEqual(rows.map((row) => [row.id, row.perClient, ...row.cells.map((cell) => cell.scope)]), [
    ["plane", true, "all", "some", "none"], ["anuncios", true, "some", "some", "none"], ["crm", true, "none", "none", "none"], ["tableros", false, "yes", "yes", "no"], ["mcp", false, "yes", "no", "no"]]);
  assert.deepEqual(rows.map((row) => row.id), PERMISSION_APPS.filter((id) => id !== "clientes"));
  assert.deepEqual(rows[0].cells.map((cell) => cell.action), ["leer", "editar", "borrar"]);
  // Who has one client through the list of clients reads it in a row of its own; without that permission there is no row.
  const listed = (read) => permissionRows({ ...PERMISSIONS, apps: [app("clientes", true, read), app("crm", true)] }, CLIENTS.clients);
  assert.deepEqual(listed(grant(false, ["cl_c"]))[0], { id: "clientes", perClient: true, cells: [
    { action: "leer", scope: "some", count: 1, names: ["Otro"], unnamed: 0 }, { action: "editar", scope: "none" }, { action: "borrar", scope: "none" }] });
  assert.deepEqual(listed(none).map((row) => row.id), ["crm"]);
  // An app the answer does not bring is not a row (never a row of «No»).
  assert.deepEqual(permissionRows({ ...PERMISSIONS, apps: [app("mcp", false)] }).map((row) => row.id), ["mcp"]);
  for (const body of [null, {}, { apps: [] }, { schema_version: "oiksys.bff-my-permissions.v2", apps: [] }, { ...PERMISSIONS, apps: [{ id: "crm", per_client: true, actions: { leer: none } }] }, { ...PERMISSIONS, apps: [{ id: "crm", actions: app("crm").actions }] }])
    assert.equal(permissionRows(body), null);
});

test("the section: 403 hides it, and what is not read is not «No»", () => {
  const reads = { permissions: ok(PERMISSIONS), tools: ok(TOOLS), clients: ok(CLIENTS) };
  const ready = permissionsView(reads);
  assert.deepEqual([ready.kind, ready.namesUnread, ready.tools.kind, ready.tools.items.map((tool) => tool.title)], ["ready", false, "ready", ["Resumen", "sola"]]);
  for (const status of [503, 500, 400, 404, 0]) assert.deepEqual(permissionsView({ ...reads, permissions: failed(status) }), { kind: "down" });
  assert.deepEqual(permissionsView({ ...reads, permissions: ok({ apps: [] }) }), { kind: "down" });
  assert.deepEqual(permissionsView({ ...reads, permissions: failed(403) }), { kind: "hidden" });
  // Without the names the counts stay; it is said only when there is a count to name.
  const unnamed = permissionsView({ ...reads, clients: failed(503) });
  assert.deepEqual([unnamed.kind, unnamed.namesUnread, unnamed.rows[1].cells[0]], ["ready", true, { action: "leer", scope: "some", count: 3, names: null, unnamed: 3 }]);
  assert.equal(permissionsView({ ...reads, clients: failed(503), permissions: ok({ ...PERMISSIONS, apps: [app("mcp", false, grant(true))] }) }).namesUnread, false);
  // The tools: 404 is no block, a failure is said alone, and a path outside the site is not a link.
  assert.deepEqual([toolsBlock(failed(404)), toolsBlock(failed(503)), toolsBlock(failed(0)), toolsBlock(ok({ tools: [] })), toolsBlock(ok({ ...TOOLS, tools: [] }))], [null, { kind: "down" }, { kind: "down" }, { kind: "down" }, { kind: "ready", items: [] }]);
  assert.deepEqual(toolsBlock(ok({ ...TOOLS, tools: [{ title: "A", path: "//evil.test/" }, { title: "B", path: "https://evil.test/" }, { title: "C", path: "javascript:alert(1)" }, { title: "D", path: "/\\evil.test" }, { title: "E" }, { title: "F", path: "/m/f/" }] })).items.map((tool) => tool.path), ["/m/f/"]);
});

test("a company without Plane: only what the person has, never a «No» about an application nobody has", () => {
  const app = (id, per_client, read) => ({ id, per_client, actions: { leer: read, editar: { all: false, clients: [] }, borrar: { all: false, clients: [] } } });
  const none = { all: false, clients: [] }, body = (...apps) => ({ status: 200, body: { ...PERMISSIONS, apps } });
  const view = permissions => permissionsView({ permissions, tools: { status: 404 }, clients: { status: 200, body: CLIENTS }, alone: true });
  const seen = view(body(app("plane", true, none), app("clientes", true, { all: false, clients: ["cl_a"] }), app("mcp", false, none)));
  assert.deepEqual(seen.rows.map(({ id, cells }) => [id, cells[0].names]), [["clientes", ["Alfa Yoga"]]]);
  assert.deepEqual([view(body(app("plane", true, none))).kind, view(body(app("plane", true, none))).rows], ["ready", []]);
  // Everybody of the team may read through an agent, and it is said only where one can be connected.
  const reads = { permissions: body(app("clientes", true, { all: true, clients: [] }), app("mcp", false, { all: true, clients: [] })), tools: { status: 404 }, clients: { status: 200, body: CLIENTS }, alone: true };
  assert.deepEqual([true, false].map((agents) => permissionsView({ ...reads, agents }).rows.map(({ id }) => id)), [["clientes", "mcp"], ["clientes"]]);
  const html = profilePage({ site: { installation: { name: "Taller Ejemplo" } }, lockup: "<svg></svg>", local: true });
  assert.match(html, /data-ok-permissions-section/);
});

test("the markup: the section goes after «Tu rol», with its sentence and no names of people", () => {
  const html = profilePage({ site: { installation: { name: "Empresa Ejemplo", theme: "company" } }, lockup: "<svg></svg>" });
  const order = ['id="ok-s-role"', 'id="ok-s-permissions">Lo que puedes ver y hacer<', "Los permisos los da quien administra {marca}. Esto es lo que se te aplica ahora.", 'data-ok-permissions aria-busy="true"', 'id="ok-s-look"'].map((mark) => html.indexOf(mark));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), String(order));
  assert.equal(html.split("data-ok-permissions-section").length - 1, 1);
  assert.doesNotMatch(html, /\sstyle=|<style/);
});

test("«Lo que puedes ver y hacer» in a page: the table, the names on demand, the tools, and every failure said", async (t) => {
  const dist = await tempDir(t, "frame-permissions-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  const URLS = { permissions: "/api/bff/v1/my-permissions", tools: "/api/bff/v1/my-tools", clients: "/api/bff/v1/my-clients" };
  const whole = { permissions: [200, PERMISSIONS], tools: [200, TOOLS], clients: [200, CLIENTS] };
  // Mi perfil with its script started; `answers` is what each of the three reads gets.
  async function opened(answers = whole) {
    const copy = await tempDir(t, "frame-permissions-");
    await copyScripts(dist, copy);
    const page = fakePage({ session: { user: { id: "1", role: "paid", display_name: "Ana", is_guest: false }, capabilities: {}, csrf_token: "csrf" } });
    page.host = document.querySelector("[data-ok-permissions]");
    page.section = document.querySelector("[data-ok-permissions-section]");
    page.calls = () => page.asked.filter((request) => Object.values(URLS).includes(request.url));
    page.answer = async (given) => { for (const [which, [status, body]] of Object.entries(given)) status ? page.asked.findLast((request) => request.url === URLS[which]).answer(status, body) : page.asked.findLast((request) => request.url === URLS[which]).fail(); await settled(); };
    page.find = (is) => all(page.host, is);
    page.rows = () => page.find((node) => node.tagName === "TR").map((row) => row.children.map((cell) => cell.textContent));
    page.details = () => page.find((node) => node.tagName === "DETAILS").map((node) => node.children.map((child) => child.textContent));
    page.links = () => page.find((node) => node.tagName === "A").map((node) => [node.getAttribute("href"), node.textContent]);
    page.buttons = () => page.find((node) => node.tagName === "BUTTON");
    page.alerts = () => page.find((node) => node.getAttribute("role") === "alert").map((node) => node.textContent);
    await import(pathToFileURL(join(copy, "_frame/v1/profile.js")).href);
    await settled();
    await page.answer(answers);
    return page;
  }

  await t.test("everything read: a row per application, the names in a details and the tools with their link", async () => {
    const page = await opened();
    assert.deepEqual(page.calls().map((request) => [request.url, request.options.method ?? "GET", request.options.credentials, request.options.cache]),
      Object.values(URLS).map((url) => [url, "GET", "same-origin", "no-store"]));
    assert.deepEqual(page.rows(), [["Aplicación", "Ver", "Editar", "Borrar"], ["Plane", "Todos los clientes", "1 cliente", "No"], ["Anuncios", "3 clientes", "1 cliente", "No"],
      ["CRM", "No", "No", "No"], ["Tableros", "Sí", "Sí", "No"], ["Agentes", "Sí", "No", "No"]]);
    assert.deepEqual(page.details(), [["Clientes de Plane", "Editar: Beta Jardín"], ["Clientes de Anuncios", `Ver: Beta Jardín, Alfa Yoga, ${P.unnamed(1)}`, "Editar: Alfa Yoga"]]);
    assert.deepEqual(page.links(), [["/m/resumen/", "Resumen"], ["/m/sola/", "sola"]]);
    assert.ok(page.host.textContent.includes(P.tools.title + "ResumenLo de la semana."), page.host.textContent);
    // Read only: nothing to press, nothing written, and no name the reads did not bring.
    assert.deepEqual([page.buttons().length, page.find((node) => ["FORM", "INPUT", "SELECT"].includes(node.tagName)).length, page.host.hasAttribute("aria-busy"), page.alerts(), page.section.hidden], [0, 0, false, [], false]);
    assert.ok(page.asked.every((request) => (request.options.method ?? "GET") === "GET"));
    assert.doesNotMatch(page.host.textContent, /Ana|Otro|futura|cl_/);
  });

  await t.test("503 in the permissions: «no se han podido leer» with Reintentar, never a table of «No»", async () => {
    const page = await opened({ ...whole, permissions: [503, { error: { code: "unavailable" } }] });
    assert.deepEqual([page.alerts(), page.rows(), page.links(), page.buttons().map((button) => button.textContent)], [[P.down + F.retry], [], [], [F.retry]]);
    assert.doesNotMatch(page.host.textContent, /No\b(?! se)|Sí|Tus herramientas/);
    // «Reintentar» reads the three again.
    page.buttons()[0].fire("click");
    await settled();
    assert.equal(page.calls().length, 6);
    assert.equal(page.host.getAttribute("aria-busy"), "true");
    await page.answer(whole);
    assert.deepEqual([page.rows().length, page.alerts(), page.host.hasAttribute("aria-busy")], [6, [], false]);
    // No answer at all, or an answer of another shape, is the same failure.
    assert.deepEqual((await opened({ ...whole, permissions: [0] })).alerts(), [P.down + F.retry]);
    assert.deepEqual((await opened({ ...whole, permissions: [200, { apps: [] }] })).alerts(), [P.down + F.retry]);
  });

  await t.test("session over: a 401 from any of the three reads ends the page", async () => {
    for (const which of ["permissions", "tools", "clients"]) {
      const page = await opened({ ...whole, [which]: [401, { error: { code: "invalid_token" } }] });
      assert.deepEqual([page.ended(), page.rows(), page.links()], [signIn(), [], []], which);
    }
    // A guest (403) has no panel permissions: the section is not shown.
    const guest = await opened({ ...whole, permissions: [403, { error: { code: "forbidden" } }] });
    assert.deepEqual([guest.section.hidden, guest.host.textContent], [true, ""]);
  });

  await t.test("the tools: none is one line; with the flag off (404) there is no block; when they are down, they say it alone", async () => {
    const empty = await opened({ ...whole, tools: [200, { ...TOOLS, tools: [] }] });
    assert.ok(empty.host.textContent.endsWith(P.tools.title + P.tools.none.replace("{marca}", "OikSys")), empty.host.textContent);
    const off = await opened({ ...whole, tools: [404, { error: { code: "not_found" } }] });
    assert.deepEqual([off.rows().length, off.host.textContent.includes(P.tools.title), off.links(), off.buttons().length], [6, false, [], 0]);
    const down = await opened({ ...whole, tools: [503, { error: { code: "unavailable" } }] });
    assert.deepEqual([down.rows().length, down.links(), down.buttons().map((button) => button.textContent)], [6, [], [F.retry]]);
    assert.ok(down.host.textContent.endsWith(P.tools.title + P.tools.down + " " + F.retry), down.host.textContent);
  });

  await t.test("nobody reads that they have no permission above a tool they can open", async () => {
    const permissions = [200, { ...PERMISSIONS, apps: [app("clientes", true)] }];
    for (const [tools, said] of [[TOOLS, false], [{ ...TOOLS, tools: [] }, true]])
      assert.equal((await opened({ ...whole, permissions, tools: [200, tools] })).host.textContent.includes(P.none), said);
  });

  await t.test("without the names of the clients: the figures stay, and it is said that the names have not been read", async () => {
    const page = await opened({ ...whole, clients: [503, { error: { code: "unavailable" } }] });
    assert.deepEqual(page.rows()[2], ["Anuncios", "3 clientes", "1 cliente", "No"]);
    assert.deepEqual([page.details(), page.host.textContent.includes(P.namesUnread)], [[], true]);
  });
});
