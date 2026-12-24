// Illustration of Incidencias: on the left, the form used to ask for something in a project; on the right, «Mis
// incidencias», where the new one is already «En curso» and has an answer. The drawing is the final state;
// public/art/issues.js tells how the request flies from the form to the list.
import { art, backdrop, dotsPattern, shadowFilter, shadow, card, win, avatar, cursor } from "./elements.mjs";

const n = (v) => Math.round(v * 10) / 10;

// States, as in Plane: pending (circle), in progress (half full) and done (with the mark).
const todo = (cx, cy) => `<circle class="i-st-todo" cx="${cx}" cy="${cy}" r="6"/>`;
const doing = (cx, cy) => `<g class="i-st-doing"><circle cx="${cx}" cy="${cy}" r="6"/><path d="M${cx} ${cy - 3.4}a3.4 3.4 0 0 1 0 6.8z"/></g>`;
const done = (cx, cy) => `<g class="i-st-done"><circle cx="${cx}" cy="${cy}" r="6.5"/><path d="M${cx - 2.7} ${cy}l1.9 1.9 3.5-3.6"/></g>`;

// A pill of state with its dot, aligned to the right at x.
function pill(right, y, text, cls, attrs = "") {
  const w = n(text.length * 5.6 + 26), x = n(right - w);
  const dot = `cx="${n(x + 11)}" cy="${y + 10}" r="3"`;
  return `<g class="i-pill ${cls}"${attrs}><rect x="${x}" y="${y}" width="${w}" height="20" rx="10"/>${cls === "is-doing" ? `<circle class="i-pulse" ${dot} opacity="0"/>` : ""}<circle class="i-pill-dot" ${dot}/><text class="a-text a-text-xs" x="${n(x + 19)}" y="${y + 13.4}">${text}</text></g>`;
}

// The form: project, title already written, description and «Enviar».
const FX = 28, FY = 44, FW = 178, FH = 214, IX = FX + 14, IW = FW - 28;
const form = `<g class="i-form" ${shadow("issues")}>${card(FX, FY, FW, FH, "", 12)}
  <text class="a-text" x="${IX}" y="${FY + 26}">Nueva incidencia</text>
  <g class="i-select"><rect class="i-field" x="${IX}" y="84" width="${IW}" height="26" rx="7"/><rect class="i-proj" x="${IX + 10}" y="93" width="8" height="8" rx="2.5"/>
    <text class="a-text a-text-sm" x="${IX + 24}" y="100.8">Web Grupo Ejemplo</text><path class="i-chev" d="M${IX + IW - 17} 95l3.5 3.5 3.5-3.5"/></g>
  <rect class="i-field" x="${IX}" y="118" width="${IW}" height="26" rx="7"/>
  <text class="a-text a-text-sm i-typed" x="${IX + 10}" y="134.8" clip-path="url(#art-issues-typing)">Banner del Tiguan</text>
  <rect class="i-field" x="${IX}" y="152" width="${IW}" height="56" rx="7"/>
  <g class="i-desc">${[118, 126, 74].map((w, i) => `<rect class="i-soft" x="${IX + 10}" y="${164 + i * 12}" width="${w}" height="4.5" rx="2.25"/>`).join("")}</g>
  <path class="i-clip" d="M${IX + 9} 228.5l-4.6 4.6a3 3 0 0 0 4.2 4.2l6-6a5 5 0 0 0-7-7l-5.6 5.6"/>
  <g class="i-send"><rect class="i-send-bg" x="${IX + IW - 72}" y="220" width="72" height="26" rx="7"/><text class="a-text a-text-sm i-send-text" x="${IX + IW - 36}" y="236.8" text-anchor="middle">Enviar</text></g></g>`;

// The list: the new one above, with its answer in a thread, and two earlier ones already done.
const LX = 222, LY = 30, LW = 230, LH = 240, RX = LX + 6, RW = LW - 12, SX = LX + 24, TX = LX + 38, PR = LX + LW - 14;
const fresh = `<g class="i-new"><rect class="a-surface" x="${RX}" y="94" width="${RW}" height="38" rx="8"/><rect class="i-new-on" x="${RX}" y="94" width="${RW}" height="38" rx="8"/>
  ${todo(SX, 113)}${doing(SX, 113)}
  <text class="a-text a-text-sm" x="${TX}" y="110">Banner del Tiguan</text><text class="a-text a-text-xs a-muted" x="${TX}" y="123">WEB-128 · ahora</text>
  ${pill(PR, 103, "Enviada", "is-sent", ' opacity="0"')}${pill(PR, 103, "En curso", "is-doing")}</g>`;
const reply = `<path class="i-thread" d="M${SX} 122V149a7 7 0 0 0 7 7h2" pathLength="100"/>
<g class="i-reply">${avatar(SX + 19, 156, 10, "LA")}<rect class="i-bubble" x="${SX + 34}" y="141" width="${PR - SX - 34}" height="30" rx="10"/>
  <text class="a-text a-text-sm" x="${SX + 45}" y="159.8">Me pongo con ello.</text></g>`;
const older = [["Fotos del nuevo Ibiza", "WEB-121", 182], ["Error en el formulario", "WEB-117", 220]].map(([t, id, y]) =>
  `<g class="i-old">${done(SX, y + 18)}<text class="a-text a-text-sm" x="${TX}" y="${y + 15}">${t}</text><text class="a-text a-text-xs a-muted" x="${TX}" y="${y + 28}">${id}</text></g>`).join("");
const list = `<g class="i-list" ${shadow("issues")}>${win(LX, LY, LW, LH, { title: "Incidencias" })}
  <text class="a-text" x="${LX + 14}" y="76">Mis incidencias</text><text class="a-text a-text-xs a-muted" x="${PR}" y="76" text-anchor="end">Recientes</text>
  <path class="i-sep" d="M${LX} 88H${LX + LW}"/>${older}${reply}</g>`;

const typing = `<clipPath id="art-issues-typing"><rect class="i-typing" x="${IX + 6}" y="122" width="${IW - 12}" height="20"/></clipPath>`;

export default art("issues", `${backdrop("issues", { dots: true })}${form}${list}${fresh}<g class="i-cursor">${cursor(178, 237)}</g>`,
  { defs: `${dotsPattern("issues", 20)}${shadowFilter("issues")}${typing}` });
