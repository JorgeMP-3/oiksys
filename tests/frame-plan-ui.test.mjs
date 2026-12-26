// The Plan of the example agency through its real BFF and the frame written for each person.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { BEA } from "../test-support/tools.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { account } from "../test-support/work-pages.mjs";
import { currentMonth, shiftMonth } from "../public/planner-model.js";

const path = "/next/planificador/";
let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true, person: BEA }); });
after(() => demo?.close());

test("the planner endpoint requires the entry and returns only projects visible to the session", async () => {
  for (const role of ["accounts", "studio", "admin", "management", "paid", "agile", "administration", "sin", "client"]) {
    const person = await account(demo.address, role);
    const allowed = ["accounts", "studio", "admin", "management", "paid"].includes(role);
    const response = await person.request("/api/sections/planner?month=" + currentMonth());
    if (!allowed) {
      assert.ok([403, 404].includes(response.status), role + " " + response.status);
      continue;
    }
    assert.equal(response.status, 200, role);
    const { projects, current, previous } = await response.json();
    const own = (await person.json("/api/bff/v1/my-clients")).clients.map((client) => client.plane_project_id).filter(Boolean);
    assert.deepEqual(projects.map(({ project }) => project.id).sort(), own.sort());
    assert.ok([...current, ...previous].every((row) => own.includes(row.project_id)));
    assert.equal((await person.request("/api/sections/planner?project_id=missing")).status, 404);
  }
});

for (const { name, launch, context, wide } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready: ".ok-plan-row" }, use));

    open("the delayed campaign opens from the keyboard, has four steps and gives focus back", async ({ page, focused, writes }) => {
      const first = page.locator(".ok-row-main").first();
      assert.match(await first.innerText(), /Vídeo de la terraza al amanecer/);
      assert.equal(await page.locator(".ok-plan-columns").isVisible(), wide);
      assert.match(await page.locator(".ok-list-area").innerText(), /[Ss]in ciclo|no tiene ciclo/);
      await first.focus();
      const key = await focused();
      await page.keyboard.press("ArrowDown");
      assert.notEqual(await focused(), key);
      await page.keyboard.press("k");
      assert.equal(await focused(), key);
      await page.keyboard.press("Enter");
      const panel = page.locator(".ok-panel");
      await panel.waitFor();
      assert.equal(await focused(), "ok-panel-title");
      assert.match(page.url(), /#campaign-/);
      assert.deepEqual(await panel.locator("ol li b").allTextContents(), ["Oferta", "Textos legales", "Pieza principal", "Publicación"]);
      assert.match(await panel.innerText(), /Tenía que salir el/);
      assert.match(await panel.getByText("Abrir en Plane").getAttribute("href"), /\/demo\/browse\//);
      assert.match(await panel.getByText("Piezas del cliente").getAttribute("href"), /\?proyecto=/);
      await panel.locator(".ok-panel-kind a").waitFor();
      assert.match(await panel.locator(".ok-panel-kind a").getAttribute("href"), /\?cliente=cl_/);
      await panel.locator("summary").click();
      assert.match(await panel.innerText(), /Aún no existe/);
      for (const mode of ["dark", "light"]) {
        await page.evaluate((mode) => oiksysTheme.set({ mode }), mode);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      }
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "detached" });
      assert.equal(await focused(), key);
      assert.deepEqual(writes, []);
    });

    open("filters and area queues keep the month and a copied address reopens the chain", async ({ page }) => {
      await page.getByRole("button", { name: "Filtrar", exact: true }).click();
      await page.locator("select[name=show]").selectOption("late");
      await page.locator("select[name=project]").selectOption({ index: 1 });
      await page.getByText("Aplicar filtros").click();
      assert.equal(await page.locator(".ok-plan-row").count(), 1);
      await page.locator("[data-ok-view=studio]").click();
      assert.match(await page.locator(".ok-group").first().innerText(), /Terminar la pieza/);
      await page.locator(".ok-row-main").click();
      const url = new URL(page.url());
      assert.equal(url.searchParams.get("vista"), "studio");
      assert.equal(url.searchParams.get("show"), "late");
      assert.ok(url.searchParams.has("proyecto"));
      await page.reload();
      await page.locator(".ok-plan-steps").waitFor();
      await page.goBack();
      await page.locator(".ok-panel").waitFor({ state: "detached" });
      await page.getByText("Quitar filtros").click();
      await page.locator("[data-ok-view=accounts]").click();
      assert.match(await page.locator(".ok-list-area").innerText(), /Cerrar los textos legales/);
      await page.locator("[data-ok-view=paid]").click();
      assert.match(await page.locator(".ok-list-area").innerText(), /Parar los anuncios/);
      await page.locator("[data-ok-view=month]").click();
      await page.locator(".ok-row-main").filter({ hasText: "Suite Mirador" }).first().click();
      assert.equal(await page.locator(".ok-sources tbody tr").count(), 2);
      if (wide) await page.keyboard.press("Escape"); else await page.locator("[data-ok-back]").click();
      await page.locator(".ok-plan-month button").first().click();
      await page.locator(".ok-plan-row").first().waitFor();
      assert.equal(new URL(page.url()).searchParams.get("month"), shiftMonth(currentMonth(), -1));
      await page.getByText("Este mes", { exact: true }).click();
      await page.locator(".ok-plan-row").first().waitFor();
      assert.equal(new URL(page.url()).searchParams.has("month"), false);
    });

    open("«Actualizar» says that it has read again, where it was pressed", async ({ page }) => {
      await page.locator(".ok-plan-row, .ok-row").first().waitFor();
      const foot = page.locator(".ok-list-foot");
      assert.match(await foot.innerText(), /Leído de Plane a las \d\d?:\d\d\./);
      await foot.getByRole("button", { name: "Actualizar" }).click();
      await foot.getByText(/Actualizado a las \d\d?:\d\d\./).waitFor();
      await page.waitForFunction(() => { const own = document.activeElement, { top, bottom } = own.getBoundingClientRect(); return own.textContent.trim() === "Actualizar" && top > 0 && bottom < innerHeight; });
    });

    open("the two reviews are told apart without opening Plane, and a state with a name is not «Sin estado»", async ({ page, origin }) => {
      await page.route("**/api/sections/planner?*", async (route) => {
        const value = await (await route.fetch()).json(), one = (name) => value.current.find((row) => row.work_item.name === name);
        one("Suite Mirador").phase = "proposal_review";
        Object.assign(one("Carrusel Dunas de invierno"), { phase: null, state: { name: "Rodaje en marcha", group: "started" } });
        await route.fulfill({ json: value });
      });
      await page.goto(origin + path);
      const rowOf = (name) => page.locator(".ok-plan-row", { hasText: name }).first();
      for (const [name, said] of [["Escapada Salina", "Revisión final"], ["Suite Mirador", "Propuesta en revisión"], ["Carrusel Dunas de invierno", "Rodaje en marcha"]]) {
        await rowOf(name).waitFor();
        if (wide) assert.ok((await rowOf(name).innerText()).includes(said), name);
        await rowOf(name).locator(".ok-row-main").click();
        await page.locator(".ok-plan-steps").getByText(said, { exact: true }).waitFor();
        if (wide) await page.keyboard.press("Escape"); else await page.locator("[data-ok-back]").click();
        await page.locator(".ok-panel").waitFor({ state: "detached" });
      }
    });

    if (wide) open("a read without the proposed fields never invents them, and a failed refresh replaces all data", async ({ page, origin }) => {
      await page.route("**/api/sections/planner?*", async (route) => {
        const value = await (await route.fetch()).json();
        for (const row of value.current) { delete row.due_date; delete row.assignees; }
        value.current[0].results = ["EUR", "USD"].map((currency) => ({ currency, leads: null, spend: "3.00", cpl: null }));
        await route.fulfill({ json: value });
      });
      await page.goto(origin + path + "?vista=areas");
      await page.locator("[data-ok-view=accounts][aria-current]").waitFor();
      await page.locator("[data-ok-view=month]").click();
      await page.locator(".ok-row-main").filter({ hasText: "Vídeo de la terraza al amanecer" }).click();
      assert.equal(await page.locator("[data-ok-plan] .ok-needs").count(), 0);
      assert.match(await page.locator(".ok-sources").innerText(), /USD · grupo 2/);
      assert.doesNotMatch(await page.locator(".ok-panel").innerText(), /Sin fecha|Lleva la pieza/);
      for (const [status, code, text] of [[503, "failed", "Reintentar"], [409, "plane_link_required", "Conectar"], [403, "forbidden", "No tienes acceso"]]) {
        await page.route("**/api/sections/planner?*", (route) => route.fulfill({ status, json: { error: { code, connect: "/auth/plane/connect" } } }));
        if (status === 503) await page.getByText("Actualizar", { exact: true }).click();
        else await page.reload();
        await page.locator(".ok-none").waitFor();
        assert.equal(await page.locator(".ok-plan-row, .ok-panel").count(), 0);
        assert.ok((await page.locator(".ok-none").innerText()).includes(text));
      }
    });
  });
}
