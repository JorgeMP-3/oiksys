// Whoever may confirm finds in «Te toca» what nobody has confirmed, and confirms or corrects it, in a company just installed: Lucía, the
// owner, writes, and Mateo confirms. In Safari on a phone (WebKit). Who sees which texts is in tests/context-unconfirmed.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { justInstalled } from "../test-support/just-installed.mjs";
import { apiOf, browsers, openOn } from "../test-support/work-browser.mjs";

const HOME = "/next/", OFFICE = "La oficina", STORE = "Almacén", { launch, context } = browsers().find(({ name }) => name === "webkit, phone");
const start = await justInstalled({ after });

describe("webkit, phone", { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());

  test("the oldest ones with how many are left; one is confirmed there, another is corrected, and both go from the list of everybody", { timeout: 240_000 }, async (t) => {
    const company = await start();
    t.after(company.close);
    const own = await browser.newContext(context), boss = await own.newPage();
    t.after(() => own.close());
    await boss.goto(company.address + "/__entrar?quien=dueno");
    const asOwner = apiOf(boss), ok = async (sent) => { const got = await sent; assert.ok(got.status < 300, JSON.stringify(got)); return got.body; };
    const place = (name) => ok(asOwner("/api/admin/client-registry", "POST", { name })).then(({ id }) => id), office = await place(OFFICE), store = await place(STORE);
    const may = async (who, clients) => ok(asOwner("/api/admin/permisos", "PUT", { version: (await ok(asOwner("/api/admin/permisos"))).version,
      changes: [["clientes", "leer"], ["context", "leer"], ["context", "editar"], ["context", "confirmar"]].map(([app, action]) => ({ kind: "persona", user_id: who, app, action, clients })) }));
    const whoIs = async (asks) => (await ok(asks("/auth/session"))).user.id, theirs = async () => (await ok(asOwner("/api/bff/v1/context-unconfirmed"))).total;
    await may(await whoIs(asOwner), [office, store]);
    const write = (client, title, text) => ok(asOwner(`/api/bff/v1/clients/${client}/context/${randomUUID()}`, "PUT", { version: 0, title, text }));
    await write(office, "Cómo se piden las vacaciones", "Por correo, a Lucía.");
    await write(store, "Quién abre", "Mateo, a las nueve.");
    for (const n of [1, 2, 3, 4, 5]) await write(n % 2 ? office : store, "Nota " + n, "Lo que se sabe hoy.");

    await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: ".ok-list-area" }, async ({ page, api }) => {
      const rows = page.locator('.ok-turn[data-key^="unconfirmed:"]'), waits = page.locator("#ok-turns"), panel = page.locator(".ok-panel"), done = page.locator(".ok-done");
      // The list takes no press for a quarter of a second after a row has left it (`settling`, work-controls.js).
      const calm = () => page.waitForTimeout(600);
      const read = async (what) => (await what.innerText()).replace(/\s+/g, " ").trim(), opens = async (row) => { await calm(); await row.locator(".ok-row-main").click(); await panel.locator(".ok-kept-text").waitFor(); return read(panel); };
      const home = async () => { await page.goto(company.address + HOME); await page.locator('.ok-list-area[aria-busy="false"]').waitFor(); };
      const who = await whoIs(api);
      await home();
      assert.equal(await rows.count(), 0, "without the permission there is nothing");
      await may(who, [office, store]);
      await home();
      assert.equal(await read(waits), "Te esperan siete cosas");
      assert.equal(await rows.count(), 5);
      // After it, the mark of its client, which is only seen (`aria-hidden`): that of La oficina is the logo of the company.
      assert.match(await read(rows.first()), /Cómo se piden las vacaciones Lo escribió Lucía Roble.* · La oficina$/);
      const mark = rows.first().locator(".ok-client-mark");
      assert.deepEqual([await mark.getAttribute("aria-hidden"), await mark.locator("img").count()], ["true", 1]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

      // Read, and confirmed there. The next one comes in its place.
      assert.match(await opens(rows.first()), /Cómo se piden las vacaciones.*La oficina.*Por correo, a Lucía\. Lo escribió Lucía Roble, hoy a las [\d:]+\. Si está bien, confírmalo\. Si no, corrígelo\. Confirmar Corregir$/);
      await panel.getByRole("button", { name: /^Confirmar/ }).click();
      // The next one leads in its place.
      await panel.getByText("Por correo, a Lucía.").waitFor({ state: "detached" });
      assert.match(await read(done), /^Confirmado Cómo se piden las vacaciones/);
      await rows.filter({ hasText: "Quién abre" }).waitFor();
      assert.equal(await theirs(), 6, "nor does anybody else have it");
      assert.equal(await rows.count(), 6, "six are shown, and not a button for one");
      assert.equal(await read(waits), "Te esperan seis cosas");

      // The next one is wrong: its form opens where it is, and what is right is saved and confirmed with one press.
      await opens(rows.first());
      await panel.getByRole("link", { name: "Corregir" }).click();
      const form = page.locator(".ok-ask"), text = page.locator(".ok-known", { hasText: "Quién abre" });
      await form.getByText("Cambiar «Quién abre»").waitFor();
      assert.doesNotMatch(page.url(), /corregir/, "only once");
      await form.locator("textarea").fill("Pedro, a las diez.");
      await form.getByRole("button", { name: "Guardar y confirmar" }).click();
      await text.getByText("Pedro, a las diez.").waitFor();
      await text.getByText("Lo confirmaste hoy", { exact: true }).waitFor();
      assert.equal(await theirs(), 5);

      // The office has its own strip, outside the clients and their count.
      await page.goto(company.address + HOME + "clientes/");
      const officeLink = page.locator(".ok-directory-office-title", { hasText: OFFICE });
      await officeLink.waitFor();
      assert.equal(await page.locator(".ok-client", { hasText: OFFICE }).count(), 0);
      await officeLink.click();
      const third = page.locator(".ok-known", { hasText: "Nota 3" });
      await third.getByRole("button", { name: /^Confirmar/ }).click();
      await third.getByText("Lo confirmaste hoy", { exact: true }).waitFor();

      // Somebody else confirms the one that is open: it is not theirs to do any more.
      await home();
      assert.equal(await rows.count(), 4);
      const [first] = (await ok(api("/api/bff/v1/context-unconfirmed"))).unconfirmed;
      await ok(asOwner(`/api/bff/v1/clients/${first.client.id}/context/${first.id}/confirm`, "POST", { version: first.version }));
      await calm();
      await rows.first().locator(".ok-row-main").click();
      await page.getByText("Esto ya no está pendiente").waitFor();
      assert.equal(await rows.count(), 3);
    });
  });
});
