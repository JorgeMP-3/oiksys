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
  const f = await agencyWithAgents(together, start, { pageDrafts: true });
  const agent = await f.connect("nora", [words.purpose]);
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
  await page.frameLocator("iframe[data-caja]").getByRole("textbox").fill("Nora");
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(writes, []);
});
