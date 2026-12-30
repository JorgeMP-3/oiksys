// Tareas in the browser: the open tasks of this person, or the one that was opened. The names of the clients come from the
// portal, for the ones this person sees there; the server of this application only has their identifiers.
import { ask } from "/_frame/v1/session.js";
import { readAdministrators } from "/_frame/v1/admins-model.js";
import { finishPiece, openPiece } from "/tareas/piece.js";
import t from "/tareas/es.mjs";

const API = "/api/tareas/v1/", KEY = "/tareas/_key/", host = document.querySelector(".tar"), EVERY = 60_000;
// The gateway waits twelve seconds for the application.
const LATE = 15_000;
// Inicio also opens this page from the rows that are not a task («aviso.…»): those lead to the list.
const asked = new URLSearchParams(location.search).get("item");
let item = /^[0-9a-f-]{36}\.[0-9a-f-]{36}$/.test(asked ?? "") ? asked : null;
let shown = "", turn = 0;
// While somebody is writing a new one, nothing is read again under it.
let writing = false;

function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (value != null && value !== false) node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children.filter((child) => child != null));
  return node;
}
/** `again`: whether what does not come is asked for once more. A machine that is busy answers the second time, and nobody has to press anything. */
async function read(path, again = true) {
  let response = await ask(path).catch((error) => { if (!again) throw error; });
  if (again && (!response || response.status >= 500)) { await new Promise((go) => setTimeout(go, 1000)); return read(path, false); }
  // The pass of the portal may have run out on its way, and the next one is new. If it is the session, `ask` stops the page by itself.
  if (response.status === 401) response = await ask(path);
  if (!response.ok) throw Object.assign(Error(), { status: response.status, code: await codeOf(response) });
  return response.json();
}
/** Why it says no, by its own word. Without one, it was not this application that answered. */
const codeOf = (response) => response.json().then((body) => body?.error?.code, () => undefined);
/** What came of handing over: `done`, why not, or `unknown`, when nobody knows whether it was saved. */
async function send(body) {
  let csrf;
  try { ({ csrf_token: csrf } = await read("/auth/session")); } catch { return "failed"; }
  try {
    const response = await ask(API + "pasar", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify(body), signal: AbortSignal.timeout(LATE) });
    if (response.ok) return "done";
    const code = await codeOf(response);
    return response.status >= 500 && code !== "unavailable" ? "unknown" : code ?? "failed";
  } catch { return "unknown"; }
}
const dueOf = ({ due }, today) => (!due ? t.noDue : due === today ? t.dueToday : (due < today ? t.late : t.due)(t.day(due, today)));
const joined = (clients, names) => new Intl.ListFormat("es", { type: "conjunction" }).format(new Set(clients.map((id) => names.get(id) ?? t.hidden)));
const head = (...body) => host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title))), ...body.filter((one) => one != null));
const alert = (text, look = "is-warn", ...more) => el("p", { class: `ok-alert ${look}`.trim(), role: "status" }, text, ...more);
const state = ({ title, text, go }) => el("div", { class: "ok-state" }, el("b", {}, title), el("p", {}, text), go ? el("a", { class: "ok-btn is-primary", href: KEY }, go) : null);

function drawList({ list, names }, ...notes) {
  if (list.waiting) return head(state(t.waiting[list.waiting]));
  if (list.state !== "connected") return head(...notes, state(t.states[list.state]));
  const row = (one) => el("li", {}, el("a", { href: "?item=" + encodeURIComponent(one.id) }, el("b", {}, one.title), el(one.due ? "time" : "span", { datetime: one.due, class: one.due && one.due < list.today ? "is-late" : null }, dueOf(one, list.today)),
    one.ready ? el("small", { class: "is-ready" }, t.readyShort(one.ready, list.today)) : one.waits ? el("small", {}, t.waits(one.waits)) : one.left ? el("small", {}, t.left(one.left)) : null,
    el("small", {}, [names.get(one.client), one.state, one.priority === "none" ? "" : t.priority[one.priority]].filter(Boolean).join(" · "))));
  // «There are none» is only said when everything was read.
  const whole = !list.unread.length && !list.outside.length;
  const half = (one) => el("div", { class: "ok-alert is-warn tar-half", role: "status" }, el("p", {}, t.piece.half(one.title, one.made, one.of), " ", t.piece.halfAbout), button(t.piece.go, () => goOn(one)), button(t.piece.leave, () => goOn(one, true)));
  head(...notes, list.readOnly ? alert(t.readOnly) : null, ...list.unfinished.map(half), list.creates ? el("p", { class: "tar-new" }, button(t.piece.start, () => write(), "is-primary")) : null, list.renew ? alert(t.renew(list.renew, list.today) + " ", "", el("a", { class: "ok-link", href: KEY }, t.renewDo)) : null,
    list.unread.length ? alert(t.missing(joined(list.unread, names))) : null, list.outside.length ? alert(t.outside(joined(list.outside, names))) : null, list.unlinked.length ? alert(t.unlinked(list.unlinked.length), "") : null,
    list.items.length ? el("p", {}, t.count(list.items.length)) : whole ? el("p", {}, t.none) : null, list.items.length ? el("ul", { class: "tar-list" }, ...list.items.map(row)) : null,
    el("p", { class: "tar-foot" }, el("a", { class: "ok-link", href: KEY }, t.connection)));
}
const button = (text, onclick, look = "", more = {}) => el("button", { type: "button", class: `ok-btn ${look}`.trim(), onclick, ...more }, text);
/** Writes a new piece, or a copy of `from`. */
function write(from = null) {
  writing = true;
  turn++;
  openPiece({ el, read, button, alert, from, draw: head, names: clientNames(), leave: () => { writing = false; load(); }, made: arrived });
}
/** It is in Plane: it is opened, with what there is to say. */
function arrived(said, title, names) {
  writing = false;
  item = said.item;
  history.replaceState(null, "", "?item=" + encodeURIComponent(item));
  load(false, el("p", { class: "ok-alert is-good", role: "status" }, t.piece.done(title, names.get(said.client), said.made - 1), ...["given", "kept"].flatMap((what) => (said[what]?.length ? [" ", t.piece[what](new Intl.ListFormat("es").format(said[what]))] : []))));
}
async function goOn(one, leave = false) {
  writing = true;
  const say = el("p", { role: "status" }, t.piece.working(one.made, one.of));
  head(say);
  const said = await finishPiece({ read, body: { id: one.id, ...(leave ? { leave } : {}) }, say: (made, of, busy) => { say.textContent = t.piece.working(made, of) + (busy ? " " + t.piece.busy : ""); } });
  if (said.item && !leave) return arrived({ ...said, client: one.client }, one.title, await clientNames());
  writing = false;
  load(false, said.done ? null : alert(said.code === "unknown" ? t.piece.unknown : t.piece.not[said.code] ?? t.piece.not.failed));
}
/** Asks who takes a task, and hands it over. */
function handOver(one) {
  let sending = false;
  const body = el("form", { id: "tar-hand", class: "ok-dialog-b", onsubmit: submit }), go = el("button", { type: "submit", form: "tar-hand", class: "ok-btn is-primary", disabled: true }, t.hand.send), leave = button(t.hand.cancel, () => box.close());
  const box = el("dialog", { class: "ok-dialog tar-dialog", "aria-label": t.hand.start, onclose: () => box.remove(), oncancel: (event) => { if (sending) event.preventDefault(); } },
    el("div", { class: "ok-dialog-h" }, el("h2", { class: "ok-h2", tabindex: "-1", autofocus: true }, t.hand.title(one.title))), body, el("div", { class: "ok-dialog-f" }, leave, go));
  const who = el("select", { required: true, name: "to" }), say = (...what) => { body.replaceChildren(...what); };
  async function offer(...before) {
    go.disabled = true;
    say(...before, el("p", { role: "status" }, t.hand.loading));
    try {
      const { people } = await read(API + "personas?item=" + encodeURIComponent(one.id));
      who.replaceChildren(el("option", { value: "" }, t.hand.pick), ...people.map(({ id, name }) => el("option", { value: id }, name)));
      go.disabled = !people.length;
      say(...before, ...(people.length ? [el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, t.hand.who), el("div", { class: "ok-select" }, who)), el("p", {}, t.hand.about)] : [el("p", {}, t.hand.nobody)]));
    } catch (error) { say(error.status === 403 || error.code === "no_key" ? alert(t.hand.not[error.code] ?? t.hand.not.forbidden) : el("div", { role: "alert" }, el("p", {}, t.hand.unread), button(t.retry, () => offer()))); }
  }
  async function submit(event) {
    event.preventDefault();
    if (sending || !who.value) return;
    const name = who.selectedOptions[0].textContent;
    sending = true;
    for (const one of [go, leave, who]) one.disabled = true;
    go.textContent = t.hand.sending;
    const said = await send({ item: one.id, revision: one.revision, to: who.value });
    sending = false;
    go.textContent = t.hand.send;
    for (const one of [go, leave, who]) one.disabled = false;
    // Another person may do: it is asked here again, if they have not closed the window meanwhile (the second Escape does, whatever is said to the first).
    // With the rest, what it says is about the task, as it is now.
    if (said === "cannot_receive" && box.open) return offer(alert(t.hand.not.cannot_receive));
    box.close();
    if (said === "done") { item = null; history.replaceState(null, "", "/tareas/"); }
    load(false, said === "done" ? alert(t.hand.done(one.title, name), "is-good") : alert(said === "unknown" ? t.hand.unknown : t.hand.not[said] ?? t.hand.not.failed));
  }
  document.body.append(box);
  box.showModal();
  offer();
}
function drawOne({ one, names }, ...notes) {
  const field = (name, value) => [el("dt", {}, name), el("dd", {}, value)];
  head(...notes, el("article", { class: "tar-one" }, el("a", { class: "ok-link", href: "/tareas/" }, t.all), el("h2", {}, one.title), one.open ? null : alert(t.closed, ""),
    el("dl", {}, ...(names.has(one.client) ? field(t.fields.client, names.get(one.client)) : []), ...field(t.fields.due, dueOf(one, one.today)), ...field(t.fields.state, one.state), ...field(t.fields.priority, t.priority[one.priority] ?? one.priority),
      ...(one.origin ? field(t.piece.from, el("a", { class: "ok-link", href: one.origin.url, rel: "noopener noreferrer" }, t.piece.fromWhere(one.origin.title, names.get(one.origin.client)))) : [])),
    el("a", { class: "ok-btn is-primary", href: one.url, rel: "noopener noreferrer" }, t.open), el("p", {}, t.openAbout),
    one.hand ? one.shared ? el("p", {}, t.hand.shared) : button(t.hand.start, () => handOver(one)) : null, one.copies ? button(t.piece.copy, () => write(one)) : null));
}

const clientNames = () => read("/api/bff/v1/my-clients").then(({ clients }) => new Map(clients.map(({ id, name }) => [id, name])), () => new Map());
// A missing button can also mean no connection, no project, or a read-only server. Ask about grants themselves.
async function permissionNote({ one, list }, mine) {
  if (list && (list.readOnly || list.waiting || list.state !== "connected")) return;
  const { apps } = await read("/api/bff/v1/my-permissions", false);
  const actions = apps.find(app => app.id === "plane-tasks")?.actions, clients = one ? [one.client] : actions?.leer?.clients;
  if (!clients?.length) return;
  const missing = ["crear", "terminar"].filter(id => actions?.[id]?.all === false && Array.isArray(actions[id].clients)
    && !clients.some(client => actions[id].clients.includes(client))).map(id => t.permissions[id]);
  let note;
  if (missing.length) {
    const { user } = await read("/auth/session", false);
    note = user.is_owner ? el("p", {}, t.permissions.own(missing), " ", el("a", { class: "ok-link", href: "/equipo/?ver=puestos&abre=" + encodeURIComponent(user.role) }, t.permissions.open))
      : el("p", {}, t.permissions.other(missing, (await readAdministrators())[0]));
    note.setAttribute("data-permissions", "");
  }
  if (mine !== turn) return;
  host.querySelector("[data-permissions]")?.remove();
  if (note) host.querySelector(".ok-ph")?.after(note);
}
/** What the page shows now: one task or, if it is no longer there or there is no key, the list, which says why. */
async function look() {
  const names = clientNames();
  if (item) {
    try { const one = await read(API + "tarea?item=" + encodeURIComponent(item)); return { one, names: await names }; }
    catch (error) { if (![404, 409].includes(error.status)) throw error; return { list: await read(API + "lista"), names: await names, gone: error.code === "handed_over" ? t.handedOver : error.status === 404 ? t.gone : null }; }
  }
  return { list: await read(API + "lista"), names: await names };
}
/** `note`: what is said of what has just been done. `quiet`: it is read again by itself. Nothing moves if nothing has changed, and what is there stays if it cannot be read, but not if it is refused. */
async function load(quiet = false, note = null) {
  const mine = ++turn;
  if (!quiet) host.setAttribute("aria-busy", "true");
  try {
    const now = await look(), text = JSON.stringify([now, [...now.names]]);
    if (mine !== turn) return;
    permissionNote(now, mine).catch(() => {});
    if (quiet && text === shown) return;
    shown = text;
    now.one ? drawOne(now, note) : drawList(now, now.gone ? alert(now.gone) : note);
  } catch (error) {
    if (mine !== turn) return;
    // Refused is not a failure: what is there is no longer theirs to see. The portal says why, when the page is opened again.
    if (quiet && shown && error.status >= 400 && error.status < 500 && error.status !== 429) {
      host.setAttribute("aria-busy", "true");
      host.replaceChildren(el("p", { class: "ok-loading", role: "status" }, t.loading));
      return location.reload();
    }
    if (quiet && shown) { if (!host.querySelector("[data-old]")) host.querySelector(".ok-ph")?.after(el("p", { class: "ok-alert is-warn", role: "status", "data-old": true }, t.old)); shown = "old"; return; }
    host.replaceChildren(...[note].filter(Boolean), el("div", { class: "ok-state", role: "alert" }, el("p", {}, t.unread), el("button", { type: "button", class: "ok-btn", onclick: () => load() }, t.retry)));
  }
  host.removeAttribute("aria-busy");
}
const again = () => { if (!writing && !document.hidden && !document.querySelector("dialog[open]") && !host.hasAttribute("aria-busy")) load(Boolean(shown)); };

host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
load();
document.addEventListener("visibilitychange", again);
for (const back of ["pageshow", "online"]) addEventListener(back, (event) => { if (back !== "pageshow" || event.persisted) again(); });
setInterval(again, EVERY);
