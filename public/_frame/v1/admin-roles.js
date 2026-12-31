import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import A from "./es-admin.js";
import { face } from "./faces.js";
import { roleMenu } from "./profile-rows.js";
import Profile from "./es-profile.js";
import T from "./es-work.js";
import R from "./es-admin-roles.js";
import { LIST, reasons, levelOf, listOf, settingOf, thingOf } from "./admin-model.js";
import { button, facts } from "./work-controls.js";

const p = A.permits;

export function rolesView({ admin, leads, onlyOwner, row, head, seesOf, lacks, admins, panel, permits, sections, data, about, controls, mark, more, looks }) {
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
      ${permits(one)}${post(one)}
      ${sections().length ? html`<section class="ok-block-of" aria-labelledby="ok-pages"><header><h3 id="ok-pages">${A.roles.pages}</h3></header><ul class="ok-todos">${sections().map((section) => html`<li><span><b>${section.label}</b><small><span>${A.levels[level(section)]}</span></small></span>${own ? nothing : html`<span class="adm-do">${button({ label: p.change, click: () => admin.ask("level", { role: one.id, section: section.id, label: section.label, level: level(section), before: level(section), people: one.people }) })}</span>`}</li>`)}${fixedPages(one.id)}</ul></section>` : nothing}` });
  }
  function post(one) {
    const original = about.find(role => role.id === one.id);
    if (!original) return nothing;
    const { install, pending } = original, words = Profile.posts;
    const menu = roleMenu(original.menu, data.catalogue, T.titles.clients);
    return html`<details class="adm-base"><summary>${words.title}</summary>
      ${facts([[words.menu, menu.length ? A.list(menu) : null], [words.opens, original.full.length ? A.list(original.full) : null],
        [words.part, original.partial.length ? original.partial.map(([label, part]) => html`<p>${label}${part ? html`<small>${part}</small>` : nothing}</p>`) : null],
        [words.not, original.none.length ? A.list(original.none) : null],
        [words.plugins, install.length || pending.length ? html`${A.list(install)}${pending.length ? html`<small>${R.soon} · ${A.list(pending)}</small>` : nothing}` : null]])}
      <small>${words.note} ${admin.local ? "" : words.plane}</small>
    </details>`;
  }
  function toggle(topic, key, role, label, note) {
    const setting = settingOf(state().config, key);
    if (!setting) return nothing;
    const roles = role && setting.type === "roles" && Array.isArray(setting.value);
    if (role && (!roles || !setting.options?.some(option => option.value === role.id))) return nothing;
    const on = roles ? setting.value.includes(role.id) : setting.value;
    if (typeof on !== "boolean") return nothing;
    const next = roles ? on ? setting.value.filter(id => id !== role.id) : [...setting.value, role.id] : !on;
    const fixed = topic === "admins" && !admin.me.owner, required = topic === "factor" && admins().includes(role.id);
    const words = fixed ? A.only.setting(admin.owners()) : required ? R.required : note;
    return controls.change(topic, setting, next, html`<span><b>${label}</b><small>${words}</small></span><i aria-hidden="true"></i>`,
      { role: role?.id, locked: fixed || required, on: required || on });
  }
  function named(one) {
    const name = one.mine ? A.you : one.name || A.unnamed;
    const status = one.invite?.state === "prepared" ? "prepared" : one.status;
    return ["in", "plane"].includes(status) ? name : name + " (" + A.status[status] + ")";
  }
  const faces = people => html`<div class="adm-faces">${people.map(one => leads(one, "people", html`<span title=${one.name}>
    ${face(looks.person(one), "l")}<span class="ok-sr">${one.name}</span></span>`))}
    <small>${people.length ? A.list(people.map(named)) : A.roles.people(0)}</small></div>`;
  function card(one) {
    const { permits: all, clients, has } = state(), limit = listOf(all, one);
    const count = has.clients === "ready" && thingOf(all, LIST) ? clients.filter(item => limit === "*" || limit.includes(item.id)).length : null;
    const why = reasons(all, one);
    const opens = ({ thing, limit }) => thing.id !== LIST && (thing.id !== "mcp" || admin.agentsDoor) && limit.value.length;
    const apps = [...new Set(why.given.filter(opens).map(line => line.thing))];
    return html`<section class="adm-role-card" data-role=${one.id}>
      <h3>${one.label}</h3>${faces(one.people)}
      <h4>${R.opens(count, apps.length, limit === "*")}</h4>
      <div class="adm-role-apps">${apps.map(app => html`<span>${mark(app.id, app.label)}<small>${app.label}</small></span>`)}</div>
      ${why.taken.length ? html`<p class="ok-problem">${A.asks.invalid}</p>` : nothing}
      <div class="adm-role-decisions">
        ${toggle("admins", "administran.roles", one, R.administrates, one.people.some(person => person.owner) ? R.ownerNote : R.adminNote)}
        ${toggle("factor", "mfa.roles", one, R.second, R.secondNote)}
      </div>
      ${post(one)}
      <div class="adm-history">${leads(one, "roles", admin.locked(one) ? R.see : R.change)}</div>
    </section>`;
  }
  function guests() {
    const { people, has } = state();
    return html`<section class="adm-role-card"><h3>${R.outside}</h3>
      ${has.guests === "ready" ? faces(people.filter(one => one.guest && one.status !== "out")) : html`<p>${A.guests.down}</p>`}
      <h4>${R.noRole}</h4>
      <div class="adm-role-decisions">${toggle("guests", "clientes.pueden_entrar", null, R.enter, admin.local ? R.guestNote : R.guestPlane)}</div></section>`;
  }
  function board() {
    const all = admin.roles().sort((a, b) => b.people.length - a.people.length);
    return html`<div class="adm-main">${lacks()}<h2>${all.length ? R.ofRole(all[0].people.length, all[0].label) : Profile.posts.title}</h2>
      <div class="adm-role-grid">${all.slice(0, 2).map(card)}${guests()}${all.slice(2).map(card)}</div>
      <section class="ok-list-area adm-settings"><h3>${R.others}</h3>${more.topics(row, state().topics.map(one => ({ ...one, view: "settings" })))}</section>
    </div>`;
  }
  return { board, list: roles, detail: role };
}
