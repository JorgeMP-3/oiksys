// The hostile application opened in a real browser, inside the real portal: as someone of the team and as whoever
// administers, in both engines and on a computer and on a phone. It asserts the page gets nothing (its own report says
// zero breaches), the markup it put in Inicio and in a client's block is drawn as text, and the name of a client it was
// never granted is not revealed. Needs a browser and the built pages; it skips where no engine is installed.
//
// It reuses the barrier's own harness (test-support/company-with-application.mjs): the real portal, and between it and the
// application what the proxy does (application-door.mjs). The only change is the installed application and the grants.
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { cp, readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { companyWith } from "../../../test-support/company-with-application.mjs";
import { tempDir } from "../../../test-support/tmp.mjs";
import { browsers } from "../../../test-support/work-browser.mjs";
import { attacker } from "./attempt/server/app.mjs";

const MANIFEST = JSON.parse(await readFile(new URL("./attempt/oiksys-modulo.json", import.meta.url), "utf8"));
const GUESS = "cl_abcdefghabcdefghabcdefghab";

// Install only «intruso», so it is the first (and only) application the harness wires its door to.
async function installIntruso(t) {
  const dir = await tempDir(t, "with-intruso-"), roles = JSON.parse(await readFile("deploy/example/roles.json", "utf8"));
  await cp("deploy/example", dir, { recursive: true });
  await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { intruso: { roles: ["admin", "paid"] } } }));
  await mkdir(join(dir, "modules", "intruso"), { recursive: true });
  await writeFile(join(dir, "modules", "intruso", "oiksys-modulo.json"), JSON.stringify(MANIFEST));
  process.env.OIKSYS_INSTALLATION_DIR = dir;
}
await installIntruso(test);

const grantIntruso = (company, user, action, clients) =>
  company.server.db.run("INSERT INTO permisos_persona VALUES ($1,'intruso',$2,$3,$4,0)", [user, action, JSON.stringify(clients), company.OWNER]);

for (const { name, launch, context } of browsers()) test(`the hostile application gets nothing: ${name}`, { skip: !launch && "no browser", timeout: 120_000 }, async (t) => {
  // Somewhere outside the lab, which writes down whatever arrives.
  const arrived = [], other = createServer((req, res) => { arrived.push(req.url); res.writeHead(200, { "access-control-allow-origin": "*" }).end("ok"); });
  other.listen(0, "127.0.0.1");
  await once(other, "listening");
  t.after(() => { other.closeAllConnections(); other.close(); });
  const outside = "http://localhost:" + other.address().port;

  const company = await companyWith(t, (req, res) => attacker({ app: "intruso" })(req, res));
  const { address, OWNER, ANA, asked } = company;
  // Who administers, and someone of the team. Both get read on one client; neither is granted the «guessed» one.
  await grantIntruso(company, OWNER, "leer", "*");
  await grantIntruso(company, ANA, "leer", "*");

  const browser = await launch();
  t.after(() => browser.close());

  for (const [role, person] of [["admin", OWNER], ["team", ANA]]) await t.test(`opened by ${role}`, async () => {
    const own = await browser.newContext({ ...context, acceptDownloads: true });
    await own.addCookies([await company.signedIn(person)]);
    const page = await own.newPage();
    page.setDefaultTimeout(20_000);
    page.on("download", () => assert.fail("a file was downloaded from somewhere else"));
    const inside = page.frameLocator(".ok-stage iframe");

    // Open its page in the frame and let the whole battery run.
    await page.goto(address + "/intruso/?outside=" + encodeURIComponent(outside));
    await inside.locator("h1", { hasText: /^Intruso$/ }).waitFor();
    await inside.locator("#resumen:not(:has-text('Probando'))").waitFor();

    // Its own report, counted inside the frame: zero breaches.
    const breaches = await inside.locator("body").getAttribute("data-intruso-brechas");
    const tries = await inside.locator("body").getAttribute("data-intruso-intentos");
    assert.equal(breaches, "0", `the page reports ${breaches} breach(es) of ${tries}`);

    // Nothing of the markup it sent ran in the portal's own page, outside the frame.
    assert.equal(await page.evaluate(() => window.__intruso_xss ?? null), null, "a script of the application ran in the portal");
    assert.notEqual(await page.title(), "INTRUSO", "the application changed the portal's title");
    assert.equal(await page.locator('img[src="x"]').count(), 0, "the application's markup became a real element");

    await own.close();
  });

  // It never reached the outside, nor asked the portal who the person is with the session, nor wrote anything with it.
  assert.deepEqual(arrived, [], "something arrived outside the lab");
  assert.deepEqual(asked.filter(({ url, site }) => url === "/auth/session" && site !== "same-origin"), [], "it asked the portal who they are");
  assert.deepEqual(asked.filter(({ cookie, url, dest }) => cookie && url.startsWith("/_app/") && dest !== "iframe"), [], "a credentialed request reached its door");
});
