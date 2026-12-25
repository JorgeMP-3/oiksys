// «Cómo se conecta» in a real browser: the drawing on a computer and the same map in words on a phone. The arrows go
// round the boxes and no number is over the arrow of another connection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;

// In the page: what crosses what, or null.
const crossing = (root) => {
  const boxes = [...root.querySelectorAll(".ok-dg-node rect, .ok-dg-core")].map((rect) => ({ id: rect.closest("[data-architecture-node]").dataset.architectureNode, box: rect.getBBox() }));
  const inPlane = new Set([...root.querySelectorAll('[data-architecture-engine="plane"] [data-architecture-node]')].map((node) => node.dataset.architectureNode));
  const paths = [...root.querySelectorAll("path.ok-dg-edge")];
  for (const path of paths) {
    const pair = path.closest("[data-architecture-edge]").dataset.architectureEdge, ends = pair.split(":");
    for (let i = 1; i < 100; i++) {
      const p = path.getPointAtLength(path.getTotalLength() * i / 100);
      for (const { id, box: b } of boxes)
        if (!ends.includes(id) && !(id === "plane" && ends.some((end) => inPlane.has(end))) && p.x > b.x + 2 && p.x < b.x + b.width - 2 && p.y > b.y + 2 && p.y < b.y + b.height - 2) return `${pair} crosses ${id}`;
    }
  }
  const badges = [...root.querySelectorAll(".ok-dg-flow-number circle")].map((c) => ({ x: c.cx.baseVal.value, y: c.cy.baseVal.value }));
  for (let i = 0; i < badges.length; i++) for (let j = i + 1; j < badges.length; j++) if (Math.hypot(badges[i].x - badges[j].x, badges[i].y - badges[j].y) < 26) return `the numbers ${i + 1} and ${j + 1} overlap`;
  // Every two units of the drawing, so that a number cannot hide the arrow of another connection.
  for (const [index, path] of paths.entries()) {
    const length = path.getTotalLength(), steps = Math.ceil(length / 2);
    for (let step = 0; step <= steps; step++) {
      const p = path.getPointAtLength(length * step / steps);
      for (const [number, badge] of badges.entries()) if (number !== index && Math.hypot(p.x - badge.x, p.y - badge.y) < 14) return `the number ${number + 1} is over the arrow ${index + 1}`;
    }
  }
  return null;
};

test("the map: a drawing that can be followed on a computer, words on a phone, and links that lead to their box", { skip: !browserModule }, async (t) => {
  const { chromium } = await import(browserModule), dist = await tempDir(t, "architecture-ui-");
  await build(dist);
  const server = createPortalServer({ dist });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const browser = await chromium.launch({ headless: true }), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); });
  for (const width of [1366, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } }), errors = [], wide = width > 720;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/auth/session", (route) => route.fulfill({ json: { authenticated: true, workspace: { slug: "demo" }, csrf_token: "synthetic-csrf", user: { id: "00000000-0000-4000-8000-000000000001", display_name: "Persona de demostración", role: "paid" } } }));
    await page.goto(origin + "/next/conexiones/");
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual([await page.locator(".ok-dg-wide").isVisible(), await page.locator(".ok-dg-tall").isVisible()], [wide, !wide]);
    if (wide) {
      const edges = await page.locator("path.ok-dg-edge").count();
      assert.ok(edges > 10);
      assert.deepEqual([await page.locator(".ok-dg-flow-number").count(), await page.locator(".ok-dg-legend li").count()], [edges, edges]);
      assert.equal(await page.locator(".ok-dg-wide").evaluate(crossing), null);
    }
    const map = page.locator(wide ? ".ok-dg-wide" : ".ok-dg-tall");
    for (const href of new Set(await map.locator('a[href^="#"]').evaluateAll((links) => links.map((a) => a.getAttribute("href"))))) assert.equal(await page.locator(href).count(), 1, href);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${width}: nothing goes out of the screen`);
    const plane = map.getByRole("link", { name: "Ver Plane-v2", exact: true });
    await (wide ? plane.locator("rect").click({ position: { x: 12, y: 12 } }) : plane.click());
    assert.equal(new URL(page.url()).hash, "#app-plane");
    assert.deepEqual(errors, []);
    await page.close();
  }
});
