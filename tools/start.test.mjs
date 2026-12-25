// `pnpm start` as a person meets it, in a real browser: signed in as the owner, with their home page, the brand in its
// corner, a menu that leads somewhere, and the example tool showing its clients inside the portal. pnpm test start
// builds the portal and the tool first.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { get } from "node:http";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { inspectTree } from "../test-support/previous-look.mjs";
import { checkAppearance } from "../test-support/previous-look-browser.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

function start(t) {
  const child = spawn("pnpm", ["start"], { cwd: ROOT, env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  t.after(() => { try { process.kill(-child.pid, "SIGTERM"); } catch { /* it had already ended */ } });
  return new Promise((resolve, reject) => {
    let output = "";
    const late = setTimeout(() => reject(new Error(`It did not start in 60 seconds:\n${output}`)), 60_000);
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => {
      output += chunk;
      const address = output.match(/^OikSys is ready: (http:\/\/[^\s/]+)/m)?.[1];
      if (address) { clearTimeout(late); resolve(address); }
    });
    child.on("exit", () => { clearTimeout(late); reject(new Error(`It ended before it was ready:\n${output}`)); });
  }).then(async address => {
    await t.test("the default look in a fresh browser", t => checkAppearance(t, address));
    return address;
  });
}

/** What the server answers to a browser that came by https://demo.example.test, through a proxy that says so. */
async function fromProxy(address, path, cookie = "") {
  const { statusCode, headers, body } = await new Promise((resolve, reject) => {
    get(address + path, { headers: { host: "demo.example.test", "x-forwarded-proto": "https", accept: "text/html", cookie } }, (answer) => {
      let text = "";
      answer.setEncoding("utf8").on("data", (chunk) => { text += chunk; }).on("end", () => resolve({ statusCode: answer.statusCode, headers: answer.headers, body: text }));
    }).on("error", reject);
  });
  // The first visit signs in and comes back to the same page.
  return statusCode === 302 && !cookie ? fromProxy(address, path, headers["set-cookie"][0].split(";")[0]) : { headers, body };
}

test("pnpm start: the owner's home page and the example tool with its clients", async (t) => {
  const address = await start(t);
  await t.test("the published example tool has no retired design", async () => {
    const { files, problems } = await inspectTree(fileURLToPath(new URL("../ejemplo/dist/", import.meta.url)));
    assert.ok(files.has("index.html"));
    assert.deepEqual(problems, []);
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  // What the browser complains about counts: a file it does not let a page load only shows there.
  async function open(path, viewport) {
    const context = await browser.newContext({ viewport, locale: "es-ES" }), page = await context.newPage(), complaints = [];
    page.setDefaultTimeout(30_000);
    page.on("console", (message) => { if (message.type() === "error") complaints.push(`${message.text()} ${message.location().url}`); });
    page.on("pageerror", (error) => complaints.push(error.message));
    await page.goto(address + path);
    return { page, complaints, close: () => context.close() };
  }

  await t.test("the first visit is the home page of Olga Ejemplo, the owner", async () => {
    const { page, complaints, close } = await open("/", { width: 1280, height: 850 });
    await page.getByText("Olga Ejemplo").first().waitFor();
    await page.getByRole("heading", { name: "Avisos" }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/next/");
    const session = await page.evaluate(async () => (await fetch("/auth/session")).json());
    assert.deepEqual([session.authenticated, session.user.is_owner], [true, true]);
    // Two services that are not in this repository answer 404, and the page goes on without them.
    assert.deepEqual(complaints.filter((text) => !/ 404 .*\/api\/(agentes\/v2\/notices|reception\/v1\/summary)/.test(text)), []);
    await close();
  });

  const SIZES = [["a computer", { width: 1280, height: 850 }], ["a phone", { width: 390, height: 844 }]];
  for (const [name, viewport] of SIZES)
    await t.test(`it opens with the look of OikSys and its brand at the top left, with the company under it, on ${name}`, async () => {
      const { page, close } = await open("/", viewport);
      // Without opening the menu: the drawer of a phone is out of the screen, and its brand with it.
      const brand = page.locator(viewport.width < 960 ? ".ok-top .ok-brand" : ".ok-rail .ok-brand");
      await brand.waitFor();
      const seen = await brand.evaluate((link) => {
        const box = (node) => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { left, top, right, bottom }; };
        const [mark, wordmark, company] = [".ok-brand-mark", ".ok-brand-name", ".ok-brand-company"].map((piece) => link.querySelector(piece));
        return { boxes: [mark, wordmark, company].map(box), name: wordmark.getAttribute("aria-label"), company: company.textContent, theme: document.documentElement.dataset.okTheme, wide: document.documentElement.scrollWidth > innerWidth };
      });
      assert.deepEqual([seen.theme, seen.name, seen.company, seen.wide], ["oiksys", "OikSys", "Empresa Ejemplo", false]);
      for (const { left, top, right, bottom } of seen.boxes) assert.ok(left >= 0 && top >= 0 && right <= viewport.width / 2 + 60 && bottom <= 110 && right > left && bottom > top, JSON.stringify(seen.boxes));
      const [, wordmark, company] = seen.boxes;
      assert.ok(company.top >= wordmark.bottom, "the company goes under OikSys");
      await close();
    });

  await t.test("no entry of the menu leads to an error", async () => {
    const { page, close } = await open("/", { width: 1280, height: 850 });
    await page.locator("[data-ok-menu] a[href]").first().waitFor();
    const entries = await page.locator("[data-ok-menu] a[href], [data-ok-menu-foot] a[href], a.ok-me").evaluateAll((links) => links.map((link) => [link.textContent.trim(), link.href]));
    assert.ok(["Plane", "Anuncios", "CRM", "Tableros"].every((name) => entries.some(([label]) => label.startsWith(name))), JSON.stringify(entries));
    const wrong = [];
    for (const [label, href] of entries) {
      const answer = await page.goto(href).catch((error) => ({ status: () => error.message.split("\n")[0] }));
      if (answer.status() !== 200) wrong.push(`${label}: ${answer.status()}`);
    }
    assert.deepEqual(wrong, []);
    // An application that is not here says so inside the frame, with the menu still at hand.
    await page.goto(address + "/crm/");
    await page.getByText("Aquí se abre CRM").waitFor();
    await page.locator('[data-ok-menu] [aria-current="page"]', { hasText: "CRM" }).waitFor();
    await close();
  });

  await t.test("behind a proxy with https, a tool may still be shown in its page and Plane is at the same address", async () => {
    const tool = await fromProxy(address, "/m/ejemplo/"), home = await fromProxy(address, "/next/"), policy = tool.headers["content-security-policy"];
    assert.match(policy, /frame-src https:\/\/demo\.example\.test\/m\/ejemplo\//);
    assert.ok(!policy.includes("http://"), policy);
    assert.ok(home.body.includes('data-ok-plane="https://demo.example.test"'));
  });

  for (const [name, viewport] of SIZES)
    await t.test(`the example tool shows its clients inside the portal, on ${name}`, async () => {
      const { page, complaints, close } = await open("/m/ejemplo/", viewport);
      const rows = page.frameLocator("main iframe").locator("tbody tr");
      // The three clients of the owner, each with what Anuncios and the CRM answer.
      await rows.nth(2).getByText("contactos").first().waitFor();
      const clients = await (await page.request.get(address + "/api/bff/v1/clientes")).json();
      assert.deepEqual(await rows.locator("td:first-child").allTextContents(), clients.clients.map((client) => client.name));
      assert.equal(clients.clients.length, 3);
      assert.match(await rows.first().innerText(), /318 resultados[^]*214 contactos/);
      assert.ok(await rows.first().locator("td").first().evaluate((cell) => { const { left, right } = cell.getBoundingClientRect(); return left >= 0 && right <= innerWidth; }), "the name is in view");
      assert.deepEqual(complaints, []);
      await close();
    });
});
