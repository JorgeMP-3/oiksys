// Telling a problem in a company that has just been installed, with no application, as the persons do it: somebody of the team
// from their phone, and who administers from a computer. What the server has to do is in test-support/problems-cases.mjs, and
// what the page remembers in tests/problems-state.test.mjs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { justInstalled } from "../test-support/just-installed.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { png } from "../test-support/problems-cases.mjs";

const start = await justInstalled({ after }), TITLE = "No me deja cambiar la hora de una cita", PROBLEMS = "/next/guias/?ver=problemas";
for (const { name, launch, context, wide } of browsers().filter(({ name }) => ["chromium, computer", "webkit, phone"].includes(name))) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser, company;
    before(async () => { [browser, company] = await Promise.all([launch(), start()]); });
    after(async () => { await browser?.close(); await company?.close(); });
    const as = (t, role, use) => openOn(t, { browser, context, origin: company.address, path: `/__entrar?quien=${role}`, ready: ".ok-band" }, use);
    const go = async (page, path) => { await page.goto(company.address + path); await page.waitForSelector(".ok-list-area:not([aria-busy])", { state: "attached" }); };
    const box = (page) => page.locator("dialog[open]"), row = (page) => page.locator(".ok-row", { hasText: TITLE }), fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth);

    test("somebody tells it, who administers answers and solves it, and they see it", async (t) => {
      await as(t, "empleado", async ({ page: mate, api }) => {
        await mate.goto(company.address + "/next/clientes/");
        await mate.goto(company.address + "/next/todo/");
        await mate.locator("[data-ok-who]:visible summary").click();
        await mate.getByRole("link", { name: /^Contar un problema/ }).click();
        await box(mate).getByLabel("Qué ha pasado").fill(TITLE);
        await box(mate).getByText("Le llega a Lucía Roble. No sale de OikSys.").waitFor();
        assert.equal(await box(mate).locator(".ok-ask-heading .ok-face").textContent(), "LR");
        assert.match(await box(mate).locator(".ok-also small").innerText(), /^Clientes · (Chrome|Safari) \d+/, "what is sent besides, as it is sent");
        await box(mate).locator('input[type="file"]').setInputFiles({ name: "capture.png", mimeType: "image/png", buffer: png({ width: 5000, height: 1000 }) });
        await box(mate).getByRole("img", { name: "La captura que se enviará" }).waitFor();
        assert.ok(await fits(mate));
        await box(mate).getByRole("button", { name: "Enviar" }).click();
        await mate.locator(".ok-done").getByText(TITLE).waitFor();
        assert.match(await mate.locator(".ok-list-area").innerText(), /Abiertos\s+1/);
        const [{ id }] = (await api("/api/problems/v1")).body.items;

        await as(t, "dueno", async ({ page: boss }) => {
          await row(boss).getByText("Lo cuenta").waitFor();
          await boss.route("**/api/bff/v1/people?ids=*", (route) => route.abort());
          await go(boss, `${PROBLEMS}&abrir=${id}`);
          await boss.locator(".ok-said-picture img").evaluate((image) => image.decode());
          assert.ok(await boss.locator(".ok-said[data-waits] .ok-face").textContent(), "the author keeps initials if photos are down");
          const [wide, tall] = await boss.locator(".ok-said-picture img").evaluate((image) => [image.naturalWidth, image.naturalHeight]);
          assert.ok(wide > 3500 && wide * tall <= 2_560_000 && Math.abs(wide / tall - 5) < 0.02, `drawn again, only as much smaller as it has to be: ${wide} × ${tall}`);
          await boss.getByLabel(/^Contestar a /).fill("Ya se puede.");
          await boss.getByRole("button", { name: "Está resuelto" }).click();
          await boss.locator(".ok-state-word", { hasText: "Resuelto" }).waitFor();
          await boss.goto(company.address + "/next/");
          await boss.waitForSelector(".ok-home");
          assert.equal(await row(boss).count(), 0, "it has left their Inicio");
        });

        await mate.goto(company.address + "/next/?ver=llegado");
        await row(mate).getByText("lo da por resuelto").waitFor();
        await go(mate, PROBLEMS);
        assert.match(await mate.locator(".ok-list-area").innerText(), /Te han contestado\s+1/);
        const read = mate.waitForResponse("**/seen");
        await row(mate).locator(".ok-row-main").click();
        await read;
        await mate.locator(".ok-said[data-fresh]").getByText("Ya se puede.").waitFor();
        assert.ok(await fits(mate));
        await mate.goto(company.address + "/next/?ver=llegado");
        await mate.waitForSelector(".ok-none, .ok-row");
        assert.equal(await row(mate).count(), 0, "it has been read");
      });
    });

    test("without network it says so, and everything waits in the form, also after loading the page again", (t) => as(t, "empleado", async ({ page, writes }) => {
      await go(page, PROBLEMS + "#crear");
      await box(page).getByRole("button", { name: "Enviar" }).click();
      await box(page).getByText("Di qué ha pasado, con una frase.").waitFor();
      await box(page).getByLabel("Qué ha pasado").fill("No carga la agenda");
      await page.route("**/api/problems/v1", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
      await box(page).getByRole("button", { name: "Enviar" }).click();
      await box(page).getByText("No se sabe si ha llegado.").waitFor();
      await page.unroute("**/api/problems/v1");
      const before = writes.length;
      await go(page, PROBLEMS + "&otra=1#crear");
      assert.equal(await box(page).getByLabel("Qué ha pasado").inputValue(), "No carga la agenda");
      assert.equal(writes.length, before, "nothing is sent by itself");
      await box(page).getByRole("button", { name: "Enviar" }).click();
      await page.locator(".ok-done").getByText("No carga la agenda").waitFor();
      assert.equal(await page.locator(".ok-row", { hasText: "No carga la agenda" }).count(), 1);
    }));

    test("who answers second reads the first before sending, and what they wrote is still there", (t) => as(t, "empleado", async ({ page: own, api }) => {
      const { body: { item } } = await api("/api/problems/v1", "POST", { request_id: crypto.randomUUID(), kind: "problem", title: "Falta un botón", text: "", page: null, device: null, picture: null });
      await go(own, `${PROBLEMS}&abrir=${item.id}`);
      await own.getByRole("button", { name: "Añadir algo" }).click();
      await own.getByLabel("Añadir algo").fill("En el móvil");
      await as(t, "dueno", async ({ api: admin }) => { assert.equal((await admin(`/api/problems/v1/${item.id}/messages`, "POST", { request_id: crypto.randomUUID(), revision: 1, text: "¿Cuál?", picture: null, state: null })).status, 201); });
      await own.getByRole("button", { name: "Enviar" }).click();
      await own.getByText(/ha escrito antes\. Léelo y envía lo tuyo si aún hace falta\.$/).waitFor();
      await own.locator(".ok-said").getByText("¿Cuál?").waitFor();
      assert.equal(await own.getByLabel("Añadir algo").inputValue(), "En el móvil");
      await own.getByRole("button", { name: "Enviar" }).click();
      await own.locator(".ok-said").getByText("En el móvil").waitFor();
      await own.getByRole("button", { name: "Añadir algo" }).waitFor();
      if (!wide) {
        const { send, top, bottom, bar } = await own.evaluate(() => {
          scrollTo(0, document.documentElement.scrollHeight);
          const box = (selector) => document.querySelector(selector).getBoundingClientRect(), { top, bottom } = box(".ok-done");
          return { send: box(".ok-answer-actions button").bottom, top, bottom, bar: box(".ok-bar").top };
        });
        assert.ok(send <= top, "the last action can be brought above the confirmation");
        assert.equal(bottom, bar, "the confirmation is just above the phone bar");
      }
      if (wide) assert.equal(await own.getByRole("button", { name: "Más acciones" }).count(), 0, "somebody has answered: they cannot delete it any more");
    }));
  });
}
