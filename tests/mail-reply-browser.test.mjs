// The person reads the full draft inside Inicio, including a recipient different from Reply-To.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { ANSWER, mailAgency, twoQuotes } from "../test-support/mail-agency.mjs";
import { browsers, openOn, wholeIn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS;
for (const { name, launch, context, wide } of browsers().filter(one => one.name.startsWith("chromium"))) {
  test("Marta reads the whole answer on " + name, { skip: !launch, timeout: 100_000 }, async t => {
    const agency = await mailAgency(t, start), { address, prepare, read, list, smtp, send, db } = agency;
    // One that the version before prepared when only the reading was connected: it is still there for a day, and it cannot be sent.
    await send();
    assert.equal((await prepare()).status, 200);
    await send("DELETE");
    await db.run("UPDATE oiksys_proposal_parts SET shown = jsonb_set(shown::jsonb, '{reply,ready}', 'false')::text");
    const browser = await launch();
    t.after(() => browser.close());
    await openOn(t, { browser, context: { ...context, timezoneId: "America/New_York" }, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]", old: !wide }, async ({ page }) => {
      const row = page.locator('[data-key^="changes:"] .ok-row-main'), panel = page.locator(".ok-panel.is-changes");
      await row.press("Enter");
      const reply = panel.locator(".ok-mail-reply");
      await reply.waitFor();
      assert.deepEqual(await reply.locator("bdi").allTextContents(), ["luis@panaderia-sol.example", "Mateo Lino", "marta@tejado.test"]);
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
      // Somebody who says that they are another: it is read before the address, and not in small after it.
      await db.run("UPDATE oiksys_proposal_parts SET shown = jsonb_set(shown::jsonb, '{reply,check}', '\"failed\"')::text");
      await page.goto(address + "/next/");
      await row.press("Enter");
      await reply.waitFor();
      assert.match(await reply.innerText(), /^La firma de este correo no es válida\. .*antes de contestar\./);
      assert.doesNotMatch(await reply.innerText(), /Remitente sin comprobar|La firma no es válida/);
      if (shots) await page.screenshot({ path: `${shots}/forged-${wide ? "desk" : "phone"}.png` });
      await panel.getByRole("button", { name: "Descartar" }).press("Enter");
      await panel.waitFor({ state: "detached" });
      assert.deepEqual(await list(), []);
      await page.goto(address + "/buzon/");
      await page.getByText("Tu buzón solo permite leer", { exact: true }).waitFor();
      if (shots) for (const mode of ["dark", "light"]) {
        await page.evaluate(to => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
        await page.emulateMedia({ colorScheme: mode });
        await page.screenshot({ path: `${shots}/mail-${wide ? 1440 : 390}-${mode}.png`, fullPage: true });
      }
      const connect = page.getByRole("button", { name: "Conectar el envío" });
      assert.ok((await connect.boundingBox()).height >= 44);
      await connect.press("Enter");
      await page.getByText("Puedes enviar desde este buzón").waitFor();
      const [low, high] = await twoQuotes(agency);
      await page.goto(address + "/");
      const field = reply.getByRole("textbox"), corrected = "Hola, Luis.\n\nSí, adelante.\nGracias, Marta.";
      // The company clock, even when Marta is abroad. Open both, then approve only the earlier quote.
      for (const { at, proposal } of [high, low]) {
        const entry = page.locator(`[data-key="changes:${proposal.id}"] .ok-row-main`);
        const when = options => new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", timeStyle: "short", ...options }).format(at);
        // The day as the other lines say it, and not its figures: «hoy, 9:05».
        assert.ok((await entry.textContent()).includes(`, ${when()} · `));
        assert.doesNotMatch(await entry.textContent(), /\d\/\d/);
        await entry.press("Enter");
        const time = reply.locator(`time[datetime="${at.toISOString()}"]`);
        await time.waitFor();
        assert.equal(await time.innerText(), when({ dateStyle: "long" }));
        assert.equal(await field.inputValue(), "Sí, adelante.");
        if (proposal.id === high.proposal.id) {
          await field.press("Escape");
          // Inicio always has one in front: with this one closed, it is the first of the list.
          await page.waitForFunction(() => !new URLSearchParams(location.search).has("abre"));
        }
      }
      await field.fill("Una línea larga con el texto entero. ".repeat(55));
      { const { whole, measured } = await wholeIn(field); assert.deepEqual([whole, measured], [true, !wide], "the whole draft is in the page, also in a browser without field-sizing"); }
      await field.fill(corrected);
      // Inicio reads again by itself after two minutes, and meanwhile the connector says who the agent is. Her words stay in the box, and she is told.
      agency.mine.verified = true;
      await page.evaluate(() => { const { now } = Date; Date.now = () => now() + 121_000; });
      const told_ = panel.getByText("Algo ha cambiado mientras escribías."), size = page.viewportSize();
      await told_.waitFor({ timeout: 20_000 });
      assert.equal(await field.inputValue(), corrected);
      // Beside the yes, so it is in sight also in a low window and with a long answer.
      await field.fill(corrected + "\nOtra línea.".repeat(30));
      if (wide) await page.setViewportSize({ width: 1280, height: 720 });
      await page.evaluate(() => scrollTo(0, 0));
      assert.ok(await told_.evaluate(node => { const { top, bottom, left } = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(left + 4, (top + bottom) / 2)); }), "the notice is in sight");
      if (shots) await page.screenshot({ path: `${shots}/told-${wide ? 1280 : 390}.png` });
      await page.setViewportSize(size);
      await field.fill(corrected);
      const send = panel.getByRole("button", { name: "Enviar respuesta" });
      assert.ok((await send.boundingBox()).height >= 44);
      assert.deepEqual(smtp.received, []);
      if (shots) for (const [width, height] of wide ? [[3440, 1409], [1280, 720], [1440, 900]] : [[390, 844]]) {
        await page.setViewportSize({ width, height });
        for (const mode of ["dark", "light"]) {
          await page.evaluate(to => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
          await page.emulateMedia({ colorScheme: mode });
          await page.screenshot({ path: `${shots}/reply-${width}-${mode}.png` });
        }
        assert.ok(await reply.evaluate(element => element.scrollWidth <= element.clientWidth));
      }
      smtp.cut = !wide;
      // Straight from the text no key sends it (work-controls.js, goingOn). With Tab, or with the pointer, the button is the next thing.
      await field.press("Tab");
      // What is read over the yes has just changed by itself: for a moment the button takes no press, and keeps the focus (press-after-a-change.test.mjs).
      await page.waitForFunction(() => document.activeElement.matches(".ok-change-foot .is-primary:not([aria-disabled])"));
      await send.press("Enter");
      if (wide) {
        await panel.getByRole("button", { name: "Deshacer" }).press("Enter");
        assert.equal(await field.inputValue(), corrected);
        assert.equal(await reply.locator("time").getAttribute("datetime"), low.at.toISOString());
        assert.deepEqual(smtp.received, []);
        await send.press("Enter");
      }
      await panel.getByText(wide ? /ha aceptado la respuesta/ : /No sabemos si salió/).waitFor();
      assert.deepEqual(smtp.received.map(one => one.text), [corrected]);
      assert.match(smtp.received[0].headers, /In-Reply-To: <low@post\.example>/);
      // Another answer to that letter: she reads that there is one before the yes, and an emoji of several is in front of her as it will leave.
      const letter = (await read()).find(one => one.written_outside.text.includes("Son 100 euros")), family = "Otra vez sí 👩\u200d👩\u200d👧";
      assert.match(letter.note, wide ? /^Ya se respondió desde OikSys/ : /^Puede que ya se respondiera/);
      assert.equal((await prepare({ ref: letter.id, text: family })).body.answered, true);
      const again = (await list()).find(one => one.state === "prepared" && one.parts[0].reply.answered);
      await page.goto(address + "/");
      await page.locator(`[data-key="changes:${again.id}"] .ok-row-main`).press("Enter");
      const told = reply.getByText(wide ? /^Ya respondiste a este mensaje el .+ Si envías esta, recibirá dos\.$/ : /^Puede que ya respondieras a este mensaje el .+ No sabemos si salió\./);
      await told.waitFor();
      assert.equal(await field.inputValue(), family);
      assert.ok((await told.boundingBox()).y < (await field.boundingBox()).y, "before the words and the yes");
      if (shots) for (const mode of ["dark", "light"]) {
        await page.evaluate(to => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
        await page.emulateMedia({ colorScheme: mode });
        await page.screenshot({ path: `${shots}/again-${wide ? 1440 : 390}-${mode}.png` });
      }
      // What she reads when a colleague connected her address. The way out says it (tests/mail.test.mjs), here only how it looks.
      await page.route("**/api/buzon/_key/me", async route => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...await response.json(), state: "not_connected", taken: { address: "marta@tejado.test", by: "person" } } });
      });
      await page.goto(address + "/buzon/");
      const warned = page.getByText(/^Otra persona de la empresa ha conectado marta@tejado\.test en OikSys/);
      await warned.waitFor();
      assert.ok((await warned.boundingBox()).y < (await page.getByText("No está conectado.").boundingBox()).y);
      if (shots) await page.screenshot({ path: `${shots}/taken-${wide ? 1440 : 390}.png` });
    });
  });
}
