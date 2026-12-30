// Whoever wrote a text of «Lo que sabemos» finds in «Avisos» that somebody else has changed it, in a company just installed: Mateo
// writes how holidays are asked for, and Lucía, the owner, changes it. In Safari on a phone (WebKit) and in Chromium on a computer.
// Who is told, and when nobody is, is in tests/context-changes.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { justInstalled } from "../test-support/just-installed.mjs";
import { apiOf, browsers, openOn } from "../test-support/work-browser.mjs";

const HOME = "/next/", OFFICE = "La oficina", TITLE = "Cómo se piden las vacaciones", ENGINES = browsers().filter(({ name }) => ["webkit, phone", "chromium, computer"].includes(name));
const OLD = "Por correo, a Lucía.", NEW = "En la hoja de la entrada.\nContesta el mismo día.";
const start = await justInstalled({ after });

for (const { name, wide, launch, context } of ENGINES) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());

  test("one line says who changed it, opens what it says now with the last thing confirmed, and is not new once seen", { timeout: 240_000 }, async (t) => {
    const company = await start();
    t.after(company.close);
    const own = await browser.newContext(context), boss = await own.newPage();
    t.after(() => own.close());
    await boss.goto(company.address + "/__entrar?quien=dueno");
    const asOwner = apiOf(boss), ok = async (sent) => { const got = await sent; assert.ok(got.status < 300, JSON.stringify(got)); return got.body; };
    const { id: client } = await ok(asOwner("/api/admin/client-registry", "POST", { name: OFFICE })), at = `/api/bff/v1/clients/${client}/context`, id = randomUUID();
    const may = async (who, clients) => ok(asOwner("/api/admin/permisos", "PUT", { version: (await ok(asOwner("/api/admin/permisos"))).version,
      changes: [["clientes", "leer"], ["context", "leer"], ["context", "editar"], ["context", "confirmar"]].map(([app, action]) => ({ kind: "persona", user_id: who, app, action, clients })) }));
    const whoIs = async (asks) => (await ok(asks("/auth/session"))).user.id;
    await may(await whoIs(asOwner), [client]);
    const change = (version, text, title = TITLE) => ok(asOwner(`${at}/${id}`, "PUT", { version, title, text })), confirm = (version) => ok(asOwner(`${at}/${id}/confirm`, "POST", { version }));

    await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: ".ok-list-area" }, async ({ page, api, writes }) => {
      const list = page.locator(".ok-list-area"), line = list.locator(".ok-row"), panel = page.locator(".ok-panel"), views = page.getByRole("link", { name: /^Avisos/ });
      const read = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();
      const arrived = async () => { await page.goto(company.address + HOME + "?ver=llegado"); await page.locator('.ok-list-area[aria-busy="false"]').waitFor(); };
      const opens = async () => { await line.locator(".ok-row-main").click(); await panel.locator(".ok-kept-text").waitFor(); return read(panel); };
      // On a phone what opens takes the place of the list, and the page goes back. On a computer the list is beside it, and nothing leads until one is chosen.
      const shut = async () => { await (wide ? views : page.locator("[data-ok-back]")).click(); await panel.waitFor({ state: "detached" }); };
      const writer = await whoIs(api);
      await may(writer, [client]);
      await ok(api(`${at}/${id}`, "PUT", { version: 0, title: TITLE, text: OLD }));
      await ok(api(`${at}/${id}/confirm`, "POST", { version: 1 }));
      await arrived();
      await list.getByText("No ha llegado nada nuevo").waitFor();

      // Lucía changes it twice, and has not confirmed it yet.
      await change(1, "En un papel."); await change(2, NEW);
      await page.goto(company.address + HOME);
      await views.getByText("1").waitFor();
      await views.click();
      assert.equal(await line.count(), 1);
      assert.match(await read(line), /Cómo se piden las vacaciones Lo cambió Lucía Roble.* · La oficina( L)?$/);
      const said = await opens();
      assert.match(said, /Cómo se piden las vacaciones.*La oficina.*En la hoja de la entrada\. Contesta el mismo día\. Lo cambió Lucía Roble, hoy a las [\d:]+\. Falta confirmarlo\. Lo último confirmado Por correo, a Lucía\. Lo confirmó Mateo Lino, hoy a las/);
      if (!wide) assert.equal(await page.evaluate(() => document.activeElement?.textContent), TITLE);
      await shut();
      await list.getByText("No ha llegado nada nuevo").waitFor();
      await arrived();
      assert.equal(await line.count(), 0, "nor after loading the page again");

      // Confirming it is nothing new, and what was seen says it.
      await confirm(3); await arrived();
      assert.equal(await line.count(), 0);
      await list.getByRole("button", { name: /^Vistos/ }).click();
      const after = await opens();
      assert.match(after, /Lo cambió Lucía Roble, hoy a las [\d:]+\. Lo confirmó Lucía Roble, hoy a las/);
      assert.doesNotMatch(after, /Lo último confirmado/, "it is what it says now");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await panel.getByRole("link", { name: "Abrir " + OFFICE }).click();
      await page.locator('[data-block="context"] .ok-known', { hasText: "Contesta el mismo día." }).waitFor();

      // It changes again, with another title: it is new again. Without the permission nothing of it stays, not even open.
      await change(3, "Con la aplicación de fichar.", "Pedir vacaciones"); await arrived();
      assert.match(await read(line), /Cómo se piden las vacaciones Lo cambió Lucía Roble.* · La oficina( L)?$/);
      assert.match(await opens(), /Pedir vacaciones.*Antes Cómo se piden las vacaciones Con la aplicación de fichar\./);
      await may(writer, []);
      await page.reload();
      await page.locator('.ok-list-area[aria-busy="false"]').waitFor();
      assert.doesNotMatch(await page.locator("body").innerText(), /vacaciones|La oficina|Lucía/i);
      assert.deepEqual([...new Set(writes)], [`${at}/${id}`, `${at}/${id}/confirm`], "seeing it writes nothing");
    });
  });
});
