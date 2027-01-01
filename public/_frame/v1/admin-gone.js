// OikSys frame v1 · somebody who leaves, in «Personas». Before anybody presses: what closes by itself and what goes on open until somebody
// closes it there. Afterwards: from which programs they have still to be taken out, whose it is and since when. Nothing is said to be closed
// before the server has said it: what is read and what is written is in admin-departures.js.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { button, icon, problemLine } from "./work-controls.js";
import { logo } from "./faces.js";
import { actionsForClient, followsRoleList, handoverChanges, handoverOptions, onlyTheirs, received } from "./admin-model.js";
import { departurePrograms, outside } from "./departure-programs.js";
import A from "./es-admin.js";
import D from "./es-departures.js";
import P from "./es-admin-people.js";

const G = P.gone, L = P.leaves, W = P.alone, SEEN = 5;

export function goneView({ admin, exits, looks, name, verb, firstOf, portrait, mark, oiksys, agentMark, when, day, personOf, trouble, history, whoDid, onlyOwner, older, waiting, open, settle, parts }) {
  const state = admin.state, d = exits.people;
  const client = (one, size) => logo(looks.client(one), size);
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
      ${state().form?.action === "lend" && !locked && alone(one) ? nothing : trouble(state().form)}
      ${next ? html`<div class="adp-do is-next">${button({ label: G.next(name(next)), variant: "primary", click: () => open(next) })}</div>` : nothing}`;
  }
  const shut = (sign, label) => html`<li>${sign}<b>${label}</b>${icon("check")}<span class="ok-sr">${G.yes}</span></li>`;
  function side(one) {
    const exit = d.exitOf(one), { at } = cut(one, exit), may = admin.may(one), found = admin.locked(one) ? null : alone(one);
    return html`<h3 class="adp-h2">${at ? G.closed(when(at)) : G.yes}</h3>
      <ul class="adp-shut">${shut(oiksys(), "OikSys")}${(exit?.programs ?? []).filter((app) => !outside(app)).map((app) => shut(mark(app.id, d.label(app)), d.label(app)))}${admin.agentsDoor ? shut(agentMark(one, false), G.agent) : nothing}</ul>
      ${found ? nobody(one, found) : nothing}
      <div class="adp-note"><h3>${G.stays[0]}</h3><p>${G.stays[1]}</p>${admin.agents().length ? html`<p>${D.company}</p>` : nothing}</div>
      <div class="adp-note"><h3>${G.back}</h3><p>${back()}</p>${may.on ? html`<div class="adp-do">${button({ label: G.give, click: () => admin.ask("on", { person: one }) })}</div>` : nothing}</div>
      ${parts.later(one)}`;
  }

  // ── The clients that are left with nobody ──
  function alone(one) {
    const { permits, people, clients, admins, has } = state(), found = onlyTheirs(permits, one, { people, clients, admins, ready: has.clients === "ready" });
    if (!found?.clients.length) return null;
    return { ...found, people: found.people.filter((each) => admin.may(each).permit), names: found.clients.map((each) => each.name), admins: !found.admins.length ? "none" : found.admins.every(({ id }) => id === admin.me.id) ? "me" : "some" };
  }
  const describe = ({ app, actions }) => W.app(app.label, actions.map(action => verb(app, action)));
  // A tick belongs to one recipient, one client and the assignment on screen. It does
  // not follow a new reading after a conflict, or a face removed and selected again.
  function choices(one, found, pressed) {
    const { permits, revision, form } = state();
    return found.people.filter(who => pressed.includes(who.id)).map(who => ({
      who, rows: found.clients.map(client => {
        const key = [who.id, client.id, permits.version, revision, one.role, who.role].join("|");
        return { client, key, checked: form.copy?.includes(key) ?? false, ...handoverOptions(permits, one, who, client.id) };
      }),
    }));
  }
  function lending(one, plans) {
    const { permits, revision } = state();
    const roles = Object.fromEntries([one, ...plans.map(plan => plan.who)].map(person => [person.id, person.role]));
    return { version: permits.version, handover: { from: one.id, roles, revision }, changes: plans.flatMap(({ who, rows }) => handoverChanges(permits, who, rows)) };
  }
  // Combine clients only if the actions are the same. After saving, name what
  // actually opens now, including any additions made since the preview.
  function effects({ who, rows }, done = false, alone = false) {
    const groups = new Map();
    for (const { client, base } of rows) {
      const access = done ? actionsForClient(state().permits, who, client.id) : base;
      const key = JSON.stringify(access.map(({ app, actions }) => [app.id, actions]));
      if (!groups.has(key)) groups.set(key, { access, names: [] });
      groups.get(key).names.push(client.name);
    }
    return [...groups.values()].map(({ access, names }) =>
      W.access(alone && groups.size === 1 ? null : firstOf(who), access.map(describe), names, groups.size > 1, done));
  }
  function receipt(one, found, plans, leaving) {
    const ids = found.clients.map(client => client.id);
    return (read, note) => {
      const gone = W.gone(firstOf(one), admin.agentsDoor), { has } = state();
      const known = read && has.accounts === "ready" && has.clients === "ready";
      const seen = known ? plans.map(plan => ({ ...plan, who: personOf(plan.who.id) })).filter(plan => received(state(), plan.who, ids)) : [];
      if (seen.length && !["moved", "notGiven"].includes(note)) {
        const summary = html`<span class="adp-effects">${seen.flatMap(plan => effects(plan, true, seen.length === 1)).join(" ")}</span>`;
        return leaving ? [gone, html`${W.given(found.names, seen.map(({ who }) => firstOf(who)))}. ${summary}`] : [W.did(firstOf(seen[0].who), found.names), summary];
      }
      const source = personOf(one.id), left = known && source && alone(source);
      const still = left && ids.every(id => left.clients.some(client => client.id === id));
      const message = [still && W.notGiven(found.names), note === "moved" && W.moved].filter(Boolean).join(" ") || W.unconfirmed;
      return leaving ? [gone, message] : [message, ""];
    };
  }

  function nobody(one, found, leaving = false) {
    const { form } = state(), n = found.names.length, off = Boolean(form?.saving) || form?.problem?.kind === "unknown";
    const pressed = (leaving || (form?.action === "lend" && form.person.id === one.id)) ? form.chosen ?? [] : [];
    const plans = choices(one, found, pressed);
    const still = !leaving && form?.action === "lend" && form.problem?.kind === "changed" && !plans.length && !state().stale;
    const mark = who => {
      const remove = pressed.includes(who.id);
      if (!leaving) return remove ? admin.closeForm() : admin.ask("lend", { person: one, chosen: [who.id], quiet: true });
      const chosen = remove ? pressed.filter(id => id !== who.id) : [...pressed, who.id];
      admin.change({ chosen, copy: form.copy?.filter(key => !key.startsWith(who.id + "|")) });
    };
    const give = () => {
      const first = firstOf(plans[0].who);
      admin.change({ ...lending(one, plans), title: W.offer(first, found.names), receipt: receipt(one, found, plans, false) });
      settle(admin.save());
    };
    const tick = (key, checked) => admin.change({ copy: checked ? [...(form.copy ?? []), key] : form.copy.filter(value => value !== key) });
    return html`<section class="adp-alone" aria-labelledby="adp-alone"><p class="adp-alone-of">${found.clients.slice(0, SEEN).map((each) => client(each, "l"))}${n > SEEN ? html`<b>${W.more(n - SEEN)}</b>` : nothing}</p>
      <h3 id="adp-alone">${still ? W.notGiven(found.names) : W.title(found.names)}</h3><p>${n > 1 ? P.list(found.names) + ". " : ""}${leaving ? W.before(firstOf(one), n, found.admins) : W.after(n, found.admins)}${found.people.length ? " " + W.whom(n) : ""}</p>
      ${found.people.length ? html`<div class="adp-faces" role="group" aria-label=${W.faces}>${repeat(found.people, ({ id }) => id, (who) => html`<button type="button" data-key=${who.id} aria-pressed=${String(pressed.includes(who.id))} ?disabled=${off} @click=${() => mark(who)}>${portrait(who, "l")}<small>${firstOf(who)}</small></button>`)}</div>` : nothing}
      ${repeat(plans, plan => plan.who.id, plan => html`<p role="status">${effects(plan).map(text => html`<span class="adp-effects">${text}</span>`)}
        ${followsRoleList(state().permits, plan.who) ? html`<span class="adp-effects">${P.clients.separate(firstOf(plan.who))}</span>` : nothing}
        ${plan.rows.some(row => row.extra.length) ? html`<span class="adp-effects">${W.rest}</span>` : nothing}</p>
        ${repeat(plan.rows.filter(row => row.extra.length), row => row.key, ({ client, extra, checked, key }) => html`
          <label class="adp-copy"><input type="checkbox" .checked=${checked} ?disabled=${off} @change=${event => tick(key, event.target.checked)}>
            <span><b>${W.copy(firstOf(one), n > 1 ? client.name : null, plans.length > 1 ? firstOf(plan.who) : null)}</b>
              <small>${P.list(extra.map(describe))}</small></span></label>`)}`)}
      ${plans.length ? html`<p class="adp-outside">${W.outside}</p>` : nothing}
      ${!leaving && form?.action === "lend" ? trouble(form) : nothing}
      ${!leaving && plans.length ? html`<div class="adp-do">${button({ label: W.offer(firstOf(plans[0].who), found.names), variant: "primary", disabled: off, click: give })}</div>` : nothing}</section>`;
  }
  /** Taking the access away never waits for the other. What was chosen goes behind it, and each thing is said only when the server has said it. */
  function takeAway(one, found, pressed) {
    const plans = found ? choices(one, found, pressed) : [];
    admin.change(plans.length ? { lending: lending(one, plans), receipt: receipt(one, found, plans, true) } : { lending: null, receipt: null });
    settle(admin.save());
  }

  // ── Before pressing ──
  const line = (sign, label, more, who = nothing) => html`<li>${sign}<span><b>${label}</b>${more ? html`<small>${more}</small>` : nothing}</span>${who}</li>`;
  const by = (app) => { const who = app.responsible_id && personOf(app.responsible_id); return html`<span class="adp-by">${who ? portrait(who, "l") : nothing}<small>${who?.id === admin.me.id ? G.yours : G.by(who ? firstOf(who) : app.responsible || D.admin)}</small></span>`; };
  function leaves(one) {
    const { form } = state(), first = firstOf(one), programs = d.data()?.programs, own = d.leavingOf(one), found = alone(one), pressed = form.chosen ?? [];
    const { closed, open } = departurePrograms(programs, own ?? []);
    return html`<div class="adp-leaves" ?data-alone=${Boolean(found)} @keydown=${(event) => { if (event.key === "Escape" && !form.saving) { event.preventDefault(); settle(admin.closeForm()); } }}>
      <div class="adp-leaves-who">${portrait(one, "xl")}<h2 class="ok-panel-title adp-big" id="ok-admin-title" tabindex="-1">${L.title(first)}</h2>
        ${found ? nobody(one, found, true) : nothing}${trouble(form)}
        <div class="adp-do">${button({ label: found && pressed.length ? W.confirm(found.names.length) : L.yes, variant: "primary", disabled: form.saving || form.problem?.kind === "unknown", click: () => takeAway(one, found, pressed) })}${button({ label: L.no, disabled: form.saving, click: () => settle(admin.closeForm()) })}</div>
        <p class="adp-foot">${G.back}, ${P.small(back())}</p></div>
      <div class="adp-closes"><h3>${L.closes}</h3><ul>${line(oiksys(), "OikSys", L.devices)}${closed.map((app) => line(mark(app.id, d.label(app)), d.label(app)))}${admin.agentsDoor && !one.guest ? line(agentMark(one), G.agent, L.agent(first)) : nothing}</ul></div>
      <div class="adp-stays"><h3>${L.stays}</h3>${d.problem()}
        ${open.length ? html`<ul>${open.map((app) => line(mark(app.application?.id ?? app.id, d.label(app)), d.label(app), app.personalKey ? L.key : app.kind === "connected" ? L.looks : G.cannot, by(app)))}</ul>` : programs && own ? html`<p>${L.none} <a href=${admin.href(null, "programs")}>${L.more}</a>.</p>` : nothing}
        ${own === null ? html`<p class="ok-note">${L.unread}</p>` : nothing}</div></div>`;
  }
  return { gone, side, leaves };
}
