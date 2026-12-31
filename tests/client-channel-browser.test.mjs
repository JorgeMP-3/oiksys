// The old five permissions keep working. Matching profiles is a second, explicit trip to Slack.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { companyWithChat, SLACK, talking } from "../test-support/company-with-chat.mjs";
import { BAKERY } from "../test-support/mail-agency.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithChat({ after }, {}, SLACK), shots = process.env.OIKSYS_SHOTS;
const { launch, context } = browsers(["computer"])[0];
test("after a separate yes in Slack the client card shows the person's channel", { skip: !launch, timeout: 75_000 }, async t => {
  const { address, db, chat, member, owner, permit, mine, read } = await talking(t, start);
  await db.run("INSERT INTO oiksys_clients VALUES ($1,$2,'active',1,0,0)", [BAKERY, "Obrador Lumbre"]);
  await permit([owner.id, "clientes", "leer"], [owner.id, "context", "leer"], [owner.id, "context", "editar"], [member.id, "clientes", "leer"]);
  assert.equal((await owner.api(`/api/bff/v1/clients/${BAKERY}/contacts/${randomUUID()}`, "PUT", {
    name: "Luis Lumbre", version: 0, email: chat.people.luis.mail, role: null, phone: null,
  })).status, 200);
  chat.write("C01OBRADOR", "luis", "El viernes a las diez.");
  chat.write("C01OBRADOR", "nora", "¿Quién lleva los carteles?");
  const browser = await launch();
  t.after(() => browser.close());
  await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page }) => {
    page.setDefaultTimeout(12_000);
    await page.route("https://slack.com/oauth/v2_user/authorize?*", route => {
      const back = chat.agree(route.request().url(), "marta");
      return route.fulfill({ status: 302, headers: { location: address + back.pathname + back.search } });
    });
    await page.goto(address + "/slack/_key/");
    const profiles = page.getByRole("button", { name: "Ver mensajes en las fichas" });
    await profiles.waitFor();
    if (shots) {
      await page.screenshot({ path: shots + "/chat-profiles.png" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; document.documentElement.dataset.okMode = "dark"; });
      await page.screenshot({ path: shots + "/chat-profiles-390-dark.png", fullPage: true });
      await page.setViewportSize(context.viewport);
    }
    await profiles.press("Enter");
    await page.getByText(/Ya puedes ver en cada ficha/).waitFor();
    assert.deepEqual(chat.scope.slice(-2), ["users:read", "users:read.email"]);
    await page.goto(address + "/next/clientes/?cliente=" + BAKERY);
    const strip = page.locator(".ok-message-strip");
    await strip.getByText("El viernes a las diez.").waitFor();
    await strip.getByRole("button", { name: "Los cinco últimos" }).press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.getByText("De tus canales").waitFor();
    assert.equal(await dialog.locator("a.ok-message").getAttribute("href"), "https://slack.com/app_redirect?channel=C01OBRADOR");
    assert.doesNotMatch(await dialog.innerText(), /Quién lleva/);
    if (shots) await page.screenshot({ path: shots + "/chat-channel.png" });
    await page.goto(address + "/next/perfil/?ver=agente");
    const reads = page.getByRole("group", { name: "Leer", exact: true });
    await reads.waitFor();
    if (!await reads.evaluate(one => one.open)) await reads.locator("summary").click();
    const grant = page.getByRole("button", { name: /Permitir · Leer tus últimos 5 mensajes/ });
    await grant.waitFor();
    assert.match(await grant.innerText(), /compara los perfiles del canal/);
    if (shots) {
      await grant.scrollIntoViewIfNeeded();
      await page.screenshot({ path: shots + "/chat-grant.png" });
    }
    await grant.press("Enter");
    await page.getByRole("button", { name: /Quitar permiso · Leer tus últimos 5 mensajes/ }).waitFor();
    const response = await read(mine, undefined, { operation: "slack.recent@1", client: BAKERY });
    assert.deepEqual(response.body.items.map(one => one.written_outside.text), ["El viernes a las diez."]);
  });
});
