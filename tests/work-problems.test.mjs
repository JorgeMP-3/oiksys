// Telling a problem in a company that has just been installed, with no application, as the persons do it: somebody of the team
// from their phone, and who administers from a computer. What the server has to do is in test-support/problems-cases.mjs, and
// what the page remembers in tests/problems-state.test.mjs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { png } from "../test-support/problems-cases.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/clinic", import.meta.url));
const { startClinic } = await import("../deploy/clinic/server.mjs");

const TITLE = "No me deja cambiar la hora de una cita", PROBLEMS = "/next/guias/?ver=problemas";
for (const { name, launch, context, wide } of browsers().filter(({ name }) => ["chromium, computer", "webkit, phone"].includes(name))) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser, clinic;
    before(async () => { [browser, clinic] = await Promise.all([launch(), startClinic({ port: 0 })]); });
    after(async () => { await browser?.close(); await clinic?.close(); });
    const as = (t, role, use) => openOn(t, { browser, context, origin: clinic.address, path: `/next/?rol=${role}`, ready: ".ok-band" }, use);
    const go = async (page, path) => { await page.goto(clinic.address + path); await page.waitForSelector(".ok-list-area:not([aria-busy])", { state: "attached" }); };
    const box = (page) => page.locator("dialog[open]"), row = (page) => page.locator(".ok-row", { hasText: TITLE }), fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth);

    test("somebody tells it, who administers answers and solves it, and they see it", async (t) => {
      await as(t, "vet", async ({ page: vet, api }) => {
        await vet.goto(clinic.address + "/next/clientes/");
        await vet.goto(clinic.address + "/next/todo/");
        await vet.getByRole("link", { name: "Contar un problema" }).click();
        await box(vet).getByLabel("Qué ha pasado").fill(TITLE);
        assert.match(await box(vet).locator(".ok-also small").innerText(), /^Pacientes · (Chrome|Safari) \d+/, "what is sent besides, as it is sent");
        await box(vet).locator('input[type="file"]').setInputFiles({ name: "capture.png", mimeType: "image/png", buffer: png({ width: 2400, height: 600 }) });
        await box(vet).getByRole("img", { name: "La captura que se enviará" }).waitFor();
        assert.ok(await fits(vet));
        await box(vet).getByRole("button", { name: "Enviar" }).click();
        await vet.locator(".ok-done").getByText(TITLE).waitFor();
        assert.match(await vet.locator(".ok-list-area").innerText(), /Abiertos\s+1/);
        const [{ id }] = (await api("/api/problems/v1")).body.items;

        await as(t, "admin", async ({ page: boss }) => {
          await row(boss).getByText("Lo cuenta").waitFor();
          await go(boss, `${PROBLEMS}&abrir=${id}`);
          await boss.locator(".ok-said-picture img").evaluate((image) => image.decode());
          assert.equal(await boss.locator(".ok-said-picture img").evaluate((image) => image.naturalWidth), 1600, "drawn again, smaller");
          await boss.getByLabel(/^Contestar a /).fill("Ya se puede.");
          await boss.getByRole("button", { name: "Está resuelto" }).click();
          await boss.locator(".ok-state-word", { hasText: "Resuelto" }).waitFor();
          await boss.goto(clinic.address + "/next/");
          await boss.waitForSelector(".ok-split");
          assert.equal(await row(boss).count(), 0, "it has left their Inicio");
        });

        await vet.goto(clinic.address + "/next/?ver=llegado");
        await row(vet).getByText("lo da por resuelto").waitFor();
        await go(vet, PROBLEMS);
        assert.match(await vet.locator(".ok-list-area").innerText(), /Te han contestado\s+1/);
        const read = vet.waitForResponse("**/seen");
        await row(vet).locator(".ok-row-main").click();
        await read;
        await vet.locator(".ok-said[data-fresh]").getByText("Ya se puede.").waitFor();
        assert.ok(await fits(vet));
        await vet.goto(clinic.address + "/next/?ver=llegado");
        await vet.waitForSelector(".ok-none, .ok-row");
        assert.equal(await row(vet).count(), 0, "it has been read");
      });
    });

    test("without network it says so, and everything waits in the form, also after loading the page again", (t) => as(t, "reception", async ({ page, writes }) => {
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

    test("who answers second reads the first before sending, and what they wrote is still there", (t) => as(t, "assistant", async ({ page: own, api }) => {
      const { body: { item } } = await api("/api/problems/v1", "POST", { request_id: crypto.randomUUID(), kind: "problem", title: "Falta un botón", text: "", page: null, device: null, picture: null });
      await go(own, `${PROBLEMS}&abrir=${item.id}`);
      await own.getByLabel("Añadir algo").fill("En el móvil");
      await as(t, "admin", async ({ api: admin }) => { assert.equal((await admin(`/api/problems/v1/${item.id}/messages`, "POST", { request_id: crypto.randomUUID(), revision: 1, text: "¿Cuál?", picture: null, state: null })).status, 201); });
      await own.getByRole("button", { name: "Enviar" }).click();
      await own.getByText(/ha escrito antes\. Léelo y envía lo tuyo si aún hace falta\.$/).waitFor();
      await own.locator(".ok-said").getByText("¿Cuál?").waitFor();
      assert.equal(await own.getByLabel("Añadir algo").inputValue(), "En el móvil");
      await own.getByRole("button", { name: "Enviar" }).click();
      await own.locator(".ok-said").getByText("En el móvil").waitFor();
      const under = await own.evaluate(() => { scrollTo(0, document.documentElement.scrollHeight); const done = document.querySelector(".ok-done").getBoundingClientRect(), send = document.querySelector(".ok-answer [type=submit]").getBoundingClientRect(); return { covered: send.bottom > done.top && send.top < done.bottom && send.right > done.left, below: innerHeight - done.bottom }; });
      if (!wide) assert.deepEqual(under, { covered: false, below: 0 }, "what has just been done covers nothing that cannot be brought out");
      if (wide) assert.equal(await own.getByRole("button", { name: "Más acciones" }).count(), 0, "somebody has answered: they cannot delete it any more");
    }));
  });
}
