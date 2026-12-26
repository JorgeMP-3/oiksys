// The end of the session (oiksys-frame.v1): one rule for every page of the frame, kept in session.js and shell.js.
// A 401 of the portal, also from a button or in a page that was already open, leaves nothing of the person on screen,
// takes no answer that comes late and offers to sign in and come back to the same place. A 503 can be tried again. The
// 401 of a module alone does not end anything.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import { createServer, request } from "node:http";
import test, { after, before, describe } from "node:test";
import { ask, openSession } from "../public/_frame/v1/session.js";
import PAGES from "../public/_frame/v1/pages.js";
import ES from "../public/_frame/v1/es.js";

const F = ES.frame, browserModule = process.env.PROFILE_BROWSER_MODULE;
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
  page.asked[1].answer(200, { items: ["Mensaje"] });
  page.asked[2].fail();
  await settled();
  assert.deepEqual([page.cleared, page.told, write.state, late.state, broken.state], [1, 1, "waiting", "waiting", "waiting"]);
  let after = "waiting";
  body.response.json().then(() => { after = "read"; });
  // And a button that was already pressed asks for nothing.
  const more = page.ask("/api/sections/inbox?cursor_items=c2");
  await settled();
  assert.deepEqual([after, more.state, page.asked.length, page.cleared], ["waiting", "waiting", 4, 1]);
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

test("a 401 of a module alone does not end the session: the portal is asked, once for all of them", async (t) => {
  for (const [said, ended] of [[200, false], [503, false], [0, false], [401, true]]) {
    const page = pageOf(t), two = [page.ask("/api/anuncios/v1/clients"), page.ask("/api/issues/me")];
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
  // Who does not: the pages without a session (entry.js, guest.js), what puts the frame around a module before it starts
  // (mount.js, bridge.js), and the frame's own sign-out and health of the modules (shell.js).
  const apart = new Set(["session.js", "entry.js", "guest.js", "mount.js", "bridge.js", "shell.js"]), found = [];
  for (const folder of ["../public/_frame/v1/", "../public/", "../public/herramientas/"]) for (const name of await readdir(new URL(folder, import.meta.url))) {
    if (!name.endsWith(".js") || name === "sw.js" || (folder.includes("_frame") && apart.has(name))) continue;
    if (/(?<![\w.])fetch\(/.test(await readFile(new URL(folder + name, import.meta.url), "utf8"))) found.push(folder + name);
  }
  assert.deepEqual(found, []);
});

// Each step is a test of its own, with its own person, tab and limit, and AT_ONCE of them run together over one server and
// one browser. The walk of every page, the longest, goes in as many parts.
const AT_ONCE = 4;
describe("in a browser, every page: nothing of the person stays, and the way back leads to the same place", { skip: !browserModule && "needs the pinned browser", concurrency: AT_ONCE }, () => {
  let example, browser;
  before(async () => {
    const { chromium } = await import(browserModule), { startExample } = await import("../deploy/example/server.mjs");
    example = await startExample({ port: 0 });
    browser = await chromium.launch({ headless: true });
  });
  // Whatever happens to the browser, the server is closed: one that listens keeps Node running, and the whole suite with it.
  after(async () => { try { await browser?.close(); } finally { await example?.close(); } });
  const step = (name, run) => test(name, { timeout: 120_000 }, run);
  async function visit(t, viewport) {
    // `over`: the portal no longer knows the person. `fails`: what one address answers.
    const now = { over: false, fails: null };
    // The visit goes through a door of its own, which answers instead of the portal when the step says so. The `route` of
    // Playwright would do it too, but it turns the cache of the browser off, and every page would ask for its forty files.
    const door = createServer((req, res) => {
      const { pathname } = new URL(req.url, "http://localhost");
      const say = (status, code) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ error: { code } }));
      if (/^\/(api\/|auth\/session|roles\.json)/.test(pathname)) {
        if (now.fails?.[0].test(pathname)) return say(now.fails[1], "x");
        if (now.over) return say(401, "authentication_required");
      }
      const { connection, ...headers } = req.headers;
      const asked = request(example.address + req.url, { method: req.method, headers }, (answer) => { res.writeHead(answer.statusCode, answer.headers); answer.pipe(res); });
      asked.on("error", () => res.destroy());
      req.pipe(asked);
    });
    await once(door.listen(0, "127.0.0.1"), "listening");
    t.after(() => { door.closeAllConnections(); door.close(); });
    const base = `http://localhost:${door.address().port}`;
    const context = await browser.newContext({ viewport, locale: "es-ES", timezoneId: "Europe/Madrid", ...(viewport.width < 600 ? { hasTouch: true, isMobile: true } : {}) });
    t.after(() => context.close());
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(30_000);
    page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
    // Chromium drops what it is asking for when the machine gains or loses a network, as when a container starts, and a
    // page that lacks one of its scripts has no menu. Only then is it opened again.
    const DROPPED = "net::ERR_NETWORK_CHANGED";
    let dropped = false;
    page.on("requestfailed", (one) => { dropped ||= one.failure()?.errorText === DROPPED; });
    await context.request.get(base + "/__entrar?quien=dueno");
    // A page is there when its menu is and nothing in sight is still being read.
    const waiting = () => (document.querySelector("[data-ok-menu] a") ? [...document.querySelectorAll("[aria-busy=true]")].find((node) => node.getClientRects().length)?.outerHTML.slice(0, 200) ?? "" : "no menu");
    const open = async (path, missing = waiting) => {
      const until = Date.now() + 30_000;
      let lacks;
      do {
        dropped = false;
        await page.goto(base + path).catch((error) => { if (!error.message.includes(DROPPED)) throw error; dropped = true; });
        while ((lacks = await page.evaluate(missing)) && !dropped && Date.now() < until) await page.waitForTimeout(50);
      } while (lacks && dropped && Date.now() < until);
      assert.equal(lacks, "", path);
    };
    const lines = () => page.evaluate(() => document.body.innerText.split("\n").map((line) => line.trim()).filter((line) => line && line !== "Saltar al contenido"));
    // The search box is in every page: it is how a page that is already open asks for something. A read of the page that
    // was still to be made may meet the 401 before it, and then the box is gone: `ended` says whether it ended well.
    const again = page.getByRole("link", { name: F.again, exact: true });
    const search = async () => {
      const open = page.locator("[data-ok-search-open]"), until = Date.now() + 30_000;
      if (await open.isVisible()) await open.click();
      const typed = () => page.locator("[data-ok-search-input]").fill("sur", { timeout: 1_000 }).then(() => true, () => false);
      while (!await typed() && !await again.isVisible() && Date.now() < until);
    };
    const ended = async (path) => {
      await again.waitFor();
      assert.deepEqual([await lines(), await again.getAttribute("href"), await again.evaluate((node) => node === document.activeElement)], [LEFT, path, true], path);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("[data-ok-menu] *, [data-ok-menu-foot] *, #ok-main iframe, #ok-main input, [data-ok-search], dialog")].length), 0, path);
      const [button, body] = await again.evaluate((node) => [node, document.body].map((one) => getComputedStyle(one)).map((style) => [style.backgroundColor, style.fontFamily]));
      assert.ok(button[0] !== "rgba(0, 0, 0, 0)" && /^"OK Archivo"/.test(body[1]), `${path}: the notice has lost its look`);
      return again;
    };
    return { now, base, context, page, errors, open, search, ended };
  }
  // What is left to read, in the look of the page: the company, beside its mark, and the notice.
  const LEFT = ["Empresa Ejemplo", F.noSession, F.again];
  const WIDE = { width: 1280, height: 900 }, PHONE = { width: 390, height: 844 };

  const EVERY = [...new Set(Object.values(PAGES)), "/next/clientes/?cliente=cl_sur", "/equipo/", "/m/muestra/", "/__modulo/", "/__modulo-v1/"];
  for (let part = 0; part < AT_ONCE; part++) step(`every page of the frame, a client, Administración, a tool and the two kinds of module: part ${part + 1} of ${AT_ONCE}`, async (t) => {
    const { now, base, page, errors, open, search, ended } = await visit(t, WIDE);
    for (const path of EVERY.filter((_, n) => n % AT_ONCE === part)) {
      now.over = false;
      await open(path);
      // Where the page says it is: a page may put its own query in the address (the month of the plan).
      const here = page.url().slice(base.length);
      now.over = true;
      await search();
      await ended(here);
    }
    assert.deepEqual(errors, []);
  });

  step("what was typed in the search and every dialog, open or closed, leave the document", async (t) => {
    const { now, page, errors, open, ended } = await visit(t, WIDE);
    for (const path of ["/next/", "/__modulo/", "/__modulo-v1/"]) {
      now.over = false;
      await open(path);
      await page.locator("[data-ok-search-input]").fill("sur");
      await page.locator("[data-ok-search-list] a").first().waitFor();
      // The nodes are kept here to see that they are out, and that a module that still has them can use them.
      await page.evaluate(() => {
        const [read, open] = ["Grupo Sur", "Grupo Norte"].map((text) => Object.assign(document.createElement("dialog"), { textContent: text }));
        document.body.append(read, open);
        open.showModal();
        window.kept = [document.querySelector("[data-ok-search]"), read, open];
      });
      now.over = true;
      await page.evaluate(() => { import("/_frame/v1/session.js").then(({ ask }) => ask("/api/bff/v1/my-clients")); });
      await ended(path);
      assert.deepEqual(await page.evaluate(() => window.kept.map((node) => node.isConnected)), [false, false, false], path);
      await page.keyboard.press("/");
      await page.keyboard.press("Control+k");
      await ended(path);
    }
    assert.deepEqual(errors, []);
  });

  for (const size of [WIDE, PHONE]) step(`Inicio at ${size.width}: «Más antiguos» with a 503 can be tried again, and with a 401 the messages go`, async (t) => {
    const { now, page, errors, open, ended } = await visit(t, size), more = page.locator("[data-ok-inbox-more]"), rows = page.locator("[data-ok-inbox] .ok-item");
    await open("/next/");
    const first = await rows.count(), button = page.getByRole("button", { name: "Más antiguos", exact: true });
    assert.ok(first > 0, "there are messages");
    now.fails = [/^\/api\/(sections\/inbox|reception)/, 503];
    await button.click();
    await more.getByRole("button", { name: F.retry }).waitFor();
    assert.equal(await rows.count(), first, "the messages stay");
    now.fails = null;
    await more.getByRole("button", { name: F.retry }).click();
    await page.waitForFunction((n) => document.querySelectorAll("[data-ok-inbox] .ok-item").length > n || !document.querySelector("[data-ok-inbox-more] button"), first);
    // The same button, once the portal no longer knows the person.
    await open("/next/");
    now.over = true;
    await button.click();
    await ended("/next/");
    assert.deepEqual(errors, []);
  });

  step("the 401 of a module alone: its block says that it is not answering and the page goes on", async (t) => {
    const { now, page, open } = await visit(t, WIDE);
    now.fails = [/^\/api\/anuncios\//, 401];
    await open("/next/clientes/?cliente=cl_sur");
    assert.equal(await page.getByText(F.noSession).count(), 0);
    assert.ok(await page.locator("[data-ok-menu] a").count() > 5);
    assert.ok((await page.locator("#ok-main").innerText()).includes(ES.clients.ads.down));
  });

  step("answers that come after the end paint nothing", async (t) => {
    const { now, context, page, open, search, ended } = await visit(t, WIDE);
    let release;
    const end = new Promise((resolve) => { release = resolve; });
    // The reads leave with the session still open and come back when the test says so. Here it is `route` that holds them:
    // a browser keeps six connections with a site, and held in the door they would leave none for the search.
    await context.route((url) => /^\/api\/(sections|bff|anuncios)/.test(url.pathname) && !/buscar/.test(url.pathname), async (route) => {
      try { const response = await route.fetch(); await end; await route.fulfill({ response }); } catch { /* the page is gone, or gave it up */ }
    });
    // What the page gets, seen from inside it: a read that was given up has no status.
    await context.addInitScript(() => {
      const real = window.fetch;
      window.reads = [];
      window.fetch = (url, options) => {
        const read = { path: new URL(url, location.href).pathname, done: false }, answer = real(url, options);
        window.reads.push(read);
        answer.then(async (response) => { await response.clone().text(); read.status = response.status; }).catch(() => {}).finally(() => { read.done = true; });
        return answer;
      };
    });
    await open("/next/", () => (!document.querySelector("[data-ok-search-input]")?.getClientRects().length ? "no search" : window.reads.some(({ path }) => path === "/api/sections/studio") ? "" : "the pieces are not asked for"));
    now.fails = [/\/buscar$/, 401];
    await search();
    await ended("/next/");
    // The pieces of the team are the read that this page waits for longest: 65 s.
    const pieces = () => page.evaluate(() => window.reads.filter(({ path }) => path === "/api/sections/studio").map(({ done, status }) => [done, status]));
    assert.deepEqual(await pieces(), [[false, undefined]], "the pieces are still on their way when the session ends");
    release();
    await page.waitForFunction(() => window.reads.every(({ done }) => done));
    assert.deepEqual(await pieces(), [[true, 200]], "the pieces reached the page after the end");
    await page.waitForTimeout(600);
    await ended("/next/");
  });

  step("signing in again comes back to the same client", async (t) => {
    const { now, base, context, page, open, search, ended } = await visit(t, WIDE), place = "/next/clientes/?cliente=cl_sur";
    await open(place);
    now.over = true;
    await search();
    const again = await ended(place);
    // The person is signed out for the server too: it sends them to the entry page, which knows the page to come back to.
    now.over = false;
    await context.clearCookies();
    await again.click();
    await page.waitForURL(base + "/next/?next=%2Fnext%2Fclientes%2F");
    assert.match(await page.locator("[data-ok-login-plane]").getAttribute("href"), /next=%2Fnext%2Fclientes%2F$/);
    // The sign-in leads to that page and to no other in between.
    await context.request.get(base + "/__entrar?quien=dueno");
    await open("/next/clientes/");
    assert.equal(page.url(), base + place);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("ok:place")), null);
    // Kept for one return only.
    await open("/next/clientes/");
    assert.equal(page.url(), base + "/next/clientes/");
  });
});
