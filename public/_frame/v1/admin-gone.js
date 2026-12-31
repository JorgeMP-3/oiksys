// OikSys frame v1 · somebody who leaves, in «Personas». Before anybody presses: what closes by itself and what goes on open until somebody
// closes it there. Afterwards: from which programs they have still to be taken out, whose it is and since when. Nothing is said to be closed
// before the server has said it: what is read and what is written is in admin-departures.js.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { button, icon, problemLine } from "./work-controls.js";
import A from "./es-admin.js";
import D from "./es-departures.js";
import P from "./es-admin-people.js";

const G = P.gone, L = P.leaves;

export function goneView({ admin, exits, name, firstOf, portrait, mark, oiksys, agentMark, when, day, personOf, trouble, history, whoDid, onlyOwner, older, waiting, open, settle, parts }) {
  const state = admin.state, d = exits.people, outside = (app) => app.kind !== "integrated";
  const back = () => (admin.agentsDoor ? G.backAll : G.backPhoto);

  /** Whose it is to take them out: with a face only when the program says which person it is, never by their name. */
  function whose(app, at) {
    const who = app.responsible_id && personOf(app.responsible_id), mine = who?.id === admin.me.id;
    return html`<p class="adp-whose">${who ? portrait(who, "l") : nothing}<span>${mine ? G.yours : G.by(who ? firstOf(who) : app.responsible || D.admin)}<small>${G.pending(day(at))}</small></span></p>`;
  }
  function closedBy({ finished, checked, kind }) {
    // Plane says it by itself; what a person has seen or marked has their name.
    if (kind === "connected" && !finished.at) return html`<p class="adp-whose"><span>${G.plane(when(checked))}</span></p>`;
    const who = personOf(finished.id) ?? { id: finished.id, name: finished.name };
    return html`<p class="adp-whose">${portrait(who, "l")}<span>${finished.id === admin.me.id ? G.markedYou : G.marked(finished.name || A.record.someone)}<small>${when(finished.at ?? checked)}</small></span></p>`;
  }
  function door(app, exit, locked) {
    const title = d.label(app), looks = app.kind === "connected", key = exit.event + " " + app.id;
    if (app.finished) return html`<li class="adp-door is-out">${mark(app.application?.id ?? app.id, title)}<h3>${title}</h3><p class="adp-how is-good">${icon("check")}<b>${G.out}</b></p>${closedBy(app)}</li>`;
    const busy = looks && d.busy(exit.event), held = d.held(key), off = busy || held || d.writing();
    const [tone, says, more] = app.personalKey ? ["", G.key, G.account(title)] : !looks ? ["", G.manual, G.cannot] : app.failed ? ["is-doubt", G.unknown, G.maybe(when(app.failed))] : app.checked ? ["is-bad", G.inside, G.looked(when(app.checked))] : ["", G.notYet, G.looks];
    const closes = (label, job) => button({ label, about: title, disabled: off, click: () => d.hold({ key, title, job: { ...job, event: exit.event } }) });
    return html`<li class="adp-door" data-program=${app.id}>${mark(app.application?.id ?? app.id, title)}<h3>${title}</h3>
      <p class="adp-how ${tone}" role="status"><b>${says}</b><small>${held ? G.holding : busy ? G.reading : more}</small></p>${whose(app, exit.at)}
      <div class="adp-do">${app.manage ? html`<a class="ok-btn is-primary" href=${app.manage} target="_blank" rel="noopener noreferrer" @click=${() => looks && d.visit(exit.event)}>${G.take(title)}${icon("out")}</a>` : nothing}
        ${locked ? nothing : looks ? html`${button({ label: G.look, about: G.lookAt(title), disabled: off, click: () => d.look({ action: "check", event: exit.event, program: app.id }) })}${app.failed ? closes(G.seen, { action: "confirm", checked: app.checked }) : nothing}` : closes(G.done, { action: "done", program: app.id })}</div></li>`;
  }

  /** When it was done and by whom, as the record has it. */
  function cut(one, exit) {
    const entry = history(one)?.find(({ kind, action }) => kind === "identidad" && action === "user_disabled"), at = exit?.at ?? entry?.at;
    return { at, says: !at ? A.statusAbout.out : !entry?.actor ? G.since(when(at)) : entry.actor.id === admin.me.id ? G.you(when(at)) : G.who(whoDid(entry), when(at)) };
  }
  function gone(one) {
    const exit = d.exitOf(one), first = firstOf(one), locked = admin.locked(one), left = d.left(one), apps = exit?.programs.filter(outside) ?? [], { says } = cut(one, exit), next = left.length ? null : waiting().find(({ id }) => id !== one.id), key = d.ownKey();
    return html`<div class="adp-who">${portrait(one, "l")}<p><b>${G.name(name(one))}</b><small>${says}</small></p></div>
      <h2 class="ok-panel-title adp-big" id="ok-admin-title" tabindex="-1">${!exit ? G.unread(first) : left.length ? G.left(first, left.map(d.label)) : G.clear(first)}</h2>
      ${onlyOwner(one)}${older(one)}${d.problem()}${key ? problemLine(D.ownKey, html`<a href=${key}>${D.key}</a>`) : nothing}
      ${apps.length ? html`<ul class="adp-doors" ?data-clear=${!left.length}>${repeat(apps, ({ id }) => id, (app) => door(app, exit, locked))}</ul>` : nothing}
      ${trouble(state().form)}
      ${next ? html`<div class="adp-do is-next">${button({ label: G.next(name(next)), variant: "primary", click: () => open(next) })}</div>` : nothing}`;
  }
  const shut = (sign, label) => html`<li>${sign}<b>${label}</b>${icon("check")}<span class="ok-sr">${G.yes}</span></li>`;
  function side(one) {
    const exit = d.exitOf(one), { at } = cut(one, exit), may = admin.may(one);
    return html`<h3 class="adp-h2">${at ? G.closed(when(at)) : G.yes}</h3>
      <ul class="adp-shut">${shut(oiksys(), "OikSys")}${(exit?.programs ?? []).filter((app) => !outside(app)).map((app) => shut(mark(app.id, d.label(app)), d.label(app)))}${admin.agentsDoor ? shut(agentMark(one, false), G.agent) : nothing}</ul>
      <div class="adp-note"><h3>${G.stays[0]}</h3><p>${G.stays[1]}</p>${admin.agents().length ? html`<p>${D.company}</p>` : nothing}</div>
      <div class="adp-note"><h3>${G.back}</h3><p>${back()}</p>${may.on ? html`<div class="adp-do">${button({ label: G.give, click: () => admin.ask("on", { person: one }) })}</div>` : nothing}</div>
      ${parts.later(one)}`;
  }

  // ── Before pressing ──
  const line = (sign, label, more, who = nothing) => html`<li>${sign}<span><b>${label}</b>${more ? html`<small>${more}</small>` : nothing}</span>${who}</li>`;
  const by = (app) => { const who = app.responsible_id && personOf(app.responsible_id); return html`<span class="adp-by">${who ? portrait(who, "l") : nothing}<small>${who?.id === admin.me.id ? G.yours : G.by(who ? firstOf(who) : app.responsible || D.admin)}</small></span>`; };
  function leaves(one) {
    const { form } = state(), first = firstOf(one), programs = d.data()?.programs, own = d.leavingOf(one), closed = (programs ?? []).filter((app) => !outside(app)), open = [...(programs ?? []).filter(outside), ...(own ?? [])];
    return html`<div class="adp-leaves" @keydown=${(event) => { if (event.key === "Escape" && !form.saving) { event.preventDefault(); settle(admin.closeForm()); } }}>
      <div class="adp-leaves-who">${portrait(one, "xl")}<h2 class="ok-panel-title adp-big" id="ok-admin-title" tabindex="-1">${L.title(first)}</h2>
        ${trouble(form)}
        <div class="adp-do">${button({ label: L.yes, variant: "primary", disabled: form.saving || form.problem?.kind === "unknown", click: () => settle(admin.save()) })}${button({ label: L.no, disabled: form.saving, click: () => settle(admin.closeForm()) })}</div>
        <p class="adp-foot">${G.back}, ${P.small(back())}</p></div>
      <div class="adp-closes"><h3>${L.closes}</h3><ul>${line(oiksys(), "OikSys", L.devices)}${closed.map((app) => line(mark(app.id, d.label(app)), d.label(app)))}${admin.agentsDoor && !one.guest ? line(agentMark(one), G.agent, L.agent(first)) : nothing}</ul></div>
      <div class="adp-stays"><h3>${L.stays}</h3>${d.problem()}
        ${open.length ? html`<ul>${open.map((app) => line(mark(app.application?.id ?? app.id, d.label(app)), d.label(app), app.personalKey ? L.key : app.kind === "connected" ? L.looks : G.cannot, by(app)))}</ul>` : programs ? html`<p>${L.none} <a href=${admin.href(null, "programs")}>${L.more}</a>.</p>` : nothing}
        ${own === null ? html`<p class="ok-note">${L.unread}</p>` : nothing}</div></div>`;
  }
  return { gone, side, leaves };
}
