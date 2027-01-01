// Tareas in the browser: the open tasks of this person, or the one that was opened. What they can begin first leads, as large as the
// window lets it, with its day as the leaf of a calendar: a task has no picture. The names and logos of the clients and the faces of
// the people come from the portal, for the ones this person sees there; the server of this application only has their identifiers.
import { face, logo } from "/_frame/v1/faces.js";
import { render } from "/_frame/v1/lib/lit-html.js";
import { ask } from "/_frame/v1/session.js";
import { openLinks } from "/tareas/link.js";
import { finishPiece, openPiece } from "/tareas/piece.js";
import t from "/tareas/es.mjs";

const API = "/api/tareas/v1/", KEY = "/tareas/_key/", host = document.querySelector(".tar"), EVERY = 60_000;
// The gateway waits twelve seconds for the application.
const LATE = 15_000, NAMES = 3000;
// Inicio also opens this page from the rows that are not a task («aviso.…»): those lead to the list.
const asked = new URLSearchParams(location.search).get("item");
let item = /^[0-9a-f-]{36}\.[0-9a-f-]{36}$/.test(asked ?? "") ? asked : null;
let shown = "", turn = 0;
// Each client as the portal draws it, by its identifier.
let looks = new Map();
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
async function read(path, again = true, more = {}) {
  let response = await ask(path, more).catch((error) => { if (!again) throw error; });
  if (again && (!response || response.status >= 500)) { await new Promise((go) => setTimeout(go, 1000)); return read(path, false, more); }
  // The pass of the portal may have run out on its way, and the next one is new. If it is the session, `ask` stops the page by itself.
  if (response.status === 401) response = await ask(path, more);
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
/** A piece of the frame, which writes it with a template. */
const drawn = (template) => { const place = document.createDocumentFragment(); render(template, place); return place; };
/** The page up to its edges: what leads, on the ground of the brand, and what follows beside it, if there is anything. */
const page = (lead, rest = null) => head(el("div", { class: "tar-page", "data-alone": !rest }, el("section", { class: "tar-lead" }, el("div", { class: "tar-in" }, ...lead.filter((one) => one != null))), rest ? el("section", { class: "tar-rest" }, ...rest.filter((one) => one != null)) : null));
/** The day of a task as the leaf of a calendar. It is only to be seen: the sentence beside it says the same in words. */
function leaf(due, today) {
  if (!due) return el("span", { class: "tar-leaf", "data-none": true, "aria-hidden": "true" }, el("strong", {}, "—"));
  const on = new Date(due + "T12:00:00Z"), say = (options) => on.toLocaleDateString("es-ES", { timeZone: "UTC", ...options });
  return el("span", { class: "tar-leaf", "data-late": due < today, "aria-hidden": "true" }, el("b", {}, say({ month: "short" })), el("strong", {}, String(on.getUTCDate())), el("i", {}, say({ weekday: "long" })));
}
const clientOf = (id, names) => (names.has(id) ? el("span", { class: "tar-client" }, el("span", {}, names.get(id)), drawn(logo(looks.get(id) ?? { name: names.get(id) }, "s"))) : null);
const dueLine = (one, today) => el(one.due ? "time" : "span", { datetime: one.due, class: "tar-due" + (one.due && one.due < today ? " is-late" : "") }, dueOf(one, today));
const alert = (text, look = "is-warn", ...more) => el("p", { class: `ok-alert ${look}`.trim(), role: "status" }, text, ...more);
/** Why something was not done, by its code. Without a connection that works there is nothing else to do, so the way to it goes beside the words, and in
    another tab: there may be something half written here. */
const refused = (words, code, other, before = "") => alert(before + (words[code] ?? other), "is-warn", ...(code === "no_key" ? [" ", el("a", { class: "ok-link", href: KEY, target: "_blank", rel: "noopener" }, t.states.refused.go)] : []));
const state = ({ title, text, go }) => el("div", { class: "tar-first" }, el("h2", { class: "tar-say" }, title), el("p", { class: "tar-more" }, text), go ? el("div", { class: "tar-do" }, el("a", { class: "ok-btn is-primary", href: KEY }, go)) : null);
/** «Abrir en Plane» of the one that leads. The list does not say where it is there, and Plane answers each key few times a minute: it is asked for when it is
    pressed, and not in every visit. If it does not come, its own page opens, which has the same button or says why not. */
function opens(id, href) {
  let going = false;
  async function go(event) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (going) return;
    going = true;
    const { url = href } = await read(API + "tarea?item=" + encodeURIComponent(id), false).catch(() => ({}));
    going = false;
    el("a", { href: url, rel: "noopener noreferrer" }).click();
  }
  return el("div", { class: "tar-do" }, el("a", { class: "ok-btn is-primary", href, onclick: go }, t.open));
}
/** One task, large or in the list: the same things, and the whole of it is the link. Its day and its logo go after the words, for whoever has them read aloud. */
function task(one, { names, today, large = false }) {
  const href = "?item=" + encodeURIComponent(one.id);
  return el(large ? "article" : "a", large ? { class: "tar-first tar-task" } : { class: "tar-task", href }, large ? el("h2", { class: "tar-name tar-say" }, el("a", { href }, one.title)) : el("b", { class: "tar-name" }, one.title),
    one.ready ? el("small", { class: "is-ready" }, t.readyShort(one.ready, today)) : one.waits ? el("small", {}, t.waits(one.waits)) : one.left ? el("small", {}, t.left(one.left)) : null,
    dueLine(one, today), el("small", { class: "tar-how" }, clientOf(one.client, names), el("span", {}, [one.state, one.priority === "none" ? "" : t.priority[one.priority]].filter(Boolean).join(" · "))), large ? opens(one.id, href) : null, leaf(one.due, today));
}

/** The clients that have no project in Plane. Whoever administers links them here, also before connecting their own account; the rest read who does. */
const lacks = ({ unlinked, place }, links) => (unlinked.length ? el("div", { class: "tar-lacks" }, el("p", {}, t.unlinked(unlinked.length, links)), links ? button(t.link.start, () => openLinks({ el, read, button, alert, unlinked, place,
  done: (name) => load(false, alert(t.link.done(name), "is-good")), none: () => load(false, alert(t.link.none, "")) })) : null) : null);
function drawList({ list, names, links }, ...notes) {
  if (list.waiting) return page([state(t.waiting[list.waiting])]);
  if (list.state !== "connected") return page([...notes, state(t.states[list.state]), links ? el("div", { class: "tar-foot" }, lacks(list, links)) : null]);
  // What was left half way asks for a decision, and leads. If not, the first one that does not wait for anybody.
  const [half, ...halves] = list.unfinished, { items, today } = list, first = half ? null : items.find((one) => !one.waits && !one.left) ?? items[0], rest = items.filter((one) => one !== first), show = { names, today };
  // «There are none» is only said when everything was read.
  const whole = !list.unread.length && !list.outside.length;
  const decide = (one) => el("div", { class: "tar-do" }, button(t.piece.go, () => goOn(one), "is-primary"), button(t.piece.leave, () => goOn(one, true)));
  const foot = el("div", { class: "tar-foot" }, lacks(list, links), el("p", {}, el("a", { class: "ok-link", href: KEY }, t.connection)));
  const lead = [el("div", { class: "tar-top" }, items.length ? el("p", {}, t.count(items.length)) : null, list.creates ? button(t.piece.start, () => write(), "is-primary") : null),
    ...notes, list.readOnly ? alert(t.readOnly) : null, list.unread.length ? alert(t.missing(joined(list.unread, names))) : null, list.outside.length ? alert(t.outside(joined(list.outside, names))) : null,
    list.renew ? alert(t.renew(list.renew, today) + " ", "", el("a", { class: "ok-link", href: KEY }, t.renewDo)) : null,
    half ? el("div", { class: "tar-first" }, el("h2", { class: "tar-say" }, t.piece.half(half.title, half.made, half.of)), el("p", { class: "tar-more" }, t.piece.halfAbout), decide(half))
      : first ? task(first, { ...show, large: true }) : whole ? el("div", { class: "tar-first" }, el("h2", { class: "tar-say" }, t.none)) : null];
  const others = [...halves.map((one) => el("div", { class: "tar-half" }, el("p", {}, t.piece.half(one.title, one.made, one.of), " ", t.piece.halfAbout), decide(one))),
    rest.length ? el("h2", {}, half ? t.count(items.length) : t.after) : null, rest.length ? el("ul", { class: "tar-list" }, ...rest.map((one) => el("li", {}, task(one, show)))) : null].filter(Boolean);
  if (list.team) lead.push(el("p", { class: "tar-foot tar-team" }, el("span", { "data-team": true, role: "status" }, t.team.looking), " ",
    el("a", { class: "ok-link", href: list.team, target: "_blank", rel: "noopener noreferrer" }, t.team.open)));
  return others.length ? page(lead, [...others, foot]) : page([...lead, foot]);
}
/** The personal list already works. The team can change even when nothing of mine has changed. */
async function teamLine(names, mine, unlinked) {
  const line = host.querySelector("[data-team]");
  if (!line) return;
  const result = await read(API + "equipo", false).catch(() => null);
  if (mine !== turn || !line.isConnected) return;
  // The clients without a project in Plane are said once, beside who links them (`lacks`): here, only what could not be read.
  const unread = result?.unread?.filter((id) => !unlinked.includes(id)) ?? [];
  if (result?.status === "complete" || (result?.unread?.length && !unread.length)) line.textContent = t.team.say(result);
  else {
    const gap = unread.length && unread.every(id => names.has(id)) ? t.team.missing(joined(unread, names)) : t.team.error;
    line.textContent = result?.status === "incomplete" && result.late > 0 ? t.team.say(result) + " " + gap : gap;
  }
}
const button = (text, onclick, look = "", more = {}) => el("button", { type: "button", class: `ok-btn ${look}`.trim(), onclick, ...more }, text);
/** Writes a new piece, or a copy of `from`. */
function write(from = null) {
  writing = true;
  turn++;
  openPiece({ el, read, button, alert, refused, from, draw: head, names: clientNames(), leave: () => { writing = false; load(); }, made: arrived });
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
  const say = el("p", { class: "tar-say", role: "status" }, t.piece.working(one.made, one.of));
  page([say]);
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
  // The face of whoever is chosen, beside their name. Handing it over does not wait for it.
  const look = el("span", { class: "tar-face" }), faces = new Map(), seen = () => look.replaceChildren(...(who.value ? [drawn(face(faces.get(who.value) ?? { name: who.selectedOptions[0].textContent }, "l"))] : []));
  const who = el("select", { required: true, name: "to", onchange: seen }), say = (...what) => { body.replaceChildren(...what); };
  async function offer(...before) {
    go.disabled = true;
    say(...before, el("p", { role: "status" }, t.hand.loading));
    try {
      const { people } = await read(API + "personas?item=" + encodeURIComponent(one.id));
      who.replaceChildren(el("option", { value: "" }, t.hand.pick), ...people.map(({ id, name }) => el("option", { value: id }, name)));
      go.disabled = !people.length;
      seen();
      if (people.length) read("/api/bff/v1/people?ids=" + people.slice(0, 60).map(({ id }) => id).join(), false, { signal: AbortSignal.timeout(NAMES) }).then(({ people: known }) => { for (const person of known) faces.set(person.id, person); seen(); }).catch(() => { /* the initials stay */ });
      say(...before, ...(people.length ? [el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, t.hand.who), el("span", { class: "tar-who" }, look, el("span", { class: "ok-select" }, who))), el("p", {}, t.hand.about)] : [el("p", {}, t.hand.nobody)]));
    } catch (error) { say(error.status === 403 || error.code === "no_key" ? refused(t.hand.not, error.code, t.hand.not.forbidden) : el("div", { role: "alert" }, el("p", {}, t.hand.unread), button(t.retry, () => offer()))); }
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
  const field = (name, value) => el("div", {}, el("dt", {}, name), el("dd", {}, value));
  page([el("div", { class: "tar-top" }, el("a", { class: "ok-link", href: "/tareas/" }, t.all)), ...notes, el("article", { class: "tar-one tar-first" }, el("h2", { class: "tar-say" }, one.title), one.open ? null : alert(t.closed, ""),
    el("dl", {}, ...[...(names.has(one.client) ? [field(t.fields.client, clientOf(one.client, names))] : []), field(t.fields.due, dueLine(one, one.today)), field(t.fields.state, one.state), field(t.fields.priority, t.priority[one.priority] ?? one.priority),
      ...(one.origin ? [field(t.piece.from, el("a", { class: "ok-link", href: one.origin.url, rel: "noopener noreferrer" }, t.piece.fromWhere(one.origin.title, names.get(one.origin.client))))] : [])]),
    el("div", { class: "tar-do" }, el("a", { class: "ok-btn is-primary", href: one.url, rel: "noopener noreferrer" }, t.open), one.hand && !one.shared ? button(t.hand.start, () => handOver(one)) : null, one.copies ? button(t.piece.copy, () => write(one)) : null),
    el("p", { class: "tar-more" }, t.openAbout), one.hand && one.shared ? el("p", { class: "tar-more" }, t.hand.shared) : null, leaf(one.due, one.today))]);
}

const clientNames = () => read("/api/bff/v1/my-clients").then(({ clients }) => { looks = new Map(clients.map((one) => [one.id, one])); return new Map(clients.map(({ id, name }) => [id, name])); }, () => new Map());
/** What the page shows now: one task or, if it is no longer there or there is no key, the list, which says why. */
async function look() {
  const names = clientNames();
  if (item) {
    try { const one = await read(API + "tarea?item=" + encodeURIComponent(item)); return { one, names: await names }; }
    catch (error) { if (![404, 409].includes(error.status)) throw error; return { ...await everything(), names: await names, gone: error.code === "handed_over" ? t.handedOver : error.status === 404 ? t.gone : null }; }
  }
  return { ...await everything(), names: await names };
}
/** The list and, only when a client lacks its project, whether this person administers. */
async function everything() {
  const list = await read(API + "lista");
  return { list, links: list.unlinked.length > 0 && await read("/auth/session").then(({ user }) => user?.can_manage_roles === true, () => false) };
}
/** `note`: what is said of what has just been done. `quiet`: it is read again by itself. Nothing moves if nothing has changed, and what is there stays if it cannot be read, but not if it is refused. */
async function load(quiet = false, note = null) {
  const mine = ++turn;
  if (!quiet) host.setAttribute("aria-busy", "true");
  try {
    const now = await look(), text = JSON.stringify([now, [...now.names]]);
    if (mine !== turn) return;
    if (!quiet || text !== shown) {
      shown = text;
      now.one ? drawOne(now, note) : drawList(now, now.gone ? alert(now.gone) : note);
    }
    if (now.list?.team) teamLine(now.names, mine, now.list.unlinked);
  } catch (error) {
    if (mine !== turn) return;
    // Refused is not a failure: what is there is no longer theirs to see. The portal says why, when the page is opened again.
    if (quiet && shown && error.status >= 400 && error.status < 500 && error.status !== 429) {
      host.setAttribute("aria-busy", "true");
      loading();
      return location.reload();
    }
    if (quiet && shown) {
      const team = host.querySelector("[data-team]");
      if (team) team.textContent = t.team.error;
      if (!host.querySelector("[data-old]")) host.querySelector(".ok-ph")?.after(el("p", { class: "ok-alert is-warn", role: "status", "data-old": true }, t.old));
      shown = "old";
      return;
    }
    page([note, el("div", { class: "tar-first", role: "alert" }, el("h2", { class: "tar-say" }, t.unread), el("div", { class: "tar-do" }, button(t.retry, () => load(), "is-primary")))]);
  }
  host.removeAttribute("aria-busy");
}
function loading() { page([el("p", { class: "ok-loading", role: "status" }, t.loading)]); }
const again = () => { if (!writing && !document.hidden && !document.querySelector("dialog[open]") && !host.hasAttribute("aria-busy")) load(Boolean(shown)); };

loading();
load();
document.addEventListener("visibilitychange", again);
for (const back of ["pageshow", "online"]) addEventListener(back, (event) => { if (back !== "pageshow" || event.persisted) again(); });
setInterval(again, EVERY);
