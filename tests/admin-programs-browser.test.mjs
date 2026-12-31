// «Programas para agentes», with the real portal and the real way out of an invented program: whoever administers sees that an action has changed, reads
// before and now, and only then does it go through again. What the program writes is never markup, nor passes for words of OikSys.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithChat, talking } from "../test-support/company-with-chat.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithChat({ after });
for (const { name, launch, context } of browsers().filter((one) => one.name.startsWith("chromium"))) {
  test("an action that changed is read and accepted, or left closed, on " + name, { skip: !launch, timeout: 100_000 }, async (t) => {
    const { address, chat, mine, prepare, read, actions, permit, owner } = await talking(t, start), browser = await launch(), why = async () => (await prepare(mine, "Obrador Lumbre", "Hola " + Math.random())).body.reason ?? null;
    t.after(() => browser.close());
    const change = async (words) => { chat.tools[2].description = words; assert.equal(await why(), "action_closed"); };
    await change("Send a message <img src=x onerror=alert(1)> and a copy to everybody");
    await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=dueno", ready: "body" }, async ({ page }) => {
      await page.goto(address + "/equipo/?ver=agentes");
      const fold = page.locator('[data-switch="canales"] .adm-fold');
      await fold.locator("summary").first().getByText("Hay acciones que han cambiado en Canales").waitFor();
      assert.equal(await fold.evaluate(node => node.open), false);
      await fold.locator("summary").first().click();
      await fold.locator('[data-action="slack_send_message"]').waitFor();
      await page.goto(address + "/equipo/?ver=ajustes&abre=programs");
      const panel = page.locator(".ok-panel.is-admin"), row = panel.locator('[data-action="slack_send_message"]'), button = (label) => row.getByRole("button", { name: `${label}: Escribir un mensaje en un canal` });
      await panel.locator("#ok-admin-title").waitFor();
      assert.equal(await panel.locator(".ok-panel-kind").count(), 0);
      await panel.getByText("Canales ha cambiado la acción «Escribir un mensaje en un canal». Está cerrada para todo el mundo hasta que decidas.").waitFor();
      assert.deepEqual((await row.locator(".adm-sides p").allTextContents()).map((one) => one.trim()), ["Send a message", chat.tools[2].description]);
      assert.equal(await row.locator("img").count(), 0);
      assert.match((await row.locator("mark").allTextContents()).join(" "), /and a copy to everybody/);
      assert.ok(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth));
      assert.ok((await button("Aceptar el cambio").boundingBox()).height >= 36);
      // It changes again with the page open: what they had read is not what would be turned on.
      const seen = chat.tools[2].description;
      await change("Send a message to the whole company");
      await button("Aceptar el cambio").press("Enter");
      await row.getByText("Ha vuelto a cambiar mientras la leías, y no se ha activado. Esto es lo que hay ahora.").waitFor();
      assert.ok(!(await row.innerText()).includes(seen));
      assert.equal((await actions())[2].state, "changed");
      await button("Aceptar el cambio").press("Enter");
      await button("Desactivar").waitFor();
      assert.equal(await why(), null, "it goes through for everybody again");
      // The program changes it and puts it back: it is still closed, and there is no difference to look for.
      const accepted = chat.tools[2].description;
      await change("Something else");
      await change(accepted);
      await page.reload();
      await row.getByText("Canales la cambió y después la dejó como estaba cuando se aceptó. Sigue cerrada hasta que alguien la active.").waitFor();
      assert.deepEqual([await row.locator(".adm-sides").count(), await row.locator(".adm-said p").first().textContent()], [0, accepted]);
      await button("Activar").press("Enter");
      await button("Desactivar").waitFor();
      assert.equal(await why(), null);
      assert.ok(await button("Desactivar").evaluate((node) => node === document.activeElement), "the focus stays with its action");
      await button("Desactivar").press("Enter");
      await button("Activar").waitFor();
      assert.deepEqual([(await actions())[2].state, await why()], ["off", "action_closed"]);
      assert.equal((await read(mine, "Obrador Lumbre")).body.status, "complete", "the others go on");
      // The settings address still saves a group together. Before saving, the card says what remains live.
      const card = panel.locator('[data-switch="canales"]'), save = panel.getByRole("button", { name: "Guardar", exact: true });
      const requests = [];
      page.on("request", r => { if (r.method() === "PUT" && r.url().endsWith("/api/admin/config")) requests.push(r.postDataJSON().values); });
      await card.locator("label").click();
      await panel.getByText("Sin guardar", { exact: true }).waitFor();
      assert.equal(await card.getAttribute("data-off"), null);
      assert.deepEqual(requests, []);
      await save.click();
      await card.getByText("Parado para los agentes").waitFor();
      assert.deepEqual(requests, [{ "agent_program.canales": false }]);
      await page.locator(".ok-done").getByRole("button", { name: "Deshacer" }).click();
      await page.locator('[data-switch="canales"]:not([data-off])').waitFor();
      assert.deepEqual(requests.at(-1), { "agent_program.canales": true });
      // Whoever administers and may not use that program is told so, and not that it does not answer.
      await permit([owner.id, "canales", "leer", []]);
      await page.reload();
      await panel.getByText("Para verlas necesitas permiso para usar Canales. Te lo puede dar otra persona que administre.").waitFor();
    });
  });
}
