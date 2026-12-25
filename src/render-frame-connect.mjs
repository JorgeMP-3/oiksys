// «Cómo se conecta» (/next/conexiones/) and the connector guides (/next/conectar/…). Their copy is written here, on
// the build's side, so it is not shipped to every page inside es.js.
import S from "./connect.es.mjs";
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { frameDocument } from "./render-frame.mjs";
import { appIcon } from "./icons.mjs";
import { esc, hostOf } from "./render.mjs";
import { architectureText, diagramWide } from "./render-architecture.mjs";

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
<header class="ok-app-head">${appIcon(app.id)}<h3 class="ok-item-title" id="app-${esc(app.id)}-t">${esc(app.name)}</h3></header>
<dl class="ok-facts"><dt>${esc(t.address)}</dt><dd><a class="ok-link" href="${esc(app.public_url)}">${esc(hostOf(app.public_url) || app.public_url)}</a></dd><dt>${esc(t.data)}</dt><dd>${app.data_sources.map(esc).join(" · ")}</dd><dt>${esc(t.how)}</dt><dd>${app.connections.map(esc).join(" · ")}</dd></dl>
<a class="ok-link" href="${PAGES.aplicaciones}#app-${esc(app.id)}">${esc(t.sheet)}</a>
</article>`;
  const part = (node) => `<article class="ok-card" id="${esc(node.target)}" aria-labelledby="${esc(node.target)}-t"><h3 class="ok-item-title" id="${esc(node.target)}-t">${esc(node.name)}</h3><div class="ok-prose"><p>${esc(node.what)}</p></div></article>`;
  // The text of «Qué vive dónde»: its first heading names the section, the others its parts; the table is the frame's.
  // A table is named by the heading above it, and so is the box that scrolls it: in one pass, in the text's order.
  let headings = 0, above = "";
  const where = architectureText(text)
    .replace(/<h2>([\s\S]*?)<\/h2>|<div><table role="table">/g, (table, inner) => {
      if (inner === undefined) return `<div class="ok-table-wrap" tabindex="0" role="group" aria-labelledby="${above}"><table class="ok-table is-rows is-text" role="table" aria-labelledby="${above}">`;
      above = `ok-c-where-${headings}`;
      return headings++ ? `<h3 class="ok-item-title" id="${above}">${inner}</h3>` : `<h2 class="ok-h2" id="${above}">${inner}</h2>`;
    })
    .replaceAll("<p>", '<div class="ok-prose"><p>').replaceAll("</p>", "</p></div>").replaceAll("<ul>", '<ul class="ok-prose">');
  return frameDocument({ site, lockup, title: t.pageTitle, current: "conexiones", script: "/_frame/v1/page.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(model.intro)}</p></div>
<a class="ok-link" href="#que-vive-donde">${esc(t.where)}</a>
</header>
<section class="ok-section" aria-labelledby="ok-c-map">
<h2 class="ok-sr" id="ok-c-map">${esc(t.map)}</h2>
<figure class="ok-map">${diagramWide(model)}${mapInWords(model)}<figcaption class="ok-meta">${esc(t.caption)}</figcaption></figure>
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

function claudeSteps(name, url, after) {
  return S.steps.claude(esc(name), url, after);
}

// The way given by OpenAI's help «Connecting custom MCP servers in ChatGPT», looked up on 23 Oct 2026: it is added from
// Plugins and the developer mode is no longer needed.
const OPENAI_HELP = "https://developers.openai.com/api/docs/guides/custom-mcp-server";

function chatgptSteps(name, url, after, { dcr = true } = {}) {
  return S.steps.chatgpt(esc(name), url, dcr ? S.steps.registration : "", after, OPENAI_HELP);
}

const steps = (html) => `<div class="ok-prose">${html}</div>`;
const checks = (items) => `<ul class="ok-prose">${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
const card = (title, body, { id = "", level = 3 } = {}) => `<article class="ok-card"${id ? ` id="${id}"` : ""}><h${level} class="ok-item-title">${title}</h${level}>${body}</article>`;
const pair = (...cards) => `<div class="ok-grid is-pairs">${cards.join("\n")}</div>`;
// Claude and ChatGPT side by side, under the line that says what the block is.
const clients = (label, title, claude, chatgpt) => `<section class="ok-section">
<p class="ok-label">${label}</p><h2 class="ok-h2">${title}</h2>
${pair(card("Claude", claude, { id: "claude" }), card("ChatGPT", chatgpt, { id: "chatgpt" }))}
</section>`;
function guide({ site, lockup, crumb, title, lede, extra = "", body }) {
  const t = T.connect;
  return frameDocument({ site, lockup, title: `${crumb ?? t.hub} · {marca}`, current: "guias", script: "/_frame/v1/connect.js", main: `<header class="ok-ph">
<div class="ok-ph-main">${crumb ? `<ol class="ok-crumbs"><li><a href="${PAGES.guias}">${esc(t.guides)}</a></li><li><a href="${PAGES.conectar}">${esc(t.hub)}</a></li><li aria-current="page">${crumb}</li></ol>` : `<p class="ok-label">${esc(t.hub)}</p>`}
<h1 class="ok-h1">${title}</h1><p class="ok-lede">${lede}</p></div>
</header>
${extra}
${body}` });
}

export function connectHubPage({ site, lockup }) {
  const t = T.connect;
  const sheet = (icon, title, text, points, href) => `<article class="ok-card ok-app-card">
<header class="ok-app-head">${appIcon(icon)}<h2 class="ok-item-title">${title}</h2></header>
<p>${text}</p>
${checks(points)}
<div class="ok-app-actions"><a class="ok-btn is-sm" href="${href}">${esc(t.open)}</a></div>
</article>`;
  return guide({ site, lockup, title: S.hub.title,
    lede: S.hub.lede,
    body: `<section class="ok-section">
<div class="ok-grid is-fill">
${sheet("mcp", S.hub.plane.title, S.hub.plane.text, [S.hub.plane.address, S.hub.plane.account, S.hub.plane.permissions], PAGES["conectar-plane"])}
${sheet("correo", S.hub.mail.title, S.hub.mail.text, [S.hub.mail.address, S.hub.mail.host(hostOf(site.correoUrl)), S.hub.mail.sending], PAGES["conectar-correo"])}
${sheet("clickup", S.hub.clickup.title, S.hub.clickup.text, [S.hub.clickup.connector, S.hub.clickup.account, S.hub.clickup.readOnly], PAGES["conectar-clickup"])}
</div>
</section>
<section class="ok-section">
${card(S.hub.know.title, checks([
    S.hub.know.noKey,
    S.hub.know.enabled,
    S.hub.know.onYourBehalf,
    S.hub.know.withdraw,
  ]), { level: 2 })}
</section>` });
}

export function connectPlaneFramePage({ site, lockup }) {
  const t = T.connect, url = esc(site.mcpUrl), after = S.plane.after;
  return guide({ site, lockup, crumb: S.plane.crumb, title: S.plane.title,
    lede: S.plane.lede,
    extra: `<div class="ok-copy"><code id="ok-mcp-url">${url}</code><button class="ok-btn is-sm" type="button" data-ok-copy="ok-mcp-url">${esc(t.copy)}</button></div>`,
    body: `${clients(S.stepByStep, S.once, steps(claudeSteps("Plane", `<code>${url}</code>`, after)), steps(chatgptSteps("Plane", `<code>${url}</code>`, after)))}
<section class="ok-section">
${pair(card(S.plane.happens.title, S.plane.happens.text, { level: 2 }), card(S.plane.developers.title, S.plane.developers.text(url), { level: 2 }))}
</section>` });
}

export function connectMailFramePage({ site, lockup }) {
  const mail = esc(site.correoUrl), host = esc(hostOf(site.correoUrl));
  const yourUrl = S.mail.yourUrl(mail);
  const after = S.mail.after;
  return guide({ site, lockup, crumb: S.mail.crumb, title: S.mail.title,
    lede: S.mail.lede(host),
    extra: S.mail.open(mail, host),
    body: `<section class="ok-section">
<p class="ok-label">${S.mail.first}</p><h2 class="ok-h2">${S.mail.prepare(host)}</h2>
${pair(S.mail.prepareSteps(mail, host), card(S.mail.guaranteed.title, checks([
    S.mail.guaranteed.own,
    S.mail.guaranteed.hidden,
    S.mail.guaranteed.signed,
    S.mail.guaranteed.rules,
  ])))}
</section>
${clients(S.mail.second, S.mail.add, steps(claudeSteps(S.mail.connector, yourUrl, after)), steps(chatgptSteps(S.mail.connector, yourUrl, after)))}
<section class="ok-section">
${card(S.mail.cut.title, `<div class="ok-prose"><p>${S.mail.cut.text(host)}</p></div>${checks([
    S.mail.cut.revoke,
    S.mail.cut.remove,
  ])}`, { level: 2 })}
</section>` });
}

export function connectClickupFramePage({ site, lockup }) {
  const t = T.connect, url = "https://mcp.clickup.com/mcp";
  return guide({ site, lockup, crumb: S.clickup.crumb, title: S.clickup.title,
    lede: S.clickup.lede,
    extra: S.clickup.warning,
    body: `${clients(S.stepByStep, S.once, S.clickup.claude(url), steps(chatgptSteps("ClickUp", `<code>${url}</code>`, S.clickup.after, { dcr: false })))}
<section class="ok-section">
${pair(card(S.clickup.know.title, checks([
    S.clickup.know.enabled,
    S.clickup.know.owners,
    S.clickup.know.same,
  ]), { level: 2 }), card(S.clickup.bring.title(esc(t.soon)), S.clickup.bring.text, { level: 2 }))}
</section>` });
}
