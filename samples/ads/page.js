// The page to be looked at. The verdicts come from verdict.mjs, computed here with the price the person chooses.
import { chart, spark } from "./chart.js";
import { el } from "./dom.js";
import { drawing, icon } from "./drawings.js";
import { campaigns, COMPANY, DAYS, dayAt, TARGET } from "./figures.mjs";
import { judge, rank, RULES } from "./verdict.mjs";
import { contacts, expected, headline, IDEAS, missingNote, money, rule, shortDay, T, why } from "./words.js";

const $ = id => document.getElementById(id);
const all = campaigns(), wide = matchMedia("(min-width: 45rem)");
const LOW = 500, HIGH = 8000;
let target = TARGET, judged = [];

const opened = () => all.find(one => one.id === location.hash.slice(1))?.id ?? null;

// ── What one contact may cost ─────────────────────────────────────────────
const controls = new Set();
function setTarget(cents) {
  target = Math.max(LOW, Math.min(HIGH, cents));
  for (const show of controls) show();
  update();
}
function priceControl(slide) {
  const value = el("output", { class: "ads-price" });
  const range = slide && el("input", { type: "range", min: LOW / 100, max: HIGH / 100, step: 1, "aria-label": T.target, oninput: () => setTarget(range.value * 100) });
  const button = (sign, name, by) => el("button", { type: "button", class: "ok-btn ads-step", "aria-label": name, onclick: () => setTarget(target + by) }, sign);
  const show = () => { value.textContent = money(target); if (range) { range.value = target / 100; range.setAttribute("aria-valuetext", money(target)); range.style.setProperty("--at", `${(target - LOW) / (HIGH - LOW) * 100}%`); } };
  controls.add(show); show();
  return el("div", { class: `ads-target${slide ? "" : " is-short"}`, role: "group", "aria-label": T.target },
    el("span", { class: "ads-target-name" }, slide ? T.target : T.targetShort),
    el("span", { class: "ads-stepper" }, button("−", T.less, -100), value, button("+", T.more, 100)),
    range, slide && el("p", {}, T.targetHelp));
}

// ── The list ──────────────────────────────────────────────────────────────
const big = el("h2"), under = el("p"), rows = el("div");
const foot = el("div", { class: "ads-foot" });
$("list").append(el("section", { class: "ads-top" }, el("div", { role: "status" }, big, under), priceControl(true)), rows, foot);

function row(one, open) {
  return el("li", { class: "ok-row ads-row", "data-group": one.group, "data-open": one.id === open },
    el("span", { class: "ok-row-source" }, icon(one.group)),
    el("a", { class: "ok-row-main", href: `#${one.id}`, "aria-current": one.id === open ? "true" : null },
      el("b", {}, one.name), el("span", { class: "ads-why" }, why(one, target)),
      el("span", { class: "ads-where" }, one.where, one.missing.length ? ` · ${missingNote(one.missing)}` : "")),
    spark(one, target, DAYS));
}
function drawList(open) {
  [big.textContent, under.textContent] = headline(judged);
  const focused = rows.contains(document.activeElement) ? document.activeElement.getAttribute("href") : null;
  rows.replaceChildren(...Object.entries(T.groups).map(([group, name]) => {
    const some = judged.filter(one => one.group === group);
    return some.length ? el("section", { "data-group": group }, el("h3", { class: "ok-group" }, name, " ", el("span", {}, String(some.length))), el("ul", { class: "ok-rows" }, some.map(one => row(one, open)))) : null;
  }).filter(Boolean));
  if (focused) rows.querySelector(`[href="${focused}"]`)?.focus();
  const spent = all.flatMap(one => one.days).reduce((sum, day) => sum + (day.spend ?? 0), 0), results = judged.reduce((sum, one) => sum + one.results, 0);
  foot.replaceChildren(el("p", {}, T.total(spent, results, spent / results)), el("p", {}, T.made));
}

// ── One campaign ──────────────────────────────────────────────────────────
function weeks(days) {
  const list = [];
  for (const day of days) {
    if (!list.length || new Date(day.date).getUTCDay() === 1) list.push([]);
    list.at(-1).push(day);
  }
  return el("table", { class: "ads-weeks" }, el("caption", {}, T.weeks),
    el("thead", {}, el("tr", {}, [T.week, T.spent, T.results, T.each].map(name => el("th", { scope: "col" }, name)))),
    el("tbody", {}, list.map(week => {
      const j = judge(week, target), over = j.cost === null ? j.spent > 0 : j.cost > target;
      return el("tr", {}, el("th", { scope: "row" }, `${shortDay(week[0].date)}`, j.missing.length ? el("small", {}, ` ${week.length - j.missing.length} de ${week.length} días`) : ""),
        el("td", {}, money(j.spent)), el("td", {}, String(j.results)), el("td", { "data-over": over }, j.cost === null ? T.none : money(j.cost)));
    })));
}
function adverts(one) {
  return el("section", { class: "ads-adverts" }, el("h3", {}, T.adverts), one.adverts.length > 1 ? el("p", {}, T.advertsHelp) : "",
    el("ul", {}, one.adverts.map(({ kind, text, days }) => {
      const j = judge(days, target);
      return el("li", {}, drawing(kind), el("div", {}, el("b", {}, text),
        el("span", {}, `${money(j.spent)} · ${j.results ? `${contacts(j.results)} · ${money(j.cost)} ${T.apiece}` : T.noneYet}`),
        one.adverts.length > 1 ? el("i", { class: "ads-share", style: `--part: ${(j.spent / one.spent * 100).toFixed(1)}%` }) : ""));
    })));
}
function ideas(one) {
  if (one.group !== "look" && one.group !== "watch") return "";
  const [maybe, attempt] = IDEAS[one.id];
  return el("aside", { class: "ads-ideas" }, el("h3", {}, T.ai), el("p", { class: "ads-ideas-note" }, T.aiSays),
    el("dl", {}, el("dt", {}, T.maybe), el("dd", {}, maybe), el("dt", {}, T.attempt), el("dd", {}, attempt)));
}
const panel = $("panel"), body = el("div", { class: "ads-body" }), sayTop = el("div", { class: "ads-say" }), shortPrice = priceControl(false);
panel.append(sayTop, shortPrice, body);
function drawPanel(id) {
  const one = judged.find(({ id: other }) => other === id);
  sayTop.replaceChildren(
    el("span", { class: "ok-panel-kind" }, `${one.where} · ${one.days[0].date > dayAt(0) ? T.since(one.days[0].date) : T.period(dayAt(0), dayAt(DAYS - 1))}`),
    el("h2", { class: "ok-panel-title" }, one.name),
    el("p", { class: "ads-verdict", "data-group": one.group }, icon(one.group), T.verdicts[one.verdict]),
    el("p", { class: "ads-reason" }, why(one, target)), one.missing.length ? el("p", { class: "ads-missing" }, missingNote(one.missing)) : "");
  body.replaceChildren(chart(one, target), el("p", { class: "ads-happened" }, expected(one, target)), el("p", { class: "ads-rule" }, rule(one, target, RULES)),
    weeks(one.days), adverts(one), ideas(one));
}

// ── Together ──────────────────────────────────────────────────────────────
function update() {
  judged = rank(all.map(one => ({ ...one, ...judge(one.days, target) })));
  // With room for both, the first one is already open.
  const chosen = opened(), open = chosen ?? (wide.matches ? judged[0].id : null);
  document.body.toggleAttribute("data-ok-open", Boolean(chosen));
  $("split").toggleAttribute("data-side", Boolean(open));
  panel.hidden = !open;
  drawList(open);
  if (open) drawPanel(open);
}
let from = 0, shown = null;
function go() {
  const id = opened(), narrow = !wide.matches;
  if (narrow && id && !shown) from = scrollY;
  update();
  if (narrow) { scrollTo(0, id ? 0 : from); if (id) panel.focus({ preventScroll: true }); else if (shown) rows.querySelector(`[href="#${shown}"]`)?.focus({ preventScroll: true }); }
  else if (id !== shown) panel.scrollTop = 0;
  shown = id;
}
addEventListener("hashchange", go); wide.addEventListener("change", update);

$("company").textContent = COMPANY; $("sample").textContent = T.sample; $("title").textContent = T.title;
$("back").append(icon("back"), T.back);
$("back").addEventListener("click", event => { event.preventDefault(); history.length > 1 && cameFromList ? history.back() : location.replace("#"); });
let cameFromList = false;
rows.addEventListener("click", event => { if (event.target.closest("a")) cameFromList = true; });
const mode = $("mode"), showMode = () => {
  const dark = document.documentElement.dataset.okMode === "dark";
  mode.replaceChildren(icon(dark ? "sun" : "moon")); mode.setAttribute("aria-label", dark ? T.light : T.dark);
};
mode.addEventListener("click", () => oiksysTheme.set({ mode: document.documentElement.dataset.okMode === "dark" ? "light" : "dark" }));
document.addEventListener("oiksys:theme", showMode); showMode();
go();
