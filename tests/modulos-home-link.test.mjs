// A module's way back to Inicio when the shared bar cannot be loaded (oiksys-shell.v1, «Si la barra no llega a
// cargarse»; oiksys-app#850). The link is in the module's markup, hidden, and its own small script shows it only
// when /_shell/v1/shell.js does not load. The script runs here against a fake document.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Administración left this list with oiksys-app#1287: it is a page of the frame now (tests/modulos-frame-page.test.mjs).
const MODULES = ["anuncios"];
const file = (module, name) => new URL(`../modulos/${module}/web/${name}`, import.meta.url);
const SHELL = "https://oiksys.example/_shell/v1/shell.js";
// A document with the link (hidden, as the page serves it) and the tag of the bar's script, or without either.
const page = ({ link = true, script = true } = {}) => {
  const home = { hidden: true }, asked = [];
  const doc = { querySelector: (selector) => {
    asked.push(selector);
    if (selector === "[data-oiksys-home]") return link ? home : null;
    if (selector === 'script[src$="/_shell/v1/shell.js"]') return script ? { src: SHELL } : null;
    throw new Error("selector not expected: " + selector);
  } };
  return { doc, home };
};

test("el enlace a Inicio del módulo: oculto si la barra carga, a la vista solo si su script no llega", async (t) => {
  // Importing the file runs it once against the page: a page without the link, where it does nothing.
  globalThis.document = page({ link: false }).doc;
  t.after(() => { delete globalThis.document; });
  for (const module of MODULES) {
    const { watchShell } = await import(file(module, "home-link.js").href);
    // The bar's script loaded: the link stays hidden, and the address asked is the tag's, so nothing runs twice.
    const loaded = page(), urls = [];
    assert.equal(await watchShell(loaded.doc, async (url) => { urls.push(url); }), false);
    assert.deepEqual([loaded.home.hidden, urls], [true, [SHELL]]);
    // It did not load (the shell is down, the file is missing, its code throws): the link is shown.
    for (const failure of [new TypeError("Failed to fetch dynamically imported module"), new SyntaxError("x"), undefined]) {
      const failed = page();
      assert.equal(await watchShell(failed.doc, () => Promise.reject(failure)), true);
      assert.equal(failed.home.hidden, false);
    }
    // A page that does not link the bar's script at all has no bar to wait for: the link is shown, nothing is loaded.
    const bare = page({ script: false });
    assert.equal(await watchShell(bare.doc, () => { throw new Error("nothing to load"); }), true);
    assert.equal(bare.home.hidden, false);
    // A page without the link: nothing to do, and nothing is loaded.
    assert.equal(await watchShell(page({ link: false }).doc, () => { throw new Error("nothing to load"); }), false);
  }
});

test("cada módulo lleva el enlace en su marcado, oculto, y su propio script; el mismo en todos", async () => {
  const scripts = await Promise.all(MODULES.map((module) => readFile(file(module, "home-link.js"), "utf8")));
  assert.equal(new Set(scripts).size, 1, "home-link.js differs between modules");
  // Nothing of the shell is imported: the file must work when the shell is what fails.
  assert.doesNotMatch(scripts[0], /^import |from "/m);
  for (const module of MODULES) {
    const html = await readFile(file(module, "index.html"), "utf8");
    // The link is the first thing of the content, hidden in the markup (no flash while the bar loads), to Inicio.
    assert.match(html, /<div class="ox-app" data-oiksys-shell>\n<div class="ox-main">\n<p data-oiksys-home hidden><a href="\/">Volver a Inicio<\/a><\/p>\n<main /, module);
    assert.equal(html.split("data-oiksys-home").length, 2, module);
    // Its script is the module's own file, right after the bar's.
    assert.match(html, new RegExp(`<script type="module" src="/_shell/v1/shell\\.js"></script>\\n<script type="module" src="/${module}/home-link\\.js(?:\\?[^"]+)?"></script>\\n`), module);
    assert.doesNotMatch(html, /\sstyle=|<style|onerror=/, module);
    // Shown, it is in the content's column with a full touch target; the paragraph itself gets no `display`, which
    // would win over `hidden` and show the link with the bar in place.
    const css = await readFile(file(module, module === "anuncios" ? "muro.css" : "panel.css"), "utf8");
    assert.match(css, /^\[data-oiksys-home\] a \{[^}]*min-height: 2\.75rem;[^}]*\}$/m, module);
    for (const [, body] of css.matchAll(/\[data-oiksys-home\] \{([^}]*)\}/g)) assert.doesNotMatch(body, /display/, module);
    assert.match(css, /@media \(max-width: 720px\) \{[^@]*\[data-oiksys-home\] \{ padding-inline: 16px; \}/, module);
  }
});
