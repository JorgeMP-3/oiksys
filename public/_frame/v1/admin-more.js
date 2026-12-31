// OikSys frame v1 · the parts of Administración that are used now and then: the record of changes and the settings, one
// topic at a time. It draws in the same list and the same panel as the people (admin-view.js).
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-work.js";
import A from "./es-admin.js";
import { READS, adoptionOf, agentIn, nameOf, settingChanges } from "./admin-model.js";
import { sentenceOf } from "./admin-record.js";
import { quoted, twins } from "./agent-reads.js";
import { named, onlyOf } from "./agent-record.js";
import { agentCard, recordView } from "./agent-record-view.js";
import D from "./es-agent-record.js";
import { whyNot } from "./admin-actions.js";
import { problemText } from "./work-actions.js";
import { longDay, longMoment } from "./work-dates.js";
import { button, empty, loading, problemLine } from "./work-controls.js";
import { githubPanel } from "./admin-github-view.js";
import { programsPanel } from "./admin-programs-view.js";
import P from "./es-admin-programs.js";

const r = A.record, s = A.settings;
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`, moment = (at) => longMoment(new Date(at).toISOString()), dayOf = (at) => new Intl.DateTimeFormat("sv-SE").format(new Date(at)), hour = (at) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" }).format(new Date(at));
/** What went wrong, in the words of this page or in those of every one. */
export const problemWords = (problem) => { const own = A.problems[problem.kind]; return typeof own === "function" ? own(problem.max) : own ?? problemText(problem); };
const usd = (value) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(value);

export function moreOf({ admin, looks, redraw, name, roleName, scope, verb, leads }) {
  const draw = recordView({ redraw, ...looks });
  // What is being changed in the open topic, until it is saved.
  let draft = {}, draftOf = null, plan = "", links = null, badPlan = false;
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

  // ── The settings ──
  const value = (setting) => (Array.isArray(setting.value) ? A.first(setting.value.map(roleName), 3) || A.noneRoles : setting.value ? A.yes : A.no);
  // How it is now, in a sentence. Each setting of Jev needs the one before, so counting them is enough.
  const changedIn = (settings) => settings.filter(({ actions }) => state().programs[actions]?.actions?.some((one) => one.state === "changed")).map(({ label }) => label);
  const summary = (topic) => topic.off ? A.teamTools.now[topic.off.state] : topic.id === "programs" ? [A.programsOff(topic.settings.filter(one => !one.value).map(one => one.label)), ...(changedIn(topic.settings).length ? [P.changed(changedIn(topic.settings))] : [])].join(". ") : (topic.settings.length && A.settingNow[topic.id] ? A.settingNow[topic.id][topic.id === "jev" ? topic.settings.filter((one) => one.value).length : Number(topic.settings[0].value)] : topic.settings.length ? value(topic.settings[0]) : s[topic.id][2] ?? s[topic.id][1].replace(/^([^.]*)\.$/, "$1"));
  const topics = (row) => html`<ul class="ok-rows">${repeat(state().topics, (one) => one.id, (one) => row(one, html`<b>${s[one.id][0]}</b><span class="ok-client-next">${summary(one)}</span>`))}</ul>`;

  function settingForm(topic) {
    const key = `${topic.id} ${state().config.version}`, { form } = state(), set = (id, next) => { draft = { ...draft, [id]: next }; if (id === "jev.imagenes" && !next) draft["jev.fotogramas"] = false; form?.quiet ? admin.closeForm() : admin.filter(state().filter); };
    if (draftOf !== key) { draftOf = key; draft = {}; }
    const now = (one) => draft[one.key] ?? one.value, values = settingChanges(topic.settings, draft), ready = Object.keys(values).length > 0, fixed = topic.id === "admins" && !admin.me.owner;
    const save = (event) => { event.preventDefault(); if (!ready) return; admin.ask("config", { values, topic: topic.id, quiet: true }); admin.save(); };
    return html`<form class="ok-fill" @submit=${save}>${topic.settings.map((one) => (one.type === "roles" ? html`<fieldset><legend>${A.views.roles}</legend>${one.options.map((option) => html`<label class="ok-pick"><input type="checkbox" .checked=${now(one).includes(option.value)} ?disabled=${fixed} @change=${(event) => set(one.key, event.target.checked ? [...now(one), option.value] : now(one).filter((id) => id !== option.value))}><span>${option.label}</span></label>`)}</fieldset>`
      : html`<label class="ok-pick"><input type="checkbox" .checked=${now(one)} ?disabled=${one.key === "jev.fotogramas" && !now(topic.settings.find((other) => other.key === "jev.imagenes"))} @change=${(event) => set(one.key, event.target.checked)}><span>${A.settingNames[one.key]?.[0] ?? one.label}${A.settingNames[one.key]?.[1] ? html`<small>${A.settingNames[one.key][1]}</small>` : nothing}</span></label>`))}
      ${form?.quiet && form.problem ? problemLine(problemWords(form.problem), form.problem.kind === "down" ? html`<button type="button" @click=${admin.save}>${T.retry}</button>` : form.problem.kind === "unknown" ? html`<button type="button" @click=${admin.check}>${A.check}</button>` : nothing) : nothing}
      ${fixed ? html`<p class="ok-note">${A.only.setting(admin.owners())}</p>` : html`<div class="adm-save">${button({ label: A.save, type: "submit", variant: "primary", disabled: !ready || form?.saving })}</div>`}</form>`;
  }
  function jev() {
    const own = state().jev, j = A.jev;
    if (!own) return html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`;
    const { state: last } = own, result = last?.resultado, config = Object.fromEntries((state().topics.find((topic) => topic.id === "jev")?.settings ?? []).map((one) => [one.key.replace("jev.", ""), one.value]));
    const notes = !last ? [] : [result.agotadas > 0 && j.result.over(result.agotadas, result.clientes), result.fallidas > 0 && j.result.failed(result.fallidas, result.clientes), last.ajustes.origen !== "bff" ? j.result.origin[last.ajustes.origen] ?? j.result.origin.ultimo_bueno : (last.ajustes.imagenes !== config.imagenes || last.ajustes.fotogramas !== config.fotogramas) && j.result.other].filter(Boolean);
    return html`<section class="ok-block-of"><header><h3>${j.spent}</h3>${own.at && last ? html`<span>${j.at(moment(own.at))}</span>` : nothing}</header>
      ${notes.map((text) => html`<p class="ok-note">${text}</p>`)}
      ${own.down ? problemLine(j.down, html`<button type="button" @click=${admin.readJev}>${T.retry}</button>`) : !last ? quiet(own.at ? j.stale(moment(own.at)) : j.none) : html`<div class="ok-scroll"><table class="ok-sources"><thead><tr>${j.cols.map((text) => html`<th scope="col">${text}</th>`)}</tr></thead><tbody>${own.rows.filter((row) => j.rows[row.id]).map((row) => html`<tr><th scope="row">${j.rows[row.id]}${row.limit === 0 ? html`<small data-late>${j.none0}</small>` : row.used >= 0.8 ? html`<small ?data-late=${row.used >= 1}>${row.used >= 1 ? j.over : j.near}</small>` : nothing}</th><td>${usd(row.spent)}</td><td>${usd(row.limit)}${row.ceiling == null ? nothing : html`<small>${j.most(usd(row.ceiling))}</small>`}</td><td>${usd(Math.max(0, row.limit - row.spent))}</td></tr>`)}</tbody></table></div>${quiet(j.ceiling)}`}</section>`;
  }
  function tokens() {
    const own = state().tokens, k = A.tokens, person = (id) => state().people.find((one) => one.id === id)?.name || id;
    if (!own) return html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`;
    const more = (part) => (own[part + "_next"] ? html`<button type="button" class="ok-older adm-older" @click=${() => admin.readTokens(part)}>${k.more}</button>` : nothing);
    return html`${own.kind === "down" ? problemLine(k.down, html`<button type="button" @click=${() => admin.readTokens()}>${T.retry}</button>`) : nothing}
      ${own.tokens.length ? html`<ul class="ok-todos">${own.tokens.map((one) => { const live = !one.revoked_at && one.expires_at > Date.now(); return html`<li><span><b>${person(one.person_id)}</b><small><span>${one.prefix}…</span><span>${one.revoked_at ? k.gone : live ? k.until(moment(one.expires_at)) : k.past}</span></small></span>${live ? html`<span class="adm-do">${button({ label: k.take, click: () => admin.ask("token", { token: one, name: person(one.person_id) }) })}</span>` : nothing}</li>`; })}</ul>${more("tokens")}` : own.kind === "ready" ? quiet(k.none) : nothing}
      <section class="ok-block-of"><header><h3>${k.used}</h3></header>${own.audit.length ? html`<ul class="ok-todos">${own.audit.map((one) => html`<li><span>${person(one.person_id)} ${k.acts[one.action] ?? one.action}<small><span>${one.prefix}…</span>${one.capability ? html`<span>${one.capability}</span>` : nothing}${one.status >= 400 ? html`<span data-late>${k.refused}</span>` : nothing}<span>${moment(one.at)}</span></small></span></li>`)}</ul>${more("audit")}` : quiet(k.nothing)}</section>`;
  }
  function adoption() {
    const d = A.adoption, { adoption: results } = state(), person = (link) => state().people.find((one) => one.id === link.plane_user_id)?.name || link.plane_user_id, again = () => admin.filter(state().filter);
    const review = (event) => { event.preventDefault(); links = adoptionOf(plan); badPlan = !links; admin.forget(); };
    const says = (one) => (one.ok ? (one.again ? d.again : admin.state().adoptionBack ? d.undone : d.done) : one.status === 0 || one.status >= 500 ? d.lost : `${d.failed}. ${problemWords(whyNot(one.status, { error: { code: one.code } }))}`);
    const start = (back) => () => admin.ask("adopt", { links, back, names: A.first(links.map(person), 4) });
    return html`<form class="ok-fill" @submit=${review}><label><span>${d.plan}</span><textarea rows="5" spellcheck="false" .value=${plan} aria-invalid=${badPlan ? "true" : nothing} @input=${(event) => { plan = event.target.value; if (links || badPlan) { links = null; badPlan = false; again(); } }}></textarea></label>
        ${badPlan ? problemLine(d.bad) : nothing}
        ${links ? html`<p class="ok-fill-note" role="status">${d.people(links.length)}</p>` : nothing}
        <div class="ok-fill-end">${button({ label: d.review, type: "submit" })}${links ? html`${button({ label: d.back, click: start(true) })}${button({ label: d.join, variant: "primary", click: start(false) })}` : nothing}</div></form>
      ${links ? html`<ul class="ok-todos">${links.map((link, i) => html`<li><span><b>${person(link)}</b>${results?.[i] ? html`<small><span ?data-late=${!results[i].ok}>${says(results[i])}</span></small>` : nothing}</span></li>`)}</ul>${results && results.length < links.length ? quiet(d.stopped) : nothing}` : nothing}`;
  }
  function connected() {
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
  }
  const github = githubPanel({ admin, moment }), programs = programsPanel({ admin, moment });
  /** The tools of the team are off. It was ordered on the server, so here it is only said. */
  function teamTools({ off }) {
    const t = A.teamTools, lines = [t.pages[off.state], ...(off.left ? off.left.map((one) => t.left(one.application)) : [t.unread]), t.on];
    return lines.map((line) => html`<p class="ok-panel-text">${line}</p>`);
  }
  function guests() {
    const { people, has } = state(), all = people.filter((one) => one.guest);
    return html`<section class="ok-block-of"><header><h3>${A.guests.who}</h3></header>${all.length ? html`<ul class="ok-todos">${all.map((one) => html`<li><span><b>${name(one)}</b></span></li>`)}</ul>` : has.guests === "ready" ? quiet(A.guests.none) : problemLine(A.guests.down, html`<button type="button" @click=${admin.start}>${T.retry}</button>`)}</section>`;
  }
  const topic = (one, { panel }) => panel({ kind: A.kinds.setting, sign: "administration", title: s[one.id][0], body: html`<p class="ok-panel-text">${s[one.id][1]}${one.id === "guests" && !admin.local ? ` ${s.guestsPlane}` : ""}</p>${one.settings.length ? settingForm(one) : nothing}${{ jev, tokens, adoption, guests, github, connected, teamTools, programs }[one.id]?.(one) ?? nothing}` });
  return { record, topics, topic };
}
