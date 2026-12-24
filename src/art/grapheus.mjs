// Illustration of Grapheus: the master piece of a campaign, approved, and beside it the same piece in its formats
// (9:16, 16:9, 4:5 and 1:1), like artboards on a canvas. The entrance (public/art/grapheus.js) selects the master,
// approves it and takes the formats out of it.
import { art, backdrop, dotsPattern, spark, check, shadowFilter, shadow } from "./elements.mjs";

const n = (v) => Math.round(v * 10) / 10;

// A car in profile (an SUV) in a box of 100 × 37, with its wheels resting at y = 36.6.
const CAR = `<ellipse class="gr-ground" cx="50" cy="36.4" rx="47" ry="1.6"/>
  <path class="gr-car" d="M3.5 26c-.3-4-.1-7.5 1.1-10 1.4-3 3.9-6 7.4-8 5-2.8 11-3.6 18-3.6h20c5 0 8.5 1 12 3.2l8 5.4c8 .8 16 1.6 21 2.6 4.5.9 6.6 3 6.6 6.4v4c0 1.7-1.2 3-2.8 3h-6.2a9.6 9.6 0 0 0-19.2 0H30.6a9.6 9.6 0 0 0-19.2 0H6c-1.4 0-2.5-1.4-2.5-3z"/>
  <path class="gr-glass" d="M10 12.6c1.6-2.2 4-4 7.4-5.2 2-.6 4.2-.9 6.6-.9v6.1zM26.5 6.5H43v6.1H26.5zM45.5 6.5H50c3.6 0 6.4.8 9 2.3l5.5 3.8h-19z"/>
  <path class="gr-light" d="M89.6 16.4l5.8.9c.8.2 1.3.8 1.3 1.6l-6.4-.4z"/>
  <circle class="gr-car" cx="21" cy="29" r="7.6"/><circle class="gr-hub" cx="21" cy="29" r="3.2"/>
  <circle class="gr-car" cx="79" cy="29" r="7.6"/><circle class="gr-hub" cx="79" cy="29" r="3.2"/>`;
const car = (x, y, w) => `<g transform="translate(${n(x)} ${n(y)}) scale(${n(w / 100 * 1000) / 1000})">${CAR}</g>`;

// Photo of the ad: a soft sky, a yellow sun barely hinted at and the car resting below.
function photo(x, y, w, h) {
  const cw = Math.min(w * 0.8, h * 1.9), cx = x + (w - cw) / 2, cy = y + h * 0.9 - cw * 0.366;
  return `<rect fill="url(#art-grapheus-sky)" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(Math.max(2, w * 0.03))}"/>
  <circle class="gr-sun" cx="${n(x + w * 0.7)}" cy="${n(y + h * 0.34)}" r="${n(Math.min(w, h) * 0.18)}"/>${car(cx, cy, cw)}`;
}

// Texts of the ad as bars (headline in ink and, if it fits, a grey subtitle), yellow button and brand of the dealer. u
// is the height of a line of the headline.
function copy(x, y, w, u, sub = true) {
  const bar = (dy, bw, h, cls) => `<rect class="${cls}" x="${n(x)}" y="${n(y + dy)}" width="${n(bw)}" height="${n(h)}" rx="${n(h / 2)}"/>`;
  return bar(0, w * 0.86, u, "gr-head") + bar(u * 1.7, w * 0.56, u, "gr-head") + (sub ? bar(u * 3.7, w * 0.7, u * 0.6, "gr-sub") : "");
}
const cta = (x, y, w, h) => `<rect class="gr-cta" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(h / 2)}"/>`;
const logo = (x, y, u) => `<rect class="gr-logo" x="${n(x - u * 3)}" y="${n(y)}" width="${n(u * 3)}" height="${n(u)}" rx="${n(u / 2)}"/>`;

// A piece in its format: the same ad laid out again for the proportion.
function piece(x, y, w, h) {
  const p = w * 0.08, iw = w - 2 * p;
  let inner;
  if (w > h * 1.3) {
    // Landscape: photo on the left and, on the right, headline and button.
    const fw = iw * 0.56, tx = x + p + fw + p * 0.9, tw = w - fw - 2.9 * p, u = h * 0.075;
    inner = photo(x + p, y + p, fw, h - 2 * p) + copy(tx, y + p + u * 0.4, tw, u, false) + cta(tx, y + h - p - u * 2, tw * 0.62, u * 2);
  } else if (h > w * 1.5) {
    // Portrait: headline above, photo in the middle and a full-width button below.
    const u = w * 0.06, top = y + p * 1.3, ph = h * 0.44;
    inner = copy(x + p, top, iw, u) + photo(x + p, top + u * 6.2, iw, ph) + cta(x + p, y + h - p * 1.3 - u * 2.4, iw, u * 2.4);
  } else {
    // Square or almost: photo above, headline and, at the foot, button and brand. The photo keeps what is left.
    const u = w * 0.05, sub = h > w * 1.1, ph = h - 2 * p - u * (sub ? 9.6 : 7.8);
    inner = photo(x + p, y + p, iw, ph) + copy(x + p, y + p + ph + u * 1.6, iw, u, sub)
      + cta(x + p, y + h - p - u * 2.2, iw * 0.36, u * 2.2) + logo(x + w - p, y + h - p - u * 1.6, u);
  }
  return `<rect class="gr-board" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(Math.max(3, w * 0.035))}"/>${inner}`;
}

// The master: a large 4:5, selected (border and handles) and with its approval.
const M = { x: 52, y: 50, w: 163, h: 204 };
const handles = [[0, 0], [1, 0], [0, 1], [1, 1]]
  .map(([i, j]) => `<rect class="gr-handle" x="${n(M.x - 3 + i * (M.w + 6) - 3)}" y="${n(M.y - 3 + j * (M.h + 6) - 3)}" width="6" height="6" rx="1"/>`).join("");
const approved = `<g class="gr-approved"><rect class="gr-pill" x="${n(M.x + M.w / 2 - 44)}" y="${M.y + M.h - 11}" width="88" height="22" rx="11"/>
  ${check(M.x + M.w / 2 - 30, M.y + M.h, 6.5, "gr-ok")}<text class="a-text a-text-sm" x="${n(M.x + M.w / 2 - 19)}" y="${M.y + M.h + 3.8}">Aprobada</text></g>`;

// The formats, in two columns 78 wide: [proportion, x, y, height].
const FORMATS = [["9:16", 259, 50, 138.7], ["16:9", 259, 210, 43.9], ["4:5", 351, 50, 97.5], ["1:1", 351, 176, 78]];
const formats = FORMATS.map(([ratio, x, y, h]) => `<g class="gr-format"><text class="a-text a-text-xs a-muted gr-label" x="${x}" y="${y - 9}">${ratio}</text>
  <g class="gr-lift"><g ${shadow("grapheus")}>${piece(x, y, 78, h)}</g></g></g>`).join("");

const body = `${backdrop("grapheus", { dots: true })}
<text class="a-text a-text-xs a-muted gr-label" x="${M.x}" y="${M.y - 9}">Maestra</text>
<g ${shadow("grapheus")}>${piece(M.x, M.y, M.w, M.h)}</g>
<path class="gr-sel" d="M${M.x + 3} ${M.y - 3}H${M.x + M.w - 3}a6 6 0 0 1 6 6V${M.y + M.h - 3}a6 6 0 0 1-6 6H${M.x + 3}a6 6 0 0 1-6-6V${M.y + 3}a6 6 0 0 1 6-6z" pathLength="100"/>
<g class="gr-handles">${handles}</g>
${approved}
<g class="gr-spark"><circle class="gr-node" cx="237" cy="152" r="11"/>${spark(237, 152, 6.5)}</g>
${formats}`;

export default art("grapheus", body, {
  defs: `${dotsPattern("grapheus")}${shadowFilter("grapheus")}<linearGradient id="art-grapheus-sky" x1="0" y1="0" x2="0" y2="1"><stop class="gr-sky-top" offset="0"/><stop class="gr-sky-low" offset="1"/></linearGradient>`,
});
