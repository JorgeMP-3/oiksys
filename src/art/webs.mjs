// Illustration of Webs: a preview with two versions of the same web, the earlier (v2) and the proposed (v3), separated
// by the slider to compare; beside it, the history of versions with the proposal approved. The drawing is the final
// state; public/art/webs.js moves the slider.
import { INSTALLATION } from "../installation.mjs";
import { art, backdrop, dotsPattern, shadowFilter, shadow, card, win, chip, check, cursor } from "./elements.mjs";

const n = (v) => Math.round(v * 10) / 10;

// The browser and its page: x 28–328, y 58–268. The line to compare is at SPLIT.
const BX = 28, BY = 32, BW = 300, BH = 236, PY = BY + 26, PX = BX + 14, SPLIT = 170;
const bars = (list) => list.map(([x, y, w, h, cls, r = h / 2]) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`).join("");
const nav = bars([[PX, 66, 26, 8, "a-fill-ink", 2], [230, 68, 20, 4.5, "w-soft"], [256, 68, 20, 4.5, "w-soft"], [282, 68, 32, 4.5, "w-soft"]]);

// An opaque background of the page, inside the frame and with its lower corners rounded.
const pageBg = `<path class="a-surface" d="M${BX + 0.6} ${PY + 0.6}H${BX + BW - 0.6}V${BY + BH - 12}a11.4 11.4 0 0 1-11.4 11.4H${BX + 12}a11.4 11.4 0 0 1-11.4-11.4z"/>`;

// v2, the earlier one: a full-width grey banner, straight corners and cards with a border.
const before = `<g class="w-v2">${pageBg}${nav}
  <rect class="w-photo" x="${PX}" y="86" width="272" height="90" rx="4"/>
  ${bars([[56, 108, 112, 9, "w-on-photo", 2], [56, 122, 78, 9, "w-on-photo", 2], [56, 140, 64, 5, "w-on-photo is-soft", 2], [56, 152, 46, 13, "w-on-photo", 2]])}
  ${[0, 1, 2].map((i) => { const x = n(PX + i * 93); return `<rect class="w-card-old" x="${x}" y="188" width="86" height="48" rx="3"/>${bars([[x + 4, 192, 78, 22, "w-soft", 2], [x + 6, 220, 50, 4.5, "w-soft is-strong"], [x + 6, 228, 34, 4.5, "w-soft"]])}`; }).join("")}</g>`;

// v3, the proposal: a rounded image, a strong headline, a yellow button and soft cards.
const after = `<g class="w-v3">${nav}
  <rect class="w-image" x="${PX}" y="86" width="128" height="90" rx="10"/><circle class="w-sun" cx="142" cy="108" r="9"/>
  <path class="w-hills" d="M${PX} 160l26-22 20 15 16-10 36 27v4a6 6 0 0 1-6 6H${PX + 10}a10 10 0 0 1-10-10z"/>
  ${bars([[186, 96, 112, 10, "a-fill-ink"], [186, 112, 84, 10, "a-fill-ink"], [186, 132, 120, 5, "w-soft is-strong"], [186, 142, 96, 5, "w-soft is-strong"]])}
  <rect class="a-fill-y" x="186" y="156" width="64" height="18" rx="9"/><text class="a-text a-text-xs w-cta" x="218" y="168.4" text-anchor="middle">Ver coches</text>
  ${[0, 1, 2].map((i) => { const x = n(PX + i * 93); return `<rect class="w-card-new" x="${x}" y="188" width="86" height="48" rx="8"/>${bars([[x + 6, 194, 74, 20, "w-soft", 5], [x + 6, 221, 44, 4.5, "w-soft is-strong"], [x + 6, 229, 28, 4.5, "w-soft"]])}`; }).join("")}</g>`;

// Desktop or phone view, in the browser's bar.
const devices = `<g class="w-devices"><g class="w-dev is-on"><rect x="283" y="38.5" width="13" height="9" rx="1.6"/><path d="M286.5 50.5h6"/></g><g class="w-dev"><rect x="304" y="37.5" width="8" height="12" rx="1.8"/></g></g>`;

const browser = `<g class="w-browser" ${shadow("webs")}>${win(BX, BY, BW, BH)}
  <rect class="w-url" x="${BX + 85}" y="37" width="130" height="16" rx="8"/><text class="a-text a-text-xs a-muted" x="${BX + 150}" y="48.4" text-anchor="middle">${INSTALLATION.vistaHost}</text>${devices}
  <g class="w-page">${after}<g clip-path="url(#art-webs-split)">${before}</g></g>
  <g class="w-labels">${chip(SPLIT - 36.8, 246, "v2", { cls: "is-ink" })}${chip(SPLIT + 6, 246, "v3", { cls: "is-ink" })}</g></g>`;

// The slider: the line, the handle and the pointer that drags it.
const slider = `<g class="w-slider"><path class="w-line" d="M${SPLIT} ${PY}V${BY + BH}"/>
  <circle class="w-knob" cx="${SPLIT}" cy="163" r="12" filter="url(#art-webs-knob)"/><path class="w-arrows" d="M${SPLIT - 3} 159l-4 4 4 4M${SPLIT + 3} 159l4 4-4 4"/>
  <g class="w-cursor">${cursor(SPLIT + 5, 168)}</g></g>`;

// History: v3 approved above, v2 (the one compared) and the first.
const VX = 304, VY = 84, VW = 148, VH = 162, TL = VX + 20;
const versions = `<g class="w-versions" ${shadow("webs")}>${card(VX, VY, VW, VH, "", 12)}
  <text class="a-text" x="${VX + 14}" y="${VY + 22}">Versiones</text>
  <rect class="w-chosen" x="${VX + 6}" y="117" width="${VW - 12}" height="36" rx="8"/>
  <path class="w-track" d="M${TL} 135V214" pathLength="100"/>
  <g class="w-ver is-v3"><circle class="w-node is-on" cx="${TL}" cy="135" r="4.5"/><text class="a-text a-text-sm" x="${TL + 12}" y="132">v3</text><text class="a-text a-text-xs a-muted w-verdict" x="${TL + 12}" y="145">Aprobada · hoy</text></g>
  <g class="w-ver"><circle class="w-node is-cmp" cx="${TL}" cy="175" r="4"/><text class="a-text a-text-sm" x="${TL + 12}" y="172">v2</text><text class="a-text a-text-xs a-muted" x="${TL + 12}" y="185">12 oct</text></g>
  <g class="w-ver"><circle class="w-node" cx="${TL}" cy="214" r="3.5"/><text class="a-text a-text-sm a-muted" x="${TL + 12}" y="211">v1</text><text class="a-text a-text-xs a-muted" x="${TL + 12}" y="224">2 sep</text></g>
  <g class="w-ok">${check(VX + VW - 22, 135, 9)}</g></g>`;

// A short shadow for the handle: the common one is too wide for something so small.
const knobShadow = `<filter id="art-webs-knob" x="-100%" y="-100%" width="300%" height="300%"><feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#1a1a1a" flood-opacity="0.18"/></filter>`;
const split = `<clipPath id="art-webs-split"><rect class="w-split" x="${BX}" y="${PY}" width="${SPLIT - BX}" height="${BH - 26}"/></clipPath>`;

export default art("webs", `${backdrop("webs", { dots: true })}${browser}${slider}${versions}`,
  { defs: `${dotsPattern("webs", 20)}${shadowFilter("webs")}${knobShadow}${split}` });
