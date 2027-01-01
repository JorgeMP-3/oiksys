import test, { after } from "node:test";
import assert from "node:assert/strict";
import { companyWithApplications, firstWeek, HUGO, hugoThere } from "../test-support/company-with-applications.mjs";
import { bookshop, cafe } from "../test-support/company-with-tasks.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";
// Who answers for «Contraseñas» has the name that the day of the invented agency gives them (firstWeek).
import sample from "../test-support/agency/day.json" with { type: "json" };

const start = await companyWithApplications({ after });
const row = (page, who) => page.locator(".adp-row .ok-row-main").filter({ hasText: who }), title = page => page.locator("#ok-admin-title"), door = (page, program) => page.locator(".adp-door").filter({ hasText: program });
/** What was marked is sent at once, without waiting for the seconds in which it can be taken back. */
const send = page => page.locator(".ok-done").getByRole("button", { name: "Cerrar" }).click();
const fits = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing goes over the side");
/** One client is taken away from Hugo from its own square, reading first what goes on open in Plane. */
const pick = async page => { await row(page, "Hugo").click(); await page.locator(".adp-its").getByRole("button", { name: "Quitar Librería Papel de Río a Hugo" }).click(); };
const leaves = async page => {
  await page.getByRole("button", { name: "Se va de la empresa" }).click();
  await page.getByText("Sigue abierto hasta que alguien se lo quite").waitFor();
  await page.getByRole("button", { name: "Quitarle el acceso" }).click();
};

for (const { name, launch, context, wide } of browsers()) test(name + " · a departure and the reminders left for the next visit",
  { skip: launch ? false : "the engine is not installed" }, async t => {
    const company = await start();
    t.after(company.close);
    await firstWeek(company);
    const browser = await launch();
    try {
      await openOn(t, { browser, context, origin: company.address, path: "/equipo/", ready: ".adp-row" }, async ({ page }) => {
        await pick(page);
        const mini = page.locator(".adp-mini");
        await mini.getByText("Hugo deja de ver Librería Papel de Río al pulsar").waitFor();
        await mini.getByText("Sigue en su proyecto de Plane").waitFor();
        await mini.getByText("De allí se lo quitas tú").waitFor();
        await mini.getByRole("button", { name: "Quitárselo" }).click();
        await title(page).filter({ hasText: "Hugo sigue en Librería Papel de Río, en Plane" }).waitFor();
        const project = page.locator(".adp-lack").filter({ hasText: "Librería Papel de Río" });
        await project.getByText(/Se lo quitaste ahora mismo.*En su proyecto de Plane sigue dentro/).waitFor();
        assert.match(await project.getByRole("link", { name: "Quitárselo en Plane" }).getAttribute("href"), new RegExp("^https://plane\\.example\\.test/demo/settings/projects/" + bookshop + "/members$"));
        company.plane.projects[bookshop].left = [hugoThere];
        await project.getByRole("button", { name: /^Volver a mirar/ }).click();
        await project.getByText(/No se ha podido mirar en su proyecto de Plane/).waitFor();
        await project.getByRole("button", { name: /^Lo he visto: está fuera/ }).click();
        await send(page);
        await page.getByText("Proyectos revisados a mano").waitFor();
        await leaves(page);
        await title(page).filter({ hasText: "Falta sacar a Hugo de Plane, Slack y Contraseñas" }).waitFor();
        await door(page, "Plane").getByText("Sigue dentro").waitFor();
        await door(page, "Contraseñas").getByText("Se lo quita " + sample.people.luis).waitFor();
        await page.locator(".adp-lately li").first().getByText(/^\S+(?: \S+)? quitó el acceso a Hugo$/).waitFor({ state: "attached" });
        assert.match(await page.locator(".adp-shut").innerText(), /OikSys[\s\S]*Citas[\s\S]*Campañas[\s\S]*Panel de anuncios/);
        assert.equal(await door(page, "Plane").getByRole("link").getAttribute("href"), "https://plane.example.test/demo/settings/members");
        await row(page, "Hugo").getByText("Falta quitarle Plane, Slack y Contraseñas").waitFor({ state: "attached" });
        // It is taken back within its six seconds, and then nothing has been sent.
        const took = () => company.db.query("SELECT program FROM departure_checks WHERE finished_by IS NOT NULL");
        const slack = door(page, "Slack"), done = slack.getByRole("button", { name: /^Ya está fuera/ });
        await done.click();
        await slack.getByText("Se guarda en unos segundos").waitFor();
        await page.locator(".ok-done").getByText("Deshacer").click();
        await slack.getByText("OikSys no puede mirarlo").waitFor();
        assert.deepEqual(await took(), []);
        await done.click();
        await send(page);
        await slack.getByText("Lo marcaste tú").waitFor();
        assert.equal((await took()).length, 1);
        await title(page).filter({ hasText: "Falta sacar a Hugo de Plane y Contraseñas" }).waitFor();
        await fits(page);
        company.plane.people.find(person => person.id === hugoThere).active = false;
        // Somebody who only comes back to the tab costs Plane nothing. Whoever comes from the page where he is taken out has that line looked at again.
        const asked = company.plane.asked.length, back = () => page.evaluate(() => { dispatchEvent(new Event("focus")); });
        await back();
        await page.waitForTimeout(800);
        assert.equal(company.plane.asked.length, asked);
        await door(page, "Plane").getByRole("link").evaluate(link => { link.addEventListener("click", event => event.preventDefault(), { once: true }); link.click(); });
        await back();
        await door(page, "Plane").getByText("No se ha podido mirar").waitFor();
        // On a computer the first reminder leads. On a phone the list comes first, even with a reminder.
        await page.goto(company.address + "/equipo/");
        if (!wide) {
          const first = page.locator(".adp-row[data-waits] .ok-row-main").first();
          await first.getByText("Hugo Olmo").waitFor();
          assert.equal(await title(page).count(), 0);
          assert.equal(await first.getAttribute("aria-current"), null);
          await first.tap();
        }
        await title(page).filter({ hasText: "Falta sacar a Hugo de Plane y Contraseñas" }).waitFor();
        await door(page, "Contraseñas").getByRole("button", { name: /^Ya está fuera/ }).click();
        await send(page);
        await door(page, "Plane").getByRole("button", { name: /^Lo he visto: está fuera/ }).click();
        await send(page);
        await title(page).filter({ hasText: "Hugo ya está fuera de todo" }).waitFor();
        await page.goto(company.address + "/equipo/");
        await row(page, "Hugo").getByText("No puede entrar").waitFor({ state: "attached" });
        assert.equal(await page.locator(".adp-row[data-waits]").filter({ hasText: "Hugo" }).count(), 0);
        // What only whoever administers knows of a program does not reach the rest.
        await page.goto(company.address + "/__entrar?quien=empleado");
        await page.goto(company.address + "/next/todo/");
        const apps = page.locator(".ok-applications");
        await apps.waitFor();
        for (const href of ["/citas/", "/tareas/", "https://chat.example.test/"]) {
          assert.ok(await apps.locator(`a[href="${href}"]`).first().isVisible(), href);
        }
        assert.doesNotMatch(await apps.innerText(), /Integrada|Conectada|Enlace/);
        const link = apps.locator("a").filter({ hasText: "Slack" });
        assert.equal(await link.getAttribute("href"), "https://chat.example.test/");
        assert.equal(await link.getAttribute("target"), "_blank");
        assert.doesNotMatch(await page.content(), /settings\/members|Hugo Olmo/);
        await fits(page);
      });
    } finally { await browser.close(); }
  });

for (const { name, launch, context } of browsers()) test(name + " · an unverified Plane account needs a human confirmation",
  { skip: launch ? false : "the engine is not installed" }, async t => {
    const company = await start();
    t.after(company.close);
    await firstWeek(company);
    const hugo = company.plane.people.find(person => person.id === hugoThere);
    hugo.email = "hugo.olmo@example.test";
    const previous = "00000002-0000-4000-8000-000000000044";
    company.plane.people.push({ id: previous, name: "Hugo", email: "hugo@example.test", active: false });
    company.plane.projects[bookshop].members[previous] = 15;
    company.plane.projects[bookshop].left = [previous];
    const browser = await launch();
    try {
      await openOn(t, { browser, context, origin: company.address, path: "/equipo/", ready: ".adp-row" }, async ({ page }) => {
        await pick(page);
        await page.locator(".adp-mini").getByText("Puede que siga en su proyecto de Plane").waitFor();
        await page.locator(".adp-mini").getByRole("button", { name: "Quitárselo" }).click();
        const seen = async place => { await place.getByText(/No se ha podido mirar/).waitFor(); await place.getByRole("button", { name: /^Lo he visto: está fuera/ }).click(); await send(page); };
        company.plane.projects[bookshop].left = [previous, hugoThere];
        await seen(page.locator(".adp-lack").filter({ hasText: "Librería Papel de Río" }));
        await page.getByText("Proyectos revisados a mano").click();
        await page.getByText(/Hecho por Marta/).waitFor();
        await leaves(page);
        await door(page, "Plane").getByText("No se ha podido mirar").waitFor();
        hugo.active = false;
        await seen(door(page, "Plane"));
        await door(page, "Plane").getByText("Lo marcaste tú").waitFor();
        assert.doesNotMatch(await door(page, "Plane").innerText(), /Lo ha dicho Plane/);
        await fits(page);
      });
    } finally { await browser.close(); }
  });

for (const { name, launch, context } of browsers()) test(name + " · an administrator reads what they cannot look at, why, and what is not theirs to close",
  { skip: launch ? false : "the engine is not installed" }, async t => {
    let ahead = 0;
    const company = await start({ now: () => Date.now() + ahead }), { ANA } = await import("../test-support/tools.mjs"), { db, plane } = company;
    t.after(company.close);
    await firstWeek(company);
    const shot = async (page, what) => process.env.OIKSYS_SHOTS && page.screenshot({ path: `${process.env.OIKSYS_SHOTS}/${what}-${name.replace(/\W+/g, "-")}.png`, fullPage: true });
    const [{ id: coffee }] = await db.query("SELECT client_id AS id FROM oiksys_client_plane_links WHERE project_id=$1 AND valid_to IS NULL", [cafe]);
    await db.run("UPDATE role_assignments SET role='admin' WHERE user_id=$1", [ANA]);
    const browser = await launch();
    try {
      await openOn(t, { browser, context, origin: company.address, path: "/equipo/", ready: ".adp-row" }, async ({ page }) => {
        const only = clients => page.evaluate(async ([person, list]) => {
          const { csrf_token } = await (await fetch("/auth/session")).json(), { version } = await (await fetch("/api/admin/permisos")).json();
          return (await fetch("/api/admin/permisos", { method: "PUT", headers: { "content-type": "application/json", "x-csrf-token": csrf_token },
            body: JSON.stringify({ version, changes: [{ kind: "persona", user_id: person, app: "clientes", action: "leer", clients: list }] }) })).status;
        }, [ANA, clients]);
        assert.equal(await only([coffee]), 200);
        await page.goto(company.address + "/__entrar?quien=empleado");
        await page.goto(company.address + "/equipo/");
        await pick(page);
        await page.locator(".adp-mini").getByText(/Puede que siga en el proyecto de Librería Papel de Río en Plane.*Puede hacerlo Marta Roble\./).waitFor();
        await shot(page, "before");
        await page.locator(".adp-mini").getByRole("button", { name: "Quitárselo" }).click();
        const hidden = page.locator(".adp-lack").filter({ hasText: "Un cliente que no tienes" });
        await hidden.getByText(/Puede hacerlo Marta Roble\./).waitFor();
        assert.doesNotMatch(await hidden.innerText(), /Librería/);
        assert.equal(await hidden.getByRole("button").count(), 0);
        await shot(page, "after");
        // Their key is refused once. The page says that it is the key, and a minute later the button does look.
        plane.fault = () => 403;
        await leaves(page);
        await page.getByText(/No se ha podido mirar con tu clave de Plane/).waitFor();
        assert.equal(await page.getByRole("link", { name: "Tu clave de Plane" }).getAttribute("href"), "/tareas/_key/");
        await shot(page, "key");
        plane.fault = () => null;
        ahead += 61_000;
        await door(page, "Plane").getByRole("button", { name: /^Volver a mirar/ }).click();
        await door(page, "Plane").getByText("Sigue dentro").waitFor();
        assert.equal(await page.getByText(/No se ha podido mirar con tu clave de Plane/).count(), 0);
        // Hugo administered too, so only an owner closes what is left of him.
        await db.run("UPDATE role_assignments SET role='admin' WHERE user_id=$1", [HUGO]);
        await page.goto(company.address + "/equipo/");
        await row(page, "Hugo").click();
        await title(page).filter({ hasText: /^Falta sacar a Hugo/ }).waitFor();
        await page.locator(".adp-open").getByText(/solo los cambia un propietario: Marta Roble/).waitFor();
        assert.equal(await page.locator(".adp-doors").getByRole("button").count(), 0);
        await fits(page);
        await shot(page, "locked");
      });
    } finally { await browser.close(); }
  });
