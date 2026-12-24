// Pure functions: data → HTML. No I/O, so that they can be tested. Titles in two weights, chips, yellow buttons, cards
// with a radius of 12 px, panels with a radius of 20 px and bands in NEXO's grey.
import ROLES from "../content/roles.json" with { type: "json" };
import { rail } from "./rail.mjs";
import { INSTALLATION } from "./installation.mjs";

export function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Resolves {planeUrl}, {vaultUrl}, {mcpUrl}, {correoUrl} and {workspace}. With no slug of the workspace, the deep links
// of Plane fall back to the root of Plane.
export function resolveUrl(template, site) {
  if (template.includes("{workspace}") && !site.workspaceSlug) return site.planeUrl;
  return template
    .replaceAll("{planeUrl}", site.planeUrl)
    .replaceAll("{vaultUrl}", site.vaultUrl)
    .replaceAll("{mcpUrl}", site.mcpUrl)
    .replaceAll("{correoUrl}", site.correoUrl)
    .replaceAll("{workspace}", encodeURIComponent(site.workspaceSlug ?? ""));
}

// The domain shown on the card: what the person recognizes in the browser's bar.
export function hostOf(url) {
  return /^https?:\/\//.test(url) ? new URL(url).host : "";
}

// A minimal and safe Markdown for the release notes: everything is escaped first and only paragraphs, lists, titles,
// `code`, **bold** and http(s) links are rebuilt. A loose https address in the text (already escaped) is a link too: up
// to the first space or quote, without the punctuation that ends the sentence. Inside `code` or a written link it is
// not touched.
const BARE = "https:\\/\\/(?:(?!&(?:quot|#39|lt|gt);)[^\\s<>])+";
const INLINE = new RegExp("`([^`]+)`|\\[([^\\]]+)\\]\\((https?:\\/\\/[^\\s)]+)\\)|" + BARE, "g");
export function renderMarkdown(source) {
  const inline = (text) =>
    esc(text)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(INLINE, (found, code, label, href) => {
        if (code !== undefined) return `<code>${code}</code>`;
        if (label !== undefined) return `<a href="${href}" rel="noopener">${label}</a>`;
        const [, address, after] = /^(.*?)([.,;:!?)]*)$/.exec(found);
        return `<a href="${address}" rel="noopener">${address}</a>${after}`;
      });

  const out = [];
  let list = null;
  let para = [];
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join(" ")}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<ul>${list.map((li) => `<li>${inline(li)}</li>`).join("")}</ul>`);
    list = null;
  };

  for (const raw of String(source ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    const item = line.match(/^[-*]\s+(.*)$/);
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (item) {
      flushPara();
      (list ??= []).push(item[1]);
    } else if (heading) {
      flushPara();
      flushList();
      out.push(`<h4>${inline(heading[1])}</h4>`);
    } else if (line === "") {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return out.join("\n");
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function sortNews(items) {
  return [...items].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

// Icons of the applications (public/brand/apps/).
export function icon(id, size = "") {
  return `<span class="tile${size ? ` tile-${size}` : ""}"><img src="/brand/apps/${esc(id)}.svg" alt="" width="60" height="60"></span>`;
}

const SUN_MOON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>';

const COPY_BUTTON = (target) =>
  `<button class="btn btn-sm" type="button" data-copy="${target}"><img src="/brand/apps/copiar.svg" alt="" width="18" height="18"><span>Copiar</span></button>`;

// Groups of the menu of applications: they say where each app lives.
export const GROUPS = [
  { id: "plane", title: "Dentro de Plane", text: "Una cuenta y unos permisos para las tres." },
  { id: "ia", title: "Para tu asistente de IA", text: "Conectores para Claude y ChatGPT." },
  { id: "equipo", title: "Del equipo", text: "Va aparte de las demás." },
];

// --- Navigation and footer of {MARCA} with a session: the same in the shell and in the pages of the team ---
// The navigation is the side bar of src/rail.mjs. The sections of the shell open by their anchor: inside the shell,
// without reloading; from a page, going back to «/».
export function teamHeader({ logo, site, active = "", shell = false }) {
  return rail({ logo, site, active, shell, matrix: ROLES });
}
export function teamFooter() {
  return `<footer class="shell-footer"><div class="wrap"><span>{COMPANY} {MARCA}</span><a href="/bienvenida/" data-welcome-link hidden>Tu bienvenida</a><a href="/guias/">Guías</a><a href="/conectar/">Guías de conexión</a><a href="${esc(INSTALLATION.plane)}/">Abrir Plane ↗</a></div></footer>`;
}

// `team: false` is the sign-in with no session (#96): the brand and the theme, with no menu, search box or footer,
// because everything else asks for a session.
export function layout({ title, body, logo, apps = [], site, active = "", head = "", team = true, module = "" }) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="{company} {MARCA}: las herramientas del equipo, cómo se usan y cómo se conectan.">
<meta name="theme-color" content="#333333">
<link rel="icon" href="/brand/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/brand/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" href="/brand/rubik-latin-variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/styles.css">
<link rel="stylesheet" href="/nexo-ui.css">
${team ? '<link rel="stylesheet" href="/_shell/v1/shell.css">\n<link rel="stylesheet" href="/paginas.css">\n' : ""}${head}<script src="/nexo-pre.js"></script>
</head>
<body class="nx${team ? " ox" : ""}"${module ? ` data-oiksys-module="${esc(module)}"` : ""}>
${team ? `<div class="ox-app">${teamHeader({ logo, site, active })}<div class="ox-main">` : `<header class="top">
  <div class="wrap top-row">
    <a class="logo" href="/" aria-label="{company} {MARCA}, inicio">${logo}</a>
    <div class="top-actions">
      <button class="theme" type="button" aria-label="Cambiar entre claro y oscuro" title="Claro / oscuro">${SUN_MOON}</button>
    </div>
  </div>
</header>`}
<main>
${body}
</main>
${team ? `${teamFooter()}</div></div>` : ""}
<div class="nx-toasts" aria-live="polite"></div>
<script src="/app.js" defer></script>
<script src="/chrome.js" type="module"></script>
<script src="/nexo-ui.js" type="module"></script>
<script src="/profile.js" type="module"></script>
</body>
</html>
`;
}

// Diagram of how everything is connected. Two drawings of the same map: wide for the desktop and tall for the phone, so
// that the text does not shrink. The list of routes tells it in words.
function dgNode(x, y, w, h, label, sub, cls = "") {
  const cx = x + w / 2;
  return `<g class="dg-node${cls ? ` ${cls}` : ""}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/><text class="dg-label" x="${cx}" y="${y + h / 2 - (sub ? 3 : -5)}">${esc(label)}</text>${sub ? `<text class="dg-sub" x="${cx}" y="${y + h / 2 + 15}">${esc(sub)}</text>` : ""}</g>`;
}

function dgEdge(d, id, { both = false, dashed = false } = {}) {
  return `<path class="dg-edge${dashed ? " dg-dashed" : ""}" d="${d}" marker-end="url(#${id})"${both ? ` marker-start="url(#${id})"` : ""}/>`;
}

function dgMarker(id) {
  return `<defs><marker id="${id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="dg-head" d="M0 0L10 5L0 10z"/></marker></defs>`;
}

function dgText(x, y, text, anchor = "middle") {
  return `<text class="dg-note" x="${x}" y="${y}" text-anchor="${anchor}">${esc(text)}</text>`;
}

// Mobile uses text links; desktop keeps the same graph with numbered direct curves.
function architectureDiagram(model, tall) {
  const nodes=new Map(model.nodes.map(node=>[node.id,node]));
  const connectionText = (edge,other,arrow) => `${arrow} ${other.name} · ${edge.type} · ${edge.label}`;
  if(tall) {
    const connections = node => `<ul class="nx-mobile-connections">${model.edges.filter(e=>e.from===node.id||e.to===node.id).map(edge=>{
      const outgoing=edge.from===node.id,other=nodes.get(outgoing?edge.to:edge.from);
      return `<li><a href="#${esc(other.target)}" data-architecture-${outgoing?"edge":"incoming"}="${esc(edge.from)}:${esc(edge.to)}">${esc(connectionText(edge,other,outgoing?"→":"←"))}</a></li>`;
    }).join("")}</ul>`;
    const box = node => `<article class="nx-mobile-node${node.id==="nexo"?" nx-mobile-nexo":""}" data-architecture-node="${esc(node.id)}"${node.app?` data-architecture-app="${esc(node.app)}"`:""}><h3><a href="#${esc(node.target)}" aria-label="Ver ${esc(node.name)}">${esc(node.name)}</a></h3><p>${esc(node.sub)}</p>${connections(node)}</article>`;
    const plane=nodes.get("plane");
    return `<div class="diagram-tall nx-layer-stack">${model.layers.map(layer=>`<section class="nx-mobile-layer" aria-label="${esc(layer.name)}"><h2>${esc(layer.name)}</h2>${layer.id==="motor"?`<section class="nx-mobile-engine" data-architecture-engine="plane" data-architecture-node="plane" data-architecture-app="plane"><h3><a href="#${esc(plane.target)}" aria-label="Ver ${esc(plane.name)}">${esc(plane.name)}</a></h3><p>${esc(plane.sub)}</p>${connections(plane)}${model.nodes.filter(n=>n.parent==="plane").map(box).join("")}</section>`:model.nodes.filter(n=>n.layer===layer.id).map(box).join("")}</section>`).join("")}</div>`;
  }
  const id="architecture-wide",width=1380,positions=new Map();
  for(const [column,layer] of model.layers.entries()) for(const node of model.nodes.filter(n=>n.layer===layer.id))
    positions.set(node.id,{node,column,x:[32,320,666,1050][column],y:90+node.row*90,w:[170,210,238,238][column],h:74});
  const plane=positions.get("plane"),children=[...positions.values()].filter(p=>p.node.parent==="plane");
  Object.assign(plane,{x:650,y:210,w:270,h:Math.max(...children.map(p=>p.y+p.h))+20-210});
  const centerY = p => p.node.id==="plane"?p.y+35:p.y+p.h/2;
  const height=Math.max(...[...positions.values()].map(p=>p.y+p.h+42));
  const edges=model.edges.map((edge,i)=>{
    const from=positions.get(edge.from),to=positions.get(edge.to),fy=centerY(from)+(edge.from==="claude"?(edge.to==="correo"?24:edge.to==="clickup"?-24:0):0),ty=centerY(to)+(edge.from==="mac"?24:0),key=`${edge.from}:${edge.to}`;
    // Keep number badges off crossings; the Chromium test checks every foreign curve.
    const numberAt={"personas:nexo":.7,"personas:issues":.7,"personas:webs":.8,"personas:vault":.8,"claude:mcp":.8,"mac:mcp":.9,"mcp:plane":.7,"buzon:recepcion":.65,"claude:correo":.7,"claude:clickup":.7,"meta:gateway":.49,"gateway:anuncios":.3,"walcu:crm":.61,"archivo-clickup:tableros":.46};
    let start,end,c1,c2,t=numberAt[key]??.5;
    if(from.column===to.column) {
      const left=from.column===3,x=left?from.x:from.x+from.w,outside=left?x-80:x+90;
      start=[x,fy];end=[left?to.x:to.x+to.w,ty];c1=[outside,fy];c2=[outside,ty];
    } else {
      const right=to.column>from.column,fx=right?from.x+from.w:from.x,tx=right?to.x:to.x+to.w,mx=(fx+tx)/2;
      start=[fx,fy];end=[tx,ty];c1=[mx,fy];c2=[mx,ty];
    }
    // The new connections go around the cards of Plane in the desktop diagram.
    const bends = { "gateway:anuncios": [[1030,454],[984,1034]], "walcu:crm": [[982,613],[798,1143]], "archivo-clickup:tableros": [[988,171],[1032,1287]] };
    if (bends[key]) [c1,c2] = bends[key];
    const point = axis => (1-t)**3*start[axis]+3*(1-t)**2*t*c1[axis]+3*(1-t)*t*t*c2[axis]+t**3*end[axis];
    const x=point(0),y=point(1),d=`M${start.join(" ")}C${c1.join(" ")} ${c2.join(" ")} ${end.join(" ")}`;
    return `<g data-architecture-edge="${esc(key)}" data-edge-type="${esc(edge.type)}"><title>${esc(from.node.name)} → ${esc(to.node.name)}: ${esc(edge.label)} (${esc(edge.type)})</title>${dgEdge(d,id,{dashed:edge.type==="web"})}<g class="dg-flow-number"><circle cx="${x}" cy="${y}" r="12"/><text x="${x}" y="${y+4}">${i+1}</text></g></g>`;
  }).join("");
  const nodeLink = p => {
    const {node,x,y,w,h}=p,engine=node.id==="plane";
    const shape=engine?`<rect class="dg-core" x="${x}" y="${y}" width="${w}" height="${h}" rx="18"/><text class="dg-core-label" x="${x+w/2}" y="${y+30}">${esc(node.name)}</text><text class="dg-sub" x="${x+w/2}" y="${y+51}">${esc(node.sub)}</text>`:dgNode(x,y,w,h,node.name,node.sub,node.id==="nexo"?"dg-center":"");
    return `<g data-architecture-node="${esc(node.id)}"${node.app?` data-architecture-app="${esc(node.app)}"`:""}><a href="#${esc(node.target)}" aria-label="Ver ${esc(node.name)}">${shape}</a></g>`;
  };
  const headings=model.layers.map((layer,i)=>`<text class="dg-core-label dg-start" x="${[32,320,650,1050][i]}" y="35">${esc(layer.name)}</text>`).join("");
  const legend=`<ol class="nx-edge-legend" aria-label="Conexiones del diagrama">${model.edges.map((edge,i)=>{
    const from=nodes.get(edge.from),to=nodes.get(edge.to);
    return `<li><span class="nx-edge-number" aria-hidden="true">${i+1}</span><span><a href="#${esc(from.target)}">${esc(from.name)}</a> → <a href="#${esc(to.target)}">${esc(to.name)}</a><br>${esc(edge.type)} · ${esc(edge.label)}</span></li>`;
  }).join("")}</ol>`;
  return `<div class="diagram-wide"><svg class="diagram" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-title"><title id="${id}-title">Cómo se conecta todo: personas, entradas, Plane-v2 y fuentes externas</title><desc>Los números de las flechas corresponden a la leyenda inferior. Plane gestiona proyectos y encargos de diseño.</desc>${dgMarker(id)}${headings}${edges}<g data-architecture-engine="plane">${nodeLink(plane)}${children.map(nodeLink).join("")}</g>${[...positions.values()].filter(p=>p!==plane&&!p.node.parent).map(nodeLink).join("")}</svg>${legend}</div>`;
}

export function diagramWide(model) {
  if (model) return architectureDiagram(model,false);
  const m = "dg-w";
  return `<svg class="diagram diagram-wide" viewBox="0 0 1180 580" role="img" aria-labelledby="dg-w-t">
<title id="dg-w-t">Cómo se conectan las aplicaciones de {company}</title>
${dgMarker(m)}
<rect class="dg-core" x="300" y="170" width="380" height="322" rx="20"/>
<text class="dg-core-label" x="490" y="198">Plane</text>
<text class="dg-sub" x="490" y="218">${esc(new URL(INSTALLATION.plane).host)}</text>
${dgNode(330, 86, 320, 76, "Anuncios", "resultados de las campañas")}
${dgNode(330, 232, 320, 76, "Proyectos y tareas", "el trabajo del día a día", "dg-in")}
${dgNode(330, 380, 320, 76, "Grapheus", "piezas de cada campaña", "dg-in")}
${dgNode(20, 16, 200, 64, "Meta Ads", "anuncios")}
${dgNode(20, 92, 200, 64, "Pasarela de Meta", "los trae a Anuncios")}
${dgNode(20, 318, 200, 64, "Vaultwarden", "contraseñas, va aparte", "dg-apart")}
${dgNode(760, 232, 180, 76, "MCP de Plane", new URL(INSTALLATION.mcp).host)}
${dgNode(1000, 86, 170, 76, "Correo para agentes", new URL(INSTALLATION.correo).host)}
${dgNode(1000, 232, 170, 76, "Claude y ChatGPT", "tus asistentes")}
${dgNode(1000, 380, 170, 76, "ClickUp", "solo para consultar", "dg-old")}
${dgNode(1000, 490, 170, 76, "Mac del diseñador", "plantillas")}
${dgEdge("M120 80V92", m)}
${dgEdge("M220 124H330", m)}
${dgEdge("M760 270H680", m, { both: true })}
${dgEdge("M1000 270H940", m)}
${dgEdge("M1085 162V232", m, { both: true })}
${dgEdge("M1000 528H900V308", m, { both: true })}
${dgEdge("M1085 380V308", m)}
${dgEdge("M1000 418H920V308", m, { dashed: true })}
${dgEdge("M800 308V418H650", m, { both: true })}
${dgText(1077, 202, "leer y escribir", "end")}
${dgText(740, 410, "plantillas")}
${dgText(1077, 350, "consulta", "end")}
${dgText(960, 410, "importar")}
</svg>`;
}

export function diagramTall(model) {
  if (model) return architectureDiagram(model,true);
  const m = "dg-t";
  return `<svg class="diagram diagram-tall" viewBox="0 0 360 728" role="img" aria-labelledby="dg-t-t">
<title id="dg-t-t">Cómo se conectan las aplicaciones de {company}</title>
${dgMarker(m)}
${dgNode(10, 8, 164, 56, "Meta Ads", "anuncios")}
${dgNode(10, 94, 164, 56, "Pasarela de Meta", "los trae a Anuncios")}
${dgNode(186, 8, 164, 56, "Vaultwarden", "va aparte", "dg-apart")}
<rect class="dg-core" x="4" y="186" width="352" height="226" rx="18"/>
<text class="dg-core-label dg-start" x="18" y="216">Plane</text>
${dgNode(186, 94, 164, 56, "Anuncios", "resultados")}
${dgNode(16, 232, 328, 70, "Proyectos y tareas", "el día a día", "dg-in")}
${dgNode(16, 318, 328, 70, "Grapheus", "piezas de cada campaña", "dg-in")}
${dgNode(10, 456, 340, 60, "MCP de Plane", new URL(INSTALLATION.mcp).host)}
${dgNode(10, 562, 164, 60, "Claude y ChatGPT", "tus asistentes")}
${dgNode(186, 562, 164, 60, "Mac del diseñador", "plantillas")}
${dgNode(10, 662, 164, 60, "Correo para agentes", "tu buzón")}
${dgNode(186, 662, 164, 60, "ClickUp", "solo consultar", "dg-old")}
${dgEdge("M92 64V94", m)}
${dgEdge("M174 122H186", m)}
${dgEdge("M180 412V456", m, { both: true })}
${dgEdge("M92 562V516", m)}
${dgEdge("M268 562V516", m, { both: true })}
${dgEdge("M92 622V662", m, { both: true })}
${dgEdge("M186 692H180V592H174", m)}
${dgEdge("M350 692H356V486H350", m, { dashed: true })}
${dgText(86, 646, "leer y escribir", "end")}
${dgText(346, 646, "importar", "end")}
${dgText(276, 540, "plantillas", "start")}
</svg>`;
}

export function appPage({ app, apps = [], site, logo }) {
  const href = resolveUrl(app.url, site);
  const host = app.host ?? hostOf(href);
  const body = `<section class="hero hero-sm">
  <div class="wrap">
    <p class="crumbs"><a href="/aplicaciones/">Aplicaciones</a> <span aria-hidden="true">›</span> ${esc(app.name)}</p>
    <div class="sheet-head">
      ${icon(app.id, "lg")}
      <div>
        <h1>${esc(app.name)}</h1>
        <p class="lead">${esc(app.tagline)}${host ? ` · <span class="host">${esc(host)}</span>` : ""}</p>
      </div>
    </div>
    <div class="actions">
      <a class="btn" href="${esc(href)}">${esc(app.action)}</a>
      ${app.guide ? `<a class="btn btn-outline" href="${esc(app.guide)}">Guía para Claude y ChatGPT</a>` : ""}
    </div>
  </div>
</section>
<section class="section soft">
  <div class="wrap">
    <div class="board">
      <div class="board-col">
        <h2 class="h3">Qué es</h2>
        <p>${esc(app.what)}</p>
        <h2 class="h3">Para qué sirve</h2>
        <ul class="checks">${app.uses.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>
      </div>
      <div class="board-col">
        <h2 class="h3">Cómo se entra</h2>
        <ol class="steps">${app.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
        ${app.connects?.length ? `<h2 class="h3">Con qué se conecta</h2>
        <ul class="links">${app.connects.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
        <a class="more" href="/aplicaciones/#conexiones">Ver el mapa completo</a>` : ""}
      </div>
    </div>
  </div>
</section>`;
  return layout({ title: `${app.name} · ${site.title}`, body, logo, apps, site, active: "aplicaciones" });
}

export function claudeSteps(name, url, after) {
  return `<ol class="steps">
  <li>En <b>claude.ai</b>, abre <b>Customize → Connectors</b> (Personalizar → Conectores).</li>
  <li>Pulsa <b>+ Add → Add custom connector</b>. Si tu organización ya lo ofrece, elígelo y pulsa <b>Connect</b>.</li>
  <li>Nombre: <code>${esc(name)}</code>. URL: ${url}. Pulsa <b>Continue</b> y revisa la autenticación.</li>
  <li>Termina de añadirlo y pulsa <b>Connect</b>. ${after}</li>
</ol>
<p class="aside">En Team y Enterprise debe estar habilitado antes por una persona con permisos para gestionar conectores. Después, cada persona conecta su propia cuenta.</p>
<p class="aside untested">Ruta contrastada con la <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp" rel="noopener">ayuda de Claude</a>, consultada el 23 oct 2026. Aún no se han probado con una cuenta real.</p>`;
}

// The way given by OpenAI's help «Connecting custom MCP servers in ChatGPT», looked up on 23 Oct 2026: it is added from
// Plugins and the developer mode is no longer needed.
const OPENAI_HELP = "https://developers.openai.com/api/docs/guides/custom-mcp-server";

export function chatgptSteps(name, url, after, { dcr = true } = {}) {
  return `<ol class="steps">
  <li>En <b>chatgpt.com</b>, en la web, abre <b>Plugins</b>, pulsa <b>+</b> y elige <b>Add custom MCP server</b>.</li>
  <li>Nombre: <code>${esc(name)}</code>. En <b>Connection → Server URL</b>, la URL: ${url}.</li>
  <li>Autenticación: <b>OAuth</b>.${dcr ? " Si pregunta por el registro del cliente, elige el automático (DCR)." : ""}</li>
  <li>Lee el aviso de riesgo, marca <b>I understand and want to continue</b> y pulsa <b>Create as a plugin</b>.</li>
  <li>Instala el plugin. ${after} Para usarlo, escribe <b>@</b> en el chat y elígelo.</li>
</ol>
<p class="aside">Se configura desde ChatGPT en la web. Añadir y usar el conector depende de los permisos y restricciones del espacio de trabajo. Si no ves la opción, avisa a quien administra {marca}.</p>
<p class="aside untested">Pasos sacados de la <a href="${OPENAI_HELP}" rel="noopener">documentación de OpenAI</a>, consultada el 23 oct 2026. Aún no se han probado con una cuenta real.</p>`;
}

export function connectPage({ apps = [], site, logo }) {
  const body = `<section class="band band-hero">
  <div class="wrap">
    <span class="chip chip-yellow">Guías de IA</span>
    <h1>Conecta tu asistente <em>con {company}</em>.</h1>
    <p>Claude y ChatGPT pueden trabajar con Plane, con tu correo y con los datos de ClickUp durante la migración a través de tres conectores. Cada uno se añade una vez, con tu cuenta, y tú eliges qué puede hacer.</p>
  </div>
</section>
<section class="section soft">
  <div class="wrap">
    <div class="guide-pair">
      <article class="card guide-sheet">
        ${icon("mcp")}
        <h2 class="h3">MCP de {marca}</h2>
        <p class="card-text">Tu asistente consulta y crea tareas en Plane y accede a las herramientas conectadas según tus permisos.</p>
        <ul class="checks"><li>Una dirección para todo el equipo</li><li>Entras con tu cuenta de Plane</li><li>Eliges los permisos por áreas</li></ul>
        <a class="btn" href="/conectar/plane/">Ver la guía</a>
      </article>
      <article class="card guide-sheet">
        ${icon("correo")}
        <h2 class="h3">Correo para agentes</h2>
        <p class="card-text">Tu asistente busca y lee tu correo y escribe a las personas que tú permitas.</p>
        <ul class="checks"><li>Una dirección por buzón</li><li>Lo preparas tú en ${esc(hostOf(site.correoUrl))}</li><li>El envío empieza apagado</li></ul>
        <a class="btn" href="/conectar/correo/">Ver la guía</a>
      </article>
      <article class="card guide-sheet">
        ${icon("clickup")}
        <h2 class="h3">ClickUp (origen temporal)</h2>
        <p class="card-text">Tu asistente consulta los datos de ClickUp durante la migración.</p>
        <ul class="checks"><li>El conector oficial de ClickUp</li><li>Entras con tu cuenta de ClickUp</li><li>Solo para consultar</li></ul>
        <a class="btn" href="/conectar/clickup/">Ver la guía</a>
      </article>
    </div>
    <div class="board board-one">
      <div class="board-col">
        <h2 class="h3">Lo que conviene saber</h2>
        <ul class="checks">
          <li>Ninguno te pide una clave para pegar en el chat. Entras en la web de cada servicio y apruebas el acceso.</li>
          <li>En los planes Team y Enterprise de Claude o ChatGPT, un administrador tiene que habilitar antes los conectores personalizados.</li>
          <li>El asistente actúa en tu nombre: ve lo mismo que tú, o menos si se lo limitas.</li>
          <li>Puedes retirar el acceso cuando quieras, sin borrar nada de Plane, de tu correo ni de ClickUp.</li>
        </ul>
      </div>
    </div>
  </div>
</section>`;
  return layout({ title: `Guías de IA · ${site.title}`, body, logo, apps, site, active: "guias" });
}

export function connectPlanePage({ apps = [], site, logo }) {
  const url = esc(site.mcpUrl);
  const after = "Se abre Plane: entra con tu cuenta y aprueba los permisos.";
  const body = `<section class="band band-hero">
  <div class="wrap">
    <p class="crumbs"><a href="/guias/">Guías</a> <span aria-hidden="true">›</span> MCP de {marca}</p>
    <span class="chip chip-yellow">MCP de {marca}</span>
    <h1>Plane, <em>dentro de Claude y ChatGPT</em>.</h1>
    <p>Con el MCP de {marca}, tu asistente trabaja en Plane con tu cuenta y solo con los permisos que tú apruebes. Esta es la dirección que vas a necesitar:</p>
    <div class="copy">
      <code id="mcp-url">${url}</code>
      ${COPY_BUTTON("#mcp-url")}
    </div>
  </div>
</section>
<section class="section soft">
  <div class="wrap">
    <span class="chip">Paso a paso</span>
    <h2><span class="light">Añádelo una vez.</span> Elige tu asistente.</h2>
    <div class="clients">
      <article class="card" id="claude">
        <h3>Claude</h3>
        ${claudeSteps("Plane", `<code>${url}</code>`, after)}
      </article>
      <article class="card" id="chatgpt">
        <h3>ChatGPT</h3>
        ${chatgptSteps("Plane", `<code>${url}</code>`, after)}
      </article>
    </div>
    <div class="board">
      <div class="board-col">
        <h2 class="h3">Qué pasa al conectar</h2>
        <ol class="steps">
          <li>Tu asistente abre Plane en el navegador. Entra con tu cuenta.</li>
          <li>Revisa qué permisos se conceden al asistente y autoriza solo lo que necesites.</li>
          <li>Plane crea un acceso a tu nombre, llamado «MCP · <i>nombre del asistente</i>», que dura 90 días.</li>
          <li>Para cortarlo, revoca ese acceso desde tus ajustes de Plane.</li>
        </ol>
      </div>
      <div class="board-col">
        <h2 class="h3">Para quien programa</h2>
        <p>Claude Code:</p>
        <pre><code>claude mcp add --transport http plane ${url}</code></pre>
        <p>Después, dentro de Claude Code, escribe <code>/mcp</code>, elige <code>plane</code> y entra.</p>
        <p>Codex:</p>
        <pre><code>codex mcp add plane --url ${url}
codex mcp login plane</code></pre>
      </div>
    </div>
  </div>
</section>`;
  return layout({ title: `MCP de {marca} · ${site.title}`, body, logo, apps, site, active: "guias" });
}

export function connectCorreoPage({ apps = [], site, logo }) {
  const correo = esc(site.correoUrl);
  const yourUrl = `<code>${correo}/mcp/…</code> (la tuya, la que copiaste)`;
  const after = "Entra con el código que te llega al correo, comprueba que es tu buzón y pulsa <b>Autorizar</b>.";
  const body = `<section class="band band-hero">
  <div class="wrap">
    <p class="crumbs"><a href="/guias/">Guías</a> <span aria-hidden="true">›</span> Correo para agentes</p>
    <span class="chip chip-yellow">Correo para agentes</span>
    <h1>Tu correo, <em>en Claude y ChatGPT</em>, con tus reglas.</h1>
    <p>Lo preparas tú en ${esc(hostOf(site.correoUrl))}: conectas tu buzón, eliges qué puede leer el asistente y a quién puede escribir, y copias tu dirección de conector.</p>
    <div class="actions">
      <a class="btn" href="${correo}">Abrir ${esc(hostOf(site.correoUrl))}</a>
    </div>
  </div>
</section>
<section class="section soft">
  <div class="wrap">
    <span class="chip">Paso 1</span>
    <h2><span class="light">Prepara tu buzón.</span> En ${esc(hostOf(site.correoUrl))}.</h2>
    <div class="board">
      <div class="board-col">
        <ol class="steps">
          <li>Abre <a href="${correo}">${esc(hostOf(site.correoUrl))}</a> y escribe tu correo de la empresa. Te llega un código para entrar.</li>
          <li><b>Conecta tu correo</b> con su contraseña. Solo se escribe en esa web, y se guarda cifrada. Nunca se la des al asistente.</li>
          <li><b>Elige qué puede leer</b>: carpetas, remitentes que quieras ocultar, antigüedad y adjuntos.</li>
          <li><b>Elige a quién puede escribir.</b> El envío empieza apagado; actívalo solo si lo necesitas.</li>
          <li>Revisa la muestra de correos que verá tu asistente y <b>copia la dirección de tu conector</b>. Tiene esta forma: <code>${correo}/mcp/…</code></li>
        </ol>
      </div>
      <div class="board-col">
        <h2 class="h3">Lo que está garantizado</h2>
        <ul class="checks">
          <li>Solo puedes conectar tu propio correo. Los buzones compartidos los añade el administrador.</li>
          <li>Lo que ocultas no existe para el asistente: no aparece ni en búsquedas ni en recuentos.</li>
          <li>Cada correo que envía va firmado con el nombre del agente, la tarea y «Enviado automáticamente desde tu buzón en tu nombre».</li>
          <li>Puedes cambiar las reglas cuando quieras, sin volver a escribir la contraseña.</li>
        </ul>
      </div>
    </div>
    <span class="chip chip-gap">Paso 2</span>
    <h2><span class="light">Añádelo a tu asistente.</span> Con tu dirección.</h2>
    <div class="clients">
      <article class="card" id="claude">
        <h3>Claude</h3>
        ${claudeSteps("Correo", yourUrl, after)}
      </article>
      <article class="card" id="chatgpt">
        <h3>ChatGPT</h3>
        ${chatgptSteps("Correo", yourUrl, after)}
      </article>
    </div>
    <div class="board board-one">
      <div class="board-col">
        <h2 class="h3">Para cortar el acceso</h2>
        <p>En la ficha de tu buzón, en ${esc(hostOf(site.correoUrl))}:</p>
        <ul class="checks">
          <li><b>Revocar accesos de agentes</b>: los asistentes dejan de entrar y tendrán que pedir permiso otra vez. Tu buzón sigue conectado.</li>
          <li><b>Borrar conector y contraseña</b>: se borra todo, también la contraseña guardada.</li>
        </ul>
      </div>
    </div>
  </div>
</section>`;
  return layout({ title: `Correo para agentes · ${site.title}`, body, logo, apps, site, active: "guias" });
}

export function connectClickupPage({ apps = [], site, logo }) {
  const url = "https://mcp.clickup.com/mcp";
  const body = `<section class="band band-hero">
  <div class="wrap">
    <p class="crumbs"><a href="/guias/">Guías</a> <span aria-hidden="true">›</span> ClickUp (origen temporal)</p>
    <span class="chip chip-yellow">ClickUp (origen temporal)</span>
    <h1>Las campañas anteriores, <em>a mano en tu asistente</em>.</h1>
    <p>ClickUp es origen de datos durante la migración. El trabajo de diseño está en Plane. Conecta el conector oficial de ClickUp para consultar esos datos.</p>
    <div class="warn">
      <strong>Solo para consultar.</strong> El conector de ClickUp también puede crear y editar tareas. Desactiva sus herramientas de escritura si tu plan lo permite y, si no, no le pidas que cree, mueva, comente ni cambie nada en ClickUp.
    </div>
  </div>
</section>
<section class="section soft">
  <div class="wrap">
    <span class="chip">Paso a paso</span>
    <h2><span class="light">Añádelo una vez.</span> Elige tu asistente.</h2>
    <div class="clients">
      <article class="card" id="claude">
        <h3>Claude</h3>
        <ol class="steps">
          <li>En <b>claude.ai</b>, abre <b>Ajustes → Conectores</b>.</li>
          <li>Busca <b>ClickUp</b>, el conector publicado por ClickUp, y pulsa <b>Conectar</b>.</li>
          <li>Inicia sesión en ClickUp y autoriza el workspace <b>{company}</b>.</li>
          <li>Si no aparece en la lista, usa <b>Añadir conector personalizado</b> con la URL <code>${url}</code>.</li>
          <li>En los permisos del conector, <b>desactiva las herramientas de escritura</b> si tu plan lo permite.</li>
        </ol>
      </article>
      <article class="card" id="chatgpt">
        <h3>ChatGPT</h3>
        ${chatgptSteps("ClickUp", `<code>${url}</code>`, "Entra en ClickUp, elige el workspace <b>{company}</b> y autoriza. La misma regla: <b>solo consultar</b>.", { dcr: false })}
      </article>
    </div>
    <div class="board">
      <div class="board-col">
        <h2 class="h3">Para tener en cuenta</h2>
        <ul class="checks">
          <li>En los planes Team y Enterprise de Claude o ChatGPT, un administrador tiene que habilitar antes los conectores personalizados.</li>
          <li>En ClickUp, solo los propietarios y administradores del workspace pueden configurar conectores. Si te sale un error de permisos, avisa a quien administra {marca}.</li>
          <li>Cada persona ve en ClickUp lo mismo que ya veía con su cuenta.</li>
        </ul>
      </div>
      <div class="board-col">
        <h2 class="h3">Traer una campaña a Plane <span class="soon">En preparación</span></h2>
        <p>Pídeselo a tu agente con el conector de Plane: «importa desde ClickUp la tarea <i>URL de la tarea</i>». La creará como pieza en el proyecto del cliente, con sus pasos, comentarios y adjuntos. Se avisará cuando esté disponible.</p>
        <p class="aside">Fuente: <a href="https://developer.clickup.com/docs/connect-an-ai-assistant-to-clickups-mcp-server-1" rel="noopener">ClickUp, «Connect an AI assistant to ClickUp's MCP server»</a>. Los nombres de los menús pueden variar un poco según la versión de cada aplicación.</p>
      </div>
    </div>
  </div>
</section>`;
  return layout({ title: `ClickUp (origen temporal) · ${site.title}`, body, logo, apps, site, active: "guias" });
}
