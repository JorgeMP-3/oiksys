import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-work.js";
import A from "./es-admin.js";
import { READS, agentIn, nameOf } from "./admin-model.js";
import { sentenceOf } from "./admin-record.js";
import { quoted, twins } from "./agent-reads.js";
import { named, onlyOf } from "./agent-record.js";
import { agentCard, recordView } from "./agent-record-view.js";
import D from "./es-agent-record.js";
import { longDay, longMoment } from "./work-dates.js";
import { button, empty, loading, problemLine } from "./work-controls.js";

const r = A.record;
const moment = (at) => longMoment(new Date(at).toISOString()), dayOf = (at) => new Intl.DateTimeFormat("sv-SE").format(new Date(at)), hour = (at) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" }).format(new Date(at));

export function recordOf({ admin, looks, redraw, roleName, scope, verb }) {
  const draw = recordView({ redraw, ...looks });
  const state = () => admin.state(), who = (one, nobody = r.someone) => (one ? nameOf(one.display_name) || state().people.find((person) => person.id === one.id)?.name || nobody : nobody);

  // ── The record ──
  const sentence = (entry) => sentenceOf(entry, { ...state(), who, roleName, scope, verb });
  const dayTitle = (day) => longDay(day).replace(/^el /, "").replace(/^./, (letter) => letter.toUpperCase());
  /** The record has two lists. What people change is what whoever administers comes for, so it is the first one. */
  function record() {
    const { reads: own, open } = state(), agent = agentIn(open), mode = (id, text) => html`<button type="button" aria-pressed=${String((agent !== null) === (id === READS))} @click=${() => admin.go({ view: "record", open: id })}>${text}</button>`;
    return html`${admin.agentsDoor || own.agents.length || agent !== null ? html`<div class="ok-modes adm-lists" role="group" aria-label=${r.which}>${mode(null, r.modes.changes)}${mode(READS, D.everybody.mode)}</div>` : nothing}${agent === null ? changes() : reads(agent)}`;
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
  function changes() {
    const { kind, rows, next } = state().record, days = new Map();
    for (const entry of rows) days.set(dayOf(entry.at), [...(days.get(dayOf(entry.at)) ?? []), entry]);
    if (kind === "loading") return loading();
    if (!rows.length) return kind === "down" ? empty([r.down, ""], button({ label: T.retry, click: () => admin.readRecord() })) : empty(r.none);
    return html`${repeat(days, ([day]) => day, ([day, entries]) => html`<h2 class="ok-group">${dayTitle(day)}</h2><ul class="ok-rows">${entries.map((entry) => html`<li class="adm-entry"><span>${sentence(entry)}</span><time datetime=${new Date(entry.at).toISOString()}>${hour(entry.at)}</time></li>`)}</ul>`)}
      ${kind === "down" ? problemLine(r.down, html`<button type="button" @click=${() => admin.readRecord({ more: true })}>${T.retry}</button>`) : nothing}
      ${next ? html`<button type="button" class="ok-older" ?disabled=${kind === "more"} @click=${() => admin.readRecord({ more: true })}>${r.more}</button>` : nothing}`;
  }
  return record;
}
