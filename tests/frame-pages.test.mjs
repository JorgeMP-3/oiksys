// The switch (I9, #952): one table of canonical addresses, and the redirects of OIKSYS_BFF_FRAME_DEFAULT.
import assert from "node:assert/strict";
import { request } from "node:http";
import test from "node:test";
import PAGES from "../public/_frame/v1/pages.js";
import { frameSettings } from "../src/config.mjs";
import { frameDefaultLocation } from "../src/frame-entry.mjs";
import { ALIASES, CANONICAL, CANONICAL_PATHS, FRAME_OWN } from "../src/frame-pages.mjs";
import { bff, ANA, GUEST } from "../test-support/herramientas.mjs";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";

test("the table has exactly the pages of pages.js, each with one canonical address", () => {
  // The frame's own pages (Clientes) have no address in today's shell: they are in pages.js and never in the table.
  assert.deepEqual(FRAME_OWN, ["clients", "tools", "tray", "all"]);
  assert.ok(Object.isFrozen(FRAME_OWN) && FRAME_OWN.every((key) => Object.hasOwn(PAGES, key) && !Object.hasOwn(CANONICAL, key)));
  assert.deepEqual([...Object.keys(CANONICAL), ...FRAME_OWN].sort(), Object.keys(PAGES).sort());
  for (const [key, address] of Object.entries(CANONICAL)) {
    assert.match(address, /^\/(?:[a-z-]+\/)*$|^\/#[a-z-]+$/, key);
    assert.ok(!address.startsWith("/next"), key);
  }
  for (const id of ["plane", "anuncios", "crm", "tableros", "administracion", "mcp", "correo", "vault", "webs"]) {
    assert.equal(CANONICAL[`app-${id}`], `/apps/${id}/`);
  }
  for (const slug of ["webs", "movil"]) assert.equal(CANONICAL[`guia-${slug}`], `/guias/${slug}/`);
  const paths = Object.keys(CANONICAL_PATHS);
  assert.equal(new Set(Object.values(CANONICAL)).size, Object.keys(CANONICAL).length, "no address twice");
  assert.ok(paths.includes("/") && paths.every((path) => !path.includes("#")));
});

test("the installed mobile app: /movil/ is an alias that leads to Inicio of the new frame, only by default", async (t) => {
  // An alias of the switch's table (ALIASES), never a canonical address, leading to Inicio.
  assert.equal(ALIASES["/movil/"], "home");
  assert.ok(!Object.hasOwn(CANONICAL_PATHS, "/movil/") && !Object.values(CANONICAL).includes("/movil/"));
  // What the installed app opens is the start_url of the manifest, which stays as it is: it falls in the redirect.
  const manifest = JSON.parse(await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
  assert.deepEqual([manifest.id, manifest.start_url, manifest.scope, manifest.display], ["./", "movil/?pwa=1", "./", "standalone"]);
  // (Both are relative to the manifest's own address, /manifest.webmanifest.)
  const at = "https://x.invalid/manifest.webmanifest", opened = new URL(manifest.start_url, at);
  assert.equal(opened.pathname, "/movil/");
  assert.equal(frameDefaultLocation(opened.pathname, { enabled: true, search: opened.search }), "/next/?pwa=1");
  assert.ok(new URL("/next/?pwa=1", at).pathname.startsWith(new URL(manifest.scope, at).pathname), "Inicio is inside the scope of the installed app");
  assert.equal(frameDefaultLocation(opened.pathname, { enabled: false, search: opened.search }), null);
  for (const near of ["/movil/x", "/movil/sw.js", "/movil.js", "/movil.css", "/guias/movil/x", "/manifest.webmanifest", "/sw.js"]) assert.equal(frameDefaultLocation(near, { enabled: true }), null, near);

  // By default: 302 to Inicio, with or without a session, query kept; the files of the old view are still served
  // (a phone may hold the page open) and the worker of the installed app is not touched.
  const on = await bff(t, { construir: true, newFrame: true, frameDefault: true }), session = await on.sesion(ANA);
  for (const who of [undefined, session]) for (const path of ["/movil/?pwa=1", "/movil?pwa=1", "/movil/index.html?pwa=1"]) {
    const response = await on.pedir(path, who);
    assert.deepEqual([response.status, response.headers.get("location"), response.headers.get("cache-control")], [302, "/next/?pwa=1", "no-store"], path);
  }
  assert.equal((await on.pedir("/next/?pwa=1", session)).status, 200);
  for (const file of ["/manifest.webmanifest", "/sw.js", "/movil.js", "/movil.css"]) assert.equal((await on.pedir(file, session)).status, 200, file);
  // Off, or with the frame beside: /movil/ is today's page, as today.
  for (const options of [{}, { newFrame: true }, { frameDefault: true }]) {
    const f = await bff(t, { construir: true, ...options }), mine = await f.sesion(ANA);
    const page = await f.pedir("/movil/?pwa=1", mine);
    assert.equal(page.status, 200, JSON.stringify(options));
    assert.match(await page.text(), /<div class="mv-app" data-movil data-pending>/);
    const anonymous = await f.pedir("/movil/?pwa=1");
    assert.ok(!String(anonymous.headers.get("location") ?? "").startsWith("/next"), JSON.stringify(options));
  }
});

test("the aliases: four addresses of today's shell that are no page's own, each to a page of pages.js", () => {
  assert.deepEqual(ALIASES, { "/shell/": "home", "/bienvenida/": "guias", "/movil/": "home", "/tu-proyecto/": "home" });
  assert.ok(Object.isFrozen(ALIASES));
  for (const [path, key] of Object.entries(ALIASES)) {
    assert.match(path, /^\/[a-z-]+\/$/, path);
    assert.ok(Object.hasOwn(PAGES, key) && !Object.hasOwn(CANONICAL_PATHS, path) && !path.startsWith("/next"), path);
  }
});

test("frameDefaultLocation: only the paths of the table, never /next/, and only when on", () => {
  for (const [path, key] of Object.entries(CANONICAL_PATHS)) {
    assert.equal(frameDefaultLocation(path, { enabled: false }), null, path);
    assert.equal(frameDefaultLocation(path, { enabled: true }), PAGES[key], path);
    assert.equal(frameDefaultLocation(path + "index.html", { enabled: true, search: "?a=1&b=%20" }), PAGES[key] + "?a=1&b=%20", path);
    if (path !== "/") assert.equal(frameDefaultLocation(path.slice(0, -1), { enabled: true }), PAGES[key], path);
  }
  for (const path of ["/next/", "/next/noticias/", "/next", "/api/session", "/auth/login", "/_shell/v1/nav.json", "/_frame/v1/frame.js",
    "/m/ejemplo/", "/anuncios/", "/guias/other/", "/noticias/x", "/roles.json"]) {
    assert.equal(frameDefaultLocation(path, { enabled: true }), null, path);
  }
  for (const target of Object.values(PAGES)) assert.equal(frameDefaultLocation(target, { enabled: true }), null, target);
  // The aliases follow the same rules.
  for (const [path, key] of Object.entries(ALIASES)) {
    assert.equal(frameDefaultLocation(path, { enabled: false }), null, path);
    assert.equal(frameDefaultLocation(path, { enabled: true }), PAGES[key], path);
    assert.equal(frameDefaultLocation(path + "index.html", { enabled: true, search: "?a=1&b=%20" }), PAGES[key] + "?a=1&b=%20", path);
    assert.equal(frameDefaultLocation(path.slice(0, -1), { enabled: true }), PAGES[key], path);
  }
  assert.deepEqual([frameDefaultLocation("/shell/", { enabled: true }), frameDefaultLocation("/bienvenida/", { enabled: true })], ["/next/", "/next/guias/"]);
  for (const path of ["/shell/x", "/shell/webs/", "/bienvenida/x/", "/next/shell/", "/Shell/"]) assert.equal(frameDefaultLocation(path, { enabled: true }), null, path);
});

test("the setting only counts with the frame on", () => {
  const on = (NEW, DEFAULT) => frameSettings({ OIKSYS_BFF_NEW_FRAME: NEW, OIKSYS_BFF_FRAME_DEFAULT: DEFAULT });
  assert.deepEqual(on("1", "1"), { newFrame: true, frameDefault: true });
  assert.deepEqual(on("1", "0"), { newFrame: true, frameDefault: false });
  assert.deepEqual(on("1", undefined), { newFrame: true, frameDefault: false });
  for (const NEW of [undefined, "0"]) for (const DEFAULT of [undefined, "0", "1"]) assert.deepEqual(on(NEW, DEFAULT), { newFrame: false, frameDefault: false });
  for (const bad of ["", "true", "2"]) { assert.throws(() => on("1", bad)); assert.throws(() => on(bad, "1")); }
});

for (const [name, options] of [["both settings off", {}], ["the frame beside", { newFrame: true }], ["the default without the frame", { frameDefault: true }]]) {
  test(`BFF, ${name}: the canonical addresses answer as today`, async (t) => {
    const f = await bff(t, { construir: true, ...options });
    const home = await f.pedir("/");
    assert.equal(home.status, 200);
    assert.doesNotMatch(await home.text(), /data-ok-login-plane/);
    const page = await f.pedir("/noticias/");
    assert.equal(page.status, 302);
    assert.equal(page.headers.get("location"), "/?next=%2Fnoticias%2F");
    assert.equal((await f.pedir("/noticias/", await f.sesion(ANA))).status, 200);
    // The aliases too: today's Inicio with a session and the welcome page are still served.
    for (const path of Object.keys(ALIASES)) {
      const anonymous = await f.pedir(path + "?a=1"), signed = await f.pedir(path, await f.sesion(ANA));
      assert.ok(!String(anonymous.headers.get("location") ?? "").startsWith("/next"), `${path} → ${anonymous.status} ${anonymous.headers.get("location")}`);
      assert.equal(signed.status, 200, path);
      assert.match(await signed.text(), /data-chrome|class="ox-app"|<div class="mv-app" data-movil|data-client-shell/, `${path}: today's page`);
    }
  });
}

test("BFF with the frame by default: 302 to the /next/ page, query kept, with or without a session, and nothing else", async (t) => {
  const f = await bff(t, { construir: true, newFrame: true, frameDefault: true });
  const session = await f.sesion(ANA);
  for (const who of [undefined, session]) {
    for (const [path, key] of Object.entries(CANONICAL_PATHS)) {
      const response = await f.pedir(path + "?utm=a&x=%2F", who);
      assert.equal(response.status, 302, path);
      assert.equal(response.headers.get("location"), PAGES[key] + "?utm=a&x=%2F", path);
      assert.equal(response.headers.get("cache-control"), "no-store", path);
      assert.equal((await response.text()).length, 0, path);
    }
    for (const [path, key] of Object.entries(ALIASES)) for (const written of [path, path + "index.html", path.slice(0, -1)]) {
      const response = await f.pedir(written + "?utm=a&x=%2F", who);
      assert.deepEqual([response.status, response.headers.get("location"), response.headers.get("cache-control"), (await response.text()).length], [302, PAGES[key] + "?utm=a&x=%2F", "no-store", 0], written);
    }
    const head = await f.pedir("/guias/", who, { method: "HEAD" });
    assert.equal(head.status, 302);
    assert.equal(head.headers.get("location"), PAGES.guias);
  }
  // No loop: the target is served, never redirected to itself.
  assert.equal((await f.pedir(PAGES.home)).status, 200);
  assert.equal((await f.pedir(PAGES.noticias, session)).status, 200);
  // Only the spellings of the table: what decoding or normalising would turn into one goes on as before. Raw HTTP,
  // because fetch normalises some of these targets before sending them.
  const raw = (path, cookie) => new Promise((resolve, reject) => request(f.base + "/", { path, headers: cookie ? { cookie: `__Host-nexo=${cookie}` } : {} },
    (res) => { res.resume(); res.on("end", () => resolve(res)); }).on("error", reject).end());
  assert.equal((await raw("/noticias/?a=1")).headers.location, "/next/noticias/?a=1");
  for (const who of [undefined, session]) {
    for (const path of ["/noticias//", "//noticias/", "/x/../noticias/", "/./noticias/", "/internal%2f..%2fnoticias/", "/next/%2e%2e/noticias/", "/next/../noticias/",
      "/noticias%2f", "/noticias%2F", "/%6eoticias/", "/\\evil.invalid/noticias/", "/noticias/index.html/", "/noticias/./", "/NOTICIAS/", "/noticias/%2e", "/.", "/%2e"]) {
      const response = await raw(path, who);
      assert.ok(!String(response.headers.location ?? "").startsWith("/next"), `${path} → ${response.statusCode} ${response.headers.location}`);
    }
  }
  // Other methods and other paths are untouched.
  assert.equal((await f.pedir("/", undefined, { method: "POST" })).status, 405);
  assert.notEqual((await f.pedir("/_shell/v1/nav.json", session)).status, 302);
  assert.equal((await f.pedir("/_frame/v1/frame.css")).status, 200);
  assert.notEqual((await f.pedir("/api/session")).status, 302);
});

test("the session says when the switch is on: frame_default only with both settings, never for a guest", async (t) => {
  const session = async (options, id) => { const f = await bff(t, options); return (await f.pedir("/auth/session", await f.sesion(id))).json(); };
  const on = await session({ newFrame: true, frameDefault: true }, ANA), beside = await session({ newFrame: true }, ANA);
  assert.equal(on.frame_default, true);
  for (const body of [beside, await session({ frameDefault: true }, ANA), await session({}, ANA), await session({ newFrame: true, frameDefault: true }, GUEST)])
    assert.ok(!("frame_default" in body));
  const { frame_default, ...rest } = on;
  assert.deepEqual(Object.keys(rest).sort(), Object.keys(beside).sort());
});

test("by default the v1 pre.js is the variant that marks the browser; in any other state it is today's, byte for byte", async (t) => {
  const { readFile, rm } = await import("node:fs/promises"), { join } = await import("node:path");
  const read = async (f, path, cookie) => { const r = await f.pedir(path, cookie); return { status: r.status, cache: r.headers.get("cache-control"), type: r.headers.get("content-type"), body: await r.text() }; };
  const on = await bff(t, { construir: true, newFrame: true, frameDefault: true });
  const plain = await readFile(join(on.dist, "_shell/v1/pre.js"), "utf8"), variant = await readFile(join(on.dist, "_shell/v1/pre.default.js"), "utf8");
  assert.ok(variant.endsWith(plain) && variant.startsWith('try { localStorage.setItem("ok:frame", "next"); }'));
  for (const cookie of [undefined, await on.sesion(ANA)]) {
    const served = await read(on, "/_shell/v1/pre.js", cookie);
    assert.deepEqual({ ...served, body: served.body === variant }, { status: 200, cache: "public, no-cache", type: (await read(on, "/_shell/v1/pre.default.js")).type, body: true });
    // Only that one address changes.
    assert.equal((await read(on, "/_frame/v1/pre.js", cookie)).body, await readFile(join(on.dist, "_frame/v1/pre.js"), "utf8"));
  }
  for (const options of [{}, { newFrame: true }, { frameDefault: true }]) {
    const f = await bff(t, { construir: true, ...options }), served = await read(f, "/_shell/v1/pre.js");
    assert.deepEqual([served.status, served.cache, served.body], [200, "public, no-cache", await readFile(join(f.dist, "_shell/v1/pre.js"), "utf8")]);
  }
  // A dist without the variant (an older build): pre.js as always, never a 404.
  await rm(join(on.dist, "_shell/v1/pre.default.js"));
  assert.equal((await read(on, "/_shell/v1/pre.js")).status, 200);
});

test("no page a guest receives loads the v1 pre.js", async (t) => {
  const f = await bff(t, { construir: true, newFrame: true, frameDefault: true }), guest = await f.sesion(GUEST);
  for (const path of ["/", "/noticias/", "/incidencias/", "/tu-proyecto/", "/next/", "/m/ejemplo/"]) {
    const r = await f.pedir(path, guest), body = await r.text();
    assert.doesNotMatch(body, /_shell\/v1\/pre(?:\.default)?\.js/, `${path} ${r.status}`);
  }
});

test("page.js: /next/aplicaciones/#conexiones leaves for «Cómo se conecta» before the frame starts; nothing else moves", async (t) => {
  const dist = await tempDir(t, "frame-pages-dist-");
  await build(dist, { marca: "OikSys" });
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  // The two addresses the script writes by hand are the ones of pages.js.
  const source = await readFile(join(dist, "_frame/v1/page.js"), "utf8");
  assert.ok(source.includes(`location.pathname === "${PAGES.aplicaciones}" && location.hash === "#conexiones" ? "${PAGES.conexiones}" : null`));
  let run = 0;
  async function open(pathname, hash) {
    const copy = await tempDir(t, "frame-pages-");
    await copyScripts(dist, copy);
    fakePage({ session: { user: { id: "1", role: "paid", display_name: "Ana", is_guest: false }, capabilities: {}, csrf_token: "c" } });
    const replaced = [];
    Object.assign(globalThis.location, { pathname, hash, replace: (to) => replaced.push(to) });
    const module = await import(pathToFileURL(join(copy, "_frame/v1/page.js")).href + "?run=" + ++run);
    for (let i = 0; i < 20; i++) await settled();
    return [replaced, module.session === null];
  }
  // It leaves at once: the frame does not start (no session).
  assert.deepEqual(await open("/next/aplicaciones/", "#conexiones"), [["/next/conexiones/"], true]);
  // Any other fragment of Aplicaciones, and the same fragment on another page, stay where they are.
  for (const [pathname, hash] of [["/next/aplicaciones/", ""], ["/next/aplicaciones/", "#g-plane"], ["/next/aplicaciones/", "#Conexiones"], ["/next/noticias/", "#conexiones"], ["/next/guias/", "#conexiones"]])
    assert.deepEqual(await open(pathname, hash), [[], false], pathname + hash);
});
