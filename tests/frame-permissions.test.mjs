// Mi perfil → «Qué puedes ver» (oiksys-frame.v1): the person's own grants and tools, read from
// GET /api/bff/v1/my-permissions, /my-tools and /my-clients. Read only; what cannot be read is never shown as «No».
import assert from "node:assert/strict";
import test from "node:test";
import { PERMISSION_APPS, permissionRows, permissionScope, permissionsView, toolsBlock } from "../public/_frame/v1/profile-model.js";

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
});
