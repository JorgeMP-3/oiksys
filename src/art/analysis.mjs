// Illustration of Analysis: the results of a campaign. Three figures above, the leads by day of October against
// September and, on top, the card of the ad that performs best. The entrance (public/art/analysis.js) counts the
// figures, draws the curve and brings the card.
import { art, backdrop, dotsPattern, win, chip, spark, shadowFilter, shadow } from "./elements.mjs";

const n = (v) => Math.round(v * 10) / 10;

// A smooth curve (Catmull-Rom) through a series of points.
const smooth = (pts) => pts.map(([x, y], i) => {
  if (!i) return `M${n(x)} ${n(y)}`;
  const [x0, y0] = pts[i - 2] ?? pts[i - 1], [x1, y1] = pts[i - 1], [x3, y3] = pts[i + 1] ?? [x, y];
  return `C${n(x1 + (x - x0) / 6)} ${n(y1 + (y - y0) / 6)} ${n(x - (x3 - x1) / 6)} ${n(y - (y3 - y1) / 6)} ${n(x)} ${n(y)}`;
}).join("");

// A figure of the period: label, value (the entrance counts it from zero) and change.
const kpi = (x, label, value, delta, cls = "") => `<g class="an-kpi${cls ? ` ${cls}` : ""}">
  <rect class="an-tile" x="${x}" y="88" width="108" height="44" rx="8"/>
  <text class="a-text a-text-xs a-muted" x="${x + 10}" y="104">${label}</text>
  <text class="a-text a-text-lg an-value" x="${x + 10}" y="124">${value}</text>
  <g class="an-delta"><path class="an-up" d="M${x + 70} 104l3-4.6 3 4.6z"/><text class="a-text a-text-xs" x="${x + 79}" y="104">${delta}</text></g></g>`;

// Leads by day: October (the yellow curve) against September (dashed).
const X0 = 38, X1 = 316, BASE = 252, U = 5;
const at = (vals) => vals.map((v, i) => [X0 + (i * (X1 - X0)) / (vals.length - 1), BASE - v * U]);
const now = at([3, 3.6, 4.2, 5.4, 4.8, 6.2, 6.6, 7.8, 8.2, 8.8, 10.4, 10.8, 12.4, 13.2, 15]);
const before = at([2.6, 3, 3.2, 3.6, 4.2, 3.9, 4.5, 4.8, 5, 5.4, 5.7, 5.9, 6.3, 6.6, 7]);
const [px, py] = now.at(-1);
const chart = `<text class="a-text a-text-sm an-h" x="${X0}" y="160">Leads por día</text>
  <path class="an-key" d="M238 156.6h12"/><text class="a-text a-text-xs a-muted" x="254" y="160">Oct.</text>
  <path class="an-key an-key-before" d="M282 156.6h12"/><text class="a-text a-text-xs a-muted" x="298" y="160">Sept.</text>
  ${[4, 8, 12, 16].map((v) => `<path class="an-grid" d="M${X0} ${BASE - v * U}H${X1}"/>`).join("")}<path class="an-base" d="M${X0} ${BASE}H${X1}"/>
  <path class="an-before" d="${smooth(before)}"/>
  <path class="an-area" d="${smooth(now)}L${X1} ${BASE}L${X0} ${BASE}Z" fill="url(#art-analysis-area)" clip-path="url(#art-analysis-reveal)"/>
  <path class="an-line" d="${smooth(now)}" pathLength="100"/>
  <path class="an-guide" d="M${px} ${py + 6}V${BASE}"/>
  <circle class="an-halo" cx="${px}" cy="${py}" r="4.5"/><circle class="an-dot" cx="${px}" cy="${py}" r="4.5"/>`;

// A small ad (4:5): photo with the car, headline and button.
const CAR = `<path class="an-car" d="M3.5 26c-.3-4-.1-7.5 1.1-10 1.4-3 3.9-6 7.4-8 5-2.8 11-3.6 18-3.6h20c5 0 8.5 1 12 3.2l8 5.4c8 .8 16 1.6 21 2.6 4.5.9 6.6 3 6.6 6.4v4c0 1.7-1.2 3-2.8 3h-6.2a9.6 9.6 0 0 0-19.2 0H30.6a9.6 9.6 0 0 0-19.2 0H6c-1.4 0-2.5-1.4-2.5-3z"/>
  <circle class="an-car" cx="21" cy="29" r="7.6"/><circle class="an-car" cx="79" cy="29" r="7.6"/>`;
const ad = (x, y) => `<rect class="an-ad" x="${x}" y="${y}" width="40" height="50" rx="3.5"/>
  <rect class="an-photo" x="${x + 3.5}" y="${y + 3.5}" width="33" height="24" rx="2"/><circle class="an-sun" cx="${x + 27}" cy="${y + 11}" r="4.5"/>
  <g transform="translate(${x + 6.5} ${y + 15.5}) scale(0.27)">${CAR}</g>
  <rect class="an-ink" x="${x + 3.5}" y="${y + 31.5}" width="25" height="2.8" rx="1.4"/><rect class="an-ink" x="${x + 3.5}" y="${y + 36.5}" width="16" height="2.8" rx="1.4"/>
  <rect class="an-cta" x="${x + 3.5}" y="${y + 42.5}" width="13" height="4" rx="2"/>`;

// The card of the best ad, over the edge of the window: thumbnail, improvement and how it evolved.
const C = { x: 330, y: 142, w: 126, h: 114 };
const adLine = [2, 2.6, 2.4, 3.6, 3.4, 4.6, 4.8, 6, 7.2, 9].map((v, i, all) => [C.x + 12 + (i * 102) / (all.length - 1), C.y + 104 - v * 2.2]);
const best = `<g class="an-card"><g class="an-float"><rect class="an-card-bg" x="${C.x}" y="${C.y}" width="${C.w}" height="${C.h}" rx="10" ${shadow("analysis")}/>
  ${spark(C.x + 16, C.y + 16, 4.5)}<text class="a-text a-text-xs an-h" x="${C.x + 25}" y="${C.y + 19.5}">Mejor anuncio</text>
  ${ad(C.x + 12, C.y + 28)}
  <text class="a-text a-text-lg an-gain" x="${C.x + 62}" y="${C.y + 52}">+38 %</text><text class="a-text a-text-xs a-muted" x="${C.x + 62}" y="${C.y + 66}">en leads</text>
  <path class="an-spark" d="${smooth(adLine)}" pathLength="100"/><circle class="an-spark-end" cx="${n(adLine.at(-1)[0])}" cy="${n(adLine.at(-1)[1])}" r="2.6"/></g></g>`;

const body = `${backdrop("analysis", { dots: true })}
${win(24, 26, 376, 240, { title: "Analysis", attrs: shadow("analysis") })}
<text class="a-text an-title" x="38" y="73">Campaña Tiguan</text>
${chip(317, 61, "1–31 oct.", { cls: "is-line", w: 69 })}
${kpi(38, "Alcance", "48.210", "12 %")}${kpi(158, "CTR", "4,1 %", "0,6")}${kpi(278, "Leads CRM", "126", "38 %", "is-key")}
${chart}
${best}`;

export default art("analysis", body, {
  defs: `${dotsPattern("analysis")}${shadowFilter("analysis")}
  <linearGradient id="art-analysis-area" x1="0" y1="0" x2="0" y2="1"><stop class="an-area-top" offset="0"/><stop class="an-area-low" offset="1"/></linearGradient>
  <clipPath id="art-analysis-reveal"><rect class="an-reveal" x="${X0}" y="150" width="${X1 - X0 + 2}" height="110"/></clipPath>`,
});
