// The semantics of the frame's pages (B4): what a screen reader gets from the built documents and
// from the rail the frame fills. Headings, landmarks, titles and what is announced.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import { sheetTitle } from "../src/render-frame-sheets.mjs";
import PAGES from "../public/_frame/v1/pages.js";

const text = (html) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
// Every index.html under next/, as the build wrote it.
async function pagesOf(dist) {
  const found = [];
  for (const entry of await readdir(join(dist, "next"), { recursive: true })) if (entry.endsWith("index.html")) found.push(["/next/" + entry.slice(0, -"index.html".length), await readFile(join(dist, "next", entry), "utf8")]);
  return found.sort(([a], [b]) => a.localeCompare(b));
}

test("each page under /next/: one h1, levels with no jumps, one main, a language and a title of its own «Página · marca»", async (t) => {
  const dist = await tempDir(t, "frame-semantics-");
  await build(dist);
  const pages = await pagesOf(dist);
  assert.deepEqual(Object.values(PAGES).filter((address) => !pages.some(([at]) => at === address)), [PAGES.noticias, PAGES.incidencias], "all those of pages.js are there, except the ones that lead to Ayuda");
  const titles = new Map();
  for (const [address, html] of pages) {
    assert.match(html, /<html[^>]*\slang="es"/, address);
    // What waits in a <template> is read in the panel of its page, under the title of the panel, which is an h2.
    const levels = [...html.replaceAll(/<template\b[^>]*>/g, "<h2>Panel</h2>").matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => [Number(m[1]), text(m[2])]);
    assert.equal(levels.filter(([level]) => level === 1).length, 1, `${address}: one h1`);
    assert.equal(levels[0][0], 1, `${address}: the first heading is the h1`);
    levels.reduce((before, [level, name]) => { assert.ok(level <= before + 1, `${address}: from h${before} to h${level} in «${name}»`); return level; }, 0);
    assert.equal(html.split(/<main\b/).length - 1, 1, `${address}: one main`);
    // A heading's name is its title: links go beside it, never inside it next to other text (Inicio's blocks). A
    // heading that is one link as a whole (the title of an item) is that link's name.
    for (const [heading] of html.matchAll(/<h([1-6])\b[^>]*>[\s\S]*?<\/h\1>/g))
      if (!/^<h[1-6]\b[^>]*>\s*<a\b[^>]*>(?:(?!<a\b)[\s\S])*<\/a>\s*<\/h[1-6]>$/.test(heading)) assert.doesNotMatch(heading, /<a\b/, `${address}: ${heading.slice(0, 120)}`);
    const title = /<title>([\s\S]*?)<\/title>/.exec(html)[1];
    assert.match(title, /^[^·]+ · OikSys$/, `${address}: ${title}`);
    assert.ok(!titles.has(title), `${address} y ${titles.get(title)} share the title «${title}»`);
    titles.set(title, address);
    // Every table has a name of its own (its caption or the heading above it), and so has the box that scrolls it,
    // which is a group: a region would repeat its section's name in the list of landmarks.
    for (const [table] of html.matchAll(/<table\b[^>]*>(?:\s*<caption)?/g)) assert.match(table, /aria-labelledby="[^"]+"|aria-label="[^"]+"|<caption$/, `${address}: ${table}`);
    for (const [wrap] of html.matchAll(/<div class="ok-table-wrap"[^>]*>/g)) assert.match(wrap, /tabindex="0" role="group" aria-labelledby="[^"]+"/, `${address}: ${wrap}`);
    // No reference to an id the document does not have.
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const [, attribute, list] of html.matchAll(/\s(aria-labelledby|aria-controls|aria-describedby)="([^"]+)"/g))
      for (const id of list.split(/\s+/)) assert.ok(ids.has(id) || id === "ok-g-help" || /^ok-g-|^ok-search-o-/.test(id), `${address}: ${attribute} names «${id}», which is not there`);
  }
});

test("the landmarks of the frame: the side bar, its navigation and the top bar, each with its name", async (t) => {
  const dist = await tempDir(t, "frame-semantics-");
  await build(dist);
  const html = await readFile(join(dist, "next/guias/index.html"), "utf8"), frame = JSON.parse(await readFile(join(dist, "_frame/v1/frame.json"), "utf8"));
  // A page of the portal: each navigation has a name of its own, so a list of landmarks never says the same thing twice.
  const names = [...html.matchAll(/<nav class="ok-(?:menu|bar)[^"]*" aria-label="([^"]+)">/g)].map((found) => found[1]);
  assert.deepEqual([names.length, new Set(names).size], [3, 3], names.join(", "));
  assert.match(html, /<header class="ok-band">/);
  assert.equal(html.match(/<main\b/g).length, 1);
  // The page of a module mounts the parts of frame.json.
  const chrome = frame.rail + frame.top;
  assert.match(chrome, /<aside class="ok-rail" id="ok-rail" aria-label="Barra de OikSys">/);
  assert.match(chrome, /<div data-ok-menu data-ok-plane="[^"]*" role="navigation" aria-label="Navegación de OikSys" aria-busy="true">/);
  assert.match(chrome, /<div class="ok-top" role="banner">/);
  assert.equal(chrome.split('aria-label="Navegación de OikSys"').length - 1, 1);
  // The foot is named by the script, only when it has links (below): the markup brings no empty landmark.
  assert.match(chrome, /<div data-ok-menu-foot><\/div>/);
  // Resultados: the report is not a live region around other live regions; what happens says itself, once.
  const results = await readFile(join(dist, "next/resultados/index.html"), "utf8"), report = await readFile(join(dist, "_frame/v1/report.js"), "utf8");
  assert.match(results, /<div class="ok-report" data-ok-report>/);
  assert.doesNotMatch(results, /data-ok-report[^>]*aria-live/);
  assert.equal(report.split('role: "status", text: t.ready').length - 1, 1);
  assert.ok(report.indexOf('role: "status", text: t.ready') < report.indexOf('el("h2", { class: "ok-h2" }, report.project_name'));
  assert.match(await readFile(join(dist, "_frame/v1/es.js"), "utf8"), /ready: "Informe cargado\."/);
  // «Cómo se conecta»: the map has its own heading, for who cannot see it, before the headings of its layers.
  const connections = await readFile(join(dist, "next/conexiones/index.html"), "utf8");
  // Its ownership table is named by the heading above it, «Quién es dueño de qué».
  const owner = /<h3 class="ok-item-title" id="(ok-c-where-\d+)">Quién es dueño de qué<\/h3>/.exec(connections)?.[1];
  assert.ok(owner);
  assert.ok(connections.includes(`<div class="ok-table-wrap" tabindex="0" role="group" aria-labelledby="${owner}"><table class="ok-table is-rows is-text" role="table" aria-labelledby="${owner}">`));
  assert.match(connections, /<section class="ok-section" aria-labelledby="ok-c-map">\n<h2 class="ok-sr" id="ok-c-map">Mapa de OikSys<\/h2>\n<figure class="ok-map">/);
});

test("the rail that shell.js fills: Ayuda names its list, and the foot is a navigation with a name only if it has links", async (t) => {
  const dist = await tempDir(t, "frame-semantics-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  const matrix = JSON.parse(await readFile(join(dist, "roles.json"), "utf8"));
  let run = 0;
  async function rail(user) {
    const copy = await tempDir(t, "frame-semantics-run-");
    await copyScripts(dist, copy);
    fakePage({ session: { user: { id: "1", display_name: "Ana", is_guest: false, ...user }, capabilities: {}, csrf_token: "c" } });
    // The role matrix of the build, not the one-entry matrix of the fake page: the foot needs its entry.
    const asked = globalThis.fetch;
    globalThis.fetch = (url, options) => (String(url) === "/roles.json" ? Promise.resolve({ ok: true, status: 200, json: async () => matrix }) : asked(url, options));
    Object.assign(globalThis.location, { pathname: "/next/noticias/", hash: "" });
    await import(pathToFileURL(join(copy, "_frame/v1/page.js")).href + "?run=" + ++run);
    for (let i = 0; i < 20; i++) await settled();
    const menu = document.querySelector("[data-ok-menu]"), foot = document.querySelector("[data-ok-menu-foot]");
    const help = all(menu, (node) => node.tagName === "DETAILS")[0], [summary] = all(help, (node) => node.tagName === "SUMMARY"), [list] = all(help, (node) => node.tagName === "UL");
    return { help: [all(summary, (node) => node.id === "ok-g-help").map((node) => node.textContent), list.getAttribute("aria-labelledby")],
      groups: all(menu, (node) => node.tagName === "UL").map((node) => node.getAttribute("aria-labelledby")),
      foot: [foot.getAttribute("role"), foot.getAttribute("aria-label"), all(foot, (node) => node.tagName === "A").map((node) => node.textContent)] };
  }
  const admin = await rail({ role: "admin", can_manage_roles: true });
  assert.deepEqual(admin.help, [["Ayuda"], "ok-g-help"]);
  // Every list of the menu but the first (Inicio, Plan del mes) is named by what stands above it.
  assert.deepEqual([admin.groups[0], admin.groups.at(-1), admin.groups.slice(1).every((id) => /^ok-g-[a-z]+$/.test(id))], [null, "ok-g-help", true]);
  assert.deepEqual(admin.foot, ["navigation", "Administración de OikSys", ["Administración"]]);
  const member = await rail({ role: "paid" });
  assert.deepEqual(member.foot, [null, null, []]);
  assert.deepEqual(member.help, [["Ayuda"], "ok-g-help"]);
});

test("the sheet of an application says that it is a sheet: its name alone is also the title of a page", () => {
  assert.equal(sheetTitle("Webs"), "Ficha de Webs · {marca}");
  assert.equal(sheetTitle("MCP de {marca}"), "Ficha de MCP de {marca} · {marca}");
  // The name goes in as it is, never as a pattern of replace().
  assert.equal(sheetTitle("$& y $1"), "Ficha de $& y $1 · {marca}");
});

test("what the scripts paint: tables with a name in a box that is a group, Plan del mes with no jump from h1 to h3 and a single notice when the read of the notices fails", async () => {
  const source = async (name) => readFile(new URL(`../public/_frame/v1/${name}`, import.meta.url), "utf8");
  const [homeScript, profile, report, plan] = await Promise.all(["inicio.js", "profile.js", "report.js", "plan.js"].map(source));
  // Inicio's clients table has its own name: its heading also holds the period and two links.
  // The box is tableBox of dom.js: a group with the table's name, a keyboard stop while it can scroll.
  assert.match(homeScript, /tableBox\(\{ "aria-label": t\.tableName \},\s*phoneRows\(el\("table", \{ class: "ok-table", "aria-label": t\.tableName \}/);
  assert.match(await source("dom.js"), /el\("div", \{ class: "ok-table-wrap", role: "group", \.\.\.attrs \}, table\)/);
  assert.doesNotMatch(homeScript, /"aria-labelledby": "ok-s-clients"/);
  assert.match(profile, /tableBox\(\{ "aria-labelledby": "ok-permissions-caption" \}, phoneRows\(el\("table", \{ class: "ok-table", "aria-labelledby": "ok-permissions-caption" \}/);
  assert.match(profile, /el\("caption", \{ id: "ok-permissions-caption", text: p\.tableTitle \}/);
  assert.ok(report.includes('el("div", { class: "ok-table-wrap", tabindex: "0", role: "group", "aria-label": caption },\n    el("table", { class: "ok-table is-dense" }, el("caption"'));
  for (const script of [homeScript, profile, report]) assert.doesNotMatch(script, /ok-table-wrap[^)]*role: "region"/);
  // Herramientas: the page has no heading between its title and the list of tools, so a tool's name is a second
  // level, like «Crea la tuya» under it: a third level there would skip one.
  const tools = await source("tools.js");
  assert.match(tools, /el\("h2", \{ class: "ok-item-title", text: tool\.title \}\)/);
  assert.doesNotMatch(tools, /el\("h[3-6]"/);
  // A board of the plan is a section of the page, right under its h1.
  assert.match(plan, /el\("h2", \{ class: "ok-h2", text: entry\.name \}\)/);
  // …and each piece is a heading under its board.
  assert.match(plan, /el\("h3", \{ class: "ok-item-title" \}, link\(row\.work_item/);
  assert.doesNotMatch(plan, /el\("h[4-6]"|el\("h3", \{ class: "ok-h2"/);
  // One reading feeds the whole strip of notices: when it fails, one line takes the place of the strip, so there is
  // one live region and never one per notice. The line can still be told not to announce itself (`said`).
  const notices = homeScript.slice(homeScript.indexOf("export function mountNotices("), homeScript.indexOf("export function mountQuick("));
  assert.match(notices, /if \(need\) return host\.replaceChildren\(planeLinkLine\(need\)\);/);
  assert.match(notices, /if \(block\.kind === "down"\) return host\.replaceChildren\(retryLine\(n\.down, load\)\);/);
  assert.equal(notices.match(/planeLinkLine\(|retryLine\(/g).length, 2);
  assert.doesNotMatch(notices, /role: "(status|alert)"|aria-live/);
  assert.match(await source("plane-link.js"), /export function planeLinkLine\(need, said = true\)[\s\S]*?role: said \? "status" : null/);
  assert.match(homeScript, /role: said \? "status" : null/);
});
