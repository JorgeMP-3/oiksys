// The block «Avisos de tus clientes» of Inicio , with a browser: a synthetic Eventos delivers to the
// real BFF, and each person sees only the clients they may read. Off, the block does not appear and nobody asks for it.
// BFF, roles, permissions and register are real; Plane, identities and work sections are synthetic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { createBffServer } from "../src/server.mjs";
import { createIdentitySigner } from "../src/identity/jwt.mjs";
import { ClientRegistry } from "../src/clients.mjs";
import { RECEIVE_PATH, sign } from "../src/events.mjs";
import { handleProfile } from "../src/profile.mjs";
import { testDb } from "../test-support/pg.mjs";
import { PUBLIC_ORIGIN, INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url)));
const OWNER = "00000000-0000-4000-8000-000000000001", P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222";
const SECRET = "whsec_" + Buffer.alloc(32, 7).toString("base64");
const CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz";
const owner = { id: OWNER, is_owner: true, role: "admin", can_manage_roles: true };

async function setup(t, events) {
  const directory = await tempDir(t, "eventos-ui-"), dist = join(directory, "dist"), identities = new Map();
  await build(dist);
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 }), signer = createIdentitySigner({ privateKey: keys.privateKey, kid: "synthetic" });
  const server = createBffServer({ dist, websDir: join(directory, "webs"), key: randomBytes(32), secret: "synthetic-eventos-" + "s".repeat(40),
    ownerIds: [OWNER], matrix, workspace: "demo", identity: { signer, isInternalRequest: async (req, purpose) => purpose === "proxy" }, events }, {
    db: await testDb(t), fetchImpl: async (url, options) => {
      if (url !== INTERNAL_ORIGIN + "/nexo/me?workspace=demo") return new Response("{}", { status: 503 });
      const id = identities.get(options.headers.authorization.slice(7)); assert(id);
      return Response.json({ schema_version: "nexo-me.v1", user: { id, display_name: "Persona de prueba" }, workspace: { slug: "demo", role: 15 }, projects: [] });
    },
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  // Ana has the CRM of Óptica Nortelia; Bea, that of Hotel del Sur. Both are of Paid.
  await server.roleStore.seen({ id: OWNER, is_guest: false, display_name: "Propietaria" });
  const registry = new ClientRegistry(server.db, () => 1), yes = async () => true;
  const north = (await registry.create(OWNER, { name: "Óptica Nortelia", plane_project_id: P1 }, yes)).id;
  const south = (await registry.create(OWNER, { name: "Hotel del Sur", plane_project_id: P2 }, yes)).id;
  async function person(project) {
    const id = randomUUID();
    await server.roleStore.seen({ id, is_guest: false, display_name: "Persona de prueba" });
    assert.equal((await server.roleStore.confirm(owner, id, "paid")).status, 200);
    await handleProfile({ method: "PUT", userId: id, db: server.db, body: { status: "skipped" } });
    const { version } = (await server.permisosStore.read(owner)).body;
    const as = tx => server.roleStore.effective({ id: OWNER, is_guest: false }, tx).then(me => me.can_manage_roles ? me : null);
    assert.equal((await server.permisosStore.update(owner, { version, changes: [{ kind: "persona", user_id: id, app: "crm", action: "leer", clients: [project] },
      { kind: "persona", user_id: id, app: "clientes", action: "leer", clients: [project === P1 ? north : south] }] }, as)).status, 200);
    return id;
  }
  // Synthetic Eventos: the signed POST of §7, like the dispatcher.
  async function deliver(client) {
    const id = "ev_" + [...randomBytes(26)].map(b => CROCKFORD[b & 31]).join(""), ts = Math.floor(Date.now() / 1000), change = randomUUID();
    const body = JSON.stringify({ schema_version: "oiksys.eventos.v1", id, tipo: "crm.resultados.actualizados", version_tipo: 1, emisor: "crm",
      origen: "salida", entidad: { tipo: "fuente_crm", id: `crm:${randomUUID()}`, cliente: client }, secuencia: null,
      actor: { tipo: "automatizacion", id: "crmnav", via: "servicio" }, ocurrido_en: new Date(Date.now() - 20 * 60_000).toISOString(),
      correlacion: null, datos: { cambio: change, lote: change, origen: "crmnav", desde: "2026-11-03", hasta: "2026-11-04" } });
    const response = await fetch(origin + RECEIVE_PATH, { method: "POST", body, headers: { "content-type": "application/json", "webhook-id": id,
      "webhook-timestamp": String(ts), "webhook-signature": sign(SECRET, id, ts, body), "oiksys-suscripcion": "bff-inicio-crm",
      "oiksys-evento-tipo": "crm.resultados.actualizados" } });
    return response.status;
  }
  async function home(id, width = 1280) {
    const token = randomUUID(); identities.set(token, id);
    const session = await server.sessionStore.create({ access_token: token, refresh_token: "synthetic-refresh", expires_at: Date.now() + 3600000, user: { id } });
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: "es-ES", serviceWorkers: "block" });
    await context.addCookies([{ name: "__Host-nexo", value: session.cookie, url: PUBLIC_ORIGIN, secure: true, httpOnly: true, sameSite: "Lax" }]);
    const errors = [], notices = [];
    await context.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url()); assert.equal(url.origin, PUBLIC_ORIGIN, "no outside destinations");
      if (url.pathname === "/api/inicio/avisos") notices.push(url.pathname);
      if (url.pathname.startsWith("/api/sections/")) return route.fulfill({ json: { items: [], today: { items: [], total: 0 }, total: 0, next_cursor: {} } });
      if (url.pathname.startsWith("/api/issues/") || url.pathname.startsWith("/api/anuncios/")) return route.fulfill({ status: 401, json: {} });
      const headers = { ...await request.allHeaders(), host: url.host }; delete headers[":authority"];
      const response = await new Promise((resolve, reject) => {
        const req = httpRequest({ hostname: "127.0.0.1", port: server.address().port, path: url.pathname + url.search, method: request.method(), headers }, res => {
          const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => resolve({ status: res.statusCode,
            headers: Object.fromEntries(Object.entries(res.headers).filter(([k]) => !["connection", "transfer-encoding", "keep-alive"].includes(k)).map(([k, v]) => [k, Array.isArray(v) ? v.join("\n") : String(v)])), body: Buffer.concat(chunks) }));
        }); req.on("error", reject); req.end(request.postDataBuffer());
      }).catch(() => null);
      if (response) await route.fulfill(response); else await route.abort("failed");
    });
    const page = await context.newPage(); page.setDefaultTimeout(30_000); page.on("pageerror", error => errors.push(error.message));
    await page.goto(PUBLIC_ORIGIN + "/next/?ver=llegado");
    await page.locator(".ok-row, .ok-none, .ok-problem").first().waitFor();
    return { page, errors, avisos: notices };
  }
  return { server, entregar: deliver, persona: person, inicio: home, norte: north, sur: south };
}

test("Inicio with notices of Eventos: Ana sees her client with its link to the CRM; Bea, who does not have it, does not see the block", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 90_000 }, async t => {
  const { entregar: deliver, persona: person, inicio: home, norte: north } = await setup(t, { secrets: new Map([["bff-inicio-crm", [SECRET]]]) });
  const ana = await person(P1), bea = await person(P2);
  assert.deepEqual([await deliver(north), await deliver(north)], [200, 200]);

  const anaView = await home(ana), block = anaView.page.locator('[data-key^="clients:"]');
  await block.first().waitFor({ state: "visible" });
  assert.equal(await block.count(), 1, "grouped: one client and one kind");
  // What could not be read is said over the rows and moves them: the list takes no press for a quarter of a second (`settling`, work-controls.js).
  await anaView.page.locator(".ok-problem.is-list").waitFor();
  await anaView.page.waitForTimeout(300);
  await block.locator(".ok-row-main").click();
  await anaView.page.locator('.ok-lead a[href="/crm/"]').waitFor();
  const text = await block.innerText();
  assert.match(text, /Resultados del CRM actualizados \(2\)/);
  assert.match(text, /Óptica Nortelia/);
  assert.match(text, /\d{1,2}:\d{2}|ayer|[Hh]ace|[Aa]hora/);
  assert.doesNotMatch(await anaView.page.locator("[data-ok-home]").innerText(), /Hotel del Sur/);
  // A screenshot to review the design (outside the repository): EVENTOS_UI_CAPTURAS=<directory>.
  if (process.env.EVENTOS_UI_CAPTURAS) { await block.scrollIntoViewIfNeeded(); await anaView.page.screenshot({ path: join(process.env.EVENTOS_UI_CAPTURAS, "inicio-ana.png") }); }
  // On the phone, the same block, without going out of the screen.
  const phone = await home(ana, 390);
  await phone.page.locator('[data-key^="clients:"]').waitFor({ state: "visible" });
  assert.ok(await phone.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "without overflowing at 390 px");
  assert.deepEqual([...anaView.errors, ...phone.errors], []);

  const beaView = await home(bea);
  for (let i = 0; i < 50 && !beaView.avisos.length; i++) await beaView.page.waitForTimeout(100);
  await beaView.page.waitForTimeout(300);
  assert.equal(await beaView.page.locator('[data-key^="clients:"]').count(), 0, "no notices, no rows");
  assert.deepEqual(beaView.avisos, ["/api/inicio/avisos"]);
  assert.deepEqual(beaView.errors, []);
});

test("Inicio with Eventos off: the block does not exist for anybody and nothing is asked for", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 60_000 }, async t => {
  const { entregar: deliver, persona: person, inicio: home, norte: north } = await setup(t, null);
  const ana = await person(P1);
  assert.equal(await deliver(north), 404);
  const { page, errors, avisos: notices } = await home(ana);
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-key^="clients:"]').count(), 0);
  assert.deepEqual(notices, [], "without the capability in the session, Inicio does not ask for the notices");
  assert.deepEqual(errors, []);
});
