// Ilustración de Vaultwarden: la bóveda del equipo, con una colección compartida y sus accesos
// ocultos, y al lado el inicio de sesión del navegador que la extensión rellena con uno de ellos.
// El dibujo es el estado final; public/art/vault.js lo pone en marcha.
import { art, backdrop, dotsPattern, shadowFilter, shadow, win, avatar, cursor } from "./elements.mjs";

const n = (v) => Math.round(v * 10) / 10;

// Contraseña oculta: solo puntos, nunca una que parezca de verdad.
const masked = (x, cy, count = 8, { gap = 7.5, r = 2.1, cls = "v-dot" } = {}) =>
  Array.from({ length: count }, (_, i) => `<circle class="${cls}" cx="${n(x + i * gap)}" cy="${cy}" r="${r}"/>`).join("");

// Iconos de trazo fino: candado, carpeta compartida, copiar y llave.
const lockIcon = (x, y) => `<g class="v-icon v-icon-muted"><rect x="${x}" y="${y + 4.5}" width="9" height="7" rx="1.8"/><path d="M${x + 2} ${y + 4.5}v-1.8a2.5 2.5 0 0 1 5 0v1.8"/></g>`;
const folderIcon = (x, y) => `<g class="v-icon"><path d="M${x} ${y + 3}a2 2 0 0 1 2-2h4l2 2.4h6a2 2 0 0 1 2 2V${y + 13}a2 2 0 0 1-2 2H${x + 2}a2 2 0 0 1-2-2z"/><circle cx="${x + 9}" cy="${y + 8.4}" r="1.6"/><path d="M${x + 5.6} ${y + 13}a3.4 3.4 0 0 1 6.8 0"/></g>`;
const copyIcon = (x, y) => `<g class="v-icon"><rect x="${x + 3}" y="${y}" width="7.5" height="9" rx="1.8"/><path d="M${x} ${y + 3.2}v6.3a1.8 1.8 0 0 0 1.8 1.8h5.2"/></g>`;
const keyIcon = (cx, cy) => `<g class="v-key"><circle cx="${n(cx - 2.6)}" cy="${cy}" r="2.3"/><path d="M${n(cx - 0.3)} ${cy}h5m-1.6 0v2.4"/></g>`;

// La colección: accesos de los concesionarios. El segundo es el que se rellena.
const ROWS = [["G", "Google Ads", 62], ["M", "Meta Business", 52], ["W", "Web Autodemo", 70], ["C", "CRM Ejemplo", 46]];
const ACTIVE = 1, X = 28, Y = 36, WW = 262, WH = 232, ROW0 = 116, RH = 36;

function row([letter, name, user], i) {
  const y = ROW0 + i * RH, cy = y + 18, on = i === ACTIVE;
  return `<g class="v-row${on ? " is-on" : ""}">${on ? `<rect class="v-row-on" x="${X + 6}" y="${y + 2}" width="${WW - 12}" height="${RH - 4}" rx="8"/>` : ""}
  <rect class="v-tile" x="42" y="${cy - 12}" width="24" height="24" rx="7"/><text class="a-text a-text-xs v-letter" x="54" y="${n(cy + 3.4)}" text-anchor="middle">${letter}</text>
  <text class="a-text a-text-sm" x="76" y="${n(cy - 1.5)}">${name}</text><rect class="v-soft" x="76" y="${n(cy + 4)}" width="${user}" height="4.5" rx="2.25"/>
  <g class="v-masked">${masked(166, cy, 8, { cls: on ? "v-dot is-ink" : "v-dot" })}</g>
  ${on ? `<g class="v-btn"><rect class="v-btn-bg" x="242" y="${cy - 11}" width="22" height="22" rx="6"/>${copyIcon(247.5, cy - 5.6)}</g>` : ""}</g>`;
}

// Inicio de sesión en el navegador: el usuario ya está, la contraseña la pone la extensión.
const LX = 274, LY = 104, LW = 178, LH = 148, FX = LX + 14, FW = LW - 28, PCY = 196;
const login = `<g class="v-login" ${shadow("vault")}><rect class="a-surface a-edge" x="${LX}" y="${LY}" width="${LW}" height="${LH}" rx="12"/>
  <text class="a-text" x="${FX}" y="${LY + 24}">Iniciar sesión</text><text class="a-text a-text-xs a-muted" x="${FX}" y="${LY + 38}">Meta Business</text>
  <rect class="v-field" x="${FX}" y="152" width="${FW}" height="24" rx="6"/><rect class="v-soft is-strong" x="${FX + 10}" y="161.8" width="64" height="4.5" rx="2.25"/>
  <rect class="v-halo" x="${FX - 2.5}" y="${PCY - 14.5}" width="${FW + 5}" height="29" rx="8"/>
  <rect class="v-field" x="${FX}" y="${PCY - 12}" width="${FW}" height="24" rx="6"/><rect class="v-focus" x="${FX}" y="${PCY - 12}" width="${FW}" height="24" rx="6"/>
  <g class="v-filled">${masked(FX + 11, PCY, 8, { gap: 8, r: 2.3, cls: "v-dot is-ink" })}</g>
  <g class="v-go"><rect class="v-go-bg" x="${FX}" y="218" width="${FW}" height="22" rx="6"/><text class="a-text a-text-sm v-go-text" x="${FX + FW / 2}" y="232.6" text-anchor="middle">Entrar</text></g></g>`;

// La llave de la extensión: sale del acceso de la bóveda y se queda en el campo que ha rellenado.
const token = `<g class="v-token"><circle cx="424" cy="${PCY}" r="8.5"/>${keyIcon(424, PCY)}</g>`;

const vault = `<g class="v-vault" ${shadow("vault")}>${win(X, Y, WW, WH)}
<g class="v-title">${lockIcon(124, Y + 6)}<text class="a-text a-text-sm a-muted" x="138" y="${Y + 17}">Vaultwarden</text></g>
<g class="v-head"><rect class="v-tile is-y" x="42" y="74" width="28" height="28" rx="8"/>${folderIcon(46, 80)}
  <text class="a-text" x="80" y="86">Concesionarios</text><text class="a-text a-text-xs a-muted" x="80" y="99">Colección compartida</text></g>
<g class="v-team">${[["AR", 207], ["MP", 225], ["JM", 243]].map(([t, cx]) => avatar(cx, 88, 10, t)).join("")}<g class="v-more"><circle cx="261" cy="88" r="10"/><text class="a-text a-text-xs a-muted" x="261" y="91.4" text-anchor="middle">+2</text></g></g>
<path class="v-sep" d="M${X} 112H${X + WW}"/>
${ROWS.map(row).join("")}</g>`;

const glow = `<radialGradient id="art-vault-glow"><stop class="v-glow-in" offset="0"/><stop class="v-glow-out" offset="1"/></radialGradient>`;

export default art("vault", `${backdrop("vault", { dots: true })}<ellipse class="v-glow" cx="372" cy="190" rx="130" ry="96" fill="url(#art-vault-glow)"/>
${vault}${login}${token}<g class="v-cursor">${cursor(255, 175)}</g>`, { defs: `${dotsPattern("vault", 20)}${shadowFilter("vault")}${glow}` });
