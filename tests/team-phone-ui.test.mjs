// Administración on the phone: the tabs of the panel are the frame's (.ok-tabs), on one line that scrolls with
// its thin bar, at 390 and 768, in light and dark; in Personas, the table scrolls in its box with the name fixed. The
// page is «A page of a module» of the frame: the built shell serves /_frame/v1/,
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { emptyProfile } from "../public/profile-model.js";
import { measureOverflow } from "../test-support/phone-overflow.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const web = new URL("../modulos/equipo/web/", import.meta.url);
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, ME = id(1);
const user = { id: ME, display_name: "Marta Gil", role: "admin", is_owner: true, is_guest: false, can_manage_roles: true, projects: [] };
// Long names and mismatches: at 390 the table of Personas does not fit and «Desajuste» is out of view.
const names = ["Marta Gil", "Sergio Navarro Fernández", "Paula Ferrer de la Torre", "Inmaculada Concepción Ruiz", "Bea Martín"];
const oiksys = names.slice(0, 4).map((name, i) => ({ id: id(i + 1), display_name: name }));
const plane = [
  ...names.slice(0, 2).map((name, i) => ({ id: id(i + 1), display_name: name, role: i ? "member" : "admin", active: true })),
  { id: id(3), display_name: names[2], role: "member", active: false }, { id: id(5), display_name: names[4], role: "member", active: true }];
const API = {
  "/api/admin/people": { schema_version: "oiksys.people.v1", users: oiksys },
  "/api/equipo/v1/personas": { schema_version: "oiksys-team.personas.v1", include_clients: false, plane: { people: plane } },
  "/api/admin/roles": { users: oiksys.map((u, i) => ({ ...u, role: i ? "paid" : "admin", is_owner: !i, is_guest: false })) },
  "/api/admin/invitations": { invitations: [] },
  "/api/admin/mfa": { required_people: [] },
  "/api/admin/identities": { identities: oiksys.map(u => ({ id: u.id, status: "active", issuer: "https://login.oiksys.test/o/oiksys/", subject: u.id })) },
  "/api/admin/client-registry": { schema_version: "oiksys.client-registry.v1", clients: [] },
  "/api/admin/clients": { schema_version: "oiksys.clients.v1", clients: [{ id: id(0xa1), display_name: "Concesionario Norte" }] },
  "/api/admin/access": { schema_version: "oiksys.access.v1", version: 7, sections: [{ id: "home", label: "Inicio", editable: true }, { id: "administration", label: "Administración", editable: false }],
    roles: [{ id: "admin", label: "Administrador" }, { id: "paid", label: "Paid Media" }], access: { admin: { home: "full", administration: "full" }, paid: { home: "full", administration: "none" } } },
  "/api/admin/permisos": { schema_version: "oiksys.permisos.v1", version: 4,
    apps: [{ id: "plane", label: "Plane", por_cliente: true }, { id: "anuncios", label: "Anuncios", por_cliente: true }, { id: "mcp", label: "Agentes (MCP)", por_cliente: false }],
    actions: ["leer", "editar", "borrar"], roles: [{ id: "admin", label: "Administrador" }, { id: "paid", label: "Paid Media" }],
    templates: { paid: { plane: { leer: "*" }, anuncios: { leer: "*" }, mcp: { leer: "*" } } }, exceptions: {}, invalid: [] },
  "/api/admin/audit": { schema_version: "oiksys.audit.v1", next: null, entries: [] },
  "/api/admin/config": { schema_version: "oiksys.config.v1", owner: "bff", version: 1, can_edit: true, settings: [
    { key: "administran.roles", type: "roles", label: "Quién administra", value: ["admin"], options: [{ value: "admin", label: "Administrador" }] }] },
};

async function setup(t) {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "equipo-movil-");
  await build(directory);
  const server = createPortalServer({ dist: directory }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  return async function open(path, { width, height, theme = "light" }) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme, reducedMotion: "reduce" }), errors = [];
    page.on("pageerror", e => errors.push(e.message)); page.setDefaultTimeout(30_000);
    await page.addInitScript(th => { try { localStorage.setItem("theme", th); localStorage.setItem("oiksys:ha-entrado", "1"); } catch {} }, theme);
    await page.route(origin + "/**", async route => {
      const p = new URL(route.request().url()).pathname;
      if (p.startsWith("/equipo/")) return route.fulfill({ body: await readFile(new URL(p.slice("/equipo/".length) || "index.html", web)), contentType: MIME[extname(p) || ".html"] });
      if (p === "/auth/session") return route.fulfill({ json: { authenticated: true, workspace: { slug: "demo" }, csrf_token: "c", user } });
      if (p === "/api/profile") return route.fulfill({ json: { csrf_token: "c", profile: { ...emptyProfile(), status: "complete", theme } } });
      if (API[p]) return route.fulfill({ json: API[p] });
      if (p.startsWith("/api/")) return route.fulfill({ status: 503, json: { error: { code: "unavailable" } } });
      return route.continue();
    });
    await page.goto(origin + path);
    await page.evaluate(() => document.fonts.ready);
    return { page, errors };
  };
}

test("«Altas y bajas»: whoever changes a role on a phone sees «Confirmar» without moving the table", { skip: !browserModule, timeout: 120_000 }, async t => {
  const open = await setup(t), { page, errors } = await open("/equipo/#altas", { width: 390, height: 844 });
  await page.getByLabel("Rol de Sergio Navarro Fernández").selectOption("admin");
  const seen = await page.locator(".adm-role .ok-btn:enabled").evaluate(button => {
    const box = button.closest(".ok-table-wrap").getBoundingClientRect(), own = button.getBoundingClientRect();
    return own.left >= box.left && own.right <= box.right;
  });
  assert.equal(seen, true);
  assert.deepEqual(errors, []);
});

test("Invitations: inviting saves name, address and role and shows the pending sending", { skip: !browserModule, timeout: 120_000 }, async t => {
  const open = await setup(t), { page, errors } = await open("/equipo/#altas", { width: 390, height: 844 });
  let saved = null;
  await page.route("**/api/admin/invitations", async route => {
    if (route.request().method() === "POST") {
      saved = route.request().postDataJSON();
      return route.fulfill({ status: 202, json: { id: id(9) } });
    }
    return route.fulfill({ json: { invitations: saved ? [{ id: id(9), name: saved.nombre, email: saved.correo, role: saved.role, state: "pending" }] : [] } });
  });
  await page.reload();
  const accounts = page.locator("[data-accounts]");
  await accounts.getByLabel("Nombre", { exact: true }).fill("Ana de prueba");
  await accounts.getByLabel("Correo", { exact: true }).fill("ANA@example.test");
  await accounts.getByLabel("Rol de la invitación", { exact: true }).selectOption("paid");
  await accounts.getByRole("button", { name: "Invitar", exact: true }).click();
  await accounts.getByText("Ana de prueba · ana@example.test · Pendiente de envío").waitFor();
  assert.deepEqual(saved, { nombre: "Ana de prueba", correo: "ana@example.test", role: "paid" });
  assert.deepEqual(errors, []);
});

// The list of tabs: if it does not fit, it scrolls; the chosen one is seen whole.
const tabState = page => page.locator("[data-adm-tabs]").evaluate(list => {
  const box = list.getBoundingClientRect(), chosen = list.querySelector('[aria-selected="true"]').getBoundingClientRect();
  return { ox: list.matches(".ok-tabs") && [...list.children].every(c => c.matches("button.ok-tab[role=tab]")), count: list.children.length,
    overflows: list.scrollWidth > list.clientWidth + 1,
    selectedInView: chosen.left >= box.left - 0.5 && chosen.right <= box.right + 0.5, overflowX: getComputedStyle(list).overflowX };
});

test("Administración on the phone: the 9 tabs on one line that scrolls, in Personas and Permisos, at 390 and 768, light and dark", { skip: !browserModule, timeout: 300_000 }, async t => {
  const open = await setup(t);
  for (const [width, height] of [[390, 844], [768, 1024]]) for (const theme of ["light", "dark"]) for (const [vista, path, ready] of [
    ["Personas", "/equipo/", "[data-people-table]:not([hidden])"], ["Permisos", "/equipo/#permisos", ".adm-perm-grid"]]) {
    const at = `${vista} ${width} ${theme}`, { page, errors } = await open(path, { width, height, theme });
    await page.locator(ready).waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.getByRole("tab", { selected: true }).textContent(), vista, `${at}: chosen tab`);
    const m = await page.evaluate(measureOverflow);
    assert.ok(m.pageWidth <= width, `${at}: the page measures ${m.pageWidth}px of width`);
    assert.deepEqual(m.outside, [], `${at}: it goes out on the right`);
    assert.deepEqual(m.wrapped, [], `${at}: tabs on several lines`);
    const s = await tabState(page);
    assert.ok(s.ox, `${at}: .ok-tabs with .ok-tab buttons of role=tab`); assert.equal(s.count, 9, at);
    assert.equal(s.overflowX, "auto", `${at}: the list scrolls`);
    if (width === 390) assert.ok(s.overflows, `${at}: at 390 they do not fit and scroll`);
    assert.ok(s.selectedInView, `${at}: the chosen tab, whole in view`);
    if (vista === "Personas" && width === 390) {
      // The table scrolls inside its box; on taking it to the end, «Desajuste» is seen and the name stays fixed.
      const wrap = page.locator("[data-people-table]");
      const t1 = await wrap.evaluate(w => { const before = w.scrollWidth > w.clientWidth; w.scrollLeft = w.scrollWidth;
        const box = w.getBoundingClientRect(), last = w.querySelector("thead th:last-child").getBoundingClientRect(), name = w.querySelector("tbody th").getBoundingClientRect();
        // The frame's table box keeps a gutter on each side for the focus ring (frame.css: its side padding is the
        // ring's width plus its 2 px offset): a sticky cell rests on that padding edge, not on the box's border.
        const cs = getComputedStyle(w), ring = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ok-focus-w"));
        return { before, scrolled: w.scrollLeft > 0, lastIn: last.right <= box.right + 0.5, nameLeft: name.left - box.left,
          gutter: parseFloat(cs.paddingLeft), ring }; });
      assert.ok(t1.before && t1.scrolled, `${at}: the table scrolls in its box`);
      assert.ok(t1.lastIn, `${at}: «Desajuste» in view at the end`);
      assert.ok(t1.ring > 0 && Math.abs(t1.gutter - (t1.ring + 2)) <= 0.5, `${at}: the margin of the box is that of the focus ring (${t1.gutter} px, ring ${t1.ring} px)`);
      assert.ok(Math.abs(t1.nameLeft - t1.gutter) <= 2, `${at}: the name stays fixed on the left, after the margin of the ring (${t1.nameLeft} de ${t1.gutter})`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width, `${at}: the page does not scroll`);
    }
    assert.deepEqual(errors, [], at); await page.close();
  }
});

test("Administración 390: with the keyboard, arrows, Home and End change tab, with visible focus and the tab in view", { skip: !browserModule, timeout: 120_000 }, async t => {
  const open = await setup(t);
  const { page, errors } = await open("/equipo/", { width: 390, height: 844 });
  await page.locator("[data-people-table]:not([hidden])").waitFor();
  const focus = () => page.evaluate(() => { const a = document.activeElement, cs = getComputedStyle(a);
    return { label: a.textContent, selected: a.getAttribute("aria-selected"), visible: a.matches(":focus-visible"), outline: `${cs.outlineStyle} ${cs.outlineWidth}`, hash: location.hash }; });
  // The ring is the frame's: its width is the token's (--ok-focus-w), read from the page instead of written here.
  const ring = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ok-focus-w").trim());
  assert.match(ring, /^[2-9]px$/, `the frame gives the width of the focus, 2 px or more (${ring})`);
  await page.keyboard.press("Tab");
  for (let i = 0; i < 20 && (await focus()).label !== "Personas"; i++) await page.keyboard.press("Tab");
  assert.deepEqual(await focus(), { label: "Personas", selected: "true", visible: true, outline: `solid ${ring}`, hash: "" }, "the tab is reached with Tab");
  for (const [key, label, hash] of [["End", "Registro", "#registro"], ["Home", "Personas", "#personas"], ["ArrowLeft", "Registro", "#registro"], ["ArrowLeft", "Permisos", "#permisos"], ["ArrowRight", "Registro", "#registro"]]) {
    await page.keyboard.press(key);
    assert.deepEqual(await focus(), { label, selected: "true", visible: true, outline: `solid ${ring}`, hash }, key);
    assert.ok((await tabState(page)).selectedInView, `${key}: «${label}» whole in view`);
    assert.equal(await page.locator(`#panel-${hash.slice(1)}, [aria-labelledby="tab-${hash.slice(1)}"]`).first().isVisible(), true, `${key}: its panel`);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []); await page.close();

  // On opening the last one by the URL, the list is already scrolled to it (what comes before stays on the left).
  const deep = await open("/equipo/#registro", { width: 390, height: 844 });
  await deep.page.locator(".adm-audit").waitFor(); await deep.page.waitForTimeout(300);
  assert.ok((await tabState(deep.page)).selectedInView, "#registro: in view on loading");
  assert.ok(await deep.page.locator("[data-adm-tabs]").evaluate(l => l.scrollLeft > 0), "#registro: the list, scrolled to it");
  assert.deepEqual(deep.errors, []); await deep.page.close();
});
