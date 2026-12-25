// The look of the frame reaches a team tool by the name of its frame (oiksys-caja.v1, «The look of the frame»):
// the box's script names the frame with the mark, the theme and the mode the page already carries, and nothing else.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import vm from "node:vm";
import { paginaHerramienta } from "../src/herramientas.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let run = 0;
// The page of the shell for a tool, as far as caja.js needs it. `written` is, in order, every property the script
// sets on a frame and every frame it puts in the place of another; a copy has the attributes of its original.
async function box(dataset) {
  const written = [];
  const element = (attributes, label) => new Proxy({ attributes, dataset: { src: attributes["data-src"] }, addEventListener() {}, remove() {},
    cloneNode: () => element({ ...attributes }, "copy"), replaceWith: (other) => written.push(["replaced by", { ...other.attributes }]) },
  { set(target, key, value) { written.push([`${label}.${key}`, value]); target[key] = value; return true; } });
  const frame = element({ "data-caja": "", "data-src": "/m/ejemplo/index.html", sandbox: "allow-scripts", referrerpolicy: "no-referrer", title: "Ejemplo" }, "frame");
  const config = { textContent: JSON.stringify({ v: 1, id: "x", nombre: "ejemplo", version: "0.1.0", capacidades: {} }) };
  globalThis.document = { documentElement: { dataset }, querySelector: (selector) => (selector === "iframe[data-caja]" ? frame : selector === "[data-caja-config]" ? config : null) };
  globalThis.window = { addEventListener() {} };
  await import(pathToFileURL(join(root, "public/herramientas/caja.js")).href + `?run=${++run}`);
  delete globalThis.document;
  delete globalThis.window;
  return written;
}

test("the box names the tool's frame with the mark, the theme and the mode of the page, and only with the mark", async () => {
  // A frame takes its name when it is made, so the named frame is a copy of the one of the markup (same attributes,
  // the same sandbox), with its name and its address before it enters the page: it loads once.
  const same = { "data-caja": "", "data-src": "/m/ejemplo/index.html", sandbox: "allow-scripts", referrerpolicy: "no-referrer", title: "Ejemplo" };
  assert.deepEqual(await box({ nexoJs: "", okFrame: "next", okTheme: "oiksys", okMode: "dark", theme: "dark", okSearchBar: "1" }),
    [["copy.name", "ok:frame=next;theme=oiksys;mode=dark"], ["copy.src", "/m/ejemplo/index.html"], ["replaced by", same]]);
  assert.deepEqual(await box({ okFrame: "next", okTheme: "company", okMode: "light" }), [["copy.name", "ok:frame=next;theme=company;mode=light"], ["copy.src", "/m/ejemplo/index.html"], ["replaced by", same]]);
  // Without the mark, or with anything that is not a theme's id and light|dark, the frame is the one of always.
  for (const dataset of [{}, { nexoJs: "", theme: "dark" }, { okTheme: "oiksys", okMode: "dark" }, { okFrame: "v1", okTheme: "oiksys", okMode: "dark" },
    { okFrame: "next", okTheme: "oiksys" }, { okFrame: "next", okMode: "dark" }, { okFrame: "next", okTheme: "oiksys", okMode: "auto" },
    { okFrame: "next", okTheme: "oiksys;persona=1", okMode: "dark" }, { okFrame: "next", okTheme: "Oiksys", okMode: "dark" }, { okFrame: "next", okTheme: "oiksys", okMode: "dark;x" }])
    assert.deepEqual(await box(dataset), [["frame.src", "/m/ejemplo/index.html"]], JSON.stringify(dataset));
  // Nothing but those three facts goes in the name, and the frame's sandbox is not touched: the page still gives
  // it `allow-scripts` alone, and the script sets no attribute but the name.
  const source = await readFile(join(root, "public/herramientas/caja.js"), "utf8"), code = source.replace(/^\s*\/\/.*$/gm, "");
  assert.equal(code.match(/\bname\b/g).length, 1);
  assert.match(code, /const aspecto = okFrame === "next" && [^\n]* \? `ok:frame=next;theme=\$\{okTheme\};mode=\$\{okMode\}` : null;/);
  assert.match(code, /Object\.assign\(puesto\.cloneNode\(false\), \{ name: aspecto \}\)/);
  assert.doesNotMatch(code, /sandbox|setAttribute|allow-same-origin|createElement/);
  const page = paginaHerramienta({ nombre: "ejemplo", titulo: "Ejemplo", ruta: "/m/ejemplo/" }, {});
  assert.match(page, /<iframe data-caja data-src="\/m\/ejemplo\/index\.html" sandbox="allow-scripts" referrerpolicy="no-referrer" title="Ejemplo"><\/iframe>/);
  assert.doesNotMatch(page, /<iframe[^>]* name=/);
});

// Request targets that try to reach another file through the fonts folder: `..`, encoded dots and separators, a
// doubled encoding, a backslash, a font name used as a folder, each also with queries that look like a font.
const TRAVERSALS = ["/_frame/v1/fonts/..%2Fpre.js", "/_frame/v1/fonts/..%2Fframe.css", "/_frame/v1/fonts/../pre.js", "/_frame/v1/fonts/%2e%2e/frame.css", "/_frame/v1/fonts/%2E%2E%2Fpre.js",
  "/_frame/v1/fonts/a.woff2/../../pre.js", "/_frame/v1/fonts/a.woff2%2F..%2F..%2Fpre.js", "/_frame/v1/fonts/./../frame.css", "/_frame/v1/fonts//../pre.js", "/_frame/v1/fonts/..%5Cpre.js",
  "/_frame/v1/fonts/..%252Fpre.js", "/_frame/v1/fonts/LICENSE.txt", "/_frame/v1/fonts/sub/..%2F..%2Fpre.js", "/brand/..%2F_frame%2Fv1%2Fpre.js", "/brand/../_frame/v1/frame.css",
  "/_frame/v1/fonts/..%2Ffonts%2Fa.woff2", "/_frame/v1/fonts/x/../a.woff2", "/_frame/v1/pre.js%2F..%2Ffonts%2Fa.woff2"]
  .flatMap((target) => [target, target + "?v=abc", target + "?a.woff2", target + "?x=/_frame/v1/fonts/a.woff2"]);

// The served v1 pre.js in a document: `storage` is "open" or "closed" (an opaque origin: reading localStorage
// throws), `framed` whether it has a parent, `name` the name of its window, `stored` what the storage holds.
async function served(t) {
  const { bff } = await import("../test-support/herramientas.mjs");
  const f = await bff(t, { construir: true, newFrame: true });
  return { f, pre: await (await f.pedir("/_shell/v1/pre.js")).text(), framePre: await (await f.pedir("/_frame/v1/pre.js")).text() };
}
function documentWith(pre, { storage = "closed", framed = true, name = "", stored = {} } = {}) {
  const listeners = new Map(), observers = [], dataset = {};
  const sandbox = { name, document: { documentElement: { dataset }, addEventListener: (type, fn) => listeners.set(fn, type), removeEventListener: (type, fn) => listeners.delete(fn), dispatchEvent() {} },
    Event: class { constructor(type) { this.type = type; } }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    MutationObserver: class { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} disconnect() { observers.splice(observers.indexOf(this), 1); } } };
  if (storage === "open") sandbox.localStorage = { getItem: (key) => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; }, removeItem: (key) => { delete stored[key]; } };
  else Object.defineProperty(sandbox, "localStorage", { get() { throw new Error("SecurityError"); } });
  vm.createContext(sandbox);
  vm.runInContext(framed ? "globalThis.parent = {};" : "globalThis.parent = globalThis;", sandbox);
  vm.runInContext(pre, sandbox);
  return { dataset, sandbox, listeners, observers };
}

test("inside the box, the pre.js that is served takes the look from the name of the frame: only without storage, framed and in the exact form", async (t) => {
  const { pre, framePre } = await served(t);
  const [, fallback] = framePre.match(/okThemeDefault \|\|= "([a-z]+)";/), themes = JSON.parse(framePre.match(/const THEMES = (\[[^\]]*\]);/)[1]);
  // The themes the name may say are the frame's own list.
  assert.ok(pre.includes(`boxed = /^ok:frame=next;theme=(${themes.join("|")});mode=(light|dark)$/.exec(String(globalThis.name));`));
  for (const theme of themes) for (const mode of ["light", "dark"]) {
    const tool = documentWith(pre, { name: `ok:frame=next;theme=${theme};mode=${mode}` });
    // The look, and not the mark: data-ok-frame means «the rail is coming», and no rail comes inside a box.
    assert.deepEqual({ ...tool.dataset }, { nexoJs: "", okLook: "next", okThemeDefault: fallback, okTheme: theme, okMode: mode, theme: mode }, `${theme} ${mode}`);
    // Nothing watches for the v1 rail: what the v1 shell's script does in the tool (it removes data-ok-frame, which
    // was never there) takes nothing back.
    assert.equal(tool.observers.length, 0);
    delete tool.dataset.okFrame;
    assert.equal(tool.dataset.okLook, "next");
    // A tool that writes its own window.name afterwards changes nothing: the name was read once.
    tool.sandbox.name = "la-herramienta";
    tool.sandbox.oiksysTheme.set({});
    assert.deepEqual([tool.dataset.okLook, tool.dataset.okTheme, tool.dataset.okMode], ["next", theme, mode]);
  }
  // Any other name: the tool does not change. Nothing written, no object, no listener.
  const today = { nexoJs: "" };
  for (const name of ["", "la-herramienta", "ok:frame=next", "ok:frame=next;theme=oiksys", "ok:frame=next;theme=otro;mode=dark", "ok:frame=next;theme=oiksys;mode=auto", "ok:frame=v1;theme=oiksys;mode=dark",
    "ok:frame=next;theme=oiksys;mode=dark;persona=1", " ok:frame=next;theme=oiksys;mode=dark", "ok:frame=next;theme=oiksys;mode=dark\n", "OK:FRAME=NEXT;THEME=OIKSYS;MODE=DARK", "ok:frame=next;mode=dark;theme=oiksys", "undefined"]) {
    const tool = documentWith(pre, { name });
    assert.deepEqual([{ ...tool.dataset }, tool.sandbox.oiksysTheme, tool.listeners.size, tool.observers.length], [today, undefined, 0, 0], JSON.stringify(name));
  }
  // The name is not read where there is storage (a page of ours, framed or not), nor in a document that is not framed.
  const good = "ok:frame=next;theme=oiksys;mode=dark";
  for (const where of [{ storage: "open", framed: true }, { storage: "open", framed: false }, { storage: "closed", framed: false }]) {
    const page = documentWith(pre, { ...where, name: good });
    assert.deepEqual([{ ...page.dataset }, page.sandbox.oiksysTheme], [today, undefined], JSON.stringify(where));
  }
  // With the mark, the mark and the look; a name there is not even looked at. The v1 rail takes both back.
  const marked = documentWith(pre, { storage: "open", framed: false, name: "ok:frame=next;theme=company;mode=dark", stored: { "ok:frame": "next", "ok:theme": "oiksys", "ok:mode": "light" } });
  assert.deepEqual({ ...marked.dataset }, { nexoJs: "", okFrame: "next", okLook: "next", okThemeDefault: fallback, okTheme: "oiksys", okMode: "light", theme: "light" });
  delete marked.dataset.okFrame;
  for (const observer of [...marked.observers]) observer.fn([], observer);
  assert.deepEqual([{ ...marked.dataset }, marked.sandbox.oiksysTheme], [today, undefined]);
});

test("the first-paint block matches with the look and not with the mark: the gap of the rail still belongs to the mark", async (t) => {
  const { f } = await served(t);
  const { START, selectors } = await import("../src/frame-first-paint.mjs");
  const css = await (await f.pedir("/_shell/v1/shell.css")).text(), source = css.slice(0, css.indexOf(START)), block = css.slice(css.indexOf(START));
  // Every rule of the block needs data-ok-look; the only one that also needs the mark is the place of the search bar.
  const all = selectors(block);
  for (const selector of all) assert.match(selector, /^(:root)+\[data-ok-look="next"\]/, selector);
  assert.deepEqual(all.filter((selector) => selector.includes("data-ok-frame")), [':root[data-ok-look="next"][data-ok-frame="next"][data-ok-search-bar] .ox-app.ox-app:not(:has(> .ox-rail)) > .ox-main']);
  // The v1 sheet itself keeps the rail's place for the mark and knows nothing of the look: a tool in its box
  // (the look, no mark) gets no empty column and no bar's gap.
  assert.doesNotMatch(source, /data-ok-look/);
  assert.equal(selectors(source).filter((selector) => selector.includes("data-ok-frame")).length, 4);
  // The fonts the built block names are served to another origin, as a tool's frame needs.
  const fonts = [...new Set([...block.matchAll(/url\("\.\.\/\.\.\/(_frame\/v1\/fonts\/[a-z0-9.-]+\.woff2(?:\?v=[0-9a-f]+)?)"\)/g)].map((m) => "/" + m[1]))];
  assert.ok(fonts.length >= 2);
  for (const font of fonts) { const answer = await f.pedir(font); assert.deepEqual([answer.status, answer.headers.get("access-control-allow-origin")], [200, "*"], font); }
  // The bridge sets the look too (an older cached pre.js did not) and gives it back if it fails.
  const bridge = await (await f.pedir("/_frame/v1/bridge.js")).text();
  assert.match(bridge, /const ROOT_STATE = \["okLook", /);
  assert.match(bridge, /if \(!globalThis\.oiksysTheme\) pre\(\);\n[^\n]*\n[^\n]*\n    root\.dataset\.okLook = "next";/);
});

test("the tool's policy admits the fonts of the frame and nothing else of /_frame/; the rule only opens to another origin the .woff2 of its two folders", async (t) => {
  const { cspHerramienta } = await import("../src/herramientas.mjs");
  const origin = "https://oiksys.example", policy = cspHerramienta(origin, "ejemplo");
  const directives = Object.fromEntries(policy.split(";").map((d) => d.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
  assert.deepEqual(directives["font-src"], [`${origin}/m/ejemplo/`, `${origin}/brand/`, `${origin}/_frame/v1/fonts/`, "data:"]);
  for (const [name, values] of Object.entries(directives)) if (name !== "font-src") assert.ok(!values.some((value) => value.includes("/_frame")), name);
  assert.equal(policy.split("/_frame").length, 2, "a single mention of /_frame/, the folder of fonts");
  assert.deepEqual([directives["connect-src"], directives["frame-src"], directives.sandbox], [["'none'"], ["'none'"], ["allow-scripts"]]);
  // The fonts the block names are in that folder (the block is built from tokens.css: no build needed to know them).
  const { markedTokens } = await import("../src/frame-first-paint.mjs"), { OPEN_FONT } = await import("../src/herramientas.mjs");
  const named = [...markedTokens(await readFile(join(root, "public/_frame/v1/tokens.css"), "utf8")).matchAll(/url\("([^"]+)"\)/g)].map((m) => new URL(m[1], "https://x.invalid/_shell/v1/shell.css").pathname);
  assert.ok(named.length >= 2 && named.some((path) => path.startsWith("/_frame/v1/fonts/")));
  for (const path of named) assert.match(path, OPEN_FONT, path);

  // What is opened to another origin, decided on the path the server serves (decoded and normalised): only a
  // .woff2 that is a direct child of the two folders. No build, no server: the rule itself.
  const { posix } = await import("node:path"), served = (target) => posix.normalize(decodeURIComponent(new URL(target, origin).pathname));
  for (const path of ["/_frame/v1/fonts/a.woff2", "/brand/rubik-latin-variable.woff2", "/_frame/v1/fonts/a-b_c.1.woff2"]) assert.match(path, OPEN_FONT, path);
  for (const path of ["/_frame/v1/pre.js", "/_frame/v1/frame.css", "/_frame/v1/fonts/", "/_frame/v1/fonts", "/_frame/v1/fonts/LICENSE.txt", "/_frame/v1/fonts/sub/a.woff2", "/_frame/v1/a.woff2",
    "/_frame/v2/fonts/a.woff2", "/_frame/a.woff2", "/x/_frame/v1/fonts/a.woff2", "/_frame/v1/fonts/a.woff2/", "/_frame/v1/fonts/a.woff2.js", "/_frame/v1/fonts/a.woff", "/_frame/v1/fonts/.woff2/x",
    "/brand/sub/a.woff2", "/brand/logo.svg", "/_frame/v1/fonts/a.WOFF2", "_frame/v1/fonts/a.woff2", "/_frame/v1/fonts/a.woff2\n", "/_frame/v1/fonts/..\\pre.woff2/x"]) assert.doesNotMatch(path, OPEN_FONT, JSON.stringify(path));
  // Traversal and encoded separators, with and without a query: what the server would serve is never a non-font
  // file with the permission. Each of these either leaves the folder (no permission) or stays a direct .woff2 child.
  for (const target of TRAVERSALS) {
    const path = served(target);
    if (OPEN_FONT.test(path)) assert.ok(["/_frame/v1/fonts", "/brand"].includes(posix.dirname(path)) && posix.extname(path) === ".woff2", `${target} → ${path}`);
    if (/pre\.js|frame\.css|LICENSE/.test(path)) assert.doesNotMatch(path, OPEN_FONT, `${target} → ${path}`);
  }
});

// The same rule through the BFF, without a build: a static folder with two fonts and the files beside them. Every
// answer that carries the permission is one of the fonts, byte for byte; no traversal, encoding or query gives it
// to anything else. Raw HTTP, because fetch normalises some of these targets before sending them.
test("the BFF, without building anything: only the fonts carry the permission of another origin, also with paths that try to leave the folder", async (t) => {
  const { createBffServer } = await import("../src/server.mjs"), { tempDir } = await import("../test-support/tmp.mjs");
  const { mkdir, writeFile } = await import("node:fs/promises"), { request } = await import("node:http"), { once } = await import("node:events");
  const dist = await tempDir(t, "tool-fonts-"), matrix = JSON.parse(await readFile(join(root, "content/roles.json"), "utf8"));
  const fail = () => { throw new Error("unexpected database access"); };
  const db = { query: fail, run: fail, tx: async fn => fn({ query: async () => [{ mode: "0" }] }) };
  const server = createBffServer({ dist, key: Buffer.alloc(32), secret: "s".repeat(48), matrix, ownerIds: ["00000000-0000-4000-8000-000000000001"],
    workspace: "demo", herramientas: { dir: join(dist, "tools") } }, { db });
  const cookie = "synthetic-session";
  server.sessionStore.get = async value => value === cookie ? { expires: Date.now() + 60_000, tokens: {} } : null;
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const f = { dist, base: `http://127.0.0.1:${server.address().port}` };
  const files = { "_frame/v1/fonts/a.woff2": "FONT-A", "_frame/v1/fonts/b.woff2": "FONT-B", "_frame/v1/fonts/LICENSE.txt": "licence", "_frame/v1/fonts/sub/c.woff2": "FONT-C",
    "_frame/v1/pre.js": "secret = 1;", "_frame/v1/frame.css": ".x{}", "_frame/v1/frame.json": "{}", "brand/r.woff2": "FONT-R", "brand/logo.svg": "<svg/>" };
  for (const [path, body] of Object.entries(files)) { await mkdir(join(f.dist, path, ".."), { recursive: true }); await writeFile(join(f.dist, path), body); }
  const raw = (path, who) => new Promise((resolve, reject) => request(f.base + "/", { path, headers: who ? { cookie: `__Host-nexo=${who}` } : {} }, (res) => {
    const chunks = []; res.on("data", (chunk) => chunks.push(chunk)); res.on("end", () => resolve({ status: res.statusCode, open: res.headers["access-control-allow-origin"] ?? null, type: res.headers["content-type"] ?? "", body: Buffer.concat(chunks).toString() }));
  }).on("error", reject).end());
  const fonts = new Set(["FONT-A", "FONT-B", "FONT-R"]);
  // The fonts: public, with the permission, with and without their version, and with an encoded dot (the rule
  // reads the decoded path, not the target as written).
  for (const path of ["/_frame/v1/fonts/a.woff2", "/_frame/v1/fonts/b.woff2?v=0123456789", "/brand/r.woff2", "/_frame/v1/fonts/a%2Ewoff2"]) {
    const answer = await raw(path);
    assert.deepEqual([answer.status, answer.open, fonts.has(answer.body)], [200, "*", true], path);
  }
  // Everything else, as written and with a session too: never the permission.
  const others = ["/_frame/v1/pre.js", "/_frame/v1/frame.css", "/_frame/v1/frame.json", "/_frame/v1/fonts/LICENSE.txt", "/_frame/v1/fonts/sub/c.woff2", "/_frame/v1/fonts/", "/_frame/v1/fonts", "/brand/logo.svg", "/_frame/v1/fonts/missing.woff2"];
  let seen = 0;
  for (const who of [undefined, cookie]) for (const target of [...others, ...TRAVERSALS]) {
    const answer = await raw(target, who);
    seen += answer.status === 200 ? 1 : 0;
    // The one invariant: an answer with the permission is a font of the two folders, and nothing else.
    if (answer.open !== null) assert.ok(answer.status === 200 && fonts.has(answer.body) && /^font\/woff2/.test(answer.type), `${target} → ${answer.status} ${answer.type} ${JSON.stringify(answer.body.slice(0, 20))}`);
    assert.ok(!/secret|licence|\.x\{\}|FONT-C|<svg/.test(answer.body) || answer.open === null, target);
  }
  assert.ok(seen > 4, "some of those targets do reach a file: the check is not vacuous");
  // With a session the script and the stylesheet beside the fonts are served, and still without the permission.
  for (const target of ["/_frame/v1/fonts/..%2Fpre.js", "/_frame/v1/fonts/..%2Fframe.css?a.woff2", "/_frame/v1/fonts/a.woff2/../../pre.js?v=abc"]) {
    const answer = await raw(target, cookie);
    assert.deepEqual([answer.status, answer.open], [200, null], target);
  }
  // And a traversal that ends in a font is that font, with it.
  assert.deepEqual(Object.values(await raw("/_frame/v1/fonts/x/../a.woff2")).slice(0, 2), [200, "*"]);
});
