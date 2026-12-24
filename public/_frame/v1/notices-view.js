// OikSys frame v1 · the strip of the departments' notices, as Inicio and Bandeja show it: one tile per thing waiting
// (noticesBlock of notices-model.js), each a link to where it is solved. `n` are Inicio's words (T.inicio.notices).
import { el } from "./dom.js";
import { count as figure } from "../../inicio-anuncios.js";

export const noticeTile = ({ key, count: value, more, href, hot }, n) => el("a", { class: "ok-metric ok-notice" + (hot ? " is-hot" : ""), href },
  el("span", { class: "ok-figure" }, figure(value), more && el("span", { "aria-hidden": "true", text: "+" }), more && el("span", { class: "ok-sr", text: " " + n.orMore })),
  el("span", { class: "ok-label", text: n.what[key][value === 1 ? 0 : 1] }), el("span", { class: "ok-sr", text: `. ${n.where[key]}` }));

export const noticeStrip = (tiles, n) => el("div", { class: "ok-metrics is-strip" }, ...tiles.map((tile) => noticeTile(tile, n)));
