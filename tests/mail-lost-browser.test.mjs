// What Marta sees when the company takes the provider of her mail off, on a computer and on a phone: in Inicio, that two letters waited for her yes and did not leave, under what still waits for her;
// and in Buzón, which mailbox it was, when, that it was not her and what went with it (docs/contracts/oiksys-mail-v1.md, «Whoever did not do it is told»).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { LIST, PHOTOS, writingAgency } from "../test-support/mail-agency.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS;
const chromium = browsers().find(({ name, wide }) => name.startsWith("chromium") && wide) ?? browsers()[0];
test("whoever loses their mailbox reads it in Inicio and in Buzón, and what waits for them stays above it", { skip: !chromium.launch, timeout: 150_000 }, async (t) => {
  const { address, owner, member, mail, prepare, write, send, connect, list, round } = await writingAgency(t, start), own = "/api/buzon/_key/providers/own";
  assert.equal((await send()).status, 200);
  for (const one of [await prepare({ text: "First" }), await write()]) assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.equal((await owner.api(own, "DELETE")).status, 200);
  await round();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  await openOn(t, { browser, context: chromium.context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page }) => {
    const picture = async (name) => {
      for (const [width, height] of [[3440, 1409], [1440, 900], [1280, 720], [390, 844]]) {
        await page.setViewportSize({ width, height });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width}`);
        if (shots) for (const mode of ["dark", "light"]) {
          await page.evaluate((to) => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
          await page.emulateMedia({ colorScheme: mode });
          await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png` });
        }
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    };
    await page.goto(address + "/buzon/");
    await page.getByText(new RegExp(`^${mail.mail.marta.replaceAll(".", "\\.")} se desconectó el .+ a las \\d`)).waitFor();
    await page.getByText("No has sido tú.", { exact: false }).waitFor();
    await page.getByText("también lo que esperaba tu sí en Inicio", { exact: false }).waitFor();
    assert.equal(await page.getByText("No está conectado.").count(), 0, "nobody tells her that she never connected it");
    await picture("lost");
    // She has one again, and another letter waits. What is over says so before anything else of its line, and is under it.
    assert.equal((await owner.api(own, "PUT")).status, 200);
    assert.equal((await connect(member, mail.mail.marta)).status, 200);
    assert.equal((await send()).status, 200);
    assert.equal((await write()).status, 200);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(address + "/next/");
    const rows = page.locator('[data-key^="changes:"] .ok-row-main');
    await rows.nth(2).waitFor();
    const lines = await rows.allInnerTexts();
    assert.match(lines[0], new RegExp(PHOTOS.subject));
    assert.deepEqual([lines.slice(1).every((line) => /No enviad[oa]/.test(line)), lines.slice(1).map((line) => /Una respuesta|Un correo/.exec(line)?.[0]).sort()], [true, ["Un correo", "Una respuesta"]]);
    assert.ok(!/No enviad/.test(lines[0]));
    if (shots) await page.screenshot({ path: `${shots}/list-phone.png` });
    await picture("list");
    await page.setViewportSize({ width: 390, height: 844 });
    await rows.nth(1).click();
    const panel = page.locator(".ok-panel.is-changes");
    await panel.getByText("se borró al desconectarse tu correo", { exact: false }).waitFor();
    assert.doesNotMatch(await panel.innerText(), /obrador|First|@/, "nothing of the letter is left");
    await picture("gone");
    await panel.getByRole("button", { name: "Entendido" }).click();
    // The next one takes its place.
    await rows.nth(2).waitFor({ state: "detached" });
    assert.equal((await member.api(LIST)).body.proposals.length, 2);
  });
});
