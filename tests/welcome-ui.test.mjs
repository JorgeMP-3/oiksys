// Real BFF, roles and database; identities, plugins and work sections, synthetic.
import { test } from "node:test";
import assert from "node:assert/strict";
import {openProfile} from "../test-support/menu.mjs";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { build, pluginsFixture } from "../test-support/build.mjs";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
import { handleProfile } from "../src/profile.mjs";
import { PUBLIC_ORIGIN, INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url)));
const plugins = JSON.parse(await readFile(pluginsFixture));
const OWNER = "00000000-0000-4000-8000-000000000001";
const expectedTools = {
  admin: ["plane", "anuncios", "crm", "tableros", "administracion", "mcp", "correo", "vault", "issues", "webs", "github"],
  management: ["plane", "anuncios", "crm", "tableros", "administracion", "mcp", "correo", "vault", "issues", "webs", "github"],
  studio: ["plane", "tableros", "mcp", "issues", "webs", "github"],
  paid: ["plane", "anuncios", "crm", "mcp", "issues", "webs"],
  accounts: ["plane", "anuncios", "crm", "tableros", "mcp", "correo", "issues", "webs"],
  agile: ["plane", "mcp", "issues", "webs"],
  administration: ["plane", "administracion", "mcp", "correo", "vault", "issues", "webs"],
};

async function setup(t) {
  const directory = await tempDir(t, "welcome-ui-"), dist = join(directory, "dist"), identities = new Map();
  await build(dist);
  const server = createBffServer({ dist, websDir: join(directory, "webs"),
    key: randomBytes(32), secret: "synthetic-welcome-only-" + "s".repeat(40), ownerIds: [OWNER], matrix, workspace: "demo" }, {
    db: await testDb(t), fetchImpl: async (url, options) => {
      assert.equal(url, INTERNAL_ORIGIN + "/nexo/me?workspace=demo");
      const identity = identities.get(options.headers.authorization.slice(7)); assert(identity);
      return Response.json({ schema_version: "nexo-me.v1", user: { id: identity.id, display_name: "Persona de prueba" },
        workspace: { slug: "demo", role: identity.guest ? 5 : 15 }, projects: [] });
    },
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  async function login(role, id = randomUUID()) {
    const token = randomUUID(), guest = role === "client";
    identities.set(token, { id, guest }); await server.roleStore.seen({ id, is_guest: guest, display_name: "Persona de prueba" });
    if (role && !guest) assert.equal((await server.roleStore.confirm({ id: OWNER, is_owner: true, can_manage_roles: true }, id, role)).status, 200);
    await handleProfile({ method: "PUT", userId: id, db: server.db, body: { status: "skipped" } });
    const session = await server.sessionStore.create({ access_token: token, refresh_token: "synthetic-refresh", expires_at: Date.now() + 3600000, user: { id } });
    return { id, cookie: session.cookie };
  }
  async function pageFor(role, width = 1280) {
    const identity = await login(role), context = await browser.newContext({ viewport: { width, height: 900 }, locale: "es-ES", serviceWorkers: "block" });
    async function cookie(value) { await context.addCookies([{ name: "__Host-nexo", value, url: PUBLIC_ORIGIN, secure: true, httpOnly: true, sameSite: "Lax" }]); }
    await cookie(identity.cookie);
    const media = [], errors = [], failed = [];
    await context.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url()); assert.equal(url.origin, PUBLIC_ORIGIN, "sin destinos externos");
      if (/\.(mp4|vtt)$/.test(url.pathname)) media.push(url.pathname);
      if (url.pathname.startsWith("/api/sections/")) return route.fulfill({ json: { items: [], today: { items: [], total: 0 }, total: 0, next_cursor: {} } });
      if (url.pathname.startsWith("/api/issues/")) return route.fulfill({ status: 401, json: {} });
      const headers = { ...await request.allHeaders(), host: url.host }; delete headers[":authority"];
      const response = await new Promise((resolve, reject) => {
        const req = httpRequest({ hostname: "127.0.0.1", port: server.address().port, path: url.pathname + url.search, method: request.method(), headers }, res => {
          const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => resolve({ status: res.statusCode,
            headers: Object.fromEntries(Object.entries(res.headers).filter(([k]) => !["connection", "transfer-encoding", "keep-alive"].includes(k)).map(([k, v]) => [k, Array.isArray(v) ? v.join("\n") : String(v)])), body: Buffer.concat(chunks) }));
        }); req.on("error", reject); req.end(request.postDataBuffer());
      }).catch(error => { failed.push(`${url.pathname}: ${error.code ?? error.message}`); return null; });
      // Playwright does not intercept the request that follows a fulfilled redirect: it would leave for the real
      // origin. A navigation redirect is replayed as a new navigation, which comes back through this route. A
      // refresh, not a script: the BFF's own CSP travels with the answer and forbids inline scripts.
      const location = response && response.status >= 300 && response.status < 400 && request.isNavigationRequest() && response.headers.location;
      if (location) {
        const target = new URL(location, url); assert.equal(target.origin, PUBLIC_ORIGIN, "sin redirecciones externas");
        const { location: _, "content-length": __, ...rest } = response.headers;
        return route.fulfill({ status: 200, headers: { ...rest, "content-type": "text/html; charset=utf-8" }, body: `<!doctype html><meta http-equiv="refresh" content="0;url=${target.href.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`)}">` });
      }
      if (response) await route.fulfill(response); else await route.abort("failed");
    });
    const page = await context.newPage(); page.setDefaultTimeout(30_000); page.on("pageerror", error => errors.push(error.message));
    return { page, context, identity, cookie, errors, media, failed };
  }
  return { pageFor, login, server };
}

// readyState >= 2 as always; if it does not arrive, the error says how the video is and what the proxy did not deliver
// (#112).
async function videoReady(page, failed = []) {
  try { await page.waitForFunction(() => document.querySelector(".nx-player video").readyState >= 2); }
  catch (error) {
    const video = await page.locator(".nx-player video").evaluate(v => ({ src: v.currentSrc, readyState: v.readyState, networkState: v.networkState,
      error: v.error?.code ?? null, paused: v.paused, open: v.closest("dialog").open })).catch(e => e.message);
    throw new Error(`${error.message} · vídeo: ${JSON.stringify(video)} · sin entregar: ${JSON.stringify(failed)}`, { cause: error });
  }
}

for (const width of [1280, 390]) test(`bienvenida: los ocho roles desde el BFF, herramientas/plugins/vídeos y cliente fuera (${width})`, { skip: !browserModule }, async t => {
  const f = await setup(t);
  for (const role of matrix.roles) {
    const { page, context, errors, media } = await f.pageFor(role.id, width);
    const response = await page.goto(PUBLIC_ORIGIN + "/bienvenida/");
    if (role.id === "client") {
      assert.match(await response.text(), /<h1>Tu proyecto<\/h1>/);
      assert.equal(await page.locator("[data-welcome]").count(), 0);
      assert.doesNotMatch(await response.text(), /data-plugin-install|data-welcome-role|welcome\.js/);
    } else {
      const welcome = page.locator("[data-welcome]"); await welcome.waitFor({ state: "visible" });
      assert.match(await welcome.textContent(), new RegExp(role.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.deepEqual((await welcome.locator("[data-welcome-tool]").evaluateAll(nodes => nodes.map(n => n.dataset.welcomeTool))).sort(), [...expectedTools[role.id]].sort());
      assert.deepEqual(await welcome.locator("[data-plugin-install]").evaluateAll(nodes => nodes.map(n => n.dataset.pluginInstall)), plugins.manifest.roles[role.id].install.filter(id => role.id !== "studio" || id !== "videos-explicativos"));
      assert.deepEqual(await welcome.locator("[data-plugin-pending]").evaluateAll(nodes => nodes.map(n => n.dataset.pluginPending)), plugins.manifest.roles[role.id].pending);
      assert.equal(await welcome.locator("[data-plugin-pending] a").count(), 0);
      for (const href of await welcome.locator("[data-plugin-install]").evaluateAll(nodes => nodes.map(n => n.href))) assert(href.endsWith(`/blob/${plugins.source.commit}/INSTALACION.md`));
      for (const id of ["nexo", "plane", "incidencias", "claude", "chatgpt", "webs-comparar"]) assert.equal(await welcome.locator(`[data-play="${id}"]`).count(), 1);
      assert.equal(await welcome.locator('[data-welcome-tool="grapheus"]').count(), 0);
      assert.equal(await welcome.locator('[data-tool="github"]').count(), ["admin", "management", "studio"].includes(role.id) ? 3 : 0);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert.deepEqual(media, []);
    }
    assert.deepEqual(errors, []); await context.close();
  }
});

test("bienvenida studio: base y diseño primero, requisitos, vídeo opcional y GitHub del kit", { skip: !browserModule }, async t => {
  const f = await setup(t), install = `https://github.com/empresa-ejemplo/plugins/blob/${plugins.source.commit}/INSTALACION.md`;
  for (const width of [1280, 390]) for (const theme of ["light", "dark"]) {
    const { page, context, errors } = await f.pageFor("studio", width);
    await page.goto(PUBLIC_ORIGIN + "/bienvenida/");
    const welcome = page.locator("[data-welcome]"); await welcome.waitFor({ state: "visible" });
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    assert.deepEqual(await welcome.locator("[data-plugin-install]").evaluateAll(nodes => nodes.map(n => n.dataset.pluginInstall)), ["guia-de-inicio", "grapheus-diseno"]);
    const later = welcome.locator('[data-plugin-deferred="videos-explicativos"]');
    assert.match(await later.textContent(), /Para otro día: baja varios GB y tarda/);
    assert.equal(await later.locator(".btn,button,[role=button],[data-plugin-install]").count(), 0);
    assert.equal(await later.getByRole("link", { name: /^Ver instrucciones/ }).getAttribute("href"), install);
    assert.equal(await later.evaluate(node => node === node.parentElement.lastElementChild), true);
    const titleBox = await later.locator("strong").boundingBox(), noteBox = await later.locator("p").boundingBox();
    assert.ok(noteBox.y - titleBox.y - titleBox.height <= 8, "la nota queda junto al nombre del plugin");
    assert.equal(await later.evaluate(node => parseFloat(getComputedStyle(node.querySelector("p")).fontSize) < parseFloat(getComputedStyle(node.querySelector("strong")).fontSize)), true, "el aviso tiene jerarquía secundaria");
    const tops = await welcome.locator(".nx-welcome-plugins").first().locator(":scope > li").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
    if (width === 1280) assert.ok(Math.max(...tops) - Math.min(...tops) < 1, "los tres plugins comparten fila y quedan alineados");
    const requirements = welcome.locator("[data-welcome-requirements]");
    assert.equal(await requirements.textContent(), "Antes de empezar necesitas: invitación a GitHub (equipo diseno), tu cuenta de Claude y ser miembro del proyecto en Plane.");
    assert.equal(await requirements.evaluate(node => Boolean(node.compareDocumentPosition(document.querySelector('[data-welcome-body] [data-plugin-install]')) & Node.DOCUMENT_POSITION_FOLLOWING)), true);
    const github = welcome.locator('[data-welcome-tool="github"] a');
    assert.equal(await github.getAttribute("href"), install + "#1-requisitos-y-copia-del-marketplace");
    assert.match(await github.textContent(), /Copia el kit de diseño en tu Mac/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); assert.deepEqual(errors, []);
    if (process.env.WELCOME_SCREENSHOTS) {
      await mkdir(process.env.WELCOME_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: join(process.env.WELCOME_SCREENSHOTS, `bienvenida-studio-${width}-${theme}.png`), fullPage: true });
      await welcome.locator(".nx-welcome-plugins").first().screenshot({ path: join(process.env.WELCOME_SCREENSHOTS, `plugins-${width}-${theme}.png`) });
    }
    await context.close();
  }
  const { page, context } = await f.pageFor("admin"); await page.goto(PUBLIC_ORIGIN + "/bienvenida/");
  const github = page.locator('[data-welcome-body] [data-welcome-tool="github"] a'); await github.waitFor();
  assert.equal(await github.getAttribute("href"), "/guias/#v-github-repo-rama"); await context.close();
});

test("bienvenida: cierre por persona/rol, página recuperable, Ver como y reproductor con subtítulos", { skip: !browserModule }, async t => {
  const f = await setup(t), { page, context, identity, cookie, errors, media, failed } = await f.pageFor("studio");
  await page.goto(PUBLIC_ORIGIN + "/shell/"); const welcome = page.locator("[data-welcome]"); await welcome.waitFor({ state: "visible" });
  assert.equal(await welcome.locator("[data-play]").count(), 3); assert.deepEqual(media, []);
  await page.getByRole("button", { name: "Ocultar tu bienvenida", exact: true }).click(); await page.reload();
  await page.locator("[data-welcome-link]").waitFor({ state: "visible" }); assert.equal(await welcome.isVisible(), false);
  await page.locator("[data-welcome-link]").click(); await welcome.waitFor({ state: "visible" });
  await welcome.locator('[data-play="plane"]').click(); await videoReady(page, failed);
  assert.equal(await page.locator(".nx-player video track").getAttribute("default"), null);
  const chapter = page.locator("[data-player-chapters] button").last(), expected = Number(await chapter.getAttribute("data-at"));
  await chapter.click(); await page.waitForFunction(at => Math.abs(document.querySelector(".nx-player video").currentTime - at) < 1, expected);
  assert.equal(await page.locator(".nx-player video").evaluate(v => v.error), null);
  await page.locator("[data-player-close]").click();
  // The proposal of the profile does not choose the welcome: only the role confirmed by the BFF.
  assert.equal((await handleProfile({ method: "PUT", userId: identity.id, db: f.server.db, body: { proposed_role: "paid" } })).status, 200);
  await page.reload(); await welcome.waitFor({ state: "visible" });
  assert.equal(await welcome.locator('[data-welcome-tool="tableros"]').count(), 1);
  assert.equal(await welcome.locator('[data-welcome-tool="anuncios"]').count(), 0);
  const other = await f.login("paid"); await cookie(other.cookie); await page.goto(PUBLIC_ORIGIN + "/shell/"); await welcome.waitFor({ state: "visible" });
  assert.equal(await welcome.locator('[data-plugin-install="demo-paid"]').count(), 1);
  const changed = await f.login("paid", identity.id); await cookie(changed.cookie); await page.reload(); await welcome.waitFor({ state: "visible" });
  const admin = await f.login("admin"); await cookie(admin.cookie); await page.reload(); await welcome.waitFor({ state: "visible" });
  await openProfile(page); await page.locator("[data-view-as]").selectOption("paid"); assert.equal(await welcome.locator('[data-plugin-install="demo-paid"]').count(), 1);
  await page.locator("[data-view-as]").selectOption("client"); assert.equal(await welcome.isVisible(), false);
  assert.equal(await page.locator("[data-welcome-link]").isVisible(), false);
  assert.deepEqual(errors, []); await context.close();
});


test("bienvenida: rol sin confirmar y sesión ausente no ofrecen plugins ni vídeos", { skip: !browserModule }, async t => {
  const f = await setup(t), { page, context, errors, media } = await f.pageFor(null, 390);
  await page.goto(PUBLIC_ORIGIN + "/bienvenida/");
  await page.getByText("Tu rol está pendiente de confirmar.", { exact: false }).waitFor();
  assert.equal(await page.locator("[data-welcome]").isVisible(), false);
  assert.equal(await page.locator("[data-welcome-body] [data-plugin-install]").count(), 0);
  await context.clearCookies(); await page.reload();
  await page.getByRole("link", { name: "Entrar con Plane", exact: true }).waitFor();
  assert.equal(await page.locator("[data-welcome]").isVisible(), false);
  assert.deepEqual(media, []); assert.deepEqual(errors, []); await context.close();
});

for (const width of [1280, 390]) test(`bienvenida completa: tres pasos que se marcan y se recuerdan; los demás vídeos, plegados (${width})`, { skip: !browserModule }, async t => {
  const f = await setup(t), { page, context, errors, media } = await f.pageFor("studio", width);
  await page.goto(PUBLIC_ORIGIN + "/bienvenida/");
  const welcome = page.locator("[data-welcome]"); await welcome.waitFor({ state: "visible" });
  assert.deepEqual(await welcome.locator("[data-welcome-step]").evaluateAll(n => n.map(x => x.dataset.welcomeStep)), ["herramientas", "plugins", "videos"]);
  assert.equal(await welcome.locator('[data-welcome-step="videos"] [data-play]').count(), 3);
  const more = welcome.locator(".nx-welcome-more");
  assert.equal(await more.evaluate(d => d.open), false, "los demás vídeos del rol empiezan plegados");
  assert.match(await more.locator(":scope > summary").textContent(), /^Más vídeos para tu rol \(\d+\)$/);
  assert.equal(await welcome.locator("[data-steps-progress]").textContent(), "0 de 3 pasos hechos");
  if (width === 390) {
    const tops = await welcome.locator('[data-welcome-step="herramientas"] [data-welcome-tool]').evaluateAll(n => n.map(x => Math.round(x.getBoundingClientRect().top)));
    assert.equal(tops[0], tops[1], "en el móvil, las herramientas van de dos en dos");
  }
  const done = welcome.locator('[data-welcome-step="plugins"] [data-step-done]');
  assert.ok((await done.boundingBox()).height >= 44);
  await done.click();
  assert.equal(await done.getAttribute("aria-pressed"), "true");
  assert.equal(await welcome.locator("[data-steps-progress]").textContent(), "1 de 3 pasos hechos");
  await page.reload(); await welcome.waitFor({ state: "visible" });
  assert.equal(await welcome.locator('[data-welcome-step="plugins"]').getAttribute("data-done"), "", "se recuerda en este navegador");
  for (const id of ["herramientas", "videos"]) await welcome.locator(`[data-welcome-step="${id}"] [data-step-done]`).click();
  assert.equal(await welcome.locator("[data-steps-progress]").textContent(), "Ya lo tienes todo listo.");
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  t.diagnostic(`${width}px: ${height}px de página (${(height / 844).toFixed(1)} pantallas)`);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.deepEqual(media, []); assert.deepEqual(errors, []); await context.close();
});

test("bienvenida: si la lista de vídeos falla una vez, el siguiente clic la vuelve a pedir (#112)", { skip: !browserModule }, async t => {
  const f = await setup(t), { page, context, errors } = await f.pageFor("studio");
  let cuts = 1;
  await page.route("**/guias/videos.json", route => cuts-- > 0 ? route.abort("connectionreset") : route.fallback());
  await page.goto(PUBLIC_ORIGIN + "/bienvenida/"); const welcome = page.locator("[data-welcome]"); await welcome.waitFor({ state: "visible" });
  const failure = page.waitForEvent("requestfailed", r => r.url().endsWith("/guias/videos.json"));
  await welcome.locator('[data-play="plane"]').click(); await failure;
  assert.equal(await page.locator(".nx-player").evaluate(d => d.open), false);
  // Before, the failure stayed saved and this click did nothing either.
  await welcome.locator('[data-play="plane"]').click(); await videoReady(page);
  assert.deepEqual(errors, []); await context.close();
});
