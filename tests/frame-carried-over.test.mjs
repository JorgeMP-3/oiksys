// What a person did in the previous interface and does now in the frame (oiksys-frame.v1): the notices of the person's
// clients, the series of Resultados and the emergency link.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { closeWhole } from "../test-support/close-whole.mjs";
import { writePages } from "../test-support/written-pages.mjs";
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
    await writePages(page, { matrix, user: { id: "1", display_name: "Persona", role: "paid", is_guest: false, ...user } });
    await page.goto(base + path);
    return { page, asked, errors, close: () => closeWhole(context) };
  }
  const link = (page, name) => page.locator("#ok-rail").getByRole("link", { name, exact: true });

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
      await closeWhole(context);
    }
    // Anything else after #emergencia= is not a code: nothing is sent.
    const context = await browser.newContext(), page = await context.newPage(); let calls = 0;
    await page.route("**/auth/callback", (r) => { calls++; return r.abort(); });
    await page.goto(base + "/next/entrada/#emergencia=corto"); await page.waitForTimeout(300);
    assert.equal(calls, 0);
    await closeWhole(context);
  });
});
