// `pnpm start` as a person meets it, in a real browser: signed in as the owner, with their home page, and the example
// tool showing its clients inside the portal. pnpm test start builds the portal and the tool first.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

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
  });
}

test("pnpm start: the owner's home page and the example tool with its clients", async (t) => {
  const address = await start(t);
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

  for (const [name, viewport] of [["a computer", { width: 1280, height: 850 }], ["a phone", { width: 390, height: 844 }]])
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
