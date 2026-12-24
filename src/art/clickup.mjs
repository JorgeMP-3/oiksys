// Illustration of ClickUp (archive): your assistant searches the archive of campaigns, that of the year asked for comes
// out of the drawer and opens, read-only. Nothing is created or changed.
import { art, backdrop, dotsPattern, bar, spark } from "./elements.mjs";

const n = (v) => Math.round(v * 10) / 10;

// A folder hanging in the drawer: body and tab with the year. The drawer covers the lower part. That of the year asked
// for has the lit tab on top (so it can be lit alone).
const folder = (top, tabX, year, { cls = "", lit = false, rows = [] } = {}) => {
  const d = `M50 ${top + 6}a6 6 0 0 1 6-6H${tabX}v-10a4 4 0 0 1 4-4h36a4 4 0 0 1 4 4v10H212a6 6 0 0 1 6 6V214H50z`;
  return `<g class="cu-folder${cls ? ` ${cls}` : ""}"><path class="cu-folder-body" d="${d}"/>
  <text class="a-text a-text-xs a-muted" x="${tabX + 22}" y="${top - 3.6}" text-anchor="middle">${year}</text>
  ${rows.map((w, i) => bar(62, top + 12 + i * 10, w, "a-fill-line cu-faint", 5)).join("")}
  ${lit ? `<g class="cu-lit"><path class="cu-lit-edge" d="${d}"/><path class="cu-tab-on" d="M${tabX} ${top}v-10a4 4 0 0 1 4-4h36a4 4 0 0 1 4 4v10z"/><text class="a-text a-text-xs cu-year-on" x="${tabX + 22}" y="${top - 3.6}" text-anchor="middle">${year}</text></g>` : ""}</g>`;
};

// The eye of «solo lectura», on its yellow button (it reads the same over the light pill and the dark one).
const eye = (cx, cy) => `<circle class="cu-eye-bg" cx="${cx}" cy="${cy}" r="7.5"/><g class="cu-eye"><path class="cu-eye-line" d="M${cx - 4.6} ${cy}c2.3-3.3 6.9-3.3 9.2 0-2.3 3.3-6.9 3.3-9.2 0z"/><circle class="cu-eye-dot" cx="${cx}" cy="${cy}" r="1.4"/></g>`;

// A finished task of the archived campaign: a grey tick and its name.
const task = (y, text) => `<g class="cu-task"><circle class="cu-done" cx="271" cy="${y - 3.5}" r="6"/><path class="cu-done-mark" d="M268.4 ${y - 3.5}l1.8 1.8 3.4-3.6"/><text class="a-text a-text-sm" x="284" y="${y}">${text}</text></g>`;

// Thumbnail of a file: frame, sun and mountain.
const thumb = (x, y, cls = "") => `<g class="cu-thumb${cls ? ` ${cls}` : ""}"><rect class="cu-thumb-bg" x="${x}" y="${y}" width="44" height="32" rx="6"/>
  <circle class="cu-thumb-ink" cx="${x + 12}" cy="${y + 10}" r="3"/><path class="cu-thumb-ink" d="M${x + 6} ${y + 27}l10-10 7 6 5-4 10 8z"/></g>`;

// Icon of the app over a neutral card, as in the other scenes.
const tile = (id, cx, cy, size = 28) => `<rect class="cu-tile" x="${n(cx - size / 2)}" y="${n(cy - size / 2)}" width="${size}" height="${size}" rx="8"/><image href="/brand/apps/${id}.svg" x="${n(cx - size * 0.36)}" y="${n(cy - size * 0.36)}" width="${n(size * 0.72)}" height="${n(size * 0.72)}"/>`;

const Y = 154; // the cable that joins the folder and its card

// A soft shadow for what floats. That of elements.mjs is cut off in low and wide pieces (its region is 160 % of the
// height); this one covers the whole canvas.
const shadow = `filter="url(#art-clickup-shadow)"`;
const shadowDef = `<filter id="art-clickup-shadow" filterUnits="userSpaceOnUse" x="-40" y="-40" width="560" height="380"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#1a1a1a" flood-opacity="0.1"/></filter>`;

const defs = `${shadowDef}${dotsPattern("clickup", 16)}
<radialGradient id="art-clickup-glow"><stop class="cu-glow-stop" offset="0" stop-opacity="0.3"/><stop class="cu-glow-stop" offset="1" stop-opacity="0"/></radialGradient>`;

const body = `${backdrop("clickup", { dots: true })}
<circle class="cu-glow" cx="134" cy="${Y}" r="100" fill="url(#art-clickup-glow)"/>

<g class="cu-ask"><rect class="a-surface a-edge" x="40" y="34" width="178" height="34" rx="17" ${shadow}/>
  ${spark(59, 51, 6)}<text class="a-text a-text-sm cu-query" x="73" y="55">Tiguan 2024</text><rect class="cu-caret" x="137" y="44" width="1.5" height="14" rx="0.75"/>
  <circle class="cu-glass" cx="198" cy="50" r="4.5"/><path class="cu-glass" d="M201.3 53.3l3 3"/></g>

<path class="cu-hint" d="M130 72V112"/>
<g class="cu-drawer">
  ${folder(124, 60, "2023", { cls: "is-back" })}${folder(130, 108, "2024", { cls: "is-picked", lit: true, rows: [64, 40] })}${folder(172, 156, "2025", { rows: [52, 30] })}
  <rect class="a-surface a-edge" x="40" y="206" width="188" height="58" rx="12" ${shadow}/>
  <rect class="cu-plate" x="100" y="216" width="68" height="18" rx="5"/><text class="a-text a-text-xs a-muted" x="134" y="228.5" text-anchor="middle">Campañas</text>
  <rect class="cu-handle" x="112" y="242" width="44" height="7" rx="3.5"/></g>

<path class="cu-wire" d="M218 ${Y}H252" pathLength="100"/>
<circle class="cu-port" cx="218" cy="${Y}" r="3"/><circle class="cu-port" cx="252" cy="${Y}" r="3"/>

<g class="cu-card">
  <rect class="a-surface a-edge" x="252" y="34" width="204" height="230" rx="12" ${shadow}/>
  ${tile("clickup", 278, 60)}
  <text class="a-text cu-title" x="300" y="57">Campaña Tiguan</text><text class="a-text a-text-xs a-muted" x="300" y="71">Primavera 2024 · archivada</text>
  <path class="cu-split" d="M252 88H456"/>
  <g class="cu-lock"><rect class="cu-lock-bg" x="264" y="98" width="90" height="22" rx="11"/>${eye(276, 109)}<text class="a-text a-text-xs cu-lock-text" x="289" y="112.5">Solo lectura</text></g>
  <g class="cu-tasks">${task(144, "Briefing")}${task(166, "Piezas y formatos")}${task(188, "Resultados")}</g>
  <g class="cu-files">${thumb(264, 206)}${thumb(314, 206, "is-key")}${thumb(364, 206)}<text class="a-text a-text-xs a-muted" x="430" y="226" text-anchor="middle">+5</text></g></g>`;

export default art("clickup", body, { defs });
