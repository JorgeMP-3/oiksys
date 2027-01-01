// A press for the letter that was on the screen is not a yes to what came by itself to its place (oiksys-proposals-v1.md, «Changing it and taking it back»): the same one, that an agent changed;
// the next one, when it took that one back; or the same words of its person, for somebody else. With the mouse, two quick presses, the key and the finger. OIKSYS_EACH=1 tries every moment apart.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { LIST, OTHER, WRITE, writingAgency } from "../test-support/mail-agency.mjs";
import { browsers, homeReady } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), chromium = browsers().filter(({ name }) => name.startsWith("chromium")), computer = chromium.find(({ wide }) => wide), phone = chromium.find(({ wide }) => !wide), shots = process.env.OIKSYS_SHOTS;
const MOMENTS = [50, 200, 600], each = process.env.OIKSYS_EACH ? MOMENTS.map(one => [one]) : [MOMENTS], good = ({ status, body }) => { assert.equal(status, 200, JSON.stringify(body)); return body; };
const WAYS = { mouse: (page, { x, y }) => page.mouse.click(x, y), double: (page, { x, y }) => page.mouse.dblclick(x, y, { delay: 25 }), key: page => page.keyboard.press("Enter"), finger: (page, { x, y }) => page.touchscreen.tap(x, y) };
const CASES = {
  changed: { said: "Tu agente lo ha cambiado. Léelo otra vez antes de decir que sí." },
  "taken back": { said: "Esto es otra cosa: lo que leías ya no está. Léelo antes de decir que sí.", next: true },
  "for somebody else, under the words of its person": { said: "Tu agente lo ha cambiado. Aquí siguen tus palabras", own: true, ways: ["mouse", "key"] },
  "for somebody else after an undo": { said: "Tu agente lo ha cambiado. Aquí siguen tus palabras", own: true, undo: true, ways: ["mouse", "finger"] },
};

for (const [what, { said, next = false, own: corrects = false, undo = false, ways = Object.keys(WAYS) }] of Object.entries(CASES))
  test(`what waits is ${what}, while its person goes to press: that press sends nothing, and one after reading sends what is on the screen, once`, { skip: !computer?.launch, timeout: each.length * 110_000 }, async t => {
    const { address, member, mine, ask, withdraw, send, list, contact } = await writingAgency(t, start), browser = await computer.launch();
    t.after(() => browser.close());
    good(await send());
    await contact(OTHER, "Nora Prado", "nora@hotel-ribera.example");
    const write = async (text, { replaces, to = "Inés" } = {}) => good(await ask(mine, { operation: WRITE, input: { to, subject: "La oferta", text }, ...(replaces ? { replaces } : {}) })).id;
    let n = 0;
    for (const way of ways) for (const moments of each) {
      const own = await browser.newContext((way === "finger" ? phone : computer).context), page = await own.newPage(), posts = [], about = `${what}, ${way}, ${moments}`;
      const OLD = `Inés, son 30 euros (${++n}).`, NEW = `Inés, son 90 euros (${n}).`, HIS = `Inés, son 60 euros (${n}).`, old = await write(OLD), other = next ? await write(NEW) : old;
      await page.clock.install();
      await page.goto(`${address}/__entrar?quien=empleado`);
      await homeReady(page);
      const panel = page.locator(".ok-panel.is-changes"), yes = panel.getByRole("button", { name: "Enviar correo" }), text = panel.getByLabel("Tu correo"), open = id => page.locator(`[data-key="changes:${id}"] .ok-row-main`).press("Enter");
      const stateNow = async () => (await list()).find(({ id }) => id === other).state;
      await open(old);
      await yes.waitFor();
      assert.equal(await text.inputValue(), OLD);
      if (corrects) { await text.fill(HIS); await page.waitForTimeout(900); }
      if (undo) { await yes.click(); await panel.getByRole("button", { name: "Deshacer" }).click(); await yes.waitFor(); await page.waitForTimeout(300); }
      // With the key as a person does it: leaving the box with the tabulator, and not by code, that would leave the page believing that they still write.
      if (way === "key") { await text.click(); for (let i = 0; i < 4 && !await yes.evaluate(one => one === document.activeElement); i++) await page.keyboard.press("Tab"); }
      await yes.scrollIntoViewIfNeeded();
      const box = await yes.boundingBox(), place = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.evaluate(was => { const told = () => { const now = document.querySelector(".ok-panel.is-changes"); return [now?.querySelector(".ok-panel-title")?.innerText, now?.querySelector("textarea:not(.is-line)")?.value].join("\n"); }, before = told(); window.came = new Promise(done => { const look = () => (told() === before ? requestAnimationFrame(look) : done(performance.now())); look(); }); });
      page.on("request", request => { if (request.method() === "POST" && new URL(request.url()).pathname === LIST) posts.push(request.postDataJSON()); });
      if (next) good(await withdraw(mine, old)); else await write(NEW, { replaces: old, ...(corrects ? { to: "Nora Prado" } : {}) });
      // The list is read again by itself, every two minutes.
      await page.clock.fastForward(121_000);
      for (const moment of moments) {
        await page.evaluate(async ms => { const since = await window.came; await new Promise(done => { setTimeout(done, Math.max(0, ms - (performance.now() - since))); }); }, moment);
        await WAYS[way](page, place);
      }
      await page.waitForTimeout(300);
      assert.deepEqual([posts, await stateNow()], [[], "prepared"], about);
      // On a phone the list comes back when what was open goes, and the other one is opened from it.
      const back = way === "finger" && next;
      if (back && !await yes.isVisible()) await open(other);
      await yes.waitFor();
      if (!back) assert.ok((await panel.innerText()).includes(said), about + "\n" + await panel.innerText());
      if (shots) for (const width of way === "finger" ? [390, 360] : [1440]) { await page.setViewportSize({ width, height: 800 }); await page.screenshot({ path: `${shots}/${what.replace(/\W+/g, "-")}-${way}-${width}.png` }); }
      // After reading. Until then it is shown as a button that takes no press, and Playwright waits for it as a person does.
      const answered = page.waitForResponse(answer => answer.request().method() === "POST" && new URL(answer.url()).pathname === LIST);
      await yes.click();
      await answered;
      await page.waitForTimeout(200);
      assert.deepEqual([posts.map(({ id, decision, text: sent }) => [id, decision, sent]), await stateNow()], [[[other, "approve", corrects ? HIS : NEW]], "approved"], about);
      await own.close();
      good(await member.api(LIST, "POST", { id: other, decision: "undo" }));
      good(await withdraw(mine, other));
      for (const { id, state } of await list()) if (state === "ended") good(await member.api(LIST, "POST", { id, decision: "read" }));
    }
  });
