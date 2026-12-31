import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import A from "./es-admin.js";
import { reasons, levelOf } from "./admin-model.js";
import { button, facts } from "./work-controls.js";

const p = A.permits;

export function rolesView({ admin, leads, onlyOwner, row, head, seesOf, lacks, admins, panel, permits, sections }) {
  const state = admin.state;
  const roles = () => html`${lacks()}${head([A.facts.role, A.facts.people, A.cols.sees, "", A.facts.admins])}<ul class="ok-rows">${repeat(admin.roles(), (one) => one.id, (one) => { const why = reasons(state().permits, one), sees = seesOf(why, one.id); return row(one, html`<b>${one.label}</b><span class="adm-role">${A.roles.people(one.people.length)}</span><span class="adm-sees">${sees.length ? A.sees(sees) : A.nothing}</span>${why.taken.length ? html`<span class="adm-apart is-ask" data-late>${A.asks.invalid}</span>` : nothing}${admins().includes(one.id) ? html`<span class="adm-status">${A.roles.admins}</span>` : nothing}`); })}</ul>`;
  /** The pages whose level is not changed here: each application decides it with its own rules. */
  function fixedPages(role) {
    const open = sections(false).filter((one) => !["home", "clients", "administration"].includes(one.id)).map((one) => [one.label, levelOf(state().access, role, one.id)]).filter(([, level]) => level !== "none");
    return open.length ? html`<li><span><b>${A.list(open.map(([label, level]) => (level === "partial" ? `${label} (${A.levels.partial.toLowerCase()})` : label)))}</b><small><span>${A.roles.fixed}</span></small></span></li>` : nothing;
  }
  function role(one) {
    const own = admin.locked(one), level = (section) => levelOf(state().access, one.id, section.id);
    return panel({ kind: A.kinds.role, sign: "administration", title: one.label, actions: own ? nothing : button({ label: p.give, variant: "primary", click: () => admin.pick(null, { target: one, give: true }) }), body: html`
      ${onlyOwner(one)}
      ${facts([[A.facts.people, one.people.length ? html`<span class="adm-people">${one.people.map((who) => leads(who, "people"))}</span>` : A.roles.people(0)], [A.facts.admins, admins().includes(one.id) ? A.roles.adminsYes : A.roles.adminsNo]])}
      ${permits(one)}
      ${sections().length ? html`<section class="ok-block-of" aria-labelledby="ok-pages"><header><h3 id="ok-pages">${A.roles.pages}</h3></header><ul class="ok-todos">${sections().map((section) => html`<li><span><b>${section.label}</b><small><span>${A.levels[level(section)]}</span></small></span>${own ? nothing : html`<span class="adm-do">${button({ label: p.change, click: () => admin.ask("level", { role: one.id, section: section.id, label: section.label, level: level(section), before: level(section), people: one.people }) })}</span>`}</li>`)}${fixedPages(one.id)}</ul></section>` : nothing}` });
  }
  return { list: roles, detail: role };
}
