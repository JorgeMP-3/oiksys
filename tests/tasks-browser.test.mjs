// Tareas and the page of its key in a browser, on a computer and on a phone, in a company just installed: the first day, from
// saying which account each person has to seeing a task in Inicio, and what is read when something is missing.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { OUTSIDE, bookshop, cafe, companyWithTasks, firstTasks, memberThere, ownerThere, someTasks } from "../test-support/company-with-tasks.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithTasks({ after }), KEY = "/tareas/_key/";
const people = [{ id: ownerThere, name: "Lucía", email: "lucia@example.test", key: "plane_api_owner" }, { id: memberThere, name: "Mateo", email: "mateo@example.test", key: "plane_api_member" }];
const said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();
// Tareas is in its frame. The page of the key is not.
const inside = (page) => page.frameLocator(".ok-stage iframe");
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
        await firstTasks(api, (a) => [grant(owner, "*"), grant(member, [a])]);
        const name = (person, account) => api(`/api${KEY}people/${person}`, "PUT", { account }), connect = (key) => api(`/api${KEY}me`, "PUT", { key });
        await use({ ...tools, company, owner, member, name, connect, go: async (path) => { await page.goto(origin + path); await (path.startsWith("/tareas/") && !path.includes("_key") ? inside(page) : page).locator("main:not([aria-busy])").waitFor(); }, enter: (who) => page.goto(`${origin}/__entrar?quien=${who}`) });
      });
    });
    const field = (page) => page.getByLabel("Pega aquí la clave"), press = (page, name) => page.getByRole("button", { name, exact: true }).click(), alerts = (page) => page.locator(".way .ok-alert");
    const paste = async (page, key) => { await field(page).fill(key); await press(page, "Conectar"); };

    open("the owner says who is who, connects, and opens a task from Inicio", async ({ page, company, go }) => {
      await go("/tareas/");
      assert.match(await said(inside(page).locator(".tar")), /Falta saber cuál es tu cuenta de Plane/);
      await inside(page).getByRole("link", { name: "Ver la conexión" }).click();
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
      await inside(page).locator(".tar-list li").first().waitFor();
      assert.deepEqual(await inside(page).locator(".tar-list b").allInnerTexts(), ["Factura de noviembre", "Revisar el presupuesto de la estantería", "Pedir las fotos nuevas", "Cartel de Reyes", "Ideas para la primavera"]);
      await inside(page).locator(".tar-list small", { hasText: "Librería Papel de Río" }).first().waitFor();
      assert.equal(await wide(page), 0);

      await go("/next/");
      const row = page.locator("[data-key]", { hasText: "Factura de noviembre" });
      await row.getByRole("link", { name: /Abrir/ }).or(row.getByRole("button", { name: /Abrir/ })).first().click();
      await inside(page).locator(".tar-one").waitFor();
      assert.match(await said(inside(page).locator(".tar-one")), /Factura de noviembre Cliente Librería Papel de Río Fecha Venció el .* Estado Por hacer Prioridad Urgente/);
      assert.equal(await inside(page).getByRole("link", { name: "Abrir en Plane" }).getAttribute("href"), `${OUTSIDE}/projects/${bookshop}/issues/${company.plane.projects[bookshop].tasks[3].id}`);
      await inside(page).getByRole("link", { name: "Todas mis tareas" }).click();
      await inside(page).locator(".tar-list").waitFor();
    });

    open("the task opens in Plane, in the same tab, and the application takes nobody anywhere else", async ({ page, company, owner, name, connect, go }) => {
      await page.context().route((url) => url.hostname.endsWith("example.test") || url.hostname === "evil.example", (route) => route.fulfill({ contentType: "text/html", body: "<title>Fuera</title><h1>Otro sitio</h1>" }));
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      await go("/tareas/");
      const at = page.url(), frame = () => page.locator(".ok-stage iframe").elementHandle().then((one) => one.contentFrame()), tell = async (what, to) => (await frame()).evaluate(([oiksys, at]) => parent.postMessage({ oiksys, at, page: null }, "*"), [what, to]);
      const other = company.address;
      for (const to of ["https://evil.example/", "https://plane.example.test/", "https://plane.example.test/demos/", "https://plane.example.test/demo/../other/", "https://plane.example.test/demo/%2e%2e/other/", "https://plane.example.test/demo/..%2fother/", "https://plane.example.test/demo/..;/other/",
        "https://plane.example.test:444/demo/", "http://plane.example.test/demo/", "https://plane.example.test@evil.example/demo/", "https://a:b@plane.example.test/demo/", "https://evil.example/https://plane.example.test/demo/", "//plane.example.test/demo/", "javascript:document.title=1", "data:text/html,a",
        "/next/", "/tareas/_KEY/", "/citas/_key/", "/tareas/_key/../../next/", "/tareas/_key", `${other}/tareas/_key/`, `${other}/next/`, "", null, 7]) await tell("open", to);
      // Nor can it be seen with the address of the page of the key above it.
      const script = await (await frame()).evaluate(() => { for (const to of ["_key/", "_KEY/", "_key"]) { try { history.pushState(null, "", location.pathname + to); } catch { /* the browser refuses it */ } } return location.pathname; });
      assert.match(script, /_key$/, "it did move by itself inside the frame");
      await page.waitForTimeout(400);
      assert.equal(page.url(), at);
      await go("/tareas/");
      await inside(page).getByRole("link", { name: /Factura de noviembre/ }).click();
      await Promise.all([page.waitForURL(`${OUTSIDE}/projects/**`), inside(page).getByRole("link", { name: "Abrir en Plane" }).click()]);
      await page.getByRole("heading", { name: "Otro sitio" }).waitFor();
      assert.equal(await page.evaluate(() => document.referrer), "");
      assert.equal(page.context().pages().length, 1, "no window opens");
      await page.goBack();
      await inside(page).locator(".tar-one").waitFor();
    });

    open("each person reads only what is theirs, and whoever has no permission, nothing", async ({ page, company, member, name, go, enter, connect }) => {
      await name(member, "mateo@example.test");
      await enter("empleado");
      await page.locator("[data-ok-home]").getByText("Conecta tu cuenta de Plane").waitFor();
      await go(KEY);
      assert.equal(await page.getByText("Quién es quién").count(), 0);
      await connect("plane_api_member");
      await go("/tareas/");
      assert.deepEqual(await inside(page).locator(".tar-list b").allInnerTexts(), ["Llamar al transportista"]);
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
      assert.match(await said(inside(page).locator(".tar")), /Conecta tu cuenta de Plane/);
    });

    open("when Plane does not answer, or not for everything, it says so and never that there are none", async ({ page, company, owner, name, connect, go }) => {
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      company.plane.fault = ({ project }) => (project === cafe ? 500 : null);
      await go("/tareas/");
      assert.match(await said(inside(page).locator(".tar")), /Faltan tareas: no se han podido leer las de Café de la Plazuela\..*3 tareas abiertas/);
      assert.equal(await inside(page).getByText("No tienes tareas abiertas").count(), 0);
    });
  });
}
