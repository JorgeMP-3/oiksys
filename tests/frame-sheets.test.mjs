// The sheets of the applications and the written guides as pages of the new frame (#950, src/render-frame-sheets.mjs):
// documents of the frame at the same addresses under /next/, with today's words and links that stay in the frame.
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { bff, ANA } from "../test-support/herramientas.mjs";
import PAGES from "../public/_frame/v1/pages.js";

const mainOf = (html) => html.slice(html.search(/<main\b/), html.indexOf("</main>"));
const hrefs = (html) => [...new Set([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]))];
const words = (html) => html.replace(/<\/?(?:em|b|i|code)\b[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
// Every block of text of a page (heading, paragraph, item of a list, link, term, label), as it reads; what today's page
// joins in one line with « › » or « · » (the crumbs, the tagline and the host) are parts of their own.
const blocks = (html) => [...html.matchAll(/<(h[1-6]|p|li|a|dt|dd|span)\b[^>]*>([\s\S]*?)<\/\1>/g)].flatMap((m) => words(m[2]).split(/ [›·] /)).filter(Boolean);
const SHEETS = Object.entries(PAGES).filter(([key]) => /^(app|guia)-/.test(key));
// What today's page shows and the frame's does not, on purpose: the button that only leads back to the sheet itself,
// and the label above the mobile guide's title (its way back to Guías says what it is now).
// And what the frame says in its own words because the thing itself changed (REWORDED: today's block → the frame's):
// with the frame as the default the installed app opens Inicio, not today's /movil/, and is installed from any page.
const REWORDED = { "/next/guias/movil/": [
  ["Queda como una app más, con su icono. Al abrirla ves tus avisos, tus notificaciones de Plane y el resumen de un cliente. Se instala en un minuto y no pasa por ninguna tienda.",
    "Queda como una app más, con su icono. Al abrirla tienes {marca} entero, con el mismo menú y el mismo Inicio que en el ordenador. Se instala en un minuto y no pasa por ninguna tienda."],
  ["Abre Safari y entra en oiksys.example/movil/ con tu cuenta.", "Abre Safari y entra en oiksys.example con tu cuenta."],
  ["Abre Chrome y entra en oiksys.example/movil/ con tu cuenta.", "Abre Chrome y entra en oiksys.example con tu cuenta."],
] };
const DROPPED = { "/next/apps/crm/": ["Ver estado"], "/next/guias/movil/": ["En el móvil"] };

test("cada ficha de aplicación y cada guía escrita es una página del marco, con las palabras de hoy", async (t) => {
  const on = await bff(t, { construir: true, newFrame: true }), off = await bff(t, { construir: true });
  const cookie = await on.sesion(ANA);
  // Every sheet and written guide the build writes for today's shell is in pages.js, and nothing else is.
  const today = [...(await readdir(join(on.dist, "apps"))).map((id) => `/next/apps/${id}/`), "/next/guias/webs/", "/next/guias/movil/"].sort();
  assert.deepEqual(SHEETS.map(([, address]) => address).sort(), today);
  assert.equal(SHEETS.length, 11);
  const map = await (await on.pedir(PAGES.conexiones, cookie)).text();

  for (const [key, address] of SHEETS) {
    assert.equal((await off.pedir(address, await off.sesion(ANA))).status, 404, `${address}: con el marco apagado no existe`);
    const noSession = await on.pedir(address, undefined, { redirect: "manual" });
    assert.deepEqual([noSession.status, noSession.headers.get("location")], [302, "/next/?" + new URLSearchParams({ next: address })]);
    const served = await on.pedir(address, cookie), html = await served.text();
    assert.equal(served.status, 200, address);
    const canonical = await (await on.pedir(address.slice("/next".length), cookie)).text(), main = mainOf(html), before = mainOf(canonical);

    // A document of the frame: its rail and top bar, its menu entry, its <main>; nothing of the v1 shell or the bridge.
    const current = key.startsWith("app-") ? "aplicaciones" : "guias";
    assert.match(html, new RegExp(`<body class="ok ok-work" data-ok-issues="[01]" data-ok-current="${current}">\\n<div class="ok-app">\\n<aside class="ok-rail"`), address);
    assert.ok(main.startsWith('<main class="ok-sheet" id="ok-main" tabindex="-1">'), address);
    assert.deepEqual([...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]), ["/_frame/v1/pre.js", "/_frame/v1/page.js"], address);
    assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map((m) => m[1]), ["/_frame/v1/tokens.css", "/_frame/v1/frame.css"], address);
    assert.doesNotMatch(html, /data-oiksys-shell|class="ox-|\/_shell\/|\sstyle=|<style|\son[a-z]+=|\{marca\}|\{MARCA\}/i, address);
    // The title of before: «Ficha de <name>» for a sheet, the guide's own for a guide.
    const [, own] = /<title>(.*?) · Empresa Ejemplo [A-Z]+<\/title>/.exec(canonical), marca = /<title>.* · (\S+)<\/title>/.exec(html)[1];
    assert.equal(/<title>(.*?)<\/title>/.exec(html)[1], `${key.startsWith("app-") ? `Ficha de ${own}` : own} · ${marca}`, address);
    // The way back to Aplicaciones or Guías, and the page's name.
    assert.match(main, new RegExp(`<ol class="ok-crumbs"><li><a href="${PAGES[current]}">${current === "guias" ? "Guías" : "Aplicaciones"}</a></li><li aria-current="page">[^<]+</li></ol>`), address);

    // Today's words, block by block: nothing rewritten, nothing lost but what is dropped on purpose.
    const text = words(main), lost = [...new Set(blocks(before))].filter((block) => !text.includes(block));
    const reworded = REWORDED[address] ?? [];
    assert.deepEqual(lost, [...(DROPPED[address] ?? []), ...reworded.map(([was]) => was)], address);
    // The name is the build's ({marca}): either, as it is written.
    for (const [, now] of reworded) assert.match(text, new RegExp(now.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace("\\{marca\\}", "(?:OikSys|Nexo)")), address);

    // Every link stays in the frame: none to a page of today that lives in it, none to the page itself.
    for (const href of hrefs(main)) {
      assert.doesNotMatch(href, /^\/(?:aplicaciones|guias|shell|conexiones|conectar|apps)\/|^\/#|^https:\/\/[^/]+\/apps\//, `${address}: ${href} lleva al marco de siempre`);
      assert.notEqual(href, address, `${address}: se enlaza a sí misma`);
    }
    // The map link of a sheet goes to its application on «Cómo se conecta», which is there.
    if (key.startsWith("app-")) {
      const id = key.slice("app-".length);
      assert.ok(hrefs(main).includes(`${PAGES.conexiones}#app-${id}`), address);
      assert.ok(map.includes(` id="app-${id}"`), `${PAGES.conexiones} no tiene app-${id}`);
    }
  }
});

test("los botones de una ficha y de una guía llevan a las páginas del marco", async (t) => {
  const f = await bff(t, { construir: true, newFrame: true }), cookie = await f.sesion(ANA);
  const main = async (address) => mainOf(await (await f.pedir(address, cookie)).text());
  const buttons = (html) => [...html.matchAll(/<a class="ok-btn[^"]*" href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
  // CRM opens only its sheet: no button at all. The MCP's is its guide in the frame; Correo's adds the AI guide.
  assert.deepEqual(buttons(await main(PAGES["app-crm"])), []);
  assert.deepEqual(buttons(await main(PAGES["app-mcp"])), [[PAGES["conectar-plane"], "Ver la guía"]]);
  assert.deepEqual(buttons(await main(PAGES["app-correo"])).map(([href, name]) => [href.startsWith("https://") ? "https" : href, name]), [["https", "Abrir"], [PAGES["conectar-correo"], "Guía para Claude y ChatGPT"]]);
  assert.deepEqual(buttons(await main(PAGES["app-webs"])), [[PAGES.webs, "Abrir Webs"]]);
  assert.deepEqual(buttons(await main(PAGES["app-anuncios"])), [["/anuncios/", "Abrir"]]);
  // The video of Plane in Guías, from its sheet.
  assert.ok((await main(PAGES["app-plane"])).includes(`<a class="ok-link" href="${PAGES.guias}#v-plane">`));
  // Administrar Webs opens the administration of Webs in the frame; the mobile guide, the installed app's address.
  assert.deepEqual(buttons(await main(PAGES["guia-webs"])), [[`${PAGES.webs}?webs=admin`, "Abrir Administrar Webs"]]);
  assert.deepEqual(buttons(await main(PAGES["guia-movil"])).map(([href]) => href), ["/movil/"]);
});

test("Aplicaciones y Guías del marco enlazan las fichas y las guías del marco, Webs e Incidencias", async (t) => {
  const f = await bff(t, { construir: true, newFrame: true }), cookie = await f.sesion(ANA);
  const apps = hrefs(mainOf(await (await f.pedir(PAGES.aplicaciones, cookie)).text()));
  for (const [key, address] of SHEETS.filter(([key]) => key.startsWith("app-"))) assert.ok(apps.includes(address), key);
  assert.ok(apps.includes(PAGES.webs) && apps.includes(PAGES.incidencias));
  assert.deepEqual(apps.filter((href) => /^\/(?:apps|shell|incidencias|guias|aplicaciones)\//.test(href)), [], "ningún enlace a una página del marco de siempre");
  const guides = hrefs(mainOf(await (await f.pedir(PAGES.guias, cookie)).text()));
  assert.ok(guides.includes(PAGES["guia-webs"]) && guides.includes(PAGES["guia-movil"]));
  assert.deepEqual(guides.filter((href) => /^\/guias\/(?!video|videos\.json)/.test(href)), []);
});
