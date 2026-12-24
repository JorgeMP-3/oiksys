// Common pieces of the illustrations of Aplicaciones (src/art/<id>.mjs). All on the canvas of 480 × 300, with the
// classes of public/art/base.css: the colours come from the portal's tokens and work in light and in dark. No inline
// styles (the CSP does not admit them).
export const W = 480, H = 300;
const n = (v) => Math.round(v * 10) / 10;

// The SVG of an app: decorative (the text of the card already says it), with its ids prefixed.
export function art(id, body, { defs = "" } = {}) {
  return `<svg class="art art-${id}" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;
}

// Background of the canvas: the portal's soft grey, with or without a grid of dots.
export const backdrop = (id, { dots = false } = {}) => `<rect class="a-backdrop" width="${W}" height="${H}"/>${dots ? `<rect width="${W}" height="${H}" fill="url(#art-${id}-dots)"/>` : ""}`;
export const dotsPattern = (id, gap = 18) => `<pattern id="art-${id}-dots" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse"><circle class="a-dot" cx="${gap / 2}" cy="${gap / 2}" r="1.1"/></pattern>`;
// A soft shadow for the windows and cards that float. Its region is the whole canvas (with a margin): measured as a
// percentage of each shape, it was cut off in low and wide ones and in small ones.
export const shadowFilter = (id) => `<filter id="art-${id}-shadow" filterUnits="userSpaceOnUse" x="-60" y="-60" width="${W + 120}" height="${H + 120}"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#1a1a1a" flood-opacity="0.1"/></filter>`;
export const shadow = (id) => `filter="url(#art-${id}-shadow)"`;

// A window of an application: frame, top bar with three dots and, if given, a title.
export function win(x, y, w, h, { title = "", cls = "", attrs = "" } = {}) {
  return `<g class="a-win${cls ? ` ${cls}` : ""}" ${attrs}><rect class="a-surface a-edge" x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/>
  <path class="a-edge" d="M${x} ${y + 26}H${x + w}"/>${[0, 1, 2].map((i) => `<circle class="a-chrome" cx="${x + 14 + i * 11}" cy="${y + 13}" r="3.2"/>`).join("")}
  ${title ? `<text class="a-text a-text-sm a-muted" x="${x + w / 2}" y="${y + 17}" text-anchor="middle">${title}</text>` : ""}</g>`;
}

// A card, a simulated line of text and several lines in a row.
export const card = (x, y, w, h, cls = "", r = 8) => `<rect class="a-surface a-edge${cls ? ` ${cls}` : ""}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
export const bar = (x, y, w, cls = "a-fill-line", h = 6) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}"/>`;
export const lines = (x, y, widths, { gap = 12, cls = "a-fill-line", h = 6 } = {}) => widths.map((w, i) => bar(x, y + i * gap, w, cls, h)).join("");

// A pill with text (state, label, format).
export function chip(x, y, text, { cls = "", w = text.length * 6.4 + 18, h = 20 } = {}) {
  return `<g class="a-chip${cls ? ` ${cls}` : ""}"><rect x="${n(x)}" y="${y}" width="${n(w)}" height="${h}" rx="${h / 2}"/><text class="a-text a-text-xs" x="${n(x + w / 2)}" y="${y + h / 2 + 3.6}" text-anchor="middle">${text}</text></g>`;
}

// A person: a circle with their initials.
export const avatar = (cx, cy, r = 11, initials = "") => `<g class="a-avatar"><circle cx="${cx}" cy="${cy}" r="${r}"/>${initials ? `<text class="a-text a-text-xs" x="${cx}" y="${cy + 3.5}" text-anchor="middle">${initials}</text>` : ""}</g>`;

// The mouse pointer with its tip at (x, y).
export const cursor = (x, y, cls = "") => `<path class="a-cursor${cls ? ` ${cls}` : ""}" d="M${x} ${y}l0 17 4.6-4.4 3.4 7.6 3.2-1.4-3.3-7.4 6.4-.4z"/>`;

// A tick: a yellow circle with the mark.
export const check = (cx, cy, r = 11, cls = "") => `<g class="a-check${cls ? ` ${cls}` : ""}"><circle cx="${cx}" cy="${cy}" r="${r}"/><path d="M${n(cx - r * 0.42)} ${cy}l${n(r * 0.3)} ${n(r * 0.3)} ${n(r * 0.55)}-${n(r * 0.62)}"/></g>`;

// Destello de cuatro puntas.
export const spark = (cx, cy, s = 8, cls = "") => `<path class="a-spark${cls ? ` ${cls}` : ""}" d="M${cx} ${cy - s}C${cx + s * 0.15} ${cy - s * 0.15} ${cx + s * 0.15} ${cy - s * 0.15} ${cx + s} ${cy}C${cx + s * 0.15} ${cy + s * 0.15} ${cx + s * 0.15} ${cy + s * 0.15} ${cx} ${cy + s}C${cx - s * 0.15} ${cy + s * 0.15} ${cx - s * 0.15} ${cy + s * 0.15} ${cx - s} ${cy}C${cx - s * 0.15} ${cy - s * 0.15} ${cx - s * 0.15} ${cy - s * 0.15} ${cx} ${cy - s}Z"/>`;

// Icon of an app (public/brand/apps/<id>.svg) on a neutral card, centred at (cx, cy): the icons are already yellow, and
// over yellow they could not be read.
export const appIcon = (id, cx, cy, size = 44) => `<g class="a-appicon"><rect x="${n(cx - size / 2)}" y="${n(cy - size / 2)}" width="${size}" height="${size}" rx="${n(size * 0.28)}"/><image href="/brand/apps/${id}.svg" x="${n(cx - size * 0.32)}" y="${n(cy - size * 0.32)}" width="${n(size * 0.64)}" height="${n(size * 0.64)}"/></g>`;

// A connecting line whose stroke can be drawn (pathLength 100).
export const wire = (d, cls = "") => `<path class="a-wire${cls ? ` ${cls}` : ""}" d="${d}" pathLength="100"/>`;
