import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import A from "./es-admin.js";
import { face } from "./faces.js";
import { roleMenu } from "./profile-rows.js";
import Profile from "./es-profile.js";
import T from "./es-work.js";
import R from "./es-admin-roles.js";
import { LIST, clientCount, reasons, levelOf, listOf, ownsList, settingOf, thingOf, withinList } from "./admin-model.js";
import { roleDetail } from "./admin-role.js";
import { facts } from "./work-controls.js";

export function rolesView(options) {
  const { admin, leads, row, head, seesOf, lacks, admins, main, sections, data, about, controls, mark, more, looks } = options;
  const state = admin.state;
  const roles = () => html`${lacks()}${head([A.facts.role, A.facts.people, A.cols.sees, "", A.facts.admins])}<ul class="ok-rows">${repeat(admin.roles(), (one) => one.id, (one) => { const why = reasons(state().permits, one), sees = seesOf(why, one.id); return row(one, html`<b>${one.label}</b><span class="adm-role">${A.roles.people(one.people.length)}</span><span class="adm-sees">${sees.length ? A.sees(sees) : A.nothing}</span>${why.taken.length ? html`<span class="adm-apart is-ask" data-late>${A.asks.invalid}</span>` : nothing}${admins().includes(one.id) ? html`<span class="adm-status">${A.roles.admins}</span>` : nothing}`); })}</ul>`;
  /** The pages whose level is not changed here: each application decides it with its own rules. */
  function fixedPages(role) {
    const open = sections(false).filter((one) => !["home", "clients", "administration"].includes(one.id)).map((one) => [one.label, levelOf(state().access, role, one.id)]).filter(([, level]) => level !== "none");
    return open.length ? html`<li><span><b>${A.list(open.map(([label, level]) => (level === "partial" ? `${label} (${A.levels.partial.toLowerCase()})` : label)))}</b><small><span>${A.roles.fixed}</span></small></span></li>` : nothing;
  }
  function post(one) {
    const original = about.find(role => role.id === one.id);
    const fixed = fixedPages(one.id);
    if (!original) return fixed === nothing ? nothing : html`<details class="adm-base"><summary>${A.roles.pages}</summary><ul>${fixed}</ul></details>`;
    const { install, pending } = original, words = Profile.posts;
    const menu = roleMenu(original.menu, data.catalogue, T.titles.clients);
    return html`<details class="adm-base"><summary>${words.title}</summary>
      ${facts([[words.menu, menu.length ? A.list(menu) : null], [words.opens, original.full.length ? A.list(original.full) : null],
        [words.part, original.partial.length ? original.partial.map(([label, part]) => html`<p>${label}${part ? html`<small>${part}</small>` : nothing}</p>`) : null],
        [words.not, original.none.length ? A.list(original.none) : null],
        [words.plugins, install.length || pending.length ? html`${A.list(install)}${pending.length ? html`<small>${R.soon} · ${A.list(pending)}</small>` : nothing}` : null]])}
      ${fixed === nothing ? nothing : html`<ul>${fixed}</ul>`}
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
  function named(one, i) {
    const name = one.mine ? i ? A.you.toLowerCase() : A.you : one.name || A.unnamed;
    const status = one.invite?.state === "prepared" ? "prepared" : one.status;
    return ["in", "plane"].includes(status) ? name : name + " (" + A.status[status] + ")";
  }
  const faces = people => html`<div class="adm-faces">${people.map(one => leads(one, "people", html`<span title=${one.name}>
    ${face(looks.person(one), "l")}<span class="ok-sr">${one.name}</span></span>`))}
    <small>${people.length ? A.list(people.map(named)) : A.roles.people(0)}</small></div>`;
  function card(one) {
    const { permits: all, clients, has } = state(), limit = listOf(all, one);
    const personal = one.people.some(person => ownsList(all, person.id));
    const count = has.clients === "ready" && thingOf(all, LIST) ? clientCount(clients, limit) : null;
    const why = reasons(all, one);
    const opens = ({ thing, limit, value }) => thing.id !== LIST && (thing.id !== "mcp" || admin.agentsDoor) &&
      (limit.kind === "each" ? one.people.some(person => withinList(all, value, listOf(all, person)).value.length) : limit.value.length);
    const apps = [...new Set(why.given.filter(opens).map(line => line.thing))];
    return html`<section class="adm-role-card adm-row" data-role=${one.id} data-key=${one.id}>
      <h3>${one.label}</h3>${faces(one.people)}
      <h4>${R.opens(count, apps.length, limit === "*", personal)}</h4>
      <div class="adm-role-apps">${apps.map(app => html`<span>${mark(app.id, app.label)}<small>${app.label}</small></span>`)}</div>
      ${why.taken.length ? html`<p class="ok-problem">${A.asks.invalid}</p>` : nothing}
      <div class="adm-role-decisions">
        ${toggle("admins", "administran.roles", one, R.administrates, one.people.some(person => person.owner) ? R.ownerNote : R.adminNote)}
        ${toggle("factor", "mfa.roles", one, R.second, R.secondNote)}
      </div>
      ${post(one)}
      <div class="adm-history">${main(one, admin.locked(one) ? R.see : R.change)}</div>
    </section>`;
  }
  function guests() {
    const { people, has } = state();
    return html`<section class="adm-role-card"><h3>${R.outside}</h3>
      ${has.guests === "ready" ? faces(people.filter(one => one.guest && one.status !== "out")) : html`<p>${A.guests.down}</p>`}
      <h4>${R.noRole}</h4>
      <div class="adm-role-decisions">
        ${toggle("guests", "clientes.pueden_entrar", null, R.enter, admin.local ? R.guestNote : R.guestPlane)}
        ${toggle("guests", "personas.incluir_clientes", null, ...A.settingNames["personas.incluir_clientes"])}
      </div></section>`;
  }
  function board() {
    const all = admin.roles().sort((a, b) => b.people.length - a.people.length);
    // Keep every topic for old links. Only the board omits what is already on these cards or in Agentes.
    const others = state().topics.filter(one => !["admins", "factor", "guests", "programs", "connected"].includes(one.id));
    return html`<div class="adm-main">${lacks()}<h2>${all.length ? R.ofRole(all[0].people.length, all[0].label) : Profile.posts.title}</h2>
      <div class="adm-role-grid">${all.slice(0, 2).map(card)}${guests()}${all.slice(2).map(card)}</div>
      ${others.length ? html`<section class="ok-list-area adm-settings"><h3>${R.others}</h3>${more.topics(row, others.map(one => ({ ...one, view: "settings" })))}</section>` : nothing}
    </div>`;
  }
  return { board, list: roles, detail: roleDetail(options) };
}
