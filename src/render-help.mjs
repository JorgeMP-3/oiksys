// Ayuda (/next/guias/): the answers, the problems of the person and the news, in one page. The build writes in the
// document the guides and the news of the installation; what depends on the person is decided by help.js in the browser
// with what the server wrote of them (src/frame-person.mjs), and the problems are read from their module.
import H from "../public/_frame/v1/es-help.js";
import F from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { workDocument } from "./render-layout.mjs";
import { framed } from "./render-frame.mjs";
import { renderMarkdown, sortNews } from "./render.mjs";
import { INSTALLATION, SERVICES } from "./installation.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The guides of content/guides.json that teach something: with a recording, with steps or with a page of their own. */
export const guidesOf = ({ guides = [] } = {}) => guides.filter((g) => g.video || g.script?.length || g.guide).map((g) => ({
  id: g.id, group: g.tool, title: g.title, about: g.text.replace(/\.$/, ""), steps: (g.script ?? []).map((step) => step.replace(/ Lo tienes en [^.]+, Guías\.$/, "")),
  ...(g.guide ? { href: framed(g.guide) } : {}), ...(g.old_interface ? { old: true } : {}),
  ...(g.video ? { video: { src: `/guias/video/${g.video}`, seconds: Math.round(g.duration), chapters: g.chapters ?? [], burned: g.captions_burned === true } } : {}),
}));
// The long guides that have a page of their own (content of src/render-frame-connect.mjs and src/render-frame-sheets.mjs).
// Those of the first day and of the interface are not here: their pages teach the menu of before, and es-help.js answers both.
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
 * @param {{ site: object, lockup: string, guides?: object, news?: { items: object[], example?: boolean }, apps?: object[] }} o
 *   guides: none in an installation without Plane, mail and passwords, whose guides those are.
 */
export function helpPage({ site, lockup, guides = null, news = { items: [] }, apps = [] }) {
  const items = news.example ? [] : news.items;
  // Without Incidencias, telling a problem is something OikSys does not do yet: the proposal shows it, and says so.
  const sheets = apps.filter(app => PAGES["app-" + app.id]).map(app => ({
    id: "app-" + app.id, group: "aplicaciones", title: app.name, about: app.tagline.replace(/\.$/, ""), steps: app.steps, href: PAGES["app-" + app.id],
  }));
  const about = { guides: guides ? [...guidesOf(guides), ...written(), ...sheets] : [], tools: guides ? { ...guides.tools, aplicaciones: F.apps.title } : {}, projects: site.issueProjects ?? {}, issues: site.issuesEnabled === true,
    keys: SERVICES.plane, connections: Boolean(guides), phone: guides ? PAGES["guia-movil"] : null, team: INSTALLATION.name };
  const views = [["guides", "?"], ["problems", "?ver=problemas"], ...(items.length ? [["news", "?ver=novedades"]] : [])];
  return workDocument({ site, lockup, current: "help", title: H.title, script: "/_frame/v1/help.js", styles: ["/_frame/v1/help.css"],
    views: views.map(([id, href]) => ({ id, label: H.views[id], href })), action: { id: "tell", label: H.tell },
    main: `<div class="ok-app-root" data-ok-help="${esc(JSON.stringify(about))}" ${newsAttribute(items, apps)}></div>\n${newsBodies(items)}` });
}
