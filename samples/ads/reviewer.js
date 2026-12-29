// The bench to be tried: twelve invented adverts, one after another, what a person would do with each, and then the truth.
// What is decided and what it costs comes from reviewer.mjs.
import { AGENCY } from "./agency.mjs";
import { AHEAD, bench, dayFrom } from "./bench.mjs";
import { chart } from "./chart.js";
import { el } from "./dom.js";
import { icon } from "./drawings.js";
import { picture } from "./pictures.js";
import { best, CHOICES, DOZEN, dozens, measure, measured, nearly, nobody, panelRules, per1000, usualRules } from "./reviewer.mjs";
import { euros, price, truth, V, why } from "./reviewer-words.js";
import { money, T } from "./words.js";
import { add } from "./usual.mjs";

const $ = id => document.getElementById(id), body = $("page");
const adverts = bench(), tables = dozens(adverts), rules = usualRules(adverts);
const every = { usual: measure(adverts, rules), panel: measure(adverts, panelRules), nobody: measure(adverts, nobody) };
const of = (all, dozen) => dozen.map(one => all.find(({ advert }) => advert.id === one.id));

// What was answered, by dozen. If the browser does not let it be kept, it lasts as long as the page.
const KEY = "oiksys-sample-reviewer";
let kept = {};
try { kept = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* It begins empty. */ }
const answers = n => (Array.isArray(kept[n]) ? kept[n] : []).filter(one => CHOICES.includes(one)).slice(0, DOZEN);
function keep(n, list) { kept = { [n]: list }; try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* Not kept. */ } }

// Where we are: #3/5 is the fifth advert of the third dozen, and #3/fin its end.
function route() {
  const [a, b] = location.hash.slice(1).split("/"), n = Number(a);
  if (!Number.isInteger(n) || !tables[n - 1]) return { at: "start" };
  const done = answers(n).length;
  if (b === "fin" && done === DOZEN) return { at: "end", n };
  const i = Number(b);
  // Nobody jumps over one that has not been answered.
  return { at: "one", n, i: Math.min(Number.isInteger(i) && i > 0 ? i : 1, done + 1, DOZEN) };
}
const net = where => el("span", { class: "pan-net", "data-net": where }, where);
const seen = advert => { const box = picture(advert); if (advert.caption) box.append(el("span", { class: "rev-caption" }, advert.caption)); return box; };
const button = (props, ...inside) => el("button", { type: "button", ...props }, ...inside);
const start = n => { keep(n, []); location.hash = `#${n}/1`; };

// ── Before beginning ────────────────────────────────────────────────────────
function drawStart() {
  const open = Number(Object.keys(kept)[0]), done = tables[open - 1] ? answers(open).length : 0, half = done > 0 && done < DOZEN;
  return [el("section", { class: "rev-start" },
    el("h2", {}, V.begin), V.intro.map(text => el("p", {}, text)), el("p", { class: "rev-note" }, V.mostIs),
    el("dl", { class: "rev-means" }, CHOICES.flatMap(choice => [el("dt", {}, V.choices[choice]), el("dd", {}, V.means[choice])])),
    half ? button({ class: "ok-btn is-primary rev-main-btn", onclick: () => { location.hash = `#${open}/${done + 1}`; } }, V.resume(done + 1)) : "",
    button({ class: `ok-btn rev-main-btn${half ? "" : " is-primary"}`, onclick: () => start(half ? open : done === DOZEN ? open % tables.length + 1 : 1) }, half ? V.again : V.start)), foot()];
}
const foot = () => el("div", { class: "pan-foot rev-foot" }, el("p", {}, V.made), el("p", {}, V.kept), el("p", {}, el("a", { class: "pan-link", href: "/" }, V.panel)));

// ── One advert ──────────────────────────────────────────────────────────────
const tile = (name, value) => el("div", { class: "pan-tile" }, el("dt", {}, name), el("dd", {}, el("b", {}, value)));
function drawOne({ n, i }) {
  const advert = tables[n - 1][i - 1], { client, target, days } = advert, { spent, got } = add(days, target), given = answers(n), missed = days.find(day => day.spend === null);
  const choose = choice => { const list = [...given]; list[i - 1] = choice; keep(n, list); location.hash = i < DOZEN ? `#${n}/${i + 1}` : `#${n}/fin`; };
  return [
    el("div", { class: "rev-bar-top", "aria-hidden": "true" }, el("i", { style: `width:${(i - 1) / DOZEN * 100}%` })),
    el("section", { class: `rev-ad${advert.kind === "search" ? " is-text" : ""}` },
      el("p", { class: "rev-from" }, net(advert.where), ` · ${client.name}`),
      el("div", { class: "rev-picture" }, seen(advert)),
      advert.kind === "search" ? "" : el("div", { class: "rev-said" }, el("h2", {}, advert.text), el("p", {}, advert.body), advert.button ? el("span", { class: "pan-button" }, advert.button) : "")),
    el("dl", { class: "pan-tiles rev-tiles" }, tile(V.spent, money(spent)), tile(V.got, String(got)), tile(V.each, got ? price(spent / got) : V.noneYet), tile(V.most, price(target))),
    el("p", { class: "pan-small" }, `${V.since(days[0].date)}${missed ? ` ${V.unread(missed.date)}` : ""}`),
    // Without the red of the panel: that would already be an opinion.
    chart({ days, group: "good", verdict: "good" }, target),
    el("div", { class: "rev-choose", role: "group", "aria-label": V.choose },
      el("p", {}, V.reminder),
      CHOICES.map(choice => button({ class: "ok-btn rev-choice", "aria-pressed": given[i - 1] === choice ? "true" : "false", onclick: () => choose(choice) }, V.choices[choice]))),
  ];
}

// ── The end ─────────────────────────────────────────────────────────────────
const group = { go: "good", watch: "watch", stop: "look" };
const chip = (who, choice) => el("span", { class: "pan-flag rev-chip", "data-group": group[choice] }, V.said(who, V.choices[choice].toLowerCase()));
function row(mine, its) {
  const { advert } = mine, watched = [mine, its].find(one => one.choice === "watch"), says = truth(advert, best(advert), nearly(advert));
  return el("li", { class: "rev-row" },
    el("div", { class: "rev-small" }, seen(advert)),
    el("div", { class: "rev-told" },
      el("b", {}, advert.text), el("span", { class: "pan-from" }, net(advert.where), ` · ${advert.client.name}`),
      el("p", { class: "rev-chips" }, chip(V.you, mine.choice), chip(V.reviewer, its.choice)),
      says.fault ? el("p", { class: "rev-unseen" }, el("strong", {}, V.unseen), says.fault) : "",
      el("p", {}, says.says),
      mine.choice === its.choice ? "" : el("p", { class: "rev-why" }, why(its.said)),
      watched ? el("p", { class: "rev-why" }, V.watched(watched.lost.day < AHEAD ? dayFrom(watched.lost.day) : null)) : "",
      el("p", { class: "pan-small" }, V.loses(mine.lost.cents / 100, its.lost.cents / 100))));
}
const inEuros = all => all.reduce((n, one) => n + one.lost.cents, 0) / 100;
const partOf = (all, whole) => per1000(whole) * all.reduce((n, one) => n + one.lost.cents, 0) / Math.max(1, whole.reduce((n, one) => n + one.lost.cents, 0));
function drawEnd({ n }) {
  const dozen = tables[n - 1], mine = measured(dozen, answers(n), rules), its = of(every.usual, dozen);
  const faulty = all => all.filter(({ advert }) => advert.truth.fault), range = tables.map(one => per1000(of(every.usual, one)));
  const good = adverts.filter(one => best(one) === "go").length, faults = adverts.filter(one => one.truth.fault).length;
  const pairs = dozen.map((_, i) => [mine[i], its[i]]), differ = pairs.filter(([a, b]) => a.choice !== b.choice), agree = pairs.filter(([a, b]) => a.choice === b.choice);
  const line = (key, here, all) => el("tr", { "data-row": key }, el("th", { scope: "row" }, V.rows[key]), el("td", {}, euros(here)), el("td", {}, all === null ? T.none : euros(all)));
  const list = (name, some) => some.length ? el("section", { class: "rev-list" }, el("h2", {}, name), el("ul", {}, some.map(([a, b]) => row(a, b)))) : "";
  return [
    el("section", { class: "rev-score" },
      el("p", {}, V.ofThousand),
      el("dl", {}, el("div", {}, el("dt", {}, V.you), el("dd", {}, euros(per1000(mine)))), el("div", {}, el("dt", {}, V.reviewer), el("dd", {}, euros(per1000(its))))),
      el("p", { class: "rev-luck" }, V.luck(Math.min(...range), Math.max(...range)))),
    faulty(its).length ? el("section", { class: "rev-unseen is-big" }, el("strong", {}, V.unseen), el("p", {}, V.unseenHere(faulty(its).length)),
      el("p", {}, V.unseenCosts(partOf(faulty(its), its), per1000(its), partOf(faulty(every.usual), every.usual), per1000(every.usual))), el("p", {}, V.noModel)) : "",
    list(V.differ(differ.length), differ), list(V.agree(agree.length), agree),
    el("section", { class: "rev-table" }, el("table", { class: "ads-weeks" }, el("caption", {}, V.tableTitle),
      el("thead", {}, el("tr", {}, el("td", {}), el("th", { scope: "col" }, V.these), el("th", { scope: "col" }, V.all))),
      el("tbody", {}, line("you", per1000(mine), null), Object.keys(every).map(key => line(key, per1000(of(every[key], dozen)), per1000(every[key]))))),
      el("p", {}, V.which), el("p", {}, V.mix(good, adverts.length, faults)),
      el("details", {}, el("summary", {}, V.how), [V.sums(dozen.reduce((n, one) => n + one.perDay * AHEAD, 0) / 100, inEuros(mine), inEuros(its), per1000(mine), per1000(its)), ...V.counted].map(text => el("p", {}, text)))),
    button({ class: "ok-btn is-primary rev-main-btn", onclick: () => start(n % tables.length + 1) }, V.another), foot(),
  ];
}

// ── Together ────────────────────────────────────────────────────────────────
function draw() {
  const now = route();
  $("title").textContent = now.at === "end" ? V.end : V.title;
  $("step").replaceChildren(...(now.at === "one" ? [now.i > 1 ? el("a", { class: "rev-back", href: `#${now.n}/${now.i - 1}` }, icon("back"), V.back) : "", el("span", { class: "ok-band-count" }, V.step(now.i, DOZEN))].filter(Boolean) : []));
  body.dataset.at = now.at;
  body.replaceChildren(...(now.at === "one" ? drawOne(now) : now.at === "end" ? drawEnd(now) : drawStart()).filter(Boolean));
  scrollTo(0, 0); body.focus({ preventScroll: true });
}
addEventListener("hashchange", draw);

$("company").textContent = AGENCY; $("sample").textContent = T.sample;
const mode = $("mode"), showMode = () => {
  const dark = document.documentElement.dataset.okMode === "dark";
  mode.replaceChildren(icon(dark ? "sun" : "moon")); mode.setAttribute("aria-label", dark ? T.light : T.dark);
};
mode.addEventListener("click", () => oiksysTheme.set({ mode: document.documentElement.dataset.okMode === "dark" ? "light" : "dark" }));
document.addEventListener("oiksys:theme", showMode); showMode();
draw();
