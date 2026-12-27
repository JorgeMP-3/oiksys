// Citas in the browser: a week, a new appointment or another time for one, who has arrived. The names of the clients come from the portal, for the
// ones this person sees there; the server of this application only keeps their identifiers.
import { ask } from "/_frame/v1/session.js";
import t from "/citas/es.mjs";

const API = "/api/citas/v1/", host = document.querySelector(".cit"), params = new URLSearchParams(location.search);
// What was sent and nobody knows yet whether it was saved: its name, its day, its time and, when it was moved, from which one. For whoever
// leaves this page meanwhile, or is signed out, and comes back to it in this tab.
const ASKED = "citas:asked";
const remember = (visit) => { try { visit ? sessionStorage.setItem(ASKED, JSON.stringify({ id: visit.id, date: visit.date, time: visit.time, revision: visit.revision })) : sessionStorage.removeItem(ASKED); } catch { /* private mode: the week still shows it */ } };
const remembered = () => { try { const visit = JSON.parse(sessionStorage.getItem(ASKED)); return visit?.id && /^\d{4}-\d\d-\d\d$/.test(visit.date) ? visit : null; } catch { return null; } };
const DAY_MS = 86400_000, at = (day) => new Date(day + "T12:00:00Z"), move = (day, n) => new Date(+at(day) + n * DAY_MS).toISOString().slice(0, 10);
const say = (day, options) => { const text = at(day).toLocaleDateString("es-ES", { timeZone: "UTC", ...options }); return text[0].toUpperCase() + text.slice(1); };
const monday = (day) => move(day, -((at(day).getUTCDay() + 6) % 7));
/**
 * What is said of an appointment is a function of how it is once the week is read: `found`, or nothing if it is not there. It
 * says its day, because on a phone neither its heading nor the top of the page may be in sight.
 */
const good = (text) => ({ text, look: "is-good" });
const when = ({ date, time, arrived }) => t.at(at(date).toLocaleDateString("es-ES", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).replace(",", ""), time, arrived);
/**
 * What comes by itself, or when the page is opened again, stays at the foot of the screen: it is read wherever the page is,
 * which each browser decides after a reload, and nothing moves under this person.
 */
const aside = (text, look = "is-warn") => ({ text, look, foot: true }), OLD = aside(t.old);
const changed = (found) => (found ? t.changed(when(found)) : t.unknown);
/** What came of what was sent. `saved`: the server said that it was; without it, nobody knew. */
const outcome = ({ date, time, revision }, saved = false) => (found) => {
  if (!found) return saved || revision !== undefined ? t.unknown : t.missing;
  if (revision === undefined) return good(t.kept(when(found)));
  if (found.date === date && found.time === time) return good(t.moved(when(found)));
  return !saved && found.revision === revision ? t.unmoved(when(found)) : changed(found);
};
const LATE = 10_000, AGAIN = 1000, EVERY = 60_000;
let names = new Map(), manages = false, week = null, from = params.get("fecha"), item = params.get("item"), csrf = null, reload = null, saving = false, said = "", spoke = null, turn = 0;

function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (value === true) node.setAttribute(name, "");
    else if (value != null && value !== false) node.setAttribute(name, value);
  }
  node.append(...children.filter((child) => child != null));
  return node;
}
const button = (text, click, look = "", more = {}) => el("button", { type: "button", class: ("ok-btn " + look).trim(), onclick: click, ...more }, text);
async function read(path) {
  const response = await ask(path);
  if (!response.ok) throw Object.assign(Error(), { status: response.status });
  return response.json();
}
/** What came of saving, by its status; 0, it never left. `null`: no answer came, or not one of Citas, and nobody knows whether it was saved. */
async function save(path, body) {
  const kept = csrf !== null;
  try { csrf ??= (await read("/auth/session")).csrf_token; } catch { return 0; }
  try {
    const { status } = await ask(API + path, { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify(body), signal: AbortSignal.timeout(LATE) });
    if ([401, 403].includes(status)) csrf = null;
    // Whoever has signed in again in another tab has another token.
    if (status === 403 && kept) return save(path, body);
    return status < 500 ? status : null;
  } catch { return null; }
}

/** Out of the week, which is drawn again when an answer comes: what somebody is writing meanwhile stays. */
function dialog(title, body, foot) {
  const box = el("dialog", { class: "ok-dialog cit-dialog", "aria-label": title, onclose: () => box.remove() },
    el("div", { class: "ok-dialog-h" }, el("h2", { class: "ok-h2" }, title)), body, foot);
  document.body.append(box);
  box.showModal();
  return box;
}

/** Who comes; `inside` a sentence. Only whoever administers reads the name of somebody archived. */
const nameOf = (visit, inside = false) => names.get(visit?.client) ?? (visit?.archived ? t.archived[inside ? "someone" : "name"] : t.hidden);
/** With whom this person can note an appointment: they change that client's, and read its name. */
const offered = () => week.editable.filter((id) => names.has(id)).sort((a, b) => names.get(a).localeCompare(names.get(b), "es"));
/** A new appointment or, with `visit`, another day or time for that one. */
function form(visit = null) {
  const id = visit?.id ?? crypto.randomUUID(), wrong = el("p", { role: "alert", hidden: true });
  const field = (label, control) => el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, label), control);
  const day = el("input", { class: "ok-input", type: "date", name: "date", required: true, min: visit?.date < week.today ? visit.date : week.today, value: visit?.date ?? (from > week.today ? from : week.today) });
  const time = el("input", { class: "ok-input", type: "time", name: "time", required: true, value: visit?.time });
  const both = el("div", { class: "ok-form-row" }, field(t.form.day, day), field(t.form.time, time));
  const allowed = offered(), who = el("select", { required: true, name: "client" }, el("option", { value: "" }, t.form.pick), ...allowed.map((one) => el("option", { value: one }, names.get(one))));
  if (allowed.includes(params.get("client"))) who.value = params.get("client");
  const reason = el("input", { class: "ok-input", name: "reason", required: true, maxlength: 120, autocomplete: "off" });
  const send = el("button", { class: "ok-btn is-primary", type: "submit", form: "cit-new" }), leave = button("", () => box.close()), label = visit ? t.form.move : t.form.save;
  const fields = el("fieldset", { class: "cit-fields" }, ...(visit ? [both] : [field(t.form.who, el("div", { class: "ok-select" }, who)), both, field(t.form.reason, reason)]));
  // `asked`: what was sent and nobody knows whether it was saved. Until it is known it is asked again as it was, and nothing else can be written.
  // The week knows that one is on its way (`saving`), also for whoever has closed this: another is not begun until it is known.
  let asked = null;
  const look = (problem = "") => {
    // Whoever pressed Enter in a field stays in the dialog when the fields close.
    if (saving) send.focus();
    fields.disabled = saving || Boolean(asked);
    send.setAttribute("aria-disabled", saving);
    send.textContent = saving ? t.form.saving : asked ? t.retry : label;
    leave.textContent = saving || asked ? t.form.leave : t.form.close;
    wrong.className = asked ? "ok-alert is-warn" : "ok-field-error";
    wrong.hidden = !problem; wrong.textContent = problem;
    if (problem) wrong.scrollIntoView({ block: "nearest" });
  };
  const known = (sent, note, unread) => { asked = null; box.close(); from = monday(sent.date); item = id; return load(note, unread); };
  const search = () => known(asked, outcome(asked), t.unsureUnread);
  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const sent = asked ?? { id, date: day.value, time: time.value, ...(visit ? { revision: visit.revision } : { client: who.value, reason: reason.value }) }, path = visit ? "mover" : "lista";
    if (visit?.date === sent.date && visit.time === sent.time) return box.close();
    saving = true; look(); remember(sent);
    let status = await save(path, sent);
    if (status === null) { asked = sent; await new Promise((resolve) => setTimeout(resolve, AGAIN)); status = await save(path, sent); }
    saving = false;
    // Whoever closed meanwhile reads what came of it in the week.
    if (status === (visit ? 200 : 201)) {
      const told = outcome(sent, true), quiet = box.open;
      return known(sent, (found) => (quiet && found?.date === sent.date && found.time === sent.time ? "" : told(found)), t.keptUnread);
    }
    if (visit && [404, 409].includes(status)) return known(sent, changed, t.unread);
    if (status === 409) return known(sent, outcome(sent), t.keptUnread);
    if (status === 410) return known(sent, t.gone, t.gone);
    if (!box.open) {
      if (asked) return search();
      item = visit ? id : null;
      return load(t.refused[status] ?? t.failed);
    }
    if (!asked) remember(null);
    look(asked ? (visit ? t.unsureMove : t.unsure) : t.refused[status] ?? t.failed);
  }
  const box = dialog(visit ? t.moving(nameOf(visit, true)) : t.make, el("form", { id: "cit-new", class: "ok-dialog-b", onsubmit: submit }, fields, wrong), el("div", { class: "ok-dialog-f" }, leave, send));
  look();
  box.addEventListener("close", () => { if (saving) draw(aside(t.onItsWay, "")); else if (asked) search(); });
}

async function change(path, body, node) {
  for (const one of node.closest("li")?.querySelectorAll("button") ?? []) one.disabled = true;
  const status = await save(path, body);
  // What went wrong is said beside it. One that has just been cancelled is not looked for: the week stays where it was.
  if (status !== 200) item = body.id;
  else if (path === "anular" || item !== body.id) item = null;
  const lost = (found) => (path === "anular" ? (found ? t.uncancelled(when(found)) : good(t.cancelled)) : !found ? t.unknown : found.arrived === body.done ? "" : t.failed);
  const note = { 200: "", 403: t.denied, 404: (found) => (!found ? t.unknown : path === "anular" ? t.failed : t.otherDay(when(found))), 409: changed }[status] ?? (status === null ? lost : t.failed);
  await load(note, status === 200 ? t.keptUnread : status === null ? t.unsureUnread : t.unread);
}
function cancel(visit, node) {
  const box = dialog(t.sure(visit.time, nameOf(visit, true)), el("div", { class: "ok-dialog-b" }, t.sureAbout), el("div", { class: "ok-dialog-f" }, button(t.keep, () => box.close()),
    button(t.cancel, () => { box.close(); change("anular", { id: visit.id, revision: visit.revision }, node); }, "is-primary")));
}
/** `note`: what is said of this one. */
function row(visit, note) {
  const name = nameOf(visit), known = names.has(visit.client), may = (what) => visit.can.includes(what);
  return el("li", { "data-id": visit.id, "aria-current": visit.id === item ? "true" : null }, note, el("time", { datetime: `${visit.date}T${visit.time}` }, visit.time),
    el("p", {}, known && !visit.archived ? el("a", { class: "ok-link", href: "/next/clientes/?cliente=" + encodeURIComponent(visit.client) }, name) : name, el("small", {}, visit.reason)),
    el("div", { class: "cit-do" }, visit.archived && known ? el("span", { class: "ok-badge" }, t.archived.badge) : null, visit.arrived ? el("span", { class: "ok-badge is-good" }, t.arrived) : null,
      may("llegada") ? button(visit.arrived ? t.undo : t.arrived, (event) => change("inicio", { id: visit.id, revision: visit.revision, done: !visit.arrived }, event.target), "is-sm", { "aria-label": `${visit.arrived ? t.undo : t.arrived}: ${name}` }) : null,
      may("editar") && !visit.arrived ? button(t.move, () => form(visit), "is-sm is-quiet", { "aria-label": `${t.move}: ${name}, ${visit.time}` }) : null,
      may("editar") && !visit.arrived ? button(t.cancel, (event) => cancel(visit, event.target), "is-sm is-quiet", { "aria-label": `${t.cancel}: ${name}, ${visit.time}` }) : null));
}
const head = (...body) => host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title))), ...body.filter((one) => one != null));
/** That there are appointments to come of somebody archived, in this week or in another, and what this person can do about it. */
function leftOf({ count, can, ...first }) {
  const says = [t.archived.left(count, when(first)), t.archived.comes(count, manages), can.includes("editar") ? t.archived.cancel(count) : ""], here = monday(first.date) === from;
  return el("div", { class: "ok-alert is-warn cit-left", role: "note" }, el("span", {}, says.filter(Boolean).join(" ")),
    here && !manages ? null : el("div", { class: "cit-do" }, here ? null : button(t.archived.see(count), () => { from = monday(first.date); item = first.id; load(); }, "is-sm"),
      manages ? el("a", { class: "ok-btn is-sm", href: t.waiting.company.href }, t.waiting.company.go) : null));
}
/** «21 – 27 de diciembre», and with both months, or with the year, when it is not the one people take for granted. */
function weekOf(first, last) {
  const years = first.slice(0, 4) !== last.slice(0, 4), written = (day, year) => at(day).toLocaleDateString("es-ES", { timeZone: "UTC", day: "numeric", month: "long", ...(year && { year: "numeric" }) });
  return `${first.slice(0, 7) === last.slice(0, 7) ? at(first).getUTCDate() : written(first, years)} – ${written(last, last.slice(0, 4) !== week.today.slice(0, 4) || years)}`;
}
/**
 * `note`: a text, what `good` or `aside` give, or a function that says one of them from the appointment `id`, as it is now. It goes
 * beside that one, or over the week when it is not there.
 */
function draw(note = "", id = item) {
  const found = week.items.find((visit) => visit.id === id), out = typeof note === "function" ? note(found) : note, foot = out.foot === true, beside = found && !foot;
  said = out; spoke = id ? { id, was: found } : null;
  const line = out ? el("p", { class: ("ok-alert " + (out.look ?? "is-warn")).trim(), role: "status", "data-foot": foot }, out.text ?? out) : null;
  const days = Array.from({ length: 7 }, (_, n) => move(from, n)), on = (day) => week.items.filter((visit) => visit.date === day);
  const shown = days.filter((day) => on(day).length || day === week.today), go = (day) => () => { from = day; item = null; load(); };
  head(el("div", { class: "cit-week" }, button("‹", go(move(from, -7)), "is-icon is-quiet", { "aria-label": t.previous }), el("h2", { "aria-live": "polite" }, weekOf(from, days[6])), button("›", go(move(from, 7)), "is-icon is-quiet", { "aria-label": t.next }),
      days.includes(week.today) ? null : button(t.today, go(monday(week.today)), "is-sm"), offered().length && !saving ? button(t.make, () => form(), "is-primary") : null),
    week.left ? leftOf(week.left) : null, foot || beside ? null : line,
    ...shown.map((day) => el("section", { class: "cit-day" }, el("h3", {}, (day === week.today ? t.today + " · " : "") + say(day, { weekday: "long", day: "numeric", month: "long" })),
      on(day).length ? el("ol", {}, ...on(day).map((visit) => row(visit, beside && visit === found ? line : null))) : el("p", { class: "cit-quiet" }, t.noneToday))),
    ...(shown.length ? [] : [el("p", { class: "cit-quiet" }, t.none)]), foot ? line : null);
}

/** Nobody can have appointments yet: what is missing, and what this person can do about it. */
async function drawWaiting(waiting) {
  // Whoever administers registers the clients, but only an owner gives themselves a permission.
  const says = t.waiting[waiting], { user } = await read("/auth/session"), can = (waiting === "company" ? user.can_manage_roles : user.is_owner) === true;
  const to = (names) => says.others(names.length ? new Intl.ListFormat("es", { type: "disjunction" }).format(names.length > 3 ? [...names.slice(0, 3), t.another] : names) : t.anyone);
  const about = el("p", {}, can ? says.own : to([]));
  head(el("div", { class: "ok-state" }, el("b", {}, says.title), about, can ? el("a", { class: "ok-btn is-primary", href: says.href }, says.go) : null));
  // The names are only a help: without them, the sentence is already there. Nobody asks themselves.
  if (!can) read("/api/bff/v1/administrators").then(({ administrators }) => { about.textContent = to(administrators.map(({ name }) => name).filter((name) => name !== user.display_name)); }).catch(() => {});
}

/** The week that is asked for and the names of the clients. Without a day it is the one of today or, from the page of a client, the one of their next appointment. */
async function readWeek(looked = item) {
  const query = new URLSearchParams({ ...(looked && { item: looked }), ...(from ? { desde: from } : !looked && params.has("client") && { client: params.get("client") }) }), [list, mine] = await Promise.all([read(API + "lista?" + query), read("/api/bff/v1/my-clients")]);
  // The week of what was asked for: the first answer says the day of today, or that of the appointment.
  const start = monday(list.from), whole = start === list.from ? list : await read(API + "lista?desde=" + start);
  const known = new Map(mine.clients.map(({ id, name }) => [id, name])), archived = new Set(whole.items.filter((visit) => visit.archived).map(({ client }) => client));
  if (archived.size || whole.left) {
    // Without any of the two it is the same week, with less said of them.
    manages = await read("/auth/session").then(({ user }) => user.can_manage_roles === true, () => false);
    if (manages && archived.size) await read("/api/admin/client-registry").then(({ clients }) => { for (const { id, name } of clients) if (archived.has(id)) known.set(id, name); }, () => {});
  }
  return { start, whole, found: list.item, mine: known };
}
/** Brings into sight the appointment and what is said of it, or only this if it is not there: whoever asked was perhaps at the end of the week. */
function show() { for (const one of ["li[aria-current]", ".ok-alert[role=status]:not([data-foot])"]) host.querySelector(one)?.scrollIntoView({ block: "nearest" }); }
/** `note`: what is said, as in draw(). `unread`: what is said if it cannot be read. */
async function load(note = "", unread = t.unread) {
  const mine = ++turn;
  host.setAttribute("aria-busy", "true");
  try {
    const answer = await readWeek();
    if (mine !== turn) return;
    item ??= answer.found;
    names = answer.mine; week = answer.whole; from = answer.start; reload = null;
    if (week.waiting) await drawWaiting(week.waiting);
    else {
      const found = week.items.find((visit) => visit.id === item);
      draw(note || (item && !found ? t.unknown : ""));
      show();
      if (!found) item = null;
      if (!saving) remember(null);
    }
  } catch {
    if (mine !== turn) return;
    // Asked again, it still says what this person was waiting to know.
    reload = () => load(note, unread);
    host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", {}, unread), button(t.retry, reload)));
  }
  host.removeAttribute("aria-busy");
}

/** What was said before the week was read again, if it is still so. Of an appointment that is not as it was then, how it is now. */
function still() {
  if (said === OLD || !spoke) return said === OLD ? "" : said;
  const { id, was } = spoke, found = week.items.find((visit) => visit.id === id), name = nameOf(found ?? was, true);
  if (!said || JSON.stringify(found) === JSON.stringify(was)) return said;
  if (!found) return aside(t.away(name));
  if (!was) return aside(t.kept(when(found)), "is-good");
  return found.date === was.date && found.time === was.time ? "" : aside(t.since(name, when(found)));
}
/** draw(), without moving the page under whoever has gone down it: the first row in sight that is as it was stays in its place. */
function redraw(note, id) {
  const rows = () => [...host.querySelectorAll("li[data-id]")].map((row) => [row.dataset.id + row.querySelector("time").dateTime, row.getBoundingClientRect().top]);
  const before = scrollY > 0 ? rows().filter(([, top]) => top > 0) : [];
  draw(note, id);
  const after = new Map(rows()), held = before.find(([one]) => after.has(one));
  if (held) scrollBy(0, after.get(held[0]) - held[1]);
}
/**
 * What is on screen grows old while others work: it is read again when somebody comes back to it, and every minute in front of
 * them. Nothing moves if nothing has changed, and a week that could not be read again says that it may not be so.
 */
async function refresh() {
  const busy = () => document.hidden || saving || document.querySelector("dialog[open]") || host.hasAttribute("aria-busy");
  if (busy()) return;
  if (reload) return reload();
  const mine = ++turn, before = JSON.stringify([week, [...names]]);
  let answer;
  try { answer = await readWeek(null); } catch { if (mine === turn && !busy() && !week.waiting && said !== OLD) redraw(OLD); return; }
  if (mine !== turn || busy()) return;
  if (JSON.stringify([answer.whole, [...answer.mine]]) === before) { if (said === OLD) redraw(); return; }
  if (answer.whole.waiting || week.waiting) return load();
  // Whoever was on a button stays on it, if its appointment is still there.
  const row = document.activeElement?.closest("li[data-id]"), which = row && [...row.querySelectorAll("a, button")].indexOf(document.activeElement);
  names = answer.mine; week = answer.whole;
  const note = still(), id = spoke?.id;
  if (!week.items.some((visit) => visit.id === item)) item = null;
  redraw(note, id);
  if (row) [...host.querySelectorAll("li[data-id]")].find((one) => one.dataset.id === row.dataset.id)?.querySelectorAll("a, button")[which]?.focus({ preventScroll: true });
}
host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
// The frame can come once the week is drawn (oiksys-frame-v1: the host is then its sheet), and the page goes back to its beginning.
if (!host.classList.contains("ok-sheet")) new MutationObserver((_, watch) => { watch.disconnect(); show(); }).observe(host, { attributeFilter: ["class"] });
const before = remembered();
if (before) { item = before.id; from = monday(before.date); }
load(before ? (found) => { const out = outcome(before)(found); return aside(out.text ?? out, out.look); } : "", before ? t.unsureUnread : t.unread);
document.addEventListener("visibilitychange", refresh);
for (const back of ["focus", "pageshow", "online"]) addEventListener(back, refresh);
setInterval(refresh, EVERY);
