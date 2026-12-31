// The pages of Telegram (docs/contracts/oiksys-telegram-v1.md), with the real portal and the real way out: whoever administers puts the bot, a person links
// theirs in Mi perfil and chooses it for their notices, and reads a message in Inicio before their yes. OIKSYS_SHOTS=<dir> saves how each one looks.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { after, test } from "node:test";
import { companyWithTelegram } from "../test-support/company-with-telegram.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithTelegram({ after }), shots = process.env.OIKSYS_SHOTS, WINDOWS = [[3440, 1409], [1440, 900], [1280, 720]];
if (shots) await mkdir(shots, { recursive: true });
const NOTICES = "/api/bff/v1/work-notices";
/** What was on the screen when it failed, with the other pictures. */
const seen = (use) => async (tools) => { try { await use(tools); } catch (error) { if (shots) await tools.page.screenshot({ path: `${shots}/failed.png` }).catch(() => {}); throw error; } };

for (const { name, launch, context, wide } of browsers().filter((one) => one.name.startsWith("chromium"))) {
  test("the bot is put, a Telegram is linked and a message is sent on " + name, { skip: !launch, timeout: 160_000 }, async (t) => {
    const company = await start({ hold: 1500 }), { address, db, phone, owner, member, permit, link, prepare, agentOf } = company, browser = await launch();
    t.after(company.close);
    t.after(() => browser.close());
    await permit(...[owner, member].flatMap(({ id }) => [["telegram", "leer"], ["telegram", "escribir"], ["mcp", "editar"]].map(([app, action]) => [id, app, action])));
    const shoot = async (page, what) => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), what + ": nothing goes out on the right");
      if (!shots) return;
      for (const [width, height] of wide ? WINDOWS : [[390, 844]]) for (const mode of ["light", "dark"]) {
        await page.setViewportSize({ width, height });
        await page.evaluate((to) => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
        await page.emulateMedia({ colorScheme: mode });
        await page.screenshot({ path: `${shots}/${what}-${width}-${mode}.png`, fullPage: !wide });
      }
      await page.setViewportSize(context.viewport);
    };
    const key = phone.newBot();

    await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, seen(async ({ page, api }) => {
      await page.goto(address + "/next/perfil/");
      const row = page.locator(".ok-telegram"), group = page.getByRole("group", { name: "Tus avisos" }), chosen = (label) => group.getByRole("button", { name: label, exact: true, pressed: true }).waitFor();
      await row.getByText("La empresa aún no tiene su bot.").waitFor();
      await chosen("Correo");
      assert.equal(await row.getByRole("link").count(), 0, "putting it is of whoever administers");
      await shoot(page, "profile-no-bot");
      // What cannot be read has the shape of the other rows, and comes back when they ask for it.
      await page.route("**" + NOTICES, (route) => route.abort());
      await page.reload();
      const unread = page.getByRole("alert").filter({ hasText: "No se ha podido leer" }).first();
      await unread.waitFor();
      assert.ok((await unread.boundingBox()).height < 30, "in one line");
      await shoot(page, "profile-unread");
      await page.unroute("**" + NOTICES);
      await page.getByRole("button", { name: "Comprobar", exact: true }).press("Enter");
      await chosen("Correo");
    }));

    await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=dueno", ready: "body" }, seen(async ({ page }) => {
      await page.goto(address + "/equipo/?ver=ajustes&abre=programs");
      const see = page.getByRole("link", { name: "Ver el bot" });
      await see.waitFor();
      await shoot(page, "programs");
      await see.click();
      const main = page.locator("main.bot"), box = main.getByLabel("Clave del bot"), keep = main.getByRole("button", { name: "Guardar" });
      await main.getByText("Todavía no hay bot.").waitFor();
      await shoot(page, "bot-none");
      await box.fill("8100000001:" + "x".repeat(35));
      await keep.press("Enter");
      await main.getByText("Telegram no reconoce esa clave.").waitFor();
      await box.fill(key);
      await box.press("Enter");
      await main.getByText("El bot funciona.").waitFor();
      assert.ok(!(await page.content()).includes(key.split(":")[1]), "nothing gives the key back");
      assert.equal(await page.locator("input").evaluateAll((all) => all.map((one) => one.value).join("")), "");
      assert.equal(await main.getByRole("link", { name: "Abrir el bot en Telegram" }).getAttribute("href"), "https://t.example.test/AlamedaAvisosBot");
      await shoot(page, "bot-on");
    }));

    await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, seen(async ({ page, api }) => {
      await page.goto(address + "/next/perfil/");
      const row = page.locator(".ok-telegram"), group = page.getByRole("group", { name: "Tus avisos" }), chosen = (label) => group.getByRole("button", { name: label, exact: true, pressed: true }).waitFor(), press = (label) => row.getByRole("button", { name: label, exact: true }).press("Enter");
      await row.getByText("Sin enlazar.").waitFor();
      await shoot(page, "profile-not-linked");
      // Choosing it asks for the code, and nothing is chosen until there is a Telegram.
      await group.getByRole("button", { name: "Telegram", exact: true }).press("Enter");
      const open = row.getByRole("link", { name: "Abrir Telegram" }), code = async () => (await row.locator("strong").innerText()).trim();
      await open.waitFor();
      // It joins the two rows: the one that was pressed has not changed yet.
      await row.getByText("Enlaza primero tu Telegram. Después tus avisos te llegarán ahí.").waitFor();
      const first = await code(), href = new URL(await open.getAttribute("href"));
      assert.match(first, /^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
      assert.deepEqual([href.origin + href.pathname, href.searchParams.get("start")], ["https://t.example.test/AlamedaAvisosBot", first.replace("-", "")]);
      assert.ok((await open.boundingBox()).height >= 44);
      assert.equal((await api(NOTICES)).body.way, "mail");
      await shoot(page, "profile-code");
      phone.write(2, "/start " + first.replace("-", ""), "Mateo");
      await row.getByText("Mateo", { exact: true }).waitFor();
      await chosen("Telegram");
      assert.deepEqual((await api(NOTICES)).body, { enabled: true, way: "telegram", telegram: "on", mail: false });
      await shoot(page, "profile-linked");
      await page.reload();
      await row.getByText("Mateo", { exact: true }).waitFor();
      await chosen("Telegram");
      // Undone, the choice stays and it says where they arrive meanwhile: nowhere without an address of theirs, and by mail with one.
      await press("Desenlazar");
      await row.getByText("Ahora no te llega ningún aviso.").waitFor();
      await shoot(page, "profile-nowhere");
      await db.run("UPDATE oiksys_identities SET email='mateo@alameda.example',email_verified_at=1 WHERE user_id=$1", [member.id]);
      await page.reload();
      await row.getByText("Mientras, tus avisos llegan por correo.").waitFor();
      // A Telegram that is of somebody else.
      await link(owner, 1, "Lucía");
      await press("Enlazar");
      await open.waitFor();
      phone.write(1, "/start " + (await code()).replace("-", ""), "Lucía");
      await row.getByText("Ese Telegram ya está enlazado con otra persona.").waitFor();
      await press("Enlazar");
      await open.waitFor();
      phone.write(2, (await code()).toLowerCase(), "Mateo");
      await row.getByText("Mateo", { exact: true }).waitFor();
      phone.blocked.add(1);
    }));
    phone.blocked.clear();

    const mine = await agentOf(owner), before = phone.to(2).length;
    const { status, body } = await prepare(mine, "Mateo", "El cartel está listo");
    assert.equal(status, 200, JSON.stringify(body));
    await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, seen(async ({ page }) => {
      const panel = page.locator(".ok-panel.is-changes"), field = panel.getByRole("textbox", { name: "Tu mensaje" }), button = (label) => panel.getByRole("button", { name: label, exact: true });
      const row = page.locator('[data-key^="changes:"] .ok-row-main').first();
      await row.waitFor();
      await shoot(page, "home-message");
      await row.press("Enter");
      await panel.waitFor();
      assert.equal(await panel.locator("#ok-panel-title").textContent(), "Mensaje para Mateo Lino");
      assert.match(await panel.innerText(), /Por Telegram, desde el bot de la empresa[\s\S]*Para Mateo Lino[\s\S]*Lucía Roble te escribe:/);
      assert.equal(await field.inputValue(), "El cartel está listo");
      await shoot(page, "message");
      await field.fill("El cartel está listo. Pasa a verlo");
      // Straight from the text no key sends it: whoever goes on typing says yes to nothing. With Tab the button is the next thing.
      await field.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), "Enviar mensaje");
      await page.keyboard.press("Enter");
      await button("Deshacer").press("Enter");
      assert.equal(await field.inputValue(), "El cartel está listo. Pasa a verlo");
      assert.equal(phone.to(2).length, before, "taken back, nothing has left");
      if (!wide) phone.faults.sendMessage = "cut";
      await button("Enviar mensaje").press("Enter");
      await panel.getByText(wide ? "Enviado a Mateo Lino por Telegram." : /^No sabemos si salió\. No se volverá a enviar\. Pregunta a Mateo Lino si lo tiene\./).waitFor({ timeout: 30_000 });
      assert.deepEqual(phone.to(2).slice(before), ["Lucía Roble te escribe:\n\nEl cartel está listo. Pasa a verlo"]);
      await shoot(page, wide ? "message-sent" : "message-unknown");
    }));
  });
}
