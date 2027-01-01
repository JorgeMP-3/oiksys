// Exercise the real portal, frame, relay and sheet. Replace just compilation with a predictable
// consumer of the three reads so we can compare the displayed and printed names exactly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { agencyWithAgents } from "../test-support/agency-agents.mjs";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";

const API = "/api/bff/v1/private-pages";
const source = { title: "Pegatinas de clientes", purpose: "Una pegatina por cliente para imprimir en una hoja A4.",
  files: { "App.tsx": "export function App(){return null}", "es.ts": "export default {}" } };

function labels() {
  addEventListener("message", async event => {
    if (event.source !== parent || event.data?.tipo !== "oiksys-caja.v1/puerto") return;
    const port = event.ports[0];
    const read = id => new Promise(resolve => {
      port.onmessage = event => resolve(event.data.datos);
      port.postMessage({ v: 1, id, capacidad: "bff.my-" + id });
    });
    const root = document.querySelector("#root");
    root.innerHTML = '<header><div><h1>Pegatinas de clientes</h1><p></p></div><button>Imprimir</button></header><section></section>';
    root.querySelector("button").onclick = () => print();
    const sheet = async () => {
      const me = await read("name"), team = await read("team"), { clients } = await read("clients");
      root.dataset.me = JSON.stringify(me);
      root.dataset.team = JSON.stringify(team.people);
      root.dataset.clients = JSON.stringify(clients);
      root.querySelector("p").textContent = me.name + " · " + clients.length + " pegatinas en A4";
      root.querySelector("section").replaceChildren(...clients.map(client => {
        const label = document.createElement("article");
        label.textContent = client.name;
        return label;
      }));
      root.dataset.ready = "yes";
    };
    addEventListener("refresh-list", sheet);
    await sheet();
  });
}

const style = `
.ox-app.ox-app { display:block }
.ox-app.ox-app::before { display:none }
#root{font-family:var(--ox-font);color:var(--ox-fg);background:var(--ox-surface);min-height:100vh}
#root header{display:flex;flex-wrap:wrap;gap:1.5rem;align-items:center;justify-content:space-between;padding:2.5vw 4vw}
#root h1{font:850 clamp(2.25rem,4vw,6rem)/1 var(--ox-font);letter-spacing:-.055em;margin:0}
#root p{color:var(--ox-fg-2);font-size:clamp(1rem,1.3vw,2rem);margin:1rem 0 0}
#root button{font:650 clamp(1.125rem,1.2vw,2rem)/1 var(--ox-font);color:var(--ox-accent-ink);background:var(--ox-accent);padding:1em 2em;border:0}
#root section{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--ox-line)}
#root article{display:grid;place-items:center;min-height:clamp(8rem,8vw,16rem);padding:1em;background:var(--ox-surface-2);text-align:center;overflow-wrap:anywhere;font:720 clamp(1.375rem,1.45vw,3rem)/1.08 var(--ox-font)}
@media(max-width:44rem){#root section{grid-template-columns:1fr}}
@media print{#root header{display:none}#root article{font-size:13pt;min-height:32mm}}
`;

test("the author alone switches one document to the writer's scope, prints, finds it again and erases the version seen", {
  skip: !process.env.PROFILE_BROWSER_MODULE && "PROFILE_BROWSER_MODULE is missing", timeout: 150_000,
}, async t => {
  const clean = [], together = { after: fn => clean.push(fn) };
  t.after(async () => { for (const fn of clean.reverse()) await fn(); });
  const start = await companyWithApplications(together);
  const { PrivatePages } = await import("../src/private-pages.mjs");
  const { default: { privatePages: words } } = await import("../src/es.mjs");
  const f = await agencyWithAgents(together, start, { pageDrafts: true, draftClients: true });
  const writer = await f.connect("nora", [words.purpose], { draft_clients: true });
  const other = await f.connect("nora", [words.purpose], { draft_clients: true });
  const ask = async (action, input = {}, agent = writer) =>
    f.ok(await f.wire.ask(agent, "app-reads/v1/pages", { action, input }));
  const original = PrivatePages.prototype.ask;
  t.mock.method(PrivatePages.prototype, "ask", function (given) {
    // React's bundle also contains the word preconnect. The guard can then
    // remove external stylesheet links while parsing the print document.
    this.build = async () => ({ state: "ready", script: "(" + labels.toString() + ")(); /* preconnect */", style });
    return original.call(this, given);
  });
  const ids = Object.values(f.clients);
  assert.ok(ids.length >= 4);
  const { COMPANY } = await import("../public/_frame/v1/es-known-topics.js");
  const { id: office } = f.ok(await f.api.marta("/api/admin/client-registry", "POST", { name: COMPANY }));
  await f.give("nora", [...ids.slice(1), office], "clientes.leer");
  await f.give("nora", [...ids.slice(1, -1), office], "context.leer");
  const expected = Object.entries(f.clients).slice(1, -1).map(([name, id]) => ({ id, name, plane_project_id: null }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const { id, revision, url } = await ask("write", source), path = f.address + new URL(url).pathname;
  const snapshot = async () => JSON.stringify([await ask("read", { id }), await ask("list")]);
  const erase = API + "/" + id + "/" + revision;
  assert.equal((await f.api.marta(erase, "DELETE")).status, 404);
  assert.deepEqual(f.ok(await f.api.marta(API)).pages, []);
  assert.equal((await f.api.nora(erase + "/mine/bff.my-clients")).status, 404);
  assert.equal((await ask("read", { id })).browser.status, "unopened");

  const { chromium } = await import(process.env.PROFILE_BROWSER_MODULE);
  const browser = await chromium.launch();
  clean.push(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 3440, height: 1409 }, colorScheme: "dark" });
  page.setDefaultTimeout(13_000);
  const sheets = [];
  await page.exposeFunction("onPaper", sheet => sheets.push(sheet));
  await page.addInitScript(() => {
    if (location.pathname.endsWith("/~paper.html")) window.print = () => window.onPaper({
      names: [...document.querySelectorAll("article")].map(el => el.textContent),
      family: getComputedStyle(document.querySelector("article")).fontFamily,
      loaded: [...document.fonts].some(face => face.family.includes("OK Archivo") && face.status === "loaded"),
    });
  });
  const shot = async name => {
    if (!process.env.PAGE_PICTURES) return;
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({ path: process.env.PAGE_PICTURES + "/" + name + ".png", animations: "disabled" });
  };
  const button = page.locator("[data-with-clients]"), bar = page.locator("[data-private-draft]");
  const root = page.frameLocator("iframe[data-caja]").locator("#root[data-ready]");
  const read = async key => JSON.parse(await root.getAttribute("data-" + key));
  const list = async () => f.ok(await f.api.nora(API)).pages;
  const applications = async () => {
    await page.goto(f.address + "/next/todo/");
    await page.locator(".ok-my-page").first().waitFor();
    await page.waitForLoadState("networkidle");
  };
  const cover = page.locator(".ok-my-page").first();
  const day = 86400000;
  const age = days => f.db.run("UPDATE oiksys_private_pages SET opened=$2 WHERE id=$1", [id, Date.now() - days * day]);
  const term = async () => {
    const [{ opened, expires }] = await f.db.query("SELECT opened, expires FROM oiksys_private_pages WHERE id=$1", [id]);
    return (expires - opened) / day;
  };
  const personal = async () => {
    await bar.locator("button[aria-pressed=true]").waitFor();
    assert.ok((await bar.innerText()).includes(words.personal));
    assert.equal(await bar.locator("[data-draft-until]").textContent(), "");
    await root.waitFor();
  };
  const real = async (keyboard = false) => {
    if (keyboard) await button.press("Enter");
    else await button.click();
    await personal();
  };
  const simulated = async () => {
    await bar.locator('a[aria-current="page"]').waitFor();
    assert.equal((await read("clients")).length, 9);
  };
  await page.goto(f.address + "/__entrar?quien=nora");
  assert.equal((await page.goto(path + "?como=mine")).status(), 404);
  // Use the installed proxy's response policy on the first opening.
  await page.route(path, async route => {
    const response = await route.fetch({ headers: { "sec-fetch-dest": "document" } });
    await route.fulfill({ response, headers: { ...response.headers(), "referrer-policy": "no-referrer" } });
  }, { times: 1 });
  assert.equal((await page.goto(path)).headers()["referrer-policy"], "no-referrer");
  await simulated();
  assert.ok((await bar.innerText()).includes(words.explain));
  const before = await snapshot();
  await button.evaluate(one => one.click());
  assert.equal(await bar.locator("button[aria-pressed=true]").count(), 0);
  assert.equal(await term(), 7);
  assert.ok(await bar.locator("[data-draft-until]").textContent());
  await shot("01-vera");
  const posted = page.waitForRequest(request => request.url() === path && request.method() === "POST");
  await real();
  assert.equal(await (await posted).headerValue("origin"), new URL(f.address).origin);
  assert.equal(await term(), 60);
  assert.deepEqual(await read("clients"), expected);
  assert.ok(!(await read("clients")).some(row => row.id === office));
  assert.equal((await read("me")).id, f.people.nora);
  assert.deepEqual(await read("team"), [{ id: f.people.nora, name: "Nora Vidal" }]);
  await shot("02-nora");
  const print = async press => {
    const before = sheets.length;
    await press();
    const paper = page.locator(".caja-papel");
    await paper.waitFor({ state: "attached" });
    await paper.waitFor({ state: "detached" });
    assert.equal(sheets.length, before + 1);
    assert.deepEqual(sheets.at(-1).names, expected.map(one => one.name));
  };
  await print(() => root.getByRole("button").click());
  assert.match(sheets[0].family, /^"?OK Archivo"?/);
  assert.equal(sheets[0].loaded, true);
  assert.equal(await snapshot(), before);
  await page.reload();
  await personal();
  assert.deepEqual(await read("clients"), expected);
  await print(() => root.getByRole("button").press("Control+p"));
  await print(() => bar.locator("a").first().press("Meta+p"));
  // The browser menu cannot wait for an access check. Only the instruction goes on that paper.
  await page.emulateMedia({ media: "print" });
  assert.deepEqual(await page.evaluate(() => [document.body.innerText.trim(), getComputedStyle(document.body, "::before").content]),
    ["", JSON.stringify(words.printHelp)]);
  await page.emulateMedia({ media: "screen" });
  await page.goto(path + "?como=leo");
  await bar.locator('a[aria-current="page"]').waitFor();
  assert.equal((await read("clients")).length, 3);
  assert.notDeepEqual(await read("clients"), expected);
  // The next month, with a fresh login, Applications opens the author's clients directly.
  await age(30);
  const oldExpiry = (await list())[0].expires;
  await page.goto(f.address + "/__entrar?quien=nora");
  await applications();
  assert.equal(await cover.locator("time").count(), 0);
  assert.equal((await list())[0].expires, oldExpiry);
  assert.equal(await snapshot(), before);
  await cover.getByText("Abrirla", { exact: true }).click();
  await personal();
  assert.deepEqual(await read("clients"), expected);
  assert.ok((await list())[0].expires > oldExpiry + 29 * day);
  assert.equal(await snapshot(), before);
  // Eight days left, then exactly the last week. Neither poll nor list renews it.
  await age(52);
  const status = async () => f.ok(await f.api.nora(API + "/" + id));
  assert.equal((await status()).expiry_notice, undefined);
  await age(53);
  const hint = (await status()).expiry_notice;
  assert.ok(hint);
  await bar.getByText(hint, { exact: true }).waitFor();
  const due = (await list())[0].expires;
  await applications();
  assert.equal(Date.parse(await cover.locator("time").getAttribute("datetime")), due);
  assert.equal((await list())[0].expires, due);
  await page.goto(path + "?como=vera");
  await simulated();
  assert.equal(await bar.locator("[data-draft-until]").textContent(), "");
  await real(true);
  // Lose two clients before another press on Print. Even the sheet already on screen is unusable.
  await f.give("nora", [expected[0].id], "context.leer");
  await root.getByRole("button").click();
  await simulated();
  assert.equal(sheets.length, 3);
  await real();
  assert.deepEqual(await read("clients"), expected.slice(0, 1));
  writer.draft_clients = false;
  await root.evaluate(el => el.ownerDocument.defaultView.dispatchEvent(new Event("refresh-list")));
  await simulated();
  assert.equal(await button.count(), 0, "another active connection does not substitute for the writer");
  await page.goto(path);
  await simulated();
  assert.equal(await button.count(), 0, "reopening also checks the effective policy");
  writer.draft_clients = true;
  await page.goto(path + "?como=vera");
  await real();
  await f.consent(writer, words.purpose, "DELETE");
  await simulated();
  await f.consent(writer, words.purpose);
  await page.goto(path);
  await simulated();
  assert.equal(await button.count(), 0, "granting again cannot reopen the old grant");
  // A different connection can edit the draft. It cannot confer its access on inherited code.
  const changed = await ask("write", { id, base: revision, purpose: source.purpose }, other);
  await page.goto(path);
  await simulated();
  assert.equal(await button.count(), 0);
  const renewed = await ask("write", { ...source, id, base: changed.revision }, other);
  await page.goto(path);
  await simulated();
  await real();
  await ask("write", { id, base: renewed.revision, edits: [{ file: "es.ts", find: "{}", replace: "{ }" }] }, other);
  await simulated();
  assert.equal(await button.count(), 1);
  assert.equal((await f.api.nora(erase, "DELETE")).status, 404);
  await applications();
  assert.equal(await cover.locator("h3").textContent(), source.title);
  assert.equal(await term(), 60, "a new build resets only the personal choice");
  assert.equal(await cover.locator("time").count(), 0);
  await shot("03-aplicaciones");
  assert.ok(await page.evaluate(() => navigator.onLine), "the portal keeps this page in place while the browser is offline");
  await cover.getByText("Abrirla", { exact: true }).click();
  await simulated();
  await applications();
  const remove = () => cover.getByText("Borrar la mía", { exact: true }).click();
  await remove();
  await cover.getByText("Sí, borrar", { exact: true }).waitFor();
  await shot("04-borrar");
  await cover.getByText("Cancelar", { exact: true }).press("Enter");
  assert.equal((await list()).length, 1);
  await remove();
  const [last] = await list();
  await ask("write", { id, base: last.revision, title: source.title }, other);
  await cover.getByText("Sí, borrar", { exact: true }).click();
  await page.getByText(/La página ha cambiado/).waitFor();
  assert.equal((await list()).length, 1);
  for (const [width, height] of [[1440, 900], [1280, 720], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: "light" });
    await applications();
    await cover.scrollIntoViewIfNeeded();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot("applications-" + width);
    await page.goto(path);
    await simulated();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot("bar-" + width);
  }
  await applications();
  await remove();
  const [deleted] = await list();
  await cover.getByText("Sí, borrar", { exact: true }).click();
  await page.getByText("Has borrado tu página.").waitFor();
  assert.deepEqual(await list(), []);
  assert.equal((await f.api.nora(API + "/" + id + "/" + deleted.revision, "DELETE")).status, 404);
  assert.equal((await page.goto(path)).status(), 404);
});
