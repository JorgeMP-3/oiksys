// The page where Marta connects her mail of Google (docs/contracts/oiksys-mail-v1.md, «With the page of the provider»), in a real browser: Lucía registers the company, Mateo chooses Google by
// its name, goes to its page, says yes and comes back connected. What he did not give there, what Google wants to ask him before an agent reads and before a letter leaves, and the sending, which is another yes.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { allowMail, companyWithMail } from "../test-support/company-with-mail.mjs";
import { REGISTRATION } from "../test-support/invented-google.mjs";
import { ANSWER, opened, REPLY } from "../test-support/mail-agency.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS, SIZES = [[3440, 1409], [1440, 900], [1280, 720], [390, 844]];
/** What Google asks can be long: more lines than any of these windows. */
const LONG = "\n" + Array.from({ length: 45 }, (_, n) => `Condición ${n + 1}: lo que permites aquí vale también para lo que diga esta línea.`).join("\n");
/** Whatever line of a question is being read, it is seen, and so are its answers, whole and to be pressed, in each window. */
const answersSeen = async (page, lines, answers) => {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    assert.deepEqual(await page.evaluate(([one, other]) => {
      const seen = (what) => { const { left, top, width: w, height: h } = what.getBoundingClientRect(); return top >= 0 && top + h <= innerHeight && [0.1, 0.9].every((at) => what.contains(document.elementFromPoint(left + Math.min(w / 2, 40), top + h * at))); };
      const all = [...document.querySelectorAll(one)];
      return [0, Math.floor(all.length / 2), all.length - 1].flatMap((n) => { all[n].scrollIntoView({ block: "center" }); const answers = [...document.querySelectorAll(other)], { left, bottom } = answers.at(-1).getBoundingClientRect(), under = Array.from({ length: Math.max(0, Math.floor((innerHeight - bottom) / 4)) }, (_, step) => document.elementFromPoint(left + 4, bottom + step * 4));
        return [...[all[n], ...answers].filter((what) => !seen(what)), ...under.filter((what) => all.includes(what))].map((what) => `${n}: ${what.textContent}`); });
    }, [lines, answers]), [], `${width} × ${height}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
};
const chromium = browsers().find(({ name, wide }) => name.startsWith("chromium") && wide) ?? browsers()[0];
test("a person goes to the page of Google and comes back connected, and what they gave there is all that there is", { skip: !chromium.launch, timeout: 180_000 }, async (t) => {
  const { address, owner, member, keep, mail, google: there, ask, agentOf } = await opened(t, (options) => start({ ...options, google: true })), HIS = mail.mail.marta, SECRET = "secret of the company";
  await allowMail(owner.api, owner.id, member.id);
  const { version } = (await owner.api("/api/admin/permisos")).body;
  assert.equal((await owner.api("/api/admin/permisos", "PUT", { version, changes: [["mail", "responder"], ["mcp", "editar"]].map(([app, action]) => ({ kind: "persona", user_id: member.id, app, action, clients: "*" })) })).status, 200);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const on = (who, work) => openOn(t, { browser, context: chromium.context, origin: address, path: "/__entrar?quien=" + who, ready: "[data-ok-home]" }, async ({ page }) => {
    await page.goto(address + "/buzon/");
    await work(page, async (name) => {
      if (shots) for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        for (const mode of ["dark", "light"]) {
          await page.evaluate((to) => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
          await page.emulateMedia({ colorScheme: mode });
          await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png`, fullPage: true });
        }
      }
      for (const [width, height] of SIZES) { await page.setViewportSize({ width, height }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width}`); }
      await page.setViewportSize({ width: 1440, height: 900 });
    });
  });

  await on("dueno", async (page, picture) => {
    await page.getByRole("checkbox", { name: "Google", exact: true }).press("Space");
    await page.getByText("Falta registrar tu empresa en Google.", { exact: false }).waitFor();
    await page.getByText("/buzon/_key/return", { exact: false }).waitFor();
    // The console is a link, and the address of return is copied whole.
    assert.deepEqual(await page.locator(".mail-registration li a").evaluateAll((all) => all.map((one) => [one.href, one.target, one.rel])), [["https://console.cloud.google.com/", "_blank", "noopener noreferrer"]]);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: address });
    await page.getByRole("button", { name: "Copiar la dirección" }).click();
    await page.getByRole("button", { name: "Copiada" }).waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^https?:\/\/[^/]+\/buzon\/_key\/return$/);
    assert.equal(await page.getByRole("radio").count(), 0, "nobody can choose it yet");
    assert.equal(await page.getByText("Ya se puede conectar", { exact: false }).count(), 0, "and nobody says that they can");
    assert.ok((await page.getByLabel("Secreto del cliente").boundingBox()).width > 250, "there is room for what is pasted");
    await picture("registration");
    const [client, secret] = ["Identificador del cliente", "Secreto del cliente"].map((name) => page.getByLabel(name));
    // One in the place of the other: the identifier is shown, and the secret never.
    await client.fill(REGISTRATION.secret);
    await secret.fill(REGISTRATION.client);
    await secret.press("Enter");
    await page.getByText("El identificador acaba en", { exact: false }).waitFor();
    await client.fill(REGISTRATION.client);
    await secret.fill(REGISTRATION.secret);
    await secret.press("Enter");
    await page.getByText("Registro guardado, sin probar: se sabrá cuando alguien entre con Google. Si no lo acepta, lo dirá aquí. Ya se puede elegir Google.").waitFor();
    await page.getByText("Tu empresa está registrada desde el", { exact: false }).waitFor();
    assert.ok(!(await page.content()).includes(REGISTRATION.secret), SECRET);
    assert.deepEqual(await page.locator("input").evaluateAll((all, value) => all.filter((one) => one.value === value).length, REGISTRATION.secret), 0, SECRET);
    await picture("registered");
  });

  await on("empleado", async (page, picture) => {
    const enter = page.getByRole("button", { name: "Entrar con Google" }), box = page.getByLabel("Tu dirección de correo"), yes = page.getByRole("button", { name: "Permitir", exact: true }), alert = (text) => page.getByRole("status").filter({ hasText: text }).waitFor();
    await page.getByRole("radio", { name: "Google", exact: true }).check();
    await page.getByText("Entras en la página de Google y le dices que OikSys puede leer tu correo. OikSys no ve tu contraseña.").waitFor();
    assert.equal(await page.getByLabel("Pega aquí la clave").count(), 0, "there is no place for a key");
    await picture("enter");
    const go = async () => { await box.fill(HIS); await enter.click(); await page.waitForURL(there.places.authorize + "?*"); };
    // He thinks better of it, he leaves the box empty, and he goes in with another account.
    await go();
    await page.getByRole("button", { name: "Cancelar" }).click();
    await alert("No has dado permiso en Google. No se ha guardado nada.");
    assert.deepEqual([new URL(page.url()).pathname, new URL(page.url()).search, await box.inputValue(), await page.getByRole("radio", { name: "Google", exact: true }).isChecked()], ["/buzon/_key/", "", HIS, true], "what he wrote is there, and nothing of Google stays in the address");
    await go();
    await page.getByRole("checkbox").uncheck();
    await yes.click();
    await alert("No has marcado en Google el permiso para leer tu correo.");
    await go();
    await page.getByLabel("Cuenta").selectOption(mail.mail.info);
    await yes.click();
    await alert(`Has entrado con ${mail.mail.info}, que no es el buzón que habías escrito.`);
    await picture("another");
    assert.deepEqual([keep.connections(), there.grants.size], [[], 0]);
    // The company wants its people to be asked, and he is: here, when he comes back.
    there.policy.read = "ask";
    there.adds = LONG;
    await go();
    await yes.click();
    await page.getByRole("heading", { name: "¿Permitir que OikSys use search_threads?" }).waitFor();
    await alert("Permiso guardado.");
    await page.getByText(`${HIS} está conectado.`, { exact: true }).waitFor();
    assert.deepEqual([page.url().includes("code"), await page.evaluate(() => [Object.keys(sessionStorage).filter((one) => one.startsWith("oiksys.sign-in")).length, history.length > 0])], [false, [0, true]]);
    // Over the words of Google: that it is Google who asks, what is left, what happens until he answers and what an answer that lasts is for.
    for (const said of ["Lo pregunta Google, no OikSys. Después puede haber otras dos. Hasta que respondas, tu agente no puede leer este correo.", "Con «Permitir siempre esta herramienta», Google deja de preguntarte por eso cuando tu agente lea. No sirve para enviar: cada correo espera tu «Enviar» en Inicio."]) await page.getByText(said, { exact: true }).waitFor();
    await answersSeen(page, ".mail-said p", ".is-question button");
    await picture("question");
    if (shots) for (const [width, height] of [[1440, 900], [390, 844]]) { await page.setViewportSize({ width, height }); await page.screenshot({ path: `${shots}/question-seen-${width}.png` }); }
    await page.setViewportSize({ width: 1440, height: 900 });
    there.adds = "";
    await page.getByRole("button", { name: "Permitir siempre esta herramienta" }).click();
    for (const action of ["get_thread", "get_message"]) {
      await page.getByRole("heading", { name: `¿Permitir que OikSys use ${action}?` }).waitFor();
      await page.getByRole("button", { name: "Permitir siempre esta herramienta" }).press("Enter");
    }
    // He has no agent yet, so nobody says that it can read.
    await alert("Respondido. Falta dar permiso a tu agente en Mi perfil → Tu agente.");
    assert.equal(await page.getByText("respondiste «Permitir siempre esta herramienta» a Google, y ya no te pregunta por eso.", { exact: false }).count(), 1, "three times the same is one line");
    assert.equal(await page.getByRole("link", { name: "studio.workspace.google.com" }).getAttribute("href"), "https://studio.workspace.google.com/settings");
    await picture("connected");
    const agent = await agentOf(member, true), { body } = await ask(agent, { operation: "mail.written-by@1", who: "Luis" });
    assert.deepEqual(body.items.map(({ written_outside: { subject } }) => subject), ["Reunión del martes", "El cartel de Reyes"]);
    // Now that his agent may read it, nobody tells him how it is allowed.
    await page.reload();
    await page.getByText(`${HIS} está conectado.`, { exact: true }).waitFor();
    assert.deepEqual([await page.getByText("La primera vez, dale permiso", { exact: false }).count(), await page.getByRole("link", { name: "Ir a Tu agente" }).count()], [0, 0]);
    // The sending is another yes, with its own permission.
    await page.getByText("Google te pedirá otro permiso, solo para enviar.", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Conectar el envío" }).click();
    await page.getByText("Enviar correo en tu nombre").waitFor();
    assert.equal(await page.getByRole("checkbox").count(), 1);
    await yes.click();
    await alert("Envío conectado.");
    await page.getByRole("heading", { name: "Puedes enviar desde este buzón" }).waitFor();
    // His yes to the letter does not answer Google: it asks in the same card, and nothing has left.
    there.policy.send = "ask";
    assert.equal((await ask(agent, { operation: REPLY, input: { ref: body.items[1].id, text: ANSWER } })).status, 200);
    await page.goto(address + "/next/");
    await page.locator('[data-key^="changes:"] .ok-row-main').press("Enter");
    const panel = page.locator(".ok-panel.is-changes"), press = (name) => panel.getByRole("button", { name, exact: true });
    await press("Enviar respuesta").waitFor();
    assert.deepEqual(await panel.locator(".ok-mail-reply bdi").allTextContents(), ["luis@panaderia-sol.example", HIS], "no name is promised: Google writes its own");
    await press("Enviar respuesta").press("Enter");
    await panel.getByRole("heading", { name: "¿Permitir que OikSys use send_message?" }).waitFor({ timeout: 30_000 });
    await panel.getByText("Aún no se ha enviado. Google te pregunta antes.").waitFor();
    assert.deepEqual([there.sent, await panel.locator("textarea").count(), await panel.locator(".ok-known-do button").allTextContents(), await page.evaluate(() => document.activeElement.id)],
      [[], 0, ["Permitir una vez", "Permitir siempre esta herramienta", "No permitir"], "ok-panel-title"], "every choice of Google, and nothing to correct");
    await picture("asks");
    // A long one: whatever is being read of it, what answers is in sight. And one that is not whole says so, and is not answered for ever.
    const list = "**/api/bff/v1/proposals", asks = async (change) => { await page.route(list, async (route) => { const answer = await route.fetch(), body = await answer.json(); change(body.proposals[0].parts[0].question); await route.fulfill({ response: answer, json: body }); }); await page.reload(); await panel.locator(".ok-mail-asks").waitFor(); };
    await asks((question) => { question.text += LONG; });
    await answersSeen(page, ".ok-mail-asks > p", ".ok-known-do button");
    if (shots) for (const [width, height] of SIZES) { await page.setViewportSize({ width, height }); await page.screenshot({ path: `${shots}/long-${width}.png` }); }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.unroute(list);
    await asks((question) => { question.text += LONG + "…"; question.cut = true; question.choices.splice(1, 1); });
    await panel.getByText("La pregunta de Google no se ve entera aquí. Por eso no puedes permitirlo para siempre.").waitFor();
    assert.deepEqual(await panel.locator(".ok-known-do button").allTextContents(), ["Permitir una vez", "No permitir"]);
    if (shots) for (const [width, height] of SIZES) { await page.setViewportSize({ width, height }); await page.screenshot({ path: `${shots}/cut-${width}.png` }); }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.unroute(list);
    await page.reload();
    await press("Permitir siempre esta herramienta").waitFor();
    // On a phone too, nothing is over what answers.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const name of ["Permitir una vez", "No permitir"]) {
      await press(name).scrollIntoViewIfNeeded();
      assert.ok(await press(name).evaluate((one) => { const { left, top, width, height } = one.getBoundingClientRect(); return [0.1, 0.9].every((at) => one.contains(document.elementFromPoint(left + width / 2, top + height * at))); }), "the whole button can be pressed");
    }
    if (shots) await page.screenshot({ path: `${shots}/asks-seen-390-light.png` });
    await page.setViewportSize({ width: 1440, height: 900 });
    await press("Permitir una vez").press("Enter");
    await panel.getByText("A Google le has respondido «Permitir una vez». Empieza dentro de un momento.").waitFor();
    await panel.getByText("Tu servidor de correo ha aceptado la respuesta.").waitFor({ timeout: 30_000 });
    assert.deepEqual(there.sent.map(({ to, body: text }) => [to, text]), [[["luis@panaderia-sol.example"], ANSWER]]);
    // Coming back again with the same address does nothing.
    await page.goto(address + "/buzon/_key/return?code=x&state=y");
    await alert("ya no vale");
    await page.getByText(`${HIS} está conectado.`).waitFor();
    // Their session ended while they were there: after signing in again, this page says that nothing was connected, and not that they refused.
    await page.evaluate(() => sessionStorage.setItem("oiksys.sign-in.buzon", "{}"));
    await page.goto(address + "/buzon/_key/");
    await alert("No has terminado de entrar");
    there.registration.wrong = "invalid_client";
    await ask(agent, { operation: "mail.written-by@1", who: "Luis" });
    await page.reload();
    await alert("El correo de Google está parado para todos.");
    there.registration.wrong = null;
    // What goes with the mailbox is read before the press that does it.
    const off = page.getByRole("button", { name: "Desconectar", exact: true });
    await off.click();
    await page.getByText("Se borrará también lo que tu agente ha preparado con este correo. No se puede deshacer.", { exact: false }).waitFor();
    await picture("disconnecting");
    await page.getByRole("button", { name: "Cancelar" }).click();
    assert.equal(keep.connections().length > 0 && await off.evaluate((one) => one === document.activeElement), true);
    await off.click();
    await page.getByRole("button", { name: "Desconectar y borrarlo" }).click();
    await alert("Desconectado. OikSys ya no puede abrir tu correo de Google.");
    assert.deepEqual([keep.connections(), there.grants.size], [[], 0]);
    await page.goto(address + "/next/");
    await page.locator("[data-ok-home]").waitFor();
    assert.equal(await page.getByText("El cartel de Reyes").count(), 0, "and nothing of the letter is left in Inicio");
  });
  assert.equal(there.wrong, undefined);
});
