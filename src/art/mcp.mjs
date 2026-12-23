// Illustration of the Plane MCP: you ask your assistant for something, the connector (MCP) takes the call to Plane and
// the new piece appears there. The connector, in the centre, is the hinge of the scene.
import { art, backdrop, dotsPattern, win, bar, check, spark } from "./elements.mjs";

const n = (v) => Math.round(v * 10) / 10;

// A chat bubble: round corners except the lower right one, tighter (you say it).
const bubble = (x, y, w, h, r = 12, t = 4) => `<path class="mcp-bubble" d="M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - t}A${t} ${t} 0 0 1 ${x + w - t} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z"/>`;

// A card of a Plane board: ring of state and two lines.
const planeCard = (y, widths, cls = "") => `<g class="mcp-card${cls ? ` ${cls}` : ""}"><rect class="a-surface a-edge" x="324" y="${y}" width="120" height="34" rx="8"/>
  <circle class="mcp-state" cx="335" cy="${y + 12}" r="3.5"/>${bar(344, y + 9, widths[0])}${bar(344, y + 21, widths[1], "a-fill-line mcp-faint")}</g>`;

// Icon of an app over a neutral card (that of appIcon is yellow over yellow and, so small, cannot be read).
const tile = (id, cx, cy, size = 26) => `<rect class="mcp-tile" x="${n(cx - size / 2)}" y="${n(cy - size / 2)}" width="${size}" height="${size}" rx="7"/><image href="/brand/apps/${id}.svg" x="${n(cx - size * 0.36)}" y="${n(cy - size * 0.36)}" width="${n(size * 0.72)}" height="${n(size * 0.72)}"/>`;

// The connector: a plug with its prongs towards Plane, inside its card.
const plug = (cx, cy) => `<path class="mcp-glyph" d="M${cx - 5} ${cy - 6}h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-7zM${cx + 4.5} ${cy - 3}h4.5M${cx + 4.5} ${cy + 3}h4.5M${cx - 5} ${cy}h-4.5"/>`;

const Y = 138; // the height of the cable: from the call in the assistant to the piece in Plane

// A soft shadow for what floats. That of elements.mjs is cut off in low and wide pieces (its region is 160 % of the
// height); this one covers the whole canvas.
const shadow = `filter="url(#art-mcp-shadow)"`;
const shadowDef = `<filter id="art-mcp-shadow" filterUnits="userSpaceOnUse" x="-40" y="-40" width="560" height="380"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#1a1a1a" flood-opacity="0.1"/></filter>`;

const defs = `${shadowDef}${dotsPattern("mcp", 16)}
<radialGradient id="art-mcp-glow"><stop class="mcp-glow-stop" offset="0" stop-opacity="0.32"/><stop class="mcp-glow-stop" offset="1" stop-opacity="0"/></radialGradient>`;

const body = `${backdrop("mcp", { dots: true })}<circle class="mcp-glow" cx="290" cy="${Y}" r="84" fill="url(#art-mcp-glow)"/>

<g class="mcp-chat">${win(24, 28, 244, 244, { title: "Tu asistente", attrs: shadow })}</g>
<g class="mcp-plane">${win(312, 58, 144, 196, { attrs: shadow })}
  <image href="/brand/apps/plane.svg" x="361" y="63" width="16" height="16"/><text class="a-text a-text-sm a-muted" x="380" y="75">Plane</text>
  <text class="a-text a-text-xs a-muted" x="324" y="104">Esta semana</text><text class="a-text a-text-xs a-muted" x="444" y="104" text-anchor="end">3</text></g>

<g class="mcp-ask">${bubble(96, 66, 158, 38)}
  <text class="a-text a-text-sm" x="108" y="81">Crea la pieza del Tiguan</text><text class="a-text a-text-sm" x="108" y="95">para el lunes</text></g>

<g class="mcp-bot"><circle class="a-surface a-edge" cx="44" cy="127" r="10"/>${spark(44, 127, 5.5)}</g>
<g class="mcp-tool"><rect class="a-surface a-edge" x="60" y="116" width="190" height="44" rx="10"/>${tile("plane", 81, Y)}
  <text class="a-text a-text-sm" x="102" y="134">Plane · crear pieza</text><text class="a-text a-text-xs a-muted" x="102" y="149">Tiguan · lunes 27</text>
  <g class="mcp-tool-ok">${check(232, Y, 7)}</g></g>
<g class="mcp-reply"><g><text class="a-text a-text-sm" x="60" y="182">Listo: ya está en Plane.</text></g><g>${bar(60, 192, 148, "a-fill-line mcp-faint")}</g><g>${bar(60, 204, 96, "a-fill-line mcp-faint")}</g></g>

<g class="mcp-input"><rect class="a-surface a-edge" x="36" y="232" width="220" height="28" rx="14"/>
  <text class="a-text a-text-sm a-muted" x="51" y="250">Responde…</text>
  <circle class="mcp-send" cx="242" cy="246" r="9"/><path class="mcp-send-arrow" d="M242 250.5v-9M238 245.5l4-4 4 4"/></g>

${planeCard(168, [62, 40], "mcp-old")}${planeCard(208, [50, 30], "mcp-old")}
<g class="mcp-new"><rect class="mcp-new-card" x="324" y="116" width="120" height="44" rx="8"/>
  <circle class="mcp-state is-new" cx="335" cy="130" r="3.5"/>
  <text class="a-text a-text-sm" x="344" y="133.5">Pieza Tiguan</text><text class="a-text a-text-xs a-muted" x="344" y="149">Lun 27</text>
  <g class="mcp-new-ok">${check(444, 116, 8)}</g></g>

<path class="mcp-wire" d="M250 ${Y}H324" pathLength="100"/>
<path class="mcp-comet" d="M250 ${Y}H324" pathLength="100"/>
<circle class="mcp-port" cx="250" cy="${Y}" r="3"/><circle class="mcp-port" cx="324" cy="${Y}" r="3"/>
<g class="mcp-node"><rect class="mcp-node-box" x="276" y="${Y - 14}" width="28" height="28" rx="8"/>${plug(289.5, Y)}</g>
<text class="a-text a-text-xs a-muted mcp-label" x="290" y="${Y + 30}" text-anchor="middle">MCP</text>`;

export default art("mcp", body, { defs });
