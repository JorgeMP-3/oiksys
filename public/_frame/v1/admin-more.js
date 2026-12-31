import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-work.js";
import A from "./es-admin.js";
import { adoptionOf, settingChanges } from "./admin-model.js";
import { whyNot } from "./admin-actions.js";
import { problemText } from "./work-actions.js";
import { longMoment } from "./work-dates.js";
import { button, problemLine } from "./work-controls.js";
import { githubPanel } from "./admin-github-view.js";
import { programsPanel } from "./admin-programs-view.js";
import P from "./es-admin-programs.js";
import { agentsPanel, orderedPrograms, programCard } from "./admin-agents.js";

const s = A.settings;
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`, moment = (at) => longMoment(new Date(at).toISOString());
/** What went wrong, in the words of this page or in those of every one. */
export const problemWords = (problem) => { const own = A.problems[problem.kind]; return typeof own === "function" ? own(problem.max) : own ?? problemText(problem); };
const usd = (value) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(value);

export function moreOf({ admin, name, roleName, leads }) {
  // What is being changed in the open topic, until it is saved.
  let draft = {}, draftOf = null, plan = "", links = null, badPlan = false;
  const state = admin.state;
  const connected = agentsPanel({ admin, leads, moment });

  // ── The settings ──
  const value = (setting) => (Array.isArray(setting.value) ? A.first(setting.value.map(roleName), 3) || A.noneRoles : setting.value ? A.yes : A.no);
  // How it is now, in a sentence. Each setting of Jev needs the one before, so counting them is enough.
  const changedIn = (settings) => settings.filter(({ actions }) => state().programs[actions]?.actions?.some((one) => one.state === "changed")).map(({ label }) => label);
  const summary = (topic) => topic.off ? A.teamTools.now[topic.off.state] : topic.id === "programs" ? [A.programsOff(topic.settings.filter(one => !one.value).map(one => one.label)), ...(changedIn(topic.settings).length ? [P.changed(changedIn(topic.settings))] : [])].join(". ") : (topic.settings.length && A.settingNow[topic.id] ? A.settingNow[topic.id][topic.id === "jev" ? topic.settings.filter((one) => one.value).length : Number(topic.settings[0].value)] : topic.settings.length ? value(topic.settings[0]) : s[topic.id][2] ?? s[topic.id][1].replace(/^([^.]*)\.$/, "$1"));
  const topics = (row, entries = admin.topics()) => html`<ul class="ok-rows">${repeat(entries, (one) => one.id, (one) => row(one, html`<b>${s[one.id][0]}</b><span class="ok-client-next">${summary(one)}</span>`))}</ul>`;

  function settingForm(topic, mark) {
    const key = `${topic.id} ${state().config.version}`, { form } = state(), set = (id, next) => { draft = { ...draft, [id]: next }; if (id === "jev.imagenes" && !next) draft["jev.fotogramas"] = false; form?.quiet ? admin.closeForm() : admin.filter(state().filter); };
    if (draftOf !== key) { draftOf = key; draft = {}; }
    const now = (one) => draft[one.key] ?? one.value, values = settingChanges(topic.settings, draft), ready = Object.keys(values).length > 0, fixed = topic.id === "admins" && !admin.me.owner;
    const save = (event) => { event.preventDefault(); if (!ready || form?.saving || event.submitter?.disabled) return; admin.ask("config", { values, topic: topic.id, quiet: true }); admin.save(); };
    // A saved link to the bulk editor keeps its one Save for all changes. The card still says what is live.
    const all = topic.id === "programs";
    const choices = all ? html`<div class="adm-program-grid">${orderedPrograms(topic.settings).map(one => programCard(one, mark, state().people, html`
      <label class="adm-role-toggle">
        <input type="checkbox" class="ok-sr" aria-label=${P.allowIn(one.label)} .checked=${now(one)} ?disabled=${form?.saving || !state().config.can_edit} @change=${event => set(one.key, event.target.checked)}>
        <b>${P.allow}</b><i aria-hidden="true"></i>
      </label>`))}</div>` : topic.settings.map((one) => (one.type === "roles" ? html`<fieldset><legend>${A.views.roles}</legend>${one.options.map((option) => html`<label class="ok-pick"><input type="checkbox" .checked=${now(one).includes(option.value)} ?disabled=${fixed} @change=${(event) => set(one.key, event.target.checked ? [...now(one), option.value] : now(one).filter((id) => id !== option.value))}><span>${option.label}</span></label>`)}</fieldset>`
      : html`<label class="ok-pick"><input type="checkbox" .checked=${now(one)} ?disabled=${one.key === "jev.fotogramas" && !now(topic.settings.find((other) => other.key === "jev.imagenes"))} @change=${(event) => set(one.key, event.target.checked)}><span>${A.settingNames[one.key]?.[0] ?? one.label}${A.settingNames[one.key]?.[1] ? html`<small>${A.settingNames[one.key][1]}</small>` : nothing}</span></label>`));
    return html`<form class=${all ? "adm-program-settings" : "ok-fill"} @submit=${save}>
      ${choices}
      ${form?.quiet && form.problem ? problemLine(problemWords(form.problem), form.problem.kind === "down" ? html`<button type="button" @click=${admin.save}>${T.retry}</button>` : form.problem.kind === "unknown" ? html`<button type="button" @click=${admin.check}>${A.check}</button>` : nothing) : nothing}
      ${fixed ? html`<p class="ok-note">${A.only.setting(admin.owners())}</p>` : html`<div class="adm-save">${all && ready ? html`<span role="status">${P.pending}</span>` : nothing}${button({ label: A.save, type: "submit", variant: "primary", disabled: !ready || form?.saving })}</div>`}</form>`;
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
  const topic = (one, { panel, mark }) => panel({ title: s[one.id][0], body: html`<p class="ok-panel-text">${s[one.id][1]}${one.id === "guests" && !admin.local ? ` ${s.guestsPlane}` : ""}</p>${one.settings.length ? settingForm(one, mark) : nothing}${{ jev, tokens, adoption, guests, github, connected, teamTools, programs }[one.id]?.(one) ?? nothing}` });
  return { topics, topic, programs };
}
