// OikSys frame v1 · Resultados: compare two periods of a project the person can see. Same request
// (GET /api/sections/results), same figures and the same comparison rules as today's page (/results-model.js).
import { session } from "./page.js";
import T from "./es.js";
import { el, read } from "./dom.js";
import { planeLinkNeeded, planeLinkOfSession, planeLinkState } from "./plane-link.js";
import { reportFailure, reportRows } from "./report-model.js";
import { reading, metricDelta, previousPeriod, periodPreset, shiftDate, comparisonSeries } from "../../results-model.js";
import { displayDate } from "../../display-dates.js";

const t = T.results, form = session && document.querySelector("[data-ok-report-form]"), host = document.querySelector("[data-ok-report]");
const svg = (tag, attrs = {}, text) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  if (text != null) node.textContent = text;
  return node;
};
const unit = (id) => t.units[id] ?? id ?? t.unit;
const when = (point) => (point?.date ? displayDate(point.date) : point?.period ? `${displayDate(point.period.from)} – ${displayDate(point.period.to)}` : t.noDate);
const state = (title, text, action) => el("div", { class: "ok-state", role: "status" }, el("b", { text: title }), text && el("p", { text }), action);

// More leads or opportunities is good. The word says it as well as the colour; without a reading or a base
// there is no change to show, only why.
function change(comparison, quiet = true) {
  const value = metricDelta(comparison);
  if (value.tone === "missing") return el("span", { class: "ok-meta", text: value.text });
  return el("span", { class: "ok-delta" + (value.tone === "neutral" ? "" : ` is-${value.tone}`) }, value.text,
    value.tone !== "neutral" && el("span", { class: quiet ? "ok-sr" : null, text: " " + (value.tone === "good" ? t.better : t.worse) }));
}

const metric = (segment) => {
  const comparison = segment.table?.total?.total, known = typeof comparison?.current === "number";
  return el("div", { class: "ok-metric" }, el("dt", { class: "ok-label", text: unit(segment.unit) }),
    el("dd", { class: "ok-figure" + (known ? "" : " is-unknown"), text: known ? reading(comparison.current) : "—" }),
    el("dd", {}, change(comparison, false)), el("dd", { class: "ok-meta", text: t.before(reading(comparison?.previous)) }));
};

function table(rows, caption, first) {
  const head = el("tr", {}, ...[[first], [t.cols.now, "is-num"], [t.cols.before, "is-num"], [t.cols.change, "is-num"]].map(([text, cls]) => el("th", { scope: "col", class: cls, text })));
  const body = rows.map(({ label, comparison }) => el("tr", {}, el("th", { scope: "row", text: label }),
    el("td", { class: "is-num", text: reading(comparison?.current) }), el("td", { class: "is-num", text: reading(comparison?.previous) }), el("td", { class: "is-num" }, change(comparison))));
  // The table is named by its caption; the scrolling box around it is a group, not one more region.
  return el("div", { class: "ok-table-wrap", tabindex: "0", role: "group", "aria-label": caption },
    el("table", { class: "ok-table is-dense" }, el("caption", { class: "ok-label", text: caption }), el("thead", {}, head), el("tbody", {}, ...body)));
}

// The two periods share one scale and are laid over each other by position, not by calendar date. A gap is a
// missing reading, never a zero.
function chart(series, unitId) {
  const geometry = comparisonSeries(series), weekly = series.granularity === "week";
  const label = t.chart(unit(unitId), weekly);
  const figure = el("figure", { class: "ok-chart" }, el("figcaption", { class: "ok-label", text: label }),
    el("div", { class: "ok-legend" }, el("span", { class: "is-now", text: t.cols.now }), el("span", { class: "is-before", text: t.cols.before })));
  if (geometry.hasReadings) {
    const drawing = svg("svg", { viewBox: "0 0 640 218", role: "img", "aria-label": `${label}. ${t.chartNote}` });
    for (const value of [0, geometry.max / 2, geometry.max]) {
      const y = 180 - value / geometry.max * 150;
      drawing.append(svg("path", { d: `M48 ${y}H622`, class: "ok-chart-grid" }), svg("text", { x: 40, y: y + 4, "text-anchor": "end" }, reading(value)));
    }
    for (const [index, segments] of geometry.lines.entries()) for (const segment of segments) {
      const cls = index === 0 ? "ok-chart-now" : "ok-chart-before";
      if (segment.length > 1) drawing.append(svg("polyline", { points: segment.map((point) => `${point.x},${point.y}`).join(" "), class: cls }));
      for (const point of segment) {
        const dot = svg("circle", { cx: point.x, cy: point.y, r: 3, class: cls });
        dot.append(svg("title", {}, `${index === 0 ? t.cols.now : t.cols.before} · ${when(point.point)}: ${reading(point.value)}`));
        drawing.append(dot);
      }
    }
    for (const [slot, x, anchor] of [[1, 48, "start"], ...(geometry.slots > 1 ? [[geometry.slots, 622, "end"]] : [])]) drawing.append(svg("text", { x, y: 207, "text-anchor": anchor }, t.slot(weekly, slot)));
    figure.append(drawing);
  } else figure.append(el("p", { class: "ok-meta", text: t.noSeries }));
  figure.append(el("p", { class: "ok-meta", text: t.chartHelp }));
  const values = (key, title) => {
    const points = series[key] ?? [];
    return points.length ? el("div", { class: "ok-table-wrap" }, el("table", { class: "ok-table is-dense" }, el("caption", { class: "ok-label", text: title }),
      el("tbody", {}, ...points.map((point) => el("tr", {}, el("th", { scope: "row", text: when(point) }), el("td", { class: "is-num", text: reading(point.metrics?.total) }))))))
      : el("p", { class: "ok-meta", text: `${title}: ${t.noReading}` });
  };
  figure.append(el("details", { class: "ok-more" }, el("summary", { text: t.seriesValues }), values("current", t.cols.now), values("previous", t.cols.before)));
  return figure;
}

function segment(part) {
  const rows = reportRows(part, t.rows), name = unit(part.unit);
  return el("section", { class: "ok-report-unit" }, el("h4", { class: "ok-item-title", text: name }),
    part.status && el("p", { class: "ok-meta", text: t.status[part.status] ?? t.statusOther(part.status) }),
    part.series && chart(part.series, part.unit),
    rows.brands.length ? table(rows.brands, t.byBrand(name), t.cols.brand) : el("p", { class: "ok-meta", text: t.noRows }),
    rows.channels.length > 0 && el("details", { class: "ok-more" }, el("summary", { text: t.channels }), table(rows.channels, t.byChannel(name), t.cols.channel)),
    rows.models.length > 0 && el("details", { class: "ok-more" }, el("summary", { text: t.models }), table(rows.models, t.byModel(name), t.cols.model)));
}

function render(value, query, weekly) {
  const report = value?.report;
  if (!report) return host.replaceChildren(state(t.none[0], t.none[1]));
  const dates = new URLSearchParams(query), all = ["from", "to", "compare_from", "compare_to"].every((key) => dates.get(key));
  const card = (title, sub, parts, metrics) => el("section", { class: "ok-section" }, el("h3", { class: "ok-h2" }, title, sub && el("span", { class: "ok-meta", text: sub })),
    metrics && parts.length > 0 && el("dl", { class: "ok-metrics" }, ...parts.map(metric)), ...parts.map(segment));
  host.replaceChildren(...[
    // Said once when the report arrives; «loading» and a failure say themselves (the host is not a live region).
    el("p", { class: "ok-sr", role: "status", text: t.ready }),
    el("h2", { class: "ok-h2" }, report.project_name ?? t.report, all && el("span", { class: "ok-meta", text: t.period(displayDate(dates.get("from")), displayDate(dates.get("to")), displayDate(dates.get("compare_from")), displayDate(dates.get("compare_to"))) })),
    weekly && el("p", { class: "ok-meta", text: t.weekly }),
    report.totals?.length > 0 && el("dl", { class: "ok-metrics" }, ...report.totals.map(metric)),
    report.totals?.length > 0 && card(t.group(report.project_name ?? t.anyProject), t.groupNote, report.totals, false),
    !report.sources?.length && el("p", { class: "ok-meta", text: t.noSource }),
    ...(report.sources ?? []).map((source) => card(source.name ?? source.external_source_id ?? t.source, source.provider ?? "CRM", source.tables ?? [], true)),
    value.unavailable?.some((item) => item.dimension === "comercial") && el("p", { class: "ok-meta", text: t.noSalespeople }),
  ].filter(Boolean));
}

let run = 0;
async function load(query) {
  const mine = ++run;
  host.setAttribute("aria-busy", "true");
  host.replaceChildren(el("p", { class: "ok-meta", role: "status", text: t.loading }));
  const ask = (params) => read("/api/sections/results?" + params, { timeout: 65_000 });
  let value, weekly = false, failure = null, need = null;
  try {
    try { value = await ask(query); } catch (error) {
      const reduced = new URLSearchParams(query);
      if (reportFailure(error) !== "too-big" || reduced.get("granularity") === "week") throw error;
      // Too large by days: the same report by weeks.
      reduced.set("granularity", "week");
      value = await ask(reduced); query = reduced.toString(); weekly = true;
    }
  } catch (error) { need = planeLinkNeeded(error); failure = reportFailure(error); }
  if (mine !== run) return;
  host.setAttribute("aria-busy", "false");
  if (!failure) return render(value, query, weekly);
  if (need) return host.replaceChildren(planeLinkState(need));
  if (failure === "ended") return host.replaceChildren(state(T.frame.noSession, null, el("a", { class: "ok-btn is-primary", href: location.pathname, text: T.frame.again })));
  const retry = el("button", { class: "ok-btn is-sm", type: "button", text: T.frame.retry });
  retry.addEventListener("click", () => load(query));
  host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("b", { text: t.failed[failure][0] }), el("p", { text: t.failed[failure][1] }), failure !== "denied" && retry));
}

if (form) {
  const projects = Array.isArray(session.user?.projects) ? session.user.projects : [];
  const select = form.elements.project_id;
  for (const project of projects) select.append(el("option", { value: project.id, text: project.name || project.identifier }));
  // No projects because Plane is not connected: that is what is missing, not a project to be added to.
  // With no project the form has nothing to choose and «Ver resultados» cannot read: only the state stays.
  if (!projects.length) {
    host.replaceChildren(planeLinkOfSession(session) ? planeLinkState(planeLinkOfSession(session)) : state(t.noProjects[0], t.noProjects[1]));
    form.hidden = true;
  }
  const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const presets = [...form.querySelectorAll("[data-ok-preset]")], status = form.querySelector("[data-ok-period-status]");
  // A period is at most 180 days: the end follows the start.
  const constrain = () => {
    for (const [start, end] of [["from", "to"], ["compare_from", "compare_to"]]) {
      const from = form.elements[start], to = form.elements[end];
      to.min = from.value; to.max = from.value ? shiftDate(from.value, 179) : "";
    }
  };
  const preset = (days) => {
    for (const [key, value] of Object.entries(periodPreset(days, today))) form.elements[key].value = value;
    for (const button of presets) button.setAttribute("aria-pressed", String(Number(button.dataset.okPreset) === days));
    status.textContent = t.sameSize; constrain();
  };
  for (const button of presets) button.addEventListener("click", () => preset(Number(button.dataset.okPreset)));
  form.addEventListener("input", (event) => {
    constrain();
    if (!["from", "to", "compare_from", "compare_to"].includes(event.target.name)) return;
    for (const button of presets) button.setAttribute("aria-pressed", "false");
    status.textContent = t.custom;
  });
  form.querySelector("[data-ok-previous]").addEventListener("click", () => {
    const range = previousPeriod(form.elements.from.value, form.elements.to.value);
    if (!range) { status.textContent = t.invalid; return; }
    for (const [key, value] of Object.entries(range)) form.elements[key].value = value;
    status.textContent = t.sameSize; constrain();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault(); constrain();
    if (form.reportValidity()) load(new URLSearchParams(new FormData(form)).toString());
  });
  // The page marks the default period (7 days). Without that mark, 7 days, never an invalid date.
  preset(Number(form.querySelector('[data-ok-preset][aria-pressed="true"]')?.dataset.okPreset) || 7);
}
