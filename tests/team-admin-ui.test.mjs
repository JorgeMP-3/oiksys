// The panel of modulos/equipo/web with a simulated BFF. ADMIN_SCREENSHOTS=<dir> saves screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const browserModule = process.env.PROFILE_BROWSER_MODULE, captures = process.env.ADMIN_SCREENSHOTS;
const web = new URL("../modulos/equipo/web/", import.meta.url), publicDir = new URL("../public/", import.meta.url);
const ORIGIN = "http://oiksys.test";
const ME = "00000000-0000-4000-8000-000000000001", BEA = "00000000-0000-4000-8000-000000000002", ISS = "https://id.oiksys.example/application/o/oiksys-app/";
const BEA_SUB = "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d", GEN = "99999999-9999-4999-8999-999999999999";
const NORTH = "00000000-0000-4000-8000-0000000000a1", SOUTH = "00000000-0000-4000-8000-0000000000b2";
const CL_NORTH = "cl_00000000000000000000000001", CL_SOUTH = "cl_00000000000000000000000002", CL_ARCHIVED = "cl_00000000000000000000000003";
// The state of the producer: the limit of 1 USD of the video frames used up and Jev 2/8 with no budget.
const JEV_STATUS = { schema_version: "oiksys.jev-estado.v1", generado_en: "2026-11-05T14:35:10+01:00",
  pasada: { id: "2026-11-05T14:30:00+01:00", perfil: "analysis-jev.v2-images.v1" }, ajustes: { origen: "bff", imagenes: true, fotogramas: false },
  presupuestos: [{ id: "mensual", gastado_nano: 6_420_000_000, limite_nano: 38e9, techo_nano: null },
    { id: "visual_mensual", gastado_nano: 12_600_000_000, limite_nano: 15e9, techo_nano: 15e9 },
    { id: "visual_diario", gastado_nano: 180_000_000, limite_nano: 500_000_000, techo_nano: 500_000_000 }],
  experimentos: [{ id: "fotogramas", gastado_nano: 1e9, techo_nano: 1e9 }],
  resultado: { estado: "budget_exhausted", clientes: 8, agotadas: 2, fallidas: 0 } };
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

async function page(browser, { width = 1280, theme = "light", admin = true, additive = false, registryStatus = 200, agents = null, phone = false } = {}) {
  const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme, isMobile: phone, hasTouch: phone });
  p.setDefaultTimeout(30_000);
  const errors = []; p.on("pageerror", error => errors.push(error.message));
  // State of the «BFF»: Bea active with a login. `write` decides what happens with the next write. `beaSub`: the sub of
  // her login link, or null if there is none.
  const state = { bea: "active", beaSub: "bea", posts: [], write: null, hold: null, bajas: [] };
  await p.route(ORIGIN + "/**", async route => {
    const url = new URL(route.request().url()), method = route.request().method();
    if (url.pathname.startsWith("/equipo/")) {
      const file = new URL(url.pathname.slice("/equipo/".length) || "index.html", web);
      return route.fulfill({ body: await readFile(file), contentType: MIME[extname(file.pathname)] });
    }
    // Whoever does not administer: the BFF denies them the administration routes (403).
    if (!admin && url.pathname.startsWith("/api/admin/")) return route.fulfill({ status: 403, json: { error: { code: "forbidden" } } });
    if (url.pathname === "/auth/session") return route.fulfill({ json: { authenticated: true, user: { id: ME, display_name: "Ana", role: admin ? "admin" : "paid", is_owner: admin, is_guest: false, can_manage_roles: admin,
      projects: [{ id: NORTH, name: "Óptica Nortelia", identifier: "NOR" }, { id: SOUTH, name: "Hotel del Sur", identifier: "SUR" }],
      ...(additive ? { clientes: [{ id: CL_ARCHIVED, nombre: "Wrong source", nivel: "read" }] } : {}) }, csrf_token: "csrf-ui", ...(agents ? { capabilities: { agents: true } } : {}) } });
    if (url.pathname === "/api/admin/agents" && agents) return route.fulfill({ json: { schema_version: "oiksys.admin-agents.v1", agents } });
    if (url.pathname === "/roles.json") return route.fulfill({ body: await readFile(new URL("../content/roles.json", import.meta.url)), contentType: "application/json" });
    if (url.pathname === "/api/admin/roles") return route.fulfill({ json: { users: [
      { id: ME, display_name: "Ana", role: "admin", is_owner: true, is_guest: false },
      { id: BEA, display_name: "Bea", role: "paid", is_owner: false, is_guest: false }, ...(state.team ?? [])] } });
    if (url.pathname === "/api/admin/identities" && method === "GET") {
      const snapshot = state.bea;
      if (state.hold) await state.hold.shift()?.();
      return route.fulfill({ json: { identities: [
      { id: ME, status: "active", issuer: ISS, subject: "ana", generation: GEN },
      { id: BEA, status: snapshot, issuer: state.beaSub && ISS, subject: state.beaSub, generation: state.beaSub && (state.beaGen === undefined ? GEN : state.beaGen) }] } });
    }
    if (url.pathname === "/api/admin/identities" && method === "POST") {
      assert.equal(route.request().headers()["x-csrf-token"], "csrf-ui");
      state.posts.push(route.request().postDataJSON());
      return state.write(route);
    }
    if (url.pathname === "/api/equipo/v1/bajas" && method === "GET")
      return route.fulfill({ json: { schema_version: "oiksys-team.bajas.v1", bajas: state.bajas } });
    if (url.pathname === "/api/equipo/v1/bajas" && method === "POST") {
      const row = { id: state.bajas.length ? "99999999-9999-4999-8999-999999999998" : "99999999-9999-4999-8999-999999999999", persona: BEA, actor: ME, estado: "preparada" };
      state.bajas.push(row); return route.fulfill({ json: { schema_version: "oiksys-team.baja.v1", baja: row } });
    }
    if (url.pathname.startsWith("/api/equipo/v1/bajas/") && method === "POST") {
      const row = state.bajas.find(item => item.id === url.pathname.split("/").at(-2));
      assert.ok(row);
      state.lastBajaOperation = url.pathname.split("/").at(-1);
      if (state.lastBajaOperation === "recuperada") row.resultado = "plane_reactivado";
      row.estado = state.lastBajaOperation === "recuperada" ? "resuelta" : url.pathname.endsWith("/cancelar") || state.bea === "active" ? "cancelada" : (state.planeResult ?? "hecha");
      if (["hecha", "cancelada", "resuelta"].includes(row.estado)) state.bajas = state.bajas.filter(item => item.id !== row.id);
      return route.fulfill({ json: { schema_version: "oiksys-team.baja.v1", baja: row } });
    }
    if (url.pathname === "/api/admin/client-registry") return route.fulfill({ status: registryStatus, json: registryStatus === 200
      ? { schema_version: "oiksys.client-registry.v1", clients: state.registry ?? [
          { id: CL_NORTH, name: "Óptica Nortelia", state: "active" },
          { id: CL_SOUTH, name: "Hotel del Sur", state: "active" },
          { id: CL_ARCHIVED, name: "Archived client", state: "archived" }] }
      : { error: { code: "unavailable" } } });
    if (url.pathname === "/api/admin/clients") return route.fulfill({ json: { schema_version: "oiksys.clients.v1", clients: [
      { id: "00000000-0000-4000-8000-000000000009", display_name: "Floristería Ejemplo" }] } });
    if (url.pathname === "/api/admin/config" && method === "PUT") {
      state.config = route.request().postDataJSON();
      if (state.configWrite) return state.configWrite(route);
      return route.fulfill({ json: { version: 2 } });
    }
    if (url.pathname === "/api/admin/access" && method === "PUT") {
      state.access = route.request().postDataJSON();
      return route.fulfill({ status: 409, json: { error: "version_conflict", version: 8 } });
    }
    if (url.pathname === "/api/admin/access") return route.fulfill({ json: { schema_version: "oiksys.access.v1", version: 7,
      sections: [{ id: "home", label: "Inicio", editable: true }, { id: "administration", label: "Administración", editable: false }],
      roles: [{ id: "admin", label: "Administrador" }, { id: "agile", label: "Agile Coach" }],
      access: { admin: { home: "full", administration: "full" }, agile: { home: "full", administration: "partial" } } } });
    if (url.pathname === "/api/admin/permisos" && method === "PUT") {
      assert.equal(route.request().headers()["x-csrf-token"], "csrf-ui");
      state.permisos = route.request().postDataJSON();
      return route.fulfill({ json: { version: 5 } });
    }
    if (url.pathname === "/api/admin/permisos") return route.fulfill({ json: { schema_version: "oiksys.permisos.v1", version: 4,
      apps: [{ id: "plane", label: "Plane", por_cliente: true }, { id: "anuncios", label: "Anuncios", por_cliente: true }, { id: "crm", label: "CRM", por_cliente: true },
        { id: "tableros", label: "Tableros", por_cliente: true }, { id: "mcp", label: "Agentes", por_cliente: false },
        ...(state.registry ? [{ id: "clientes", label: "Clientes", por_cliente: true }] : [])], app_actions: { clientes: ["leer"] },
      actions: ["leer", "editar", "borrar"], roles: [{ id: "admin", label: "Administrador" }, { id: "paid", label: "Paid" }],
      templates: state.templates ?? (state.registry ? { paid: { clientes: { leer: "*" }, anuncios: { leer: "*" } } } : { paid: { plane: { leer: "*" }, anuncios: { leer: "*", editar: [NORTH, CL_NORTH] }, mcp: { leer: "*" } } }),
      exceptions: state.exceptions ?? (state.registry ? {} : { [BEA]: { anuncios: { leer: [], borrar: [] } } }), invalid: state.registry ? [] : [{ user_id: BEA, app: "anuncios", action: "borrar" }],
      ...(state.herramientas ? { herramientas: [{ id: "11111111-1111-4111-8111-111111111111", nombre: "resumen-clientes", titulo: "Resumen de clientes", state: "published" }],
        herramientas_roles: { paid: { "11111111-1111-4111-8111-111111111111": true } }, herramientas_personas: {} } : {}) } });
    if (url.pathname === "/api/admin/audit") {
      const ana = { id: "00000000-0000-4000-8000-000000000001", display_name: "Ana" }, bea = { id: "00000000-0000-4000-8000-000000000002", display_name: "Bea" };
      return route.fulfill({ json: url.searchParams.get("before") === "c1"
        ? { schema_version: "oiksys.audit.v1", entries: [{ at: 1761800000000, kind: "identidad", action: "user_disabled", actor: ana, target: bea }], next: null }
        : { schema_version: "oiksys.audit.v1", next: "c1", entries: [
          { at: 1761900000000, kind: "ajuste", action: "setting_changed", actor: ana, target: null, key: "clientes.pueden_entrar", before: true, after: false },
          { at: 1761850000000, kind: "rol", action: "role_confirmed", actor: ana, target: bea, before: null, after: "admin" }] } });
    }
    if (url.pathname === "/api/admin/people") return route.fulfill({ json: { schema_version: "oiksys.people.v1", users: state.people ?? [] } });
    // The directory of Plane (module Equipo): without `state.plane`, Plane is not available, like the rest of /api/.
    if (url.pathname === "/api/equipo/v1/personas" && state.plane) return state.plane(route);
    if (url.pathname === "/api/admin/config") return route.fulfill({ json: { schema_version: "oiksys.config.v1", owner: "bff", version: 1, can_edit: true, settings: [
      { key: "administran.roles", type: "roles", label: "Quién administra", value: ["admin"], options: [{ value: "admin", label: "Administrador" }] },
      { key: "personas.incluir_clientes", type: "boolean", label: "Clientes en el directorio", value: false, group: "clientes" },
      { key: "clientes.pueden_entrar", type: "boolean", label: "Los clientes pueden entrar", value: true, group: "clientes" },
      { key: "jev.imagenes", type: "boolean", label: "Imágenes de los anuncios", value: true, group: "jev", help: "Jev ve la imagen de cada anuncio además de sus cifras. Vale desde la pasada siguiente." },
      { key: "jev.fotogramas", type: "boolean", label: "Fotogramas de los vídeos", value: false, group: "jev", help: "Jev ve fotogramas de cada vídeo. Necesita las imágenes y tiene su propio techo de gasto. Vale desde la pasada siguiente." }] } });
    // «Lectura de Jev»: the state left by the producer, or «sin datos recientes» with `state.jevViejo`.
    if (url.pathname === "/api/admin/jev") return route.fulfill({ json: state.jevViejo
      ? { schema_version: "oiksys.jev-lectura.v1", frescura_horas: 26, reciente: false, generado_en: "2026-11-03T14:35:10+01:00", estado: null }
      : { schema_version: "oiksys.jev-lectura.v1", frescura_horas: 26, reciente: true, generado_en: JEV_STATUS.generado_en, estado: JEV_STATUS } });
    // A BFF with invitations answers /api/admin/mfa; without `state.mfa`, an earlier one, which does not have
    // it.
    if (url.pathname === "/api/admin/mfa" && state.mfa) return route.fulfill({ json: { required_people: [] } });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 424, json: { error: { code: "plane_unavailable" } } });
    const asset = new URL("." + url.pathname, publicDir);
    try { return route.fulfill({ body: await readFile(asset), contentType: MIME[extname(asset.pathname)] ?? "application/octet-stream" }); }
    catch { return route.fulfill({ status: 404, body: "" }); }
  });
  return { p, state, errors };
}

test("panel: tabs and deactivations; an uncertain write leaves the block read-only until «Comprobar»", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  if (captures) await mkdir(captures, { recursive: true });

  const { p, state, errors } = await page(browser);
  await p.goto(ORIGIN + "/equipo/#altas");
  const block = p.locator("[data-accounts]");
  await block.getByRole("button", { name: "Dar de baja" }).waitFor();
  assert.equal(await p.getByRole("tab", { name: "Altas y bajas" }).getAttribute("aria-selected"), "true");
  assert.equal(await block.getByRole("button", { name: "Dar de baja" }).count(), 1, "only Bea: the owner (me) no");
  if (captures) await p.screenshot({ path: join(captures, "altas-1280-claro.png"), fullPage: true });

  // The write is cut with no answer, and the read that follows still returns the old state (it gets ahead of the
  // commit).
  state.write = route => route.abort("connectionreset");
  await block.getByRole("button", { name: "Dar de baja" }).click();
  const dialog = p.getByRole("dialog");
  assert.match(await dialog.textContent(), /se pedirá también la baja de su membresía en Plane/);
  if (captures) await p.screenshot({ path: join(captures, "altas-dialogo.png") });
  await dialog.getByRole("button", { name: "Dar de baja" }).click();
  await block.getByRole("row", { name: /Bea/ }).waitFor();
  await p.waitForFunction(() => !document.querySelector("[data-check]")?.disabled);
  assert.match(await block.locator(".adm-status[role=status]").textContent(), /No sé si se ha hecho.*Comprobar/s);
  assert.match(await block.getByRole("row", { name: /Bea/ }).textContent(), /Activa/, "the read that got ahead brings the old state");
  assert.equal(await block.getByRole("button", { name: "Dar de baja" }).count(), 0, "with the old row it cannot be repeated");
  const selects = await block.locator("select").evaluateAll(nodes => nodes.map(n => n.disabled));
  assert.equal(selects.length, 2); assert.ok(selects.every(Boolean), "nor roles changed");
  assert.equal(state.posts.length, 1);
  if (captures) await p.screenshot({ path: join(captures, "altas-incierto.png"), fullPage: true });

  // The write did finish: on checking, Bea comes out deactivated and reactivating is offered.
  state.bea = "disabled";
  await block.getByRole("button", { name: "Comprobar" }).click();
  await block.getByRole("button", { name: "Reactivar" }).waitFor();
  assert.equal(await block.getByRole("button", { name: "Comprobar" }).count(), 0);

  // A final answer does not block: result true, and the list returns with its actions.
  state.write = route => { state.bea = "active"; return route.fulfill({ json: { orden: "activar", resultado: true } }); };
  await block.getByRole("button", { name: "Reactivar" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Reactivar" }).click();
  await block.getByRole("button", { name: "Dar de baja" }).waitFor();
  assert.match(await block.locator(".adm-status[role=status]").textContent(), /Hecho y registrado/);
  assert.deepEqual(state.posts.slice(0, 2), [{ orden: "desactivar", user_id: BEA }, { orden: "activar", user_id: BEA }]);

  // Reverse order of answers: an old read that arrives late does not add its table to the new one. An uncertain write;
  // its automatic read is held back with the state «active».
  let release;
  state.hold = [() => new Promise(resolve => { release = resolve; })];
  state.write = route => route.fulfill({ status: 502, body: "" });
  await block.getByRole("button", { name: "Dar de baja" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Dar de baja" }).click();
  await block.getByRole("button", { name: "Comprobar" }).waitFor();
  assert.equal(await block.getByRole("button", { name: "Comprobar" }).isDisabled(), true, "it is not checked while the read is still going");
  // Even if another read is forced (that of the button, enabled by hand), the one held back paints nothing on arriving
  // late.
  state.bea = "disabled";
  await block.locator("[data-check]").evaluate(node => { node.disabled = false; node.click(); });
  await block.getByRole("button", { name: "Reactivar" }).waitFor();
  release(); await p.waitForTimeout(300);
  assert.equal(await block.getByRole("row", { name: /Bea/ }).count(), 1, "a single row for Bea");
  assert.equal(await block.locator("table").count(), 1);
  state.bea = "active"; state.hold = null;
  await block.getByRole("button", { name: "Reactivar" }).click();
  state.write = route => route.fulfill({ json: { orden: "activar", resultado: true } });
  await p.getByRole("dialog").getByRole("button", { name: "Reactivar" }).click();
  await block.getByRole("button", { name: "Dar de baja" }).waitFor();

  // Clients: their list and their settings, which are not repeated in Ajustes; only what changes is sent.
  await p.getByRole("tab", { name: "Clientes" }).click();
  const clientsPanel = p.locator("[data-clients]");
  await clientsPanel.getByText(/«Dar de baja» en «Altas y bajas» cierra ya las sesiones del login de /).waitFor();
  await clientsPanel.getByRole("row", { name: /Floristería Ejemplo/ }).waitFor();
  if (captures) await p.screenshot({ path: join(captures, "clientes-1280-claro.png"), fullPage: true });
  await clientsPanel.getByLabel("Los clientes pueden entrar").uncheck();
  await clientsPanel.getByRole("button", { name: "Guardar" }).click();
  await clientsPanel.getByText(/Guardado/).waitFor();
  assert.deepEqual(state.config, { version: 1, values: { "clientes.pueden_entrar": false } });
  // Saving with a lost answer: while it writes it cannot be edited; then, read-only until «Comprobar».
  let answer;
  state.configWrite = route => new Promise(resolve => { answer = () => resolve(route.fulfill({ status: 502, body: "" })); });
  await clientsPanel.getByLabel("Clientes en el directorio").check();
  await clientsPanel.getByRole("button", { name: "Guardar" }).click();
  await p.waitForFunction(() => [...document.querySelectorAll("[data-clients] input")].every(n => n.disabled));
  answer();
  await clientsPanel.getByRole("button", { name: "Comprobar" }).waitFor();
  await p.waitForFunction(() => !document.querySelector("[data-clients] button.ok-btn:not(.is-primary)")?.disabled);
  assert.match(await clientsPanel.locator(".adm-status").first().textContent(), /No sé si se ha hecho.*Comprobar/s);
  assert.ok(await clientsPanel.locator("input").evaluateAll(nodes => nodes.length === 2 && nodes.every(n => n.disabled)), "not editable until it is checked");
  assert.equal(await clientsPanel.getByRole("button", { name: "Guardar" }).isDisabled(), true);
  state.configWrite = null;
  await clientsPanel.getByRole("button", { name: "Comprobar" }).click();
  await p.waitForFunction(() => [...document.querySelectorAll("[data-clients] input")].every(n => !n.disabled));
  await p.getByRole("tab", { name: "Ajustes" }).click();
  await p.locator("[data-panel-blocks] .adm-block[data-state=ready]").waitFor();
  assert.equal(await p.locator("[data-panel-blocks]").getByText("Los clientes pueden entrar").count(), 0);
  await p.getByRole("tab", { name: "Altas y bajas" }).click();

  // Roles y secciones: only the sections of the BFF can be edited; the modules, fixed and explained.
  await p.getByRole("tab", { name: "Roles y secciones" }).click();
  const accessPanel = p.locator("[data-access]");
  await accessPanel.getByText(/tienen el acceso fijo aquí: lo decide la identidad de cada módulo/).waitFor();
  assert.equal(await accessPanel.getByLabel("Administrador, Administración").count(), 0, "a module has no selector");
  await accessPanel.getByLabel("Administrador, Inicio").selectOption("partial");
  if (captures) await p.screenshot({ path: join(captures, "acceso-1280-claro.png"), fullPage: true });
  await accessPanel.getByRole("button", { name: "Guardar" }).click();
  await accessPanel.getByText(/Alguien cambió el acceso mientras tanto/).waitFor();
  assert.deepEqual(state.access, { version: 7, changes: [{ role: "admin", section: "home", level: "partial" }] });
  assert.equal(await accessPanel.getByLabel("Administrador, Inicio").inputValue(), "full", "loaded again: it was not saved");

  // Registro: read-only, with names and labels, and «Ver más» with the cursor.
  await p.getByRole("tab", { name: "Registro" }).click();
  const auditPanel = p.locator("[data-audit]");
  await auditPanel.getByText("Ana cambió «Los clientes pueden entrar»: sí → no").waitFor();
  await auditPanel.getByText("Ana cambió el rol de Bea: sin rol → Administrador").waitFor();
  if (captures) await p.screenshot({ path: join(captures, "registro-1280-claro.png"), fullPage: true });
  await auditPanel.getByRole("button", { name: "Ver más" }).click();
  await auditPanel.getByText("Ana dio de baja a Bea").waitFor();
  assert.equal(await auditPanel.getByRole("button", { name: "Ver más" }).isHidden(), true);
  assert.equal(await auditPanel.locator("input, select, textarea").count(), 0, "nothing editable");
  await p.getByRole("tab", { name: "Altas y bajas" }).click();

  // The other tabs are still there and are changed with the keyboard.
  await p.getByRole("tab", { name: "Altas y bajas" }).focus();
  await p.keyboard.press("ArrowRight");
  assert.equal(await block.isHidden(), true);
  assert.deepEqual(errors, []);

  if (captures) for (const [width, theme] of [[390, "light"], [1280, "dark"]]) {
    const other = await page(browser, { width, theme });
    await other.p.goto(ORIGIN + "/equipo/#altas");
    await other.p.locator("[data-accounts]").getByRole("button", { name: "Dar de baja" }).waitFor();
    await other.p.screenshot({ path: join(captures, `altas-${width}-${theme === "dark" ? "oscuro" : "claro"}.png`), fullPage: true });
  }
});

test("link a login: asks for the UUID, confirms with the name and the shortened sub, and the row is rebuilt from the list", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  if (captures) await mkdir(captures, { recursive: true });

  const { p, state, errors } = await page(browser);
  state.beaSub = null;
  await p.goto(ORIGIN + "/equipo/#altas");
  const block = p.locator("[data-accounts]"), bea = block.getByRole("row", { name: /Bea/ });
  await bea.getByRole("button", { name: "Enlazar login" }).waitFor();
  assert.equal(await block.getByRole("button", { name: /Enlazar login|Retirar login/ }).count(), 1, "Ana already has a login and does not withdraw their own");
  assert.equal(await bea.getByRole("button", { name: "Dar de baja" }).count(), 0, "with no link there is no deactivation");
  if (captures) await p.screenshot({ path: join(captures, "enlazar-antes.png"), fullPage: true });

  // An email address is not valid: it does not go on and nothing is sent. Cancelling sends nothing either.
  await bea.getByRole("button", { name: "Enlazar login" }).click();
  let dialog = p.getByRole("dialog");
  assert.equal(await dialog.getByLabel("Rol opcional").count(), 0, "a BFF without invitations would ignore the role: it is not offered");
  await dialog.getByLabel(/UUID de Bea en el login/).fill("bea@ejemplo.test");
  await dialog.getByRole("button", { name: "Seguir" }).click();
  await dialog.getByRole("alert").getByText(/no es un UUID/).waitFor();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await dialog.waitFor({ state: "detached" });
  assert.equal(state.posts.length, 0);

  // A UUID with capitals and spaces: it is normalized, and the confirmation says whom and which account, shortened.
  state.write = route => { state.beaSub = BEA_SUB; return route.fulfill({ json: { orden: "enlazar", resultado: { id: BEA, created: true } } }); };
  await bea.getByRole("button", { name: "Enlazar login" }).click();
  dialog = p.getByRole("dialog");
  await dialog.getByLabel(/UUID de Bea en el login/).fill(" " + BEA_SUB.toUpperCase() + " ");
  await dialog.getByRole("button", { name: "Seguir" }).click();
  const confirm = p.getByRole("dialog");
  await confirm.getByText(/Enlazar el login de .* con Bea\. Quien entre con la cuenta 4b1c2d3e… del login entrará como Bea/).waitFor();
  assert.ok(!(await confirm.textContent()).includes(BEA_SUB), "the sub shows shortened");
  if (captures) await p.screenshot({ path: join(captures, "enlazar-confirmar.png") });
  await confirm.getByRole("button", { name: "Enlazar login" }).click();
  await bea.getByRole("button", { name: "Retirar login" }).waitFor();
  assert.match(await block.locator(".adm-status[role=status]").textContent(), /Login enlazado y registrado: Bea ya tiene login de/);
  assert.deepEqual(state.posts, [{ orden: "enlazar", issuer: ISS, subject: BEA_SUB, plane_user_id: BEA, nombre: "Bea" }]);
  assert.equal(await bea.getByRole("button", { name: "Dar de baja" }).count(), 1, "the new row comes from the list: it can already be deactivated");

  // The link is already used by another person: a clear sentence and nothing blocked.
  state.beaSub = null;
  state.write = route => route.fulfill({ status: 400, json: { error: { code: "identity_taken" } } });
  await p.reload();
  await bea.getByRole("button", { name: "Enlazar login" }).click();
  await p.getByRole("dialog").getByLabel(/UUID de Bea/).fill(BEA_SUB);
  await p.getByRole("dialog").getByRole("button", { name: "Seguir" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Enlazar login" }).click();
  await block.getByText(/Esa cuenta del login ya está enlazada con otra persona/).waitFor();
  await p.waitForFunction(() => document.querySelector("[data-accounts]").dataset.state === "ready");
  assert.equal(await bea.getByRole("button", { name: "Enlazar login" }).isEnabled(), true, "a final answer does not block");
  assert.equal(await block.getByRole("button", { name: "Comprobar" }).count(), 0);

  // No answer: it is not known; read-only until «Comprobar», and it cannot be repeated with the old row.
  state.write = route => route.abort("connectionreset");
  await bea.getByRole("button", { name: "Enlazar login" }).click();
  await p.getByRole("dialog").getByLabel(/UUID de Bea/).fill(BEA_SUB);
  await p.getByRole("dialog").getByRole("button", { name: "Seguir" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Enlazar login" }).click();
  await block.getByRole("button", { name: "Comprobar" }).waitFor();
  assert.match(await block.locator(".adm-status[role=status]").textContent(), /No sé si se ha hecho.*Comprobar/s);
  assert.equal(await block.getByRole("button", { name: /Enlazar login|Retirar login/ }).count(), 0);

  // Withdraw: the way back. If the link changed between the read and the order, the BFF does not delete (false) and it
  // is said.
  state.beaSub = BEA_SUB;
  await block.getByRole("button", { name: "Comprobar" }).click();
  state.write = route => route.fulfill({ json: { orden: "retirar", resultado: false } });
  await bea.getByRole("button", { name: "Retirar login" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Retirar login" }).click();
  await block.getByText(/No se ha retirado nada: ese login ya no estaba enlazado con Bea como se veía/).waitFor();
  // A 403 is said as it is.
  await p.waitForFunction(() => document.querySelector("[data-accounts]").dataset.state === "ready");
  state.write = route => route.fulfill({ status: 403, json: { error: { code: "forbidden" } } });
  await bea.getByRole("button", { name: "Retirar login" }).click();
  assert.match(await p.getByRole("dialog").textContent(), /Retirar el login de .* de Bea \(cuenta 4b1c2d3e…\)/);
  await p.getByRole("dialog").getByRole("button", { name: "Retirar login" }).click();
  await block.getByText(/no tienes permiso/).waitFor();
  state.write = route => { state.beaSub = null; return route.fulfill({ json: { orden: "retirar", resultado: true } }); };
  await bea.getByRole("button", { name: "Retirar login" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Retirar login" }).click();
  await bea.getByRole("button", { name: "Enlazar login" }).waitFor();
  assert.match(await block.locator(".adm-status[role=status]").textContent(), /Login retirado y registrado/);
  assert.deepEqual(state.posts.at(-1), { orden: "retirar", issuer: ISS, subject: BEA_SUB, user_id: BEA, generation: GEN });
  if (captures) await p.screenshot({ path: join(captures, "enlazar-despues.png"), fullPage: true });
  assert.deepEqual(errors, []);

  // A BFF that does not give the generation of the link: withdrawing is not offered (it would not check whom it takes
  // it from).
  state.beaSub = BEA_SUB; state.beaGen = null;
  await p.reload();
  await bea.getByText(/Activa/).waitFor();
  await p.waitForFunction(() => document.querySelector("[data-accounts]").dataset.state === "ready");
  assert.equal(await bea.getByRole("button", { name: /Retirar login|Enlazar login/ }).count(), 0);

  // Whoever does not administer does not see the button: the BFF denies them the list and the table does not come out.
  const other = await page(browser, { admin: false });
  await other.p.goto(ORIGIN + "/equipo/#altas");
  await other.p.locator("[data-accounts][data-state=error]").waitFor();
  assert.equal(await other.p.getByRole("button", { name: /Enlazar login|Retirar login/ }).count(), 0);
  assert.deepEqual(other.errors, []);
});

test("link a login with a BFF with invitations: offers the optional role and sends it with the order", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const { p, state, errors } = await page(browser);
  state.beaSub = null; state.mfa = true;
  await p.goto(ORIGIN + "/equipo/#altas");
  const block = p.locator("[data-accounts]"), bea = block.getByRole("row", { name: /Bea/ });
  await bea.getByRole("button", { name: "Enlazar login" }).click();
  const dialog = p.getByRole("dialog");
  await dialog.getByLabel(/UUID de Bea en el login/).fill(BEA_SUB);
  await dialog.getByLabel("Rol opcional").selectOption({ index: 1 });
  const role = await dialog.getByLabel("Rol opcional").inputValue();
  assert.ok(role, "there is a role to choose");
  state.write = route => { state.beaSub = BEA_SUB; return route.fulfill({ json: { orden: "enlazar", resultado: { id: BEA, created: true } } }); };
  await dialog.getByRole("button", { name: "Seguir" }).click();
  await p.getByRole("dialog").getByText(/Se confirmará también el rol/).waitFor();
  await p.getByRole("dialog").getByRole("button", { name: "Enlazar login" }).click();
  await bea.getByRole("button", { name: "Retirar login" }).waitFor();
  assert.deepEqual(state.posts, [{ orden: "enlazar", issuer: ISS, subject: BEA_SUB, plane_user_id: BEA, nombre: "Bea", role }]);
  assert.deepEqual(errors, []);
});

for (const additive of [false, true]) test(`permissions: registry picker and legacy scopes, additive session=${additive}`, { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  if (captures) await mkdir(captures, { recursive: true });
  const { p, state, errors } = await page(browser, { additive });
  await p.goto(ORIGIN + "/equipo/#permisos");
  const perm = p.locator("[data-permisos]");
  await perm.locator(".adm-perm-app").first().waitFor();
  // By role: Paid.
  await perm.getByLabel("Rol").selectOption("paid");
  assert.equal(await perm.locator("#perm-rol-anuncios-editar").inputValue(), "some");
  assert.equal(await perm.getByLabel("Óptica Nortelia").first().isChecked(), true);
  assert.equal(await perm.locator("#perm-rol-mcp-leer option").count(), 2, "the MCP is not per client: yes or no");
  await perm.locator("#perm-rol-crm-leer").selectOption("all");
  assert.equal(await perm.locator("#perm-rol-anuncios-editar-" + NORTH).isChecked(), true);
  assert.equal(await perm.locator("#perm-rol-anuncios-editar-" + CL_NORTH).isChecked(), true);
  assert.equal(await perm.locator("#perm-rol-anuncios-editar-" + CL_ARCHIVED).count(), 0);
  await perm.locator("#perm-rol-anuncios-editar-" + CL_SOUTH).check();
  // From «Nada» to «Algunos clientes»: the list stays in view and lets the first one be ticked.
  await perm.locator("#perm-rol-crm-editar").selectOption("some");
  assert.equal(await perm.locator("#perm-rol-crm-editar").inputValue(), "some");
  await perm.locator("#perm-rol-crm-editar-" + CL_NORTH).check();
  if (captures) await p.screenshot({ path: join(captures, "permisos-rol-1280-claro.png"), fullPage: true });
  // By person: Bea, with the role Paid.
  await perm.getByRole("button", { name: "Por persona" }).click();
  await perm.getByLabel("Persona").selectOption(BEA);
  await perm.getByText(/Bea · rol Paid/).waitFor();
  const read = perm.locator('[data-app="anuncios"] .adm-perm-cell').first();
  await read.getByText("Excepción").waitFor();
  await perm.getByText(/Esta excepción no se entiende y ahora deniega/).waitFor();
  const plane = perm.locator('[data-app="plane"] .adm-perm-cell').first();
  await plane.getByText("Del rol").waitFor();
  await perm.locator("#perm-persona-anuncios-leer").selectOption("inherit");
  await perm.locator("#perm-persona-anuncios-borrar").selectOption("none");
  await perm.locator("#perm-persona-mcp-leer").selectOption("none");
  if (captures) await p.screenshot({ path: join(captures, "permisos-persona-1280-claro.png"), fullPage: true });
  await perm.getByRole("button", { name: "Guardar 6 cambios" }).click();
  await perm.getByText(/Guardado y registrado/).waitFor();
  assert.deepEqual(state.permisos, { version: 4, changes: [
    { kind: "rol", role: "paid", app: "anuncios", action: "editar", clients: [NORTH, CL_NORTH, CL_SOUTH] },
    { kind: "rol", role: "paid", app: "crm", action: "leer", clients: "*" },
    { kind: "rol", role: "paid", app: "crm", action: "editar", clients: [CL_NORTH] },
    { kind: "persona", user_id: BEA, app: "anuncios", action: "leer", clients: null },
    { kind: "persona", user_id: BEA, app: "anuncios", action: "borrar", clients: [] },
    { kind: "persona", user_id: BEA, app: "mcp", action: "leer", clients: [] },
  ] });
  // Ana is an owner: they can touch their own. Their own permissions are offered as editable.
  await perm.getByLabel("Persona").selectOption(ME);
  assert.equal(await perm.locator("#perm-persona-plane-leer").isDisabled(), false);
  assert.deepEqual(errors, []);
  if (captures) for (const [width, theme, mode] of [[390, "light", "rol"], [390, "light", "persona"], [1280, "dark", "persona"]]) {
    const other = await page(browser, { width, theme });
    await other.p.goto(ORIGIN + "/equipo/#permisos");
    const block = other.p.locator("[data-permisos]");
    await block.locator(".adm-perm-app").first().waitFor();
    if (mode === "rol") await block.getByLabel("Rol").selectOption("paid");
    else { await block.getByRole("button", { name: "Por persona" }).click(); await block.getByLabel("Persona").selectOption(BEA); }
    await other.p.screenshot({ path: join(captures, `permisos-${mode}-${width}-${theme === "dark" ? "oscuro" : "claro"}.png`), fullPage: true });
    await other.p.close();
  }
});

for (const registryStatus of [403, 503]) for (const additive of [false, true])
  test(`permissions: registry ${registryStatus} blocks editing with additive session=${additive}`, { skip: !browserModule }, async t => {
    const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
    t.after(() => browser.close());
    const { p, errors } = await page(browser, { additive, registryStatus });
    await p.goto(ORIGIN + "/equipo/#permisos");
    const perm = p.locator("[data-permisos]");
    await perm.getByText("El registro de clientes no está disponible ahora.", { exact: false }).waitFor();
    assert.equal(await perm.locator(".adm-perm-grid").count(), 0);
    assert.equal(await perm.getByText("Óptica Nortelia").count(), 0);
    assert.deepEqual(errors, []);
  });

test("«Agentes conectados» arrives with the session, in its place, and the address opens it", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch(); t.after(() => browser.close());
  const { p, errors } = await page(browser, { agents: [{ id: GEN, program: "Codex", verified: false, goes_to: null, allow_delete: false, created_at: 1_800_000_000,
    last_used_at: null, connected: true, ended_at: null, ended_by: null, areas: { plane: "read", anuncios: "none", crm: "none", tableros: "none", context: "none", mcp: "read" }, person: { id: BEA, display_name: "Bea", active: true } }] });
  await p.goto(ORIGIN + "/equipo/#agentes");
  await p.locator("[data-agents]").getByText("1 agente conectado, de 1 persona.").waitFor();
  const chosen = () => p.getByRole("tab", { selected: true }).innerText();
  assert.deepEqual((await p.getByRole("tab").allInnerTexts()).slice(-3), ["Permisos", "Agentes conectados", "Registro"]);
  assert.deepEqual([await chosen(), await p.getByRole("tabpanel").count()], ["Agentes conectados", 1]);
  await p.getByRole("tab", { selected: true }).focus();
  for (const [key, tab] of [["ArrowRight", "Registro"], ["ArrowLeft", "Agentes conectados"], ["ArrowLeft", "Permisos"]]) { await p.keyboard.press(key); assert.equal(await chosen(), tab); }
  // Without the address, it does not take the place of the tab that was open.
  await p.goto("about:blank"); await p.goto(ORIGIN + "/equipo/");
  await p.getByRole("tab", { name: "Agentes conectados" }).waitFor();
  assert.equal(await chosen(), "Personas");
  assert.deepEqual(errors, []);
});

test("Plane down and nobody in OikSys: the error «No se ha podido consultar Plane» with Reintentar, not «Nadie»", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const { p, state, errors } = await page(browser, { width: 1440 });
  state.people = [];
  let calls = 0;
  state.plane = route => { calls++; return route.fulfill({ status: 424, json: { error: { code: "plane_unavailable" } } }); };
  await p.goto(ORIGIN + "/equipo/#personas");
  const block = p.locator("[data-people]");
  const box = block.locator(".ok-state.adm-error");
  await box.waitFor();
  assert.match(await box.textContent(), /No se ha podido consultar Plane/);
  assert.equal(await block.getByText("Nadie en el directorio").count(), 0);
  assert.equal(await block.locator("[data-people-load]").getAttribute("data-state"), "error");
  state.plane = route => { calls++; return route.fulfill({ json: { schema_version: "oiksys-team.personas.v1", include_clients: false, plane: { people: [
    { id: BEA, name: "Bea", role: "member", active: true }] } } }); };
  await box.getByRole("button", { name: "Reintentar" }).click();
  // Plane returns: the person who is only in Plane appears (the one that «Nadie en el directorio» would have hidden).
  await block.locator("[data-people-rows] tr[data-issue=solo_plane]").waitFor();
  assert.equal(await box.count(), 0); assert.equal(calls, 2);
  assert.deepEqual(errors, []);
});

test("Plane down (Equipo without 5xx): Personas shows those of OikSys with an error line and «Reintentar»; the rest goes on", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  if (captures) await mkdir(captures, { recursive: true });
  const users = [{ id: ME, display_name: "Ana", role: "admin", is_guest: false }, { id: BEA, display_name: "Bea", role: "paid", is_guest: false }];
  for (const width of [1440, 390]) {
    const { p, state, errors } = await page(browser, { width });
    state.people = users;
    let calls = 0;
    state.plane = route => { calls++; return route.fulfill({ status: 424, json: { error: { code: "plane_unavailable" } } }); };
    await p.goto(ORIGIN + "/equipo/#personas");
    const block = p.locator("[data-people]"), line = block.locator(".ok-alert.is-bad");
    await line.waitFor();
    assert.match(await line.textContent(), /Plane no está disponible ahora: se muestran solo las personas de (OikSys|\{marca\})/);
    assert.equal(await block.locator("[data-people-rows] tr").count(), 2, "those of OikSys stay in view");
    assert.match(await block.getByRole("row", { name: /Bea/ }).textContent(), /No disponible/);
    assert.equal(await block.locator("[data-people-note]").isHidden(), true, "a single sentence: the one of the line");
    assert.equal(await block.locator("[data-people-load]").getAttribute("data-state"), "ready");
    if (captures) await p.screenshot({ path: join(captures, `personas-plane-caido-${width}.png`), fullPage: width === 390 });

    // Retry without removing what is seen: it asks again; if Plane is still down, the line stays, without being
    // doubled.
    await line.getByRole("button", { name: "Reintentar" }).click();
    await p.waitForFunction(() => document.querySelectorAll("[data-plane-down]").length === 1 && !document.querySelector("[data-plane-down] button").disabled);
    assert.equal(calls, 2); assert.equal(await block.locator("[data-people-rows] tr").count(), 2);

    // Plane returns: the line goes and both lists are crossed.
    state.plane = route => route.fulfill({ json: { schema_version: "oiksys-team.personas.v1", include_clients: false, plane: { people: [
      { id: ME, name: "Ana", role: "admin", active: true }, { id: BEA, name: "Bea", role: "member", active: true }] } } });
    await line.getByRole("button", { name: "Reintentar" }).click();
    await line.waitFor({ state: "detached" });
    assert.equal(await block.locator("[data-people-rows] tr").count(), 2, "no repeated rows");
    assert.match(await block.getByRole("row", { name: /Bea/ }).textContent(), /Miembro/);

    // What does not depend on Plane («Roles y secciones», «Registro») goes on working with Plane down.
    state.plane = route => route.abort("connectionrefused");
    await p.getByRole("tab", { name: "Roles y secciones" }).click();
    await p.locator("[data-access]").getByText(/tienen el acceso fijo aquí/).waitFor();
    await p.getByRole("tab", { name: "Registro" }).click();
    await p.locator("[data-audit]").getByText("Ana cambió el rol de Bea: sin rol → Administrador").waitFor();
    await p.getByRole("tab", { name: "Permisos" }).click();
    await p.locator("[data-permisos] .adm-perm-app").first().waitFor();
    assert.deepEqual(errors, []);
  }
});

test("«Lectura de Jev»: notices, switches, spending and limits; with no recent data there are no figures", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  if (captures) await mkdir(captures, { recursive: true });
  const { p, state, errors } = await page(browser, { width: 1440 });
  await p.goto(ORIGIN + "/equipo/#jev");
  const jev = p.locator("[data-jev]");
  await jev.locator(".jev-table").first().waitFor();
  assert.equal(await p.getByRole("tab", { name: "Análisis de anuncios" }).getAttribute("aria-selected"), "true");
  const notices = await jev.locator(".jev-aviso").allTextContents();
  assert.match(notices[0], /sin presupuesto en 2 de 8 clientes \(budget_exhausted\)/);
  assert.ok(notices.some(a => /«Fotogramas de los vídeos» está agotado: 1,00 USD de 1,00 USD/.test(a)), notices.join(" | "));
  assert.ok(notices.some(a => /«Lectura visual, este mes» está casi agotado: quedan 2,40 USD/.test(a)), notices.join(" | "));
  assert.match(await jev.getByRole("row", { name: /Mensual general/ }).textContent(), /6,42 USD.*38,00 USD.*31,58 USD.*17 %/);
  assert.match(await jev.textContent(), /no se suben desde aquí/);
  assert.match(await jev.textContent(), /Ajustes leídos del panel\./);
  if (captures) await p.screenshot({ path: join(captures, "jev-1440-claro.png"), fullPage: true });
  // With no images there are no video frames: the box is switched off. Only what changes is saved, with the version
  // that was read.
  const images = jev.getByLabel("Imágenes de los anuncios"), frames = jev.getByLabel("Fotogramas de los vídeos");
  assert.equal(await frames.isDisabled(), false);
  await images.uncheck();
  assert.equal(await frames.isDisabled(), true);
  await jev.getByRole("button", { name: "Guardar" }).click();
  await jev.getByText("Guardado. Vale desde la pasada siguiente.").waitFor();
  assert.deepEqual(state.config, { version: 1, values: { "jev.imagenes": false } });
  assert.deepEqual(errors, []);
  for (const [width, theme, stale] of [[390, "light", false], [1440, "dark", false], [390, "dark", false], [1440, "light", true]]) {
    const other = await page(browser, { width, theme });
    other.state.jevViejo = stale;
    await other.p.goto(ORIGIN + "/equipo/#jev");
    const block = other.p.locator("[data-jev]");
    if (stale) {
      await block.getByText("Sin datos recientes del productor").waitFor();
      assert.equal(await block.locator(".jev-table").count(), 0, "never old figures");
      assert.match(await block.textContent(), /hace más de 26 horas/);
    } else await block.locator(".jev-table").first().waitFor();
    if (width === 390) {
      // The tables scroll in their box: the page does not.
      assert.equal(await other.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    if (captures) await other.p.screenshot({ path: join(captures, `jev-${stale ? "sin-datos-" : ""}${width}-${theme === "dark" ? "oscuro" : "claro"}.png`), fullPage: true });
    assert.deepEqual(other.errors, []);
    await other.p.close();
  }
  // Whoever does not administer: the BFF gives them 403 and the section shows nothing.
  const visitor = await page(browser, { admin: false });
  await visitor.p.goto(ORIGIN + "/equipo/#jev");
  await visitor.p.waitForTimeout(500);
  assert.equal(await visitor.p.locator("[data-jev] .jev-table").count(), 0);
  await visitor.p.close();
});


test("permissions: one client of forty is taken away with one tick, and each application says what the list does not let through", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const { p, state, errors } = await page(browser);
  state.registry = Array.from({ length: 40 }, (_, n) => ({ id: "cl_" + String(n + 10).padStart(26, "0"), name: "Tienda " + (n + 10), state: "active", plane_history: [] }));
  const all = state.registry.map(client => client.id), [bakery] = all;
  await p.goto(ORIGIN + "/equipo/#permisos");
  const perm = p.locator("[data-permisos]");
  await perm.locator(".adm-perm-app").first().waitFor();
  assert.equal(await perm.locator(".adm-perm-app").first().getAttribute("data-app"), "clientes", "the limit goes before what it limits");
  await perm.getByRole("button", { name: "Por persona" }).click();
  await perm.getByLabel("Persona").selectOption(BEA);
  await perm.locator("#perm-persona-clientes-leer").selectOption("some");
  assert.equal(await perm.locator("[data-app=clientes] input:checked").count(), 40, "it starts with what the person has now");
  await perm.getByText(/no entran solos/).waitFor();
  await perm.locator("#perm-persona-clientes-leer-" + bakery).uncheck();
  await perm.locator("[data-app=anuncios]").getByText("Solo los 39 clientes de «Clientes».").waitFor();
  // An application given for the client that is not in the list: said there, and at that moment.
  await perm.locator("#perm-persona-crm-leer").selectOption("some");
  await perm.locator("#perm-persona-crm-leer-" + bakery).check();
  await perm.locator("[data-app=crm]").getByText("Aquí no vale para Tienda 10: no está en «Clientes».").waitFor();
  if (captures) await p.screenshot({ path: join(captures, "permisos-limite-1280-claro.png"), fullPage: true });
  await perm.locator("#perm-persona-crm-leer-" + bakery).uncheck();
  await perm.locator("#perm-persona-crm-leer").selectOption("inherit");
  await perm.getByRole("button", { name: "Guardar 1 cambio" }).click();
  await perm.getByText(/Guardado y registrado/).waitFor();
  assert.deepEqual(state.permisos, { version: 4, changes: [{ kind: "persona", user_id: BEA, app: "clientes", action: "leer", clients: all.slice(1) }] });
  assert.deepEqual(errors, []);
});

for (const [width, theme, count] of [[1280, "light", 20], [390, "light", 20], [390, "dark", 1]]) test(`permissions: names who has a client outside their list, and who a change of the role does not reach (${count} at ${width}, ${theme})`, { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const { p, state, errors } = await page(browser, { width, theme, phone: width < 500 });
  state.registry = Array.from({ length: 40 }, (_, n) => ({ id: "cl_" + String(n + 10).padStart(26, "0"), name: ["Panadería Calamiga", "Taller Roble", "Hostal Las Balconadas"][n] ?? "Tienda " + (n + 10), state: "active", plane_history: [] }));
  const all = state.registry.map(client => client.id), short = all.slice(0, 3), ids = Array.from({ length: count - 1 }, (_, n) => "00000000-0000-4000-8000-1" + String(n).padStart(11, "0"));
  state.team = [...ids.map((id, n) => ({ id, display_name: ["Marta Ruiz", "José Antonio Fernández de la Vega", "Sol Taller"][n] ?? "Persona " + n, role: "paid", is_owner: false, is_guest: false })),
    { id: "00000000-0000-4000-8000-200000000000", display_name: "Sin lista propia", role: "paid", is_owner: false, is_guest: false }];
  state.templates = { admin: { clientes: { leer: short }, crm: { leer: [all[7]] } }, paid: { clientes: { leer: "*" }, anuncios: { leer: "*" } } };
  state.exceptions = Object.fromEntries([BEA, ...ids].map((id, n) => [id, { clientes: { leer: short }, crm: { leer: [all[0], all[30], ...(n ? [] : all.slice(20, 25))] }, tableros: { leer: [all[1]] } }]));
  await p.goto(ORIGIN + "/equipo/#permisos");
  const perm = p.locator("[data-permisos]"), above = perm.locator("div > .adm-perm-told").first(), shot = async name => { if (captures) await p.screenshot({ path: join(captures, `permisos-${name}-${count}-${width}-${theme}.png`), fullPage: true }); };
  const fits = async () => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "nothing moves sideways");
  await above.getByText(`1 rol y ${count === 1 ? "1 persona" : count + " personas"} tienen en una aplicación algún cliente que no está en su lista «Clientes», y ahí no lo ven. Si se les quitó a propósito, está bien así. Si deben verlo, márcalo en su lista.`).waitFor();
  await shot("arriba"); await fits();
  // Twenty are not read in a sentence: they open apart. One or two are there.
  if (count > 5) { assert.equal(await above.getByRole("button").count(), 0); await above.getByText(`Ver quiénes son (${count + 1})`).click(); }
  assert.equal(await above.getByRole("button").count(), count + 1);
  assert.deepEqual(await above.locator("li").filter({ hasText: /Rol|Bea/ }).allInnerTexts().then(texts => texts.map(text => text.replace(/\s+/g, " "))), ["Rol Administrador Tienda 17, en CRM", "Bea Tienda 40, Tienda 30 y 4 más, en CRM"]);
  await shot("arriba-abierto"); await fits();
  await above.getByRole("button", { name: "Bea" }).click();
  assert.deepEqual([await perm.getByLabel("Persona").inputValue(), await p.evaluate(() => document.activeElement.id)], [BEA, "perm-persona-clientes-leer"], "it leads to her list");
  // The list of the role is about to change: before saving, who keeps their own.
  await perm.getByRole("button", { name: "Por rol" }).click();
  await perm.getByLabel("Rol").selectOption("paid");
  const told = perm.locator("[data-app=clientes] .adm-perm-told");
  assert.equal(await told.count(), 0, "nothing changes yet");
  await perm.locator("#perm-rol-clientes-leer").selectOption("some");
  await perm.locator("#perm-rol-clientes-leer-" + all[0]).uncheck();
  await told.getByText(count === 1 ? "Este cambio no llega a 1 persona con este rol: tiene su propia lista y se queda como está. Si también es para ella, cambia la suya."
    : `Este cambio no llega a ${count} personas con este rol: tienen su propia lista y se quedan como están. Si también es para ellas, cambia la de cada una.`).waitFor();
  if (count > 5) await told.getByText(`Ver quiénes son (${count})`).click();
  assert.equal(await told.getByRole("button").count(), count, "and not who has the one of the role");
  await shot("rol"); await fits();
  await told.getByRole("button", { name: "Bea" }).click();
  await perm.locator("#perm-persona-clientes-leer-" + all[0]).uncheck();
  await perm.getByRole("button", { name: "Guardar 2 cambios" }).click();
  await perm.getByText(/Guardado y registrado/).waitFor();
  assert.deepEqual(state.permisos.changes.map(change => [change.kind, change.app, change.clients.length]), [["rol", "clientes", 39], ["persona", "clientes", 2]]);
  assert.deepEqual(errors, []);
});

test("permissions: gives and revokes the use of a tool in the current screen", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const { p, state, errors } = await page(browser); state.herramientas = true;
  await p.goto(ORIGIN + "/equipo/#permisos");
  const perm = p.locator("[data-permisos]");
  await perm.getByLabel("Rol").selectOption("paid");
  const roleSelect = perm.locator("#perm-rol-herramienta-11111111-1111-4111-8111-111111111111");
  assert.equal(await roleSelect.inputValue(), "yes"); await roleSelect.selectOption("no");
  await perm.getByRole("button", { name: "Por persona" }).click();
  await perm.getByLabel("Persona").selectOption(BEA);
  await perm.getByRole("heading", { name: "Herramientas" }).waitFor();
  const personSelect = perm.locator("#perm-persona-herramienta-11111111-1111-4111-8111-111111111111");
  assert.equal(await personSelect.inputValue(), "inherit"); await personSelect.selectOption("yes");
  await perm.getByRole("button", { name: "Guardar 2 cambios" }).click();
  await perm.getByText(/Guardado y registrado/).waitFor();
  assert.deepEqual(state.permisos, { version:4, changes:[
    { kind:"rol", role:"paid", herramienta:"11111111-1111-4111-8111-111111111111", action:"usar", permitido:null },
    { kind:"persona", user_id:BEA, herramienta:"11111111-1111-4111-8111-111111111111", action:"usar", permitido:true },
  ] });
  assert.deepEqual(errors, []);
});

test('deactivation: Plane pending stays visible and is retried with confirmation', { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true }); t.after(() => browser.close());
  const { p, state, errors } = await page(browser);
  state.planeResult = 'rechazada';
  state.people = [{ id: BEA, display_name: 'Bea', role: 'paid', is_guest: false }];
  state.write = route => { state.bea = 'disabled'; return route.fulfill({ json: { orden: 'desactivar', resultado: true } }); };
  await p.goto(ORIGIN + '/equipo/#altas');
  const block = p.locator('[data-accounts]');
  await block.getByRole('button', { name: 'Dar de baja' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Dar de baja' }).click();
  await block.getByText(/Plane queda pendiente/).first().waitFor();
  assert.equal(state.bea, 'disabled');
  await p.getByRole('tab', { name: 'Personas' }).click();
  const row = p.locator('[data-people]').getByRole('row', { name: /Bea/ });
  await row.getByText(/Plane queda pendiente/).waitFor();
  await row.getByRole('button', { name: 'Reintentar' }).click();
  assert.equal(await p.getByRole('tab', { name: 'Altas y bajas' }).getAttribute('aria-selected'), 'true');
  state.planeResult = 'hecha';
  await block.getByRole('button', { name: 'Reintentar' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Reintentar' }).click();
  await block.getByText(/comprobada en Plane/).first().waitFor();
  assert.deepEqual(errors, []);
});


test("reactivation during the deactivation: Personas guides the recovery and lets it be checked", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true }); t.after(() => browser.close());
  const { p, state, errors } = await page(browser);
  state.people = [{ id: BEA, display_name: "Bea", role: "paid", is_guest: false }];
  state.bajas = [{ id: "99999999-9999-4999-8999-999999999999", persona: BEA, actor: ME, estado: "reactivada", resultado: "recuperar_plane" }];
  await p.goto(ORIGIN + "/equipo/");
  await p.getByRole("tab", { name: "Personas" }).click();
  const row = p.locator("[data-people]").getByRole("row", { name: /Bea/ });
  await row.getByText(/recupera su membresía en Plane/).waitFor();
  assert.equal(await row.getByRole("link", { name: "Recuperar en Plane" }).getAttribute("href"), "https://plane.oiksys.example/");
  await row.getByRole("button", { name: "Comprobar recuperación" }).click();
  const accounts = p.locator("[data-accounts]");
  await accounts.getByRole("button", { name: "Comprobar" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Comprobar" }).click();
  await accounts.getByText(/Recuperación de Plane comprobada/).first().waitFor();
  assert.equal(state.lastBajaOperation, "recuperada");
  assert.deepEqual(errors, []);
});


test("a later read pending: Personas does not hide the check of the deactivation already sent", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true }); t.after(() => browser.close());
  const { p, state, errors } = await page(browser);
  state.people = [{ id: BEA, display_name: "Bea", role: "paid", is_guest: false }];
  state.bajas = [{ id: "99999999-9999-4999-8999-999999999999", persona: BEA, actor: ME, estado: "verificar_bff", resultado: "deactivated" }];
  await p.goto(ORIGIN + "/equipo/");
  await p.getByRole("tab", { name: "Personas" }).click();
  const row = p.locator("[data-people]").getByRole("row", { name: /Bea/ });
  await row.getByText(/falta comprobar el estado de la persona/).waitFor();
  await row.getByRole("button", { name: "Reintentar" }).click();
  await p.locator("[data-accounts]").getByRole("button", { name: "Comprobar" }).waitFor();
  assert.deepEqual(errors, []);
});


test("a pending recovery does not block another deactivation and both stay visible", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true }); t.after(() => browser.close());
  const { p, state, errors } = await page(browser);
  state.people = [{ id: BEA, display_name: "Bea", role: "paid", is_guest: false }];
  state.bajas = [{ id: "99999999-9999-4999-8999-999999999999", persona: BEA, actor: ME, estado: "reactivada", resultado: "recuperar_plane" }];
  state.planeResult = "rechazada";
  state.write = route => { state.bea = "disabled"; return route.fulfill({ json: { orden: "desactivar", resultado: true } }); };
  await p.goto(ORIGIN + "/equipo/#altas");
  const accounts = p.locator("[data-accounts]");
  await accounts.getByRole("button", { name: "Dar de baja" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Dar de baja" }).click();
  await accounts.getByText(/Plane queda pendiente/).first().waitFor();
  assert.deepEqual(state.bajas.map(row => row.estado), ["reactivada", "rechazada"]);
  await p.getByRole("tab", { name: "Personas" }).click();
  const row = p.locator("[data-people]").getByRole("row", { name: /Bea/ });
  await row.getByText(/recupera su membresía en Plane/).waitFor();
  await row.getByText(/Plane queda pendiente/).waitFor();
  assert.deepEqual(errors, []);
});
