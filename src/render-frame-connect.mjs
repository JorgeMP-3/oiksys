// «Cómo se conecta» and the connector guides inside the new frame (#946): the content of today's pages
// (/conexiones/, /conectar/…), re-laid with the frame's components. Today's pages stay as they are.
// The drawing of the map and the steps for Claude and ChatGPT are today's own (src/render.mjs), with the frame's
// classes; the rest of the guides' copy is written here, build-side like today's, so it is not shipped to every
// page inside es.js. tests/frame-entry.test.mjs compares each page with today's, text by text.
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { frameDocument } from "./render-frame.mjs";
import { chatgptSteps, claudeSteps, diagramWide, esc, hostOf } from "./render.mjs";
import { architectureText } from "./render-architecture.mjs";

// Today's markup with the frame's classes. A class that is not known here stops the build: nothing unstyled.
function reclass(html, names) {
  return html.replace(/class="([^"]+)"/g, (_, list) => `class="${list.split(/\s+/).map((name) => names[name] ?? (() => { throw new Error(`frame: class without a frame name: ${name}`); })()).join(" ")}"`);
}
const DIAGRAM = { diagram: "ok-dg", "diagram-wide": "ok-dg-wide", "nx-edge-legend": "ok-dg-legend", "nx-edge-number": "ok-dg-n",
  ...Object.fromEntries(["node", "center", "core", "label", "sub", "core-label", "start", "edge", "dashed", "head", "flow-number"].map((name) => [`dg-${name}`, `ok-dg-${name}`])) };

// The same graph in words, for a narrow screen: each layer, its boxes and, under each box, where it connects.
function mapInWords(model) {
  const t = T.connections, nodes = new Map(model.nodes.map((node) => [node.id, node]));
  const links = (node) => `<ul class="ok-prose">${model.edges.filter((edge) => edge.from === node.id || edge.to === node.id).map((edge) => {
    const out = edge.from === node.id, other = nodes.get(out ? edge.to : edge.from);
    return `<li><a href="#${esc(other.target)}">${esc(`${out ? "→" : "←"} ${other.name} · ${edge.type} · ${edge.label}`)}</a></li>`;
  }).join("")}</ul>`;
  const box = (node, inside = "") => `<article class="ok-card${node.id === "nexo" || node.id === "plane" ? " is-sunk" : ""}"><h4 class="ok-item-title"><a href="#${esc(node.target)}" aria-label="${esc(t.see(node.name))}">${esc(node.name)}</a></h4><p class="ok-meta">${esc(node.sub)}</p>${links(node)}${inside}</article>`;
  const layer = (l) => {
    const own = model.nodes.filter((node) => node.layer === l.id && !node.parent && node.id !== "plane"), plane = l.id === "motor" ? nodes.get("plane") : null;
    return `<section aria-label="${esc(l.name)}"><h3 class="ok-label">${esc(l.name)}</h3><div class="ok-grid">${plane ? box(plane, model.nodes.filter((node) => node.parent === "plane").map((node) => box(node)).join("")) : ""}${own.map((node) => box(node)).join("")}</div></section>`;
  };
  return `<div class="ok-dg-tall">${model.layers.map(layer).join("\n")}</div>`;
}

export function connectionsPage({ site, lockup, model, text }) {
  const t = T.connections;
  const tool = (app) => `<article class="ok-card ok-app-card" id="app-${esc(app.id)}" aria-labelledby="app-${esc(app.id)}-t">
<header class="ok-app-head"><img src="/brand/apps/${esc(app.id)}.svg" alt="" width="40" height="40"><h3 class="ok-item-title" id="app-${esc(app.id)}-t">${esc(app.name)}</h3></header>
<dl class="ok-facts"><dt>${esc(t.address)}</dt><dd><a class="ok-link" href="${esc(app.public_url)}">${esc(hostOf(app.public_url) || app.public_url)}</a></dd><dt>${esc(t.data)}</dt><dd>${app.data_sources.map(esc).join(" · ")}</dd><dt>${esc(t.how)}</dt><dd>${app.connections.map(esc).join(" · ")}</dd></dl>
<a class="ok-link" href="${PAGES.aplicaciones}#app-${esc(app.id)}">${esc(t.sheet)}</a>
</article>`;
  const part = (node) => `<article class="ok-card" id="${esc(node.target)}" aria-labelledby="${esc(node.target)}-t"><h3 class="ok-item-title" id="${esc(node.target)}-t">${esc(node.name)}</h3><div class="ok-prose"><p>${esc(node.what)}</p></div></article>`;
  // The text of «Qué vive dónde»: its first heading names the section, the others its parts; the table is the frame's.
  // A table is named by the heading above it, and so is the box that scrolls it: in one pass, in the text's order.
  let headings = 0, above = "";
  const where = architectureText(text)
    .replace(/<h2>([\s\S]*?)<\/h2>|<div class="nx-ownership"><table role="table">/g, (table, inner) => {
      if (inner === undefined) return `<div class="ok-table-wrap" tabindex="0" role="group" aria-labelledby="${above}"><table class="ok-table is-rows is-text" role="table" aria-labelledby="${above}">`;
      above = `ok-c-where-${headings}`;
      return headings++ ? `<h3 class="ok-item-title" id="${above}">${inner}</h3>` : `<h2 class="ok-h2" id="${above}">${inner}</h2>`;
    })
    // The phone form of the frame's data table (frame.css, `.ok-table.is-rows.is-text`): the text already brings the
    // roles and the name of each cell's column, under today's attribute.
    .replaceAll(' data-label="', ' data-ok-label="')
    .replaceAll("<p>", '<div class="ok-prose"><p>').replaceAll("</p>", "</p></div>").replaceAll("<ul>", '<ul class="ok-prose">');
  return frameDocument({ site, lockup, title: t.pageTitle, current: "conexiones", back: "/conexiones/", script: "/_frame/v1/page.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(model.intro)}</p></div>
<a class="ok-link" href="#que-vive-donde">${esc(t.where)}</a>
</header>
<section class="ok-section" aria-labelledby="ok-c-map">
<h2 class="ok-sr" id="ok-c-map">${esc(t.map)}</h2>
<figure class="ok-map">${reclass(diagramWide(model), DIAGRAM)}${mapInWords(model)}<figcaption class="ok-meta">${esc(t.caption)}</figcaption></figure>
</section>
<section class="ok-section" aria-labelledby="ok-c-tools">
<h2 class="ok-h2" id="ok-c-tools">${esc(t.tools)}</h2>
<div class="ok-grid">
${model.apps.map(tool).join("\n")}
</div>
</section>
<section class="ok-section" aria-labelledby="ok-c-parts">
<h2 class="ok-h2" id="ok-c-parts">${esc(t.parts)}</h2>
<div class="ok-grid">
${model.nodes.filter((node) => !node.app).map(part).join("\n")}
</div>
</section>
<section class="ok-section ok-doc" id="que-vive-donde">
${where}
</section>` });
}

// --- The connector guides -------------------------------------------------------------------------------

// Today's steps (an ordered list and its notes), as prose of the frame.
const steps = (html) => `<div class="ok-prose">${html.replaceAll(' class="steps"', "").replace(/ class="aside(?: untested)?"/g, "")}</div>`;
const checks = (items) => `<ul class="ok-prose">${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
const card = (title, body, { id = "", level = 3 } = {}) => `<article class="ok-card"${id ? ` id="${id}"` : ""}><h${level} class="ok-item-title">${title}</h${level}>${body}</article>`;
const pair = (...cards) => `<div class="ok-grid is-pairs">${cards.join("\n")}</div>`;
// Claude and ChatGPT side by side, under the line that says what the block is.
const clients = (label, title, claude, chatgpt) => `<section class="ok-section">
<p class="ok-label">${label}</p><h2 class="ok-h2">${title}</h2>
${pair(card("Claude", claude, { id: "claude" }), card("ChatGPT", chatgpt, { id: "chatgpt" }))}
</section>`;
function guide({ site, lockup, key, back, crumb, title, lede, extra = "", body }) {
  const t = T.connect;
  return frameDocument({ site, lockup, title: `${crumb ?? t.hub} · {marca}`, current: "guias", back, script: "/_frame/v1/connect.js", main: `<header class="ok-ph">
<div class="ok-ph-main">${crumb ? `<ol class="ok-crumbs"><li><a href="${PAGES.guias}">${esc(t.guides)}</a></li><li><a href="${PAGES.conectar}">${esc(t.hub)}</a></li><li aria-current="page">${crumb}</li></ol>` : `<p class="ok-label">${esc(t.hub)}</p>`}
<h1 class="ok-h1">${title}</h1><p class="ok-lede">${lede}</p></div>
</header>
${extra}
${body}` });
}

export function connectHubPage({ site, lockup }) {
  const t = T.connect;
  const sheet = (icon, title, text, points, href) => `<article class="ok-card ok-app-card">
<header class="ok-app-head"><img src="/brand/apps/${icon}.svg" alt="" width="40" height="40"><h2 class="ok-item-title">${title}</h2></header>
<p>${text}</p>
${checks(points)}
<div class="ok-app-actions"><a class="ok-btn is-sm" href="${href}">${esc(t.open)}</a></div>
</article>`;
  return guide({ site, lockup, back: "/conectar/", title: "Conecta tu asistente con {company}.",
    lede: "Claude y ChatGPT pueden trabajar con Plane, con tu correo y con los datos de ClickUp durante la migración a través de tres conectores. Cada uno se añade una vez, con tu cuenta, y tú eliges qué puede hacer.",
    body: `<section class="ok-section">
<div class="ok-grid is-fill">
${sheet("mcp", "MCP de {marca}", "Tu asistente consulta y crea tareas en Plane y accede a las herramientas conectadas según tus permisos.", ["Una dirección para todo el equipo", "Entras con tu cuenta de Plane", "Eliges los permisos por áreas"], PAGES["conectar-plane"])}
${sheet("correo", "Correo para agentes", "Tu asistente busca y lee tu correo y escribe a las personas que tú permitas.", ["Una dirección por buzón", "Lo preparas tú en " + hostOf(site.correoUrl), "El envío empieza apagado"], PAGES["conectar-correo"])}
${sheet("clickup", "ClickUp (origen temporal)", "Tu asistente consulta los datos de ClickUp durante la migración.", ["El conector oficial de ClickUp", "Entras con tu cuenta de ClickUp", "Solo para consultar"], PAGES["conectar-clickup"])}
</div>
</section>
<section class="ok-section">
${card("Lo que conviene saber", checks([
    "Ninguno te pide una clave para pegar en el chat. Entras en la web de cada servicio y apruebas el acceso.",
    "En los planes Team y Enterprise de Claude o ChatGPT, un administrador tiene que habilitar antes los conectores personalizados.",
    "El asistente actúa en tu nombre: ve lo mismo que tú, o menos si se lo limitas.",
    "Puedes retirar el acceso cuando quieras, sin borrar nada de Plane, de tu correo ni de ClickUp.",
  ]), { level: 2 })}
</section>` });
}

export function connectPlaneFramePage({ site, lockup }) {
  const t = T.connect, url = esc(site.mcpUrl), after = "Se abre Plane: entra con tu cuenta y aprueba los permisos.";
  return guide({ site, lockup, back: "/conectar/plane/", crumb: "MCP de {marca}", title: "Plane, dentro de Claude y ChatGPT.",
    lede: "Con el MCP de {marca}, tu asistente trabaja en Plane con tu cuenta y solo con los permisos que tú apruebes. Esta es la dirección que vas a necesitar:",
    extra: `<div class="ok-copy"><code id="ok-mcp-url">${url}</code><button class="ok-btn is-sm" type="button" data-ok-copy="ok-mcp-url">${esc(t.copy)}</button></div>`,
    body: `${clients("Paso a paso", "Añádelo una vez. Elige tu asistente.", steps(claudeSteps("Plane", `<code>${url}</code>`, after)), steps(chatgptSteps("Plane", `<code>${url}</code>`, after)))}
<section class="ok-section">
${pair(card("Qué pasa al conectar", `<ol class="ok-prose">
<li>Tu asistente abre Plane en el navegador. Entra con tu cuenta.</li>
<li>Revisa qué permisos se conceden al asistente y autoriza solo lo que necesites.</li>
<li>Plane crea un acceso a tu nombre, llamado «MCP · <i>nombre del asistente</i>», que dura 90 días.</li>
<li>Para cortarlo, revoca ese acceso desde tus ajustes de Plane.</li>
</ol>`, { level: 2 }), card("Para quien programa", `<div class="ok-prose">
<p>Claude Code:</p>
<pre><code>claude mcp add --transport http plane ${url}</code></pre>
<p>Después, dentro de Claude Code, escribe <code>/mcp</code>, elige <code>plane</code> y entra.</p>
<p>Codex:</p>
<pre><code>codex mcp add plane --url ${url}
codex mcp login plane</code></pre>
</div>`, { level: 2 }))}
</section>` });
}

export function connectCorreoFramePage({ site, lockup }) {
  const correo = esc(site.correoUrl), host = esc(hostOf(site.correoUrl));
  const yourUrl = `<code>${correo}/mcp/…</code> (la tuya, la que copiaste)`;
  const after = "Entra con el código que te llega al correo, comprueba que es tu buzón y pulsa <b>Autorizar</b>.";
  return guide({ site, lockup, back: "/conectar/correo/", crumb: "Correo para agentes", title: "Tu correo, en Claude y ChatGPT, con tus reglas.",
    lede: `Lo preparas tú en ${host}: conectas tu buzón, eliges qué puede leer el asistente y a quién puede escribir, y copias tu dirección de conector.`,
    extra: `<p><a class="ok-btn" href="${correo}">Abrir ${host}</a></p>`,
    body: `<section class="ok-section">
<p class="ok-label">Paso 1</p><h2 class="ok-h2">Prepara tu buzón. En ${host}.</h2>
${pair(`<article class="ok-card"><ol class="ok-prose">
<li>Abre <a href="${correo}">${host}</a> y escribe tu correo de la empresa. Te llega un código para entrar.</li>
<li><b>Conecta tu correo</b> con su contraseña. Solo se escribe en esa web, y se guarda cifrada. Nunca se la des al asistente.</li>
<li><b>Elige qué puede leer</b>: carpetas, remitentes que quieras ocultar, antigüedad y adjuntos.</li>
<li><b>Elige a quién puede escribir.</b> El envío empieza apagado; actívalo solo si lo necesitas.</li>
<li>Revisa la muestra de correos que verá tu asistente y <b>copia la dirección de tu conector</b>. Tiene esta forma: <code>${correo}/mcp/…</code></li>
</ol></article>`, card("Lo que está garantizado", checks([
    "Solo puedes conectar tu propio correo. Los buzones compartidos los añade el administrador.",
    "Lo que ocultas no existe para el asistente: no aparece ni en búsquedas ni en recuentos.",
    "Cada correo que envía va firmado con el nombre del agente, la tarea y «Enviado automáticamente desde tu buzón en tu nombre».",
    "Puedes cambiar las reglas cuando quieras, sin volver a escribir la contraseña.",
  ])))}
</section>
${clients("Paso 2", "Añádelo a tu asistente. Con tu dirección.", steps(claudeSteps("Correo", yourUrl, after)), steps(chatgptSteps("Correo", yourUrl, after)))}
<section class="ok-section">
${card("Para cortar el acceso", `<div class="ok-prose"><p>En la ficha de tu buzón, en ${host}:</p></div>${checks([
    "<b>Revocar accesos de agentes</b>: los asistentes dejan de entrar y tendrán que pedir permiso otra vez. Tu buzón sigue conectado.",
    "<b>Borrar conector y contraseña</b>: se borra todo, también la contraseña guardada.",
  ])}`, { level: 2 })}
</section>` });
}

export function connectClickupFramePage({ site, lockup }) {
  const t = T.connect, url = "https://mcp.clickup.com/mcp";
  return guide({ site, lockup, back: "/conectar/clickup/", crumb: "ClickUp (origen temporal)", title: "Las campañas anteriores, a mano en tu asistente.",
    lede: "ClickUp es origen de datos durante la migración. El trabajo de diseño está en Plane. Conecta el conector oficial de ClickUp para consultar esos datos.",
    extra: `<div class="ok-alert is-warn"><p><b>Solo para consultar.</b> El conector de ClickUp también puede crear y editar tareas. Desactiva sus herramientas de escritura si tu plan lo permite y, si no, no le pidas que cree, mueva, comente ni cambie nada en ClickUp.</p></div>`,
    body: `${clients("Paso a paso", "Añádelo una vez. Elige tu asistente.", `<ol class="ok-prose">
<li>En <b>claude.ai</b>, abre <b>Ajustes → Conectores</b>.</li>
<li>Busca <b>ClickUp</b>, el conector publicado por ClickUp, y pulsa <b>Conectar</b>.</li>
<li>Inicia sesión en ClickUp y autoriza el workspace <b>{company}</b>.</li>
<li>Si no aparece en la lista, usa <b>Añadir conector personalizado</b> con la URL <code>${url}</code>.</li>
<li>En los permisos del conector, <b>desactiva las herramientas de escritura</b> si tu plan lo permite.</li>
</ol>`, steps(chatgptSteps("ClickUp", `<code>${url}</code>`, "Entra en ClickUp, elige el workspace <b>{company}</b> y autoriza. La misma regla: <b>solo consultar</b>.", { dcr: false })))}
<section class="ok-section">
${pair(card("Para tener en cuenta", checks([
    "En los planes Team y Enterprise de Claude o ChatGPT, un administrador tiene que habilitar antes los conectores personalizados.",
    "En ClickUp, solo los propietarios y administradores del workspace pueden configurar conectores. Si te sale un error de permisos, avisa a quien administra {marca}.",
    "Cada persona ve en ClickUp lo mismo que ya veía con su cuenta.",
  ]), { level: 2 }), card(`Traer una campaña a Plane <span class="ok-badge">${esc(t.soon)}</span>`, `<div class="ok-prose">
<p>Pídeselo a tu agente con el conector de Plane: «importa desde ClickUp la tarea <i>URL de la tarea</i>». La creará como pieza en el proyecto del cliente, con sus pasos, comentarios y adjuntos. Se avisará cuando esté disponible.</p>
<p>Fuente: <a href="https://developer.clickup.com/docs/connect-an-ai-assistant-to-clickups-mcp-server-1" rel="noopener">ClickUp, «Connect an AI assistant to ClickUp's MCP server»</a>. Los nombres de los menús pueden variar un poco según la versión de cada aplicación.</p>
</div>`, { level: 2 }))}
</section>` });
}
