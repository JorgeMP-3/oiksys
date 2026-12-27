// OikSys frame v1 · Clientes, drawn with lit-html: the list with its figures and, beside it, the open client with a block
// from each application. What is read, what is remembered and who may do what is decided before (clients-reads.js,
// clients-state.js): here there are no requests, no permissions and no rules.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import T from "./es-work.js";
import { count, delta, money } from "../../inicio-anuncios.js";
import { aloneOf, CLIENT_PERIODS, FILTER_MAX } from "./clients-model.js";
import { addressOf } from "./home-model.js";
import PAGES from "./pages.js";
import { needsOf, problemText, TOGETHER } from "./work-actions.js";
import { namedDay, shortDay, shortMoment } from "./work-dates.js";
import { editTodo } from "./todo-edit.js";
import { ask, askEnd, because, button, closeButton, doneLine, empty, enter, focusRow, icon, kept, loading, menu, onNarrow, plain, problemLine, heights, settling, walk } from "./work-controls.js";
import { together } from "./together.js";
import { better } from "./better.js";
import B from "./es-better.js";

const t = T.clients, a = T.actions;
const today = () => new Intl.DateTimeFormat("sv-SE").format(new Date());

/** More leads is good and a higher cost is bad: the word says it as well as the colour. */
function changeOf(value, lowerIsBetter = false) {
  const text = delta(value), good = value === 0 ? null : (value > 0) !== lowerIsBetter;
  return !text ? nothing : html`<span class="ok-change" data-good=${good ?? nothing}>${text}${good == null ? nothing : html`<span class="ok-sr"> ${good ? t.better : t.worse}</span>`}</span>`;
}
/** What is not known is a dash, never a zero. */
const valueOf = (value) => (value == null || value === "—" ? html`<span aria-hidden="true">—</span><span class="ok-sr">${t.crm.unknown}</span>` : value);
const amount = (n, currency) => (n == null ? null : money(n, currency)), number = (n) => (n == null ? null : count(n));
const simulated = (app) => because("simulated", t.simulated, t.simulatedAbout(app));
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
const figures = (items) => html`<dl class="ok-figures">${items.map(([name, value, change = nothing]) => html`<div><dt>${name}</dt><dd>${valueOf(value)}${change}</dd></div>`)}</dl>`;

// One set of figures for each currency, never added, and the days without data of each one.
const ads = ({ groups }) => groups.map(({ figures: own, missing }) => html`${groups.length > 1 ? html`<h4>${t.ads.group(own.currency)}</h4>` : nothing}${figures([
    [t.ads.leads, count(own.leads), changeOf(own.change.leads)],
    [t.ads.spend, money(own.spend, own.currency), own.change.spend == null ? nothing : html`<span class="ok-change">${delta(own.change.spend)}</span>`],
    [t.ads.cpl, amount(own.cpl, own.currency), changeOf(own.change.cpl, true)],
  ])}${missing ? quiet(t.ads.coverage(missing.days, missing.of)) : nothing}${Object.values(own.change).some((value) => value != null) ? quiet(t.versus) : nothing}`);
/** The adverts that are expensive or to be watched, with their figures, and how many of the others there are of each kind. */
function attention({ verdicts, ads: adverts, extra }) {
  const others = verdicts.filter(({ id }) => t.attention.others[id]).map(({ id, count: many }) => t.attention.others[id](count(many)));
  const said = (group) => t.attention.figures(money(group.spend, group.currency), group.cpl === null ? "—" : money(group.cpl, group.currency));
  return html`${!adverts.length ? quiet(t.attention.none) : html`<ul class="ok-todos">${adverts.map((one) => html`<li><span><b>${together(one.name) ?? t.attention.unnamed}</b>
      <small><span ?data-late=${one.verdict === "bad"}>${t.attention.verdicts[one.verdict]}</span>${one.doubt ? html`<span>${t.attention.doubt}</span>` : nothing}${one.figures.filter((group) => group.spend !== null).map((group) => html`<span>${said(group)}</span>`)}</small></span></li>`)}</ul>`}
    ${extra > 0 ? quiet(t.attention.more(extra)) : nothing}${others.length ? quiet(t.attention.rest(others.join(", "))) : nothing}`;
}
function crm(answer, { costs }) {
  const cost = costs(answer), names = [t.crm.source, t.crm.leads, t.crm.appointments, t.crm.sales, ...(cost ? [t.crm.cpl, t.crm.cpa, t.crm.cps] : [])];
  return html`<div class="ok-scroll"><table class="ok-sources">
    <thead><tr>${names.map((name) => html`<th scope="col">${name}</th>`)}</tr></thead>
    <tbody>${answer.sources.map((source, i) => html`<tr><th scope="row">${source.name ?? t.crm.unnamed}${source.complete ? nothing : html`<small>${t.crm.incomplete}</small>`}</th>
      ${[source.leads, source.appointments, source.sales].map((n) => html`<td>${valueOf(number(n))}</td>`)}${cost?.rows[i].map((n) => html`<td>${valueOf(amount(n, cost.currency))}</td>`)}</tr>`)}</tbody>
  </table></div>${answer.sources.length > 1 ? quiet(t.crm.apart) : nothing}`;
}
/** A piece: whose it is and for when, what is late in red. The ones this person decides open here; the rest, where they live. */
const pieces = (name, part, opens, retry) => (!part ? html`<div><h4>${name}</h4>${problemLine(t.studio.down, html`<button type="button" @click=${retry}>${T.retry}</button>`)}</div>` : html`<div><h4>${name}</h4>${!part.items.length && !part.more ? quiet(t.studio.none) : html`<ul class="ok-todos">${part.items.map((item) => html`<li><span><b>${item.key && opens ? html`<a href=${PAGES.home + addressOf("", { view: "mine", open: item.key })}>${item.name}</a>` : item.href ? html`<a href=${item.href} target="_blank" rel="noopener">${item.name}${icon("out")}</a>` : item.name}</b>
      <small>${item.who ? html`<span>${item.who}</span>` : nothing}<span ?data-late=${item.due && item.due < today()}>${item.due ? shortDay(item.due) : t.studio.undated}</span></small></span></li>`)}${part.more ? html`<li class="ok-quiet">${t.studio.moreUnknown}</li>` : part.extra > 0 ? html`<li class="ok-quiet">${t.studio.more(part.extra)}</li>` : nothing}</ul>`}</div>`);
// What each application says of a client, once it has answered.
const BLOCKS = {
  ads, attention, crm,
  plan: (answer) => figures([[t.plan.pieces, count(answer.pieces)], [t.plan.published, count(answer.published)], [t.plan.alerts, count(answer.alerts)]]),
  studio: (answer, { opens, retry }) => html`<div class="ok-pieces">${pieces(t.studio.review, answer.review, opens, retry)}${pieces(t.studio.pending, answer.pending, opens, retry)}</div>`,
  // What was said is read here too: each conversation opens in its place.
  reception: (answer) => html`<ul class="ok-todos">${answer.rows.map((row) => {
    const head = html`<b>${together(row.title)}</b><small>${row.sender ? html`<span>${row.sender}</span>` : nothing}<span>${shortMoment(row.at)}</span>${typeof row.answered === "boolean" ? html`<span>${t.reception[row.answered ? "answered" : "open"]}</span>` : nothing}</small>`;
    return html`<li>${row.body ? html`<details class="ok-read"><summary>${head}</summary><blockquote class="ok-said-text">${together(row.body)}</blockquote></details>` : html`<span>${head}</span>`}</li>`;
  })}${answer.more ? html`<li class="ok-quiet">${t.reception.more}</li>` : nothing}</ul>`,
  webs: (answer, { href }) => html`<ul class="ok-links">${answer.webs.map((web) => html`<li><a href="${href}?web=${encodeURIComponent(web.slug)}">${web.name}</a></li>`)}</ul>`,
};
const formProblem = (problem) => (problem.kind === "repeated" ? t.form[problem.archived ? "repeatedArchived" : "repeated"](problem.name) : ["changed", "renamed"].includes(problem.kind) && problem.name ? t.form[problem.kind](problem.name) : typeof t.form[problem.kind] === "string" ? t.form[problem.kind] : problemText(problem));

/**
 * @param {Element} place
 * @param {{ clients: object, blocks: object[], data: object, costs: Function, manages: boolean, connect?: () => Promise<string | null>, administrators?: () => Promise<string | null> }} o
 *   connect: where this person connects their account with Plane, or null when only who administers can. administrators: their names, in words
 */
export function mountClients(place, { clients, blocks, data, costs, manages, connect = async () => null, administrators = async () => null }) {
  // What is only of this screen: the to-do being written for the open client, and the question that is open.
  const ui = { text: "", problem: null, filter: false, connect: undefined, who: "" }, seen = { open: null, focus: null, problem: null, rows: 0, own: 0 }, left = settling(place), at = heights(), me = data.person?.id;
  let question = null;
  const has = (...ids) => blocks.some((block) => ids.includes(block.id));

  // Whom to ask for access. The names are read once, and only when there is something to ask for. Without them, «quien administra».
  function named(sentence) {
    if (!ui.who) { ui.who = t.anyone; administrators().then((names) => { if (names) { ui.who = names; draw(); } }); }
    return sentence.replace("{who}", () => ui.who);
  }

  // ── The list ──────────────────────────────────────────────────────────────
  function clientRow(one, open, known) {
    const own = known?.of.get(one.id), shown = own?.kind === "ready" ? own.figures : null, [next, ...rest] = clients.workOf(one.id);
    return html`<li class="ok-client" data-key=${one.id} ?data-open=${open}>
      <a class="ok-row-main" href=${clients.href(one.id)} aria-current=${open ? "true" : nothing} @click=${(event) => { if (plain(event)) { event.preventDefault(); clients.open(one.id); } }}>
        <b>${one.name}</b>
        ${!known ? nothing : known.kind === "loading" ? html`<span class="ok-client-next">${"\u00a0"}</span>` : !shown ? html`<span class="ok-client-next">${own ? t.figuresFailed : t.noFigures}</span>` : html`
          <span class="ok-client-n"><i>${t.cols.spend} </i>${money(shown.spend, shown.currency)}</span>
          <span class="ok-client-n is-leads"><i>${t.cols.leads} </i>${count(shown.leads)}<em aria-hidden="true"> leads</em></span>
          <span class="ok-client-n is-cpl"><i>${t.cols.cpl} </i>${valueOf(amount(shown.cpl, shown.currency))}</span>
          <span class="ok-client-n is-change"><i>${t.cols.change} </i>${changeOf(shown.change.leads)}</span>`}
        ${!next ? nothing : html`<span class="ok-client-next is-work"><i>${t.places[next.place] ?? B.client[next.place]}: </i><span>${together(next.title)}</span>${next.until ? html`<small>${t.backOn(namedDay(next.until))}</small>` : next.due ? html`<small ?data-late=${next.late}>${shortDay(next.due)}</small>` : nothing}${rest.length ? html`<small>${t.andMore(rest.length)}</small>` : nothing}</span>`}
      </a>
    </li>`;
  }
  /**
   * What the figures of the adverts add up to: each one with its change, in the columns of the list. On a phone it is as high as a
   * client, and the change of the leads goes under them. While they are read it has its place, so that the names do not move.
   */
  const totalRow = ({ spend, leads, cpl, currency, change = {}, clients: n }, { failed = 0, named = false } = {}) => {
    const moved = changeOf(change.leads), cell = (name, value, more, by, about = "") => html`<span class="ok-client-n ${about}"><i>${t.cols[name]} </i><b>${value}</b>${more}<small>${by}</small></span>`;
    return html`<div class="ok-client-total" ?data-waits=${!n} aria-hidden=${n ? nothing : "true"}><p><b>${t.total(named && currency)}</b> <small>${n ? t.totalOf(n, failed) : "\u00a0"}</small></p>${!n ? cell("spend", "\u00a0", nothing, "\u00a0") : html`
      ${cell("spend", money(spend, currency), nothing, change.spend == null ? nothing : html`<span class="ok-change">${delta(change.spend)}</span>`)}
      ${cell("leads", count(leads), html`<em aria-hidden="true"> ${t.units.leads}</em>`, moved, "is-leads")}
      ${cell("cpl", valueOf(amount(cpl, currency)), html`<em aria-hidden="true"> ${t.units.cpl}</em>`, changeOf(change.cpl, true))}
      <span class="ok-client-n is-change"><i>${t.cols.change} </i>${moved}</span>`}</div>`;
  };
  function totals({ kind, totals: all }, { filter, list: { clients: every } }) {
    if (filter) return nothing;
    if (kind === "loading") return every.filter((one) => !one.directoryOnly).length > 1 ? totalRow({}) : nothing;
    return !all ? nothing : all.apart ? html`<p class="ok-list-note">${t.totalApart}</p>` : all.rows.map((row) => totalRow(row, { failed: all.failed, named: all.rows.length > 1 }));
  }
  const note = (said, way = nothing) => html`<p class="ok-own-note" role="status"><span>${said}</span>${way}</p>`;
  function list() {
    const state = clients.state(), { list: all, figures: known } = state, shown = clients.shown(), others = all.clients.filter((one) => known.of.get(one.id)?.figures?.otherGroups), own = blocks.find((block) => block.id === "ads"), columns = Boolean(own) && ["ready", "loading"].includes(known.kind);
    if (all.kind === "loading") return html`<section class="ok-list-area" aria-busy="true">${loading()}</section>`;
    if (all.kind !== "ready") return html`<section class="ok-list-area">${empty(all.kind === "denied" ? t.denied.map(named) : t.down, html`${kept(clients.draftOf())}${all.kind === "denied" ? nothing : button({ label: T.retry, click: clients.start })}`)}</section>`;
    // Everything that could not be read is one notice, with one button that asks for all of it.
    const lacks = [all.missing === "down" && t.missing.down, known.kind === "down" && t.figuresDown, clients.workDown() && t.workDown].filter(Boolean);
    const again = () => (all.missing === "down" ? clients.fresh() : Promise.all([known.kind === "down" && clients.readFigures(), clients.workDown() && clients.readWork()]));
    return html`<section class="ok-list-area" aria-label=${T.titles.clients} ?data-figures=${columns} @keydown=${walk}>
      ${/* With few clients too when something is filtered: what was looked for can be read and taken away. */ (ui.filter ||= all.clients.length > 4 || Boolean(state.filter)) ? html`<p class="ok-filter"><label><span class="ok-sr">${t.filter}</span><input type="search" .value=${state.filter} maxlength=${FILTER_MAX} placeholder=${t.filter} autocomplete="off" spellcheck="false" @input=${(event) => clients.filter(event.target.value)}></label></p>` : nothing}
      ${lacks.length ? html`<p class="ok-problem is-list" role="alert"><span>${lacks.join(" ")}</span><button type="button" @click=${again}>${T.retry}</button></p>` : nothing}
      ${/* What has come badly is not read again, and what was not read already says that something may be missing. */ !clients.workDown() && clients.workWrong() ? html`<p class="ok-problem is-list" role="status"><span>${t.workWrong}</span></p>` : nothing}
      ${all.missing === "link" ? note(t.missing.link, ui.connect ? html`<a href=${ui.connect}>${t.connect}</a>` : nothing) : nothing}
      ${known.kind === "denied" && all.clients.length ? note(named(t.adsDenied)) : nothing}
      ${others.length ? note(t.otherGroups(new Intl.ListFormat("es").format(others.map((one) => one.name)), others.length)) : nothing}
      ${clients.workMore() ? note(t.workMore, html`<a href=${PAGES.home}>${t.workWhere}</a>`) : nothing}
      ${columns && shown.length ? html`<div class="ok-client-head" aria-hidden="true">${["client", "spend", "leads", "cpl", "change"].map((id) => html`<span>${t.cols[id]}</span>`)}</div>` : nothing}
      ${columns ? totals(known, state) : nothing}
      <ul class="ok-rows">${repeat(shown, (one) => one.id, (one) => clientRow(one, one.id === state.chosen.id, columns ? known : null))}</ul>
      ${shown.length ? nothing : all.clients.length ? html`<p class="ok-list-note" role="status">${t.noMatch}</p>` : empty(manages ? t.emptyNew : t.empty.map(named))}
      ${columns && shown.length ? html`<div class="ok-list-foot"><span>${t.figures}</span>${own.simulated ? simulated(own.label) : nothing}</div>` : nothing}
      ${manages ? archived(state) : nothing}
    </section>`;
  }

  /** What was archived, under the list and only when it is asked for: each one with its way back. */
  function archived({ archived: known, busy }) {
    const w = t.archived;
    return html`<button class="ok-older" type="button" aria-expanded=${String(Boolean(known))} @click=${() => clients.archived(!known)}>${w.show}</button>
      ${!known ? nothing : known.kind === "loading" ? loading() : known.kind === "down" ? problemLine(w.down, html`<button type="button" @click=${() => clients.archived(true)}>${T.retry}</button>`)
        : !known.rows.length ? html`<p class="ok-list-note" role="status">${w.none}</p>`
        : html`<ul class="ok-rows" aria-label=${w.name}>${repeat(known.rows, (one) => one.id, (one) => html`<li class="ok-client is-archived" ?data-busy=${busy.has(one.id)}><b>${one.name}</b>${button({ label: w.back, about: one.name, disabled: busy.has(one.id), click: () => clients.recover(one) })}</li>`)}</ul>`}`;
  }

  // ── The open client ───────────────────────────────────────────────────────
  /** The to-dos of this client, of everybody: one line to add another without leaving the page. */
  // Who there is, asked when the first one opens. If it cannot be read, its words and its day can still be corrected.
  const openTodo = async (row) => { ui.people ??= await clients.people().catch(() => null); editTodo(row, { people: ui.people, clients: clients.state().list.clients, save: (change) => clients.edit(row, change) }); };
  // A deletion that fails is said beside its row.
  const remove = async (row) => { ui.why = null; const why = await clients.remove(row); if (why) { ui.why = { key: row.key, ...why }; draw(); } };
  const more = (row) => [["edit", "edit", openTodo], ["delete", "trash", remove]].filter(([id]) => row.actions.includes(id)).map(([id, sign, run]) => ({ id, label: a[id], icon: sign, needs: needsOf(id, row), run: () => run(row) }));
  function todoList(answer) {
    const state = clients.state();
    const add = async (event) => {
      event.preventDefault();
      const field = event.currentTarget.querySelector("input"), text = ui.text.trim(), { id } = clients.client();
      if (text) {
        const problem = await clients.add(text, me);
        // The second Enter of two: the first one is on its way, and says how it went.
        if (problem?.kind === "twice") return;
        // Another client is open, or this one is no longer of this person.
        if (clients.client()?.id !== id) return;
        ui.problem = problem;
        // What was written meanwhile is another one, and stays.
        if (!problem && ui.text.trim() === text) ui.text = "";
        draw();
      }
      field.focus();
    };
    // What this person has to do about this client in the other applications, as Inicio says it: beside it, «Nada pendiente» was not true.
    const own = better("client") ? clients.workOf(clients.client().id).filter(({ key }) => !key.startsWith("todos:")) : [];
    // One line says how whole that is: a part is not said to be all, nor that there is nothing while something has not answered.
    const known = better("client") ? clients.workIs() : "all";
    const FEW = 5, open = ui.work === clients.client().id || own.length <= FEW + 1, few = open ? own : own.slice(0, FEW);
    return html`${!own.length ? nothing : html`<ul class="ok-todos is-own">${repeat(few, (row) => row.key, (row) => html`<li data-key=${row.key}><span><b><a href=${PAGES.home + addressOf("", { view: { arrived: "arrived", later: "later" }[row.place] ?? "mine", open: row.key })}>${together(row.title)}</a></b><small><span>${row.place === "mine" ? T.home.sources[row.key.split(":")[0]] ?? B.client.yours : B.client[row.place]}</span>${row.until ? html`<span>${t.backOn(namedDay(row.until))}</span>` : row.due ? html`<span ?data-late=${row.late}>${shortDay(row.due)}</span>` : nothing}</small></span>${icon("forward")}</li>`)}</ul>${open ? nothing : html`<button class="ok-older" type="button" @click=${() => { ui.work = clients.client().id; draw(); }}>${B.client.rest(own.length - FEW)}</button>`}`}
    ${known === "reading" ? html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>` : nothing}
    ${known === "all" ? nothing : html`<p class="ok-quiet" role="status">${B.client[known]}${known === "more" ? html` <a href=${PAGES.home}>${B.client.where}</a>` : nothing}</p>`}
    ${answer.kind === "empty" ? (own.length || known !== "all" ? nothing : quiet(better("client") ? B.client.none : t.todos.empty)) : html`<ul class="ok-todos">${repeat(answer.rows.map(clients.back), (row) => row.key, (row) => {
      const why = state.problems.get(row.key) ?? (ui.why?.key === row.key ? ui.why : null), items = more(row), busy = state.busy.has(row.key), who = row.people[0];
      return html`<li data-key=${row.key} ?data-busy=${busy}>
        <span><b>${together(row.title)}</b><small><span>${!who ? t.todos.nobody : who.id === me ? t.todos.mine : who.name}</span>${row.until ? html`<span>${t.backOn(namedDay(row.until))}</span>` : row.due ? html`<span ?data-late=${row.due < today()}>${shortDay(row.due)}</span>` : nothing}</small></span>
        <span class="ok-todo-do">${items.length ? menu({ title: row.title, items, trigger: { label: T.more, about: row.title, icon: "dots", only: true, variant: "quiet", disabled: busy } }) : nothing}${row.actions.includes("done") ? button({ label: a.done, about: row.title, needs: needsOf("done", row), disabled: busy, click: () => clients.finish(row) }) : nothing}</span>
        ${why ? problemLine(problemText(why), why.kind === "unknown" ? html`<button type="button" @click=${() => clients.finish(row)}>${a.check}</button>` : nothing) : nothing}
      </li>`;
    })}</ul>`}
    <form class="ok-add" @submit=${add}>
      <label><span class="ok-sr">${t.todos.add}</span><input type="text" maxlength="200" enterkeyhint="done" placeholder=${t.todos.add} .value=${ui.text} @input=${(event) => { Object.assign(ui, { text: event.target.value, problem: null }); clients.draft(ui.text); draw(); }}></label>
      ${ui.text.trim() ? button({ label: t.todos.save, type: "submit", needs: "todos" }) : nothing}
    </form>
    ${ui.text.trim() && data.plane ? html`<p class="ok-quiet">${T.todo.stays}</p>` : nothing}
    ${ui.problem ? problemLine(problemText(ui.problem)) : nothing}`;
  }
  const period = () => { const state = clients.state(); return html`<p class="ok-period"><label><span class="ok-sr">${t.choose}</span><span class="ok-select"><select @change=${(event) => clients.choosePeriod(event.target.value)}>${CLIENT_PERIODS.map((key) => html`<option value=${key} .selected=${key === state.period.key}>${t.periods[key]}</option>`)}</select></span></label></p>`; };
  /** Whether a block can say anything of this client: some need it to be in Plane. */
  const fits = ({ id }, one) => (!one.directoryOnly || id === "todos" || id === "reception" || id.startsWith("app:") || id.startsWith("tool:")) && (one.plane || !["studio", "plan", "webs"].includes(id));
  /**
   * The blocks come out together, so that none pushes another: the ones that take longer than `TOGETHER` hold their place.
   * One that has nothing of this person's, or that needs a client in Plane that is not there, is not shown.
   */
  function allBlocks(one) {
    // What waits for this person goes first in the page: it comes out with the rest, and pushes nothing.
    ui.whole ||= !(better("client") && has("todos") && clients.workIs() === "reading") && !blocks.some((block) => !block.id.startsWith("tool:") && fits(block, one) && (clients.answer(block.id)?.kind ?? "loading") === "loading");
    if (!ui.whole) return loading();
    const shown = blocks.filter((block) => fits(block, one) && !["omit", "link"].includes(clients.answer(block.id)?.kind)), alone = aloneOf(shown.map(({ id }) => id));
    if (!better("client")) return html`<div class="ok-blocks">${repeat(shown, (block) => block.id, (block) => blockOf(block, one, alone.has(block.id)))}</div>`;
    // What there is to do goes first, and what the figures are of, beside the first ones.
    const first = shown.filter(({ id }) => id === "todos"), rest = shown.filter(({ id }) => id !== "todos"), dated = rest.some(({ id }) => ["ads", "crm"].includes(id));
    const names = [...first, ...rest].filter(({ id }) => id !== "attention" && !id.startsWith("tool:"));
    const go = (id) => (event) => { event.preventDefault(); const to = place.querySelector(`[data-block="${CSS.escape(id)}"]`); to?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); to?.querySelector("h3")?.focus?.({ preventScroll: true }); };
    return html`${names.length > 2 ? html`<nav class="ok-jump" aria-label=${B.client.jump}>${names.map((block) => html`<a href="#ok-b-${block.id}" @click=${go(block.id)}>${block.id === "plan" ? T.titles.plan ?? block.label : block.label}</a>`)}</nav>` : nothing}
      <div class="ok-blocks is-first">${repeat([...first, ...(dated ? [{ id: "", period: true }] : []), ...rest], (block) => block.id, (block) => (block.period ? period() : blockOf(block, one, alone.has(block.id))))}</div>`;
  }
  /** A block of the client: which application it comes from, what it says, and the way in. It loads alone and fails alone. */
  function blockOf(block, one, alone) {
    const answer = clients.answer(block.id), { id } = block, tool = id.startsWith("tool:"), app = id.startsWith("app:");
    const kind = answer?.kind ?? "loading";
    const about = tool && data.catalogue?.flatMap((group) => group.items).find((item) => item.id === id)?.about, ready = !["loading", "down", "big"].includes(kind);
    const href = block.href && (app ? `${block.href}?client=${encodeURIComponent(one.id)}` : ["ads", "crm"].includes(id) ? `${block.href}?cliente=${encodeURIComponent(one.id)}` : ["plan", "studio"].includes(id) && one.plane ? `${block.href}?proyecto=${encodeURIComponent(one.plane)}` : block.href), part = id === "attention", name = part ? t.attention.name : id === "plan" && answer?.month ? t.plan.name(answer.month) : block.label;
    const said = () => tool ? html`<p>${about ? `${about.replace(/[^.!?…]$/, "$&.")} ` : ""}${t.tool}</p>`
      : kind === "loading" ? html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`
      : kind === "big" ? quiet(t.plan.big)
      : kind === "down" ? problemLine(t.blockDown(block.label), html`<button type="button" @click=${() => clients.retry(id)}>${T.retry}</button>`)
      : app ? html`<dl class="ok-about">${answer.items.map(item => html`<div><dt>${item.label}</dt><dd>${item.text}</dd></div>`)}</dl>`
      : id === "todos" ? todoList(answer) : kind === "why" ? quiet(t.crm.why[answer.status]) : kind === "empty" ? quiet(t[id].empty)
      : BLOCKS[id](answer, { retry: () => clients.retry(id), href: block.href, opens: data.sources?.includes("pieces"), costs: (own) => costs(own, clients.answer("ads")) });
    return html`<section class="ok-block-of" data-block=${id} ?data-alone=${alone} aria-labelledby="ok-b-${id}" aria-busy=${(kind === "loading" && !tool) || (id === "todos" && better("client") && clients.workIs() === "reading") ? "true" : nothing}>
      <header><h3 id="ok-b-${id}">${name}</h3>${ready && answer && "dates" in answer && !(part && answer.dates === clients.answer("ads")?.dates) ? html`<span>${answer.dates ?? t.noDates}</span>` : nothing}${block.simulated && ready ? simulated(block.label) : nothing}${href && !part ? html`<a href=${href} aria-label=${t.open(block.label)}>${a.open}</a>` : nothing}</header>
      ${said()}
    </section>`;
  }
  function page(one) {
    const state = clients.state(), close = () => clients.open(null), apps = !one.directoryOnly;
    const link = location.origin + location.pathname + clients.link(one.id), copy = (what, did) => navigator.clipboard.writeText(what).then(() => clients.tell(did, one.name), () => clients.tell(did === "link" ? "notCopied" : "notCopiedReference", what));
    return html`<article class="ok-panel is-client" aria-labelledby="ok-client-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented && !/^(INPUT|SELECT)$/.test(event.target.tagName)) close(); }}>
      <header class="ok-client-top">
        <h2 class="ok-panel-title" id="ok-client-title" tabindex="-1">${one.name}</h2>
        ${menu({ title: T.more, items: [...(manages ? ["rename", "archive"] : []).map((id) => ({ id, label: t[id], run: () => clients.ask(id) })), { id: "link", label: t.link_, run: () => copy(link, "link") }, { id: "reference", label: t.reference, hint: one.id, run: () => copy(one.id, "reference") }], trigger: { label: T.more, icon: "dots", only: true, variant: "quiet" } })}
        ${closeButton(close)}
      </header>
      ${apps && has("ads", "crm") && !better("client") ? period() : nothing}
      ${allBlocks(one)}
      ${one.directoryOnly && has("ads", "crm", "studio", "plan", "webs") ? quiet(t.directoryOnly) : has("studio", "plan", "webs") && !one.plane ? !data.notes?.includes("connect_plane") ? quiet(t.noPlane) : ui.connect === null ? quiet(t.linkAsk) : html`<p class="ok-quiet">${t.link}${ui.connect ? html` <a href=${ui.connect}>${t.connect}</a>` : nothing}</p>` : nothing}
    </article>`;
  }

  /** Creating, renaming and archiving ask in the same place. What is written stays there until it is saved. */
  function form(close) {
    const own = clients.state().form;
    if (!own) return nothing;
    const archive = own.kind === "archive", create = own.kind === "create", { problem } = own, waiting = own.saving || (!create && own.version == null);
    return html`<form class="ok-fill" novalidate @submit=${(event) => { event.preventDefault(); clients.save(); }}>
      ${archive ? nothing : html`<label><span>${t.form.name}</span><input type="text" maxlength="200" autocomplete="off" enterkeyhint="done" .value=${own.name} @input=${(event) => clients.type(event.target.value)} aria-invalid=${problem ? "true" : nothing} aria-describedby=${problem ? "ok-form-problem" : nothing}></label>`}
      ${problem ? problemLine(formProblem(problem), problem.kind === "unread" ? html`<button type="button" @click=${clients.again}>${T.retry}</button>` : problem.kind !== "repeated" ? nothing : problem.archived ? html`<button type="button" @click=${() => clients.recover(problem)}>${t.archived.back}</button>` : clients.state().list.clients.some((one) => one.id === problem.id) ? html`<button type="button" @click=${() => { close(); clients.open(problem.id); }}>${a.open}</button>` : nothing, "ok-form-problem") : nothing}
      ${askEnd(close, button({ label: archive ? t.archive : create ? (problem?.kind === "repeated" ? t.form.another : t.form.create) : t.form.save, type: "submit", variant: "primary", disabled: waiting }))}
    </form>`;
  }
  // The question follows the state: it opens with it, it is drawn again with each letter, and draw() closes it.
  function askWhatIsAsked(one) {
    const { form: own } = clients.state();
    if (!own) return;
    if (question) question.draw();
    else question = ask({ title: own.kind === "archive" ? t.form.archive(one?.name ?? "") : own.kind === "create" ? t.new : t.rename, text: own.kind === "archive" ? (clients.waiting() ? t.form.archiveHas(clients.waiting()) : "") + t.form.archiveAbout : "", body: form,
      closed: () => { if (clients.state().form) clients.closeForm(); } });
    if (own.problem && own.problem !== seen.problem) document.querySelector(".ok-ask input")?.focus();
    seen.problem = own.problem;
  }

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    const state = clients.state(), { list: all, chosen, done, focus } = state, one = clients.client(), side = chosen.kind !== "list" && all.kind === "ready", open = one && side ? one.id : null, opened = open !== seen.open;
    if (opened) {
      Object.assign(ui, { text: open ? clients.draftOf() : "", problem: null, whole: false });
      clearTimeout(ui.limit);
      if (open) ui.limit = setTimeout(() => { if (!ui.whole) { ui.whole = true; draw(); } }, TOGETHER);
    }
    if (!state.form && question) { question.close(); question = null; }
    render(html`<div class="ok-split is-clients" ?data-side=${side}>
      ${list()}
      ${keyed(open, !side ? nothing : one ? page(one) : html`<article class="ok-panel">${empty(t.unknown, html`${kept(clients.draftOf())}${button({ label: t.list, click: () => clients.open(null) })}`)}</article>`)}
      ${doneLine({ done, name: done && (done.free != null ? a.did.free(done.free) : done.action === "given" ? a.did.given(done.to) : t.did[done.action] ?? a.did[done.action]), undo: (done?.undo || done?.todo) && clients.undo, dismiss: clients.dismiss })}
    </div>`, place);
    const rows = clients.waiting() ?? 0, own = better("client") && open ? clients.workOf(open).length : 0;
    // What comes late goes above the to-dos: a press that was for one of them is not for the one that has taken its place.
    if (opened) left(false); else if (rows < seen.rows || own > seen.own) left();
    Object.assign(seen, { rows, own });
    // The focus: to the client that has just opened, and back to its row when it closes.
    if (opened) open ? at.opened() : at.closed();
    if (opened && open) place.querySelector("#ok-client-title")?.focus({ preventScroll: true });
    if (focus !== seen.focus && focus && !chosen.id) focusRow(focus.key, opened);
    Object.assign(seen, { open, focus });
    askWhatIsAsked(one);
  }
  clients.subscribe(draw);
  if (data.notes?.includes("connect_plane")) connect().then((href) => { ui.connect = href; draw(); }, () => {});
  enter(place);
  onNarrow(draw);
  draw();
}
