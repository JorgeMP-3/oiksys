import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import A from "./es-admin.js";
import T from "./es-work.js";
import { problemLine } from "./work-controls.js";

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
