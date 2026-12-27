// The page where the owner says what goes in (deploy/better/guide.mjs, guide.js): whoever goes over the titles before
// copying reads in them what the copied answer will say, also of the small ones, which are answered together and can be
// left out one by one.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { after, before, describe, test } from "node:test";
import { guide } from "../deploy/better/guide.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const file = (path, type) => ({ type, body: readFileSync(new URL("../" + path, import.meta.url)) });
const FILES = { "/muestra/": { type: "text/html; charset=utf-8", body: guide({ ports: {} }) }, "/better/guide.js": file("deploy/better/guide.js", "text/javascript"), "/better/guide.css": file("deploy/better/guide.css", "text/css"), "/_frame/v1/tokens.css": file("public/_frame/v1/tokens.css", "text/css") };
const server = createServer((req, res) => { const found = FILES[req.url]; res.writeHead(found ? 200 : 404, { "content-type": found?.type ?? "text/plain" }).end(found?.body); });
before(() => new Promise((done) => server.listen(0, "127.0.0.1", done)));
after(() => { server.closeAllConnections(); server.close(); });

const ANSWERS = { in: ["Entra", "Entran:"], out: ["No entra", "No entran:"], ask: ["Tengo dudas", "Tengo dudas:"], "": ["", "Sin contestar:"] };

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    test("the title of the small ones, its answer and the count say what is copied, with none, one and all of them left out", (t) => openOn(t, { browser, context, origin: `http://127.0.0.1:${server.address().port}`, path: "/muestra/", ready: "#fixes" }, async ({ page }) => {
      await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { globalThis.copied = text; } } }));
      const box = page.locator("#fixes"), title = page.locator("#fixes > summary"), marks = box.locator("[data-with]"), names = await box.locator(".gd-small .gd-name").allTextContents(), all = names.length, asked = await page.locator("[data-ask]").count();
      /** What is read with the box closed and in it, and how many of the small ones the copied answer puts under each line. */
      const seen = async () => {
        await title.click();
        const closed = { title: (await title.locator("b").innerText()).trim(), count: await page.locator("[data-count]").innerText(), copy: await page.locator("[data-copy]").innerText() };
        await page.locator("[data-copy]").click();
        const copied = Object.fromEntries((await page.evaluate(() => globalThis.copied)).split("\n\n").map((part) => [part.split("\n")[0], names.filter((one) => part.includes(one)).length]).filter(([, n]) => n));
        await title.click();
        return { ...closed, copied, pressed: await box.locator("fieldset :checked").evaluateAll((on) => on.map(({ value }) => value).join()), still: await box.locator("fieldset :disabled").count() };
      };
      const due = (answer, left) => {
        const own = left === all ? "out" : answer, [word, line] = ANSWERS[own], [, out] = ANSWERS.out, done = own ? 1 : 0;
        return { title: left && own !== "out" ? `${line} ${all - left}\n${out} ${left}` : word, count: `${done} de ${asked} contestados`, copy: `Copiar, faltan ${asked - done}`, copied: own === "out" ? { [out]: all } : { ...(left ? { [out]: left } : {}), [line]: all - left }, pressed: own, still: left === all ? 3 : 0 };
      };
      for (const answer of ["", "in", "out", "ask"]) {
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        if (await box.getAttribute("open") === null) await title.click();
        if (answer) await box.getByRole("radio", { name: ANSWERS[answer][0], exact: true }).check();
        const say = (left) => `«${ANSWERS[answer][0]}», ${left} left out`;
        assert.deepEqual(await seen(), due(answer, 0), say(0));
        await marks.first().uncheck();
        assert.deepEqual(await seen(), due(answer, 1), say(1));
        for (let i = 1; i < all; i++) await marks.nth(i).uncheck();
        assert.deepEqual(await seen(), due(answer, all), say(all));
        await page.reload();
        assert.deepEqual(await seen(), due(answer, all), `${say(all)}, and loaded again`);
        await marks.last().check();
        assert.deepEqual(await seen(), due(answer, all - 1), `${say(all)}, and one put back: what was answered comes back with it`);
      }
    }));
  });
}
