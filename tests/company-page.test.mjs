// The page of the company, used as whoever administers does, in both engines, on a computer and on a phone. What a save keeps
// and refuses is in company-live and company-store; what the form works out, in company-state and company-model.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

const PAGE = "/equipo/?ver=empresa&rol=admin", READY = "#co-name", LOGO = fileURLToPath(new URL("../deploy/server/test/workshop.svg", import.meta.url));

for (const { name, launch, context, wide } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, demo;
  before(async () => { demo = await startExample({ port: 0, signIn: true }); browser = await launch(); });
  after(async () => { await browser?.close(); await demo?.close(); });
  const open = (what, use) => test(what, (t) => openOn(t, { browser, context, origin: demo.address, path: PAGE, ready: READY }, use));
  const save = (page) => page.getByRole("button", { name: "Guardar", exact: true }).click();
  const saved = (page) => page.locator(".ok-done", { hasText: "Guardado" }).waitFor();

  open("the name, the logo, the word and a menu are seen before they are saved, and the next page has them", async ({ page, writes, origin }) => {
    await page.locator("#co-name").fill("Pérez & Hijos");
    await page.setInputFiles(".co-file input", LOGO);
    await page.locator(".co-grounds img").first().waitFor();
    await page.getByLabel("¿Cómo llamáis a los clientes?").selectOption({ label: "Pacientes" });
    // The third one goes up a place. If the role does not have it among its own, it is put there first.
    const third = page.locator(".co-menus [data-entry]").nth(2), moved = await third.locator("b").innerText(), put = third.getByRole("button", { name: `Poner: ${moved}` });
    if (await put.count()) await put.click();
    await page.getByRole("button", { name: `Subir ${moved}`, exact: true }).click();
    // Where the button was pressed the focus stays, on the same entry.
    await page.waitForFunction((label) => document.activeElement?.closest("[data-entry]")?.querySelector("b").textContent === label, moved);
    if (!wide) await page.getByRole("button", { name: "Ver cómo queda" }).click();
    const look = page.locator(".co-look");
    await look.getByText("Activa tu cuenta de Pérez & Hijos").waitFor().catch(() => {});
    assert.match(await look.innerText(), /instalación de Pérez & Hijos/);
    assert.match(await look.innerText(), /Nuevo paciente/);
    assert.equal(await look.locator(".co-phone li span").nth(1).innerText(), moved);
    assert.match(await look.locator(".co-top").innerText(), /Inicio\s+Pacientes\s+Aplicaciones/);
    assert.deepEqual(writes, [], "looking sends nothing");
    if (!wide) await page.goBack();
    await save(page);
    await saved(page);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    await page.goto(origin + "/next/clientes/");
    await page.locator("h1", { hasText: "Pacientes" }).waitFor();
    assert.equal(await page.locator(".ok-brand-company").first().textContent(), "Pérez & Hijos");
    await page.goto(origin + PAGE);
    assert.equal(await page.locator(READY).inputValue(), "Pérez & Hijos");
  });

  open("what somebody else saved meanwhile is read before anything is lost, and one step goes back", async ({ page, api }) => {
    const { body: now } = await api("/api/company/v1");
    await page.locator("#co-name").fill("La mía");
    const other = await api("/api/company/v1", "PUT", { revision: now.revision, request_id: crypto.randomUUID(), company: { ...now.company, name: "La de otra persona", noun: { singular: "alumno", plural: "alumnos", gender: "m" } } });
    assert.equal(other.status, 200);
    await save(page);
    await page.locator(".ok-problem", { hasText: "mientras tanto" }).waitFor();
    assert.match(await page.locator(".ok-problem").innerText(), /Los dos habéis cambiado el nombre/);
    assert.equal(await page.locator(READY).inputValue(), "La mía");
    assert.equal((await api("/api/company/v1")).body.company.name, "La de otra persona", "nothing is written over");
    await save(page);
    await saved(page);
    const { company } = (await api("/api/company/v1")).body;
    assert.deepEqual([company.name, company.noun.plural], ["La mía", "alumnos"]);
    await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).click();
    await page.locator(".ok-done", { hasText: "Hecho" }).waitFor();
    assert.equal(await page.locator(READY).inputValue(), "La de otra persona");
  });

  open("a name that is not right is said beside it and is not sent", async ({ page, writes }) => {
    await page.locator(READY).fill("<b>");
    await save(page);
    await page.locator("#co-name-problem").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), "co-name");
    assert.deepEqual(writes, []);
    await page.getByRole("button", { name: "Descartar" }).click();
    assert.notEqual(await page.locator(READY).inputValue(), "<b>");
  });
});
