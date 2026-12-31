import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-work.js";
import A from "./es-admin.js";
import { departureOf } from "./admin-actions.js";
import { GROUPS, reasons } from "./admin-model.js";
import { button, empty, facts, linkButton, menu } from "./work-controls.js";
import { longMoment } from "./work-dates.js";

const p = A.permits;

export function peopleView({ admin, data, name, roleName, clientName, listLabel, leads, onlyOwner, exits, row, head, seesOf, lacks, planeSilent, admins, panel, permits }) {
  const state = admin.state;
  const status = (one) => A.status[one.unsure ? "unknown" : one.invite?.state === "prepared" && one.status === "invited" ? "prepared" : one.status];
  /** What Plane says that is not as it should be. While it has not answered there is nothing to say. */
  const planeApart = (one) => (one.kind !== "person" || one.plane === undefined || one.guest || one.waiting || one.unknown || one.unsure || ["invited", "failed", "out"].includes(one.status) || state().has.plane !== "ready" ? "" : one.plane === null ? A.planeApart.none : one.plane.active ? "" : A.planeApart.off);
  function personRow(one) {
    const why = reasons(state().permits, one), wants = one.kind === "person" ? admin.asks(one) : null, agent = one.kind === "agent", sees = seesOf(why, one.role);
    const given = [...new Set(why.given.map((line) => line.thing.label))], taken = [...new Set(why.taken.map((line) => line.thing.label))], apart = agent ? [] : [given.length ? (given.length === sees.length ? p.given(why.given.length) : A.apart.more(A.first(given, 2))) : "", taken.length ? A.apart.less(A.first(taken, 2)) : ""].filter(Boolean), plane = planeApart(one);
    return row(one, html`<b>${name(one)}${one.mine ? html`<small> ${A.you}</small>` : nothing}</b>
      <span class="adm-role">${agent ? (one.paused ? A.kinds.paused : A.kinds.agent) : one.guest ? A.kinds.guest : one.unknown ? A.kinds.unknown : one.waiting ? "" : roleName(one.role)}</span>
      <span class="adm-sees">${sees.length ? A.sees(sees) : A.nothing}</span>
      ${wants ? html`<span class="adm-apart is-ask" ?data-late=${wants === "invalid"}>${A.asks[wants]}</span>` : apart.length ? html`<span class="adm-apart">${apart.join("; ")}</span>` : nothing}
      ${agent ? nothing : html`<span class="adm-status" data-status=${plane ? "plane-apart" : one.unsure ? "unknown" : one.status} ?data-late=${["out", "failed"].includes(one.status)}>${plane || status(one)}</span>`}`);
  }
  /** Under the list, so that nothing moves when Plane answers: who is there and not here. With more that does not answer, all of it is said above, once. */
  function inPlane() {
    const { inPlane: rows, has, filter } = state();
    if (planeSilent()) return admin.lacks().down.length ? nothing : html`<p class="ok-problem is-list" role="status"><span>${A.planeUnread}</span> <button type="button" @click=${admin.start}>${T.retry}</button></p>`;
    return rows.length && !filter ? html`<p class="ok-list-note">${A.inPlane(rows.map(name))}</p>` : nothing;
  }
  /** Who has a client in an application that is not in their list. It may be on purpose, so it waits folded. */
  function outside() {
    const rows = state().filter ? [] : admin.outside(), roles = rows.filter(({ one }) => one.kind === "role").length;
    return !rows.length ? nothing : html`<details class="ok-more-of adm-outside"><summary>${A.limit.see(roles, rows.length - roles)}</summary><p>${A.limit.given(listLabel())}</p>
      <ul class="ok-todos">${rows.map(({ one, clients, apps }) => html`<li><span><b>${one.kind === "role" ? leads(one, "roles", `${A.kinds.role} ${one.label}`) : leads(one, "people")}</b><small><span>${A.limit.where(clients.map((id) => (id === "*" ? A.limit.every : clientName(id))), apps)}</span></small></span></li>`)}</ul></details>`;
  }
  function people() {
    const { filter, people: all } = state(), groups = admin.groups();
    return html`${all.length > 4 ? html`<p class="ok-filter"><label><span class="ok-sr">${A.filter}</span><input type="search" .value=${filter} maxlength="80" placeholder=${A.filter} autocomplete="off" spellcheck="false" @input=${(event) => admin.filter(event.target.value)}></label></p>` : nothing}
      ${lacks()}${exits.list()}
      ${groups.size ? head([A.cols.name, A.cols.role, A.cols.sees, A.cols.apart, A.cols.status]) : filter ? html`<p class="ok-list-note" role="status">${A.noMatch}</p>` : empty(A.nobody)}
      ${repeat(GROUPS.filter((id) => groups.has(id)), (id) => id, (id) => html`<h2 class="ok-group">${A.groups[id]} <span>${groups.get(id).length}</span></h2><ul class="ok-rows">${repeat(groups.get(id), (one) => one.id, personRow)}</ul>`)}
      ${inPlane()}${outside()}`;
  }
  const day = (at) => (at ? longMoment(new Date(Number(at)).toISOString()) : "");
  function access(one) {
    const { invite } = one, s = A.statusAbout;
    if (one.status === "failed") return invite.reason === "rejected" ? s.rejected : s.failed;
    if (one.status === "invited") return invite.state === "sent" ? s.sent(day(invite.sent_at ?? invite.updated), day(invite.expires_at)) : s[invite.state];
    return one.unsure ? s.unsure : s[one.status];
  }
  function person(one) {
    const may = admin.may(one), wants = admin.asks(one), role = () => admin.ask("role", { person: one, role: one.proposed ?? one.role ?? "" }), go = (action, more = {}) => () => admin.ask(action, { person: one, ...more }), item = (id, action, more) => ({ id, label: A.menu[id], run: go(action ?? id, more) });
    const items = [may.role && wants !== "role" && { id: "role", label: A.menu.role, run: role }, may.resend && item("resend"), may.factor && item(one.required ? "factorOff" : "factorOn", "factor", { required: !one.required }), may.type && !one.unknown && item("type", "type", { type: one.type }), may.link && item("link", "link", { subject: "" }),
      may.whatsapp && !one.whatsapp && item("whatsapp", "whatsapp", { number: "" }), may.change && one.whatsapp?.state === "unverified" && item("whatsappOk"), may.adopted && !one.waiting && item("adopted"), may.change && one.whatsapp && item("whatsappOff"), may.unlink && item("unlink"), may.cancel && { ...item("cancelInvite"), label: A.menu[may.send ? "unlist" : "cancelInvite"] }, may.off && item("off")].filter(Boolean).map((entry) => (["unlink", "cancelInvite", "off", "whatsappOff"].includes(entry.id) ? { ...entry, label: html`<span class="adm-grave">${entry.label}</span>` } : entry));
    const give = (variant) => (may.permit ? button({ label: p.give, variant, click: () => admin.pick(null, { target: one, give: true }) }) : nothing);
    // The main button is what this person lacks; when nothing is missing, it is giving a permission.
    const [firstAction, second] = wants === "role" && may.role ? [button({ label: A.asks.role, variant: "primary", click: role }), give()] : wants === "unknown" && may.type ? [button({ label: A.menu.type2, variant: "primary", click: go("type", { type: null }) }), nothing] : one.status === "failed" ? [may.retry ? button({ label: A.menu.retry, variant: "primary", click: go("retry") }) : nothing, give()]
      : may.send ? [button({ label: A.menu.send, variant: "primary", click: go("send") }), give()]
      : one.waiting ? [may.adopted ? button({ label: A.menu.adopted, variant: "primary", click: go("adopted") }) : nothing, nothing]
      : one.status === "out" ? [may.on ? button({ label: A.menu.on, variant: "primary", click: go("on") }) : nothing, give()] : [give("primary"), may.role ? button({ label: A.menu.role, click: role }) : nothing];
    const rest = items.filter((entry) => !(entry.id === "role" && second !== nothing && wants !== "role" && !["failed", "out"].includes(one.status))), buttons = html`${firstAction}${second}${rest.length ? menu({ title: T.more, items: rest, trigger: { label: T.more, icon: "dots", only: true } }) : nothing}`;
    const factor = one.required ? A.factor.on : admins().includes(one.role) || state().config?.settings?.find((setting) => setting.key === "mfa.roles")?.value.includes(one.role) || one.owner ? A.factor.role : A.factor.off;
    const apart = one.guest || one.unknown || one.waiting, plane = state().has.plane === "down" ? A.planeDown : one.plane === undefined || state().has.plane !== "ready" ? null : one.plane === null ? A.planeNone : one.plane.active ? A.planeRole[one.plane.role] ?? A.planeRole.unknown : A.planeOff;
    return panel({ kind: one.owner && !one.unknown ? A.kinds.owner : one.guest ? A.kinds.guest : one.unknown ? A.kinds.unknown : A.kinds.team, sign: "profile", title: name(one), actions: [firstAction, second].some((item) => item !== nothing) || rest.length ? buttons : nothing, body: html`
      ${onlyOwner(one)}
      ${exits.person(one)}
      ${one.departures.map((entry) => html`<div class="ok-note adm-note"><p>${A.departures[departureOf(entry)]}</p><p>${entry.estado === "reactivada" && data.plane ? linkButton({ label: A.recover, href: data.plane + "/", out: true }) : nothing}${!may.change || ["enviando", "desconocida"].includes(entry.estado) ? nothing : button({ label: A.check, click: go("departure", { row: entry }) })}</p></div>`)}
      ${facts([[A.facts.role, apart ? null : html`${roleName(one.role)}${one.proposed && one.proposed !== one.role ? html`<small>${A.proposed(roleName(one.proposed))}</small>` : nothing}`], [A.facts.status, access(one)], [A.facts.mail, one.invite && one.invite.state !== "cancelled" ? one.invite.email : null],
        [A.facts.factor, apart || one.status === "out" ? null : factor], [A.facts.plane, ["invited", "failed"].includes(one.status) ? null : plane], [A.facts.whatsapp, one.whatsapp ? A.whatsapp[one.whatsapp.state](one.whatsapp.last_four) : null], [null, one.adopted ? A.adopted[one.adopted.state] : null]])}
      ${apart ? nothing : permits(one)}` });
  }
  const agent = (one) => panel({ kind: A.kinds.agent, sign: "agent", title: one.name, actions: button({ label: p.give, variant: "primary", click: () => admin.pick(null, { target: one, give: true }) }), body: permits(one) });
  return { list: people, detail: one => one.kind === "agent" ? agent(one) : person(one) };
}
