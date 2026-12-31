// The pages a person gets in the place of a module (docs/contracts/oiksys-frame-v1.md, «The stand-in pages»):
// «no disponible», what the proxy serves when the module does not answer, and «sin acceso», where the BFF sends a
// navigation without the permission. They are pages of the frame like any other. A guest has no menu, so their
// «sin acceso» is a page of its own with no rail and no link to a page of the team.
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { frameDocument, outsidePage } from "./render-frame.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const t = T.standIn;

const page = ({ site, lockup, title, current, heading, text, actions }) => frameDocument({ site, lockup, title, current, script: "/_frame/v1/page.js", main: `<div class="ok-state">
<h1 class="ok-outside-title">${esc(heading)}</h1>
${text.join("\n")}
<div class="ok-standin-actions">${actions}</div>
</div>` });

/** @param {{ site: object, lockup: string, section: { id: string, label: string, href: string } }} o */
export function unavailablePage({ site, lockup, section }) {
  const u = t.unavailable, named = (text) => text.replace("{name}", section.label), issues = site?.issuesEnabled, [before, link, after] = issues ? u.issues : u.tell;
  return page({ site, lockup, title: named(u.title), current: section.id, heading: named(u.heading),
    text: [...u.text.map((line) => `<p>${esc(line)}</p>`), `<p>${esc(before)}<a class="ok-link" href="${issues ? PAGES.incidencias : `${PAGES.guias}?ver=problemas#crear`}">${esc(link)}</a>${esc(after)}</p>`],
    actions: `<a class="ok-btn is-primary" href="${esc(section.href)}">${esc(u.retry)}</a><a class="ok-btn" href="${PAGES.home}">${esc(t.home)}</a>` });
}

/**
 * For a person of the team: page.js puts in the sentence the names of who administers, when the BFF knows them, and shows an
 * owner, who is the one that gives it, where that is.
 */
export function forbiddenPage({ site, lockup, section }) {
  const d = t.denied, named = (text) => text.replace("{name}", section.label);
  return page({ site, lockup, title: named(d.title), current: "", heading: named(d.heading),
    text: [`<p data-ok-admins-named="${esc(d.named)}" data-ok-admins-there="${esc(d.there)}">${esc(d.text)}</p>`, `<p data-ok-own hidden>${esc(d.own)}</p>`],
    actions: `<a class="ok-btn is-primary" href="/equipo/" data-ok-own hidden>${esc(d.toPermissions)}</a><a class="ok-btn is-primary" href="${PAGES.home}">${esc(t.home)}</a>` });
}

/** For a guest: static, with their own way back («/», where the BFF gives them the page of their project). */
export function guestForbiddenPage({ site, lockup, section }) {
  const g = t.guest, named = (text) => text.replace("{name}", section.label);
  return outsidePage({ site, lockup, title: named(t.denied.title), heading: named(g.heading), text: [g.text], home: g.home });
}
