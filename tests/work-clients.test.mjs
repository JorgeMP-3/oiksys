// Clientes as a person uses it in the example agency, with the real registry behind: in Chromium and in WebKit (the
// engine of Safari), on a computer and on a phone. The clients of the registry are the same to read and to write.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { noBrowser, sameWork } from "../test-support/same-work.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/tools.mjs";

const REGISTRY = "/api/admin/client-registry";
let demo, names; // The name of each client of the example, by its ID, before any test.
before(async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER, news: "vacio" }); });
after(() => demo?.close());

test("Inicio and the list of clients say the same to each person of the agency", { skip: noBrowser, timeout: 240_000 }, (t) => sameWork(t, demo.address, ["admin", "management", "studio", "paid", "accounts"]));

const client = (page, name) => page.locator("[data-client-row]", { hasText: name });
const withFigures = page => page.locator(".ok-directory-foot summary").click();
const figureRow = (page, name) => page.locator(".ok-directory-figures .ok-client", { hasText: name });
/** Out of the open client: with «Clientes» of the bar at the top, or on a phone with the way back. */
const back = async (page, wide) => { await (wide ? page.locator(".ok-topnav").getByRole("link", { name: "Clientes", exact: true }) : page.locator("[data-ok-back]")).click(); await page.waitForSelector(".ok-cl", { state: "detached" }); };
/** The menu of the open client, and what is chosen in it. */
const act = async (page, wide, name) => { await page.getByRole("button", { name: "Más de este cliente" }).click(); await page.getByRole(wide ? "menuitem" : "button", { name, exact: true }).click(); };

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, path, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready: ".ok-client, .ok-none" }, async (tools) => {
      // Each one starts with the names of the example, whatever the one before did.
      const { clients = [] } = (await tools.api(REGISTRY)).body; // A role without the registry changes no name.
      if (clients.length) names ??= new Map(clients.map((own) => [own.id, own.name]));
      for (const own of clients) if (names.has(own.id) && names.get(own.id) !== own.name) assert.equal((await tools.api(`${REGISTRY}/${own.id}`, "PATCH", { version: own.version, name: names.get(own.id) })).status, 200);
      await tools.page.reload();
      await tools.page.waitForSelector(".ok-client");
      await use(tools);
    }));

    if (wide) open("the directory tabs fit inside the coloured column with three or four names", "/next/clientes/?rol=admin", async ({ page, origin }) => {
      const tabs = page.locator(".ok-topnav > ul > li"), lead = page.locator(".ok-directory-lead"), right = node => node.getBoundingClientRect().right;
      for (const count of [4, 3]) {
        if (count === 3) await page.goto(origin + "/next/clientes/?rol=accounts");
        await lead.waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await tabs.count(), count);
        for (const [width, height] of [[1280, 720], [1440, 900], [3440, 1409]]) {
          await page.setViewportSize({ width, height });
          assert.ok(await tabs.last().evaluate(right) <= await lead.evaluate(right), `${count} tabs at ${width}`);
        }
      }
    });

    if (!wide) open("the office strip aligns the empty message and the latest note under its name on a phone", "/next/clientes/", async ({ page }) => {
      const office = { id: "cl_office", name: "La oficina" }, texts = [], strip = page.locator(".ok-directory-office");
      await page.route("**/api/bff/v1/my-clients", async route => {
        const response = await route.fetch(), body = await response.json();
        await route.fulfill({ response, json: { ...body, clients: [...body.clients, office] } });
      });
      await page.route("**/api/bff/v1/clients/cl_office/context", route => route.fulfill({ json: { schema_version: "oiksys.context.v1", client: office, texts } }));
      const check = async words => {
        await page.reload();
        const title = strip.locator(".ok-directory-office-title b"), line = strip.locator(".ok-directory-office-title small"), detail = strip.getByText(words, { exact: true });
        await detail.waitFor();
        await page.evaluate(() => document.fonts.ready);
        for (const width of [390, 360]) {
          await page.setViewportSize({ width, height: 844 });
          const text = node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            // One box for each line: WebKit gives one for each word.
            return [...range.getClientRects()].map(({ x, top, bottom }) => ({ x, top, bottom })).filter(({ top }, i, all) => !i || top !== all[i - 1].top);
          };
          const name = await title.evaluate(text), sub = await line.evaluate(text), next = await detail.evaluate(text);
          assert.equal(name.length, 1);
          assert.deepEqual([sub[0].x, next[0].x], [name[0].x, name[0].x]);
          assert.ok(next[0].top >= sub.at(-1).bottom);
        }
      };
      await check("Se llena con lo que preguntáis");
      texts.push({ id: "note", version: 1, title: "Cómo se piden las vacaciones", text: "Por correo.", written_by: { id: "olga", display_name: "Olga Ejemplo" }, written_at: new Date().toISOString() });
      await check(texts[0].title);
      await strip.locator(".ok-face").waitFor();
    });

    open("the list has the figures of each client, and what is not known is not a zero", "/next/clientes/", async ({ page }) => {
      assert.equal(await page.locator(".ok-client").count(), 5);
      await withFigures(page);
      await page.waitForSelector(".ok-client .ok-client-n"); // The total holds its place before there are figures.
      assert.match(await figureRow(page, "Hotel Cala Surna").innerText(), /318/);
      assert.match(await figureRow(page, "Academia Trazal").innerText(), /Sin anuncios/);
    });

    open("whoever has no access is told whom to ask, by name", "/next/clientes/?rol=paid", async ({ page }) => {
      const me = await page.evaluate(() => JSON.parse(document.querySelector("#ok-data").textContent).person.name), names = [me, "Berta Prueba", "Olga Prueba"];
      let status = 200, clients = { status: 403, json: {} };
      await page.route("**/api/bff/v1/administrators", (route) => route.fulfill({ status, json: { schema_version: "oiksys.bff-administrators.v1", administrators: names.map((name) => ({ name })) } }));
      await page.route("**/api/anuncios/v1/clients", (route) => route.fulfill({ status: 403, json: {} }));
      const said = async (sentence) => { await page.reload(); await page.getByText(sentence, { exact: true }).waitFor(); };
      // Nobody is told to ask themselves.
      await said("No tienes acceso a Anuncios, así que la lista va sin sus cifras. Si lo necesitas, pídeselo a Berta Prueba u Olga Prueba.");
      // On a phone the warning may arrive before the first group of clients.
      await page.locator("[data-client-row]").first().waitFor();
      assert.equal(await page.locator(".ok-directory-foot summary, .ok-client-head, .ok-client-total").count(), 0, "no figures or way to open them");
      await page.route("**/api/bff/v1/my-clients", (route) => route.fulfill(clients));
      await said("Tu cuenta no tiene acceso a los clientes. Si lo necesitas, pídeselo a Berta Prueba u Olga Prueba.");
      clients = { json: { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: true, clients: [] } };
      await said("Te los dan Berta Prueba u Olga Prueba");
      status = 503;
      await said("Te los da quien administra");
    });

    open("whoever registers the clients and sees none is told how many there are, and never that there is none when it is not known", "/next/clientes/", async ({ page }) => {
      let down = false, known = true;
      await page.route("**/api/bff/v1/my-clients", (route) => route.fulfill({ json: { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: known, clients: [] } }));
      await page.route("**" + REGISTRY, (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.continue()));
      const none = page.locator(".ok-none"), there = none.getByText("Hay 5 clientes y no ves ninguno");
      await page.reload();
      await there.waitFor();
      assert.match(await none.getByRole("link", { name: "Abrir Administración" }).getAttribute("href"), /^\/equipo\/\?abre=[0-9a-f-]{36}$/, "their own page");
      assert.equal(await page.locator("[data-ok-count]").textContent(), "", "a zero would say that there is none");
      await none.getByText("No tienes permiso para verlos. Dátelo en Administración, en tu nombre o en tu puesto.").waitFor();
      // While Plane does not say of which ones they are, that they may not see them is not known.
      known = false;
      await page.reload();
      await none.getByText("Sin Plane, hace falta permiso para verlos. Dátelo en Administración, en tu nombre o en tu puesto.").waitFor();
      await page.getByText("Plane no responde: puede faltar algún cliente.").waitFor();
      known = true;
      down = true;
      await page.reload();
      await none.getByText("No se han podido cargar los clientes").waitFor();
      down = false;
      await none.getByRole("button", { name: "Reintentar" }).click();
      await there.waitFor();
    });

    open("a client opens in the whole page, and going back finds everything as it was", "/next/clientes/", async ({ page, focused }) => {
      await page.getByLabel("Filtrar clientes").fill("cal");
      assert.equal(await page.locator(".ok-client").count(), 2);
      await client(page, "Panadería Calamiga").getByRole("link").press("Enter");
      await page.waitForSelector('[data-block="ads"] .ok-figures');
      assert.equal(await page.locator("#ok-client-title").innerText(), "Panadería Calamiga");
      assert.match(await page.title(), /^Panadería Calamiga/);
      assert.ok(await page.locator(".ok-list-area").isHidden(), "the list is not beside it");
      await page.getByRole("combobox", { name: "Periodo" }).selectOption("last_7_days");
      await page.waitForFunction(() => /^4\d/.test(document.querySelector('[data-block="ads"] .ok-figures dd')?.textContent));
      await page.reload();
      await page.waitForSelector('[data-block="ads"] .ok-figures');
      assert.equal(await page.getByRole("combobox", { name: "Periodo" }).inputValue(), "last_7_days", "the period is kept");
      await back(page, wide);
      assert.equal(await page.getByLabel("Filtrar clientes").inputValue(), "cal", "and the filter");
      assert.equal(await focused(), await client(page, "Panadería Calamiga").getAttribute("data-key"));
      // From the end of the list it opens at its beginning, and the list comes back where it was.
      await page.getByLabel("Filtrar clientes").fill("");
      await page.setViewportSize({ width: page.viewportSize().width, height: 480 });
      const last = page.locator(".ok-client").last(), at = () => page.evaluate(() => scrollY);
      await last.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      const before = await at();
      assert.ok(before > 0, "the list is longer than the window");
      await last.getByRole("link").press("Enter");
      await page.locator(".ok-cl-top").waitFor();
      assert.equal(await at(), 0);
      await page.goBack();
      await last.waitFor();
      assert.ok(Math.abs(await at() - before) < 60, `${before} and ${await at()}`);
    });

    open("after a change, a list that cannot be read says that it is the one of before, with a client open and without", "/next/clientes/", async ({ page }) => {
      const problem = page.getByRole("alert").filter({ hasText: "No se ha podido volver a cargar la lista." }), title = page.locator("#ok-client-title"), did = page.locator(".ok-done"), LIST = "**/api/bff/v1/my-clients";
      const down = () => page.route(LIST, (route) => route.fulfill({ status: 503, json: {} })), named = async (text) => { await title.getByText(text, { exact: true }).waitFor(); await problem.waitFor(); assert.equal(await problem.count(), 1, "it is said once"); };
      const retry = async () => { await page.unroute(LIST); await problem.getByRole("button", { name: "Reintentar" }).click(); await problem.waitFor({ state: "detached" }); };
      const rename = async (text) => {
        await act(page, wide, "Cambiar nombre");
        await page.getByLabel("Nombre del cliente").fill(text);
        await page.getByRole("button", { name: "Guardar nombre" }).click();
        await did.getByText("Nombre cambiado").waitFor();
      };
      await client(page, "Gimnasio Ritmara").getByRole("link").press("Enter");
      await down();
      await rename("Ritmara Centro");
      await named("Ritmara Centro");
      // Taking it back is a change too.
      await did.getByRole("button", { name: "Deshacer" }).click();
      await named("Gimnasio Ritmara");
      await retry();
      assert.equal(await title.textContent(), "Gimnasio Ritmara");
      await down();
      await rename("Ritmara Norte");
      await named("Ritmara Norte");
      await back(page, wide);
      await problem.waitFor();
      assert.equal(await page.locator(".ok-client").count(), 5);
      await retry();
      await client(page, "Ritmara Norte").waitFor();
    });

    open("what is being written is not taken by a list that fails when they come back, and it is saved without it", "/next/clientes/", async ({ page }) => {
      const LIST = "**/api/bff/v1/my-clients", field = page.getByLabel("Nombre del cliente"), down = page.locator(".ok-none", { hasText: "No se han podido cargar los clientes" });
      const kept = async (text) => assert.deepEqual([await field.isVisible(), await field.inputValue(), await field.evaluate((one) => document.activeElement === one)], [true, text, true]);
      const away = async () => {
        await page.route(LIST, (route) => route.fulfill({ status: 503, json: {} }));
        await page.evaluate(() => { const now = Date.now, set = (hidden) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); }; set(true); Date.now = () => now() + 61_000; set(false); Date.now = now; });
        await down.waitFor({ state: "attached" });
        await page.locator(".ok-covered").waitFor({ state: "detached" });
      };
      // The first retry returns to the directory. The second opens the renamed client, without a list behind it.
      const again = async () => { await page.unroute(LIST); await down.getByRole("button", { name: "Reintentar" }).click(); await down.waitFor({ state: "detached" }); };
      await page.getByRole("button", { name: "Nuevo cliente" }).click();
      await field.fill("Flores Estrella");
      await away();
      await kept("Flores Estrella");
      await page.getByRole("button", { name: "Dejarlo" }).click();
      await again();
      await client(page, "Gimnasio Ritmara").getByRole("link").press("Enter");
      await act(page, wide, "Cambiar nombre");
      await field.fill("Ritmara Playa");
      await away();
      await kept("Ritmara Playa");
      assert.doesNotMatch(await page.evaluate(() => document.title + document.body.textContent), /Gimnasio Ritmara|Panadería Calamiga/, "nothing of what the list had");
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      await page.locator(".ok-done").getByText("Nombre cambiado").waitFor();
      await again();
      await page.locator("#ok-client-title").getByText("Ritmara Playa", { exact: true }).waitFor();
    });

    open("whoever is refused when they save keeps what they wrote also when the list fails, and a notice names nobody they may not read", "/next/clientes/", async ({ page }) => {
      const field = page.getByLabel("Nombre del cliente"), form = page.locator(".ok-directory-new"), refuse = (address, status) => page.route(address, (route) => route.fulfill({ status, json: {} }));
      await page.getByRole("button", { name: "Nuevo cliente" }).click();
      await field.fill("panadería calamiga");
      await page.getByRole("button", { name: "Crear cliente" }).click();
      await form.getByText("Ya hay uno que se llama «Panadería Calamiga»").waitFor();
      await refuse("**" + REGISTRY, 403);
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await form.getByText("Ya no tienes permiso para esto").waitFor();
      assert.deepEqual([await field.inputValue(), await form.getByText("Panadería Calamiga", { exact: true }).count()], ["panadería calamiga", 0]);
      await refuse("**/api/bff/v1/my-clients", 503);
      await field.fill("Flores Estrella");
      await page.getByRole("button", { name: "Crear cliente" }).click();
      await page.locator(".ok-none", { hasText: "No se han podido cargar los clientes" }).waitFor({ state: "attached" });
      await form.getByText("Ya no tienes permiso para esto").waitFor();
      assert.equal(await field.inputValue(), "Flores Estrella");
    });

    open("coming back to the tab while the list is read after a change does not lose that it is the one of before", "/next/clientes/", async ({ page }) => {
      const problem = page.getByRole("alert").filter({ hasText: "No se ha podido volver a cargar la lista." }), LIST = "**/api/bff/v1/my-clients", asked = [], came = async (n) => { while (asked.length < n) await page.waitForTimeout(20); };
      await client(page, "Gimnasio Ritmara").getByRole("link").press("Enter");
      await page.route(LIST, (route) => { asked.push(route); });
      await act(page, wide, "Cambiar nombre");
      await page.getByLabel("Nombre del cliente").fill("Ritmara Sur");
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      await came(1);
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await came(2);
      await asked[1].fulfill({ status: 503, json: {} });
      await problem.waitFor();
      await asked[0].continue();
      await page.unroute(LIST);
      await problem.getByRole("button", { name: "Reintentar" }).click();
      await problem.waitFor({ state: "detached" });
      assert.equal(await page.locator("#ok-client-title").textContent(), "Ritmara Sur");
    });

    open("a press that begins on a client opens it, whatever arrives before the finger is up", "/next/clientes/", async ({ page }) => {
      // What waits for each client makes the rows above it taller: the last one moves down.
      let arrive;
      const slow = new Promise((done) => { arrive = done; }), row = client(page, "Panadería Calamiga").getByRole("link"), top = async () => (await row.boundingBox()).y;
      await page.route("**/api/**", async (route) => { if (!/my-clients|client-registry/.test(route.request().url())) await slow; await route.continue(); });
      await page.reload();
      await row.waitFor();
      const { x, y, width } = await row.boundingBox();
      // The page waits for a press one second at most. On a busy machine this one lasts longer than a finger does.
      await page.evaluate(() => { const later = setTimeout; window.setTimeout = (run, ms, ...rest) => later(run, ms === 1_000 ? 60_000 : ms, ...rest); });
      await page.mouse.move(x + width / 3, y + 8);
      await page.mouse.down();
      // The rows grow when all of it has come: until then there would be nothing to hold.
      arrive();
      await page.waitForLoadState("networkidle");
      assert.equal(await top(), y, "nothing moves under a finger");
      await page.mouse.up();
      if (wide) {
        await page.locator(".ok-directory-say h2", { hasText: "Panadería Calamiga" }).waitFor();
        await page.locator("[data-visit]").click();
      }
      await page.locator("#ok-client-title").getByText("Panadería Calamiga").waitFor();
      await back(page, wide);
      await page.locator(".ok-client .is-work").first().waitFor();
    });

    open("a press that does not end holds the page back for a moment, and no longer", "/next/clientes/", async ({ page }) => {
      let arrive;
      const slow = new Promise((done) => { arrive = done; }), row = client(page, "Panadería Calamiga").getByRole("link");
      await page.route("**/api/**", async (route) => { if (!/my-clients|client-registry/.test(route.request().url())) await slow; await route.continue(); });
      await page.reload();
      await row.waitFor();
      const { x, y } = await row.boundingBox();
      await page.mouse.move(x + 20, y + 8);
      await page.mouse.down();
      arrive();
      // The order and the height now depend on what arrived, not on the alphabetical position.
      await page.locator(".ok-client .is-work").first().waitFor();
      await page.mouse.up();
    });

    open("a new name survives loading the page again, and can be taken back", "/next/clientes/", async ({ page }) => {
      await client(page, "Gimnasio Ritmara").getByRole("link").press("Enter");
      await act(page, wide, "Cambiar nombre");
      const field = page.getByLabel("Nombre del cliente");
      assert.equal(await field.inputValue(), "Gimnasio Ritmara");
      await field.fill("Ritmara Centro");
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      await page.waitForFunction(() => document.querySelector("#ok-client-title").textContent === "Ritmara Centro");
      await page.waitForSelector("dialog[open]", { state: "detached" });
      await page.reload();
      await page.waitForFunction(() => document.querySelector("#ok-client-title")?.textContent === "Ritmara Centro");
      await act(page, wide, "Cambiar nombre");
      await field.fill("Gimnasio Ritmara");
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).click();
      await page.waitForFunction(() => document.querySelector("#ok-client-title").textContent === "Ritmara Centro");
    });

    open("when somebody changed it first, the page says so and what was written is still there", "/next/clientes/", async ({ page, api }) => {
      await client(page, "Panadería Calamiga").getByRole("link").press("Enter");
      await act(page, wide, "Cambiar nombre");
      const field = page.getByLabel("Nombre del cliente");
      await field.fill("Horno Calamiga");
      await page.waitForFunction(() => !document.querySelector("dialog[open] [type=submit]").disabled);
      const own = (await api("/api/admin/client-registry")).body.clients.find((one) => one.name === "Panadería Calamiga");
      assert.equal((await api("/api/admin/client-registry/" + own.id, "PATCH", { version: own.version, name: "Pan de Calamiga" })).status, 200);
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      assert.match(await page.getByRole("alert").innerText(), /ahora se llama «Pan de Calamiga»/);
      assert.equal(await field.inputValue(), "Horno Calamiga");
      await page.getByRole("button", { name: "Guardar nombre" }).click();
      await page.waitForFunction(() => document.querySelector("#ok-client-title").textContent === "Horno Calamiga");
    });

    open("a new client is created, opened and archived, and archiving can be undone", "/next/clientes/", async ({ page }) => {
      // What another engine created is archived, and its name is still taken.
      const alba = `Flores de Alba ${name}`;
      await page.getByRole("button", { name: "Nuevo cliente" }).click();
      await page.getByRole("button", { name: "Crear cliente" }).click();
      assert.match(await page.getByRole("alert").innerText(), /Escribe el nombre/);
      await page.getByLabel("Nombre del cliente").fill(alba);
      await page.getByRole("button", { name: "Crear cliente" }).click();
      await page.waitForFunction((title) => document.querySelector("#ok-client-title")?.textContent === title, alba);
      for (const again of [true, false]) {
        await act(page, wide, "Archivar");
        const cancel = page.getByRole("dialog").getByRole("button", { name: "Cancelar" });
        assert.ok(await cancel.evaluate((button) => document.activeElement === button), "the first Enter cannot archive a client");
        await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
        await client(page, alba).waitFor({ state: "detached" });
        if (!again) break;
        await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).click();
        await page.waitForFunction((title) => document.querySelector("#ok-client-title")?.textContent === title, alba);
      }
    });

    open("with the letters twice as big, whoever archives a client reads what they did and can take it back, on a narrow screen too", "/next/clientes/", async ({ page }) => {
      const line = page.locator(".ok-done"), id = await client(page, "Panadería Calamiga").getAttribute("data-key"), sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      let saved = false;
      // Nothing is kept: the first change is answered, and the answer of the second one is lost.
      await page.route(`**${REGISTRY}/*`, (route) => {
        if (route.request().method() !== "PATCH") return route.fallback();
        if (saved) return route.abort();
        saved = true;
        return route.fulfill({ json: { id, name: "Panadería Calamiga", state: "archived", version: 99 } });
      });
      /** What is written in the notice: each text whole inside it, and none over another. */
      const clear = (where) => page.evaluate((where) => {
        const box = document.querySelector(".ok-done").getBoundingClientRect(), written = [...document.querySelectorAll(".ok-done :is(b, p > span, button, .ok-done-problem)")].map((node) => {
          const range = document.createRange(), own = node.getBoundingClientRect();
          range.selectNodeContents(node);
          const text = range.getBoundingClientRect();
          return { what: node.textContent.trim() || "×", cut: node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1, left: Math.max(text.left, own.left), right: Math.min(text.right, own.right), top: Math.max(text.top, own.top), bottom: Math.min(text.bottom, own.bottom) };
        });
        return written.flatMap((one, i) => [
          ...(one.left < box.left || one.right > Math.min(box.right, document.documentElement.clientWidth) || one.top < box.top || one.bottom > box.bottom ? [`${where}: «${one.what}» goes out`] : []),
          ...(one.what.startsWith("Panadería") && (one.cut || one.right - one.left < 40) ? [`${where}: the name is not whole, or has a few letters in each line: ${one.right - one.left} px`] : []),
          ...written.slice(i + 1).filter((two) => one.left < two.right && two.left < one.right && one.top < two.bottom && two.top < one.bottom).map((two) => `${where}: «${one.what}» over «${two.what}»`),
        ]);
      }, where);
      for (const [width, height] of wide ? [[1440, 900], [1280, 860]] : [[390, 844], [320, 568]]) for (const letters of ["100%", ...(wide ? [] : ["130%"]), "200%"]) {
        const where = `${width} px, ${letters}`;
        saved = false;
        await page.setViewportSize({ width, height });
        await page.goto(page.url().replace(/\/next\/clientes\/.*$/, "/next/clientes/"));
        await client(page, "Panadería Calamiga").waitFor();
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, letters);
        assert.equal(await sideways(), 0, `${where}, the list`);
        await client(page, "Panadería Calamiga").getByRole("link").press("Enter");
        await page.locator(".ok-cl-top").waitFor();
        assert.equal(await sideways(), 0, `${where}, the client`);
        await act(page, wide, "Archivar");
        await page.locator(".ok-ask").getByRole("button", { name: "Archivar", exact: true }).click();
        await line.getByText("Archivado").waitFor();
        assert.deepEqual(await clear(`${where}, one sentence`), []);
        // Its cross is at the end of the first line.
        const [all, did, cross] = await Promise.all([line, line.getByText("Archivado"), line.getByRole("button", { name: "Cerrar" })].map((one) => one.boundingBox()));
        assert.ok(all.x + all.width - cross.x - cross.width < 40 && Math.abs(cross.y + cross.height / 2 - did.y - did.height / 2) < 12, `${where}: the cross, ${JSON.stringify(cross)}, beside ${JSON.stringify(did)}`);
        // On a small phone Undo can be under the finger that just confirmed Archive. Wait out the double tap.
        if (!wide) await page.waitForTimeout(600);
        await line.getByRole("button", { name: "Deshacer" }).click();
        await line.getByText("No se sabe si se ha guardado.").waitFor();
        assert.deepEqual(await clear(`${where}, two sentences`), []);
        await line.getByRole("button", { name: "Cerrar" }).click();
        if (!wide) continue;
        // The word of a company may be of forty letters.
        await page.locator(".ok-band-action > span").evaluate((node) => { node.textContent = "Nuevo establecimiento hostelero certificado"; });
        const add = await page.locator(".ok-band-action").evaluate((node) => ({ right: node.getBoundingClientRect().right, inside: node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight }));
        assert.ok(add.right <= width && add.inside && await sideways() === 0, `${where}: the button that adds, ${JSON.stringify(add)}`);
      }
    });

    open("a client taken from somebody who does nothing leaves when they come back to the tab", "/next/clientes/", async ({ page }) => {
      await page.locator(".ok-row-main").first().press("Enter");
      const name = await page.locator("#ok-client-title").innerText();
      await page.route("**/api/bff/v1/my-clients", async (route) => { const answer = await route.fetch(), body = await answer.json(); await route.fulfill({ response: answer, json: { ...body, clients: body.clients.filter((one) => one.name !== name) } }); });
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await page.getByText("No encontramos ese cliente").waitFor();
      assert.equal(await page.getByText(name).count(), 0);
    });

    open("a block that fails says it beside the others, and can be asked again", "/next/clientes/", async ({ page }) => {
      let down = true;
      await page.route("**/api/anuncios/v1/clients/*/crm?*", (route) => (down ? route.fulfill({ status: 503, body: "{}" }) : route.continue()));
      await client(page, "Hotel Cala Surna").getByRole("link").press("Enter");
      const crm = page.locator('[data-block="crm"]');
      assert.match(await crm.getByRole("alert").innerText(), /no responde/);
      await page.waitForSelector('[data-block="ads"] .ok-figures');
      down = false;
      await crm.getByRole("button", { name: "Reintentar" }).click();
      await crm.locator("table").waitFor();
    });

    open("an open client asks once for what waits for this person, and the list for its figures when it is back", "/next/clientes/", async ({ page, origin }) => {
      const asked = [], figures = /^\/api\/anuncios\/v1\/clients(\/totals\?.*)?$/, besideNames = /^\/api\/(sections\/(plan|paid|notifications)$|inicio\/avisos|work\/v1\/later|anuncios\/v1\/clients(\/totals\?.*)?$)/;
      page.on("request", (one) => { const { pathname, search } = new URL(one.url()); if (pathname.startsWith("/api/")) asked.push(pathname + search); });
      const href = await client(page, "Panadería Calamiga").getByRole("link").getAttribute("href");
      await page.goto("about:blank");
      asked.length = 0;
      await page.goto(new URL(href, origin + "/next/clientes/").href);
      await page.waitForSelector('[data-block="ads"] .ok-figures');
      await page.waitForLoadState("networkidle");
      const waits = asked.filter((one) => besideNames.test(one));
      assert.ok(!waits.includes("/api/sections/studio") && waits.includes("/api/sections/plan"), waits.join(" "));
      assert.equal(new Set(waits).size, waits.length, waits.join(" "));
      assert.deepEqual(waits.filter((one) => figures.test(one)), [], "the figures of the list are not on screen");
      // One of them is what the agents of this person propose of all their clients, that the tiles of the list say too.
      assert.ok(asked.length <= 22, `an open client asks ${asked.length} times: ${asked.join(" ")}`);
      asked.length = 0;
      await back(page, wide);
      await withFigures(page);
      await page.waitForSelector(".ok-client-n");
      await page.waitForLoadState("networkidle");
      assert.ok(asked.some((one) => figures.test(one)), "now it says what Inicio says");
      assert.ok(asked.length <= 14, `the list asks ${asked.length} times: ${asked.join(" ")}`);
    });

    open("what the address filters is seen and can be taken away, however few clients there are", "/next/clientes/?rol=paid", async ({ page }) => {
      const field = page.getByLabel("Filtrar clientes"), all = await page.locator(".ok-client").count();
      assert.ok(all > 0 && all <= 4, `the example gives this role few clients: ${all}`);
      assert.equal(await field.count(), 1);
      await page.goto(page.url().split("?")[0] + "?buscar=academia");
      await page.getByText(/Entre los tuyos nadie se llama así/).waitFor();
      assert.equal(await field.inputValue(), "academia");
      await field.fill("");
      await page.waitForFunction((n) => document.querySelectorAll(".ok-client").length === n, all);
      assert.ok(await field.evaluate((node) => node === document.activeElement), "the field stays while it is being used");
      assert.doesNotMatch(page.url(), /buscar/);
      const id = await page.locator("[data-client-row]").first().getAttribute("data-client-row");
      let asked = 0;
      await page.route("**/api/bff/v1/my-contacts", (route) => {
        asked++;
        return route.fulfill({ json: { schema_version: "oiksys.my-contacts.v1", may_write: [], contacts: [
          { client_id: id, name: "Inés Lago", role: null, phone: "600 000 091", email: null },
        ] } });
      });
      await page.evaluate(() => history.replaceState(null, "", "#q=ines"));
      await page.reload();
      const found = page.locator("[data-client-row]", { hasText: "Inés Lago" });
      await found.waitFor();
      assert.equal(await field.inputValue(), "ines");
      await field.fill("+34 (600) 000-091");
      assert.deepEqual([asked, await found.getAttribute("data-client-row"), await page.locator("[data-client-row]").count()], [1, id, 1]);
      assert.doesNotMatch(new URL(page.url()).search, /600/);
      await field.press("Enter");
      await page.locator("#ok-client-title").waitFor();
      assert.equal(new URL(page.url()).searchParams.get("cliente"), id);
    });

    open("above the names is what the adverts add up to, no higher than a client, one currency at a time", "/next/clientes/", async ({ page }) => {
      const total = page.locator(".ok-client-total:not([data-waits])"), list = page.url().split("?")[0], text = async (one) => (await one.innerText()).replace(/\s+/g, " ");
      await withFigures(page);
      await total.waitFor();
      for (const part of ["Total", "Anuncios de 3 clientes", "10.171 €", "+4,9 %", "746", "+3,9 %", "13,63 €", "+0,9 %"]) assert.ok((await text(total)).includes(part), `${part} in ${await text(total)}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      const high = async (one) => (await one.boundingBox()).height;
      await client(page, "Hotel Cala Surna").locator(".is-work").waitFor();
      assert.ok(await high(total) <= await high(figureRow(page, "Hotel Cala Surna")) + 1, `${await high(total)} and ${await high(figureRow(page, "Hotel Cala Surna"))}`);
      await page.getByLabel("Filtrar clientes").fill("cal");
      assert.equal(await total.count(), 0, "what is filtered is not all of them");
      await page.getByLabel("Filtrar clientes").fill("");
      await total.waitFor();
      if (wide) { await client(page, "Hotel Cala Surna").getByRole("link").press("Enter"); await total.waitFor({ state: "hidden" }); }
      try {
        await page.goto(list + "?anuncios=moneda");
        await withFigures(page);
        await page.getByText("Total en USD").waitFor();
        assert.deepEqual((await total.locator("p").allInnerTexts()).map((one) => one.replace(/\s+/g, " ").trim()), ["Total en EUR Anuncios de 2 clientes", "Total en USD Anuncios de 2 clientes"]);
      } finally { await page.goto(list + "?anuncios=ok"); }
    });

    open("the names of the clients do not move when their figures come", "/next/clientes/", async ({ page }) => {
      let arrive; const held = new Promise((done) => { arrive = done; });
      await page.route("**/api/anuncios/v1/clients/totals?*", async (route) => { await held; await route.continue(); });
      await page.reload();
      await withFigures(page);
      await client(page, "Academia Trazal").locator(".is-work").waitFor();
      const top = async () => (await client(page, "Academia Trazal").boundingBox()).y, before = await top();
      arrive();
      await page.locator(".ok-client-total:not([data-waits])").waitFor();
      assert.ok(Math.abs(await top() - before) <= 1, `${before} and ${await top()}`);
    });

    open("the list says which clients have figures that it leaves out, and that Anuncios does not answer, with the way to ask again", "/next/clientes/", async ({ page }) => {
      let down = false;
      await page.route("**/api/anuncios/v1/clients/totals?*", async (route) => {
        if (down) return route.fulfill({ status: 503, json: {} });
        const answer = await route.fetch(), body = await answer.json(), own = body.clients.find((one) => one.totals?.groups?.length);
        own.totals.groups.push({ ...own.totals.groups[0], currency: "USD", current: { spend: "1.00", leads: 1 }, previous: null });
        return route.fulfill({ response: answer, json: body });
      });
      const other = page.getByText(/ tiene también cifras en otra moneda, o contadas de otra forma, que no salen junto a su nombre\. Están en su ficha\.$/);
      await page.reload();
      await other.waitFor();
      down = true;
      await page.reload();
      const line = page.locator(".ok-problem.is-list", { hasText: "Anuncios no responde" });
      await line.waitFor();
      down = false;
      await line.getByRole("button", { name: "Reintentar" }).click();
      await withFigures(page);
      await page.waitForSelector(".ok-client-n");
      assert.deepEqual([await line.count(), await other.count()], [0, 1]);
    });

    /** The line that says what is missing goes over everything that it may be missing from, and nothing goes out at the side. */
    const firstLine = async (page, words) => {
      const line = page.locator(".ok-now", { hasText: words });
      await line.waitFor();
      const box = await line.boundingBox(), first = await page.locator(".ok-cl-do > :not(.ok-now), .ok-first-start h3").first().boundingBox();
      assert.ok(box.y >= 0 && (!first || box.y + box.height <= first.y + 1), `${words}: ${JSON.stringify(box)} over ${JSON.stringify(first)}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      return line;
    };

    open("a client begins with who they are and what waits for this person, the same as Inicio, and each thing opens there", "/next/clientes/", async ({ page }) => {
      await client(page, "Hotel Cala Surna").getByRole("link").press("Enter");
      const lead = page.locator(".ok-cl-lead"), own = page.locator(".ok-cl-lines.is-own").first();
      await lead.waitFor();
      await page.waitForLoadState("networkidle");
      assert.equal(await page.locator(".ok-now").count(), 0, "with everything read, nothing is missing");
      // What leads is seen without scrolling, with its button. On a phone, after the name.
      const [name, button] = await Promise.all([page.locator("#ok-client-title"), lead.locator(".ok-btn").first()].map((one) => one.boundingBox()));
      assert.ok(name.y >= 0 && name.y < button.y + button.height && (!wide || button.y + button.height <= 900), `${JSON.stringify(name)} and ${JSON.stringify(button)}`);
      const more = own.locator("~ button.ok-cl-rest");
      if (await more.count()) await more.click();
      const first = own.locator("li a", { hasText: "Un anuncio necesita que lo mires" }), key = new URL(await first.getAttribute("href"), page.url()).searchParams.get("abre");
      await first.click();
      await page.waitForURL(/\/next\/\?abre=/);
      // There it is one with the adverts of other clients, and says so.
      assert.equal(new URL(page.url()).searchParams.get("abre"), key);
      await page.locator("#ok-lead-title", { hasText: /anuncios? necesitan? que los? mires/ }).waitFor();
    });

    open("the page of a client says at its foot that a part is still coming, and what waits does not move when it comes", "/next/clientes/", async ({ page, quiet }) => {
      let arrive; const held = new Promise((done) => { arrive = done; });
      await page.route("**/api/anuncios/v1/clients/*/crm?*", async (route) => { await held; await route.continue(); });
      await client(page, "Hotel Cala Surna").getByRole("link").press("Enter");
      const note = page.locator(".ok-cl .is-late", { hasText: "Leyendo el resto…" });
      await note.waitFor();
      const { y, height } = await note.boundingBox();
      assert.ok(y >= 0 && y + height <= page.viewportSize().height, "it is in sight");
      // The rest has come: with the machine full, something else could take its place at the top meanwhile.
      await quiet(/\/crm$/);
      const top = async () => (await page.locator(".ok-cl-do .is-own li").first().boundingBox()).y, before = await top();
      arrive();
      await page.locator('[data-block="crm"] table').waitFor();
      await note.waitFor({ state: "detached" });
      assert.ok(Math.abs(await top() - before) <= 1, `${before} and ${await top()}`);
    });

    open("what waits and cannot be read is said on the first line, by its name, and never that there is nothing", "/next/clientes/", async ({ page }) => {
      let down = true;
      for (const url of ["**/api/sections/plan", "**/api/anuncios/v1/clients/*/crm?*"]) await page.route(url, (route) => (down ? route.fulfill({ status: 503, body: "{}" }) : route.continue()));
      await page.reload();
      await client(page, "Hotel Cala Surna").getByRole("link").press("Enter");
      await firstLine(page, "Falta por leer: tus tareas y CRM.");
      // One of whom nothing else is known.
      await page.goBack();
      await client(page, "Academia Trazal").getByRole("link").press("Enter");
      const line = await firstLine(page, "Falta por leer: tus tareas y CRM.");
      down = false;
      await line.getByRole("button", { name: "Reintentar" }).click();
      await line.waitFor({ state: "detached" });
    });

    if (wide) open("what a menu says beside an action is read whole, though its button is at the end of the page", "/next/clientes/", async ({ page }) => {
      await client(page, "Hotel Cala Surna").getByRole("link").press("Enter");
      const more = page.locator(".ok-cl-top .dropdown-menu");
      await more.waitFor();
      await more.getByRole("menuitem", { name: "Copiar enlace", includeHidden: true }).evaluate((item) => item.append(Object.assign(document.createElement("small"), { textContent: "lo puede abrir cualquiera que lo tenga" })));
      await more.getByRole("button", { name: "Más de este cliente" }).click();
      const hint = more.locator("small", { hasText: "lo puede abrir" });
      await hint.waitFor();
      assert.ok(await hint.evaluate((one) => one.scrollWidth <= one.clientWidth), "it is not cut");
      const { x, width } = await more.locator("[data-popover]").boundingBox();
      assert.ok(x >= 0 && x + width <= page.viewportSize().width, `${x} and ${width}`);
    });

    if (wide) open("what arrives while the menu of a client is open does not take the place of what is about to be pressed", "/next/clientes/", async ({ page }) => {
      let arrive; const held = new Promise((done) => { arrive = done; }), more = page.locator(".ok-cl-top .dropdown-menu"), entry = (name) => more.getByRole("menuitem", { name, exact: true }), names = () => more.getByRole("menuitem").allInnerTexts();
      await page.route("**/api/bff/v1/clients/*/card", async (route) => { await held; await route.continue(); });
      await client(page, "Gimnasio Ritmara").getByRole("link").press("Enter");
      await more.getByRole("button").click();
      await entry("Cambiar nombre").waitFor();
      const before = await names(), { x, y, height } = await entry("Cambiar nombre").boundingBox();
      arrive();
      await entry("Cambiar logo, color y qué es").waitFor();
      assert.deepEqual((await names()).slice(0, before.length), before, "what was there is where it was, and what has come is after it");
      await page.mouse.click(x + 20, y + height / 2);
      assert.equal(await page.getByLabel("Nombre del cliente").inputValue(), "Gimnasio Ritmara", "it is what was pressed");
      await page.getByRole("button", { name: "Cancelar" }).click();
      // Once it has closed, each one goes to its own place.
      await more.getByRole("button").click();
      await entry("Cambiar nombre").waitFor();
      assert.equal((await names())[0].trim(), "Cambiar logo, color y qué es");
    });

    open("two clients with the same name are told apart in the list and on their page", "/next/clientes/", async ({ page }) => {
      await page.route("**/api/bff/v1/my-clients", async (route) => { const answer = await route.fetch(), body = await answer.json(); await route.fulfill({ response: answer, json: { ...body, clients: body.clients.map((one) => (one.name === "Óptica Nortelia" ? { ...one, name: "Hotel Cala Surna" } : one)) } }); });
      await page.reload();
      const same = client(page, "Hotel Cala Surna"), refs = same.locator(".ok-ref");
      await refs.first().waitFor();
      const said = await refs.allInnerTexts();
      assert.equal(await page.locator(".ok-client .ok-ref").count(), 2, "the others have a name of their own");
      assert.notEqual(said[0], said[1]);
      const href = await same.nth(1).getByRole("link").getAttribute("href");
      await same.nth(1).getByRole("link").press("Enter");
      assert.equal((await page.locator("#ok-client-title .ok-ref").innerText()).trim(), said[1].trim().replace(/^· /, ""));
      assert.ok(new URL(href, page.url()).searchParams.get("cliente").endsWith(said[1].trim().split(" ").at(-1)), "it is the end of the reference that can be copied");
    });

    open("while something that waits is still being read, the list says that a line may be missing", "/next/clientes/", async ({ page }) => {
      let arrive; const held = new Promise((done) => { arrive = done; }), note = page.getByText("Leyendo el resto… Puede faltar algo junto a cada nombre."), top = async () => (await page.locator(".ok-client").first().boundingBox()).y;
      await page.route("**/api/sections/plan", async (route) => { await held; await route.continue(); });
      await page.reload();
      await note.waitFor();
      const { y, height } = await note.boundingBox(), before = await top();
      assert.ok(y >= 0 && y + height <= page.viewportSize().height, "it is in sight");
      arrive();
      await note.waitFor({ state: "detached" });
      assert.ok(Math.abs(await top() - before) <= 1, "the names do not move when it goes");
      await page.locator(".ok-client .is-work").first().waitFor();
    });

    open("a client says how many adverts go badly and how many are to be watched, also the ones it does not name", "/next/clientes/", async ({ page }) => {
      await page.route("**/api/anuncios/v1/clients/*/ads?*", async (route) => {
        const answer = await (await route.fetch()).json(), [first] = answer.results;
        await route.fulfill({ json: { ...answer, kpis: { ...answer.kpis, by_verdict: { bad: 6, warn: 4, good: 2 } }, results: Array.from({ length: 5 }, () => ({ ...first, verdict: { ...first.verdict, class: "bad" } })) } });
      });
      await client(page, "Hotel Cala Surna").getByRole("link").press("Enter");
      const block = page.locator('[data-block="attention"]');
      await block.getByText("6 mal, 4 por vigilar", { exact: true }).waitFor();
      assert.equal(await block.locator("li").count(), 5);
      assert.match(await block.innerText(), /Y 5 más en Anuncios\.\s+Los demás anuncios: 2 van bien\./);
    });

    open("whoever can connect their account with Plane does it from here, and comes back", "/next/clientes/", async ({ page }) => {
      const list = page.url().split("?")[0], link = page.getByRole("link", { name: "Conectar con Plane" }), to = "/auth/plane/connect?next=%2Fnext%2Fclientes%2F";
      try {
        const lacks = page.getByText("Sin tu cuenta de Plane no sale lo que te toca allí, y puede faltar algún cliente."), panel = page.locator(".ok-cl");
        // Nobody asks Plane, so nothing has failed: what is there is missing all the same, and it is not said that nothing waits.
        const missing = async () => {
          await panel.getByText("Tu cuenta no está conectada con Plane: faltan tus tareas y lo demás que haya allí de este cliente.").waitFor();
          await page.waitForLoadState("networkidle");
          assert.equal(await panel.getByText(/conectada con Plane/).count(), 1);
        };
        await page.goto(list + "?vinculo=falta&clientes=sin-plane");
        await lacks.waitFor();
        assert.equal(await link.getAttribute("href"), to);
        await client(page, "Hotel Cala Surna").getByRole("link").press("Enter");
        await missing();
        assert.equal(await panel.getByRole("link", { name: "Conectar con Plane" }).getAttribute("href"), to);
        await page.goto(list + "?vinculo=falta-admin");
        await lacks.waitFor();
        await client(page, "Hotel Cala Surna").getByRole("link").press("Enter");
        await missing();
        await panel.getByText("Pídeselo a quien administra.").waitFor();
        assert.equal(await link.count(), 0);
        // With none in sight, that it is for lack of a permission is not known: they may be of one of them in Plane.
        await page.goto(list + "?vinculo=falta&clientes=vacio");
        await lacks.waitFor();
        assert.equal(await link.getAttribute("href"), to);
        await page.locator(".ok-none").getByText("Sin Plane, hace falta permiso para verlos.").waitFor();
        assert.equal(await page.getByText("No tienes permiso").count(), 0);
      } finally { await page.goto(list + "?vinculo=ok&clientes=ok"); }
    });

    open("a role without the registry has no button, and one without an application has no block", "/next/clientes/?rol=accounts", async ({ page }) => {
      assert.equal(await page.getByRole("button", { name: "Nuevo cliente" }).count(), 0);
      await client(page, "Hotel Cala Surna").getByRole("link").press("Enter");
      await page.waitForSelector("#ok-client-title");
      await page.getByRole("button", { name: "Más de este cliente" }).click();
      // A menu on a computer and a panel on a phone.
      const choices = page.locator('.ok-menu-list [role="menuitem"], .ok-choices-list button');
      await choices.filter({ visible: true }).first().waitFor();
      // The reference tells two clients of the same name apart: it is read here, and copied.
      const own = new URL(page.url()).searchParams.get("cliente");
      assert.deepEqual((await choices.filter({ visible: true }).allInnerTexts()).map((one) => one.replace(/\s+/g, " ").trim()), ["Copiar enlace", `Copiar referencia ${own}`]);
    });
  });
}
