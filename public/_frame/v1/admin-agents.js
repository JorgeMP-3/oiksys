import { agentFace, face } from "./faces.js";
import { READS } from "./admin-model.js";
import { button, loading, problemLine } from "./work-controls.js";
import { longMoment } from "./work-dates.js";
import P from "./es-admin-tabs.js";
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import A from "./es-admin.js";
import T from "./es-work.js";

export function agentsPanel({ admin, leads, moment }) {
  const state = admin.state;
  const quiet = text => html`<p class="ok-quiet">${text}</p>`;
  return function connected() {
    const own = state().connected, k = A.connected;
    if (!own) return html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`;
    if (own.kind !== "ready") return problemLine(k.down, html`<button type="button" @click=${admin.readConnected}>${T.retry}</button>`);
    const live = own.agents.filter((one) => one.connected), past = own.agents.filter((one) => !one.connected), whose = ({ person }) => (person.id === admin.me.id ? k.you(person.name) : person.name || A.unnamed);
    const from = (one) => (one.verified ? k.backed(one.goesTo) : one.goesTo ? k.elsewhere(one.goesTo) : k.device);
    return html`${quiet(live.length ? k.count(live.length, new Set(live.map((one) => one.person.id)).size) : k.none)}
      ${live.length ? html`<ul class="ok-todos">${repeat(live, (one) => one.id, (one) => html`<li data-key=${one.id}><span><b>${one.program}</b><small><span>${leads({ ...one.person, id: one.person.id }, "people", whose(one))}</span><span>${k.may(one.may)}</span></small>
          <small><span>${from(one)}</span>${one.since ? html`<span>${k.since(moment(one.since))}</span>` : nothing}<span>${one.last ? k.last(moment(one.last)) : k.never}</span></small></span>
        <span class="adm-do"><button type="button" class="ok-btn" aria-label=${k.endOf(one.program, whose(one))} @click=${() => admin.ask("disconnect", { agent: one, name: whose(one) })}>${k.end}</button></span></li>`)}</ul>${quiet(k.again)}` : nothing}
      ${past.length ? html`<details class="ok-more-of"><summary>${k.past} <span>${past.length}</span></summary><ul class="ok-panel-list">${past.map((one) => html`<li>${one.program}, ${whose(one)} <span class="ok-quiet">${k.ended(one.ended && moment(one.ended), k.why[one.by])}</span></li>`)}</ul></details>` : nothing}`;
  };
}

// Keep the installed applications first, then the portal's own functions. A stop never moves the button.
export function orderedPrograms(settings) {
  const portal = one => ["agent_program.oiksys", "agent_program.oiksys-home", "agent_program.oiksys-activity"].includes(one.key);
  return [...settings].sort((a, b) => Number(portal(a)) - Number(portal(b)));
}

export function programCard(setting, mark, people, control) {
  const { label, key, stopped, value: on } = setting, id = key.slice("agent_program.".length);
  const person = stopped && people.find(one => one.id === stopped.by);
  const operation = Object.hasOwn(P.operations, id) ? P.operations[id] : P.grants;
  return html`<section class="adm-program-card" data-switch=${id} ?data-off=${!on}>
    <header>${mark(id, label)}<div><h3>${label}</h3><p>${operation}</p>
      ${on ? nothing : html`<p><strong>${P.programOff}</strong>
        ${!stopped ? nothing : html` · ${person?.mine ? P.mineStop(longMoment(stopped.at)) : person?.name ? P.stoppedBy(person.name, longMoment(stopped.at)) : P.stoppedAt(longMoment(stopped.at))}`}</p>`}
    </div></header>
    ${control}
  </section>`;
}

export function agentPrograms({ admin, looks, leads, mark, settings, more, row, controls, lacks }) {
  const state = admin.state;
  const portrait = one => agentFace(looks.person(one.person), "l");
  const live = () => state().connected?.agents.filter(one => one.connected) ?? [];
  function rail() {
    const { connected } = state(), k = A.connected;
    const people = live(), past = connected?.agents.filter(one => !one.connected).sort((a, b) => b.ended - a.ended) ?? [];
    const entry = one => {
      const whose = one.person.name || A.unnamed;
      return html`<div class="adm-who" data-ended=${String(!one.connected)}>
        ${portrait(one)}<span><b>${leads({ id: READS + ":" + one.id }, "record", P.of(whose))}</b>
          <small><bdi>${one.program}</bdi> · ${one.connected ? one.last ? P.last(longMoment(one.last)) : k.never : k.ended(one.ended && longMoment(one.ended), k.why[one.by])}</small></span></div>`;
    };
    return html`<aside class="adm-rail"><header><h2>${A.views.agents}</h2></header>
      <div class="adm-links">
        ${!admin.agentsDoor ? html`<p>${P.noDoor}</p>` : !connected ? loading() : connected.kind !== "ready" ? problemLine(k.down, button({ label: T.retry, click: admin.readConnected })) : html`
          <p>${people.length ? P.connections(people.length) : k.none}<small>${P.grants}</small></p>
          ${people.map(entry)}
          ${past.length ? html`<h3>${P.ended}</h3>${past.slice(0, 3).map(entry)}` : nothing}
          ${past.length > 3 ? html`<details class="adm-ended"><summary>${P.showEnded(past.length)}</summary>${past.slice(3).map(entry)}</details>` : nothing}`}
        ${more.topics(row, admin.topics().filter(one => one.id !== "connected"))}
      </div>
      ${admin.agentsDoor ? html`<div class="adm-connections">${leads({ id: "connected" }, "agents", P.details)}</div>` : nothing}
      <div class="adm-history">${leads({ id: READS }, "record", P.allAgents)}</div>
    </aside>`;
  }
  function effects(proposals) {
    const team = state().people.filter(one => one.status === "in" && !one.unknown && !one.guest && !one.unsure);
    return html`<ul class="adm-effects">
      <li><div class="adm-faces">${live().slice(0, 3).map(portrait)}</div><span><b>${P.agentsLose}</b><small>${P.unfinished}</small></span></li>
      <li><div class="adm-faces">${team.slice(0, 4).map(one => face(looks.person(one), "l"))}</div><span><b>${P.stays}</b><small>${P.same}</small></span></li>
      ${proposals ? html`<li><div class="adm-expiry"><span>${P.waits}</span><b>${P.hours}</b></div><span><b>${P.wait}</b><small>${P.expiry}</small></span></li>` : nothing}
    </ul>`;
  }
  function card(setting) {
    const { label, value: on } = setting;
    return programCard(setting, mark, state().people, html`
      ${controls.change("programs", setting, !on, on ? P.stop(label) : P.resume(label))}
      ${more.programs({ settings: [setting], compact: true })}`);
  }
  return () => {
    const all = orderedPrograms(settings()), off = all.filter(one => !one.value).map(one => one.label);
    return html`${rail()}<div class="adm-main">${lacks()}
      <h2>${!state().config ? P.unknownConfig : off.length ? P.stopped(P.neither(off)) : all.length ? P.allowed(all.length, A.list(all.map(one => one.label))) : P.none}</h2>
      ${all.length ? effects(all.some(one => one.proposals === true)) : nothing}
      <div class="adm-program-grid">${all.map(card)}</div></div>`;
  };
}
