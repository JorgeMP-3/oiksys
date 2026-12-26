// The end of the session (oiksys-frame.v1): one rule for every page, of the portal or of a module, kept in session.js.
// A 401 of the portal, also from a button or in a page that was already open, leaves nothing of the person on screen,
// takes no answer that comes late and leads to the sign-in, which comes back to the same place. The 401 of a module alone
// does not end anything. What Inicio does with a 503 is in work-home.test.mjs.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { ask, openSession } from "../public/_frame/v1/session.js";
import PAGES from "../public/_frame/v1/pages.js";
import WORK from "../public/_frame/v1/es-work.js";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const settled = async () => { for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setImmediate(resolve)); };

const realFetch = globalThis.fetch;
// A page where a person is working (`known`), whose requests wait for the test to answer them. The session belongs to
// the document, so each page has its own.
function pageOf(t, { known = true } = {}) {
  const page = { asked: [], cleared: 0, told: 0 };
  globalThis.document = { dispatchEvent: ({ type }) => { assert.equal(type, "oiksys:session-ended"); page.told++; } };
  globalThis.fetch = (url, options) => new Promise((resolve, reject) => page.asked.push({ url, options, fail: () => reject(new TypeError("fetch failed")),
    answer: (status, body = {}) => resolve({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) }) }));
  t.after(() => { delete globalThis.document; globalThis.fetch = realFetch; });
  if (known) openSession(() => { page.cleared++; });
  page.urls = () => page.asked.map(({ url }) => url);
  // What a script that asked for `url` has got so far: nothing, an answer or a failure.
  page.ask = (url, options) => { const got = { state: "waiting" }; ask(url, options).then((response) => Object.assign(got, { state: "answered", response }), (error) => Object.assign(got, { state: "failed", error })); return got; };
  return page;
}

test("a 401 of the portal ends the session once, and nothing that was on its way arrives", async (t) => {
  const page = pageOf(t);
  const body = page.ask("/api/bff/v1/my-clients"), late = page.ask("/api/sections/inbox"), broken = page.ask("/api/anuncios/v1/clients"), write = page.ask("/api/profile", { method: "PATCH", body: "{}" });
  page.asked[0].answer(200, { clients: ["Grupo Sur"] });
  await settled();
  // It has its answer, and it is still reading what the answer says when the session ends.
  assert.equal(body.state, "answered");
  let read = "waiting";
  const reading = body.response.json();
  page.asked[3].answer(401);
  reading.then(() => { read = "read"; });
  await settled();
  // The portal is asked whether it has ended, and that is all the page asks from here on.
  assert.deepEqual([page.asked.length, page.asked.at(-1).url, page.cleared], [5, "/auth/session", 0]);
  page.asked[4].answer(401);
  await settled();
  page.asked[1].answer(200, { items: ["Mensaje"] });
  page.asked[2].fail();
  await settled();
  assert.deepEqual([page.cleared, page.told, write.state, late.state, broken.state], [1, 1, "waiting", "waiting", "waiting"]);
  let after = "waiting";
  body.response.json().then(() => { after = "read"; });
  // And a button that was already pressed asks for nothing.
  const more = page.ask("/api/sections/inbox?cursor_items=c2");
  await settled();
  assert.deepEqual([after, more.state, page.asked.length, page.cleared], ["waiting", "waiting", 5, 1]);
  assert.ok(["waiting", "read"].includes(read));
});

test("a 503, a refusal or no answer is of whoever asked: the session goes on and it can be tried again", async (t) => {
  const page = pageOf(t);
  for (const status of [503, 500, 403, 404, 409]) {
    const got = page.ask("/api/sections/inbox");
    page.asked.at(-1).answer(status, { error: { code: "x" } });
    await settled();
    assert.deepEqual([got.state, got.response.status, await got.response.json()], ["answered", status, { error: { code: "x" } }]);
  }
  const cut = page.ask("/api/sections/inbox");
  page.asked.at(-1).fail();
  await settled();
  assert.equal(cut.state, "failed");
  const again = page.ask("/api/sections/inbox");
  page.asked.at(-1).answer(200, { items: [] });
  await settled();
  assert.deepEqual([again.response.status, page.cleared, page.told], [200, 0, 0]);
  // With the person's cookie and never from the cache, whatever else the script asks for.
  assert.deepEqual([page.asked[0].options.credentials, page.asked[0].options.cache], ["same-origin", "no-store"]);
});

test("a 401 of a module, or of a list that Plane refuses, does not end the session: the portal is asked, once for all", async (t) => {
  for (const [said, ended] of [[200, false], [503, false], [0, false], [401, true]]) {
    const page = pageOf(t), two = [page.ask("/api/anuncios/v1/clients"), page.ask("/api/sections/plan")];
    page.asked[0].answer(401);
    page.asked[1].answer(401);
    await settled();
    assert.deepEqual(page.urls().slice(2), ["/auth/session"], "one question for the two");
    assert.deepEqual([two[0].state, two[1].state], ["waiting", "waiting"]);
    said ? page.asked[2].answer(said) : page.asked[2].fail();
    await settled();
    assert.deepEqual(two.map((got) => got.response?.status), ended ? [undefined, undefined] : [401, 401], String(said));
    assert.equal(page.cleared, ended ? 1 : 0, String(said));
  }
});

test("before the page knows who the person is a 401 is an answer, and so is one of a request that was taken back", async (t) => {
  const start = pageOf(t, { known: false }), session = start.ask("/auth/session");
  start.asked[0].answer(401);
  await settled();
  assert.equal(session.response.status, 401);
  const page = pageOf(t), typing = new AbortController(), old = page.ask("/api/bff/v1/buscar?q=su", { signal: typing.signal });
  typing.abort();
  page.asked[0].answer(401);
  await settled();
  assert.deepEqual([old.response.status, page.cleared], [401, 0]);
});

test("every script of the frame asks through session.js", async () => {
  // Who does not: the pages without a session (entry.js, guest.js), and the frame's own sign-out and health of the modules
  // (shell.js, work-frame.js).
  const apart = new Set(["session.js", "entry.js", "guest.js", "shell.js", "work-frame.js"]), found = [];
  for (const folder of ["../public/_frame/v1/", "../public/", "../public/herramientas/"]) for (const name of await readdir(new URL(folder, import.meta.url))) {
    if (!name.endsWith(".js") || name === "sw.js" || (folder.includes("_frame") && apart.has(name))) continue;
    if (/(?<![\w.])fetch\(/.test(await readFile(new URL(folder + name, import.meta.url), "utf8"))) found.push(folder + name);
  }
  assert.deepEqual(found, []);
});

// It opens every page, one after another: on this machine, with others trying theirs, from 170 to 200 seconds.
test("in a browser, every page: nothing of the person stays, and the way back leads to the same place", { skip: !browserModule && "needs the pinned browser", timeout: 400_000 }, async (t) => {
  const { chromium } = await import(browserModule), { startExample } = await import("../deploy/example/server.mjs");
  const example = await startExample({ port: 0 }), base = example.address, browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await example.close(); });
  // `over`: the portal no longer knows the person. `fails`: what one address answers. `held`: reads that wait.
  const now = { over: false, fails: null, held: null };
  async function visit(viewport) {
    Object.assign(now, { over: false, fails: null, held: null });
    const context = await browser.newContext({ viewport, locale: "es-ES", timezoneId: "Europe/Madrid", ...(viewport.width < 600 ? { hasTouch: true, isMobile: true } : {}) }), page = await context.newPage(), errors = [];
    page.setDefaultTimeout(15_000);
    page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
    await context.route((url) => /^\/(api\/|auth\/session|roles\.json)/.test(url.pathname), async (route) => {
      const { pathname } = new URL(route.request().url()), wait = now.held;
      if (now.fails?.[0].test(pathname)) return route.fulfill({ status: now.fails[1], json: { error: { code: "x" } } });
      if (now.over && !wait) return route.fulfill({ status: 401, json: { error: { code: "authentication_required" } } });
      // It leaves with the session still open and comes back when the test says so.
      if (wait && /^\/api\/(sections|bff|anuncios)/.test(pathname) && !/buscar/.test(pathname)) { const response = await route.fetch(); await wait; return route.fulfill({ response }).catch(() => {}); }
      if (now.over) return route.fulfill({ status: 401, json: { error: { code: "authentication_required" } } });
      return route.fallback();
    });
    await page.goto(base + "/__entrar?quien=dueno");
    const { clients } = await (await page.request.get(base + "/api/bff/v1/my-clients")).json(), client = `/next/clientes/?cliente=${clients.find(({ name }) => name === "Hotel Cala Surna").id}`;
    // A page is there when its menu is and nothing in sight is still being read.
    const waiting = () => (document.querySelector("[data-ok-menu] a, .ok-work .ok-menu a") ? [...document.querySelectorAll("[aria-busy=true]")].find((node) => node.getClientRects().length)?.outerHTML.slice(0, 200) ?? "" : "no menu");
    const open = async (path) => {
      await page.goto(base + path);
      const until = Date.now() + 15_000;
      let left;
      while ((left = await page.evaluate(waiting)) && Date.now() < until) await page.waitForTimeout(50);
      assert.equal(left, "", path);
    };
    // The search box is in every page: it is how a page that is already open asks for something. A read of the page that
    // was still to be made may meet the 401 before it, and then the box is gone: `signIn` says whether it ended well.
    const search = async () => { const open = page.locator("[data-ok-search-open]"); if (await open.isVisible()) await open.click(); await page.locator("[data-ok-search-input]").fill("sur", { timeout: 3_000 }).catch(() => {}); };
    // The sign-in is in its place, says why, and nothing of the person or of the module is there, not even in the title.
    const signIn = async (path) => {
      await page.locator("[data-ok-login-plane]").waitFor();
      // entry.js writes it once the page has loaded.
      await page.locator('[data-ok-notice="sesion-terminada"]').waitFor().catch(() => assert.fail(`${path}: it does not say why`));
      assert.equal(await page.locator(".ok-menu, .ok-who, [data-ok-search], dialog, #ok-data, [data-ok-frame], [data-oiksys-shell]").count(), 0, path);
      assert.doesNotMatch(await page.title(), /Grupo|Inicio|Módulo/, path);
    };
    return { context, page, errors, client, open, search, signIn };
  }
  const WIDE = { width: 1280, height: 900 };

  await t.test("every page of the frame, a client, Administración, a tool and the two kinds of module", async () => {
    const { context, page, errors, client, open, search, signIn } = await visit(WIDE);
    let seen = 0;
    for (const path of [...new Set(Object.values(PAGES)), client, "/equipo/", "/m/muestra/", "/__modulo/", "/__modulo-v1/"]) {
      now.over = false;
      await open(path);
      // The server writes the page too, so it no longer knows the person either.
      await context.clearCookies();
      now.over = true;
      await search();
      await signIn(path);
      seen++;
      now.over = false;
      await page.goto(base + "/__entrar?quien=dueno");
    }
    assert.ok(seen > 12, String(seen));
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("a request of the module ends it too: what was typed and every dialog leave, and it comes back with its query", async () => {
    const { context, page, errors, open, signIn } = await visit(WIDE);
    for (const path of ["/__modulo/", "/__modulo-v1/"]) {
      now.over = false;
      await page.goto(base + "/__entrar?quien=dueno");
      await open(path + "?cuenta=7#gasto");
      await page.locator("[data-ok-search-input]").fill("sur");
      await page.locator("[data-ok-search-list] a").first().waitFor();
      await page.evaluate(() => {
        const [read, shown] = ["Grupo Sur", "Grupo Norte"].map((text) => Object.assign(document.createElement("dialog"), { textContent: text }));
        document.body.append(read, shown);
        shown.showModal();
      });
      await context.clearCookies();
      now.over = true;
      await page.evaluate(() => { import("/_frame/v1/session.js").then(({ ask }) => ask("/api/bff/v1/my-clients")); });
      await signIn(path);
      assert.equal(new URL(page.url()).searchParams.get("next"), path);
      now.over = false;
      await context.request.get(base + "/__entrar?quien=dueno");
      await open(path);
      assert.equal(page.url(), base + path + "?cuenta=7#gasto");
    }
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("the 401 of a module alone: its block says that it is not answering and the page goes on", async () => {
    const { context, page, client, open } = await visit(WIDE);
    now.fails = [/^\/api\/anuncios\//, 401];
    await open(client);
    assert.equal(await page.getByText(WORK.frame.sessionEnded).count(), 0);
    assert.ok(await page.locator(".ok-side .ok-menu a").count() > 3);
    await page.getByText(WORK.clients.blockDown("Anuncios")).first().waitFor();
    await context.close();
  });

  await t.test("answers that come after the end paint nothing", async () => {
    const { context, page, search, signIn } = await visit(WIDE);
    let release;
    now.held = new Promise((resolve) => { release = resolve; });
    await page.goto(base + "/next/");
    await page.locator("[data-ok-search-input]").waitFor();
    await context.clearCookies();
    now.fails = [/\/buscar$/, 401];
    await search();
    await signIn("/next/");
    release();
    await page.waitForTimeout(600);
    await signIn("/next/");
    await context.close();
  });

  await t.test("signing in again comes back to the same client", async () => {
    const { context, page, client: place, open, search, signIn } = await visit(WIDE);
    await open(place);
    await context.clearCookies();
    now.over = true;
    await search();
    await signIn(place);
    now.over = false;
    assert.equal(page.url(), base + "/next/?next=%2Fnext%2Fclientes%2F");
    assert.match(await page.locator("[data-ok-login-plane]").getAttribute("href"), /next=%2Fnext%2Fclientes%2F$/);
    // The sign-in leads to that page and to no other in between.
    await context.request.get(base + "/__entrar?quien=dueno");
    await open("/next/clientes/");
    assert.equal(page.url(), base + place);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("ok:place")), null);
    // Kept for one return only.
    await open("/next/clientes/");
    assert.equal(page.url(), base + "/next/clientes/");
    await context.close();
  });
});
