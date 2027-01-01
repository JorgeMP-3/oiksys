// Two people write in the same client at once: one saves and confirms with one press while the texts of the other arrive. What is
// new from somebody else never takes the place of the button that a person is about to press, and on a phone the search is there too.
// Each engine and size has its own company, just installed. Without a browser: tests/clients-context.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { justInstalled } from "../test-support/just-installed.mjs";
import { apiOf, browsers, openOn } from "../test-support/work-browser.mjs";

const OFFICE = "La oficina", BOTH = "Guardar y confirmar", LATER = "Guardar sin confirmar", ALL = [["clientes", "leer"], ["context", "leer"], ["context", "editar"], ["context", "confirmar"]];
const start = await justInstalled({ after });

for (const { name, launch, context } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  const phone = name.endsWith("phone");
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());

  test("he saves and confirms with one press while hers arrive, and nothing of hers comes under his finger", { timeout: 110_000 }, async (t) => {
    const company = await start();
    t.after(company.close);
    const other = await browser.newContext(context), herPage = await other.newPage(), asOwner = apiOf(herPage), ok = async (sent) => { const got = await sent; assert.ok(got.status < 300, JSON.stringify(got)); return got.body; };
    t.after(() => other.close());
    herPage.setDefaultTimeout(20_000);
    await herPage.goto(company.address + "/__entrar?quien=dueno");
    const { id: office } = await ok(asOwner("/api/admin/client-registry", "POST", { name: OFFICE })), address = `${company.address}/next/clientes/?cliente=${office}`, at = `/api/bff/v1/clients/${office}/context`;
    const whoIs = async (asks) => (await ok(asks("/auth/session"))).user.id;
    const may = async (who, actions, clients = [office]) => ok(asOwner("/api/admin/permisos", "PUT", { version: (await ok(asOwner("/api/admin/permisos"))).version, changes: actions.map(([app, action]) => ({ kind: "persona", user_id: who, app, action, clients })) }));
    const own = await whoIs(asOwner);
    await may(own, ALL);
    /** Hers, from another place. The first one is as if she had pressed «Guardar sin confirmar». */
    const writes = async (title, text = "Se apunta en la libreta de la entrada, con la hora a la que se va a devolver.") => { const id = randomUUID(); await ok(asOwner(`${at}/${id}`, "PUT", { version: 0, title, text })); return id; };
    const confirms = (id) => ok(asOwner(`${at}/${id}/confirm`, "POST", { version: 1 }));

    await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: ".ok-list-area" }, async ({ page: hisPage, api }) => {
      const me = await whoIs(api);
      const parts = (page) => { const known = page.locator('[data-block="context"]'), form = known.locator(".ok-known-new"); return { known, form, texts: known.locator(".ok-known"), one: (title) => known.locator(".ok-known", { hasText: title }), done: page.locator(".ok-done"), press: (label, on = form) => on.getByRole("button", { name: label, exact: true }) }; };
      const his = parts(hisPage), hers = parts(herPage);
      const write = async ({ known, form }, title, text) => {
        await known.getByRole("button", { name: "Apuntar algo" }).click();
        await form.locator("input").fill(title);
        await form.locator("textarea").fill(text);
      };
      const actions = async () => (await his.form.getByRole("button").allInnerTexts()).map(label => label.replace(/\s+Esc$/, ""));
      /** He comes back to the page, and it reads what the others have done. */
      const reads = async () => { const read = hisPage.waitForResponse((answer) => answer.url().endsWith(at)); await hisPage.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await read; };
      /** What a finger would press: where a button is, and whether that place is still of the same one. */
      const place = async (button) => { const { x, y, width, height } = await button.boundingBox(); return { x: x + width / 2, y: y + height / 2 }; };
      const under = ({ x, y }) => hisPage.evaluate(([x, y]) => { const one = document.elementFromPoint(x, y)?.closest("button"); return one && (one.getAttribute("aria-label") ?? one.innerText.trim()); }, [x, y]);
      const names = async () => (await ok(api(at))).texts.map(({ title, written_by: by, confirmed }) => [title, by.id === me, confirmed && confirmed.by.id === me]);

      // Without the permission to confirm there is one button, as always.
      await may(me, ALL.slice(0, 3));
      await hisPage.goto(address);
      await write(his, "Cómo se piden las vacaciones", "Se piden a Jorge, antes del día 20 del mes de antes.");
      assert.deepEqual(await actions(), ["Guardar", "Dejarlo", "Descartar"]);
      await may(me, ALL);
      await hisPage.reload();
      await his.press(BOTH).waitFor();
      assert.deepEqual(await actions(), [BOTH, LATER, "Dejarlo", "Descartar"], "what was half written is there, and nothing is known yet of the office");

      // Both at the same moment, each from their page. The first thing of the client, and one press.
      await herPage.goto(address);
      await write(hers, "Cómo se reserva la furgoneta", "Te apuntas en la libreta de la entrada.");
      await Promise.all([his.press(BOTH).click(), hers.press(BOTH).click()]);
      for (const [who, title] of [[his, "Cómo se piden las vacaciones"], [hers, "Cómo se reserva la furgoneta"]]) {
        await who.one(title).getByText("Lo confirmaste hoy", { exact: true }).waitFor();
        assert.match((await who.done.innerText()).replace(/\s+/g, " "), new RegExp(`^Guardado y confirmado ${title}`));
      }
      assert.deepEqual((await names()).sort(), [["Cómo se piden las vacaciones", true, true], ["Cómo se reserva la furgoneta", false, false]]);

      // He is writing, and two of hers come: his button stays where his finger is.
      await write(his, "La impresora grande se para", "Abre el lado izquierdo, tira de la palanca verde y ciérralo.");
      await his.press(BOTH).scrollIntoViewIfNeeded();
      const button = await place(his.press(BOTH)), first = await writes("Dónde aparca una visita");
      await writes("Qué llevar a una primera visita");
      await reads();
      await his.one("Qué llevar a una primera visita").waitFor();
      assert.equal(await under(button), BOTH);
      const now = await place(his.press(BOTH));
      assert.ok(Math.abs(now.y - button.y) < 2, `it has moved ${now.y - button.y} px`);

      // He leaves his for later. One of hers was written before it, and he had not seen it: it goes after, and his own button does not move.
      const early = await writes("Quién abre los sábados");
      await his.press(LATER).click();
      const mine = his.one("La impresora grande se para"), confirm = mine.getByRole("button", { name: /^Confirmar/ });
      await mine.getByText("Lo escribiste hoy").waitFor();
      await his.one("Quién abre los sábados").waitFor();
      const order = await his.texts.locator("h4").allInnerTexts();
      assert.ok(order.indexOf("Quién abre los sábados") > order.indexOf("La impresora grande se para"), order.join(", "));
      if (!phone) await confirm.hover(); else await confirm.scrollIntoViewIfNeeded();
      const his_ = await place(confirm);
      assert.equal(await under(his_), "Confirmar: La impresora grande se para");
      // She confirms two of hers. Neither change should move the button in sight.
      await confirms(first); await confirms(early);
      await reads();
      await his.one("Dónde aparca una visita").getByText(/^Lo confirmó Lucía/).waitFor();
      assert.equal(await under(his_), "Confirmar: La impresora grande se para");
      await hisPage.mouse.click(his_.x, his_.y);
      await mine.getByText("Lo confirmaste hoy", { exact: true }).waitFor();
      assert.equal((await names()).filter(([, , is]) => is).length, 2, "only his own");

      // The second half does not arrive: it is saved, it says so, and its button is there.
      await hisPage.route("**/confirm", (route) => route.abort());
      await write(his, "Dónde está la segunda llave", "En el cajón de debajo del botiquín.");
      await his.press(BOTH).click();
      const last = his.one("Dónde está la segunda llave");
      await last.getByText("No se sabe si se ha confirmado. Puedes pulsar otra vez.").waitFor();
      assert.match((await last.innerText()).replace(/\s+/g, " "), /Lo escribiste hoy, falta confirmarlo.* Puedes pulsar otra vez\. Confirmar$/);
      assert.match(await his.done.innerText(), /^Guardado\s/);
      await hisPage.unroute("**/confirm");
      await last.getByRole("button", { name: /^Confirmar/ }).click();
      await last.getByText("Lo confirmaste hoy", { exact: true }).waitFor();

      // Changing one that is there: the same two, and one press.
      await his.known.getByRole("button", { name: "Más acciones: Dónde está la segunda llave" }).scrollIntoViewIfNeeded();
      await hisPage.waitForTimeout(200);
      await his.known.getByRole("button", { name: "Más acciones: Dónde está la segunda llave" }).click();
      await hisPage.getByRole("menuitem", { name: "Cambiar", exact: true }).or(hisPage.locator(".ok-choices-list").getByRole("button", { name: "Cambiar", exact: true })).filter({ visible: true }).click();
      const ask = hisPage.locator(".ok-ask");
      await ask.locator("textarea").fill("En el cajón de arriba, con una cinta roja.");
      assert.deepEqual((await ask.locator(".ok-ask-end").getByRole("button").allInnerTexts()), phone ? ["Cerrar", BOTH, LATER] : [BOTH, LATER]);
      const boxes = await Promise.all([BOTH, LATER].map((label) => his.press(label, ask).boundingBox())), { width } = hisPage.viewportSize();
      for (const { x, width: wide, height } of boxes) assert.ok(x >= 0 && x + wide <= width && (!phone || height >= 44), "they fit, and have the place of a finger");
      await his.press(BOTH, ask).click();
      await ask.waitFor({ state: "detached" });
      await last.getByText("con una cinta roja").waitFor();
      await last.getByText("Lo confirmaste hoy", { exact: true }).waitFor();
      assert.equal(await last.getByText("Lo último confirmado").count(), 0);

      // The search is in the top bar on a computer and the bottom bar on a phone.
      const search = hisPage.locator(phone ? ".ok-bar .ok-search-open" : ".ok-topbar .ok-search-open").filter({ visible: true });
      const { y, width: wide, height, x } = await search.boundingBox();
      const bottom = hisPage.viewportSize().height, inBar = phone ? y + height >= bottom - 80 && wide >= 44 && height >= 44 : y < 80;
      assert.ok(inBar && x >= 0 && x + wide <= width && y >= 0 && y + height <= bottom, JSON.stringify({ x, y, wide, height }));
      await search.click();
      await hisPage.keyboard.type("cinta roja");
      await hisPage.locator(".ok-search-layer, .ok-search-panel").filter({ visible: true }).getByText("Dónde está la segunda llave").first().waitFor();
    });
  });
});
