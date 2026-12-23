// El shell en el móvil (#442): la barra plegada a 390, las pestañas y las vistas del shell a 390 y 768, en claro y
// oscuro. Build local, sesión de administradora y APIs sintéticas; lo que no se simula responde 503 (su estado de
// error también tiene que caber). Los módulos (Administración, Anuncios, Tableros, CRM) no entran: son de Módulos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { emptyProfile } from "../public/profile-model.js";
import { medirDesborde } from "../test-support/movil.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const UID = "00000000-0000-4000-8000-000000000001";
const user = { id: UID, display_name: "Marta Gil", role: "admin", is_owner: true, is_guest: false, can_manage_roles: true, projects: [] };
const group = (spend, leads) => ({ currency: "EUR", definition_id: "leads", data_origin: "meta", current: { spend: spend.toFixed(2), leads }, previous: { spend: (spend * 0.9).toFixed(2), leads: Math.round(leads * 0.8) }, change: { leads_percent: "25.00" } });
// Nombres largos a propósito: la tabla de Paid Media de Inicio se recortaba a 390 (html con overflow-x: clip).
const clientes = [{ id: "a", name: "Concesionario Norte Motor Volkswagen (sintético)", wall_enabled: true }, { id: "b", name: "Autodemo", wall_enabled: true }];

// [vista, ruta, sección activa en la barra]
const VISTAS = [
  ["Inicio", "/shell/#home", "Inicio"], ["Planificador", "/shell/#plan", "Planificador"], ["Resultados", "/shell/#results", "Resultados"],
  ["Paid Media", "/shell/#paid", "Paid Media"], ["Estudio", "/shell/#studio", "Estudio"], ["Webs", "/shell/#webs", "Webs"],
  ["Aplicaciones", "/aplicaciones/", "Aplicaciones"], ["Guías", "/guias/", "Guías"], ["Noticias", "/noticias/", "Noticias"],
  ["Cómo se conecta", "/conexiones/", "Cómo se conecta"], ["Incidencias", "/incidencias/", "Incidencias"], ["Móvil", "/movil/", null],
];

async function setup(t) {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "shell-movil-");
  await build(directory, { marca: "OikSys" });
  const server = createPortalServer({ dist: directory }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function open(path, { width, height, theme = "light" }) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme, reducedMotion: "reduce" }), errors = [];
    page.on("pageerror", e => errors.push(e.message)); page.setDefaultTimeout(8000);
    // Desplazamientos dentro de la barra: lo que aparece con la sesión (sección activa, «Mi perfil», «Salir») no mueve nada.
    await page.addInitScript(() => { window.railShifts = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput && e.sources.some(s => s.node?.closest?.("[data-chrome]"))) window.railShifts += e.value; }).observe({ type: "layout-shift", buffered: true }); });
    await page.addInitScript(([k, th]) => { try { localStorage.setItem(k, "oculto"); localStorage.setItem("theme", th); localStorage.setItem("oiksys:ha-entrado", "1"); } catch {} }, [`nexo:bienvenida:${UID}:admin`, theme]);
    await page.route("**/auth/session", r => r.fulfill({ json: { authenticated: true, workspace: { slug: "demo" }, csrf_token: "c", user } }));
    await page.route("**/api/**", r => r.fulfill({ status: 503, json: { error: "unavailable" } }));
    await page.route("**/api/profile", r => r.fulfill({ json: { csrf_token: "c", profile: { ...emptyProfile(), status: "complete", theme } } }));
    await page.route("**/api/anuncios/v1/**", r => {
      const path = new URL(r.request().url()).pathname;
      if (path.endsWith("/clients")) return r.fulfill({ json: { clients: clientes } });
      return r.fulfill({ json: { groups: [path.includes("/a/") ? group(184640.5, 52660) : group(12310, 2608)] } });
    });
    await page.goto(origin + path);
    await page.evaluate(() => document.fonts.ready);
    return { page, errors };
  }
  return { open };
}

const settle = async page => {
  // Las secciones esperan al rol; el shell, además, a pintar su vista.
  await page.waitForFunction(() => !document.querySelector("[data-chrome]") || document.querySelector("[data-chrome] [data-section]:not([hidden])"));
  await page.waitForTimeout(400);
};

test("Móvil: ninguna vista del shell se sale de la pantalla y las pestañas no se parten, a 390 y 768, claro y oscuro", { skip: !browserModule, timeout: 600_000 }, async t => {
  const { open } = await setup(t);
  for (const [width, height] of [[390, 844], [768, 1024]]) for (const theme of ["light", "dark"]) {
    for (const [vista, path, activa] of VISTAS) {
      const { page, errors } = await open(path, { width, height, theme });
      await settle(page);
      if (path === "/shell/#home") await page.locator("[data-ads-summary-body] .ox-ads-table").waitFor();
      const m = await page.evaluate(medirDesborde), at = `${vista} ${width} ${theme}`;
      assert.ok(m.scrollW <= width, `${at}: la página mide ${m.scrollW}px de ancho`);
      assert.deepEqual(m.fuera, [], `${at}: se sale por la derecha`);
      assert.deepEqual(m.partidas, [], `${at}: pestañas en varias líneas`);
      assert.equal(await page.evaluate(() => window.railShifts), 0, `${at}: la barra no se mueve al cargar`);
      // Unas pestañas que no caben se desplazan y lo dicen: el borde con más pestañas se difumina.
      for (const tabs of await page.locator(".ox-tabs:visible").all()) {
        const { more, overflows } = await tabs.evaluate(n => ({ more: n.hasAttribute("data-more-end"), overflows: n.scrollWidth > n.clientWidth + 1 }));
        assert.equal(more, overflows, `${at}: señal de «hay más pestañas»`);
      }
      if (activa) {
        const here = page.locator("[data-rail-here]");
        if (width === 390) assert.equal((await here.textContent()).trim(), activa, `${at}: la barra plegada dice la sección`);
        else {
          assert.equal(await here.isVisible(), false, `${at}: a 768 la barra ya enseña la sección`);
          // En la barra de iconos, «Mi perfil» y «Salir» siguen a mano, con su nombre.
          // Fuera del shell, «Mi perfil» es el enlace a /#perfil.
          for (const [role, name] of [[path.startsWith("/shell/") ? "button" : "link", "Mi perfil"], ["button", "Salir de OikSys"]])
            assert.equal(await page.locator("[data-chrome]").getByRole(role, { name, exact: true }).isVisible(), true, `${at}: ${name}`);
          const box = await page.locator("[data-chrome] nav a[aria-current]:visible").boundingBox();
          assert.ok(box && box.y >= 0 && box.y + box.height <= height, `${at}: la sección activa, a la vista en la barra`);
        }
      }
      assert.deepEqual(errors, [], at); await page.close();
    }
    // «Mi perfil»: el diálogo cabe entero en la pantalla.
    const { page, errors } = await open("/shell/#home", { width, height, theme });
    await settle(page);
    if (await page.locator("[data-menu-toggle]").isVisible()) await page.locator("[data-menu-toggle]").click();
    await page.locator("[data-profile-open]").click(); await page.locator("[data-profile-dialog]").waitFor({ state: "visible" });
    const box = await page.locator("[data-profile-dialog]").boundingBox(), m = await page.evaluate(medirDesborde);
    assert.ok(box.x >= 0 && box.x + box.width <= width, `Mi perfil ${width} ${theme}: el diálogo cabe (${box.x}+${box.width})`);
    assert.deepEqual(m.fuera, [], `Mi perfil ${width} ${theme}`);
    assert.deepEqual(errors, []); await page.close();
  }
});

test("Móvil 390: la barra plegada dice dónde estás; «Menú» es un botón que abre el cajón con la sección activa a la vista", { skip: !browserModule, timeout: 120_000 }, async t => {
  const { open } = await setup(t);
  const { page, errors } = await open("/shell/#results", { width: 390, height: 844 });
  await settle(page);
  const toggle = page.getByRole("button", { name: "Menú", exact: true }), here = page.locator("[data-rail-here]");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.equal(await page.locator(`#${await toggle.getAttribute("aria-controls")}`).count(), 1, "aria-controls apunta al cajón");
  assert.equal(await here.isVisible(), true); assert.equal(await here.textContent(), "Resultados");
  // Con el teclado: Enter abre, la activa se ve, Escape cierra y devuelve el foco a «Menú».
  await toggle.focus(); await page.keyboard.press("Enter");
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  const active = page.locator('[data-chrome] nav a[aria-current="page"]');
  assert.equal(await active.textContent(), "Resultados"); assert.equal(await active.isVisible(), true);
  await page.keyboard.press("Escape");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-menu-toggle")), true);
  // Elegir otra sección cierra el cajón y la barra plegada lo dice.
  await toggle.click(); await page.locator('[data-chrome] nav [data-section="paid"]').click();
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  await page.waitForFunction(() => document.querySelector("[data-rail-here]").textContent === "Paid Media");
  assert.deepEqual(errors, []); await page.close();

  // Una página del final del cajón en una pantalla baja: al abrir, se desplaza hasta la activa.
  const low = await open("/conexiones/", { width: 390, height: 560 });
  await settle(low.page);
  assert.equal(await low.page.locator("[data-rail-here]").textContent(), "Cómo se conecta");
  await low.page.locator("[data-menu-toggle]").click();
  const link = low.page.locator('#nx-nav a[aria-current="page"]'), box = await link.boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 560, `«Cómo se conecta» a la vista al abrir el cajón (y=${box.y})`);
  assert.deepEqual(low.errors, []); await low.page.close();
});
