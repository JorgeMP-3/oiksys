// What surrounds every page (oiksys-frame.v1): the person in the rail and in the bar, what shows only where something is
// on, the menu that cannot be read and the module that does not answer.
import assert from "node:assert/strict";
import { cp } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { frameChrome, frameManifest } from "../src/render-frame.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";

test("the person is at the end of the bar, on the frame's pages and on a module's", () => {
  const site = { installation: { name: "Empresa Ejemplo" } }, { top } = frameChrome({ site, lockup: "<svg></svg>" });
  // A link to Mi perfil that says so to a screen reader. frame.json, which a module's page asks for, has the same bar.
  assert.match(top, /<a class="ok-top-me" href="\/next\/perfil\/" title="Mi perfil" data-ok-top-me><span class="ok-avatar" aria-hidden="true" data-ok-top-initials><\/span><span class="ok-sr">Mi perfil<\/span><\/a>\n<\/div>$/);
  assert.equal(top.split("data-ok-top-me").length, 2);
  assert.equal(frameManifest({ site, lockup: "<svg></svg>" }).top, top);
});

test("the initials of the person, what depends on a setting and the menu that cannot be read", async (t) => {
  const dist = await tempDir(t, "frame-chrome-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  async function started(session, options) {
    const copy = await tempDir(t, "frame-chrome-");
    await cp(join(dist, "_frame/v1"), join(copy, "v1"), { recursive: true, filter: (source) => !/\.(woff2?|css|svg|json)$/.test(source) });
    const page = fakePage(options);
    const shell = await import(pathToFileURL(join(copy, "v1/shell.js")).href);
    assert.ok(await shell.startFrame({ session: { user: { id: "1", role: "paid", display_name: "Ana Paid", is_guest: false }, capabilities: {}, ...session } }));
    await settled();
    return page;
  }
  // The person's initials go to the rail and to the bar; in Mi perfil both links are the current page.
  const person = (page) => ["[data-ok-initials]", "[data-ok-top-initials]", "[data-ok-me]", "[data-ok-top-me]"].map((selector) => { const node = page.parts.get(selector); return node ? node.textContent || node.getAttribute("aria-current") : undefined; });
  assert.deepEqual(person(await started({})), ["AP", "AP", undefined, undefined]);
  {
    const copy = await tempDir(t, "frame-chrome-");
    await cp(join(dist, "_frame/v1"), join(copy, "v1"), { recursive: true, filter: (source) => !/\.(woff2?|css|svg|json)$/.test(source) });
    const page = fakePage();
    document.body.dataset.okCurrent = "perfil";
    const shell = await import(pathToFileURL(join(copy, "v1/shell.js")).href);
    assert.ok(await shell.startFrame({ session: { user: { id: "1", role: "paid", display_name: "ana maría paid", is_guest: false }, capabilities: {} } }));
    await settled();
    assert.deepEqual(person(page), ["AM", "AM", "page", "page"]);
  }
  // What a page says only where something is on (the written guide's rows about the search box and Mi vista) is
  // shown by the same signal the frame itself uses, and only by `true`.
  const rows = async (session) => { const { when } = await started(session); return [when.search[0].hidden, when.views[0].hidden]; };
  assert.deepEqual(await rows({}), [true, true]);
  assert.deepEqual(await rows({ search: true }), [false, true]);
  assert.deepEqual(await rows({ views: true }), [true, false]);
  assert.deepEqual(await rows({ search: true, views: true }), [false, false]);
  assert.deepEqual(await rows({ search: "true", views: 1 }), [true, true]);
  // The menu that cannot be read: it says so, with the retry.
  const menuDown = async (session) => {
    const [state] = (await started(session, { rolesDown: true })).parts.get("[data-ok-menu]").children;
    return state.children.map((child) => [child.tagName, child.textContent, child.getAttribute("href")]);
  };
  const said = ["P", ES.frame.menuDown, null], retry = ["BUTTON", ES.frame.retry, null];
  assert.deepEqual(await menuDown({}), [said, retry]);
});

test("in a page of a module: its entry is the open one, and a module that does not answer is said beside its name", async (t) => {
  const dist = await tempDir(t, "frame-health-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  const sections = [["home", "ready"], ["ads", "module"], ["boards", "module"], ["crm", "module"], ["help", "module"], ["results", "module"], ["administration", "module"]].map(([id, status]) => ({ id, label: id, group: "general", status,
    ...(status === "module" ? { href: `/${id}/`, ...(id === "help" ? {} : { health: `/api/${id}/salud` }) } : {}) }));
  const matrix = { version: 1, roles: [{ id: "paid", label: "Paid", access: Object.fromEntries(sections.map(({ id }) => [id, "full"])) }], sections };
  const copy = await tempDir(t, "frame-health-");
  await cp(join(dist, "_frame/v1"), join(copy, "v1"), { recursive: true, filter: (source) => !/\.(woff2?|css|svg|json)$/.test(source) });
  const page = fakePage({ matrix });
  // The page of a module that does not say which one it is.
  delete document.body.dataset.okCurrent;
  location.pathname = "/crm/clientes/";
  const shell = await import(pathToFileURL(join(copy, "v1/shell.js")).href);
  assert.ok(await shell.startFrame({ session: { user: { id: "1", role: "paid", display_name: "Ana Paid", is_guest: false, can_manage_roles: true }, capabilities: {} } }));
  await shell.menuReady; await settled();
  const entries = () => ["[data-ok-menu]", "[data-ok-menu-foot]"].flatMap((selector) => all(page.parts.get(selector), (node) => node.tagName === "A"));
  assert.deepEqual(entries().filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.getAttribute("href")), ["/crm/"]);
  // Each module with a health is asked once, with the person's session, and never one that gives none.
  const asked = page.asked.filter(({ url }) => url.endsWith("/salud"));
  assert.deepEqual(asked.map(({ url }) => url).sort(), ["administration", "ads", "boards", "crm", "results"].map((id) => `/api/${id}/salud`));
  const of = (id) => asked.find(({ url }) => url === `/api/${id}/salud`);
  of("ads").answer(503, {}); of("boards").fail(); of("crm").answer(403, {}); of("results").answer(404, {}); of("administration").answer(200, {});
  await settled();
  // A refusal is not being down, and neither is a module that opens and has nothing at that address.
  const said = () => Object.fromEntries(entries().filter((a) => sections.some(({ id }) => a.getAttribute("href") === `/${id}/`)).map((a) => [a.getAttribute("href"), a.children.filter((child) => child.tagName === "SMALL").map((child) => child.textContent)]));
  const expected = { "/ads/": [ES.frame.entryDown], "/boards/": [ES.frame.entryDown], "/crm/": [], "/help/": [], "/results/": [], "/administration/": [] };
  assert.deepEqual(said(), expected);
  // The menu drawn again (a view that changes) says the same without asking again.
  await shell.applyView(null); await settled();
  assert.deepEqual(said(), expected);
  assert.equal(page.asked.filter(({ url }) => url.endsWith("/salud")).length, 5);
});
