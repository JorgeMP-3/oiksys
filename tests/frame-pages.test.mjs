// The address people know of each page, in one table, and how the server sends it to the page.
import assert from "node:assert/strict";
import { request } from "node:http";
import test from "node:test";
import PAGES from "../public/_frame/v1/pages.js";
import { usualLocation } from "../src/frame-entry.mjs";
import { ALIASES, CANONICAL, CANONICAL_PATHS, FRAME_OWN } from "../src/frame-pages.mjs";
import { bff, ANA, GUEST } from "../test-support/tools.mjs";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";

test("the table has exactly the pages of pages.js, each with one canonical address", () => {
  // The frame's own pages (Clientes) have no other address: they are in pages.js and never in the table.
  assert.deepEqual(FRAME_OWN, ["clients", "tools", "tray", "all", "company"]);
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
  assert.equal(usualLocation(opened.pathname, opened.search), "/next/?pwa=1");
  assert.ok(new URL("/next/?pwa=1", at).pathname.startsWith(new URL(manifest.scope, at).pathname), "Inicio is inside the scope of the installed app");
  for (const near of ["/movil/x", "/movil/sw.js", "/movil.js", "/movil.css", "/guias/movil/x", "/manifest.webmanifest", "/sw.js"]) assert.equal(usualLocation(near), null, near);

  // 302 to Inicio, with or without a session, query kept; the worker of the installed app is served as always.
  const on = await bff(t, { buildPages: true }), session = await on.signIn(ANA);
  for (const who of [undefined, session]) for (const path of ["/movil/?pwa=1", "/movil?pwa=1", "/movil/index.html?pwa=1"]) {
    const response = await on.request(path, who);
    assert.deepEqual([response.status, response.headers.get("location"), response.headers.get("cache-control")], [302, "/next/?pwa=1", "no-store"], path);
  }
  assert.equal((await on.request("/next/?pwa=1", session)).status, 200);
  for (const file of ["/manifest.webmanifest", "/sw.js"]) assert.equal((await on.request(file, session)).status, 200, file);
});

test("the aliases: four addresses that no page has any more, each to a page of pages.js", () => {
  assert.deepEqual(ALIASES, { "/shell/": "home", "/bienvenida/": "guias", "/movil/": "home", "/tu-proyecto/": "home" });
  assert.ok(Object.isFrozen(ALIASES));
  for (const [path, key] of Object.entries(ALIASES)) {
    assert.match(path, /^\/[a-z-]+\/$/, path);
    assert.ok(Object.hasOwn(PAGES, key) && !Object.hasOwn(CANONICAL_PATHS, path) && !path.startsWith("/next"), path);
  }
});

test("usualLocation: only the paths of the table, never /next/", () => {
  for (const [path, key] of Object.entries(CANONICAL_PATHS)) {
    assert.equal(usualLocation(path), PAGES[key], path);
    assert.equal(usualLocation(path + "index.html", "?a=1&b=%20"), PAGES[key] + "?a=1&b=%20", path);
    if (path !== "/") assert.equal(usualLocation(path.slice(0, -1)), PAGES[key], path);
  }
  for (const path of ["/next/", "/next/noticias/", "/next", "/api/session", "/auth/login", "/_shell/v1/shell.js", "/_frame/v1/frame.js",
    "/m/ejemplo/", "/anuncios/", "/guias/other/", "/noticias/x", "/roles.json"]) {
    assert.equal(usualLocation(path), null, path);
  }
  for (const target of Object.values(PAGES)) assert.equal(usualLocation(target), null, target);
  // The aliases follow the same rules.
  for (const [path, key] of Object.entries(ALIASES)) {
    assert.equal(usualLocation(path), PAGES[key], path);
    assert.equal(usualLocation(path + "index.html", "?a=1&b=%20"), PAGES[key] + "?a=1&b=%20", path);
    assert.equal(usualLocation(path.slice(0, -1)), PAGES[key], path);
  }
  assert.deepEqual([usualLocation("/shell/"), usualLocation("/bienvenida/")], ["/next/", "/next/guias/"]);
  for (const path of ["/shell/x", "/shell/webs/", "/bienvenida/x/", "/next/shell/", "/Shell/"]) assert.equal(usualLocation(path), null, path);
});

test("BFF: the usual addresses answer 302 to the /next/ page, query kept, with or without a session, and nothing else", async (t) => {
  const f = await bff(t, { buildPages: true });
  const session = await f.signIn(ANA);
  for (const who of [undefined, session]) {
    for (const [path, key] of Object.entries(CANONICAL_PATHS)) {
      const response = await f.request(path + "?utm=a&x=%2F", who);
      assert.equal(response.status, 302, path);
      assert.equal(response.headers.get("location"), PAGES[key] + "?utm=a&x=%2F", path);
      assert.equal(response.headers.get("cache-control"), "no-store", path);
      assert.equal((await response.text()).length, 0, path);
    }
    for (const [path, key] of Object.entries(ALIASES)) for (const written of [path, path + "index.html", path.slice(0, -1)]) {
      const response = await f.request(written + "?utm=a&x=%2F", who);
      assert.deepEqual([response.status, response.headers.get("location"), response.headers.get("cache-control"), (await response.text()).length], [302, PAGES[key] + "?utm=a&x=%2F", "no-store", 0], written);
    }
    const head = await f.request("/guias/", who, { method: "HEAD" });
    assert.equal(head.status, 302);
    assert.equal(head.headers.get("location"), PAGES.guias);
  }
  // No loop: the target is served, never redirected to itself.
  assert.equal((await f.request(PAGES.home)).status, 200);
  assert.equal((await f.request(PAGES.guias, session)).status, 200);
  // Noticias and Incidencias are views of Ayuda: with a session, their addresses lead there.
  for (const [key, view] of [["noticias", "novedades"], ["incidencias", "problemas"]]) assert.equal((await f.request(PAGES[key], session)).headers.get("location"), `${PAGES.guias}?ver=${view}`);
  // Only the spellings of the table: what decoding or normalising would turn into one goes on as before. Raw HTTP,
  // because fetch normalises some of these targets before sending them.
  const raw = (path, cookie) => new Promise((resolve, reject) => request(f.base + "/", { path, headers: cookie ? { cookie: `__Host-nexo=${cookie}` } : {} },
    (res) => { res.resume(); res.on("end", () => resolve(res)); }).on("error", reject).end());
  assert.equal((await raw("/noticias/?a=1")).headers.location, "/next/noticias/?a=1");
  for (const who of [undefined, session]) {
    for (const path of ["/noticias//", "//noticias/", "/x/../noticias/", "/./noticias/", "/internal%2f..%2fnoticias/", "/next/%2e%2e/noticias/", "/next/../noticias/",
      "/noticias%2f", "/noticias%2F", "/%6eoticias/", "/\\evil.invalid/noticias/", "/noticias/index.html/", "/noticias/./", "/NOTICIAS/", "/noticias/%2e"]) {
      const response = await raw(path, who);
      assert.ok(!String(response.headers.location ?? "").startsWith("/next"), `${path} → ${response.statusCode} ${response.headers.location}`);
    }
  }
  // Any spelling of the root is the root.
  for (const path of ["/.", "/%2e"]) assert.equal((await raw(path, session)).headers.location, "/next/", path);
  // Other methods and other paths are untouched.
  assert.equal((await f.request("/", undefined, { method: "POST" })).status, 405);
  assert.equal((await f.request("/_shell/v1/shell.css", session)).status, 200);
  assert.equal((await f.request("/_frame/v1/frame.css")).status, 200);
  assert.notEqual((await f.request("/api/session")).status, 302);
});

test("no page a guest receives loads the pre.js of a module", async (t) => {
  const f = await bff(t, { buildPages: true }), guest = await f.signIn(GUEST);
  for (const path of ["/", "/noticias/", "/incidencias/", "/tu-proyecto/", "/next/", "/m/ejemplo/"]) {
    const r = await f.request(path, guest), body = await r.text();
    assert.doesNotMatch(body, /_shell\/v1\/pre\.js/, `${path} ${r.status}`);
  }
});

test("page.js: /next/aplicaciones/#conexiones leaves for «Cómo se conecta» before the frame starts; nothing else moves", async (t) => {
  const dist = await tempDir(t, "frame-pages-dist-");
  await build(dist);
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
