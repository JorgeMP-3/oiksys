// Tareas and the page of its key in a browser, on a computer and on a phone, in a company just installed: the first day, from
// saying which account each person has to seeing a task in Inicio, finishing it and handing it over, and what is read when something is missing.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { bookshop, cafe, companyWithTasks, firstTasks, memberThere, ownerThere, someTasks } from "../test-support/company-with-tasks.mjs";
import { connector } from "../test-support/connected-agents.mjs";
import { shortName, task, uuid } from "../test-support/invented-plane.mjs";
import { apiOf, browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithTasks({ after }), KEY = "/tareas/_key/";
const people = [{ id: ownerThere, name: "Lucía", email: "lucia@example.test", key: "plane_api_owner" }, { id: memberThere, name: "Mateo", email: "mateo@example.test", key: "plane_api_member" }];
const said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const { name, wide: computer, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, use, agents = false, kinds = [], recordPath) => test(title, { timeout: 120_000 }, async (t) => {
      const wire = agents ? connector() : null, company = await start({ projects: someTasks(), people, wire, kinds, recordPath });
      t.after(company.close);
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async (tools) => {
        const { page, origin, api } = tools, { users } = (await api("/api/admin/people")).body, id = (who) => users.find((one) => one.display_name === who).id;
        const [owner, member] = [id("Lucía Roble"), id("Mateo Lino")], grant = (person, clients) => ({ kind: "persona", user_id: person, app: "plane-tasks", action: "leer", clients });
        const [first, second] = await firstTasks(api, (a) => [grant(owner, "*"), grant(member, [a])]);
        // What is prepared says whether it was done: without it, whoever fails is the next one, far from here.
        const put = async (path, body) => { const { status, body: answer } = await api(`/api${KEY}${path}`, "PUT", body); assert.equal(status, 200, `${path}: ${status} ${JSON.stringify(answer)}`); };
        const name = (person, account) => put("people/" + person, { account }), connect = (key) => put("me", { key });
        await use({ ...tools, wire, company, owner, member, first, second, grant, name, connect, go: async (path) => { await page.goto(origin + path); await page.locator("main:not([aria-busy])").waitFor(); }, enter: (who) => page.goto(`${origin}/__entrar?quien=${who}`) });
      });
    });
    const field = (page) => page.getByLabel("Pega aquí la clave"), press = (page, name) => page.getByRole("button", { name, exact: true }).click(), alerts = (page) => page.locator(".way .ok-alert");
    const paste = async (page, key) => { await field(page).fill(key); await press(page, "Conectar"); };

    if (computer) open("the team line keeps known late work, names a missing project and leaves out the office", async ({ company, page, owner, api, name, connect, go }) => {
      assert.equal((await api("/api/admin/client-registry", "POST", { name: "La oficina" })).status, 201);
      await name(owner, people[0].email);
      await connect(people[0].key);
      const { plane } = company;
      const coffee = plane.projects[cafe];
      coffee.tasks = [task(22, { name: "Reservar el local", target_date: "2020-06-01", created_by: memberThere })];
      const wait = Promise.withResolvers();
      await page.route("**/api/tareas/v1/equipo", async route => { await wait.promise; await route.continue(); }, { times: 1 });
      await go("/tareas/");
      const line = page.locator("[data-team]"), link = page.getByRole("link", { name: "Todas las tareas en Plane" });
      assert.match(await said(line), /Mirando/);
      assert.ok(await page.getByText("Factura de noviembre").isVisible());
      assert.equal(await link.getAttribute("href"), plane.address + "/demo/workspace-views/all-issues/");
      wait.resolve();
      await line.filter({ hasText: /2 tareas del equipo/ }).waitFor();
      const all = "2 tareas del equipo van con retraso, de Lucía o sin asignar.";
      assert.equal(await said(line), all);
      const capture = async state => {
        if (process.env.AGENTS_SCREENSHOTS) await page.screenshot({ path: `${process.env.AGENTS_SCREENSHOTS}/team-${state}.png` });
      };
      await capture("office");
      const refresh = async expected => {
        const answer = page.waitForResponse(r => r.url().endsWith("/api/tareas/v1/equipo"));
        await page.evaluate(() => dispatchEvent(new Event("online")));
        await answer;
        await line.filter({ hasText: expected }).waitFor();
        assert.equal(await said(line), expected);
      };
      const gap = "Falta por leer el trabajo de Café de la Plazuela.";
      const some = "Una tarea del equipo va con retraso, de Lucía. " + gap;
      plane.fault = request => request.project === cafe && request.query.includes("expand=state,assignees") ? 503 : null;
      await refresh(some);
      await capture("unavailable");
      plane.fault = () => null;
      await refresh(all);
      coffee.members = { ...coffee.members, [ownerThere]: 5 };
      await page.emulateMedia({ colorScheme: "dark" });
      await refresh(some);
      await capture("guest");
      plane.projects[bookshop].tasks = [];
      await refresh(gap);
      coffee.guest_view_all_features = true;
      await refresh("Una tarea del equipo va con retraso y está sin asignar.");
      coffee.tasks = [];
      await refresh("El equipo no tiene tareas atrasadas en tus proyectos.");
      assert.equal(await wide(page), 0);
    });

    open("an administrator sees why a changed Plane account was disconnected, even with a warm list", async ({ api, page, owner, name, connect, go }) => {
      const account = people[0], email = account.email;
      await name(owner, email);
      await connect(account.key);
      const list = () => api("/api/tareas/v1/lista");
      assert.ok((await list()).body.items.length);
      try {
        account.email = "replacement@example.test";
        const hidden = await list();
        assert.deepEqual([hidden.status, hidden.body.state, hidden.body.items], [200, "ended", []]);
        await go(KEY);
        const warning = page.getByText(/Lucía Roble .*cerró la conexión porque la cuenta o su correo cambiaron en Plane/);
        await warning.waitFor();
        assert.match(await said(warning), /Borra allí la clave/);
        if (process.env.AGENTS_SCREENSHOTS) for (const colorScheme of ["light", "dark"]) {
          await page.emulateMedia({ colorScheme });
          await page.screenshot({ fullPage: true, path: `${process.env.AGENTS_SCREENSHOTS}/account-${computer ? "computer" : "phone"}-${colorScheme}.png` });
        }
        assert.ok(!(await said(page.locator("body"))).includes(account.email));
        assert.equal(await wide(page), 0);
      } finally { account.email = email; }
    });

    open("allow this agent to see my open tasks from Inicio, then stop it", async ({ page, wire, company, owner, name, connect, go, api }) => {
      const mine = await wire.connect(company.db, owner);
      await name(owner, people[0].email);
      await connect(people[0].key);
      await go("/next/perfil/?ver=agente");
      const allow = page.getByRole("button", { name: "Permitir · Ver mis tareas abiertas con cliente, estado y fecha" });
      await allow.click();
      const stop = page.getByRole("button", { name: "Quitar permiso · Ver mis tareas abiertas con cliente, estado y fecha" });
      await stop.waitFor();
      const notice = page.getByRole("group", { name: "La empresa ha desactivado Tareas para agentes." });
      const change = async enabled => {
        const path = "/api/admin/config", { version } = (await api(path)).body;
        assert.equal((await api(path, "PUT", { version, values: { "agent_program.plane-tasks": enabled } })).status, 200);
        await go("/next/perfil/?ver=agente");
        await page.locator(".ok-let:not([data-prepare]) summary").click();
        await stop.waitFor();
      };
      await change(false);
      await notice.getByRole("button", { name: /Quitar permiso · Ver mis tareas abiertas/ }).waitFor();
      assert.equal(await wide(page), 0);
      if (process.env.AGENTS_SCREENSHOTS) for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await page.screenshot({ path: `${process.env.AGENTS_SCREENSHOTS}/tasks-${computer ? "computer" : "phone"}-${colorScheme}.png` });
      }
      await change(true);
      assert.equal(await notice.count(), 0);
      const result = await company.readApp(mine);
      assert.equal(result.body.status, "complete");
      assert.equal(result.body.items.length, 5);
      await go("/next/");
      for (const { title } of result.body.items) await page.locator(".ok-row", { hasText: title }).first().waitFor();
      await go("/next/perfil/?ver=agente");
      await page.locator(".ok-let:not([data-prepare]) summary").click();
      await stop.click();
      await allow.waitFor();
      assert.equal((await company.readApp(mine)).status, 404);
    }, true);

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
      await page.locator(".tar-task").first().waitFor();
      assert.deepEqual(await page.locator(".tar-name").allInnerTexts(), ["Factura de noviembre", "Revisar el presupuesto de la estantería", "Pedir las fotos nuevas", "Cartel de Reyes", "Ideas para la primavera"]);
      await page.locator(".tar-client", { hasText: "Librería Papel de Río" }).first().waitFor();
      assert.equal(await wide(page), 0);
      // The one that leads is opened in Plane from here, at the address that its own page has, asked for once and only when it is pressed. If it does not come, its page opens.
      const place = `${company.plane.address}/demo/browse/${shortName(bookshop)}-${company.plane.projects[bookshop].tasks[3].created}/`, inPlane = page.getByRole("link", { name: "Abrir en Plane" }), asked = [], went = [];
      page.on("request", (request) => { if (request.url().includes("/v1/tarea?")) asked.push(request.url()); if (request.url() === place) went.push(request.headers().referer); });
      await page.route(place, (route) => route.fulfill({ contentType: "text/html", body: "<title>Plane</title>" }));
      await inPlane.dblclick();
      await page.waitForURL(place);
      assert.deepEqual([asked.length, went], [1, [undefined]]);
      await go("/tareas/");
      assert.equal(asked.length, 1);
      await page.route("**/api/tareas/v1/tarea?*", (route) => route.abort(), { times: 1 });
      await inPlane.click();
      await page.locator(".tar-one").getByRole("heading", { name: "Factura de noviembre" }).waitFor();
      await go("/tareas/");
      await page.locator(".tar-first").click();
      await page.locator(".tar-one").waitFor();

      await go("/next/");
      // On a computer it leads already, and a press on its row would open it at once.
      if (!computer) await page.locator(".ok-row", { hasText: "Factura de noviembre" }).locator(".ok-row-main").click();
      await page.locator(".ok-lead").getByRole("heading", { name: "Factura de noviembre" }).waitFor();
      await page.locator(".ok-lead").getByRole("link", { name: "Abrir", exact: true }).click();
      await page.locator(".tar-one").waitFor();
      assert.match(await said(page.locator(".tar-one")), /Factura de noviembre Cliente Librería Papel de Río(?: L)? Fecha Venció el .* Estado Por hacer Prioridad Urgente/);
      assert.equal(await inPlane.getAttribute("href"), place);
      await page.getByRole("link", { name: "Todas mis tareas" }).click();
      await page.locator(".tar-list").waitFor();
    });

    open("each person reads only what is theirs, and whoever has no permission, nothing", async ({ page, company, member, name, go, enter, connect }) => {
      await name(member, "mateo@example.test");
      await enter("empleado");
      await page.locator(".ok-row").getByText("Conecta tu cuenta de Plane").waitFor();
      await go(KEY);
      assert.equal(await page.getByText("Quién es quién").count(), 0);
      await connect("plane_api_member");
      await go("/tareas/");
      assert.deepEqual(await page.locator(".tar-name").allInnerTexts(), ["Llamar al transportista"]);
      await enter("invitado");
      assert.doesNotMatch((await page.goto(company.address + "/tareas/")).url(), /\/tareas\//);
    });

    open("the page of a client says calmly that Plane is not connected, with the way to it, until it is", async ({ page, api, company, member, first, grant, name, go, enter, connect }) => {
      // Whoever has Tareas and nothing else of a client does not read that they have to ask for more, whatever is missing.
      const only = page.getByText("solo puedes ver quién es"), client = async (link) => {
        await go(`/next/clientes/?cliente=${first}`);
        const calm = page.locator(".ok-quiet.is-away");
        if (link) await calm.getByRole("link", { name: link, exact: true }).waitFor();
        else await page.locator(".ok-cl-lead, .ok-cl-tasks").getByText("Llamar al transportista").first().waitFor();
        assert.deepEqual([await calm.count(), await page.locator(".is-lacking").count(), await only.count(), await wide(page)], [link ? 1 : 0, 0, 0, 0]);
      };
      await enter("empleado");
      await client("Tus tareas de Plane aún no están conectadas");
      await enter("dueno");
      const { id: empty } = (await api("/api/admin/client-registry", "POST", { name: "Taller Sin Nada" })).body, { version } = (await api("/api/admin/permisos")).body, both = grant(member, [first, empty]);
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: [both, { ...both, app: "clientes" }] })).status, 200);
      await name(member, "mateo@example.test");
      await enter("empleado");
      await client("Conecta tu cuenta de Plane");
      await page.locator(".ok-quiet.is-away a").click();
      await page.locator(".tar").getByText("Conecta tu cuenta de Plane").first().waitFor();
      await connect("plane_api_member");
      await client(null);
      await go(`/next/clientes/?cliente=${empty}`);
      await page.locator(".ok-cl-do").getByRole("link", { name: "Abrir Tareas" }).waitFor();
      assert.equal(await said(page.locator(".ok-cl-do")), "Abrir Tareas");
      company.plane.fault = () => 500;
      await go(`/next/clientes/?cliente=${first}`);
      await page.getByText("Falta por leer: Tareas.", { exact: true }).waitFor();
      assert.equal(await only.count(), 0);
    });

    open("whoever administers links from Tareas a client that has no project in Plane, and nobody else is told to do it", async ({ page, company, api, owner, member, grant, name, connect, go, enter }) => {
      const bakery = "Obrador Lumbre", there = company.plane.address + "/demo/projects/", third = uuid(3, 3), foot = page.locator(".tar-lacks"), box = page.locator(".tar-dialog"), address = box.getByLabel("Dirección de su proyecto en Plane"), warns = box.locator(".ok-alert");
      company.plane.projects[third] = { members: { [ownerThere]: 20 }, labels: [], tasks: [task(90, { name: "Carta de desayunos", assignees: [ownerThere] })] };
      const { body: { id } } = await api("/api/admin/client-registry", "POST", { name: bakery }), { version } = (await api("/api/admin/permisos")).body;
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: [grant(member, [id]), { ...grant(member, [id]), app: "clientes" }] })).status, 200);
      const projectOf = async () => (await api("/api/admin/client-registry")).body.clients.find((one) => one.id === id).plane?.project_id ?? null;
      // The first day, before connecting their own account.
      await go("/tareas/");
      assert.equal(await said(foot), "Uno de tus clientes no tiene proyecto en Plane, así que aquí no salen sus tareas. Enlazar con Plane");
      await press(page, "Enlazar con Plane");
      await address.waitFor();
      assert.equal(await box.getByLabel("Cliente").locator("option:checked").innerText(), bakery, "there is only one, so nothing has to be chosen");
      await press(page, "Enlazar");
      await box.getByText("Pega la dirección del proyecto.").waitFor();
      for (const wrong of ["Obrador", "https://otro.example.test/demo/projects/" + third + "/issues/", there, there + "x/issues/"]) {
        await address.fill(wrong);
        await press(page, "Enlazar");
        await box.getByText("Esa no es la dirección de un proyecto de este Plane.").waitFor();
      }
      assert.equal(await wide(page), 0);
      // One of another client is of that one for ever, and it is said whose.
      await address.fill(`${there}${bookshop}/issues/`);
      await press(page, "Enlazar");
      await warns.waitFor();
      assert.equal(await said(warns), "Ese proyecto es, o fue, de Librería Papel de Río. Un proyecto no cambia de cliente.");
      assert.equal(await projectOf(), null);
      // Somebody changes that client meanwhile: nothing is saved over it, and what was written stays for the next try.
      const { version: before } = (await api("/api/admin/client-registry")).body.clients.find((one) => one.id === id);
      assert.equal((await api("/api/admin/client-registry/" + id, "PATCH", { version: before, name: bakery + " y Café" })).status, 200);
      await address.fill(`${there}${third}/issues/`);
      await press(page, "Enlazar");
      await warns.getByText("Alguien ha cambiado ese cliente antes.").waitFor();
      assert.deepEqual([await projectOf(), await box.getByLabel("Cliente").locator("option:checked").innerText(), await address.inputValue()], [null, bakery + " y Café", `${there}${third}/issues/`]);
      // Linked, the answer is lost, and it is known all the same.
      await page.route("**/api/admin/client-registry/*", async (route) => { await route.fetch(); await route.abort(); });
      await address.fill(`${there.replace("http://", "")}${third.toUpperCase()}/issues/?layout=list`);
      await press(page, "Enlazar");
      await page.getByText(bakery + " y Café ya tiene su proyecto de Plane.").waitFor();
      assert.deepEqual([await projectOf(), await foot.count(), await box.count()], [third, 0, 0]);
      await name(owner, people[0].email); await connect(people[0].key);
      await go("/tareas/");
      await page.getByRole("link", { name: /Carta de desayunos/ }).waitFor();
      // Whoever does not administer reads what they cannot see, and who solves it.
      const { body: other } = await api("/api/admin/client-registry", "POST", { name: "Coro de la Ribera" }), now = (await api("/api/admin/permisos")).body.version;
      assert.equal((await api("/api/admin/permisos", "PUT", { version: now, changes: [grant(member, [id, other.id]), { ...grant(member, [id, other.id]), app: "clientes" }] })).status, 200);
      await name(member, people[1].email);
      await enter("empleado");
      assert.equal((await api(`/api${KEY}me`, "PUT", { key: people[1].key })).status, 200);
      await go("/tareas/");
      assert.deepEqual([await said(foot), await foot.getByRole("button").count()], ["Uno de tus clientes no tiene proyecto en Plane, así que aquí no salen sus tareas. Lo enlaza quien administra.", 0]);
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

    open("a pass that runs out on its way to the tasks, or an answer that does not come once, is not noticed", async ({ page, owner, name, connect, go }) => {
      let times = 0;
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      await page.route("**/api/tareas/v1/lista", (route) => (++times === 1 ? route.fulfill({ status: 401, json: { error: { code: "expired" } } }) : route.fallback()));
      await go("/tareas/");
      await page.getByText(/tareas abiertas/).first().waitFor();
      assert.equal(times, 2);
      // A machine that is busy: it is asked for once more before saying that it could not be read, and no more than that.
      const asks = async (status) => { times = 0; await page.unroute("**/api/tareas/v1/lista"); await page.route("**/api/tareas/v1/lista", (route) => (status(++times) ? route.fulfill({ status: 503, json: { error: { code: "unavailable" } } }) : route.fallback())); await go("/tareas/"); };
      await asks((n) => n === 1);
      await page.getByText(/tareas abiertas/).first().waitFor();
      assert.equal(times, 2);
      await asks(() => true);
      await page.getByText("No se han podido leer tus tareas de Plane.").waitFor();
      assert.equal(times, 2);
    });

    open("when Plane does not answer, or not for everything, it says so and never that there are none", async ({ page, company, owner, name, connect, go }) => {
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      company.plane.fault = ({ project }) => (project === cafe ? 500 : null);
      await go("/tareas/");
      assert.match(await said(page.locator(".tar")), /3 tareas abiertas.*Faltan tareas: no se han podido leer las de Café de la Plazuela\./);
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

    /** The owner, connected and with the permission to finish the tasks of the bookshop, and not the ones of the café. */
    const finishes = async ({ api, owner, first, name, connect }) => {
      const { version } = (await api("/api/admin/permisos")).body;
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: [{ kind: "persona", user_id: owner, app: "plane-tasks", action: "terminar", clients: [first] }] })).status, 200);
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
    };
    // Where a window has just opened or closed, a second press in the same place does nothing for half a second (twice.js).
    const moment = (page) => page.waitForTimeout(600);
    // The list takes no touch for a quarter of a second after a row has left it (`settling`, work-controls.js).
    const rowOf = (page, title) => page.locator(".ok-row", { hasText: title }), panel = (page) => page.locator(".ok-lead"), openRow = async (page, title) => { await page.waitForTimeout(300); await rowOf(page, title).locator(".ok-row-main").click(); await panel(page).getByRole("heading", { name: title }).first().waitFor(); };
    /** What was refused comes back to the list with its reason. What leads by then does not change under anybody's hand, so on a computer it may be in either. */
    const back = (page, title) => page.locator(".ok-lead, .ok-row", { hasText: title });
    /** It waits six seconds, with «Deshacer». Closing that line sends it at once. */
    const finish = async (page) => { await panel(page).getByRole("button", { name: "Terminar", exact: true }).click(); await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).waitFor(); await page.locator(".ok-done-close").click(); };

    open("a piece is created with its steps, is opened from Tareas, and is copied to another client", async ({ page, company, api, owner, name, connect, go }) => {
      const { version } = (await api("/api/admin/permisos")).body, inPlane = (project) => company.plane.projects[project].tasks.filter(({ created_by }) => created_by === ownerThere).map((one) => [one.name, one.assignees, one.target_date, one.labels]);
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      const field = (name) => page.locator(`form.tar-piece [name="${name}"]`), mark = (label) => page.locator("form.tar-piece").getByLabel(label, { exact: true });
      await go("/tareas/");
      assert.equal(await page.getByRole("button", { name: "Crear", exact: true }).count(), 0, "without the permission it is not offered");
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: ["crear", "pasar"].map((action) => ({ kind: "persona", user_id: owner, app: "plane-tasks", action, clients: "*" })) })).status, 200);
      await go("/tareas/");
      await press(page, "Crear");
      await field("client").selectOption({ label: "Librería Papel de Río" });
      await field("kind").selectOption({ label: "Vídeo" });
      await field("title").fill("Paseo por la librería");
      await field("due").fill("2027-01-15");
      await mark("web").check();
      await field("step-0").selectOption({ label: "Mateo" });
      await field("step-1").selectOption({ label: "Lucía" });
      assert.equal(await wide(page), 0);
      // The first answer is lost, and the page asks again for the same one.
      let lost = 0;
      company.plane.fault = ({ method }) => (method === "POST" && !lost++ ? "lost" : null);
      await press(page, "Crear");
      await page.getByText("«Paseo por la librería» ya está en Plane, en Librería Papel de Río, con sus 2 pasos.").waitFor();
      assert.deepEqual(inPlane(bookshop), [["Paseo por la librería", [ownerThere], "2027-01-15", ["Sale en: web", "Vídeo"]], ["Diseño gráfico · Paseo por la librería", [memberThere], "2027-01-15", []], ["Vídeo · Paseo por la librería", [ownerThere], "2027-01-15", []]]);
      assert.match(await said(page.locator(".tar-one")), /Paseo por la librería Cliente Librería Papel de Río/);

      await press(page, "Copiar a otro cliente");
      await field("client").waitFor();
      assert.deepEqual(await field("client").locator("option").allInnerTexts(), ["Café de la Plazuela"]);
      await field("title").waitFor();
      assert.deepEqual([await field("title").inputValue(), await field("due").inputValue(), await mark("web").isChecked(), await field("step-0").locator("option:checked").innerText()], ["Paseo por la librería", "", true, "Mateo"]);
      assert.equal(await wide(page), 0);
      await press(page, "Copiar");
      await page.getByText("ya está en Plane, en Café de la Plazuela, con sus 2 pasos.").waitFor();
      assert.deepEqual(inPlane(cafe), [["Paseo por la librería", [ownerThere], undefined, ["Sale en: web", "Vídeo"]], ["Diseño gráfico · Paseo por la librería", [memberThere], undefined, []], ["Vídeo · Paseo por la librería", [ownerThere], undefined, []]].map(([a, b, , d]) => [a, b, null, d]));
      const first = page.locator(".tar-one dl").getByRole("link", { name: "«Paseo por la librería», de Librería Papel de Río" });
      assert.match(await first.getAttribute("href"), new RegExp(`/browse/${shortName(bookshop)}-${company.plane.projects[bookshop].tasks.find(({ created_by }) => created_by === ownerThere).created}/$`));
      assert.equal(await wide(page), 0);
      assert.equal(company.plane.asked.filter(({ method }) => method === "PATCH").length, 2, "the people of one step of each go afterwards");
    });

    open("whoever loses their connection half way has the way to it beside the words, and what was written stays", async ({ page, company, api, owner, grant, name, connect, go }) => {
      const { version } = (await api("/api/admin/permisos")).body, field = (name) => page.locator(`form.tar-piece [name="${name}"]`), end = async () => assert.equal((await api(`/api${KEY}me`, "DELETE")).status, 200);
      const gone = (place) => place.locator(".ok-alert", { hasText: "tu cuenta de Plane ya no está conectada." }).or(place.locator(".ok-alert", { hasText: "Tu cuenta de Plane ya no está conectada." }));
      /** It opens apart: what is half written here is not left. */
      const way = async (place) => { const link = gone(place).getByRole("link", { name: "Conectar", exact: true }); await link.waitFor(); assert.deepEqual([await link.count(), await link.getAttribute("href"), await link.getAttribute("target")], [1, KEY, "_blank"]); return link; };
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: ["crear", "pasar"].map((action) => ({ ...grant(owner, "*"), action })) })).status, 200);
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      await go("/tareas/");
      await press(page, "Crear");
      await field("client").selectOption({ label: "Librería Papel de Río" });
      await field("kind").selectOption({ label: "Vídeo" });
      await field("title").fill("Paseo por la librería");
      await field("due").fill("2027-01-15");
      for (const step of ["step-0", "step-1"]) await field(step).selectOption({ label: "Lucía" });
      await end();
      await press(page, "Crear");
      const link = await way(page.locator(".tar-piece").first());
      assert.equal(await wide(page), 0);
      if (process.env.AGENTS_SCREENSHOTS) await page.screenshot({ path: `${process.env.AGENTS_SCREENSHOTS}/lost-${computer ? "computer" : "phone"}-form.png` });
      // As they would: connects in the other tab, comes back and goes on with what was written.
      const [other] = await Promise.all([page.waitForEvent("popup"), link.click()]);
      await other.getByLabel("Pega aquí la clave").fill("plane_api_owner");
      await other.getByRole("button", { name: "Conectar", exact: true }).click();
      await other.getByRole("button", { name: "Desconectar", exact: true }).waitFor();
      await other.close();
      await press(page, "Reintentar");
      assert.deepEqual([await field("title").inputValue(), await field("due").inputValue()], ["Paseo por la librería", "2027-01-15"]);
      await press(page, "Crear");
      await page.getByText("«Paseo por la librería» ya está en Plane, en Librería Papel de Río, con sus 2 pasos.").waitFor();

      // The same when it is lost before asking who can take a task.
      await go(`/tareas/?item=${bookshop}.${company.plane.projects[bookshop].tasks[0].id}`);
      await page.getByRole("button", { name: "Pasar a otra persona", exact: true }).waitFor();
      await end();
      await press(page, "Pasar a otra persona");
      await way(page.getByRole("dialog"));
      assert.equal(await wide(page), 0);
      if (process.env.AGENTS_SCREENSHOTS) await page.screenshot({ path: `${process.env.AGENTS_SCREENSHOTS}/lost-${computer ? "computer" : "phone"}-hand.png` });
    });

    open("a piece is copied to several clients at once, each with its own result", async ({ page, company, api, owner, name, connect, go, first }) => {
      const florist = uuid(3, 3), { version } = (await api("/api/admin/permisos")).body, field = (name) => page.locator(`form.tar-piece [name="${name}"]`), named = (project) => company.plane.projects[project].tasks.filter(({ created_by }) => created_by === ownerThere).map((one) => [one.name, one.assignees, one.labels]);
      // Mateo is not in the third project, and it has no label for the web.
      company.plane.projects[florist] = { members: { [ownerThere]: 20 }, tasks: [], labels: { Vídeo: uuid(53, 1) } };
      assert.equal((await api("/api/admin/client-registry", "POST", { name: "Floristería del Puente", plane_project_id: florist })).status, 201);
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: ["crear", "pasar"].map((action) => ({ kind: "persona", user_id: owner, app: "plane-tasks", action, clients: "*" })) })).status, 200);
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      const made = (await api("/api/tareas/v1/crear", "POST", { id: "00000000-0000-4000-8000-000000000002", client: first, kind: "video", title: "Paseo", labels: [Object.values(company.plane.projects[bookshop].labels)[1]], steps: [{ name: "Diseño gráfico", people: [memberThere] }, { name: "Vídeo", people: [ownerThere] }] })).body;
      assert.equal(made.done, true);
      await go("/tareas/?item=" + made.item);
      await press(page, "Copiar a otro cliente");
      await page.getByLabel("Café de la Plazuela").check();
      await page.getByLabel("Floristería del Puente").check();
      const third = page.getByLabel("Diseño gráfico, en Floristería del Puente");
      await third.waitFor();
      assert.deepEqual([await field("step-0").locator("option:checked").innerText(), await third.locator("option").allInnerTexts(), await page.locator('[name^="step-"]').count()], ["Mateo", ["Elige a la persona", "Lucía", "Nadie todavía"], 3], "only what does not fit in a client is asked apart");
      await page.getByText("Mateo no está en ese proyecto.").waitFor();
      await page.getByText("Floristería del Puente no tiene «web» en Plane: allí va sin eso.").waitFor();
      assert.equal(await wide(page), 0);
      await third.selectOption({ label: "Lucía" });
      // Plane admits nothing in the second one: the first one stays done, and only the other is asked for again.
      company.plane.fault = ({ method, project }) => (method === "POST" && project === florist ? 400 : null);
      await press(page, "Copiar");
      await page.getByText("«Paseo» ya está en Plane, en Café de la Plazuela, con sus 2 pasos.").waitFor();
      await page.getByText("Floristería del Puente: Plane no lo ha admitido, y no se ha creado nada.").waitFor();
      assert.deepEqual([await page.getByLabel("Café de la Plazuela").count(), await page.getByLabel("Floristería del Puente", { exact: true }).isChecked()], [0, true]);
      assert.equal(await wide(page), 0);
      // Plane admits no more for a while: it is said, and it goes on by itself.
      company.plane.fault = ({ project }) => (project === florist ? 429 : null);
      await press(page, "Copiar");
      await page.getByText("Plane admite pocas peticiones por minuto. Sigue solo dentro de un momento.").waitFor();
      assert.equal(await wide(page), 0);
      company.plane.fault = () => null;
      await page.getByText("«Paseo» ya está en Plane, en Floristería del Puente, con sus 2 pasos.").waitFor();
      assert.deepEqual([named(cafe), named(florist)], [[["Paseo", [ownerThere], ["Sale en: web", "Vídeo"]], ["Diseño gráfico · Paseo", [memberThere], []], ["Vídeo · Paseo", [ownerThere], []]], [["Paseo", [ownerThere], ["Vídeo"]], ["Diseño gráfico · Paseo", [ownerThere], []], ["Vídeo · Paseo", [ownerThere], []]]]);
      assert.deepEqual([await page.getByRole("button", { name: "Copiar", exact: true }).count(), await page.getByRole("link", { name: "Ver aquí" }).count()], [0, 2]);
      await press(page, "Volver");
      await page.getByRole("heading", { name: "Paseo", exact: true }).waitFor();
    });

    open("one that was left half way is said in the list, and going on creates only what is missing", async ({ page, company, api, owner, name, connect, go, first }) => {
      const { version } = (await api("/api/admin/permisos")).body, id = "00000000-0000-4000-8000-000000000001";
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: [{ kind: "persona", user_id: owner, app: "plane-tasks", action: "crear", clients: "*" }] })).status, 200);
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      company.plane.fault = ({ method, text }) => (method === "POST" && text.includes("Diseño gráfico ·") ? 429 : null);
      assert.deepEqual((({ status, body }) => [status, body.done, body.made])(await api("/api/tareas/v1/crear", "POST", { id, client: first, kind: "image", title: "Cartel", labels: [], steps: [{ name: "Diseño gráfico", people: [memberThere] }] })), [200, false, 1]);
      company.plane.fault = () => null;
      await go("/tareas/");
      await page.getByText("«Cartel» se quedó a medias: hay 1 de 2 en Plane.").waitFor();
      // The pass that runs out on its way is not noticed here either.
      let times = 0;
      await page.route("**/api/tareas/v1/crear", (route) => (++times === 1 ? route.fulfill({ status: 401, json: { error: { code: "expired" } } }) : route.fallback()));
      await press(page, "Seguir");
      await page.getByText("«Cartel» ya está en Plane, en Librería Papel de Río, con su paso.").waitFor();
      assert.deepEqual([times, company.plane.projects[bookshop].tasks.filter((one) => one.name.includes("Cartel")).length], [2, 2]);
    });

    open("a step appears in Inicio when the one it waits for is finished inside Plane, with since when and where", async ({ page, company, api, owner, name, connect, go, first }) => {
      const { version } = (await api("/api/admin/permisos")).body, tasks = company.plane.projects[bookshop].tasks, row = page.locator(".ok-row", { hasText: "Publicar · Cartel" }), item = page.locator(".tar-task", { hasText: "Publicar · Cartel" });
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: ["crear", "terminar"].map((action) => ({ kind: "persona", user_id: owner, app: "plane-tasks", action, clients: "*" })) })).status, 200);
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      const label = company.plane.projects[bookshop].labels["Sale en: web"], steps = [["Diseño gráfico", memberThere], ["Publicar", ownerThere]].map(([step, who]) => ({ name: step, people: [who] }));
      assert.equal((await api("/api/tareas/v1/crear", "POST", { id: "00000000-0000-4000-8000-000000000003", client: first, kind: "image", title: "Cartel", due: "2030-01-07", labels: [label], steps })).body.done, true);
      const picture = async (what) => { if (process.env.TASKS_SCREENSHOTS) for (const colorScheme of ["light", "dark"]) { await page.emulateMedia({ colorScheme }); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.TASKS_SCREENSHOTS}/ready-${what}-${computer ? "desk" : "phone"}-${colorScheme}.png`, fullPage: true }); } };
      await go("/next/");
      await page.locator(".ok-row", { hasText: "Factura de noviembre" }).first().waitFor();
      assert.equal(await row.count(), 0);
      await go("/tareas/");
      assert.match(await said(item), /Espera a Diseño gráfico/);
      await picture("waits");
      // Mateo finishes his in Plane. What was read a moment ago may stay for thirty seconds: creating another one takes it away.
      Object.assign(tasks.find((one) => one.name === "Diseño gráfico · Cartel"), { state: "Hecha", completed_at: new Date(Date.now() - 3 * 86400_000).toISOString() });
      assert.equal((await api("/api/tareas/v1/crear", "POST", { id: "00000000-0000-4000-8000-000000000004", client: first, kind: "image", title: "Otro", due: "2030-01-08", labels: [], steps })).body.done, true);
      await go("/next/");
      await row.first().waitFor();
      assert.match(await said(row.first()), /web · espera desde el \d+ \p{L}+(?: \d{4})? · vence el 7 ene/u);
      assert.equal(await wide(page), 0);
      await picture("home");
      await go("/tareas/");
      assert.match(await said(page.locator(".tar-task").first()), /^Publicar · Cartel .*Te espera desde el \d+ de \p{L}+(?: de \d{4})? · web/u);
      assert.equal(await wide(page), 0);
      await picture("list");
    }, false, [{ steps: ["Diseño gráfico", "Publicar"], waits: { Publicar: ["Diseño gráfico"] } }]);

    open("a damaged record leaves the list and details readable, and finishing says it was not saved", async tools => {
      const { page, company, go } = tools, task = company.plane.projects[bookshop].tasks[0];
      task.target_date = "2021-01-07";
      await finishes(tools);
      await go("/tareas/");
      const list = page.locator(".tar-task", { hasText: task.name });
      await list.waitFor();
      assert.match(await said(list), /Venció el 7 de enero de 2021/);
      await page.getByText(/Ahora no se pueden guardar cambios/).waitFor();
      assert.equal(await wide(page), 0);
      if (process.env.TASKS_SCREENSHOTS) for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await page.screenshot({ fullPage: true, path: `${process.env.TASKS_SCREENSHOTS}/read-only-${computer ? "desk" : "phone"}-${colorScheme}.png` });
      }
      await list.click();
      await page.getByText("Venció el 7 de enero de 2021").waitFor();
      await go("/next/");
      await openRow(page, task.name);
      await finish(page);
      await back(page, task.name).getByText("No se ha guardado.").first().waitFor();
      assert.ok(company.plane.asked.every(({ method }) => method === "GET"));
      assert.equal(task.state, "En curso");
    // A folder where its record should be: it cannot be opened.
    }, false, [], import.meta.dirname);

    open("a task is finished from Inicio with time to take it back, and it does not come back", async (tools) => {
      const { page, company, api, go } = tools, title = "Revisar el presupuesto de la estantería", sent = () => company.plane.asked.filter(({ method }) => method === "PATCH").length;
      await finishes(tools);
      await go("/next/");
      await rowOf(page, title).waitFor();
      assert.equal(await page.locator(".ok-rows").getByRole("button", { name: /Terminar/ }).count(), 0, "a finger that slips on the list finishes nothing");
      await openRow(page, title);
      const button = panel(page).getByRole("button", { name: "Terminar", exact: true });
      assert.equal(await button.getAttribute("title"), "Queda terminada en Plane para todo el equipo, con tu nombre.");
      await button.click();
      await page.locator(".ok-done").getByText(title).waitFor();
      assert.deepEqual([await rowOf(page, title).count(), sent()], [0, 0], "it leaves the list at once, and nothing has been sent");
      assert.equal(await page.getByText("Terminada").count(), 0, "nobody is told that it is done");
      await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).click();
      // On a phone the one that leads is not in the list as well.
      if (computer) await rowOf(page, title).waitFor();
      await panel(page).getByRole("heading", { name: title }).first().waitFor();
      assert.equal(await wide(page), 0);
      await moment(page);
      assert.equal(sent(), 0);
      await finish(page);
      await page.locator(".ok-done", { hasText: "Terminada" }).getByText(title).waitFor();
      assert.deepEqual([await rowOf(page, title).count(), sent(), company.plane.projects[bookshop].tasks[0].state], [0, 1, "Hecha"]);
      await go("/next/");
      await rowOf(page, "Factura de noviembre").waitFor();
      assert.equal(await rowOf(page, title).count(), 0);
      // Of a client where they may only see: neither here nor asking directly.
      await openRow(page, "Cartel de Reyes");
      assert.equal(await panel(page).getByRole("button", { name: "Terminar" }).count(), 0);
      const { items } = (await api("/api/tareas/v1/inicio")).body, { id, revision, completion } = items.find((one) => one.title === "Cartel de Reyes"), { status, body } = await api("/api/tareas/v1/inicio", "POST", { id, revision, done: true });
      assert.deepEqual([completion, status, body.error.code, sent()], [undefined, 403, "forbidden", 1]);
    });

    /** Two quick presses in the middle of a button, as many people do, with so many milliseconds between them. */
    const twice = async (page, button, between) => { const { x, y, width, height } = await button.boundingBox(), at = [x + width / 2, y + height / 2], press = () => (computer ? page.mouse.click(...at) : page.touchscreen.tap(...at)); await press(); if (between) await page.waitForTimeout(between); await press(); };
    open("two quick presses on «Terminar» finish the task once, and do nothing with the one that takes its place", async (tools) => {
      const { page, company, go } = tools, sent = () => company.plane.asked.filter(({ method }) => method === "PATCH").length;
      await finishes(tools);
      await go("/next/");
      for (const [n, title, between] of [[1, "Factura de noviembre", 0], [2, "Pedir las fotos nuevas", 180]]) {
        await openRow(page, title);
        await twice(page, panel(page).getByRole("button", { name: "Terminar", exact: true }), between);
        await moment(page);
        assert.deepEqual([await rowOf(page, title).count(), sent()], [0, n - 1], `${between} ms`);
        await page.locator(".ok-done", { hasText: title }).waitFor();
        await page.locator(".ok-done-close").click();
        await page.locator(".ok-done", { hasText: "Terminada" }).getByText(title).waitFor();
        assert.deepEqual([new URL(page.url()).pathname, sent()], ["/next/", n], `${between} ms`);
      }
      // Whoever leaves the page has decided: it is sent then.
      await openRow(page, "Revisar el presupuesto de la estantería");
      await panel(page).getByRole("button", { name: "Terminar", exact: true }).click();
      await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).waitFor();
      await page.goto("about:blank");
      for (let i = 0; i < 50 && sent() < 3; i++) await new Promise((done) => setTimeout(done, 100));
      assert.equal(sent(), 3);
    });

    open("a task that is handed over in Plane while it is open here is only no longer in the list, also once somebody has said that it is finished", async (tools) => {
      const { page, company, api, go } = tools, tasks = company.plane.projects[bookshop].tasks, sent = () => company.plane.asked.filter(({ method }) => method === "PATCH").length, line = page.locator(".ok-done");
      await finishes(tools);
      await go("/next/");
      // The list reads itself again when they come back. An old press before takes away what was kept of it for thirty seconds.
      const away = async (one) => { Object.assign(one, { assignees: [memberThere], updated_at: "2026-12-28T10:40:00.000000Z" }); assert.equal((await api("/api/tareas/v1/inicio", "POST", { id: `${bookshop}.${tasks[0].id}`, revision: "old", done: true })).status, 409); await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); };
      await openRow(page, "Factura de noviembre");
      await away(tasks[3]);
      await line.getByText("Ya no está en tu lista").waitFor();
      assert.match(await said(line), /Factura de noviembre/);
      await openRow(page, "Pedir las fotos nuevas");
      await panel(page).getByRole("button", { name: "Terminar", exact: true }).click();
      await line.getByRole("button", { name: "Deshacer" }).waitFor();
      await away(tasks[1]);
      await moment(page);
      await page.locator(".ok-done-close").click();
      await line.getByText("Ya no está en tu lista").waitFor();
      assert.match(await said(line), /Pedir las fotos nuevas/);
      assert.deepEqual([await page.getByText("Esto ya no está pendiente").count(), tasks[1].state], [0, "Por hacer"]);
    });

    open("a task that could not be finished says why, and what nobody knows is looked at", async (tools) => {
      const { page, company, api, owner, grant, go } = tools, tasks = company.plane.projects[bookshop].tasks, sent = () => company.plane.asked.filter(({ method }) => method === "PATCH").length;
      await finishes(tools);
      await go("/next/");
      // Somebody finishes it in Plane while it is open here.
      await openRow(page, "Factura de noviembre");
      Object.assign(tasks[3], { state: "Hecha", updated_at: "2026-12-28T10:30:00.000000Z" });
      await finish(page);
      await page.locator(".ok-done", { hasText: "Ya no está en tu lista" }).waitFor();
      assert.deepEqual([await rowOf(page, "Factura de noviembre").count(), sent()], [0, 0]);
      // Plane does it and does not say so.
      await openRow(page, "Pedir las fotos nuevas");
      company.plane.fault = ({ method }) => (method === "PATCH" ? "lost" : sent() ? 500 : null);
      await finish(page);
      await back(page, "Pedir las fotos nuevas").getByText("No se sabe si se ha guardado.").first().waitFor({ timeout: 15_000 });
      company.plane.fault = () => null;
      await back(page, "Pedir las fotos nuevas").getByRole("button", { name: "Comprobar" }).first().click();
      await page.locator(".ok-done", { hasText: "Ya no está en tu lista" }).waitFor();
      assert.deepEqual([sent(), tasks[1].state], [1, "Hecha"]);
      // The permission goes between seeing it and pressing.
      await openRow(page, "Revisar el presupuesto de la estantería");
      const { version } = (await api("/api/admin/permisos")).body;
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: [{ ...grant(owner, null), action: "terminar" }] })).status, 200);
      await finish(page);
      await back(page, "Revisar el presupuesto de la estantería").getByText("Ya no tienes permiso para esto.").first().waitFor();
      if (!(await panel(page).getByRole("heading", { name: "Revisar el presupuesto de la estantería" }).count())) await openRow(page, "Revisar el presupuesto de la estantería");
      assert.deepEqual([await panel(page).getByRole("button", { name: "Terminar" }).count(), sent(), tasks[0].state], [0, 1, "En curso"]);
    });

    open("a task that is only of one person is handed over from its page, and it is in the list of the other one", async ({ page, company, api, owner, member, grant, name, connect, go, enter }) => {
      const { tasks } = company.plane.projects[bookshop], title = "Revisar el presupuesto de la estantería", here = `/tareas/?item=${bookshop}.${tasks[0].id}`, sent = () => company.plane.asked.filter(({ method }) => method === "PATCH").length;
      const { version } = (await api("/api/admin/permisos")).body, question = page.getByRole("dialog"), start = page.getByRole("button", { name: "Pasar a otra persona", exact: true });
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: [{ ...grant(owner, "*"), action: "pasar" }] })).status, 200);
      await name(owner, "lucia@example.test"); await name(member, "mateo@example.test");
      await connect("plane_api_owner");
      await go(here);
      await start.click();
      await question.getByText("Nadie más puede recibirla todavía.").waitFor();
      assert.equal(await question.getByRole("button", { name: "Pasar" }).isDisabled(), true);
      await question.getByRole("button", { name: "Cancelar" }).click();
      assert.deepEqual([await question.count(), sent()], [0, 0]);
      // The other one connects their account. Whoever may only see has no way to hand theirs over.
      await enter("empleado"); await connect("plane_api_member");
      await go(`/tareas/?item=${bookshop}.${tasks[2].id}`);
      assert.deepEqual([await page.getByRole("link", { name: "Abrir en Plane" }).count(), await start.count()], [1, 0]);
      await enter("dueno"); await go(here);
      await start.click();
      await question.getByLabel("Persona").selectOption({ label: "Mateo" });
      assert.match(await said(question), /¿A quién le pasas «Revisar el presupuesto de la estantería»\?.*Sale de tu lista y entra en la suya\./);
      assert.equal(await wide(page), 0);
      // Nobody knows what became of it: it is said with the task as it is in Plane now, and not that it was handed over.
      company.plane.fault = ({ method }) => (method === "PATCH" ? 500 : null);
      await question.getByRole("button", { name: "Pasar", exact: true }).click();
      await page.getByText("No se sabe si se ha pasado.").waitFor();
      assert.deepEqual([await question.count(), await start.count(), tasks[0].assignees], [0, 1, [ownerThere]]);
      company.plane.fault = () => null;
      // The other one stops seeing that client, and she closes the window before the answer comes: the second Escape does. The page says it.
      await start.click();
      await question.getByLabel("Persona").selectOption({ label: "Mateo" });
      const may = async (action, clients) => { const { version: now } = (await api("/api/admin/permisos")).body; assert.equal((await api("/api/admin/permisos", "PUT", { version: now, changes: [{ ...grant(member, clients), action }] })).status, 200); };
      await may("leer", null);
      await page.route("**/v1/pasar", async (route) => { await page.waitForTimeout(1000); await route.continue(); });
      await question.getByRole("button", { name: "Pasar", exact: true }).click();
      for (let n = 0; n < 3; n++) { await page.keyboard.press("Escape"); await page.waitForTimeout(100); }
      await page.getByText("Esa persona ya no puede recibirla.").waitFor();
      await page.unroute("**/v1/pasar");
      if (await question.count()) await question.getByRole("button", { name: "Cancelar" }).click();
      await may("leer", "*");
      // Her key stops working. The way out looks at it again a minute later at most, so she connects again.
      await start.click();
      await question.getByLabel("Persona").selectOption({ label: "Mateo" });
      company.plane.dead.add("plane_api_owner");
      await question.getByRole("button", { name: "Pasar", exact: true }).click();
      await page.getByText("No se ha pasado: tu cuenta de Plane ya no está conectada.").waitFor();
      assert.deepEqual([sent(), tasks[0].assignees], [1, [ownerThere]]);
      company.plane.dead.delete("plane_api_owner"); await connect("plane_api_owner");
      await go(here);
      await start.click();
      await question.getByLabel("Persona").selectOption({ label: "Mateo" });
      await twice(page, question.getByRole("button", { name: "Pasar", exact: true }), 100);
      await page.getByText(`«${title}» es ahora de Mateo.`).waitFor();
      assert.deepEqual([new URL(page.url()).search, await page.locator(".tar-task", { hasText: title }).count(), sent(), tasks[0].assignees], ["", 0, 2, [memberThere]]);
      await go(here);
      await page.getByText("Esa tarea ya no es tuya.").waitFor();
      // One of several people is not handed over from here.
      const shared = company.plane.projects[cafe].tasks[0];
      await go(`/tareas/?item=${cafe}.${shared.id}`);
      await page.getByText("Esta tarea es de varias personas. Quién la lleva se cambia en Plane.").waitFor();
      assert.equal(await start.count(), 0);
      await enter("empleado"); await go("/next/");
      await rowOf(page, title).waitFor();
    });

    open("with one project closed and no tasks in the other, Inicio does not say that nothing is pending", async (tools) => {
      const { page, company, owner, name, connect, go } = tools;
      await go("/next/");
      await rowOf(page, "Tus tareas de Plane aún no están conectadas").waitFor();
      await name(owner, "lucia@example.test");
      await connect("plane_api_owner");
      company.plane.projects[bookshop].tasks = [];
      company.plane.fault = ({ project }) => (project === cafe ? 403 : null);
      await go("/next/");
      await page.getByText("No ves nada pendiente").waitFor();
      await page.getByText("De algún cliente no puedes ver lo que hay en Tareas.").waitFor();
      assert.doesNotMatch(await said(page.locator("main")), /No tienes nada pendiente|Puede faltar algo/);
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
