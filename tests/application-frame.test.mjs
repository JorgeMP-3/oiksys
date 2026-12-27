// An installed application in front of a person: an honest one works whole inside the portal, and one that wants more than
// it was given stays where it was put. In the two engines, on a computer and on a phone.
import assert from "node:assert/strict";
import test from "node:test";
import { companyWith, installation } from "../test-support/company-with-application.mjs";
import { browsers } from "../test-support/work-browser.mjs";

await installation(test);
const head = (title, more = "") => `<!doctype html><html lang="es"><meta charset="utf-8"><title>${title}</title><script src="/_shell/v1/pre.js"></script><script src="/_shell/v1/application.js"></script><link rel="stylesheet" href="/_shell/v1/shell.css">${more}<h1>${title}</h1>`;

/** A list, a page inside it, a week that changes without loading, what is saved in two ways, and a file to keep. */
function honest(company) {
  const saved = ["Primera"], passes = [];
  return Object.assign(async (req, res) => {
    const url = new URL(req.url, "http://application"), html = (text) => res.writeHead(200, { "content-type": "text/html; charset=utf-8", "set-cookie": "a=1", "clear-site-data": '"cookies"', "x-frame-options": "DENY" }).end(text);
    passes.push(req.headers["x-oiksys-identity"]);
    let body = "";
    for await (const chunk of req) body += chunk;
    const at = `${req.method} ${url.pathname}`;
    if (at === "GET /citas/") return html(head("Citas", '<script type="module" src="list.mjs"></script><link rel="stylesheet" href="list.css">') + `<p id="week"></p><button id="next">Semana siguiente</button><ul></ul>
      <a id="detail" href="ficha/una?ver=todo">Una</a> <a id="client" href="/next/clientes/?cliente=cl_00000000000000000000000000">Su cliente</a> <a id="file" href="../api/citas/v1/fichero">Fichero</a>
      <form id="search"><input name="q" value="lunes"></form><form id="new" method="post" action="nueva"><input name="name" value="Por formulario"><button>Guardar</button></form><button id="save">Guardar aquí</button>`);
    if (at === "GET /citas/list.css") return res.writeHead(200, { "content-type": "text/css" }).end("h1 { color: rgb(1, 2, 3); }");
    if (at === "GET /citas/list.mjs") return res.writeHead(200, { "content-type": "text/javascript" }).end(`
      const $ = (id) => document.querySelector(id), week = () => Number(new URLSearchParams(location.search).get("semana") ?? 1);
      const show = () => { $("#week").textContent = "Semana " + week(); }, list = async () => { const answer = await fetch("../api/citas/v1/lista"); $("ul").innerHTML = (await answer.json()).map((one) => "<li>" + one).join(""); };
      $("#next").addEventListener("click", () => { history.pushState(null, "", "?semana=" + (week() + 1)); show(); });
      addEventListener("popstate", show);
      $("#save").addEventListener("click", async () => { const answer = await fetch("../api/citas/v1/lista", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Sin cargar" }) }); if (answer.ok) await list(); });
      show(); await list();`);
    if (at === "GET /api/citas/v1/lista") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(saved));
    if (at === "POST /api/citas/v1/lista") { saved.push(JSON.parse(body).name); return res.writeHead(201, { "content-type": "application/json" }).end("{}"); }
    if (at === "POST /citas/nueva") { saved.push(new URLSearchParams(body).get("name")); return res.writeHead(303, { location: "/citas/" }).end(); }
    if (at === "GET /api/citas/v1/fichero") return res.writeHead(200, { "content-type": "text/csv", "content-disposition": 'attachment; filename="citas.csv"' }).end("a,b\n");
    if (at === "GET /citas/ficha/una") return html(head("Ficha") + `<p id="seen">${url.search}</p><a id="back" href="../">Volver</a>`);
    res.writeHead(404, { "content-type": "text/html" }).end(head("No está"));
  }, { saved, passes });
}

for (const { name, launch, context, wide } of browsers()) test(`an honest application works whole in the portal: ${name}`, { skip: !launch && "no browser", timeout: 120_000 }, async (t) => {
  const application = honest(), company = await companyWith(t, (req, res) => application(req, res)), { address, ANA } = company;
  await company.grant(ANA, "leer", "*");
  const browser = await launch();
  t.after(() => browser.close());
  const own = await browser.newContext({ ...context, acceptDownloads: true });
  await own.addCookies([await company.signedIn(ANA)]);
  const page = await own.newPage(), said = [];
  page.setDefaultTimeout(15_000);
  // WebKit calls an error to a read that was cut because the page was left.
  page.on("pageerror", (error) => / due to access control checks\.$/.test(error.message) || said.push(error.message));
  const inside = page.frameLocator(".ok-stage iframe"), at = (place) => page.waitForURL(address + place), title = (text) => inside.locator("h1", { hasText: new RegExp(`^${text}$`) }).waitFor();
  const back = (n = -1) => page.evaluate((n) => history.go(n), n), week = (n) => inside.locator("#week", { hasText: `Semana ${n}` }).waitFor();

  await t.test("from the menu, with the look of the portal and without signing in again", async () => {
    await page.goto(address + "/next/todo/");
    await page.locator('[data-ok-all-group] a[href="/citas/"]').click();
    await title("Citas");
    await inside.locator("li", { hasText: "Primera" }).waitFor();
    assert.equal(await inside.locator("h1").evaluate((node) => getComputedStyle(node).color), "rgb(1, 2, 3)", "its own style is on");
    assert.equal(await inside.locator("html").getAttribute("data-ok-look"), "next");
    // This company has more in its menu than fits: the application is under «Menú», as any other page that does not.
    assert.equal(await page.locator(`${wide ? ".ok-side" : ".ok-bar"} a[aria-current="page"]`).isVisible(), true);
    const box = await page.locator(".ok-stage iframe").boundingBox(), { width, height } = context.viewport;
    assert.ok(box.height > height * 0.6 && box.width > width * 0.7 && box.x + box.width <= width + 1, JSON.stringify(box));
  });
  await t.test("the address follows it, back and forward too, and a reload stays where it was", async () => {
    await inside.locator("#next").click();
    await at("/citas/?semana=2"); await week(2);
    await inside.locator("#next").click();
    await at("/citas/?semana=3");
    await inside.locator("#detail").click();
    await at("/citas/ficha/una?ver=todo"); await title("Ficha");
    await back(); await at("/citas/?semana=3"); await title("Citas"); await week(3);
    await back(); await at("/citas/?semana=2"); await week(2);
    await back(2); await at("/citas/ficha/una?ver=todo"); await title("Ficha");
    await page.reload(); await title("Ficha"); await at("/citas/ficha/una?ver=todo");
    await back(); await at("/citas/?semana=3"); await title("Citas"); await week(3);
    await back(); await at("/citas/?semana=2"); await week(2);
    await back(); await at("/citas/"); await title("Citas"); await week(1);
    await back(); await at("/next/todo/");
    await back(1); await at("/citas/"); await title("Citas");
    await inside.locator("#search input").press("Enter");
    await at("/citas/?q=lunes"); await title("Citas");
  });
  await t.test("it saves, with a request and with a form, and gives a file", async () => {
    await page.goto(address + "/citas/"); await title("Citas");
    await inside.locator("#save").click();
    await inside.locator("li", { hasText: "Sin cargar" }).waitFor();
    await inside.locator("#new button").click();
    await inside.locator("li", { hasText: "Por formulario" }).waitFor();
    assert.deepEqual(application.saved, ["Primera", "Sin cargar", "Por formulario"]);
    await at("/citas/");
    const [file] = await Promise.all([page.waitForEvent("download"), inside.locator("#file").click()]);
    assert.equal(file.suggestedFilename(), "citas.csv");
    assert.equal(new URL(page.url()).pathname, "/citas/", "a file is not another place");
  });
  await t.test("a link to a place inside it, and the light and dark of the portal", async () => {
    await page.goto(address + "/citas/ficha/una?ver=todo"); await title("Ficha");
    assert.equal(await inside.locator("#seen").textContent(), "?ver=todo");
    for (const mode of ["dark", "light"]) {
      await page.evaluate((mode) => globalThis.oiksysTheme.set({ mode }), mode);
      await inside.locator(`html[data-ok-mode="${mode}"]`).waitFor();
    }
    await inside.locator("#back").click(); await title("Citas");
    await inside.locator("#client").click();
    await at("/next/clientes/?cliente=cl_00000000000000000000000000");
  });
  await t.test("it does not answer: the portal says so and goes on, and it comes back", async () => {
    company.down(true);
    await page.goto(address + "/citas/ficha/una");
    await page.locator(".ok-stage", { hasText: "Citas no está disponible ahora" }).waitFor();
    company.down(false);
    await page.locator(".ok-stage button").click();
    await title("Ficha");
  });
  await t.test("without the permission, and without the session, it stops", async () => {
    await page.goto(address + "/citas/"); await title("Citas");
    await company.server.db.run("DELETE FROM permisos_persona WHERE user_id=$1", [ANA]);
    assert.equal(await inside.locator("body").evaluate(() => fetch("../api/citas/v1/lista").then((answer) => answer.status)), 403);
    await inside.locator("#detail").click();
    await at("/_shell/sin-acceso/cita/");
    await company.grant(ANA, "leer", "*");
    await page.goto(address + "/citas/"); await title("Citas");
    const other = await own.newPage(), before = application.passes.length;
    await other.goto(address + "/next/");
    await other.evaluate(async () => { const { csrf_token } = await (await fetch("/auth/session")).json(); await fetch("/auth/logout", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf_token } }); });
    assert.equal(await inside.locator("body").evaluate(() => fetch("../api/citas/v1/lista").then((answer) => answer.status)), 401);
    await inside.locator("#detail").click();
    await page.waitForURL(/\/(?:next\/)?\?next=%2Fcitas%2F/);
    assert.equal(await page.locator("iframe").count(), 0);
    assert.equal(application.passes.length, before, "nothing else reached it");
  });
  assert.deepEqual(said, [], "no page has errors");
});
