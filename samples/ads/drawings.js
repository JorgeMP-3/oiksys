// Small invented pictures of kitchens, one for each kind of advert. Drawn here: nobody's photo and nobody's brand.
import { svg } from "./dom.js";
const r = (x, y, width, height, fill, rx = 0) => svg("rect", { x, y, width, height, fill, rx });
const KINDS = {
  island: () => [r(0, 0, 56, 56, "#dfe7e2"), r(0, 42, 56, 14, "#c3cfc7"), r(12, 27, 34, 4, "#ffffff"), r(14, 31, 30, 14, "#3f6b5a"), r(20, 0, 1.5, 10, "#7a8b82"), r(36, 0, 1.5, 10, "#7a8b82"), r(16, 9, 9, 5, "#e2a44b", 2), r(32, 9, 9, 5, "#e2a44b", 2)],
  table: () => [r(0, 0, 56, 56, "#f3e6d8"), r(0, 44, 56, 12, "#e2cdb5"), r(8, 8, 18, 16, "#bcd6e6"), r(16.5, 8, 1.5, 16, "#ffffff"), r(10, 34, 38, 4, "#9a6238"), r(14, 38, 3, 12, "#9a6238"), r(41, 38, 3, 12, "#9a6238"), r(30, 27, 7, 7, "#d9694f", 2), r(20, 30, 6, 4, "#ffffff", 1)],
  drawers: () => [r(0, 0, 56, 56, "#e7e9f2"), r(7, 14, 42, 4, "#ffffff"), r(8, 18, 19, 11, "#56709c"), r(29, 18, 19, 11, "#56709c"), r(8, 31, 40, 9, "#56709c"), r(8, 42, 40, 9, "#6f88b3"), r(14, 23, 7, 1.5, "#ffffff"), r(35, 23, 7, 1.5, "#ffffff"), r(24, 35, 8, 1.5, "#ffffff"), r(24, 46, 8, 1.5, "#ffffff")],
  split: () => [r(0, 0, 28, 56, "#cfc9bf"), r(28, 0, 28, 56, "#dff0ea"), r(4, 28, 20, 20, "#9b9184"), r(4, 25, 20, 3, "#7d7468"), r(32, 28, 20, 20, "#2f8f7a"), r(32, 25, 20, 3, "#ffffff"), r(37, 8, 10, 10, "#f0b850", 5), r(27, 0, 2, 56, "#ffffff")],
  search: () => [r(0, 0, 56, 56, "#eef1f7"), r(7, 9, 42, 9, "#ffffff", 4.5), svg("circle", { cx: 13, cy: 13.5, r: 2.2, fill: "none", stroke: "#6b7485", "stroke-width": 1.4 }), r(18, 12.8, 20, 1.6, "#a8afbd"), r(7, 25, 32, 3.5, "#3d62c9"), r(7, 32, 42, 2, "#a8afbd"), r(7, 37, 36, 2, "#a8afbd"), r(7, 42, 40, 2, "#a8afbd")],
};
export const drawing = kind => svg("svg", { class: "ads-picture", viewBox: "0 0 56 56", "aria-hidden": "true" }, ...KINDS[kind]());

const ICONS = {
  look: ["M12 4 2.8 20h18.4L12 4Z", "M12 10v4.5", "M12 17.4v.1"],
  watch: ["M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z", "M12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z"],
  unknown: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 7v5.2l3.4 2"],
  good: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "m8 12.3 2.8 2.8L16 9.6"],
  back: ["m14.5 5-7 7 7 7"], moon: ["M20 14.2A8.3 8.3 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2Z"],
  sun: ["M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"],
};
export const icon = name => svg("svg", { class: "ok-ic", viewBox: "0 0 24 24", "aria-hidden": "true" }, ...ICONS[name].map(d => svg("path", { d })));
