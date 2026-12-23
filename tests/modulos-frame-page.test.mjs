// A module's page in the OikSys frame («A page of a module», docs/contracts/oiksys-frame-v1.md; oiksys-app#1287).
// Every module whose `web/index.html` links the frame's mount.js is held here: the links and their order, the host,
// nothing of the v1 look left in what it serves, no token of its own under the frame's prefix, and every token it
// reads defined by the frame. The modules are found, not listed, so a module that moves to the frame is covered by
// moving. Its way back to Inicio when the frame's script does not arrive runs here against a fake document.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../modulos/", import.meta.url);
const tokens = new Set((await readFile(new URL("../public/_frame/v1/tokens.css", import.meta.url), "utf8")).match(/--ok-[a-z0-9-]+(?=\s*:)/g));
const modules = [];
for (const name of await readdir(root)) {
  const html = await readFile(new URL(`${name}/web/index.html`, root), "utf8").catch(() => null);
  if (html?.includes('src="/_frame/v1/mount.js"')) modules.push({ name, html, web: new URL(`${name}/web/`, root) });
}
const served = async ({ web }) => Promise.all((await readdir(web)).filter((f) => /\.(html|css|js)$/.test(f)).map(async (f) => [f, await readFile(new URL(f, web), "utf8")]));

// The same file in every branch that moves a module (they do not stack): it names none, and holds whichever it finds.
test("some module is a page of the frame", () => assert.ok(modules.length > 0));

test("a module's page links the frame in the contract's order and keeps only marca.js of the v1 shell", () => {
  for (const { name, html } of modules) {
    const head = html.slice(0, html.indexOf("</head>")).replace(/(\/frame-link\.js)\?v=[\w-]+(?=")/g, "$1");
    const at = (text) => { const i = head.indexOf(text); assert.notEqual(i, -1, `${name}: ${text}`); return i; };
    const order = ['<script src="/_frame/v1/pre.js"></script>', '<link rel="stylesheet" href="/_frame/v1/tokens.css">', '<link rel="stylesheet" href="/_frame/v1/frame.css">',
      `<link rel="stylesheet" href="/${name}/`, '<script src="/_shell/v1/marca.js"></script>', '<script type="module" src="/_frame/v1/mount.js"></script>',
      `<script type="module" src="/${name}/frame-link.js"></script>`].map(at);
    assert.deepEqual(order, [...order].sort((a, b) => a - b), `${name}: order of the frame's links`);
    // The module's own sheets come after the frame's, and its scripts after the visible name and the frame.
    assert.ok(head.indexOf(`href="/${name}/`) > order[2] && head.lastIndexOf(`<script type="module" src="/${name}/`) > order[5], name);
    assert.deepEqual(html.match(/\/_shell\/v1\/[a-z.-]+/g).filter((path) => path !== "/_shell/v1/marca.js"), [], `${name}: only marca.js of the v1 shell`);
    // One host, on the page's own content; the way back, hidden in the markup, before it.
    assert.match(html, /<body class="ok">\n<p data-frame-home hidden><a class="ok-link" href="\/">Volver a Inicio<\/a><\/p>\n<(main|div) [^>]*data-ok-frame[ >]/, name);
    assert.equal(html.split("data-ok-frame").length, 2, `${name}: one host`);
    assert.doesNotMatch(html, /data-oiksys-(shell|module|home)|\sstyle=|<style|onerror=/, name);
  }
});

test("nothing of the v1 look in what a module serves, no --ok-* of its own, and every --ok-* it reads is the frame's", async () => {
  for (const module of modules) for (const [file, text] of await served(module)) {
    const at = `${module.name}/${file}`;
    assert.deepEqual(text.match(/(?<![a-z])ox-[a-z]|--(ox|nx)-[a-z]/g) ?? [], [], `${at}: v1 classes or tokens`);
    // A colour comes from a token: no literal of the old palette. (`#123` in a comment is an issue, hence six digits or a function.)
    if (file.endsWith(".css")) assert.deepEqual(text.match(/#[0-9a-f]{6}\b|\b(rgb|hsl)a?\(/gi) ?? [], [], `${at}: literal colours`);
    assert.deepEqual(text.match(/--ok-[a-z0-9-]+\s*:|setProperty\(\s*["'`]--ok-/g) ?? [], [], `${at}: defines a token of the frame`);
    const unknown = [...new Set(text.match(/--ok-[a-z0-9-]+/g) ?? [])].filter((token) => !tokens.has(token));
    assert.deepEqual(unknown, [], `${at}: tokens the frame does not define`);
  }
});

test("the way back to Inicio: hidden while the frame's script loads, shown only if it does not arrive; the same file in every module", async (t) => {
  const MOUNT = "https://oiksys.example/_frame/v1/mount.js";
  const page = ({ link = true, script = true } = {}) => {
    const home = { hidden: true };
    return { home, doc: { querySelector: (selector) => {
      if (selector === "[data-frame-home]") return link ? home : null;
      if (selector === 'script[src$="/_frame/v1/mount.js"]') return script ? { src: MOUNT } : null;
      throw new Error("selector not expected: " + selector);
    } } };
  };
  // Importing the file runs it once against the page: a page without the link, where it does nothing.
  globalThis.document = page({ link: false }).doc;
  t.after(() => { delete globalThis.document; });
  const sources = new Set();
  for (const { name, web } of modules) {
    const source = await readFile(new URL("frame-link.js", web), "utf8");
    sources.add(source);
    // Nothing of the frame is imported: the file must work when the frame is what fails.
    assert.doesNotMatch(source, /^import |from "/m, name);
    const { watchFrame } = await import(new URL("frame-link.js", web).href);
    const loaded = page(), urls = [];
    assert.equal(await watchFrame(loaded.doc, async (url) => { urls.push(url); }), false);
    assert.deepEqual([loaded.home.hidden, urls], [true, [MOUNT]], `${name}: asks for the tag's own address, once`);
    for (const failure of [new TypeError("Failed to fetch dynamically imported module"), new SyntaxError("x"), undefined]) {
      const failed = page();
      assert.equal(await watchFrame(failed.doc, () => Promise.reject(failure)), true);
      assert.equal(failed.home.hidden, false, name);
    }
    const bare = page({ script: false });
    assert.equal(await watchFrame(bare.doc, () => { throw new Error("nothing to load"); }), true);
    assert.equal(bare.home.hidden, false, name);
    assert.equal(await watchFrame(page({ link: false }).doc, () => { throw new Error("nothing to load"); }), false);
  }
  assert.equal(sources.size, 1, "frame-link.js differs between modules");
});
