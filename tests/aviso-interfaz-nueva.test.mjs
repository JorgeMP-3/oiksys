// The house notice of the new interface (docs/avisos/2026-11-16-interfaz-nueva.md) as Noticias will show it: the
// text is published as a GitHub release and read when the kit is built, so nothing checks it there. Here it is
// rendered by the page itself, and what it names and links is compared with the frame.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { INTERFACE_GUIDE } from "../src/frame-entry.mjs";
import { toNewsItems } from "../src/news.mjs";
import { marcar, NOMBRES } from "../src/marca.mjs";
import { newsPage } from "../src/render-frame.mjs";
import PAGES from "../public/_frame/v1/pages.js";
import T from "../public/_frame/v1/es.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const source = await read("docs/avisos/2026-11-16-interfaz-nueva.md");
const title = /^# (.+)\n\n/.exec(source)[1], body = source.slice(source.indexOf("\n\n") + 2).trim();
const TAG = "aviso-2026-11-16-interfaz-nueva";

test("el aviso de la interfaz nueva se lee en Noticias como está escrito, con sus dos enlaces", async () => {
  const [site, apps] = await Promise.all([read("deploy/example/site.json"), read("content/apps.json")].map(async (text) => JSON.parse(await text)));
  // As the build gets it: a published release of the notices' repository.
  const items = toNewsItems([{ draft: false, tag_name: TAG, name: title, published_at: "2026-11-16T08:30:00Z", html_url: `https://github.com/empresa-ejemplo/oiksys-app/releases/tag/${TAG}`, body }], { ...site.news.notices, kind: "aviso" });
  assert.deepEqual(toNewsItems([{ draft: true, tag_name: TAG, name: title, body }], site.news.notices), [], "a draft is not read: it can be prepared before its release");
  for (const name of NOMBRES) {
    const html = marcar(newsPage({ site, lockup: "", news: { items }, apps }), name), main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    // One house notice, in its month, with the title as written and the name the build puts in.
    assert.match(main, /<h2 class="ok-h2" id="ok-n-2026-11">Noviembre de 2026<\/h2>/);
    assert.ok(main.includes(`<span class="ok-badge is-accent">${T.news.notice}</span> <time datetime="2026-11-16T08:30:00Z">16 nov</time></p>\n<h3 class="ok-item-title">${name} estrena interfaz: qué cambia y dónde está cada cosa</h3>`), name);
    assert.doesNotMatch(main, /\{marca\}|\{MARCA\}/i);
    assert.ok(!main.includes(NOMBRES.find((other) => other !== name)), "the other name is never written by hand");
    // Its three parts, as headings of the entry, and nothing left as raw Markdown.
    assert.deepEqual([...main.matchAll(/<h4>([^<]+)<\/h4>/g)].map((m) => m[1]), ["Qué cambia", "Dónde está cada cosa", "Si algo falla o no lo encuentras"]);
    assert.equal((main.match(/<li><strong>/g) ?? []).length, 5);
    assert.doesNotMatch(main.replace(/<[^>]+>/g, ""), /\*\*|\]\(|^#|^- /m);
    // Two links, both to pages the frame has: the written guide and Incidencias.
    const links = [...main.matchAll(/<a href="([^"]+)" rel="noopener">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(links, [[`https://oiksys.example${INTERFACE_GUIDE}`, T.interfaceGuide.title], [`https://oiksys.example${PAGES.incidencias}`, T.frame.help.incidencias]]);
  }
});

test("el aviso nombra las cosas como el menú, y solo lo que todo el equipo tiene", () => {
  const f = T.frame;
  // The names of the menu and of Mi perfil it uses are the frame's own: one that changes there fails here.
  for (const name of [f.groups.studio, f.groups.paid, f.groups.help, f.entries.plan, f.entries.clients, f.profile, `«${f.logout}»`, f.help.guias, f.help.incidencias, "Inicio"]) assert.ok(body.includes(name), name);
  assert.equal(T.interfaceGuide.title, "La interfaz nueva");
  // Plain words: nothing of the workshop, no release names, no name written by hand.
  assert.doesNotMatch(source, /marco|frame|shell|\bR\d\b|flag|OikSys|Nexo|\/next\/(?!guias\/interfaz\/|incidencias\/)/i);
  // Nothing that only some sessions have (the search box, Mi vista), and no way back to the interface of before.
  assert.doesNotMatch(source, /buscador|lupa|Mi vista|de siempre|sigue disponible|volver a la/i);
  // Short: it is a notice, the guide has the detail.
  assert.ok(body.length < 1800 && title.length < 80, `${body.length} / ${title.length}`);
});
