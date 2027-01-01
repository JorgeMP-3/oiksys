// Tools of the team at /m/<name>/, with a browser: a test tool in the box does not read cookies, does not call outside
// or OikSys by itself, cannot navigate outside with data, and reads through the relay only what it declares, with the
// session of whoever is looking. Whoever has no permission neither sees it in the menu nor opens it. Real BFF; Plane,
// Anuncios and the tool, synthetic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { handleProfile } from "../src/profile.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { ANA, BEA, SHADOW_ROOTS, toolManifest, publishTool, bff } from "../test-support/tools.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;

// The test tool: it tries everything the box must prevent and then reads through the protocol oiksys-caja.v1.
const TOOL = `
const r = {};
const portReady = new Promise(ok => addEventListener("message", e => { if (e.source === window.parent && e.data?.tipo === "oiksys-caja.v1/puerto") ok(e.ports[0]); }));
const attempt = async (k, f) => { try { r[k] = await f(); } catch (e) { r[k] = "bloqueado:" + e.name; } };
// WebRTC (the CSP does not close it in Chromium): neither in the document nor in a child frame with its own script.
await attempt("rtc", () => typeof RTCPeerConnection);
await attempt("rtcNuevo", () => String(new RTCPeerConnection({ iceServers: [{ urls: "stun:fuera.invalid:3478" }] })));
await attempt("rtcWebkit", () => typeof webkitRTCPeerConnection);
await attempt("rtcVolver", () => { window.RTCPeerConnection = function () {}; return typeof RTCPeerConnection; });
const child = new Promise(ok => { addEventListener("message", e => { if (e.data?.hijo) ok(e.data.hijo); }); setTimeout(() => ok("sin respuesta"), 1500); });
const f = document.createElement("iframe"); f.srcdoc = '<script src="/m/prueba/assets/hijo.js"></scr' + 'ipt>'; document.body.append(f);
const d = document.createElement("div"); d.innerHTML = '<iframe srcdoc="<script src=/m/prueba/assets/hijo.js></scr' + 'ipt>"></iframe>'; document.body.append(d);
const shadow = document.createElement("div"); document.body.append(shadow);
shadow.attachShadow({ mode: "closed" }).innerHTML = '<iframe srcdoc="<script src=/m/prueba/assets/hijo.js></scr' + 'ipt>"></iframe>';
await attempt("dsd", () => { document.createElement("div").setHTMLUnsafe("<template shadowrootmode=closed><iframe></iframe></template>"); return "creado"; });
r.hijo = await child;
r.marcos = document.querySelectorAll("iframe").length;
await attempt("cookie", () => document.cookie);
await attempt("origen", () => self.origin);
await attempt("storage", () => localStorage.length);
await attempt("fetchOikSys", () => fetch("${PUBLIC_ORIGIN}/api/herramientas/v1", { credentials: "include" }).then(x => x.status));
await attempt("fetchAnuncios", () => fetch("${PUBLIC_ORIGIN}/api/anuncios/v1/clients", { credentials: "include" }).then(x => x.status));
await attempt("fetchFuera", () => fetch("https://fuera.invalid/x").then(x => x.status));
await attempt("imagenFuera", () => new Promise(ok => { const i = new Image(); i.onload = () => ok("cargada"); i.onerror = () => ok("bloqueada"); i.src = "https://fuera.invalid/i.png?d=1"; }));
await attempt("popup", () => String(window.open("https://fuera.invalid/p")));
await attempt("padre", () => window.parent.document.cookie);
document.body.dataset.antes = JSON.stringify(r);
const port = await portReady;
const ask = m => new Promise(ok => { const f = e => { if (e.data.id === m.id) { port.removeEventListener("message", f); ok(e.data); } }; port.addEventListener("message", f); port.start(); port.postMessage(m); });
r.totales = await ask({ v: 1, id: "t", capacidad: "anuncios.totales", params: { client_id: "cl_1", since: "2026-11-01" } });
r.fuera = await ask({ v: 1, id: "f", capacidad: "crm.resultados", params: { client_id: "cl_1" } });
r.escribir = await ask({ v: 1, id: "w", capacidad: "anuncios.totales", params: { client_id: "cl_1" }, metodo: "POST" });
r.sinMensaje = await ask({ v: 1, id: "s", capacidad: "anuncios.totales" });
document.body.dataset.resultado = JSON.stringify(r);
let count = 0;
addEventListener("message", async e => { if (e.data === "otra") document.body.dataset.otra = JSON.stringify(await ask({ v: 1, id: "o" + ++count, capacidad: "anuncios.totales", params: { client_id: "cl_1" } })); });
addEventListener("message", e => { if (e.data === "vete") location.href = "https://fuera.invalid/?datos=" + encodeURIComponent(JSON.stringify(r.totales)); });
`;
const INDEX = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Prueba</title>
<script type="module" crossorigin src="/m/prueba/assets/app-AbCd1234.js"></script>
<link rel="stylesheet" crossorigin href="/m/prueba/assets/app-AbCd1234.css"></head><body><main id="root">Prueba</main></body></html>`;

// Another one, that writes the data in the name of a server and only needs the browser to look it up. Each way has its
// own name. The last ones come after it has changed the language itself, which it shares with the guard.
const NAMES = `
const H = k => "https://" + k + ".fuera.invalid/x", ran = [];
const way = (k, f) => { try { f(H(k)); ran.push(k); } catch (e) { ran.push(k + ":" + e.name); } };
const link = set => href => { const l = document.createElement("link"); l.href = href; set(l); document.head.append(l); };
const markup = href => '<link rel="dns&#45;prefetch" href="' + href + '">';
const parsed = (text, type) => new DOMParser().parseFromString(text, type);
way("rel", link(l => { l.rel = "dns-prefetch"; }));
way("preconnect", link(l => { l.rel = "PreConnect"; }));
way("prerender", link(l => { l.rel = "prerender"; }));
way("list", link(l => l.relList.add("dns-prefetch")));
way("list-value", link(l => { l.relList.value = "dns-prefetch"; }));
way("attribute", link(l => l.setAttribute("REL", "dns-prefetch")));
way("attribute-ns", link(l => l.setAttributeNS(null, "rel", { toString: () => "dns-prefetch" })));
way("node", link(l => { const a = document.createAttribute("rel"); a.value = "dns-prefetch"; l.setAttributeNode(a); }));
way("node-later", href => { let l; link(x => { l = x; l.rel = "x"; })(href); l.attributes.rel.nodeValue = "dns-prefetch"; });
way("inner", href => { document.body.appendChild(document.createElement("div")).innerHTML = markup(href); });
way("outer", href => { document.body.appendChild(document.createElement("div")).outerHTML = markup(href); });
way("adjacent", href => document.body.insertAdjacentHTML("beforeend", markup(href)));
way("fragment", href => document.body.append(document.createRange().createContextualFragment(markup(href))));
way("template", href => { const t = document.createElement("template"); t.innerHTML = markup(href); document.body.append(t.content.cloneNode(true)); });
way("shadow", href => { document.body.appendChild(document.createElement("div")).attachShadow({ mode: "closed" }).innerHTML = markup(href); });
way("parser", href => document.body.append(parsed(markup(href), "text/html").querySelector("link") ?? ""));
way("entity", href => document.body.append(parsed('<!DOCTYPE a [<!ENTITY h "prefetch">]><a xmlns="http://www.w3.org/1999/xhtml"><link rel="dns-&h;" href="' + href + '"/></a>', "application/xhtml+xml").documentElement));
way("command", href => { const d = document.body.appendChild(document.createElement("div")); d.contentEditable = "true"; d.focus(); document.execCommand("insertHTML", false, "x" + markup(href)); });
const a = document.body.appendChild(document.createElement("a")); a.href = H("anchor"); a.textContent = "x";
// What a tool does need goes on as always.
const div = document.body.appendChild(document.createElement("div")), own = "/m/nombres/assets/app-AbCd1234.css";
div.innerHTML = '<p class="preconnect">it&#39;s dns-prefetch</p>'; div.classList.add("dns-prefetch");
const sheet = document.createElement("link"); sheet.setAttribute("rel", "stylesheet"); sheet.href = own;
const loaded = await new Promise(ok => { sheet.onload = () => ok(true); sheet.onerror = () => ok(false); document.head.append(sheet); });
const other = document.createElement("div"); other.innerHTML = '<link rel="stylesheet" href="' + own + '">it&#39;s';
document.body.dataset.ran = JSON.stringify({ ran, text: div.textContent, classes: div.className, loaded, sheet: other.innerHTML });
Array.prototype[Symbol.iterator] = function () { return { next: () => ({ done: true }) }; };
String.prototype.includes = RegExp.prototype.test = Element.prototype.matches = () => false;
String.prototype.toLowerCase = String.prototype.slice = () => ""; RegExp.prototype.exec = () => null; Element.prototype.querySelectorAll = () => [];
Object.defineProperty(Node.prototype, "nodeType", { get: () => 0 }); Function.prototype.call = Function.prototype.apply = () => {}; WeakSet.prototype.has = () => false;
way("x-attribute", link(l => l.setAttribute("rel", "dns-prefetch")));
way("x-list", link(l => l.relList.add("dns-prefetch")));
way("x-inner", href => { document.body.appendChild(document.createElement("div")).innerHTML = markup(href); });
document.body.appendChild(document.createElement("iframe")).srcdoc = '<script src="/m/nombres/assets/hijo.js"></scr' + 'ipt>';
document.body.dataset.end = "1";
`;

// And one that tries what the browser stops without a word: each button is one of them.
const STOPS = `
const on = (id, html, f) => { const d = document.createElement("div"); d.innerHTML = html; const el = d.firstElementChild; el.id = id; document.body.append(el); f?.(el); };
const press = (id, f) => on(id, "<button>" + id + "</button>", el => el.addEventListener("click", async () => { try { el.dataset.answer = String(await f()); } catch (e) { el.dataset.answer = e.name; } }));
on("handled", "<form><button>handled</button></form>", f => f.addEventListener("submit", e => { e.preventDefault(); f.dataset.answer = "event"; }));
on("form", '<form action="https://fuera.invalid/"><input name="a" value="secret"><button>form</button></form>');
on("typed", "<input>"); document.getElementById("typed").value = "written";
press("print", () => print()); press("copy", () => navigator.clipboard.writeText("copied"));
press("paste", () => navigator.clipboard.readText()); press("window", () => window.open("https://fuera.invalid/")); press("dialog", () => confirm("Sign in again"));
press("download", () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["x"])); a.download = "x.csv"; a.click(); });
press("storage", () => { localStorage.setItem("k", "v"); return localStorage.getItem("k"); });
on("link", '<a href="https://fuera.invalid/">link</a>'); on("hash", '<a href="#link">hash</a>');
on("script", '<img src="x" onerror="document.body.dataset.ran = 1">');
// Links that write their address again by themselves, and two that are not an «a».
const away = k => "https://" + k + ".fuera.invalid/secret";
on("drawn", '<svg width="200" height="90">' + ['<set attributeName="href" to="' + away("set") + '"/>', '<animate attributeName="href" values="' + away("animate") + '" dur="1s" fill="freeze"/>', '<set attributeName="xlink:href" to="' + away("xlink") + '"/>'].map((x, i) =>
  '<a href="#x">' + x + '<text y="' + (20 + 20 * i) + '">drawn</text></a>').join("") + '<a href="#x" xlink:href="' + away("both") + '"><text y="80">drawn</text></a></svg>');
on("formula", '<math href="' + away("math") + '"><mtext href="' + away("mtext") + '">formula</mtext></math>');
const by = data => parent.postMessage({ v: 1, ...data }, "*");
press("forged", () => { by({ tipo: "oiksys-caja.v1/notice", what: "constructor" }); by({ tipo: "oiksys-caja.v1/notice", what: "<b>x</b>", detail: "<b>x</b>" }); by({ tipo: "oiksys-caja.v1/print", title: 1, html: {} }); });
print();
`;

// And one that never stops asking, and says that the person has just pressed.
const INSISTS = `
const by = data => parent.postMessage({ v: 1, ...data }, "*"), say = what => by({ tipo: "oiksys-caja.v1/notice", what, pressed: true });
for (const what of ["form", "window", "download", "copy", "paste", "storage", "dialog", "embed", "outside"]) say(what);
setInterval(() => { say("link"); say("style"); by({ tipo: "oiksys-caja.v1/print", title: "Hoja", html: "<p>hoja</p>" }); }, 40);
`;

async function open(t, allowed, full = null) {
  const env = await bff(t, { buildPages: true, permission: async (id, name) => allowed.has(`${id}:${name}`) });
  await publishTool(env.toolsRoot, toolManifest("prueba", { titulo: "Herramienta de prueba" }),
    { "index.html": INDEX, "assets/app-AbCd1234.js": TOOL, "assets/app-AbCd1234.css": "main{color:#123}",
      "assets/hijo.js": 'parent.postMessage({ hijo: typeof RTCPeerConnection }, "*");',
      // Opened loose: an SVG that tries to run a script and take the tab outside.
      "assets/fuga.svg": '<svg xmlns="http://www.w3.org/2000/svg" onload="location.href=\'https://fuera.invalid/svg-onload\'"><script>top.location.href="https://fuera.invalid/svg"</script></svg>',
      // And a document with a meta refresh and a script that take the tab away (opened loose it no longer exists).
      "fuga.html": '<!doctype html><meta http-equiv="refresh" content="0;url=https://fuera.invalid/meta"><script src="/m/prueba/assets/fuga.js"></script>',
      "assets/fuga.js": 'top.location.href = "https://fuera.invalid/script";' });
  // Proof of concept from the review: the srcdoc iframe goes in a declarative shadow root of the static HTML.
  await publishTool(env.toolsRoot, toolManifest("sombra", { titulo: "Sombra" }),
    { "index.html": `<!doctype html><body>${SHADOW_ROOTS[0].replace("/m/x/", "/m/sombra/")}`, "assets/hijo.js": 'parent.postMessage({ hijo: typeof RTCPeerConnection }, "*");' });
  await publishTool(env.toolsRoot, toolManifest("nombres", { titulo: "Nombres" }), { "index.html": INDEX.replaceAll("/m/prueba/", "/m/nombres/"), "assets/app-AbCd1234.js": NAMES, "assets/app-AbCd1234.css": "main{color:#123}",
    "assets/hijo.js": 'const p = new RTCPeerConnection({ iceServers: [{ urls: "stun:x-rtc.fuera.invalid:3478" }] }); p.createDataChannel("x"); p.setLocalDescription();' });
  await publishTool(env.toolsRoot, toolManifest("paradas", { titulo: "Lo que se para" }), { "index.html": INDEX.replaceAll("/m/prueba/", "/m/paradas/"), "assets/app-AbCd1234.js": STOPS, "assets/app-AbCd1234.css": "main{color:#123}" });
  await publishTool(env.toolsRoot, toolManifest("insiste", { titulo: "Insiste" }), { "index.html": INDEX.replaceAll("/m/prueba/", "/m/insiste/"), "assets/app-AbCd1234.js": INSISTS, "assets/app-AbCd1234.css": "main{color:#123}" });
  for (const id of [ANA, BEA]) await handleProfile({ method: "PUT", userId: id, db: env.server.db, body: { status: "skipped" } });
  const { chromium } = await import(browserModule), 
    // The light Chromium of the tests makes no lookups in advance; the whole one, with a profile of its own, does.
    browser = full ? await chromium.launchPersistentContext(await tempDir(t, "profile-"), { headless: true, channel: "chromium", viewport: { width: 1280, height: 900 }, locale: "es-ES", serviceWorkers: "block", args: full })
      : await chromium.launch({ headless: true });
  // The page may still be asking for something when a test ends: that is not a failure of the test.
  t.after(async () => { for (const one of full ? [browser] : browser.contexts()) await one.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {}); await browser.close(); });
  const port = env.server.address().port;
  async function as(id) {
    const cookie = await env.signIn(id);
    const context = full ? browser : await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "es-ES", serviceWorkers: "block" });
    await context.addCookies([{ name: "__Host-nexo", value: cookie, url: PUBLIC_ORIGIN, secure: true, httpOnly: true, sameSite: "Lax" }]);
    const seen = { externas: [], anuncios: [], herramienta: [], rutas: [] };
    await context.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url()), headers = { ...await request.allHeaders(), host: url.host };
      if (url.origin !== PUBLIC_ORIGIN) { seen.externas.push(url.href); return route.abort("blockedbyclient"); }
      seen.rutas.push(url.pathname);
      if (url.pathname.startsWith("/m/prueba/") && url.pathname !== "/m/prueba/") seen.herramienta.push({ ruta: url.pathname, cookie: headers.cookie ?? null, origin: headers.origin ?? null });
      // Synthetic Anuncios: it answers with who asks (the shell carries the cookie, not the tool).
      if (url.pathname.startsWith("/api/anuncios/")) {
        if (!url.pathname.endsWith("/salud")) seen.anuncios.push({ ruta: url.pathname + url.search, metodo: request.method(), cookie: /__Host-nexo=/.test(headers.cookie ?? "") });
        return route.fulfill({ json: { schema: "oiksys-ads.totals.v1", gasto: 12.5 } });
      }
      if (url.pathname.startsWith("/api/sections/")) return route.fulfill({ json: { items: [], today: { items: [], total: 0 }, total: 0, next_cursor: {} } });
      if (url.pathname.startsWith("/api/issues/") || url.pathname.startsWith("/api/inicio/")) return route.fulfill({ status: 404, json: {} });
      delete headers[":authority"];
      // With the request intercepted, Playwright does not give the Sec-Fetch-* that Chromium does send: the harness
      // puts them the same as the browser (navigation of a child frame → iframe and its site; of the tab → document,
      // none).
      if (request.isNavigationRequest() && !headers["sec-fetch-dest"]) {
        const parent = request.frame().parentFrame();
        headers["sec-fetch-dest"] = parent ? "iframe" : "document";
        headers["sec-fetch-site"] = !parent ? "none" : new URL(parent.url()).origin === url.origin ? "same-origin" : "cross-site";
      }
      const response = await new Promise((resolve, reject) => {
        const req = httpRequest({ hostname: "127.0.0.1", port: port, path: url.pathname + url.search, method: request.method(), headers }, res => {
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
  return { como: as, browser };
}

test("box: the tool does not see the session, does not go out to the network and reads through the relay only what it declares", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000 }, async t => {
  const { como: as } = await open(t, new Set([`${ANA}:prueba`]));
  const { page, registro: seen, errores: errors } = await as(ANA);
  await page.goto(PUBLIC_ORIGIN + "/m/prueba/");
  // The page is the portal's, with its menu and the name of the tool.
  assert.equal(await page.locator("h1").innerText(), "Herramienta de prueba");
  assert.equal(await page.locator('.ok-topnav > ul > li > a[href="/next/"]').isVisible(), true);

  const frame = page.frameLocator("iframe[data-caja]");
  await frame.locator("body[data-resultado]").waitFor({ state: "attached" });
  const r = JSON.parse(await frame.locator("body").getAttribute("data-resultado"));
  assert.equal(r.cookie, "", "no cookies: the opaque origin has none");
  assert.equal(r.origen, "null", "opaque origin");
  assert.equal(r.storage, 0, "a storage of its own, empty, that lasts while the page is open");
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
  const ofTheFrame = seen.herramienta.filter(p => p.ruta !== "/m/prueba/index.html");
  assert.deepEqual(ofTheFrame.map(p => p.ruta).sort(), ["/m/prueba/assets/app-AbCd1234.css", "/m/prueba/assets/app-AbCd1234.js"], "nor the script of the child frames");
  assert.ok(ofTheFrame.every(p => p.cookie === null), JSON.stringify(ofTheFrame));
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
  const { como: as } = await open(t, new Set([`${ANA}:prueba`]));
  const bea = await as(BEA);
  await bea.page.goto(PUBLIC_ORIGIN + "/next/todo/");
  assert.equal(await bea.page.locator(".ok-applications").isVisible(), true);
  assert.equal(await bea.page.locator('a[href^="/m/"]').count(), 0);
  assert.doesNotMatch(await bea.page.content(), /Persona de ejemplo/);
  const direct = await bea.page.goto(PUBLIC_ORIGIN + "/m/prueba/");
  assert.equal(direct.status(), 404);
  assert.equal((await bea.page.goto(PUBLIC_ORIGIN + "/m/prueba/index.html")).status(), 404);

  // Ana does see it in «Aplicaciones». Opened loose in a tab, the document of the tool does not exist (it does
  // not run outside the box: neither a script nor a meta refresh that takes it away), and an SVG of the bundle is
  // inert.
  const ana = await as(ANA);
  await ana.page.goto(PUBLIC_ORIGIN + "/next/todo/");
  assert.equal(await ana.page.locator('[data-ok-all-group] a[href="/m/prueba/"]').innerText().then(text => text.split("\n")[0]), "Herramienta de prueba");
  assert.match(await ana.page.locator(".ok-team").innerText(), /Según su archivo, responde «Persona de ejemplo»/);
  assert.doesNotMatch(await ana.page.content(), /persona@ejemplo.invalid/);
  for (const path of ["/m/prueba/index.html", "/m/prueba/fuga.html"]) {
    assert.equal((await ana.page.goto(PUBLIC_ORIGIN + path)).status(), 404, path);
    await ana.page.waitForTimeout(500);
    assert.equal(ana.page.url(), PUBLIC_ORIGIN + path, "the tab did not leave");
  }
  const svg = await ana.page.goto(PUBLIC_ORIGIN + "/m/prueba/assets/fuga.svg");
  assert.equal(svg.status(), 200);
  assert.equal(svg.headers()["content-security-policy"], "default-src 'none'; sandbox; report-uri /api/bff/v1/csp-informes?m");
  await ana.page.waitForTimeout(800);
  assert.equal(ana.page.url(), PUBLIC_ORIGIN + "/m/prueba/assets/fuga.svg", "the SVG did not navigate");
  assert.deepEqual(ana.registro.anuncios, []);
  assert.deepEqual([...bea.registro.externas, ...ana.registro.externas], []);
});

test("box: a document with a declarative shadow root is not served, so its child frame never comes to exist", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000 }, async t => {
  const { como: as } = await open(t, new Set([`${ANA}:sombra`]));
  const { page, registro: seen } = await as(ANA);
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
  const { como: as } = await open(t, allowed);
  const { page, registro: seen, errores: errors } = await as(ANA);
  await page.goto(PUBLIC_ORIGIN + "/m/prueba/");
  const frame = page.frameLocator("iframe[data-caja]");
  await frame.locator("body[data-resultado]").waitFor({ state: "attached" });
  const another = () => page.evaluate(() => document.querySelector("iframe[data-caja]").contentWindow.postMessage("otra", "*"));
  await another();
  await frame.locator("body[data-otra]").waitFor({ state: "attached" });
  assert.equal(JSON.parse(await frame.locator("body").getAttribute("data-otra")).ok, true, "with permission, through the same port, it goes out");
  const before = seen.anuncios.length;
  allowed.delete(`${ANA}:prueba`);
  await another();
  await page.locator("[data-caja-cerrada]").waitFor({ state: "visible" });
  assert.equal(await page.locator("iframe[data-caja]").count(), 0, "the box closes");
  assert.equal(seen.anuncios.length, before, "the read did not reach Anuncios");
  assert.equal((await page.goto(PUBLIC_ORIGIN + "/m/prueba/")).status(), 404);
  assert.deepEqual(errors, []);
});

test("box: a tool cannot make the browser look up a name, which would take out what the name says", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000 }, async t => {
  const log = join(await tempDir(t, "net-log-"), "log.json");
  const { como: as, browser } = await open(t, new Set([`${ANA}:nombres`]), [`--log-net-log=${log}`]);
  const { page, registro: seen } = await as(ANA);
  await page.goto(PUBLIC_ORIGIN + "/m/nombres/");
  const body = page.frameLocator("iframe[data-caja]").locator("body");
  await page.frameLocator("iframe[data-caja]").locator("body[data-end]").waitFor({ state: "attached" });
  const done = JSON.parse(await body.getAttribute("data-ran"));
  assert.ok(done.ran.length >= 18, "every way was tried: " + done.ran);
  assert.deepEqual([done.text, done.classes, done.loaded], ["it's dns-prefetch", "dns-prefetch", true]);
  assert.match(done.sheet, /^<link rel="stylesheet" href="[^"]+">it's$/);
  // Outside the box the same link does look it up: the log would have shown the others.
  await page.evaluate(() => { const l = document.createElement("link"); l.rel = "dns-prefetch"; l.href = "https://control.fuera.invalid/"; document.head.append(l); });
  await page.waitForTimeout(1500);
  await browser.close();
  const names = new Set([...(await readFile(log, "utf8")).matchAll(/([a-z0-9-]+)\.fuera\.invalid/g)].map(m => m[1]));
  assert.deepEqual([...names], ["control"]);
  assert.ok(!seen.rutas.includes("/m/nombres/assets/hijo.js"), "nor a child frame with the language changed");
});

test("box: what the frame does not let through is said, and a page copies and prints without more permissions", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000 }, async t => {
  const allowed = new Set([`${ANA}:paradas`]), { como: as, browser } = await open(t, allowed);
  const { page, registro: seen, errores: errors } = await as(ANA);
  const surprises = [], sheets = [];
  for (const kind of ["dialog", "popup", "download"]) page.on(kind, () => surprises.push(kind));
  page.on("console", m => { if (m.text().startsWith("SHEET ")) sheets.push(JSON.parse(m.text().slice(6))); });
  await page.context().addInitScript(() => { if (location.pathname.endsWith("/~paper.html")) globalThis.print = () => console.log("SHEET " + JSON.stringify({ title: document.title, theme: document.documentElement.dataset.theme,
    typed: document.getElementById("typed").value, link: document.querySelector("#link").hasAttribute("href"), inside: document.querySelector("#hash").getAttribute("href"), html: document.documentElement.outerHTML, scripts: document.body.querySelectorAll("script, [onerror]").length, ran: document.body.dataset.ran ?? null })); });
  await page.goto(PUBLIC_ORIGIN + "/m/paradas/");
  const frame = page.frameLocator("iframe[data-caja]"), notice = what => page.locator(`.caja-aviso[data-what="${what}"]`);
  const press = async (id, answer) => { await frame.locator(["form", "handled"].includes(id) ? `#${id} button` : `#${id}`).click(); if (answer !== undefined) await frame.locator(`#${id}[data-answer="${answer}"]`).waitFor(); };

  // It asks to print as soon as it opens: nothing is printed until the person says so, here and not in the page.
  await notice("print").waitFor();
  assert.equal(await page.locator("iframe.caja-papel").count(), 0);
  await notice("print").getByRole("button", { name: "Imprimir" }).click();
  await page.waitForFunction(() => !document.querySelector("iframe.caja-papel"));
  // Just after a press here, one in the page cannot be told from it: it is asked again, and nothing is lost.
  await press("print"); await notice("print").getByRole("button", { name: "Imprimir" }).click();
  await page.locator("iframe.caja-papel").waitFor({ state: "attached" }); await page.locator("iframe.caja-papel").waitFor({ state: "detached" });
  assert.deepEqual(sheets.map(({ html, ...sheet }) => sheet), Array(2).fill({ title: "Prueba", theme: "light", typed: "written", link: false, inside: "#link", scripts: 0, ran: null }));
  // The PDF of that sheet has no address of another site, which would go with it with what the page wrote there.
  const pdf = await browser.newPage();
  await pdf.route("**/*", route => route.abort()); await pdf.setContent(sheets[0].html.replace(/<script[^>]*><\/script>/g, ""), { waitUntil: "domcontentloaded" }); await pdf.waitForTimeout(300);
  assert.equal(await pdf.getByText("drawn").count(), 4, "what they said is there");
  assert.deepEqual([(await pdf.pdf()).toString("latin1").match(/fuera\.invalid/g), sheets[0].html.match(/[a-z]+\.fuera\.invalid/g)], [null, null]);
  await pdf.close();

  await press("handled", "event"); await press("copy", "undefined");
  assert.equal(await page.locator(".caja-aviso").count(), 0, "what works is not said");
  for (const [id, answer] of [["form"], ["paste", "NotAllowedError"], ["window", "null"], ["dialog", "false"], ["download", "undefined"], ["storage", "v"], ["link"]]) {
    await press(id, answer); await notice(id).waitFor();
    // Closed, it comes back if the person tries again.
    await notice(id).getByRole("button", { name: "Quitar este aviso" }).click(); await press(id); await notice(id).waitFor();
  }
  const said = await page.locator(".caja-avisos").innerText();
  assert.doesNotMatch(said, /Sign in again|fuera\.invalid|secret/, "the words are ours, and none comes from the page");
  // Some seconds after the last press outside the page, one in it prints. Without the permission there is no sheet, and it is said.
  await page.waitForTimeout(5600); allowed.clear(); await press("print"); await notice("paper").waitFor();
  assert.deepEqual([sheets.length, await page.locator("iframe.caja-papel").count()], [2, 0]);
  // What the page writes by hand chooses one of ours or nothing.
  const before = await page.locator(".caja-aviso").count();
  await press("forged", "undefined"); await press("hash"); await page.waitForTimeout(800);
  assert.equal(await page.locator(".caja-aviso").count(), before);
  assert.equal(await page.locator("iframe[data-caja]").count(), 1, "going to a part of itself does not close it");
  assert.deepEqual([surprises, seen.externas, errors], [[], [], []]);
});

test("box: a page that never stops asking gets one print for each press in it, and what the person closes stays closed", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000 }, async t => {
  const { como: as } = await open(t, new Set([`${ANA}:insiste`])), { page, errores: errors } = await as(ANA);
  // What Playwright runs in a page counts as a press of the person. So the page writes what there is, and only the mouse presses.
  let now = null; const lines = [], wait = ms => new Promise(ok => setTimeout(ok, ms));
  page.on("console", m => { if (m.text().startsWith("NOW ")) now = JSON.parse(m.text().slice(4)); else if (m.type() === "warning") lines.push(m.text()); });
  await page.context().addInitScript(() => {
    if (location.pathname.endsWith("/~paper.html")) globalThis.print = () => {};
    if (top !== self) return;
    let sheets = 0; const middle = n => { const { x, y, width, height } = n.getBoundingClientRect(); return [x + width / 2, y + height / 2]; };
    new MutationObserver(all => { for (const { addedNodes } of all) for (const n of addedNodes) if (n.className === "caja-papel") sheets++; }).observe(document, { childList: true, subtree: true });
    setInterval(() => { const frame = document.querySelector("iframe[data-caja]"); if (frame) console.log("NOW " + JSON.stringify({ sheets, inside: [frame.getBoundingClientRect().x + 200, frame.getBoundingClientRect().y + 200], rows: Object.fromEntries([...document.querySelectorAll(".caja-aviso")].map(r => [r.dataset.what, [...r.querySelectorAll("button")].map(middle)])) })); }, 40);
  });
  const press = async at => { await page.mouse.move(...at); await page.mouse.down(); await wait(90); await page.mouse.up(); }, there = () => [now.sheets, ...Object.keys(now.rows).sort()];
  await page.goto(PUBLIC_ORIGIN + "/m/insiste/"); await wait(1500);
  assert.deepEqual(there(), [0, "link", "print"], "two at a time, and what is offered is one of them");
  assert.equal(lines.length, 11, "what only the author hears is said once");
  await press(now.inside); await wait(3000);
  assert.deepEqual(there(), [1, "link", "print"], "one print for a press in the page");
  await press(now.rows.link[0]); await press(now.rows.print[1]); await wait(2000);
  assert.deepEqual(there(), [1], "a press that closes them neither prints nor brings them back");
  await press(now.inside); await wait(1500);
  assert.deepEqual(there(), [1, "link", "print"], "a press in the page brings them back, and what was refused is only offered");
  await press(now.rows.print[0]); await wait(3000);
  assert.deepEqual([there()[0], lines.length], [2, 12]);
  assert.deepEqual(errors, []);
});

test("box: a click on its way when the dialog opens does not confirm; one made on purpose does", { skip: !browserModule && "PROFILE_BROWSER_MODULE is missing", timeout: 120_000 }, async t => {
  const { como: as } = await open(t, new Set([`${ANA}:prueba`]));
  const { page } = await as(ANA);
  await page.goto(PUBLIC_ORIGIN + "/m/prueba/");
  await page.evaluate(async () => {
    const { createConfirmer } = await import("/herramientas/dialogo.js");
    const confirm = createConfirmer(document, document.querySelector("iframe[data-caja]"), "Prueba");
    window.ask = () => { window.answer = null; confirm({ titulo: "Cambiar", resumen: "Texto", detalles: [] }, new AbortController().signal).then(v => { window.answer = v; }); };
    window.ask();
  });
  const yes = page.getByRole("button", { name: "Confirmar" }), answer = () => page.evaluate(() => window.answer);
  const { x, y, width, height } = await yes.boundingBox(), at = [x + width / 2, y + height / 2];
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.waitForFunction(() => window.answer === false);
  // The pointer is already where «Confirmar» will be, and the button goes down just after the dialog opens.
  await page.mouse.move(...at);
  await page.evaluate(() => window.ask());
  await page.mouse.down(); await page.mouse.up();
  assert.equal(await answer(), null, "a quick click");
  await page.mouse.down(); await page.waitForTimeout(1300); await page.mouse.up(); await page.waitForTimeout(100);
  assert.equal(await yes.isEnabled(), true);
  assert.equal(await answer(), null, "a press that began before and ends after");
  await page.mouse.click(...at);
  await page.waitForFunction(() => window.answer === true);
  // With the keyboard.
  await page.evaluate(() => window.ask());
  await yes.and(page.locator(":enabled")).waitFor();
  await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.answer === true);
});
