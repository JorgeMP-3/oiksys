// One client, two people. The administrator sees none of the other person's mail, even with access to the shared box.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { BAKERY } from "../test-support/mail-agency.mjs";
import { MAIL, contactEmail, morning, senderExamples } from "../test-support/client-messages.mjs";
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
      assert.match(await dialog.innerText(), /sin comprobar/);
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

    // The slack endpoint has its own integration test. Here its timing and answers can be set independently of the real mailbox.
    const channel = "/api/slack/v1/mensajes", now = Date.now(), chat = { href: "https://slack.com/app_redirect?channel=C01BRIZAL", program: "Slack", exact: false };
    const at = ago => new Date(now - 60_000 * ago).toISOString();
    const messages = [
      { at: at(1), mine: false, about: "#cocinas-brizal", text: "¿Me mandas el plano antes de venir?", people: ["Julia Brizal"], opens: chat },
      { at: at(7), mine: true, about: "#cocinas-brizal", text: "Tendremos las medidas al mediodía.", people: ["Julia Brizal"], opens: chat },
      { at: at(12), mine: false, about: "#cocinas-brizal", text: "Te paso el enlace.", people: ["Julia Brizal"], opens: { ...chat, href: "https://elsewhere.test/link" } },
    ];
    await page.route("**/clients/*/card", async route => {
      const response = await route.fetch(), body = await response.json();
      body.blocks[0].sources.push({ id: "slack", kind: "channel", name: "Slack", endpoint: channel });
      await route.fulfill({ response, json: body });
    });
    let attempts = 0, mailReads = 0;
    page.on("request", one => { if (one.url().includes(MAIL)) mailReads++; });
    await page.route("**" + channel + "?*", route => ++attempts === 1 ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: { schema_version: "oiksys-work.v1", client_id: BAKERY, messages } }));
    await page.reload();
    await open.waitFor();
    await retry.waitFor();
    assert.match(await strip.innerText(), /No se ha podido leer Slack/);
    await shot(page, "chat-retry");
    await retry.click();
    await strip.getByText(/¿Me mandas/).waitFor();
    assert.equal(mailReads, 1, "only retry the failed source");
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      if (width !== 3440) {
        await (width === 390 ? page.locator(".ok-messages-phone button") : open).focus();
        await page.keyboard.press("Enter");
      }
      const shown = width === 3440 ? page.locator(".ok-message-all") : page.getByRole("dialog");
      await shown.getByText("De tu correo y de tus canales").waitFor();
      const dates = await shown.locator("li").evaluateAll(all => all.map(one => one.querySelector("time").dateTime));
      assert.equal(dates.length, 5);
      assert.deepEqual(dates, dates.toSorted().reverse());
      assert.deepEqual([dates[0], dates[2], dates[4]], [at(1), at(7), at(12)]);
      assert.deepEqual(await shown.locator("a.ok-message").evaluateAll(links => links.map(one => one.href)), [chat.href, chat.href]);
      assert.match(await shown.innerText(), /Julia escribió/);
      for (const mode of ["dark", "light"]) {
        await page.evaluate(to => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
        await page.emulateMedia({ colorScheme: mode });
        await shot(page, `chat-${width}-${mode}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
      }
      if (width !== 3440) await page.keyboard.press("Escape");
    }
  });
  senderExamples(mail);
  await on("empleado", async ({ page }) => {
    await page.goto(url);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const block = page.locator(width === 390 ? ".ok-messages-phone" : width === 3440 ? ".ok-message-all" : ".ok-message-strip");
      const first = block.locator(".ok-message").first(), failed = first.locator('.ok-message-check[data-signature="failed"]');
      await failed.waitFor();
      assert.equal(await failed.innerText(), "la firma no es válida");
      assert.doesNotMatch(await first.innerText(), /Julia te escribió/);
      assert.match(await first.innerText(), /Cambio de cuenta/);
      for (const mode of ["light", "dark"]) {
        await page.evaluate(to => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
        await page.emulateMedia({ colorScheme: mode });
        await failed.scrollIntoViewIfNeeded();
        await shot(page, `signature-${width}-${mode}`);
        assert.ok(await failed.evaluate(node => {
          const box = node.getBoundingClientRect(), parent = node.parentElement.getBoundingClientRect();
          return node.scrollWidth <= node.clientWidth && box.left >= parent.left && box.right <= parent.right + 1 && box.right <= innerWidth;
        }), String(width));
      }
      if (width !== 3440) await block.getByRole("button", { name: /Los cinco últimos/ }).press("Enter");
      const list = width === 3440 ? block : page.getByRole("dialog");
      assert.deepEqual(await list.locator(".ok-message-check").allInnerTexts(),
        ["la firma no es válida", "firma válida de cocinas-brizal.example", "sin comprobar", "sin comprobar"]);
      if (width !== 3440) {
        await shot(page, "signature-list-" + width);
        await page.keyboard.press("Escape");
      }
    }
  });
  // The usual letter: who wrote it, when and whose signature it has are whole. The name of a site that is read by half deceives.
  mail.box(marta).addMessage("INBOX", { internaldate: new Date(Date.now() - 20_000), raw: ["Authentication-Results: localhost; dkim=pass header.d=cocinas-brizal.example", `From: Julia Brizal <${contactEmail}>`,
    `To: ${marta}`, "Subject: La entrega", "Content-Type: text/plain; charset=utf-8", "", "Nos vemos en la tienda a las diez. Llevo las llaves del almacén y los planos firmados, y me traes la muestra."].join("\r\n") });
  await on("empleado", async ({ page }) => {
    await page.goto(url);
    for (const [width, height] of sizes.filter(([width]) => width !== 3440)) {
      await page.setViewportSize({ width, height });
      const block = page.locator(width === 390 ? ".ok-messages-phone" : ".ok-message-strip"), passed = block.locator('.ok-message-check[data-signature="passed"]');
      await passed.scrollIntoViewIfNeeded();
      assert.match(await block.innerText(), /Julia[^]*firma válida de cocinas-brizal\.example[^]*Nos vemos en la tienda/);
      assert.deepEqual(await block.locator(".ok-message-author > *").evaluateAll(all => all.filter(one => one.scrollWidth > one.clientWidth).map(one => one.textContent)), [], `cut at ${width}`);
      assert.ok(await block.evaluate(node => {
        const all = node.getBoundingClientRect(), words = node.querySelector(".ok-message-words").getBoundingClientRect();
        return words.top >= all.top && words.bottom <= all.bottom;
      }), `outside its place at ${width}`);
      await shot(page, `passed-${width}`);
    }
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
