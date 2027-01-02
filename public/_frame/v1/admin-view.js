// OikSys frame v1 · Administración, drawn with lit-html: the people and, beside them, the open one with everything they
// can see and why; the roles, the same way; the record (admin-record-view.js) and settings (admin-more.js). What is read, what may be done
// and how it can fail is decided before (admin-model.js, admin-state.js, admin-actions.js).
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import T from "./es-work.js";
import A from "./es-admin.js";
import { departurePanel } from "./admin-departures.js";
import { drafts, leaving, read, send } from "./work-frame.js";
import { LEVELS, LIST, admits, agentIn, clientNamed, followsRoleList, homeOf, invitationAgent, invitationOffice, levelOf, limitOf, officeChanges, ownsList, permitChange, reasons, roleScopes, seen, thingOf, union, valueOf } from "./admin-model.js";
import { wayOut } from "./work-actions.js";
import { ask, askEnd, button, detailPanel, doneLine, empty, focusRow, programIcon, loading, onNarrow, plain, problemLine, walk } from "./work-controls.js";
import { moreOf, problemWords } from "./admin-more.js";
import { companyOf } from "./company-view.js";
import { applicationsView } from "./admin-applications.js";
import { agentPrograms } from "./admin-agents.js";
import { peopleView } from "./admin-people.js";
import { namedList, showing } from "./admin-person.js";
import P from "./es-admin-people.js";
import { rolesView } from "./admin-roles.js";
import { recordOf } from "./admin-record-view.js";

const p = A.permits, f = A.forms, GRAVE = new Set(["off", "cancelInvite", "unlink", "whatsappOff", "token", "disconnect", "githubOff"]);
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
/** Lines of the same thing that cover the same are one: «Ver y editar». */
const bundles = (lines) => { const of = new Map(); for (const line of lines) { const key = `${line.thing.id} ${JSON.stringify(line.value)} ${line.invalid}`; of.set(key, { ...line, key, actions: [...(of.get(key)?.actions ?? []), line.action] }); } return [...of.values()]; };

/** @param {Element} place @param {{ admin: ReturnType<typeof import("./admin-state.js").createAdmin>, company: ReturnType<typeof import("./company-state.js").createCompany>, data: object }} o */
export function mountAdmin(place, { admin, company, data, looksOf }) {
  const seenBefore = { open: null, focus: null, form: null, problem: null };
  let question = null;
  const state = () => admin.state(), roleName = (id) => state().roles.find((role) => role.id === id)?.label ?? (id ? id : A.noRole), name = (one) => one.name || A.unnamed;
  const clientName = (id) => { const [kind, text] = clientNamed(state(), id); return p.named[kind](text); }, names = (ids) => ids.map(clientName);
  const verb = (thing, action) => { const own = thing.names[action] ?? p.actions[action] ?? action; return own; };
  const scope = (thing, value) => (!value.length ? p.nothing : !thing.byClient ? "" : value === "*" ? p.all : state().has.clients === "ready" || value.some((id) => clientNamed(state(), id)[0] !== "unread") ? p.some(names(value)) : p.count(value.length));
  const listLabel = () => thingOf(state().permits, LIST)?.label ?? "";
  /** What a permission covers, inside the list «Clientes» of whoever has it. */
  const covers = ({ thing, value, limit }) => (limit?.kind === "all" ? A.limit.all(listLabel(), limit.clients.length) : scope(thing, value));
  // Inside a sentence only the first letter changes: a name that is in it keeps its capital.
  const small = (text) => text.charAt(0).toLowerCase() + text.slice(1);
  const says = (thing, actions, value, which = scope(thing, value)) => { const what = A.list(actions.map((action, i) => (i ? small(verb(thing, action)) : verb(thing, action)))); return which ? `${what}, ${which}` : what; };
  const leads = (one, view, text = name(one)) => html`<a href=${admin.href(one.id, view)} @click=${(event) => { if (plain(event)) { event.preventDefault(); admin.go({ view, open: one.id }); } }}>${text}</a>`;
  /** Who can, when it is not whoever is looking. */
  const onlyOwner = (target) => (!admin.locked(target) ? nothing : html`<p class="ok-note">${!state().admins ? A.only.unread : (target.kind === "role" ? A.only.role : target.mine ? A.only.self : A.only.person)(admin.owners())}</p>`);
  const exits = departurePanel({ admin, read, send, redraw: () => draw(), leads, leaving });
  const more = moreOf({ admin, name, roleName, leads });
  const redraw = () => draw(), looks = looksOf(redraw);
  const record = recordOf({ admin, looks, redraw, roleName, scope, verb });

  // ── The list ──────────────────────────────────────────────────────────────
  const main = (one, inside) => html`<a class="ok-row-main" href=${one.href ?? admin.href(one.id, one.view)} aria-current=${one.id === state().open ? "true" : nothing} @click=${(event) => { if (!one.href && plain(event)) { event.preventDefault(); admin.go({ view: one.view ?? state().view, open: one.id }); } }}>${inside}</a>`;
  const row = (one, inside) => html`<li class="ok-client adm-row" data-key=${one.id} ?data-open=${one.id === state().open}>${main(one, inside)}</li>`;
  /** What the list says somebody sees: their applications or, with none, the pages that come with their role. */
  const seesOf = (why, role) => { const sees = seen(why); return sees.length ? sees : pagesWith(role); };
  const head = (cols) => html`<div class="ok-client-head adm-row" aria-hidden="true">${cols.map((text) => html`<span>${text}</span>`)}</div>`;
  /** What did not answer, with the way to ask again. What is not seen for coming in without a second factor, too. */
  function lacks() {
    const { down: own, factor } = admin.lacks(), { has } = state(), down = own.length && planeSilent() ? [...own, "plane"] : own;
    return html`${state().stale ? html`<p class="ok-problem is-list" role="status"><span>${A.stale}</span> <button type="button" @click=${admin.start}>${T.retry}</button></p>` : nothing}
      ${down.length ? html`<p class="ok-problem is-list" role="status"><span>${A.missing(down.map((id) => A.sources[id]).filter(Boolean))}</span> <button type="button" @click=${admin.start}>${T.retry}</button></p>` : nothing}
      ${factor ? html`<p class="ok-problem is-list"><span>${A.needFactor}</span> <a href="/auth/oidc/login?reauth=1">${A.enterAgain}</a></p>` : nothing}
      ${has.accounts === "absent" && state().view === "people" ? html`<p class="ok-list-note">${A.onlyPlane}</p>` : nothing}`;
  }
  const planeSilent = () => state().view === "people" && state().has.plane === "down";
  const admins = () => state().admins ?? [];
  function list() {
    const { kind, view } = state();
    if (kind === "loading") return html`<section class="ok-list-area" aria-busy="true">${loading()}</section>`;
    if (kind !== "ready") return html`<section class="ok-list-area">${empty(kind === "denied" ? A.denied : A.down, kind === "denied" ? nothing : button({ label: T.retry, click: admin.start }))}</section>`;
    if (!["people", "record"].includes(view) && state().open && admin.one()) return nothing;
    if (!state().open && boards[view]) {
      return html`<section class=${view === "roles" ? "adm-board adm-roles" : "adm-board"} aria-label=${A.views[view]}>${boards[view]()}</section>`;
    }
    return html`<section class="ok-list-area" aria-label=${A.views[view]} @keydown=${walk}>${{ people: people.list, roles: roles.list, record: () => html`${lacks()}${record()}` }[view]?.() ?? html`${lacks()}${more.topics(row)}`}</section>`;
  }

  // ── What somebody can see, and why ────────────────────────────────────────
  const change = (target, line) => admin.pick(line.thing.id, { target, give: false, actions: line.actions });
  /** Taking away goes back to the role; what the role gives is taken from this person alone. */
  function take(target, line, group) {
    const { permits } = state(), value = target.kind === "person" && group === "role" ? [] : null, whose = target.kind === "person" ? roleName(target.role) : "";
    const stays = target.kind === "person" && group === "given" && (line.role === "*" || line.role.length) ? f.take.role(whose, says(line.thing, line.actions, line.role)) : f.take.own(A.list(line.actions.map((action) => small(verb(line.thing, action)))), (line.thing.tool ? "" : "en ") + line.thing.label, covers(line));
    const list = line.thing.id === LIST && group !== "taken", own = list && target.kind === "role" ? target.people.filter((one) => ownsList(permits, one.id)) : [], end = [list && !(target.kind === "person" && group === "given") && A.limit.none, own.length && A.limit.own(own.map(name))].filter(Boolean).join(" ");
    admin.ask("permit", { target, thing: line.thing.id, actions: line.actions, taking: group !== "taken", giving: group === "taken", changes: line.actions.map((action) => permitChange(permits, target, line.thing, action, value)), title: (group === "taken" ? p.giveBack : f.take.title)(line.thing.label, name(target)),
      text: group === "idle" ? (target.kind === "role" ? p.takeIdleRole : p.takeIdle) : group === "taken" ? p.gives(whose, says(line.thing, line.actions, line.role)) : [stays, target.kind === "role" && f.take.of(target.people.filter((one) => !own.includes(one)).map(name)), end].filter(Boolean).join(" ") });
    if (group === "taken") admin.save();
  }
  const limited = ({ kind, clients }) => ({ each: () => A.limit.each, empty: () => A.limit.empty(listLabel()), all: () => A.limit.all(listLabel(), clients.length).replace(/^./, (letter) => letter.toUpperCase()) + ".", outside: () => A.limit.outside(listLabel(), names(clients)) }[kind]?.() ?? "");
  /** The same in a line of the page, where the clients that do not fit open and are named. */
  const told = (thing, actions, value, which = scope(thing, value)) => (thing.byClient && Array.isArray(value) && value.length > 4 && which === scope(thing, value) && state().has.clients === "ready" ? html`${says(thing, actions, value, "de")} ${namedList(names(value))}` : says(thing, actions, value, which));
  function lineOf(target, line, group, fixed) {
    const { thing } = line, several = thing.byClient && Array.isArray(line.value) && line.value.length > 1 && !line.invalid ? line.value.length : 0, gone = thing.tool && thing.state !== "published" ? p.gone[thing.state] ?? p.gone.unpublished : "", may = !fixed;
    return html`<li data-key=${line.key}><span><b>${thing.label}</b>${thing.tool ? nothing : exits.kind(thing.id)}<small>${line.invalid ? html`<span data-late>${p.invalid}</span>` : html`<span>${group === "taken" ? told(thing, line.actions, line.role) : told(thing, line.actions, line.value, covers(line))}</span>`}</small>
        ${group !== "taken" && ["empty", "outside"].includes(line.limit.kind) ? html`<small><span>${limited(line.limit)}</span></small>` : nothing}
        ${group === "given" && target.kind === "person" && (line.role === "*" || line.role.length) ? html`<small><span>${p.instead(scope(thing, line.role) || p.actions[line.actions[0]].toLowerCase())}</span></small>` : nothing}${gone ? html`<small><span>${gone}</span></small>` : nothing}</span>
      ${!may ? nothing : html`<span class="adm-do">${group === "taken" && !line.invalid ? button({ label: p.back, click: () => take(target, line, group) }) : html`
        ${gone || group === "idle" || (!thing.byClient && group !== "role") ? nothing : thing.byClient ? button({ label: p.change, click: () => change(target, line) }) : nothing}${group === "role" && thing.byClient ? nothing : button({ label: several ? P.clients.takeAll(several) : p.take, click: () => take(target, line, line.invalid ? "given" : group) })}`}</span>`}</li>`;
  }
  const lines = (target, title, rows, group, fixed, before = nothing) => (!rows.length && before === nothing ? nothing : html`<div class="adm-why" data-why=${group}>${title ? html`<h4>${title}</h4>` : nothing}<ul class="ok-todos">${before}${repeat(bundles(rows), (line) => line.key, (line) => lineOf(target, line, group, fixed))}</ul></div>`);
  /** What somebody will see with a role, before it is given to them. Whoever is not in yet does not lose anything: what it does not give is not said. */
  const opens = (id, office = null, fresh = false) => {
    const { roles, permits: current, access, clients } = state();
    if (!roles.some(role => role.id === id)) return nothing;
    const template = { ...current.templates[id] };
    if (office) for (const change of officeChanges(template, office, clients, current.owners)) template[change.app] = { ...template[change.app], leer: change.clients };
    const permits = office ? { ...current, templates: { ...current.templates, [id]: template } } : current;
    const pages = sections().filter(one => levelOf(access, id, one.id) !== "none").map(one => one.label);
    // One line for each application, as in the page of a person: what covers the same clients goes together.
    const said = ({ thing, actions, value }) => (fresh && thing.id === "context" && actions.join() === "leer" ? f.invite.reads(thing.label, scope(thing, value))
      : `${thing.label} · ${P.theirs(says(thing, actions, value, ""))}, ${value.length ? scope(thing, value) : f.denied}`);
    return html`<div class="ok-fill-note" role="status">
      <p>${f.opens(seen(reasons(permits, { kind: "role", id })), pages, Boolean(office))}</p>
      ${bundles(roleScopes(permits, id)).filter(({ value }) => value.length || !fresh).map((line) => html`<p>${said(line)}</p>`)}
    </div>`;
  };
  // Match the names people actually open, including this installation's aliases.
  const pageNames = new Map((data.catalogue ?? []).flatMap(group => group.items.map(item => [item.id, item.label])));
  const sections = (editable = true) => (state().access?.sections ?? []).filter(one => Boolean(one.editable) === editable)
    .map(one => ({ ...one, label: pageNames.get(one.id) ?? one.label }));
  function pagesWith(role) { return role ? sections().filter((one) => levelOf(state().access, role, one.id) !== "none").map((one) => one.label) : []; }
  function pagesOf(role) {
    const open = sections().map((one) => [one, levelOf(state().access, role, one.id)]).filter(([, level]) => level !== "none").map(([one, level]) => (level === "partial" ? `${one.label} (${A.levels.partial.toLowerCase()})` : one.label));
    return sections().length ? html`<li><span><b>${p.pages}</b><small><span>${open.length ? open.join(", ") : p.noPages}</span></small></span></li>` : nothing;
  }
  function permits(target) {
    const why = reasons(state().permits, target), fixed = admin.locked(target), none = !why.given.length && !why.role.length && !why.taken.length;
    const role = target.kind === "person" && target.role;
    return html`<section class="ok-block-of" aria-labelledby="ok-permits"><header><h3 id="ok-permits">${target.kind === "role" ? A.roles.apps : p.title}</h3></header>
      ${none && !role ? quiet(target.kind === "role" ? p.noneRole : target.kind === "agent" ? p.noneAgent : p.none) : nothing}
      ${lines(target, target.kind === "person" ? p.given(why.given.length) : "", why.given, "given", fixed)}
      ${lines(target, target.kind === "role" ? "" : p.taken, why.taken, "taken", fixed)}
      ${lines(target, target.kind === "role" ? p.idleRole : p.idle(role ? roleName(role) : ""), why.idle, "idle", fixed)}
      ${role ? lines(target, p.role(roleName(role)), why.role, "role", fixed, pagesOf(role)) : lines(target, p.start, why.role, "role", fixed)}</section>`;
  }

  // ── The open one ──────────────────────────────────────────────────────────
  const close = () => admin.go({ view: state().view, open: null });
  function panel({ title, body }) {
    const { view, open } = state(), parent = view === "settings" ? homeOf(open) : view;
    return detailPanel({ section: "admin", title, body: html`${lacks()}${body}`, close, tabs: {
      label: A.views[parent], text: A.back, back: admin.href(null, parent), current: admin.href(open, view),
    } });
  }
  const shared = { admin, leads, onlyOwner, row, head, seesOf, lacks, admins, panel, permits };
  const settings = () => state().config?.settings.filter(one => one.group === "agent_programs") ?? [];
  const mark = (id, name = "") => {
    const sign = state().sections.find(one => one.id === id)?.icon ?? ({ clientes: "clients", context: "guides", "oiksys-home": "home", oiksys: "search", profile: "profile", vault: "vault", correo: "mail", "plane-tasks": "task", plane: "plane", mcp: "connections" })[id];
    return html`<span class="adm-mark" aria-hidden="true">${programIcon(sign, name)}</span>`;
  };
  const controls = {
    change(topic, setting, value, label, options = {}) {
      const { config, form, stale } = state(), version = config.version;
      const mine = form?.quiet && form.subject === options.role && Object.hasOwn(form.values ?? {}, setting.key), problem = mine && form.problem;
      const disabled = stale || options.locked || !config.can_edit || form?.saving || form?.problem?.kind === "unknown";
      const click = event => { if (event.detail < 2 && !disabled) admin.switchSetting(topic, setting.key, value, version, options.role); };
      return html`${options.on === undefined ? button({ label, variant: setting.value ? "" : "primary", disabled, click })
        : html`<button type="button" class="adm-role-toggle" role="switch" aria-checked=${String(options.on)} ?disabled=${disabled} @click=${click}>${label}</button>`}
        ${problem ? problemLine(problemWords(problem), problem.kind === "unknown" ? button({ label: A.check, click: admin.check, disabled: form.saving }) : nothing) : nothing}`;
    },
  };
  const options = { ...shared, settings, looks, exits, send, redraw, mark, more, controls };
  const roles = rolesView({ ...options, main, sections, data, lines, covers, limited, verb, noteOf, clientName, about: JSON.parse(decodeURIComponent(place.dataset.about ?? "[]")) });
  const boards = { programs: applicationsView({ ...options, drafts }), agents: agentPrograms(options), roles: roles.board };
  const people = peopleView({ ...shared, looks, redraw, read, verb, data, name, roleName, clientName, listLabel, exits, planeSilent });

  // ── Questions and forms ───────────────────────────────────────────────────
  const picks = (legend, options, chosen, choose, type = "radio") => html`<fieldset><legend>${legend}</legend>${options.map(([id, text, hint, disabled = false]) => html`<label class="ok-pick"><input type=${type} name=${legend} value=${id} .checked=${type === "radio" ? id === chosen : chosen.includes(id)} ?disabled=${disabled} @change=${(event) => choose(id, event.target.checked)}><span>${text}${hint ? html` <small>${hint}</small>` : nothing}</span></label>`)}</fieldset>`;
  const toggle = (all, id, on) => (on ? [...new Set([...all, id])] : all.filter((one) => one !== id));
  const written = (form, id, text, extra = {}) => { const bad = form.problem?.field === id; return html`<label><span>${text}</span><input type=${extra.type ?? "text"} maxlength=${extra.max ?? 150} autocomplete="off" inputmode=${extra.mode ?? nothing} autocapitalize=${extra.type === "email" ? "none" : nothing} spellcheck="false" enterkeyhint="done" .value=${form[id] ?? ""} aria-invalid=${bad ? "true" : nothing} aria-describedby=${bad ? "ok-form-problem" : nothing} @input=${(event) => admin.change({ [id]: event.target.value })}></label>`; };
  /** The roles that are not theirs to give are not offered: it says who gives them. */
  function notGiven() {
    const rest = state().roles.filter((one) => one.id !== "client" && !admin.givable().includes(one)).map((one) => one.label);
    return rest.length ? html`<p class="ok-fill-note">${state().admins ? A.only.roles(rest, admin.owners()) : A.only.unread}</p>` : nothing;
  }
  function noteOf({ id }) { return id === LIST && !admin.local ? A.notes.clientesPlane : id === "mcp" && state().permits.apps.some((one) => ["plane", "anuncios", "crm", "tableros"].includes(one.id)) ? `${A.notes.mcp} ${A.notes.opens}` : A.notes[id]; }
  /** What the list «Clientes» makes of what is being chosen, said at that moment, and to whom the change does not reach. */
  function limits({ target, scope: chosen, give, clients, actions }, thing) {
    const all = state().permits, value = chosen === "all" ? "*" : chosen === "none" ? [] : give ? union(valueOf(all, target, thing, actions[0] ?? thing.actions[0]).value, clients) : clients;
    const own = thing.id === LIST && target.kind === "role" ? target.people.filter((one) => ownsList(all, one.id)) : [];
    // A new client can open just the card, and the new list can stop following the role.
    const has = thing.id === LIST ? valueOf(all, target, thing, "leer").value : "*", fresh = has === "*" ? [] : state().clients.filter(({ id }) => !has.includes(id) && (value === "*" || value.includes(id))), bare = fresh.filter(({ id }) => !showing(all, target, id).length).map((one) => one.name);
    return [thing.id === LIST && chosen === "some" && A.limit.later, fresh.length && followsRoleList(all, target) && P.clients.separate(name(target), target.mine), bare.length > 0 && (bare.length === 1 && fresh.length === 1 ? P.clients.only : P.clients.onlyOf(bare)), limited(limitOf(all, target, thing, value)), own.length > 0 && A.limit.own(own.map(name))].filter(Boolean).map((text) => html`<p class="ok-fill-note" role="status">${text}</p>`);
  }
  function permitForm(form) {
    const { permits: all, clients } = state(), { target } = form, thing = thingOf(all, form.thing), now = thing ? valueOf(all, target, thing, form.actions[0] ?? thing.actions[0]) : null;
    const has = (id) => form.actions.length > 0 && form.actions.every((action) => { const { value } = valueOf(all, target, thing, action); return value === "*" || value.includes(id); });
    const can = (one) => (target.kind === "agent" ? one.agents : admits(one, target)), left = target.kind === "agent" ? [] : all.apps.filter((one) => !can(one)).map((one) => one.label), had = form.give && thing ? clients.map((one) => one.id).filter(has) : [], full = form.give && thing && form.actions.length > 0 && form.actions.every((action) => valueOf(all, target, thing, action).value === "*"), ids = [...had, ...form.clients.filter((id) => !had.includes(id))], missing = ids.filter((id) => !clients.some((one) => one.id === id));
    const option = (one) => html`<option value=${one.id} .selected=${one.id === form.thing}>${one.label}</option>`, tools = target.kind === "agent" ? [] : all.tools.filter((tool) => tool.state === "published");
    const whose = target.kind === "person" && target.role ? roleName(target.role) : null;
    const every = full && thing.byClient && limitOf(all, target, thing, "*").kind === null;
    return html`${!form.give ? nothing : html`<label><span>${p.thing}</span><span class="ok-select"><select aria-invalid=${form.problem?.field === "thing" ? "true" : nothing} @change=${(event) => admin.pick(event.target.value)}><option value="" disabled .selected=${!form.thing}>${p.pickThing}</option><optgroup label=${p.apps}>${all.apps.filter(can).map(option)}</optgroup>${tools.length ? html`<optgroup label=${p.tools}>${tools.map(option)}</optgroup>` : nothing}</select></span></label>${left.length ? html`<p class="ok-fill-note">${(target.kind === "role" ? p.notForRole : target.role ? p.notFor : p.noRoleYet)(left)}</p>` : nothing}`}
      ${!thing ? nothing : html`${noteOf(thing) ? html`<p class="ok-fill-note">${noteOf(thing)}</p>` : nothing}
        ${form.give && thing.actions.length > 1 && target.kind !== "agent" ? picks(p.what, thing.actions.map((action) => [action, verb(thing, action)]), form.actions, (id, on) => admin.change({ actions: toggle(form.actions, id, on) }), "checkbox") : nothing}
        ${thing.byClient && state().has.clients !== "ready" ? problemLine(p.registry, html`<button type="button" @click=${admin.start}>${T.retry}</button>`) : thing.byClient ? html`${full ? html`<p class="ok-fill-note">${p.already(every ? p.all : "")}</p>` : html`${picks(p.scope, [["some", p.scopes.some], ["all", p.scopes.all], ...(form.give ? [] : [["none", p.scopes.none]])], form.scope, (id) => admin.change({ scope: id }))}
          ${form.scope === "some" ? html`<div class="adm-clients">${picks(html`<span class="ok-sr">${p.scopes.some}</span>`, [...clients.map((one) => [one.id, one.name, had.includes(one.id) ? p.had : "", had.includes(one.id)]), ...missing.map((id) => [id, clientName(id)])], ids, (id, on) => admin.change({ clients: toggle(form.clients, id, on) }), "checkbox")}${clients.length ? nothing : quiet(p.noClients)}</div>` : nothing}`}${limits(form, thing)}` : full ? html`<p class="ok-fill-note">${p.already("")}</p>` : nothing}
        ${whose ? html`<p class="ok-fill-note">${now.role.length ? p.roleGives(whose, scope(thing, now.role)) : p.roleNot(whose)}</p>` : target.kind === "role" ? html`<p class="ok-fill-note">${p.affects(target.people.filter((one) => form.actions.some((action) => valueOf(all, one, thing, action).own === undefined)).map(name))}</p>` : nothing}`}`;
  }
  function agentChoice(form) {
    const agent = invitationAgent(state(), { ...form, me: admin.me });
    if (!agent) return nothing;
    if (agent.closed) return html`<p class="ok-fill-note">${f.invite.closed}</p>`;
    const wide = state().permits.apps.some(app => ["plane", "anuncios", "crm", "tableros"].includes(app.id));
    const more = wide && (agent.inherited || agent.choice) ? html`<small>${P.opens.alsoChanges}</small>` : nothing;
    if (agent.inherited) return html`<p class="ok-fill-note">${f.invite.inherited} ${more}</p>`;
    return html`<label class="ok-pick"><input type="checkbox" .checked=${Boolean(agent.choice)} ?disabled=${form.saving} @change=${event => admin.change({ prepare: event.target.checked })}>
      <span>${f.invite.prepare}<small>${agent.choice ? f.invite.approve : f.invite.readOnly}</small>${more}</span></label>`;
  }
  function officeChoice(form, office) {
    if (!office) return nothing;
    const all = state().permits.templates[form.role]?.[LIST]?.leer === "*";
    return html`<label class="ok-pick"><input type="checkbox" .checked=${office.read} ?disabled=${form.saving} @change=${(event) => admin.change({ withOffice: event.target.checked })}>
      <span>${f.invite.office}<small>${!office.read && all ? f.invite.ownList : f.invite.about}</small></span></label>`;
  }
  const BODIES = {
    invite: (form) => {
      const office = invitationOffice(state(), { ...form, me: admin.me });
      return html`<div class="adm-invite">${written(form, "name", f.invite.name)}${written(form, "email", f.invite.email, { type: "email", max: 254, mode: "email" })}</div>
      <label><span>${f.invite.role}</span><span class="ok-select"><select aria-invalid=${form.problem?.field === "role" ? "true" : nothing} @change=${(event) => admin.change({ role: event.target.value, prepare: false })}><option value="" disabled .selected=${!form.role}>${f.invite.pick}</option>${admin.givable().map((one) => html`<option value=${one.id} .selected=${one.id === form.role}>${one.label}</option>`)}${admin.local && state().roles.some((one) => one.id === "client") ? html`<option value="client" .selected=${form.role === "client"}>${f.invite.guest}</option>` : nothing}</select></span></label>${officeChoice(form, office)}${agentChoice(form)}${notGiven()}${form.role === "client" ? nothing : opens(form.role, office, true)}`;
    },
    role: (form) => html`${picks(A.facts.role, admin.givable().map((one) => [one.id, one.label, one.id === form.person.proposed && one.id !== form.person.role ? f.role.proposed : ""]), form.role, (id) => admin.change({ role: id }))}${notGiven()}${opens(form.role)}`,
    level: (form) => html`${picks(A.roles.levelLegend, LEVELS.map((id) => [id, A.levels[id]]), form.level, (id) => admin.change({ level: id }))}<p class="ok-fill-note">${p.affects(form.people.map(name))}</p>`,
    type: (form) => html`${picks(A.facts.status, [["team", f.type.team], ...(form.person.owner ? [] : [["client", f.type.client]])], form.type, (id) => admin.change({ type: id }))}
      ${form.person.guest && form.type === "team" ? html`<p class="ok-fill-note" role="status">${f.type.back(form.person.storedRole && roleName(form.person.storedRole))}</p>` : nothing}`,
    link: (form) => written(form, "subject", f.link.subject, { max: 40 }), whatsapp: (form) => written(form, "number", f.whatsapp.number, { type: "tel", max: 20, mode: "tel" }),
    permit: (form) => (form.changes ? nothing : permitForm(form)),
  };
  function wordsOf(form) {
    const { action, person: who } = form, own = f[action === "cancelInvite" && who.invite?.state === "prepared" ? "unlist" : action], whose = who ? name(who) : "", grave = GRAVE.has(action) || form.taking || (action === "adopt" && form.back);
    if (action === "permit") return form.changes ? { title: form.title, text: form.text, yes: form.taking ? p.take : p.back, grave } : { title: form.give ? p.giveTo(name(form.target)) : p.changeFor(thingOf(state().permits, form.thing)?.label ?? "", name(form.target)), text: form.give ? "" : `${A.list(form.actions.map((one) => verb(thingOf(state().permits, form.thing), one)))}.`, yes: form.give ? p.give : p.save };
    if (action === "lend") return { title: form.title };
    if (action === "level") return { title: A.roles.level(form.label, roleName(form.role)), text: "", yes: p.save };
    if (action === "factor") return { title: own.title(whose, form.required), text: own.text(form.required), yes: own.yes(form.required) };
    if (action === "config") return { title: A.settings[form.topic][0] };
    if (action === "disconnect") return { title: own.title(form.agent.program, form.name), text: own.text, yes: own.yes, grave };
    if (action === "githubOff") return { title: own.title(form.organisation), text: own.text, yes: own.yes, grave };
    if (action === "token") return { title: own.title(form.token.prefix, form.name), text: own.text, yes: own.yes, grave };
    if (action === "adopt") return { title: own.title(form.links.length, form.back), text: own.text(form.names, form.back), yes: own.yes(form.back), grave };
    const text = typeof own.text === "function" ? own.text(["send", "resend", "retry"].includes(action) ? who.invite.email : whose) : own.text;
    return { title: typeof own.title === "function" ? own.title(whose) : own.title, text: text + (!admin.local && own.plane ? own.plane : ""), yes: own.yes, grave };
  }
  /** What went wrong and what to do next: again, or look. Nothing is sent twice by itself. */
  function trouble(problem) {
    const text = problem.kind === "missing" ? A.need[problem.field] : problemWords(problem), way = problem.kind === "login" ? "retry" : wayOut(problem);
    return problemLine(text, way ? html`<button type="button" @click=${way === "retry" ? admin.save : admin.check}>${way === "retry" ? T.retry : A.check}</button>` : problem.kind === "secondFactor" ? html`<a href="/auth/oidc/login?reauth=1">${A.enterAgain}</a>` : nothing, "ok-form-problem");
  }
  function form(shut) {
    const own = state().form;
    if (!own) return nothing;
    const { yes, grave } = wordsOf(own);
    return html`<form class="ok-fill" novalidate @submit=${(event) => { event.preventDefault(); admin.save(); }}>${BODIES[own.action]?.(own) ?? nothing}
      ${own.problem ? trouble(own.problem) : nothing}
      ${askEnd(shut, html`${own.action === "permit" ? exits.warningBefore() : nothing}<button class="ok-btn ${grave ? "is-grave" : "is-primary"}" type="submit" ?disabled=${own.saving || own.problem?.kind === "unknown"}>${yes}</button>`)}</form>`;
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
    // What was not done, or nobody knows, goes with what was asked: «Acceso quitado» would not be true.
    if (done.failed) return { name: wordsOf(done.form).title, title: "" };
    const thing = done.action === "permit" ? thingOf(state().permits, done.form.thing)?.label : "", [title, what] = (!done.failed && done.form.did) || A.did[done.action](done.form, roleName, thing);
    return { name: title, title: done.note ? A.didNote[done.note] ?? A.departures[done.note] ?? what : what };
  }

  // ── The page ──────────────────────────────────────────────────────────────
  // The page of the company has a source of its own. On a phone, how it is left is a place of its address, with its way back.
  const own = companyOf({ company, redraw: () => draw(), look: (on) => admin.go({ view: "company", open: on ? "vista" : null }) });
  function draw() {
    if (state().view === "company") {
      const looking = state().open === "vista";
      company.open();
      render(own.draw(looking), place);
      own.after(place);
      if (looking !== seenBefore.looking) scrollTo(0, 0);
      return void Object.assign(seenBefore, { open: null, looking });
    }
    const { kind, view, open, focus, done } = state();
    const selected = open ?? (kind === "ready" && view === "people" ? people.defaultOpen?.() : null);
    const one = kind === "ready" && selected ? admin.one(selected) : null, side = Boolean(selected) && kind !== "loading" && view !== "record", now = side ? `${view} ${selected}` : null, opened = now !== seenBefore.open;
    const words = done && doneWords(done), content = () => (!one ? (kind === "ready" ? html`<article class="ok-panel">${empty(A.choose[view] ?? A.choose.settings, button({ label: T.close, click: close }))}</article>` : nothing) : view === "people" ? people.detail(one) : view === "roles" ? roles.detail(one) : more.topic(one, { panel, mark }));
    render(html`<div class="ok-split is-admin" data-view=${view} ?data-side=${side}>${list()}${keyed(now, side ? content() : nothing)}
      ${exits.marking() ?? doneLine({ done: done && { ...done, title: words.title, problem: done.problem && { ...done.problem, text: problemWords(done.problem) } }, name: words?.name, undo: done?.undo && admin.undo, dismiss: admin.dismiss })}</div>`, place);
    if (opened && open && now && one) place.querySelector("#ok-admin-title")?.focus({ preventScroll: true });
    if (opened && now) scrollTo(0, 0);
    // The two lists of the record are changed with a button, which keeps the focus.
    if (focus !== seenBefore.focus && focus && !open && view !== "record") {
      const connected = focus.key === "connected" && place.querySelector(".adm-connections a");
      if (connected) connected.focus();
      else focusRow(focus.key);
    }
    // An agent alone and all of them are the same list: whoever goes from one to the other finds the focus where they come from.
    const alone = view === "record" ? agentIn(open) : null, from = seenBefore.alone;
    if (kind === "ready" && alone !== from && (alone === null || admin.readsKind() !== "loading")) {
      if (from !== undefined && alone !== null && (alone || from)) { place.querySelector(alone ? "#ok-rec-back" : `[data-agent="${from}"]`)?.focus({ preventScroll: true }); if (alone) scrollTo(0, 0); }
      seenBefore.alone = alone;
    }
    Object.assign(seenBefore, { open: one || !side ? now : seenBefore.open, focus });
    askWhatIsAsked();
  }
  admin.subscribe(exits.update);
  exits.update();
  admin.subscribe(draw);
  company.subscribe(() => state().view === "company" && draw());
  onNarrow(draw);
  draw();
}
