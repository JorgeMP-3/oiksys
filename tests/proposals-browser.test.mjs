// The list of an agent in Inicio, in a browser, on a computer and on a phone: its person reads all of it, says yes once, sees how it
// goes and what became of it. With OIKSYS_SHOTS, a folder, it leaves pictures of each moment.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { agency, at, COPY, FINISH, HAND, MOVE, people, PIECE, work } from "../test-support/agency.mjs";
import { bookshop, cafe, companyWithTasks } from "../test-support/company-with-tasks.mjs";
import { task, uuid } from "../test-support/invented-plane.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithTasks({ after }), shots = process.env.OIKSYS_SHOTS;
const said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();
// A date says its year only when it is not the one of today.
const YEAR = new Date().getFullYear() === 2027 ? "" : " de 2027";
const COPIES = [{ client: "Cubiertas Benimar" }, { client: "Canalones Cierzo", due: "2027-02-01", replace: [{ text: "39 €", with: "45 €" }] }];

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const pictures = (page) => async (what) => {
      if (shots) for (const mode of ["light", "dark"]) {
        await page.evaluate((to) => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
        await page.emulateMedia({ colorScheme: mode });
        await page.screenshot({ path: `${shots}/${what}-${name.replace(/\W+/g, "-")}-${mode}.png`, fullPage: true });
      }
    };

    test("everything is read before the yes, one press does it, and what could not be done is said", { timeout: 120_000 }, async (t) => {
      const { company, agent, lists, until } = await agency(t, start), { plane } = company, folder = "https://drive.example.test/alameda/contratos-privados/2027/enero?clave=ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      plane.projects[bookshop].tasks[0].description_html += `<p>${"Con el material de siempre. ".repeat(12)}Está <a href="${folder}">aquí</a>.</p>`;
      assert.equal((await company.prepare(agent, { item: PIECE, copies: COPIES }, COPY)).status, 200);
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page, writes }) => {
        const shot = pictures(page);
        const row = page.locator('[data-key^="changes:"]'), panel = page.locator(".ok-panel.is-changes"), press = (label) => panel.getByRole("button", { name: label, exact: true }).click();
        await row.waitFor();
        assert.match(await said(row), /Cartel de otoño, para dos clientes más 8 tareas · Cubiertas Benimar y Canalones Cierzo/);
        await shot("1-list");
        await row.locator(".ok-row-main").click();
        const text = await said(panel);
        for (const what of ["Tu agente propone crear ocho tareas en Plane", "Cubiertas Benimar Cuatro tareas, sin fecha", "Canalones Cierzo Cuatro tareas, para el lunes 1 de febrero" + YEAR, "Cartel de otoño Mateo · Etiqueta «Sale en: web»", "Guion · Cartel de otoño Mateo", "Diseño · Cartel de otoño Lucía", "Tejados desde 39 € el metro.", "Tejados desde 45 € el metro.",
          "Revisión · Cartel de otoño Sin nadie. Iria no está en ese proyecto", "La etiqueta «Urgente» no existe allí.", "La imagen del texto.", "Las copias empiezan de cero: no llevan la fecha del original", "Lo subrayado cambia de un cliente a otro.", `Está aquí (${folder}).`, "OikSys no puede deshacerlo después"]) assert.ok(text.includes(what), `${what}\n${text}`);
        const marked = await panel.locator(".ok-apart").allInnerTexts();
        assert.deepEqual([...new Set(marked)], ["sin fecha", "39 €", "para el lunes 1 de febrero" + YEAR, "45 €"], "what is not the same for both");
        const inSight = (what) => what.evaluate((one) => { const { top, bottom } = one.getBoundingClientRect(), at = document.elementFromPoint(one.getBoundingClientRect().x + 4, (top + bottom) / 2); return top >= 0 && bottom <= innerHeight && one.contains(at); });
        for (const label of ["Crear las ocho tareas", "Descartar"]) assert.equal(await inSight(panel.getByRole("button", { name: label, exact: true })), true, label + " is in sight without going down");
        const foot = await panel.getByRole("button", { name: "Descartar", exact: true }).evaluate((one) => { const { x, bottom } = one.getBoundingClientRect(); for (let y = bottom + 24; y < innerHeight; y += 8) if (document.elementFromPoint(x, y)?.closest(".ok-changes-sheet")) return false; return true; });
        assert.equal(foot, true, "nothing of the list goes on under the buttons");
        if (wide) {
          // In a very wide window the lead is a column of its own, and this list is higher than it.
          const usual = page.viewportSize();
          await page.setViewportSize({ width: 2240, height: 910 });
          assert.equal(await panel.evaluate((one) => one.scrollHeight > innerHeight), true, "it does not fit whole");
          assert.equal(await inSight(panel.getByRole("button", { name: "Crear las ocho tareas", exact: true })), true, "the yes is in sight in a very wide window too");
          await page.setViewportSize(usual);
        }
        await shot("2-read");
        if (shots) await page.screenshot({ path: `${shots}/2-sight-${name.replace(/\W+/g, "-")}.png` });
        // Taking a picture in WebKit puts a style in the page, and the browser says that its policy forbids it.
        const sent = () => writes.filter((path) => !shots || path !== "/api/bff/v1/csp-informes");
        assert.deepEqual(sent(), [], "reading writes nothing");
        // The second client is no longer as it was seen: somebody has taken Lucía out of its project.
        const before = plane.projects[cafe].members;
        plane.projects[cafe].members = Object.fromEntries(Object.entries(before).slice(1));
        await press("Crear las ocho tareas");
        await panel.getByText("Se ha quedado en 4 de 8 tareas").waitFor();
        assert.deepEqual(sent(), ["/api/bff/v1/proposals"]);
        assert.equal(await panel.locator(".ok-panel-title").evaluate((title) => { const { top, bottom } = title.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), true, "what became of it is in sight, and not under the button they pressed");
        const over = await said(panel);
        assert.match(over, /En Cubiertas Benimar faltan cuatro.*Cubiertas Benimar 0 de 4 tareas creadas .*Algo ha cambiado después de prepararlo\./);
        assert.match(over, /Canalones Cierzo 4 tareas creadas/);
        assert.equal((over.match(/No está/g) ?? []).length, 4);
        await shot("3-half");
        plane.projects[cafe].members = before;
        await press("Entendido");
        await panel.waitFor({ state: "detached" });
        assert.deepEqual(await lists(), []);
        // Only what is missing, and this time all of it. It is told in «Avisos» to whoever had closed it.
        assert.equal((await company.prepare(agent, { item: PIECE, copies: COPIES.slice(0, 1) }, COPY)).status, 200);
        await page.reload();
        await row.locator(".ok-row-main").click();
        await press("Crear las cuatro tareas");
        await panel.getByText("Las cuatro tareas están en Plane").waitFor();
        await shot("4-done");
        await until(({ state }) => state === "ended");
        await page.goto(company.address + "/?ver=llegado");
        await row.waitFor();
        assert.match(await said(row), /Cartel de otoño, para Cubiertas Benimar 4 tareas creadas · ahora mismo · Cubiertas Benimar/);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false, "nothing goes out of the screen");
      });
    });

    test("the person sees which of two tasks moves and that the day changes for everyone sharing it", { timeout: 90_000 }, async (t) => {
      const projects = work(), project = projects[bookshop], shared = project.tasks.find(one => one.id === uuid(7, 72));
      project.short = "OBRA";
      project.tasks.push({ ...shared, id: uuid(7, 74), created: 74 });
      const { company, agent, until } = await agency(t, start, { projects, hold: 400 });
      const prepare = (n, more) => company.prepare(agent, { tasks: [{ item: at(bookshop, n), due: "2027-01-04" }] }, MOVE, more);
      const first = await prepare(72);
      assert.equal(first.status, 200);
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page }) => {
        const panel = page.locator(".ok-panel.is-changes"), row = panel.locator("ol > li").filter({ hasText: shared.name }), shot = pictures(page);
        await page.locator('[data-key^="changes:"] .ok-row-main').first().click();
        await row.getByText("OBRA-72 · Nuevo día para todos").waitFor();
        const before = await said(row);
        await shot("move-first");
        assert.equal((await prepare(74, { replaces: first.body.id })).status, 200);
        await page.reload();
        await row.getByText("OBRA-74 · Nuevo día para todos").waitFor();
        assert.equal(await said(row), before.replace("OBRA-72", "OBRA-74"));
        await shot("move-second");
        await panel.getByRole("button", { name: "Cambiar el día", exact: true }).click();
        await until(({ state }) => state === "ended");
        assert.deepEqual(company.plane.projects[bookshop].tasks.filter(one => one.name === shared.name).map(one => one.target_date), [null, "2027-01-04"]);
      });
    });

    test("the tasks of each client are finished with one yes, which can be taken back for some seconds, and then two go to somebody", { timeout: 120_000 }, async (t) => {
      const { company, owner, agent, connect, until } = await agency(t, start, { projects: work(), hold: 6000 }), { plane } = company, changed = () => plane.asked.filter(({ method }) => method !== "GET").length;
      await connect(owner, people[0]);
      const items = [at(bookshop, 70), at(bookshop, 71), at(cafe, 80)], prepare = async (operation, tasks) => assert.equal((await company.prepare(agent, { tasks }, operation)).status, 200);
      plane.projects[bookshop].tasks.push(task(90, { name: "Subir la escalera", parent: uuid(7, 70) }));
      await prepare(FINISH, items.slice(0, 2).map((item) => ({ item })));
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page, writes }) => {
        const shot = pictures(page), row = page.locator('[data-key^="changes:"]'), panel = page.locator(".ok-panel.is-changes"), press = (label) => panel.getByRole("button", { name: label, exact: true }).click(), has = (text, ...what) => { for (const one of what) assert.ok(text.includes(one), `${one}\n${text}`); };
        await row.waitFor();
        has(await said(row), "Terminar dos tareas 2 tareas");
        await row.locator(".ok-row-main").click();
        has(await said(panel), "Tu agente propone terminar dos tareas en Plane", "Tejados Alameda Dos tareas", `Medir el alero Para el viernes 8 de enero${YEAR} P301-70 en Plane Pasos sin terminar: Subir la escalera`, "Pedir la chapa Sin fecha P301-71 en Plane", "Quedan terminadas en Plane para todo el equipo, con tu nombre.");
        await shot("5-finish");
        // The second press of a double click is not for «Deshacer», which comes to the same place.
        await panel.getByRole("button", { name: "Terminar las dos tareas", exact: true }).dblclick();
        await panel.getByText("Empieza dentro de un momento.").waitFor();
        await shot("6-held");
        await press("Deshacer");
        await panel.getByRole("button", { name: "Terminar las dos tareas", exact: true }).waitFor();
        assert.equal(changed(), 0);
        // Intro says yes from anywhere in the page, once: held down it does not say it again, nor take it back. On a phone there is no such key.
        if (wide) {
          await page.waitForTimeout(1000);
          const before = writes.length;
          for (let i = 0; i < 4; i++) await page.keyboard.down("Enter");
          await panel.getByText("Empieza dentro de un momento.").waitFor();
          for (let i = 0; i < 4; i++) await page.keyboard.down("Enter");
          await page.keyboard.up("Enter");
          assert.deepEqual(writes.slice(before).filter((path) => path === "/api/bff/v1/proposals"), ["/api/bff/v1/proposals"]);
        } else await press("Terminar las dos tareas");
        await panel.getByText("Las dos tareas están terminadas").waitFor({ timeout: 30_000 });
        assert.equal(changed(), 2);
        // What is finished no longer waits for them, without going out and coming back.
        await page.locator('[data-key^="tasks:"]', { hasText: "Medir el alero" }).waitFor({ state: "detached", timeout: 20_000 });
        await press("Entendido");
        await panel.waitFor({ state: "detached" });
        // Two more for Lucía, and one of them is changed by somebody before the yes begins.
        Object.assign(plane.projects[bookshop].tasks.find(({ name: title }) => title === "Pedir la chapa"), { state: "En curso", updated_at: "2026-12-29T08:00:00.000000Z" });
        await prepare(HAND, items.slice(1).map((item) => ({ item, to: "Lucía" })));
        await page.reload();
        await row.locator(".ok-row-main").click();
        has(await said(panel), "Pasar dos tareas a Lucía Roble", "Tejados Alameda Una tarea, sin fecha", "Pedir la chapa Para Lucía Roble", "Cubiertas Benimar Una tarea, sin fecha", "Llamar al perito Para Lucía Roble", "Dejan de ser tuyas y pasan en Plane a quien ves aquí, con tu nombre.");
        await shot("7-hand");
        await press("Pasar las dos tareas");
        Object.assign(plane.projects[cafe].tasks.find(({ name: title }) => title === "Llamar al perito"), { name: "Llamar a otro perito", updated_at: "2026-12-29T09:00:00.000000Z" });
        await until(({ state }) => state === "ended");
        await panel.getByText("Se ha quedado en 1 de 2 tareas").waitFor();
        has(await said(panel), "En Cubiertas Benimar falta una", "Llamar al perito Algo ha cambiado después de prepararlo. No se ha hecho lo que no habías visto.", "Sigue siendo tuya");
        await shot("8-hand-half");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false, "nothing goes out of the screen");
      });
    });
  });
}
