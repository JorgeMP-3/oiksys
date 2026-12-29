// The panel to be looked at: every advert with its picture, and what they add up to. What is shown comes from panel.mjs.
import { agency, AGENCY } from "./agency.mjs";
import { chart, spark } from "./chart.js";
import { dayBars, picker } from "./day-bars.js";
import { el } from "./dom.js";
import { icon } from "./drawings.js";
import { DAYS, dayAt } from "./figures.mjs";
import { chosenCampaigns, look, NETWORKS, PERIODS, read, START, warning } from "./panel.mjs";
import { change, P } from "./panel-words.js";
import { picture } from "./pictures.js";
import { contacts, longDay, money, shortDay, T, why } from "./words.js";

const $ = id => document.getElementById(id);
const data = read(agency()), choice = { ...START };
const euros = n => `${new Intl.NumberFormat("es-ES", { useGrouping: "always" }).format(n)} €`;

// Where we are: a list (all the adverts, or the campaigns) and, maybe, something open over it.
let list = "", open = null;
function route() {
  const [kind, id] = location.hash.slice(1).split("/");
  open = kind === "a" ? data.adverts.find(one => one.id === id) : kind === "c" ? data.campaigns.find(one => one.id === id) : null;
  if (!open) list = kind === "campanas" ? "campaigns" : "";
}

// ── Pieces ────────────────────────────────────────────────────────────────
const net = where => el("span", { class: "pan-net", "data-net": where }, where);
const flag = (group, text) => el("span", { class: "pan-flag", "data-group": group }, icon(group), text);
/** What an advert or a sum spent. Without a single day that could be read, it is not zero. */
const spentOf = one => one.unread ? T.none : money(one.spent);
const priceOf = one => one.unread ? T.unread : one.results ? `${contacts(one.results)} · ${money(one.cost)} ${P.apiece}` : P.noContacts;

function select(name, label, options) {
  const box = el("select", { "aria-label": label, onchange: () => { choice[name] = name === "days" ? Number(box.value) : box.value; draw(); } },
    Object.entries(options).map(([value, text]) => el("option", { value, selected: String(choice[name]) === value }, text)));
  return el("span", { class: "ok-select" }, box);
}

function card(one) {
  const said = warning(one), text = said && (said.of === "advert" ? P.warnings.advert : P.warnings.campaign[said.group]);
  return el("li", { class: "pan-card", "data-open": one.id === open?.id, "data-stopped": one.stopped },
    picture(one),
    el("div", { class: "pan-said" },
      el("a", { href: `#a/${one.id}`, "aria-current": one.id === open?.id ? "true" : null }, one.text),
      el("span", { class: "pan-from" }, net(one.where), ` · ${one.client.name}`),
      el("b", { class: "pan-spent" }, spentOf(one)),
      el("span", { class: "pan-price" }, priceOf(one)),
      said ? flag(said.group, text) : one.stopped ? el("span", { class: "pan-flag" }, P.stopped) : ""));
}
const cards = some => el("ul", { class: "pan-cards" }, some.map(card));

// ── All the adverts ───────────────────────────────────────────────────────
function tile(name, value, now, before) {
  const by = before === null ? "" : change(now, before);
  return el("div", { class: "pan-tile" }, el("dt", {}, name), el("dd", {}, el("b", {}, value), by && el("span", {}, by)));
}
function charts({ byDay }) {
  const says = el("p", { class: "pan-reading", "aria-live": "polite" });
  const read = at => {
    const day = at === null ? null : byDay[at];
    says.replaceChildren(...(day ? [el("b", {}, P.dayOf(day.date)), ...NETWORKS.filter(where => !choice.where || choice.where === where).map(where =>
      el("span", {}, net(where), ` ${money(day[where].spent)}, ${contacts(day[where].results)}`))] : [P.help]));
  };
  const pick = picker(read); read(null);
  const euroValue = (day, where) => day[where].spent / 100;
  return el("section", { class: "pan-days" },
    el("div", { class: "pan-legend" }, NETWORKS.filter(where => !choice.where || choice.where === where).map(net)), says,
    el("div", { class: "pan-pair" },
      dayBars({ title: P.byDaySpent, label: P.byDaySpent, days: byDay, value: euroValue, axis: euros, pick }),
      dayBars({ title: P.byDayResults, label: P.byDayResults, days: byDay, value: (day, where) => day[where].results, axis: String, pick })),
    el("details", {}, el("summary", {}, P.table), el("div", { class: "pan-table" }, el("table", { class: "ads-weeks" },
      el("thead", {}, el("tr", {}, [P.day, ...NETWORKS.flatMap(where => [`${where}, €`, P.results])].map(name => el("th", { scope: "col" }, name)))),
      el("tbody", {}, byDay.map(day => el("tr", {}, el("th", { scope: "row" }, shortDay(day.date)), NETWORKS.flatMap(where => [el("td", {}, money(day[where].spent)), el("td", {}, String(day[where].results))]))))))));
}
function drawAdverts(seen) {
  const { adverts, now, before, silent } = seen;
  return [
    el("dl", { class: "pan-tiles" }, tile(P.spent, spentOf(now), now.spent, before?.spent ?? null), tile(P.results, String(now.results), now.results, before?.results ?? null),
      tile(P.each, now.cost === null ? T.none : money(now.cost), now.cost, before?.cost ?? null)),
    el("p", { class: "pan-small" }, before ? P.against(choice.days) : P.noBefore, now.missing ? ` ${P.missing(now.missing)}` : ""),
    adverts.length ? charts(seen) : "",
    el("div", { class: "pan-head" }, el("h2", {}, P.count(adverts.length)), el("div", {}, select("state", P.state, P.states), select("order", P.order, P.orders))),
    adverts.length ? cards(adverts) : el("p", { class: "pan-none" }, P.none),
    silent ? el("p", { class: "pan-small" }, P.silent(silent)) : "",
  ];
}

// ── The campaigns ─────────────────────────────────────────────────────────
function campaignRow(one) {
  return el("li", { class: "ok-row ads-row", "data-group": one.stopped ? "unknown" : one.group, "data-open": one.id === open?.id },
    el("span", { class: "ok-row-source" }, icon(one.stopped ? "unknown" : one.group)),
    el("a", { class: "ok-row-main", href: `#c/${one.id}`, "aria-current": one.id === open?.id ? "true" : null },
      el("b", {}, one.name), el("span", { class: "ads-why" }, one.stopped ? P.ended(one.days.at(-1).date) : why(one, one.target)),
      el("span", { class: "ads-where" }, `${one.where} · ${one.client.name}`)),
    spark(one, one.target, one.stopped ? one.days.length : DAYS));
}
function drawCampaigns() {
  const { running, stopped } = chosenCampaigns(data, { ...choice, state: "" });
  const group = (key, name, some) => some.length ? el("section", { "data-group": key }, el("h3", { class: "ok-group" }, name, " ", el("span", {}, String(some.length))), el("ul", { class: "ok-rows" }, some.map(campaignRow))) : "";
  if (!running.length && !stopped.length) return [el("p", { class: "pan-none" }, P.noCampaigns)];
  return [...Object.entries(T.groups).map(([key, name]) => group(key, name, running.filter(one => one.group === key))), group("unknown", P.stoppedGroup, stopped),
    el("p", { class: "pan-small" }, `${T.period(dayAt(0), dayAt(DAYS - 1))}.`)];
}

// ── What is open ──────────────────────────────────────────────────────────
const since = one => el("p", { class: "pan-small" }, P.began(one.days[0].date), one.stopped ? ` ${P.ended(one.days.at(-1).date)}` : "");
/** The verdict with the days it speaks of: a campaign put right last week still carries the weeks before. */
const verdict = one => one.stopped ? "" : el("div", { class: "pan-verdict" },
  el("p", { class: "ads-verdict", "data-group": one.group }, icon(one.group), T.verdicts[one.verdict]),
  el("p", { class: "ads-reason" }, why(one, one.target)), one.mended ? el("p", {}, P.mended) : "", el("p", { class: "pan-small" }, `${T.period(one.days[0].date, one.days.at(-1).date).replace(/^5 semanas, d/, "D")}. ${P.limit(one.client.name, one.target)}`));

function drawAdvert(one) {
  // Its own figures do not depend on what the list has chosen, only on the days.
  const here = look(data, { ...START, days: choice.days }).adverts.find(other => other.id === one.id), others = one.campaign.adverts.length > 1 ? data.adverts.filter(other => other.campaign.id === one.campaign.id && other.id !== one.id) : [];
  const { campaign, own } = one;
  return [
    el("span", { class: "ok-panel-kind" }, net(one.where), ` · ${one.client.name}`),
    el("div", { class: "pan-big" }, picture(one)),
    el("h2", { class: "ok-panel-title" }, one.text), one.kind === "search" ? "" : el("p", { class: "ok-panel-text" }, one.body),
    one.button ? el("span", { class: "pan-button" }, one.button) : "",
    el("section", { class: "pan-block" }, el("h3", {}, `${P.inPeriod}: ${P.periods[choice.days].toLowerCase()}`),
      el("p", { class: "pan-figure" }, here ? [el("b", {}, spentOf(here)), ` · ${priceOf(here)}`] : P.nothing), since(one)),
    el("section", { class: "pan-block" }, chart({ ...one, group: own.group, verdict: own.verdict }, campaign.target)),
    el("section", { class: "pan-block" }, el("h3", {}, P.inCampaign(campaign.name)), verdict(campaign),
      !one.stopped && own.group === "unknown" && others.length ? el("p", { class: "pan-small" }, P.oneSays) : "",
      el("a", { class: "pan-link", href: `#c/${campaign.id}` }, P.seeCampaign)),
    others.length ? el("section", { class: "pan-block" }, el("h3", {}, P.others), cards(withPeriod(others))) : "",
  ];
}
function drawCampaign(one) {
  return [
    el("span", { class: "ok-panel-kind" }, net(one.where), ` · ${one.client.name}`), el("h2", { class: "ok-panel-title" }, one.name), verdict(one), since(one),
    el("section", { class: "pan-block" }, chart(one, one.target)),
    el("section", { class: "pan-block" }, el("h3", {}, P.itsAdverts), cards(withPeriod(data.adverts.filter(other => other.campaign.id === one.id)))),
  ];
}
/** The cards inside a campaign have the figures of its whole life here, and not the ones of the period. */
const withPeriod = some => some.map(one => ({ ...one, ...one.own, unread: false }));

// ── Together ──────────────────────────────────────────────────────────────
const wide = matchMedia("(min-width: 45rem)"), panel = $("panel"), body = $("body");
function draw() {
  const seen = look(data, choice);
  for (const link of document.querySelectorAll("[data-view]")) link.toggleAttribute("aria-current", link.dataset.view === list);
  $("filters").replaceChildren(
    select("client", P.client, { "": P.anyClient, ...Object.fromEntries(data.clients.map(({ id, name }) => [id, name])) }),
    select("where", P.network, { "": P.anyNetwork, ...Object.fromEntries(NETWORKS.map(where => [where, where])) }),
    list ? "" : select("days", P.period, Object.fromEntries(PERIODS.map(days => [days, P.periods[days]]))));
  body.replaceChildren(...(list ? drawCampaigns() : drawAdverts(seen)).filter(Boolean));
  $("split").toggleAttribute("data-side", Boolean(open)); document.body.toggleAttribute("data-ok-open", Boolean(open));
  panel.hidden = !open;
  if (open) panel.replaceChildren(el("a", { class: "pan-close", href: list ? "#campanas" : "#" }, P.close), ...(open.campaign ? drawAdvert(open) : drawCampaign(open)).filter(Boolean));
  $("back").replaceChildren(icon("back"), P.back[list]); $("back").setAttribute("href", list ? "#campanas" : "#");
}
let from = 0, shown = null;
function go() {
  const was = shown;
  route();
  if (!wide.matches && open && !was) from = scrollY;
  draw(); shown = open?.id ?? null;
  if (!wide.matches) { scrollTo(0, open ? 0 : was ? from : 0); if (open) panel.focus({ preventScroll: true }); }
  else if (shown !== was) panel.scrollTop = 0;
}
addEventListener("hashchange", go);

$("company").textContent = AGENCY; $("sample").textContent = T.sample; $("title").textContent = P.title;
$("adverts").textContent = P.all; $("campaigns").textContent = P.campaigns;
$("foot").append(el("p", {}, P.made), el("p", {}, P.contact), el("p", {}, el("a", { class: "pan-link", href: "/campaigns.html" }, P.yesterday)));
const mode = $("mode"), showMode = () => {
  const dark = document.documentElement.dataset.okMode === "dark";
  mode.replaceChildren(icon(dark ? "sun" : "moon")); mode.setAttribute("aria-label", dark ? T.light : T.dark);
};
mode.addEventListener("click", () => oiksysTheme.set({ mode: document.documentElement.dataset.okMode === "dark" ? "light" : "dark" }));
document.addEventListener("oiksys:theme", showMode); showMode();
go();
