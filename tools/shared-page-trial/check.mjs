import assert from "node:assert/strict";
import { networkInterfaces } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import { chromium, firefox, webkit } from "playwright-core";
import { cases } from "./build.mjs";
import { fixtures, forbidden, globals } from "./checks.mjs";
import { words } from "./es.mjs";
import { directories } from "./directories.es.mjs";
import { listen } from "./dns.mjs";
import { serve } from "./server.mjs";

assert.deepEqual(Object.keys(networkInterfaces()), ["lo"], "Run with offline.sh in the disposable box");
const base = "http://127.0.0.1:4387";
const names = directories.bea.map(client => client.name);
const author = directories.nora[0].name;
const median = values => Math.round(values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]);

async function open(page, path, rejected = false) {
  const response = await page.goto(base + path);
  assert.equal(response.status(), 200);
  const root = page.locator("#root");
  await page.waitForSelector("#root[data-ready], #root[data-stopped]", { state: "attached" });
  assert.equal(await root.getAttribute("data-rejected"), rejected ? "yes" : null, path);
  assert.equal(await root.getAttribute("data-stopped"), rejected ? "yes" : null, path);
  if (!rejected) assert.equal(await root.locator(".pg").count(), 1, path);
  return root;
}

async function press(page, selector) {
  const n = Number(await page.locator("#root").getAttribute("data-frame"));
  await page.locator(selector).first().click();
  await page.waitForSelector('#root[data-frame="' + (n + 1) + '"]:not([data-stopped])', { state: "attached" });
}

async function exercise(page, name) {
  const root = await open(page, "/bea/" + name);
  const content = await root.textContent();
  assert.ok(!content.includes(author));
  if (name.endsWith("draw")) {
    const seen = new Set();
    for (let i = 0; i < names.length; i++) {
      seen.add(await page.locator(".pg-big").textContent());
      await press(page, ".pg-action");
    }
    assert.deepEqual(seen, new Set(names));
    return;
  }
  for (const client of names) assert.ok(content.includes(client), name);
  if (name.endsWith("meeting")) {
    assert.equal(await page.locator(".pg-figure").textContent(), "3");
    await press(page, ".pg-row");
    assert.equal(await page.locator(".pg-figure").textContent(), "2");
    assert.equal(await page.locator(".pg-row[aria-pressed=true]").textContent(), names[0]);
    await press(page, ".pg-action");
    assert.equal(await page.locator(".pg-figure").textContent(), "3");
    return;
  }
  if (name.includes("stickers")) {
    await press(page, ".pg-choice button:last-child");
    assert.equal(await page.locator(".pg-place").count(), names.length * 2);
  } else if (name.endsWith("week")) {
    await press(page, ".pg-choice button:nth-child(2)");
    await press(page, "button.pg-row");
    assert.ok((await page.locator(".pg-group").nth(2).textContent()).includes(names[0]));
    if (name.startsWith("r1-")) await press(page, ".pg-action");
  } else if (name.endsWith("badge")) {
    await press(page, ".pg-row");
    assert.equal(await page.locator(".pg-place").textContent(), names[0]);
  } else {
    assert.deepEqual(await page.locator(".pg-place").allTextContents(), names.toSorted((a, b) => a.localeCompare(b, "es")));
  }
  // An actual browser click must reach the trusted print action. Stop before the system dialog.
  assert.equal(await page.evaluate(() => window.printCount), 0);
  await page.getByRole("button", { name: words.print, exact: true }).click();
  assert.equal(await page.evaluate(() => window.printCount), 1);
}

async function timing(page) {
  const direct = [], isolated = [], delta = [];
  for (let i = 0; i < 15; i++) {
    for (const path of i % 2 ? ["/", "/direct"] : ["/direct", "/"]) {
      const root = await open(page, path);
      assert.deepEqual(await root.locator(".pg-row").allTextContents(), names);
      (path === "/" ? isolated : direct).push(Number(await root.getAttribute("data-ready")));
    }
    delta.push(isolated[i] - direct[i]);
  }
  console.log("15 pairs ms", { direct: median(direct), isolated: median(isolated), added: median(delta), delta: delta.map(Math.round) });
}

async function check(engine, dns) {
  const id = engine.name(), control = "control-" + id + ".trial.test";
  const browser = await engine.launch();
  try {
    console.log(id, browser.version());
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(5000);
    page.on("pageerror", err => console.error("Page error", err.message.slice(0, 100)));
    page.on("console", msg => {
      if (msg.type() === "error" && msg.text().includes("Content Security Policy"))
        console.error("CSP", msg.text().slice(0, 200));
    });
    // The local resolver must actually observe a name from this engine.
    await page.goto("http://" + control + "/").catch(() => {});
    assert.ok(dns.queries.includes(control), "Missing DNS positive control: " + id);
    const unexpected = [];
    page.on("request", req => {
      if (!req.url().startsWith(base + "/")) unexpected.push(req.resourceType());
    });
    await page.addInitScript(() => {
      window.printCount = 0;
      window.print = () => { window.printCount++; };
    });
    await open(page, "/nora/" + cases[0]);
    assert.deepEqual(await page.locator(".pg-row").allTextContents(), [author]);
    await press(page, ".pg-row");
    for (const name of cases) {
      console.log("opening", name);
      await exercise(page, name);
    }
    await open(page, "/empty/" + cases[0]);
    assert.equal(await page.locator(".pg-row").count(), 0);
    await open(page, "/check/globals");
    assert.equal(await page.locator("h1").textContent(), "present:");
    for (const id of forbidden.keys()) {
      const root = await open(page, "/check/" + id, true);
      assert.equal(await root.locator("*").count(), 0, id);
    }
    await timing(page);
    await wait(750);
    assert.deepEqual(unexpected, []);
    assert.deepEqual(dns.queries.filter(q => q !== control), []);
    console.log("PASS", { cases: cases.length, absent: globals.length, refused: forbidden.size,
      dnsControl: dns.queries.length, dnsTrial: 0, outsideRequests: 0 });
    await page.close();
  } finally { await browser.close(); }
}

const server = await serve(fixtures);
try {
  for (const engine of [chromium, firefox, webkit]) {
    const dns = await listen();
    try { await check(engine, dns); }
    catch (error) { console.error(error); process.exitCode = 1; }
    finally { dns.close(); }
  }
} finally { server.close(); }
