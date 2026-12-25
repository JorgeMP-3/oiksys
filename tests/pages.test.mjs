// Pages of the portal: static content (content/) or real (releases), never invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, installationWithRecordings } from "../test-support/build.mjs";
import { newsroomPage, videosManifest } from "../src/pages.mjs";
import { assertCspSafeHtml } from "../src/csp.mjs";
import { symbolParts } from "../src/nexus.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { rail } from "../src/rail.mjs";
import ROLES from "../content/roles.json" with { type: "json" };

const read = (dir, path) => readFile(join(dir, path), "utf8");
const site = JSON.parse(await readFile(new URL("../deploy/example/site.json", import.meta.url), "utf8"));
const apps = JSON.parse(await readFile(new URL("../content/apps.json", import.meta.url), "utf8"));
const guides = JSON.parse(await readFile(new URL("../content/guides.json", import.meta.url), "utf8"));

test("Aplicaciones: each app with its illustration, its steps, its key and the map with routes that can be drawn", async t => {
  const out = await tempDir(t, "v4-apps-");  await build(out);
  const html = await read(out, "aplicaciones/index.html");
  const ids = [...apps.map(a => a.id), ...(site.issuesEnabled ? ["issues"] : []), "webs"];
  for (const [i, id] of ids.entries()) {
    const article = html.slice(html.indexOf(`id="app-${id}"`), html.indexOf("</article>", html.indexOf(`id="app-${id}"`)));
    assert.ok(article.includes(`/brand/apps/${id}.svg`), `icon of ${id}`);
    assert.match(article, /<summary>Cómo se entra<\/summary>/);
    assert.ok(article.indexOf('class="nx-app-head"') < article.indexOf('class="nx-app-art"'), `${id}: the header goes before the illustration`);
    assert.match(article, /<div class="nx-app-more"><details class="nx-more"><summary>Cómo se entra<\/summary>[\s\S]*<summary>Con qué se conecta<\/summary>[\s\S]*<\/details><\/div>/);
    assert.match(article, new RegExp(`data-key="${i + 1}"`), `key ${i + 1} → ${id}`);
  }
  assert.match(html, /href="\/conexiones\/">el mapa/);
  assert.doesNotMatch(html, /id="app-(?:grapheus|analysis|clickup)"/);
  // Incidencias has a card here, but does not go into the closed catalogue of the profile.
  assert.ok(!apps.some(a => a.id === "issues"));
  assert.ok(!JSON.parse(await read(out, "profile-catalog.json")).apps.some(a => a.id === "issues"));
});

test("Guías: the recorded videos exist without editing copies; the missing ones are «próximamente» with their script", async t => {
  const out = await tempDir(t, "v4-guides-");  await build(out);
  const html = await read(out, "guias/index.html"), manifest = JSON.parse(await read(out, "guias/videos.json"));
  const originals = await readdir(join(await installationWithRecordings(await tempDir(t, "v4-recordings-")), "guias/video"));
  assert.ok(originals.some(file => file.endsWith("-sin-musica.mp4")), "the installation keeps its editing copies next to the videos");
  assert.deepEqual((await readdir(out, { recursive: true })).filter(file => file.includes("sin-musica")), [], "dist contains no copies without music");
  for (const g of guides.guides) {
    assert.ok(html.includes(`id="v-${g.id}"`), g.id);
    if (g.video) {
      for (const file of [manifest[g.id].src, manifest[g.id].poster, manifest[g.id].track]) assert.ok((await stat(join(out, file))).size > 0, file);
      assert.match(await read(out, manifest[g.id].track), /^WEBVTT/);
      assert.ok(g.chapters.every((c, i, all) => c.at >= 0 && c.at < g.duration && (!i || c.at > all[i - 1].at)), "chapters in order");
    } else {
      assert.ok(g.script?.length >= 3 && g.length, `${g.id}: script and planned length`);
      assert.ok(!manifest[g.id]);
    }
  }
  // The video is not downloaded when the page loads: there is no <video> with src in the HTML.
  assert.doesNotMatch(html, /<video[^>]*\bsrc=/);
  assert.match(html, /<video controls playsinline preload="none">/);
});

test("Guías: an installation without recordings shows each video as upcoming, with no links to files that are not there", async t => {
  const out = await tempDir(t, "v4-guides-none-"); await build(out, { installationPublic: fileURLToPath(new URL("../deploy/example/public", import.meta.url)) });
  const html = await read(out, "guias/index.html");
  assert.deepEqual(JSON.parse(await read(out, "guias/videos.json")), {});
  for (const g of guides.guides) assert.ok(html.includes(`id="v-${g.id}"`), g.id);
  assert.doesNotMatch(html, /\/guias\/video\//);
  assert.doesNotMatch(await read(out, "next/guias/index.html"), /\/guias\/video\//);
});

test("Guías: Analysis and Grapheus stay out", () => {
  assert.ok(!guides.guides.some(g => ["analysis", "grapheus"].includes(g.tool)));
});

test("Guías by tool: one section per tool, in the order of the filters, with its count", async t => {
  const out = await tempDir(t, "v4-guides-groups-");  await build(out);
  const html = await read(out, "guias/index.html"), [featured, ...rest] = guides.guides;
  const sections = [...html.matchAll(/<section class="nx-vgroup" data-tool="([a-z]+)"[^>]*><header class="nx-vgroup-head"><h3 id="vg-\1">([^<]+)<\/h3><p>([^<]*)<\/p>/g)].map(m => [m[1], m[2], m[3]]);
  const tools = Object.keys(guides.tools).filter(tool => rest.some(g => g.tool === tool));
  assert.deepEqual(sections.map(([tool]) => tool), tools, "one per tool with videos, in the order of the filters");
  for (const [tool, name, label] of sections) {
    const list = rest.filter(g => g.tool === tool), ready = list.filter(g => g.video);
    assert.equal(name, guides.tools[tool]);
    if (ready.length) assert.match(label, new RegExp(`^${ready.length} vídeos?`), tool);
    if (list.length > ready.length) assert.match(label, /en preparación$/, tool);
    const section = html.slice(html.indexOf(`data-tool="${tool}" aria-labelledby`), html.indexOf("</section>", html.indexOf(`data-tool="${tool}" aria-labelledby`)));
    assert.deepEqual([...section.matchAll(/<article[^>]* id="v-([a-z0-9-]+)"/g)].map(m => m[1]), list.map(g => g.id), `${tool}: its videos, in order`);
    assert.doesNotMatch(section, /class="nx-tool"/, `${tool}: the tool is not repeated on each card`);
    assert.match(section, /<h4 id="v-/);
  }
  assert.ok(html.indexOf(`id="v-${featured.id}"`) < html.indexOf('class="nx-vgroup"'), "the featured one, before the sections");
});

test("Guías: captions_burned is optional and keeps the tracks of the old videos", () => {
  const legacy = videosManifest(guides);
  for (const id of ["nexo", "incidencias"]) {
    assert.ok(legacy[id].track.endsWith(`${id}.vtt`));
    assert.ok(!Object.hasOwn(legacy[id], "captions_burned"));
  }
  const nexo = guides.guides.find(g => g.id === "nexo");
  const marked = videosManifest({ guides: [{ ...nexo, captions_burned: true }] }).nexo;
  assert.deepEqual(marked, { ...legacy.nexo, captions_burned: true });
  for (const value of [false, undefined, "true"]) {
    assert.deepEqual(videosManifest({ guides: [{ ...nexo, captions_burned: value }] }).nexo, legacy.nexo);
  }
});

test("Noticias: only real releases; without them, an empty state and not one example news item", () => {
  const example = JSON.parse(JSON.stringify({ example: true, items: [{ kind: "aviso", title: "Noticia de ejemplo inventada", date: "2026-10-01T00:00:00Z", body: "x" }] }));
  const empty = newsroomPage({ apps, news: example, site, logo: "" });
  assert.match(empty, /Todavía no hay noticias publicadas/);
  assert.ok(!empty.includes("Noticia de ejemplo inventada"));
  assert.ok(!empty.includes("data-filters"), "without news there are no filters");
  const real = newsroomPage({ apps, site, logo: "", news: { items: [
    { kind: "aviso", title: "Aviso real", date: "2026-10-16T11:18:46Z", body: "**Hola**" },
    { kind: "novedad", app: "grapheus", title: "Grapheus estrena motor", date: "2026-10-16T11:18:43Z", body: "" },
  ] } });
  assertCspSafeHtml(real);
  assert.match(real, /<strong>Hola<\/strong>/);
  assert.match(real, /data-filter="grapheus"/);
  assert.match(real, /Octubre de 2026/);
});

test("search box and videos are served as files, with paths of the portal and of the apps", async t => {
  for (const basePath of ["/", "/nexo/"]) {
    const out = await tempDir(t, "v4-index-");    const { pages } = await build(out, { basePath });
    const index = JSON.parse(await read(out, "search-index.json"));
    assert.ok(index.some(i => i.kind === "App" && i.name === "Plane" && i.href.startsWith("https://plane.oiksys.example/")));
    assert.ok(index.some(i => i.kind === "Vídeo" && i.href === "/guias/#v-nexo"));
    for (const page of pages) assertCspSafeHtml(await read(out, page), page);
    const shell = await read(out, "shell/index.html");
    assert.match(shell, new RegExp(`src="${basePath}nexo-pre\\.js\\?v=[0-9a-f]{16}"`), "what is hidden is decided before painting");
    assert.match(shell, /data-intro/);
    // With «Mi perfil» modal, the state of the saving has to be inside the dialog.
    assert.match(shell, /<dialog[^>]*data-profile-dialog(?:(?!<\/dialog>)[\s\S])*data-profile-dialog-status[^>]*role="status"/);
  }
});

test("Front page: NEXO in the centre with the symbol of the logo and a beam to the card of each app", async t => {
  const symbol = await readFile(new URL("../public/brand/nexo/simbolo-nexo.svg", import.meta.url), "utf8");
  const parts = symbolParts(symbol);
  assert.ok(symbol.includes(parts.ring) && parts.waves.every(w => symbol.includes(w)), "ring and waves, exactly those of the symbol");
  const out = await tempDir(t, "v4-home-");  await build(out);
  const home = await read(out, "index.html"), catalog = await read(out, "aplicaciones/index.html");
  assertCspSafeHtml(home, "index.html");
  // Two stages, wide and tall, with the same apps; each one leads to its card and has its beam drawn.
  for (const kind of ["wide", "tall"]) {
    const svg = home.slice(home.indexOf(`nx-stage-${kind}`), home.indexOf("</svg>", home.indexOf(`nx-stage-${kind}`)));
    const ids = [...svg.matchAll(/class="nx-link" href="\/aplicaciones\/#app-([a-z]+)"/g)].map(m => m[1]);
    assert.deepEqual([...ids].sort(), apps.filter(a => a.id !== "vault").map(a => a.id).sort(), `${kind}: the seven featured apps`);
    assert.equal((svg.match(/class="nx-beam" d="M[\d. -]+C/g) ?? []).length, ids.length, `${kind}: each app with its beam`);
    for (const id of ids) assert.ok(catalog.includes(`id="app-${id}"`), `the card of ${id} exists`);
  }
  // The animated entrance: «Saltar» from the start, headline with masks and «Entrar» without waiting.
  assert.match(home, /<button class="nx-skip" type="button" data-entrada-saltar>Saltar/);
  assert.equal((home.match(/<span class="nx-line[^"]*"><span data-entrada-linea>/g) ?? []).length, 2, "two lines of the headline");
  assert.match(home, /<a class="btn" href="\/auth\/login" data-entrada-foco data-login>/, "Entrar carries nothing of the entrance");
  // A single OikSys: with no session there is no menu, search box, footer or links to pages of the team outside
  // the hero.
  const outside = home.replace(/<svg[\s\S]*?<\/svg>/g, "");
  assert.deepEqual([...outside.matchAll(/<a [^>]*href="([^"]+)"/g)].map(m => m[1]), ["/", "/auth/login", "/auth/oidc/login"], "only the logo, «Entrar» and the installation's own login");
  // The installation's own login comes out hidden: app.js only shows it if /auth/metodos says it is on.
  assert.match(home, /<a [^>]*href="\/auth\/oidc\/login" hidden data-login-propio>/, "own login hidden by default");
  for (const internal of ["<nav", "<footer", "data-palette-open", "nx-explore"]) assert.ok(!home.includes(internal), `sin ${internal}`);
  assert.match(await read(out, "app.js"), /login\.href = "\/auth\/login\?" \+ new URLSearchParams\(\{ next \}\)/, "«Entrar» keeps the page that was asked for");
  assert.doesNotMatch(home, /nx-comet|nexus-pause/, "no continuous movement that would have to be paused");
  assert.match(home, /data-nexus-src="\/nexus\.js\?v=[0-9a-f]{16}"/, "the module of the front page carries its version");
  const nexusJs = await read(out, "nexus.js");
  const vendored = /new URL\("(vendor\/gsap\/gsap-[\d.]+\.min\.js)"/.exec(nexusJs)?.[1];
  assert.ok(vendored, "GSAP, with the version in the name");
  await stat(join(out, vendored));
});

test("A single NEXO: the shell, the pages of the team and the modules share the side bar and the footer", async t => {
  const out = await tempDir(t, "v4-chrome-");  await build(out);
  const matrix = JSON.parse(await read(out, "roles.json"));
  const header = html => html.slice(html.indexOf('<aside class="ox-rail"'), html.indexOf("</aside>") + 8);
  const shell = await read(out, "shell/index.html");
  // Inside the shell the sections change by anchor; from a page they return to «/».
  const news = header(await read(out, "noticias/index.html")).replace(' aria-current="page"', "");
  assert.equal(header(shell).replaceAll('href="#', 'href="/#'), news);
  // The modules receive the same bar at /_shell/v1/nav.json.
  const nav = JSON.parse(await read(out, "_shell/v1/nav.json"));
  assert.equal(nav.version, 1);
  assert.equal(nav.rail, news);
  for (const [path, current] of [["aplicaciones/", "/aplicaciones/"], ["guias/", "/guias/"], ["conexiones/", "/conexiones/"], ["noticias/", "/noticias/"], ["bienvenida/", null], ["conectar/plane/", null], ["guias/webs/", null], ["apps/plane/", "/aplicaciones/"]]) {
    const html = await read(out, `${path}index.html`), top = header(html);
    assert.match(top, /^<aside class="ox-rail" data-chrome/, path);
    for (const s of matrix.sections) {
      const href = s.status === "module" ? s.href : `/#${s.id}`;
      // «Pronto» does not come out in the bar; it returns by itself when its status changes in
      // content/roles.json.
      if (s.status === "soon") { assert.doesNotMatch(top, new RegExp(`data-section="${s.id}"`), `${path}: ${s.id} is in preparation`); continue; }
      assert.match(top, new RegExp(`<a href="${href}" data-section="${s.id}"[^>]* hidden>`), `${path}: ${s.id} waits for the role`);
    }
    assert.doesNotMatch(top, /Pronto/, `${path}: no «Pronto» in the bar`);
    // «Mi perfil» in all the bars: the shell shows the button; outside, the link to /#perfil.
    assert.match(top, /<button class="nx-link-btn" type="button" data-profile-open title="Mi perfil" hidden><svg[^>]*>.*?<\/svg><span>Mi perfil<\/span><\/button><a class="nx-link-btn" href="\/#perfil" title="Mi perfil" data-profile-link hidden><svg[^>]*>.*?<\/svg><span>Mi perfil<\/span><\/a>/);
    assert.match(top, /<p class="ox-grp">General<\/p><nav aria-label="General"><a href="\/#home"/, "General starts with Inicio");
    assert.match(top, /<p class="ox-grp">Departamentos<\/p>/);
    assert.match(top, /data-menu-toggle/);
    assert.match(top, /data-rail-toggle/);
    assert.match(top, /<button class="nx-link-btn shell-logout" type="button" title="Salir de [^"]+" data-logout hidden>/);
    // On the phone, the active section in view with the drawer closed; chrome.js fills it in.
    assert.match(top, /<p class="ox-here" data-rail-here><\/p>/);
    assert.match(top, /<button class="ox-menu nx-menu-btn" type="button" aria-expanded="false" aria-controls="ox-panel" data-menu-toggle>/);
    if (current) assert.match(top, new RegExp(`href="${current}"[^>]* aria-current="page"`), path);
    assert.match(html, /<div class="ox-app">|<div class="shell-layout ox-app"/);
    assert.match(html, /<link rel="stylesheet" href="\/_shell\/v1\/shell\.css\?v=[0-9a-f]{16}">/);
    assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest">/, `${path}: it can be installed from here`);
    assert.match(html, /<footer class="shell-footer">/);
    assert.match(html, /<script src="\/chrome\.js\?v=[0-9a-f]{16}" type="module">/);
    assert.doesNotMatch(html, /class="foot"/, `${path}: without the footer of the public front page`);
  }
  assert.match(shell, /<link rel="manifest" href="\/manifest\.webmanifest">/);
  // No «Pronto» in the shell: neither its view nor its column in «Quién ve qué»; and without the empty card of
  // Jev.
  for (const s of matrix.sections.filter((s) => s.status === "soon"))
    assert.doesNotMatch(shell, new RegExp(`data-view="${s.id}"|<th scope="col">${s.label}</th>`), s.id);
  assert.doesNotMatch(shell, /Propuestas de Jev|nx-jev-proposals/);
  const down = await read(out, "_shell/no-disponible/ads/index.html");
  // «No disponible» is shaped like a module page: no rail in the markup, /_shell/v1/shell.js puts it (nav.json).
  assert.match(down, /<body class="nx ox" data-oiksys-module="ads">\n<div class="ox-app" data-oiksys-shell>/);
  assert.doesNotMatch(down, /data-chrome/);
  assert.match(down, /<h1 id="ox-down-title">Anuncios no está disponible ahora<\/h1>/);
  assert.match(down, /<a class="btn" href="\/anuncios\/">Reintentar<\/a>/);
  // The 3D illustrations were the first company's: no page names a brand image that the build does not carry.
  for (const file of (await readdir(out, { recursive: true })).filter(name => name.endsWith(".html")))
    for (const [, image] of (await read(out, file)).matchAll(/(?:src|href)="(\/brand\/[^"?]+)/g)) await stat(join(out, image));
  // The pages of the team, in the system «Marca», with their versioned sheet.
  assert.match(await read(out, "aplicaciones/index.html"), /<link rel="stylesheet" href="\/paginas\.css\?v=[0-9a-f]{16}">/);
  const home = await read(out, "index.html");
  assert.doesNotMatch(home, /data-chrome/, "the front page without a session keeps its header until the entrance");
  assert.match(home, /<script src="\/chrome\.js\?v=[0-9a-f]{16}" type="module">/, "the theme also changes on the front page");
  const chrome = await read(out, "chrome.js"), shellJs = await read(out, "shell.js");
  assert.match(shellJs, new RegExp(`from "\\./chrome\\.js\\?v=${home.match(/chrome\.js\?v=([0-9a-f]{16})/)[1]}"`), "shell.js and the page load the same module");
  assert.match(chrome, /export function sectionVisible/);
});

test("a «soon» section returns to the bar by itself when its status changes", () => {
  const ready = { ...ROLES, sections: ROLES.sections.map((s) => (s.status === "soon" ? { ...s, status: "ready" } : s)) };
  const before = rail({ logo: "", site: {} }), after = rail({ logo: "", site: {}, matrix: ready });
  for (const s of ROLES.sections.filter((s) => s.status === "soon")) {
    assert.doesNotMatch(before, new RegExp(`data-section="${s.id}"`));
    assert.match(after, new RegExp(`<a href="/#${s.id}" data-section="${s.id}"`));
  }
});
