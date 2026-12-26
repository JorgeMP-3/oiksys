// OikSys frame v1 · Plan. One link per campaign. The same row becomes a list item when the panel takes its space.
import { html, nothing, render } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { ask, askEnd, because, button, closeButton, empty, facts, focusRow, icon, label, linkButton, loading, plain, walk } from "./work-controls.js";
import { alerts, count, currentMonth, decision, monthLabel, monthName, NO_BRAND, shiftMonth, shortDate } from "../../planner-model.js";
import { formatMoney } from "../../dinero.js";
import { before, byClient, byStanding, byTask, calledInPlane, carriedOf, choicesOf, countsOf, figuresOf, find, nameOf, narrowed, SHOWS, standing, STEPS, steps, tasksOf } from "./plan-model.js";
import { connectHref } from "./plane-link.js";
import T from "./es-work.js";
import t from "./es-plan.js";
import { together } from "./together.js";
import { better } from "./better.js";
import B from "./es-better.js";

const phone = matchMedia("(max-width: 44.99rem)");
const monthText = (month) => monthLabel(month) + " " + month.slice(0, 4);
const numbered = (n, partial) => partial ? t.least(count(n)) : count(n);
const due = (row) => row.due_date ? shortDate(row.due_date) : t.undated;
const explain = () => ask({ title: T.needs.title, text: t.missing, body: () => nothing });
const simulated = (name) => because(true, name, t.needs);
const leads = (row) => row.results?.length === 1 && row.results[0].leads != null ? t.leads(count(row.results[0].leads)) : row.results?.length ? t.results.title : t.noFigures;
function stepText(row, { id, state }, full = false) {
  if (id === "offer") {
    const day = shortDate(row.offer?.valid_until);
    if (state === "expired") return t.state.expired(day);
    if (day && state === "available") return t.state.until(day);
  }
  if (state === "running") return (full ? t.state.running : t.state.runningShort)(row.ads.active);
  if (id === "piece" && state === "unknown") return calledInPlane(row) ?? t.state.group[row.state?.group] ?? t.state.piece.unknown;
  return t.state[id][state] ?? t.state[id].unknown;
}

// The facts of the campaign, in the order they are needed. A missing read and a period with no figures are distinct.
function chain(row) {
  const areas = { offer: "accounts", legal: "accounts", piece: "studio", ads: "paid" }, offer = row.offer;
  const details = {
    offer: [offer?.monthly_payment != null && t.offer.monthly(formatMoney(offer.monthly_payment)), offer?.down_payment != null && t.offer.down(formatMoney(offer.down_payment)), offer?.doubt_fields && t.offer.doubts(offer.doubt_fields)].filter(Boolean).join(" · "),
    piece: steps(row)[2].state !== "unknown" && calledInPlane(row) && t.state.inPlane(calledInPlane(row)),
    ads: row.ads?.linked > 0 && t.linked(row.ads.linked),
  };
  return html`<ol class="ok-plan-steps" aria-label=${t.chain}>${steps(row).map((step) => html`<li data-mark=${step.mark}>
    <span class="ok-plan-mark" aria-hidden="true">${step.mark === "done" ? icon("check") : step.mark === "bad" ? icon("signal") : nothing}</span>
    <div><b>${step.id === "piece" ? t.principal : t.steps[step.id]}</b><small>${t.views[areas[step.id]]}</small></div>
    <div><span>${stepText(row, step, true)}</span>${details[step.id] ? html`<small>${details[step.id]}</small>` : nothing}</div>
  </li>`)}</ol>`;
}
function results(value, row, list, prior) {
  const head = t.results;
  const group = (item, which) => {
    const name = monthLabel(which === "current" ? value.month : value.previous_month), groups = item.results;
    if (!groups?.length) return html`<tr><th scope="row">${name}</th><td colspan="3">${value.periods?.[which] === null ? head.notStarted : groups ? head.none : head.unknown}</td></tr>`;
    return groups.map((one, i) => html`<tr><th scope="row">${name}${groups.length > 1 ? html`<small>${t.group(one.currency, i + 1)}</small>` : nothing}</th>
      <td>${count(one.leads)}</td><td>${formatMoney(one.spend, one.currency)}</td><td>${formatMoney(one.cpl, one.currency)}</td></tr>`);
  };
  return html`<div class="ok-scroll"><table class="ok-sources" aria-label=${head.title}><thead><tr>${[head.title, head.leads, head.spend, head.cpl].map((text) => html`<th scope="col">${text}</th>`)}</tr></thead>
    <tbody>${group(row, list)}${prior ? group(prior, "previous") : nothing}</tbody></table></div>`;
}

export function mountPlan(place, { plan, plane, piecesHref }) {
  let clientHref = () => null, seen = null, waits = false;
  const close = () => plan.go({ open: null });
  const click = (change) => (event) => { if (plain(event)) { event.preventDefault(); plan.go(change); } };
  const clientName = (project) => {
    const href = clientHref(project), name = nameOf(project) || t.facts.client;
    return href ? html`<a class="ok-plan-link" href=${href}>${name}</a>` : name;
  };
  const reference = (ref, text) => {
    const href = plane(ref?.href);
    return href ? html`<a class="ok-plan-link" href=${href} target="_blank" rel="noopener">${text}${icon("out")}</a>` : text;
  };

  /** A product in words. Those whose offer has no card are one more: Plane gives them no brand. */
  const brandText = (brand) => brand === NO_BRAND ? t.narrow.loose : brand;
  const productText = ({ brand, model }) => [brand !== "all" && brandText(brand), model !== "all" && model !== brand && model].filter(Boolean).join(", ");
  function filter(state) {
    const { value, filters } = state, many = countsOf(state), { types, products, loose } = choicesOf(value), chosen = JSON.stringify([filters.brand, filters.model]);
    const option = ([key, text], now) => html`<option value=${key} .selected=${key === now}>${text}</option>`;
    const field = (name, title, choices, now = filters[name]) => html`<label><span>${title}</span><span class="ok-select"><select name=${name}>${choices.some(([key]) => key === now) ? nothing : option([now, name === "product" ? productText(filters) : now.toUpperCase()], now)}${choices.map((one) => option(one, now))}</select></span></label>`;
    const all = [[JSON.stringify(["all", "all"]), t.narrow.products], ...products.flatMap(({ brand, models }) => [[JSON.stringify([brand, "all"]), models.length > 1 ? t.narrow.whole(brand) : productText({ brand, model: models[0] })], ...(models.length > 1 ? models.map((model) => [JSON.stringify([brand, model]), productText({ brand, model })]) : [])]),
      ...(loose ? [[JSON.stringify([NO_BRAND, "all"]), t.narrow.loose]] : [])];
    ask({ title: t.narrow.title, body: (dismiss) => html`<form class="ok-fill" @submit=${(event) => {
      event.preventDefault();
      const { product, ...own } = Object.fromEntries(new FormData(event.currentTarget)), [brand, model] = product ? JSON.parse(product) : ["all", "all"];
      dismiss();
      plan.go({ filters: { ...own, brand, model }, open: null });
    }}>
      ${field("project", t.narrow.client, [["all", t.narrow.clients], ...value.projects.map(({ project }) => [project.id, nameOf(project)])])}
      ${types.length || filters.type !== "all" ? field("type", t.narrow.type, [["all", t.narrow.types], ...types.map((id) => [id, id.toUpperCase()])]) : nothing}
      ${products.length || filters.brand !== "all" || filters.model !== "all" ? field("product", t.narrow.product, all, chosen) : nothing}
      ${field("show", t.narrow.show, SHOWS.map((id) => [id, id === "all" ? t.shows.all : `${t.shows[id]} (${numbered(many[id], state.partial)})`]))}
      ${askEnd(dismiss, button({ label: t.narrow.apply, variant: "primary", type: "submit" }))}
    </form>` });
  }

  function tools(state) {
    if (["link", "denied", "missing"].includes(state.kind)) return nothing;
    const { month, filters, value, view, partial } = state, now = currentMonth(), active = narrowed(state);
    const move = (to, sign) => button({ label: t.to(monthText(to)), disabled: !/^[1-9]\d{3}-/.test(to), icon: sign, only: true, variant: "quiet", click: () => plan.go({ month: to, open: null }) });
    const filterable = value && (active || value.current.length || value.previous.length);
    const dates = value?.current.some((row) => "due_date" in row);
    const many = value && countsOf(state), risks = (id) => many[id] ? html`<button type="button" class="ok-plan-risk" data-risk=${id === "alerts" ? "late" : id} @click=${() => plan.go({ filters: { show: id }, open: null })}>${label(dates && id !== "alerts", t.risk[id](many[id]))}</button>` : nothing;
    return html`<div class="ok-plan-tools"><div class="ok-plan-month">
      ${move(shiftMonth(month, -1), "back")}<strong aria-live="polite">${monthText(month)}</strong>${move(shiftMonth(month, 1), "forward")}
    </div>
    ${month !== now ? button({ label: t.now, variant: "quiet", click: () => plan.go({ month: now, open: null }) }) : nothing}
    ${value && !active && !partial && view === "month" ? html`<div class="ok-plan-risks">${risks("late")}${risks("tight")}${risks("alerts")}</div>` : nothing}
    ${filterable ? html`<div class="ok-plan-filter ok-slim">${button({ label: t.narrow.open, popup: "dialog", click: () => filter(state) })}</div>` : nothing}
    </div>${active && value ? html`<div class="ok-plan-selected"><span>${[filters.project !== "all" && (nameOf(value.projects.find(({ project }) => project.id === filters.project)?.project) || t.hidden), filters.type !== "all" && filters.type.toUpperCase(), productText(filters), filters.show !== "all" && t.shows[filters.show]].filter(Boolean).join(" · ")}</span>
      ${button({ label: t.narrow.clear, variant: "quiet", click: () => { plan.clear(); place.querySelector(".ok-plan-filter button")?.focus(); } })}</div>${dates && ["late", "tight"].includes(filters.show) ? html`<p class="ok-list-note">${t.needs}</p>` : nothing}` : nothing}`;
  }

  /**
   * What is done is a mark, and so is not being published yet, which is how every campaign begins. Everything else says it
   * in words too: what is missing, what has stopped and what is not known. On a phone the four marks go under the date.
   */
  const track = (row, chain) => html`<span class="ok-plan-track">${chain.map((step) => { const said = stepText(row, step), whole = `${t.steps[step.id]}: ${said}`;
    return html`<span class="ok-plan-step" data-mark=${step.mark} title=${whole}><span class="ok-plan-mark" aria-hidden="true">${step.mark === "done" ? icon("check") : nothing}</span><span class="ok-sr">${whole}</span>${step.mark === "done" || (step.id === "ads" && step.state === "missing" && step.mark === "") ? nothing : html`<span class="ok-plan-said" aria-hidden="true">${said}</span>`}</span>`; })}</span>`;
  function campaign(state, row, grouped, previous = false) {
    const { value, open } = state, key = row.work_item.id, change = { open: key }, prior = !previous && before(value, row);
    const status = standing(row, value.today).id, warning = alerts(row)[0], task = tasksOf(row)[0], chain = steps(row);
    const context = grouped ? null : nameOf(value.projects.find(({ project }) => project.id === row.project_id)?.project);
    const hint = warning || (state.view !== "month" ? t.standing[status] : !previous && task ? t.tasks[task.id] : stepText(row, chain[3], true));
    const next = previous ? t.next[decision(row, value.month).id] : null, said = hint === next ? nothing : html`<span class="ok-plan-hint" ?data-late=${Boolean(warning) || (state.view !== "month" && status === "late")}>${hint}</span>`;
    return html`<li class="ok-row ok-plan-row" data-key=${key} ?data-open=${open === key} data-risk=${warning ? "late" : status}>
      <a class="ok-row-main" href=${plan.href(change)} aria-current=${open === key ? "true" : nothing} @click=${click(change)}>
        <span class="ok-plan-name"><b>${together(row.work_item.name)}</b>
          ${context || said !== nothing ? html`<small>${context ? html`<span>${context}</span>` : nothing}${said}</small>` : nothing}</span>
        ${better("plan") ? track(row, chain) : chain.map((step) => html`<span class="ok-plan-step" data-mark=${step.mark}><span class="ok-sr">${t.steps[step.id]} </span>${stepText(row, step)}</span>`)}
        <span class="ok-plan-date" ?data-said=${hint === next}>${!previous && "due_date" in row ? html`<span class="ok-sr">${t.cols.out} </span>${due(row)}` : nothing}
          ${next ?? html`<small>${t.standing[status]}</small>`}</span>
        <span class="ok-plan-prior">${previous ? leads(row) : prior ? leads(prior) : row.origin ? t.noFigures : row.order_type === "new_campaign" ? t.fresh : "—"}</span>
      </a>
    </li>`;
  }

  function board(state) {
    const { value, month, view, partial } = state, previous = monthName(value.previous_month), clients = view === "month" ? byClient(state) : [];
    const rows = (items, grouped, prev = false) => html`<ul class="ok-rows">${items.map((row) => campaign(state, row, grouped, prev))}</ul>`;
    const title = (name, n, late = false, sum = nothing) => html`<h2 class="ok-group" ?data-late=${late}>${name}${n ? html`<span>${numbered(n, partial)}</span>` : nothing}${sum}</h2>`;
    const sumOf = (rows) => { const sum = figuresOf(state, rows); return sum?.spend == null ? nothing : html`<small class="ok-plan-sum">${t.sum(formatMoney(sum.spend), sum.leads, sum.cpl == null ? null : formatMoney(sum.cpl))}</small>`; };
    const head = html`<div class="ok-plan-columns">${[t.cols.campaign, ...STEPS.map((id) => t.short[id]), value.current.some((row) => "due_date" in row) ? html`<button type="button" class="ok-plan-explain" @click=${explain}>${label(true, t.cols.out)}</button>` : t.narrow.show, t.cols.before(previous)].map((name) => html`<span>${name}</span>`)}</div>${better("plan") ? html`<p class="ok-plan-key">${B.plan.marks}: ${STEPS.map((id) => t.short[id]).join(" · ")}</p>` : nothing}`;
    const no = () => empty(partial ? t.incomplete : narrowed(state) ? t.noMatch : view === "month" ? t.empty(monthName(month)) : t.emptyArea(t.views[view]));
    if (view !== "month" || phone.matches) {
      const area = view !== "month", groups = area ? byTask(state, view) : byStanding(state);
      const missing = area ? [] : clients.filter((one) => !one.cycle).map(({ project }) => nameOf(project));
      return html`${groups.length ? head : no()}${groups.map(({ id, rows: list }) => html`
        ${title(area ? t.tasks[id] : id === "previous" ? t.previous(previous) : t.groups[id], list.length, id === "late")}
        ${rows(list, false, id === "previous")}`)}
        ${missing.length ? html`<p class="ok-list-note">${t.noCycles(missing.join(", "), monthName(month))}</p>` : nothing}`;
    }
    const any = clients.some((one) => one.rows.length || one.previous.length);
    const shown = any ? clients : clients.filter((one) => !one.cycle);
    return html`${any ? head : no()}${shown.map((one) => html`
      ${title(clientName(one.project), one.rows.length, false, sumOf(one.rows))}
      ${!one.cycle || (!one.rows.length && !narrowed(state)) ? html`<p class="ok-list-note">${(one.cycle ? t.none : t.noCycle)(monthName(month))}</p>` : nothing}
      ${rows(one.rows, true)}
      ${one.previous.length ? html`<h3 class="ok-plan-sub">${t.previous(previous)}</h3>${rows(one.previous, true, true)}` : nothing}`)}`;
  }

  function panel(state) {
    const { value, open } = state, item = find(value, open);
    const back = closeButton(close);
    if (!item) return html`<article class="ok-panel"><h2 class="ok-panel-title" tabindex="-1">${t.gone[0]}</h2>${empty(["", state.partial ? t.partial : t.gone[1]], button({ label: T.close, click: close }))}</article>`;
    const { row, list, project, next, choice } = item, prior = list === "current" && before(value, row), href = plane(row.work_item.href);
    const tasks = tasksOf(row), first = tasks.find((task) => task.area === state.view) ?? tasks[0];
    const { id, why } = standing(row, value.today), reason = why === "due" ? (id === "late" ? t.why.due : t.why.soon)(shortDate(row.due_date))
      : why === "offer" ? (id === "late" ? t.why.offer : t.why.ends(shortDate(row.offer.valid_until))) : "";
    const details = [
      ["due_date" in row && t.cols.out, due(row)],
      [Array.isArray(row.assignees) && t.facts.who, row.assignees?.map((one) => one.display_name).join(", ") || t.nobody],
      [t.facts.type, [row.vn_vo?.toUpperCase(), row.piece_type === "video" && t.video].filter(Boolean).join(", ")],
      [t.facts.product, [row.vehicle?.brand, row.vehicle?.model, row.vehicle?.trim].filter(Boolean).join(", ")],
      [row.order_type && t.facts.order, t.orders[row.order_type] ?? row.order_type],
      [row.origin && t.facts.from, row.origin?.state === "unavailable" ? t.unseen : prior ? html`<a class="ok-plan-link" href=${plan.href({ open: prior.work_item.id })} @click=${click({ open: prior.work_item.id })}>${prior.work_item.name}</a>` : reference(row.origin, row.origin?.key)],
      [t.facts.next(monthName(next)), reference(choice.link, t.next[choice.id])],
    ];
    return html`<article class="ok-panel" aria-labelledby="ok-plan-title">
      <header class="ok-panel-top"><span class="ok-panel-kind"><span>${clientName(project)} · ${monthLabel(list === "current" ? value.month : value.previous_month)}</span></span>${back}</header>
      <h2 class="ok-panel-title" id="ok-plan-title" tabindex="-1">${together(row.work_item.name)}</h2>
      <div class="ok-plan-why" data-risk=${id}><strong>${t.standing[id]}</strong> ${reason}
        ${item.alerts.map((text) => html`<p data-late>${text}</p>`)}
        ${first && list === "current" ? html`<p>${t.views[first.area]} · ${t.tasks[first.id]}</p>` : nothing}</div>
      ${chain(row)}
      ${href || piecesHref ? html`<div class="ok-panel-do">
        ${href ? linkButton({ label: t.open.plane, href, out: true }) : nothing}
        ${piecesHref ? linkButton({ label: t.open.pieces, href: piecesHref + "?proyecto=" + encodeURIComponent(project.id) }) : nothing}
      </div>` : nothing}
      ${facts(details.filter(([key]) => key))}
      ${"due_date" in row || row.assignees ? html`<div class="ok-quiet">${simulated(t.dates)}</div>` : nothing}
      ${results(value, row, list, prior)}
    </article>`;
  }

  function content(state) {
    const { kind, value, partial, at, asked, connect } = state;
    if (kind === "loading") return loading();
    if (!value) {
      const action = kind === "link" ? connect ? linkButton({ href: connectHref(connect), label: t.connect }) : t.askLink
        : kind === "down" ? button({ label: T.retry, click: plan.load }) : nothing;
      return empty(t.failed[kind], action);
    }
    const month = state.view === "month" && !partial, sum = month && figuresOf(state), carried = month && state.filters.show === "all" ? carriedOf(state) : null, about = monthName(value.month);
    const said = !sum || !value.current.length ? null : sum.mixed ? t.mixed(about) : sum.spend !== null ? t.total(about, formatMoney(sum.spend), sum.leads, sum.cpl == null ? null : formatMoney(sum.cpl)) : value.periods?.current === null ? t.results.notStarted : t.noTotal(about);
    return html`${partial ? html`<p class="ok-list-note" role="status">${t.partial}</p>` : nothing}
      ${board(state)}
      <footer class="ok-list-foot">
        ${said ? html`<span>${said}${sum.without && !sum.mixed && value.periods?.current !== null ? t.without(sum.without) : nothing}</span>` : nothing}
        ${carried?.of ? html`<span>${t.carried(monthName(value.previous_month), carried)}</span>` : nothing}
        ${value.current.some((row) => "due_date" in row) ? simulated(t.dates) : nothing}
        <span role="status">${t[asked ? "readAgain" : "read"](new Date(at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }))}</span>
        ${button({ label: t.refresh, variant: "quiet", click: plan.refresh })}
      </footer>`;
  }

  function draw(options = {}) {
    if (options.clientHref) clientHref = options.clientHref;
    const state = plan.state(), open = state.value && state.open;
    render(html`<div class="ok-split is-plan" ?data-side=${open}>
      <section class="ok-list-area" aria-label=${t.views[state.view]} aria-busy=${state.kind === "loading"} @keydown=${walk}>
        ${tools(state)}${content(state)}
      </section>
      ${keyed(open, open ? panel(state) : nothing)}
    </div>`, place);
    if (open !== seen) {
      if (open) {
        place.querySelector(".ok-panel-title")?.focus({ preventScroll: true });
        if (phone.matches) scrollTo(0, 0);
        else place.querySelector("[aria-current=true]")?.scrollIntoView({ block: "nearest" });
      } else if (seen && state.value) focusRow(seen);
      seen = open;
    }
    // Whoever asked for it again was at the end of the list, that is where it says when it was read.
    if (state.asked && state.kind === "loading") waits = true;
    else if (waits) {
      waits = false;
      if (state.asked && state.value) { const again = place.querySelector(".ok-list-foot > .ok-btn"); again?.scrollIntoView({ block: "center" }); again?.focus({ preventScroll: true }); }
    }
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && seen && !event.defaultPrevented && !document.querySelector("dialog[open], [data-ok-search][data-open], [data-ok-who][open]")) close();
  });
  plan.subscribe(draw);
  phone.addEventListener("change", draw);
  draw();
  return draw;
}
