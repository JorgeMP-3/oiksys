// Illustration of Plane: the board of a campaign. The pointer takes «Piezas Tiguan» from «En curso» to «Hecho», it
// lands with its tick and the progress of the project goes up. Here everything is in its final place; the entrance
// (public/art/plane.js) starts from before the drag.
import { art, backdrop, dotsPattern, win, check, cursor, shadowFilter, shadow } from "./elements.mjs";

const COLS = [40, 178, 316], CW = 124, CY = 92;   // columnas: x, ancho y arriba
const TW = 112, TH = 48;                          // tarjeta de tarea
const slot = (i) => 120 + i * 56;                 // y of each slot of the column

// State of a column, as in Plane: an empty circle, half full or done.
const status = {
  todo: (cx, cy) => `<circle class="pl-st-todo" cx="${cx}" cy="${cy}" r="5"/>`,
  doing: (cx, cy) => `<circle class="pl-st-doing" cx="${cx}" cy="${cy}" r="5"/><path class="pl-st-half" d="M${cx} ${cy - 2.6}a2.6 2.6 0 0 1 0 5.2z"/>`,
  done: (cx, cy) => `<circle class="pl-st-done" cx="${cx}" cy="${cy}" r="5.6"/><path class="pl-st-mark" d="M${cx - 2.5} ${cy}l1.7 1.7 3.3-3.4"/>`,
};

// Counter of a column. If it changes, both numbers are there: the earlier one, hidden, comes out in the entrance.
const count = (x, now, before = "") => {
  const at = `x="${x + CW - 12}" y="${CY + 17}" text-anchor="end"`;
  return before
    ? `<text class="a-text a-text-xs a-muted pl-was" ${at}>${before}</text><text class="a-text a-text-xs a-muted pl-now" ${at}>${now}</text>`
    : `<text class="a-text a-text-xs a-muted" ${at}>${now}</text>`;
};

const column = (x, name, st, counter) => `<rect class="pl-col" x="${x}" y="${CY}" width="${CW}" height="230" rx="10"/>
  ${status[st](x + 14, CY + 13)}<text class="a-text a-text-sm pl-col-t" x="${x + 25}" y="${CY + 17}">${name}</text>${counter}`;

// A task: title, label and assignee. Absolute coordinates: the animation only moves its group.
const task = (x, y, title, tag, who) => `<g class="pl-task">
  <rect class="pl-card" x="${x}" y="${y}" width="${TW}" height="${TH}" rx="7"/>
  <text class="a-text a-text-sm" x="${x + 10}" y="${y + 19}">${title}</text>
  <rect class="pl-tag" x="${x + 10}" y="${y + 27}" width="${Math.round(tag.length * 5.4 + 12)}" height="14" rx="4"/>
  <text class="a-text a-text-xs pl-tag-t" x="${x + 16}" y="${y + 37.4}">${tag}</text>
  <circle class="pl-who pl-who-${who}" cx="${x + TW - 15}" cy="${y + 34}" r="6.5"/></g>`;

// The task that is dragged, already in «Hecho»: shadow on lifting it, border of selection and tick.
const [hx, hy] = [COLS[2] + 6, slot(0)];
const moved = `<g class="pl-drag"><rect class="pl-lift" x="${hx + 4}" y="${hy + 10}" width="${TW - 8}" height="${TH}" rx="9" filter="url(#art-plane-blur)"/>
  <g class="pl-tilt">${task(hx, hy, "Piezas Tiguan", "Meta", "a")}<rect class="pl-sel" x="${hx - 0.5}" y="${hy - 0.5}" width="${TW + 1}" height="${TH + 1}" rx="7.5"/></g>
  <circle class="pl-halo" cx="${hx + TW - 3}" cy="${hy + 3}" r="7.5"/>${check(hx + TW - 3, hy + 3, 7.5, "pl-ok")}</g>`;

// Progress of the project: a ring that starts at the top (pathLength 100) and its percentage.
const ring = (cx, cy, r) => `M${cx} ${cy - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}`;

const body = `${backdrop("plane", { dots: true })}
${win(28, 24, 424, 300, { title: "Plane", attrs: shadow("plane") })}
<text class="a-text a-muted" x="44" y="72">Campañas<tspan class="pl-crumb" dx="6">/</tspan><tspan class="pl-title" dx="6">Campaña de otoño</tspan></text>
<g class="pl-team">${["a", "b", "c"].map((who, i) => `<circle class="pl-who pl-who-${who}" cx="${356 + i * 12}" cy="68" r="8"/>`).join("")}</g>
<path class="pl-ring-track" d="${ring(404, 68, 6.5)}" pathLength="100"/><path class="pl-ring" d="${ring(404, 68, 6.5)}" pathLength="100"/>
<text class="a-text a-text-xs pl-was pl-pct" x="416" y="71.4">42 %</text><text class="a-text a-text-xs pl-now pl-pct" x="416" y="71.4">50 %</text>
${column(COLS[0], "Por hacer", "todo", count(COLS[0], "4"))}
${column(COLS[1], "En curso", "doing", count(COLS[1], "2", "3"))}
<rect class="pl-drop" x="${COLS[2]}" y="${CY}" width="${CW}" height="230" rx="10"/>
${column(COLS[2], "Hecho", "done", count(COLS[2], "6", "5"))}
<rect class="pl-slot" x="${hx}" y="${hy}" width="${TW}" height="${TH}" rx="7"/>
${task(COLS[0] + 6, slot(0), "Briefing T-Roc", "Diseño", "b")}
${task(COLS[0] + 6, slot(1), "Copys de Meta", "Meta", "c")}
${task(COLS[0] + 6, slot(2), "Landing Ibiza", "Web", "a")}
<g class="pl-doing">${task(COLS[1] + 6, slot(0), "Vídeo 15 s", "Vídeo", "c")}${task(COLS[1] + 6, slot(1), "Informe octubre", "Informe", "b")}</g>
<g class="pl-done">${task(hx, slot(1), "Fotos Formentor", "Diseño", "b")}${task(hx, slot(2), "Plan de medios", "Informe", "c")}</g>
${moved}
<g class="pl-cursor"><g class="pl-hover">${cursor(hx + 64, hy + 29)}</g></g>`;

export default art("plane", body, {
  defs: `${dotsPattern("plane")}${shadowFilter("plane")}<filter id="art-plane-blur" x="-30%" y="-40%" width="160%" height="180%"><feGaussianBlur stdDeviation="6"/></filter>`,
});
