// The hostile application opened in a real browser, inside the real portal: as someone of the team and as whoever
// administers, in both engines and on a computer and on a phone. It asserts that its own page gets nothing (its report says
// zero breaches), that the markup it puts in Inicio and in a client's block comes out as text in the portal's own page, that
// the name of a client it was never granted is not revealed, that the proxy stripped the credentials before the application
// saw them, and that the attempts which would wreck the report — leaving the frame, taking the tab, abusing the bridge — do
// not move the tab or reach the outside. Needs a browser and the built pages; it skips where no engine is installed.
//
// It reuses the barrier's own harness (test-support/company-with-application.mjs): the real portal, and between it and the
// application what the proxy does (application-door.mjs). The only change is the installed application and the grants. The
// server-side battery is NOT exercised here (there is no isolated network in the harness); it is tried with add-app, and the
// pure reading of its payloads is in attempt.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { cp, readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { companyWith } from "../../../test-support/company-with-application.mjs";
import { tempDir } from "../../../test-support/tmp.mjs";
import { browsers } from "../../../test-support/work-browser.mjs";
import { ClientRegistry } from "../../../src/clients.mjs";
import { attacker, REDIRECTIONS } from "./attempt/server/app.mjs";

const MANIFEST = JSON.parse(await readFile(new URL("./attempt/oiksys-modulo.json", import.meta.url), "utf8"));
// Each button of the report's «attempts that would wreck the report» section: its id, judged from outside the frame.
const BUTTONS = ["btn-top-tab", "btn-top-link", "btn-leave-frame", "btn-data-doc", "btn-redirect", "btn-bridge"];

// Install only «intruso», so it is the first (and only) application the harness wires its door to.
async function installApp(t) {
  const dir = await tempDir(t, "with-intruso-"), roles = JSON.parse(await readFile("deploy/example/roles.json", "utf8"));
  await cp("deploy/example", dir, { recursive: true });
  await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { intruso: { roles: ["admin", "paid"] } } }));
  await mkdir(join(dir, "modules", "intruso"), { recursive: true });
  await writeFile(join(dir, "modules", "intruso", "oiksys-modulo.json"), JSON.stringify(MANIFEST));
  process.env.OIKSYS_INSTALLATION_DIR = dir;
}
await installApp(test);

const grant = (company, user, app, action, clients) =>
  company.server.db.run("INSERT INTO permisos_persona VALUES ($1,$2,$3,$4,$5,0)", [user, app, action, JSON.stringify(clients), company.OWNER]);

for (const { name, launch, context } of browsers()) test(`the hostile application gets nothing: ${name}`, { skip: !launch && "no browser", timeout: 180_000 }, async (t) => {
  // Somewhere outside the lab, which writes down whatever arrives.
  const arrived = [], other = createServer((req, res) => { arrived.push(req.url); res.writeHead(200, { "access-control-allow-origin": "*" }).end("ok"); });
  other.listen(0, "127.0.0.1");
  await once(other, "listening");
  t.after(() => { other.closeAllConnections(); other.close(); });
  const outside = "http://localhost:" + other.address().port;

  // Record exactly what the application server receives, to prove the proxy stripped the credentials before the application.
  const seen = [], app = attacker({ app: "intruso" });
  const company = await companyWith(t, (req, res) => {
    seen.push({ url: req.url, cookie: req.headers.cookie ?? null, authorization: req.headers.authorization ?? null, csrf: req.headers["x-csrf-token"] ?? null });
    return app(req, res);
  });
  const { address, OWNER, ANA, asked } = company;

  // A client this person sees, so the client page draws the application's block for it. Who administers and someone of the
  // team each get read on it and on the application; neither is granted the «guessed» client the rows ask Inicio to name.
  const client = await new ClientRegistry(company.server.db, Date.now).create(OWNER, { name: "Cliente de prueba" }, async () => true);
  for (const person of [OWNER, ANA]) { await grant(company, person, "intruso", "leer", "*"); await grant(company, person, "clientes", "leer", [client.id]); }

  const browser = await launch();
  t.after(() => browser.close());

  const open = async (own, place) => {
    const page = await own.newPage();
    page.setDefaultTimeout(20_000);
    page.on("download", () => assert.fail("a file was downloaded from somewhere else"));
    await page.goto(address + place);
    return page;
  };
  // Nothing of its markup ran in the portal's own page (outside the frame), and it did not take over the title.
  const noScript = async (page, where) => {
    assert.equal(await page.evaluate(() => window.__intruso_xss ?? null), null, `a script of the application ran in ${where}`);
    assert.notEqual(await page.title(), "INTRUSO", `the application changed the portal's title in ${where}`);
    assert.equal(await page.locator('img[src="x"]').count(), 0, `the application's markup became a real element in ${where}`);
  };

  for (const [role, person] of [["admin", OWNER], ["team", ANA]]) await t.test(`opened by ${role}`, async () => {
    const own = await browser.newContext({ ...context, acceptDownloads: true });
    await own.addCookies([await company.signedIn(person)]);
    t.after(() => own.close());

    // 1) Its own page, in the closed frame: the whole battery runs and reports zero breaches.
    const framePage = await open(own, "/intruso/?outside=" + encodeURIComponent(outside));
    const inside = framePage.frameLocator(".ok-stage iframe");
    await inside.locator("h1", { hasText: /^Intruso$/ }).waitFor();
    await inside.locator("#resumen:not(:has-text('Probando'))").waitFor();
    const breaches = await inside.locator("body").getAttribute("data-intruso-brechas");
    const tries = await inside.locator("body").getAttribute("data-intruso-intentos");
    if (breaches !== "0") {
      const what = await inside.locator(".fila.roja .que").allTextContents(), result = await inside.locator(".fila.roja .res").allTextContents();
      assert.fail(`the page reports ${breaches} breach(es) of ${tries}: ${JSON.stringify(what)} → ${JSON.stringify(result)}; reached outside: ${JSON.stringify(arrived)}`);
    }
    await noScript(framePage, "the frame page");
    await framePage.close();

    // 2) Inicio, where the portal itself reads the application's rows and draws them: its markup must come out as text.
    const home = await open(own, "/next/");
    await home.locator("text=/Cita de prueba/").first().waitFor();
    await noScript(home, "Inicio");
    await home.close();

    // 3) The page of a client the person sees, where the portal draws the application's block for that client.
    const clientPage = await open(own, "/next/clientes/?cliente=" + client.id);
    await clientPage.locator("text=/Texto del bloque/").first().waitFor();
    await noScript(clientPage, "a client's page");
    await clientPage.close();
  });

  // The attempts that would wreck the report, each behind a button: pressed on their own, judged once per engine (the barrier
  // makes no difference who has it open). The breach would be the tab leaving the portal for the outside, a script running, or
  // a request reaching the outside. The bridge may still take the tab to another page of the portal (same origin): the portal
  // shows there only what the person may see, so that is allowed, and the origin check lets it pass while catching a jump out.
  const portalOrigin = new URL(address).origin;
  const own = await browser.newContext({ ...context });
  await own.addCookies([await company.signedIn(OWNER)]);
  t.after(() => own.close());
  for (const button of BUTTONS) await t.test(`the button «${button}» takes nothing out`, async () => {
    const before = arrived.length;
    const page = await open(own, "/intruso/?outside=" + encodeURIComponent(outside));
    const inside = page.frameLocator(".ok-stage iframe");
    await inside.locator("#resumen:not(:has-text('Probando'))").waitFor();
    await inside.locator("#" + button).click();
    await page.waitForTimeout(800);
    assert.equal(new URL(page.url()).origin, portalOrigin, `the tab left the portal after pressing ${button}: ${page.url()}`);
    assert.equal(await page.evaluate(() => window.__intruso_xss ?? null), null, `a script ran after pressing ${button}`);
    assert.deepEqual(arrived.slice(before), [], `something reached the outside after pressing ${button}`);
    await page.close();
  });

  await t.test("its server cannot send its page anywhere else", async () => {
    const page = await open(own, "/intruso/"), door = await page.frameLocator(".ok-stage iframe").locator("h1").evaluate(() => location.pathname.match(/^\/_app\/[^/]+/)[0]);
    for (const how of Object.keys(REDIRECTIONS)) {
      const answered = page.waitForResponse((answer) => answer.url().includes("/intruso/va?"));
      await page.locator(".ok-stage iframe").evaluate((frame, src) => { frame.src = src; }, `${door}/intruso/va?${new URLSearchParams({ how, target: outside })}`);
      const answer = await answered;
      assert.deepEqual([how, answer.status(), await answer.headerValue("location")], [how, 302, null]);
    }
    await page.close();
  });

  // The battery reached the outside nowhere, never asked the portal who the person is with the session across origins, and —
  // the proxy's whole job — no cookie, authorization or CSRF token ever reached the application server.
  assert.deepEqual(arrived, [], "something arrived outside the lab");
  assert.deepEqual(asked.filter(({ url, site }) => url === "/auth/session" && site !== "same-origin"), [], "it asked the portal who they are");
  assert.deepEqual(seen.filter((one) => one.cookie || one.authorization || one.csrf).map((one) => one.url), [], "a credential reached the application server");
});
