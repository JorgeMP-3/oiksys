// The page where Marta connects her mail of Microsoft 365 (docs/contracts/oiksys-mail-v1.md, «Microsoft»), in a real browser: Lucía registers the company, once to read and once to send, and
// Mateo chooses Microsoft by its name, goes to its page, comes back connected and turns on the sending apart. Whom it stops, and what whoever administers reads before a registration ends.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { allowMail, companyWithMail } from "../test-support/company-with-mail.mjs";
import { REGISTRATIONS, TENANT } from "../test-support/invented-microsoft.mjs";
import { opened } from "../test-support/mail-agency.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS, SIZES = [[3440, 1409], [1440, 900], [1280, 720], [390, 844]], NAME = "Microsoft 365";
const chromium = browsers().find(({ name, wide }) => name.startsWith("chromium") && wide) ?? browsers()[0], day = (days) => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);
test("the company registers Microsoft once to read and once to send, and a person goes there and comes back connected", { skip: !chromium.launch, timeout: 120_000 }, async (t) => {
  const { address, owner, member, keep, mail, microsoft: there, ask, agentOf } = await opened(t, (options) => start({ ...options, microsoft: true })), HIS = mail.mail.marta, SECRET = "secret of the company";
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
    }, (text) => page.getByRole("status").filter({ hasText: text }).waitFor());
  });

  await on("dueno", async (page, picture, alert) => {
    await page.getByText("Tú registras la empresa en Microsoft, una vez para leer y otra para enviar.", { exact: false }).waitFor();
    await page.getByRole("checkbox", { name: NAME, exact: true }).press("Space");
    await page.getByText("Falta registrar tu empresa en Microsoft 365.", { exact: false }).waitFor();
    await page.getByText("/buzon/_key/return", { exact: false }).waitFor();
    assert.equal(await page.getByRole("radio").count(), 0, "nobody can choose it yet");
    assert.equal(await page.getByText("Cómo se registra el envío").count(), 0, "the one to send comes after");
    await picture("registration");
    const read = REGISTRATIONS.read, send = REGISTRATIONS.send, fill = async (own, values) => { for (const [field, value] of Object.entries(values)) await page.locator(`#microsoft-${own}${field}`).fill(value); };
    // What people paste by mistake: the identifier of the secret, that is beside its value there.
    await fill("", { tenant: TENANT, client: read.client, secret: "33333333-cccb-4bbb-8bbb-333333333333", until: day(700) });
    await page.locator("#microsoft-secret").press("Enter");
    await alert("Ese no es el valor del secreto: es su identificador, o le falta algo.");
    await fill("", { tenant: TENANT, client: read.client, secret: read.secret, until: day(-2) });
    await page.locator("#microsoft-until").press("Enter");
    await alert("Mira en qué día acaba el secreto.");
    await fill("", { tenant: TENANT, client: read.client, secret: read.secret, until: day(700) });
    await page.locator("#microsoft-secret").press("Enter");
    await alert("Registro guardado, sin probar: se sabrá cuando alguien entre con Microsoft 365.");
    await page.getByText("Con Microsoft 365 por ahora solo se lee.", { exact: false }).waitFor();
    await page.getByText("Cómo se registra el envío").click();
    await picture("registration-send");
    // The one of reading, again: one yes would be for the two things.
    await fill("send-", { client: read.client, secret: read.secret, until: day(700) });
    await page.locator("#microsoft-send-secret").press("Enter");
    await alert("Ese registro ya es el otro.");
    await page.getByText("Cómo se registra el envío").click();
    await fill("send-", { client: send.client, secret: send.secret, until: day(20) });
    await page.locator("#microsoft-send-secret").press("Enter");
    await alert("Registro guardado, sin probar: se sabrá cuando alguien conecte el envío de Microsoft 365.");
    await page.getByText("Crea otro en Microsoft 365 y pégalo aquí.", { exact: false }).waitFor();
    for (const { secret } of [read, send]) assert.deepEqual([(await page.content()).includes(secret), await page.locator("input").evaluateAll((all, value) => all.filter((one) => one.value === value).length, secret)], [false, 0], SECRET);
    await picture("registered");
    // And it is said to them where they look every day.
    await page.goto(address + "/");
    await page.getByText("Cambiar el secreto con el que se envía desde Microsoft 365, para", { exact: false }).first().waitFor();
    await picture("home");
  });

  await on("empleado", async (page, picture, alert) => {
    const enter = page.getByRole("button", { name: "Entrar con Microsoft 365" }), box = page.getByLabel("Tu dirección de correo"), yes = page.getByRole("button", { name: "Entrar", exact: true });
    await page.getByRole("radio", { name: NAME, exact: true }).check();
    await page.getByText("Entras con tu cuenta en la página de Microsoft 365, y OikSys podrá leer tu correo. OikSys no ve tu contraseña.").waitFor();
    assert.equal(await page.getByLabel("Pega aquí la clave").count(), 0, "there is no place for a key");
    await picture("enter");
    const go = async () => { await box.fill(HIS); await enter.click(); await page.waitForURL(there.places.login + "/**"); };
    await go();
    await page.getByRole("button", { name: "Cancelar" }).click();
    await alert("No has dado permiso en Microsoft 365. No se ha guardado nada.");
    assert.deepEqual([new URL(page.url()).pathname, new URL(page.url()).search, await box.inputValue()], ["/buzon/_key/", "", HIS], "what he wrote is there, and nothing of Microsoft stays in the address");
    await go();
    await page.getByLabel("Entras como:").selectOption(mail.mail.info);
    await yes.click();
    await alert(`Has entrado con ${mail.mail.info}, que no es el buzón que habías escrito.`);
    await picture("another");
    assert.deepEqual(keep.connections(), []);
    await go();
    await yes.click();
    await alert("Permiso guardado.");
    await page.getByText(`${HIS} está conectado.`, { exact: true }).waitFor();
    assert.deepEqual([page.url().includes("code"), await page.evaluate(() => Object.keys(sessionStorage).filter((one) => one.startsWith("oiksys.sign-in")).length)], [false, 0]);
    await page.getByText("Entras otra vez en Microsoft 365, solo para enviar.", { exact: false }).waitFor();
    await picture("connected");
    const agent = await agentOf(member, true), { body } = await ask(agent, { operation: "mail.written-by@1", who: "Luis" });
    assert.deepEqual(body.items.map(({ written_outside: { subject } }) => subject), ["Reunión del martes", "El cartel de Reyes"]);
    await page.getByRole("button", { name: "Conectar el envío" }).click();
    await page.waitForURL(there.places.login + "/**");
    await yes.click();
    await alert("Envío conectado.");
    await page.getByRole("heading", { name: "Puedes enviar desde este buzón" }).waitFor();
    await picture("sends");
    // Coming back again with the same address does nothing.
    await page.goto(address + "/buzon/_key/return?code=x&state=y");
    await alert("ya no vale");
    await page.getByText(`${HIS} está conectado.`).waitFor();
    // The secret ends in Microsoft: it is not the key of Mateo, and he does not have to go in again.
    there.apps.read.until = 0;
    there.tired();
    await ask(agent, { operation: "mail.written-by@1", who: "Luis" });
    await page.reload();
    await alert("El correo de Microsoft 365 está parado para todos.");
    await picture("stopped");
    await on("dueno", async (hers, view) => { await hers.getByText("Microsoft 365 no acepta este registro, y nadie puede leer su correo. Pega un secreto nuevo.").waitFor(); await view("stopped-owner"); });
    await page.getByRole("button", { name: "Desconectar", exact: true }).click();
    await page.getByRole("button", { name: "Desconectar y borrarlo" }).click();
    await alert("Desconectado. OikSys ya no puede abrir tu correo de Microsoft 365.");
    assert.deepEqual(keep.connections(), []);
  });
  assert.equal(there.wrong, undefined);
});
