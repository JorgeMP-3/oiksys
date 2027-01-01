// Inicio of somebody who comes in today, in the company with the four applications: what they were given leads, and it is the Inicio of always as
// soon as something waits for them. Used as that person would, on a computer and on a phone.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithApplications, firstWeek, newcomer } from "../test-support/company-with-applications.mjs";
import PAGES from "../public/_frame/v1/pages.js";
import { browsers, homeReady, leavesLate, openOn, patient, showsLate } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after }), CLIENTS = ["Obrador Lumbre", "Cocinas Brizal", "Librería Papel de Río", "Autoescuela Timón"];
// In front of the browser it is ten to twelve of today, whatever the hour of the machine: the two appointments of the day are still to come.
const base = Date.parse(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }) + "T10:50:00Z");

for (const { name, launch, context } of browsers()) test(`the first day of somebody: ${name}`, { skip: !launch, timeout: 240_000 }, async (t) => {
  const company = await start(), { address, db } = company;
  t.after(company.close);
  await firstWeek(company);
  const { id, office, clients } = await newcomer(company, { at: base - 3_600_000 }), browser = await launch();
  const see = ids => db.run("UPDATE permisos_persona SET clients=$2 WHERE user_id=$1 AND app='clientes' AND action='leer'", [id, JSON.stringify(ids)]);
  await see([office]);
  t.after(() => browser.close());
  await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=pendiente", ready: "[data-ok-home]" }, async ({ page }) => {
    await patient(page);
    await page.clock.install({ time: new Date(base) });
    // This company has no team tools. Give the page one in what it reads, the first time that it opens.
    await page.route((url) => ["/", PAGES.home].includes(url.pathname), async (route) => {
      const response = await route.fetch(), body = (await response.text()).replace(/(<script [^>]+id="ok-data">)([^<]+)/, (_, mark, text) => {
        const data = JSON.parse(text);
        data.catalogue.find((one) => one.id === "tools").items.push({ id: "tool:talleres", label: "Talleres del mes", href: "/m/talleres/", icon: "tool", about: "", out: false });
        return mark + JSON.stringify(data);
      });
      await route.fulfill({ response, body });
    }, { times: 1 });
    await page.goto(address + "/");
    const lead = page.locator(".ok-first-clients > li"), team = page.locator(".ok-first-team .ok-rows").first().locator("> li"), title = page.locator("#ok-lead-title");
    const empty = page.locator(".ok-directory-empty");
    await empty.getByText("Te ha invitado Marta Roble").waitFor();
    assert.match(await empty.innerText(), /Todavía no te han dado ningún cliente/);
    assert.doesNotMatch(await empty.innerText(), /Obrador Lumbre|no ves ninguno|No tienes nada pendiente/);
    assert.ok(await empty.locator(`a[href*="${office}"]`).count());
    assert.equal(await empty.getByRole("link", { name: "Talleres del mes" }).getAttribute("href"), "/m/talleres/");
    assert.match(await empty.getByRole("link", { name: "Tu primer día" }).getAttribute("href"), /primer-dia/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // Either page can send the request. The other shows its receipt, even after a reload.
    await empty.getByRole("button", { name: /^Enviárselo/ }).click();
    await page.clock.fastForward(7_000);
    await empty.getByText("Ya has pedido tus clientes").waitFor();
    await page.goto(address + "/next/clientes/");
    await empty.getByText("Ya has pedido tus clientes").waitFor();
    assert.equal(await empty.locator("textarea").count(), 0);
    await page.goto(address + "/");
    await empty.getByText("Ya has pedido tus clientes").waitFor();
    // The grant reaches an open Inicio without navigation.
    await see([...clients, office]);
    await page.clock.fastForward(11_000);
    await lead.first().waitFor();
    assert.equal(await empty.count(), 0);
    assert.equal(await title.innerText(), "Marta te ha dado cuatro clientes");
    assert.deepEqual((await lead.locator("b").allInnerTexts()).sort(), [...CLIENTS].sort());
    assert.match(await lead.first().innerText(), /Obrador Lumbre\s+Cita hoy, a las 12:30/);
    assert.ok(await lead.locator("img.ok-shot").evaluateAll((all) => Promise.all(all.map((one) => one.decode().then(() => one.naturalWidth > 0)))).then((all) => all.length === 4 && all.every(Boolean)), "each one by its last work");
    // Whoever gives access goes last, and pressing them does nothing.
    const last = team.last();
    assert.match(await last.innerText(), /Marta Roble\s+Administra\. Si te falta algo, pídeselo/);
    assert.equal(await last.locator("a, button").count(), 0);
    assert.equal(await page.locator(".ok-first-known li").count(), 3);
    // What Tareas asks to connect does not take their first day away, and it is where it can be opened.
    assert.match(await page.locator('.ok-first-team li:has(a[href^="/tareas/"])').innerText(), /Tus tareas de Plane aún no están conectadas\s+Lo arregla Marta, que administra$/);
    assert.doesNotMatch(await page.locator(".ok-programs").innerText(), /te espera|\.test|Todas las aplicaciones/);
    assert.ok(!(await page.locator(".ok-home").innerText()).includes("Tus clientes"));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // Their photo is put from here, and closing it leaves them where they were.
    await page.getByRole("button", { name: /Pon tu foto/ }).click();
    await page.locator("dialog[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    // A client opens its page, and going back is the first day again.
    await lead.filter({ hasText: "Obrador Lumbre" }).locator("a").click();
    await page.waitForURL(/cliente=cl_/);
    await page.goBack();
    await lead.first().waitFor();
    // The driving school has pieces and no appointment today. Other applications can answer even without Campañas.
    const school = lead.filter({ hasText: "Autoescuela Timón" }), pieces = "**/api/campanas/v1/cliente?client=*";
    await db.run("INSERT INTO permisos_persona VALUES ($1,'campaigns','leer','[]',$1,0)", [id]);
    await page.reload();
    await school.waitFor();
    assert.equal(await school.locator("small, img.ok-shot").count(), 0);
    assert.match(await lead.first().innerText(), /Cita hoy, a las 12:30/);
    await db.run("DELETE FROM permisos_persona WHERE user_id=$1 AND app='campaigns' AND action='leer'", [id]);
    await page.route(pieces, route => route.fulfill({ status: 404, json: {} }));
    await page.reload();
    await school.waitFor();
    assert.equal(await school.locator("small, img.ok-shot").count(), 0);
    await page.unroute(pieces);
    // They may approve now, so the pieces wait for them: it is the Inicio of always. Without it, their first day goes on.
    await db.run("INSERT INTO permisos_persona VALUES ($1,'campaigns','aprobar','\"*\"',$1,0)", [id]);
    // Campañas answers late, when they already have the page in their hand: nothing changes by itself, and it is said that something is there.
    let go;
    const late = new Promise((done) => { go = done; }), slow = /\/api\/campanas\/v1\/inicio/;
    await page.route(slow, async (route) => { await late; await route.continue(); });
    await page.reload();
    await lead.first().waitFor();
    await page.locator("#ok-lead-title").dispatchEvent("pointermove");
    const line = page.locator(".ok-first-team .is-late");
    await leavesLate(page);
    go();
    await line.waitFor();
    assert.equal(await page.locator(".ok-first-foot").count(), 0, "nobody is told that nothing waits");
    await line.getByRole("button", { name: "Ver" }).click();
    await page.locator(".ok-turns [data-key]").first().waitFor();
    assert.equal(await lead.count(), 0);
    await page.unroute(slow);
    await showsLate(page);
    await db.run("DELETE FROM permisos_persona WHERE user_id=$1 AND action='aprobar'", [id]);
    await page.reload();
    await lead.first().waitFor();
    // A week later it is over, and the clients are where everybody has them.
    const bakery = (await db.query("SELECT id FROM oiksys_clients WHERE name='Obrador Lumbre'"))[0].id;
    await db.run("UPDATE oiksys_identities SET first_seen=$2 WHERE user_id=$1", [id, Date.now() - 7 * 86_400_000]);
    await page.reload();
    await homeReady(page);
    await page.locator(".ok-theirs li").first().waitFor();
    assert.equal(await lead.count(), 0);
    assert.ok(await page.locator(`.ok-theirs a[href*="${bakery}"]`).count());
    assert.equal(await page.locator(`.ok-home a[href*="${office}"]`).count(), 0, "what the company knows of itself is in Clientes");
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), "ok-settled:" + id), "1");
  });
});
