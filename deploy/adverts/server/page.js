// Panel de anuncios in the browser: every advert with its picture, what they add up to, and one advert or one campaign open. The server
// says which ones and does the sums (what it answers is at the top of application.mjs). The names of the clients come from the portal,
// for the ones this person sees there. Nothing is stored, and what is no longer theirs leaves the screen with the next answer.
import { ask } from "/_frame/v1/session.js";
import { chart, spark } from "./chart.js";
import { dayBars, picker } from "./day-bars.js";
import { el } from "./dom.js";
import { icon, play } from "./icons.js";
import t, { apiece, change, contacts, count, longDay, money, shortDay, why } from "./es.mjs";

const API = "/api/panel-de-anuncios/v1/", HOME = "/panel-de-anuncios/", host = document.querySelector(".pan-page");
const WEEKS = 35, TOGETHER = 60, EVERY = 300_000, LIMIT = 30_000;
const USUAL = { client: "", where: "", days: "30", state: "", order: "spent" };
const OPTIONS = { where: t.networks, days: t.periods, state: t.states, order: t.orders };

// Where this person is, as the address says: a list, what was chosen in it and, maybe, something open. What it does not know is the usual.
function placeOf() {
  const asked = new URLSearchParams(location.search), kind = ["advert", "campaign"].find(one => asked.get(one));
  return { view: asked.get("view") === "campaigns" ? "campaigns" : "", open: kind ? { kind, id: asked.get(kind) } : null,
    choice: Object.fromEntries(Object.entries(USUAL).map(([name, usual]) => { const value = asked.get(name) ?? usual; return [name, OPTIONS[name] && !Object.hasOwn(OPTIONS[name], value) ? usual : value]; })) };
}
function address({ view: list = view, open: one = open, ...chosen } = {}) {
  const next = new URLSearchParams([["view", list], ...Object.entries({ ...choice, ...chosen }).filter(([name, value]) => value !== USUAL[name]), ...(one ? [[one.kind, one.id]] : [])].filter(([, value]) => value));
  return HOME + (next.size ? "?" + next : "");
}

let { view, open, choice } = placeOf();
// What was read: the list, the names of the clients and what is open; `one` is `null` if it is not theirs or does not exist.
let list = null, names = new Map(), nameless = false, one, turn = 0, reading = false, reload = null, note = "", listAt = 0, drawn = "";

// ── What is asked of the server ──────────────────────────────────────────────
async function read(path, asked = {}) {
  const query = new URLSearchParams(Object.entries(asked).filter(([, value]) => value)), to = path + (query.size ? "?" + query : "");
  // One that is never answered would stop every later one, and what was taken away would stay on the screen.
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), LIMIT), get = () => ask(to, { signal: stop.signal });
  try {
    let response = await get();
    // The pass of the portal may have run out on its way, and the next one is new. If it is the session, `ask` stops the page by itself.
    if (response.status === 401) response = await get();
    if (!response.ok) throw Object.assign(Error(), { status: response.status });
    return await response.json();
  } finally { clearTimeout(late); }
}
/** The list goes with everything that is asked: it says which clients are theirs now. The names are only a help: without them (`null`), it counts the same. */
async function readAll() {
  const here = open, [everything, mine, opened] = await Promise.all([read(API + (view || "adverts"), view ? { client: choice.client, where: choice.where } : choice), read("/api/bff/v1/my-clients").then(({ clients }) => new Map(clients.map(({ id, name }) => [id, name])), () => null),
    here ? read(API + here.kind, { id: here.id, days: choice.days }).catch(error => { if (error.status === 404) return null; throw error; }) : undefined]);
  return { list: everything, names: mine, one: opened };
}
function adopt(answer) {
  ({ list, one } = answer);
  const theirs = new Set(list.clients);
  nameless = answer.names === null;
  names = answer.names ?? new Map([...names].filter(([id]) => theirs.has(id)));
  if (one && !theirs.has(one[open.kind].client)) one = null;
  for (const [id, { client }] of pictures) if (!theirs.has(client)) pictures.delete(id);
}

// ── Pictures ─────────────────────────────────────────────────────────────────
// Only the ones of the cards that are near the screen, all together, and each one once while the page is open. `data`: null, it could not be read.
const pictures = new Map(), wanted = new Map();
let filling = false;
const near = new IntersectionObserver(seen => {
  for (const { isIntersecting, target } of seen) if (isIntersecting) {
    near.unobserve(target);
    // The same advert can be in the list and in what is open: the other one may have brought its picture meanwhile.
    if (target.dataset.wants) wanted.set(target.dataset.wants, target.dataset.client);
  }
  fill();
}, { rootMargin: "800px 0px" });
const look = () => { for (const card of host.querySelectorAll("[data-wants]")) near.observe(card); };
async function fill() {
  if (filling) return;
  filling = true;
  let lost = false;
  while (wanted.size) {
    const some = [...wanted].slice(0, TOGETHER);
    for (const [id] of some) wanted.delete(id);
    try {
      const got = await read(API + "pictures", { ids: some.map(([id]) => id).join(",") });
      // The client may have gone from the list while they were on their way.
      for (const [id, client] of some) if (list?.clients.includes(client)) { pictures.set(id, { client, data: got[id] ?? null }); lost ||= !got[id]; }
      for (const card of host.querySelectorAll("[data-wants]")) if (pictures.has(card.dataset.wants)) {
        const { data } = pictures.get(card.dataset.wants), img = card.querySelector("img.pan-scene");
        delete card.dataset.wants;
        if (data) img.src = data; else img.replaceWith(noPicture());
      }
    } catch (error) { /* The place stays empty, and it is asked for again with the next answer. */ lost ||= error.status === 403; break; }
  }
  filling = false;
  // One that is left out may be of a client that is no longer theirs: then its card goes too.
  if (lost) refresh();
}

// ── Pieces ───────────────────────────────────────────────────────────────────
const nameOf = id => names.get(id) ?? t.unnamed;
const net = where => el("span", { class: "pan-net", "data-net": where }, where);
const flag = (group, text) => el("span", { class: "pan-flag", "data-group": group }, icon(group), text);
const noPicture = () => el("p", { class: "pan-lost" }, t.pictureLost);
/** What an advert or a sum spent. Without a single day that could be read, it is not zero. */
const spentOf = one => one.spent === null ? t.none : money(one.spent);
const priceOf = one => one.spent === null ? t.unreadDays : one.results ? `${contacts(one.results)} · ${apiece(one.cost)} ${t.apiece}` : t.noContacts;
const button = (text, click) => el("button", { type: "button", class: "ok-btn", onclick: click }, text);
/** A link of this page, followed without loading it again, unless whoever presses wants another tab. */
const link = (more, props, ...children) => el("a", { href: address(more), onclick: event => { if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); go(more); }, ...props }, ...children);

/** How the advert is seen: its picture or, in a search, which has none, the text as it is read there. */
function pictureOf(one, large = false) {
  const { format, id, text } = one, word = t.formats[format];
  if (format === "search") return el("div", { class: "pan-picture is-search" }, el("small", {}, el("b", {}, t.sponsored), ` · ${one.site}`), el("strong", {}, text), el("p", {}, one.body));
  const known = pictures.get(id), lost = !one.picture || (!large && known?.data === null);
  const img = lost ? noPicture() : large ? el("img", { class: "pan-scene", alt: t.pictureOf(text), src: `${API}picture?id=${encodeURIComponent(id)}`, onerror: event => event.target.replaceWith(noPicture()) }) : el("img", { class: "pan-scene", alt: "", src: known?.data });
  return el("div", { class: "pan-picture" }, img, format === "video" && !lost ? play() : "", word ? el("span", { class: "pan-format" }, word) : "");
}
function card(one) {
  const said = one.warning, text = said && (said.of === "advert" ? t.warnings.advert : t.warnings.campaign[said.group]);
  const wants = one.picture && one.format !== "search" && !pictures.has(one.id) ? one.id : null;
  return el("li", { class: "pan-card", "data-id": one.id, "data-stopped": one.stopped, "data-wants": wants, "data-client": one.client }, pictureOf(one),
    el("div", { class: "pan-said" }, link({ open: { kind: "advert", id: one.id } }, {}, one.text), el("span", { class: "pan-from" }, net(one.where), ` · ${nameOf(one.client)}`),
      el("b", { class: "pan-spent" }, spentOf(one)), el("span", { class: "pan-price" }, priceOf(one)),
      one.absent ? el("span", { class: "pan-flag" }, t.absent(one.absent))
        : said ? flag(said.group, text) : one.stopped ? el("span", { class: "pan-flag" }, t.stopped) : ""));
}
const cards = some => el("ul", { class: "pan-cards" }, some.map(card));

// ── Choosing ─────────────────────────────────────────────────────────────────
// Each box is made once, so that whoever chooses with the keyboard stays in it when the list is drawn again.
const boxes = Object.fromEntries(["client", "where", "days", "state", "order"].map(name => {
  const box = el("select", { "aria-label": { client: t.client, where: t.network, days: t.period, state: t.state, order: t.order }[name], onchange: () => go({ [name]: box.value }, true) });
  return [name, el("span", { class: "ok-select" }, box)];
}));
function fillBoxes() {
  const byName = list.clients.map(id => [id, nameOf(id)]).sort(([, a], [, b]) => a.localeCompare(b, "es")), clients = [["", t.anyClient], ...byName];
  for (const [name, around] of Object.entries(boxes)) {
    const box = around.firstChild, options = name === "client" ? clients : Object.entries(OPTIONS[name]), now = JSON.stringify(options);
    if (box.dataset.options !== now) { box.replaceChildren(...options.map(([value, text]) => el("option", { value }, text))); box.dataset.options = now; }
    box.value = choice[name];
  }
  boxes.client.hidden = list.clients.length < 2; boxes.days.hidden = view === "campaigns";
  boxes.where.hidden = list.networks.length < 2 && !choice.where;
}

// ── All the adverts ──────────────────────────────────────────────────────────
function tile(name, value, now, before) {
  const by = change(now, before ?? null);
  return el("div", { class: "pan-tile" }, el("dt", {}, name), el("dd", {}, el("b", {}, value), by && el("span", {}, by)));
}
function charts({ byDay }) {
  const nets = list.networks.filter(where => !choice.where || choice.where === where), says = el("p", { class: "pan-reading", "aria-live": "polite" });
  const told = at => {
    const day = at === null ? null : byDay[at];
    says.replaceChildren(...(day ? [el("b", {}, t.dayOf(day.date)), ...nets.map(where => el("span", {}, net(where), day[where] ? ` ${money(day[where].spent)}, ${contacts(day[where].results)}` : ` ${t.none}`)), ...(day.missing ? [el("span", {}, t.dayMissing(day.missing))] : [])] : [t.help]));
  };
  const pick = picker(told); told(null);
  const euros = n => money(n * 100), row = day => el("tr", {}, el("th", { scope: "row" }, shortDay(day.date)), nets.flatMap(where => [el("td", {}, day[where] ? money(day[where].spent) : t.none), el("td", {}, day[where] ? count(day[where].results) : t.none)]));
  const table = el("div", { class: "pan-table", tabindex: "0", role: "region", "aria-label": t.table });
  return el("section", { class: "pan-days" }, el("div", { class: "pan-legend" }, nets.map(net)), says,
    el("div", { class: "pan-pair" }, dayBars({ title: t.byDaySpent, label: t.byDaySpent, days: byDay, value: (day, where) => (day[where]?.spent ?? 0) / 100, axis: euros, pick }),
      dayBars({ title: t.byDayResults, label: t.byDayResults, days: byDay, value: (day, where) => day[where]?.results ?? 0, axis: String, pick })),
    el("details", { ontoggle: () => table.childElementCount || table.append(el("table", { class: "ads-weeks" }, el("thead", {}, el("tr", {}, [t.day, ...nets.flatMap(where => [`${where}, €`, t.results])].map(name => el("th", { scope: "col" }, name)))), el("tbody", {}, byDay.map(row)))) }, el("summary", {}, t.table), table));
}
function drawAdverts({ adverts, now, before, silent }) {
  return [
    el("dl", { class: "pan-tiles" }, tile(t.spent, spentOf(now), now.spent, before?.spent), tile(t.results, now.results === null ? t.none : count(now.results), now.results, before?.results), tile(t.each, now.cost === null ? t.none : apiece(now.cost), now.cost, before?.cost)),
    el("p", { class: "pan-small" }, before ? t.against(choice.days) : t.noBefore(choice.days), now.missing ? ` ${t.missing(now.missing)}` : ""),
    adverts.length ? charts(list) : "",
    el("div", { class: "pan-head" }, el("h2", {}, t.count(adverts.length)), el("div", {}, boxes.state, boxes.order)),
    adverts.length ? cards(adverts) : el("p", { class: "pan-none" }, t.nothingSpent),
    silent ? el("p", { class: "pan-small" }, t.silent(silent)) : "",
  ];
}

// ── The campaigns ────────────────────────────────────────────────────────────
/** Without a day that could be read there is no line to draw: it would be a zero that nobody knows. */
const drawable = one => one.days.length > 1 && one.target !== null && one.days.some(day => day.spend !== null);
function campaignRow(one) {
  const group = one.stopped ? "unknown" : one.group;
  return el("li", { class: "pan-row", "data-group": group, "data-id": one.id }, icon(group),
    el("div", {}, link({ open: { kind: "campaign", id: one.id } }, {}, one.name), el("p", { class: "ads-why" }, one.stopped ? t.ended(one.ends) : why(one, one.target)), el("p", { class: "ads-where" }, `${one.where} · ${nameOf(one.client)}`)),
    drawable(one) ? spark(one, one.target, one.stopped ? one.days.length : WEEKS) : "");
}
function drawCampaigns({ running, stopped, until }) {
  const group = (name, some) => some.length ? el("section", {}, el("h2", { class: "pan-group" }, name, " ", el("span", {}, String(some.length))), el("ul", { class: "pan-rows" }, some.map(campaignRow))) : "";
  if (!running.length && !stopped.length) return [el("p", { class: "pan-none" }, t.noCampaigns)];
  return [...Object.entries(t.groups).map(([key, name]) => group(name, running.filter(one => one.group === key))), group(t.stoppedGroup, stopped), el("p", { class: "pan-small" }, t.judged(new Date(Date.parse(until) - (WEEKS - 1) * 864e5).toISOString().slice(0, 10), until))];
}

// ── What is open ─────────────────────────────────────────────────────────────
const since = one => el("p", { class: "pan-small" }, t.began(one.starts), one.stopped && one.ends ? ` ${t.ended(one.ends)}` : "",
  one.absent ? ` ${t.absent(one.absent)}` : "");
/** The verdict with the days it speaks of: a campaign put right last week still carries the weeks before. */
const verdict = one => one.stopped ? "" : el("div", { class: "pan-verdict" },
  el("p", { class: "ads-verdict", "data-group": one.group }, icon(one.group), t.verdicts[one.verdict]), el("p", { class: "ads-reason" }, why(one, one.target)), one.mended ? el("p", {}, t.mended) : "",
  el("p", { class: "pan-small" }, [one.days.length ? t.days(one.days[0].date, one.days.at(-1).date) : "", one.target === null ? "" : names.has(one.client) ? t.limit(names.get(one.client), one.target) : t.limitAlone(one.target)].filter(Boolean).join(" ")));
const heading = text => el("h2", { class: "pan-title", id: "pan-title", tabindex: "-1" }, text), kindOf = one => el("p", { class: "pan-kind" }, net(one.where), ` · ${nameOf(one.client)}`);
const block = (title, ...inside) => el("section", { class: "pan-block" }, title ? el("h3", {}, title) : "", ...inside);

/** What its card already says, so that whoever opens it on a slow connection sees at once which one it is. */
const beginning = one => [kindOf(one), el("div", { class: "pan-big" }, pictureOf(one, true)), heading(one.text)];
const figures = one => block(t.inPeriod(choice.days), el("p", { class: "pan-figure" }, el("b", {}, spentOf(one)), ` · ${priceOf(one)}`), one.starts ? since(one) : "");
function drawAdvert({ advert: one, campaign, others }) {
  return [...beginning(one), one.format === "search" || !one.body ? "" : el("p", {}, one.body), one.button ? el("span", { class: "pan-button" }, one.button) : "", figures(one),
    drawable({ ...campaign, days: one.days }) ? block("", chart({ ...one.own, days: one.days }, campaign.target)) : "",
    block(t.inCampaign(campaign.name), verdict(campaign), !one.stopped && one.own.group === "unknown" && others.length ? el("p", { class: "pan-small" }, t.oneSays) : "", link({ open: { kind: "campaign", id: campaign.id } }, { class: "pan-link" }, t.seeCampaign)),
    others.length ? block(t.others, cards(others)) : ""];
}
const drawCampaign = ({ campaign: one, adverts }) => [kindOf(one), heading(one.name), verdict(one), since(one), drawable(one) ? block("", chart(one, one.target)) : "", block(t.itsAdverts, cards(adverts))];

// ── The page ─────────────────────────────────────────────────────────────────
// `invented` stays in sight over every list and over what is open: nobody may take the figures for real.
const invented = el("p", { class: "pan-invented", hidden: true }, el("span", {}, t.invented)), says = el("p", { class: "ok-alert is-warn", role: "status", hidden: true });
const top = el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title))), views = el("nav", { class: "ok-tabs", "aria-label": t.views });
const connection = el("a", { class: "ok-btn", href: HOME + "_key/" }, t.connection);
const session = read("/auth/session").catch(() => ({ user: {} }));
session.then(({ user }) => { if (user.can_manage_roles === true) top.append(connection); });
const area = el("section", { class: "pan-list", "aria-label": t.title }), panel = el("article", { class: "pan-open", "aria-labelledby": "pan-title", hidden: true }), split = el("div", { class: "pan-split" }, area, panel);
const filters = el("div", { class: "pan-filters" }, boxes.client, boxes.where, boxes.days), body = el("div", { class: "pan-body" }), foot = el("div", { class: "pan-foot" });
const loading = () => el("p", { class: "ok-loading", role: "status" }, t.loading);

function drawTop() {
  invented.hidden = !list?.invented;
  says.textContent = [note, nameless ? t.nameless : ""].filter(Boolean).join(" "); says.hidden = !says.textContent;
  views.replaceChildren(...[["", t.all], ["campaigns", t.campaigns]].map(([to, name]) => link({ view: to, open: null }, { class: "ok-tab", "aria-current": to === view ? "page" : null }, name)));
}
/** Only if it is another one than the one on the screen: it can have a thousand cards, and it is read again with everything. */
function drawList() {
  const now = JSON.stringify([view, choice, list, [...names]]);
  if (now === drawn) return;
  drawn = now;
  const held = document.activeElement;
  if (area.firstChild !== filters) area.replaceChildren(filters, body, foot);
  fillBoxes();
  body.replaceChildren(...(view ? drawCampaigns(list) : drawAdverts(list)).filter(Boolean));
  foot.replaceChildren(...[list.invented && el("p", {}, t.invention), el("p", {}, t.contact)].filter(Boolean));
  if (held !== document.activeElement && held.isConnected) held.focus({ preventScroll: true });
}
/** Which one of the list is open. */
function mark() {
  for (const row of area.querySelectorAll("li[data-id]")) {
    row.toggleAttribute("data-open", row.dataset.id === open?.id);
    if (row.dataset.id === open?.id) row.querySelector("a").setAttribute("aria-current", "true"); else row.querySelector("a").removeAttribute("aria-current");
  }
}
function drawOpen() {
  host.toggleAttribute("data-open", open !== null);
  panel.hidden = open === null;
  mark();
  if (open === null) return panel.replaceChildren();
  const held = document.activeElement?.id === "pan-title", known = one === undefined && open.kind === "advert" ? list?.adverts?.find(({ id }) => id === open.id) : null, title = el("p", { id: "pan-title", tabindex: "-1" }, t.gone[open.kind]);
  const way = el("p", { class: "pan-way" }, link({ open: null }, { class: "pan-back" }, icon("back"), t.back[view]), link({ open: null }, { class: "ok-btn is-sm is-quiet pan-close" }, t.close));
  panel.replaceChildren(way, ...(one ? (open.kind === "advert" ? drawAdvert : drawCampaign)(one) : one === null ? [el("div", { class: "ok-state" }, title)] : known ? [...beginning(known), figures(known), loading()] : [loading()]).filter(Boolean));
  if (held) panel.querySelector("#pan-title")?.focus({ preventScroll: true });
}
function drawAll() {
  if (split.parentNode !== host) host.replaceChildren(invented, top, says, views, split);
  drawTop(); drawList(); drawOpen(); look();
}
/** Whether what is open has taken the place of the list, as on a phone. */
const alone = () => getComputedStyle(area).display === "none";
const toTop = () => { if (alone()) scrollTo(0, 0); else panel.scrollTop = 0; panel.querySelector("#pan-title")?.focus({ preventScroll: true }); };

/** Goes somewhere else in this page. What is chosen in a list does not leave a step behind each time: going back leaves the list. */
function go(more, instead = false) {
  history[instead ? "replaceState" : "pushState"](null, "", address(more));
  enter();
}
/** What the address says, with nothing left of what was in front. */
function enter() {
  const before = { view, open };
  if (open === null) listAt = scrollY;
  ({ view, open, choice } = placeOf());
  note = "";
  const other = open?.id !== before.open?.id || open?.kind !== before.open?.kind;
  if (other) one = undefined;
  // Another list has other things in it: what is there of the one before does not wait on the screen.
  if (view !== before.view) { list &&= { ...list, adverts: null }; drawn = ""; area.replaceChildren(loading()); }
  if (split.parentNode === host) {
    const hidden = alone();
    drawTop();
    if (other) drawOpen();
    area.toggleAttribute("data-asking", !other && view === before.view);
    if (view !== before.view && !open) scrollTo(0, 0);
    else if (other && open) toTop();
    else if (other) {
      const row = area.querySelector(`li[data-id="${CSS.escape(before.open.id)}"]`);
      if (hidden) scrollTo(0, listAt); else row?.scrollIntoView({ block: "nearest" });
      row?.querySelector("a").focus({ preventScroll: true });
    }
  }
  load();
}

// ── Reading, and reading again ───────────────────────────────────────────────
/** Nobody can have adverts here yet: what is missing, and what this person can do about it. `mine`: the turn of the answer that says so. */
async function drawWaiting(waiting, mine) {
  // What was there goes first, and not when the next answer comes.
  const says = t.waiting[waiting], state = (...inside) => el("div", { class: "ok-state", "data-waiting": waiting }, el("b", {}, says.title), ...inside);
  if (!host.querySelector(`[data-waiting="${waiting}"]`)) host.replaceChildren(top, state());
  if (waiting === "adverts") return;
  if (waiting === "account") {
    const { user } = await session;
    if (mine === turn && user.can_manage_roles === true) host.replaceChildren(top, state(el("p", {}, says.own)));
    return;
  }
  // Whoever administers registers the clients, but only an owner gives themselves a permission. If it cannot be read, neither.
  const { user } = await read("/auth/session").catch(() => ({ user: {} })), can = (waiting === "company" ? user.can_manage_roles : user.is_owner) === true;
  if (mine !== turn) return;
  const to = people => says.others(people.length ? new Intl.ListFormat("es", { type: "disjunction" }).format(people.length > 3 ? [...people.slice(0, 3), t.another] : people) : t.anyone);
  const about = el("p", {}, can ? says.own : to([]));
  host.replaceChildren(top, state(about, can ? el("a", { class: "ok-btn is-primary", href: says.href }, says.go) : ""));
  // The names are only a help: without them, the sentence is already there. Nobody asks themselves.
  if (!can && user.display_name) read("/api/bff/v1/administrators").then(({ administrators }) => { about.textContent = to(administrators.map(({ name }) => name).filter(name => name !== user.display_name)); }).catch(() => {});
}
/** Leaves nothing of what was read, on the screen or behind it. */
function clear() { list = null; drawn = ""; one = undefined; names = new Map(); nameless = false; pictures.clear(); wanted.clear(); for (const place of [body, panel, boxes.client.firstChild]) place.replaceChildren(); delete boxes.client.firstChild.dataset.options; }
const said = () => JSON.stringify([list, [...names], nameless, one ?? null]);

/** `quiet`: nobody asked for it. Then nothing moves if nothing has changed, and if it cannot be read, what there was stays and says so. */
async function load({ quiet = false, say = "" } = {}) {
  const mine = ++turn, first = one === undefined && open !== null, before = quiet ? said() : "";
  reading = true;
  if (!quiet) host.setAttribute("aria-busy", "true");
  try {
    const answer = await readAll();
    if (mine !== turn) return;
    adopt(answer); reload = null;
    if (list.waiting) { clear(); list = answer.list; await drawWaiting(list.waiting, mine); }
    else if (quiet && said() === before) { note = note === t.old ? "" : note; drawTop(); look(); }
    else { note = say || (quiet && note !== t.old ? note : ""); const titled = panel.querySelector("#pan-title") !== null; drawAll(); if (first && !titled) toTop(); }
  } catch (error) {
    if (mine !== turn) return;
    // The permission has gone while they were here: the page of the application says so itself.
    if (error.status === 403 && list) { clear(); host.replaceChildren(); return location.replace(HOME); }
    if (error.status === 404 && choice.client) { history.replaceState(null, "", address({ client: "" })); ({ choice } = placeOf()); return await load({ say: t.gone.client }); }
    if (quiet) { note = t.old; return drawTop(); }
    clear();
    reload = () => load({ say });
    host.replaceChildren(top, el("div", { class: "ok-state", role: "alert" }, el("p", {}, t.unread), button(t.retry, reload)));
  } finally { if (mine === turn) { reading = false; host.removeAttribute("aria-busy"); area.removeAttribute("data-asking"); } }
}
/** What is on the screen grows old: it is read again when somebody comes back to it, and now and then in front of them. */
function refresh() {
  if (document.hidden || reading) return;
  return reload ? reload() : load({ quiet: true });
}

host.append(loading());
history.scrollRestoration = "manual";
load();
addEventListener("popstate", enter);
document.addEventListener("visibilitychange", refresh);
for (const again of ["focus", "pageshow", "online"]) addEventListener(again, refresh);
document.addEventListener("oiksys:session-ended", clear);
setInterval(refresh, EVERY);
