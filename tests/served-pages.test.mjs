// What the build really serves. Other tests draw a page or load a script by themselves, and would still pass if no page
// used it: here the pages are the files of the build, and each script is followed from the page that asks for it.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import PAGES from "../public/_frame/v1/pages.js";

// The Inicio, the Clientes and the pages that are now in Ayuda, which no page serves any more. They leave in the cleaning, the
// last step of docs/interface-plan.md, with the tests that look at them: what those check is on no screen. Nothing is
// added here: a page or a script that stops being used goes away with the change that stops using it.
const RETIRED = {
  scripts: ["apps-model.js", "apps.js", "client-notices.js", "frame.js", "guides.js", "inicio-view.js", "inicio.js", "issues.js", "local-home.js", "role-notice.js"],
  pages: ["render-frame-issues.mjs issuesPage", "render-frame.mjs clientsPage", "render-frame.mjs framePage", "render-frame.mjs guidesPage", "render-frame.mjs newsPage", "render-local.mjs localHomePage"],
  tests: ["frame-carried-over", "frame-clients", "frame-entry", "frame-first-day", "frame-home-batch", "frame-home-inbox", "frame-home-reception", "frame-issues-page", "frame-new-interface", "frame-plane-link", "home-panel"],
};
// Written by the build and asked for by nobody, from before the new interface.
const UNUSED = ["pre-run.js"];
// They name those files and look at none of them: this one, and the one that lists which names may be in Spanish.
const LISTS = ["served-pages.test.mjs", "english.test.mjs"];
const root = fileURLToPath(new URL("..", import.meta.url)), FRAME = "/_frame/v1/";
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"'?]+|\/[^"'?]+)(?:\?[^"']*)?["']/g;
const all = (text, pattern) => [...text.matchAll(pattern)].map((found) => found[1]);
const scripts = (html) => all(html, /<script[^>]*\ssrc="(\/[^"?]+)/g);
const unknown = (found, known) => found.filter((one) => !known.includes(one)).sort();
const files = async (folder, end) => (await readdir(folder)).filter((name) => name.endsWith(end)).sort();

/** Every script the pages of a build load, by itself or through another one. One that is not there is a failure. */
async function loaded(dist, pages) {
  // The other doors: the menu inside the page of an application, the service worker and the shell of before.
  const wait = [FRAME + "mount.js", FRAME + "bridge.js", "/sw.js", ...(await files(join(dist, "_shell/v1"), ".js")).map((name) => "/_shell/v1/" + name)], reached = new Set();
  for (const file of pages) {
    const html = await readFile(join(dist, file), "utf8");
    wait.push(...scripts(html));
    for (const style of all(html, /<link rel="stylesheet" href="(\/[^"?]+)/g)) await readFile(join(dist, style)).catch(() => assert.fail(`${file} asks for ${style}, which is not there`));
  }
  for (let path; (path = wait.pop());) {
    if (reached.has(path)) continue;
    reached.add(path);
    const source = await readFile(join(dist, path), "utf8").catch(() => assert.fail(`${path} is asked for and is not there`));
    for (const next of all(source, IMPORT)) wait.push(posix.resolve(posix.dirname(path), next));
  }
  return reached;
}

test("the pages of the build: what each one promises is in the file that is served, and every script is somebody's", async (t) => {
  const dist = await tempDir(t, "served-pages-"), workshop = await tempDir(t, "served-workshop-");
  // The workshop has no Plane, and its build is made in a process of its own: the installation is read when it starts.
  const [{ pages }, { stdout }] = await Promise.all([build(dist), promisify(execFile)(process.execPath, ["--input-type=module", "-e",
    `const { build } = await import("./src/build.mjs"); console.log(JSON.stringify((await build(process.argv[1])).pages));`, workshop], { cwd: root, env: { ...process.env, OIKSYS_INSTALLATION_DIR: join(root, "deploy/workshop") } })]);
  const served = [[dist, pages], [workshop, JSON.parse(stdout)]], page = (address, from = dist) => readFile(join(from, address, "index.html"), "utf8");

  await t.test("Inicio, Clientes and Menú completo are the ones of the new interface, with Plane and without it", async () => {
    for (const [from] of served) for (const [address, script, place] of [[PAGES.home, "home.js", "data-ok-home"], [PAGES.clients, "clients.js", "data-ok-clients"], [PAGES.all, "all.js", "data-ok-all-filter"]]) {
      const html = await page(address, from);
      assert.deepEqual(scripts(html), [FRAME + "pre.js", FRAME + script], address);
      for (const mark of [place, "<!--ok:menu-->", "<!--ok:foot-->", "<!--ok:tabs-->", "<!--ok:data-->", "data-ok-search", 'href="#ok-main"']) assert.ok(html.includes(mark), `${address}: ${mark}`);
      assert.equal(html.split("<h1").length, 2, `${address}: one heading`);
    }
  });

  await t.test("Administración and Mi perfil are the ones of the new interface too", async () => {
    for (const [from] of served) for (const [address, script, place] of [["/equipo/", "admin.js", "data-ok-admin"], [PAGES.perfil, "profile.js", "data-ok-profile"]]) {
      const html = await page(address, from);
      assert.deepEqual(scripts(html), [FRAME + "pre.js", FRAME + script], address);
      for (const mark of [place, "<!--ok:menu-->", "<!--ok:data-->", 'href="#ok-main"']) assert.ok(html.includes(mark), `${address}: ${mark}`);
      assert.equal(html.split("<h1").length, 2, `${address}: one heading`);
    }
    // Nothing of a company with Plane is written in the one that has none.
    assert.doesNotMatch(await page(PAGES.perfil, workshop), /https:|Plane/);
  });

  await t.test("what the Inicio of before had, and is now in another page, is there", async () => {
    const [studio, paid] = await Promise.all([page(PAGES.studio), page(PAGES.paid)]);
    assert.match(studio, /<a class="ok-btn is-sm" href="\?vista=equipo" data-ok-view="team">Mi organización<\/a>/);
    assert.match(studio, /data-ok-org-section hidden>/);
    // The three signals of Inicio lead to these lists.
    for (const list of ["ready", "alerts", "offer_alerts"]) assert.ok(paid.includes(`id="ok-b-${list}"`), list);
  });

  await t.test("every script and style that a page asks for is there, and there is none that nobody asks for", async () => {
    const reached = new Set();
    for (const [from, list] of served) for (const path of await loaded(from, list)) reached.add(path);
    const lost = (await files(join(dist, FRAME), ".js")).filter((name) => !reached.has(FRAME + name));
    assert.deepEqual(unknown(lost, [...RETIRED.scripts, ...UNUSED]), [], "a script that no page loads: load it, or take it out");
  });

  await t.test("the pages that are written and not served are known, and so are the tests that still look at them", async () => {
    const sources = new Map(await Promise.all((await files(join(root, "src"), ".mjs")).map(async (name) => [name, await readFile(join(root, "src", name), "utf8")]))), idle = [];
    for (const [file, text] of sources) for (const name of file.startsWith("render-") ? all(text, /^export (?:function|const) (\w+Page)\b/gm) : []) {
      const imported = [...sources.values()].some((other) => all(other, new RegExp(`import \\{([^}]+)\\} from "\\./${file.replace(".", "\\.")}"`, "g")).some((list) => new RegExp(`\\b${name}\\b`).test(list)));
      if (!imported && text.split(name + "(").length < 3) idle.push(`${file} ${name}`);
    }
    assert.deepEqual(unknown(idle, RETIRED.pages), []);
    const gone = new RegExp(`\\b(?:framePage|localHomePage)\\b|(?:public/|")_frame/v1/(?:${RETIRED.scripts.join("|")})"|\\bclientsPage\\b[^\\n]*"\\.\\./src/render-frame\\.mjs"`), looking = [];
    for (const name of await files(join(root, "tests"), ".test.mjs")) if (!LISTS.includes(name) && gone.test((await readFile(join(root, "tests", name), "utf8")).replace(/^\s*\/\/.*$/gm, ""))) looking.push(name.replace(".test.mjs", ""));
    assert.deepEqual(unknown(looking, RETIRED.tests), [], "a test about a page that is not served says nothing of the product");
  });
});
