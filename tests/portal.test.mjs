import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { renderMarkdown, resolveUrl } from "../src/render.mjs";
import { newsroomPage } from "../src/pages.mjs";
import { toNewsItems } from "../src/news.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { IDENTITY_MODULES } from "../src/identity/jwt.mjs";

const site = JSON.parse(await readFile(new URL("../deploy/example/site.json", import.meta.url), "utf8"));
const apps = JSON.parse(await readFile(new URL("../content/apps.json", import.meta.url), "utf8"));

for (const block of ["aporta", "orientation"]) test(`Estudio no publica el bloque ${block} de Grapheus congelado`, async t => {
  const out = await tempDir(t, "estudio-congelado-");
  await build(out);
  const html = await readFile(join(out, "shell/index.html"), "utf8");
  assert.doesNotMatch(html, new RegExp(`data-${block}(?:\\s|>)`));
});

test("cada app resuelve a una URL absoluta de oiksys.example o a una página del portal", () => {
  for (const app of apps) {
    const url = resolveUrl(app.url, site);
    assert.match(url, /^(https:\/\/[a-z]+\.oiksys\.example(\/|$)|(\/[a-z]+)+\/$)/, `${app.id}: ${url}`);
    assert.ok(!url.includes("{"), `${app.id} deja un hueco sin resolver: ${url}`);
  }
});

test("sin slug de workspace, los enlaces profundos caen a la raíz de Plane", () => {
  assert.equal(resolveUrl("{planeUrl}/{workspace}/grapheus", { ...site, workspaceSlug: null }), site.planeUrl);
  assert.equal(
    resolveUrl("{planeUrl}/{workspace}/grapheus", { ...site, workspaceSlug: "ejemplo" }),
    `${site.planeUrl}/ejemplo/grapheus`,
  );
});

test("el markdown de una release no puede inyectar HTML ni enlaces no http", () => {
  const html = renderMarkdown('<script>alert(1)</script>\n\n[x](javascript:alert(1)) [ok](https://a.b/?q="x")\n- **uno**\n- `dos`');
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(html.includes('<a href="https://a.b/?q=&quot;x&quot;" rel="noopener">ok</a>'));
  assert.ok(html.includes("<ul><li><strong>uno</strong></li><li><code>dos</code></li></ul>"));
});

test("una dirección https suelta en una release es un enlace; lo demás sigue siendo texto", () => {
  const link = (address) => `<a href="${address}" rel="noopener">${address}</a>`;
  // Up to the first space, without the punctuation that ends the sentence; «&» is escaped once, in both places.
  assert.equal(renderMarkdown("Ver https://a.test/x?a=1&b=2. Y (https://b.test/y), fin"), `<p>Ver ${link("https://a.test/x?a=1&amp;b=2")}. Y (${link("https://b.test/y")}), fin</p>`);
  assert.equal(renderMarkdown("- en lista https://l.test/z"), `<ul><li>en lista ${link("https://l.test/z")}</li></ul>`);
  // Only https; code and a written link are left as they were, also when their text is an address.
  assert.equal(renderMarkdown("http://plano.test ftp://f.test javascript:alert(1)"), "<p>http://plano.test ftp://f.test javascript:alert(1)</p>");
  assert.equal(renderMarkdown("`https://c.test` [t](https://w.test/p) [https://u.test](https://u.test)"), '<p><code>https://c.test</code> <a href="https://w.test/p" rel="noopener">t</a> <a href="https://u.test" rel="noopener">https://u.test</a></p>');
  // An address never carries markup or a quote into the attribute: it ends at the first escaped one.
  assert.equal(renderMarkdown('https://q.test/"onmouseover="x <b>'), `<p>${link("https://q.test/")}&quot;onmouseover=&quot;x &lt;b&gt;</p>`);
  assert.equal(renderMarkdown("https://t.test/a<script>"), `<p>${link("https://t.test/a")}&lt;script&gt;</p>`);
  assert.equal(renderMarkdown("https://s.test/it's"), `<p>${link("https://s.test/it")}&#39;s</p>`);
  assert.equal(renderMarkdown("**https://n.test**"), `<p><strong>${link("https://n.test")}</strong></p>`);
});

test("las releases se convierten en noticias, sin borradores y con la más reciente primero", () => {
  const items = toNewsItems(
    [
      { tag_name: "v1", name: "", published_at: "2026-10-01T00:00:00Z", html_url: "https://github.com/x/v1", body: "a" },
      { tag_name: "v2", name: "Dos", published_at: "2026-10-02T00:00:00Z", html_url: "https://github.com/x/v2", body: null },
      { tag_name: "v3", draft: true, published_at: null, html_url: "https://github.com/x/v3" },
    ],
    { repo: "x/y", app: "plane" },
  );
  assert.deepEqual(items.map((i) => i.title), ["v1", "Dos"]);
  const page = news => newsroomPage({ apps, news, site: { title: "Empresa Ejemplo" }, logo: "" });
  const html = page({ items });
  assert.ok(html.indexOf(">Dos<") < html.indexOf(">v1<"), "la más reciente va primero");
  assert.match(page({ items: [] }), /Todavía no hay noticias publicadas/);
});

test("el build genera inicio, bienvenida, aplicaciones, guías, noticias, las guías de conexión y una ficha por app", async (t) => {
  const out = await tempDir(t, "portal-");
  const { pages } = await build(out);
  assert.deepEqual(
    pages.sort(),
    [...["plane", "anuncios", "crm", "tableros", "administracion", "mcp", "correo", "vault", "webs"].map((id) => `next/apps/${id}/index.html`), "next/guias/webs/index.html", "next/guias/movil/index.html", "next/guias/primer-dia/index.html", "next/guias/interfaz/index.html", "shell/index.html", "next/index.html", "next/clientes/index.html", "next/herramientas/index.html", "next/bandeja/index.html", "next/entrada/index.html", "next/invitado/index.html", "next/noticias/index.html", "next/guias/index.html", "next/estudio/index.html", "next/paid-media/index.html", "next/perfil/index.html", "next/webs/index.html", "next/planificador/index.html", "next/resultados/index.html", "next/aplicaciones/index.html", "next/conexiones/index.html", "next/conectar/index.html", "next/conectar/plane/index.html", "next/conectar/correo/index.html", "next/conectar/clickup/index.html", "next/incidencias/index.html", "403.html", "404.html", "_shell/no-disponible/administration/index.html", "_shell/no-disponible/ads/index.html", "_shell/no-disponible/boards/index.html", "_shell/no-disponible/crm/index.html", ...Object.keys(IDENTITY_MODULES).map(id => `_shell/sin-acceso/${id}/index.html`), "bienvenida/index.html", "tu-proyecto/index.html", "conectar/index.html", "conectar/plane/index.html", "conectar/correo/index.html", "conectar/clickup/index.html", "conexiones/index.html", "index.html", "aplicaciones/index.html", "guias/index.html", "guias/webs/index.html", "guias/movil/index.html", "movil/index.html", "incidencias/index.html", "apps/webs/index.html", "noticias/index.html", ...apps.map((a) => `apps/${a.id}/index.html`)].sort(),
  );
  // Inicio with no session: only the essential and the sign-in. The apps and the map live in Aplicaciones.
  const home = await readFile(join(out, "index.html"), "utf8");
  assert.ok(home.includes('href="/auth/login"'), "la portada lleva a entrar con Plane");
  assert.ok(home.includes('fill="currentColor"'), "el gris de NEXO se adapta al tema");
  assert.ok(home.includes('fill="#FBBE0A"'), "el amarillo de NEXO no cambia");
  assert.match(home, /href="\/styles\.css\?v=[0-9a-f]{16}"/, "el CSS va versionado para saltarse la caché");
  assert.match(home, /src="\/app\.js\?v=[0-9a-f]{16}"/);
  const catalog = await readFile(join(out, "aplicaciones/index.html"), "utf8");
  for (const [i, app] of apps.entries()) {
    assert.ok(catalog.includes(`data-key="${i + 1}" href="${resolveUrl(app.url, site)}"`), `atajo ${i + 1} → ${app.id}`);
    assert.ok(catalog.includes(`href="/apps/${app.id}/"`), `ficha de ${app.id}`);
  }
  assert.ok(catalog.indexOf('id="app-vault"') < catalog.indexOf('id="conexiones"'), "el mapa cierra Aplicaciones");
  assert.ok(catalog.includes('href="/conexiones/"'), "el catálogo enlaza al mapa actualizado");
  const plane = await readFile(join(out, "conectar/plane/index.html"), "utf8");
  assert.ok(plane.includes(site.mcpUrl));
  const correo = await readFile(join(out, "conectar/correo/index.html"), "utf8");
  assert.ok(correo.includes(`${site.correoUrl}/mcp/`));
  const clickup = await readFile(join(out, "conectar/clickup/index.html"), "utf8");
  assert.match(clickup, /Solo para consultar/, "la guía de ClickUp avisa de que el conector también escribe");
  assert.match(clickup, /Team y Enterprise/, "y de que en Team o Enterprise lo habilita un administrador");
  for (const page of [plane, correo, clickup]) {
    assert.match(page, /Add custom MCP server/, "una sola ruta de ChatGPT en las tres guías");
    assert.ok(!page.includes("Modo desarrollador"), "la ruta actual de OpenAI no pide el modo desarrollador");
    assert.match(page, /Aún no se han probado con una cuenta real/);
  }
  for (const page of [plane, correo]) {
    assert.match(page, /Customize → Connectors/);
    assert.match(page, /Add custom connector/);
    assert.match(page, /23 oct 2026/);
  }
  for (const page of [plane, correo, clickup]) assert.match(page, /Connection → Server URL/);
  for (const page of [plane, correo, clickup]) for (const client of ["claude.ai", "chatgpt.com"]) assert.ok(page.includes(client), client);
  assert.ok((await readdir(join(out, "brand"))).includes("rubik-latin-variable.woff2"));
  const icons = await readdir(join(out, "brand/apps"));
  for (const app of apps) assert.ok(icons.includes(`${app.id}.svg`), `falta el icono de ${app.id}`);
});

test("cada app está en un grupo y cada ruta del mapa nombra algo que el mapa dibuja", async () => {
  const { GROUPS, diagramWide, diagramTall } = await import("../src/render.mjs");
  const groups = new Set(GROUPS.map((g) => g.id));
  for (const app of apps) assert.ok(groups.has(app.group), `${app.id} sin grupo`);
  const routes = JSON.parse(await readFile(new URL("../content/connections.json", import.meta.url), "utf8"));
  for (const svg of [diagramWide(), diagramTall()]) {
    for (const node of routes.flatMap((r) => r.path)) assert.ok(svg.includes(`>${node}<`), `${node} no está en el mapa`);
  }
});

// The target map retires these pieces: they must not return to the active catalogue.
test("el catálogo no activa piezas retiradas o congeladas", () => {
  for (const id of ["analysis", "grapheus"]) assert.ok(!apps.some(app => app.id === id), `${id} no debe figurar como activa`);
  for (const id of ["anuncios", "crm", "tableros", "administracion", "mcp", "correo"]) assert.ok(apps.some(app => app.id === id), `falta ${id}`);
});
