// Mateo corrects a letter in Inicio, is interrupted and comes back (docs/contracts/oiksys-unsent-v1.md): after loading the page again, in another window and in his
// phone, the words in front are his and say so, and the ones of the agent never leave in their place. On a computer and on a phone. With OIKSYS_SHOTS it leaves pictures.
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { writingAgency } from "../test-support/mail-agency.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS, SIX = "Hola, Inés:\n\nNos vemos a las seis, el viernes.", SEVEN = SIX.replace("seis", "siete"), EIGHT = SIX.replace("seis", "ocho");
const MINE = "Son tus palabras, no las de tu agente.", ENTER = "/__entrar?quien=empleado", UNSENT = "**/api/bff/v1/unsent";
const engines = browsers().filter(({ name }) => name.startsWith("chromium"));

for (const { name, launch, context } of engines) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  test("a letter that he corrected is there with his words wherever he comes back to it, and the ones of the agent do not leave instead", { timeout: 160_000 }, async t => {
    const { address, write, send, smtp, waiting, letHome, home, mine } = await writingAgency(t, start), phone = name.includes("phone");
    await letHome();
    await send();
    assert.equal((await write({ subject: "La visita", text: SIX })).status, 200);
    const one = await waiting(), there = `${address}/next/?abre=changes%3A${one.id}`, heard = async () => { const { waits, prepared } = (await home(mine)).body; return JSON.stringify([waits, prepared]); }, before = await heard();
    const browser = await launch();
    t.after(() => browser.close());
    const parts = page => { const panel = page.locator(".ok-panel.is-changes"); return { panel, text: panel.getByLabel("Tu correo"), subject: panel.getByLabel("Asunto"), mine: panel.getByText(MINE), press: label => panel.getByRole("button", { name: label, exact: true }) }; };
    const kept = page => page.waitForResponse(answer => answer.url().endsWith("/api/bff/v1/unsent") && answer.request().method() === "PUT");
    const picture = async (page, what) => { if (shots) for (const mode of phone ? ["light"] : ["light", "dark"]) { await page.evaluate(to => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode); await page.screenshot({ path: `${shots}/unsent-${phone ? "phone" : "computer"}-${what}-${mode}.png` }); } };
    // Whether something is in sight, and not under the bar of the yes.
    const seen = at => at.evaluate(it => { const { left, top, bottom, width } = it.getBoundingClientRect(), hit = document.elementFromPoint(left + width / 2, (top + bottom) / 2); return top >= 0 && bottom <= innerHeight && (it === hit || it.contains(hit)); });
    await openOn(t, { browser, context, origin: address, path: ENTER, ready: "[data-ok-home]" }, async ({ page }) => {
      await page.goto(there);
      const it = parts(page);
      await it.text.waitFor();
      assert.deepEqual([await it.text.inputValue(), await it.mine.count()], [SIX, 0]);
      // Nothing moves under his fingers while he writes. On a phone, in a page that is too short to go down, it is still in sight (tests/give-a-task-browser.test.mjs has a long one).
      const at = () => it.text.evaluate(box => Math.round(box.getBoundingClientRect().top)), was = await at();
      await it.text.fill(SEVEN);
      await it.mine.waitFor();
      if (phone) assert.ok(await seen(it.text)); else assert.ok(Math.abs(await at() - was) < 3);
      // On a computer its row is beside it, and says the same words from the first letter.
      const beside = words => page.locator('[data-key^="changes:"]').filter({ hasText: words });
      if (!phone) await beside("La visita · «Nos vemos a las siete").waitFor();
      // Loaded again at once, before anybody could keep it.
      await page.reload();
      await it.mine.waitFor();
      assert.equal(await it.text.inputValue(), SEVEN);
      await it.subject.fill("La visita del viernes");
      await kept(page);
      await page.goto(`${address}/clientes/`);
      await page.goto(there);
      await it.mine.waitFor();
      assert.deepEqual([await it.subject.inputValue(), await it.text.inputValue()], ["La visita del viernes", SEVEN]);
      assert.deepEqual([await seen(it.mine), await seen(it.press("Volver a las de tu agente")), await seen(it.press("Enviar correo")), await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)], [true, true, true, true]);
      if (!phone) await beside("La visita del viernes · «Nos vemos a las siete").waitFor();
      await picture(page, "1-back");
      assert.equal(await heard(), before, "his agent hears nothing, not even that there is something");
      // Another browser of his, that shows the ones of the agent since before he corrected them.
      await openOn(t, { browser, context, origin: address, path: ENTER, ready: "[data-ok-home]" }, async ({ page: other }) => {
        await other.goto(there);
        const far = parts(other);
        await far.mine.waitFor();
        assert.equal(await far.text.inputValue(), SEVEN);
        // The ones of the agent, and his again: none is lost for pressing.
        await far.press("Volver a las de tu agente").click();
        await far.panel.getByText("Son las palabras de tu agente.").waitFor();
        assert.deepEqual([await far.subject.inputValue(), await far.text.inputValue()], ["La visita", SIX]);
        await picture(other, "2-agent");
        await Promise.all([kept(other), far.press("Volver a las mías").click()]);
        await far.mine.waitFor();
        assert.equal(await far.text.inputValue(), SEVEN);
        await Promise.all([kept(other), far.press("Volver a las de tu agente").click()]);
        await other.reload();
        await far.text.waitFor();
        assert.deepEqual([await far.text.inputValue(), await far.mine.count()], [SIX, 0]);
        // Here he writes eight. In the other window, that shows the ones of the agent, the yes is refused, and his are what is there.
        await Promise.all([kept(page), it.text.fill(EIGHT)]);
        await far.press("Enviar correo").click();
        await far.panel.getByText("Algo ha cambiado desde que lo abriste, y no se ha hecho nada. Esto es lo que hay ahora: míralo antes de decidir.").waitFor();
        assert.deepEqual([await far.text.inputValue(), await far.mine.count(), smtp.received.length], [EIGHT, 1, 0]);
        await picture(other, "3-refused");
      });
      // The portal cannot keep it: it is said before the yes, and it is asked for again.
      await page.route(UNSENT, route => (route.request().method() === "PUT" ? route.fulfill({ status: 503, contentType: "application/json", body: "{}" }) : route.fallback()));
      await it.text.fill(SEVEN);
      const lost = it.panel.getByText("Lo que has escrito no se ha podido guardar. Si sales de aquí, se puede perder.");
      await lost.waitFor();
      assert.deepEqual([await seen(lost), await seen(it.press("Guardar otra vez"))], [true, true]);
      await picture(page, "4-lost");
      await page.unroute(UNSENT);
      await it.press("Guardar otra vez").click();
      await lost.waitFor({ state: "detached" });
      // The yes sends his, once.
      await it.press("Enviar correo").click();
      await it.press("Entendido").waitFor({ timeout: 40_000 });
      assert.deepEqual(smtp.received.map(({ to, text }) => [to, text.replaceAll("\r\n", "\n").trim()]), [["ines@obrador-lumbre.example", SEVEN]]);
    });
  });
});
