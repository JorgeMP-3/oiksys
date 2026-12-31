// Lucía says which providers of mail the people of her company can choose, and Mateo chooses his by its name before there is a place for his key.
// In the windows of a computer, with the keyboard. The ones of the release are only looked at: nothing here signs in outside.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { LIST } from "../deploy/server/mail-out/providers.mjs";
import { allowMail, companyWithMail } from "../test-support/company-with-mail.mjs";
import { inventedMail } from "../test-support/invented-mailbox.mjs";
import { submission } from "../test-support/invented-submission.mjs";
import { opened } from "../test-support/mail-agency.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS, SIZES = [[3440, 1409], [1440, 900], [1280, 720], [390, 844]], MILL = "Correo del Molino";
const chromium = browsers().find(({ name, wide }) => name.startsWith("chromium") && wide) ?? browsers()[0];
test("each person chooses their provider by its name, and reads where the key goes before giving it", { skip: !chromium.launch, timeout: 100_000 }, async t => {
  const mill = await inventedMail({ keys: { luis: "molino-luis-5678" } }), post = await submission(mill);
  t.after(() => Promise.all([mill.stop(), post.stop()]));
  const { address, owner, member, keep } = await opened(t, options => start({ ...options, others: { more: [{ name: MILL, read: mill.address, send: `smtps://localhost:${post.port}` }], list: LIST } }));
  await allowMail(owner.api, owner.id, member.id);
  const browser = await chromium.launch(), asked = [];
  t.after(() => browser.close());
  const on = (who, work) => openOn(t, { browser, context: chromium.context, origin: address, path: "/__entrar?quien=" + who, ready: "[data-ok-home]" }, async ({ page }) => {
    page.on("request", request => { if (request.method() === "PUT" && request.url().endsWith("/_key/me")) asked.push(JSON.parse(request.postData())); });
    await page.goto(address + "/buzon/");
    await work(page, async name => {
      if (shots) for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        for (const mode of ["dark", "light"]) {
          await page.evaluate(to => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
          await page.emulateMedia({ colorScheme: mode });
          await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png`, fullPage: width === 390 });
        }
      }
      for (const [width, height] of SIZES) { await page.setViewportSize({ width, height }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width}`); }
      await page.setViewportSize({ width: 1440, height: 900 });
    });
  });

  await on("dueno", async (page, picture) => {
    const box = name => page.getByRole("checkbox", { name, exact: true });
    await page.getByRole("heading", { name: "Qué correos se pueden conectar" }).waitFor();
    assert.deepEqual([await box("localhost").isChecked(), await box(MILL).isChecked(), await box("IONOS").isChecked()], [true, false, false]);
    // With only one there is nothing to choose, and it says which one it is.
    assert.equal(await page.getByRole("radio").count(), 0);
    await page.locator(".mail-two").getByText("Tu correo está en localhost").waitFor();
    for (const name of [MILL, "IONOS", "Gmail"]) {
      await box(name).press("Space");
      await page.getByText(`Ya se puede conectar el correo de ${name}.`).waitFor();
      assert.ok(await box(name).evaluate(one => one === document.activeElement), "and the keyboard is where it was");
    }
    await picture("allowed");
  });

  await on("empleado", async (page, picture) => {
    const key = page.getByLabel("Pega aquí la clave"), radio = name => page.getByRole("radio", { name, exact: true });
    await page.getByRole("group", { name: "¿Dónde tienes tu correo?" }).waitFor();
    assert.deepEqual([await page.getByRole("radio").count(), await page.locator(":checked").count(), await key.count(), await page.getByRole("checkbox").count()], [4, 0, 0, 0], "nothing is chosen for him, and there is no place for a key yet");
    await picture("choose");
    // A page that was open since before its servers changed: he read others, so his key goes nowhere, and he chooses again with the ones of now.
    await page.route("**/_key/me", async route => {
      const response = await route.fetch(), me = await response.json();
      await route.fulfill({ response, json: { ...me, providers: me.providers.map(one => ({ ...one, servers: ["before.example.test"], stamp: "0".repeat(32) })) } });
    }, { times: 1 });
    await page.reload();
    await radio(MILL).check();
    await page.getByText("Tu clave irá solo a before.example.test.").waitFor();
    await page.getByLabel("Tu dirección de correo").fill(mill.mail.luis);
    await key.fill(mill.keys[mill.mail.luis]);
    await key.press("Enter");
    await page.getByText("Elige otra vez dónde tienes tu correo", { exact: false }).waitFor();
    assert.deepEqual([await page.locator(":checked").count(), await key.count(), keep.connections()], [0, 0, []]);
    await picture("again");
    await radio("IONOS").check();
    await page.getByText("Tu clave irá solo a imap.ionos.es y smtp.ionos.es.").waitFor();
    assert.match(await page.locator(".mail-rest ol").innerText(), /Webmail de IONOS/);
    assert.ok((await page.getByText("Tu clave irá solo a", { exact: false }).boundingBox()).y < (await key.boundingBox()).y, "before the place for it");
    await picture("ionos");
    // What he pasted for one is not for another.
    await key.fill("one-of-ionos");
    await radio("IONOS").press("ArrowUp");
    assert.ok(await radio(MILL).isChecked());
    assert.deepEqual([await key.inputValue(), await page.getByText("Tu clave irá solo a localhost.").count()], ["", 1]);
    await page.getByLabel("Tu dirección de correo").fill(mill.mail.luis);
    await key.fill("wrong");
    await key.press("Enter");
    await page.getByText(`${MILL} no acepta esa clave.`, { exact: false }).waitFor();
    assert.deepEqual([await radio(MILL).isChecked(), await page.getByLabel("Tu dirección de correo").inputValue(), await key.inputValue()], [true, mill.mail.luis, ""], "only the key has to be written again");
    await key.fill(mill.keys[mill.mail.luis]);
    await page.getByRole("button", { name: "Conectar", exact: true }).press("Enter");
    await page.getByText(`${mill.mail.luis} está conectado.`).waitFor();
    await page.getByText(`En ${MILL}. La conexión dura hasta el`, { exact: false }).waitFor();
    await picture("connected");
    // To change it, the one of now is chosen and the others are there.
    await page.getByRole("button", { name: "Cambiar la clave o el correo" }).press("Enter");
    assert.ok(await radio(MILL).isChecked());
    await page.getByRole("button", { name: "Cancelar" }).press("Enter");
    await page.getByText(`${mill.mail.luis} está conectado.`).waitFor();
  });
  assert.deepEqual([...new Set(asked.map(({ provider }) => provider))], [keep.own(member.id).provider], "nothing was sent to any other");

  await on("dueno", async (page, picture) => {
    const box = page.getByRole("checkbox", { name: MILL });
    await page.getByText("1 buzón conectado", { exact: true }).waitFor();
    await box.press("Space");
    await page.getByText(`Hay 1 buzón conectado con ${MILL}. Se desconectará y OikSys borrará su clave y lo que su agente ha preparado.`).waitFor();
    await picture("ends");
    assert.ok(await box.isChecked(), "nothing has changed yet");
    await page.getByRole("button", { name: "Cancelar" }).press("Enter");
    assert.ok(await box.isChecked() && keep.own(member.id));
    await box.press("Space");
    await page.getByRole("button", { name: `Quitar ${MILL} y desconectarlo` }).press("Enter");
    await page.getByText(`${MILL} ya no se puede conectar.`).waitFor();
    assert.deepEqual([await box.isChecked(), keep.connections()], [false, []]);
    // His key may still work in his mail. Once he says that he has ended it there, whoever administers takes it off the list.
    await page.getByText(new RegExp(`^${mill.mail.luis.replaceAll(".", "\\.")}, de ${MILL}, borrada de aquí el`)).waitFor();
    await picture("left");
    const settle = page.getByRole("button", { name: `Quitar de la lista: ${mill.mail.luis}` });
    assert.ok((await settle.boundingBox()).height >= 32);
    await settle.press("Enter");
    await page.getByText("Quitada de la lista.").waitFor();
    assert.deepEqual([keep.left(), await page.getByText("Claves que pueden seguir valiendo en el correo").count()], [[], 0]);
  });
  await on("empleado", async page => {
    await page.getByText(`${mill.mail.luis} se desconectó el`, { exact: false }).waitFor();
    await page.getByText(`Tu empresa ha quitado ${MILL} de los correos que se pueden conectar. No has sido tú. Si lo necesitas, díselo a quien administra.`).waitFor();
    assert.equal(await page.getByRole("radio", { name: MILL }).count(), 0);
  });
});
