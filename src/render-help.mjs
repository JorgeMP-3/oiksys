// Ayuda (/next/guias/): the answers, the problems of the person and the news, in one page. The build writes in the
// document the guides and the news of the installation; what depends on the person is decided by help.js in the browser
// with what the server wrote of them (src/frame-person.mjs), and the problems are read from their module.
import H from "../public/_frame/v1/es-help.js";
import { NOW } from "../public/_frame/v1/help-model.js";
import F from "../public/_frame/v1/es.js";
import W from "../public/_frame/v1/es-work.js";
import PAGES from "../public/_frame/v1/pages.js";
import { workDocument } from "./render-layout.mjs";
import { framed } from "./render-frame.mjs";
import { FIRST_DAY_GUIDE, INTERFACE_GUIDE } from "./frame-entry.mjs";
import { hostOf, renderMarkdown, sortNews } from "./render.mjs";
import { architectureText } from "./render-architecture.mjs";
import { INSTALLATION, SERVICES } from "./installation.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The guides of content/guides.json that teach something: with a recording, with steps or with a page of their own. */
export const guidesOf = ({ guides = [] } = {}) => guides.filter((g) => (g.video || g.script?.length || g.guide) && !Object.hasOwn(NOW, g.id)).map((g) => ({
  id: g.id, group: g.tool, title: g.title, about: g.text.replace(/\.$/, ""), steps: H.retold[g.id]?.map((step) => step.replace("{mine}", W.home.views.mine).replace("{arrived}", W.home.views.arrived)) ?? (g.script ?? []).map((step) => step.replace(/ Lo tienes en [^.]+, Guías\.$/, "")),
  ...(g.guide ? { href: framed(g.guide) } : {}), ...(g.old_interface || H.retold[g.id] ? { old: true } : {}),
  ...(g.video ? { video: { src: `/guias/video/${g.video}`, seconds: Math.round(g.duration), chapters: g.chapters ?? [], burned: g.captions_burned === true } } : {}),
}));
/** The titles the search box finds (public/_frame/v1/search.js): the same guides, each one at `#v-<id>`. `video`: with a recording. */
export const guideTitles = (guides) => Object.fromEntries(guidesOf(guides).map(({ id, title, video }) => [id, { title, video: Boolean(video) }]));
// The long guides that have a page of their own (content of src/render-frame-connect.mjs and src/render-frame-sheets.mjs).
// Those of the first day and of the interface are answers of es-help.js, and `whole` leads from each one to its page.
const written = () => [["webs", "guia-webs", "Administrar Webs", "Permisos, decisiones, claves y versiones"], ["conectores", "conectar", "Conectar Claude o ChatGPT", "Con Plane, con tu correo y con ClickUp"]]
  .map(([group, page, title, about, href = PAGES[page]]) => ({ id: page, group, title, about, steps: [], href }));

/** The news as the page needs them: the text goes apart, already written as HTML by the build (newsBodies). */
const named = (items) => {
  const sorted = sortNews(items), own = (item) => [item.app ?? "house", item.tag].join("-"), times = (name, of) => sorted.filter((item) => of(item) === name).length;
  // Two applications can publish the same version: then each one says whose it is.
  return sorted.map((item, i) => [!item.tag || times(own(item), own) > 1 ? `n${i}` : times(item.tag, (one) => one.tag) > 1 ? own(item) : item.tag, item]);
};
export const newsOf = (items, apps = []) => named(items).map(([id, item]) => ({ id, app: item.app ?? null, name: apps.find((app) => app.id === item.app)?.name ?? item.app, title: item.title, date: item.date }));
export const newsBodies = (items) => named(items).map(([id, item]) => (item.body ? `<template data-ok-news="${esc(id)}">${renderMarkdown(item.body)}</template>` : "")).join("\n");
export const newsAttribute = (items, apps) => `data-ok-news-list="${esc(JSON.stringify(newsOf(items, apps)))}"`;

/**
 * «Cómo se conecta», inside Ayuda: each part of the map with what it is, what it connects with and, for an application,
 * its address, its data and its sheet; and then what lives where. The ids are the ones its previous page had.
 * @param {{ model: object, text: string }} o  model: src/architecture.mjs; text: content/what-lives-where.md
 */
export function connectionsText({ model, text }) {
  const t = F.connections, nodes = new Map(model.nodes.map((node) => [node.id, node])), kind = (type) => t.kinds[type] ?? type;
  const block = (id, name, body) => `<section class="ok-block-of" id="${id}" aria-labelledby="${id}-t"><header><h3 id="${id}-t">${name}</h3></header>\n${body}</section>`;
  const links = (node) => model.edges.filter((edge) => [edge.from, edge.to].includes(node.id)).map((edge) => {
    const out = edge.from === node.id, other = nodes.get(out ? edge.to : edge.from);
    return `<li><i>${out ? "→" : "←"}</i><span><a href="#${esc(other.target)}">${esc(other.name)}</a> <small>${esc(`${edge.label} · ${kind(edge.type)}`)}</small></span></li>`;
  });
  const facts = (app) => [[t.address, `<a href="${esc(app.public_url)}">${esc(hostOf(app.public_url) || app.public_url)}</a>`], [t.data, esc(app.data_sources.join(" · "))], [t.how, esc(app.connections.map(kind).join(" · "))]];
  const part = (node) => {
    const app = model.apps.find((one) => one.id === node.app), sheet = app && PAGES["app-" + app.id], own = links(node);
    return `<li id="${esc(node.target)}"><div class="ok-net-name"><b>${esc(node.name)}</b>${sheet ? `<a class="ok-net-sheet" href="${sheet}">${esc(F.apps.sheet)}</a>` : ""}</div><small>${esc(node.sub)}</small><p>${esc(node.what)}</p>${own.length ? `<ul>${own.join("")}</ul>` : ""}${app ? `<dl class="ok-about">${facts(app).map(([name, value]) => `<div><dt>${esc(name)}</dt><dd>${value}</dd></div>`).join("")}</dl>` : ""}</li>`;
  };
  // Each owner is a part of a list, that is read in a narrow column as well as in a wide one.
  const owners = (columns, rows) => `<ul class="ok-net">${rows.map(([name, ...said]) => `<li><b>${esc(name)}</b>${said.map((one, i) => `<small>${esc(columns[i + 1])}</small><p>${esc(one)}</p>`).join("")}</li>`).join("")}</ul>`;
  const [, where, rest] = /^<h2>([\s\S]*?)<\/h2>([\s\S]*)$/.exec(architectureText(text, { table: owners }));
  return [`<p class="ok-panel-text">${esc(model.intro)}</p>`,
    ...model.layers.map((layer) => block(`ok-net-${esc(layer.id)}`, esc(layer.name), `<ul class="ok-net">${model.nodes.filter((node) => node.layer === layer.id).map(part).join("\n")}</ul>`)),
    block("que-vive-donde", where, `<div class="ok-prose ok-help-text">${rest.replaceAll("h2>", "h4>")}</div>`)].join("\n");
}

/** Where the kit to make tools is (site.devkitUrl), when the installation says it. */
const kitOf = (site) => (/^https:\/\/[^\s"'<>]+$/.test(site?.devkitUrl ?? "") ? site.devkitUrl : null);

/**
 * @param {{ site: object, lockup: string, guides?: object, news?: { items: object[], example?: boolean }, apps?: object[], connections?: string }} o
 *   connections: connectionsText, where there is a map.
 *   guides: none in an installation without Plane, mail and passwords, whose guides those are.
 */
export function helpPage({ site, lockup, guides = null, news = { items: [] }, apps = [], connections = "" }) {
  const items = news.example ? [] : news.items;
  const sheets = apps.filter(app => PAGES["app-" + app.id]).map(app => ({
    id: "app-" + app.id, group: "aplicaciones", title: app.name, about: app.tagline.replace(/\.$/, ""), steps: app.steps, href: PAGES["app-" + app.id],
  }));
  const about = { guides: guides ? [...guidesOf(guides), ...written(), ...sheets] : [], tools: guides ? { ...guides.tools, aplicaciones: F.apps.title } : {}, projects: site.issueProjects ?? {}, issues: site.issuesEnabled === true,
    tokens: SERVICES.plane, connections: Boolean(connections), whole: guides ? { "primer-dia": FIRST_DAY_GUIDE, interfaz: INTERFACE_GUIDE, iphone: PAGES["guia-movil"], android: PAGES["guia-movil"] } : {}, team: INSTALLATION.name };
  // Without Incidencias there is nowhere to keep a problem: neither its view nor its button is offered.
  const kit = kitOf(site), views = [["guides", "?"], ...(about.issues ? [["problems", "?ver=problemas"]] : []), ...(items.length ? [["news", "?ver=novedades"]] : [])];
  return workDocument({ site, lockup, current: "help", title: H.title, script: "/_frame/v1/help.js", styles: ["/_frame/v1/help.css"],
    views: views.map(([id, href]) => ({ id, label: H.views[id], href })), ...(about.issues ? { action: { id: "tell", label: H.tell } } : {}),
    main: `<div class="ok-app-root" data-ok-help="${esc(JSON.stringify(about))}"${kit ? ` data-ok-kit="${esc(kit)}"` : ""} ${newsAttribute(items, apps)}></div>\n${connections ? `<template data-ok-connections>${connections}</template>\n` : ""}${newsBodies(items)}` });
}
