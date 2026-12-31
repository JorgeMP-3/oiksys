// Administración and Mi perfil do what the pages before them did: what is only seen on the screen. What each one works
// out is in admin-model, admin-state, admin-record, profile-state and profile-rows.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { browsers, openOn } from "../test-support/work-browser.mjs";
import { startExample } from "../deploy/example/server.mjs";

const TEAM = "/equipo/?rol=admin&equipo=ok", ROWS = ".adm-row .ok-row-main";

for (const { name, launch, context, wide } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  // One company for each browser: a mail that waits to be sent, or a menu left behind, would change what the next one finds.
  let browser, demo;
  before(async () => { demo = await startExample({ port: 0, signIn: true }); browser = await launch(); });
  after(async () => { await browser?.close(); await demo?.close(); });
  const open = (what, path, ready, use) => test(what, (t) => openOn(t, { browser, context, origin: demo.address, path, ready }, use));
  const row = (page, who) => page.locator(".adm-row", { hasText: who });
  /** One source fails until it is let go. */
  const failing = async (page, url, status, code) => { const answer = (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error: { code } }) }); await page.route(url, answer); return () => page.unroute(url, answer); };

  open("the mail to come in is sent again to whoever was joined and never came in", TEAM, ROWS, async ({ page }) => {
    const sent = [];
    page.on("request", (request) => request.url().endsWith("/resend") && sent.push(request.postDataJSON()));
    const group = page.locator(".ok-group", { hasText: "Aún no han entrado" }).locator("+ ul");
    await group.getByText("Olga Prado").click();
    await page.locator("#ok-admin-title", { hasText: "Olga Prado" }).waitFor();
    assert.match(await page.locator(".ok-panel").innerText(), /no ha entrado nunca/);
    await page.locator(".ok-panel").getByRole("button", { name: "Reenviar su correo de entrada" }).click();
    await page.locator(".ok-ask").getByRole("button", { name: "Reenviar" }).click();
    // It goes out within half a minute, and may fail: it is not said to be sent before it is.
    await page.getByText("Reenvío pedido").first().waitFor();
    await page.locator(".ok-panel").getByText("Se está reenviando su correo de entrada").waitFor();
    assert.equal(sent.length, 1);
    assert.match(sent[0].request_id, /^[0-9a-f-]{36}$/);
  });

  open("Plane says who is only there and whose account it has turned off, and when it does not answer it is asked again", TEAM.replace("=ok", "=plane"), ROWS, async ({ page }) => {
    const note = page.locator(".ok-problem.is-list", { hasText: "Plane no responde" });
    await note.waitFor();
    assert.equal(await page.locator("[data-status=plane-apart]").count(), 0, "nothing is said of anybody while Plane is silent");
    await page.evaluate(() => fetch("/next/?equipo=ok"));
    await note.getByRole("button", { name: "Reintentar" }).click();
    await page.getByText("En Plane, pero no aquí: Invitada de Plane y Solo en Plane.").waitFor();
    assert.equal(await note.count(), 0);
    assert.equal(await page.locator("[data-status=plane-apart]", { hasText: "Desactivada en Plane" }).first().isVisible(), true);
  });

  open("what the list lacks is said, with the way to ask again", TEAM, ROWS, async ({ page }) => {
    const answers = await failing(page, "**/api/admin/invitations", 503, "unavailable");
    await page.reload();
    const note = page.locator(".ok-problem.is-list", { hasText: "las invitaciones" });
    await note.waitFor();
    // She is invited and has never come in: without the invitations nobody knows it.
    const says = (who) => row(page, who).locator(".adm-status").textContent();
    assert.deepEqual([await says("Nora Vega"), await says("Ana Ejemplo")], ["Sin dato", "Entra"]);
    await answers();
    await note.getByRole("button", { name: "Reintentar" }).click();
    await row(page, "Nora Vega").getByText("Invitación enviada").waitFor();
    assert.equal(await note.count(), 0);
  });

  open("whoever came in without a second factor is told what they do not see", TEAM, ROWS, async ({ page }) => {
    await failing(page, "**/api/admin/invitations", 403, "mfa_required");
    await page.reload();
    const note = page.locator(".ok-problem.is-list", { hasText: "segundo factor" });
    assert.equal(await note.getByRole("link", { name: "Entrar otra vez" }).getAttribute("href"), "/auth/oidc/login?reauth=1");
  });

  open("the role of somebody without access can be changed before letting them in again", TEAM, ROWS, async ({ page }) => {
    await row(page, "Iván Soto").getByRole("link").click();
    const panel = page.locator(".ok-panel");
    await panel.getByRole("button", { name: "Más" }).click();
    await page.getByText("Cambiar puesto", { exact: true }).waitFor();
  });

  open("a role says the pages that each application decides", TEAM.replace("&", "&ver=puestos&abre=studio&"), ".ok-panel #ok-pages", async ({ page }) => {
    const fixed = page.locator("section[aria-labelledby=ok-pages] li", { hasText: "Lo decide cada aplicación" });
    await fixed.waitFor();
    assert.equal(await fixed.getByRole("button").count(), 0);
  });

  open("a company agent can get a visible client after a hidden one was refused", "/equipo/?rol=management&equipo=ok", ROWS, async ({ page, api }) => {
    const dialog = page.locator(".ok-ask"), give = "Dar un permiso";
    await row(page, "Informe semanal").getByRole("link").click();
    await page.locator(".ok-panel").getByRole("button", { name: give }).click();
    await dialog.locator("select").selectOption("anuncios");
    const hidden = dialog.getByLabel("Academia Trazal");
    await hidden.check();
    const save = dialog.getByRole("button", { name: give });
    const answer = page.waitForResponse(r => r.url().endsWith("/api/admin/permisos") && r.request().method() === "PUT");
    await save.click();
    const refused = await answer;
    assert.equal(refused.status(), 403);
    assert.deepEqual(await refused.json(), { error: "agent_grant_out_of_scope" });
    await dialog.getByRole("alert").filter({ hasText: /clientes que no puedes ver en esta aplicación.*un propietario/ }).waitFor();
    if (process.env.ADMIN_SCREENSHOTS) for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `${process.env.ADMIN_SCREENSHOTS}/${name.replace(", ", "-")}-agent-${colorScheme}.png` });
    }
    await hidden.uncheck();
    await dialog.getByLabel("Panadería Calamiga").check();
    await save.click();
    await page.getByText("Permiso dado", { exact: true }).waitFor();
    const { body } = await api("/api/admin/permisos");
    const agent = body.agents.find(one => one.name === "Informe semanal");
    assert.equal(body.agent_grants[agent.agent_id].anuncios.leer.length, 3);
  });

  open("the record says how it was before and how it is now", TEAM.replace("&", "&ver=registro&"), ".adm-entry", async ({ page, api }) => {
    const { body: { version, settings } } = await api("/api/admin/config"), one = settings.find(({ key }) => key === "jev.imagenes");
    const put = async (value, at) => { const { status, body } = await api("/api/admin/config", "PUT", { version: at, values: { "jev.imagenes": value } }); assert.equal(status, 200, JSON.stringify(body)); return body.version; };
    const next = await put(!one.value, version);
    await page.reload();
    await page.locator(".adm-entry small", { hasText: /Antes, .*\. Ahora, / }).first().waitFor();
    await put(one.value, next);
  });

  open("the record keeps the name and the last event across older pages and a retry", TEAM.replace("&", "&ver=registro&"), ".adm-entry", async ({ page }) => {
    let attempts = 0;
    const actor = { id: "a", display_name: "Mónica" }, today = Date.now();
    const first = { kind: "cliente", action: "client_created", actor, client: { id: "c", name: "Óptica Sol" }, at: today };
    const older = { kind: "identidad", action: "user_disabled", actor, target: { id: "b", display_name: "Inés" }, at: today - 86400000 };
    await page.route("**/api/admin/audit*", route => {
      if (!new URL(route.request().url()).searchParams.has("before")) return route.fulfill({ json: { entries: [first], next: "before" } });
      if (++attempts === 1) return route.fulfill({ status: 503, json: {} });
      return route.fulfill({ json: { entries: [older], next: null } });
    });
    await page.reload();
    const lead = page.locator(".adm-log-last h2"), search = page.getByRole("searchbox", { name: "Busca en el registro" });
    await lead.filter({ hasText: "Óptica Sol" }).waitFor();
    const people = page.locator(".adm-log-filters").getByText("Personas");
    await people.focus();
    await people.press("Enter");
    await search.fill("ines monica");
    await page.getByText("Nada de eso.").waitFor();
    await page.getByRole("button", { name: "Ver más antiguas" }).click();
    await page.locator(".adm-main .ok-problem button").press("Enter");
    await page.locator(".adm-entry").filter({ hasText: "Inés" }).waitFor();
    assert.equal(await search.inputValue(), "ines monica");
    assert.equal(await page.locator(".adm-entry").count(), 1);
    assert.match(await lead.innerText(), /Óptica Sol/);
    assert.equal(attempts, 2);
  });

  open("the analysis of the ads says up to where its budgets can go", TEAM.replace("&", "&ver=ajustes&abre=jev&"), ".ok-panel table", async ({ page }) => {
    assert.match(await page.locator(".ok-panel table").innerText(), /como mucho, 100,00/);
  });

  open("Mi perfil says which menu is in use, and what a saved one is for", "/next/perfil/?rol=admin&ver=menu", ".ok-order", async ({ page }) => {
    const panel = page.locator(".ok-panel"), dialog = page.locator(".ok-ask");
    await panel.getByText("Es el de tu puesto.").waitFor();
    // Without the old pages, whoever administers this company has one page to order: it is taken out, because there is nowhere to move it.
    await panel.locator("[data-key=drop]").first().click();
    await panel.getByRole("button", { name: "Guardar", exact: true }).click();
    await panel.getByText("Usas «Mi menú».").waitFor();
    const saved = panel.locator(".ok-more-of");
    if (!await saved.evaluate((one) => one.open)) await saved.locator("summary").click();
    // A list of actions closes when the page moves under it: it is opened with the page still.
    const act = async (name) => {
      const dots = saved.getByRole("button", { name: "Más de Mi menú" });
      await dots.scrollIntoViewIfNeeded();
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await dots.click();
      await page.getByText(name, { exact: true }).click();
    };
    await act("Cambiar el nombre");
    await dialog.getByLabel("Para qué es (opcional)").fill("Los lunes, con las cuentas delante");
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await saved.getByText("Los lunes, con las cuentas delante").waitFor();
    await act("Borrar");
    await dialog.getByRole("button", { name: "Borrar" }).click();
    await panel.getByText("Es el de tu puesto.").waitFor();
  });

  open("who administers reads what each role installs for its agent", "/next/perfil/?rol=admin&ver=puestos", ".ok-about", async ({ page }) => {
    await page.locator(".ok-about dt", { hasText: "Para su agente" }).waitFor();
    if (!wide) assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing leaves the phone by the side");
  });
});
