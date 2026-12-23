// Ilustración de Correo para agentes: tu buzón, las reglas que tú pones y el agente que contesta.
// Como el envío está apagado, la respuesta se queda en Borradores, firmada como de un agente.
import { art, backdrop, dotsPattern, win, bar, check, spark } from "./elements.mjs";

// Interruptor de una regla: encendido (amarillo, bola a la derecha) o apagado.
const toggle = (x, y, on, cls) => `<g class="co-toggle ${cls}"><rect class="co-track" x="${x}" y="${y}" width="24" height="13" rx="6.5"/>
  <rect class="co-track-on" x="${x}" y="${y}" width="24" height="13" rx="6.5"${on ? "" : ` opacity="0"`}/>
  <circle class="co-knob" cx="${on ? x + 17.5 : x + 6.5}" cy="${y + 6.5}" r="4.6"/></g>`;

// Una fila de la bandeja: persona, remitente y asunto (o líneas simuladas).
const row = (y, { initials = "", name = "", subject = "", time = "", widths = [70, 110], cls = "" } = {}) => `<g class="co-row${cls ? ` ${cls}` : ""}">
  <circle class="co-face" cx="132" cy="${y + 21}" r="10"/>${initials ? `<text class="a-text a-text-xs co-initials" x="132" y="${y + 24.5}" text-anchor="middle">${initials}</text>` : ""}
  ${name ? `<text class="a-text a-text-sm" x="150" y="${y + 18}">${name}</text><text class="a-text a-text-xs a-muted" x="150" y="${y + 32}">${subject}</text><text class="a-text a-text-xs a-muted" x="312" y="${y + 18}" text-anchor="end">${time}</text>`
    : `${bar(150, y + 12, widths[0])}${bar(150, y + 25, widths[1], "a-fill-line co-faint")}`}</g>`;

// Candado pequeño para el botón de enviar, que está bloqueado por la regla.
const lock = (x, y) => `<g class="co-lock"><rect x="${x}" y="${y + 4}" width="9" height="7" rx="1.6"/><path d="M${x + 2} ${y + 4}v-1.6a2.5 2.5 0 0 1 5 0v1.6"/></g>`;

// Sombra suave de lo que flota. La de elements.mjs se recorta en piezas bajas y anchas (su
// región es un 160 % del alto); esta cubre el lienzo entero.
const shadow = `filter="url(#art-correo-shadow)"`;
const shadowDef = `<filter id="art-correo-shadow" filterUnits="userSpaceOnUse" x="-40" y="-40" width="560" height="380"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#1a1a1a" flood-opacity="0.1"/></filter>`;

const defs = `${shadowDef}${dotsPattern("correo", 16)}
<radialGradient id="art-correo-glow"><stop class="co-glow-stop" offset="0" stop-opacity="0.3"/><stop class="co-glow-stop" offset="1" stop-opacity="0"/></radialGradient>`;

const body = `${backdrop("correo", { dots: true })}
<circle class="co-glow" cx="342" cy="190" r="150" fill="url(#art-correo-glow)"/>

<g class="co-mail">${win(24, 28, 300, 244, { title: "Correo", attrs: shadow })}
  <path class="co-split" d="M112 54V272"/>
  <text class="a-text a-text-sm" x="36" y="74">Entrada</text><text class="a-text a-text-xs a-muted" x="102" y="74" text-anchor="end">3</text>
  <g class="co-drafts"><rect class="co-drafts-on" x="30" y="84" width="78" height="22" rx="6"/></g>
  <text class="a-text a-text-sm" x="36" y="99">Borradores</text>
  <text class="a-text a-text-sm a-muted" x="36" y="124">Enviados</text></g>
<text class="a-text a-text-xs co-count" x="102" y="99" text-anchor="end">1</text>

<g class="co-list"><rect class="co-picked" x="113" y="55" width="210" height="44"/>
  ${row(55, { initials: "LG", name: "Laura Gil", subject: "Oferta del Tiguan", time: "9:41" })}
  ${row(99, { widths: [64, 104] })}${row(143, { widths: [78, 92] })}${row(187, { widths: [56, 112] })}${row(231, { widths: [70, 84] })}</g>

<g class="co-rules">
  <rect class="a-surface a-edge" x="344" y="28" width="112" height="66" rx="10" ${shadow}/>
  <text class="a-text a-text-xs a-muted" x="356" y="46">Tus reglas</text>
  <text class="a-text a-text-sm" x="356" y="66">Leer</text>${toggle(420, 57, true, "is-read")}
  <text class="a-text a-text-sm" x="356" y="85">Enviar</text>${toggle(420, 76, false, "is-send")}</g>

<g class="co-draft">
  <rect class="a-surface a-edge" x="228" y="106" width="228" height="166" rx="12" ${shadow}/>
  <circle class="a-surface a-edge" cx="247" cy="121" r="9"/>${spark(247, 121, 5)}
  <text class="a-text a-text-sm" x="262" y="125">Re: Oferta del Tiguan</text>
  <path class="co-split" d="M228 136H456M240 160H444"/>
  <text class="a-text a-text-xs a-muted" x="240" y="152">Para</text><text class="a-text a-text-sm" x="266" y="152">Laura Gil</text>
  <g class="co-lines">${bar(240, 172, 186, "a-fill-line co-ink-line")}${bar(240, 184, 168, "a-fill-line co-ink-line")}${bar(240, 196, 110, "a-fill-line co-ink-line")}</g>
  <g class="co-sign">${spark(244, 214, 4)}<text class="a-text a-text-xs a-muted" x="252" y="217.5">Enviado por un agente</text></g>
  <g class="co-send"><rect x="240" y="236" width="66" height="24" rx="12"/>${lock(250, 241)}<text class="a-text a-text-xs a-muted" x="264" y="251.5">Enviar</text></g>
  <g class="co-saved"><rect class="co-saved-bg" x="336" y="236" width="108" height="24" rx="12"/>${check(349, 248, 6)}<text class="a-text a-text-xs" x="360" y="251.5">En Borradores</text></g></g>`;

export default art("correo", body, { defs });
