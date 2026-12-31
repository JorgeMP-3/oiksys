// On a computer, guides always have the description under the title. News and problems have both on one line
// when there is room. Check the space around the text in both arrangements (help.css and work.css).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

let demo;
before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

const GUIDES = "/next/guias/";
const PAGES = [GUIDES, "/next/guias/?ver=problemas", "/next/guias/?noticias=ok&ver=novedades"];
// A title and description can each fit on one line and still be one above the other.
const rows = (page) => page.locator(".ok-row:not(.is-plain):has(.ok-row-main):visible").evaluateAll((items) => items.map((row) => {
  const own = row.getBoundingClientRect(), title = row.querySelector(".ok-row-main b"), context = row.querySelector(".ok-row-context");
  const parts = [title, context].filter((part) => part?.checkVisibility()), boxes = parts.map((part) => part.getBoundingClientRect());
  return { says: title.textContent, height: Math.round(own.height), gap: boxes[1] && boxes[1].top - boxes[0].bottom,
    wrapped: parts.some((part, i) => boxes[i].height > parseFloat(getComputedStyle(part).lineHeight) + 1),
    above: Math.min(...boxes.map(({ top }) => top)) - own.top, below: own.bottom - Math.max(...boxes.map(({ bottom }) => bottom)) };
}));

for (const { name, launch, context } of browsers(["computer"])) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    test("a row of two lines has the same room on every page, and one of a line stays as it was", (t) => openOn(t, { browser, context: { ...context, viewport: { width: 1280, height: 860 } }, origin: demo.address, path: "/next/guias/?rol=admin", ready: ".ok-row" }, async ({ page }) => {
      let compact = 0, wrapped = 0;
      for (const path of PAGES) {
        await page.goto(demo.address + path);
        await page.waitForSelector(".ok-row");
        await page.waitForLoadState("networkidle");
        const seen = await rows(page);
        assert.ok(seen.length, path);
        for (const row of seen) {
          const where = `${path} ${JSON.stringify(row)}`;
          if (path === GUIDES) {
            assert.equal(row.gap, 2, where);
            assert.ok(row.height >= 62, where);
          } else if (row.wrapped) wrapped++;
          else {
            assert.equal(row.height, 40, where);
            compact++;
            continue;
          }
          assert.ok(row.above >= 9 && row.above <= 12 && row.below >= 9 && row.below <= 12, where);
        }
      }
      assert.ok(compact && wrapped, "both single and wrapped rows outside the guides");
      // With something open the list is narrow: the title, and under it whose it is.
      await page.goto(demo.address + "/next/guias/?noticias=ok&ver=novedades");
      await page.locator(".ok-row a").first().click();
      await page.locator(".ok-panel").waitFor();
      const beside = await rows(page);
      assert.ok(beside.length, "the news list stays beside the open item");
      for (const row of beside) assert.ok(row.gap >= 0 && row.above >= 9 && row.below >= 9, `beside what is open: ${JSON.stringify(row)}`);
    }));
  });
}
