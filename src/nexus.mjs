// Front page with no session: NEXO in the centre and the applications around it, joined by thin beams where the light
// travels. The symbol is that of simbolo-nexo.svg (ring and two waves), not redrawn. There are two stages of the same
// drawing, wide (desktop) and tall (phone); the CSS shows one. The SVG is painted in its final state: so it is seen
// with no JavaScript, with reduced motion or once already seen. public/nexus.js (GSAP) brings it in, once per browser
// session.
import { esc } from "./render.mjs";

// From left to right: what lives inside Plane, the team in the centre, what belongs to the AI assistant.
const ORDER = ["plane", "anuncios", "crm", "tableros", "administracion", "correo", "mcp"];
const ARC = [180, 148, 114, 90, 66, 32, 0];
const LAYOUTS = {
  // On the wide one, the apps form an arc under NEXO.
  wide: { W: 1200, H: 460, C: [600, 165], hub: 112, halo: 146, symbol: 158, tile: 68, labels: true,
    at: (i) => [600 + 440 * Math.cos((ARC[i] * Math.PI) / 180), 165 + 225 * Math.sin((ARC[i] * Math.PI) / 180)] },
  // On the phone, four above and three below.
  tall: { W: 380, H: 600, C: [190, 300], hub: 74, halo: 96, symbol: 98, tile: 56, labels: false,
    at: (i) => (i < 4 ? [55 + i * 90, 58] : [80 + (i - 4) * 110, 542]) },
};
const r1 = (n) => Math.round(n * 10) / 10;

// The strokes of the symbol: the ring and the two waves.
export function symbolParts(svg) {
  const d = /fill="#FBBE0A"[^>]*\sd="([^"]*)"/.exec(svg)?.[1];
  const sub = d?.split(/(?=M)/).map((s) => s.trim()).filter(Boolean) ?? [];
  if (sub.length !== 3) throw new Error(`simbolo-nexo.svg: se esperaban 3 trazos (anillo y dos ondas), hay ${sub.length}`);
  return { ring: sub[0], waves: [sub[1], sub[2]] };
}

// A beam from the app to the halo of NEXO: it leaves the app straight and enters the halo towards the centre.
function beam(node, { C, halo, tile }) {
  const dx = C[0] - node[0], dy = C[1] - node[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
  const s = [node[0] + ux * (tile / 2 + 6), node[1] + uy * (tile / 2 + 6)], e = [C[0] - ux * halo, C[1] - uy * halo];
  const dist = Math.hypot(e[0] - s[0], e[1] - s[1]);
  const c1 = Math.abs(e[1] - s[1]) > Math.abs(e[0] - s[0]) * 0.5 ? [s[0], s[1] + Math.sign(e[1] - s[1]) * dist * 0.45] : [s[0] + Math.sign(e[0] - s[0]) * dist * 0.45, s[1]];
  const c2 = [e[0] - ux * dist * 0.35, e[1] - uy * dist * 0.35];
  const f = (p) => p.map(r1).join(" ");
  return `M${f(s)}C${f(c1)} ${f(c2)} ${f(e)}`;
}

function stage(kind, { ring, waves }, apps) {
  const L = LAYOUTS[kind], [cx, cy] = L.C, k = L.symbol / 1628, id = (n) => `nx-${n}-${kind}`;
  const t = L.tile, links = apps.map((app, i) => {
    const [x, y] = L.at(i).map(r1);
    return `<a class="nx-link" href="/aplicaciones/#app-${esc(app.id)}" aria-label="${esc(`${app.name}: ${app.tagline}`)}">
    <path class="nx-beam" d="${beam([x, y], L)}" pathLength="100"/><path class="nx-beam-light" d="${beam([x, y], L)}" pathLength="100"/>
    <g class="nx-tile"><rect class="nx-tile-bg" x="${x - t / 2}" y="${y - t / 2}" width="${t}" height="${t}" rx="${t * 0.27}" filter="url(#${id("shadow")})"/><rect class="nx-tile-flash" x="${x - t / 2}" y="${y - t / 2}" width="${t}" height="${t}" rx="${t * 0.27}"/><image href="/brand/apps/${esc(app.id)}.svg" x="${x - t * 0.28}" y="${y - t * 0.28}" width="${t * 0.56}" height="${t * 0.56}"/></g>
    ${L.labels ? `<text class="nx-label" x="${x}" y="${y + t / 2 + 24}">${esc(app.name)}</text>` : ""}</a>`;
  }).join("");
  return `<svg class="nx-stage nx-stage-${kind}" viewBox="0 0 ${L.W} ${L.H}" role="group" aria-label="{company} {MARCA} conecta ${esc(apps.map((a) => a.name).join(", "))}">
  <defs><radialGradient id="${id("glow")}"><stop offset="0" stop-color="#FBBE0A" stop-opacity="0.22"/><stop offset="1" stop-color="#FBBE0A" stop-opacity="0"/></radialGradient>
  <filter id="${id("shadow")}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="6" stdDeviation="9" flood-color="#1a1a1a" flood-opacity="0.08"/></filter>
  <mask id="${id("ring")}" maskUnits="userSpaceOnUse" x="-100" y="-100" width="1828" height="1300"><path class="nx-ring-draw" d="M640 1025A513 513 0 1 1 1033 1008" pathLength="100" fill="none" stroke="#fff" stroke-width="130"/></mask></defs>
  <circle class="nx-glow" cx="${cx}" cy="${cy}" r="${L.halo * 1.9}" fill="url(#${id("glow")})"/>
  <circle class="nx-halo" cx="${cx}" cy="${cy}" r="${L.halo}" pathLength="100"/>
  <circle class="nx-halo-flash" cx="${cx}" cy="${cy}" r="${L.halo}"/>
  <circle class="nx-hub" cx="${cx}" cy="${cy}" r="${L.hub}" filter="url(#${id("shadow")})"/>
  <g class="nx-symbol" role="img" aria-label="{company} {MARCA}" transform="translate(${r1(cx - 814 * k)} ${r1(cy - 718 * k)}) scale(${k.toFixed(5)})" fill="#FBBE0A">
    <path class="nx-ring" mask="url(#${id("ring")})" d="${ring}"/><path class="nx-wave" d="${waves[0]}"/><path class="nx-wave" d="${waves[1]}"/>
  </g>
  <g class="nx-links">${links}</g></svg>`;
}

export function nexusHero({ symbol, apps }) {
  const parts = symbolParts(symbol), byId = Object.fromEntries(apps.map((a) => [a.id, a]));
  const shown = ORDER.map((id) => byId[id]).filter(Boolean);
  return `<figure class="nx-nexus" data-nexus data-nexus-src="/nexus.js">${stage("wide", parts, shown)}${stage("tall", parts, shown)}</figure>`;
}
