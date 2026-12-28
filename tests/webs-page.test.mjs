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

    open("webs that took long and wait for a decision are told over the list, move nothing, and «Ver» puts them first", "management", async ({ page, origin }) => {
      await page.removeLocatorHandler(page.locator(".is-late button")); // Here nobody asks to see them.
      const wait = Promise.withResolvers(), added = ["tarda-uno", "tarda-dos"];
      await answer(page, "/api/webs", (body) => ({ ...body, webs: [...body.webs, ...added.map((slug) => ({ ...body.webs[0], id: slug, slug, name: `Página ${slug}` }))] }));
      for (const slug of added) await page.route(`**/api/webs/${slug}`, async (route) => { await wait.promise; const own = await route.fetch({ url: origin + "/api/webs/escapada-salina" }); return route.fulfill({ response: own }); });
      await page.goto(origin + "/next/webs/");
      const heads = page.locator(".is-webs .ok-group"), rows = page.locator(".is-webs .ok-row"), note = page.locator(".ok-own-note.is-late"), keys = () => rows.evaluateAll((all) => all.map((one) => [one.dataset.key, Math.round(one.getBoundingClientRect().top)]));
      await heads.filter({ hasText: "Han tardado en responder" }).waitFor();
      const before = await keys();
      assert.equal(await note.count(), 0, "nobody knows yet what they wait for");
      wait.resolve();
      await note.getByText("Hay 2 webs más que esperan tu decisión").waitFor();
      assert.deepEqual(await keys(), before, "no row has moved");
      await note.getByRole("button", { name: "Ver" }).click();
      await note.waitFor({ state: "detached" });
      assert.match(await heads.first().innerText(), /^Esperan tu decisión/);
      assert.deepEqual((await page.locator(".is-webs .ok-rows").first().locator(".ok-row").evaluateAll((all) => all.map((one) => one.dataset.key))).filter((key) => added.includes(key)), added);
      assert.deepEqual([await heads.filter({ hasText: "Han tardado" }).count(), await page.evaluate(() => document.activeElement.closest(".ok-row")?.dataset.key)], [0, "tarda-uno"]);
    });

    open("the only web that waits for a decision took long: it is told without covering the name of another group", "management", async ({ page, origin }) => {
      await page.removeLocatorHandler(page.locator(".is-late button")); // Here nobody asks to see it.
      const wait = Promise.withResolvers();
      await page.route("**/api/webs/escapada-salina", async (route) => { await wait.promise; return route.continue(); });
      await page.goto(origin + "/next/webs/");
      const head = page.locator(".is-webs .ok-group").first(), note = page.locator(".ok-own-note.is-late"), top = () => head.evaluate((one) => Math.round(one.getBoundingClientRect().top));
      await page.locator(".is-webs .ok-group", { hasText: "Han tardado en responder" }).waitFor();
      const before = [await head.innerText(), await top()];
      wait.resolve();
      await note.getByText("Hay 1 web que espera tu decisión").waitFor();
      assert.deepEqual([await head.innerText(), await top()], before, "nothing has moved");
      assert.ok(await head.evaluate((one) => { const { left, top, height } = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(left + 4, top + height / 2)); }), "the name of the first group is in sight");
      assert.ok(await note.evaluate((one) => { const { top, bottom } = one.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), "and so is what waits");
      await note.getByRole("button", { name: "Ver" }).click();
      await note.waitFor({ state: "detached" });
      assert.match(await head.innerText(), /^Esperan tu decisión/);
    });

    open("a web that somebody creates meanwhile moves no row on coming back, and «Ver» puts it first", "management", async ({ page, origin }) => {
      await page.removeLocatorHandler(page.locator(".is-late button")); // Here nobody asks to see it.
      await page.goto(origin + "/next/webs/");
      const heads = page.locator(".is-webs .ok-group"), rows = page.locator(".is-webs .ok-row"), note = page.locator(".ok-own-note.is-late"), keys = () => rows.evaluateAll((all) => all.map((one) => [one.dataset.key, Math.round(one.getBoundingClientRect().top)]));
      await page.locator("[data-key=escapada-salina]").waitFor();
      const before = await keys();
      await answer(page, "/api/webs", (body) => ({ ...body, webs: [{ ...body.webs[0], id: "recien", slug: "recien", name: "Recién creada" }, ...body.webs] }));
      await page.route("**/api/webs/recien", async (route) => route.fulfill({ response: await route.fetch({ url: origin + "/api/webs/escapada-salina" }) }));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await note.getByText("Hay 1 web más que espera tu decisión").waitFor();
      assert.deepEqual((await keys()).slice(0, -1), before, "no row has moved");
      assert.match(await heads.last().innerText(), /^Nuevas/);
      await note.getByRole("button", { name: "Ver" }).click();
      await note.waitFor({ state: "detached" });
      assert.deepEqual([await rows.first().getAttribute("data-key"), await rows.count(), await heads.filter({ hasText: "Nuevas" }).count()], ["recien", before.length + 1, 0]);
    });

    open("whoever goes back while a decision is being saved is told when it was not, and what they wrote waits for them", "management", async ({ page, origin }) => {
      const ui = page.locator(".ok-panel"), box = page.locator("dialog[open]"), row = page.locator("[data-key=escapada-salina]"), text = "Falta el teléfono en la portada.";
      const press = (where, name) => where.getByRole("button", { name, exact: true }).click();
      let sent, answered;
      await page.route("**/api/webs/escapada-salina/versions/v2/decisions", async (route) => { sent.resolve(); await answered.promise.then((status) => (status ? route.fulfill({ status, json: { error: { code: "webs_unavailable" } } }) : route.abort())); });
      const leave = async (status) => {
        sent = Promise.withResolvers(); answered = Promise.withResolvers();
        await row.locator(".ok-row-main").click();
        await press(ui, "Descartar");
        const kept = await box.locator("textarea").inputValue();
        await box.locator("textarea").fill(text);
        await press(box, "Descartar");
        await sent.promise;
        await page.goBack();
        await box.waitFor({ state: "detached" });
        answered.resolve(status);
        return kept;
      };
      await page.goto(origin + "/next/webs/");
      assert.equal(await leave(503), "");
      const done = page.locator(".ok-done");
      await done.getByText("No se guardó").waitFor();
      assert.match(await done.innerText(), /Escapada Salina · v2/);
      // Cut, nobody knows: the list says that, and not that it was not saved.
      assert.equal(await leave(0), text);
      await page.getByRole("heading", { name: /^Sin confirmar/ }).waitFor();
      assert.match(await row.innerText(), /Sin confirmar/);
      assert.equal(await done.getByText("No se guardó").count(), 0);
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

    open("while it cannot be read, a decision whose answer was lost is not «Espera decisión», also once its form is closed", "management", async ({ page, origin }) => {
      const at = "/api/webs/escapada-salina/versions/v2", ui = page.locator(".ok-panel"), box = page.locator("dialog[open]"), row = page.locator("[data-key=escapada-salina]"), saved = [];
      const press = (where, name) => where.getByRole("button", { name, exact: true }).click(), doubt = ui.getByText("No se sabe si se ha guardado lo que decidiste de v2.");
      let down = false;
      const states = (body) => ({ ...body, versions: body.versions.map((one) => (one.label === "v2" ? { ...one, state: saved.at(-1)?.to_state ?? one.state } : one)) });
      await answer(page, at, (body) => ({ ...body, version: { ...body.version, state: saved.at(-1)?.to_state ?? body.version.state }, decisions: [...body.decisions, ...saved] }));
      await answer(page, "/api/webs/escapada-salina", states);
      // The server keeps it, and from then on there is no network.
      await page.route("**/api/webs/**", async (route) => {
        if (route.request().method() === "POST") {
          const { state, comment, expected_state: before } = route.request().postDataJSON();
          saved.push({ id: 1000, actor_id: "00000000-0000-4000-8000-000000000009", created_at: new Date().toISOString(), from_state: before, to_state: state, comment });
          down = true;
        }
        return down ? route.abort() : route.fallback();
      });
      await page.goto(origin + "/next/webs/?web=escapada-salina");
      await press(ui, "Aprobar");
      await box.locator("textarea").fill("Se entiende a la primera.");
      await press(box, "Aprobar");
      await box.getByText("No se sabe si se ha guardado.").waitFor();
      await press(box, "Comprobar");
      await box.getByRole("button", { name: "Comprobar" }).and(page.locator(":enabled")).waitFor();
      await box.getByText("No se sabe si se ha guardado.").waitFor();
      await press(box, "Cancelar");
      await doubt.waitFor();
      const said = async () => [await ui.getByText("Espera decisión").count(), await ui.getByText("Sin confirmar").count() > 0, await ui.getByRole("button", { name: "Aprobar", exact: true }).isDisabled(), await ui.getByRole("button", { name: "Descartar", exact: true }).isDisabled()];
      assert.deepEqual(await said(), [0, true, true, true]);
      await press(ui, "Comprobar");
      await ui.getByRole("button", { name: "Comprobar" }).and(page.locator(":enabled")).waitFor();
      assert.deepEqual(await said(), [0, true, true, true]);
      // In the list too, and whoever comes back into it, still with no network, reads the same.
      await ui.locator(".ok-panel-close").getByRole("button").or(page.locator("[data-ok-back]")).filter({ visible: true }).click();
      await page.getByRole("heading", { name: /^Sin confirmar/ }).waitFor();
      assert.match(await row.innerText(), /Sin confirmar/);
      await row.locator(".ok-row-main").click();
      await ui.getByText("No se ha podido leer.").waitFor();
      assert.equal(await doubt.count(), 1);
      down = false;
      await press(ui, "Comprobar");
      await page.locator(".ok-done").getByText("Aprobada").waitFor();
      assert.deepEqual([await doubt.count(), await ui.getByText("Se entiende a la primera.").count() > 0, saved.length], [0, true, 1]);
    });

    open("an upload, a new web and a key whose answer was lost keep saying so on the page, and are looked for from there", "studio", async ({ page, origin }) => {
      const ui = page.locator(".ok-panel"), box = page.locator("dialog[open]"), press = (where, name) => where.getByRole("button", { name, exact: true }).click();
      const lost = "No se sabe si se ha guardado.", added = [], made = [];
      let down = false;
      await answer(page, "/api/webs/escapada-salina", (body) => ({ ...body, versions: [...added, ...body.versions] }));
      await answer(page, "/api/webs", (body) => ({ ...body, webs: [...body.webs, ...made] }));
      await page.route("**/api/webs**", (route) => (down || route.request().method() !== "GET" ? (down = true, route.abort()) : route.fallback()));
      await page.goto(origin + "/next/webs/?web=escapada-salina");
      await press(ui, "Subir versión");
      await box.locator("input[type=file]").last().setInputFiles({ name: "index.html", mimeType: "text/html", buffer: Buffer.from("<!doctype html><title>Hotel</title>") });
      const label = await box.getByLabel("Nombre de la versión").inputValue(), looked = () => box.getByRole("button", { name: "Comprobar" }).and(page.locator(":enabled")).waitFor();
      await box.getByLabel("Qué cambia").fill("Con los precios.");
      await press(box, "Subir");
      await box.getByText(lost).waitFor();
      await press(box, "Comprobar");
      await looked();
      await box.getByText(lost).waitFor();
      // It was not saved: the file and what they wrote are still there, and it can be sent again.
      down = false;
      await press(box, "Comprobar");
      await box.getByText("No se guardó.").waitFor();
      assert.deepEqual([await box.getByLabel("Qué cambia").inputValue(), await box.getByText("index.html · ").count()], ["Con los precios.", 1]);
      await press(box, "Subir");
      await box.getByText(lost).waitFor();
      await press(box, "Comprobar");
      await looked();
      await press(box, "Cancelar");
      await ui.getByText(`No se sabe si se ha subido ${label}.`).waitFor();
      // It had arrived, and with network again it is there.
      const first = (await (await page.request.get(origin + "/api/webs/escapada-salina")).json()).versions[0];
      added.push({ ...first, label, state: "propuesta", source: { type: "upload", ref: "Con los precios." }, created_at: new Date().toISOString() });
      down = false;
      await press(ui, "Comprobar");
      await page.locator(".ok-done").getByText("Versión subida").waitFor();
      await ui.getByText(`Hay una más nueva: ${label}.`).or(ui.locator(".ok-web-summary", { hasText: label })).first().waitFor();

      // The key: nothing says which one there is, and to make another does no harm.
      await press(ui, "Más acciones");
      await page.getByRole("menuitem", { name: "Clave de publicación" }).or(page.getByRole("button", { name: "Clave de publicación", exact: true })).last().click();
      await press(box, "Generar clave");
      await box.getByText("No se sabe si se ha generado. Genera otra: la anterior deja de valer.").waitFor();
      assert.equal(await box.getByRole("button", { name: "Generar clave" }).isDisabled(), false);
      await press(box, "Cancelar");
      await ui.getByText("No se sabe si ha cambiado la clave de publicación.").waitFor();
      down = false;

      await page.goto(origin + "/next/webs/");
      await page.locator("[data-ok-action]").click();
      await box.getByLabel("Nombre de la web").fill("Casa Nueva");
      await press(box, "Crear web");
      await box.getByText(lost).waitFor();
      await press(box, "Comprobar");
      await looked();
      assert.equal(await box.getByLabel("Nombre de la web").inputValue(), "Casa Nueva");
      await press(box, "Cancelar");
      const doubt = page.getByText("No se sabe si se ha creado «Casa Nueva».");
      await doubt.waitFor();
      down = false;
      await page.locator(".ok-problem", { has: doubt }).getByRole("button", { name: "Comprobar" }).click();
      await page.locator(".ok-done").getByText("No se guardó").waitFor();
      assert.equal(await doubt.count(), 0);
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
      // Its answer is lost and it cannot be read: whoever closes it is still told when they come back.
      await page.route("**/api/webs/admin", (route) => route.abort());
      await form.getByLabel("Por qué lo cambias").fill("Entra una persona nueva.");
      await form.getByRole("button", { name: "Guardar permisos" }).click();
      await form.getByText("No se sabe si se ha guardado.").waitFor();
      await form.getByRole("button", { name: "Comprobar" }).click();
      await form.getByRole("button", { name: "Comprobar" }).waitFor();
      await form.getByText("No se sabe si se ha guardado.").waitFor();
      await page.keyboard.press("Escape");
      await page.locator(".ok-web-panel").waitFor({ state: "detached" });
      await page.unroute("**/api/webs/admin");
      await answer(page, "/api/webs/admin", (body) => body);
      await page.getByRole("link", { name: "Permisos y espacio" }).click();
      await page.locator(".ok-web-panel").getByText("No sabemos si el cambio anterior se ha guardado. Mira el historial de abajo.").waitFor();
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
