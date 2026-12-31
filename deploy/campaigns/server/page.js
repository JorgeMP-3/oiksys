// Campañas in the browser: what is read, what is decided and what is uploaded. The pieces as pictures are drawn by gallery.js, and
// the one that is open, over the page, by large.js. The names of the clients and of the people come from the portal, for the ones
// this person sees there; the server of this application only keeps their identifiers. Nobody approves here what they have not
// seen: that button waits for the picture of that version, and what is decided waits six seconds, with «Deshacer», before it is sent.
import { createDecisions, sentOnLeaving } from "/_frame/v1/decisions.js";
import { html, nothing, render } from "/_frame/v1/lib/lit-html.js";
import { ask } from "/_frame/v1/session.js";
import { leaving } from "/_frame/v1/work-frame.js";
import { gallery, groupsOf, FEW } from "/campanas/gallery.js";
import { asked as askedFor, large } from "/campanas/large.js";
import { readPicture } from "/campanas/picture.js";
import t from "/campanas/es.mjs";

const API = "/api/campanas/v1/", host = document.querySelector(".cam"), root = document.createElement("div"), layer = document.createElement("dialog");
const LATE = 15_000, UPLOAD = 65_000, LIMIT = 30_000, NAMES = 3000, AGAIN = 1000, EVERY = 60_000, STEP = 30, HELD = 16, MANY = 60;
// After a decision the buttons do nothing for a moment: the second of two quick presses is not for what has come under it.
const CALM = 600, SAID = { done: 3600, refused: 12_000, undone: 3600 };
// Two versions side by side only fit in a very wide window.
const coarse = matchMedia("(pointer: coarse)"), both = matchMedia("(min-width: 105rem)");
const placeOf = () => { const asked = new URLSearchParams(location.search); return { item: asked.get("item"), client: asked.get("client") ?? "" }; };

let { item, client } = placeOf(), approved = STEP;
// "loading", "unread", "waiting" (nobody can have pieces yet) or "ready".
let phase = "loading", gap = null;
// What was read: the list, the clients and the open piece; `null` in `piece`, it is not theirs or does not exist.
let list = null, clients = new Map(), piece, csrf = null, turn = 0, reload = null;
// What could not be read the last time: anything at all, the names of the clients, or the open piece.
let old = false, nameless = false, lost = false;
// Whether this person gives permissions. It is asked only when there is nobody else to approve; `null`, it is not known.
let administers = null;
// Whoever did something in what is on screen, by their identifier. With an empty name nobody may say it: a guest, or a portal of before.
const who = new Map();
// What this person is looking at: `shown`, the version in front; `last`, the one that was the last when they opened it; `series`,
// the pieces that they go through with the arrows, in the order in which they were when the first one was opened; `taking`, whether
// they are being asked if they withdraw it.
let shown = null, last = null, writing = false, taking = false, note = null, asked = null, series = [], settled = null, calm = 0;
// What is said when it is not of the piece that is in front.
let told = null, aside = null, hush, peek = false;

function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (value === true) node.setAttribute(name, "");
    else if (value != null && value !== false) node.setAttribute(name, value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}
const button = (text, click, look = "", more = {}) => el("button", { type: "button", class: ("ok-btn " + look).trim(), onclick: click, ...more }, text);
const pause = (time) => new Promise((resolve) => setTimeout(resolve, time));

// ── What is asked of the server ──────────────────────────────────────────────
/** Asked once more when it did not arrive in time: also a 401, because `ask` stops the page by itself when the session has ended. */
async function get(path, more) {
  const response = await ask(path, more);
  if (response.status !== 401 && response.status < 500) return response;
  await pause(AGAIN);
  return ask(path, more);
}
async function read(path, limit = LIMIT) {
  // One that is never answered would leave the page waiting for it, and what was taken away would stay on the screen.
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), limit);
  try {
    const response = await get(path, { signal: stop.signal });
    if (!response.ok) throw Object.assign(Error(), { status: response.status });
    return await response.json();
  } finally { clearTimeout(late); }
}
const token = async () => (csrf ??= (await read("/auth/session")).csrf_token);
/**
 * What came of a change: its status and, if it is refused, its code. 0, it never left. `null`: no answer came, or not one of
 * Campañas, and nobody knows whether it was saved. `keepalive`: it goes on when the page is left.
 */
async function send(path, body, { late = LATE, signal, keepalive = false } = {}) {
  const kept = csrf !== null, whole = body instanceof Blob;
  try { await token(); } catch { return { status: 0 }; }
  const stop = new AbortController(), time = setTimeout(() => stop.abort(), late);
  signal?.addEventListener("abort", () => stop.abort(), { once: true });
  try {
    const response = await ask(API + path, { method: "POST", keepalive, headers: { "content-type": whole ? "application/octet-stream" : "application/json", "x-csrf-token": csrf }, body: whole ? body : JSON.stringify(body), signal: stop.signal });
    if ([401, 403].includes(response.status)) csrf = null;
    const answer = await response.json().catch(() => null), code = answer?.error?.code;
    // Whoever has signed in again in another tab has another token.
    if (response.status === 403 && kept && !code) return send(path, body, { late, signal, keepalive });
    return { status: response.status < 500 || response.status === 507 ? response.status : null, code, ...(response.ok ? { answer } : {}) };
  } catch { return { status: null }; } finally { clearTimeout(time); }
}
/** Asked again once by itself when nobody knows: each change has a name, and is not made twice. */
async function sendTwice(path, body, more) {
  const first = await send(path, body, more);
  if (first.status !== null && first.status !== 401) return first;
  await pause(AGAIN);
  return send(path, body, more);
}

// ── Pictures ─────────────────────────────────────────────────────────────────
// Nothing of what the server answers stays in the browser, so each one is asked for once and kept while the page is open.
const pictures = new Map(), small = new Map();
/** The large one: its image, whether it has loaded, and whether it has failed. */
function pictureOf({ picture: id, width, height }) {
  if (pictures.has(id)) return pictures.get(id);
  const one = { img: el("img", { alt: "", width, height }), ready: false, failed: false };
  pictures.set(id, one);
  for (const before of pictures.keys()) { if (pictures.size <= HELD) break; if (before !== id) { URL.revokeObjectURL(pictures.get(before).img.src); pictures.delete(before); } }
  (async () => {
    try {
      const response = await get(API + "imagen?v=" + id);
      if (!response.ok) throw Error();
      const drawn = new Promise((resolve, reject) => { one.img.onload = resolve; one.img.onerror = reject; });
      one.img.src = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: "image/jpeg" }));
      await drawn;
      one.ready = one.img.naturalWidth > 0;
      one.failed = !one.ready;
    } catch { one.failed = true; }
    draw();
  })();
  return one;
}
let filling = false;
/** The small ones that are on the page and not here yet, all together. Until they come, each piece has its place, in its proportion. */
async function fillSmall() {
  if (filling) return;
  filling = true;
  const wanted = () => [...new Set([...document.querySelectorAll(".cam [data-small], .cam-layer [data-small]")].map((img) => img.dataset.small))].filter((id) => id && !small.has(id)).slice(0, STEP);
  for (let ids = wanted(); ids.length; ids = wanted()) {
    const got = await read(API + "miniaturas?v=" + ids.join(","), 2 * LIMIT).catch(() => ({}));
    // One that does not come is not asked for again until the page is.
    for (const id of ids) small.set(id, got[id] ? "data:image/jpeg;base64," + got[id] : null);
    draw(false);
  }
  filling = false;
}

// ── What is half written ─────────────────────────────────────────────────────
// It waits in this tab under the name of whoever writes it, where the frame forgets it when somebody else comes in.
const draftKey = (id) => `ok:draft:${list.me}:campaigns:${id}`;
const draft = { get: (id = item) => { try { return sessionStorage.getItem(draftKey(id)) ?? ""; } catch { return ""; } }, set: (text, id = item) => { try { text ? sessionStorage.setItem(draftKey(id), text) : sessionStorage.removeItem(draftKey(id)); } catch { /* private mode: it lasts while the page does */ } } };
const field = el("textarea", { rows: 4, maxlength: 2000, id: "cam-what", placeholder: t.what, "aria-describedby": "cam-hint", oninput: () => draft.set(field.value) });

/** The field has the words of the piece that is open. */
const writes = () => { field.value = draft.get(); field.dataset.of = item; };

// ── Days and moments ─────────────────────────────────────────────────────────
const at = (day) => new Date(day + "T12:00:00Z"), days = (day) => Math.round((at(day) - at(list.today)) / 86400_000);
/** A day inside a sentence: «mañana», «el lunes 4», «el 28 dic». */
function dayOf(day) {
  const n = days(day), said = { 0: t.day.today, 1: t.day.tomorrow, [-1]: t.day.yesterday }[n];
  return said ?? t.day.other(at(day).toLocaleDateString("es-ES", { timeZone: "UTC", day: "numeric", ...(n > 1 && n < 7 ? { weekday: "long" } : { month: "short", ...(day.slice(0, 4) !== list.today.slice(0, 4) && { year: "numeric" }) }) }).replace(",", ""));
}
const isLate = ({ due, state }) => Boolean(due) && due < list.today && state !== "approved";
/** When something happened, with the clock of this browser: «hoy a las 10:00», «el lunes a las 16:20», «el 12 nov a las 9:05». */
function moment(time) {
  const when = new Date(time), today = new Date(), clock = when.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }), before = Math.round((new Date(today).setHours(12, 0, 0, 0) - new Date(when).setHours(12, 0, 0, 0)) / 86400_000);
  if (before === 0) return t.moment.today(clock);
  return before === 1 ? t.moment.yesterday(clock) : t.moment.day(when.toLocaleDateString("es-ES", before > 1 && before < 7 ? { weekday: "long" } : { day: "numeric", month: "short", ...(when.getFullYear() !== today.getFullYear() && { year: "numeric" }) }), clock);
}

// ── The page ─────────────────────────────────────────────────────────────────
const address = (more) => { const next = String(new URLSearchParams(Object.entries({ item, client, ...more }).filter(([, value]) => value))); return "/campanas/" + (next && "?" + next); };
/** Follows a link of this page without loading it again, unless whoever presses wants another tab. */
const follow = (more, among) => (event) => { if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); go(more, { among }); };
/** `among`: the pieces that are gone through from this one. `instead`: in the place of the one before, for whoever goes back. */
function go(more, { among, instead = false } = {}) {
  if (among) series = among;
  history[instead ? "replaceState" : "pushState"](null, "", address(more));
  enter();
}
/** What the address says, with nothing left of what was in front. */
function enter() {
  const before = item;
  ({ item, client } = placeOf());
  if (item !== before) clear();
  if (phase === "ready") { draw(); if (item !== before) item ? opened() : back(before); }
  load();
}
function clear() { piece = undefined; lost = false; shown = last = null; writing = taking = false; note = null; asked = null; settled = null; }
const opened = () => layer.querySelector(".ok-layer-see")?.focus({ preventScroll: true });
const back = (id) => root.querySelector(`[data-id="${CSS.escape(id ?? "")}"] a`)?.focus({ preventScroll: true });
const close = () => go({ item: null });

const nameOf = (id) => clients.get(id)?.name ?? t.hidden, person = (id) => who.get(id) ?? { id, name: "" };
const uploadable = () => list.uploads.filter((id) => clients.has(id)).sort((a, b) => nameOf(a).localeCompare(nameOf(b), "es"));
const alone = (id) => list.alone?.includes(id) === true;
/** What can be done when nobody else approves: whoever gives permissions has the way there, and the rest know who does. */
const giving = () => (administers ? html`<a href="/equipo/">${t.give}</a>` : t.given);
/** What could not be read: what is on screen may no longer be so. */
const unsure = () => [old || (lost && piece) ? t.old : "", nameless ? t.nameless : ""].filter(Boolean).join(" ");
/** What the two that draw need to know, as it is now. */
const now = () => ({ list, clients, client, item, piece, lost, shown, last, writing, taking, note, series, settled, field, peek, two: both.matches, says: unsure(), alone, giving, isLate, dayOf, moment, person, nameOf, pictures, pictureOf, small,
  uploads: uploadable(), nobody: list.nobody === true, decisions, address, follow, go, look, close, load, write, take, decide, undo, uploading, larger, resting, going, retry: (id) => { pictures.delete(id); draw(); },
  more: () => { approved += STEP; load(); }, waitsFor: () => waiting(item) });

const heading = html`<div class="ok-ph"><div class="ok-ph-main"><h1 class="ok-h1">${t.title}</h1></div></div>`;
const plain = (...inside) => html`<section class="cam-lead is-plain">${inside}</section>`;
const PAGE = {
  loading: () => plain(html`<p class="cam-quiet" role="status">${t.loading}</p>`),
  unread: () => plain(html`<div class="ok-state" role="alert"><h2 class="cam-say">${t.unread}</h2><div class="cam-acts"><button type="button" class="ok-btn is-primary" @click=${() => reload()}>${t.retry}</button></div></div>`),
  waiting: () => plain(html`<div class="ok-state" data-waiting=${gap.of}><h2 class="cam-say">${gap.title}</h2>${gap.about ? html`<p>${gap.about}</p>` : nothing}${gap.way ? html`<div class="cam-acts"><a class="ok-btn is-primary" href=${gap.way.href}>${gap.way.go}</a></div>` : nothing}</div>`),
  ready: () => gallery(now()),
};
/** `fill`: whether what this brings on screen may need pictures that are not here. */
function draw(fill = true) {
  render(html`${heading}${PAGE[phase]()}${layer.open ? nothing : saying()}`, root);
  const open = phase === "ready" && item !== null;
  if (open) {
    render(html`${large(now())}${saying()}`, layer);
    if (!layer.open) { document.body.append(layer); layer.showModal(); render(html`${heading}${PAGE[phase]()}`, root); }
  } else if (layer.open || layer.isConnected) { layer.close(); layer.remove(); render(nothing, layer); draw(false); }
  if (fill) fillSmall();
}
/** What has just been done, over whatever is in front, with six seconds to take it back. */
function saying() {
  const held = decisions.held(), text = held ? (held.decision === "withdraw" ? t.withdrawing : t.sendingIt) : aside?.text;
  return html`<div class="cam-saying ok-layer-said" role="status">${text ? html`<p><span>${text}</span>${held ? html`<button type="button" @click=${undo}>${t.undo}</button>` : nothing}</p>` : nothing}</div>`;
}
function tell(text, kind) {
  aside = { text };
  clearTimeout(hush);
  hush = setTimeout(() => { aside = null; draw(); }, SAID[kind]);
}
/** In front, the version `n`. The last one that there is, once somebody has asked for it. */
function look(n) { shown = n; if (n === piece.n) last = n; note = null; draw(); opened(); }
function larger(src, { n }) {
  const box = dialog(t.version(n), el("div", { class: "cam-larger-b", tabindex: 0 }, el("img", { src, alt: t.picture(piece.name, n) })), null, { look: "cam-larger" });
  box.firstChild.append(button(t.close, () => box.close(), "is-sm"));
}

/** Out of the page, which is drawn again when an answer comes. `leave`: whether it may be closed now. */
function dialog(title, body, foot, { look = "", leave = () => true } = {}) {
  const box = el("dialog", { class: ("ok-dialog cam-dialog " + look).trim(), "aria-label": title, onclose: () => box.remove(), oncancel: (event) => { if (event.target === box && !leave()) event.preventDefault(); } },
    el("div", { class: "ok-dialog-h" }, el("h2", { class: "ok-h2" }, title)), body, foot ?? "");
  document.body.append(box);
  box.showModal();
  // Whoever goes back with the button of the browser leaves what was over the page too, if it can be left.
  addEventListener("popstate", () => { if (leave()) box.close(); }, { once: true });
  return box;
}

// ── Deciding ─────────────────────────────────────────────────────────────────
const good = (text) => ({ text, look: "is-good" }), bad = (text, again = null) => ({ text, look: "is-warn", again });
const resting = (event) => performance.now() < calm || event?.detail > 1;
const decisions = createDecisions({ ready: token, run: sent });
sentOnLeaving(decisions, { out: leaving });
const going = (id) => ["held", "sending"].includes(decisions.of(id)?.kind);
/** What this person can still decide, but not the one `but`. */
const waiting = (but) => { const ids = series.map((id) => list.items.find((one) => one.id === id)).filter(Boolean), from = ids.findIndex(({ id }) => id === but); return [...ids.slice(from + 1), ...ids.slice(0, Math.max(0, from)), ...list.items].find((one) => one.id !== but && one.can.decide && !going(one.id)) ?? null; };

function write(on) {
  writing = on; taking = false; note = null;
  if (on) writes();
  draw();
  if (on) { field.focus(); field.setSelectionRange(field.value.length, field.value.length); } else layer.querySelector(".ok-layer-act button")?.focus({ preventScroll: true });
}
/** Asks whether they withdraw it, in the place of the buttons. The second of two quick presses is not the answer. */
function take(on) {
  taking = on; note = null;
  calm = performance.now() + CALM;
  draw();
  layer.querySelector(on ? ".cam-take" : ".ok-layer-act .is-quiet")?.focus({ preventScroll: true });
}
function decide(decision) {
  const { id, n, name } = piece, text = decision === "changes" ? field.value.trim() : "";
  if (decision === "changes" && !text) { note = bad(t.empty); draw(); return field.focus(); }
  // The same press again has the same name. Another text, or another version, is another decision.
  if (asked?.id !== id || asked.n !== n || asked.decision !== decision || asked.text !== text) asked = { id, n, key: crypto.randomUUID(), decision, text };
  if (!decisions.hold({ key: id, title: name, n, decision, text, body: asked })) return;
  calm = performance.now() + CALM;
  writing = taking = false; note = null;
  draw();
  layer.querySelector(".ok-layer-act button")?.focus({ preventScroll: true });
}
/** Its words go back to where they were being written, and the piece in front. */
function undo() {
  const one = decisions.undo();
  if (!one) return;
  calm = 0;
  if (one.decision === "changes") draft.set(one.text, one.key);
  if (item !== one.key) return go({ item: one.key }, { instead: layer.open });
  write(one.decision === "changes");
}
/** Sends it, and says what came of it. When nobody knows, or it was too late, what is said is how the piece is now. */
async function sent({ key: id, n, decision, text, body }) {
  const takes = decision === "withdraw", press = (how) => how(takes ? "retirada" : "decision", takes ? { id, n } : body, { keepalive: true });
  const known = ({ status, code }) => (status === 200 ? { ok: true } : code === "withdrawn" ? { ok: false, problem: { text: t.late.withdrawn, gone: true } } : null);
  const answer = await press(sendTwice), { status, code } = answer;
  if (known(answer)) return known(answer);
  let there = null, unread = false;
  try { there = await withNames(await read(API + "pieza?item=" + encodeURIComponent(id))); } catch (error) { unread = error.status !== 404; }
  // No answer came, and they can no longer open it: it has been withdrawn, or they do not see its client any more. The same press once more says which. If it does not, nobody knows.
  if (status === null && !there && !unread) return known(await press(send)) ?? { ok: false, problem: { text: t.late.unknown, gone: true } };
  const mine = there?.versions.find((one) => one.n === n)?.decision;
  if (mine?.own && mine.what === decision && mine.text === text) return { ok: true };
  if (unread && ![403, 404].includes(status)) return { ok: false, problem: { text: t.unsure, again: true } };
  // What somebody has approved stays, and so does what has a version that they had not seen.
  if (takes && there && [409, null].includes(status) && (there.good || there.n > n)) return { ok: false, problem: { text: there.good ? t.late.stays(person(there.versions.find((one) => one.n === there.good.n).decision.by).name) : t.late.more(there.n) } };
  const late = takes || !there || ![409, null].includes(status) ? null : there.n > n ? t.late.version(there.n) : mine ? t.late[mine.what === "approve" ? "approved" : "changes"](person(mine.by).name) : null;
  if (late) return { ok: false, problem: { text: text && there.can.decide ? `${late} ${t.late.draft}` : late, newer: there.n > n } };
  if (code === "own_version") return { ok: false, problem: { text: t.notMine } };
  return { ok: false, problem: [403, 404].includes(status) ? { text: t.denied } : { text: status === null ? t.unsure : t.failed, again: true } };
}
decisions.subscribe(() => {
  const one = decisions.last();
  if (!one || one === told) return draw();
  told = one;
  const here = item === one.key;
  if (one.kind === "undone") tell((one.decision === "withdraw" ? t.stays : t.undone)(one.title), "undone");
  // It is no longer anywhere: whoever had it in front goes back to the rest, and reads there what has happened.
  if ((one.kind === "done" && one.decision === "withdraw") || one.problem?.gone) {
    const done = one.kind === "done";
    draft.set("", one.key);
    list.items = list.items.filter(({ id }) => id !== one.key);
    series = series.filter((id) => id !== one.key);
    tell(done ? `${t.past.withdraw}: ${one.title}` : `${one.title}: ${one.problem.text}`, one.kind);
    return here ? go({ item: null }, { instead: true }) : load();
  }
  if (one.kind === "done") {
    draft.set("", one.key);
    if (here) { asked = null; settled = one.key; } else tell(`${t.past[one.decision]}: ${one.title}`, "done");
    load(here ? () => (item === one.key ? good(one.decision === "approve" ? t.approved(one.n) : t.asked) : null) : null);
  }
  if (one.kind === "refused") {
    const { text, again, newer } = one.problem, said = () => bad(text, again ? () => { note = null; decisions.again(one.key); } : null);
    // Whoever was writing has their words where they were, over the version that they were seeing.
    const put = () => { if (item !== one.key) return null; if (newer && last === one.n) shown = one.n; writing = one.decision === "changes" && piece?.can.decide === true; if (writing) writes(); return said(); };
    if (!here) tell(`${one.title}: ${text}`, "refused");
    load(here ? put : null, here ? said : null);
  }
  draw();
});

// ── Uploading ────────────────────────────────────────────────────────────────
/** A new piece or, with `of`, another version of that one. It is chosen, drawn again and sent; and then a short request makes the version. */
function uploading(of = null) {
  const f = t.form, id = of?.id ?? crypto.randomUUID(), n = of ? of.n + 1 : 1, title = of ? f.next(n, of.name) : f.first;
  let chosen = null, preview = "", upload = crypto.randomUUID(), arrived = false, busy = "", unsure = false, own = "", stop = null;
  const wrong = el("p", { role: "alert", hidden: true }), lines = new Map();
  /** The place for what is wrong with one field, beside it. It goes when the field is changed. */
  const beside = (control, more = {}) => {
    const line = el("p", { class: "ok-field-error cam-wrong", id: "cam-wrong-" + control.name, hidden: true, ...more });
    lines.set(control, line); control.setAttribute("aria-describedby", line.id); control.addEventListener("input", () => mark(control));
    return line;
  };
  const mark = (control, problem = "") => { const line = lines.get(control); line.hidden = !problem; line.textContent = problem; problem ? control.setAttribute("aria-invalid", "true") : control.removeAttribute("aria-invalid"); return problem !== ""; };
  const label = (text, control, { inside = control, hint } = {}) => el("div", { class: "cam-field" }, el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, text), inside, hint ? el("span", { class: "ok-hint" }, hint) : null), beside(control));
  const input = el("input", { type: "file", accept: "image/*", name: "image", "aria-label": f.image, onchange: () => choose(input.files[0]) }), shot = el("img", { alt: f.chosen, hidden: true }), pick = el("span", { class: "ok-btn" }, f.pick), drop = matchMedia("(pointer: fine)").matches ? f.drop : "", says = el("small", {}, drop);
  const name = el("input", { class: "ok-input", name: "name", required: true, maxlength: 120, autocomplete: "off", placeholder: f.example });
  const allowed = uploadable(), who = el("select", { name: "client", required: true }, ...(allowed.length > 1 ? [el("option", { value: "" }, f.choose)] : []), ...allowed.map((one) => el("option", { value: one, selected: one === client }, nameOf(one))));
  const due = el("input", { class: "ok-input", type: "date", name: "due", required: true, min: list.today, oninput: () => day.toggleAttribute("data-empty", !due.value) }), day = el("span", { class: "cam-day", "data-empty": true }, due, el("span", { "aria-hidden": "true" }, f.day)), file = el("input", { class: "ok-input", name: "file", required: true, maxlength: 160, autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  const fields = el("fieldset", { class: "cam-fields" }, el("div", { class: "cam-pick" }, input, shot, pick, says, beside(input, { role: "alert" })), ...(of ? [] : [label(f.name, name), label(f.who, who, { inside: el("span", { class: "ok-select" }, who) }), label(f.due, due, { inside: day })]), label(f.file, file, { hint: f.about }));
  // What was asked for stays in sight while they choose the file that answers it.
  const before = of?.versions.find((one) => one.n === of.n), request = el("div", { hidden: true });
  if (before?.decision?.what === "changes") { request.hidden = false; render(askedFor(before, { person, moment }), request); }
  const save = el("button", { class: "ok-btn is-primary", type: "submit", form: "cam-new" }), leave = button(f.leave, () => (stop ? stop.abort() : box.close()));
  const draw = (problem = "") => {
    fields.disabled = Boolean(busy) || unsure;
    save.setAttribute("aria-disabled", String(Boolean(busy)));
    save.textContent = busy || (unsure ? t.retry : f.save);
    // It can be left while the picture is on its way, and nothing is kept. Not while the version is being made, which is short.
    leave.disabled = busy === f.saving;
    leave.textContent = unsure ? t.close : f.leave;
    wrong.hidden = !problem; wrong.textContent = problem; wrong.className = unsure ? "ok-alert is-warn" : "ok-field-error";
    if (problem) wrong.scrollIntoView({ block: "nearest" });
  };
  async function choose(picked) {
    if (!picked) return;
    // The name of the original is the one of the picture until somebody writes another. That of a file that cannot be opened here is probably it.
    if (!file.value || file.value === own) { file.value = own = picked.name.slice(0, 160); mark(file); }
    const mine = chosen = {};
    says.textContent = f.reading;
    draw();
    let drawn = null, problem = "";
    try { drawn = await readPicture(picked); } catch (error) { problem = error.kind === "heavy" ? f.heavy : f.unreadable(picked.name); }
    if (mine !== chosen) return;
    // Choosing the same file again has to count as choosing.
    input.value = "";
    URL.revokeObjectURL(preview);
    preview = drawn ? URL.createObjectURL(drawn.large) : "";
    chosen = drawn; upload = crypto.randomUUID(); arrived = false;
    shot.hidden = !drawn;
    drawn ? shot.setAttribute("src", preview) : shot.removeAttribute("src");
    pick.textContent = drawn ? f.change : f.pick;
    says.textContent = drawn ? f.chosen : drop;
    mark(input, problem);
    draw();
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    // All that is missing is said at once, each beside its field, and the first one is ready to be filled in.
    const wrongs = [[input, chosen?.large ? "" : chosen ? f.reading : f.missing.image], ...(of ? [] : [[name, name.value.trim() ? "" : f.missing.name], [who, who.value ? "" : f.missing.client], [due, !due.value ? f.missing.due : due.value < list.today ? f.missing.past : ""]]), [file, file.value.trim() ? "" : f.missing.file]];
    const [first] = wrongs.filter(([control, problem]) => mark(control, problem));
    if (first) { draw(); return first[0].focus(); }
    const body = { id, picture: upload, file: file.value, ...(of ? { after: of.n } : { name: name.value, client: who.value, due: due.value }) };
    // What is kept for a day may have gone, if this was left open: then it is sent once more.
    for (let again = true; ; again = false) {
      if (!arrived && !await sent(body)) return;
      busy = f.saving; draw(); save.focus();
      const { status, code } = await sendTwice(of ? "version" : "pieza", body);
      busy = "";
      if (status === 410 && again) { arrived = false; continue; }
      if (status === 201) return finish(() => good(f.kept(n, alone(of?.client ?? body.client))));
      if (code === "withdrawn") { box.close(); tell(`${of.name}: ${t.late.withdrawn}`, "refused"); return go({ item: null }, { instead: true }); }
      if (status === 409 && of) return finish(null);
      unsure = status === null;
      return draw(status === null ? t.unsure : status === 422 && code !== "invalid_picture" ? f.wrong : [403, 404].includes(status) ? f.refused : t.failed);
    }
  }
  /** The picture, to a private place where it waits for the short request. */
  async function sent(body) {
    busy = f.sending; stop = new AbortController(); draw(); save.focus();
    const { signal } = stop, asking = new URLSearchParams({ id: upload, client: of?.client ?? body.client, mini: chosen.small.size });
    const sending = () => send("subida?" + asking, new Blob([chosen.small, chosen.large]), { late: UPLOAD, signal });
    let { status } = await sending();
    if (status === 401) ({ status } = await sending());
    busy = ""; stop = null;
    if (signal.aborted) { box.close(); return false; }
    arrived = status === 201;
    if (!arrived) draw({ 0: t.failed, 400: f.cut, 403: f.refused, 404: f.refused, 408: f.slow, 413: f.heavy, 422: f.invalid, 507: f.noRoom }[status] ?? f.slow);
    return arrived;
  }
  /** `said`: what came of it. Without it, somebody else was before, and the piece says which version is there. */
  function finish(said) {
    unsure = false;
    box.close();
    if (item !== id) { history.pushState(null, "", address({ item: id })); ({ item } = placeOf()); }
    clear();
    load(() => { opened(); return said?.() ?? bad(f.ahead(piece?.n ?? n)); });
  }
  const box = dialog(title, el("form", { id: "cam-new", class: "ok-dialog-b", novalidate: true, onsubmit: submit }, request, fields, wrong), el("div", { class: "ok-dialog-f" }, leave, save), { look: "is-form", leave: () => !busy });
  box.addEventListener("close", () => { URL.revokeObjectURL(preview); if (unsure) load(); });
  draw();
}

// ── Reading, and reading again ───────────────────────────────────────────────
/** Nobody can have pieces yet: what is missing, and what this person can do about it. `mine`: the turn of the answer that says so. */
async function sayGap(of, mine) {
  const words = t.waiting[of];
  // What was there goes now, and not when the next answer comes.
  if (gap?.of !== of) gap = { of, title: words.title };
  phase = "waiting";
  draw();
  // Whoever administers registers the clients, but only an owner gives themselves a permission. If it is not known, neither.
  const { user } = await read("/auth/session").catch(() => ({ user: {} })), can = (of === "company" ? user.can_manage_roles : user.is_owner) === true;
  if (mine !== turn) return;
  const to = (people) => words.others(people.length ? new Intl.ListFormat("es", { type: "disjunction" }).format(people.length > 3 ? [...people.slice(0, 3), t.another_] : people) : t.anyone);
  const say = (about) => { gap = { of, title: words.title, about, way: can ? { href: words.href, go: words.go } : null }; draw(); };
  say(can ? words.own : to([]));
  // The names are only a help: without them, the sentence is already there. Nobody asks themselves.
  if (!can && user.display_name) read("/api/bff/v1/administrators").then(({ administrators }) => { if (mine === turn) say(to(administrators.map(({ name }) => name).filter((name) => name !== user.display_name))); }).catch(() => {});
}
/** Each name and each photo is asked for once. Without them it says «otra persona», and nothing waits long for it. */
async function named(ids) {
  const wanted = [...new Set(ids)].filter((id) => id && !who.has(id)), asking = [];
  for (let from = 0; from < wanted.length; from += MANY) {
    const some = wanted.slice(from, from + MANY);
    asking.push(read("/api/bff/v1/people?ids=" + some.join(), NAMES).then(({ people }) => { for (const id of some) { const { name = "", photo = null } = people.find((one) => one.id === id) ?? {}; who.set(id, { id, name, photo }); } }).catch(() => {}));
  }
  await Promise.all(asking);
}
const withNames = async (one) => { await named(one.versions.flatMap(({ by, decision }) => [by, decision?.by])); return one; };
/**
 * The list says what is theirs now, so the one that arrives is always the one on screen. Without the names (`null`) or without the
 * open piece (`failed`) it counts the same.
 */
async function readAll() {
  const asking = new URLSearchParams({ ...(client && { client }), aprobadas: approved }), here = item;
  const [everything, mine, open] = await Promise.all([read(API + "lista?" + asking).then(async (body) => { await named([body.me, ...(body.items ?? []).flatMap(({ by, decision }) => [by, decision?.by])]); return body; }),
    read("/api/bff/v1/my-clients").then((body) => new Map(body.clients.map((one) => [one.id, one])), () => null),
    here ? read(API + "pieza?item=" + encodeURIComponent(here)).then(withNames).then((piece) => ({ piece }), ({ status }) => (status === 404 ? { piece: null } : { failed: true })) : {}]);
  if (everything.nobody || everything.alone?.length) administers ??= (await read("/auth/session").catch(() => null))?.user?.can_manage_roles ?? null;
  return { list: everything, clients: mine, ...open, here };
}
function adopt(answer) {
  ({ list } = answer);
  // A small picture that did not come is asked for again.
  for (const [id, data] of small) if (!data) small.delete(id);
  [old, nameless, lost] = [false, answer.clients === null, answer.failed === true];
  // The ones that were known, of the clients that are still there.
  clients = answer.clients ?? new Map([...clients].filter(([id]) => list.uploads?.includes(id) || list.items.some((one) => one.client === id)));
  if (!lost) ({ piece } = answer);
  // The one that was there stays only if the list that has just arrived has it.
  else if (piece && !list.items.some(({ id }) => id === piece.id)) piece = undefined;
  if (item && !list.waiting && !series.includes(item)) series = groupsOf(list.items).find(({ items }) => items.some(({ id }) => id === item))?.items.map(({ id }) => id) ?? [item];
  if (!piece) return;
  // Whoever had this one open goes on seeing the version they had in front.
  if (shown === null) { shown = last = piece.n; writes(); writing = Boolean(field.value) && piece.can.decide && !going(piece.id); }
  if (!piece.can.decide) writing = false;
}
/** Refused is not a failure: what is there is no longer theirs to see. */
const refusedBy = ({ status }) => status >= 400 && status < 500 && status !== 429;
/** `say`: what is said once it is read, from how it is then. `unread`: what is said beside what was there if it cannot be read. */
async function load(say = null, unread = null) {
  const mine = ++turn, here = item;
  host.setAttribute("aria-busy", "true");
  try {
    const answer = await readAll();
    if (mine !== turn) return;
    const first = piece === undefined && here !== null;
    adopt(answer);
    reload = null;
    if (lost && unread) note = unread();
    else if (say) { note = say() ?? null; if (piece && note?.look === "is-good") shown = last = piece.n; }
    if (list.waiting) await sayGap(list.waiting, mine);
    else {
      phase = "ready"; gap = null;
      draw();
      if (first && [document.body, layer].includes(document.activeElement)) opened();
    }
  } catch (error) {
    if (mine !== turn) return;
    if (unread && piece && !refusedBy(error)) note = unread();
    else { reload = () => load(say, unread); phase = "unread"; }
    draw();
  }
  if (mine === turn) host.removeAttribute("aria-busy");
}
/**
 * What is on screen grows old while others work: it is read again when somebody comes back to it, and every minute in front of
 * them. Nothing moves if nothing has changed.
 */
async function refresh() {
  const busy = () => document.hidden || decisions.of(item)?.kind === "sending" || document.querySelector("dialog[open]:not(.cam-layer)") || host.hasAttribute("aria-busy");
  if (busy()) return;
  if (reload) return reload();
  const mine = ++turn, all = () => JSON.stringify([list, [...clients], old, nameless, lost, piece ?? null]), one = () => JSON.stringify([lost && !piece, piece ?? null, piece ? nameOf(piece.client) : ""]), before = [all(), one()], waited = list.waiting;
  let answer;
  try { answer = await readAll(); } catch (error) {
    if (mine !== turn || busy()) return;
    // The portal says why when the page is opened again.
    if (refusedBy(error)) { host.setAttribute("aria-busy", "true"); phase = "loading"; draw(); return location.reload(); }
    old = true;
    return draw();
  }
  if (mine !== turn || busy() || answer.here !== item) return;
  adopt(answer);
  if (all() === before[0]) return;
  if (list.waiting) return sayGap(list.waiting, mine);
  if (waited) return load();
  // What was said of it is no longer so.
  if (one() !== before[1]) note = null;
  draw();
}

// ── The keyboard, and the one of a phone ─────────────────────────────────────
const pass = (step) => { const from = series.indexOf(item); if (series.length > 1) go({ item: series[(from + step + series.length) % series.length] }, { instead: true }); };
layer.className = "ok-layer ok-work cam-layer";
layer.setAttribute("aria-labelledby", "cam-title");
layer.addEventListener("click", (event) => { if (event.target === layer && !resting(event)) close(); });
layer.addEventListener("cancel", (event) => { if (event.target !== layer) return; event.preventDefault(); writing ? write(false) : taking ? take(false) : close(); });
layer.addEventListener("keydown", (event) => {
  // A key that is not for the page behind.
  event.stopPropagation();
  if (event.target === field && event.key === "Enter" && !event.shiftKey && !event.isComposing && !coarse.matches) { event.preventDefault(); if (!event.repeat && shown === piece?.n) decide("changes"); return; }
  if (event.target === field) return;
  if (event.key.toLowerCase() === "z" && (event.ctrlKey || event.metaKey) && decisions.held()) { event.preventDefault(); return undo(); }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === "ArrowRight") pass(1);
  if (event.key === "ArrowLeft") pass(-1);
  // Held, the one before is seen in the same place.
  if (event.key === " " && !both.matches && piece?.versions.length > 1 && !event.target.closest("button, a")) { event.preventDefault(); if (!peek) { peek = true; draw(); } }
});
layer.addEventListener("keyup", (event) => { if (event.key === " " && peek) { peek = false; draw(); } });
both.addEventListener("change", () => draw());
// It covers what is at the bottom and does not make the page shorter: while it is open, what is over the page ends where it begins.
const seen = globalThis.visualViewport;
seen?.addEventListener("resize", () => {
  const open = seen.scale < 1.05 && document.documentElement.clientHeight - seen.height > 120;
  layer.toggleAttribute("data-keyboard", open);
  open ? layer.style.setProperty("--seen", seen.height + "px") : layer.style.removeProperty("--seen");
});

host.append(root);
history.scrollRestoration = "manual";
draw();
load();
addEventListener("popstate", enter);
document.addEventListener("visibilitychange", refresh);
for (const again of ["focus", "pageshow", "online"]) addEventListener(again, refresh);
document.addEventListener("oiksys:session-ended", () => { for (const { img } of pictures.values()) URL.revokeObjectURL(img.src); pictures.clear(); small.clear(); who.clear(); field.value = ""; layer.close(); layer.remove(); });
setInterval(refresh, EVERY);
