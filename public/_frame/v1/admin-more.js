// OikSys frame v1 · the parts of Administración that are used now and then: the record of changes and the settings, one
// topic at a time. It draws in the same list and the same panel as the people (admin-view.js).
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-work.js";
import A from "./es-admin.js";
import { adoptionOf, nameOf, settingChanges } from "./admin-model.js";
import { problemText } from "./work-actions.js";
import { longDay, longMoment } from "./work-dates.js";
import { button, empty, label, loading, problemLine } from "./work-controls.js";

const r = A.record, s = A.settings;
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`, moment = (at) => longMoment(new Date(at).toISOString()), dayOf = (at) => new Intl.DateTimeFormat("sv-SE").format(new Date(at)), hour = (at) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" }).format(new Date(at));
const usd = (value) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(value);

export function moreOf({ admin, name, roleName, scope, verb }) {
  // What is being changed in the open topic, until it is saved.
  let draft = {}, draftOf = null, plan = "", links = null, badPlan = false;
  const state = () => admin.state(), who = (one, nobody = r.someone) => (one ? nameOf(one.display_name) || state().people.find((person) => person.id === one.id)?.name || nobody : nobody);

  // ── The record ──
  const plainValue = (value) => (value === true ? A.yes : value === false ? A.no : Array.isArray(value) ? A.list(value.map(roleName)) || r.nothing : value == null ? r.nothing : String(value));
  function sentence(entry) {
    const actor = who(entry.actor, r.system), target = who(entry.target);
    if (entry.kind === "rol") return entry.before ? r.role(actor, target, roleName(entry.before), roleName(entry.after)) : r.firstRole(actor, target, roleName(entry.after));
    if (entry.kind === "ajuste") return r.setting(actor, A.settingNames[entry.key]?.[0] ?? state().config?.settings?.find((one) => one.key === entry.key)?.label ?? entry.key, plainValue(entry.after));
    if (entry.kind === "acceso") return r.level(actor, roleName(entry.role), state().access?.sections?.find((one) => one.id === entry.section)?.label ?? entry.section, A.levels[entry.after] ?? entry.after);
    if (entry.kind === "membresia") return r.type(actor, target, r.types[entry.after] ?? entry.after);
    if (entry.kind === "cliente") return r.client(actor, r.clientVerbs[entry.action] ?? entry.action, entry.client?.name || r.someone);
    if (entry.kind === "permiso") {
      const { permits } = state(), thing = [...permits.apps, ...permits.tools].find((one) => one.id === entry.app) ?? { label: entry.app, byClient: true, names: {} };
      const value = (one) => (one == null ? (entry.scope === "persona" ? r.asRole : r.nothing) : one === true ? A.yes.toLowerCase() : one === false ? A.no.toLowerCase() : scope(thing, one) || A.yes.toLowerCase()).replace(/^de /, "");
      return r.permit(actor, entry.scope === "rol" ? r.roleOf(roleName(entry.role)) : entry.scope === "agente" ? r.agentOf(permits.agentList.find((one) => one.id === entry.target?.id)?.name ?? target) : r.personOf(target), thing.label, verb(thing, entry.operation).toLowerCase(), value(entry.before), value(entry.after));
    }
    return r.verbs[entry.action] ? `${actor} ${r.verbs[entry.action]} ${target}` : r.other(actor, entry.action, entry.target ? target : "");
  }
  function record() {
    const { kind, rows, next } = state().record, shown = rows.filter((entry) => !r.quiet.includes(entry.action)), days = new Map();
    for (const entry of shown) days.set(dayOf(entry.at), [...(days.get(dayOf(entry.at)) ?? []), entry]);
    if (kind === "loading") return loading();
    if (!rows.length) return kind === "down" ? empty([r.down, ""], button({ label: T.retry, click: () => admin.readRecord() })) : empty(r.none);
    return html`${repeat(days, ([day]) => day, ([day, entries]) => html`<h2 class="ok-group">${longDay(day).replace(/^el /, "").replace(/^./, (letter) => letter.toUpperCase())}</h2><ul class="ok-rows">${entries.map((entry) => html`<li class="adm-entry"><span>${sentence(entry)}</span><time datetime=${new Date(entry.at).toISOString()}>${hour(entry.at)}</time></li>`)}</ul>`)}
      ${kind === "down" ? problemLine(r.down, html`<button type="button" @click=${() => admin.readRecord({ more: true })}>${T.retry}</button>`) : nothing}
      ${next ? html`<button type="button" class="ok-older" ?disabled=${kind === "more"} @click=${() => admin.readRecord({ more: true })}>${r.more}</button>` : nothing}`;
  }

  // ── The settings ──
  const value = (setting) => (Array.isArray(setting.value) ? A.first(setting.value.map(roleName), 3) || A.noneRoles : setting.value ? A.yes : A.no);
  const summary = (topic) => (topic.id === "guests" ? `${A.settingNames[topic.settings[0].key][0]}: ${value(topic.settings[0]).toLowerCase()}` : topic.id === "entry" ? `${A.settingNames["entrada.un_boton"][0]}: ${value(topic.settings[0]).toLowerCase()}` : topic.id === "jev" ? topic.settings.map((one) => `${A.settingNames[one.key][0]}: ${value(one).toLowerCase()}`).join(". ") : topic.settings.length ? value(topic.settings[0]) : s[topic.id][1]);
  const topics = (row) => html`<ul class="ok-rows">${repeat(state().topics, (one) => one.id, (one) => row(one, html`<b>${label(one.needs, s[one.id][0])}</b><span class="ok-client-next">${summary(one)}</span>`))}</ul>`;

  function settingForm(topic) {
    const key = `${topic.id} ${state().config.version}`, { form } = state(), set = (id, next) => { draft = { ...draft, [id]: next }; if (id === "jev.imagenes" && !next) draft["jev.fotogramas"] = false; form?.quiet ? admin.closeForm() : admin.filter(state().filter); };
    if (draftOf !== key) { draftOf = key; draft = {}; }
    const now = (one) => draft[one.key] ?? one.value, values = settingChanges(topic.settings, draft), ready = Object.keys(values).length > 0, leaving = topic.id === "admins" && !admin.me.owner && ready && !values["administran.roles"].includes(admin.me.role);
    const save = (event) => { event.preventDefault(); if (!ready) return; admin.ask("config", { values, quiet: !leaving }); if (!leaving) admin.save(); };
    return html`<form class="ok-fill" @submit=${save}>${topic.settings.map((one) => (one.type === "roles" ? html`<fieldset><legend>${A.views.roles}</legend>${one.options.map((option) => html`<label class="ok-pick"><input type="checkbox" .checked=${now(one).includes(option.value)} @change=${(event) => set(one.key, event.target.checked ? [...now(one), option.value] : now(one).filter((id) => id !== option.value))}><span>${option.label}</span></label>`)}</fieldset>`
      : html`<label class="ok-pick"><input type="checkbox" .checked=${now(one)} ?disabled=${one.key === "jev.fotogramas" && !now(topic.settings.find((other) => other.key === "jev.imagenes"))} @change=${(event) => set(one.key, event.target.checked)}><span>${A.settingNames[one.key]?.[0] ?? one.label}${A.settingNames[one.key]?.[1] ? html`<small>${A.settingNames[one.key][1]}</small>` : nothing}</span></label>`))}
      ${leaving ? html`<p class="ok-note">${A.notMine}</p>` : nothing}
      ${form?.quiet && form.problem ? problemLine(A.problems[form.problem.kind] ?? problemText(form.problem), form.problem.kind === "down" ? html`<button type="button" @click=${admin.save}>${T.retry}</button>` : form.problem.kind === "unknown" ? html`<button type="button" @click=${admin.check}>${A.check}</button>` : nothing) : nothing}
      <div class="adm-save">${button({ label: A.save, type: "submit", variant: "primary", disabled: !ready || form?.saving })}</div></form>`;
  }
  function jev() {
    const own = state().jev, j = A.jev;
    if (!own) return html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`;
    const { state: last } = own, result = last?.resultado, config = Object.fromEntries((state().topics.find((topic) => topic.id === "jev")?.settings ?? []).map((one) => [one.key.replace("jev.", ""), one.value]));
    const notes = !last ? [] : [result.agotadas > 0 && j.result.over(result.agotadas, result.clientes), result.fallidas > 0 && j.result.failed(result.fallidas, result.clientes), last.ajustes.origen !== "bff" ? j.result.origin : (last.ajustes.imagenes !== config.imagenes || last.ajustes.fotogramas !== config.fotogramas) && j.result.other].filter(Boolean);
    return html`<section class="ok-block-of"><header><h3>${j.spent}</h3>${own.at && last ? html`<span>${j.at(moment(own.at))}</span>` : nothing}</header>
      ${notes.map((text) => html`<p class="ok-note">${text}</p>`)}
      ${own.down ? problemLine(j.down, html`<button type="button" @click=${admin.readJev}>${T.retry}</button>`) : !last ? quiet(own.at ? j.stale(moment(own.at)) : j.none) : html`<div class="ok-scroll"><table class="ok-sources"><thead><tr>${j.cols.map((text) => html`<th scope="col">${text}</th>`)}</tr></thead><tbody>${own.rows.filter((row) => j.rows[row.id]).map((row) => html`<tr><th scope="row">${j.rows[row.id]}${row.used >= 0.8 ? html`<small ?data-late=${row.used >= 1}>${row.used >= 1 ? j.over : j.near}</small>` : nothing}</th><td>${usd(row.spent)}</td><td>${usd(row.limit)}</td><td>${usd(Math.max(0, row.limit - row.spent))}</td></tr>`)}</tbody></table></div>${quiet(j.ceiling)}`}</section>`;
  }
  function tokens() {
    const own = state().tokens, k = A.tokens, person = (id) => state().people.find((one) => one.id === id)?.name || A.unnamed;
    if (!own) return html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`;
    const more = (part) => (own[part + "_next"] ? html`<button type="button" class="ok-older adm-older" @click=${() => admin.readTokens(part)}>${k.more}</button>` : nothing);
    return html`${own.kind === "down" ? problemLine(k.down, html`<button type="button" @click=${() => admin.readTokens()}>${T.retry}</button>`) : nothing}
      ${own.tokens.length ? html`<ul class="ok-todos">${own.tokens.map((one) => { const live = !one.revoked_at && one.expires_at > Date.now(); return html`<li><span><b>${person(one.person_id)}</b><small><span>${one.prefix}…</span><span>${one.revoked_at ? k.gone : live ? k.until(moment(one.expires_at)) : k.past}</span></small></span>${live ? html`<span class="adm-do">${button({ label: k.take, click: () => admin.ask("token", { token: one, name: person(one.person_id) }) })}</span>` : nothing}</li>`; })}</ul>${more("tokens")}` : own.kind === "ready" ? quiet(k.none) : nothing}
      <section class="ok-block-of"><header><h3>${k.used}</h3></header>${own.audit.length ? html`<ul class="ok-todos">${own.audit.map((one) => html`<li><span>${person(one.person_id)} ${k.acts[one.action] ?? one.action}<small><span>${one.prefix}…</span>${one.capability ? html`<span>${one.capability}</span>` : nothing}<span>${moment(one.at)}</span></small></span></li>`)}</ul>${more("audit")}` : quiet(k.nothing)}</section>`;
  }
  function adoption() {
    const d = A.adoption, { adoption: results } = state(), person = (link) => state().people.find((one) => one.id === link.plane_user_id)?.name || link.plane_user_id, again = () => admin.filter(state().filter);
    const review = (event) => { event.preventDefault(); links = adoptionOf(plan); badPlan = !links; admin.forget(); };
    const says = (one) => (one.ok ? (one.again ? d.again : admin.state().adoptionBack ? d.undone : d.done) : one.status === 0 || one.status >= 500 ? d.lost : d.failed);
    const start = (back) => () => admin.ask("adopt", { links, back, names: A.first(links.map(person), 4) });
    return html`<form class="ok-fill" @submit=${review}><label><span>${d.plan}</span><textarea rows="5" spellcheck="false" .value=${plan} aria-invalid=${badPlan ? "true" : nothing} @input=${(event) => { plan = event.target.value; if (links || badPlan) { links = null; badPlan = false; again(); } }}></textarea></label>
        ${badPlan ? problemLine(d.bad) : nothing}
        ${links ? html`<p class="ok-fill-note" role="status">${d.people(links.length)}</p>` : nothing}
        <div class="ok-fill-end">${button({ label: d.review, type: "submit" })}${links ? html`${button({ label: d.back, click: start(true) })}${button({ label: d.join, variant: "primary", click: start(false) })}` : nothing}</div></form>
      ${links ? html`<ul class="ok-todos">${links.map((link, i) => html`<li><span><b>${person(link)}</b>${results?.[i] ? html`<small><span ?data-late=${!results[i].ok}>${says(results[i])}</span></small>` : nothing}</span></li>`)}</ul>${results && results.length < links.length ? quiet(d.stopped) : nothing}` : nothing}`;
  }
  function guests() {
    const all = state().people.filter((one) => one.guest);
    return html`<section class="ok-block-of"><header><h3>${A.guests.who}</h3></header>${all.length ? html`<ul class="ok-todos">${all.map((one) => html`<li><span><b>${name(one)}</b></span></li>`)}</ul>` : quiet(A.guests.none)}</section>`;
  }
  const topic = (one, { panel }) => panel({ kind: A.kinds.setting, sign: "administration", title: s[one.id][0], body: html`<p class="ok-panel-text">${s[one.id][1]}</p>${one.needs ? html`<p class="ok-note"><b>${label(true, T.needs.title)}.</b> ${s.companyNeeds}</p>` : nothing}${one.settings.length ? settingForm(one) : nothing}${{ jev, tokens, adoption, guests }[one.id]?.() ?? nothing}` });
  return { record, topics, topic };
}
