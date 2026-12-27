// OikSys frame v1 · Resultados, drawn with lit-html: the clients on one side, on the phone behind the name of the open one,
// and what happened with it, from what is understood at once to every figure. No requests and no rules are here.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-work.js";
import R from "./es-results.js";
import { hasReading, metricDelta, reading } from "../../results-model.js";
import { count, money } from "../../inicio-anuncios.js";
import { FILTER_MAX, matching, periodOf as rangeOf } from "./clients-model.js";
import { clientPageOf } from "./client-id.js";
import PAGES from "./pages.js";
import { reportRows } from "./report-model.js";
import { ALL, apartOf, beforeOf, causesOf, doubtful, gapOf, sureOf, sureOfRow, isOf, partedOf, PERIODS, rowsFor, saidOf, segmentsOf, sourceKey, totalOf, unreadOf, whyOf } from "./results-facts.js";
import { connectHref } from "./plane-link.js";
import { bar, chart, nameOf } from "./results-chart.js";
import { ask, askEnd, button, doneLine, empty, icon, linkButton, loading, menu, onNarrow, plain, problemLine, walk } from "./work-controls.js";
import { together } from "./together.js";
import { better } from "./better.js";
import B from "./es-better.js";

const each = better("figures"), F = B.figures, sureIn = (segment) => (each ? sureOf(segment) : !doubtful(segment));
const phone = matchMedia("(max-width: 45rem)"), FEW = 6;
const percent = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });
const dayOf = (iso) => day.format(new Date(`${iso}T12:00:00Z`)).replace(".", "");
const minus = (text) => text.replace(/^-/, "−"), signed = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + reading(Math.abs(n));
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
const known = (value) => (value == null ? html`<span aria-hidden="true">—</span><span class="ok-sr">${R.unknown}</span>` : value);

/** How much something has changed. The word says it as well as the colour, and what is not sure has no colour. */
function changeOf(comparison, sentiment, sure = true) {
  const { text, tone } = metricDelta(comparison, sentiment), good = !sure || tone === "neutral" ? null : tone === "good";
  // With nothing before there is no percentage, and that is not the same as not knowing what there was.
  if (tone === "missing") return !hasReading(comparison?.current) || (comparison.previous === 0 && comparison.current === 0) ? nothing : html`<span class="ok-rs-was">${comparison.previous === 0 ? R.fromZero : R.noBefore}</span>`;
  // With days missing, a percentage in grey is still read as a fall.
  if (each && !sure) return html`<span class="ok-rs-was">${F.unsure}</span>`;
  return html`<span class="ok-change" data-good=${good ?? nothing}>${sure === "least" ? `${F.least} ` : ""}${minus(text)}${good === null ? nothing : html`<span class="ok-sr"> ${good ? R.better : R.worse}</span>`}</span>`;
}
/** Figures that stand alone: what it is, how much, how much it has changed and how much it was. */
const figures = (list) => html`<dl class="ok-figures" data-many=${list.length}>${list.map(({ name, comparison, write, sentiment, sure, lost }) => html`<div><dt>${name}</dt>
  <dd>${known(hasReading(comparison.current) ? write(comparison.current) : null)}<span class="ok-rs-moved">${lost || comparison.previous === 0 ? nothing : changeOf(comparison, sentiment, sure)}${hasReading(comparison.previous) ? html` <span class="ok-rs-was">${R.before(write(comparison.previous))}</span>` : nothing}</span></dd></div>`)}</dl>`;
const waiting = html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`;
const choices = ({ name, list, chosen, choose }) => html`<div class="ok-rs-seg" role="group" aria-label=${name}>${list.map(([id, text]) => html`<button type="button" aria-pressed=${String(id === chosen)} @click=${() => choose(id)}>${text}</button>`)}</div>`;
/** `copy`: the same block of another unit, only on paper. */
const block = (id, name, body, beside = nothing, copy = "") => html`<section class="ok-block-of" data-block=${id} aria-labelledby="ok-b-${id}${copy}"><header><h3 id="ok-b-${id}${copy}">${name}</h3>${beside}</header>${body}</section>`;
const table = (names, rows) => html`<div class="ok-scroll" tabindex="0" role="group" aria-label=${names[0]}><table class="ok-sources"><thead><tr>${names.map((name) => html`<th scope="col">${name}</th>`)}</tr></thead>
  <tbody>${rows.map(([name, ...cells]) => html`<tr><th scope="row">${name}</th>${cells.map((cell) => html`<td>${cell}</td>`)}</tr>`)}</tbody></table></div>`;
const compared = (comparison, sure) => [known(hasReading(comparison.previous) ? reading(comparison.previous) : null), known(hasReading(comparison.current) ? reading(comparison.current) : null), changeOf(comparison, "higher-good", sure)];

/**
 * @param {Element} place
 * @param {{ results: ReturnType<typeof import("./results-state.js").createResults>, spot: Element, ads: { href: string } | null }} o  `spot`: where the band keeps the period on a phone.  `ads`: the application of the ads, for whoever has it
 */
export function mountResults(place, { results, spot, ads: application }) {
  const ui = { filter: "", all: false, wrong: false, done: null };
  let sheet = null, question = null;
  const many = () => results.state().clients.length > 1;

  // ── The clients ───────────────────────────────────────────────────────────
  /** What changes under the hand stays where it was: the page keeps its height until the new figures come. */
  function open(id) {
    const body = place.querySelector(".ok-rs-body");
    if (body) body.style.minHeight = `${body.offsetHeight}px`;
    ui.all = ui.wrong = false;
    results.go({ client: id, source: null });
  }
  const wrongOfClient = (client) => rowsFor(results.state().wrong.rows ?? [], client, results.state().clients);
  /** The change of a figure of the ads: with the period before unanswered there is nothing to say of it here. */
  const adsChange = (comparison, lost, sentiment) => (lost ? nothing : changeOf(comparison, sentiment));
  /** What a row says of a client beside its name: its leads of the ads, how they have changed and what asks for a look. */
  function said(client) {
    const { groups } = client ? results.ads(client) : { groups: [] }, [first] = groups, wrong = wrongOfClient(client).length;
    // One percentage alone would be of one of them, and nobody would know of which.
    if (each && groups.length > 1) return html`<span class="ok-client-n ok-rs-each">${groups.filter((group) => hasReading(group.leads.current)).map((group, i) => html`${i ? ", " : ""}<span>${platform(group)} ${count(group.leads.current)}${group.uneven?.now ? ` (${F.only(dayOf(group.uneven.now.from), dayOf(group.uneven.now.to))})` : ""} ${adsChange(group.leads, group.lost || group.uneven)}</span>`)}${wrong ? html` · <span class="ok-rs-look">${R.toLook(wrong)}</span>` : nothing}</span>`;
    return html`${first && hasReading(first.leads.current) ? html`<span class="ok-client-n">${each ? F.leads(count(first.leads.current)) : `${count(first.leads.current)} leads`}${first.uneven?.now ? `, ${F.only(dayOf(first.uneven.now.from), dayOf(first.uneven.now.to))}` : ""}</span>` : nothing}${wrong ? html`<span class="ok-client-n ok-rs-look">${R.toLook(wrong)}</span>` : nothing}
      ${first ? html`<span class="ok-client-n is-change">${adsChange(first.leads, first.lost || first.uneven)}</span>` : nothing}`;
  }
  /** The headline counts all that has come in, and the list of clients only the ads: with both in sight, how much is of them. */
  function byAds({ kind, groups }) {
    const known = groups.filter((group) => !group.lost && !group.uneven && hasReading(group.leads.current) && hasReading(group.leads.previous));
    if (kind !== "ready" || !known.length || known.length < groups.length) return nothing;
    return html`<p>${F.whole(known.map((group) => `${groups.length > 1 ? `${platform(group)}: ` : ""}${F.ads(group.leads.current - group.leads.previous)}`).join("; "))}</p>`;
  }
  const platform = ({ source, currency }) => F.platform(source) ?? R.ads.of(currency);
  /** The days the figures really are of, when they are not the ones asked for. */
  const uneven = ({ uneven: days }) => (days ? html`<p class="ok-note">${days.now ? F.partial(dayOf(days.now.from), dayOf(days.now.to)) : F.partialBefore(dayOf(days.before.from), dayOf(days.before.to))}</p>` : nothing);
  const options = () => [...(results.state().wrong.kind === "absent" ? [] : [null]), ...matching(results.state().clients, ui.filter)];
  const filter = (again) => (results.state().clients.length > 4 ? html`<p class="ok-filter"><label><span class="ok-sr">${R.filter}</span><input type="search" .value=${ui.filter} maxlength=${FILTER_MAX} placeholder=${R.filter} autocomplete="off" spellcheck="false" @input=${(event) => { ui.filter = event.target.value; again(); }}></label></p>` : nothing);
  const rows = (choose) => html`<ul class="ok-rows">${repeat(options(), (client) => client?.id ?? ALL, (client) => {
    const id = client?.id ?? ALL, current = id === results.state().place.client;
    return html`<li class="ok-client" data-key=${id} ?data-open=${current}><a class="ok-row-main" href=${results.href({ client: id, source: null })} aria-current=${current ? "true" : nothing} @click=${(event) => { if (plain(event)) { event.preventDefault(); choose(id); } }}><b>${client?.name ?? R.all}</b>${said(client)}</a></li>`;
  })}</ul>${matching(results.state().clients, ui.filter).length ? nothing : html`<p class="ok-list-note" role="status">${R.noMatch}</p>`}`;
  const list = () => html`<section class="ok-list-area" aria-label=${R.client} @keydown=${walk}>${filter(draw)}${rows(open)}${results.may.ads ? html`<p class="ok-list-foot">${R.foot}</p>` : nothing}</section>`;
  // On the phone the same rows come from below, when the name is pressed. Which leads they are is said before the first
  // figure: the ones of the client that opens are those of the CRM.
  function change() {
    ui.filter = "";
    sheet = ask({ title: R.change, body: (close) => html`<div class="ok-rs-pick">${results.may.ads ? html`<p class="ok-list-note">${R.foot}</p>` : nothing}${filter(() => sheet.draw())}${rows((id) => { close(); open(id); })}</div>`, closed: () => { sheet = null; ui.filter = ""; } });
    document.querySelector(".ok-rs-pick .ok-client[data-open] a")?.focus();
  }

  // ── What is wrong now ─────────────────────────────────────────────────────
  function wrongRow(row, seen, whose) {
    const what = row.offer ? [{ ended: R.now.ended(row.until && dayOf(row.until)), undated: R.now.undated, unknown: R.now.validity }[row.offer]] : [row.value ?? R.unknown, ...(row.since ? [R.now.since(dayOf(row.since))] : [])];
    const running = row.offer && R.now.running(row.running);
    return html`<li class=${seen ? nothing : "ok-rs-paper"}><span><b>${together(row.name) ?? (row.offer ? R.now.offer : R.now.ad)}</b><small>${whose ? html`<span>${whose.id ? html`<a href=${results.href({ client: whose.id, source: null })} @click=${(event) => { if (plain(event)) { event.preventDefault(); open(whose.id); } }}>${whose.name}</a>` : whose.name}</span>` : nothing}${row.offer ? nothing : html`<span ?data-late=${row.verdict === "mal"}>${R.now.verdicts[row.verdict] ?? R.now.verdicts.sin_datos}</span>`}${what.map((text) => html`<span>${together(text)}</span>`)}</small>
      ${!row.offer ? nothing : row.ads.length ? html`<details><summary>${running}${icon("down")}</summary><ul>${row.ads.map((ad) => html`<li>${ad.href ? html`<a href=${ad.href} target="_blank" rel="noopener">${ad.name ?? R.now.ad}</a>` : ad.name ?? R.now.ad}</li>`)}</ul></details>` : html`<small>${running}</small>`}</span>
      ${row.href ? linkButton({ label: T.actions.openPlane, href: row.href, out: true }) : nothing}</li>`;
  }
  /** Two reads or more that did not answer are one notice, with one button, and not one in the place of each. */
  function silent(client) {
    // With a page of figures that failed, those of all are there in part, and the table says what it lacks.
    const { wrong } = results.state(), adsNow = client ? results.ads(client).kind : results.cut() ? "ready" : results.ads({}).kind;
    const downs = [client && results.may.report && results.report().kind === "down" && "report", wrong.kind === "down" && "now", adsNow === "down" && "ads"].filter(Boolean);
    return downs.length > 1 ? downs : [];
  }
  const silence = (downs) => (downs.length ? problemLine(R.silent(downs.map((id) => R.silence[id])), html`<button type="button" @click=${results.retry}>${T.retry}</button>`) : nothing);
  function wrongBlock(client, silent = []) {
    const { wrong, clients } = results.state(), own = wrongOfClient(client);
    if (silent.includes("now") || wrong.kind === "absent" || (wrong.kind === "ready" && !own.length && !wrong.lost.length && !wrong.more && !wrong.late)) return nothing;
    if (wrong.kind !== "ready") return block("now", R.now.name, wrong.kind === "loading" ? waiting : problemLine(R.now.down, html`<button type="button" @click=${results.retry}>${T.retry}</button>`));
    const few = ui.wrong || own.length <= FEW + 1 ? own.length : FEW;
    return block("now", R.now.name, html`${own.length ? html`<ul class="ok-todos ok-rs-wrong">${own.map((row, i) => wrongRow(row, i < few, client && isOf(row.item, client) ? null : clients.find((one) => isOf(row.item, one)) ?? (row.item.project?.name || row.item.project?.identifier ? { name: row.item.project.name || row.item.project.identifier } : null)))}</ul>` : wrong.lost.length < 2 ? quiet(R.now.none) : nothing}
      ${wrong.lost.map((part) => quiet(R.now.part[part]))}${few < own.length ? html`<button class="ok-older" type="button" @click=${() => { ui.wrong = true; draw(); place.querySelectorAll(".ok-rs-wrong > li")[FEW]?.querySelector("a, summary")?.focus(); }}>${R.cause.rest(own.length - few)}</button>` : nothing}${wrong.cut ? (wrong.again ? nothing : problemLine(R.now.cut, html`<button type="button" @click=${results.retry}>${T.retry}</button>`)) : wrong.more ? quiet(R.now.more) : nothing}`, own.length ? html`<span>${own.length}</span>` : nothing);
  }

  // ── The ads ───────────────────────────────────────────────────────────────
  /** For whoever has one client and so no «Todos»: the projects with figures that are not in their list. */
  const outside = () => (results.state().clients.length === 1 && results.may.ads ? results.others() : []);
  const again = html`<button type="button" @click=${results.retry}>${T.retry}</button>`;
  /** What is missing of the figures that are on screen, once for all of them. */
  const lacking = (lost) => (results.cut() ? problemLine(R.ads.cut, again) : lost ? problemLine(R.ads.lost, again) : nothing);
  /**
   * The table of Clientes, inside the panel. A client leads to its page, where the rest of its figures is; a project that is
   * not in the list has no page, so its row says all of them, one line for each currency or way of counting.
   */
  function adsTable(list) {
    const cols = T.clients.cols;
    const cells = ({ spend, leads, cpl, currency, lost, uneven: days }) => html`<span class="ok-client-n"><i>${cols.spend} </i>${known(hasReading(spend.current) ? money(spend.current, currency) : null)}</span><span class="ok-client-n is-leads"><i>${cols.leads} </i>${known(hasReading(leads.current) ? count(leads.current) : null)}<em aria-hidden="true"> leads</em></span>
      <span class="ok-client-n is-cpl"><i>${cols.cpl} </i>${known(hasReading(cpl.current) ? money(cpl.current, currency) : null)}<em aria-hidden="true"> ${T.clients.units.cpl}</em></span><span class="ok-client-n is-change"><i>${cols.change} </i>${adsChange(leads, lost || days)}</span>`;
    const rest = ({ impressions, ctr }) => [impressions && [R.ads.impressions, impressions, count], ctr && [R.ads.ctr, ctr, (n) => `${percent.format(n)} %`]].filter(Boolean).map(([name, { current }, write]) => `${name} ${hasReading(current) ? write(current) : "—"}`).join(" · ");
    const without = { loading: "\u00a0", empty: T.clients.noFigures };
    const line = (client) => {
      const { kind, groups } = results.ads(client);
      return (groups.length ? (client.id && !each ? groups.slice(0, 1) : groups) : [null]).map((group) => {
        const body = html`<b>${client.name}${each && groups.length > 1 ? html`<small> ${platform(group)}</small>` : nothing}</b>${group ? cells(group) : html`<span class="ok-client-next">${without[kind] ?? R.unknown}</span>`}`;
        return client.id ? html`<li class="ok-client"><a class="ok-row-main" href=${results.href({ client: client.id })} @click=${(event) => { if (plain(event)) { event.preventDefault(); open(client.id); } }}>${body}</a></li>`
          : html`<li class="ok-client ok-rs-outside"><span class="ok-row-main">${body}${group && rest(group) ? html`<span class="ok-client-next">${rest(group)}</span>` : nothing}</span></li>`;
      });
    };
    return html`<div class="ok-list-area" @keydown=${walk}><div class="ok-client-head" aria-hidden="true">${["client", "spend", "leads", "cpl", "change"].map((id) => html`<span>${cols[id]}</span>`)}</div>
      <ul class="ok-rows">${list.map(line)}</ul></div>`;
  }
  function outsideBlock() {
    const list = outside();
    return list.length ? block("outside", R.ads.outside[0], adsTable(list), html`<span>${R.ads.outside[1]}</span>`) : nothing;
  }
  function adsBlock(client, silent = []) {
    const { kind, groups } = results.ads(client), whole = [client, ...outside()].every((one) => !results.ads(one).lost);
    if (silent.includes("ads") || kind === "absent" || kind === "denied") return nothing;
    const gone = (group) => group.lost || Boolean(group.uneven);
    const href = application && `${application.href}${client.page ? `?cliente=${encodeURIComponent(client.page)}` : ""}`;
    const body = kind === "loading" ? waiting : kind === "more" ? quiet(R.ads.more) : !["ready", "empty"].includes(kind) ? problemLine(R.ads.down, again)
      : html`${lacking(!whole)}${kind === "empty" ? quiet(R.ads.none) : nothing}${each && new Set(groups.map((group) => group.source)).size > 1 ? quiet(F.apart) : nothing}${groups.map((group) => html`${groups.length > 1 ? html`<h4>${each ? platform(group) : R.ads.of(group.currency)}</h4>` : nothing}${uneven(group)}${figures([{ name: R.ads.leads, comparison: group.leads, write: count, lost: gone(group) },
        { name: R.ads.spend, comparison: group.spend, write: (n) => money(n, group.currency), sentiment: "neutral", lost: gone(group) }, { name: R.ads.cpl, comparison: group.cpl, write: (n) => money(n, group.currency), sentiment: "lower-good", lost: gone(group) },
        ...(group.impressions ? [{ name: R.ads.impressions, comparison: group.impressions, write: count, sentiment: "neutral", lost: gone(group) }] : []), ...(group.ctr ? [{ name: R.ads.ctr, comparison: group.ctr, write: (n) => `${percent.format(n)} %`, lost: gone(group) }] : [])])}`)}`;
    return block("ads", R.ads.name, body, html`<span>${R.ads.about}</span>${href ? html`<a href=${href} aria-label="${T.actions.open} ${R.ads.name}">${T.actions.open}</a>` : nothing}`);
  }

  // ── The report ────────────────────────────────────────────────────────────
  function causeBlock(segment, by, copy) {
    const all = causesOf(segment, by, R.rows), shown = ui.all ? all : all.slice(0, FEW), most = Math.max(1, ...all.map((row) => Math.abs(row.diff ?? 0))), sure = sureIn(segment), unsaid = each && sure !== true;
    return block("cause", R.cause.name, html`${unsaid && all.length ? quiet(F.causes) : nothing}${all.length ? html`<ul class="ok-rs-causes">${shown.map(({ label, comparison, diff }) => html`<li><b>${label}</b><small>${hasReading(comparison.current) ? R.cause.from(reading(comparison.current), hasReading(comparison.previous) ? reading(comparison.previous) : R.unknown.toLowerCase()) : R.unknown}</small>${bar(unsaid ? null : diff, most, sure ? diff > 0 : null)}
        <span class="ok-change" data-good=${diff && sure ? diff > 0 : nothing}>${unsaid ? nothing : diff === null ? "—" : signed(diff)}</span></li>`)}</ul>` : quiet(R.cause.none)}
      ${all.length > shown.length ? html`<button class="ok-older" type="button" @click=${() => { ui.all = true; draw(); }}>${R.cause.rest(all.length - shown.length)}</button>` : nothing}`,
      choices({ name: R.cause.name, list: Object.entries(R.cause.by), chosen: by, choose: (id) => { ui.all = false; results.go({ by: id }, { quiet: true }); } }), copy);
  }
  function whenBlock(segment, weekly, copy) {
    const { place: seen, hover: here } = results.state(), hover = copy ? null : here, { series } = segment, how = weekly && seen.series === "day" ? "week" : seen.series ?? "sum", parted = series && how === "sum" ? partedOf(series) : null;
    return block("when", R.when.name, html`${series ? chart({ series, how, unit: segment.unit, hover, onHover: results.hover, note: parted && R.when.parted(dayOf(parted)) }) : quiet(R.when.none)}${weekly && how !== "sum" ? quiet(R.when.weekly) : nothing}`,
      choices({ name: R.when.name, list: Object.entries(R.when.by), chosen: how, choose: (id) => results.go({ series: id === "sum" ? null : id }, { quiet: true }) }), copy);
  }
  /** Every figure the report brings, for whoever needs one of them: folded, because it is not what people come for. */
  function restOf(report, segments, segment, unavailable) {
    const { series } = segment, sources = report.sources ?? [], sure = sureIn(segment), detail = reportRows(segment, R.rows);
    const named = (source) => source.name ?? source.provider ?? R.rest.unnamed, made = (source) => (source.name && source.provider && source.provider !== source.name ? html` <span class="ok-rs-was">${source.provider}</span>` : nothing);
    const only = (source) => html`${sources.length > 1 ? html`<button type="button" @click=${() => results.go({ source: sourceKey(source) }, { quiet: true })}>${named(source)}</button>` : named(source)}${made(source)}`;
    const split = (name, first, rows) => (rows.length ? html`<h4>${name}</h4>${table([first, then, now, moved], rows.map((row) => [row.label, ...compared(row.comparison ?? {}, each ? sureOfRow(segment, row.comparison ?? {}) : sure)]))}` : nothing);
    const points = (list) => (list ?? []).map((point) => [nameOf(point), known(hasReading(point.metrics?.total) ? reading(point.metrics.total) : null)]);
    const { then, now, change: moved } = R.rest;
    return html`<details class="ok-block-of ok-rs-rest" data-block="rest"><summary><h3>${R.rest.name}</h3>${icon("down")}</summary>
      ${sources.length ? html`<h4>${R.rest.sources}</h4>${table([R.rest.source, then, now, moved], sources.flatMap((source) => (source.tables ?? []).filter((one) => one.unit === segment.unit).map((one) => [only(source), ...compared(totalOf(one), sureIn(one))])))}` : quiet(R.rest.noSource)}
      ${split(R.rest.brands, R.cause.by.brands, detail.brands)}${split(R.rest.detail, R.rest.row, detail.channels)}${detail.channels.length && segment.table.rows.some((row) => row.meta) ? quiet(R.rest.meta) : nothing}${split(R.rest.models, R.cause.by.models, detail.models)}
      ${series ? html`<div class="ok-rs-daily"><h4>${R.rest.values[series.granularity] ?? R.rest.values.day}</h4><div class="ok-rs-values">${table([then, R.unit(segment.unit)], points(series.previous))}${table([now, R.unit(segment.unit)], points(series.current))}</div></div>` : nothing}
      ${unavailable ? quiet(R.rest.noSalespeople) : nothing}</details>`;
  }

  /** One unit: what explains it, when it changed and every figure, that is folded on screen and open on paper. */
  const unitBlocks = (answer, segment, segments, copy = "") => html`${causeBlock(segment, results.state().place.by, copy)}${whenBlock(segment, answer.weekly, copy)}${restOf(answer.report, segments, segment, answer.unavailable)}`;
  /**
   * On screen one unit is looked at, and on paper there is nothing to press: the others go under it. The name of each one
   * is also only there, because on screen the buttons say it.
   */
  const unitName = (segment) => html`<h3 class="ok-rs-paper ok-rs-unit">${R.unit(segment.unit)}</h3>`;

  /** Until it is known whether something is wrong, what goes under it is not drawn: it would move. */
  const under = (blocks) => { const { wrong } = results.state(); return wrong.kind === "loading" && !wrong.late ? waiting : blocks(); };

  // ── The open client ───────────────────────────────────────────────────────
  const words = ({ kind, parts, platforms }) => (platforms ? F.says(platforms.map(([source, currency, moved]) => [platform({ source, currency }), moved])) : R.says[kind](parts));
  const says = (own, least = false) => html`<p class="ok-rs-verdict">${R.goes[own.kind] ? html`<b data-good=${own.kind === "good"}>${R.goes[own.kind]}</b>: ` : nothing}${least ? (R.goes[own.kind] ? `${F.least} ` : `${F.least[0].toUpperCase()}${F.least.slice(1)} `) : ""}${words(own)}</p>`;
  function missing(segments) {
    const [now, before] = ["current", "previous"].map((key) => gapOf(segments[0].series?.[key])), gap = now ?? before;
    if (gap?.from) return R.missing[now ? "some" : "before"](R.span(dayOf(gap.from), dayOf(gap.to)));
    return gap ? R.missing.loose(gap.count, gap.of) : segments.some((segment) => segment.status && segment.status !== "complete") ? R.missing.partial : null;
  }
  function clientBody(client) {
    const { place: seen, wrong } = results.state(), may = results.may, answer = may.report ? results.report() : null, report = answer?.report;
    const segments = answer?.kind === "ready" && !(each && apartOf(report, seen.source)) ? segmentsOf(report, seen.source).filter((segment) => segment?.table) : [], segment = segments.find((one) => one.unit === seen.unit) ?? segments[0];
    const source = seen.source === null ? null : report?.sources?.find((one) => sourceKey(one) === seen.source), own = results.ads(client), wide = wrong.kind === "absent", downs = silent(client);
    const alone = each && answer?.kind === "ready" && apartOf(report, seen.source);
    const { said, waiting: soon } = saidOf({ answer, segments, ads: own, each }), unread = answer?.kind === "ready" && !alone ? unreadOf(report, seen.source) : [];
    const least = segments.length > 0 && ["good", "bad", "mixed"].includes(said.kind) && segments.some((one) => sureIn(one) === "least");
    const why = segments.length && !least && ["good", "bad", "mixed"].includes(said.kind) ? whyOf(segments[0], R.rows) : null, lost = segments.length ? missing(segments) : null;
    const none = !answer || answer.kind === "loading" || downs.includes("report") ? null : answer.kind !== "ready" ? answer.kind : alone || segments.length || unread.length ? null : "none";
    return html`<div class="ok-rs-says">${alone ? html`<p class="ok-rs-verdict">${F.noTotal}</p>` : said ? says(said, least) : soon ? waiting : nothing}${why ? html`<p>${R.why(why)}</p>` : said && !segments.length ? html`<p>${R.byAds}</p>` : nothing}${each && segments.length ? byAds(own) : nothing}${lost ? html`<p class="ok-note">${lost}</p>` : nothing}${unread.length ? html`<p class="ok-note">${R.missing.unread(unread)}</p>` : nothing}
        ${none ? html`<p class="ok-note"><b>${R.report[none][0]}.</b> ${R.report[none][1]}${none === "down" ? html` <button type="button" @click=${results.retry}>${T.retry}</button>` : nothing}</p>` : nothing}${silence(downs)}</div>
      <div class="ok-blocks" ?data-wide=${wide}>${under(() => html`${wrongBlock(client, downs)}
        ${answer?.kind === "loading" ? block("crm", R.crm.name, waiting) : alone ? block("crm", R.crm.name, report.sources.map((one) => html`<h4>${one.name ?? one.provider ?? R.rest.unnamed}</h4>${figures((one.tables ?? []).filter((table) => table?.table).map((table) => ({ name: R.unit(table.unit), comparison: totalOf(table), write: reading, sure: sureIn(table) })))}
          <button class="ok-rs-link" type="button" @click=${() => results.go({ source: sourceKey(one) }, { quiet: true })}>${F.see}</button>`), html`<span>${F.bySource}</span>`) : segments.length ? block("crm", R.crm.name, figures(segments.map((one) => ({ name: R.unit(one.unit), comparison: totalOf(one), write: reading, sure: sureIn(one) }))),
          source ? html`<span>${R.rest.only(source.name ?? source.provider ?? R.rest.unnamed)}</span><button class="ok-rs-link" type="button" @click=${() => results.go({ source: null }, { quiet: true })}>${R.rest.everything}</button>` : html`<span>${R.crm.about}</span>`) : nothing}
        ${adsBlock(client, downs)}${outsideBlock()}
        ${segment ? html`${segments.length > 1 ? html`<div class="ok-rs-units">${choices({ name: R.units, list: segments.map((one) => [one.unit, R.unit(one.unit)]), chosen: segment.unit, choose: (unit) => results.go({ unit: unit === segments[0].unit ? null : unit }, { quiet: true }) })}${unitName(segment)}</div>` : nothing}
          ${unitBlocks(answer, segment, segments)}
          ${segments.filter((one) => one !== segment).map((one) => html`<div class="ok-rs-paper">${unitName(one)}${unitBlocks(answer, one, segments, `-${one.unit}`)}</div>`)}` : nothing}`)}
      </div><p class="ok-sr" role="status">${said ? `${client.name}. ${R.goes[said.kind] ?? ""} ${words(said)}` : ""}</p>`;
  }
  /** Every client together: what is wrong first, and then the same table as Clientes. */
  const mine = () => linkButton({ label: R.mine, href: PAGES.clients });
  function allBody() {
    const { clients, lacks } = results.state(), all = [...clients, ...results.others()], { kind } = results.ads({}), downs = silent(null);
    const list = !all.length ? kind === "loading" ? waiting : kind === "empty" ? quiet(R.ads.none) : problemLine(R.ads.down, again) : null;
    return html`<div class="ok-blocks">${lacks ? html`<div class="ok-block-of ok-rs-lacks">${lacks === "down" ? problemLine(R.empty.down[0] + ".", html`<button type="button" @click=${results.start}>${T.retry}</button>`) : html`${quiet(`${R.empty[lacks][0]}. ${R.empty[lacks][1]}`)}${lacks === "apart" ? mine() : nothing}`}</div>` : nothing}${downs.length ? html`<div class="ok-block-of ok-rs-lacks">${silence(downs)}</div>` : nothing}${under(() => html`${wrongBlock(null, downs)}${!all.length && (downs.includes("ads") || (lacks && kind === "empty")) ? nothing : block("ads", R.ads.name, list ?? html`${kind === "down" && !results.cut() ? (downs.length ? nothing : problemLine(R.ads.down, again)) : lacking(all.some((client) => results.ads(client).lost))}${adsTable(all)}${results.more() && !results.cut() ? quiet(R.ads.more) : nothing}`)}`)}</div>`;
  }
  function page() {
    const client = results.client(), { place: { dates } } = results.state(), before = results.before(), name = client?.name ?? R.all, fiche = client?.page ? clientPageOf(client.page, PAGES.clients) : null;
    const items = [...(fiche ? [{ id: "page", label: R.page, href: fiche }] : []), { id: "print", label: R.print, run: () => print() }], sends = phone.matches && Boolean(navigator.share);
    return html`<article class="ok-panel is-client is-results" aria-labelledby="ok-client-title">
      <header class="ok-client-top"><h2 class="ok-panel-title" id="ok-client-title" tabindex="-1">${phone.matches && many() ? html`<button type="button" class="ok-rs-switch" aria-haspopup="dialog" @click=${change}>${name}${icon("down")}<span class="ok-sr">. ${R.change}</span></button>` : name}</h2>
        ${phone.matches ? html`<button class="ok-btn is-quiet is-icon" type="button" aria-label=${sends ? R.share.send : R.share.copy} title=${sends ? R.share.send : R.share.copy} @click=${share}><svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14.5V3.5M8 7l4-4 4 4M8 10.5H5.5V20.5h13v-10H16"/></svg></button>` : button({ label: R.share.copy, click: share })}${menu({ title: T.more, items, trigger: { label: T.more, icon: "dots", only: true, variant: "quiet" } })}</header>
      <p class="ok-rs-dates">${R.dates(rangeOf(dates.from, dates.to), rangeOf(before.from, before.to))}</p>
      <div class="ok-rs-body">${client ? clientBody(client) : allBody()}</div></article>`;
  }

  // ── Sending it to somebody, and other dates ───────────────────────────────
  async function share() {
    const url = location.href;
    if (phone.matches && navigator.share) return navigator.share({ title: document.title, url }).catch(() => {});
    try { await navigator.clipboard.writeText(url); ui.done = { title: results.client()?.name ?? R.all }; draw(); }
    catch { ask({ title: R.share.title, text: R.share.text, body: () => html`<div class="ok-fill"><input type="text" readonly .value=${url} aria-label=${R.share.title} @focus=${(event) => event.target.select()}></div>` }); }
  }
  function choosePeriod() {
    const then = (close, run) => (event) => { if (!plain(event)) return; event.preventDefault(); close(); run(); };
    ask({ title: R.period, body: (close) => html`<ul class="ok-choices-list">${PERIODS.map((key) => { const { from, to } = results.datesOf(key);
      return html`<li><a href=${results.hrefOf(key)} aria-current=${key === results.period() ? "true" : nothing} @click=${then(close, () => results.choosePeriod(key))}>${R.periods[key]}<small>${rangeOf(from, to)}</small></a></li>`; })}
      <li><button type="button" aria-current=${results.period() === "other" ? "true" : nothing} @click=${then(close, askDates)}>${R.periods.other}</button></li></ul>` });
  }
  const periodButton = () => html`<button type="button" class="ok-rs-switch" aria-haspopup="dialog" @click=${choosePeriod}><span class="ok-sr">${R.period}: </span>${R.periods[results.period()]}${icon("down")}</button>`;
  function askDates() {
    const { dates, before } = results.state().place, form = { dates: { ...dates }, own: Boolean(before), before: { ...results.before() }, wrong: false };
    const pair = (name, range, shown = true) => html`<fieldset><legend class=${shown ? nothing : "ok-sr"}>${name}</legend><div class="ok-fill-pair">${["from", "to"].map((key) => html`<label><span>${R.other[key]}</span><input type="date" required .value=${range[key]} aria-invalid=${form.wrong ? "true" : nothing} @input=${(event) => { range[key] = event.target.value; form.wrong = false; question.draw(); }}></label>`)}</div></fieldset>`;
    const see = (event, close) => {
      event.preventDefault();
      if (!beforeOf(form.dates) || (form.own && !beforeOf(form.before))) { form.wrong = true; return question.draw(); }
      const usual = beforeOf(form.dates), own = form.own && (usual.from !== form.before.from || usual.to !== form.before.to);
      close();
      results.go({ dates: form.dates, before: own ? form.before : null });
    };
    question = ask({ title: R.other.title, body: (close) => html`<form class="ok-fill ok-rs-fill" novalidate @submit=${(event) => see(event, close)}>${pair(R.other.now, form.dates)}
      <fieldset><legend>${R.other.then}</legend>${[[false, R.other.same], [true, R.other.own]].map(([own, text]) => html`<label class="ok-pick"><input type="radio" name="ok-then" .checked=${form.own === own} @change=${() => { form.own = own; question.draw(); }}><span>${text}</span></label>`)}</fieldset>
      ${form.own ? pair(R.other.then, form.before, false) : nothing}${form.wrong ? problemLine(R.other.invalid) : nothing}${askEnd(close, button({ label: R.other.see, type: "submit", variant: "primary" }))}</form>` });
  }

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    const state = results.state(), ready = state.kind === "ready", side = ready && many() && !phone.matches;
    const way = { connect: () => linkButton({ label: R.connect, href: connectHref(state.connect ?? "/auth/plane/connect"), variant: "primary" }), down: () => button({ label: T.retry, click: results.start }), apart: mine, unknown: () => button({ label: R.change, click: () => results.go({ client: state.clients[0].id }) }) }[state.kind];
    render(html`<div class="ok-split is-results" ?data-side=${side}>${state.kind === "loading" ? html`<section class="ok-list-area" aria-busy="true">${loading()}</section>` : !ready ? html`<section class="ok-list-area">${empty(R.empty[state.kind], way?.() ?? nothing)}</section>` : html`${side ? list() : nothing}${page()}`}
      ${doneLine({ done: ui.done, name: R.share.copied, dismiss: () => { ui.done = null; draw(); } })}</div>`, place);
    render(ready && phone.matches ? periodButton() : nothing, spot);
    const body = place.querySelector(".ok-rs-body");
    if (body && !body.querySelector(".ok-block-wait")) body.style.minHeight = "";
    sheet?.draw();
  }
  results.subscribe(draw);
  onNarrow(draw);
  phone.addEventListener("change", draw);
  draw();
  return { askDates };
}
