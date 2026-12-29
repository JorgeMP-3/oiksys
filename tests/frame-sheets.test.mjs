// The sheets of the applications and the written guides (src/render-frame-sheets.mjs): a page for each application of
// the catalogue, with everything the catalogue says of it, and links that stay in the portal.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { bff, ANA } from "../test-support/tools.mjs";
import { INSTALLATION, installationText } from "../src/installation.mjs";
import { withNames } from "../src/product-name.mjs";
import { esc } from "../src/render.mjs";
import W from "../public/_frame/v1/es-work.js";
import PAGES from "../public/_frame/v1/pages.js";

const mainOf = (html) => html.slice(html.search(/<main\b/), html.indexOf("</main>"));
const hrefs = (html) => [...new Set([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]))];
const SHEETS = Object.entries(PAGES).filter(([key]) => /^(app|guia)-/.test(key));
const read = async (file) => JSON.parse(await readFile(new URL(`../content/${file}`, import.meta.url), "utf8"));
const catalogue = [...await read("apps.json"), await read("webs.json")], map = await readFile(new URL("../content/nexo-map.json", import.meta.url), "utf8");

test("every application of the catalogue and every written guide has its page, with all that the catalogue says", async (t) => {
  const f = await bff(t, { buildPages: true });
  const cookie = await f.signIn(ANA);
  assert.deepEqual(SHEETS.map(([key]) => key).sort(), [...catalogue.map((app) => `app-${app.id}`), "guia-webs", "guia-movil"].sort());
  assert.deepEqual((await readdir(join(f.dist, "next/apps"))).sort(), catalogue.map((app) => app.id).sort());
  const map = await (await f.request(PAGES.guias, cookie)).text();

  for (const [key, address] of SHEETS) {
    const noSession = await f.request(address, undefined, { redirect: "manual" });
    assert.deepEqual([noSession.status, noSession.headers.get("location")], [302, "/next/?" + new URLSearchParams({ next: address })]);
    const served = await f.request(address, cookie), html = await served.text(), main = mainOf(html);
    assert.equal(served.status, 200, address);
    // The usual address (/apps/<id>/, /guias/<id>/) leads here.
    const usual = await f.request(address.slice("/next".length), cookie, { redirect: "manual" });
    assert.deepEqual([usual.status, usual.headers.get("location")], [302, address]);

    // A document of the frame: its rail and top bar, its menu entry, its <main>; nothing of a module's page.
    const current = key.startsWith("app-") ? "aplicaciones" : "guias";
    assert.match(html, new RegExp(`<body class="ok ok-work" data-ok-issues="[01]" data-ok-current="${current}">\\n<div class="ok-frame">\\n<aside class="ok-side"`), address);
    assert.ok(main.startsWith('<main class="ok-sheet" id="ok-main" tabindex="-1">'), address);
    assert.deepEqual([...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]), ["/_frame/v1/pre.js", "/_frame/v1/page.js"], address);
    assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map((m) => m[1]), ["/_frame/v1/tokens.css", "/_frame/v1/frame.css", "/_frame/v1/work.css"], address);
    assert.doesNotMatch(html, /data-oiksys-shell|class="ox-|\/_shell\/|\sstyle=|<style|\son[a-z]+=|\{marca\}|\{MARCA\}/i, address);
    // The way back to the applications or to Guías, both in Ayuda, and the page's name.
    assert.match(main, new RegExp(`<ol class="ok-crumbs"><li><a href="${PAGES.guias}${current === "guias" ? "" : "\\?tipo=aplicaciones"}">${current === "guias" ? "Guías" : "Aplicaciones"}</a></li><li aria-current="page">[^<]+</li></ol>`), address);

    // Every link stays in the frame: none to a usual address of a page, none to the page itself.
    for (const href of hrefs(main)) {
      assert.doesNotMatch(href, /^\/(?:aplicaciones|guias|shell|conexiones|conectar|apps)\/|^\/#|^https:\/\/[^/]+\/apps\//, `${address}: ${href} is not the address of the page`);
      assert.notEqual(href, address, `${address}: it links to itself`);
    }
    if (!key.startsWith("app-")) continue;
    // What the catalogue says of the application, whole: nothing is left out of its sheet.
    const app = catalogue.find((entry) => `app-${entry.id}` === key), said = (text) => esc(installationText(withNames(text)));
    assert.equal(/<title>(.*?)<\/title>/.exec(html)[1], `Ficha de ${said(app.name)} · OikSys`, address);
    for (const text of [app.tagline, app.what, ...app.uses, ...app.steps, ...(app.connects ?? [])])
      assert.ok(main.includes(said(text)), `${address}: ${text}`);
    // The map link of a sheet goes to its application on «Cómo se conecta», in Ayuda, which is there and leads back.
    assert.ok(hrefs(main).includes(`${PAGES.guias}?abrir=conexiones#app-${app.id}`), address);
    const own = map.slice(map.indexOf(`<li id="app-${app.id}"`));
    assert.ok(own.startsWith(`<li id="app-${app.id}"`) && own.slice(0, own.indexOf("</dl>") + 200).includes(`href="${address}"`), `the map has no app-${app.id}`);
  }
});

// `connects` still tells what CRM will receive: the map calls it «Origen previsto de datos».
test("no sheet says whether its application is open or being tried: the menu of each person does", () => {
  for (const { id, connects, ...app } of catalogue) assert.doesNotMatch(JSON.stringify(app), /en pruebas|esté disponible|abrirse|Ver estado|próximamente/i, id);
  assert.doesNotMatch(map, /en pruebas|esté disponible|abrirse/i);
  // The name of the full list is the one of the menu.
  for (const id of ["anuncios", "crm", "tableros", "administracion"]) assert.ok(catalogue.find((app) => app.id === id).steps.at(-1).includes(`«${W.frame.all}»`), id);
});

test("the guide of the phone says what the installed application is and how it is installed on each phone", async (t) => {
  const f = await bff(t, { buildPages: true }), main = mainOf(await (await f.request(PAGES["guia-movil"], await f.signIn(ANA))).text());
  assert.match(main, /Al abrirla tienes OikSys entero, con el mismo menú y el mismo Inicio que en el ordenador\./);
  for (const browser of ["Safari", "Chrome"]) assert.ok(main.includes(`Abre <b>${browser}</b> y entra en <b>${INSTALLATION.host}</b> con tu cuenta.`), browser);
});

test("the buttons of a sheet and of a guide lead to the pages of the frame", async (t) => {
  const f = await bff(t, { buildPages: true }), cookie = await f.signIn(ANA);
  const main = async (address) => mainOf(await (await f.request(address, cookie)).text());
  const buttons = (html) => [...html.matchAll(/<a class="ok-btn[^"]*" href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
  // CRM opens as the menu opens it. The MCP's is its guide in the frame; Correo's adds the AI guide.
  assert.deepEqual(buttons(await main(PAGES["app-crm"])), [["/crm/", "Abrir"]]);
  assert.deepEqual(buttons(await main(PAGES["app-mcp"])), [[PAGES["conectar-plane"], "Ver la guía"]]);
  assert.deepEqual(buttons(await main(PAGES["app-correo"])).map(([href, name]) => [href.startsWith("https://") ? "https" : href, name]), [["https", "Abrir"], [PAGES["conectar-correo"], "Guía para Claude y ChatGPT"]]);
  assert.deepEqual(buttons(await main(PAGES["app-webs"])), [[PAGES.webs, "Abrir Webs"]]);
  assert.deepEqual(buttons(await main(PAGES["app-anuncios"])), [["/anuncios/", "Abrir"]]);
  // The video of Plane in Guías, from its sheet.
  assert.ok((await main(PAGES["app-plane"])).includes(`<a class="ok-link" href="${PAGES.guias}#v-plane">`));
  // Administrar Webs opens the administration of Webs in the frame; the mobile guide, the installed app's address.
  assert.deepEqual(buttons(await main(PAGES["guia-webs"])), [[`${PAGES.webs}?webs=admin`, "Abrir «Permisos y espacio»"]]);
  assert.deepEqual(buttons(await main(PAGES["guia-movil"])).map(([href]) => href), ["/movil/"]);
});

test("Aplicaciones and Guías link the sheets and the written guides, Webs and Incidencias", async (t) => {
  const f = await bff(t, { buildPages: true }), cookie = await f.signIn(ANA);
  const apps = hrefs(mainOf(await (await f.request(PAGES.aplicaciones, cookie)).text()));
  for (const [key, address] of SHEETS.filter(([key]) => key.startsWith("app-"))) assert.ok(apps.includes(address), key);
  assert.ok(apps.includes(PAGES.webs) && apps.includes(PAGES.incidencias));
  assert.deepEqual(apps.filter((href) => /^\/(?:apps|shell|incidencias|guias|aplicaciones)\//.test(href)), [], "no link to a usual address");
  // Ayuda is drawn by its script: the addresses of its guides are in the attribute it reads.
  const guides = JSON.parse(/data-ok-help="([^"]*)"/.exec(await (await f.request(PAGES.guias, cookie)).text())[1].replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&#39;", "'").replaceAll("&amp;", "&")).guides.flatMap((one) => one.href ?? []);
  assert.ok(guides.includes(PAGES["guia-webs"]) && guides.includes(PAGES.conectar));
  assert.deepEqual(guides.filter((href) => /^\/guias\/(?!video|videos\.json)/.test(href)), []);
});
