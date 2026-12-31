// The page of the company, used as whoever administers does, in both engines, on a computer and on a phone. What a save keeps
// and refuses is in company-live and company-store; what the form works out, in company-state and company-model.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

const PAGE = "/equipo/?ver=empresa&rol=admin", READY = "#co-name", LOGO = fileURLToPath(new URL("../deploy/server/test/workshop.svg", import.meta.url));

for (const { name, launch, context } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, demo;
  before(async () => { demo = await startExample({ port: 0, signIn: true }); browser = await launch(); });
  after(async () => { await browser?.close(); await demo?.close(); });
  const open = (what, use) => test(what, (t) => openOn(t, { browser, context, origin: demo.address, path: PAGE, ready: READY }, use));
  const save = (page) => page.getByRole("button", { name: "Guardar", exact: true }).click();
  const saved = (page) => page.locator(".ok-done", { hasText: "Guardado" }).waitFor();

  open("saving the name, logo and client word keeps the order of applications for each role", async ({ page, writes, origin, api }) => {
    const { body: now } = await api("/api/company/v1");
    const menus = { ...now.company.menus, [Object.keys(now.company.menus)[0]]: ["home"] };
    const installed = await api("/api/company/v1", "PUT", { revision: now.revision, request_id: crypto.randomUUID(), company: { ...now.company, menus } });
    assert.equal(installed.status, 200);
    await page.reload();
    writes.length = 0;
    await page.locator("#co-name").fill("Pérez & Hijos");
    await page.setInputFiles(".co-file input", LOGO);
    await page.locator(".co-grounds img").first().waitFor();
    await page.getByRole("button", { name: "Pacientes" }).click();
    assert.deepEqual(writes, [], "looking sends nothing");
    await save(page);
    await saved(page);
    assert.deepEqual((await api("/api/company/v1")).body.company.menus, menus);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    await page.goto(origin + "/next/clientes/");
    await page.locator(".ok-topnav, .ok-bar").getByRole("link", { name: "Pacientes", exact: true }).waitFor();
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
