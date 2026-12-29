// Columns by day, Meta and Google one over the other. One measure in each chart, and one scale: two measures are two charts.
import { el, svg } from "./dom.js";
import { shortDay } from "./words.js";

const HIGH = 120, UP = 8, DOWN = 22, RIGHT = 4;
const NETS = ["Meta", "Google"];

/** Clean steps, three at most: 1, 2 or 5 and its zeros. */
export function step(top) {
  if (top <= 3) return 1;
  const ten = 10 ** Math.floor(Math.log10(top / 3));
  return [1, 2, 5, 10].map(n => n * ten).find(n => top / n <= 3);
}

/** A column with its two upper corners round. */
const column = (x, y, w, h, round) => {
  const r = round ? Math.min(3, w / 2, h) : 0;
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
};

/**
 * @param {{title: string, label: string, days: object[], value: (day: object, net: string) => number, axis: (n: number) => string, pick: object}} what
 * `pick` is shared by the charts of the page: the day that is being looked at is the same in all.
 */
export function dayBars({ title, label, days, value, axis, pick }) {
  const plot = svg("svg", { class: "pan-plot", height: HIGH, tabindex: "0", role: "img", "aria-label": label });
  const box = el("figure", { class: "pan-chart" }, el("figcaption", {}, title), plot);
  const top = Math.max(...days.map(day => NETS.reduce((n, net) => n + value(day, net), 0)), 1);
  let left = 30, band = 1, marks = [];

  function draw(W) {
    const by = step(top), high = Math.max(top, by), y = v => HIGH - DOWN - v / high * (HIGH - UP - DOWN);
    const ticks = []; for (let v = 0; v <= high; v += by) ticks.push(v);
    left = 10 + Math.max(...ticks.map(v => axis(v).length)) * 7;
    band = (W - left - RIGHT) / days.length;
    const wide = Math.max(2, Math.min(24, band * 0.68));
    plot.setAttribute("viewBox", `0 0 ${W} ${HIGH}`); plot.replaceChildren();
    for (const v of ticks) plot.append(svg("path", { class: v ? "ads-grid" : "ads-base", d: `M${left} ${y(v)}H${W - RIGHT}` }), svg("text", { class: "ads-tick", x: left - 6, y: y(v) + 4, "text-anchor": "end" }, axis(v)));
    let free = -99;
    marks = days.map((day, i) => {
      const middle = left + band * (i + 0.5), x = middle - wide / 2, parts = NETS.map(net => [net, value(day, net)]).filter(([, v]) => v > 0);
      let floor = 0;
      const group = svg("g", { class: "pan-day" }, parts.map(([net, v], n) => {
        // Two pixels of air between one and the other, taken from the one above.
        const low = y(floor) - (n ? 2 : 0), up = y(floor + v); floor += v;
        return low - up > 0.5 ? svg("path", { "data-net": net, d: column(x, up, wide, low - up, n === parts.length - 1) }) : null;
      }));
      plot.append(group);
      if ((days.length <= 7 || new Date(day.date).getUTCDay() === 1) && middle - free > 44 && middle < W - 14) { free = middle; plot.append(svg("text", { class: "ads-tick", x: middle, y: HIGH - 5, "text-anchor": "middle" }, shortDay(day.date))); }
      return group;
    });
    show();
  }
  function show() { marks.forEach((mark, i) => mark.toggleAttribute("data-off", pick.at !== null && pick.at !== i)); }
  pick.tell.add(show);

  const at = event => { const r = plot.getBoundingClientRect(); pick.choose(Math.max(0, Math.min(days.length - 1, Math.floor((event.clientX - r.left - left) / band)))); };
  plot.addEventListener("pointermove", event => event.pointerType === "mouse" && at(event)); plot.addEventListener("pointerdown", at);
  plot.addEventListener("pointerleave", event => event.pointerType === "mouse" && pick.choose(null)); plot.addEventListener("blur", () => pick.choose(null));
  plot.addEventListener("keydown", event => {
    const now = pick.at ?? days.length, next = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: days.length - 1, Escape: null }[event.key];
    if (next !== undefined) { event.preventDefault(); pick.choose(next === null ? null : Math.max(0, Math.min(days.length - 1, next))); }
  });
  new ResizeObserver(([entry]) => { const W = Math.round(entry.contentRect.width); if (W) draw(W); }).observe(box);
  return box;
}

/** Which day is being looked at, for all the charts of the page. */
export function picker(changed) {
  const pick = { at: null, tell: new Set(), choose(at) { if (at === pick.at) return; pick.at = at; for (const tell of pick.tell) tell(); changed(at); } };
  return pick;
}
