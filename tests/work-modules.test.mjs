// A module page is served by its own server. Test both public entry scripts in a browser,
// including the interval before the frame arrives and failures after the page is already usable.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

const examples = ["/__modulo/", "/__modulo-v1/"];
const frame = page => page.evaluate(() => {
  const box = selector => {
    const node = [...document.querySelectorAll(selector)].find(one => one.getClientRects().length);
    if (!node) return null;
    const { x, y, width, height } = node.getBoundingClientRect();
    return [x, y, width, height].map(Math.round);
  };
  return {
    items: [...document.querySelectorAll(".ok-menu a, .ok-bar a")].map(link => link.getAttribute("href")),
    name: document.querySelector(".ok-who-name b").textContent,
    side: box(".ok-side"), brand: box(".ok-brand"), search: box(".ok-search, .ok-search-open")?.slice(1), // The main action of a page, where there is one, goes beside it and moves it.
   
    title: box(".ok-band"), tabs: box(".ok-bar"), extra: document.documentElement.scrollWidth - innerWidth,
  };
});
const active = page => page.locator(".ok-side a[aria-current], .ok-bar a[aria-current]").allTextContents();
const ready = async page => {
  await page.waitForSelector(".ok-band");
  await page.evaluate(() => document.fonts.ready);
};

for (const { name, launch, context } of browsers(["computer"])) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, use) => test(title, t => openOn(t, { browser, context, origin: demo.address, path: "/next/?rol=paid", ready: ".ok-band" }, use));

    open("the frame stays in place through a module and Back, including an entry under Menú", async ({ page, origin }) => {
      for (const [width, height] of [[1440, 900], [390, 844]]) {
        await page.setViewportSize({ width, height });
        await ready(page);
        const home = await frame(page);
        assert.equal(home.extra, 0);
        const where = width === 390 ? ".ok-bar" : ".ok-side";
        await page.locator(where + ' a[href="/anuncios/"]').click();
        await ready(page);
        assert.deepEqual(await frame(page), home);
        assert.deepEqual(await active(page), ["Anuncios", "Anuncios"]);
        await page.goBack();
        await ready(page);
        assert.deepEqual(await frame(page), home);
        for (const [path, title] of [["/tableros/", "Tableros"], ["/crm/", "CRM"]]) {
          await page.goto(origin + path);
          await ready(page);
          assert.deepEqual(await frame(page), home);
          // One that is not among the six of this role is under «Menú completo».
          assert.deepEqual(await active(page), [home.items.includes(path) ? title : "Menú completo", "Menú"]);
          assert.equal(await page.locator(".ok-band-title").textContent(), title);
          assert.equal(await page.locator("main h1").count(), 1);
          assert.equal(await page.locator(".ok-skel, .ok-rail").count(), 0);
        }
        await page.goto(origin + "/next/");
      }
    });

    open("both scripts keep the content in place, preserve focus and use the written catalogue", async ({ page, origin }) => {
      for (const width of [1440, 390]) for (const path of examples) {
        await page.setViewportSize({ width, height: 850 });
        const gate = Promise.withResolvers(), request = Promise.withResolvers();
        await page.route("**/_frame/v1/frame.json*", async route => { request.resolve(); await gate.promise; await route.continue(); }, { times: 1 });
        await page.goto(origin + path, { waitUntil: "domcontentloaded" });
        await request.promise;
        const action = page.getByRole("button", { name: "Acción del módulo" });
        await action.focus();
        await page.evaluate(() => document.fonts.ready);
        const before = await action.boundingBox();
        gate.resolve();
        await ready(page);
        assert.deepEqual(await action.boundingBox(), before, path);
        assert.ok(await action.evaluate(node => document.activeElement === node));
        assert.deepEqual(await active(page), ["Anuncios", "Anuncios"]);
        assert.equal((await frame(page)).extra, 0);
        await page.keyboard.press("/");
        await page.locator("[data-ok-search-input]").fill("tableros");
        await page.locator('[role="option"][href="/tableros/"]').waitFor();
        await page.keyboard.press("Escape");
      }
    });

    open("the module keeps its own error and a way home when the frame fails", async ({ page, origin }) => {
      for (const path of examples) for (const failure of ["401", "version", "style", "start"]) {
        const direct = path === examples[0], host = direct ? "[data-ok-frame]" : "[data-oiksys-shell]";
        await page.route(origin + path, async route => {
          const response = await route.fetch();
          const body = (await response.text()).replace("</h1>", '</h1><p role="alert">No se pudo abrir la cuenta.</p>');
          await route.fulfill({ response, body });
        }, { times: 1 });
        if (failure === "style") await page.route(direct ? "**/work.css*" : "**/bridge.all.css*", route => route.abort(), { times: 1 });
        else await page.route("**/_frame/v1/frame.json*", async route => {
          if (failure === "401") return route.fulfill({ status: 401 });
          if (failure === "version") return route.fulfill({ json: { version: 2 } });
          const frame = await (await route.fetch()).json();
          frame.top = frame.top.replace("data-ok-search-open", "");
          return route.fulfill({ json: frame });
        }, { times: 1 });
        await page.goto(origin + path);
        await page.locator(host + (direct ? "[data-ok-frame-error]" : "[data-shell-error]")).waitFor();
        await page.getByRole("link", { name: "Ir a Inicio" }).waitFor();
        assert.equal(await page.getByRole("alert").innerText(), "No se pudo abrir la cuenta.");
        await page.getByRole("button", { name: "Acción del módulo" }).click();
        assert.equal(await page.locator(".ok-bridge, .ok-side, .ok-band, .ok-bar").count(), 0);
        assert.equal(await page.locator('link[href*="/bridge.all.css"], link[href*="/work.css"]').count(), 0);
        assert.ok(await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", cancelable: true }))));
        // The menu is asked for again without loading the page: what the module had is still there. Without a session, no.
        const again = page.getByRole("button", { name: "Reintentar" });
        assert.equal(await again.count(), failure === "401" ? 0 : 1, failure);
        if (failure === "401") continue;
        await page.getByRole("button", { name: "Acción del módulo" }).evaluate(node => { node.textContent = "A medias"; });
        await page.route("**/_frame/v1/frame.json*", route => route.fulfill({ status: 503 }), { times: 1 });
        await again.click();
        await page.getByText("El menú no ha cargado.").waitFor();
        assert.ok(await again.evaluate(node => node === document.activeElement), "it fails again: the keyboard stays there");
        await again.click();
        await ready(page);
        assert.deepEqual(await active(page), ["Anuncios", "Anuncios"]);
        assert.equal(await page.getByRole("link", { name: "Ir a Inicio", exact: true }).count() + await again.count(), 0);
        assert.equal(await page.getByRole("button", { name: "A medias" }).count(), 1);
      }
    });

    open("a background tab verifies the frame again before showing it", async ({ page, origin }) => {
      await page.goto(origin + examples[0]);
      await ready(page);
      const old = await frame(page);
      // Headless tabs may all stay visible. Exercise the two visibility transitions
      // explicitly while a request in the same browser changes the real session.
      const hidden = value => page.evaluate(value => {
        Object.defineProperty(document, "hidden", { configurable: true, value });
        document.dispatchEvent(new Event("visibilitychange"));
      }, value);
      await hidden(true);
      assert.equal(await page.locator(".ok-side").isVisible(), false);
      await page.request.get(origin + "/next/?rol=accounts");
      await hidden(false);
      await page.waitForFunction(name => {
        const next = document.querySelector(".ok-who-name b");
        return next && next.textContent !== name && !next.closest("[inert]");
      }, old.name);
      assert.notDeepEqual((await frame(page)).items, old.items);
      // Back with a bad connection: no menu that may be another's, and a way to ask for it that keeps the page.
      await hidden(true);
      await page.route("**/_frame/v1/frame.json*", route => route.abort(), { times: 1 });
      await hidden(false);
      await page.getByText("El menú no ha cargado.").waitFor();
      await page.getByRole("button", { name: "Reintentar" }).click();
      await ready(page);
      assert.equal(await page.locator(".ok-side").isVisible(), true);
    });

    open("account switch and sign out never restore a previous frame", async ({ page, origin }) => {
      for (const path of examples) {
        await page.goto(origin + path);
        await ready(page);
      }
      const previous = await frame(page);
      await page.goto(origin + "/next/?rol=accounts");
      await ready(page);
      const current = await frame(page);
      assert.notEqual(current.name, previous.name);
      for (const path of [...examples].reverse()) {
        await page.goBack();
        await page.waitForFunction(name => document.querySelector(".ok-who-name b")?.textContent === name && !document.body.hidden, current.name);
        assert.equal(new URL(page.url()).pathname, path);
        assert.deepEqual((await frame(page)).items, current.items);
      }
      await page.locator(".ok-side summary").click();
      await page.locator(".ok-side [data-ok-logout]").click();
      await page.waitForURL(/\/next\/$/);
      await page.goBack();
      await page.locator("[data-ok-login-plane]").waitFor();
      assert.equal(await page.locator(".ok-who, .ok-menu, .ok-bridge").count(), 0);
      assert.equal(await page.getByText("Contenido de").count(), 0);
    });
  });
}
