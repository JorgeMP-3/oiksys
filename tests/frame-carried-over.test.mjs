// What a person did in the previous interface and does now in the frame (oiksys-frame.v1): the parts of Mi perfil that
// depend on the role, «Ver como», the notices of the person's clients, the series of Resultados and the emergency link.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { INSTALLATION } from "../src/installation.mjs";
import { profilePage } from "../src/render-frame.mjs";
import { clientNotices } from "../public/_frame/v1/client-notices.js";
import T from "../public/_frame/v1/es.js";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const read = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const matrix = await read("../content/roles.json"), PLUGINS = (await read("../test-support/plugins-fixture.json")).manifest.roles;
const site = { installation: { name: "Empresa Ejemplo", theme: "company", plane: "https://plane.example" } };
const NOTICES = { schema_version: "oiksys.bff.avisos.v1", hay_mas: false, avisos: [
  { app: "anuncios", titulo: "Anuncio nuevo en Meta", cliente: { id: "cl_1", nombre: "Grupo <b>Sur</b>" }, cuantos: 3, ultimo_en: "2026-11-02T10:00:00.000Z", detalle: { con_encargo: false }, enlace: "/anuncios/?cliente=cl_1" },
  { app: "crm", titulo: "Resultados del CRM actualizados", cliente: { id: "cl_2", nombre: "Vivero Norte" }, cuantos: 1, ultimo_en: "no es una fecha", detalle: {}, enlace: "/crm/" },
  { app: "nadie", titulo: "x", cliente: { nombre: "x" }, enlace: "/x/" },
  { app: "crm", titulo: "x", cliente: { nombre: "x" }, enlace: "//evil.example/" }] };

test("the notices of the person's clients: only known applications and links of this site; an unknown answer is none", () => {
  const rows = clientNotices(NOTICES, new Date("2026-11-20T10:00:00Z"));
  assert.deepEqual(rows.map(({ href, client, text, when }) => [href, client, text, when?.iso ?? null]), [
    ["/anuncios/?cliente=cl_1", "Grupo <b>Sur</b>", "Anuncio nuevo en Meta (3), sin pieza vinculada", "2026-11-02T10:00:00.000Z"],
    ["/crm/", "Vivero Norte", "Resultados del CRM actualizados", null]]);
  for (const body of [null, {}, { schema_version: "oiksys.bff.avisos.v2", avisos: NOTICES.avisos }, { ...NOTICES, avisos: "x" }]) assert.deepEqual(clientNotices(body), []);
});

test("Mi perfil: what depends on the person comes hidden, and each role has the plugins of the installation", () => {
  const plugins = { source: { repository: "empresa-ejemplo/plugins", commit: "0".repeat(40) }, manifest: { roles: {
    studio: { install: ["plantillas"], pending: ["revision"] }, paid: { install: ["guia"], pending: [] }, agile: { install: [], pending: [] }, client: { install: [], pending: [] } } } };
  const html = profilePage({ site, lockup: "", matrix, plugins });
  assert.deepEqual([...html.matchAll(/data-ok-plugins="([a-z]+)" hidden/g)].map((m) => m[1]), ["studio", "paid"], "a role with nothing to install has no card");
  assert.equal(html.split(`href="https://github.com/empresa-ejemplo/plugins/blob/${"0".repeat(40)}/INSTALACION.md"`).length - 1, 2);
  assert.ok(html.includes("plantillas") && html.includes("revision") && html.split(T.agent.plugins.studio).length === 2);
  for (const mark of ["data-ok-second-factor hidden", "data-ok-view-as-section hidden", "data-ok-app-prefs-section hidden", 'data-ok-app-prefs="ads" hidden']) assert.ok(html.includes(mark), mark);
  assert.ok(html.includes(`href="${INSTALLATION.secondFactor}"`));
  // The menu of a client is not one of the frame's: guests have their own page.
  const options = [...html.slice(html.indexOf('id="ok-view-as"')).split("</select>")[0].matchAll(/<option value="([a-z]*)"/g)].map((m) => m[1]);
  assert.deepEqual(options, ["", ...matrix.roles.map((role) => role.id).filter((id) => id !== "client")]);
  // Without the matrix (a page built alone in a test) those parts are not there.
  assert.doesNotMatch(profilePage({ site, lockup: "" }), /data-ok-view-as|data-ok-app-prefs|data-ok-plugins/);
});

test("in a browser: what each person sees of all that", { skip: !browserModule && "needs the pinned browser", timeout: 180_000 }, async (t) => {
  const { chromium } = await import(browserModule);
  const dist = await tempDir(t, "frame-carried-"), browser = await chromium.launch({ headless: true });
  await build(dist);
  const server = createPortalServer({ dist }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function open(path, user = {}, extra = {}, answers = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "es-ES", timezoneId: "Europe/Madrid" }), page = await context.newPage(), asked = [], errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/auth/session", (r) => r.fulfill({ json: { authenticated: true, csrf_token: "csrf", workspace: { slug: "demo" }, capabilities: {}, frame_default: true, plane_connected: true, ...extra,
      user: { id: "1", display_name: "Persona", role: "paid", is_guest: false, projects: [{ id: "11111111-1111-4111-8111-111111111111", name: "Uno" }], ...user } } }));
    await page.route("**/api/**", (r) => {
      const url = new URL(r.request().url()); asked.push(url.pathname + url.search);
      const answer = answers[url.pathname];
      return r.fulfill(answer ? (typeof answer === "function" ? answer(url) : { json: answer }) : { status: 404, json: { error: { code: "not_found" } } });
    });
    await page.goto(base + path);
    return { page, asked, errors, close: () => context.close() };
  }
  const link = (page, name) => page.locator("#ok-rail").getByRole("link", { name, exact: true });

  await t.test("somebody of the team: the preferences of what their menu has, the plugins of their role, no «Ver como»", async () => {
    for (const [role, ads] of [["paid", true], ["agile", false]]) {
      const { page, errors, close } = await open("/next/perfil/", { role }, { login_propio: role === "paid" });
      await link(page, "Clientes").waitFor();
      assert.equal(await link(page, "Anuncios").count(), ads ? 1 : 0, role);
      const mail = page.getByRole("link", { name: "Correo de Anuncios" });
      assert.equal(await mail.isVisible().catch(() => false), ads, role);
      if (ads) assert.equal(await mail.getAttribute("href"), "/anuncios/correo/");
      assert.equal(await page.getByRole("heading", { name: T.profile.apps }).count(), ads ? 1 : 0, role);
      assert.deepEqual(await page.locator("[data-ok-plugins]:visible").evaluateAll((cards) => cards.map((card) => card.dataset.okPlugins)), [role]);
      assert.deepEqual(await page.locator(`[data-ok-plugins="${role}"] li`).allTextContents(), [...PLUGINS[role].install, ...PLUGINS[role].pending]);
      assert.equal(await page.locator("[data-ok-view-as-section]").isVisible(), false);
      // The second factor belongs to who signs in with an account of the installation.
      assert.equal(await page.locator("[data-ok-second-factor]").isVisible(), role === "paid");
      assert.deepEqual(errors, []);
      await close();
    }
  });

  await t.test("who administers sees the menu of another role, and their own again", async () => {
    const { page, asked, errors, close } = await open("/next/perfil/", { role: "admin", can_manage_roles: true });
    const choice = page.getByLabel(T.profile.viewAs.label, { exact: true }), notice = page.locator("[data-ok-view-as-notice]"), before = asked.length;
    await choice.waitFor();
    assert.equal(await link(page, "Administración").isVisible(), true);
    await choice.selectOption("agile");
    await notice.waitFor();
    assert.equal(await notice.textContent(), "Vista de Agile Coach. Sigues usando tu identidad y tus permisos.");
    for (const [name, there] of [["Anuncios", 0], ["Administración", 0], ["CRM", 1], ["Inicio", 1]]) assert.equal(await link(page, name).count(), there, name);
    assert.equal(await page.getByRole("link", { name: "Correo de Anuncios" }).count(), 0);
    assert.deepEqual(await page.locator("[data-ok-plugins]:visible").evaluateAll((cards) => cards.map((card) => card.dataset.okPlugins)), ["agile"]);
    await choice.selectOption("management");
    assert.equal(await link(page, "Administración").count(), 1);
    await choice.selectOption("");
    await notice.waitFor({ state: "hidden" });
    for (const name of ["Anuncios", "Administración"]) assert.equal(await link(page, name).count(), 1, name);
    // It only changes what is drawn: the name, the role of the person and the session stay, and nothing is asked.
    assert.equal(await page.locator("[data-ok-role]").textContent(), "Administrador");
    assert.deepEqual(asked.slice(before).filter((url) => !/personal-tokens|whatsapp|profile|my-|clientes|administrators|herramientas|\/salud$/.test(url)), []);
    // Whether each module is up is asked once, however many menus are drawn.
    const health = asked.filter((url) => url.endsWith("/salud"));
    assert.equal(new Set(health).size, health.length, String(health));
    // And it is not kept: the page opens with the person's own menu.
    await choice.selectOption("agile"); await notice.waitFor(); await page.reload(); await choice.waitFor();
    assert.deepEqual([await choice.inputValue(), await link(page, "Anuncios").count()], ["", 1]);
    assert.deepEqual(errors, []);
    await close();
  });

  await t.test("Inicio: the notices of the person's clients, only where the session offers them", async () => {
    const on = await open("/next/", {}, { capabilities: { eventos_avisos: true } }, { "/api/inicio/avisos": NOTICES });
    const block = on.page.locator("[data-ok-client-notices]");
    await block.waitFor();
    assert.equal(await block.locator("li").count(), 2);
    assert.equal(await block.getByRole("link", { name: /Anuncio nuevo en Meta \(3\), sin pieza vinculada/ }).getAttribute("href"), "/anuncios/?cliente=cl_1");
    assert.ok((await block.textContent()).includes("Grupo <b>Sur</b>") && (await block.textContent()).includes("En CRM"));
    assert.deepEqual(on.errors, []);
    await on.close();
    for (const [capabilities, answer, reads] of [[{}, NOTICES, 0], [{ eventos_avisos: true }, { ...NOTICES, avisos: [] }, 1], [{ eventos_avisos: true }, undefined, 1]]) {
      const off = await open("/next/", {}, { capabilities }, answer ? { "/api/inicio/avisos": answer } : {});
      await off.page.waitForLoadState("networkidle");
      assert.equal(await off.page.locator("[data-ok-client-notices]").isVisible(), false);
      assert.equal(off.asked.filter((url) => url === "/api/inicio/avisos").length, reads);
      await off.close();
    }
  });

  await t.test("Resultados: the series by days or by weeks, and one read when weeks are already asked for", async () => {
    const series = [], { page, close } = await open("/next/resultados/", {}, {}, { "/api/sections/results": (url) => { series.push(url.searchParams.get("granularity")); return { status: 409, json: { error: { code: "read_limit" } } }; } });
    await page.getByLabel(T.results.project, { exact: true }).selectOption({ label: "Uno" });
    await page.getByRole("button", { name: T.results.go }).click();
    await page.getByText(T.results.failed["too-big"][0]).waitFor();
    assert.deepEqual(series, ["day", "week"], "too large by days: asked again by weeks");
    await page.getByLabel(T.results.series, { exact: true }).selectOption("week");
    await page.getByRole("button", { name: T.results.go }).click();
    await page.waitForFunction(() => document.querySelector("[data-ok-report]").getAttribute("aria-busy") === "false");
    assert.deepEqual(series, ["day", "week", "week"]);
    await close();
  });

  await t.test("the emergency link: its code leaves the address at once and goes only in the body", async () => {
    const code = "A".repeat(43);
    for (const [answer, said] of [[{ status: 400, json: {} }, "emergencia-no-valida"], [null, "emergencia-fallida"], [{ json: { ok: true } }, null]]) {
      const context = await browser.newContext({ locale: "es-ES" }), page = await context.newPage(), sent = [], addresses = [];
      page.on("request", (request) => addresses.push(request.url()));
      await page.route("**/auth/callback", (r) => { sent.push([r.request().method(), r.request().postData()]); return answer ? r.fulfill(answer) : r.abort(); });
      await page.goto(base + "/next/entrada/#emergencia=" + code);
      if (said) {
        await page.locator(`[data-ok-notice="${said}"]`).waitFor();
        assert.equal(await page.locator("[data-ok-notice]:visible").count(), 1);
        assert.equal(page.url(), base + "/next/entrada/");
      } else await page.waitForURL(base + "/next/");
      assert.deepEqual(sent, [["POST", JSON.stringify({ emergency: code })]]);
      assert.ok(addresses.every((url) => !url.includes(code)));
      await context.close();
    }
    // Anything else after #emergencia= is not a code: nothing is sent.
    const context = await browser.newContext(), page = await context.newPage(); let calls = 0;
    await page.route("**/auth/callback", (r) => { calls++; return r.abort(); });
    await page.goto(base + "/next/entrada/#emergencia=corto"); await page.waitForTimeout(300);
    assert.equal(calls, 0);
    await context.close();
  });
});
