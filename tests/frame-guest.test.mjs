// The page of a guest in the new frame: what it shows for each session, that
// the BFF serves it at any address and to nobody else, and a real browser that sees only that.
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { ANA, GUEST, bff } from "../test-support/tools.mjs";
import { guestView } from "../public/_frame/v1/guest-model.js";
import T from "../public/_frame/v1/es.js";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222", PLANE = "https://plane.example";
const session = (user = {}, extra = {}) => ({ authenticated: true, workspace: { slug: "demo" }, csrf_token: "csrf", client_access: true, plane_connected: true, plane_connectable: true, ...extra,
  user: { id: GUEST, display_name: "Persona invitada", is_guest: true, projects: [], ...user } });

test("what a guest sees: their projects, the way to connect Plane, or why there is no access", () => {
  const view = (user, extra) => guestView(session(user, extra), { plane: PLANE, path: "/noticias/" });
  assert.deepEqual(view({ projects: [{ id: P1, name: "Uno" }, { id: P2, identifier: "DOS" }] }), { kind: "ready", connect: null, failed: false,
    projects: [{ name: "Uno", href: `${PLANE}/demo/projects/${P1}/issues/` }, { name: "DOS", href: `${PLANE}/demo/projects/${P2}/issues/` }] });
  const connect = "/auth/plane/connect?" + new URLSearchParams({ next: "/noticias/" });
  assert.deepEqual(view({}, { plane_connected: false }), { kind: "ready", connect, failed: false, projects: [] });
  assert.equal(view({}, { plane_connected: false, plane_autolink_attempted: true }).failed, true);
  // Clients switched off: only the notice. Who never came through Plane is not a known client: they finish signing in.
  assert.deepEqual(view({ projects: [{ id: P1, name: "Uno" }] }, { client_access: false }), { kind: "closed", connect: null, failed: false, projects: [] });
  assert.deepEqual(view({}, { client_access: false, plane_connected: false }), { kind: "finish", connect, failed: false, projects: [] });
  assert.equal(view({}, { client_access: false, plane_connected: false, plane_connectable: false }).kind, "closed");
  assert.equal(view({ is_guest: false }).kind, "team");
  // Without the installation's Plane a project has a name and no address; without a workspace there is no session to draw.
  assert.equal(guestView(session({ projects: [{ id: P1, name: "Uno" }] })).projects[0].href, null);
  assert.throws(() => guestView({ ...session(), workspace: null }), /session_invalid/);
  // In a company without Plane there is no workspace, nothing to connect and no project: whose account it is, or that it is closed.
  const alone = (extra) => guestView(session({ projects: [{ id: P1, name: "Uno" }] }, { workspace: { slug: null }, installed: { plane: false, correo: false, vault: false }, ...extra }));
  assert.deepEqual(alone({}), { kind: "alone", connect: null, failed: false, projects: [] });
  assert.equal(alone({ client_access: false }).kind, "aloneClosed");
  assert.deepEqual([alone({ member_type: "client" }).kind, alone({ member_type: null }).kind, alone({ member_type: null, client_access: false }).kind], ["alone", "pending", "pending"], "who is waiting to be confirmed is not a client");
  assert.throws(() => alone({ client_access: null }), { status: 502 });
});

test("a session or a permission that cannot be read shows no project", () => {
  const good = session({ projects: [{ id: P1, name: "Uno" }] }), without = (key) => { const copy = { ...good }; delete copy[key]; return copy; };
  const guest = (value) => ({ ...good, user: { ...good.user, is_guest: value } }), projects = (value) => ({ ...good, user: { ...good.user, projects: value } });
  assert.equal(guestView(good).kind, "ready");
  // The answer says there is no session: it ended, as a 401.
  assert.throws(() => guestView({ ...good, authenticated: false }), { status: 401 });
  for (const [name, value] of [["authenticated missing", without("authenticated")], ["authenticated in words", { ...good, authenticated: "true" }], ["no answer", null], ["no user", without("user")],
    ["guest missing", guest(undefined)], ["guest unknown", guest(null)], ["guest in words", guest("false")],
    ["access missing", without("client_access")], ["access unknown", { ...good, client_access: null }], ["access in words", { ...good, client_access: "true" }],
    ["projects missing", projects(undefined)], ["projects unknown", projects(null)]])
    assert.throws(() => guestView(value), { status: 502 }, name);
});

test("the BFF serves the page of a guest at any address, and to nobody else", async (t) => {
  const f = await bff(t, { buildPages: true }), guest = await f.signIn(GUEST), team = await f.signIn(ANA);
  for (const path of ["/", "/next/", "/next/planificador/", "/tu-proyecto/", "/noticias/", "/guias/", "/_shell/sin-acceso/nada/"]) {
    let response = await f.request(path, guest);
    // An address of before goes first to its page of the frame, as for anybody.
    // Noticias goes one step further, to Ayuda (src/frame-entry.mjs).
    for (let hops = 0; response.status === 302 && hops < 2; hops++) response = await f.request(response.headers.get("location"), guest);
    const html = await response.text();
    assert.equal(response.status, 200, path);
    assert.match(html, /<div class="ok-guest" data-ok-guest /, path);
    assert.doesNotMatch(html, /data-ok-menu|data-ok-search|href="\/(?!_frame|brand|manifest)/, path + ": no rail, no search and no address of the team");
  }
  // Its file is no address of its own, for a guest or for the team, and the address clients had leads the team to Inicio.
  for (const who of [guest, team]) assert.equal((await f.request("/next/invitado/", who)).status, 404);
  const moved = await f.request("/tu-proyecto/", team);
  assert.deepEqual([moved.status, moved.headers.get("location")], [302, "/next/"]);
  // Without a session, the entry.
  assert.doesNotMatch(await (await f.request("/next/")).text(), /data-ok-guest/);
});

test("in a browser: projects as text, the Plane guide, no reads of the team, and the way out", { skip: !browserModule && "needs the pinned browser" }, async (t) => {
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const dist = await tempDir(t, "frame-guest-");
  await build(dist);
  const f = await bff(t, { dist }), cookie = await f.signIn(GUEST);
  for (const width of [1280, 360]) {
    const context = await browser.newContext({ viewport: { width, height: 860 }, locale: "es-ES" }), page = await context.newPage(), asked = [], errors = [];
    let answer = session({ projects: [{ id: P1, name: 'Uno <img src=x onerror="alert(1)">' }, { id: P2, name: "Dos" }] });
    page.on("request", (request) => asked.push(new URL(request.url()).pathname));
    page.on("pageerror", (error) => errors.push(error.message));
    await context.route(f.base + "/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/auth/session") return route.fulfill(answer ? { json: answer } : { status: 401, json: { error: { code: "authentication_required" } } });
      if (url.pathname === "/auth/logout") return route.fulfill({ json: {} });
      const response = await f.request(url.pathname + url.search, cookie);
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
    });
    await page.goto(f.base + "/next/guias/");
    await page.getByRole("heading", { name: "Dos", exact: true }).waitFor();
    assert.equal(await page.locator("h1").textContent(), T.guestPage.title);
    assert.equal(await page.locator("[data-ok-guest-projects] article").count(), 2);
    assert.equal(await page.locator("[data-ok-guest-projects] img").count(), 0, "a name is text");
    assert.equal(await page.getByRole("link", { name: "Abrir Dos en Plane" }).getAttribute("href"), `https://plane.oiksys.example/demo/projects/${P2}/issues/`);
    assert.equal(await page.locator("#guias article").count(), 1, "only the guide about reading a project");
    assert.equal(await page.locator("nav, [role=combobox]").count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll");
    assert.deepEqual(asked.filter((path) => path.startsWith("/api/") || path === "/roles.json"), []);

    // Coming back to the page asks again. What is the same stays, with the finger or the focus that is on it; what is not, changes.
    const back = async () => { const asks = asked.length; await page.evaluate(() => dispatchEvent(new Event("focus"))); await page.waitForFunction(() => !document.querySelector("#ok-main").style.visibility); while (asked.length === asks) await page.waitForTimeout(20); await page.waitForTimeout(200); };
    const link = await page.getByRole("link", { name: "Abrir Dos en Plane" }).elementHandle();
    await link.focus();
    await back();
    assert.deepEqual(await link.evaluate((own) => [own.isConnected, document.activeElement === own]), [true, true], "the link in hand is still that one");
    const all = answer;
    answer = session({ projects: [{ id: P1, name: "Uno" }] });
    await back();
    assert.equal(await page.locator("[data-ok-guest-projects] article").count(), 1, "one that is no longer theirs goes");
    // An answer that does not say it all, also on coming back: said, and never a page with nothing in it.
    answer = session({ projects: [{ id: P1, name: "Uno" }] }, { client_access: null });
    await back();
    await page.getByText(T.frame.down[0].replace("{marca}", "OikSys")).waitFor();
    assert.equal(await page.locator("[data-ok-guest-projects], article").count(), 0);
    answer = all;

    // Without projects, without Plane, with clients off, and unknown yet: one thing at a time.
    const shown = async () => { await page.reload(); await page.waitForFunction(() => !document.querySelector("[data-ok-guest-logout]").disabled); return page.locator("main").innerText(); };
    answer = session();
    const nothing = await shown();
    assert.ok(nothing.includes(T.guestPage.empty.title) && !nothing.includes(T.guestPage.lede) && !nothing.includes(T.guestPage.guides), "nothing to open, and no guide about it");
    answer = session({}, { plane_connected: false, plane_autolink_attempted: true });
    assert.ok((await shown()).includes(T.guestPage.connect.failed[0]));
    assert.equal(await page.locator("[data-ok-guest-connect] a").getAttribute("href"), "/auth/plane/connect?next=%2Fnext%2Fguias%2F");
    answer = session({}, { client_access: false });
    const closed = await shown();
    assert.ok(closed.includes(T.guestPage.closed.title) && !closed.includes(T.guestPage.guides) && !closed.includes(T.planeLink.connect));
    answer = session({}, { client_access: false, plane_connected: false });
    const finish = await shown();
    assert.ok(finish.includes(T.guestPage.finish.title) && finish.includes(T.planeLink.connect) && !finish.includes(T.guestPage.guides));
    // An answer that does not say it all is not a yes: no project on screen, and the way to try again or to enter.
    const down = T.frame.down[0].replace("{marca}", "OikSys");
    for (const [change, said] of [[{ client_access: null }, down], [{ client_access: undefined }, down], [{ authenticated: false }, T.frame.noSession]]) {
      answer = session({ projects: [{ id: P1, name: "Uno" }] }, change);
      await page.reload();
      await page.getByText(said).waitFor();
      assert.equal(await page.locator("[data-ok-guest-projects], article").count(), 0);
      assert.equal(await page.getByRole("button", { name: T.frame.logout }).isVisible(), false);
    }
    answer = session();
    await shown();
    // The way out leads to the front page, and a session that ended says so and keeps nothing on screen.
    await Promise.all([page.waitForURL(f.base + "/next/"), page.getByRole("button", { name: T.frame.logout }).click()]);
    answer = null;
    await page.reload();
    await page.getByText(T.frame.noSession).waitFor();
    assert.equal(await page.locator("[data-ok-guest-projects]").count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
  }
});
