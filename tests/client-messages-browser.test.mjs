// One client, two people. The administrator sees none of the other person's mail, even with access to the shared box.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { BAKERY } from "../test-support/mail-agency.mjs";
import { MAIL, contactEmail, morning } from "../test-support/client-messages.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS;
const chromium = browsers(["computer"])[0], sizes = [[1440, 900], [1280, 720], [3440, 1409], [390, 844]];
test("the last messages keep their place, belong to whoever looks, and distinguish nothing from unreadable", { skip: !chromium.launch, timeout: 100_000 }, async t => {
  const { address, mail, add, owner } = await morning(t, start);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const url = address + "/next/clientes/?cliente=" + BAKERY, pattern = "**" + MAIL + "?*";
  const on = (who, work) => openOn(t, { browser, context: chromium.context, origin: address, path: "/__entrar?quien=" + who, ready: "[data-ok-home]" }, work);
  const shot = async (page, name) => {
    if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: page.viewportSize().width === 390 && !await page.locator("dialog[open]").count() });
  };
  const { marta } = mail.mail;
  for (const [ago, subject, text] of [[15, "La tienda", "Nos vemos el viernes."], [20, "El plano", "Ya tenemos las medidas."], [25, "La web", "Falta la etiqueta <img> en la portada."]]) add(marta, "INBOX", contactEmail, marta, ago, subject, text);
  await on("empleado", async ({ page }) => {
    page.setDefaultTimeout(12_000);
    const hold = Promise.withResolvers();
    await page.route(pattern, async route => { await hold.promise; await route.continue(); }, { times: 1 });
    await page.goto(url);
    const strip = page.locator(".ok-message-strip"), open = strip.getByRole("button", { name: "Los cinco últimos" });
    await strip.getByText("Mirando en tu correo…").waitFor();
    await page.getByRole("heading", { name: "Cocinas Brizal" }).first().waitFor();
    const before = await strip.boundingBox();
    await shot(page, "waiting");
    hold.resolve();
    await open.waitFor();
    assert.deepEqual(await strip.boundingBox(), before);
    assert.match(await strip.innerText(), /Escribiste a Julia/);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const mode of ["light", "dark"]) {
        await page.evaluate(to => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
        await page.emulateMedia({ colorScheme: mode });
        await shot(page, `messages-${width}-${mode}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
      }
      if (width === 3440) {
        assert.equal(await page.locator(".ok-message-list li:visible").count(), 5);
        continue;
      }
      const more = width === 390 ? page.locator(".ok-messages-phone button") : open;
      await more.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      assert.equal(await dialog.locator(".ok-message").count(), 5);
      assert.match(await dialog.innerText(), /Julia te escribió/);
      assert.match(await dialog.innerText(), /<img>/);
      assert.equal(await dialog.locator('.ok-message-text img, a').count(), 0);
      await shot(page, "list-" + width);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route(pattern, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
    await page.reload();
    const retry = strip.getByRole("button", { name: "Probar otra vez" });
    await retry.waitFor();
    assert.doesNotMatch(await strip.innerText(), /No tienes/);
    await shot(page, "failed");
    await retry.click();
    await open.waitFor();
  });
  await on("dueno", async ({ page, quiet }) => {
    page.setDefaultTimeout(12_000);
    const answers = [];
    page.on("response", async answer => {
      if (answer.url().endsWith("/card")) answers.push(["card", answer.status(), Boolean((await answer.json()).blocks)]);
      if (answer.url().includes(MAIL)) answers.push(["messages", answer.status(), (await answer.json()).incomplete === true]);
    });
    await page.goto(url);
    await quiet();
    await shot(page, "empty");
    assert.deepEqual(answers, [["card", 200, true], ["messages", 200, false]]);
    assert.match(await page.locator(".ok-message-strip").innerText(), /No tienes mensajes/);
    assert.ok((await page.locator(".ok-message-strip").boundingBox()).y < page.viewportSize().height);
    assert.doesNotMatch(await page.locator("body").textContent(), /Los carteles|Podemos ir|Hidden|Company mailbox/);
    assert.equal((await owner.api("/api/buzon/_key/me", "DELETE")).status, 200);
    await page.reload();
    await quiet();
    assert.equal(await page.locator(".ok-messages, .ok-messages-phone").count(), 0);
    await shot(page, "disconnected");
  });
});
