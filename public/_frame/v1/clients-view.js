// OikSys frame v1 · Clientes, drawn with lit-html: the list with its figures and, beside it, the open client with a block
// from each application. What is read, what is remembered and who may do what is decided before (clients-reads.js,
// clients-state.js): here there are no requests, no permissions and no rules.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import T from "./es-work.js";
import { count, delta, money } from "../../inicio-anuncios.js";
import { aloneOf, CLIENT_PERIODS, FILTER_MAX, ofAnyClient } from "./clients-model.js";
import { contextView } from "./clients-context-view.js";
import { askingView } from "./requests-view.js";
import K from "./es-context.js";
import Q from "./es-requests.js";
import { asking } from "./admins-model.js";
import { addressOf, pageOf } from "./home-model.js";
import PAGES from "./pages.js";
import { problemText, TOGETHER } from "./work-actions.js";
import { shortDay } from "./work-dates.js";
import { ask, askEnd, button, closeButton, doneLine, empty, enter, focusRow, icon, linkButton, loading, menu, onNarrow, plain, problemLine, heights, settling, unmoved, walk } from "./work-controls.js";
import { together } from "./together.js";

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
/** Whether every figure of the list is invented, which is what Anuncios says of its own: with a real one among them, the page of each client says it. */
const invented = (shown, { of }) => { const read = shown.map((one) => of.get(one.id)).filter((own) => own?.kind === "ready"); return read.length > 0 && read.every((own) => own.figures.synthetic); };
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
const figures = (items) => html`<dl class="ok-figures">${items.map(([name, value, change = nothing]) => html`<div><dt>${name}</dt><dd>${valueOf(value)}${change}</dd></div>`)}</dl>`;

// One set of figures for each currency, never added, and the days without data of each one.
const ads = ({ groups }) => groups.map(({ figures: own, missing }) => html`${groups.length > 1 ? html`<h4>${t.ads.group(own.currency)}</h4>` : nothing}${figures([
    [t.ads.leads, count(own.leads), changeOf(own.change.leads)],
    [t.ads.spend, money(own.spend, own.currency), own.change.spend == null ? nothing : html`<span class="ok-change">${delta(own.change.spend)}</span>`],
    [t.ads.cpl, amount(own.cpl, own.currency), changeOf(own.change.cpl, true)],
  ])}${missing ? quiet(t.ads.coverage(missing.days, missing.of)) : nothing}${Object.values(own.change).some((value) => value != null) ? quiet(t.versus) : nothing}`);
/** The adverts that are expensive or to be watched: how many of each, the first ones with their figures, and how many of the others there are of each kind. */
function attention({ verdicts, ads: adverts, extra }) {
  const howMany = (words) => verdicts.filter(({ id }) => words[id]).map(({ id, count: many }) => words[id](count(many))).join(", "), asked = howMany(t.attention.asked), others = howMany(t.attention.others);
  const said = (group) => t.attention.figures(money(group.spend, group.currency), group.cpl === null ? "—" : money(group.cpl, group.currency));
  return html`${asked ? quiet(asked) : !adverts.length ? quiet(t.attention.none) : nothing}${!adverts.length ? nothing : html`<ul class="ok-todos">${adverts.map((one) => html`<li><span><b>${together(one.name) ?? t.attention.unnamed}</b>
      <small><span ?data-late=${one.verdict === "bad"}>${t.attention.verdicts[one.verdict]}</span>${one.doubt ? html`<span>${t.attention.doubt}</span>` : nothing}${one.figures.filter((group) => group.spend !== null).map((group) => html`<span>${said(group)}</span>`)}</small></span></li>`)}</ul>`}
    ${extra > 0 ? quiet(t.attention.more(extra)) : nothing}${others ? quiet(t.attention.rest(others)) : nothing}`;
}
function crm(answer, { costs }) {
  const cost = costs(answer), names = [t.crm.source, t.crm.leads, t.crm.appointments, t.crm.sales, ...(cost ? [t.crm.cpl, t.crm.cpa, t.crm.cps] : [])];
  return html`<div class="ok-scroll"><table class="ok-sources">
    <thead><tr>${names.map((name) => html`<th scope="col">${name}</th>`)}</tr></thead>
    <tbody>${answer.sources.map((source, i) => html`<tr><th scope="row">${source.name ?? t.crm.unnamed}${source.complete ? nothing : html`<small>${t.crm.incomplete}</small>`}</th>
      ${[source.leads, source.appointments, source.sales].map((n) => html`<td>${valueOf(number(n))}</td>`)}${cost?.rows[i].map((n) => html`<td>${valueOf(amount(n, cost.currency))}</td>`)}</tr>`)}</tbody>
  </table></div>${answer.sources.length > 1 ? quiet(t.crm.apart) : nothing}`;
}
/** A piece: whose it is and for when, what is late in red. The ones that Inicio has open there; the rest, where they live. */
const pieces = (name, part, retry) => (!part ? html`<div><h4>${name}</h4>${problemLine(t.studio.down, html`<button type="button" @click=${retry}>${T.retry}</button>`)}</div>` : html`<div><h4>${name}</h4>${!part.items.length && !part.more ? quiet(t.studio.none) : html`<ul class="ok-todos">${part.items.map((item) => html`<li><span><b>${item.key ? html`<a href=${PAGES.home + addressOf("", { view: "mine", open: item.key })}>${item.name}</a>` : item.href ? html`<a href=${item.href} target="_blank" rel="noopener">${item.name}${icon("out")}</a>` : item.name}</b>
      <small>${item.who ? html`<span>${item.who}</span>` : nothing}<span ?data-late=${item.due && item.due < today()}>${item.due ? shortDay(item.due) : t.studio.undated}</span></small></span></li>`)}${part.more ? html`<li class="ok-quiet">${t.studio.moreUnknown}</li>` : part.extra > 0 ? html`<li class="ok-quiet">${t.studio.more(part.extra)}</li>` : nothing}</ul>`}</div>`);
// The order of the page of a client: what waits for this person; what the company knows of the client, before any figure;
// what is of some days, under the choice of its period; and the rest, in the order of the server.
const KNOWN = ["context"], DATED = ["ads", "attention", "crm"];
// How much of what waits is seen at once: the rest is one press away, and what comes after is in sight.
const FEW = 5;
// The word with which each page reads the client's project in its address.
const PROJECT_IN = { plan: "dealer", studio: "proyecto" };
// What each application says of a client, once it has answered.
const BLOCKS = {
  ads, attention, crm,
  plan: (answer) => figures([[t.plan.pieces, count(answer.pieces)], [t.plan.published, count(answer.published)], [t.plan.alerts, count(answer.alerts)]]),
  studio: (answer, { retry }) => html`<div class="ok-pieces">${pieces(t.studio.review, answer.review, retry)}${pieces(t.studio.pending, answer.pending, retry)}</div>`,
  webs: (answer, { href }) => html`<ul class="ok-links">${answer.webs.map((web) => html`<li><a href="${href}?web=${encodeURIComponent(web.slug)}">${web.name}</a></li>`)}</ul>`,
};
const formProblem = (problem) => (problem.kind === "repeated" ? t.form[problem.archived ? "repeatedArchived" : "repeated"](problem.name) : ["changed", "renamed"].includes(problem.kind) && problem.name ? t.form[problem.kind](problem.name) : typeof t.form[problem.kind] === "string" ? t.form[problem.kind] : problemText(problem));

/**
 * @param {Element} place
 * @param {{ clients: object, context: ReturnType<typeof import("./clients-context.js").createContext>, blocks: object[], data: object, costs: Function, manages: boolean, connect?: () => Promise<string | null>, administrators?: () => Promise<string | null> }} o
 *   connect: where this person connects their account with Plane, or null when only who administers can. administrators: their names, in words
 */
export function mountClients(place, { clients, context, asks, blocks, data, costs, manages, connect = async () => null, administrators = async () => null }) {
  // What is only of this screen: whether the blocks of the open client are out, and the question that is open.
  const ui = { whole: false, filter: false, connect: undefined, all: new Set() }, seen = { open: null, focus: null, problem: null, waits: "" }, at = heights(), left = settling(place, ".is-own");
  let question = null;
  const has = (...ids) => blocks.some((block) => ids.includes(block.id));

  // Whom to ask for access. Without their names, «quien administra»; whoever administers too asks somebody else.
  const named = asking({ names: administrators, anyone: manages ? t.another : t.anyone, tell: () => draw() });

  const owns = Boolean(data.can?.includes("own_permissions")), admin = pageOf(data, "administration"), nameOf = (id) => clients.state().list.clients.find((one) => one.id === id)?.name ?? "", asked = askingView({ asking: asks, timeZone: data.time_zone, nameOf,
    // It is given to somebody else: `permissions` is about one's own.
    alone: () => named(owns ? Q.alone.own : Q.alone.other), administration: owns ? admin : null });
  const known = contextView({ context, asked, timeZone: data.time_zone, textsOf: (id) => clients.said(id, "context")?.texts ?? [], nameOf, readsOf: (id) => clients.said(id, "reads")?.of, again: () => clients.retry("reads"), reads: PAGES.perfil + "?ver=agente",
    denied: (writing) => named(writing ? owns ? K.denied.writeOwn : K.denied.writeOther : owns ? K.denied.own : K.denied.other), permissions: pageOf(data, "permissions") });

  /** Two clients with the same name are told apart wherever their name is. */
  const refOf = (id) => { const ref = clients.refOf(id); return ref ? html`<small class="ok-ref">${T.home.which.ref(ref)}</small>` : nothing; };

  // ── The list ──────────────────────────────────────────────────────────────
  function clientRow(one, open, known) {
    const own = known?.of.get(one.id), shown = own?.kind === "ready" ? own.figures : null, [next, ...rest] = clients.workOf(one.id);
    return html`<li class="ok-client" data-key=${one.id} ?data-open=${open}>
      <a class="ok-row-main" href=${clients.href(one.id)} aria-current=${open ? "true" : nothing} @click=${(event) => { if (plain(event)) { event.preventDefault(); clients.open(one.id); } }}>
        <b>${one.name}${refOf(one.id)}</b>
        ${!known ? nothing : known.kind === "loading" ? html`<span class="ok-client-next">${"\u00a0"}</span>` : !shown ? html`<span class="ok-client-next">${own ? t.figuresFailed : t.noFigures}</span>` : html`
          <span class="ok-client-n"><i>${t.cols.spend} </i>${money(shown.spend, shown.currency)}</span>
          <span class="ok-client-n is-leads"><i>${t.cols.leads} </i>${count(shown.leads)}<em aria-hidden="true"> leads</em></span>
          <span class="ok-client-n is-cpl"><i>${t.cols.cpl} </i>${valueOf(amount(shown.cpl, shown.currency))}</span>
          <span class="ok-client-n is-change"><i>${t.cols.change} </i>${changeOf(shown.change.leads)}</span>`}
        ${!next ? nothing : html`<span class="ok-client-next is-work"><i>${t.places[next.place]}: </i><span>${together(next.title)}</span>${next.due ? html`<small ?data-late=${next.late}>${shortDay(next.due, next.today)}</small>` : nothing}${rest.length ? html`<small>${t.andMore(rest.length)}</small>` : nothing}</span>`}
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
  const unlinked = Boolean(data.notes?.includes("connect_plane"));
  const notRead = (said, again) => html`<p class="ok-problem is-list" role="alert"><span>${said}</span><button type="button" @click=${again}>${T.retry}</button></p>`;
  const note = (said, way = nothing) => html`<p class="ok-own-note" role="status"><span>${said}</span>${way}</p>`;
  const lacking = (n) => named(t.lacking(n, { own: data.can?.includes("own_permissions"), apart: Boolean(clients.state().list.missing) }));
  /** Seeing none is not that there is none: whoever registers them is told how many there are, and who gives the permission to see them, and where. */
  function none(registered) {
    const page = registered && pageOf(data, "permissions");
    return registered ? empty([t.unseen(registered), lacking(registered)], page ? linkButton({ label: t.toPermissions, href: page }) : nothing) : empty(manages ? t.emptyNew : t.empty.map(named));
  }
  function list() {
    const state = clients.state(), { list: all, figures: known, registered } = state, shown = clients.shown(), others = all.clients.filter((one) => known.of.get(one.id)?.figures?.otherGroups), own = blocks.find((block) => block.id === "ads"), columns = Boolean(own) && ["ready", "loading"].includes(known.kind);
    // An empty list is not told until it is known whether there is anybody.
    const kind = !manages || all.kind !== "ready" || all.clients.length ? all.kind : registered === null ? "loading" : registered === "down" ? "down" : "ready";
    if (kind === "loading") return html`<section class="ok-list-area" aria-busy="true">${loading()}</section>`;
    if (kind !== "ready") return html`<section class="ok-list-area">${empty(kind === "denied" ? t.denied.map(named) : t.down, kind === "denied" ? nothing : button({ label: T.retry, click: clients.start }))}</section>`;
    // Everything that could not be read is one notice, with one button that asks for all of it.
    const lacks = [all.old && t.old, all.missing === "down" && t.missing.down, known.kind === "down" && t.figuresDown, clients.workDown() && t.workDown(namesOf(clients.workLacks()))].filter(Boolean);
    const again = () => (all.old || all.missing === "down" ? clients.fresh() : Promise.all([known.kind === "down" && clients.readFigures(), clients.workDown() && clients.readWork()]));
    return html`<section class="ok-list-area" aria-label=${T.titles.clients} ?data-figures=${columns} @keydown=${walk}>
      ${/* With few clients too when something is filtered: what was looked for can be read and taken away. */ (ui.filter ||= all.clients.length > 4 || Boolean(state.filter)) ? html`<p class="ok-filter"><label><span class="ok-sr">${t.filter}</span><input type="search" .value=${state.filter} maxlength=${FILTER_MAX} placeholder=${t.filter} autocomplete="off" spellcheck="false" @input=${(event) => clients.filter(event.target.value)}></label></p>` : nothing}
      ${lacks.length ? notRead(lacks.join(" "), again) : nothing}
      ${unlinked ? note(t.missing.link(all.missing === "link"), ui.connect ? html`<a href=${ui.connect}>${t.connect}</a>` : nothing) : nothing}
      ${known.kind === "denied" && all.clients.length ? note(named(t.adsDenied)) : nothing}
      ${others.length ? note(t.otherGroups(new Intl.ListFormat("es").format(others.map((one) => one.name)), others.length)) : nothing}
      ${clients.workMore() ? note(t.workMore, html`<a href=${PAGES.home}>${t.workWhere}</a>`) : nothing}
      ${columns && shown.length ? html`<div class="ok-client-head" aria-hidden="true">${["client", "spend", "leads", "cpl", "change"].map((id) => html`<span>${t.cols[id]}</span>`)}</div>` : nothing}
      ${columns ? totals(known, state) : nothing}
      <ul class="ok-rows">${repeat(shown, (one) => one.id, (one) => clientRow(one, one.id === state.chosen.id, columns ? known : null))}</ul>
      ${shown.length ? nothing : all.clients.length ? html`<p class="ok-list-note" role="status">${t.noMatch}</p>` : none(registered)}
      ${columns && shown.length ? html`<div class="ok-list-foot"><span>${t.figures}</span>${invented(shown, known) ? html`<span>${t.synthetic}</span>` : nothing}</div>` : nothing}
      ${manages ? archived(state) : nothing}
      ${/* At the foot, always in sight: above the names, it would move them when it goes. */ state.together && state.chosen.kind === "list" && clients.workReading() && clients.hasWork() ? html`<p class="ok-own-note is-late" data-foot role="status"><span>${t.workReading}</span></p>` : nothing}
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
  /** Whether a block can say anything of this client: some need it to be in Plane. */
  const fits = ({ id }, one) => (!one.directoryOnly || ofAnyClient(id)) && (one.plane || !["studio", "plan", "webs"].includes(id));
  const kindOf = ({ id }) => clients.answer(id)?.kind ?? "loading";
  /** Whether a block, or a part of it, could not be read. */
  const failed = (block) => { const answer = clients.answer(block.id); return answer?.kind === "down" || (block.id === "studio" && answer?.kind === "ready" && !(answer.review && answer.pending)); };
  const appOf = (id) => data.catalogue?.flatMap((group) => group.items).find((item) => "app:" + item.id === id);
  const sourceName = (id) => T.home.missingNames[id === "signals" ? "ads" : id] ?? appOf(id)?.label ?? T.home.missingNames.tasks;
  const namesOf = (ids, more = []) => new Intl.ListFormat("es").format([...new Set([...ids.map(sourceName), ...more])]);
  /**
   * What there is, all at once, so that nothing pushes anything: what takes longer than `TOGETHER` holds its place. The page
   * is long and a phone shows little of it: that a part is still coming, or could not be read, is said on its first line,
   * whichever part it is, and marked in the index. That line is always as high, so what is under it does not move.
   */
  function allBlocks(one) {
    const own = blocks.filter((block) => fits(block, one)), waits = clients.workReading() || own.some((block) => kindOf(block) === "loading");
    ui.whole ||= !waits;
    if (!ui.whole) return loading();
    const shown = own.filter((block) => !["omit", "link"].includes(kindOf(block))), alone = aloneOf(shown.map(({ id }) => id)), down = shown.filter(failed), lacks = clients.workLacks(), unseen = clients.workUnseen(one.id), mine = clients.hasWork();
    const of = (is) => { const some = shown.filter(({ id }) => is(id)); return repeat(some, (block) => block.id, (block) => blockOf(block, one, alone.has(block.id))); };
    const parts = [...(mine ? [{ id: "mine", label: T.home.views.mine, down: lacks.length + unseen.length > 0 }] : []), ...[...shown].sort((a, b) => KNOWN.includes(b.id) - KNOWN.includes(a.id)).filter(({ id }) => id !== "attention").map((block) => ({ id: block.id, label: block.label, down: down.includes(block) }))];
    const names = namesOf(lacks, down.map((block) => block.label)), closed = namesOf(unseen);
    const again = () => { clients.readWork(); for (const { id } of down) clients.retry(id); };
    const said = names ? html`<span class="ok-now is-lacking" role="alert"><span>${t.lacks(names)}</span><button type="button" @click=${again}>${T.retry}</button></span>` : waits ? html`<span class="ok-now" role="status">${t.reading}</span>`
      // Asking again would bring the same: the application says why, and who can solve it.
      : closed ? html`<span class="ok-now is-lacking"><span>${t.lacks(closed)}</span><a href=${appOf(unseen[0])?.href}>${T.actions.open}</a></span>` : nothing;
    return html`${parts.length > 2 ? html`<nav class="ok-jump" aria-label=${t.jump}>${parts.map(({ id, label, down: bad }) => html`<a href="#ok-b-${id}" ?data-down=${bad} @click=${(event) => { event.preventDefault(); jump(id); }}>${label}${bad ? html`<span class="ok-sr">${t.unread}</span>` : nothing}</a>`)}</nav>` : nothing}
      ${mine ? waiting(one, said) : html`${said === nothing ? nothing : html`<p class="ok-now-line">${said}</p>`}${away()}`}
      <div class="ok-blocks">${of((id) => KNOWN.includes(id))}${shown.some(({ id }) => DATED.includes(id)) ? period() : nothing}${of((id) => DATED.includes(id))}${of((id) => !KNOWN.includes(id) && !DATED.includes(id))}</div>`;
  }
  /** To a part of the page, with the focus in its name: whoever goes on with the keyboard goes on from there. */
  function jump(id) {
    const title = document.getElementById("ok-b-" + id);
    title?.closest("section").scrollIntoView({ block: "start" });
    title?.focus({ preventScroll: true });
  }
  const period = () => html`<p class="ok-period"><label><span class="ok-sr">${t.choose}</span><span class="ok-select"><select @change=${(event) => clients.choosePeriod(event.target.value)}>${CLIENT_PERIODS.map((key) => html`<option value=${key} .selected=${key === clients.state().period.key}>${t.periods[key]}</option>`)}</select></span></label></p>`;
  /** Without the link of their account nobody asks Plane: it did not fail, and there is nothing to read again, but it is missing all the same. */
  const away = () => (unlinked ? html`<p class="ok-quiet is-away">${t.link}${ui.connect === null ? " " + t.linkAsk : ui.connect ? html` <a href=${ui.connect}>${t.connect}</a>` : nothing}</p>` : nothing);
  /** What waits for this person about this client, as Inicio has it and in its order: each thing opens there. */
  function waiting(one, said) {
    const rows = clients.workOf(one.id), mine = rows.filter((row) => row.place === "mine"), arrived = rows.filter((row) => row.place === "arrived"), sure = !clients.workReading() && !clients.workLacks().length && !clients.workUnseen(one.id).length, unclear = clients.workUnclear(one);
    const some = (own, place) => { const few = ui.all.has(place) || own.length <= FEW + 1 ? own : own.slice(0, FEW); return html`<ul class="ok-todos is-own">${repeat(few, (row) => row.key, waitingRow)}</ul>${few.length === own.length ? nothing : html`<button class="ok-older" type="button" @click=${() => { ui.all.add(place); draw(); }}>${t.rest(own.length - few.length)}</button>`}`; };
    return html`<section class="ok-block-of is-mine" data-block="mine" aria-labelledby="ok-b-mine" aria-busy=${clients.workReading() ? "true" : nothing}>
      <header><h3 id="ok-b-mine" tabindex="-1">${T.home.views.mine}${mine.length ? html` <span>${mine.length}</span>` : nothing}</h3>${said}</header>
      ${away()}
      ${mine.length ? some(mine, "mine") : sure && (unclear || unlinked) ? nothing : sure ? quiet(clients.workMore() ? t.workMoreOf : t.nothingWaits) : clients.workReading() ? html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>` : quiet(t.nothingRead)}
      ${arrived.length ? html`<div><h4>${T.home.views.arrived}</h4>${some(arrived, "arrived")}</div>` : nothing}
      ${unclear ? html`<p class="ok-quiet">${t.workUnclear} <a href=${PAGES.home}>${t.workWhere}</a></p>` : nothing}
      ${mine.length && clients.workMore() ? html`<p class="ok-quiet">${t.workMoreOf} <a href=${PAGES.home}>${t.workWhere}</a></p>` : nothing}
    </section>`;
  }
  const waitingRow = (row) => html`<li data-key=${row.key}><span><b><a href=${row.href ?? PAGES.home + addressOf("", { view: row.place, open: row.key })}>${together(row.title)}</a></b>
    <small>${row.late ? html`<span data-late>${T.home.lateMark}</span>` : row.urgent ? html`<span data-warn>${T.home.urgent}</span>` : nothing}<span>${row.label}</span>${row.due ? html`<span ?data-late=${row.late}>${shortDay(row.due, row.today)}</span>` : nothing}</small></span></li>`;
  /** A block of the client: which application it comes from, what it says, and the way in. It loads alone and fails alone. */
  function blockOf(block, one, alone) {
    const answer = clients.answer(block.id), { id } = block, app = id.startsWith("app:");
    const kind = answer?.kind ?? "loading";
    const ready = !["loading", "down", "big"].includes(kind);
    const href = block.href && (app ? `${block.href}?client=${encodeURIComponent(one.id)}` : ["ads", "crm"].includes(id) ? `${block.href}?cliente=${encodeURIComponent(one.id)}` : PROJECT_IN[id] && one.plane ? `${block.href}?${PROJECT_IN[id]}=${encodeURIComponent(one.plane)}` : block.href), part = id === "attention", name = part ? t.attention.name : id === "plan" && answer?.month ? t.plan.name(answer.month) : block.label;
    const said = () => kind === "loading" ? html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`
      : kind === "big" ? quiet(t.plan.big)
      : kind === "down" ? problemLine(id === "context" ? K.down : t.blockDown(block.label), html`<button type="button" @click=${() => clients.retry(id)}>${T.retry}</button>`)
      : id === "context" ? known.block(answer, one.id)
      : app ? html`<dl class="ok-about">${answer.items.map((item) => html`<div><dt>${item.label}</dt><dd>${item.text}</dd></div>`)}</dl>`
      : kind === "why" ? quiet(t.crm.why[answer.status]) : kind === "empty" ? quiet(t[id].empty)
      : BLOCKS[id](answer, { retry: () => clients.retry(id), href: block.href, costs: (own) => costs(own, clients.answer("ads")) });
    return html`<section class="ok-block-of" data-block=${id} ?data-alone=${alone} aria-labelledby="ok-b-${id}" aria-busy=${kind === "loading" ? "true" : nothing}>
      <header><h3 id="ok-b-${id}" tabindex="-1">${name}</h3>${ready && answer && "dates" in answer && !(part && answer.dates === clients.answer("ads")?.dates) ? html`<span>${answer.dates ?? t.noDates}</span>` : nothing}${ready && answer.synthetic ? html`<span>${t.synthetic}</span>` : nothing}${href && !part ? html`<a href=${href} aria-label=${t.open(block.label)}>${a.open}</a>` : nothing}</header>
      ${said()}
    </section>`;
  }
  function page(one) {
    const state = clients.state(), close = () => clients.open(null);
    const link = location.origin + location.pathname + clients.link(one.id), copy = (what, did) => navigator.clipboard.writeText(what).then(() => clients.tell(did, one.name), () => clients.tell(did === "link" ? "notCopied" : "notCopiedReference", what));
    return html`<article class="ok-panel is-client" aria-labelledby="ok-client-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented && !/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) close(); }}>
      <header class="ok-client-top">
        <h2 class="ok-panel-title" id="ok-client-title" tabindex="-1">${one.name}${refOf(one.id)}</h2>
        ${menu({ title: T.more, items: [...(manages ? ["rename", "archive"] : []).map((id) => ({ id, label: t[id], run: () => clients.ask(id) })), { id: "link", label: t.link_, run: () => copy(link, "link") }, { id: "reference", label: t.reference, hint: one.id, run: () => copy(one.id, "reference") }], trigger: { label: T.more, icon: "dots", only: true, variant: "quiet" } })}
        ${closeButton(close)}
      </header>
      ${/* The list says it too, and on a phone it is not on screen: only one of them is (work.css). */ state.list.old ? notRead(t.old, () => clients.fresh()) : nothing}
      ${allBlocks(one)}
      ${one.directoryOnly && has("ads", "crm", "studio", "plan", "webs") ? quiet(t.directoryOnly) : has("studio", "plan", "webs") && !one.plane && !unlinked ? quiet(t.noPlane) : nothing}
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
    else question = ask({ title: own.kind === "archive" ? t.form.archive(one?.name ?? "") : own.kind === "create" ? t.new : t.rename, text: own.kind === "archive" ? t.form.archiveAbout : "", body: form,
      closed: () => { if (clients.state().form) clients.closeForm(); } });
    if (own.problem && own.problem !== seen.problem) document.querySelector(".ok-ask input")?.focus();
    seen.problem = own.problem;
  }

  // ── The page ──────────────────────────────────────────────────────────────
  // The rows grow when what waits for each client arrives: not under a finger.
  const draw = unmoved(place, () => {
    const state = clients.state(), { list: all, chosen, done, focus } = state, one = clients.client(), side = chosen.kind !== "list" && all.kind === "ready", open = one && side ? one.id : null, opened = open !== seen.open;
    if (opened) {
      ui.whole = false;
      ui.all.clear();
      clearTimeout(ui.limit);
      if (open) ui.limit = setTimeout(() => { if (!ui.whole) { ui.whole = true; draw(); } }, TOGETHER);
    }
    if (!state.form && question) { question.close(); question = null; }
    render(html`<div class="ok-split is-clients" ?data-side=${side}>
      ${list()}
      ${keyed(open, !side ? nothing : one ? page(one) : html`<article class="ok-panel">${empty(t.unknown, button({ label: t.list, click: () => clients.open(null) }))}</article>`)}
      ${doneLine({ done, name: done && (t.did[done.action] ?? K.did[done.action]), problem: done?.problem?.kind === "unseen" ? lacking(1) : undefined, undo: done?.undo && clients.undo, dismiss: clients.dismiss })}
    </div>`, place);
    // What waits changes with each source that answers: nothing comes up under the finger.
    const waits = open ? clients.workOf(open).map(({ key }) => key).join(" ") : "";
    if (opened) left(false); else if (waits !== seen.waits) left();
    // The focus: to the client that has just opened, and back to its row when it closes.
    if (opened) open ? at.opened() : at.closed();
    if (opened && open) place.querySelector("#ok-client-title")?.focus({ preventScroll: true });
    if (focus !== seen.focus && focus && !chosen.id) focusRow(focus.key, opened);
    Object.assign(seen, { open, focus, waits });
    askWhatIsAsked(one);
    // Whoever goes back, or to another client, leaves the form: what is written in it waits in its block.
    if (context.form() && context.form().client !== chosen.id) context.close();
    if (asks.form() && asks.form().client !== chosen.id) asks.close();
    known.follow();
    asked.follow();
  });
  clients.subscribe(draw);
  context.subscribe(draw);
  asks.subscribe(draw);
  if (unlinked) connect().then((href) => { ui.connect = href; draw(); }, () => {});
  enter(place);
  onNarrow(draw);
  draw();
}
