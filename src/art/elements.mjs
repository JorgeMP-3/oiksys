// Piezas comunes de las ilustraciones de Aplicaciones (src/art/<id>.mjs). Todas en el lienzo de
// 480 × 300, con las clases de public/art/base.css: los colores salen de los tokens del portal y
// valen en claro y en oscuro. Nada de estilos en línea (el CSP no los admite).
export const W = 480, H = 300;
const n = (v) => Math.round(v * 10) / 10;

// El SVG de una app: decorativo (el texto de la ficha ya lo cuenta), con sus ids prefijados.
export function art(id, body, { defs = "" } = {}) {
  return `<svg class="art art-${id}" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;
}

// Fondo del lienzo: el gris suave del portal, con o sin rejilla de puntos.
export const backdrop = (id, { dots = false } = {}) => `<rect class="a-backdrop" width="${W}" height="${H}"/>${dots ? `<rect width="${W}" height="${H}" fill="url(#art-${id}-dots)"/>` : ""}`;
export const dotsPattern = (id, gap = 18) => `<pattern id="art-${id}-dots" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse"><circle class="a-dot" cx="${gap / 2}" cy="${gap / 2}" r="1.1"/></pattern>`;
// Sombra suave para las ventanas y tarjetas que flotan. Su zona es el lienzo entero (con margen):
// medida en porcentaje de cada forma, se cortaba en las bajas y anchas y en las pequeñas.
export const shadowFilter = (id) => `<filter id="art-${id}-shadow" filterUnits="userSpaceOnUse" x="-60" y="-60" width="${W + 120}" height="${H + 120}"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#1a1a1a" flood-opacity="0.1"/></filter>`;
export const shadow = (id) => `filter="url(#art-${id}-shadow)"`;

// Una ventana de aplicación: marco, barra superior con tres puntos y, si se da, un título.
export function win(x, y, w, h, { title = "", cls = "", attrs = "" } = {}) {
  return `<g class="a-win${cls ? ` ${cls}` : ""}" ${attrs}><rect class="a-surface a-edge" x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/>
  <path class="a-edge" d="M${x} ${y + 26}H${x + w}"/>${[0, 1, 2].map((i) => `<circle class="a-chrome" cx="${x + 14 + i * 11}" cy="${y + 13}" r="3.2"/>`).join("")}
  ${title ? `<text class="a-text a-text-sm a-muted" x="${x + w / 2}" y="${y + 17}" text-anchor="middle">${title}</text>` : ""}</g>`;
}

// Tarjeta, línea de texto simulada y varias líneas seguidas.
export const card = (x, y, w, h, cls = "", r = 8) => `<rect class="a-surface a-edge${cls ? ` ${cls}` : ""}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
export const bar = (x, y, w, cls = "a-fill-line", h = 6) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}"/>`;
export const lines = (x, y, widths, { gap = 12, cls = "a-fill-line", h = 6 } = {}) => widths.map((w, i) => bar(x, y + i * gap, w, cls, h)).join("");

// Píldora con texto (estado, etiqueta, formato).
export function chip(x, y, text, { cls = "", w = text.length * 6.4 + 18, h = 20 } = {}) {
  return `<g class="a-chip${cls ? ` ${cls}` : ""}"><rect x="${n(x)}" y="${y}" width="${n(w)}" height="${h}" rx="${h / 2}"/><text class="a-text a-text-xs" x="${n(x + w / 2)}" y="${y + h / 2 + 3.6}" text-anchor="middle">${text}</text></g>`;
}

// Persona: círculo con sus iniciales.
export const avatar = (cx, cy, r = 11, initials = "") => `<g class="a-avatar"><circle cx="${cx}" cy="${cy}" r="${r}"/>${initials ? `<text class="a-text a-text-xs" x="${cx}" y="${cy + 3.5}" text-anchor="middle">${initials}</text>` : ""}</g>`;

// Puntero del ratón con la punta en (x, y).
export const cursor = (x, y, cls = "") => `<path class="a-cursor${cls ? ` ${cls}` : ""}" d="M${x} ${y}l0 17 4.6-4.4 3.4 7.6 3.2-1.4-3.3-7.4 6.4-.4z"/>`;

// Visto bueno: círculo amarillo con la marca.
export const check = (cx, cy, r = 11, cls = "") => `<g class="a-check${cls ? ` ${cls}` : ""}"><circle cx="${cx}" cy="${cy}" r="${r}"/><path d="M${n(cx - r * 0.42)} ${cy}l${n(r * 0.3)} ${n(r * 0.3)} ${n(r * 0.55)}-${n(r * 0.62)}"/></g>`;

// Destello de cuatro puntas.
export const spark = (cx, cy, s = 8, cls = "") => `<path class="a-spark${cls ? ` ${cls}` : ""}" d="M${cx} ${cy - s}C${cx + s * 0.15} ${cy - s * 0.15} ${cx + s * 0.15} ${cy - s * 0.15} ${cx + s} ${cy}C${cx + s * 0.15} ${cy + s * 0.15} ${cx + s * 0.15} ${cy + s * 0.15} ${cx} ${cy + s}C${cx - s * 0.15} ${cy + s * 0.15} ${cx - s * 0.15} ${cy + s * 0.15} ${cx - s} ${cy}C${cx - s * 0.15} ${cy - s * 0.15} ${cx - s * 0.15} ${cy - s * 0.15} ${cx} ${cy - s}Z"/>`;

// Icono de una app (public/brand/apps/<id>.svg) en una ficha neutra, centrado en (cx, cy): los iconos
// ya son amarillos, y sobre amarillo no se leían.
export const appIcon = (id, cx, cy, size = 44) => `<g class="a-appicon"><rect x="${n(cx - size / 2)}" y="${n(cy - size / 2)}" width="${size}" height="${size}" rx="${n(size * 0.28)}"/><image href="/brand/apps/${id}.svg" x="${n(cx - size * 0.32)}" y="${n(cy - size * 0.32)}" width="${n(size * 0.64)}" height="${n(size * 0.64)}"/></g>`;

// Línea de conexión con trazo que se puede dibujar (pathLength 100).
export const wire = (d, cls = "") => `<path class="a-wire${cls ? ` ${cls}` : ""}" d="${d}" pathLength="100"/>`;
