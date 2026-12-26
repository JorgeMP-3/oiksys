// Citas in the browser: a week, a new appointment, who has arrived. The names of the clients come from the portal, for the
// ones this person sees there; the server of this application only keeps their identifiers.
import { ask } from "/_frame/v1/session.js";
import t from "/citas/es.mjs";

const API = "/api/citas/v1/", host = document.querySelector(".cit"), params = new URLSearchParams(location.search);
const DAY_MS = 86400_000, at = (day) => new Date(day + "T12:00:00Z"), move = (day, n) => new Date(+at(day) + n * DAY_MS).toISOString().slice(0, 10);
const say = (day, options) => { const text = at(day).toLocaleDateString("es-ES", { timeZone: "UTC", ...options }); return text[0].toUpperCase() + text.slice(1); };
const monday = (day) => move(day, -((at(day).getUTCDay() + 6) % 7));
let names = new Map(), week = null, from = params.get("fecha"), item = params.get("item"), csrf = null;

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
/** What is saved carries the token of this session. `null`: nobody knows whether it was saved. */
async function save(path, body) {
  try {
    csrf ??= (await read("/auth/session")).csrf_token;
    const response = await ask(API + path, { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify(body) });
    if (response.status === 401) csrf = null;
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch { return null; }
}

function dialog(title, body, foot) {
  const box = el("dialog", { class: "ok-dialog", "aria-label": title, onclose: () => box.remove() },
    el("div", { class: "ok-dialog-h" }, el("h2", { class: "ok-h2" }, title)), body, foot);
  host.append(box);
  box.showModal();
  return box;
}

function form() {
  const allowed = week.editable.filter((id) => names.has(id)).sort((a, b) => names.get(a).localeCompare(names.get(b), "es"));
  const id = crypto.randomUUID(), wrong = el("p", { class: "ok-field-error", role: "alert", hidden: true });
  const field = (label, control) => el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, label), control);
  const who = el("select", { required: true, name: "client" }, el("option", { value: "" }, t.form.pick), ...allowed.map((one) => el("option", { value: one }, names.get(one))));
  if (allowed.includes(params.get("client"))) who.value = params.get("client");
  const day = el("input", { class: "ok-input", type: "date", name: "date", required: true, min: week.today, value: from > week.today ? from : week.today });
  const time = el("input", { class: "ok-input", type: "time", name: "time", required: true }), reason = el("input", { class: "ok-input", name: "reason", required: true, maxlength: 120, autocomplete: "off" });
  const send = el("button", { class: "ok-btn is-primary", type: "submit" }, t.form.save);
  const body = el("form", { id: "cit-new", class: "ok-dialog-b", async onsubmit(event) {
    event.preventDefault();
    send.disabled = true; send.textContent = t.form.saving; wrong.hidden = true;
    const answer = await save("lista", { id, client: who.value, date: day.value, time: time.value, reason: reason.value });
    if (answer?.status === 201) { from = monday(day.value); item = id; box.close(); return load(); }
    send.disabled = false; send.textContent = t.form.save; wrong.hidden = false; wrong.textContent = answer?.status === 403 ? t.nobody : t.failed;
  } }, field(t.form.who, el("div", { class: "ok-select" }, who)), el("div", { class: "ok-form-row" }, field(t.form.day, day), field(t.form.time, time)), field(t.form.reason, reason), wrong);
  send.setAttribute("form", "cit-new");
  const box = dialog(t.make, body, el("div", { class: "ok-dialog-f" }, button(t.form.close, () => box.close()), send));
}

async function change(path, body, node) {
  for (const one of node.closest("li")?.querySelectorAll("button") ?? []) one.disabled = true;
  const answer = await save(path, body);
  await load(answer?.status === 200 ? "" : [404, 409].includes(answer?.status) ? t.changed : t.failed);
}
function cancel(visit, name, node) {
  const box = dialog(t.sure(visit.time, name), el("div", { class: "ok-dialog-b" }, t.sureAbout), el("div", { class: "ok-dialog-f" }, button(t.keep, () => box.close()),
    button(t.cancel, () => { box.close(); change("anular", { id: visit.id, revision: visit.revision }, node); }, "is-primary")));
}
function row(visit) {
  const name = names.get(visit.client) ?? t.hidden, may = (what) => visit.can.includes(what);
  return el("li", { "aria-current": visit.id === item ? "true" : null }, el("time", { datetime: `${visit.date}T${visit.time}` }, visit.time),
    el("p", {}, names.has(visit.client) ? el("a", { class: "ok-link", href: "/next/clientes/?cliente=" + encodeURIComponent(visit.client) }, name) : name, el("small", {}, visit.reason)),
    el("div", { class: "cit-do" }, visit.arrived ? el("span", { class: "ok-badge is-good" }, t.arrived) : null,
      may("llegada") ? button(visit.arrived ? t.undo : t.arrived, (event) => change("inicio", { id: visit.id, revision: visit.revision, done: !visit.arrived }, event.target), "is-sm", { "aria-label": `${visit.arrived ? t.undo : t.arrived}: ${name}` }) : null,
      may("editar") && !visit.arrived ? button(t.cancel, (event) => cancel(visit, name, event.target), "is-sm is-quiet", { "aria-label": `${t.cancel}: ${name}, ${visit.time}` }) : null));
}
function draw(problem = "") {
  const days = Array.from({ length: 7 }, (_, n) => move(from, n)), on = (day) => week.items.filter((visit) => visit.date === day);
  const shown = days.filter((day) => on(day).length || day === week.today), go = (day) => () => { from = day; item = null; load(); };
  const title = `${at(from).getUTCDate()} – ${say(days[6], { day: "numeric", month: "long" }).toLowerCase()}`;
  // The frame already shows the name of the application: here it is only for whoever listens to the page.
  host.replaceChildren(el("h1", { class: "ok-sr" }, t.title),
    el("div", { class: "cit-week" }, button("‹", go(move(from, -7)), "is-icon is-quiet", { "aria-label": t.previous }), el("h2", { "aria-live": "polite" }, title), button("›", go(move(from, 7)), "is-icon is-quiet", { "aria-label": t.next }),
      days.includes(week.today) ? null : button(t.today, go(monday(week.today)), "is-sm"), week.editable.length ? button(t.make, form, "is-primary") : null),
    el("p", { class: "ok-alert is-warn", role: "status", hidden: !problem }, problem),
    ...shown.map((day) => el("section", { class: "cit-day" }, el("h3", {}, (day === week.today ? t.today + " · " : "") + say(day, { weekday: "long", day: "numeric", month: "long" })),
      on(day).length ? el("ol", {}, ...on(day).map(row)) : el("p", { class: "cit-quiet" }, t.noneToday))),
    ...(shown.length ? [] : [el("p", { class: "cit-quiet" }, t.none)]));
  host.removeAttribute("aria-busy");
  host.querySelector("li[aria-current]")?.scrollIntoView({ block: "nearest" });
}

async function load(problem = "") {
  host.setAttribute("aria-busy", "true");
  try {
    const query = new URLSearchParams(item ? { item } : from ? { desde: from } : {}), [list, mine] = await Promise.all([read(API + "lista?" + query), read("/api/bff/v1/my-clients")]);
    names = new Map(mine.clients.map(({ id, name }) => [id, name]));
    const start = monday(list.from);
    // The week of what was asked for: the first answer says the day of today, or that of the appointment.
    week = start === list.from ? list : await read(API + "lista?desde=" + start);
    from = start;
    draw(problem || (item && !week.items.some((visit) => visit.id === item) ? t.unknown : ""));
  } catch {
    host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", {}, t.unread), button(t.retry, () => load())));
    host.removeAttribute("aria-busy");
  }
}
host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
load();
document.addEventListener("visibilitychange", () => { if (!document.hidden && week && !host.querySelector("dialog")) load(); });
