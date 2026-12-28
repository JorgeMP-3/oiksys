// What opens a page for the other tests leaves nothing of it behind.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const server = createServer((req, res) => res.writeHead(200, { "content-type": req.url === "/late" ? "application/json" : "text/html" }).end(req.url === "/late" ? '{"late":true}' : "<main>Hola</main>"));
server.listen(0, "127.0.0.1");
await once(server, "listening");
after(() => server.close());

for (const { name, launch, context } of browsers(["computer"])) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());

    // Its error came out of any test, once all of them had passed, and brought the whole file down.
    test("an answer that a test was still changing when it ended does not fail afterwards", async (t) => {
      const closers = [], asked = Promise.withResolvers(), closed = Promise.withResolvers(), ended = Promise.withResolvers();
      let failed;
      await openOn({ after: (close) => closers.push(close) }, { browser, context, origin: `http://127.0.0.1:${server.address().port}`, path: "/", ready: "main" }, async ({ page }) => {
        await page.route("**/late", async (route) => {
          try {
            const own = await route.fetch();
            asked.resolve();
            await closed.promise;
            await route.fulfill({ response: own, json: await own.json() });
          } catch (error) { failed = error.message; throw error; } finally { ended.resolve(); }
        });
        await page.evaluate(() => { fetch("/late").catch(() => {}); });
        await asked.promise;
      });
      for (const close of closers) await close();
      closed.resolve();
      await ended.promise;
      await new Promise((done) => setTimeout(done, 100));
      assert.match(failed, /disposed|closed/, "the answer had gone with the page");
    });

    test("a page whose browser has gone first is closed already", async () => {
      const closers = [], apart = await launch();
      await openOn({ after: (close) => closers.push(close) }, { browser: apart, context, origin: `http://127.0.0.1:${server.address().port}`, path: "/", ready: "main" }, () => {});
      await apart.close();
      for (const close of closers) await close();
    });
  });
}
