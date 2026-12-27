// Webs in a browser, with the reads that are late, fail or say less than those of the example: what the page of before
// said of each case. The writes, the key and the real server are in tests/webs-ui.test.mjs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

for (const { name, launch, context } of browsers().filter(({ name }) => ["chromium, computer", "webkit, phone"].includes(name))) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, role, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path: `/next/?rol=${role}`, ready: ".ok-band" }, use));
    const answer = (page, path, change) => page.route((url) => url.pathname === path, async (route) => { const own = await route.fetch(); return route.fulfill({ response: own, json: change(await own.json()) }); });

    open("one web that takes long leaves the others in sight, and a filter in use is never hidden", "management", async ({ page, origin }) => {
      const wait = Promise.withResolvers();
      await answer(page, "/api/webs", (body) => ({ ...body, webs: [...body.webs, { ...body.webs[0], id: "otra", slug: "otra", name: "Otra de la óptica" }] }));
      await page.route("**/api/webs/otra", async (route) => { await wait.promise; return route.fulfill({ status: 404, json: { error: { code: "not_found" } } }); });
      await page.goto(origin + "/next/webs/");
      await page.locator("[data-key=escapada-salina]").waitFor();
      const late = page.locator("[data-key=otra]");
      assert.match(await late.innerText(), /Cargando…/);
      await page.getByRole("searchbox", { name: "Filtrar webs" }).fill("óptica");
      assert.equal(await page.locator(".is-webs .ok-row").count(), 2);
      wait.resolve();
      await late.waitFor({ state: "detached" });
      assert.equal(await page.locator(".is-webs .ok-row").count(), 1);
      await page.getByRole("searchbox", { name: "Filtrar webs" }).fill("");
      assert.equal(await page.locator(".is-webs .ok-row").count(), 4);
    });

    open("whose it is, who decided and what to do with a blank preview are said, also when the answers say less", "admin", async ({ page, origin }) => {
      await answer(page, "/auth/session", (body) => ({ ...body, user: { ...body.user, projects: [] } }));
      await answer(page, "/api/webs/citas/versions/v1", (body) => ({ ...body, decisions: body.decisions.map((one) => ({ ...one, actor_id: "00000000-0000-4000-8000-00003f2a91bc" })) }));
      await page.goto(origin + "/next/webs/?web=citas");
      await page.getByText("Alguien del equipo (3f2a91bc) la descartó").first().waitFor();
      // Two people may share a part of their identifier: the whole of it is one touch away.
      const id = page.getByText("00000000-0000-4000-8000-00003f2a91bc", { exact: true }).first();
      assert.equal(await id.isVisible(), false);
      await page.locator(".ok-said-text summary").first().click();
      await id.waitFor();
      assert.match(await page.locator(".ok-web-summary").innerText(), /Fuera de tus clientes/);
      const apart = page.locator(".ok-web-preview").getByRole("link", { name: "Abrir en otra pestaña" });
      assert.deepEqual([await apart.getAttribute("href"), await apart.getAttribute("target")], [origin + "/__vista/citas/v1/", "_blank"]);
    });

    open("the clients that come with the form of a new web already open enter in it, and until then it cannot be created without one", "admin", async ({ page, origin }) => {
      const wait = Promise.withResolvers();
      await page.route("**/auth/session", async (route) => { await wait.promise; return route.continue(); });
      await page.goto(origin + "/next/webs/");
      await page.locator("[data-key=escapada-salina]").waitFor();
      await page.getByRole("button", { name: "Nueva web" }).click();
      const form = page.locator("dialog[open]"), client = form.getByLabel("Cliente"), create = form.getByRole("button", { name: "Crear web" });
      await form.getByLabel("Nombre de la web").fill("Página del hotel");
      assert.deepEqual([await client.isDisabled(), await create.isDisabled()], [true, true]);
      await form.getByText("Cargando…").waitFor();
      wait.resolve();
      await client.and(page.locator(":enabled")).waitFor();
      assert.ok(await client.locator("option").count() > 1);
      assert.deepEqual([await form.getByLabel("Nombre de la web").inputValue(), await create.isDisabled(), await form.getByText("Cargando…").count()], ["Página del hotel", false, 0]);
    });

    open("a web that can no longer be seen is not named any more, and the comment that was being written stays", "management", async ({ page, origin }) => {
      await page.goto(origin + "/next/webs/?web=escapada-salina&version=v2");
      await page.locator(".ok-panel").getByRole("button", { name: "Aprobar", exact: true }).click();
      const box = page.locator("dialog[open]"), comment = box.getByLabel("Por qué la apruebas"), save = box.getByRole("button", { name: "Aprobar", exact: true });
      await box.getByRole("heading", { name: "Aprobar Escapada Salina · v2" }).waitFor();
      await comment.fill("Con el precio en portada se entiende mejor.");
      await page.route("**/api/webs/escapada-salina/**", (route) => route.fulfill({ status: 404, json: { error: { code: "not_found" } } }));
      await save.click();
      await box.getByRole("heading", { name: "Aprobar", exact: true }).waitFor();
      await box.getByText("Ya no está, o no es de un cliente en el que estés.").waitFor();
      assert.deepEqual([await comment.inputValue(), await save.isDisabled(), await page.getByText("Escapada Salina").count()], ["Con el precio en portada se entiende mejor.", true, 0]);
    });

    open("what has just been done does not cover the buttons of the web, and an answer that was lost is looked for", "management", async ({ page, origin }) => {
      const at = "/api/webs/escapada-salina/versions/v2", ui = page.locator(".ok-panel"), box = page.locator("dialog[open]"), saved = [];
      const press = (where, name) => where.getByRole("button", { name, exact: true }).click();
      let arrives = true, answers = true;
      // Nothing is kept in the example, which is the same for every test.
      const now = (body) => ({ ...body, version: { ...body.version, state: saved.at(-1)?.to_state ?? body.version.state }, decisions: [...body.decisions, ...saved] });
      await answer(page, at, now);
      await answer(page, "/api/webs/escapada-salina", (body) => ({ ...body, versions: body.versions.map((one) => (one.label === "v2" ? { ...one, state: saved.at(-1)?.to_state ?? one.state } : one)) }));
      await page.route("**" + at + "/decisions", async (route) => {
        const { state, comment, expected_state: before } = route.request().postDataJSON();
        if (arrives) saved.push({ id: 1000 + saved.length, actor_id: "00000000-0000-4000-8000-000000000009", created_at: new Date().toISOString(), from_state: before, to_state: state, comment });
        return answers ? route.fulfill({ json: { version: { label: "v2", state }, decision: saved.at(-1) } }) : route.abort();
      });
      await page.goto(origin + "/next/webs/?web=escapada-salina");
      await press(ui, "Descartar");
      await box.locator("textarea").fill("Falta el teléfono.");
      await press(box, "Descartar");
      const done = page.locator(".ok-done");
      await done.getByText("Descartada").waitFor();
      const [line, bar] = [await done.boundingBox(), await ui.locator(".ok-panel-do").boundingBox()];
      // The line over the buttons is of the notice, as in the other pages.
      assert.ok(line.y + line.height <= bar.y + 1 || bar.y + bar.height <= line.y, `the notice, ${JSON.stringify(line)}, is over the buttons, ${JSON.stringify(bar)}`);
      // It never arrived: it is said there, with what was written, and it can be sent again.
      arrives = answers = false;
      await press(ui, "Aprobar");
      await box.locator("textarea").fill("Ya está el teléfono.");
      await press(box, "Aprobar");
      await box.getByText("No se sabe si se ha guardado.").waitFor();
      await press(box, "Comprobar");
      await box.getByText("No se guardó.").waitFor();
      assert.equal(await box.locator("textarea").inputValue(), "Ya está el teléfono.");
      // It arrived, and its answer did not.
      arrives = true;
      await press(box, "Aprobar");
      await box.getByText("No se sabe si se ha guardado.").waitFor();
      await press(box, "Comprobar");
      await done.getByText("Aprobada").waitFor();
      assert.deepEqual([await box.count(), saved.map((one) => one.to_state)], [0, ["descartada", "aprobada"]]);
    });

    open("in the permissions, what is missing does not offer to throw away what was marked", "admin", async ({ page, origin }) => {
      let down = true;
      // Somebody saves while the server reads the two halves of this answer.
      await answer(page, "/api/webs/admin", (body) => ({ ...body, storage_warning_bytes: 5e9, storage: { ...body.storage, warning_bytes: 8e9 } }));
      await page.route("**/api/admin/people", (route) => (down ? route.fulfill({ status: 503, json: { error: { code: "unavailable" } } }) : route.continue()));
      await page.goto(origin + "/next/webs/?webs=admin");
      const form = page.locator(".ok-web-panel form"), names = page.locator(".ok-web-panel").getByText("No se han podido leer los nombres del equipo.");
      await names.waitFor();
      assert.deepEqual([await form.getByLabel("Avisar al superar").inputValue(), await page.locator(".ok-web-panel").getByText("Avisa al pasar de 5 GB.").count()], ["5", 1], "the warning is one");
      const first = form.locator("tbody input[type=checkbox]").first(), was = await first.isChecked();
      await first.click();
      await form.getByRole("button", { name: "Guardar permisos" }).click();
      await form.getByText("Escribe por qué lo cambias.").waitFor();
      assert.equal(await form.getByRole("button", { name: "Comprobar" }).count(), 0);
      down = false;
      await page.locator(".ok-web-panel .ok-problem", { hasText: "nombres del equipo" }).getByRole("button", { name: "Reintentar" }).click();
      await names.waitFor({ state: "detached" });
      await form.waitFor();
      assert.equal(await first.isChecked(), !was, "reading the names again keeps what was marked");
      assert.ok(await form.locator("select option").count() > 2);
    });

    open("a new web says when the clients could not be read", "studio", async ({ page, origin }) => {
      await page.route("**/auth/session", (route) => route.fulfill({ status: 503, json: { error: { code: "unavailable" } } }));
      await page.goto(origin + "/next/webs/");
      await page.locator("[data-key=escapada-salina]").waitFor();
      assert.match(await page.locator("[data-key=escapada-salina]").innerText(), /Cliente sin leer/);
      await page.locator("[data-ok-action]").click();
      const box = page.locator("dialog[open]");
      await box.getByText("No se han podido leer los clientes.").waitFor();
      await page.unroute("**/auth/session");
      await box.getByRole("button", { name: "Reintentar" }).click();
      await box.locator("select[name=project] option").nth(1).waitFor({ state: "attached" });
      assert.equal(await box.getByText("No se han podido leer los clientes.").count(), 0);
    });
  });
}
