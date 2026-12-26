// OikSys frame v1 · Piezas, drawn with lit-html: the path and the filters, the list by steps, the sheet to approve several
// seeing each one, the team, and the open piece, with the same panel as Inicio. What is read, remembered and allowed is
// decided before (pieces-model.js, pieces-state.js): here there are no requests, no permissions and no rules.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import T from "./es-work.js";
import P from "./es-pieces.js";
import { count, money } from "../../inicio-anuncios.js";
import { metricValue } from "../../display-numbers.js";
import { COLUMNS, onePeriod, performanceRows } from "./pieces-model.js";
import { askApprove, kindOf, markOf, moment, newerOf, newsOf } from "./piece-sheet.js";
import { needsOf, problemText, wayOut } from "./work-actions.js";
import { longDay, longMoment, shortDay, shortMoment } from "./work-dates.js";
import { ask, because, button, closeButton, doneLine, empty, facts, focusRow, icon, label, linkButton, loading, menu, onNarrow, plain, problemLine, reach, walk } from "./work-controls.js";
import { together } from "./together.js";
import { better } from "./better.js";
import B from "./es-better.js";

const t = T.home, a = T.actions, FIRST = 6, EVERY = { who: "0", project_id: "", kind: "all", from: "", to: "" };
const FUNNEL = html`<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>`;
const names = (people) => people.map((one) => one.name).join(", ");
const approvedOn = (iso) => { const when = shortMoment(iso); return P.approved(/^\d\d:/.test(when) ? "hoy" : /^\d/.test(when) ? `el ${when}` : when); };
const forDay = (day) => { const when = shortDay(day); return `Para ${/^(hoy|mañana|ayer)$/.test(when) ? when : `el ${when}`}`; };
/** When a piece is for, or since when it waits: what matters of each step. */
const whenOf = (row) => (row.step === "review" ? (row.since ? P.waits(moment(row.since)) : "") : row.step === "approved" ? (row.approvedAt ? approvedOn(row.approvedAt) : "") : row.late ? P.late(shortDay(row.due)) : row.due ? forDay(row.due) : row.dated ? P.undated : "");
const narrow = () => matchMedia("(max-width: 44.99rem)").matches;
const known = (value) => (value == null ? html`<span aria-hidden="true">—</span><span class="ok-sr">${P.performance.unknown}</span>` : value);

/** @param {{ pieces: object, sees: { studio: boolean, paid: boolean }, projects: () => object[] | null, alone: () => boolean, connect: (asked?: string | null) => string | null, who: () => string, link: Function }} o  `alone`: the account is in no project of Plane; `connect`: where to link it, with the address the server gave; `who`: who administers */
export function mountPieces(place, { pieces, sees, projects, alone, connect, who: administers, link }) {
  // What is only of this screen: which steps are unfolded, and what is being written or chosen.
  const ui = { whole: new Set(), writing: false, aside: new Set(), dates: null, wrong: false, lost: new Set() }, seen = { open: null, focus: null, sheet: false, scroll: 0 };
  let others = null;
  const set = (change) => { Object.assign(ui, change); draw(); };
  const open = (key, more = {}) => (event) => { if (plain(event)) { event.preventDefault(); pieces.go({ open: key, ...more }); } };

  // ── The path and the filters ──────────────────────────────────────────────
  // The tabs live outside the list. A person with only Paid Media has no tabs and keeps the inline filters.
  const tabs = document.querySelector(".ok-views"), trigger = document.createElement("span");
  trigger.className = "pz-trigger ok-slim";
  tabs?.append(trigger);
  const active = ({ filters: f, step }) => [f.who !== "0", f.project_id, f.kind !== "all", f.from, step].filter(Boolean).length;
  function path(groups, step) {
    const of = new Map(groups.map((group) => [group.key, group]));
    return html`<div class="pz-path" role="group" aria-label=${P.path}>${COLUMNS.filter((id) => of.has(id)).map((id) => { const { count: own } = of.get(id), some = own && own.bound !== "inView" && (own.n || own.bound === "exact");
      return html`<button type="button" aria-pressed=${String(step === id)} @click=${() => pieces.go({ step: step === id ? "" : id })}><span>${P.steps[id]}</span>${some ? html`<b>${own.n}${own.bound === "atLeast" ? html`<i aria-hidden="true">+</i><i class="ok-sr"> ${P.team.orMore}</i>` : nothing}</b>` : nothing}</button>`; })}</div>`;
  }
  /** The clients of the session, or the ones of the pieces while it has not brought them. The one of the address is always there. */
  function clients(state) {
    const own = projects(), all = own?.length ? own.map((one) => [one.id, one.name || one.identifier]) : [...state.clients].sort((x, y) => x[1].localeCompare(y[1], "es")), { project_id: chosen } = state.filters;
    return !chosen || all.some(([id]) => id.toLowerCase() === chosen) ? all : [...all, [chosen, state.clients.get(chosen) ?? P.linkedClient]];
  }
  function filters(state, compact = false) {
    const { filters: own, people } = state, mine = own.who === "1", all = clients(state), extra = (own.kind !== "all" ? 1 : 0) + (own.from ? 1 : 0), person = !["0", "1"].includes(own.who);
    const everyone = [...people].filter(([id]) => id !== pieces.me).sort((x, y) => x[1].localeCompare(y[1], "es"));
    if (person && !people.has(own.who)) everyone.push([own.who, P.someone]);
    const list = (name, value, options, change) => html`<select aria-label=${name} @change=${(event) => change(event.target.value)}>${options.map(([id, text]) => html`<option value=${id} .selected=${id === value}>${text}</option>`)}</select>`;
    const choose = (name, value, options, change) => (compact ? html`<label><span>${name}</span><span class="ok-select">${list(name, value, options, change)}</span></label>` : html`<label class="pz-choose" ?data-on=${value !== options[0][0]}><span class="ok-sr">${name}</span>${list(name, value, options, change)}${icon("down")}</label>`);
    const whose = [["0", P.everybody], ["1", P.me], ...everyone];
    return html`<div class="pz-filters" role="group" aria-label=${P.filters}>
      ${compact ? nothing : html`<button class="pz-mine" type="button" aria-pressed=${String(mine)} @click=${() => pieces.filter({ who: mine ? "0" : "1" })}>${P.mine}</button>`}
      ${sees.studio || compact || person ? choose(P.who, own.who, whose, (who) => pieces.filter({ who })) : nothing}
      ${choose(P.client, own.project_id, [["", P.clients], ...all], (project_id) => pieces.filter({ project_id }))}
      ${compact ? state.view !== "flow" ? nothing : choose(P.facts.step, state.step, [["", P.anyStep], ...pieces.groups().map(({ key }) => [key, P.steps[key]])], (step) => pieces.go({ step }))
        : html`<button class="pz-mine pz-others" type="button" aria-haspopup="dialog" aria-label=${P.others.open} ?data-on=${extra > 0} @click=${() => moreFilters()}>${FUNNEL}${extra ? html`<b>${extra}</b>` : nothing}</button>`}
    </div>`;
  }
  // The filters used now and then, each applied when it is chosen, with the list changing behind.
  function moreFilters(compact = false) {
    const o = P.others, body = (close) => {
      const { filters: own } = pieces.state(), period = pieces.period(), day = (name) => (event) => { const next = { from: own.from, to: own.to, ...ui.dates, [name]: event.target.value }, good = pieces.chooseDates(next); set({ dates: good ? null : next, wrong: !good }); };
      return html`<form class="ok-fill" @submit=${(event) => { event.preventDefault(); close(); }}>
        ${compact ? filters(pieces.state(), true) : nothing}
        ${sees.studio ? html`<fieldset><legend>${o.kind}</legend><div class="pz-kinds">${["all", "design", "video"].map((id) => html`<button type="button" aria-pressed=${String(own.kind === id)} @click=${() => pieces.filter({ kind: id })}>${P.kinds[id] ?? o.all}</button>`)}</div></fieldset>` : nothing}
        <label><span>${o.period[0]} ${pieces.state().view === "flow" ? html`<small>${o.period[1]}</small>` : nothing}</span><span class="ok-select"><select @change=${(event) => { set({ dates: null, wrong: false }); pieces.choosePeriod(event.target.value); }}>${Object.entries(o.periods).sort(([x], [y]) => (x === "own") - (y === "own") || x - y).map(([id, text]) => html`<option value=${id} .selected=${id === period}>${text}</option>`)}</select></span></label>
        ${period === "own" ? html`<div class="ok-fill-pair">${["from", "to"].map((name) => html`<label><span>${o[name]}</span><input type="date" .value=${ui.dates?.[name] ?? own[name]} @change=${day(name)} aria-invalid=${ui.wrong ? "true" : nothing} aria-describedby=${ui.wrong ? "pz-dates" : nothing}></label>`)}</div>` : nothing}
        ${ui.wrong ? problemLine(o.days, nothing, "pz-dates") : nothing}
        <div class="ok-fill-end">${compact && active(pieces.state()) ? clear() : nothing}${button({ label: o.done, type: "submit", variant: "primary" })}</div>
      </form>`;
    };
    others = ask({ title: compact ? P.filters : o.open, body, closed: () => { others = null; Object.assign(ui, { dates: null, wrong: false }); } });
  }

  // ── The list ──────────────────────────────────────────────────────────────
  // A picture whose address no longer answers leaves its place to the drawing of its kind, and the panel says it.
  const shows = (row) => Boolean(row.preview) && !ui.lost.has(row.preview.src), lost = (row) => () => set({ lost: new Set([...ui.lost, row.preview.src]) });
  const thumb = (row) => html`<span class="pz-thumb" aria-hidden="true">${shows(row) ? html`<img src=${row.preview.src} alt="" loading="lazy" decoding="async" @error=${lost(row)}>` : icon(row.kind === "video" ? "studio" : "piece")}</span>`;
  const alert = (row) => [P.asked, P.phases.needs_information, P.phases.needs_attention].includes(row.said);
  function rowOf(row, chosen) {
    const state = pieces.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), when = whenOf(row), who = names(row.people) || (row.assigned ? P.unassigned : "");
    return html`<li class="ok-row" data-key=${row.key} ?data-open=${chosen} ?data-busy=${busy}>
      ${thumb(row)}
      <a class="ok-row-main" href=${pieces.href({ open: row.key })} aria-current=${chosen ? "true" : nothing} @click=${open(chosen ? null : row.key)}>
        <b>${together(row.title)}</b>
        <span class="ok-row-context"><span>${row.client.name}</span>${who ? html`<span>${who}</span>` : nothing}</span>
        <span class="pz-when">${row.news.length ? markOf(row) : row.said ? html`<span ?data-warn=${alert(row)}>${row.said}</span>` : nothing}${row.late && row.step === "review" ? html`<span data-late>${P.late(shortDay(row.due))}</span>` : nothing}${when ? html`<span ?data-late=${row.late && row.step !== "review"}>${when}</span>` : nothing}</span>
      </a>
      <span class="ok-row-do">${row.actions.includes("approve") ? button({ label: a.review, click: () => pieces.go({ open: row.key }) }) : row.step === "approved" && row.href ? linkButton({ label: a.open, href: row.href, out: true }) : nothing}</span>
      ${problem && !chosen ? problemOf(row, problem) : nothing}
    </li>`;
  }
  function problemOf(row, problem) {
    const way = wayOut(problem), again = pieces.state().sheet && !pieces.state().open ? null : () => pieces.act(problem.action, row.key, problem.input);
    return problemLine(problemText(problem), way === "retry" && again ? html`<button type="button" @click=${again}>${T.retry}</button>` : way === "check" ? html`<button type="button" @click=${() => pieces.check(row.key)}>${a.check}</button>` : nothing);
  }
  /**
   * A piece as what it is, a picture: whole, with its name under it and what is to be known before deciding. The steps
   * where there is something to see are pictures; the rest are lines, as always.
   */
  function cardOf(row, chosen) {
    const state = pieces.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), who = names(row.people) || (row.assigned ? P.unassigned : ""), when = whenOf(row);
    return html`<li class="ok-row pz-tile" title=${who || nothing} data-key=${row.key} ?data-open=${chosen} ?data-busy=${busy}>
      <span class="pz-tile-shot" aria-hidden="true">${shows(row) ? html`<img src=${row.preview.src} alt="" loading="lazy" decoding="async" width=${row.preview.width ?? nothing} height=${row.preview.height ?? nothing} @error=${lost(row)}>` : icon(row.kind === "video" ? "studio" : "piece")}</span>
      <a class="ok-row-main" href=${pieces.href({ open: row.key })} aria-current=${chosen ? "true" : nothing} @click=${open(chosen ? null : row.key)}>
        ${row.news.length ? markOf(row) : nothing}
        <b>${together(row.title)}</b>
        <span class="ok-row-context"><span>${row.client.name}</span></span>
        <span class="pz-when">${row.said && !row.news.length ? html`<span ?data-warn=${alert(row)}>${row.said}</span>` : nothing}${when ? html`<span ?data-late=${row.late}>${when}</span>` : nothing}</span>
      </a>
      ${problem && !chosen ? problemOf(row, problem) : nothing}
    </li>`;
  }
  const LOOK = "ok:pieces-look";
  let look = "pictures";
  try { look = localStorage.getItem(LOOK) === "list" ? "list" : "pictures"; } catch { /* private mode */ }
  const looks = (id) => { look = id; try { localStorage.setItem(LOOK, id); } catch { /* private mode */ } draw(); };
  const chooseLook = () => html`<span class="pz-look" role="group" aria-label=${B.pieces.look}>${["pictures", "list"].map((id) => html`<button type="button" aria-pressed=${String(look === id)} @click=${() => looks(id)}>${B.pieces[id]}</button>`)}</span>`;
  function groupOf(group, state) {
    const { key, rows } = group, whole = state.step === key || ui.whole.has(key), shown = whole ? rows : rows.slice(0, FIRST), rest = rows.length - shown.length, { more } = state;
    const failed = more?.step === key && more.failed, notes = [group.count?.bound === "inView" && P.partial, key === "approved" && state.filters.kind !== "all" && P.kindNote].filter(Boolean);
    const seeing = better("pieces") && rows.some(shows), tiles = seeing && look === "pictures" && ["review", "approved"].includes(key);
    return html`<section aria-labelledby="ok-g-${key}"><h2 class="ok-group" id="ok-g-${key}">${P.steps[key]} ${group.count ? html`<span>${group.count.bound === "atLeast" && !group.count.n ? P.count.none : P.count[group.count.bound](group.count.n)}</span>` : nothing}${better("pieces") && key === pieces.groups().find((one) => ["review", "approved"].includes(one.key) && one.rows.some(shows))?.key ? chooseLook() : nothing}</h2>
      ${notes.map((note) => html`<p class="ok-list-note">${note}</p>`)}
      ${group.state === "down" ? html`<p class="ok-problem is-list" role="alert"><span>${P.down.step(P.steps[key])}</span><button type="button" @click=${pieces.retry}>${T.retry}</button></p>`
        : rows.length ? html`<ul class="ok-rows ${tiles ? "is-tiles" : ""}">${repeat(shown, (row) => row.key, (row) => (tiles ? cardOf : rowOf)(row, row.key === state.open))}</ul>` : nothing}
      ${rest > 0 ? html`<button class="ok-older" type="button" @click=${() => set({ whole: new Set([...ui.whole, key]) })}>${P.more(rest)}</button>`
        : group.more ? html`<button class="ok-older" type="button" ?disabled=${Boolean(more?.loading)} @click=${() => { ui.whole.add(key); pieces.more(key); }}>${P.next}</button>` : nothing}
      ${failed ? html`<p class="ok-problem is-list" role="alert"><span>${P.down.more}</span></p>` : nothing}
    </section>`;
  }
  const clear = () => button({ label: P.clear, click: () => pieces.go({ filters: { ...EVERY }, step: "" }) });
  const named = ([title, text]) => [title, text.replace("{who}", () => administers())];
  function stopped({ kind, connect: asked }) {
    const way = kind === "link" ? connect(asked) : null;
    if (kind === "link") return empty(way ? P.link : named(P.linkAsk), way ? linkButton({ label: P.connect, href: way, variant: "primary" }) : nothing);
    return empty(kind === "denied" ? named(P.denied) : P.down.studio, kind === "denied" ? nothing : button({ label: T.retry, click: pieces.retry }));
  }
  // The filters stay where they were also when nothing could be read with them: they may be the reason.
  const tools = (state, before = nothing) => html`<div class="pz-tools">${before}${filters(state)}</div>
      ${active({ ...state, step: "" }) && pieces.astray() !== "filtered" ? html`<p class="pz-clear"><button type="button" @click=${() => pieces.go({ filters: { ...EVERY } })}>${P.clear}</button></p>` : nothing}`;
  /** The open piece that is in none of the lists: what is known of it, and what can be done. */
  function astray(state) {
    const why = pieces.astray(), way = (label_, click) => html`<button type="button" @click=${click}>${label_}</button>`;
    if (!why) return nothing;
    return html`<p class="ok-problem is-list" role="status"><span>${P.astray[why]}</span>${why === "looking" ? nothing : html`
      ${why === "filtered" ? way(P.clear, () => pieces.go({ filters: { ...EVERY }, step: "", open: state.open }, { replace: true })) : why === "unread" ? way(P.astray.again, pieces.search) : nothing}
      ${way(T.close, () => pieces.go({ open: null }, { replace: true }))}`}</p>`;
  }
  /** Which days the reviews and the approvals are of: without saying it, one of last month looks lost. */
  function span(state, groups) {
    const { from, to } = state.filters, about = state.step || (groups.length === 1 ? groups[0].key : groups.some(({ key }) => key === "approved") ? "flow" : "review");
    return P.span[about] ? html`<p class="ok-list-note pz-span">${P.span[about](from ? P.span.dates(shortDay(from), shortDay(to)) : "")} <button type="button" @click=${() => moreFilters(narrow())}>${P.span.change}</button></p>` : nothing;
  }
  function flow(state) {
    const { flow: own, step } = state, groups = pieces.groups(), chosen = own.chosen, some = groups.some((group) => group.rows.length || group.state === "down" || group.more), shown = groups.filter((group) => (step ? group.key === step : group.rows.length || group.state === "down" || group.more));
    if (own.kind === "loading") return html`<section class="ok-list-area" aria-label=${P.title} aria-busy="true"><div class="pz-tools" aria-hidden="true"></div>${loading()}</section>`;
    if (own.kind !== "ready") return html`<section class="ok-list-area" aria-label=${P.title}>${own.kind === "down" && chosen ? tools(state) : nothing}${stopped(own)}</section>`;
    const nothingIn = step && shown[0] && !shown[0].rows.length && shown[0].state !== "down" && !shown[0].more;
    return html`<section class="ok-list-area" aria-label=${P.title} aria-busy=${String(Boolean(own.waiting))} ?data-waiting=${own.waiting} @keydown=${walk}>
      ${astray(state)}
      ${tools(state, sees.studio ? path(groups, step) : nothing)}
      ${!some ? empty(chosen ? P.empty.filtered : alone() ? P.noProjects : sees.studio ? P.empty.flow : P.empty.approved) : nothingIn ? empty(P.empty.step(step), chosen ? nothing : button({ label: P.whole, click: () => pieces.go({ step: "" }) })) : repeat(shown, (group) => group.key, (group) => groupOf(group, state))}
      ${span(state, groups)}
      ${sees.studio ? html`<div class="ok-list-foot">${groups.some((group) => group.rows.some((row) => shows(row))) ? because("preview", P.thumbs, T.needs.preview) : nothing}
        <a href=${pieces.href({ view: "performance", step: "", open: null })} @click=${open(null, { view: "performance", step: "" })}>${P.performance.name}</a></div>` : nothing}
    </section>`;
  }

  // ── Approving several, seeing each one ────────────────────────────────────
  function sheet(state) {
    const s = P.sheet, rows = pieces.forSheet(), able = pieces.approvable().length, calm = pieces.calm().length, { marked, busy, more } = state, own = pieces.groups().find((group) => group.key === "review"), working = rows.some((row) => busy.has(row.key)), unsure = rows.filter((row) => state.problems.get(row.key)?.kind === "unknown"), skipped = pieces.waiting().length - rows.length, all = marked.size > 0 && marked.size >= Math.min(calm, pieces.most);
    const back = () => pieces.go({ sheet: false });
    return html`<section class="ok-list-area pz-sheet" aria-labelledby="pz-sheet-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented && !state.open) back(); }}>
      <header class="pz-sheet-top"><h2 class="ok-panel-title" id="pz-sheet-title" tabindex="-1">${P.many}</h2><p>${s.text}${able > pieces.most ? ` ${s.limit}` : nothing}</p>
        ${unsure.length ? problemLine(s.unsure(unsure.length), html`<button type="button" ?disabled=${working} @click=${() => pieces.check(unsure[0].key)}>${a.check}</button>`) : nothing}
        ${calm ? html`<button class="ok-older" type="button" ?disabled=${working} @click=${pieces.markAll}>${all ? s.none : calm < able ? s.calm : s.all}</button>` : nothing}</header>
      ${own?.state === "down" ? empty([P.down.step(P.steps.review), ""], button({ label: T.retry, click: pieces.retry })) : !rows.length ? empty(own?.more ? P.empty.sheetSoFar : P.empty.sheet, button({ label: P.back, click: back })) : html`<ul class="pz-cards">${repeat(rows, (row) => row.key, (row) => { const on = marked.has(row.key), problem = state.problems.get(row.key), waits = busy.has(row.key), may = row.actions.includes("approve");
        return html`<li class="pz-card" data-key=${row.key} ?data-on=${on} ?data-busy=${waits} ?data-open=${state.open === row.key}>
          <label><span class="pz-shot">${shows(row) ? html`<img @error=${lost(row)} src=${row.preview.src} width=${row.preview.width ?? nothing} height=${row.preview.height ?? nothing} alt=${row.title}>` : icon("piece")}</span>
            <span class="pz-pick"><input type="checkbox" .checked=${on} ?disabled=${waits || !may || unsure.includes(row) || (!on && marked.size >= pieces.most)} aria-label="${s.pick}: ${row.title}" @change=${() => pieces.mark(row.key)}><span aria-hidden="true">${s.pick}</span></span></label>
          <div><a class="ok-row-main" href=${pieces.href({ open: row.key })} @click=${open(row.key)}><b>${together(row.title)}</b><span class="ok-row-context"><span>${row.client.name}</span>${row.format ? html`<span>${together(row.format)}</span>` : nothing}</span></a></div>
          ${newsOf(row)}${problem ? problemOf(row, problem) : nothing}</li>`; })}</ul>`}
      ${own?.more ? html`<button class="ok-older" type="button" ?disabled=${Boolean(more?.loading)} @click=${() => pieces.more("review")}>${P.next}</button>` : nothing}
      ${more?.step === "review" && more.failed ? html`<p class="ok-problem is-list" role="alert"><span>${P.down.more}</span></p>` : nothing}
      ${skipped > 0 && rows.length ? html`<p class="ok-list-note">${s.skipped(skipped)}</p>` : nothing}
      ${rows.length ? html`<div class="pz-bar">${button({ label: T.cancel, click: back })}${button({ label: marked.size ? s.approve(marked.size) : s.nothing, variant: "primary", disabled: working || !marked.size, click: pieces.approveMarked })}</div>` : nothing}
    </section>`;
  }

  // ── The team, and how the pieces went ─────────────────────────────────────
  function team({ team: own, flow: read }) {
    const failed = own.kind !== "ready" && !["loading", "ready"].includes(read.kind) && !(read.kind === "down" && read.chosen), m = P.team, area = (body) => html`<section class="ok-list-area" aria-label=${P.views.team} aria-busy=${String(own.kind === "loading" && !failed)} @keydown=${walk}>${body}</section>`;
    // The first read is the one of the list: without it there is no team either, for the same reason, unless it was one of its filters.
    if (failed) return area(stopped(read));
    if (own.kind === "loading") return area(loading());
    if (own.kind !== "ready") return area(own.kind === "empty" ? empty(P.empty.team) : empty(own.denied ? named(P.denied) : m.down, own.denied ? nothing : button({ label: T.retry, click: pieces.retryTeam })));
    const figure = (id, n, less) => html`<span class="pz-n is-${id}" ?data-late=${id === "late" && n > 0} ?data-none=${!n} ?data-null=${n == null}><em>${known(n == null ? null : count(n))}${n != null && less ? html`<i aria-hidden="true">+</i><i class="ok-sr"> ${m.orMore}</i>` : nothing}</em><i> ${n == null ? m.cols[id] : m.said[id](n).replace(/^\S+ /, "")}</i></span>`;
    const line = (one, partial = {}) => html`<b>${one.name}</b>${figure("open", one.open, partial.open)}${figure("late", one.late, partial.open)}${figure("review", one.review, partial.review)}`;
    const notes = [...["open", "review"].filter((id) => own.missing[id]).map((id) => m.missing[id]), ...(own.partial.open || own.partial.review ? [m.partial] : [])];
    return area(html`${notes.map((note) => html`<p class="ok-list-note">${note}</p>`)}
      <div class="pz-head" aria-hidden="true">${["person", "open", "late", "review"].map((id) => html`<span>${m.cols[id]}</span>`)}</div>
      <ul class="ok-rows" aria-label=${m.about}>${own.people.map((one) => { const who = one.id?.toLowerCase(), place_ = { view: "flow", step: "", filters: { ...EVERY, who } };
        return html`<li class="pz-person">${who ? html`<a class="ok-row-main" href=${pieces.href({ ...place_, open: null })} @click=${open(null, place_)}>${line({ ...one, name: one.name ?? m.nameless })}</a>` : html`<div class="ok-row-main">${line({ ...one, name: one.name ?? m.nameless })}</div>`}</li>`; })}
        ${own.unassigned ? html`<li class="pz-person"><div class="ok-row-main">${line({ name: m.unassigned, ...own.unassigned, review: own.unassigned.review || null })}</div></li>` : nothing}</ul>
      <div class="ok-list-foot"><span>${[["open", own.totals.open], ["late", own.totals.late], ["review", own.totals.review]].filter(([, n]) => n != null).map(([id, n]) => m.said[id](n)).join(", ")}</span></div>`);
  }
  function performance(state) {
    const { performance: own } = state;
    const f = P.performance, cols = ["spend", "impressions", "ctr", "leads", "cpl"], rows = own.items ? performanceRows(own.items, { link, words: P }) : [], period = onePeriod(rows), days = ({ from, to }) => f.period(shortDay(from), shortDay(to)), chosen = active({ ...state, step: "" }) > 0;
    const value = (row, id) => (row[id] == null ? null : id === "ctr" ? metricValue(id, row[id]) : ["leads", "impressions"].includes(id) ? count(row[id]) : money(row[id], row.currency));
    const inside = (row) => html`<b>${together(row.title)}${row.href ? icon("out") : nothing}</b><span class="pz-n is-client">${[row.client, row.advert, !period && row.period && days(row.period)].filter(Boolean).join(". ")}</span>${cols.map((id) => html`<span class="pz-n is-${id}"><i>${f.cols[id]} </i><em>${known(value(row, id))}</em></span>`)}<span class="pz-n is-verdict" data-verdict=${row.verdict}>${f.verdicts[row.verdict]}</span>`;
    return html`<section class="ok-list-area" aria-labelledby="pz-how" aria-busy=${String(own.kind === "loading")} @keydown=${walk}>
      <header class="pz-sheet-top"><h2 class="ok-panel-title" id="pz-how" tabindex="-1">${f.name}</h2><p>${f.about}${period ? `. ${days(period)}` : ""}.</p></header>
      ${["denied", "link"].includes(own.kind) ? nothing : tools(state)}
      ${own.kind === "loading" ? loading() : own.kind !== "ready" ? stopped(own) : !rows.length ? empty(chosen ? P.empty.performanceFiltered : P.empty.performance) : html`
        <div class="pz-head is-performance" aria-hidden="true">${["name", "client", ...cols, "verdict"].map((id) => html`<span>${id === "client" ? P.client : f.cols[id]}</span>`)}</div>
        <ul class="ok-rows">${repeat(rows, (row) => row.key, (row) => html`<li class="pz-person is-performance">${row.href ? html`<a class="ok-row-main" href=${row.href} target="_blank" rel="noopener">${inside(row)}</a>` : html`<div class="ok-row-main">${inside(row)}</div>`}</li>`)}</ul>
        ${own.cursor ? html`<button class="ok-older" type="button" @click=${pieces.morePerformance}>${P.next}</button>` : nothing}
        ${own.failed ? html`<p class="ok-problem is-list" role="alert"><span>${P.down.more}</span></p>` : nothing}`}
    </section>`;
  }

  // ── The open piece: the panel of Inicio ───────────────────────────────────
  function changes(row) {
    const text = pieces.draftOf(row.key), send = (event) => { event.preventDefault(); if (text.trim()) pieces.act("changes", row.key, { text: text.trim() }); else event.currentTarget.querySelector("textarea").focus(); };
    return html`<form class="ok-fill ok-writes-in" @submit=${send}>
      <label><span>${t.draft}</span><textarea rows="4" maxlength="2000" .value=${text} @input=${(event) => pieces.draft(row.key, event.target.value)}></textarea></label>
      <p class="ok-fill-note">${t.draftHint}</p>
      <div class="ok-fill-end">${button({ label: T.cancel, click: () => { if (better("write")) ui.aside.add(row.key); else pieces.draft(row.key, ""); set({ writing: false }); } })}${button({ label: a.changes, type: "submit", variant: "primary", needs: needsOf("changes", row), disabled: pieces.state().busy.has(row.key) || pieces.state().problems.get(row.key)?.kind === "unknown" })}</div>
    </form>`;
  }
  function panel(row, newer) {
    const state = pieces.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), has = (id) => row.actions.includes(id), close = () => pieces.go({ open: null }), refused = Boolean(newer) || ["denied", "author", "unknown"].includes(problem?.kind);
    const all = row.step === "review" ? pieces.waiting() : [], at = all.findIndex((one) => one.key === row.key), beside = (step) => all[at + step] && (() => pieces.go({ open: all[at + step].key }, { replace: true }));
    const approve = () => askApprove(row, () => pieces.act("approve", row.key));
    const write = () => { ui.aside.delete(row.key); set({ writing: true }); reach(place.querySelector(".ok-fill textarea")); };
    const plane = has("openPlane") && row.href, alone = !has("approve");
    return html`<article class="ok-panel" aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${icon("piece")}${kindOf(row)}</p>
        ${all.length > 1 ? html`<span class="pz-turn"><span>${P.place(at + 1, all.length)}</span>${button({ label: P.prev, icon: "back", only: true, variant: "quiet", disabled: !beside(-1), click: beside(-1) || undefined })}${button({ label: P.following, icon: "forward", only: true, variant: "quiet", disabled: !beside(1), click: beside(1) || undefined })}</span>` : nothing}
        ${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1">${together(row.title)}</h2>
      ${newerOf(newer?.n, () => pieces.newest(newer.key))}
      ${newsOf(row)}
      ${has("approve") || plane || row.undo ? html`<div class="ok-panel-do">
        ${has("approve") ? button({ label: a.approve, variant: ui.writing ? undefined : "primary", disabled: busy || refused, click: approve }) : nothing}
        ${has("changes") && !ui.writing ? button({ label: a.changes, needs: needsOf("changes", row), disabled: busy || refused, click: write }) : nothing}
        ${plane && alone ? linkButton({ label: a.openPlane, href: row.href, out: true, variant: row.step === "approved" ? "primary" : undefined }) : plane ? menu({ title: T.more, items: [{ id: "plane", label: a.openPlane, icon: "out", href: row.href, out: true }], trigger: { label: T.more, icon: "dots", only: true } }) : nothing}
        ${row.undo ? button({ label: P.undo, needs: "undo", disabled: state.busy.has(row.undo.id), click: () => pieces.undo([row.undo.id], row.title) }) : nothing}
      </div>` : nothing}
      ${problem ? problemOf(row, problem) : nothing}
      ${row.blocked && row.blocked !== problem?.kind ? html`<p class="ok-note">${t.notMine[row.blocked] ?? t.notMine.author}</p>` : nothing}
      ${row.undo ? html`<p class="ok-fill-note">${P.until(moment(row.undo.until))}</p>` : nothing}
      ${ui.writing && has("changes") ? changes(row) : nothing}
      ${row.asked ? html`<blockquote class="ok-said-text">${row.asked.text}<footer>${[row.asked.by, row.asked.at && longMoment(row.asked.at)].filter(Boolean).join(", ")}</footer></blockquote>` : nothing}
      ${row.preview && !shows(row) ? html`<p class="ok-note">${P.noImage}</p>` : row.preview ? html`<figure class="ok-shot"><img @error=${lost(row)} src=${row.preview.src} width=${row.preview.width ?? nothing} height=${row.preview.height ?? nothing} ?data-wide=${row.preview.width > row.preview.height} alt=${row.title}><figcaption><span>${together(row.format)}</span><details><summary>${label("preview", t.preview)}</summary><p>${T.needs.preview}</p></details></figcaption></figure>` : nothing}
      ${row.body ? html`<p class="ok-panel-text">${row.body}</p>` : nothing}
      ${facts([[t.facts.client, row.client.name], [P.facts.step, [P.steps[row.step], row.said].filter(Boolean).join(". ")], [t.facts.due, row.due ? (row.late ? t.late(longDay(row.due)) : longDay(row.due)) : row.dated && row.step !== "review" ? P.undated : "", row.late],
        [row.step === "review" && row.author ? t.facts.author : t.facts.who, row.step === "review" && row.author ? row.author : names(row.people) || (row.assigned ? P.unassigned : "")], [P.facts.reviewers, names(row.reviewers)],
        [t.facts.since, row.step === "review" && row.since && longMoment(row.since)], [P.facts.approved, row.approvedAt && [longMoment(row.approvedAt), row.approvedBy].filter(Boolean).join(", ")], [P.facts.kind, row.kind && P.kinds[row.kind]], [t.facts.format, !shows(row) && row.format],
        [P.facts.delivery, row.delivery && row.delivery !== row.href && html`<a class="pz-link" href=${row.delivery} target="_blank" rel="noopener">${P.seeDelivery}${icon("out")}</a>`]])}
    </article>`;
  }

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    const state = pieces.state(), { view, focus, done } = state, { row, newer } = view === "flow" ? pieces.shown() : { row: null }, sheet_ = state.sheet && state.flow.kind === "ready";
    const key = row?.key ?? null, opened = key !== seen.open, turned = sheet_ !== seen.sheet;
    // What was put aside with «Cancelar» stays written, and its form stays closed until it is asked for.
    if (opened) ui.writing = Boolean(row && pieces.draftOf(row.key)) && !ui.aside.has(row.key);
    const asked = done && done.many;
    if (tabs) render(view !== "team" && !state.sheet && (view === "performance" ? !["denied", "link"].includes(state.performance.kind) : state.flow.kind === "ready" || (state.flow.kind === "down" && state.flow.chosen))
      ? button({ label: P.filter(active(view === "flow" ? state : { ...state, step: "" })), popup: "dialog", click: () => moreFilters(true) }) : nothing, trigger);
    render(html`<div class="ok-split is-pieces" ?data-side=${Boolean(key)}>
      ${view === "team" ? team(state) : view === "performance" ? performance(state) : sheet_ ? sheet(state) : flow(state)}
      ${keyed(key, row ? panel(row, newer) : nothing)}
      ${doneLine({ done: asked ? { ...done, title: [P.sheet.did(done.many), done.left ? P.sheet.failed(done.left) : ""].filter(Boolean).join(". ") } : done, name: done && (asked && done.many > 1 ? P.manyDone : done.action === "undo" ? P.undone : a.did[done.action]), undo: done?.undo?.length && !done.undo.some((id) => state.busy.has(id)) ? () => pieces.undo() : undefined, dismiss: pieces.dismiss, left: pieces.left() == null ? "" : t.left(pieces.left()) })}
    </div>`, place);
    others?.draw();
    // The focus: to what has just opened; when it closes, or something is done, to a row, or to the title when none is left.
    if (opened && key) { place.querySelector(".ok-panel-title[id='ok-panel-title']")?.focus({ preventScroll: true }); if (narrow()) scrollTo(0, 0); }
    else if (turned && sheet_ && !key) { place.querySelector("#pz-sheet-title")?.focus({ preventScroll: true }); scrollTo(0, 0); }
    if (focus !== seen.focus && focus && !key) focusRow(focus.key);
    Object.assign(seen, { open: key, focus, sheet: sheet_ });
  }
  pieces.subscribe(draw);
  onNarrow(draw);
  // On paper, all that has been read.
  addEventListener("beforeprint", () => set({ whole: new Set(COLUMNS) }));
  draw();
  return draw;
}
