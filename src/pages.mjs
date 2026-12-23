// Páginas del portal v4: portada sin sesión, Aplicaciones, Guías y Noticias, y el bloque
// «Así funciona NEXO» del Inicio con sesión. Contenido estático (content/) o real (releases):
// aquí no se inventa nada. El CSP del build prohíbe JS y estilos en línea.
import { layout, icon, esc, resolveUrl, hostOf, diagramWide, diagramTall, renderMarkdown, sortNews, GROUPS } from "./render.mjs";
import { vignettes } from "./vignettes.mjs";
import { arts } from "./art/index.mjs";
import { nexusHero } from "./nexus.mjs";

const ARROW = '<svg class="nx-go" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11M11 5.5 15.5 10 11 14.5"/></svg>';
const PLAY = '<span class="nx-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg></span>';
const CLOSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>';
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const pageHead = (title, lead, extra = "") => `<section class="nx-page-head"><div class="wrap"><h1>${title}</h1><p class="lead">${lead}</p>${extra}</div></section>`;
const filters = (label, items) => `<div class="nx-filters" role="group" aria-label="${esc(label)}" data-filters>${items.map(([id, name], i) => `<button type="button" data-filter="${esc(id)}" aria-pressed="${i === 0}">${esc(name)}</button>`).join("")}</div>`;
const doors = (items, cls = "") => `<ul class="nx-explore${cls}">${items.map(([ic, t, p, href]) => `<li><a href="${href}">${icon(ic)}<span><b>${esc(t)}</b><small>${esc(p)}</small></span>${ARROW}</a></li>`).join("")}</ul>`;

// --- Entrada sin sesión --------------------------------------------------------------------------
// Una sola app (#96): sin sesión solo existe esta página; lo demás pide entrar y vuelve a donde se pidió
// (public/app.js pasa ese `next` a «Entrar»; el BFF lo valida). Es la entrada animada de #182.
export function publicHomePage({ apps, site, logo, symbol }) {
  // Centrada: el titular arriba y, debajo, la marca con las apps a su alrededor. Animada por
  // public/nexus.js: cada línea del titular sale de su máscara y el botón no espera.
  const line = (text, cls = "") => `<span class="nx-line${cls}"><span data-entrada-linea>${text}</span></span>`;
  const body = `<section class="hero nx-hero" data-entrada-escena><button class="nx-skip" type="button" data-entrada-saltar>Saltar <kbd>Esc</kbd></button><div class="wrap nx-hero-center">
  <div class="nx-hero-copy"><span class="chip" data-entrada-aparece>Portal del equipo</span>
    <h1>${line("{company} {MARCA}.", " light")} ${line("Todas las herramientas, conectadas.")}</h1>
    <p class="lead" data-entrada-aparece>Plane, Anuncios, Tableros, el correo para agentes y las herramientas del equipo, en un solo sitio.</p>
    <p class="lead" role="alert" hidden data-aviso="sin-vinculo">Tu cuenta de {marca} existe, pero todavía no tiene acceso al equipo. Pide a un administrador de {marca} que la enlace y vuelve a entrar.</p>
    <p class="lead" role="alert" hidden data-aviso="segundo-factor">Para administrar, vuelve a entrar y confirma tu segundo factor.</p>
    <p class="lead" role="status" hidden data-aviso="cuenta-lista">Tu cuenta de {marca} ya está lista: entra con tu correo y tu contraseña. Si no llegaste a ponerla, pide un enlace nuevo a quien te dio de alta.</p>
    <div class="actions"><a class="btn" href="/auth/login" data-entrada-foco data-login>Entrar con Plane</a><a class="btn btn-outline" href="/auth/oidc/login" hidden data-login-propio>Entrar con {marca}</a></div>
  </div>
  ${nexusHero({ symbol, apps })}
</div></section>`;
  return layout({ title: site.title, body, logo, apps, site, active: "inicio", team: false });
}

// --- Aplicaciones -------------------------------------------------------------------------------
// Cada arista y cada nodo del mapa dicen qué unen, para iluminar una ruta al pasar por ella.
const EDGES = {
  wide: ["Meta Ads|Pasarela de Meta", "Pasarela de Meta|Anuncios", "MCP de Plane|Plane", "Claude y ChatGPT|MCP de Plane", "Correo para agentes|Claude y ChatGPT", "Mac del diseñador|MCP de Plane", "ClickUp|Claude y ChatGPT", "ClickUp|MCP de Plane", "MCP de Plane|Grapheus"],
  tall: ["Meta Ads|Pasarela de Meta", "Pasarela de Meta|Anuncios", "MCP de Plane|Plane", "Claude y ChatGPT|MCP de Plane", "Mac del diseñador|MCP de Plane", "Correo para agentes|Claude y ChatGPT", "ClickUp|Claude y ChatGPT", "ClickUp|MCP de Plane"],
};
export function tagDiagram(svg, kind) {
  let i = 0;
  return svg
    .replace(/<path class="dg-edge/g, () => `<path data-edge="${esc(EDGES[kind][i++])}" class="dg-edge`)
    .replace(/<g class="dg-node([^"]*)"><rect([^>]*)\/><text class="dg-label"([^>]*)>([^<]*)</g, (m, cls, rect, attrs, label) => `<g class="dg-node${cls}" data-node="${label}"><rect${rect}/><text class="dg-label"${attrs}>${label}<`)
    .replace('<rect class="dg-core"', '<rect data-node="Plane" class="dg-core"');
}
const routeList = (routes) => `<ol class="routes nx-routes" id="rutas">${routes.map((r) => {
  const sep = `<span class="arrow" aria-hidden="true">${r.both ? "↔" : "→"}</span>`;
  return `<li data-route="${esc(JSON.stringify(r.path))}"><p class="route-path" aria-label="${esc(r.path.join(r.both ? " con " : " hacia "))}">${r.path.map((p) => `<span class="node">${esc(p)}</span>`).join(sep)}${r.note ? `<span class="nx-soon">${esc(r.note)}</span>` : ""}</p><p class="route-text">${esc(r.text)}${r.guide ? ` <a class="more" href="${esc(r.guide)}">Ver la guía</a>` : ""}</p></li>`;
}).join("")}</ol>`;
const GROUP_TEXT = { equipo: "Accesos del equipo, cada uno con sus permisos." };

export function applicationArticle(a, n, site, guide) {
  const href = resolveUrl(a.url, site), host = a.host ?? hostOf(href);
  // La cabecera va antes que la ilustración: en el móvil, primero se ve qué app es.
    return `<article class="nx-app" id="app-${esc(a.id)}" aria-labelledby="app-${esc(a.id)}-t">
  <header class="nx-app-head">${icon(a.id)}<div><h3 id="app-${esc(a.id)}-t">${esc(a.name)}</h3><p>${esc(a.tagline)}${host ? ` <span class="host">${esc(host)}</span>` : ""}</p></div></header>
  <div class="nx-app-art"${arts[a.id] ? ` data-art data-art-src="/art/${esc(a.id)}.js"` : ""}>${arts[a.id] ?? vignettes[a.id] ?? icon(a.id, "lg")}</div>
  <div class="nx-app-body">
    <p class="nx-app-what">${esc(a.what)}</p>
    ${a.data_sources ? `<dl class="nx-app-architecture"><dt>Dirección pública</dt><dd><a href="${esc(a.public_url)}">${esc(a.public_url)}</a></dd><dt>De qué datos tira</dt><dd>${a.data_sources.map(esc).join(" · ")}</dd><dt>Cómo se conecta</dt><dd>${a.connections.map(esc).join(" · ")}. ${esc(a.connection_text)}</dd></dl>` : ""}
    <ul class="checks">${a.uses.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>
    <div class="nx-app-more"><details class="nx-more"><summary>Cómo se entra</summary><ol class="steps">${a.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></details>
    <details class="nx-more"><summary>Con qué se conecta</summary><ul class="links">${a.connects.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></details></div>
    <div class="card-actions"><a class="btn btn-sm" data-key="${n}" href="${esc(href)}">${esc(a.action)}</a>${guide ? `<a class="nx-video-link" href="/guias/#v-${esc(guide.id)}">${guide.video ? `${PLAY}Ver el vídeo` : "Guion del vídeo"}</a>` : ""}<a class="more" href="${a.id === "issues" ? "/incidencias/" : `/apps/${esc(a.id)}/`}">${a.id === "issues" ? "Ver las tuyas" : "Ficha completa"}</a><span class="nx-key-hint">Tecla <kbd>${n}</kbd></span></div>
  </div>
</article>`;
}

export function applicationsPage({ apps, extra = [], guides, site, logo, routes }) {
  const all = [...apps, ...extra];
  // La ficha de Guías de cada app: vídeo si ya está grabado, si no su guion.
  const guideOf = { plane: "plane", correo: "correo", mcp: "claude", clickup: "clickup", issues: "incidencias" };
  const byId = Object.fromEntries(guides.guides.map((g) => [g.id, g]));
  const body = pageHead("Aplicaciones", "Qué hace cada herramienta, para qué la usamos y cómo se entra. Abajo, el mapa de cómo se conectan.")
    + `<div class="nx-index-bar"><div class="wrap"><nav class="nx-index ox-tabs" aria-label="Ir a una aplicación" data-index><span class="nx-index-mark" aria-hidden="true"></span>${all.map((a) => `<a class="ox-tab" href="#app-${esc(a.id)}"><img src="/brand/apps/${esc(a.id)}.svg" alt="" width="18" height="18">${esc(a.name)}</a>`).join("")}<a class="ox-tab" href="#conexiones">Cómo se conecta</a></nav></div></div>`
    + GROUPS.map((g) => `<section class="nx-group" aria-labelledby="g-${g.id}"><div class="wrap"><header class="nx-group-head"><h2 id="g-${g.id}">${esc(g.title)}</h2><p>${esc(GROUP_TEXT[g.id] ?? g.text)}</p></header>${all.map((a, i) => [a, i]).filter(([a]) => a.group === g.id).map(([a, i]) => applicationArticle(a, i + 1, site, byId[guideOf[a.id]])).join("")}</div></section>`).join("")
    + `<section class="section soft map-section nx-map-section" id="conexiones" aria-labelledby="map-title"><div class="wrap">
  <div class="nx-section-head"><h2 id="map-title"><span class="light">Cómo se conecta.</span></h2><p class="nx-section-lead">Consulta las piezas y sus conexiones en <a href="/conexiones/">el mapa de {MARCA}</a>.</p></div>
</div></section>`;
  return layout({ title: `Aplicaciones · ${site.title}`, body: `<div data-art-runner="/art.js">${body}</div>`, logo, apps, site, active: "aplicaciones", head: '<link rel="stylesheet" href="/art.css">' });
}

// --- Guías --------------------------------------------------------------------------------------
// El reproductor es el mismo en Guías y en Inicio; el vídeo no se descarga hasta pulsar.
export const PLAYER = `<dialog class="nx-player" aria-labelledby="player-title"><div class="nx-player-box"><header><h2 id="player-title"></h2><button class="nx-icon-btn" type="button" data-player-close aria-label="Cerrar el vídeo">${CLOSE}</button></header><video controls playsinline preload="none"></video><ol class="nx-chapters" data-player-chapters></ol></div></dialog>`;
export function videosManifest(guides) {
  return Object.fromEntries(guides.guides.filter((g) => g.video).map((g) => [g.id, { title: g.title, src: `guias/video/${g.video}.mp4`, poster: `guias/video/${g.video}.webp`, track: `guias/video/${g.video}.vtt`, chapters: g.chapters, ...(g.captions_burned === true ? { captions_burned: true } : {}) }]));
}
// En Guías, cada vídeo va dentro de la sección de su herramienta: un nivel más y sin repetirla.
export function videoCard(g, tools, featured = false, { level = 3, tool = true } = {}) {
  const soon = !g.video;
  const art = soon
    ? `<div class="nx-poster is-soon">${vignettes[g.icon] ?? ""}<span class="nx-soon-badge">Vídeo próximamente${g.length ? `, unos ${esc(g.length)}` : ""}</span></div>`
    : `<button class="nx-poster" type="button" data-play="${esc(g.id)}" aria-label="Ver el vídeo «${esc(g.title)}», ${clock(g.duration)}"><img src="/guias/video/${esc(g.video)}.webp" alt="" width="1280" height="720"${featured ? ' fetchpriority="high"' : ' loading="lazy"'}>${PLAY}<span class="nx-len">${clock(g.duration)}</span></button>`;
  const chapters = featured && g.chapters ? `<ol class="nx-chapters">${g.chapters.map((c) => `<li><button type="button" data-play="${esc(g.id)}" data-at="${c.at}"><span>${clock(c.at)}</span>${esc(c.title)}</button></li>`).join("")}</ol>` : "";
  const script = g.script ? `<details class="nx-more"><summary>Guion del vídeo</summary><ol class="steps">${g.script.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></details>` : "";
  return `<article class="nx-vcard${featured ? " is-featured" : ""}${soon ? " is-soon" : ""}" id="v-${esc(g.id)}" data-tool="${esc(g.tool)}" aria-labelledby="v-${esc(g.id)}-t">${art}<div class="nx-vcard-body">${tool ? `<p class="nx-tool">${esc(tools[g.tool])}</p>` : ""}<h${level} id="v-${esc(g.id)}-t">${esc(g.title)}</h${level}><p>${esc(g.text)}</p>${chapters}${script}${g.guide ? `<a class="more" href="${esc(g.guide)}">Guía escrita</a>` : ""}</div></article>`;
}
export const WRITTEN_GUIDES = [["webs", "Administrar Webs", "Permisos, decisiones, claves y conservación de versiones.", "/guias/webs/"], ["mcp", "Conectar el MCP de {marca}", "Claude y ChatGPT, paso a paso.", "/conectar/plane/"], ["correo", "Conectar Correo para agentes", "Tu buzón en tu asistente, con tus reglas.", "/conectar/correo/"], ["clickup", "Consultar datos de ClickUp", "Origen de datos.", "/conectar/clickup/"], ["movil", "Instala {marca} en tu móvil", "iPhone y Android, en un minuto.", "/guias/movil/"], ["plane", "Las fichas de cada aplicación", "Qué es, para qué sirve y cómo se entra.", "/aplicaciones/"]];
const count = (list) => {
  const ready = list.filter((g) => g.video), soon = list.length - ready.length;
  const minutes = Math.round(ready.reduce((t, g) => t + g.duration, 0) / 60);
  return [ready.length ? `${ready.length} ${ready.length === 1 ? "vídeo" : "vídeos"}${minutes ? ` · ${minutes} min` : ""}` : "", soon ? `${soon} en preparación` : ""].filter(Boolean).join(" · ");
};
export function guidesPage({ apps, guides, site, logo }) {
  const [featured, ...rest] = guides.guides;
  // Una sección por herramienta, en el orden de los filtros; en el móvil, cada una es una fila que se desliza.
  const groups = Object.entries(guides.tools).map(([tool, name]) => [tool, name, rest.filter((g) => g.tool === tool)]).filter(([, , list]) => list.length);
  const body = pageHead("Guías", "Vídeos cortos de cómo se usa cada herramienta, grabados por el equipo, y las guías escritas para conectar tu asistente.",
    filters("Filtrar por herramienta", [["all", "Todas"], ...Object.entries(guides.tools)]))
    + `<section class="section soft nx-guides" aria-labelledby="videos-title"><div class="wrap"><h2 id="videos-title" class="nx-brief-title">Vídeos</h2>${videoCard(featured, guides.tools, true)}${groups.map(([tool, name, list]) => `<section class="nx-vgroup" data-tool="${esc(tool)}" aria-labelledby="vg-${esc(tool)}"><header class="nx-vgroup-head"><h3 id="vg-${esc(tool)}">${esc(name)}</h3><p>${esc(count(list))}</p></header><div class="nx-vgrid nx-vrow">${list.map((g) => videoCard(g, guides.tools, false, { level: 4, tool: false })).join("")}</div></section>`).join("")}
  <p class="nx-footnote">Los vídeos de las demás herramientas se grabarán en un entorno de prueba, con datos de ejemplo.</p></div></section>
  <section class="section nx-written" id="escritas" aria-labelledby="written-title"><div class="wrap"><h2 id="written-title"><span class="light">Guías escritas.</span> Para hacerlo a tu ritmo.</h2>${doors(WRITTEN_GUIDES, " nx-explore-4")}</div></section>
  ${PLAYER}`;
  return layout({ title: `Guías · ${site.title}`, body, logo, apps, site, active: "guias" });
}

// --- Noticias: las releases de GitHub, tal cual. Sin releases leídas, un estado vacío. ------------
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function newsroomPage({ apps, news, site, logo }) {
  const items = news.example ? [] : sortNews(news.items);
  const name = (id) => apps.find((a) => a.id === id)?.name ?? id;
  const tools = [...new Set(items.map((n) => n.app ?? "casa"))];
  const months = [];
  for (const n of items) {
    const d = new Date(n.date), key = `${MONTHS[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
    (months.at(-1)?.[0] === key ? months.at(-1)[1] : months[months.push([key, []]) - 1][1]).push(n);
  }
  const day = (iso) => new Intl.DateTimeFormat("es", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso));
  const item = (n) => `<li class="nx-news-item" data-tool="${esc(n.app ?? "casa")}"><div class="news-meta">${n.app ? `<span class="tag">${esc(name(n.app))}</span>` : '<span class="tag tag-casa">Aviso</span>'}<time datetime="${esc(n.date)}">${day(n.date)}</time></div><h3>${esc(n.title)}</h3>${n.body ? `<div class="news-body">${renderMarkdown(n.body)}</div>` : ""}</li>`;
  const empty = `<div class="nx-card nx-empty-state"><h2 class="nx-brief-title">Todavía no hay noticias publicadas</h2><p>Los avisos de la casa y las novedades de cada aplicación aparecen aquí en cuanto se publican.</p></div>`;
  const body = pageHead("Noticias", "Los avisos de la casa y las novedades de cada aplicación, tal como se publican.",
    items.length ? filters("Filtrar noticias", [["all", "Todas"], ...tools.map((t) => [t, t === "casa" ? "Avisos de la casa" : name(t)])]) : "")
    + `<section class="section soft nx-newsroom"><div class="wrap">${items.length ? months.map(([m, list]) => `<section class="nx-news-week" aria-label="${esc(m)}"><h2 class="nx-brief-title">${esc(m[0].toUpperCase() + m.slice(1))}</h2><ul class="nx-news-list">${list.map(item).join("")}</ul></section>`).join("") : empty}
  <p class="nx-empty" hidden data-empty>No hay noticias de esta herramienta todavía.</p>
</div></section>`;
  return layout({ title: `Noticias · ${site.title}`, body, logo, apps, site, active: "noticias" });
}

// --- «Así funciona NEXO» en el Inicio con sesión ----------------------------------------------
export function introBlock(guides) {
  const v = guides.guides.find((g) => g.id === "nexo");
  if (!v?.video) return "";
  return `<aside class="nx-intro" aria-labelledby="intro-title" data-intro>
  <button class="nx-intro-poster" type="button" data-play="nexo" aria-label="Ver «${esc(v.title)}», ${clock(v.duration)}"><img src="/guias/video/${esc(v.video)}-mini.webp" alt="" width="384" height="216" loading="lazy">${PLAY}<span class="nx-len">${clock(v.duration)}</span></button>
  <div class="nx-intro-body"><h2 id="intro-title">${esc(v.title)}</h2><p>Medio minuto, con subtítulos: tu día, los avisos, el buscador, las aplicaciones y las guías.</p>
    <ol class="nx-intro-chapters" aria-label="Capítulos">${v.chapters.map((c) => `<li><button type="button" data-play="nexo" data-at="${c.at}">${esc(c.title)}</button></li>`).join("")}</ol></div>
  <button class="nx-icon-btn nx-intro-close" type="button" data-intro-close aria-label="Ocultar «${esc(v.title)}»">${CLOSE}</button>
</aside>`;
}

// Índice del buscador (Ctrl K): apps, páginas y guías. Rutas sin base; el cliente añade la suya.
export function searchIndex({ apps, extra = [], guides, site }) {
  return [
    ...[...apps, ...extra].map((a) => ({ kind: "App", name: a.name, text: a.tagline, href: resolveUrl(a.url, site), icon: a.id })),
    ...[["/", "Inicio", "Tus avisos y lo que tienes hoy"], ["/conexiones/", "Cómo se conecta todo", "{MARCA}, las herramientas, sus datos y conexiones"], ["/aplicaciones/", "Aplicaciones", "Qué hace cada una y cómo se conectan"], ["/guias/", "Guías", "Vídeos y guías paso a paso"], ["/noticias/", "Noticias", "Avisos de la casa y novedades"], ...(site.issuesEnabled ? [["/incidencias/", "Incidencias", "Crea una y sigue las tuyas"]] : [])]
      .map(([href, name, text]) => ({ kind: "Página", name, text, href, icon: "mcp" })),
    ...guides.guides.map((g) => ({ kind: g.video ? "Vídeo" : "Guía", name: g.title, text: g.text, href: `/guias/#v-${g.id}`, icon: g.icon })),
    ...WRITTEN_GUIDES.slice(0, 3).map(([ic, name, text, href]) => ({ kind: "Guía", name, text, href, icon: ic })),
  ];
}
