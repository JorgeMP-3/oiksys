// States (#614): with the answers delayed by a double, Inicio, Administración, Aplicaciones and Guías move nothing on
// loading. The browser measures the CLS (PerformanceObserver, «layout-shift») and it has to be 0, with data, empty and
// error, at 1440 and at 390, and with the blocks answering in one order and in the reverse. What moves when the page
// itself arrives in pieces is another matter, not measured here: docs/next-steps.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { holdFirstPaint, wholePage } from "../test-support/whole-page.mjs";
import { emptyProfile } from "../public/profile-model.js";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const equipo = new URL("../modulos/equipo/web/", import.meta.url);
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, ME = id(1), SERGIO = id(2);
const user = { id: ME, display_name: "Marta Gil", role: "admin", is_owner: true, is_guest: false, can_manage_roles: true, projects: [] };
const espera = ms => new Promise(resolve => setTimeout(resolve, ms));

// What each answer takes, in ms. In reverse order, the blocks arrive the other way round (the session and the profile,
// the same).
const RETRASO = { session: 300, profile: 450, notices: 700, plan: 900, today: 500, inbox: 1100, notifications: 1300, roles: 700, totals: 800, clients: 600, issues: 1500, admin: 700 };
const retraso = (key, inverso) => key === "session" || key === "profile" ? RETRASO[key] : inverso ? 1800 - RETRASO[key] : RETRASO[key];

const pieza = (key, name) => ({ id: id(3), key, name, href: `/ejemplo/browse/${key}/` });
const proyecto = { id: id(160), name: "Grupo Ejemplo", identifier: "EJEMPLO" };
const DATOS = {
  plan: { schema_version: "nexo-plan.v1", state: "available", more: false, sources: { hoy: { state: "available" }, jev: { state: "available" } }, items: [
    { id: "p1", rank: 1, title: "Subir las piezas aprobadas de Grupo Ejemplo a Meta", reason: "Aprobadas ayer por Estudio; la campaña empieza el lunes", urgent: true, scope: "personal", date: "2026-11-03", source: { section: "hoy" }, href: "/ejemplo/browse/PLN-2231/" },
    { id: "p2", rank: 2, title: "Pausar «Financiación al 0 %» de Talleres Ejemplo", reason: "Jev: 62 % más caro que la media de la cuenta durante 6 días", urgent: true, scope: "personal", date: "2026-11-03", source: { section: "jev" }, href: "/ejemplo/browse/PLN-2244/" },
    { id: "p3", rank: 3, title: "Revisar el presupuesto de noviembre con Cuentas", reason: "Autodemo ha gastado el 91 % del presupuesto de octubre", urgent: false, scope: "shared", date: "2026-11-04", source: { section: "hoy" }, href: "/ejemplo/browse/PLN-2240/" }] },
  notices: { schema_version: "nexo-avisos.v1", workspace_slug: "ejemplo", inbox: { count: 2, more: false }, to_review: { count: 4, more: false }, alerts: { count: 3, more: false }, offer_alerts: { count: 1, more: false }, ready_to_publish: { count: 3, more: false } },
  notifications: { schema_version: "nexo-notificaciones.v1", workspace_slug: "ejemplo", href: "/ejemplo/notifications/", unread: { total: 2, mentions: 1 }, items: [
    { id: "n1", kind: "mention", verb: "updated", value: null, actor: { id: "a1", display_name: "Paula Ferrer" }, work_item: pieza("EST-602", "Neumáticos de invierno · Lona exposición"), project: proyecto, created_at: "2026-11-03T08:40:00Z", read: false },
    { id: "n2", kind: "state", verb: "updated", value: "Aprobado", actor: { id: "a2", display_name: "Sergio Navarro" }, work_item: pieza("PLN-2231", "Piezas de noviembre"), project: proyecto, created_at: "2026-11-03T07:55:00Z", read: false }] },
  today: { today: { items: [{ name: "Subir las piezas aprobadas de Grupo Ejemplo a Meta", date: "2026-11-03", href: "/ejemplo/browse/PLN-2231/" }, { name: "Revisar el presupuesto de noviembre · Autodemo", date: "2026-11-04", href: "/ejemplo/browse/PLN-2240/" }], total: 2, error: null } },
  inbox: { schema_version: "nexo-recepcion.v1", total: 2, next_cursor: { items: null }, items: [
    { id: "i1", channel: "email", received_at: "2026-11-03T07:30:00+00:00", title: "Coches Demo: campaña de revisión de invierno", project: { id: "x", name: "Recepción" }, unassigned: true, href: "/ejemplo/intake/" },
    { id: "i2", channel: "whatsapp", received_at: "2026-11-02T18:02:00+00:00", title: "Autodemo: stock nuevo para anuncios VO", project: { id: "x", name: "Recepción" }, unassigned: true, href: "/ejemplo/intake/" }] },
};
const VACIO = {
  plan: { ...DATOS.plan, sources: {}, items: [] }, notices: { schema_version: "nexo-avisos.v1", workspace_slug: "ejemplo" },
  notifications: { ...DATOS.notifications, unread: { total: 0, mentions: 0 }, items: [] },
  today: { today: { items: [], total: 0, error: null } }, inbox: { schema_version: "nexo-recepcion.v1", total: 0, next_cursor: { items: null }, items: [] },
};
const clientes = Array.from({ length: 7 }, (_, i) => ({ id: id(500 + i), name: `Cliente ${i + 1} (sintético)`, wall_enabled: true }));
const totales = i => ({ schema: "oiksys-ads.totals.v1", client_id: id(500 + i), periods: [], groups: [{ currency: "EUR", definition_id: "meta-leads-7d-click", data_origin: "meta", account_ids: [],
  current: { spend: (4200 * (i + 1)).toFixed(2), leads: 310 * (i + 1), cpl: (4200 / 310).toFixed(2) }, previous: { spend: (3900 * (i + 1)).toFixed(2), leads: 280 * (i + 1) }, change: { leads_percent: "10.71" } }] });
const ADMIN = {
  "/api/admin/roles": { users: [{ id: ME, display_name: "Marta Gil", role: "admin", is_owner: true, is_guest: false }, { id: SERGIO, display_name: "Sergio Navarro", role: "paid", is_owner: false, is_guest: false }] },
  "/api/admin/people": { schema_version: "oiksys.people.v1", users: [{ id: ME, display_name: "Marta Gil" }, { id: SERGIO, display_name: "Sergio Navarro" }] },
  "/api/equipo/v1/personas": { schema_version: "oiksys-team.personas.v1", include_clients: false, plane: { people: [
    { id: ME, display_name: "Marta Gil", role: "admin", active: true }, { id: SERGIO, display_name: "Sergio Navarro", role: "member", active: true }, { id: id(4), display_name: "Paula Ferrer", role: "member", active: false }] } },
  "/api/admin/config": { schema_version: "oiksys.config.v1", owner: "bff", version: 1, can_edit: true, settings: [
    { key: "administran.roles", type: "roles", label: "Quién administra", value: ["admin"], options: [{ value: "admin", label: "Administrador" }, { value: "management", label: "Gerencia" }] }] },
  "/api/admin/invitations": { invitations: [] }, "/api/admin/mfa": { required_people: [] },
};
const ADMIN_VACIO = { ...ADMIN, "/api/admin/people": { ...ADMIN["/api/admin/people"], users: [] }, "/api/equipo/v1/personas": { ...ADMIN["/api/equipo/v1/personas"], plane: { people: [] } } };

// The double: everything from outside is cut; the APIs answer late, with data, empty or with 503.
async function doble(context, origin, estado, inverso, painted) {
  const fallo = { status: 503, json: { error: { code: "unavailable" } } };
  await context.route("**/*", async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (path === "/whole-page.js") return route.fallback();
    // Every delay counts from the first paint: an answer that arrived before it would move nothing that is seen.
    if (path === "/auth/session" || path.startsWith("/api/")) await painted;
    if (path === "/auth/session") {
      await espera(retraso("session"));
      return route.fulfill({ json: { authenticated: true, workspace: { slug: "ejemplo" }, csrf_token: "synthetic", user } });
    }
    if (path === "/api/profile") { await espera(retraso("profile")); return route.fulfill({ json: { profile: { ...emptyProfile(), status: "complete" }, csrf_token: "synthetic" } }); }
    if (path.startsWith("/api/sections/")) {
      const key = path.split("/").pop(); await espera(retraso(key, inverso) || 500);
      const value = (estado === "vacio" ? VACIO : DATOS)[key];
      return estado === "error" || !value ? route.fulfill(fallo) : route.fulfill({ json: value });
    }
    if (path.startsWith("/api/anuncios/")) {
      const totals = path.endsWith("/totals"); await espera(retraso(totals ? "totals" : "clients", inverso));
      if (estado === "error") return route.fulfill(fallo);
      if (!totals) return route.fulfill({ json: { clients: estado === "vacio" ? [] : clientes } });
      return route.fulfill({ json: totales(Number(path.split("/").at(-2).slice(-3)) - 500) });
    }
    if (path.startsWith("/api/admin/") || path.startsWith("/api/equipo/")) {
      await espera(retraso(path === "/api/admin/roles" ? "roles" : "admin", inverso));
      const value = (estado === "vacio" ? ADMIN_VACIO : ADMIN)[path];
      return estado === "error" || !value ? route.fulfill(fallo) : route.fulfill({ json: value });
    }
    if (path.startsWith("/api/")) { await espera(retraso("issues", inverso)); return route.fulfill(fallo); }
    const modulo = /^\/equipo\/(.*)$/.exec(path);
    if (modulo) {
      const file = new URL(modulo[1] || "index.html", equipo);
      try {
        const body = await readFile(file), page = extname(file.pathname) === ".html";
        return route.fulfill({ contentType: MIME[extname(file.pathname)] ?? "application/octet-stream", body: page ? wholePage(body.toString()) : body });
      }
      catch { return route.fulfill({ status: 404, body: "" }); }
    }
    if (route.request().resourceType() !== "document") return route.continue();
    const response = await route.fetch();
    return route.fulfill({ response, body: wholePage(await response.text()) });
  });
}

// When each page has finished loading: no skeleton of the first paint and no block in view still loading.
const LISTA = {
  inicio: () => !document.querySelector(".nx-shell-loading")
    && [...document.querySelectorAll("[data-load]")].filter(node => node.getClientRects().length).every(node => node.dataset.state !== "loading"),
  administracion: () => document.querySelector("[data-people-load]")?.dataset.state !== "loading"
    && document.querySelectorAll("[data-adm-tabs] [role=tab]").length > 0,
  estatica: () => document.readyState === "complete",
};

async function medir(browser, origin, { ruta, lista, width, estado, inverso }) {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: "reduce", locale: "es-ES", timezoneId: "Europe/Madrid" });
  await context.addInitScript(bienvenida => {
    try { localStorage.setItem("oiksys:ha-entrado", "1"); localStorage.setItem(bienvenida, "oculto"); } catch {}
    window.saltos = [];
    new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.saltos.push({ t: Math.round(e.startTime), v: e.value,
      de: e.sources.map(s => `${(s.node?.outerHTML ?? "?").slice(0, 90)} y ${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)} h ${Math.round(s.previousRect.height)}→${Math.round(s.currentRect.height)}`) }); })
      .observe({ type: "layout-shift", buffered: true });
  }, `nexo:bienvenida:${ME}:${user.role}`);
  const { painted } = await holdFirstPaint(context);
  await doble(context, origin, estado, inverso, painted);
  const page = await context.newPage(), errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-11-03T09:00:00+01:00"));
  await page.goto(origin + ruta);
  await page.waitForFunction(LISTA[lista], undefined, { timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  const saltos = await page.evaluate(() => window.saltos);
  await context.close();
  return { cls: saltos.reduce((sum, s) => sum + s.v, 0), saltos, errors };
}

test("States (#614): Inicio, Administración, Aplicaciones and Guías load without moving anything (CLS 0), with data, empty and error, at 1440 and 390", { skip: !browserModule, timeout: 600_000 }, async t => {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "estados-cls-");
  await build(directory);
  const server = createPortalServer({ dist: directory }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const casos = [];
  for (const width of [1440, 390]) {
    for (const [nombre, ruta, lista] of [["Inicio", "/shell/#home", "inicio"], ["Administración", "/equipo/", "administracion"]])
      for (const estado of ["datos", "vacio", "error"]) for (const inverso of [false, true]) casos.push({ nombre, ruta, lista, width, estado, inverso });
    for (const [nombre, ruta] of [["Aplicaciones", "/aplicaciones/"], ["Guías", "/guias/"]]) casos.push({ nombre, ruta, lista: "estatica", width, estado: "datos", inverso: false });
  }
  const fallos = [];
  // Four pages at a time: almost all of each one is waiting for the delayed answers.
  const pendientes = casos.values();
  const medirSiguientes = async () => { for (const caso of pendientes) {
    const { cls, saltos, errors } = await medir(browser, origin, caso);
    const at = `${caso.nombre} ${caso.width} ${caso.estado}${caso.inverso ? " inverso" : ""}`;
    t.diagnostic(`${at}: CLS ${cls.toFixed(4)}`);
    assert.deepEqual(errors, [], `${at}: errores en la página`);
    if (cls !== 0) fallos.push(`${at}: CLS ${cls.toFixed(4)}\n${saltos.map(s => `  t=${s.t} ${s.v.toFixed(4)}\n    ${s.de.join("\n    ")}`).join("\n")}`);
  } };
  await Promise.all(Array.from({ length: 4 }, medirSiguientes));
  assert.deepEqual(fallos, [], "nada se mueve al cargar");
});
