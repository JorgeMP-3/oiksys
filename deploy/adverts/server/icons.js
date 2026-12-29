// The few icons of the page, and the mark of a video.
import { svg } from "./dom.js";

const ICONS = {
  look: ["M12 4 2.8 20h18.4L12 4Z", "M12 10v4.5", "M12 17.4v.1"],
  watch: ["M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z", "M12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z"],
  unknown: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 7v5.2l3.4 2"],
  good: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "m8 12.3 2.8 2.8L16 9.6"],
  back: ["m14.5 5-7 7 7 7"],
};
export const icon = name => svg("svg", { class: "ok-ic", viewBox: "0 0 24 24", "aria-hidden": "true" }, ...ICONS[name].map(d => svg("path", { d })));
export const play = () => svg("svg", { class: "pan-play", viewBox: "0 0 24 24", "aria-hidden": "true" }, svg("circle", { cx: 12, cy: 12, r: 11 }), svg("path", { d: "M9.6 7.4v9.2l7.2-4.6Z" }));
