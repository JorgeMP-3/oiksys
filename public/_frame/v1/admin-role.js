// The grants of one role. Each row says what the server returned and stays open while that answer changes.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { face } from "./faces.js";
import { LIST, clientCount, limitOf, ownsList, permissionLines, reasons, same, levelOf } from "./admin-model.js";
import { button, problemLine } from "./work-controls.js";
import { problemWords } from "./admin-more.js";
import { permitSwitches } from "./admin-permit-switches.js";
import A from "./es-admin.js";
import T from "./es-work.js";
import R from "./es-admin-roles.js";

const p = A.permits, MAX_FACES = 5;
const order = [LIST, "context", "campaigns", "appointments", "plane-tasks", "plane"];
const position = ({ id }) => order.includes(id) ? order.indexOf(id) : order.length;
const first = one => one.mine ? A.you : one.name?.split(" ")[0] || A.unnamed;
function names(people) {
  const counts = new Map();
  for (const who of people) counts.set(first(who), (counts.get(first(who)) ?? 0) + 1);
  return A.list(people.map(who => counts.get(first(who)) > 1 ? who.name || A.unnamed : first(who)));
}

export function roleDetail({ admin, main, leads, looks, lacks, onlyOwner, sections, mark, lines, covers, limited, verb, redraw, noteOf, clientName }) {
  const state = admin.state;
  let editing = null, role = state().open;
  const retained = new Set();
  admin.subscribe(() => {
    if (state().view !== "roles" || state().open !== role) { editing = null; retained.clear(); role = state().open; }
  });

  function rail() {
    const { people, has } = state(), guests = people.filter(who => who.guest && who.status !== "out");
    const roles = admin.roles().sort((a, b) => b.people.length - a.people.length);
    return html`<aside class="adm-rail ok-list-area"><header><h2>${A.views.roles}</h2></header>
      <nav class="adm-links" aria-label=${A.views.roles}>
        ${roles.map(each => main(each, html`<b>${each.label}</b><small>${names(each.people) || A.roles.people(0)}</small>`))}
        ${main(guests.length === 1 ? { view: "people", id: guests[0].id } : { view: "settings", id: "guests" },
          html`<b>${R.outside}</b><small>${has.guests === "ready" ? [names(guests), R.noRole].filter(Boolean).join(". ") : A.guests.down}</small>`)}
      </nav><div class="adm-history">${leads({ id: null }, "roles", R.compare)}</div></aside>`;
  }

  function affected(one, locked) {
    const people = one.people, n = people.length, { permits } = state();
    const apart = people.some(who => permits.exceptions[who.id] || permits.toolPeople[who.id]);
    return html`<div class="adm-affected"><div class="adm-faces">${people.slice(0, MAX_FACES).map(who => leads(who, "people",
      html`<span title=${who.name}>${face(looks.person(who), "l")}<span class="ok-sr">${who.name}</span></span>`))}</div>
      <div>${!n ? A.roles.people(0) : locked ? names(people) : R.changing(n, names(people), admin.agentsDoor, n === 1 && people[0].mine)}
        ${apart ? html`<small>${R.personal}</small>` : nothing}</div></div>`;
  }

  const busy = () => state().stale || state().form?.saving || state().form?.problem?.kind === "unknown";
  function clients(one, thing, group, mixed) {
    const value = group[0].value, actions = group.map(line => line.action);
    const choose = scope => {
      if (busy()) return;
      admin.pick(thing.id, { target: one, give: false, actions });
      admin.change({ scope });
    };
    return html`<div class="adm-role-scope"><span>${mixed ? A.list(actions.map(action => verb(thing, action))) : R.scope}</span>
      <div>${["all", "some"].map(scope => html`<button type="button" aria-pressed=${String((value === "*") === (scope === "all"))}
        ?disabled=${busy()} @click=${() => choose(scope)}>${R[scope]}</button>`)}</div></div>`;
  }

  function edit(one, thing, items, groups) {
    const { form, permits } = state(), problem = form?.quiet && form.thing === thing.id && form.problem;
    const label = line => verb(thing, line.action), others = items[0].on && items.slice(1).some(line => line.on);
    const note = noteOf(thing), personal = thing.id === LIST ? one.people.filter(who => ownsList(permits, who.id)) : [];
    return permitSwitches({
      lines: items, label, busy: Boolean(form?.saving), disabled: line => line.invalid || state().stale || form?.problem?.kind === "unknown",
      flip: line => admin.switchRole(one.id, permits.version, thing.id, line.action),
      hint: (line, i) => line.invalid ? html`<small data-late>${A.asks.invalid}</small>` : !i && others ? html`<small>${R.takesRest(label(items[0]))}</small>` : nothing,
      footer: html`${thing.byClient ? groups.map(group => clients(one, thing, group, groups.length > 1)) : nothing}
        ${note ? html`<p>${note}</p>` : nothing}
        ${personal.length ? html`<p>${A.limit.own(personal.map(who => who.name || A.unnamed))}</p>` : nothing}
        ${problem ? problemLine(problemWords(problem), problem.kind === "unknown" ? button({ label: A.check, click: admin.check, disabled: form.saving }) : nothing) : nothing}`,
    });
  }

  function application(one, thing, locked) {
    const { permits, clients, has } = state(), items = permissionLines(permits, one, thing);
    const active = items.filter(line => line.on), open = editing === thing.id, groups = [];
    for (const line of active) {
      const group = groups.find(group => same(group[0].value, line.value));
      if (group) group.push(line);
      else groups.push([line]);
    }
    const verbs = group => R.actions(group.map(line => verb(thing, line.action)));
    const scope = group => {
      const { value } = group[0], limit = limitOf(permits, one, thing, value);
      if (limit.kind === "each" && value === "*") return limited(limit);
      const text = value !== "*" && value.length > 4 && has.clients === "ready"
        ? html`${R.upper(p.some(value.slice(0, 3).map(clientName)))} <details class="adm-role-names"><summary>${R.more(value.length - 3)}</summary>${A.list(value.slice(3).map(clientName))}</details>`
        : R.upper(covers({ thing, value, limit }));
      return html`${text}${["empty", "outside", "each"].includes(limit.kind) ? html`<small>${limited(limit)}</small>` : nothing}`;
    };
    const list = thing.id === LIST && active.length && has.clients === "ready", all = active[0]?.value;
    const count = list ? clientCount(clients, all) : null;
    const summary = !active.length ? R.closed : list ? R.seeClients(count, all === "*")
      : groups.length === 1 ? verbs(active) : groups.map(group => html`<span>${verbs(group)} · ${scope(group)}</span>`);
    const toggle = () => { editing = open ? null : thing.id; retained.add(thing.id); redraw(); };
    return html`<li data-grant=${thing.id}>${mark(thing.id, thing.label)}<span><b>${thing.label}</b><small>${summary}</small></span>
      <div class="adm-role-change"><span>${thing.byClient && groups.length === 1 && (!list || all !== "*") ? scope(active) : nothing}</span>
      ${locked ? nothing : html`<button type="button" class="adm-text" aria-expanded=${String(open)} aria-label="${open ? T.close : p.change} ${thing.label}"
        ?disabled=${busy()} @click=${toggle}>${open ? T.close : p.change}</button>`}</div>
      ${open && !locked ? edit(one, thing, items, groups) : nothing}</li>`;
  }

  function page(one, section, locked) {
    const level = levelOf(state().access, one.id, section.id);
    const ask = () => admin.ask("level", { role: one.id, section: section.id, label: section.label, level, before: level, people: one.people });
    return html`<li data-page=${section.id}>${mark(section.id, section.label)}<span><b>${section.label}</b><small>${section.id === "home" ? R.levels[level] : A.levels[level]}</small></span>
      ${locked ? nothing : html`<div class="adm-role-change"><button type="button" class="adm-text" ?disabled=${busy()} @click=${ask} aria-label="${p.change} ${section.label}">${p.change}</button></div>`}</li>`;
  }

  return one => {
    const { permits } = state(), locked = admin.locked(one), why = reasons(permits, one);
    const gone = line => line.thing.tool && line.thing.state !== "published";
    const ids = new Set(why.given.filter(line => !gone(line)).map(line => line.thing.id));
    const apps = [...permits.apps, ...permits.tools].filter(thing => ids.has(thing.id) || retained.has(thing.id))
      .sort((a, b) => position(a) - position(b));
    return html`<section class="adm-board adm-role-page">${rail()}
      <article class="adm-main ok-panel">${lacks()}<h2 id="ok-admin-title" tabindex="-1">${R.title(one.label)}</h2>
      ${affected(one, locked)}${onlyOwner(one)}
      <ul class="adm-grants">${repeat(apps, thing => thing.id, thing => application(one, thing, locked))}
        ${sections().map(section => page(one, section, locked))}</ul>
      ${lines(one, "", why.taken, "taken", locked)}
      ${lines(one, p.idleRole, why.idle, "idle", locked)}
      ${lines(one, "", why.given.filter(gone), "given", locked)}
      ${locked ? nothing : html`<div class="adm-role-add"><button type="button" class="ok-btn" ?disabled=${busy()}
        @click=${() => admin.pick(null, { target: one, give: true })}>${R.give}</button></div>`}
      </article></section>`;
  };
}
