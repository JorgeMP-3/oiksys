// The entry page in a browser (public/_frame/v1/entry.js): the notices a sign-in sends back, the ways in that the BFF
// offers and the page to come back to. Connecting Plane afterwards is in frame-plane-link and frame-guest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import ES from "../public/_frame/v1/es.js";

const browserModule = process.env.PROFILE_BROWSER_MODULE;

test("the entry: each notice with its own address, and only the ways in that are open", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), dir = await tempDir(t, "login-propio-ui-");
  await build(dir);
  const server = createPortalServer({ dist: dir }), browser = await chromium.launch({ headless: true });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function open(query, methods, answer = {}) {
    const page = await browser.newPage(), errors = [], sent = [];
    page.on("pageerror", error => errors.push(error.message)); page.setDefaultTimeout(30_000);
    await page.route("**/auth/metodos", route => (methods ? route.fulfill({ json: methods }) : route.fulfill({ status: 503, json: {} })));
    await page.route("**/auth/callback", route => { sent.push(route.request().postDataJSON()); return route.fulfill({ status: 400, json: {}, ...answer }); });
    const asked = page.waitForResponse("**/auth/metodos");
    await page.goto(origin + "/next/entrada/" + query); await asked;
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 50)));
    const visible = selector => page.locator(selector).evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).map(node => node.getAttribute("href") ?? node.dataset.okNotice));
    return { page, errors, sent, visible, close: () => page.close() };
  }

  for (const [query, shown] of [["", []], ["?aviso=sin-vinculo", ["sin-vinculo"]], ["?aviso=cuenta-lista", ["cuenta-lista"]], ["?aviso=segundo-factor", ["segundo-factor"]], ["?aviso=entrada-sin-acabar", ["entrada-sin-acabar"]],
    ["?aviso=otro", []], ["?aviso=emergencia-no-valida", []]]) {
    const f = await open(query, null);
    assert.deepEqual(await f.visible("[data-ok-notice]"), shown, query || "no notice");
    for (const id of shown) assert.equal((await f.page.locator(`[data-ok-notice="${id}"]`).innerText()).trim(), ES.entry.notices[id].replaceAll("{marca}", "OikSys"));
    // Without an answer about the ways in, that of Plane stays.
    assert.deepEqual(await f.visible("[data-ok-login], [data-ok-login-plane]"), ["/auth/login?next=%2Fnext%2F"]);
    assert.deepEqual(f.errors, []); await f.close();
  }

  // With the own sign-in open there are two ways, or one if the installation wants a single button.
  const next = "?next=/anuncios/", oiksys = "/auth/oidc/login?next=%2Fanuncios%2F", plane = "/auth/login?next=%2Fanuncios%2F";
  for (const [methods, ways] of [[{ plane: true, propio: true, unico: true }, [oiksys]], [{ plane: true, propio: true, unico: false }, [oiksys, plane]],
    [{ plane: true, propio: false, unico: false }, [plane]]]) {
    const f = await open(next, methods);
    assert.deepEqual(await f.visible("[data-ok-login], [data-ok-login-plane]"), ways, JSON.stringify(methods));
    await f.close();
  }
  // Who has to give the second factor signs in again, and an address that is not of this site is not the way back.
  let f = await open("?aviso=segundo-factor", { propio: true, unico: true });
  assert.deepEqual(await f.visible("[data-ok-login]"), ["/auth/oidc/login?reauth=1"]); await f.close();
  f = await open("?next=https://evil.example/", { propio: true, unico: true });
  assert.deepEqual(await f.visible("[data-ok-login]"), ["/auth/oidc/login?next=%2Fnext%2F"]); await f.close();

  // The emergency link of an administrator: its code leaves the address at once and goes in one request.
  const code = "x".repeat(43);
  f = await open("#emergencia=" + code, { propio: true });
  await f.page.locator('[data-ok-notice="emergencia-no-valida"]').waitFor();
  assert.deepEqual(f.sent, [{ emergency: code }]);
  assert.equal(await f.page.evaluate(() => location.hash), ""); await f.close();
});
