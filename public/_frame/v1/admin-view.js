// OikSys frame v1 · Administración, drawn with lit-html: the people and, beside them, the open one with everything they
// can see and why; the roles, the same way; the record and the settings (admin-more.js). What is read, what may be done
// and how it can fail is decided before (admin-model.js, admin-state.js, admin-actions.js).
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import T from "./es-work.js";
import A from "./es-admin.js";
import { departureOf } from "./admin-actions.js";
import { LEVELS, GROUPS, admits, clientNamed, levelOf, permitChange, reasons, roleScopes, seen, thingOf, valueOf } from "./admin-model.js";
import { problemText, wayOut } from "./work-actions.js";
import { longMoment } from "./work-dates.js";
import { ask, askEnd, button, detailPanel, doneLine, empty, facts, focusRow, icon, label, linkButton, loading, menu, onNarrow, plain, problemLine, walk } from "./work-controls.js";
import { moreOf } from "./admin-more.js";
import { better } from "./better.js";
import B from "./es-better.js";

const p = A.permits, f = A.forms, GRAVE = new Set(["off", "cancelInvite", "unlink", "whatsappOff", "token"]);
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
/** Lines of the same thing that cover the same are one: «Ver y editar». */
const bundles = (lines) => { const of = new Map(); for (const line of lines) { const key = `${line.thing.id} ${JSON.stringify(line.value)} ${line.invalid}`; of.set(key, { ...line, key, actions: [...(of.get(key)?.actions ?? []), line.action] }); } return [...of.values()]; };

/** @param {Element} place @param {{ admin: ReturnType<typeof import("./admin-state.js").createAdmin>, data: object }} o */
export function mountAdmin(place, { admin, data }) {
  const seenBefore = { open: null, focus: null, form: null, problem: null };
  let question = null;
  const state = () => admin.state(), roleName = (id) => state().roles.find((role) => role.id === id)?.label ?? (id ? id : A.noRole), name = (one) => one.name || A.unnamed;
  const clientName = (id) => { const [kind, text] = clientNamed(state(), id); return p.named[kind](text); }, names = (ids) => ids.map(clientName);
  const verb = (thing, action) => { const own = thing.names[action] ?? p.actions[action] ?? action; return own; };
  const scope = (thing, value) => (!value.length ? p.nothing : !thing.byClient ? "" : value === "*" ? p.all : state().has.clients === "ready" || value.some((id) => clientNamed(state(), id)[0] !== "unread") ? p.some(names(value)) : p.count(value.length));
  const says = (thing, actions, value) => { const what = A.list(actions.map((action, i) => (i ? verb(thing, action).toLowerCase() : verb(thing, action)))), which = scope(thing, value); return which ? `${what}, ${which}` : what; };
  const status = (one) => A.status[one.unsure ? "unknown" : one.status];
  const more = moreOf({ admin, data, name, roleName, scope, verb });

  // ── The list ──────────────────────────────────────────────────────────────
  const main = (one, inside) => html`<a class="ok-row-main" href=${one.href ?? admin.href(one.id)} aria-current=${one.id === state().open ? "true" : nothing} @click=${(event) => { if (!one.href && plain(event)) { event.preventDefault(); admin.go({ view: state().view, open: one.id }); } }}>${inside}</a>`;
  const row = (one, inside, does = nothing) => html`<li class="ok-client adm-row" data-key=${one.id} ?data-open=${one.id === state().open} ?data-does=${does !== nothing}>${main(one, inside)}${does}</li>`;
  /** What this person lacks, done from their row: the same question their panel opens. */
  function doesOf(one, wants) {
    if (!better("people") || one.kind !== "person") return nothing;
    const may = admin.may(one), to = (text, action, more = {}) => button({ label: text, about: name(one), click: () => admin.ask(action, { person: one, ...more }) });
    if (wants === "role" && may.role) return to(B.people.role, "role", { role: one.proposed ?? "" });
    if (wants === "failed" && may.retry) return to(B.people.failed, "retry");
    if (wants === "unknown" && may.type) return to(A.menu.type2, "type", { type: null });
    return !wants && may.resend ? to(A.menu.resend, "resend") : nothing;
  }
  /** What the list says somebody sees: their applications or, with none, the pages that come with their role. */
  const seesOf = (why, role) => { const sees = seen(why); return sees.length ? sees : pagesWith(role); };
  /** What Plane says that is not as it should be. While it has not answered there is nothing to say. */
  const planeApart = (one) => (one.kind !== "person" || one.plane === undefined || one.guest || one.waiting || one.unknown || one.unsure || ["invited", "failed", "out"].includes(one.status) || state().has.plane !== "ready" ? "" : one.plane === null ? A.planeApart.none : one.plane.active ? "" : A.planeApart.off);
  function personRow(one) {
    const why = reasons(state().permits, one), wants = one.kind === "person" ? admin.asks(one) : null, agent = one.kind === "agent", sees = seesOf(why, one.role);
    const does = doesOf(one, wants), given = [...new Set(why.given.map((line) => line.thing.label))], taken = [...new Set(why.taken.map((line) => line.thing.label))], apart = agent ? [] : [given.length ? (given.length === sees.length ? p.given(why.given.length) : A.apart.more(A.first(given, 2))) : "", taken.length ? A.apart.less(A.first(taken, 2)) : ""].filter(Boolean), plane = planeApart(one);
    return row(one, html`<b>${name(one)}${one.mine ? html`<small> ${A.you}</small>` : nothing}</b>
      <span class="adm-role">${agent ? (one.paused ? A.kinds.paused : A.kinds.agent) : one.guest ? A.kinds.guest : one.unknown ? A.kinds.unknown : one.waiting ? "" : roleName(one.role)}</span>
      <span class="adm-sees">${sees.length ? A.sees(sees) : A.nothing}</span>
      ${wants && does !== nothing ? nothing : wants ? html`<span class="adm-apart is-ask" ?data-late=${wants === "invalid"}>${A.asks[wants]}</span>` : apart.length ? html`<span class="adm-apart">${apart.join("; ")}</span>` : nothing}
      ${agent ? nothing : html`<span class="adm-status" data-status=${plane ? "plane-apart" : one.unsure ? "unknown" : one.status} ?data-late=${["out", "failed"].includes(one.status)}>${plane || status(one)}</span>`}`, does);
  }
  const head = (cols) => html`<div class="ok-client-head adm-row" aria-hidden="true">${cols.map((text) => html`<span>${text}</span>`)}</div>`;
  /** What did not answer, with the way to ask again. What is not seen for coming in without a second factor, too. */
  function lacks() {
    const { down: own, factor } = admin.lacks(), { has } = state(), down = own.length && planeSilent() ? [...own, "plane"] : own;
    return html`${down.length ? html`<p class="ok-problem is-list" role="status"><span>${A.missing(down.map((id) => A.sources[id]).filter(Boolean))}</span> <button type="button" @click=${admin.start}>${T.retry}</button></p>` : nothing}
      ${factor ? html`<p class="ok-problem is-list"><span>${A.needFactor}</span> <a href="/auth/oidc/login?reauth=1">${A.enterAgain}</a></p>` : nothing}
      ${has.accounts === "absent" && state().view === "people" ? html`<p class="ok-list-note">${A.onlyPlane}</p>` : nothing}`;
  }
  const planeSilent = () => state().view === "people" && state().has.plane === "down";
  /** Under the list, so that nothing moves when Plane answers: who is there and not here. With more that does not answer, all of it is said above, once. */
  function inPlane() {
    const { inPlane: rows, has, filter } = state();
    if (planeSilent()) return admin.lacks().down.length ? nothing : html`<p class="ok-problem is-list" role="status"><span>${A.planeUnread}</span> <button type="button" @click=${admin.start}>${T.retry}</button></p>`;
    return rows.length && !filter ? html`<p class="ok-list-note">${A.inPlane(rows.map(name))}</p>` : nothing;
  }
  function people() {
    const { filter, people: all } = state(), groups = admin.groups();
    return html`${all.length > 4 ? html`<p class="ok-filter"><label><span class="ok-sr">${better("people") ? B.people.filter : A.filter}</span><input type="search" .value=${filter} maxlength="80" placeholder=${better("people") ? B.people.filter : A.filter} autocomplete="off" spellcheck="false" @input=${(event) => admin.filter(event.target.value)}></label></p>` : nothing}
      ${lacks()}
      ${groups.size ? head([A.cols.name, A.cols.role, A.cols.sees, A.cols.apart, A.cols.status]) : filter ? html`<p class="ok-list-note" role="status">${better("people") ? B.people.noMatch : A.noMatch}</p>` : empty(A.nobody)}
      ${repeat(GROUPS.filter((id) => groups.has(id)), (id) => id, (id) => html`<h2 class="ok-group">${A.groups[id]} <span>${groups.get(id).length}</span></h2><ul class="ok-rows">${repeat(groups.get(id), (one) => one.id, personRow)}</ul>`)}
      ${inPlane()}`;
  }
  const admins = () => state().config?.settings?.find((one) => one.key === "administran.roles")?.value ?? [];
  const roles = () => html`${lacks()}${head([A.facts.role, A.facts.people, A.cols.sees, "", A.facts.admins])}<ul class="ok-rows">${repeat(admin.roles(), (one) => one.id, (one) => { const sees = seesOf(reasons(state().permits, one), one.id); return row(one, html`<b>${one.label}</b><span class="adm-role">${A.roles.people(one.people.length)}</span><span class="adm-sees">${sees.length ? A.sees(sees) : A.nothing}</span>${admins().includes(one.id) ? html`<span class="adm-status">${A.roles.admins}</span>` : nothing}`); })}</ul>`;
  function list() {
    const { kind, view } = state();
    if (kind === "loading") return html`<section class="ok-list-area" aria-busy="true">${loading()}</section>`;
    if (kind !== "ready") return html`<section class="ok-list-area">${empty(kind === "denied" ? A.denied : A.down, kind === "denied" ? nothing : button({ label: T.retry, click: admin.start }))}</section>`;
    return html`<section class="ok-list-area" aria-label=${A.views[view]} @keydown=${walk}>${{ people, roles, record: () => html`${lacks()}${more.record()}`, settings: () => html`${lacks()}${more.topics(row)}` }[view]()}</section>`;
  }

  // ── What somebody can see, and why ────────────────────────────────────────
  const change = (target, line) => admin.pick(line.thing.id, { target, give: false, actions: line.actions });
  /** Taking away goes back to the role; what the role gives is taken from this person alone. */
  function take(target, line, group) {
    const { permits } = state(), value = target.kind === "person" && group === "role" ? [] : null, whose = target.kind === "person" ? roleName(target.role) : "";
    const stays = target.kind === "person" && group === "given" && (line.role === "*" || line.role.length) ? f.take.role(whose, says(line.thing, line.actions, line.role)) : f.take.own(A.list(line.actions.map((action) => verb(line.thing, action).toLowerCase())), (line.thing.tool ? "" : "en ") + line.thing.label, scope(line.thing, line.value));
    admin.ask("permit", { target, thing: line.thing.id, actions: line.actions, taking: group !== "taken", giving: group === "taken", changes: line.actions.map((action) => permitChange(permits, target, line.thing, action, value)), title: (group === "taken" ? p.giveBack : f.take.title)(line.thing.label, name(target)),
      text: group === "idle" ? (target.kind === "role" ? p.takeIdleRole : p.takeIdle) : group === "taken" ? p.gives(whose, says(line.thing, line.actions, line.role)) : target.kind === "role" ? `${stays} ${f.take.of(target.people.map(name))}` : stays });
    if (group === "taken") admin.save();
  }
  function lineOf(target, line, group, fixed) {
    const { thing } = line, gone = thing.tool && thing.state !== "published" ? p.gone[thing.state] ?? p.gone.unpublished : "", may = !fixed;
    return html`<li data-key=${line.key}><span><b>${thing.label}</b><small>${line.invalid ? html`<span data-late>${p.invalid}</span>` : html`<span>${group === "taken" ? says(thing, line.actions, line.role) : says(thing, line.actions, line.value)}</span>`}</small>
        ${group === "given" && target.kind === "person" && (line.role === "*" || line.role.length) ? html`<small><span>${p.instead(scope(thing, line.role) || p.actions[line.actions[0]].toLowerCase())}</span></small>` : nothing}${gone ? html`<small><span>${gone}</span></small>` : nothing}</span>
      ${!may ? nothing : html`<span class="adm-do">${group === "taken" && !line.invalid ? button({ label: p.back, click: () => take(target, line, group) }) : html`
        ${gone || group === "idle" || (!thing.byClient && group !== "role") ? nothing : thing.byClient ? button({ label: p.change, click: () => change(target, line) }) : nothing}${group === "role" && thing.byClient ? nothing : button({ label: p.take, click: () => take(target, line, line.invalid ? "given" : group) })}`}</span>`}</li>`;
  }
  const lines = (target, title, rows, group, fixed, before = nothing) => (!rows.length && before === nothing ? nothing : html`<div class="adm-why" data-why=${group}>${title ? html`<h4>${title}</h4>` : nothing}<ul class="ok-todos">${before}${repeat(bundles(rows), (line) => line.key, (line) => lineOf(target, line, group, fixed))}</ul></div>`);
  /** What somebody will see with a role, before it is given to them. */
  const opens = (id) => {
    const { roles, permits, access } = state();
    if (!roles.some(role => role.id === id)) return nothing;
    const pages = sections().filter(one => levelOf(access, id, one.id) !== "none").map(one => one.label);
    return html`<div class="ok-fill-note" role="status">
      <p>${f.opens(seen(reasons(permits, { kind: "role", id })), pages)}</p>
      ${roleScopes(permits, id).map(({ thing, action, value }) => html`<p>${verb(thing, action)} ${value.length ? scope(thing, value) : f.denied}</p>`)}
    </div>`;
  };
  // Match the names people actually open, including this installation's aliases.
  const pageNames = new Map((data.catalogue ?? []).flatMap(group => group.items.map(item => [item.id, item.label])));
  const sections = (editable = true) => (state().access?.sections ?? []).filter(one => Boolean(one.editable) === editable)
    .map(one => ({ ...one, label: pageNames.get(one.id) ?? one.label }));
  function pagesWith(role) { return role ? sections().filter((one) => levelOf(state().access, role, one.id) !== "none").map((one) => one.label) : []; }
  /** The pages whose level is not changed here: each application decides it with its own rules. */
  function fixedPages(role) {
    const open = sections(false).filter((one) => !["home", "clients", "administration"].includes(one.id)).map((one) => [one.label, levelOf(state().access, role, one.id)]).filter(([, level]) => level !== "none");
    return open.length ? html`<li><span><b>${A.list(open.map(([label, level]) => (level === "partial" ? `${label} (${A.levels.partial.toLowerCase()})` : label)))}</b><small><span>${A.roles.fixed}</span></small></span></li>` : nothing;
  }
  function pagesOf(role) {
    const open = sections().map((one) => [one, levelOf(state().access, role, one.id)]).filter(([, level]) => level !== "none").map(([one, level]) => (level === "partial" ? `${one.label} (${A.levels.partial.toLowerCase()})` : one.label));
    return sections().length ? html`<li><span><b>${p.pages}</b><small><span>${open.length ? open.join(", ") : p.noPages}</span></small></span></li>` : nothing;
  }
  function permits(target) {
    const why = reasons(state().permits, target), fixed = admin.locked(target), none = !why.given.length && !why.role.length && !why.taken.length;
    const role = target.kind === "person" && target.role;
    return html`<section class="ok-block-of" aria-labelledby="ok-permits"><header><h3 id="ok-permits">${target.kind === "role" ? A.roles.apps : p.title}</h3></header>
      ${admin.locked(target) ? quiet(target.kind === "role" ? p.ownRole : p.own) : nothing}
      ${none && !role ? quiet(target.kind === "role" ? p.noneRole : target.kind === "agent" ? p.noneAgent : p.none) : nothing}
      ${lines(target, target.kind === "person" ? p.given(why.given.length) : "", why.given, "given", fixed)}
      ${lines(target, p.taken, why.taken, "taken", fixed)}
      ${lines(target, target.kind === "role" ? p.idleRole : p.idle(role ? roleName(role) : ""), why.idle, "idle", fixed)}
      ${role ? lines(target, p.role(roleName(role)), why.role, "role", fixed, pagesOf(role)) : nothing}</section>`;
  }

  // ── The open one ──────────────────────────────────────────────────────────
  const close = () => admin.go({ view: state().view, open: null });
  const panel = (details) => detailPanel({ ...details, section: "admin", close });
  const day = (at) => (at ? longMoment(new Date(Number(at)).toISOString()) : "");
  function access(one) {
    const { invite } = one, s = A.statusAbout;
    if (one.status === "failed") return invite.reason === "rejected" ? s.rejected : s.failed;
    if (one.status === "invited") return invite.state === "sent" ? s.sent(day(invite.sent_at ?? invite.updated), day(invite.expires_at)) : s[invite.state];
    return one.unsure ? s.unsure : s[one.status];
  }
  function person(one) {
    const may = admin.may(one), wants = admin.asks(one), role = () => admin.ask("role", { person: one, role: one.proposed ?? one.role ?? "" }), go = (action, more = {}) => () => admin.ask(action, { person: one, ...more }), item = (id, action, more) => ({ id, label: A.menu[id], run: go(action ?? id, more) });
    const items = [may.role && wants !== "role" && { id: "role", label: A.menu.role, run: role }, may.resend && wants !== null && item("resend"), may.factor && item(one.required ? "factorOff" : "factorOn", "factor", { required: !one.required }), may.type && !one.unknown && item("type", "type", { type: one.type }), may.link && item("link", "link", { subject: "" }),
      may.whatsapp && !one.whatsapp && item("whatsapp", "whatsapp", { number: "" }), one.whatsapp?.state === "unverified" && item("whatsappOk"), may.adopted && !one.waiting && item("adopted"), may.off && { ...item("until"), needs: "until" }, one.whatsapp && item("whatsappOff"), may.unlink && item("unlink"), may.cancel && item("cancelInvite"), may.off && item("off")].filter(Boolean).map((entry) => (["unlink", "cancelInvite", "off", "whatsappOff"].includes(entry.id) ? { ...entry, label: html`<span class="adm-grave">${entry.label}</span>` } : entry));
    const give = (variant) => (may.permit ? button({ label: p.give, variant, click: () => admin.pick(null, { target: one, give: true }) }) : nothing);
    // The main button is what this person lacks; when nothing is missing, it is giving a permission.
    const [firstAction, second] = wants === "role" && may.role ? [button({ label: A.asks.role, variant: "primary", click: role }), give()] : wants === "unknown" ? [button({ label: A.menu.type2, variant: "primary", click: go("type", { type: null }) }), nothing] : one.status === "failed" ? [may.retry ? button({ label: A.menu.retry, variant: "primary", click: go("retry") }) : nothing, give()]
      : one.waiting ? [may.adopted ? button({ label: A.menu.adopted, variant: "primary", click: go("adopted") }) : nothing, nothing]
      : one.status === "out" ? [may.on ? button({ label: A.menu.on, variant: "primary", click: go("on") }) : nothing, nothing] : [give("primary"), may.role ? button({ label: A.menu.role, click: role }) : nothing];
    const rest = items.filter((entry) => !(entry.id === "role" && second !== nothing && wants !== "role" && one.status !== "failed")), buttons = html`${firstAction}${second}${rest.length ? menu({ title: T.more, items: rest, trigger: { label: T.more, icon: "dots", only: true } }) : nothing}`;
    const factor = one.required ? A.factor.on : admins().includes(one.role) || state().config?.settings?.find((setting) => setting.key === "mfa.roles")?.value.includes(one.role) || one.owner ? A.factor.role : A.factor.off;
    const apart = one.guest || one.unknown || one.waiting, plane = state().has.plane === "down" ? A.planeDown : one.plane === undefined || state().has.plane !== "ready" ? null : one.plane === null ? A.planeNone : one.plane.active ? A.planeRole[one.plane.role] ?? A.planeRole.unknown : A.planeOff;
    return panel({ kind: one.owner && !one.unknown ? A.kinds.owner : one.guest ? A.kinds.guest : one.unknown ? A.kinds.unknown : A.kinds.team, sign: "profile", title: name(one), actions: [firstAction, second].some((item) => item !== nothing) || rest.length ? buttons : nothing, body: html`
      ${one.departures.map((entry) => html`<div class="ok-note adm-note"><p>${A.departures[departureOf(entry)]}</p><p>${entry.estado === "reactivada" && data.plane ? linkButton({ label: A.recover, href: data.plane + "/", out: true }) : nothing}${["enviando", "desconocida"].includes(entry.estado) ? nothing : button({ label: A.check, click: go("departure", { row: entry }) })}</p></div>`)}
      ${facts([[A.facts.role, apart ? null : html`${roleName(one.role)}${one.proposed && one.proposed !== one.role ? html`<small>${A.proposed(roleName(one.proposed))}</small>` : nothing}`], [A.facts.status, access(one)], [A.facts.mail, one.invite && one.invite.state !== "cancelled" ? one.invite.email : null],
        [A.facts.factor, apart || one.status === "out" ? null : factor], [A.facts.plane, ["invited", "failed"].includes(one.status) ? null : plane], [A.facts.whatsapp, one.whatsapp ? A.whatsapp[one.whatsapp.state](one.whatsapp.last_four) : null], [null, one.adopted ? A.adopted[one.adopted.state] : null]])}
      ${apart ? nothing : permits(one)}` });
  }
  const agent = (one) => panel({ kind: A.kinds.agent, sign: "agent", title: one.name, actions: button({ label: p.give, variant: "primary", click: () => admin.pick(null, { target: one, give: true }) }), body: permits(one) });
  function role(one) {
    const own = admin.locked(one), level = (section) => levelOf(state().access, one.id, section.id);
    // The ads have no page of their own: they open their part of these two, also for whoever has nothing else in them.
    const [ads, results, studio] = ["paid", "results", "studio"].map((id) => sections().find((section) => section.id === id)), opens = ads && results && studio && level(ads) !== "none";
    const reach = (section) => (opens && [results.id, studio.id].includes(section.id) && level(section) === "none" ? A.roles.byAds(ads.label) : opens && section.id === ads.id ? html`${A.levels[level(section)]}. ${A.roles.adsAlso(results.label, studio.label)}` : A.levels[level(section)]);
    return panel({ kind: A.kinds.role, sign: "administration", title: one.label, actions: own ? nothing : button({ label: p.give, variant: "primary", click: () => admin.pick(null, { target: one, give: true }) }), body: html`
      ${facts([[A.facts.people, one.people.length ? html`<span class="adm-people">${one.people.map((who) => html`<a href=${admin.href(who.id, "people")} @click=${(event) => { if (plain(event)) { event.preventDefault(); admin.go({ view: "people", open: who.id }); } }}>${name(who)}</a>`)}</span>` : A.roles.people(0)], [A.facts.admins, admins().includes(one.id) ? A.roles.adminsYes : A.roles.adminsNo]])}
      ${permits(one)}
      ${sections().length ? html`<section class="ok-block-of" aria-labelledby="ok-pages"><header><h3 id="ok-pages">${A.roles.pages}</h3></header><ul class="ok-todos">${sections().map((section) => html`<li><span><b>${section.label}</b><small><span>${reach(section)}</span></small></span>${own ? nothing : html`<span class="adm-do">${button({ label: p.change, click: () => admin.ask("level", { role: one.id, section: section.id, label: section.label, level: level(section), before: level(section), people: one.people }) })}</span>`}</li>`)}${fixedPages(one.id)}</ul></section>` : nothing}` });
  }

  // ── Questions and forms ───────────────────────────────────────────────────
  const picks = (legend, options, chosen, choose, type = "radio") => html`<fieldset><legend>${legend}</legend>${options.map(([id, text, hint, disabled = false]) => html`<label class="ok-pick"><input type=${type} name=${legend} value=${id} .checked=${type === "radio" ? id === chosen : chosen.includes(id)} ?disabled=${disabled} @change=${(event) => choose(id, event.target.checked)}><span>${text}${hint ? html` <small>${hint}</small>` : nothing}</span></label>`)}</fieldset>`;
  const toggle = (all, id, on) => (on ? [...new Set([...all, id])] : all.filter((one) => one !== id));
  const written = (form, id, text, extra = {}) => { const bad = form.problem?.field === id; return html`<label><span>${text}</span><input type=${extra.type ?? "text"} maxlength=${extra.max ?? 150} autocomplete="off" inputmode=${extra.mode ?? nothing} autocapitalize=${extra.type === "email" ? "none" : nothing} spellcheck="false" enterkeyhint="done" .value=${form[id] ?? ""} aria-invalid=${bad ? "true" : nothing} aria-describedby=${bad ? "ok-form-problem" : nothing} @input=${(event) => admin.change({ [id]: event.target.value })}></label>`; };
  const teamRoles = () => state().roles.filter((one) => one.id !== "client");
  function permitForm(form) {
    const { permits: all, clients } = state(), { target } = form, thing = thingOf(all, form.thing), now = thing ? valueOf(all, target, thing, form.actions[0] ?? thing.actions[0]) : null;
    const has = (id) => form.actions.length > 0 && form.actions.every((action) => { const { value } = valueOf(all, target, thing, action); return value === "*" || value.includes(id); });
    const can = (one) => (target.kind === "agent" ? one.agents : admits(one, target)), left = target.kind === "agent" ? [] : all.apps.filter((one) => !can(one)).map((one) => one.label), had = form.give && thing ? clients.map((one) => one.id).filter(has) : [], full = form.give && thing && form.actions.length > 0 && form.actions.every((action) => valueOf(all, target, thing, action).value === "*"), ids = [...had, ...form.clients.filter((id) => !had.includes(id))], missing = ids.filter((id) => !clients.some((one) => one.id === id));
    const option = (one) => html`<option value=${one.id} .selected=${one.id === form.thing}>${one.label}</option>`, tools = target.kind === "agent" ? [] : all.tools.filter((tool) => tool.state === "published");
    const whose = target.kind === "person" && target.role ? roleName(target.role) : null;
    return html`${!form.give ? nothing : html`<label><span>${p.thing}</span><span class="ok-select"><select aria-invalid=${form.problem?.field === "thing" ? "true" : nothing} @change=${(event) => admin.pick(event.target.value)}><option value="" disabled .selected=${!form.thing}>${p.pickThing}</option><optgroup label=${p.apps}>${all.apps.filter(can).map(option)}</optgroup>${tools.length ? html`<optgroup label=${p.tools}>${tools.map(option)}</optgroup>` : nothing}</select></span></label>${left.length ? html`<p class="ok-fill-note">${(target.kind === "role" ? p.notForRole : target.role ? p.notFor : p.noRoleYet)(left)}</p>` : nothing}`}
      ${!thing ? nothing : html`${A.notes[thing.id] ? html`<p class="ok-fill-note">${A.notes[thing.id]}</p>` : nothing}
        ${form.give && thing.actions.length > 1 && target.kind !== "agent" ? picks(p.what, thing.actions.map((action) => [action, verb(thing, action)]), form.actions, (id, on) => admin.change({ actions: toggle(form.actions, id, on) }), "checkbox") : nothing}
        ${thing.byClient && state().has.clients !== "ready" ? problemLine(p.registry, html`<button type="button" @click=${admin.start}>${T.retry}</button>`) : thing.byClient ? html`${full ? html`<p class="ok-fill-note">${p.already(p.all)}</p>` : html`${picks(p.scope, [["some", p.scopes.some], ["all", p.scopes.all], ...(form.give ? [] : [["none", p.scopes.none]])], form.scope, (id) => admin.change({ scope: id }))}
          ${form.scope === "some" ? html`<div class="adm-clients">${picks(html`<span class="ok-sr">${p.scopes.some}</span>`, [...clients.map((one) => [one.id, one.name, had.includes(one.id) ? p.had : "", had.includes(one.id)]), ...missing.map((id) => [id, clientName(id)])], ids, (id, on) => admin.change({ clients: toggle(form.clients, id, on) }), "checkbox")}${clients.length ? nothing : quiet(p.noClients)}</div>` : nothing}`}` : full ? html`<p class="ok-fill-note">${p.already("")}</p>` : nothing}
        ${whose ? html`<p class="ok-fill-note">${now.role.length ? p.roleGives(whose, scope(thing, now.role)) : p.roleNot(whose)}</p>` : target.kind === "role" ? html`<p class="ok-fill-note">${p.affects(target.people.map(name))}</p>` : nothing}`}`;
  }
  const BODIES = {
    invite: (form) => html`${written(form, "name", f.invite.name)}${written(form, "email", f.invite.email, { type: "email", max: 254, mode: "email" })}
      <label><span>${f.invite.role}</span><span class="ok-select"><select aria-invalid=${form.problem?.field === "role" ? "true" : nothing} @change=${(event) => admin.change({ role: event.target.value })}><option value="" disabled .selected=${!form.role}>${f.invite.pick}</option>${teamRoles().map((one) => html`<option value=${one.id} .selected=${one.id === form.role}>${one.label}</option>`)}${admin.local && state().roles.some((one) => one.id === "client") ? html`<option value="client" .selected=${form.role === "client"}>${f.invite.guest}</option>` : nothing}</select></span></label>${form.role === "client" ? nothing : opens(form.role)}`,
    role: (form) => html`${picks(A.facts.role, teamRoles().map((one) => [one.id, one.label, one.id === form.person.proposed && one.id !== form.person.role ? f.role.proposed : ""]), form.role, (id) => admin.change({ role: id }))}${opens(form.role)}`,
    level: (form) => html`${picks(A.roles.levelLegend, LEVELS.map((id) => [id, A.levels[id]]), form.level, (id) => admin.change({ level: id }))}<p class="ok-fill-note">${p.affects(form.people.map(name))}</p>`,
    type: (form) => picks(A.facts.status, [["team", f.type.team], ...(form.person.owner ? [] : [["client", f.type.client]])], form.type, (id) => admin.change({ type: id })),
    link: (form) => written(form, "subject", f.link.subject, { max: 40 }), whatsapp: (form) => written(form, "number", f.whatsapp.number, { type: "tel", max: 20, mode: "tel" }),
    permit: (form) => (form.changes ? nothing : permitForm(form)),
  };
  function wordsOf(form) {
    const { action, person: who } = form, own = f[action], whose = who ? name(who) : "", grave = GRAVE.has(action) || form.taking || (action === "adopt" && form.back) || action === "config";
    if (action === "permit") return form.changes ? { title: form.title, text: form.text, yes: form.taking ? p.take : p.back, grave } : { title: form.give ? p.giveTo(name(form.target)) : p.changeFor(thingOf(state().permits, form.thing)?.label ?? "", name(form.target)), text: form.give ? "" : `${A.list(form.actions.map((one) => verb(thingOf(state().permits, form.thing), one)))}.`, yes: form.give ? p.give : p.save };
    if (action === "level") return { title: A.roles.level(form.label, roleName(form.role)), text: "", yes: p.save };
    if (action === "factor") return { title: own.title(whose, form.required), text: own.text(form.required), yes: own.yes(form.required) };
    if (action === "token") return { title: own.title(form.token.prefix, form.name), text: own.text, yes: own.yes, grave };
    if (action === "adopt") return { title: own.title(form.links.length, form.back), text: own.text(form.names, form.back), yes: own.yes(form.back), grave };
    const text = typeof own.text === "function" ? own.text(["resend", "retry"].includes(action) ? who.invite.email : whose) : own.text;
    return { title: typeof own.title === "function" ? own.title(whose) : own.title, text: text + (!admin.local && own.plane ? own.plane : ""), yes: own.yes, grave };
  }
  /** What went wrong and what to do next: again, or look. Nothing is sent twice by itself. */
  function trouble(problem) {
    const text = problem.kind === "missing" ? A.need[problem.field] : A.problems[problem.kind] ?? problemText(problem), way = problem.kind === "login" ? "retry" : wayOut(problem);
    return problemLine(text, way ? html`<button type="button" @click=${way === "retry" ? admin.save : admin.check}>${way === "retry" ? T.retry : A.check}</button>` : problem.kind === "secondFactor" ? html`<a href="/auth/oidc/login?reauth=1">${A.enterAgain}</a>` : nothing, "ok-form-problem");
  }
  function form(shut) {
    const own = state().form;
    if (!own) return nothing;
    const { yes, grave } = wordsOf(own);
    if (own.action === "until") return html`<p class="ok-fill-note"><b>${label(true, T.needs.title)}.</b></p><div class="ok-ask-end">${button({ label: T.close, click: shut })}</div>`;
    return html`<form class="ok-fill" novalidate @submit=${(event) => { event.preventDefault(); admin.save(); }}>${BODIES[own.action]?.(own) ?? nothing}
      ${own.problem ? trouble(own.problem) : nothing}
      ${askEnd(shut, html`<button class="ok-btn ${grave ? "is-grave" : "is-primary"}" type="submit" ?disabled=${own.saving || own.problem?.kind === "unknown"}>${yes}</button>`)}</form>`;
  }
  // The question follows the state: it opens with it, it is drawn again with each change, and draw() closes it.
  function askWhatIsAsked() {
    const own = state().form;
    if (question && (!own || own.quiet || own.request !== seenBefore.form)) { const before = question; question = null; before.close(); }
    if (!own || own.quiet) return;
    if (question) question.draw();
    else if (!own.giving || own.problem) { const { title, text } = wordsOf(own), mine = own.request; seenBefore.form = mine; question = ask({ title, text, body: form, closed: () => { if (state().form?.request === mine) admin.closeForm(); } }); if (["invite", "link", "whatsapp"].includes(own.action)) document.querySelector(".ok-ask input")?.focus(); }
    if (own.problem && own.problem !== seenBefore.problem && own.problem.field) document.querySelector(".ok-ask [aria-invalid]")?.focus();
    seenBefore.problem = own.problem;
  }
  function doneWords(done) {
    const thing = done.action === "permit" ? thingOf(state().permits, done.form.thing)?.label : "", [title, what] = A.did[done.action](done.form, roleName, thing);
    return { name: title, title: done.note ? A.didNote[done.note] ?? A.departures[done.note] ?? what : what };
  }

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    const { kind, view, open, focus, done } = state(), one = kind === "ready" && open ? admin.one() : null, side = Boolean(open) && kind !== "loading" && view !== "record", now = side ? `${view} ${open}` : null, opened = now !== seenBefore.open;
    const words = done && doneWords(done), content = () => (!one ? (kind === "ready" ? html`<article class="ok-panel">${empty(A.choose[view], button({ label: T.close, click: close }))}</article>` : nothing) : view === "settings" ? more.topic(one, { panel }) : view === "roles" ? role(one) : one.kind === "agent" ? agent(one) : person(one));
    render(html`<div class="ok-split is-admin" data-view=${view} ?data-side=${side}>${list()}${keyed(now, side ? content() : nothing)}
      ${doneLine({ done: done && { ...done, title: words.title }, name: words?.name, undo: done?.undo && admin.undo, dismiss: admin.dismiss })}</div>`, place);
    if (opened && now && one) place.querySelector("#ok-admin-title")?.focus({ preventScroll: true });
    if (opened && now) scrollTo(0, 0);
    if (focus !== seenBefore.focus && focus && !open) focusRow(focus.key);
    Object.assign(seenBefore, { open: one || !side ? now : seenBefore.open, focus });
    askWhatIsAsked();
  }
  admin.subscribe(draw);
  onNarrow(draw);
  draw();
}
