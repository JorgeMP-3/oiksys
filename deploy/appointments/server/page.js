// Citas in the browser: a week, a new appointment, who has arrived. The names of the clients come from the portal, for the
// ones this person sees there; the server of this application only keeps their identifiers.
import { ask } from "/_frame/v1/session.js";
import t from "/citas/es.mjs";

const API = "/api/citas/v1/", host = document.querySelector(".cit"), params = new URLSearchParams(location.search);
// What was sent and nobody knows yet whether it was saved: only its name and its day, for whoever leaves this page meanwhile,
// or is signed out, and comes back to it in this tab.
const ASKED = "citas:asked";
const remember = (visit) => { try { visit ? sessionStorage.setItem(ASKED, JSON.stringify({ id: visit.id, date: visit.date })) : sessionStorage.removeItem(ASKED); } catch { /* private mode: the week still shows it */ } };
const remembered = () => { try { const { id, date } = JSON.parse(sessionStorage.getItem(ASKED)); return /^\d{4}-\d\d-\d\d$/.test(date) && id ? { id, date } : null; } catch { return null; } };
const DAY_MS = 86400_000, at = (day) => new Date(day + "T12:00:00Z"), move = (day, n) => new Date(+at(day) + n * DAY_MS).toISOString().slice(0, 10);
const say = (day, options) => { const text = at(day).toLocaleDateString("es-ES", { timeZone: "UTC", ...options }); return text[0].toUpperCase() + text.slice(1); };
const monday = (day) => move(day, -((at(day).getUTCDay() + 6) % 7));
const LATE = 10_000, AGAIN = 1000;
let names = new Map(), week = null, from = params.get("fecha"), item = params.get("item"), csrf = null, reload = null, saving = false;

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

/** With whom this person can note an appointment: they change that client's, and read its name. */
const offered = () => week.editable.filter((id) => names.has(id)).sort((a, b) => names.get(a).localeCompare(names.get(b), "es"));
function form() {
  const allowed = offered();
  const id = crypto.randomUUID(), wrong = el("p", { class: "ok-field-error", role: "alert", hidden: true });
  const field = (label, control) => el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, label), control);
  const who = el("select", { required: true, name: "client" }, el("option", { value: "" }, t.form.pick), ...allowed.map((one) => el("option", { value: one }, names.get(one))));
  if (allowed.includes(params.get("client"))) who.value = params.get("client");
  const day = el("input", { class: "ok-input", type: "date", name: "date", required: true, min: week.today, value: from > week.today ? from : week.today });
  const time = el("input", { class: "ok-input", type: "time", name: "time", required: true }), reason = el("input", { class: "ok-input", name: "reason", required: true, maxlength: 120, autocomplete: "off" });
  const send = el("button", { class: "ok-btn is-primary", type: "submit", form: "cit-new" }, t.form.save), leave = button(t.form.close, () => box.close());
  const fields = el("fieldset", { class: "cit-fields" }, field(t.form.who, el("div", { class: "ok-select" }, who)), el("div", { class: "ok-form-row" }, field(t.form.day, day), field(t.form.time, time)), field(t.form.reason, reason));
  // `asked`: what was sent and nobody knows whether it was saved. Until it is known it is asked again as it was, and nothing else can be written.
  // The week knows that one is on its way (`saving`), also for whoever has closed this: another is not begun until it is known.
  let asked = null;
  const look = (problem = "") => {
    // Whoever pressed Enter in a field stays in the dialog when the fields close.
    if (saving) send.focus();
    fields.disabled = saving || Boolean(asked);
    send.setAttribute("aria-disabled", saving);
    send.textContent = saving ? t.form.saving : asked ? t.retry : t.form.save;
    leave.textContent = saving || asked ? t.form.leave : t.form.close;
    wrong.hidden = !problem; wrong.textContent = problem;
  };
  const known = (visit, note, unread) => { asked = null; box.close(); from = monday(visit.date); item = visit.id; return load(note, unread); };
  const search = () => known(asked, whether, t.unsureUnread);
  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const visit = asked ?? { id, client: who.value, date: day.value, time: time.value, reason: reason.value };
    saving = true; look(); remember(visit);
    let status = await save("lista", visit);
    if (status === null) { asked = visit; await new Promise((resolve) => setTimeout(resolve, AGAIN)); status = await save("lista", visit); }
    saving = false;
    // Whoever closed meanwhile reads what came of it in the week.
    if (status === 201) return known(visit, box.open ? "" : t.kept, t.keptUnread);
    if (status === 409) return known(visit, t.kept, t.keptUnread);
    if (status === 410) return known(visit, t.gone, t.gone);
    if (!box.open) return asked ? search() : load(t.failed);
    if (!asked) remember(null);
    look(asked ? t.unsure : t.refused[status] ?? t.failed);
  }
  const box = dialog(t.make, el("form", { id: "cit-new", class: "ok-dialog-b", onsubmit: submit }, fields, wrong), el("div", { class: "ok-dialog-f" }, leave, send));
  box.addEventListener("close", () => { if (saving) draw(t.onItsWay); else if (asked) search(); });
}

async function change(path, body, node) {
  for (const one of node.closest("li")?.querySelectorAll("button") ?? []) one.disabled = true;
  const status = await save(path, body);
  await load(status === 200 ? "" : status === null ? t.lost : [404, 409].includes(status) ? t.changed : t.failed, status === 200 ? t.keptUnread : status === null ? t.unsureUnread : t.unread);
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
const head = (...body) => host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title))), ...body);
function draw(note = "") {
  const days = Array.from({ length: 7 }, (_, n) => move(from, n)), on = (day) => week.items.filter((visit) => visit.date === day);
  const shown = days.filter((day) => on(day).length || day === week.today), go = (day) => () => { from = day; item = null; load(); };
  const title = `${at(from).getUTCDate()} – ${say(days[6], { day: "numeric", month: "long" }).toLowerCase()}`;
  head(el("div", { class: "cit-week" }, button("‹", go(move(from, -7)), "is-icon is-quiet", { "aria-label": t.previous }), el("h2", { "aria-live": "polite" }, title), button("›", go(move(from, 7)), "is-icon is-quiet", { "aria-label": t.next }),
      days.includes(week.today) ? null : button(t.today, go(monday(week.today)), "is-sm"), offered().length && !saving ? button(t.make, form, "is-primary") : null),
    el("p", { class: "ok-alert " + (note === t.kept ? "is-good" : note === t.onItsWay ? "" : "is-warn"), role: "status", hidden: !note }, note),
    ...shown.map((day) => el("section", { class: "cit-day" }, el("h3", {}, (day === week.today ? t.today + " · " : "") + say(day, { weekday: "long", day: "numeric", month: "long" })),
      on(day).length ? el("ol", {}, ...on(day).map(row)) : el("p", { class: "cit-quiet" }, t.noneToday))),
    ...(shown.length ? [] : [el("p", { class: "cit-quiet" }, t.none)]));
  host.querySelector("li[aria-current]")?.scrollIntoView({ block: "nearest" });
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

const whether = (there) => (there ? t.kept : t.missing);
/** `note`: what is said above the week, or a function that says it knowing whether `item` is there. `unread`: what is said if it cannot be read. */
async function load(note = "", unread = t.unread) {
  host.setAttribute("aria-busy", "true");
  try {
    const query = new URLSearchParams({ ...(item && { item }), ...(from && { desde: from }) }), [list, mine] = await Promise.all([read(API + "lista?" + query), read("/api/bff/v1/my-clients")]);
    names = new Map(mine.clients.map(({ id, name }) => [id, name]));
    const start = monday(list.from);
    // The week of what was asked for: the first answer says the day of today, or that of the appointment.
    week = start === list.from ? list : await read(API + "lista?desde=" + start);
    from = start; reload = null;
    if (week.waiting) await drawWaiting(week.waiting);
    else {
      const there = week.items.some((visit) => visit.id === item);
      draw((typeof note === "function" ? note(there) : note) || (item && !there ? t.unknown : ""));
      if (!there) item = null;
      if (!saving) remember(null);
    }
  } catch {
    // Asked again, it still says what this person was waiting to know.
    reload = () => load(note, unread);
    host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", {}, unread), button(t.retry, reload)));
  }
  host.removeAttribute("aria-busy");
}
host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
const before = remembered();
if (before) { item = before.id; from = monday(before.date); }
load(before ? whether : "", before ? t.unsureUnread : t.unread);
document.addEventListener("visibilitychange", () => { if (!document.hidden && !saving && !document.querySelector("dialog[open]") && !host.hasAttribute("aria-busy")) (reload ?? load)(); });
