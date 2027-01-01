// A message for a program of outside, in Inicio: where it goes and the words, the warning when they call everybody, the seconds to take it back, and
// what became of it. The company is the one of tests/outside-mcp.test.mjs, with the real way out and an invented program.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithChat, talking } from "../test-support/company-with-chat.mjs";
import { browsers, openOn, wholeIn } from "../test-support/work-browser.mjs";

const start = await companyWithChat({ after });
for (const { name, launch, context, wide } of browsers().filter((one) => one.name.startsWith("chromium"))) {
  test("a message is read, corrected and sent once on " + name, { skip: !launch, timeout: 100_000 }, async (t) => {
    const company = await talking(t, start), { address, chat, mine, prepare } = company, said = () => chat.messages.map(({ channel, user, text }) => [channel, user, text]);
    chat.channels[0].name = "Obrador <b>Lumbre</b> «Enviado»";
    assert.equal((await prepare(mine, chat.channels[0].name, "El cartel está mañana")).status, 200);
    const before = said().length, browser = await launch();
    t.after(() => browser.close());
    await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]", old: !wide }, async ({ page }) => {
      const panel = page.locator(".ok-panel.is-changes"), field = panel.getByRole("textbox", { name: "Tu mensaje" }), button = (label) => panel.getByRole("button", { name: label, exact: true });
      const open = async () => { const row = page.locator('[data-key^="changes:"] .ok-row-main').first(); await row.press("Enter"); await panel.waitFor(); };
      await open();
      if (wide) assert.equal((await page.locator('[data-key^="changes:"] .ok-row-context').first().innerText()).trim(), "«El cartel está mañana» · Canales");
      // The name of the place is of whoever wrote it there: inside the quotes of the page, and never as markup or as another sentence.
      assert.equal(await panel.locator("#ok-panel-title").textContent(), "Mensaje para «Obrador <b>Lumbre</b> 'Enviado'»");
      assert.deepEqual(await panel.locator("section bdi").allTextContents(), ["marta", "Obrador <b>Lumbre</b> «Enviado»"]);
      assert.match(await panel.innerText(), /En Canales, con tu cuenta marta[\s\S]*Canal Obrador/);
      assert.equal(await field.inputValue(), "El cartel está mañana");
      // The words call everybody only while they do, and the button says so. What is written stays, and so does the place in it.
      const warned = panel.getByRole("alert");
      assert.equal(await warned.count(), 0);
      await field.press("Control+Home");
      await page.keyboard.type("@Canal ");
      await warned.waitFor();
      assert.match(await warned.innerText(), /^«@canal» avisa a todas las personas de «Obrador/);
      assert.deepEqual([await button("Enviar mensaje").count(), await button("Enviar y avisar a todo el mundo").count()], [0, 1]);
      await page.keyboard.type("hola. ");
      assert.equal(await field.inputValue(), "@Canal hola. El cartel está mañana");
      assert.ok(await warned.evaluate((node) => { const { top, bottom } = node.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), "the warning is in sight, next to the yes");
      if (wide) {
        await page.setViewportSize({ width: 1280, height: 720 });
        const under = async () => (await field.boundingBox()).y + (await field.boundingBox()).height - (await panel.locator("footer").boundingBox()).y;
        assert.ok(await under() <= 0, "in a low window the words are in sight with their yes, and not under it");
        await page.setViewportSize(context.viewport);
      }
      await field.fill("El cartel está mañana. ".repeat(80).trim());
      { const { whole, measured } = await wholeIn(field); assert.deepEqual([whole, measured], [true, !wide], "all of it is in sight, also in a browser without field-sizing"); }
      await field.fill("El cartel está mañana a las 10");
      // Straight from the text no key sends it (work-controls.js, goingOn). With Tab, or with the pointer, the button is the next thing.
      await field.press("Tab");
      await warned.waitFor({ state: "detached" });
      const send = button("Enviar mensaje");
      // Something else of it is another when they say yes: nothing leaves, and their words are still in the box.
      mine.verified = true;
      await send.click();
      await panel.getByText(/^Algo ha cambiado desde que lo abriste/).waitFor();
      assert.deepEqual([await field.inputValue(), said().length], ["El cartel está mañana a las 10", before]);
      await field.press("Tab");
      assert.ok((await send.boundingBox()).height >= 44);
      assert.ok(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth));
      // What it is has just changed, so for a moment the button takes no press, and keeps the focus (press-after-a-change.test.mjs).
      await page.waitForFunction(() => document.activeElement.matches(".ok-change-foot .is-primary:not([aria-disabled])"));
      await send.press("Enter");
      await button("Deshacer").press("Enter");
      assert.equal(await field.inputValue(), "El cartel está mañana a las 10");
      assert.equal(said().length, before, "taken back, nothing has left");
      if (!wide) chat.faults = { slack_send_message: "cut" };
      await field.fill("@todos El cartel está mañana a las 10");
      await field.press("Tab");
      await button("Enviar y avisar a todo el mundo").press("Enter");
      await panel.getByText(wide ? "Enviado. Ya está en Canales." : /^No sabemos si salió\. No se volverá a enviar\. Compruébalo en Canales\./).waitFor({ timeout: 30_000 });
      assert.deepEqual(said().slice(before), [["C01", "marta", "@todos El cartel está mañana a las 10"]]);
      assert.equal(await panel.locator(".ok-panel-text", { hasText: "@todos El cartel" }).count(), 1, "what was sent is still there to be read");
    });
  });
}
