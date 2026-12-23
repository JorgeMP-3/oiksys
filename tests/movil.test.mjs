// PWA y vista /movil/ (#144): manifiesto por nombre, CSP y lo que el service worker guarda y lo que no.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import vm from "node:vm";
import { buildAll } from "../src/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { pluginsFixture } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const dist = await tempDir(test, "movil-");
await buildAll(dist, { basePath: "/", pluginsFile: pluginsFixture.pathname });

test("el manifiesto lleva el nombre de cada salida, entra en /movil/ y sus iconos existen", async () => {
  for (const [folder, name] of [["oiksys", "OikSys"], ["nexo", "Nexo"]]) {
    const root = join(dist, folder), manifest = JSON.parse(await readFile(join(root, "manifest.webmanifest"), "utf8"));
    assert.equal(manifest.short_name, name);
    assert.equal(manifest.name, `Empresa Ejemplo ${name}`);
    assert.equal(manifest.display, "standalone");
    assert.equal(new URL(manifest.start_url, "https://oiksys.example/manifest.webmanifest").pathname, "/movil/");
    assert.ok(manifest.icons.some(i => i.purpose === "maskable" && i.sizes === "512x512"));
    for (const icon of manifest.icons) assert.ok(existsSync(join(root, icon.src)), icon.src);
    const movil = await readFile(join(root, "movil/index.html"), "utf8");
    assert.match(movil, /<link rel="manifest" href="\/manifest\.webmanifest">/);
    assert.match(movil, /src="\/movil\.js\?v=[0-9a-f]{16}"/);
    assert.match(await readFile(join(root, "guias/index.html"), "utf8"), /href="\/guias\/movil\/"/);
    assert.match(await readFile(join(root, "guias/movil/index.html"), "utf8"), new RegExp(`Instala ${name} <em>en tu móvil</em>`));
  }
});

test("la CSP admite el worker y el manifiesto del propio origen", async t => {
  const server = createPortalServer({ dist: join(dist, "oiksys") });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const manifest = await fetch(origin + "/manifest.webmanifest");
  assert.equal(manifest.headers.get("content-type"), "application/manifest+json");
  assert.match(manifest.headers.get("content-security-policy"), /worker-src 'self'; manifest-src 'self'/);
  const sw = await fetch(origin + "/sw.js");
  assert.match(sw.headers.get("content-type"), /^text\/javascript/);
});

// El service worker en una caja: caches, fetch y eventos falsos, sin navegador.
async function worker(scope = "https://oiksys.example/") {
  const stores = new Map(), listeners = {}, network = [];
  const store = name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name);
    return { match: async r => map.get(r.url), put: async (r, response) => { map.set(r.url, response); },
      keys: async () => [...map.keys()].map(url => ({ url })), delete: async r => map.delete(r.url) };
  };
  const context = {
    URL, Math, location: new URL(scope),
    registration: { scope }, clients: { claim: async () => {} },
    caches: { open: async name => store(name), keys: async () => [...stores.keys()], delete: async name => stores.delete(name) },
    fetch: async request => { network.push(request.url); return request.reply; },
    addEventListener: (type, fn) => { listeners[type] = fn; }, skipWaiting: () => {},
  };
  context.self = context;
  vm.runInNewContext(await readFile(new URL("../public/sw.js", import.meta.url), "utf8"), context);
  const reply = (cache = "public, max-age=31536000, immutable", type = "text/css") => {
    const headers = new Headers({ "cache-control": cache, "content-type": type });
    return { ok: true, type: "basic", headers, clone() { return this; } };
  };
  async function dispatch(type, init) {
    let responded = null; const waits = [];
    listeners[type]({ ...init, respondWith: p => { responded = p; }, waitUntil: p => waits.push(p) });
    await Promise.all(waits);
    return responded && await responded;
  }
  const get = (path, { mode = "no-cors", destination = "style", method = "GET", response = reply() } = {}) =>
    dispatch("fetch", { request: { url: new URL(path, scope).href, mode, destination, method, reply: response } });
  return { get, dispatch, stores, network, reply };
}

test("el service worker solo guarda recursos con huella y públicos", async () => {
  const sw = await worker();
  assert.ok(await sw.get("/styles.css?v=0123456789abcdef"));
  assert.ok(await sw.get("/styles.css?v=0123456789abcdef"));
  assert.equal(sw.network.length, 1, "la segunda vez sale de la caché");
  assert.equal(await sw.get("/styles.css"), null, "sin huella, a la red sin pasar por el worker");
  assert.equal(await sw.get("/api/anuncios/v1/clients/a/ads/b/images/0/list?v=0123456789abcdef"), null);
  assert.equal(await sw.get("/auth/session?v=0123456789abcdef"), null);
  assert.equal(await sw.get("/issues/app.js?v=0123456789abcdef"), null);
  assert.equal(await sw.get("/movil/?v=0123456789abcdef", { mode: "navigate", destination: "document" }), null);
  assert.equal(await sw.get("/x.js?v=0123456789abcdef", { method: "POST" }), null);
  await sw.get("/privado.js?v=0123456789abcdef", { response: sw.reply("private, no-store") });
  await sw.get("/pagina.js?v=0123456789abcdef", { response: sw.reply("public, immutable", "text/html; charset=utf-8") });
  await sw.get("/mutable.js?v=0123456789abcdef", { response: sw.reply("public, no-cache") });
  const cached = [...sw.stores.get("estatico-v2").keys()].map(url => new URL(url).pathname);
  assert.deepEqual(cached, ["/styles.css"], "ni lo privado ni el HTML se guardan");
});

test("the worker drops the old cache and bypasses its warm keys", async () => {
  const sw = await worker();
  const legacy = "/styles.css?v=0123456789";
  sw.stores.set("estatico-v1", new Map([[new URL(legacy, "https://oiksys.example").href, sw.reply()]]));
  assert.equal(await sw.get(legacy), null);
  await sw.dispatch("activate", {});
  assert.equal(sw.stores.has("estatico-v1"), false);
  assert.equal(await sw.get(legacy), null);
  assert.ok(await sw.get("/styles.css?v=0123456789abcdef"));
  assert.equal(sw.network.length, 1);
  assert.deepEqual([...sw.stores.keys()], ["estatico-v2"]);
});

test("al salir de la sesión, el service worker se vacía", async () => {
  const sw = await worker();
  await sw.get("/styles.css?v=0123456789abcdef");
  assert.equal(sw.stores.size, 1);
  const pass = await sw.get("/auth/logout", { method: "POST", mode: "cors", destination: "" });
  assert.equal(pass, null, "el cierre de sesión va a la red tal cual");
  assert.equal(sw.stores.size, 0);
  await sw.get("/styles.css?v=0123456789abcdef");
  await sw.dispatch("message", { data: "vaciar" });
  assert.equal(sw.stores.size, 0);
});
