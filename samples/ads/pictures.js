// The picture of each advert, drawn here: nobody's photo and nobody's brand. A search advert has none, so its text is the picture.
import { el, svg } from "./dom.js";
import { P } from "./panel-words.js";

const r = (x, y, width, height, fill, rx = 0, more = {}) => svg("rect", { x, y, width, height, fill, rx, ...more });
const c = (cx, cy, radius, fill, more = {}) => svg("circle", { cx, cy, r: radius, fill, ...more });
const p = (d, fill, more = {}) => svg("path", { d, fill, ...more });
const line = (d, stroke, width = 2) => svg("path", { d, fill: "none", stroke, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" });

// The wall and the floor change from one advert to another, so that two of a kind are not the same picture.
const WALLS = [["#dfe7e2", "#c3cfc7"], ["#f3e6d8", "#e2cdb5"], ["#e7e9f2", "#cdd2e3"], ["#f6e3dd", "#e6c8be"], ["#dcebf0", "#bcd3db"], ["#efe9f4", "#d8cfe2"]];

const SCENES = {
  island: () => [r(18, 0, 1.4, 22, "#59675f"), r(48, 0, 1.4, 22, "#59675f"), r(80, 0, 1.4, 22, "#59675f"), ...[18.7, 48.7, 80.7].map(x => p(`M${x - 7} 29a7 7 0 0 1 14 0Z`, "#e2a44b")),
    r(16, 56, 68, 5, "#ffffff", 1), r(20, 61, 60, 24, "#3f6b5a"), r(39.3, 64, 1, 18, "#335848"), r(59.6, 64, 1, 18, "#335848"), c(66, 50, 6, "#c94f3d"), c(74, 51.5, 4.6, "#e2a44b"), r(28, 44, 7, 12, "#ffffff", 1), line("M31.5 44C31 37 27 36 25 32M31.5 44c0-6 4-8 6-11", "#5f8f55", 1.6)],
  table: () => [r(12, 12, 30, 28, "#ffffff", 1), r(14, 14, 26, 24, "#bcd6e6"), r(26.2, 14, 1.6, 24, "#ffffff"), r(14, 25, 26, 1.6, "#ffffff"), r(18, 60, 66, 5, "#9a6238", 1), r(23, 65, 4, 23, "#85532e"), r(75, 65, 4, 23, "#85532e"), p("M36 60c0-7 14-7 14 0Z", "#ffffff"), c(40, 54, 3, "#d9694f"), c(46, 54, 3, "#e2a44b"), r(60, 48, 8, 12, "#4f7f9a", 1.5), line("M64 48c0-7-4-9-5-13M64 48c0-6 4-9 5-14", "#5f8f55", 1.6)],
  drawers: () => [r(12, 14, 76, 20, "#56709c", 1), r(49.4, 14, 1.2, 20, "#46608b"), r(12, 48, 76, 5, "#ffffff", 1), r(14, 53, 35, 16, "#56709c"), r(51, 53, 35, 16, "#56709c"), r(14, 71, 72, 15, "#6f88b3"), ...[[26, 60], [63, 60], [44, 78]].map(([x, y]) => r(x, y, 12, 1.8, "#ffffff", 0.9)), r(60, 38, 9, 10, "#c94f3d", 1.5), r(22, 40, 16, 8, "#e2a44b", 1)],
  split: () => [r(0, 0, 50, 100, "#cfc9bf"), r(50, 0, 50, 100, "#dff0ea"), r(0, 84, 50, 16, "#b4ada1"), r(50, 84, 50, 16, "#c0ddd3"), r(8, 52, 34, 32, "#9b9184"), r(8, 48, 34, 4, "#7d7468"), line("M16 60h18M16 70h12", "#7d7468", 1.6), r(58, 52, 34, 32, "#2f8f7a"), r(58, 48, 34, 4, "#ffffff"), r(70, 62, 10, 1.8, "#ffffff", 0.9), r(70, 74, 10, 1.8, "#ffffff", 0.9), c(75, 26, 8, "#f0b850"), r(17, 18, 16, 14, "#a79f92"), r(49, 0, 2, 100, "#ffffff")],
  ring: () => [p("M10 74h80l-6 8H16Z", "#ffffff"), svg("ellipse", { cx: 50, cy: 56, rx: 33, ry: 21, fill: "#c98242" }), svg("ellipse", { cx: 50, cy: 53, rx: 33, ry: 20, fill: "#dd9c55" }), svg("ellipse", { cx: 50, cy: 53, rx: 13, ry: 7, fill: "#f6e3dd" }), ...[[26, 48, "#c2333a"], [38, 39, "#3d8f56"], [54, 37, "#e8b93a"], [69, 42, "#c2333a"], [76, 54, "#3d8f56"], [62, 67, "#e8b93a"], [44, 69, "#c2333a"], [28, 61, "#3d8f56"]].map(([x, y, fill]) => r(x - 4, y - 1.8, 8, 3.6, fill, 1.8)), ...[[32, 43], [47, 42], [62, 45], [71, 60], [54, 64], [36, 65]].map(([x, y]) => c(x, y, 1.2, "#ffffff"))],
  cake: () => [p("M12 76h76l-5 7H17Z", "#ffffff"), r(20, 52, 60, 24, "#8a4b33", 2), r(20, 60, 60, 5, "#f7ead9"), p("M20 54c0-8 60-8 60 0v3c-5 6-8 1-12 1s-6 6-11 5-6-5-11-5-7 5-12 4-9-6-14-5Z", "#f3b6bd"), ...[32, 50, 68].map(x => c(x, 45, 4.4, "#c2333a")), ...[32, 50, 68].map(x => line(`M${x} 41c1-4 3-5 5-6`, "#3d8f56", 1.2))],
  croissant: () => [p("M12 74h76l-5 7H17Z", "#ffffff"), p("M18 70c-4-22 14-38 32-38s36 16 32 38c-7 1-12-4-14-10-4-5-10-8-18-8s-14 3-18 8c-2 6-7 11-14 10Z", "#d98f45"), line("M31 57 24 45M41 52l-4-15M59 52l4-15M69 57l7-12", "#b56f2c", 2.2), p("M37 37c8-5 18-5 26 0l-2 3c-7-4-15-4-22 0Z", "#ecb26d")],
  bread: () => [r(10, 74, 80, 5, "#9a6238", 1), p("M18 74c-6-22 8-36 32-36s38 14 32 36Z", "#c57f3c"), p("M24 62c0-14 11-21 26-21s26 7 26 21c-8-8-16-11-26-11s-18 3-26 11Z", "#dfa565"), line("M36 57c1-6 4-10 8-13M48 55c1-6 4-9 8-12M60 57c1-5 3-8 6-10", "#fbf1e2", 2.2), line("M84 34c-4-4-4-9-1-14M84 34c4-4 5-8 3-13M84 34v14", "#c9a13a", 1.8)],
  coffee: () => [r(8, 76, 84, 4, "#9a6238", 1), p("M24 46h36v18a12 12 0 0 1-12 12H36a12 12 0 0 1-12-12Z", "#ffffff"), svg("ellipse", { cx: 42, cy: 46, rx: 18, ry: 4.6, fill: "#6b4226" }), line("M60 51h5a6 6 0 0 1 0 13h-6", "#ffffff", 3.4), line("M36 38c-3-4 3-6 0-11M46 38c-3-4 3-6 0-11", "#b9b2ab", 1.8), p("M70 76c-2-10 4-15 10-15s10 5 9 15Z", "#d98f45"), line("m76 72-1-7M82 72v-8", "#b56f2c", 1.6)],
  basket: () => [line("M28 54C28 18 72 18 72 54", "#a8713a", 4), r(34, 30, 9, 26, "#2f5d46", 2), r(36.4, 22, 4.2, 10, "#2f5d46", 1), r(35, 42, 7, 7, "#f2e6cf"), c(54, 47, 8, "#c2333a"), c(65, 50, 6, "#e8b93a"), r(18, 54, 64, 28, "#c48a4a", 3), line("M20 63h60M20 72h60", "#a8713a", 1.8), line("M30 55v26M42 55v26M54 55v26M66 55v26", "#a8713a", 1.4)],
  road: () => [p("M0 60h100v40H0Z", "#7fa58a"), p("M42 60h16l28 40H14Z", "#565c68"), line("M50 63v5M50 74v7M50 88v10", "#ffffff", 2.4), p("M0 60c12-16 24-16 34-4 10-18 30-20 40-4 8-8 18-6 26 2v6Z", "#9fbfa9"), c(78, 22, 9, "#f0b850"), p("M40 58l2-6h12l2 6v8H40Z", "#c2333a"), r(43, 53.5, 10, 4, "#dcebf0"), c(42.6, 63, 1.5, "#fff3c4"), c(53.4, 63, 1.5, "#fff3c4")],
  plate: () => [r(28, 16, 44, 44, "#2c5fb3", 4), p("M41 25h7v21h13v6H41Z", "#ffffff"), p("M14 88l5-15c1-3 3-4 6-4h50c3 0 5 1 6 4l5 15Z", "#c2333a"), p("M24 74h52l3 7H21Z", "#dcebf0"), r(10, 86, 80, 14, "#a82a31", 3), c(22, 93, 3, "#fff3c4"), c(78, 93, 3, "#fff3c4")],
  wheel: () => [r(0, 0, 100, 44, "#bcd9e6"), p("M0 44c20-10 80-10 100 0Z", "#7fa58a"), p("M0 48c25-9 75-9 100 0v52H0Z", "#3c414c"), c(50, 70, 27, "none", { stroke: "#17191f", "stroke-width": 7 }), c(50, 70, 8, "#17191f"), line("M27 67h16M57 67h16M50 78v16", "#17191f", 5), r(76, 54, 12, 6, "#7cd98b", 1)],
  moto: () => [c(24, 70, 13, "none", { stroke: "#2b2f38", "stroke-width": 5 }), c(76, 70, 13, "none", { stroke: "#2b2f38", "stroke-width": 5 }), p("M34 50h24l9-8 6 5-8 20H42l-14 2Z", "#c2333a"), p("M28 46h22v6H32Z", "#2b2f38"), line("m64 42 6-9h7", "#2b2f38", 3), line("m68 44 8 26", "#8a909c", 3.4), line("M24 70l16-6", "#8a909c", 3.4), c(77, 42, 4, "#fff3c4")],
  truck: () => [r(8, 34, 52, 38, "#ffffff", 2), r(8, 58, 52, 6, "#2c5fb3"), p("M62 44h15l13 14v14H62Z", "#2c5fb3"), p("M67 48h9l8 9H67Z", "#dcebf0"), r(6, 72, 86, 4, "#2b2f38"), ...[22, 46, 76].map(x => c(x, 78, 7, "#2b2f38")), ...[22, 46, 76].map(x => c(x, 78, 2.6, "#b9bec9"))],
};

const wall = text => { let n = 0; for (const letter of text) n = (n * 31 + letter.charCodeAt(0)) >>> 0; return WALLS[n % WALLS.length]; };
function scene(kind, id) {
  const [up, down] = wall(id);
  return svg("svg", { class: "pan-scene", viewBox: "0 0 100 100", "aria-hidden": "true" }, r(0, 0, 100, 100, up), r(0, 84, 100, 16, down), ...SCENES[kind]());
}
const play = () => svg("svg", { class: "pan-play", viewBox: "0 0 24 24", "aria-hidden": "true" }, svg("circle", { cx: 12, cy: 12, r: 11 }), svg("path", { d: "M9.6 7.4v9.2l7.2-4.6Z" }));

/** How the advert is seen: its picture, the four of a group, or the text as it is read in a search. */
export function picture(advert) {
  const { kind, kinds, format, id, client, text, body } = advert, word = P.formats[format];
  if (kind === "search") return el("div", { class: "pan-picture is-search" },
    el("small", {}, el("b", {}, P.sponsored), ` · ${client.site}`), el("strong", {}, text), el("p", {}, body));
  return el("div", { class: `pan-picture${kinds ? " is-group" : ""}` },
    kinds ? kinds.map((one, n) => scene(one, id + n)) : scene(kind, id),
    format === "video" ? play() : "", word ? el("span", { class: "pan-format" }, word) : "");
}
