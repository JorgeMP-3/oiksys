// Piezas as a person uses it in the example agency: in Chromium and in WebKit (the engine of Safari), on a computer and on
// a phone. What it remembers and what it sends is tried without a browser in pieces-state.test.mjs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/tools.mjs";

// One example at a time, and a new one for each browser: what is approved in one stays approved.
let demo;
const start = async () => { demo = await startExample({ port: 0, signIn: true, person: OWNER, news: "vacio" }); };

const PAGE = "/next/estudio/", row = (page, name) => page.locator(".ok-row", { hasText: name }), figures = (page) => page.locator(".pz-path b").allInnerTexts().then((all) => all.join());
const steps = (page, value) => page.waitForFunction((want) => [...document.querySelectorAll(".pz-path b")].map((one) => one.textContent).join() === want, value);

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { [browser] = await Promise.all([launch(), start()]); });
    after(() => Promise.all([browser?.close(), demo?.close()]));
    const open = (title, path, use) => test(title, (t) => openOn(t, { browser, context, origin: demo.address, path, ready: ".ok-row, .pz-person, .pz-card, .ok-none" }, async (tools) => {
      // What a test changes in the example, which all of them share, does not reach the next one.
      try { await use(tools); } finally { await fetch(demo.address + PAGE + "?vinculo=ok&proyectos=si"); }
    }));

    open("approving several is offered where the ones in review are seen, and not beside another step", PAGE + "?paso=publicar", async ({ page }) => {
      await page.locator(".ok-row-main").first().waitFor();
      assert.equal(await page.getByRole("button", { name: "Aprobar varias" }).count(), 0);
      await page.goto(new URL(PAGE + "?paso=revision", page.url()).href);
      await page.getByRole("button", { name: "Aprobar varias" }).waitFor();
    });

    open("the filters share one button on a phone and stay in the address", PAGE, async ({ page }) => {
      const filters = page.getByRole("button", { name: /^Filtrar/ });
      assert.equal(await filters.isVisible(), !wide);
      assert.equal(await page.locator(".pz-path").isVisible(), wide);
      if (!wide) {
        assert.ok((await page.locator(".ok-row").first().boundingBox()).y < 260);
        await filters.click();
        await page.getByRole("dialog").getByLabel("Paso", { exact: true }).selectOption("review");
        await page.getByRole("button", { name: "Ver las piezas" }).click();
        await page.getByRole("button", { name: "Filtrar · 1" }).click();
        await page.getByRole("button", { name: "Quitar filtros" }).click();
      }
      if (wide) await page.getByRole("button", { name: "Mías" }).click(); else await page.getByRole("dialog").getByLabel("De quién").selectOption({ label: "Las mías" });
      await page.waitForFunction(() => document.querySelectorAll(".ok-row").length === 1);
      assert.match(page.url(), /mias=1/);
      if (!wide) await page.getByRole("button", { name: "Ver las piezas" }).click();
      await page.goBack();
      await page.waitForFunction(() => document.querySelectorAll(".ok-row").length > 5);
      if (!wide) await filters.click();
      const choices = page.locator(wide ? ".pz-choose select" : "dialog .pz-filters select");
      await choices.first().selectOption({ label: "Luis Pardo" });
      await page.waitForFunction(() => [...document.querySelectorAll(".ok-row-context")].every((one) => one.textContent.includes("Luis Pardo")));
      await choices.nth(1).selectOption({ label: "Óptica Nortelia" });
      await page.waitForFunction(() => [...document.querySelectorAll(".ok-row-context")].every((one) => /Norte.*Luis/s.test(one.textContent)));
      const names = await page.locator(".ok-row b").allInnerTexts();
      await page.goto(page.url());
      await page.waitForSelector(".ok-row");
      assert.deepEqual(await page.locator(".ok-row b").allInnerTexts(), names, "a copied link opens the same");
    });

    open("without Plane every view says so, and none stays loading", PAGE, async ({ page }) => {
      for (const view of ["", "?vista=equipo", "?vista=rendimiento"]) {
        await page.goto(demo.address + PAGE + (view ? view + "&" : "?") + "vinculo=falta");
        await page.getByText("Tu cuenta no está conectada con Plane").first().waitFor();
        await page.waitForFunction(() => document.querySelector(".ok-list-area").getAttribute("aria-busy") !== "true");
      }
      await page.goto(demo.address + PAGE + "?vinculo=ok");
      await page.waitForSelector(".ok-row");
    });

    open("when the session has ended, nothing that was read stays and nothing else is sent", PAGE, async ({ page, writes }) => {
      await page.getByRole("button", { name: "Aprobar varias" }).click();
      await page.getByRole("button", { name: "Marcar todas" }).click();
      // The example signs in by itself: here the server says that nobody is signed in any more.
      await page.route(/\/auth\/session$|\/format-approvals$/, (route) => route.fulfill({ status: 401, json: { error: "authentication_required" } }));
      await page.route(/\/next\/estudio\//, (route) => route.fulfill({ contentType: "text/html", body: "<h1>Entrar</h1>" }));
      await page.getByRole("button", { name: "Aprobar 5 piezas" }).click();
      await page.getByRole("heading", { name: "Entrar" }).waitFor();
      assert.doesNotMatch(await page.content(), /Salina|Marta Gil|ok-data/);
      assert.ok(writes.filter((path) => path.includes("approvals")).length <= 1);
    });

    // What Plane answers, changed on its way: the list of a company with more pieces, or with less in each one.
    const answered = (page, change) => page.route(/\/api\/sections\/studio(\?|$)/, async (route) => { const response = await route.fetch(), url = new URL(route.request().url()), given = await change(await response.json(), url.searchParams); return given ? route.fulfill({ json: given }) : route.fulfill({ status: 503, json: { error: { code: "unavailable" } } }); });
    // On a phone the filters are behind one button.
    const choose = async (page, name, label) => {
      if (!wide) await page.getByRole("button", { name: /^Filtrar/ }).click();
      await page.locator(wide ? ".pz-choose" : "dialog label", { hasText: name }).locator("select").selectOption({ label });
      if (!wide) await page.getByRole("button", { name: "Ver las piezas" }).click();
    };

    open("how the pieces went keeps its filters and says all its figures", PAGE + "?vista=rendimiento", async ({ page }) => {
      const all = await page.locator(".pz-person").count();
      await choose(page, "Cliente", "Óptica Nortelia");
      await page.waitForFunction((n) => { const now = document.querySelectorAll(".pz-person").length; return now > 0 && now < n; }, all);
      assert.match(page.url(), /vista=rendimiento.*proyecto=/);
      const first = page.locator(".pz-person").first();
      for (const id of ["spend", "impressions", "ctr", "leads", "cpl", "verdict"]) assert.ok(await first.locator(`.is-${id}`).isVisible(), id);
      for (const width of wide ? [1440, 1280, 1024] : [390]) {
        await page.setViewportSize({ width, height: 844 });
        assert.ok((await first.locator("b").boundingBox()).width > 160, `the name of the piece has room at ${width}`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      }
      await answered(page, (value) => ({ ...value, performance: [] }));
      await page.reload();
      await page.getByText("Ninguna pieza con resultados con estos filtros").waitFor();
      await page.unrouteAll();
      if (wide) await page.getByRole("button", { name: "Quitar filtros" }).click();
      else { await page.getByRole("button", { name: "Filtrar · 1" }).click(); await page.getByRole("button", { name: "Quitar filtros" }).click(); }
      await page.waitForFunction((n) => document.querySelectorAll(".pz-person").length === n, all);
    });

    open("a link to a piece that is further down opens it, and one that is not there says why", PAGE, async ({ page }) => {
      const link = await row(page, "Vídeo de Elena en la óptica").locator("a").first().getAttribute("href"), at = (query) => page.goto(demo.address + PAGE + query);
      await answered(page, (value, query) => (query.has("cursor_to_review") ? value : { ...value, to_review: value.to_review.filter((one) => one.work_item.name !== "Vídeo de Elena en la óptica"), next_cursor: { to_review: "next" } }));
      await at(link);
      await page.locator("#ok-panel-title", { hasText: "Vídeo de Elena en la óptica" }).waitFor();
      await page.unrouteAll();
      await at("?abre=pieces:none");
      await page.getByText("Esa pieza ya no está en la lista.").waitFor();
      await at(link + "&mias=1");
      await page.getByText("La pieza que abrías no sale con estos filtros.").waitFor();
      await page.getByRole("status").getByRole("button", { name: "Quitar filtros" }).click();
      await page.locator("#ok-panel-title", { hasText: "Vídeo de Elena en la óptica" }).waitFor();
      assert.doesNotMatch(page.url(), /mias/);
    });

    open("the list says which days it is of, what is late also in review, and keeps the filters when it cannot be read", PAGE, async ({ page }) => {
      await page.getByText("En revisión y por publicar solo salen las de los últimos 30 días.").waitFor();
      await page.getByRole("button", { name: "Cambiar fechas" }).click();
      await page.getByRole("dialog").getByLabel("Periodo").selectOption("90");
      await page.getByRole("button", { name: "Ver las piezas" }).click();
      await page.getByText("solo salen las de estas fechas: del").waitFor();
      await answered(page, (value, query) => (query.has("mine") ? null : { ...value, to_review: value.to_review.map((one) => ({ ...one, due_date: "2026-01-02" })), pending: [] }));
      await page.goto(demo.address + PAGE);
      await row(page, "Vídeo de Elena en la óptica").filter({ hasText: "Con retraso" }).waitFor();
      await page.goto(demo.address + PAGE + "?mias=1");
      await page.getByText("No se han podido leer las piezas").waitFor();
      if (!wide) await page.getByRole("button", { name: "Filtrar · 1" }).click();
      await page.getByRole("button", { name: "Quitar filtros" }).click();
      await page.waitForSelector(".ok-row", { state: "attached" });
    });

    open("without the account of Plane, or without a project there, it says what to do and who can do it", PAGE, async ({ page }) => {
      const at = (query) => page.goto(demo.address + PAGE + query), connect = page.locator(".ok-none").getByRole("link", { name: "Conectar" });
      // Whoever cannot link the account by themselves is told whom to ask, by name.
      await page.route("**/api/bff/v1/administrators", (route) => route.fulfill({ json: { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Ana Ejemplo" }] } }));
      await at("?vinculo=falta-admin");
      await page.getByText("Pídeselo a Ana Ejemplo.").waitFor();
      assert.equal(await connect.count(), 0);
      await at("?vinculo=ok");
      await page.waitForSelector(".ok-row", { state: "attached" });
      // The link may be lost with the page open: the server says where to put it back, and only an address of this site is followed.
      for (const [given, href] of [["/auth/plane/connect", /^\/auth\/plane\/connect/], ["https://other.example/connect", null]]) {
        await page.route(/\/api\/sections\/studio(\?|$)/, (route) => route.fulfill({ status: 409, json: { error: { code: "plane_link_required", connect: given } } }));
        await at("");
        await page.getByText("Tu cuenta no está conectada con Plane").first().waitFor();
        if (href) assert.match(await connect.getAttribute("href"), href); else assert.equal(await connect.count(), 0);
      }
      await page.unrouteAll();
      await answered(page, (value) => ({ ...value, pending: [], to_review: [] }));
      await page.route(/\/api\/sections\/paid(\?|$)/, async (route) => { const value = await (await route.fetch()).json(); return route.fulfill({ json: { ...value, ready_to_publish: { items: [] } } }); });
      await at("?proyectos=ninguno");
      await page.getByText("Aún no estás en ningún proyecto de Plane").waitFor();
      await at("?proyectos=503");
      await page.getByText("No hay piezas", { exact: true }).waitFor();
      assert.equal(await page.getByText("Aún no estás en ningún proyecto de Plane").count(), 0, "Plane did not say so");
    });

    open("what this person is making and cannot wait is in Inicio, and opens in Piezas", "/next/?rol=studio", async ({ page }) => {
      const own = row(page, "Vídeo de la terraza al amanecer");
      await own.waitFor();
      assert.equal(await row(page, "Vídeo de presentación de la suite Mirador").count(), 0, "it has six days left");
      await own.getByRole("link", { name: "Abrir", exact: true }).click();
      await page.waitForURL(/\/next\/estudio\/\?abre=p5/);
      await page.locator(".ok-panel-title", { hasText: "Vídeo de la terraza al amanecer" }).waitFor();
    });

    open("on paper all the pieces are there, and a list with more pages says what it has read", PAGE, async ({ page }) => {
      await answered(page, (value) => ({ ...value, to_review: [], next_cursor: { to_review: "next" }, pending: Array.from({ length: 9 }, (_, i) => ({ ...value.pending[0], work_item: { ...value.pending[0].work_item, id: `many${i}`, name: `Pieza ${i}` }, phase: "briefing" })) }));
      await page.reload();
      const waiting = page.locator("section[aria-labelledby='ok-g-todo'] .ok-row");
      await waiting.first().waitFor();
      assert.equal(await waiting.count(), 6);
      assert.match(await page.locator("#ok-g-review").innerText(), /ninguna entre las leídas/);
      await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
      assert.equal(await waiting.count(), 9);
    });

    open("an approval that nobody answered may be saved: it says so, and it is read again without sending it twice", PAGE + "?aprobar=1", async ({ page, writes }) => {
      await page.route("**/format-approvals", (route) => route.fulfill({ status: 503, json: { error: { code: "approval_unavailable" } } }));
      await page.getByRole("button", { name: "Marcar todas" }).click();
      await page.getByRole("button", { name: "Aprobar 5 piezas" }).click();
      await page.getByText("No se sabe si se ha guardado.").first().waitFor();
      // Said at the top, where they are marked, and none of them can be marked or sent again.
      await page.locator(".pz-sheet-top").getByText("No se sabe si se ha guardado lo de 5 piezas.").waitFor();
      assert.equal(await page.locator(".pz-card:has(.ok-problem) input:enabled").count(), 0);
      assert.equal(await page.getByRole("button", { name: "Aprobar 5 piezas" }).count(), 0);
      await page.locator(".pz-sheet-top").getByRole("button", { name: "Comprobar" }).click();
      await page.getByText("No se ha guardado.").first().waitFor();
      assert.deepEqual([await page.getByText("No se sabe si se ha guardado.").count(), writes.filter((path) => path.includes("approvals")).length], [0, 1]);
      // Whoever made one is told so, and it is not offered again.
      const { items: [{ execution_id: id }] } = await (async () => { await page.unrouteAll(); await page.route("**/format-approvals", async (route) => { const { request_id, items } = route.request().postDataJSON(); await route.fulfill({ json: { schema_version: "nexo-format-approvals.v1", request_id, results: items.map((one) => ({ execution_id: one.execution_id, status: "rejected", error: { code: "author_cannot_approve" } })) } }); }); const sent = page.waitForRequest("**/format-approvals"); await page.locator(".pz-card input:enabled").first().check(); await page.getByRole("button", { name: "Aprobar 1 pieza" }).click(); return (await sent).postDataJSON(); })();
      const card = page.locator(`.pz-card[data-key="${id}"], .pz-card:has(.ok-problem)`).first();
      await card.getByText("Es tuya: la tiene que aprobar otra persona.").waitFor();
      assert.equal(await card.locator("input").isDisabled(), true);
    });

    open("a piece is seen in Plane from its line and from its panel, also beside «Aprobar»", PAGE + "?aprobar=1", async ({ page }) => {
      const card = page.locator(".pz-card", { hasText: "Vídeo de Elena en la óptica" }), see = card.getByRole("link", { name: /^Ver en Plane: Vídeo de Elena/ }), plane = /\/demo\/browse\/p2\/$/;
      assert.match(await see.getAttribute("href"), plane);
      // Each part of the line answers for itself: the mark, the way to Plane and, in the rest, the piece.
      const parts = await card.evaluate((one) => { const at = (box) => document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2), own = [".pz-pick", ".pz-link", ".ok-row-main b"].map((part) => [part, at(one.querySelector(part).getBoundingClientRect())]); return own.map(([part, hit]) => Boolean(hit.closest(part === ".ok-row-main b" ? ".ok-row-main" : part))); });
      assert.deepEqual(parts, [true, true, true]);
      for (const part of [card.locator(".pz-pick"), see]) { const box = await part.boundingBox(); assert.ok(Math.min(box.width, box.height) >= (wide ? 24 : 44), `${box.width} × ${box.height}`); }
      assert.deepEqual(await page.locator(".pz-card .ok-row-context > span + span").evaluateAll((all) => all.filter((one) => one.getClientRects()[0].left < one.parentElement.getBoundingClientRect().left + 8).map((one) => one.textContent)), [], "no line begins with its dot");
      await card.locator(".ok-row-main").click();
      const panel = page.locator(".ok-panel");
      assert.match(await panel.getByRole("link", { name: "Abrir en Plane" }).getAttribute("href"), plane);
      assert.ok(await panel.getByRole("button", { name: "Aprobar", exact: true }).isVisible());
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    });

    open("the team says what each person has open, and leads to their pieces", PAGE + "?vista=equipo", async ({ page }) => {
      // The list of reviews has come and none of them is without somebody: it is a zero, and not a figure that is not known.
      assert.equal(await page.locator(".pz-person", { hasText: "Sin asignar" }).locator(".is-review em").innerText(), "0");
      await page.locator(".pz-person", { hasText: "Marta Gil" }).getByRole("link").click();
      await page.waitForURL(/persona=/);
      await page.waitForFunction(() => document.querySelector(".ok-row") && [...document.querySelectorAll(".ok-row-context")].every((one) => one.textContent.includes("Marta Gil")));
    });

    // The last one: what it approves stays approved.
    open("a piece is approved and the next one opens; then the rest together, and the one that cannot be says why", PAGE, async ({ page, writes }) => {
      const sent = () => writes.filter((path) => path.includes("approvals"));
      assert.equal(await figures(page), "4,5,6,3");
      await row(page, "Vídeo de Elena en la óptica").locator("a").first().click();
      const panel = page.locator(".ok-panel");
      assert.match(await panel.innerText(), /Óptica Nortelia[\s\S]*Marta Gil/);
      assert.equal(await page.evaluate(() => document.activeElement.id), "ok-panel-title");
      await panel.getByRole("button", { name: "Aprobar", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Aprobar" }).click();
      // The list goes by days and then by name: which one is next depends on the hour at which the example was started.
      await page.locator("#ok-panel-title", { hasNotText: "Vídeo de Elena en la óptica" }).waitFor();
      assert.deepEqual(sent(), ["/api/sections/studio/format-approvals"]);
      await steps(page, "4,5,5,4");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      if (wide) await page.keyboard.press("Escape"); else await page.locator("[data-ok-back]").click();
      await page.getByRole("button", { name: "Aprobar varias" }).click();
      await page.getByText("1 pieza en revisión no sale aquí").waitFor();
      await page.getByRole("button", { name: "Marcar todas" }).click();
      assert.equal(await page.locator(".pz-card[data-on]").count(), 4);
      await page.getByRole("button", { name: "Aprobar 4 piezas" }).click();
      // Olga made one of them. Nobody knows it before the server says so, and then it is not offered again.
      const own = page.locator(".pz-card", { hasText: "Banner de desayunos de equipo" });
      await own.getByText("Es tuya: la tiene que aprobar otra persona.").waitFor();
      assert.equal(await own.locator("input").isDisabled(), true);
      assert.equal(sent().length, 2);
      await page.getByRole("button", { name: "Cancelar" }).click();
      await steps(page, "4,5,2,7");
      assert.doesNotMatch(page.url(), /aprobar/);
    });
  });
}

test("who only prepares the adverts sees what is ready to publish, and nothing else", { skip: browsers()[0].launch ? false : "the engine is not installed" }, async (t) => {
  const [browser] = await Promise.all([browsers()[0].launch(), start()]);
  t.after(() => Promise.all([browser.close(), demo.close()]));
  const context = await browser.newContext(), page = await context.newPage(), said = [];
  page.on("pageerror", (error) => said.push(error.message));
  await page.goto(demo.address + "/next/todo/?rol=admin");
  assert.equal(await page.evaluate(async () => { const { csrf_token: token } = await (await fetch("/auth/session")).json(), { version } = await (await fetch("/api/admin/access")).json(); return (await fetch("/api/admin/access", { method: "PUT", headers: { "content-type": "application/json", "x-csrf-token": token }, body: JSON.stringify({ version, changes: [{ role: "paid", section: "studio", level: "none" }] }) })).status; }), 200);
  await page.goto(demo.address + PAGE + "?rol=paid");
  await page.waitForSelector(".ok-row");
  assert.deepEqual([await page.locator(".ok-group").count(), await page.locator(".ok-row").count(), await page.locator(".pz-path").count(), await page.locator(".ok-views").count()], [1, 2, 0, 0], "two of the three: the other one is of a client that this role does not see");
  // The old addresses of the views they have not open their list, and none stays waiting.
  for (const query of ["?vista=equipo", "?vista=rendimiento", "?paso=revision"]) {
    await page.goto(demo.address + PAGE + query);
    await page.waitForSelector(".ok-row");
    assert.equal(await page.locator(".ok-row").count(), 2, query);
  }
  await page.getByText("Solo salen las aprobadas en los últimos 30 días.").waitFor();
  assert.deepEqual(said, []);
});
