// A real portal and its box. Only the compiler is replaced, to give the page known visual faults.
import assert from "node:assert/strict";
import { test } from "node:test";
import { agencyWithAgents } from "../test-support/agency-agents.mjs";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
test("draft warnings stay in the author's tab and use only portal words", {
  skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000,
}, async t => {
  const clean = [], together = { after: fn => clean.push(fn) };
  t.after(async () => { for (const fn of clean.reverse()) await fn(); });
  const start = await companyWithApplications(together);
  const { PrivatePages } = await import("../src/private-pages.mjs");
  const { default: { privatePages: words } } = await import("../src/es.mjs");
  const f = await agencyWithAgents(together, start, { pageDrafts: true, draftClients: true });
  const agent = await f.connect("nora", [words.purpose], { draft_clients: true });
  await f.give("nora", "*", "clientes.leer", "context.leer");
  const ask = async (action, input = {}) => f.ok(await f.wire.ask(agent, "app-reads/v1/pages", { action, input }));
  const original = PrivatePages.prototype.ask;
  t.mock.method(PrivatePages.prototype, "ask", function (given) {
    this.build = async () => ({ state: "ready",
      script: 'document.querySelector("#root").innerHTML = \'<h1>Etiquetas</h1><label>Nombre <input></label><p data-tool-error>Cliente</p>\'',
      style: "#root p{width:4000px;color:white;background:white}",
    });
    return original.call(this, given);
  });
  const draft = await ask("write", { title: "[[tool]]", purpose: "Imprimir etiquetas",
    files: { "App.tsx": "export function App(){return null}", "es.ts": "export default {}" } });
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch();
  clean.push(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(f.address + "/__entrar?quien=nora");
  const writes = [];
  page.on("request", r => { if (!["GET", "HEAD"].includes(r.method())) writes.push(r.method()); });
  await page.goto(f.address + new URL(draft.url).pathname);
  assert.match(await page.title(), /\[\[tool\]\]/);
  const snapshot = async () => ({ read: await ask("read", { id: draft.id }), list: await ask("list") });
  const before = await snapshot();
  assert.equal(before.read.browser.status, "opened");
  const warning = page.locator("[data-draft-warning]");
  await warning.locator("[data-tell]").waitFor();
  assert.equal((await warning.innerText()).trim(), [words.unreadable, words.overflow, words.error, words.tell].join(" "));
  // The shell's own font declarations are harmless. A file the draft asks for still gets its warning.
  const outside = page.locator('.caja-aviso[data-what="outside"]');
  assert.equal(await outside.count(), 0);
  await page.frameLocator("iframe[data-caja]").getByRole("textbox").evaluate(input => {
    const picture = new Image();
    picture.src = "https://outside.invalid/picture.png";
    input.after(picture);
  });
  await outside.waitFor();
  await page.frameLocator("iframe[data-caja]").getByRole("textbox").fill("Nora");
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(writes, []);

  // Measure the real portal before the frame loads and after its first warning.
  // An ordinary double press in the page must stay clear of the personal choice.
  await page.setViewportSize({ width: 390, height: 844 });
  const button = page.locator("[data-with-clients]");
  async function checkBar() {
    const gate = Promise.withResolvers();
    await page.route("**/index.html", async route => { await gate.promise; await route.continue(); }, { times: 1 });
    await page.goto(f.address + new URL(draft.url).pathname + "?como=vera", { waitUntil: "domcontentloaded" });
    await button.waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const box = await page.locator("iframe[data-caja]").boundingBox();
    const first = await button.boundingBox();
    assert.ok(first.y + first.height <= box.y);
    gate.resolve();
    await page.frameLocator("iframe[data-caja]").getByRole("textbox").waitFor();
    await page.mouse.dblclick(first.x + first.width / 2, box.y + 8, { delay: 50 });
    await warning.locator("[data-tell]").waitFor();
    assert.deepEqual(await button.boundingBox(), first);
    assert.ok((await warning.boundingBox()).y >= first.y + first.height);
    assert.equal(await page.locator('[data-private-draft] a[aria-current="page"]').textContent(), "Vera");
    assert.deepEqual(writes, []);
    assert.deepEqual(await snapshot(), before);
  }
  await checkBar();
  await page.reload();
  await button.waitFor();
  await button.press("Enter");
  await page.locator("[data-private-draft] button[aria-pressed=true]").waitFor();
  assert.deepEqual(writes, ["POST"]);
  writes.length = 0;
  await checkBar();

  // The trusted bar stops a busy personal document, including its print and
  // relay controls. The check for a new build keeps working after it closes.
  await button.press("Enter");
  await page.locator("[data-private-draft] button[aria-pressed=true]").waitFor();
  await page.frameLocator("iframe[data-caja]").getByRole("textbox").evaluate(input => {
    for (let i = 0; i < 80; i++) {
      const picture = new Image();
      picture.src = "label.png?" + i;
      input.after(picture);
    }
  });
  const notice = page.locator("[data-draft-limit]");
  await notice.waitFor({ timeout: 15_000 });
  assert.equal(await notice.locator("h2").textContent(), words.stopped);
  assert.equal(await notice.locator("p").textContent(), words.simplify);
  assert.equal(await page.locator("iframe[data-caja], .caja-papel, [data-private-draft]").count(), 0);
  assert.deepEqual(await snapshot(), before);
  await ask("write", { id: draft.id, base: draft.revision, title: "Etiquetas pequeñas" });
  await page.waitForFunction(() => document.title.includes("Etiquetas pequeñas"));
  await page.frameLocator("iframe[data-caja]").getByRole("textbox").waitFor();
  assert.equal(await notice.isVisible(), false);
});
