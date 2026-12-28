// Tareas and the page of its key in a browser, on a computer and on a phone, in a company just installed: the first day, from
// saying which account each person has to seeing a task in Inicio, and what is read when something is missing.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { bookshop, cafe, companyWithTasks, firstTasks, memberThere, ownerThere, someTasks } from "../test-support/company-with-tasks.mjs";
import { apiOf, browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithTasks({ after }), KEY = "/tareas/_key/";
const people = [{ id: ownerThere, name: "Lucía", email: "lucia@example.test", key: "plane_api_owner" }, { id: memberThere, name: "Mateo", email: "mateo@example.test", key: "plane_api_member" }];
const said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, use) => test(title, { timeout: 120_000 }, async (t) => {
      const company = await start({ projects: someTasks(), people });
      t.after(company.close);
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async (tools) => {
        const { page, origin, api } = tools, { users } = (await api("/api/admin/people")).body, id = (who) => users.find((one) => one.display_name === who).id;
        const [owner, member] = [id("Lucía Roble"), id("Mateo Lino")], grant = (person, clients) => ({ kind: "persona", user_id: person, app: "plane-tasks", action: "leer", clients });
        const [first, second] = await firstTasks(api, (a) => [grant(owner, "*"), grant(member, [a])]);
        const name = (person, account) => api(`/api${KEY}people/${person}`, "PUT", { account }), connect = (key) => api(`/api${KEY}me`, "PUT", { key });
        await use({ ...tools, company, owner, member, first, second, grant, name, connect, go: async (path) => { await page.goto(origin + path); await page.locator("main:not([aria-busy])").waitFor(); }, enter: (who) => page.goto(`${origin}/__entrar?quien=${who}`) });
      });
    });
    const field = (page) => page.getByLabel("Pega aquí la clave"), press = (page, name) => page.getByRole("button", { name, exact: true }).click(), alerts = (page) => page.locator(".way .ok-alert");
    const paste = async (page, key) => { await field(page).fill(key); await press(page, "Conectar"); };

    open("the owner says who is who, connects, and opens a task from Inicio", async ({ page, company, go }) => {
      await go("/tareas/");
      assert.match(await said(page.locator(".tar")), /Falta saber cuál es tu cuenta de Plane/);
      await page.getByRole("link", { name: "Ver la conexión" }).click();
      await page.getByText("Puedes decirlo tú, aquí abajo.").waitFor();
      assert.equal(await field(page).count(), 0, "without a name there is no field");
      await page.getByLabel("Correo de Lucía Roble").fill("lucia@example.test");
      await page.locator("li", { hasText: "Lucía Roble" }).getByRole("button", { name: "Guardar" }).click();
      await field(page).waitFor();
      const there = page.getByRole("link", { name: "Abrir Plane" });
      assert.deepEqual([await there.getAttribute("href"), await there.getAttribute("target"), await there.getAttribute("rel")], [company.plane.address + "/settings/profile/api-tokens/", "_blank", "noopener noreferrer"]);
      assert.equal(await wide(page), 0, "nothing goes out by the side");

      // Whatever is answered, the key leaves the field, and nothing keeps it.
      for (const [key, answer] of [["plane_api_wrong", /no acepta esa clave/], ["plane_api_member", /es de otra cuenta/]]) {
        await paste(page, key);
        await alerts(page).getByText(answer).waitFor();
        assert.equal(await field(page).inputValue(), "");
      }
      await paste(page, "plane_api_owner");
      await alerts(page).getByText("Conectado.").waitFor();
      assert.deepEqual(await page.evaluate(() => [document.documentElement.outerHTML.includes("plane_api"), JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]).includes("plane_api")]), [false, false]);
      assert.ok(!company.received.some((line) => line.includes("_key")));

      await page.getByRole("link", { name: "Ir a la aplicación" }).click();
      await page.locator(".tar-list li").first().waitFor();
      assert.deepEqual(await page.locator(".tar-list b").allInnerTexts(), ["Factura de noviembre", "Revisar el presupuesto de la estantería", "Pedir las fotos nuevas", "Cartel de Reyes", "Ideas para la primavera"]);
      await page.locator(".tar-list small", { hasText: "Librería Papel de Río" }).first().waitFor();
      assert.equal(await wide(page), 0);

      await go("/next/");
      await page.locator(".ok-row", { hasText: "Factura de noviembre" }).locator(".ok-row-main").click();
      await page.locator(".ok-panel").getByRole("link", { name: "Abrir", exact: true }).click();
      await page.locator(".tar-one").waitFor();
      assert.match(await said(page.locator(".tar-one")), /Factura de noviembre Cliente Librería Papel de Río Fecha Venció el .* Estado Por hacer Prioridad Urgente/);
      assert.equal(await page.getByRole("link", { name: "Abrir en Plane" }).getAttribute("href"), `${company.plane.address}/demo/projects/${bookshop}/issues/${company.plane.projects[bookshop].tasks[3].id}`);
      await page.getByRole("link", { name: "Todas mis tareas" }).click();
      await page.locator(".tar-list").waitFor();
    });

    open("each person reads only what is theirs, and whoever has no permission, nothing", async ({ page, company, member, name, go, enter, connect }) => {
      await name(member, "mateo@example.test");
      await enter("empleado");
      await page.locator("[data-ok-home]").getByText("Conecta tu cuenta de Plane").waitFor();
      await go(KEY);
      assert.equal(await page.getByText("Quién es quién").count(), 0);
      await connect("plane_api_member");
      await go("/tareas/");
      assert.deepEqual(await page.locator(".tar-list b").allInnerTexts(), ["Llamar al transportista"]);
      await enter("invitado");
      assert.doesNotMatch((await page.goto(company.address + "/tareas/")).url(), /\/tareas\//);
    });

    open("whoever disconnects reads what is left to do in Plane, and that nothing is seen meanwhile", async ({ page, company, owner, name, connect, go }) => {
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      await go(KEY);
      await press(page, "Desconectar");
      await alerts(page).getByText("OikSys ya no tiene tu clave").waitFor();
      await alerts(page).getByText("puede seguir valiendo en Plane").waitFor();
      assert.match(await said(page.locator("main")), /Claves que pueden seguir valiendo en Plane .*Lucía Roble \(lucia@example\.test\)/);
      assert.deepEqual(company.keys(), []);
      await go("/tareas/");
      assert.match(await said(page.locator(".tar")), /Conecta tu cuenta de Plane/);
    });

    open("when Plane does not answer, or not for everything, it says so and never that there are none", async ({ page, company, owner, name, connect, go }) => {
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      company.plane.fault = ({ project }) => (project === cafe ? 500 : null);
      await go("/tareas/");
      assert.match(await said(page.locator(".tar")), /Faltan tareas: no se han podido leer las de Café de la Plazuela\..*3 tareas abiertas/);
      assert.equal(await page.getByText("No tienes tareas abiertas").count(), 0);
    });

    open("with one project closed by Plane, the page of that client does not say that nothing is pending", async ({ page, company, owner, second, name, connect, go }) => {
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      company.plane.fault = ({ project }) => (project === cafe ? 403 : null);
      await go("/next/clientes/?cliente=" + second);
      await page.getByText("Falta por leer: Tareas.", { exact: true }).waitFor();
      assert.doesNotMatch(await said(page.locator("main")), /nada pendiente/);
      await go("/tareas/");
      await page.getByText("En Plane no estás en el proyecto de Café de la Plazuela.").waitFor();
    });

    open("with the page open, a failure takes nothing away, and whoever loses the permission or the client sees nothing more", async ({ page, origin, company, member, first, grant, connect, go, enter }) => {
      // Whoever administers, in another browser.
      const desk = await browser.newContext(context), other = await desk.newPage(), rule = apiOf(other), title = "Llamar al transportista", there = page.getByText(title);
      try {
        await other.goto(origin + "/__entrar?quien=dueno");
        const set = async (...changes) => { const { version } = (await rule("/api/admin/permisos")).body; assert.equal((await rule("/api/admin/permisos", "PUT", { version, changes })).status, 200); };
        const { id } = company.plane.projects[bookshop].tasks.find((one) => one.name === title), back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await enter("empleado");
        for (const [path, lost] of [["/tareas/", grant(member, null)], [`/tareas/?item=${bookshop}.${id}`, grant(member, null)], ["/tareas/", { ...grant(member, []), app: "clientes" }]]) {
          await set(grant(member, [first]), { ...grant(member, [first]), app: "clientes" });
          await rule(`/api${KEY}people/${member}`, "PUT", { account: "mateo@example.test" });
          await connect("plane_api_member");
          await go(path);
          await there.waitFor();
          await page.route("**/api/tareas/v1/**", (route) => route.fulfill({ status: 503, json: {} }));
          await back();
          await page.getByText("No se han podido poner al día tus tareas").waitFor();
          assert.equal(await there.count(), 1, "a failure is not a refusal");
          await page.unroute("**/api/tareas/v1/**");
          await set(lost);
          await back();
          await page.getByText("No tienes permiso para entrar en Tareas").waitFor();
          assert.equal(await there.count(), 0);
        }
      } finally { await desk.close(); }
    });
  });
}
