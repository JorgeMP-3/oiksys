// The person reads the full draft inside Inicio, including a recipient different from Reply-To.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { ANSWER, mailAgency } from "../test-support/mail-agency.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS;
for (const { name, launch, context, wide } of browsers().filter(one => one.name.startsWith("chromium"))) {
  test("Marta reads the whole answer on " + name, { skip: !launch, timeout: 100_000 }, async t => {
    const { address, prepare, list } = await mailAgency(t, start);
    assert.equal((await prepare()).status, 200);
    const browser = await launch();
    t.after(() => browser.close());
    await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page }) => {
      const row = page.locator('[data-key^="changes:"] .ok-row-main'), panel = page.locator(".ok-panel.is-changes");
      await row.press("Enter");
      const reply = panel.locator(".ok-mail-reply");
      await reply.waitFor();
      assert.deepEqual(await reply.locator("bdi").allTextContents(), ["luis@panaderia-sol.example", "marta@tejado.test"]);
      assert.equal(await reply.locator(".ok-panel-text").textContent(), ANSWER);
      assert.match(await panel.innerText(), /Remitente sin comprobar/);
      assert.equal(await panel.getByRole("button", { name: /Enviar/ }).count(), 0);
      if (shots) for (const [width, height] of wide ? [[3440, 1409], [1280, 720], [1440, 900]] : [[390, 844]]) {
        await page.setViewportSize({ width, height });
        for (const mode of ["dark", "light"]) {
          await page.evaluate(to => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
          await page.emulateMedia({ colorScheme: mode });
          await page.screenshot({ path: `${shots}/draft-${width}-${mode}.png` });
        }
        assert.ok(await reply.evaluate(element => element.scrollWidth <= element.clientWidth));
      }
      await panel.getByRole("button", { name: "Descartar" }).press("Enter");
      await panel.waitFor({ state: "detached" });
      assert.deepEqual(await list(), []);
    });
  });
}
