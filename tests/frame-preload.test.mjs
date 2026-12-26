// Every built frame document names, as <link rel="modulepreload">, exactly the modules its entry script imports
// statically, with the address each import carries: one missing is a round trip more, one extra is a
// download nobody asked for, and a different address is a second download of the same module.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import test from "node:test";
import { hashOf } from "../src/asset-hash.mjs";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const LINK = /<link rel="modulepreload" href="([^"]*)">/g;
const ENTRY = /<script type="module" src="(\/_frame\/v1\/[^"]+)"><\/script>/g;

// The test's own reading of a built module: its import declarations, without the build's helper. An import()
// has no `from` and does not start a line with `import "`.
function declared(source) {
  const found = [];
  // A minified library has its imports one after another in the same line.
  for (const statement of source.split(/;\s*\n|;(?=import\b)|\n(?=import\b|export\b)/)) {
    const from = /^\s*(?:import|export)\b[^"']*\bfrom\s*(['"])([^'"\n]+)\1/.exec(statement) ?? /^\s*import\s*(['"])([^'"\n]+)\1/.exec(statement);
    if (from) found.push(from[2]);
  }
  return found;
}

const resolve = (specifier, from) => posix.normalize(posix.join(posix.dirname(from.split("?")[0]), specifier));

async function graphOf(dist, entry) {
  const seen = new Set([entry]), queue = [entry];
  for (const address of queue) {
    for (const specifier of declared(await readFile(join(dist, address.split("?")[0]), "utf8"))) {
      const next = resolve(specifier, address);
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  return queue.slice(1);
}

test("every frame document preloads exactly the static graph of its entry script", async (t) => {
  const dist = await tempDir(t, "frame-preload-");
  await build(dist);
  const documents = (await readdir(dist, { recursive: true })).filter((file) => file.endsWith(".html")).sort();
  let framed = 0, preloading = 0;
  const verified = new Set();
  for (const file of documents) {
    const html = await readFile(join(dist, file), "utf8");
    const entries = [...html.matchAll(ENTRY)].map(([, src]) => src);
    const links = [...html.matchAll(LINK)].map(([, href]) => href);
    if (!entries.length) { assert.deepEqual(links, [], `${file} has no frame entry script and preloads nothing`); continue; }
    framed += 1;
    assert.equal(entries.length, 1, `${file} has one entry script`);
    const expected = await graphOf(dist, entries[0]);
    assert.deepEqual([...links].sort(), [...expected].sort(), `${file} preloads the graph of ${entries[0]}`);
    assert.equal(new Set(links).size, links.length, `${file} names no module twice`);
    assert.ok(!links.includes(entries[0]), `${file} does not preload the script it already asks for`);
    assert.ok(html.indexOf("modulepreload") < 0 || html.lastIndexOf("modulepreload") < html.indexOf(`src="${entries[0]}"`), `${file} names them before the entry script`);
    assert.ok(html.lastIndexOf("modulepreload") < html.indexOf("</head>"), `${file} names them in the head`);
    if (links.length) preloading += 1;
    const code = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css)(?:\?[^"]*)?)"/g)].map(([, href]) => href);
    for (const href of code) {
      if (verified.has(href)) continue;
      verified.add(href);
      const [name, version] = href.split("?v=");
      assert.equal(version, await hashOf(join(dist, name)), `${file} links current bytes for ${name}`);
    }
  }
  assert.ok(documents.some((file) => file.startsWith("next/")) && framed >= 15, `the build has frame documents (${framed})`);
  assert.ok(preloading >= 15, `and they preload (${preloading})`);

  // Inicio by name: what the chain is today, and what is left for when it is used.
  const home = [...(await readFile(join(dist, "next/index.html"), "utf8")).matchAll(LINK)].map(([, href]) => href);
  const named = (name) => home.filter((href) => href.split("?")[0] === name);
  for (const name of ["/_frame/v1/work-frame.js", "/_frame/v1/es-work.js", "/_frame/v1/pages.js", "/_frame/v1/dom.js", "/_frame/v1/home-model.js", "/_frame/v1/home-state.js", "/_frame/v1/home-view.js", "/_frame/v1/lib/lit-html.js"]) {
    assert.equal(named(name).length, 1, `«Inicio» preloads ${name}`);
    assert.match(named(name)[0], /\?v=[0-9a-f]{16}$/, `${name} carries its hash`);
  }
  for (const name of ["/_frame/v1/search.js", "/_frame/v1/search-model.js", "/_frame/v1/shell.js"])
    assert.deepEqual(named(name), [], `${name} is asked when it is used, not preloaded`);
  // The address is the import's own, character by character.
  const frame = await readFile(join(dist, "_frame/v1/work-frame.js"), "utf8");
  assert.ok(frame.includes(`from "./${named("/_frame/v1/es-work.js")[0].slice("/_frame/v1/".length)}"`), "the link of es-work.js is the address work-frame.js imports");
});
