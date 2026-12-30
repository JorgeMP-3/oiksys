// Campañas in the browser: the pieces of each client, and one of them with its picture, what was said of it and what can be done.
// The names of the clients and of the people come from the portal, for the ones this person sees there; the server of this
// application only keeps their identifiers. Nobody approves here what they have not seen: «Aprobar» waits for the picture of that version.
import { ask } from "/_frame/v1/session.js";
import { readPicture } from "/campanas/picture.js";
import t from "/campanas/es.mjs";

const API = "/api/campanas/v1/", host = document.querySelector(".cam");
const LATE = 15_000, UPLOAD = 65_000, LIMIT = 30_000, NAMES = 3000, AGAIN = 1000, EVERY = 60_000, STEP = 30, HELD = 12;
const placeOf = () => { const asked = new URLSearchParams(location.search); return { item: asked.get("item"), client: asked.get("client") ?? "" }; };

let { item, client } = placeOf(), approved = STEP;
// What was read: the list, the names of the clients and the open piece; `null` in `piece`, it is not theirs or does not exist.
let list = null, names = new Map(), piece, csrf = null, turn = 0, reload = null;
// What could not be read the last time: anything at all, the names of the clients, or the open piece.
let old = false, nameless = false, lost = false;
// Whether this person gives permissions. It is asked only when there is nobody else to approve; `null`, it is not known.
let administers = null;
// The names of the people of the open piece, by their identifier. Empty, nobody may say it: a guest, or a portal of before.
const who = new Map();
// What this person is looking at: `shown`, the version in front; `last`, the one that was the last when they opened it.
let shown = null, last = null, writing = false, sending = false, note = null, asked = null, listAt = 0;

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
/**
 * What came of a change: its status and, if it is refused, its code. 0, it never left. `null`: no answer came, or not one of
 * Campañas, and nobody knows whether it was saved.
 */
async function send(path, body, { late = LATE, signal } = {}) {
  const kept = csrf !== null, whole = body instanceof Blob;
  try { csrf ??= (await read("/auth/session")).csrf_token; } catch { return { status: 0 }; }
  const stop = new AbortController(), time = setTimeout(() => stop.abort(), late);
  signal?.addEventListener("abort", () => stop.abort(), { once: true });
  try {
    const response = await ask(API + path, { method: "POST", headers: { "content-type": whole ? "application/octet-stream" : "application/json", "x-csrf-token": csrf }, body: whole ? body : JSON.stringify(body), signal: stop.signal });
    if ([401, 403].includes(response.status)) csrf = null;
    const answer = await response.json().catch(() => null), code = answer?.error?.code;
    // Whoever has signed in again in another tab has another token.
    if (response.status === 403 && kept && !code) return send(path, body, { late, signal });
    return { status: response.status < 500 || response.status === 507 ? response.status : null, code, ...(response.ok ? { answer } : {}) };
  } catch { return { status: null }; } finally { clearTimeout(time); }
}
/** Asked again once by itself when nobody knows: each change has a name, and is not made twice. */
async function sendTwice(path, body) {
  const first = await send(path, body);
  if (first.status !== null && first.status !== 401) return first;
  await pause(AGAIN);
  return send(path, body);
}

// ── Pictures ─────────────────────────────────────────────────────────────────
// Nothing of what the server answers stays in the browser, so each one is asked for once and kept while the page is open.
const pictures = new Map(), small = new Map();
function pictureOf({ picture: id, width, height, n }) {
  if (pictures.has(id)) return pictures.get(id);
  const one = { img: el("img", { alt: t.picture(piece.name, n), width, height }), ready: false, failed: false };
  pictures.set(id, one);
  for (const old of pictures.keys()) { if (pictures.size <= HELD) break; if (old !== id) { URL.revokeObjectURL(pictures.get(old).img.src); pictures.delete(old); } }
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
    // Whoever is writing keeps their field, and their keyboard, as it was.
    const version = piece?.versions.find(({ picture }) => picture === id);
    if (version && writing) pieceArea.querySelector(`.cam-shot[data-picture="${id}"]`)?.replaceWith(figureOf(version));
    else if (version) drawPiece();
  })();
  return one;
}
const thumb = (id) => el("img", { class: "cam-thumb", alt: "", "data-small": id, src: small.get(id) });
/** The small ones that are on the page and not here yet, all together. Without them the list is the same, with their place empty. */
async function fillThumbs() {
  const wanted = [...new Set([...host.querySelectorAll("img[data-small]:not([src])")].map((img) => img.dataset.small))];
  for (let from = 0; from < wanted.length; from += STEP) {
    const got = await read(API + "miniaturas?v=" + wanted.slice(from, from + STEP).join(","), 2 * LIMIT).catch(() => ({}));
    for (const [id, data] of Object.entries(got)) small.set(id, "data:image/jpeg;base64," + data);
    for (const img of host.querySelectorAll("img[data-small]:not([src])")) if (small.has(img.dataset.small)) img.src = small.get(img.dataset.small);
  }
}

// ── What is half written ─────────────────────────────────────────────────────
// It waits in this tab under the name of whoever writes it, where the frame forgets it when somebody else comes in.
const draftKey = () => `ok:draft:${list.me}:campaigns:${item}`;
const draft = { get: () => { try { return sessionStorage.getItem(draftKey()) ?? ""; } catch { return ""; } }, set: (text) => { try { text ? sessionStorage.setItem(draftKey(), text) : sessionStorage.removeItem(draftKey()); } catch { /* private mode: it lasts while the page does */ } } };
const field = el("textarea", { class: "ok-input", rows: 4, maxlength: 2000, id: "cam-what", oninput: () => draft.set(field.value) });

// ── Days and moments ─────────────────────────────────────────────────────────
const at = (day) => new Date(day + "T12:00:00Z"), written = (day, more) => at(day).toLocaleDateString("es-ES", { timeZone: "UTC", day: "numeric", month: "short", ...(day.slice(0, 4) !== list.today.slice(0, 4) && { year: "numeric" }), ...more });
const move = (day, n) => new Date(+at(day) + n * 86400_000).toISOString().slice(0, 10);
function dueOf({ due, state }) {
  if (!due) return "";
  if (due === list.today) return t.due.today;
  return due === move(list.today, 1) ? t.due.tomorrow : due < list.today && state !== "approved" ? t.due.late(written(due)) : t.due.day(written(due));
}
const isLate = ({ due, state }) => Boolean(due) && due < list.today && state !== "approved";
function moment(time) {
  const when = new Date(time), dayOf = (date) => date.toLocaleDateString("sv"), clock = when.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }), yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (dayOf(when) === dayOf(new Date())) return t.moment.today(clock);
  return dayOf(when) === dayOf(yesterday) ? t.moment.yesterday(clock) : t.moment.day(when.toLocaleDateString("es-ES", { day: "numeric", month: "short", ...(when.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }), clock);
}

// ── The page ─────────────────────────────────────────────────────────────────
const top = el("div", { class: "ok-ph" }), listArea = el("section", { class: "cam-list", "aria-label": t.title }), pieceArea = el("article", { class: "cam-piece", "aria-labelledby": "cam-title" });
const split = el("div", { class: "cam-split" }, listArea, pieceArea), says = el("p", { class: "ok-alert is-warn cam-says", role: "status", hidden: true });
const address = (more) => { const next = String(new URLSearchParams(Object.entries({ item, client, ...more }).filter(([, value]) => value))); return "/campanas/" + (next && "?" + next); };
/** Follows a link of this page without loading it again, unless whoever presses wants another tab. */
const follow = (more) => (event) => { if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); go(more); };
function go(more) {
  if (item === null) listAt = scrollY;
  history.pushState(null, "", address(more));
  enter();
}
/** What the address says, with nothing left of what was in front. */
function enter() {
  const before = item;
  ({ item, client } = placeOf());
  if (item !== before) clear();
  if (list && !list.waiting) { drawList(); drawPiece(); if (item !== before) item ? opened() : back(before); }
  load();
}
function clear() { piece = undefined; lost = false; shown = last = null; writing = false; note = null; asked = null; }
const opened = () => { scrollTo(0, 0); pieceArea.querySelector("#cam-title")?.focus({ preventScroll: true }); };
const back = (id) => { scrollTo(0, listAt); listArea.querySelector(`[data-id="${CSS.escape(id ?? "")}"] a`)?.focus({ preventScroll: true }); };

const uploadable = () => list.uploads.filter((id) => names.has(id)).sort((a, b) => names.get(a).localeCompare(names.get(b), "es"));
const nameOf = (id) => names.get(id) ?? t.hidden;
function drawTop() {
  top.replaceChildren(el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title)), ...(list && !list.waiting && uploadable().length ? [button(t.upload, () => uploading(), "is-primary")] : []));
}
const alone = (id) => list.alone?.includes(id) === true;
/** What can be done when nobody else approves: whoever gives permissions has the way there, and the rest know who does. */
const giving = () => (administers ? el("a", { href: "/equipo/" }, t.give) : t.given);
/** What could not be read, over the list and over the piece: what is on screen may no longer be so. */
function drawSays() { says.textContent = [old || (lost && piece) ? t.old : "", nameless ? t.nameless : ""].filter(Boolean).join(" "); says.hidden = !says.textContent; }
function rowOf(one) {
  const line = one.state === "changes" && one.decision ? one.decision.text : one.state === "approved" ? one.file : t.version(one.n);
  return el("li", { "data-id": one.id }, el("a", { class: "cam-row", href: address({ item: one.id }), "aria-current": one.id === item ? "true" : null, onclick: follow({ item: one.id }) }, thumb(one.picture),
    el("span", { class: "cam-row-text" }, el("b", {}, one.name), el("span", {}, nameOf(one.client)), el("span", { class: "cam-row-line" }, el("span", { class: isLate(one) ? "is-late" : null }, dueOf(one)), el("span", {}, line)))));
}
function drawList() {
  const everyone = [...names].sort(([, a], [, b]) => a.localeCompare(b, "es")), groups = ["review", "changes", "approved"].map((state) => [state, list.items.filter((one) => one.state === state)]).filter(([, rows]) => rows.length);
  const filter = names.size > 1 || client ? el("label", { class: "cam-filter" }, el("span", { class: "ok-sr" }, t.client), el("span", { class: "ok-select" }, el("select", { onchange: (event) => go({ client: event.target.value, item: null }) },
    el("option", { value: "" }, t.everybody), ...everyone.map(([id, name]) => el("option", { value: id, selected: id === client }, name))))) : null;
  const empty = groups.length ? null : el("div", { class: "ok-state" }, el("b", {}, client ? t.none.filtered : t.none.title), client ? null : !uploadable().length ? el("p", {}, t.none.look) : uploadable().every(alone) ? el("p", {}, t.none.alone, " ", giving()) : el("p", {}, t.none.upload));
  listArea.replaceChildren(...[filter, empty, ...groups.map(([state, rows]) => el("section", {}, el("h2", {}, t.groups[state], " ", el("span", {}, String(rows.length + (state === "approved" ? list.more : 0)))), el("ul", {}, ...rows.map(rowOf)))),
    list.more ? button(t.more, () => { approved += STEP; load(); }, "is-quiet") : null].filter(Boolean));
  fillThumbs();
}

/** Which one is good, or what has to be changed: the first thing whoever opens a piece wants to know. */
function stateOf() {
  const { state, good, decision, n, own, can } = piece, file = (name) => el("strong", { class: "cam-file" }, name);
  if (state === "approved") return el("div", { class: "ok-alert is-good" }, el("div", {}, el("b", {}, t.good(n)), file(piece.file), el("p", {}, t.approvedBy(decision.own, who.get(decision.by), moment(decision.at)))));
  const still = (text) => el("div", { class: "ok-alert" }, el("div", {}, el("b", {}, text), file(good.file)));
  if (state === "changes") return [el("blockquote", { class: "cam-said" }, el("footer", {}, t.askedBy(n, decision.own, who.get(decision.by), moment(decision.at))), el("p", {}, decision.text)), good ? still(t.stillChanges(n, good.n)) : null];
  return [good ? still(t.still(n, good.n)) : null, own && alone(piece.client) ? el("p", { class: "cam-quiet" }, t.alone, " ", giving()) : own || !can.decide ? el("p", { class: "cam-quiet" }, own ? t.notMine : t.waits) : null];
}
/** `newer`: it arrived while this person was looking at the one before, which does not change under their eyes. */
function noticeOf(version) {
  if (version.n === piece.n) return null;
  const newer = version.n === last && piece.n > last;
  return el("div", { class: "ok-alert " + (newer ? "is-warn" : ""), role: "status" }, el("span", {}, newer ? t.newer(piece.n) : t.seeing(version.n, piece.n)), button(t.see(piece.n), () => { shown = last = piece.n; note = null; drawPiece(); opened(); }, "is-sm"));
}
const look = (n) => { shown = n; note = null; drawPiece(); opened(); };
function figureOf(version) {
  const one = pictureOf(version), figure = el("figure", { class: "cam-shot", "data-picture": version.picture });
  if (one.ready) figure.append(one.img, el("figcaption", {}, button(t.larger, () => larger(one.img.src, version), "is-sm is-quiet")));
  else if (one.failed) figure.append(el("div", { class: "ok-alert is-warn", role: "alert" }, el("span", {}, piece.can.decide ? t.pictureFailed : t.pictureLost), button(t.retry, () => { pictures.delete(version.picture); drawPiece(); }, "is-sm")));
  else { const room = el("p", { class: "cam-wait", role: "status" }, t.pictureLoading); Object.assign(room.style, { aspectRatio: `${version.width} / ${version.height}`, maxWidth: version.width + "px" }); figure.append(room); }
  return figure;
}
function larger(src, { n }) {
  const box = dialog(t.version(n), el("div", { class: "cam-larger-b", tabindex: 0 }, el("img", { src, alt: t.picture(piece.name, n) })), null, { look: "cam-larger" });
  box.firstChild.append(button(t.close, () => box.close(), "is-sm"));
}
function versionsOf() {
  const said = ({ decision: one, n }) => (!one ? (n < piece.n ? t.noDecision : t.state.review) : one.what === "approve" ? t.approvedBy(one.own, who.get(one.by), moment(one.at)) : `${t.askedBy(n, one.own, who.get(one.by), moment(one.at))}:`);
  return el("section", { class: "cam-versions" }, el("h3", {}, t.versions), el("ol", {}, ...piece.versions.map((one) => el("li", { "data-n": one.n, "aria-current": one.n === shown ? "true" : null }, thumb(one.picture),
    el("div", {}, el("b", {}, t.version(one.n)), " ", one.n === piece.good?.n ? el("span", { class: "ok-badge is-good" }, t.good(one.n)) : null, el("dl", {}, el("dt", { class: "ok-sr" }, t.original), el("dd", { class: "cam-file" }, one.file)),
      el("p", {}, t.sentBy(one.own, who.get(one.by), moment(one.at)) + "."), el("p", {}, said(one)), one.decision?.text ? el("p", { class: "cam-words" }, one.decision.text) : null, one.n === shown ? null : button(t.see(one.n), () => look(one.n), "is-sm"))))));
}
/** While somebody writes a change there is no «Aprobar»: only what sends it, and the way out. */
function doOf(version) {
  const inFront = version.n === piece.n, { ready } = pictures.get(version.picture) ?? {};
  if (writing) return [button(t.cancel, () => { writing = false; note = null; drawPiece(); }, "", { disabled: sending }), el("button", { class: "ok-btn is-primary", type: "submit", form: "cam-change", disabled: sending || !inFront }, sending ? t.sending : t.changes)];
  if (piece.can.decide && inFront) return [button(t.changes, () => { writing = true; note = null; field.value = draft.get(); drawPiece(); field.focus(); }, "", { disabled: sending }), button(sending ? t.sending : t.approve, approve, "is-primary", { disabled: sending || !ready })];
  return piece.can.upload && piece.state === "changes" ? [button(t.another(piece.n + 1), () => uploading(piece), "is-primary")] : [];
}
function drawPiece() {
  host.toggleAttribute("data-open", item !== null);
  pieceArea.toggleAttribute("data-writing", writing);
  pieceArea.hidden = item === null;
  for (const row of listArea.querySelectorAll("li[data-id]")) row.dataset.id === item ? row.firstChild.setAttribute("aria-current", "true") : row.firstChild.removeAttribute("aria-current");
  if (item === null) return pieceArea.replaceChildren();
  const way = el("p", { class: "cam-top" }, el("a", { class: "cam-back", href: address({ item: null }), "aria-label": t.back, onclick: follow({ item: null }) }, t.title), el("a", { class: "ok-btn is-sm is-quiet cam-close", href: address({ item: null }), onclick: follow({ item: null }) }, t.close));
  if (!piece && lost) return pieceArea.replaceChildren(way, el("div", { class: "ok-state", role: "alert" }, el("p", { id: "cam-title", tabindex: -1 }, t.unreadOne), button(t.retry, () => load())));
  if (!piece) return pieceArea.replaceChildren(way, piece === null ? el("div", { class: "ok-state" }, el("p", { id: "cam-title", tabindex: -1 }, t.unknown)) : el("p", { class: "ok-loading", role: "status" }, t.loading));
  const version = piece.versions.find(({ n }) => n === shown) ?? piece.versions[0], typing = document.activeElement === field, figure = figureOf(version), does = doOf(version);
  const change = writing ? el("form", { id: "cam-change", class: "cam-form", onsubmit: (event) => { event.preventDefault(); askChanges(); } }, el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, t.what), field), el("p", { class: "ok-hint" }, t.draft)) : null;
  field.readOnly = sending;
  const quiet = piece.can.upload && !writing && piece.state !== "changes" ? el("p", { class: "cam-more" }, button(t.another(piece.n + 1), () => uploading(piece))) : null;
  pieceArea.replaceChildren(...[way, el("h2", { id: "cam-title", tabindex: -1 }, piece.name), el("p", { class: "cam-about" }, el("span", {}, nameOf(piece.client)), el("span", { class: isLate(piece) ? "is-late" : null }, dueOf(piece)), el("span", {}, `${t.version(version.n)}`)),
    note ? el("div", { class: "ok-alert " + note.look, role: "status" }, el("span", {}, note.text), note.again ? button(t.retry, note.again, "is-sm") : null) : null, noticeOf(version), stateOf(),
    change, does.length ? el("div", { class: "cam-do" }, ...does) : null, figure, versionsOf(), quiet].flat().filter(Boolean));
  if (typing && writing) field.focus({ preventScroll: true });
  fillThumbs();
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
function approve() {
  const n = piece.n, version = piece.versions[0];
  const box = dialog(t.sure(n, piece.name), el("div", { class: "ok-dialog-b" }, t.sureAbout(version.file)), el("div", { class: "ok-dialog-f" }, button(t.cancel, () => box.close()), button(t.sureYes(n), () => { box.close(); decide("approve"); }, "is-primary")));
}
function askChanges() {
  if (field.value.trim()) return decide("changes", field.value.trim());
  note = bad(t.empty);
  drawPiece();
  field.focus();
}
async function decide(decision, text = "") {
  if (sending) return;
  const { id, n } = piece;
  // The same press again has the same name. Another text, or another version, is another decision.
  if (asked?.id !== id || asked.n !== n || asked.decision !== decision || asked.text !== text) asked = { id, n, key: crypto.randomUUID(), decision, text };
  sending = true;
  note = null;
  drawPiece();
  const { status, code } = await sendTwice("decision", asked);
  sending = false;
  if (item !== id) return load();
  const done = () => { writing = false; asked = null; draft.set(""); return decision === "approve" ? good(t.approved(n)) : good(t.asked); };
  if (status === 200) return load(done);
  // Nobody knows, or it was too late: what is said is how the piece is now.
  await load(() => {
    const mine = piece?.versions.find((one) => one.n === n)?.decision;
    if (mine?.own && mine.what === decision && mine.text === text) return done();
    const late = !piece || ![409, null].includes(status) ? null : piece.n > n ? t.late.version(piece.n) : mine ? t.late[mine.what === "approve" ? "approved" : "changes"](who.get(mine.by)) : null;
    if (late) { if (piece.n > n && last === n) shown = n; return bad(writing && field.value ? `${late} ${t.late.draft}` : late); }
    if (code === "own_version") return bad(t.notMine);
    return [403, 404].includes(status) ? bad(t.denied) : bad(status === null ? t.unsure : t.failed, () => decide(decision, text));
  }, () => bad(t.unsure, () => decide(decision, text)));
}

// ── Uploading ────────────────────────────────────────────────────────────────
/** A new piece or, with `of`, another version of that one. It is chosen, drawn again and sent; and then a short request makes the version. */
function uploading(of = null) {
  const f = t.form, id = of?.id ?? crypto.randomUUID(), n = of ? of.n + 1 : 1, title = of ? f.next(n, of.name) : f.first;
  let chosen = null, preview = "", upload = crypto.randomUUID(), arrived = false, busy = "", unsure = false, own = "", stop = null;
  const wrong = el("p", { role: "alert", hidden: true }), label = (text, control, hint) => el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, text), control, hint ? el("span", { class: "ok-hint" }, hint) : null);
  const input = el("input", { type: "file", accept: "image/*", name: "image", "aria-label": f.image, onchange: () => choose(input.files[0]) }), shot = el("img", { alt: f.chosen, hidden: true }), pick = el("span", { class: "ok-btn" }, f.pick), drop = matchMedia("(pointer: fine)").matches ? f.drop : "", says = el("small", {}, drop);
  const name = el("input", { class: "ok-input", name: "name", required: true, maxlength: 120, autocomplete: "off", placeholder: f.example });
  const allowed = uploadable(), who = el("select", { name: "client", required: true }, ...(allowed.length > 1 ? [el("option", { value: "" }, f.choose)] : []), ...allowed.map((one) => el("option", { value: one, selected: one === client }, names.get(one))));
  const due = el("input", { class: "ok-input", type: "date", name: "due", required: true, min: list.today, oninput: () => day.toggleAttribute("data-empty", !due.value) }), day = el("span", { class: "cam-day", "data-empty": true }, due, el("span", { "aria-hidden": "true" }, f.day)), file = el("input", { class: "ok-input", name: "file", required: true, maxlength: 160, autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  const fields = el("fieldset", { class: "cam-fields" }, el("div", { class: "cam-pick" }, input, shot, pick, says), ...(of ? [] : [label(f.name, name), label(f.who, el("span", { class: "ok-select" }, who)), label(f.due, day)]), label(f.file, file, f.about));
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
    if (!file.value || file.value === own) file.value = own = picked.name.slice(0, 160);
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
    draw(problem);
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!chosen?.large) { draw(chosen ? f.reading : f.missing); return input.focus(); }
    const body = { id, picture: upload, file: file.value, ...(of ? { after: of.n } : { name: name.value, client: who.value, due: due.value }) };
    // What is kept for a day may have gone, if this was left open: then it is sent once more.
    for (let again = true; ; again = false) {
      if (!arrived && !await sent(body)) return;
      busy = f.saving; draw(); save.focus();
      const { status, code } = await sendTwice(of ? "version" : "pieza", body);
      busy = "";
      if (status === 410 && again) { arrived = false; continue; }
      if (status === 201) return finish(() => good(f.kept(n, alone(of?.client ?? body.client))));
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
  const box = dialog(title, el("form", { id: "cam-new", class: "ok-dialog-b", onsubmit: submit }, fields, wrong), el("div", { class: "ok-dialog-f" }, leave, save), { look: "is-form", leave: () => !busy });
  box.addEventListener("close", () => { URL.revokeObjectURL(preview); if (unsure) load(); });
  draw();
}

// ── Reading, and reading again ───────────────────────────────────────────────
/** Nobody can have pieces yet: what is missing, and what this person can do about it. `mine`: the turn of the answer that says so. */
async function drawWaiting(waiting, mine) {
  const words = t.waiting[waiting], state = (...inside) => el("div", { class: "ok-state", "data-waiting": waiting }, el("b", {}, words.title), ...inside);
  // What was there goes now, and not when the next answer comes.
  if (!host.querySelector(`[data-waiting="${waiting}"]`)) host.replaceChildren(top, state());
  // Whoever administers registers the clients, but only an owner gives themselves a permission. If it is not known, neither.
  const { user } = await read("/auth/session").catch(() => ({ user: {} })), can = (waiting === "company" ? user.can_manage_roles : user.is_owner) === true;
  if (mine !== turn) return;
  const to = (people) => words.others(people.length ? new Intl.ListFormat("es", { type: "disjunction" }).format(people.length > 3 ? [...people.slice(0, 3), t.another_] : people) : t.anyone);
  const about = el("p", {}, can ? words.own : to([]));
  host.replaceChildren(top, state(about, can ? el("a", { class: "ok-btn is-primary", href: words.href }, words.go) : null));
  // The names are only a help: without them, the sentence is already there. Nobody asks themselves.
  if (!can && user.display_name) read("/api/bff/v1/administrators").then(({ administrators }) => { about.textContent = to(administrators.map(({ name }) => name).filter((name) => name !== user.display_name)); }).catch(() => {});
}
/** The piece, once it is known who did each thing in it. Each name is asked for once, and without them it says «otra persona». */
async function withNames(one) {
  const wanted = [...new Set(one.versions.flatMap(({ own, by, decision }) => [own ? null : by, decision && !decision.own ? decision.by : null]))].filter((id) => id && !who.has(id));
  if (wanted.length) await read("/api/bff/v1/people?ids=" + wanted.join(), NAMES).then(({ people }) => { for (const id of wanted) who.set(id, people.find((person) => person.id === id)?.name ?? ""); }).catch(() => {});
  return one;
}
/**
 * The list says what is theirs now, so the one that arrives is always the one on screen. Without the names (`null`) or without the
 * open piece (`failed`) it counts the same.
 */
async function readAll() {
  const asking = new URLSearchParams({ ...(client && { client }), aprobadas: approved }), here = item;
  const [everything, mine, open] = await Promise.all([read(API + "lista?" + asking), read("/api/bff/v1/my-clients").then(({ clients }) => new Map(clients.map(({ id, name }) => [id, name])), () => null),
    here ? read(API + "pieza?item=" + encodeURIComponent(here)).then(withNames).then((piece) => ({ piece }), ({ status }) => (status === 404 ? { piece: null } : { failed: true })) : {}]);
  if (everything.alone?.length) administers ??= (await read("/auth/session").catch(() => null))?.user?.can_manage_roles ?? null;
  return { list: everything, names: mine, ...open, here };
}
function adopt(answer) {
  ({ list } = answer);
  [old, nameless, lost] = [false, answer.names === null, answer.failed === true];
  // The ones that were known, of the clients that are still there.
  names = answer.names ?? new Map([...names].filter(([id]) => list.uploads?.includes(id) || list.items.some((one) => one.client === id)));
  if (!lost) ({ piece } = answer);
  // The one that was there stays only if the list that has just arrived has it.
  else if (piece && !list.items.some(({ id }) => id === piece.id)) piece = undefined;
  if (!piece) return;
  // Whoever had this one open goes on seeing the version they had in front.
  if (shown === null) { shown = last = piece.n; field.value = draft.get(); writing = Boolean(field.value) && piece.can.decide; }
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
    drawTop(); drawSays();
    if (list.waiting) await drawWaiting(list.waiting, mine);
    else {
      if (split.parentNode !== host) host.replaceChildren(top, says, split);
      drawList(); drawPiece();
      if (say && note) pieceArea.querySelector(".ok-alert")?.scrollIntoView({ block: "nearest" });
      else if (first && document.activeElement === document.body) opened();
    }
  } catch (error) {
    if (mine !== turn) return;
    if (unread && piece && !refusedBy(error)) { note = unread(); drawPiece(); }
    else {
      reload = () => load(say, unread);
      host.replaceChildren(top, el("div", { class: "ok-state", role: "alert" }, el("p", {}, t.unread), button(t.retry, reload)));
    }
  }
  if (mine === turn) host.removeAttribute("aria-busy");
}
/**
 * What is on screen grows old while others work: it is read again when somebody comes back to it, and every minute in front of
 * them. Nothing moves if nothing has changed.
 */
async function refresh() {
  const busy = () => document.hidden || sending || document.querySelector("dialog[open]") || host.hasAttribute("aria-busy");
  if (busy()) return;
  if (reload) return reload();
  const mine = ++turn, all = () => JSON.stringify([list, [...names], old, nameless, lost, piece ?? null]), one = () => JSON.stringify([lost && !piece, piece ?? null, piece ? nameOf(piece.client) : ""]), before = [all(), one()], waited = list.waiting;
  let answer;
  try { answer = await readAll(); } catch (error) {
    if (mine !== turn || busy()) return;
    // The portal says why when the page is opened again.
    if (refusedBy(error)) { host.setAttribute("aria-busy", "true"); host.replaceChildren(el("p", { class: "ok-loading", role: "status" }, t.loading)); return location.reload(); }
    old = true;
    return drawSays();
  }
  if (mine !== turn || busy() || answer.here !== item) return;
  adopt(answer);
  if (all() === before[0]) return;
  drawTop(); drawSays();
  if (list.waiting) return drawWaiting(list.waiting, mine);
  if (waited) return load();
  drawList();
  // What was said of it is no longer so.
  if (one() !== before[1]) { note = null; drawPiece(); }
}

// The keyboard of a phone covers what is at the bottom and does not make the page shorter: while it is open, what sends goes over
// the field (page.css). A button that is pressed then would take the focus first, the keyboard would close and the press be lost.
const seen = globalThis.visualViewport;
seen?.addEventListener("resize", () => host.toggleAttribute("data-keyboard", seen.scale < 1.05 && document.documentElement.clientHeight - seen.height > 120));
host.addEventListener("mousedown", (event) => { if (host.hasAttribute("data-keyboard") && event.target.closest(".cam-do button")) event.preventDefault(); });

host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
history.scrollRestoration = "manual";
load();
addEventListener("popstate", enter);
document.addEventListener("visibilitychange", refresh);
for (const again of ["focus", "pageshow", "online"]) addEventListener(again, refresh);
document.addEventListener("oiksys:session-ended", () => { for (const { img } of pictures.values()) URL.revokeObjectURL(img.src); pictures.clear(); small.clear(); who.clear(); field.value = ""; });
setInterval(refresh, EVERY);
