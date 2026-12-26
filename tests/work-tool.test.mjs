// A tool of the team opens inside the frame of the application (docs/contracts/oiksys-caja-v1.md, «The page»), in the
// example workshop and in both engines.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { browsers, openOn } = await import("../test-support/work-browser.mjs");
const { account } = await import("../test-support/work-pages.mjs");
const { startWorkshop } = await import("../deploy/workshop/server.mjs");
let demo;
before(async () => { demo = await startWorkshop({ port: 0 }); });
after(() => demo?.close());

test("the page carries the menu of the person and is never kept; the template alone does not exist", async () => {
  const manager = await account(demo.address, "admin"), page = await manager.request("/m/cortes/"), html = await page.text();
  assert.equal(page.headers.get("cache-control"), "private, no-store");
  assert.match(page.headers.get("content-security-policy"), /frame-src [^;]*\/m\/cortes\//);
  assert.match(/<nav class="ok-menu"[^>]*>(.*?)<\/nav>/s.exec(html)[1], /href="\/m\/cortes\/"[^>]*aria-current="page"/);
  assert.match(html, /<iframe data-caja data-src="\/m\/cortes\/index\.html" sandbox="allow-scripts"/);
  assert.doesNotMatch(html, /\[\[|<!--ok:/);
  assert.equal((await manager.request("/_frame/v1/tool.html")).status, 404);
  assert.equal((await (await account(demo.address, "client")).request("/m/cortes/")).status, 404);
});

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => {
      // Each engine starts with nothing written: the lists are kept while the workshop is open.
      for (const role of ["admin", "carpentry"]) {
        const person = await account(demo.address, role), { revision } = await person.json("/api/m/cortes/list");
        await person.json("/api/m/cortes/list", { revision, rows: [] }, 200, "PUT");
      }
      browser = await launch();
    });
    after(() => browser?.close());
    test("it is used inside the frame, in the mode of the portal, and Back returns", (t) => openOn(t, { browser, context: { ...context, locale: context.isMobile ? "es-ES" : "en-US", colorScheme: "dark" }, origin: demo.address, path: "/next/", ready: ".ok-bar, .ok-side" }, async ({ page }) => {
      const failures = [];
      page.on("response", response => { if (response.status() >= 400) failures.push(new URL(response.url()).pathname); });
      page.on("console", message => { if (/Refused to apply a stylesheet|Content Security Policy/i.test(message.text())) failures.push(message.text()); });
      await page.locator('a[href="/m/cortes/"]:visible').first().click();
      const tool = page.frameLocator("main iframe");
      const length = tool.getByLabel("Largo de cada pieza (cm)"), count = tool.getByLabel("Número de piezas");
      assert.equal(await length.inputValue(), "");
      assert.equal(await count.inputValue(), "");
      const sheet = await tool.locator("body").evaluate(node => ({
        background: getComputedStyle(node).backgroundColor,
        left: node.querySelector("input").getBoundingClientRect().left,
        right: innerWidth - node.querySelector(".total").getBoundingClientRect().right,
      }));
      const band = await page.locator(".ok-band").evaluate(node => ({
        background: getComputedStyle(node).backgroundColor,
        left: parseFloat(getComputedStyle(node).paddingLeft),
      }));
      assert.deepEqual(sheet, { ...band, right: band.left });
      await length.fill("80");
      await count.fill("5");
      assert.match(await tool.locator("output").innerText(), /^4\s*m$/);
      assert.equal(await tool.locator("html").getAttribute("data-ok-mode"), "dark");
      const seen = await page.evaluate(() => {
        const frame = document.querySelector("main iframe").getBoundingClientRect(), bar = document.querySelector(".ok-bar"), end = bar?.offsetParent || bar?.getClientRects().length ? bar.getBoundingClientRect().top : innerHeight;
        return { title: document.querySelector("h1").textContent, tab: document.title, wide: document.documentElement.scrollWidth - innerWidth, gap: Math.round(end - frame.bottom), more: document.documentElement.scrollHeight - innerHeight };
      });
      assert.match(seen.tab, /^Lista de cortes/);
      assert.deepEqual({ ...seen, tab: 0 }, { title: "Lista de cortes", tab: 0, wide: 0, gap: 0, more: 0 });
      await tool.getByRole("button", { name: "Añadir medida" }).click();
      await tool.getByRole("button", { name: "Añadir medida" }).click();
      assert.match(await tool.locator("output").innerText(), /^4\s*m$/);
      assert.deepEqual(await tool.locator(".error").allTextContents(), ["", "", ""]);
      assert.equal(await tool.locator('[aria-invalid="true"]').count(), 0);
      await tool.getByRole("button", { name: "Eliminar medida" }).last().click();
      await length.nth(1).fill("72,5");
      assert.equal(await tool.locator("output").innerText(), "—");
      assert.equal(await tool.locator(".error").nth(1).textContent(), "");
      await count.nth(1).focus();
      assert.equal(await tool.locator(".error").nth(1).textContent(), "");
      await count.nth(1).blur();
      assert.match(await tool.locator(".error").nth(1).textContent(), /Falta el número/);
      await length.nth(1).fill("");
      assert.match(await tool.locator("output").innerText(), /^4\s*m$/);
      await length.nth(1).fill("72,5");
      await count.nth(1).fill("2,5");
      assert.equal(await tool.locator("output").innerText(), "—");
      assert.match(await tool.locator(".error").nth(1).innerText(), /entero/);
      await count.nth(1).fill("2");
      assert.match(await tool.locator("output").innerText(), /^5,45\s*m$/);
      await tool.getByText("Lista guardada en el taller.").waitFor();
      assert.equal(await tool.locator("html").evaluate(el => el.scrollWidth - el.clientWidth), 0);
      assert.equal(await tool.locator(".ok-side, .ok-band, .ok-bar").count(), 0);
      await page.goBack();
      await page.locator('main:not(:has(iframe))').waitFor();
      await page.goForward();
      assert.equal(await length.nth(1).inputValue(), "72,5");
      assert.equal(await count.nth(1).inputValue(), "2");
      await length.nth(1).fill("72.55");
      assert.equal(await tool.locator("output").innerText(), "—");
      assert.match(await tool.locator(".error").nth(1).innerText(), /decimal/);
      await length.nth(1).fill("72.5");
      await tool.getByRole("button", { name: "Eliminar medida" }).first().click();
      assert.match(await tool.locator("output").innerText(), /^1,45\s*m$/);
      await tool.getByText("Lista guardada en el taller.").waitFor();
      await page.goto(demo.address + "/m/cortes/?rol=carpentry");
      assert.equal(await length.inputValue(), "");
      assert.equal(await count.inputValue(), "");
      await page.goto(demo.address + "/m/cortes/?rol=admin");
      assert.equal(await length.inputValue(), "72.5");
      assert.equal(await count.inputValue(), "2");
      assert.deepEqual(failures, []);

      await page.route("**/api/m/cortes/list", route => route.request().method() === "PUT" ? route.fulfill({ status: 503, json: { error: { code: "unavailable" } } }) : route.continue());
      await count.fill("3");
      await tool.getByText("Los últimos cambios no se han guardado.").waitFor();
      assert.equal(await count.inputValue(), "3");
      await page.unroute("**/api/m/cortes/list");
      await tool.getByRole("button", { name: "Reintentar" }).click();
      await tool.getByText("Lista guardada en el taller.").waitFor();
      await page.reload();
      assert.equal(await count.inputValue(), "3");
    }));
    test("offline changes stay visible and return from the same tab, only to their author", t => openOn(t, {
      browser, context: { ...context, locale: "en-US" }, origin: demo.address, path: "/m/cortes/?rol=carpentry", ready: "main iframe",
    }, async ({ page, origin }) => {
      const tool = page.frameLocator("main iframe");
      const length = tool.getByLabel("Largo de cada pieza (cm)"), count = tool.getByLabel("Número de piezas");
      const saved = tool.getByText("Lista guardada en el taller.");
      const cuts = [["73,5", "4"], ["120", "2"], ["42", "6"], ["35,5", "2"]];
      for (const [i, [cm, pieces]] of cuts.entries()) {
        if (i) await tool.locator("#add").click();
        await length.nth(i).fill(cm);
        await count.nth(i).fill(pieces);
      }
      await saved.waitFor();
      assert.match(await tool.locator("output").innerText(), /^8,57\s*m$/);
      // A lost connection with no online event. The first retry is after leaving.
      await page.route("**/api/m/cortes/list", route => route.request().method() === "PUT" ? route.abort() : route.continue());
      await count.nth(3).fill("3");
      await tool.getByText("Los últimos cambios no se han guardado.").waitFor();
      assert.match(await tool.locator("output").innerText(), /^8,925\s*m$/);
      assert.ok(await tool.locator("#retry").evaluate(button => {
        const { top, bottom } = button.getBoundingClientRect();
        return top >= 0 && bottom <= innerHeight;
      }));
      await page.goto(origin + "/next/");
      await page.unroute("**/api/m/cortes/list");
      await page.goto(origin + "/m/cortes/?rol=admin");
      assert.equal(await count.first().evaluate(input => input.closest("#rows").childElementCount), 1);
      await page.goto(origin + "/m/cortes/?rol=carpentry");
      await saved.waitFor();
      assert.equal(await count.nth(3).inputValue(), "3");
      assert.match(await tool.locator("output").innerText(), /^8,925\s*m$/);
      // Once the server confirms the edit, even a fresh tab has it.
      const user = await account(origin, "carpentry");
      assert.deepEqual((await user.json("/api/m/cortes/list")).rows.at(-1), ["35,5", "3"]);
    }));
    test("whoever finds that another screen saved first sees both lists, and goes on with the one they choose", t => openOn(t, {
      browser, context, origin: demo.address, path: "/m/cortes/?rol=admin", ready: "main iframe",
    }, async ({ page, api }) => {
      const tool = page.frameLocator("main iframe"), list = "/api/m/cortes/list";
      const length = tool.getByLabel("Largo de cada pieza (cm)"), count = tool.getByLabel("Número de piezas");
      const saved = tool.getByText("Lista guardada en el taller."), question = tool.getByRole("heading", { name: "¿Con cuál te quedas?" });
      const version = name => tool.getByRole("article").filter({ has: tool.getByRole("heading", { name }) });
      const stored = async () => (await api(list)).body.rows, elsewhere = async rows => assert.equal((await api(list, "PUT", { revision: (await api(list)).body.revision, rows })).status, 200);
      while (await tool.getByRole("button", { name: "Eliminar medida" }).count() > 1) await tool.getByRole("button", { name: "Eliminar medida" }).last().click();
      await length.fill("80");
      await count.fill("6");
      await tool.locator("#add").click();
      await length.nth(1).fill("42");
      await count.nth(1).fill("3");
      await saved.waitFor();

      // It is found out while somebody writes: what they are writing is not taken away.
      await elsewhere([["80", "7"], ["42", "3"]]);
      await count.first().fill("1");
      await tool.getByText("Lo de esta no se ha guardado.").waitFor();
      await count.first().pressSequentially("2");
      assert.equal(await count.first().inputValue(), "12");
      await tool.getByRole("button", { name: "Ver las dos" }).click();
      await question.waitFor();
      assert.match(await version("La guardada").innerText(), /80 cm × 7\s+Y una medida igual en las dos\.\s+Longitud total\s+6,86\s*m/);
      assert.match(await version("La de esta pantalla").innerText(), /80 cm × 12\s+Y una medida igual en las dos\.\s+Longitud total\s+10,86\s*m/);
      assert.equal(await tool.locator("html").evaluate(el => el.scrollWidth - el.clientWidth), 0);
      assert.deepEqual(await stored(), [["80", "7"], ["42", "3"]]);

      // Opening it again asks the same, and choosing ends it: the next edit is saved as always.
      await page.reload();
      await question.waitFor();
      await tool.getByRole("button", { name: "Usar la guardada" }).click();
      await saved.waitFor();
      assert.equal(await count.first().inputValue(), "7");
      await count.first().fill("9");
      await saved.waitFor();
      await page.waitForFunction(async url => (await (await fetch(url)).json()).rows[0][1] === "9", list);
      await page.reload();
      await saved.waitFor();
      assert.equal(await count.first().inputValue(), "9");

      // The other way round: the one on this screen is saved.
      await elsewhere([]);
      await count.first().fill("10");
      await tool.getByRole("button", { name: "Ver las dos" }).click();
      assert.match(await version("La guardada").innerText(), /Sin medidas\./);
      await tool.getByRole("button", { name: "Usar la de esta pantalla" }).click();
      await saved.waitFor();
      assert.deepEqual(await stored(), [["80", "10"], ["42", "3"]]);

      // Saved, and the answer never came. Nobody else changed anything, so there is nothing to ask.
      await page.route("**/api/m/cortes/list", async route => { if (route.request().method() !== "PUT") return route.continue(); await route.fetch(); return route.abort(); });
      await count.first().fill("11");
      await tool.getByText("Los últimos cambios no se han guardado.").waitFor();
      await page.unroute("**/api/m/cortes/list");
      await count.first().fill("12");
      await saved.waitFor();
      assert.deepEqual(await stored(), [["80", "12"], ["42", "3"]]);
      assert.equal(await question.isVisible(), false);
    }));
  });
}
