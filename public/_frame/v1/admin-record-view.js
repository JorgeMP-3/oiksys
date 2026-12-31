import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-work.js";
import A from "./es-admin.js";
import { READS, agentIn, nameOf } from "./admin-model.js";
import { sentenceOf, clientChange, daysOf } from "./admin-record.js";
import { quoted, twins } from "./agent-reads.js";
import { named, onlyOf } from "./agent-record.js";
import { agentCard, recordView } from "./agent-record-view.js";
import D from "./es-agent-record.js";
import { longMoment } from "./work-dates.js";
import { data } from "./work-frame.js";
import { agentFace, face, logo } from "./faces.js";
import { button, empty, icon, loading, problemLine } from "./work-controls.js";

const r = A.record;
const moment = (at) => longMoment(new Date(at).toISOString(), new Date(), data.time_zone);
const phone = matchMedia("(max-width: 59.99rem)");

export function recordOf({ admin, looks, redraw, roleName, scope, verb }) {
  const draw = recordView({ redraw, ...looks });
  const state = () => admin.state(), who = (one, nobody = r.someone) => (one ? nameOf(one.display_name) || state().people.find((person) => person.id === one.id)?.name || nobody : nobody);

  const hour = new Intl.DateTimeFormat("es-ES", { timeZone: data.time_zone, hour: "2-digit", minute: "2-digit" });
  let filter = "all", query = "";
  const apply = () => {
    redraw();
    document.querySelector(".adm-log .adm-main")?.scrollTo(0, 0);
  };
  function showAgents() {
    admin.go({ view: "record", open: READS });
    document.querySelector(".ok-views [data-ok-view=record]")?.focus();
  }

  /** The detailed agent record keeps its own address, with or without a single agent. */
  function record() {
    const { reads: own, open } = state(), agent = agentIn(open);
    if (agent !== null) return reads(agent);
    return html`<div class="adm-board adm-log">
      <aside class="adm-rail">
        <div class="adm-log-controls">
          <header><h2>${A.views.record}</h2></header>
          <div class="adm-log-filters" role="group" aria-label=${r.which}>
            ${Object.entries(r.filters).map(([id, label]) => html`<button type="button" aria-pressed=${String(filter === id)}
              @click=${() => { filter = id; apply(); }}>${label}</button>`)}
          </div>
          <label class="adm-find">${icon("search")}<input type="search" aria-label=${r.search} placeholder=${phone.matches ? r.narrow : r.hint}
            autocomplete="off" .value=${query} @input=${event => { query = event.target.value; apply(); }}></label>
        </div>
        <div class="adm-log-foot"><p>${r.intro}</p>
          ${admin.agentsDoor || own.agents.length ? button({ label: r.byAgent, click: showAgents }) : nothing}
        </div>
      </aside>
      <div class="adm-main">${changes()}</div>
    </div>`;
  }
  /** What the agents have done, or only `alone`, with what the connector knows of it. */
  function reads(alone) {
    const { agents } = state().reads, kind = admin.readsKind(), k = D.everybody, one = agents.find((agent) => agent.id === alone), every = () => admin.go({ view: "record", open: READS });
    if (kind === "loading") return loading();
    if (["down", "hidden"].includes(kind)) return empty([k.down, ""], button({ label: T.retry, click: () => admin.readReads() }));
    if (!agents.length) return empty(k.none);
    if (alone && !one) return empty(k.gone, button({ label: D.card.back, click: every }));
    const alike = twins(agents, admin.agentSince), called = (agent) => T.agentName(quoted(agent.program), alike.get(agent.id)), known = state().connected;
    const now = one && (known?.agents.find((agent) => agent.id === alone) ?? null), own = now ?? { person: one?.person };
    const card = one && agentCard({ agent: one, who: looks.person(one.person), one: now, waits: admin.agentsDoor && !known, may: now && A.connected.may(now.may), moment, close: every, end: () => admin.ask("disconnect", { agent: now, name: own.person.id === admin.me.id ? A.connected.you(own.person.name) : own.person.name || A.unnamed }) });
    return draw(one ? onlyOf(state().reads, alone) : state().reads, { apart: named(agents), called, open: (id) => admin.go({ view: "record", open: `${READS}:${id}` }), card });
  }
  const person = one => looks.person({ id: one.id, name: who(one) });
  const actor = one => one && who(one, "") ? face(person(one)) : icon("waits");

  /** The portrait on the right is the subject of the sentence, not necessarily another person. */
  function subject(entry) {
    const client = entry.client ?? clientChange(entry, state()), target = entry.target;
    if (client?.name) return { name: client.name, picture: logo(looks.client(client)) };
    if (entry.scope === "agente") return { name: state().permits.agentList.find(one => one.id === target?.id)?.name, picture: agentFace(null) };
    if (target && entry.kind === "agente") return { name: who(target), picture: agentFace(person(target)) };
    if (target && target.id !== entry.actor?.id) return { name: who(target), picture: face(person(target)) };
    return { name: who(entry.actor, ""), picture: nothing };
  }
  function line({ entry, text, detail }) {
    const { name, picture } = subject(entry), at = name ? text.lastIndexOf(name) : -1;
    return html`<li class="adm-entry">
      <time datetime=${new Date(entry.at).toISOString()} title=${moment(entry.at)}>${hour.format(entry.at)}</time>
      <span class="adm-log-actor" title=${who(entry.actor, "")}>${actor(entry.actor)}</span>
      <span class="adm-log-words">${at < 0 ? text : html`${text.slice(0, at)}<b>${name}</b>${text.slice(at + name.length)}`}${detail ? html`<small>${detail}</small>` : nothing}</span>
      ${picture === nothing ? nothing : html`<span class="adm-log-subject">${picture}</span>`}
    </li>`;
  }
  function changes() {
    const { kind, rows, next } = state().record;
    if (kind === "loading") return loading();
    if (!rows.length) return kind === "down" ? empty([r.down, ""], button({ label: T.retry, click: () => admin.readRecord() })) : empty(r.none);
    const context = { ...state(), who, roleName, scope, verb, me: admin.me.id };
    const { latest, days } = daysOf(rows, { filter, query, who, timeZone: data.time_zone, sentence: entry => sentenceOf(entry, context) });
    const first = rows[0], { picture } = subject(first), { text: title } = sentenceOf(first, context);
    return html`<div class="adm-log-last" ?data-long=${title.length > 58}>
        ${picture === nothing ? actor(first.actor) : picture}
        <div><time datetime=${new Date(first.at).toISOString()} title=${moment(first.at)}>${r.latest(latest, hour.format(first.at))}</time>
          <h2>${title}</h2></div>
      </div>
      <div class="adm-days">
        ${repeat(days, one => one.day, ({ day, title, entries }) => html`<section>
          <h3><time datetime=${day}>${title}</time></h3><ul>${entries.map(line)}</ul>
        </section>`)}
        ${days.length ? nothing : html`<p role="status">${r.noMatch}</p>`}
      </div>
      ${kind === "down" ? problemLine(r.down, html`<button type="button" @click=${() => admin.readRecord({ more: Boolean(next) })}>${T.retry}</button>`) : nothing}
      ${next && kind !== "down" ? html`<button type="button" class="ok-older" ?disabled=${kind === "more"} @click=${() => admin.readRecord({ more: true })}>${r.more}</button>` : nothing}`;
  }
  return record;
}
