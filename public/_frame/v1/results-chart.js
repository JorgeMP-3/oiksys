// OikSys frame v1 · the two drawings of Resultados: the line of both periods, which says when it changed, and the bar of a
// row, which says how much of the change is its own. Their widths are attributes of the SVG: the page has no inline styles.
import { html, nothing, svg } from "./lib/lit-html.js";
import { comparisonSeries, reading } from "../../results-model.js";
import { shortDay } from "./work-dates.js";
import { addedUp } from "./results-facts.js";
import R from "./es-results.js";

const t = R.when, LEFT = 48, TOP = 30, WIDE = 574, HIGH = 150;
const dayOf = (point) => point?.date ?? point?.period?.from ?? null;
export const nameOf = (point) => (point?.period ? `${shortDay(point.period.from)} – ${shortDay(point.period.to)}` : shortDay(point?.date));

/** From the middle: to the right what adds and to the left what takes away. */
export const bar = (diff, most, good) => html`<svg class="ok-rs-bar" viewBox="-50 0 100 8" preserveAspectRatio="none" aria-hidden="true">${diff ? svg`<rect x=${diff > 0 ? 0 : -50 * Math.abs(diff) / most} y="0" width=${50 * Math.abs(diff) / most} height="8" data-good=${good}></rect>` : nothing}<path d="M0 -3V11"></path></svg>`;

/** Both periods on one scale, laid over each other from their first day. A gap is a reading that is missing, never a zero. */
export function chart({ series: read, how, unit, hover, onHover, note }) {
  const series = how === "sum" ? addedUp(read) : read, { lines, slots, max, hasReadings } = comparisonSeries(series), now = series.current ?? [];
  if (!hasReadings) return html`<p class="ok-quiet">${t.none}</p>`;
  const x = (slot) => LEFT + slot * WIDE / Math.max(slots - 1, 1), step = WIDE / Math.max(slots - 1, 1), points = lines.map((segments) => new Map(segments.flat().map((point) => [point.slot, point])));
  const gaps = now.map((_, slot) => slot).filter((slot) => !points[0].has(slot)), first = gaps[0];
  const line = (segments, cls) => segments.map((segment) => svg`<path class=${cls} d=${"M" + segment.map((point) => `${point.x} ${point.y}`).join("L") + (segment.length > 1 ? "" : "h0.01")} ?data-dot=${segment.length === 1}></path>`);
  const move = (event) => { const box = event.currentTarget.getBoundingClientRect(); onHover(Math.max(0, Math.min(slots - 1, Math.round((event.clientX - box.left) / box.width * (slots - 1))))); };
  const said = (list, name) => { const point = hover !== null ? list?.[hover] : how === "sum" ? list?.findLast((one) => typeof one.metrics?.total === "number") : null; return html`<span class=${name === t.now ? "is-now" : "is-before"}>${name}${point ? html` <b>${reading(point.metrics?.total)}</b>${hover === null ? nothing : html` <i>${nameOf(point)}</i>`}` : nothing}</span>`; };
  return html`<figure class="ok-rs-chart">
    <figcaption>${said(now, t.now)}${said(series.previous, t.then)}${note && hover === null ? html`<em>${note}</em>` : nothing}</figcaption>
    <div class="ok-rs-plot" @pointermove=${move} @pointerdown=${move} @pointerleave=${() => onHover(null)}>
      <span aria-hidden="true">${reading(max)}</span>
      <svg viewBox="${LEFT} ${TOP} ${WIDE} ${HIGH}" preserveAspectRatio="none" role="img" aria-label=${t.about(unit, how)}>
        ${gaps.map((slot) => svg`<rect class="is-gap" x=${Math.max(LEFT, x(slot) - step / 2)} y=${TOP} width=${step} height=${HIGH}></rect>`)}
        <path class="is-grid" d="M${LEFT} ${TOP}h${WIDE}M${LEFT} ${TOP + HIGH / 2}h${WIDE}"></path><path class="is-base" d="M${LEFT} ${TOP + HIGH}h${WIDE}"></path>
        ${line(lines[1], "is-before")}${line(lines[0], "is-now")}
        ${hover === null ? nothing : svg`<path class="is-here" d=${`M${x(hover)} ${TOP}v${HIGH}`}></path>${[1, 0].map((i) => (points[i].has(hover) ? svg`<path class=${i ? "is-before" : "is-now"} data-dot d=${`M${points[i].get(hover).x} ${points[i].get(hover).y}h0.01`}></path>` : nothing))}`}
      </svg>
    </div>
    <div class="ok-rs-days" aria-hidden="true"><span>${shortDay(dayOf(now[0]))}</span>${first === undefined ? nothing : html`<span class="is-gap">${t.gap}</span>`}<span>${shortDay(now.at(-1)?.period?.to ?? dayOf(now.at(-1)))}</span></div>
  </figure>`;
}
