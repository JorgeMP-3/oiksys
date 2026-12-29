// The one chart of the page: the results that the money spent should have brought, and the ones that came. One scale, results.
import T, { about, longDay, shortDay } from "./es.mjs";
import { el, svg } from "./dom.js";
import { RULES } from "./verdict.mjs";

/** Both lines, day by day, added up. A day that was not read adds nothing to either. */
export function running(days, target) {
  let due = 0, got = 0;
  return days.map(({ date, spend, results }) => {
    due += (spend ?? 0) / target; got += results ?? 0;
    return { date, due, got, unread: spend === null };
  });
}

const path = points => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

/** What the verdict wants seen: the results that are missing, or only the last week when that is what went wrong. */
const missing = ({ group, verdict }) => (group === "look" || group === "watch") && verdict !== "worse";
const lastWeek = ({ verdict }, points) => verdict === "worse" ? Math.max(0, points.length - 1 - RULES.recentDays) : null;

function lines(points, x, y, gap) {
  const due = points.map((p, i) => [x(i), y(p.due)]), got = points.map((p, i) => [x(i), y(p.got)]);
  // What is missing: between the expected line and the real one, only where the real one is under it.
  const low = points.map((p, i) => [x(i), y(Math.min(p.due, p.got))]).reverse();
  return [
    gap && svg("path", { class: "ads-gap", d: `${path(due)}${path(low).replace("M", "L")}Z` }),
    svg("path", { class: "ads-due", d: path(due) }),
    svg("path", { class: "ads-got", d: path(got) }),
  ].filter(Boolean);
}

/** The small one of a row: the same two lines, without figures. The sentence beside it says them. */
export function spark(one, target, length) {
  const W = 84, H = 40, points = running(one.days, target), week = lastWeek(one, points), top = Math.max(points.at(-1).due, points.at(-1).got, 1);
  // Every row has the same five weeks across: a campaign that began late begins late.
  const x = i => 2 + (i + length - points.length) * (W - 7) / (length - 1), y = v => H - 3 - v / top * (H - 7), last = points.length - 1;
  return svg("svg", { class: "ads-spark", viewBox: `0 0 ${W} ${H}`, width: W, height: H, "aria-hidden": "true" },
    week !== null && svg("rect", { class: "ads-gap", x: x(week), y: 0, width: x(last) - x(week), height: H - 2.5 }),
    svg("path", { class: "ads-base", d: `M2 ${H - 2.5}H${W - 5}` }), ...lines(points, x, y, missing(one)),
    svg("circle", { class: "ads-dot", cx: x(last), cy: y(points[last].got), r: 3 }));
}

const step = top => [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(n => top / n <= 4) ?? Math.ceil(top / 4);

const HIGH = 208;
export function chart(one, target) {
  const points = running(one.days, target), week = lastWeek(one, points), last = points.length - 1;
  const date = el("span", { class: "ads-when" }), got = el("b"), due = el("b");
  const legend = el("div", { class: "ads-legend", "aria-live": "polite" },
    el("span", { class: "ads-key is-got" }, T.got, " ", got), el("span", { class: "ads-key is-due" }, T.due, " ", due), date);
  const plot = svg("svg", { class: "ads-plot", height: HIGH, tabindex: "0", role: "img" });
  const box = el("figure", { class: "ads-chart" }, el("figcaption", {}, T.chart), legend, plot);
  // Room at both sides for the longest number, which is one of the two at the end.
  const digits = String(Math.ceil(Math.max(points[last].due, points[last].got))).length, left = Math.max(26, 6 + 7 * digits), right = 14 + 9 * digits;
  let x, hair, dots, chosen = last;

  function choose(index) {
    chosen = Math.max(0, Math.min(last, index));
    const p = points[chosen];
    got.textContent = String(p.got); due.textContent = about(p.due);
    date.textContent = p.unread ? `${longDay(p.date)}. ${T.unreadDay}` : T.upTo(p.date);
    if (!hair) return;
    hair.setAttribute("x1", x(chosen)); hair.setAttribute("x2", x(chosen));
    hair.style.visibility = chosen === last ? "hidden" : "visible";
    dots.forEach(([dot, y, key]) => { dot.setAttribute("cx", x(chosen)); dot.setAttribute("cy", y(p[key])); });
  }
  function draw(W) {
    const H = HIGH, up = 10, down = 24, top = Math.max(points[last].due, points[last].got, 1);
    const by = step(top), y = v => H - down - v / (top * 1.04) * (H - up - down);
    x = i => left + (last ? i * (W - left - right) / last : 0);
    plot.replaceChildren(); plot.setAttribute("viewBox", `0 0 ${W} ${H}`);
    plot.setAttribute("aria-label", `${T.chart}. ${T.due} ${about(points[last].due)}, ${T.got.toLowerCase()} ${points[last].got}.`);
    for (let v = 0; v <= top; v += by) plot.append(svg("path", { class: v ? "ads-grid" : "ads-base", d: `M${left} ${y(v)}H${W - right}` }), svg("text", { class: "ads-tick", x: left - 6, y: y(v) + 4, "text-anchor": "end" }, String(v)));
    const floor = H - down - 8;
    if (week !== null) {
      const middle = (x(week) + x(last)) / 2;
      plot.append(svg("rect", { class: "ads-gap", x: x(week), y: up, width: x(last) - x(week), height: H - up - down }),
        ...T.lastWeek.map((word, i) => svg("text", { class: "ads-tick is-week", x: middle, y: floor - 14 * (1 - i), "text-anchor": "middle" }, word)));
    }
    points.forEach((p, i) => {
      if (p.unread) {
        const wide = Math.max(10, (W - left - right) / last);
        plot.append(svg("rect", { class: "ads-unread", x: x(i) - wide / 2, y: up, width: wide, height: H - up - down }), svg("text", { class: "ads-tick", x: x(i) + (i > last / 2 ? -1 : 1) * (wide / 2 + 5), y: floor, "text-anchor": i > last / 2 ? "end" : "start" }, T.unreadDays));
      }
    });
    // The Mondays, and only the ones that fit.
    let free = -99;
    points.forEach((p, i) => {
      if (new Date(p.date).getUTCDay() !== 1 && !(i === 0 && last < 7) || x(i) - free < 52) return;
      free = x(i); plot.append(svg("text", { class: "ads-tick", x: x(i), y: H - 6, "text-anchor": "middle" }, shortDay(p.date)));
    });
    hair = svg("line", { class: "ads-hair", y1: up, y2: H - down });
    plot.append(hair, ...lines(points, x, y, missing(one)));
    dots = ["due", "got"].map(key => { const dot = svg("circle", { class: `ads-dot is-${key}`, r: 4.5 }); plot.append(dot); return [dot, y, key]; });
    // The two numbers at the end, apart enough to be read.
    let a = y(points[last].due), b = y(points[last].got);
    if (Math.abs(a - b) < 15) { const middle = (a + b) / 2, side = a <= b ? 1 : -1; a = middle - side * 7.5; b = middle + side * 7.5; }
    plot.append(svg("text", { class: "ads-end is-due", x: W - right + 9, y: a + 4 }, about(points[last].due).replace(/\D+/, "<")), svg("text", { class: "ads-end is-got", x: W - right + 9, y: b + 4 }, String(points[last].got)));
    choose(chosen);
  }
  const at = event => { const r = plot.getBoundingClientRect(); choose(Math.round((event.clientX - r.left - left) / (r.width - left - right) * last)); };
  plot.addEventListener("pointermove", at); plot.addEventListener("pointerdown", at);
  plot.addEventListener("pointerleave", () => choose(last)); plot.addEventListener("blur", () => choose(last));
  plot.addEventListener("keydown", event => {
    const move = { ArrowLeft: -1, ArrowRight: 1, Home: -last, End: last }[event.key];
    if (move) { event.preventDefault(); choose(chosen + move); }
  });
  new ResizeObserver(([entry]) => { const W = Math.round(entry.contentRect.width); if (W) draw(W); }).observe(box);
  choose(last);
  return box;
}
