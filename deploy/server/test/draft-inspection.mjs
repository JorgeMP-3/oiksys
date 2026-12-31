// Run with the browser of the portal tests. The document only sees these invented fixtures.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const origin = "https://portal.example.test";
const check = await readFile("public/_frame/v1/check-draft.js", "utf8");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
  await page.route("**/*", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/check.js") return route.fulfill({ contentType: "text/javascript", body: check });
    if (path === "/") return route.fulfill({ contentType: "text/html", body: `
      <script>onmessage = event => window.received = event.data;</script>
      <iframe sandbox="allow-scripts" src="/frame"></iframe>` });
    return route.fulfill({ contentType: "text/html", body: `
      <script src="/check.js" data-labels='["Customer","Title"]'></script>
      <main id="root" style="color:white;background:white;width:600px">
        <button style="color:white;background:white"><span>Customer</span></button>
        <span>Title</span><p style="color:black">Clear</p>
        <input value="typed"><textarea>typed</textarea><span contenteditable>typed</span><span hidden>typed</span>
      </main>
      <script>throw new Error("never pass the error");</script>` });
  });
  await page.goto(origin);
  await page.waitForFunction(() => window.received, null, { timeout: 6000 });
  assert.deepEqual(await page.evaluate(() => window.received), {
    tipo: "oiksys.draft-check.v1", low: 2, examples: [0, 1], overflow: true, errors: 1, empty: false,
  });
  console.log("The opaque frame counted two faint labels, overflow and one error. It sent no text.");
} finally { await browser.close(); }
