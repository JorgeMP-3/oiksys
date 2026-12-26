// The rows of the lists on a computer: one line, as high as always; when the title or whose it is takes another one, the
// same room above and below on every page (work.css).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

const PAGES = ["/next/", "/next/webs/", "/next/guias/", "/next/guias/?ver=problemas", "/next/guias/?noticias=ok&ver=novedades"];
/** Of each row: its height, the lines of what it says and the room that the text leaves above and below. */
const rows = (page) => page.evaluate(() => [...document.querySelectorAll(".ok-row:not(.is-plain)")].filter((row) => row.querySelector(".ok-row-main") && row.checkVisibility()).map((row) => {
  const own = row.getBoundingClientRect(), range = document.createRange(), texts = [...row.querySelectorAll(".ok-row-main b, .ok-row-context")].filter((one) => one.checkVisibility()).map((one) => { range.selectNodeContents(one); return [one.getBoundingClientRect(), one.matches("b") ? 18.2 : 17.55]; });
  return { says: row.querySelector("b").textContent, height: Math.round(own.height), title: Math.round(row.querySelector("b").getBoundingClientRect().height / 18.2) + (row.querySelector(".ok-plan-name small")?.checkVisibility() ? 1 : 0), lines: Math.max(...texts.map(([{ height }, line]) => Math.round(height / line))),
    above: Math.min(...texts.map(([{ top }]) => top)) - own.top, below: own.bottom - Math.max(...texts.map(([{ bottom }]) => bottom)) };
}));

for (const { name, launch, context } of browsers(["computer"])) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    test("a row of two lines has the same room on every page, and one of a line stays as it was", (t) => openOn(t, { browser, context: { ...context, viewport: { width: 1280, height: 860 } }, origin: demo.address, path: "/next/?rol=admin", ready: ".ok-row" }, async ({ page }) => {
      const long = [];
      for (const path of PAGES) {
        await page.goto(demo.address + path);
        await page.waitForSelector(".ok-row");
        await page.waitForLoadState("networkidle");
        for (const row of await rows(page)) {
          if (row.lines === 1) { assert.equal(row.height, 40, `${path} ${row.says}`); continue; }
          long.push(path);
          assert.ok(row.above >= 9 && row.above <= 12 && row.below >= 9 && row.below <= 12, `${path} ${JSON.stringify(row)}`);
        }
      }
      assert.ok(new Set(long).size >= 2, "there are such rows in more than one page");
      // Two lists have rows of their own: the date of Plan has its state under it and a piece has its picture. They stay as
      // they were, until the name takes another line.
      for (const [path, height, room] of [["/next/planificador/", 48, 9], ["/next/estudio/", 72, 4.5]]) {
        await page.goto(demo.address + path);
        await page.waitForSelector(".ok-row");
        await page.waitForLoadState("networkidle");
        const short = (await rows(page)).filter((row) => row.title === 1);
        assert.ok(short.length > 3);
        for (const row of short) assert.equal(row.height, height, `${path} ${JSON.stringify(row)}`);
        await page.locator(".ok-row b").first().evaluate((own) => { own.textContent = "Una campaña con un nombre muy largo ".repeat(6); });
        const [first] = await rows(page);
        assert.ok(first.title >= 2 && first.above >= room && first.below >= room, `${path} ${JSON.stringify(first)}`);
      }
      // With something open the list is narrow: the title, and under it whose it is.
      await page.goto(demo.address + "/next/guias/?noticias=ok&ver=novedades");
      await page.locator(".ok-row a").first().click();
      await page.locator(".ok-panel").waitFor();
      for (const row of await rows(page)) assert.ok(row.above >= 9 && row.below >= 9, `beside what is open: ${JSON.stringify(row)}`);
    }));
  });
}
