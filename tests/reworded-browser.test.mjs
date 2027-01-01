// What Mateo sees when an update has changed what a permission of his agent says and a letter was waiting for his yes: in Inicio, that it did not leave, which permission it was, his draft, and a way to give it again
// (docs/contracts/oiksys-proposals-v1.md, «When a permission has new words»). With OIKSYS_SHOTS, a folder, it leaves pictures.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail, READ } from "../test-support/company-with-mail.mjs";
import { LIST, mailAgency } from "../test-support/mail-agency.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS;
const chromium = browsers().find(({ name, wide }) => name.startsWith("chromium") && wide) ?? browsers()[0];
test("whoever had a letter waiting reads why it did not leave, keeps the draft and goes to the permission from there", { skip: !chromium.launch, timeout: 150_000 }, async (t) => {
  const { address, db, member, prepare, send } = await mailAgency(t, start);
  assert.equal((await send()).status, 200);
  assert.equal((await prepare({ text: "Hola, Luis:\n\nEl martes a las doce me va bien." })).status, 200);
  await db.run("UPDATE oiksys_app_read_grants SET stamp=$1 WHERE operation=$2", ["b".repeat(64), READ]);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  await openOn(t, { browser, context: chromium.context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page }) => {
    const row = page.locator('[data-key^="changes:"] .ok-row-main'), panel = page.locator(".ok-panel.is-changes");
    await row.waitFor();
    assert.match(await row.innerText(), /No enviada/);
    await row.click();
    await panel.getByText("Un permiso de tu agente tiene palabras nuevas y hay que darlo otra vez: «Ver en tu correo quién te ha escrito", { exact: false }).waitFor();
    for (const words of ["No se ha enviado la respuesta.", "El martes a las doce me va bien.", "Está en Mi perfil, en «Tu agente»."]) assert.equal(await panel.getByText(words, { exact: false }).count(), 1, words);
    assert.deepEqual(await panel.locator("button, a.ok-btn").evaluateAll((all) => all.map((one) => one.textContent.trim()).filter(Boolean)), ["Entendido", "Ver sus permisos"]);
    for (const [width, height] of [[3440, 1409], [1440, 900], [1280, 720], [390, 844]]) {
      await page.setViewportSize({ width, height });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
      if (shots) for (const mode of ["dark", "light"]) {
        await page.evaluate((to) => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
        await page.emulateMedia({ colorScheme: mode });
        await page.screenshot({ path: `${shots}/reworded-${width}-${mode}.png` });
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    // The way to the permission, where it is given with its own button.
    await panel.getByRole("link", { name: "Ver sus permisos" }).click();
    await page.waitForURL(/\/next\/perfil\/\?ver=agente$/);
    const line = page.getByRole("group", { name: "Leer", exact: true }).getByRole("listitem").filter({ hasText: "Ver en tu correo quién te ha escrito" });
    await line.getByRole("button", { name: /^Permitir/ }).click();
    await line.getByText("Permitido", { exact: true }).waitFor();
    if (shots) await page.screenshot({ path: `${shots}/reworded-profile.png` });
    // It is there until it is read.
    await page.goto(address + "/next/");
    await row.click();
    await panel.getByRole("button", { name: "Entendido" }).click();
    await row.waitFor({ state: "detached" });
    assert.deepEqual((await member.api(LIST)).body.proposals, []);
  });
});
