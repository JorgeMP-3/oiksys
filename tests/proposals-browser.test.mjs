// The list of an agent in Inicio, in a browser, on a computer and on a phone: its person reads all of it, says yes once, sees how it
// goes and what became of it. With OIKSYS_SHOTS, a folder, it leaves pictures of each moment.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { agency, at, COPY, FINISH, HAND, people, PIECE, work } from "../test-support/agency.mjs";
import { bookshop, cafe, companyWithTasks } from "../test-support/company-with-tasks.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithTasks({ after }), shots = process.env.OIKSYS_SHOTS;
const said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();
const COPIES = [{ client: "Cubiertas Benimar" }, { client: "Canalones Cierzo", due: "2027-02-01", replace: [{ text: "39 €", with: "45 €" }] }];

for (const { name, launch, context } of browsers()) {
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
        assert.match(await said(row), /Copiar «Cartel de otoño» a 2 clientes 8 tareas · Cubiertas Benimar y Canalones Cierzo/);
        await shot("1-list");
        await row.locator(".ok-row-main").click();
        const text = await said(panel);
        for (const what of ["Cubiertas Benimar 4 tareas", "Canalones Cierzo 4 tareas", "Guion · Cartel de otoño Mateo Sin fecha", "Diseño · Cartel de otoño Lucía Para el lunes 1 de febrero de 2027", "Revisión · Cartel de otoño Sin nadie", "Tejados desde 39 € el metro.", "Tejados desde 45 € el metro.",
          "Iria no está en ese proyecto: «Revisión · Cartel de otoño» queda sin nadie.", "La etiqueta «Urgente» no existe allí.", "La imagen del texto.", "Las copias empiezan de cero: no llevan la fecha del original", "Lo subrayado cambia de un cliente a otro.", `Está aquí (${folder}).`, "No puede deshacerlo"]) assert.ok(text.includes(what), `${what}\n${text}`);
        const marked = await panel.locator(".ok-apart").allInnerTexts();
        assert.deepEqual([...new Set(marked)], ["Sin fecha", "39 €", "Para el lunes 1 de febrero de 2027", "45 €"], "what is not the same for both");
        const inSight = (what) => what.evaluate((one) => { const { top, bottom } = one.getBoundingClientRect(), at = document.elementFromPoint(one.getBoundingClientRect().x + 4, (top + bottom) / 2); return top >= 0 && bottom <= innerHeight && one.contains(at); });
        for (const label of ["Crear las 8 tareas", "Descartar"]) assert.equal(await inSight(panel.getByRole("button", { name: label, exact: true })), true, label + " is in sight without going down");
        const foot = await panel.getByRole("button", { name: "Descartar", exact: true }).evaluate((one) => { const { x, bottom } = one.getBoundingClientRect(); for (let y = bottom + 24; y < innerHeight; y += 8) if (document.elementFromPoint(x, y)?.closest(".ok-change")) return false; return true; });
        assert.equal(foot, true, "nothing of the list goes on under the buttons");
        await shot("2-read");
        if (shots) await page.screenshot({ path: `${shots}/2-sight-${name.replace(/\W+/g, "-")}.png` });
        // Taking a picture in WebKit puts a style in the page, and the browser says that its policy forbids it.
        const sent = () => writes.filter((path) => !shots || path !== "/api/bff/v1/csp-informes");
        assert.deepEqual(sent(), [], "reading writes nothing");
        // The second client is no longer as it was seen: somebody has taken Lucía out of its project.
        const before = plane.projects[cafe].members;
        plane.projects[cafe].members = Object.fromEntries(Object.entries(before).slice(1));
        await press("Crear las 8 tareas");
        await panel.getByText("Se han creado 4 tareas de 8.").waitFor();
        assert.deepEqual(sent(), ["/api/bff/v1/proposals"]);
        assert.equal(await panel.locator(".ok-panel-title").evaluate((title) => { const { top, bottom } = title.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), true, "what became of it is in sight, and not under the button they pressed");
        const over = await said(panel);
        assert.match(over, /Cubiertas Benimar Parado · 0 de 4 Algo ha cambiado después de prepararlo\./);
        assert.match(over, /Canalones Cierzo Hecho/);
        assert.equal((over.match(/No creada/g) ?? []).length, 4);
        await shot("3-half");
        plane.projects[cafe].members = before;
        await press("Entendido");
        await panel.waitFor({ state: "detached" });
        assert.deepEqual(await lists(), []);
        // Only what is missing, and this time all of it. It is told in «Avisos» to whoever had closed it.
        assert.equal((await company.prepare(agent, { item: PIECE, copies: COPIES.slice(0, 1) }, COPY)).status, 200);
        await page.reload();
        await row.locator(".ok-row-main").click();
        await press("Crear las 4 tareas");
        await panel.getByText("Hecho. Las 4 tareas están en Plane.").waitFor();
        await shot("4-done");
        await until(({ state }) => state === "ended");
        await page.goto(company.address + "/?ver=llegado");
        await row.waitFor();
        assert.match(await said(row), /Copiar «Cartel de otoño» a 1 cliente 4 tareas creadas · ahora mismo · Cubiertas Benimar/);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false, "nothing goes out of the screen");
      });
    });

    test("the tasks of each client are finished with one yes, which can be taken back for some seconds, and then two go to somebody", { timeout: 120_000 }, async (t) => {
      const { company, owner, agent, connect, until } = await agency(t, start, { projects: work(), hold: 6000 }), { plane } = company, changed = () => plane.asked.filter(({ method }) => method !== "GET").length;
      await connect(owner, people[0]);
      const items = [at(bookshop, 70), at(bookshop, 71), at(cafe, 80)], prepare = async (operation, tasks) => assert.equal((await company.prepare(agent, { tasks }, operation)).status, 200);
      await prepare(FINISH, items.slice(0, 2).map((item) => ({ item })));
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page }) => {
        const shot = pictures(page), row = page.locator('[data-key^="changes:"]'), panel = page.locator(".ok-panel.is-changes"), press = (label) => panel.getByRole("button", { name: label, exact: true }).click(), has = (text, ...what) => { for (const one of what) assert.ok(text.includes(one), `${one}\n${text}`); };
        await row.waitFor();
        has(await said(row), "Terminar 2 tareas 2 tareas · Tejados Alameda");
        await row.locator(".ok-row-main").click();
        has(await said(panel), "Tejados Alameda 2 tareas Medir el alero Para el viernes 8 de enero", "Pedir la chapa Sin fecha", "Al decir que sí, las 2 tareas quedan terminadas en Plane para todo el equipo, con tu nombre.");
        await shot("5-finish");
        await press("Terminar las 2 tareas");
        await panel.getByText("Has dicho que sí. Empieza dentro de un momento.").waitFor();
        await shot("6-held");
        await press("Deshacer");
        await panel.getByRole("button", { name: "Terminar las 2 tareas", exact: true }).waitFor();
        assert.equal(changed(), 0);
        await press("Terminar las 2 tareas");
        await panel.getByText("Hecho. Las 2 tareas están terminadas en Plane.").waitFor({ timeout: 30_000 });
        assert.equal(changed(), 2);
        await press("Entendido");
        await panel.waitFor({ state: "detached" });
        // Two more for Lucía, and one of them is changed by somebody before the yes begins.
        Object.assign(plane.projects[bookshop].tasks.find(({ name: title }) => title === "Pedir la chapa"), { state: "En curso", updated_at: "2026-12-29T08:00:00.000000Z" });
        await prepare(HAND, items.slice(1).map((item) => ({ item, to: "Lucía" })));
        await page.reload();
        await row.locator(".ok-row-main").click();
        has(await said(panel), "Pasar 2 tareas", "Tejados Alameda 1 tarea Pedir la chapa Para Lucía Roble", "Cubiertas Benimar 1 tarea Llamar al perito Para Lucía Roble", "dejan de ser tuyas y pasan en Plane a quien ves aquí, con tu nombre.");
        await shot("7-hand");
        await press("Pasar las 2 tareas");
        Object.assign(plane.projects[cafe].tasks.find(({ name: title }) => title === "Llamar al perito"), { name: "Llamar a otro perito", updated_at: "2026-12-29T09:00:00.000000Z" });
        await until(({ state }) => state === "ended");
        await panel.getByText("Se ha pasado 1 tarea de 2. Aquí ves cuáles.").waitFor();
        has(await said(panel), "Llamar al perito Para Lucía Roble Sin fecha Sigue siendo tuya. Algo ha cambiado después de prepararlo. No se ha hecho lo que no habías visto.");
        await shot("8-hand-half");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false, "nothing goes out of the screen");
      });
    });
  });
}
