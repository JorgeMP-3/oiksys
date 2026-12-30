// The thin bar over a page that somebody is trying: whom they are seeing it as, the others one click away, and that it is
// a trial. start({ bar: true }) puts it in the page of a build instead of the side bar of shell/shell.js.
// It comes written in the page, so that it is there from the first moment; shell/bar.js does what needs a script.
import es from "./es.mjs";

export const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const linkTo = (alias, name) => `<a href="?persona=${esc(alias)}" data-alias="${esc(alias)}">${esc(name)}</a>`;

/** The whole page, with the bar: `person` sees it, `people` are the ones that can be chosen and `version` is what is shown. */
export function withBar(html, { person, people, tool, version }) {
  const text = es.bar;
  const others = people.filter((p) => p.alias !== person.alias).map((p) => linkTo(p.alias, p.name.split(" ")[0])).join(" ");
  const bar = `<header class="sim-bar" aria-label="${text.label}"><p class="sim-bar-who">${text.now} <strong>${esc(text.who(person.name, person.from))}</strong></p>`
    + `<nav aria-label="${text.others}"><span>${text.others}</span> ${others}</nav><p class="sim-bar-notice">${text.notice}</p>`
    + `<button type="button" class="sim-bar-fresh" hidden>${text.fresh}</button></header>`;
  const script = `<script src="/_sim/bar.js" data-persona="${esc(person.alias)}" data-tool="${esc(tool)}" data-version="${esc(version)}"></script>`;
  return html.replace(/<head[^>]*>/i, (head) => head + script).replace(/<body[^>]*>/i, (body) => body + bar);
}
