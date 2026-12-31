// The old address, with the applications that the example company actually installed.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { browsers, openOn, patient } from "../test-support/work-browser.mjs";

// Plane must live until the last test, not just until the hook that started it ends.
const closers = [];
after(async () => { for (const close of closers.reverse()) await close(); });
const start = await companyWithApplications({ after: (close) => closers.push(close) }), ALL = "/next/todo/", TODAY = "**/api/citas/v1/inicio";
const computer = browsers(["computer"])[0], phone = browsers(["phone"])[0];
describe("the applications page", { skip: computer.launch ? false : "the engine is not installed" }, () => {
  let company, browser;
  before(async () => { [company, browser] = await Promise.all([start(), computer.launch()]); await firstWeek(company); });
  after(async () => { await browser?.close(); await company?.close(); });
  const open = (title, who, size, use) => test(title, { timeout: 120_000 }, (t) => openOn(t, {
    browser, context: size.context, origin: company.address, path: "/__entrar?quien=" + who, ready: "[data-ok-home]",
  }, async (tools) => {
    const { page, origin } = tools;
    // Let Inicio finish its own reads before opening another page of the very same applications.
    await page.waitForLoadState("networkidle");
    await patient(page);
    const go = async (hash = "") => { await page.goto(origin + ALL + hash); await page.locator(".ok-applications").waitFor(); };
    await use({ ...tools, go });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }));

  open("a missing summary leaves the application open without reporting an outage or an empty day", "dueno", computer, async ({ page, go }) => {
    await page.route(TODAY, route => route.fulfill({ status: 404, json: {} }));
    await page.route("**/api/campanas/v1/inicio", route => route.fulfill({ status: 403, json: {} }));
    await go();
    const calendar = page.locator(".ok-appointments");
    await calendar.locator("[role=status]").waitFor({ state: "detached" });
    const pieces = page.locator(".ok-campaign");
    await pieces.locator("[role=status]").waitFor({ state: "detached" });
    assert.equal(await pieces.locator(".ok-app-failed, h2").count(), 0);
    assert.equal(await calendar.locator(".ok-app-failed, h2").count(), 0);
    await calendar.getByRole("link", { name: "Citas" }).click();
    await page.waitForURL("**/citas/**");
  });

  open("a late calendar leaves the pieces and the connection in place, and can be retried on its own", "bea", phone, async ({ page, go }) => {
    const seen = [], { promise, resolve } = Promise.withResolvers();
    page.on("request", (one) => { if (new URL(one.url()).pathname.endsWith("/inicio")) seen.push(new URL(one.url()).pathname); });
    await page.route(TODAY, async (route) => { await promise; await route.fulfill({ status: 503, json: {} }); }, { times: 1 });
    await go("#sin-conectar");
    try {
      await page.getByText("Tres piezas te esperan").waitFor();
      await page.getByText("Tus tareas aún no salen aquí").waitFor();
      await page.getByText(/Pídele a Marta/).waitFor();
      assert.equal(await page.locator(".ok-previews a").count(), 3);
      assert.equal(await page.locator(".ok-visits").count(), 0);
      assert.equal(await page.getByRole("link", { name: "Ver la conexión" }).getAttribute("href"), "/tareas/_key/");
      assert.equal(await page.locator(".ok-plan .ok-app-links").count(), 0);
      assert.equal(await page.locator(".ok-plan .ok-app-name a").getAttribute("href"), "/tareas/");
      assert.equal(await page.evaluate(() => JSON.parse(document.querySelector("#ok-data").textContent).catalogue.flatMap(({ items }) => items).some((item) => item.teamProjects)), false);
    } finally { resolve(); }
    await page.locator(".ok-appointments").getByRole("button", { name: "Reintentar" }).tap();
    await page.getByText("Dos citas hoy").waitFor();
    assert.equal(await page.locator(".ok-visits a").count(), 2);
    assert.deepEqual(seen.sort(), ["/api/campanas/v1/inicio", "/api/citas/v1/inicio", "/api/citas/v1/inicio", "/api/tareas/v1/inicio"]);
    // Once the administrator has named the account the same read offers the real connection, even if it is incomplete.
    await page.route("**/api/tareas/v1/inicio", (route) => route.fulfill({ json: { schema_version: "oiksys-work.v1", incomplete: true, items: [{ id: "aviso.conectar", title: "Conectar" }] } }));
    await page.reload();
    await page.locator("#sin-conectar").getByRole("link", { name: "Conectar mi cuenta" }).tap();
    await page.waitForURL("**/tareas/_key/");
  });

  for (const [who, size] of [["dueno", computer], ["empleado", phone]]) {
    open("the whole catalogue remains reachable for " + who, who, size, async ({ page, go }) => {
      const read = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/tareas/v1/inicio");
      await go();
      const response = await read;
      await page.locator(".ok-plan h2, .ok-plan .ok-app-failed").first().waitFor({ timeout: 15_000 });
      const text = await page.locator(".ok-plan").innerText();
      assert.equal(response.status(), 200, text);
      assert.ok(await page.locator(".ok-app-task").count(), text);
      const names = await page.evaluate(() => JSON.parse(document.querySelector("#ok-data").textContent).catalogue.flatMap(({ items }) => items));
      assert.equal(names.some((one) => one.id === "administration"), who === "dueno");
      assert.equal(await page.locator('a[href="/equipo/"]').count() > 0, who === "dueno");
      assert.equal(await page.locator(".ok-plan .ok-app-name a[target=_blank]").getAttribute("href"), "https://plane.example.test/demo/");
      assert.equal(await page.getByRole("link", { name: "Lo de todo el equipo, en Plane" }).getAttribute("href"), "https://plane.example.test/demo/projects/");
      assert.doesNotMatch(await page.locator("main").innerText(), /Conectada|Integrada|Menú completo/);
      const account = page.locator("[data-ok-who]:visible summary");
      for (const { id, href, out } of names) {
        const link = page.locator(`a[href="${href}"]:visible`).first();
        if (!await link.count()) await account.click();
        assert.ok(await link.count(), id);
        if (out) assert.equal(await link.getAttribute("target"), "_blank");
        if (await page.locator("[data-ok-who][open]").count()) await page.keyboard.press("Escape");
      }
      if (who === "empleado") {
        assert.equal(await page.locator(".ok-app-task").count(), 2);
        assert.equal(await page.locator(".ok-plan h2").innerText(), "Dos tareas a tu nombre");
        await page.getByText("Lo último aprobado").waitFor();
        assert.equal(await page.locator(".ok-previews a[href*='?item='] small").count(), 3);
        assert.equal(await page.locator(".ok-lead-do button").count(), 0);
        await page.locator(".ok-app-task").first().tap();
        await page.waitForURL(/\/tareas\//);
      }
    });
  }

  open("a delivery is tried under its own name, held once and refused if the readers have changed", "dueno", computer, async ({ page, go }) => {
    // This company has no collector. Give the page the catalogue entry, and the same two responses as Herramientas gets.
    const digest = "a".repeat(64), who = "b".repeat(64), writes = [], trial = "/m/~" + digest + "/";
    await page.route("**/next/todo/", async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/(<script [^>]+id="ok-data">)([^<]+)/, (_, mark, text) => {
        const data = JSON.parse(text);
        data.catalogue.find((one) => one.id === "pages").items.push({ id: "tools", label: "Herramientas", href: "/next/herramientas/" });
        return mark + JSON.stringify(data);
      });
      await route.fulfill({ response, body });
    });
    const tool = { repository: 91, digest, who, version: "1.0.0", state: "new", name: "medidas", title: "Medidas", owner: "Nora", text: "Los tamaños de papel", everybody: true, open: trial };
    await page.route("**/api/admin/handed-in", (route) => route.fulfill({ json: { schema_version: "oiksys-handed-in.v1", state: "ok", tools: [tool] } }));
    await page.route("**/api/admin/handed-in/publish", (route) => {
      writes.push(route.request().postDataJSON());
      return route.fulfill({ status: 409, json: { error: "who_changed" } });
    });
    await go();
    const team = page.locator(".ok-team"), publish = team.getByRole("button", { name: /^Que la use el equipo/ });
    assert.equal(await team.getByRole("link", { name: "Probarla" }).getAttribute("href"), trial);
    assert.equal(await team.locator(".ok-face").count(), 0);
    await publish.click();
    await team.getByRole("button", { name: "Deshacer" }).click();
    assert.deepEqual(writes, []);
    await publish.dblclick();
    await team.locator("[role=status]").filter({ hasText: /cambiad|vuelve|Mira/i }).waitFor();
    assert.deepEqual(writes, [{ repository: 91, digest, who }]);
  });

  open("a draft survives closing, the keyboard opens the series and a double press decides once", "dueno", computer, async ({ page, writes, go }) => {
    const layer = page.locator(".ok-layer[open]"), press = (name) => layer.getByRole("button", { name }).first();
    const large = async () => {
      await go();
      await page.locator(".ok-previews a").first().waitFor();
      await page.keyboard.press("Enter");
      await layer.locator(".ok-layer-pics img").last().waitFor();
    };
    await large();
    await press("Pedir un cambio").click();
    await layer.locator("textarea").fill("El precio, más grande");
    await press(/^Volver/).click();
    await press("Seguir con tu cambio").waitFor();
    await page.keyboard.press("Escape");
    await layer.waitFor({ state: "detached" });
    await large();
    await press("Seguir con tu cambio").click();
    assert.equal(await layer.locator("textarea").inputValue(), "El precio, más grande");
    await page.keyboard.press("Escape");
    await page.keyboard.press("ArrowRight");
    await layer.locator(".ok-layer-pics img").last().waitFor();
    await press("Aprobar").dblclick();
    await layer.locator(".ok-layer-said b", { hasText: "Aprobada" }).waitFor();
    assert.equal(writes.filter((path) => path.startsWith("/api/campanas/")).length, 1);
    await page.keyboard.press("Escape");
    await layer.waitFor({ state: "detached" });
    await page.getByText("Dos piezas te esperan").waitFor();
  });
});
