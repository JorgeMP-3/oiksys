// Mateo reads in Inicio who a new letter goes to and who says so, corrects it and sends it. In the windows of a computer.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { BAKERY, writingAgency } from "../test-support/mail-agency.mjs";
import { browsers, openOn, wholeIn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS, SIZES = [[3440, 1409], [1440, 900], [1280, 720]];
const chromium = browsers().find(({ name, wide }) => name.startsWith("chromium") && wide) ?? browsers()[0];
test("a new letter says the whole address and who it is, and leaves with the subject and the words of its person", { skip: !chromium.launch, timeout: 100_000 }, async t => {
  const agency = await writingAgency(t, start), { address, write, read, send, smtp, waiting, contact, ines, letHome, home, mine } = agency, plain = text => text.replace(/\s+/g, " ").trim();
  await letHome();
  await send();
  await contact(BAKERY, "Rosa Prado", "rosa@obrador-lumbre.example");
  assert.equal((await write()).status, 200);
  const first = await waiting();
  assert.equal((await write({ subject: "El cartel de Reyes", text: "Hola, Inés:\n\nEl cartel de Reyes está listo. ¿Lo quieres ver antes del lunes?" })).status, 200);
  const [{ id: ref }] = await read();
  assert.equal((await write({ to: undefined, ref, subject: "Una visita", text: "Hola, Luis:\n\n¿Podemos pasar el jueves?" })).status, 200);
  const stranger = await waiting();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  await openOn(t, { browser, context: chromium.context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page }) => {
    const panel = page.locator(".ok-panel.is-changes"), row = id => page.locator(`[data-key="changes:${id}"] .ok-row-main`), rows = page.locator('[data-key^="changes:"] .ok-row-main');
    const picture = async name => {
      if (shots) for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        for (const mode of ["dark", "light"]) {
          await page.evaluate(to => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
          await page.emulateMedia({ colorScheme: mode });
          await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png` });
        }
      }
    };
    await rows.first().waitFor();
    const said = (await rows.allTextContents()).join("\n");
    // And their agent is told those two with the same words that are on the screen.
    const told = (await home(mine)).body.waits.filter(({ title }) => title.startsWith("Correo para"));
    assert.equal(told.length, 2);
    for (const { title, says, url } of told) { const shown = plain(await page.locator(`[data-key="${new URL(url, address).searchParams.get("abre")}"] .ok-row-main`).innerText()); assert.ok(shown.includes(plain(title)) && shown.includes(plain(says)), shown); }
    // Two for Inés are told apart without opening them, and a stranger is only their address.
    for (const words of ["Correo para Inés Lumbre, de Obrador Lumbre", "Fotos del obrador · «Las fotos del obrador son el…»", "El cartel de Reyes · «El cartel de Reyes está", "Correo para luis@panaderia-sol.example"]) assert.ok(said.includes(words), words + "\n" + said);
    await row(stranger.id).press("Enter");
    await panel.getByText("No está en la ficha de ningún cliente que veas.").waitFor();
    assert.match(await panel.innerText(), /luis@panaderia-sol\.example[\s\S]*Te escribió como «Luis Ferrer» el [\s\S]*Remitente sin comprobar/);
    await picture("stranger");
    await row(first.id).press("Enter");
    await panel.getByText("ines@obrador-lumbre.example").waitFor();
    assert.match(await panel.innerText(), /ines@obrador-lumbre\.example\s+Encargada, en la ficha de Obrador Lumbre/);
    assert.deepEqual(await panel.getByLabel("Asunto").inputValue(), "Fotos del obrador");
    await picture("contact");
    const subject = panel.getByLabel("Asunto"), text = panel.getByLabel("Tu correo"), whole = () => subject.evaluate(box => box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth);
    // The longest subject is all in sight in every window, Enter in it does nothing, and what is pasted in two lines is one.
    const LONG = "Presupuesto de la campaña de Reyes: ".repeat(5).slice(0, 180) + "4.000 euros y no 400";
    await subject.fill(LONG);
    for (const [width, height] of [...SIZES, [390, 844]]) { await page.setViewportSize({ width, height }); assert.ok(await whole(), `${width}: the end of the subject is out of sight`); }
    await picture("long");
    // The same in a browser that does not make a box as high as its text, with a long letter too.
    await openOn(t, { browser, context: chromium.context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]", old: true }, async ({ page: other }) => {
      await other.goto(`${address}/next/?abre=changes%3A${first.id}`);
      const boxes = [other.getByLabel("Asunto"), other.getByLabel("Tu correo")], check = async what => { for (const box of boxes) { const { whole, measured } = await wholeIn(box); assert.deepEqual([whole, measured], [true, true], what); } };
      await boxes[0].waitFor();
      await check("opened");
      await boxes[0].fill(LONG); await boxes[1].fill("Una línea de la carta. ".repeat(80).trim());
      for (const [width, height] of [...SIZES, [390, 844]]) {
        await other.setViewportSize({ width, height });
        // The resize observer sees the new width on one frame and wholeBox measures the text on the next.
        await other.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        await check(`${width}, without field-sizing`);
        if (shots) await other.screenshot({ path: `${shots}/letter-old-${width}.png` });
      }
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    // A letter of six lines is read whole over its yes. A longer one goes on under it, and its edge says so until its end is in sight.
    const under = () => text.evaluate(box => Math.round(box.getBoundingClientRect().bottom - document.querySelector(".ok-change-foot").getBoundingClientRect().top)), shade = () => page.locator(".ok-change-foot").evaluate(foot => Number(getComputedStyle(foot, "::before").opacity));
    await subject.fill("Las fotos del obrador");
    await text.fill("Hola, Inés:\n\nLas fotos del obrador ya están reveladas. Te las enseñamos el jueves 7 de enero.\n\nAntes de subir nada a la web, dinos cuáles quieres que aparezcan.\n\nPerdona la confusión de ayer.\n\nUn saludo,\nAgencia Tejado");
    await picture("six-lines");
    await page.setViewportSize({ width: 1440, height: 900 });
    assert.ok(await under() <= 0, "the end of the letter is under its yes");
    assert.equal(await shade(), 0);
    await text.fill("Una línea de la carta. ".repeat(80).trim());
    assert.ok(await under() > 0);
    assert.equal(await shade(), 1, "nothing says that the letter goes on");
    await picture("goes-on");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator(".ok-lead.is-whole").evaluate(lead => lead.scrollTo(0, lead.scrollHeight));
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".ok-change-foot"), "::before").opacity === "0");
    assert.ok(await under() <= 0);
    await subject.press("Enter");
    await subject.fill("Fotos: viernes 8\na las diez");
    assert.deepEqual([await subject.inputValue(), smtp.received.length], ["Fotos: viernes 8 a las diez", 0]);
    await text.fill("Hola, Inés.\n\nVamos el viernes 8 a las diez.");
    // The role of the contact changes while he writes, and the page reads again by itself: his words stay, and it is said.
    await contact(BAKERY, "Inés Lumbre", "ines@obrador-lumbre.example", { id: ines, version: 1, role: "Gerente" });
    await page.evaluate(() => { const { now } = Date; Date.now = () => now() + 121_000; });
    const changed = panel.getByText("Algo ha cambiado mientras escribías.");
    await changed.waitFor({ timeout: 20_000 });
    assert.ok(await changed.evaluate(node => { const { top, bottom, left } = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(left + 4, (top + bottom) / 2)); }), "the notice is in sight");
    await panel.getByText("Gerente, en la ficha de Obrador Lumbre").waitFor();
    assert.deepEqual([await subject.inputValue(), await text.inputValue()], ["Fotos: viernes 8 a las diez", "Hola, Inés.\n\nVamos el viernes 8 a las diez."]);
    await picture("kept");
    await text.focus();
    // From the words to the button with Tab: Enter while somebody is still writing is no yes (goingOn, work-controls.js).
    await page.keyboard.press("Tab");
    assert.ok(await panel.getByRole("button", { name: "Enviar correo" }).evaluate(button => button === document.activeElement));
    // It has just changed by itself, so for a moment the button takes no press, and keeps the focus (press-after-a-change.test.mjs).
    await page.waitForFunction(() => document.activeElement.matches(".ok-change-foot .is-primary:not([aria-disabled])"));
    await page.keyboard.press("Enter");
    await panel.getByText("Tu servidor de correo ha aceptado el correo.").waitFor({ timeout: 20_000 });
    assert.deepEqual([smtp.received.length, smtp.received[0].to, smtp.received[0].text], [1, "ines@obrador-lumbre.example", "Hola, Inés.\n\nVamos el viernes 8 a las diez."]);
    // The agent prepares the same one again: before the yes it is said that one already went to that address.
    assert.equal((await write()).body.repeated, true);
    const again = await waiting();
    await page.goto(`${address}/next/?abre=changes%3A${again.id}`);
    await panel.getByText(/Un correo igual ya salió hacia esta dirección el .+\. Si envías este, recibirá dos\./).waitFor();
    await picture("repeated");
    await panel.getByRole("button", { name: "Descartar" }).press("Enter");
    await panel.getByText("Un correo igual ya salió").waitFor({ state: "detached" });
    // The contact changes while the other one waits.
    await contact(BAKERY, "Inés Lumbre", "nueva@obrador-lumbre.example", { id: ines, version: 2 });
    await page.reload();
    await page.locator('[data-key^="changes:"] .ok-row-main', { hasText: "El cartel de Reyes" }).press("Enter");
    await panel.getByText("Los datos de Inés Lumbre han cambiado en la ficha de Obrador Lumbre").waitFor();
    assert.match(await panel.innerText(), /ines@obrador-lumbre\.example\s+Su dirección cuando se preparó/);
    assert.equal(await panel.getByRole("button", { name: "Enviar correo" }).count(), 0);
    await picture("changed");
    await panel.getByRole("button", { name: "Descartar" }).press("Enter");
    await panel.getByText("Los datos de Inés").waitFor({ state: "detached" });
  });
});
