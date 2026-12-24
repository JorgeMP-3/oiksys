// The filter of Noticias (page.js) says how many items it leaves, in the status line the page brings
// (oiksys-app #952): the built script on a small page, and the markup newsPage() writes for it.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import { newsPage } from "../src/render-frame.mjs";
import T from "../public/_frame/v1/es.js";

test("newsPage: con filtro, una línea de estado vacía con sus palabras; sin filtro, ninguna", () => {
  const page = (items) => newsPage({ site: {}, lockup: "", news: { items }, apps: [{ id: "plane", name: "Plane" }] });
  const two = page([{ app: "plane", title: "A", date: "2026-11-02T10:00:00Z" }, { app: null, title: "B", date: "2026-11-01T10:00:00Z" }]);
  assert.match(two, /<\/header>\n<p class="ok-sr" role="status" data-ok-filter-status data-ok-one="\{n\} noticia" data-ok-many="\{n\} noticias"><\/p>\n<section/);
  assert.deepEqual(T.news.shown, ["{n} noticia", "{n} noticias"]);
  assert.doesNotMatch(page([{ app: "plane", title: "A", date: "2026-11-02T10:00:00Z" }]), /data-ok-filter-status/);
});

test("page.js: al pulsar un filtro, la línea de estado dice cuántas noticias quedan a la vista", async (t) => {
  const dist = await tempDir(t, "frame-news-dist-"), copy = await tempDir(t, "frame-news-");
  await build(dist, { marca: "OikSys" });
  await copyScripts(dist, copy);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  const page = fakePage({ session: { user: { id: "1", role: "paid", display_name: "Ana", is_guest: false }, capabilities: {}, csrf_token: "c" } });
  // The part of the page the filter works on: three items of two kinds in two months, the buttons and the status line.
  const item = (kind) => ({ dataset: { okKind: kind }, hidden: false });
  const items = [item("plane"), item("house"), item("plane")], months = [[items[0], items[1]], [items[2]]].map((list) => ({ hidden: false, querySelector: () => list.find((entry) => !entry.hidden) ?? null }));
  const buttons = ["all", "plane", "house", "crm"].map((value) => ({ dataset: { okFilterValue: value }, pressed: null, setAttribute(name, state) { if (name === "aria-pressed") this.pressed = state; } }));
  const status = { textContent: "", dataset: { okOne: "{n} noticia", okMany: "{n} noticias" } };
  let click;
  const filter = { addEventListener: (type, fn) => { if (type === "click") click = fn; }, querySelectorAll: () => buttons };
  const lists = { "[data-ok-filter]": [filter], "[data-ok-kind]": items, "[data-ok-filter-group]": months };
  const visible = () => items.filter((entry) => !entry.hidden);
  const all = document.querySelectorAll.bind(document), one = document.querySelector?.bind(document);
  document.querySelectorAll = (selector) => (selector === "[data-ok-kind]:not([hidden])" ? visible() : lists[selector] ?? all(selector));
  document.querySelector = (selector) => (selector === "[data-ok-filter-status]" ? status : one(selector));
  await import(pathToFileURL(join(copy, "_frame/v1/page.js")).href);
  for (let i = 0; i < 20; i++) await settled();
  assert.equal(typeof click, "function", "el filtro se enchufa con sesión");
  assert.equal(status.textContent, "", "nada se dice hasta que se pulsa");
  const press = (value) => { click({ target: { closest: () => buttons.find((button) => button.dataset.okFilterValue === value) } }); return [status.textContent, visible().length, months.map((month) => month.hidden)]; };
  assert.deepEqual(press("plane"), ["2 noticias", 2, [false, false]]);
  assert.deepEqual(press("house"), ["1 noticia", 1, [false, true]]);
  assert.deepEqual(press("crm"), ["0 noticias", 0, [true, true]]);
  assert.deepEqual(press("all"), ["3 noticias", 3, [false, false]]);
  assert.deepEqual(buttons.map((button) => button.pressed), ["true", "false", "false", "false"]);
  // A click that is not on a button says nothing new.
  status.textContent = "antes";
  click({ target: { closest: () => null } });
  assert.equal(status.textContent, "antes");
  // The chosen kind is a step of the history (`?tipo=`), «Todas» the bare address; the same kind again writes nothing.
  const pushed = [];
  globalThis.history = { pushState: (_state, _title, url) => { pushed.push(url); location.search = url.includes("?") ? url.slice(url.indexOf("?")) : ""; } };
  t.after(() => { delete globalThis.history; });
  for (const value of ["plane", "plane", "house", "all"]) press(value);
  assert.deepEqual(pushed, ["/next/?tipo=plane", "/next/?tipo=house", "/next/"]);
  // Back: the address says which kind is shown, and a kind the page does not offer is «Todas».
  location.search = "?tipo=plane";
  page.window.popstate();
  assert.deepEqual([visible().length, buttons.map((button) => button.pressed)], [2, ["false", "true", "false", "false"]]);
  location.search = "?tipo=nada";
  page.window.popstate();
  assert.deepEqual([visible().length, buttons[0].pressed], [3, "true"]);
  assert.equal(pushed.length, 3, "volver no escribe en el historial");
  // Safari 16 and earlier have no URLSearchParams.size: the address is built from the query's text.
  assert.doesNotMatch(await readFile(join(copy, "_frame/v1/page.js"), "utf8"), /\.size\b/);
  // A copied address opens filtered: the script, run again on that address, shows the kind before any click.
  location.search = "?tipo=house";
  await import(`${pathToFileURL(join(copy, "_frame/v1/page.js")).href}?again`);
  for (let i = 0; i < 20; i++) await settled();
  assert.deepEqual([visible().length, buttons[2].pressed, status.textContent], [1, "true", "1 noticia"]);
});
