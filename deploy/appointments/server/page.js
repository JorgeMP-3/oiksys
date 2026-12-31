// Citas in the browser: a day on its ruler of hours and the others of its week beside it, a new appointment or another time for one, who
// has arrived. The names and logos of the clients come from the portal, for the ones this person sees there, and so do the faces of
// whoever noted each one; the server of this application only keeps their identifiers.
import { createDecisions, sentOnLeaving } from "/_frame/v1/decisions.js";
import { face, logo } from "/_frame/v1/faces.js";
import { render } from "/_frame/v1/lib/lit-html.js";
import { ask } from "/_frame/v1/session.js";
import { leaving } from "/_frame/v1/work-frame.js";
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
const written = (date, more = { month: "long" }) => at(date).toLocaleDateString("es-ES", { timeZone: "UTC", weekday: "long", day: "numeric", ...more }).replace(",", "");
const when = ({ date, time, arrived }) => t.at(written(date), time, arrived);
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
const LATE = 10_000, AGAIN = 1000, EVERY = 60_000, NAMES = 3000, MANY = 60;
// The second of two quick presses is not for the «Deshacer» that has come under it, nor takes the focus away from it.
const CALM = 600;
// The hours of a day, when nobody comes before or after them: the same ones as in Inicio.
const FROM = 9, TO = 20;
// `looks`: each client as the portal draws them. `who`: whoever noted something, by their identifier; with an empty name, nobody may say it.
// `clock`: the minute of the day in the company and when it was read here. `going`: the ones that are being cancelled, "held" or "sending".
let looks = new Map(), clock = null, calm = 0;
const who = new Map(), going = new Map();
let names = new Map(), week = null, from = params.get("fecha"), item = params.get("item"), csrf = null, reload = null, saving = false, said = "", spoke = null, turn = 0;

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
async function read(path, more) {
  let response = await ask(path, more);
  // The pass of the portal may have run out on its way, and the next one is new. If it is the session, `ask` stops the page by itself.
  if (response.status === 401) response = await ask(path, more);
  if (!response.ok) throw Object.assign(Error(), { status: response.status });
  return response.json();
}
const token = async () => (csrf ??= (await read("/auth/session")).csrf_token);
/** What came of saving, by its status; 0, it never left. `null`: no answer came, or not one of Citas, and nobody knows whether it was saved. */
async function save(path, body) {
  const kept = csrf !== null;
  try { await token(); } catch { return 0; }
  try {
    const { status } = await ask(API + path, { method: "POST", keepalive: true, headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify(body), signal: AbortSignal.timeout(LATE) });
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

/** With whom this person can note an appointment: they change that client's, and read its name. */
const offered = () => week.editable.filter((id) => names.has(id)).sort((a, b) => names.get(a).localeCompare(names.get(b), "es"));
/** A new appointment or, with `visit`, another day or time for that one. */
function form(visit = null) {
  decisions.flush();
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
  const box = dialog(visit ? t.moving(names.get(visit.client) ?? t.hidden) : t.make, el("form", { id: "cit-new", class: "ok-dialog-b", onsubmit: submit }, fields, wrong), el("div", { class: "ok-dialog-f" }, leave, send));
  look();
  box.addEventListener("close", () => { if (saving) draw(aside(t.onItsWay, "")); else if (asked) search(); });
}

async function change(path, body) {
  const stay = staying();
  for (const one of rowOf(body.id)?.querySelectorAll("button") ?? []) one.disabled = true;
  const status = await save(path, body);
  going.delete(body.id);
  // What went wrong is said beside it. One that has just been cancelled is not looked for: the week stays where it was.
  if (status !== 200) item = body.id;
  else if (path === "anular" || item !== body.id) item = null;
  const lost = (found) => (path === "anular" ? (found ? t.uncancelled(when(found)) : good(t.cancelled)) : !found ? t.unknown : found.arrived === body.done ? "" : t.failed);
  const note = { 200: "", 403: t.denied, 404: (found) => (!found ? t.unknown : path === "anular" ? t.failed : t.otherDay(when(found))), 409: changed }[status] ?? (status === null ? lost : t.failed);
  await load(note, status === 200 ? t.keptUnread : status === null ? t.unsureUnread : t.unread);
  stay();
  return { ok: status === 200 };
}
/** Whoever was on a button stays on it once the week is drawn again, if its appointment is still there. */
function staying() {
  const row = document.activeElement?.closest("li[data-id]"), which = row && [...row.querySelectorAll("a, button")].indexOf(document.activeElement);
  return () => { if (row) rowOf(row.dataset.id)?.querySelectorAll("a, button")[which]?.focus({ preventScroll: true }); };
}
const rowOf = (id) => [...host.querySelectorAll("li[data-id]")].find((one) => one.dataset.id === id);
/** One is cancelled six seconds after it is asked for, or when this person goes on to something else. `change` says what came of it. */
let sending = null;
const decisions = createDecisions({ ready: token, run: ({ key, revision }) => { going.set(key, "sending"); mark(key); return (sending = change("anular", { id: key, revision }).finally(() => { sending = null; })); } });
/** What came of it is said in the week where it was asked for: whoever goes to another one waits for it, and stays if there is something to read. */
const settled = async () => { decisions.flush(); return (await sending)?.ok !== false; };
sentOnLeaving(decisions, { out: leaving });
// «Anular» waits for what a sending needs, which is read as soon as the page opens: whoever presses it and leaves at once loses nothing.
const early = decisions.subscribe(() => { if (!decisions.can()) return; early(); for (const one of host.querySelectorAll("[data-cancel]")) one.disabled = false; });
decisions.can();
/** Draws again only what is done with one, and leaves this person on its button. */
function mark(id, focused = false) {
  const visit = week.items.find((one) => one.id === id), before = rowOf(id)?.querySelector(".cit-do");
  if (!visit || !before) return;
  before.replaceWith(acts(visit));
  if (focused) rowOf(id).querySelector("[data-cancel]")?.focus({ preventScroll: true });
}
function cancel(visit) {
  if (!decisions.hold({ key: visit.id, revision: visit.revision })) return;
  going.set(visit.id, "held");
  calm = Date.now() + CALM;
  mark(visit.id, true);
}
function uncancel() {
  if (Date.now() < calm) return;
  const one = decisions.undo();
  if (one) { going.delete(one.key); mark(one.key, true); }
}
function arrive(visit) {
  if (visit.arrived && Date.now() < calm) return;
  calm = Date.now() + CALM;
  change("inicio", { id: visit.id, revision: visit.revision, done: !visit.arrived });
}

/** A piece of the frame, which writes it with a template. */
const drawn = (template) => { const place = document.createDocumentFragment(); render(template, place); return place; };
/** What can be done with one: while it is being cancelled, only to take it back. */
function acts(visit) {
  // Two of the same client, also at the same hour, are told apart by whoever only hears the buttons.
  const of = `${names.get(visit.client) ?? t.hidden}, ${visit.time}, ${written(visit.date)}, ${visit.reason}`, may = (what) => visit.can.includes(what), state = going.get(visit.id);
  if (state) return el("div", { class: "cit-do", "data-going": true, onmousedown: (event) => { if (Date.now() < calm) event.preventDefault(); } }, el("span", { role: "status" }, state === "held" ? t.going(written(visit.date, {})) : t.cancelling),
    state === "held" ? button(t.undo, uncancel, "is-sm", { "data-cancel": true, "aria-label": `${t.undo}: ${of}` }) : null);
  return el("div", { class: "cit-do" }, visit.arrived ? el("span", { class: "ok-badge is-good" }, t.arrived) : null,
    may("llegada") ? button(visit.arrived ? t.undo : t.arrived, () => arrive(visit), visit.arrived ? "is-sm is-quiet" : "is-sm", { "aria-label": `${visit.arrived ? t.undo : t.arrived}: ${of}` }) : null,
    may("editar") && !visit.arrived ? button(t.move, () => form(visit), "is-sm is-quiet", { "aria-label": `${t.move}: ${of}` }) : null,
    may("editar") && !visit.arrived ? button(t.cancel, () => cancel(visit), "is-sm is-quiet", { "data-cancel": true, disabled: !decisions.can(), "aria-label": `${t.cancel}: ${of}` }) : null);
}
/** «La movió Luis, ayer a las 17:20», the last thing that somebody did with one. Of whoever the portal does not name, nothing. */
function did(what, one) {
  const name = one && who.get(one.by)?.name, { today, yesterday, day } = t.moment;
  return name ? t.did(what, name, one.date === week.today ? today(one.time) : one.date === move(week.today, -1) ? yesterday(one.time) : day(written(one.date), one.time)) : null;
}
/** A person beside what they did. The face is of whoever did the first thing that is said. */
const told = (person, text, before) => el("p", { class: "cit-by" }, el("span", {}, text, before ? el("small", {}, before) : null), drawn(face(person, "m")));
const cancelledOf = (day) => (week.cancelled ?? []).filter(({ date }) => date === day);
/** One that was cancelled stays at its hour, crossed out and with the face of who did it, for whoever comes to look for it. Nothing can be done with it. */
function gone(visit) {
  const text = did(t.didCancel, visit.cancelled);
  return el("li", { class: "cit-off", "data-off": visit.id, "data-at": minutes(visit.time), "aria-current": visit.id === item ? "true" : null }, el("time", { datetime: `${visit.date}T${visit.time}` }, el("s", {}, visit.time)),
    el("p", {}, el("s", {}, `${names.get(visit.client) ?? t.hidden}, ${visit.reason}`), el("small", {}, text ?? t.off)), el("span", { class: "cit-logo" }, text ? drawn(face(who.get(visit.cancelled.by), "m")) : null));
}
/** `note`: what is said of this one. Its logo goes after the words, for whoever has them read aloud or copies them. */
function row(visit, note) {
  const name = names.get(visit.client) ?? t.hidden, by = who.get(visit.by), noted = by?.name ? t.by(by.name) : null, moved = did(t.didMove, visit.moved);
  return el("li", { "data-id": visit.id, "data-at": minutes(visit.time), "aria-current": visit.id === item ? "true" : null, "data-arrived": visit.arrived }, note, el("time", { datetime: `${visit.date}T${visit.time}` }, visit.time),
    el("p", {}, names.has(visit.client) ? el("a", { href: "/next/clientes/?cliente=" + encodeURIComponent(visit.client) }, name) : name, el("small", {}, visit.reason)),
    el("span", { class: "cit-logo" }, drawn(logo(looks.get(visit.client) ?? { name }, "l"))),
    moved ? told(who.get(visit.moved.by), moved, noted) : noted ? told(by, noted) : null, acts(visit));
}
const head = (...body) => host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title))), ...body.filter((one) => one != null));
/** A page with only one thing to say. */
const plain = (...body) => el("section", { class: "cit-lead is-plain" }, ...body);
/** «21 – 27 de diciembre», and with both months, or with the year, when it is not the one people take for granted. */
function weekOf(first, last) {
  const years = first.slice(0, 4) !== last.slice(0, 4), written = (day, year) => at(day).toLocaleDateString("es-ES", { timeZone: "UTC", day: "numeric", month: "long", ...(year && { year: "numeric" }) });
  return `${first.slice(0, 7) === last.slice(0, 7) ? at(first).getUTCDate() : written(first, years)} – ${written(last, last.slice(0, 4) !== week.today.slice(0, 4) || years)}`;
}

// ── The ruler of a day ───────────────────────────────────────────────────────
const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)), hour = (at) => `${String(Math.floor(at / 60) % 24).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
/** The minute it is now in the company, whose clock may not be the one of this browser. */
const minute = () => clock && Math.min(1439, clock.at + Math.floor((Date.now() - clock.read) / 60_000));
/** The hours at one side, and each appointment at its own. The hours that nobody has are short, so that a day fits in a screen. */
function ruler(day, rows) {
  const times = [...week.items, ...cancelledOf(day)].filter((visit) => visit.date === day).map(({ time }) => minutes(time)), from = Math.min(FROM, ...times.map((one) => Math.floor(one / 60))), to = Math.max(TO, ...times.map((one) => Math.ceil(one / 60)));
  return el("div", { class: "cit-ruler" }, ...Array.from({ length: to - from + 1 }, (_, n) => el("span", { class: "cit-hour", "aria-hidden": "true", "data-hour": (from + n) * 60 }, String(from + n))),
    el("span", { class: "cit-line", "aria-hidden": "true" }), ...(day === week.today ? [el("span", { class: "cit-past", "aria-hidden": "true" }), el("span", { class: "cit-now", "aria-hidden": "true" })] : []), el("ol", {}, ...rows));
}
/** Where each thing of the ruler is, with now among them. Only this changes while the day goes by, and nothing is drawn again. */
function place() {
  const all = host.querySelector(".cit-ruler"), now = host.querySelector(".cit-now"), at = now ? minute() : null;
  if (!all) return;
  const put = (node, row) => node.style.setProperty("--row", row), visits = [...all.querySelectorAll("li[data-id]")], next = at === null ? { id: visits[0]?.dataset.id } : nextOf(at);
  const things = [...[...all.querySelectorAll(".cit-hour")].map((node) => ({ node, at: Number(node.dataset.hour), order: 0 })), ...(at === null ? [] : [{ node: now, at, order: 1 }]), ...[...all.querySelectorAll("li")].map((node) => ({ node, at: Number(node.dataset.at), order: 2 }))].sort((a, b) => a.at - b.at || a.order - b.order);
  // The first one of an hour is beside its number. What is under the line of now is still to come.
  let last = 0, free = false;
  for (const { node, order } of things) { if (order < 2 || !free) last += 1; free = order === 0; put(node, last); }
  all.style.setProperty("--rows", last);
  all.style.setProperty("--now", now && at !== null ? now.style.getPropertyValue("--row") : 0);
  for (const node of visits) { node.toggleAttribute("data-past", at !== null && Number(node.dataset.at) < at); node.toggleAttribute("data-next", node.dataset.id === next?.id); }
  if (now) { now.hidden = host.querySelector(".cit-past").hidden = at === null; now.textContent = at === null ? "" : hour(at); }
  const says = host.querySelector(".cit-say"), text = at === null ? null : saysToday(next);
  if (text && says.textContent !== text) says.textContent = text;
}
/** The one that comes next today, from this minute on. */
const nextOf = (at) => week.items.find((visit) => visit.date === week.today && !visit.arrived && minutes(visit.time) >= at);
const saysToday = (next) => (next ? t.comes(names.get(next.client), next.time) : week.items.some(({ date }) => date === week.today) ? t.noMore : t.noneToday);

/**
 * `note`: a text, what `good` or `aside` give, or a function that says one of them from the appointment `id`, as it is now. It goes
 * beside that one, or over the week when it is not there. One day leads, today if it is of this week; then the ones that follow it.
 */
function draw(note = "", id = item) {
  const found = week.items.find((visit) => visit.id === id), out = typeof note === "function" ? note(found) : note, foot = out.foot === true, beside = found && !foot;
  said = out; spoke = id ? { id, was: found } : null;
  const line = out ? el("p", { class: ("ok-alert " + (out.look ?? "is-warn")).trim(), role: "status", "data-foot": foot }, out.text ?? out) : null;
  const days = Array.from({ length: 7 }, (_, n) => move(from, n)), on = (day) => week.items.filter((visit) => visit.date === day), any = (day) => on(day).length + cancelledOf(day).length > 0;
  const rows = (day) => [...on(day).map((visit) => [visit.time, row(visit, beside && visit === found ? line : null)]), ...cancelledOf(day).map((visit) => [visit.time, gone(visit)])].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, node]) => node);
  const here = days.includes(week.today), first = here ? week.today : days.find((day) => on(day).length), go = (day) => async () => { if (!await settled()) return; from = day; item = null; load(); };
  const some = (all) => all.filter(any), after = some(days.filter((day) => !first || day > first)), before = some(days.filter((day) => day < first)), next = here ? some(days.map((day) => move(day, 7))) : [], close = { [week.today]: t.today, [move(week.today, 1)]: t.tomorrow };
  const named = (day) => (close[day] ? close[day] + " · " : "") + say(day, { weekday: "long", day: "numeric", month: "long" }), section = (day) => el("section", { class: "cit-day", "data-past": day < week.today }, el("h3", {}, named(day)), el("ol", {}, ...rows(day)));
  const lead = el("section", { class: "cit-lead" + (first ? " cit-day" : "") },
    el("div", { class: "cit-top" }, el("h2", { class: "cit-say" }, here ? saysToday(nextOf(minute() ?? 0)) : first ? say(first, { weekday: "long", day: "numeric", month: "long" }) : t.none),
      el("div", { class: "cit-week" }, button("‹", go(move(from, -7)), "is-icon", { "aria-label": t.previous }), el("h2", { "aria-live": "polite" }, weekOf(from, days[6])), button("›", go(move(from, 7)), "is-icon", { "aria-label": t.next }),
        here ? null : button(t.today, go(monday(week.today)), "is-sm"), offered().length && !saving ? button(t.make, () => form(), "is-primary") : null)),
    foot || beside ? null : line, here ? el("h3", {}, named(first)) : null, first && any(first) ? ruler(first, rows(first)) : null);
  const under = (text, these) => (these.length ? [el("p", { class: "cit-when" }, text), ...these.map(section)] : []), others = el("div", { class: "cit-rest" }, ...after.map(section), ...under(t.nextWeek, next), ...under(t.before, before));
  head(el("div", { class: "cit-page", "data-alone": !others.childElementCount }, lead, others.childElementCount ? others : null), foot ? line : null);
  place();
}

/** Nobody can have appointments yet: what is missing, and what this person can do about it. */
async function drawWaiting(waiting) {
  // Whoever administers registers the clients, but only an owner gives themselves a permission.
  const says = t.waiting[waiting], { user } = await read("/auth/session"), can = (waiting === "company" ? user.can_manage_roles : user.is_owner) === true;
  const to = (names) => says.others(names.length ? new Intl.ListFormat("es", { type: "disjunction" }).format(names.length > 3 ? [...names.slice(0, 3), t.another] : names) : t.anyone);
  const about = el("p", {}, can ? says.own : to([]));
  head(plain(el("div", { class: "ok-state" }, el("b", { class: "cit-say" }, says.title), about, can ? el("a", { class: "ok-btn is-primary", href: says.href }, says.go) : null)));
  // The names are only a help: without them, the sentence is already there. Nobody asks themselves.
  if (!can) read("/api/bff/v1/administrators").then(({ administrators }) => { about.textContent = to(administrators.map(({ name }) => name).filter((name) => name !== user.display_name)); }).catch(() => {});
}

/** The week that is asked for and the names of the clients. Without a day it is the one of today or, from the page of a client, the one of their next appointment. */
async function readWeek(looked = item) {
  const query = new URLSearchParams({ ...(looked && { item: looked }), ...(from ? { desde: from } : !looked && params.has("client") && { client: params.get("client") }) }), [list, mine] = await Promise.all([read(API + "lista?dias=14&" + query), read("/api/bff/v1/my-clients")]);
  // The week of what was asked for: the first answer says the day of today, or that of the appointment.
  const start = monday(list.from), { now, ...whole } = start === list.from ? list : await read(API + "lista?dias=14&desde=" + start), taken = Date.now();
  // What follows today does not end on Sunday: in this week, the next one is there too.
  if (start !== monday(list.today)) for (const kind of ["items", "cancelled"]) whole[kind] = whole[kind]?.filter(({ date }) => date < move(start, 7));
  await named([...(whole.items ?? []).flatMap(({ by, moved }) => [by, moved?.by]), ...(whole.cancelled ?? []).map(({ cancelled }) => cancelled.by)]);
  return { start, whole, found: list.item, clock: now ? { at: minutes(now), read: taken } : null, mine: new Map(mine.clients.map(({ id, name }) => [id, name])), looks: new Map(mine.clients.map((one) => [one.id, one])) };
}
/** Who noted them, moved them or cancelled them, asked for once. The week does not wait long for a name, nor is it lost without it. */
async function named(people) {
  const wanted = [...new Set(people)].filter((id) => id && !who.has(id));
  for (let n = 0; n < wanted.length; n += MANY) {
    const some = wanted.slice(n, n + MANY);
    await read("/api/bff/v1/people?ids=" + some.join(), { signal: AbortSignal.timeout(NAMES) }).then(({ people }) => { for (const id of some) who.set(id, people.find((one) => one.id === id) ?? { id, name: "" }); }).catch(() => {});
  }
}
const adopt = (answer) => { names = answer.mine; looks = answer.looks; week = answer.whole; clock = answer.clock; };
/** Brings into sight the appointment and what is said of it, or only this if it is not there: whoever asked was perhaps at the end of the week. */
function show() { for (const one of ["li[aria-current]", ".ok-alert:not([data-foot])"]) host.querySelector(one)?.scrollIntoView({ block: "nearest" }); }
/** `note`: what is said, as in draw(). `unread`: what is said if it cannot be read. */
async function load(note = "", unread = t.unread) {
  const mine = ++turn;
  host.setAttribute("aria-busy", "true");
  try {
    const answer = await readWeek();
    if (mine !== turn) return;
    item ??= answer.found;
    adopt(answer); from = answer.start; reload = null;
    if (week.waiting) await drawWaiting(week.waiting);
    else {
      const found = week.items.find((visit) => visit.id === item);
      // One that was cancelled says it in its place, with who did it.
      draw(note || (item && !found && !week.cancelled?.some((visit) => visit.id === item) ? t.unknown : ""));
      show();
      if (!found) item = null;
      if (!saving) remember(null);
    }
  } catch {
    if (mine !== turn) return;
    // Asked again, it still says what this person was waiting to know.
    reload = () => load(note, unread);
    host.replaceChildren(plain(el("div", { class: "ok-state", role: "alert" }, el("p", { class: "cit-say" }, unread), button(t.retry, reload, "is-primary"))));
  }
  host.removeAttribute("aria-busy");
}

/** What was said before the week was read again, if it is still so. Of an appointment that is not as it was then, how it is now. */
function still() {
  if (said === OLD || !spoke) return said === OLD ? "" : said;
  const { id, was } = spoke, found = week.items.find((visit) => visit.id === id), name = names.get((found ?? was)?.client) ?? t.hidden;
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
  const stay = staying();
  adopt(answer);
  const note = still(), id = spoke?.id;
  if (!week.items.some((visit) => visit.id === item)) item = null;
  redraw(note, id);
  stay();
}
host.append(plain(el("p", { class: "ok-loading", role: "status" }, t.loading)));
// The frame can come once the week is drawn (oiksys-frame-v1: the host is then its sheet), and the page goes back to its beginning.
if (!host.classList.contains("ok-sheet")) new MutationObserver((_, watch) => { watch.disconnect(); show(); }).observe(host, { attributeFilter: ["class"] });
const before = remembered();
if (before) { item = before.id; from = monday(before.date); }
load(before ? (found) => { const out = outcome(before)(found); return aside(out.text ?? out, out.look); } : "", before ? t.unsureUnread : t.unread);
document.addEventListener("visibilitychange", refresh);
for (const back of ["focus", "pageshow", "online"]) addEventListener(back, refresh);
setInterval(() => { if (week?.items && !reload) place(); refresh(); }, EVERY);
