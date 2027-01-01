import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { agencyWithAgents, LINES } from "../test-support/agency-agents.mjs";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";

// A predictable reader in the real frame. In particular it never supplies a person or client.
function today() {
  addEventListener("message", event => {
    if (event.source !== parent || event.data?.tipo !== "oiksys-caja.v1/puerto") return;
    const port = event.ports[0];
    port.onmessage = ({ data }) => { document.querySelector("#root").dataset.answer = JSON.stringify(data.datos ?? { error: data.code }); };
    port.postMessage({ v: 1, id: "one", capacidad: "my_home" });
  });
}

test("a daily sheet has Inicio's rows, in order, and loses them with the writer's consent", {
  skip: !process.env.PROFILE_BROWSER_MODULE && "PROFILE_BROWSER_MODULE is missing", timeout: 150_000,
}, async t => {
  const clean = [], together = { after: fn => clean.push(fn) };
  t.after(async () => { for (const fn of clean.reverse()) await fn(); });
  const start = await companyWithApplications(together);
  const { PrivatePages } = await import("../src/private-pages.mjs");
  const { default: { privatePages: words } } = await import("../src/es.mjs");
  const f = await agencyWithAgents(together, start, { pageDrafts: true, draftClients: true });
  const writer = await f.connect("marta", [words.purpose, ...Object.values(LINES)], { draft_clients: true });
  const ask = async (action, input = {}, agent = writer) => f.ok(await f.wire.ask(agent, "app-reads/v1/pages", { action, input }));
  const original = PrivatePages.prototype.ask;
  t.mock.method(PrivatePages.prototype, "ask", function (given) {
    this.build = async () => ({ state: "ready", script: "(" + today.toString() + ")()", style: "p{color:inherit}" });
    return original.call(this, given);
  });
  const draft = { title: "Mi día", purpose: "Imprimir el día",
    files: { "App.tsx": today.toString(), "es.ts": "export default {}" } };
  const { id, url } = await ask("write", draft);
  const path = f.address + new URL(url).pathname;
  const { chromium } = await import(process.env.PROFILE_BROWSER_MODULE);
  const browser = await chromium.launch();
  clean.push(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const read = async () => JSON.parse(await page.frameLocator("iframe[data-caja]").locator("#root[data-answer]").getAttribute("data-answer"));
  const bar = page.locator("[data-private-draft]");
  await page.goto(f.address + "/__entrar?quien=dueno");
  await page.goto(f.address + "/next/");
  await page.locator('.ok-turns[aria-busy="false"]').waitFor();
  for (const more = page.locator(".ok-turns button.ok-older"); await more.count();) await more.first().click();
  const shown = await page.locator(".ok-turns .ok-turn:not([data-later])").evaluateAll(rows => rows
    .filter(row => !row.closest("ul").previousElementSibling?.matches(".ok-turns-later"))
    .map(row => [row.querySelector(".ok-row-main b").textContent, row.querySelector(".ok-row-context > span").textContent]));
  const home = f.ok(await f.look(writer));
  assert.ok(home.day.length && shown.length && home.waits.some(one => one.from === "Tareas"));
  await page.goto(path + "?como=leo");
  const empty = await read();
  assert.deepEqual([empty.items, empty.day, empty.message], [[], [], ""]);
  await page.goto(path);
  const vera = await read();
  assert.ok(vera.items.length && vera.day.length && !vera.message);
  assert.deepEqual(vera.items.map(item => item.for_day), [vera.today, null, vera.today]);
  assert.ok((await bar.innerText()).includes(words.details.my_home));
  const snapshot = async () => [await ask("read", { id }), (await ask("list")).drafts,
    await f.db.query("SELECT id FROM oiksys_app_reads WHERE connection_id=$1 AND operation <> 'oiksys-pages.draft@1' ORDER BY id", [writer.id]),
    await f.db.query("SELECT id FROM oiksys_context_reads WHERE connection_id=$1 ORDER BY id", [writer.id])];
  const before = await snapshot();
  await bar.locator("[data-with-clients]").click();
  await bar.locator("button[aria-pressed=true]").waitFor();
  const mine = await read();
  assert.ok((await bar.innerText()).includes(words.personalHome));
  assert.deepEqual(mine.items.map(row => [row.title, row.says]), shown);
  assert.equal(mine.today, home.today);
  assert.deepEqual(mine.day, home.day.map(({ time, title, client, past }) => ({ time, title, client: client?.name ?? "", past: Boolean(past) })));
  assert.ok(mine.items.every(row => Object.keys(row).sort().join() === "client,for_day,from,says,title,withdrawn"));
  assert.deepEqual(mine.items.map(row => row.for_day), home.waits.map(row => row.for_day ?? null));
  assert.equal(mine.message, "");
  assert.deepEqual(await snapshot(), before);

  // The missing appointments are unknown, even when a different connection can read them.
  await f.connect("marta", Object.values(LINES));
  await page.goto("about:blank");
  await f.consent(writer, LINES.next, "DELETE");
  await page.goto(path);
  const partial = await read();
  assert.deepEqual([partial.items, partial.day, partial.message], [mine.items, [], words.partial.my_home]);

  // Take Inicio away while an application is answering. The old view must close.
  let cut = false;
  f.wire.gateway = async (url, options) => {
    const response = await fetch(url, options);
    if (!cut && url.endsWith("/inicio")) {
      cut = true;
      await f.consent(writer, LINES.home, "DELETE");
    }
    return response;
  };
  await page.goto(path);
  await page.waitForURL(path + "?como=vera");
  assert.ok(cut);
  assert.deepEqual(await read(), vera);
  await page.goto(path);
  assert.deepEqual(await read(), { today: "", items: [], day: [], message: words.missing.my_home });
  assert.ok((await bar.innerText()).includes(words.missing.my_home));
  assert.deepEqual(await snapshot(), before);

  // The school is Luis's only client. An empty day and a day he cannot read
  // have the same number of rows, but only the second must carry a warning.
  delete f.wire.gateway;
  await f.give("luis", [f.clients["Autoescuela Timón"]], "clientes.leer", "context.leer", "campaigns.leer", "appointments.leer", "plane-tasks.leer");
  const other = await f.connect("luis", [words.purpose, ...Object.values(LINES)], { draft_clients: true });
  const own = f.address + new URL((await ask("write", draft, other)).url).pathname;
  await page.goto(f.address + "/__entrar?quien=empleado");
  await page.goto(own);
  await bar.locator("[data-with-clients]").click();
  await bar.locator("button[aria-pressed=true]").waitFor();
  assert.deepEqual(await read(), { today: f.visits.today(), items: [], day: [], message: "" });

  // A full sheet is complete until another appointment actually falls off the end.
  const visit = i => f.visits.make({ id: randomUUID(), client: f.clients["Autoescuela Timón"], date: f.visits.today(),
    time: "09:" + String(i).padStart(2, "0"), reason: "Clase " + i }, f.people.luis);
  for (let i = 0; i < 40; i++) visit(i);
  await page.reload();
  const full = await read();
  assert.deepEqual([full.day.length, full.day.at(-1)?.time, full.message], [40, "09:39", ""]);
  visit(40);
  await page.reload();
  const limited = await read(), times = sheet => sheet.day.map(row => row.time);
  assert.deepEqual(times(limited), times(full));
  assert.equal(limited.message, words.partial.my_home);

  await page.goto("about:blank");
  await f.consent(other, LINES.next, "DELETE");
  await page.goto(own);
  assert.deepEqual(await read(), { today: f.visits.today(), items: [], day: [], message: words.partial.my_home });
});
