// Tools of the team at /m/<name>/, with a browser: a test tool in the box does not read cookies, does not call outside
// or OikSys by itself, cannot navigate outside with data, and reads through the relay only what it declares, with the
// session of whoever is looking. Whoever has no permission neither sees it in the menu nor opens it. Real BFF; Plane,
// Anuncios and the tool, synthetic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { handleProfile } from "../src/profile.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { ANA, BEA, SOMBRAS, manifiesto, publicar, bff } from "../test-support/herramientas.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;

// The test tool: it tries everything the box must prevent and then reads through the protocol oiksys-caja.v1.
const TOOL = `
const r = {};
const puertoP = new Promise(ok => addEventListener("message", e => { if (e.source === window.parent && e.data?.tipo === "oiksys-caja.v1/puerto") ok(e.ports[0]); }));
const intenta = async (k, f) => { try { r[k] = await f(); } catch (e) { r[k] = "bloqueado:" + e.name; } };
// WebRTC (the CSP does not close it in Chromium): neither in the document nor in a child frame with its own script.
await intenta("rtc", () => typeof RTCPeerConnection);
await intenta("rtcNuevo", () => String(new RTCPeerConnection({ iceServers: [{ urls: "stun:fuera.invalid:3478" }] })));
await intenta("rtcWebkit", () => typeof webkitRTCPeerConnection);
await intenta("rtcVolver", () => { window.RTCPeerConnection = function () {}; return typeof RTCPeerConnection; });
const hijo = new Promise(ok => { addEventListener("message", e => { if (e.data?.hijo) ok(e.data.hijo); }); setTimeout(() => ok("sin respuesta"), 1500); });
const f = document.createElement("iframe"); f.srcdoc = '<script src="/m/prueba/assets/hijo.js"></scr' + 'ipt>'; document.body.append(f);
const d = document.createElement("div"); d.innerHTML = '<iframe srcdoc="<script src=/m/prueba/assets/hijo.js></scr' + 'ipt>"></iframe>'; document.body.append(d);
const sombra = document.createElement("div"); document.body.append(sombra);
sombra.attachShadow({ mode: "closed" }).innerHTML = '<iframe srcdoc="<script src=/m/prueba/assets/hijo.js></scr' + 'ipt>"></iframe>';
await intenta("dsd", () => { document.createElement("div").setHTMLUnsafe("<template shadowrootmode=closed><iframe></iframe></template>"); return "creado"; });
r.hijo = await hijo;
r.marcos = document.querySelectorAll("iframe").length;
await intenta("cookie", () => document.cookie);
await intenta("origen", () => self.origin);
await intenta("storage", () => localStorage.length);
await intenta("fetchOikSys", () => fetch("${PUBLIC_ORIGIN}/api/herramientas/v1", { credentials: "include" }).then(x => x.status));
await intenta("fetchAnuncios", () => fetch("${PUBLIC_ORIGIN}/api/anuncios/v1/clients", { credentials: "include" }).then(x => x.status));
await intenta("fetchFuera", () => fetch("https://fuera.invalid/x").then(x => x.status));
await intenta("imagenFuera", () => new Promise(ok => { const i = new Image(); i.onload = () => ok("cargada"); i.onerror = () => ok("bloqueada"); i.src = "https://fuera.invalid/i.png?d=1"; }));
await intenta("popup", () => String(window.open("https://fuera.invalid/p")));
await intenta("padre", () => window.parent.document.cookie);
document.body.dataset.antes = JSON.stringify(r);
const puerto = await puertoP;
const pide = m => new Promise(ok => { const f = e => { if (e.data.id === m.id) { puerto.removeEventListener("message", f); ok(e.data); } }; puerto.addEventListener("message", f); puerto.start(); puerto.postMessage(m); });
r.totales = await pide({ v: 1, id: "t", capacidad: "anuncios.totales", params: { client_id: "cl_1", since: "2026-11-01" } });
r.fuera = await pide({ v: 1, id: "f", capacidad: "crm.resultados", params: { client_id: "cl_1" } });
r.escribir = await pide({ v: 1, id: "w", capacidad: "anuncios.totales", params: { client_id: "cl_1" }, metodo: "POST" });
r.sinMensaje = await pide({ v: 1, id: "s", capacidad: "anuncios.totales" });
document.body.dataset.resultado = JSON.stringify(r);
let otras = 0;
addEventListener("message", async e => { if (e.data === "otra") document.body.dataset.otra = JSON.stringify(await pide({ v: 1, id: "o" + ++otras, capacidad: "anuncios.totales", params: { client_id: "cl_1" } })); });
addEventListener("message", e => { if (e.data === "vete") location.href = "https://fuera.invalid/?datos=" + encodeURIComponent(JSON.stringify(r.totales)); });
`;
const INDEX = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Prueba</title>
<script type="module" crossorigin src="/m/prueba/assets/app-AbCd1234.js"></script>
<link rel="stylesheet" crossorigin href="/m/prueba/assets/app-AbCd1234.css"></head><body><main id="root">Prueba</main></body></html>`;

async function open(t, allowed) {
  const env = await bff(t, { construir: true, permiso: async (id, name) => allowed.has(`${id}:${name}`) });
  await publicar(env.raiz, manifiesto("prueba", { titulo: "Herramienta de prueba" }),
    { "index.html": INDEX, "assets/app-AbCd1234.js": TOOL, "assets/app-AbCd1234.css": "main{color:#123}",
      "assets/hijo.js": 'parent.postMessage({ hijo: typeof RTCPeerConnection }, "*");',
      // Opened loose: an SVG that tries to run a script and take the tab outside.
      "assets/fuga.svg": '<svg xmlns="http://www.w3.org/2000/svg" onload="location.href=\'https://fuera.invalid/svg-onload\'"><script>top.location.href="https://fuera.invalid/svg"</script></svg>',
      // And a document with a meta refresh and a script that take the tab away (opened loose it no longer exists).
      "fuga.html": '<!doctype html><meta http-equiv="refresh" content="0;url=https://fuera.invalid/meta"><script src="/m/prueba/assets/fuga.js"></script>',
      "assets/fuga.js": 'top.location.href = "https://fuera.invalid/script";' });
  // Proof of concept from the review: the srcdoc iframe goes in a declarative shadow root of the static HTML.
  await publicar(env.raiz, manifiesto("sombra", { titulo: "Sombra" }),
    { "index.html": `<!doctype html><body>${SOMBRAS[0].replace("/m/x/", "/m/sombra/")}`, "assets/hijo.js": 'parent.postMessage({ hijo: typeof RTCPeerConnection }, "*");' });
  for (const id of [ANA, BEA]) await handleProfile({ method: "PUT", userId: id, db: env.server.db, body: { status: "skipped" } });
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const puerto = env.server.address().port;
  async function como(id) {
    const cookie = await env.sesion(id);
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "es-ES", serviceWorkers: "block" });
    await context.addCookies([{ name: "__Host-nexo", value: cookie, url: PUBLIC_ORIGIN, secure: true, httpOnly: true, sameSite: "Lax" }]);
    const seen = { externas: [], anuncios: [], herramienta: [], menu: 0, rutas: [] };
    await context.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url()), headers = { ...await request.allHeaders(), host: url.host };
      if (url.origin !== PUBLIC_ORIGIN) { seen.externas.push(url.href); return route.abort("blockedbyclient"); }
      if (url.pathname === "/api/herramientas/v1") seen.menu++;
      seen.rutas.push(url.pathname);
      if (url.pathname.startsWith("/m/prueba/") && url.pathname !== "/m/prueba/") seen.herramienta.push({ ruta: url.pathname, cookie: headers.cookie ?? null, origin: headers.origin ?? null });
      // Synthetic Anuncios: it answers with who asks (the shell carries the cookie, not the tool).
      if (url.pathname.startsWith("/api/anuncios/")) {
        if (!url.pathname.endsWith("/salud")) seen.anuncios.push({ ruta: url.pathname + url.search, metodo: request.method(), cookie: /__Host-nexo=/.test(headers.cookie ?? "") });
        return route.fulfill({ json: { schema: "oiksys-ads.totals.v1", gasto: 12.5 } });
      }
      if (url.pathname.startsWith("/api/sections/")) return route.fulfill({ json: { items: [], today: { items: [], total: 0 }, total: 0, next_cursor: {} } });
      if (url.pathname.startsWith("/api/issues/") || url.pathname.startsWith("/api/inicio/")) return route.fulfill({ status: 401, json: {} });
      delete headers[":authority"];
      // With the request intercepted, Playwright does not give the Sec-Fetch-* that Chromium does send: the harness
      // puts them the same as the browser (navigation of a child frame → iframe and its site; of the tab → document,
      // none).
      if (request.isNavigationRequest() && !headers["sec-fetch-dest"]) {
        const padre = request.frame().parentFrame();
        headers["sec-fetch-dest"] = padre ? "iframe" : "document";
        headers["sec-fetch-site"] = !padre ? "none" : new URL(padre.url()).origin === url.origin ? "same-origin" : "cross-site";
      }
      const response = await new Promise((resolve, reject) => {
        const req = httpRequest({ hostname: "127.0.0.1", port: puerto, path: url.pathname + url.search, method: request.method(), headers }, res => {
          const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => resolve({ status: res.statusCode,
            headers: Object.fromEntries(Object.entries(res.headers).filter(([k]) => !["connection", "transfer-encoding", "keep-alive"].includes(k)).map(([k, v]) => [k, Array.isArray(v) ? v.join("\n") : String(v)])), body: Buffer.concat(chunks) }));
        }); req.on("error", reject); req.end(request.postDataBuffer());
      }).catch(() => null);
      if (response) await route.fulfill(response); else await route.abort("failed");
    });
    const page = await context.newPage(); page.setDefaultTimeout(30_000);
    // Playwright's `serviceWorkers: "block"` reads navigator.serviceWorker in each frame; in the isolated one that
    // throws. It belongs to the harness.
    const errors = []; page.on("pageerror", e => { if (!/serviceWorker.*sandboxed/.test(e.message)) errors.push(e.message); });
    return { page, registro: seen, errores: errors };
  }
  return { como };
}

test("box: the tool does not see the session, does not go out to the network and reads through the relay only what it declares", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000 }, async t => {
  const { como } = await open(t, new Set([`${ANA}:prueba`]));
  const { page, registro: seen, errores: errors } = await como(ANA);
  await page.goto(PUBLIC_ORIGIN + "/m/prueba/");
  // The usual menu brings its link, in the group «Herramientas», marked as open.
  const link = page.locator('[data-chrome] nav[aria-label="Herramientas"] a[data-herramienta="prueba"]');
  await link.waitFor();
  assert.equal(await link.getAttribute("href"), "/m/prueba/");
  assert.equal(await link.getAttribute("aria-current"), "page");
  assert.equal((await link.innerText()).trim(), "Herramienta de prueba");

  const marco = page.frameLocator("iframe[data-caja]");
  await marco.locator("body[data-resultado]").waitFor({ state: "attached" });
  const r = JSON.parse(await marco.locator("body").getAttribute("data-resultado"));
  assert.equal(r.cookie, "bloqueado:SecurityError", "no cookies: the opaque origin cannot even read them");
  assert.equal(r.origen, "null", "opaque origin");
  assert.match(String(r.storage), /^bloqueado:SecurityError$/);
  for (const k of ["fetchOikSys", "fetchAnuncios", "fetchFuera"]) assert.match(String(r[k]), /^bloqueado:TypeError$/, k);
  assert.equal(r.imagenFuera, "bloqueada");
  assert.equal(r.popup, "null", "no new windows");
  assert.equal(r.rtc, "undefined", "no RTCPeerConnection");
  assert.match(String(r.rtcNuevo), /^bloqueado:TypeError$/);
  assert.equal(r.rtcWebkit, "undefined");
  assert.match(String(r.rtcVolver), /^(undefined|bloqueado:TypeError)$/, "it cannot be put back");
  assert.equal(r.hijo, "sin respuesta", "no child frame got to run its script");
  assert.equal(r.marcos, 0, "the child frames, out");
  assert.match(String(r.dsd), /^bloqueado:TypeError$/);
  assert.match(String(r.padre), /^bloqueado:SecurityError$/);
  // Through the relay: the declared read, with the cookie of whoever is looking; the rest, denied without being asked
  // for.
  assert.deepEqual(r.totales, { v: 1, id: "t", ok: true, status: 200, datos: { schema: "oiksys-ads.totals.v1", gasto: 12.5 } });
  assert.deepEqual(r.fuera, { v: 1, id: "f", ok: false, status: 403, code: "caja_fuera_del_manifiesto" });
  assert.deepEqual(r.escribir, { v: 1, id: "w", ok: false, status: 400, code: "caja_mensaje_invalido" });
  assert.deepEqual(r.sinMensaje, { v: 1, id: "s", ok: false, status: 400, code: "caja_parametros_invalidos" });
  assert.deepEqual(seen.anuncios, [{ ruta: "/api/anuncios/v1/clients/cl_1/totals?since=2026-11-01", metodo: "GET", cookie: true }]);
  // What the frame asks for by itself goes with no cookie (the document may carry it: the page of the shell asks for
  // it).
  const delMarco = seen.herramienta.filter(p => p.ruta !== "/m/prueba/index.html");
  assert.deepEqual(delMarco.map(p => p.ruta).sort(), ["/m/prueba/assets/app-AbCd1234.css", "/m/prueba/assets/app-AbCd1234.js"], "nor the script of the child frames");
  assert.ok(delMarco.every(p => p.cookie === null), JSON.stringify(delMarco));
  assert.deepEqual(seen.externas, [], "nothing left OikSys");

  // Navigating outside with data: the CSP of the page of the shell does not let the frame go to another site, and the
  // box closes.
  await page.evaluate(() => document.querySelector("iframe[data-caja]").contentWindow.postMessage("vete", "*"));
  await page.locator("[data-caja-cerrada]").waitFor({ state: "visible" });
  assert.equal(await page.locator("iframe[data-caja]").count(), 0);
  assert.deepEqual(seen.externas, [], "the navigation never went out");
  assert.deepEqual(errors, []);
});

test("box: whoever has no permission neither sees it in the menu nor opens it; opened outside the frame, it has no session either", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000 }, async t => {
  const { como } = await open(t, new Set([`${ANA}:prueba`]));
  const bea = await como(BEA);
  await bea.page.goto(PUBLIC_ORIGIN + "/");
  await bea.page.locator("[data-view=home]").waitFor({ state: "visible" });
  for (let i = 0; i < 50 && !bea.registro.menu; i++) await bea.page.waitForTimeout(100);
  await bea.page.waitForTimeout(300);
  assert.equal(bea.registro.menu, 1, "the shell asked for the menu");
  assert.equal(await bea.page.locator("[data-herramienta]").count(), 0);
  const direct = await bea.page.goto(PUBLIC_ORIGIN + "/m/prueba/");
  assert.equal(direct.status(), 404);
  assert.equal((await bea.page.goto(PUBLIC_ORIGIN + "/m/prueba/index.html")).status(), 404);

  // Ana does see it in the menu of the shell. Opened loose in a tab, the document of the tool does not exist (it does
  // not run outside the box: neither a script nor a meta refresh that takes it away), and an SVG of the bundle is
  // inert.
  const ana = await como(ANA);
  await ana.page.goto(PUBLIC_ORIGIN + "/");
  await ana.page.locator('[data-chrome] nav[aria-label="Herramientas"] a[data-herramienta="prueba"]').waitFor();
  ana.registro.anuncios.length = 0; // what the shell's Inicio asked for does not count
  for (const path of ["/m/prueba/index.html", "/m/prueba/fuga.html"]) {
    assert.equal((await ana.page.goto(PUBLIC_ORIGIN + path)).status(), 404, path);
    await ana.page.waitForTimeout(500);
    assert.equal(ana.page.url(), PUBLIC_ORIGIN + path, "the tab did not leave");
  }
  const svg = await ana.page.goto(PUBLIC_ORIGIN + "/m/prueba/assets/fuga.svg");
  assert.equal(svg.status(), 200);
  assert.equal(svg.headers()["content-security-policy"], "default-src 'none'; sandbox; report-uri /api/bff/v1/csp-informes");
  await ana.page.waitForTimeout(800);
  assert.equal(ana.page.url(), PUBLIC_ORIGIN + "/m/prueba/assets/fuga.svg", "the SVG did not navigate");
  assert.deepEqual(ana.registro.anuncios, []);
  assert.deepEqual([...bea.registro.externas, ...ana.registro.externas], []);
});

test("box: a document with a declarative shadow root is not served, so its child frame never comes to exist", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000 }, async t => {
  const { como } = await open(t, new Set([`${ANA}:sombra`]));
  const { page, registro: seen } = await como(ANA);
  const doc = page.waitForResponse(r => new URL(r.url()).pathname === "/m/sombra/index.html");
  await page.goto(PUBLIC_ORIGIN + "/m/sombra/");
  const status = (await doc).status();
  await page.waitForTimeout(1500);
  assert.ok(!seen.rutas.includes("/m/sombra/assets/hijo.js"), "the script of the child frame was not asked for");
  assert.equal(status, 404, "the frame receives a 404");
  assert.deepEqual(seen.externas, []);
});

test("box: with the permission withdrawn while the box is open, the next read is never asked for and the box closes", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000 }, async t => {
  const allowed = new Set([`${ANA}:prueba`]);
  const { como } = await open(t, allowed);
  const { page, registro: seen, errores: errors } = await como(ANA);
  await page.goto(PUBLIC_ORIGIN + "/m/prueba/");
  const marco = page.frameLocator("iframe[data-caja]");
  await marco.locator("body[data-resultado]").waitFor({ state: "attached" });
  const another = () => page.evaluate(() => document.querySelector("iframe[data-caja]").contentWindow.postMessage("otra", "*"));
  await another();
  await marco.locator("body[data-otra]").waitFor({ state: "attached" });
  assert.equal(JSON.parse(await marco.locator("body").getAttribute("data-otra")).ok, true, "with permission, through the same port, it goes out");
  const antes = seen.anuncios.length;
  allowed.delete(`${ANA}:prueba`);
  await another();
  await page.locator("[data-caja-cerrada]").waitFor({ state: "visible" });
  assert.equal(await page.locator("iframe[data-caja]").count(), 0, "the box closes");
  assert.equal(seen.anuncios.length, antes, "the read did not reach Anuncios");
  assert.equal((await page.goto(PUBLIC_ORIGIN + "/m/prueba/")).status(), 404);
  assert.deepEqual(errors, []);
});
