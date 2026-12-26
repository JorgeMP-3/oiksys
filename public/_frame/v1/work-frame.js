// OikSys frame v1 · what every page of the application shares once it is on screen: the person's menu, light and dark,
// the search box, signing out, and not leaving anything of one person for the next. The menu, the name and the title
// are already in the document (src/frame-person.mjs); nothing here draws them again.
import PAGES from "./pages.js";
import { read as get } from "./dom.js";
import { ask, keepPlace, openSession, sending } from "./session.js";
import { signedOut } from "./session-model.js";
import { sender } from "./work-actions.js";
import T from "./es-work.js";

const $ = (selector, from = document) => from.querySelector(selector), $$ = (selector, from = document) => [...from.querySelectorAll(selector)];
/** What the server wrote for this person and this page. An answer of an older server has none: the page then asks. */
export const data = (() => { try { return JSON.parse($("#ok-data")?.textContent ?? "{}"); } catch { return {}; } })();

let asking;
/**
 * Whether the page is still of whoever is signed in. When the session has ended, or it is another person's now, nothing
 * this page had read stays on screen, and the server answers the same address with the sign in or with their own page.
 * A module can say 401 of its own with the session open: then only it fails.
 * @returns {Promise<boolean>}
 */
export const ended = () => theirs().catch(() => false);
// The same, for whoever needs to know that nobody could answer.
const theirs = () => (asking ??= ask("/auth/session", { signal: AbortSignal.timeout(10_000) }).then(async (response) => {
  if (!response.ok) throw new Error(String(response.status));
  if (!another(await response.json())) return (asking = null, false);
  empty();
  return true;
}).catch((error) => { asking = null; throw error; }));
const empty = () => { document.body.replaceChildren(); blank(); };
/** The session ended by itself (session.js says when): the sign-in tells why they are there (entry.js), and the other tabs find out. */
function over() {
  keepPlace();
  try { sessionStorage.setItem("ok:ended", "1"); } catch { /* private mode */ }
  sign(ENDED);
  empty();
}
const another = (session) => Boolean(data.person?.id && session?.user?.id && session.user.id !== data.person.id);
const closed = new Promise(() => {});
// Safari cuts what a page is still reading as soon as a link to another one is pressed, and this one stays on screen until
// the other arrives: that is not a failure to tell. If nobody left after all, it is read again.
const LEAVING = 8_000;
let left = -Infinity;
addEventListener("click", (event) => {
  const link = event.target.closest?.("a[href]");
  if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
  if (link.origin === location.origin && link.pathname + link.search !== location.pathname + location.search) left = performance.now();
});
export const read = (...asked) => get(...asked).catch(async (error) => {
  if (error.status === 401 && await ended()) return closed;
  const wait = left + LEAVING - performance.now();
  if (error.status || wait <= 0) throw error;
  await new Promise((done) => setTimeout(done, wait));
  return read(...asked);
});

// The session, asked once and only when something needs it: a write needs its token.
let asked;
export const session = () => (asked ??= read("/auth/session").then(async (own) => (another(own) && await ended() ? closed : own)).catch((error) => { asked = null; throw error; }));
export const csrf = async () => (await session()).csrf_token;
const write = sender(csrf);
export const send = async (...asked) => { const answer = await write(...asked); return answer.status === 401 && await ended() ? closed : answer; };

/** The last page of this person that was not asking for help: Ayuda says its name with a problem (help.js). */
export const LAST = "last";
const DRAFTS = "ok:draft:", MINE = `${DRAFTS}${data.person?.id ?? ""}:`;
/** What is half written, in this tab until it is sent: of this person only, and gone when they sign out. */
export const drafts = {
  get: (key) => { try { return sessionStorage.getItem(MINE + key); } catch { return null; } },
  set: (key, value) => { try { value ? sessionStorage.setItem(MINE + key, value) : sessionStorage.removeItem(MINE + key); } catch { /* private mode */ } },
};
function forget() { try { for (const key of Object.keys(sessionStorage)) if (key.startsWith(DRAFTS)) sessionStorage.removeItem(key); } catch { /* private mode */ } }

// Who is signed in in this browser, as each page notes it: the others know at once, without asking anybody, also a page
// that nobody is looking at. Empty when they have left, and `null` where the browser keeps nothing.
// A page inside another one is the preview of «Tu empresa», drawn as somebody else: it tells nobody, and who is signed in
// is still who looks.
const WHO = "ok:person", ENDED = "ended", PREVIEW = self !== top;
const whose = () => { try { return localStorage.getItem(WHO) ?? ""; } catch { return null; } };
const sign = (id) => { if (PREVIEW) return; try { localStorage.setItem(WHO, id); } catch { /* private mode: it is asked on coming back */ } };
async function leave(button) {
  button.disabled = true;
  const token = await csrf().catch(() => null);
  const response = await fetch("/auth/logout", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-csrf-token": token ?? "" } }).catch(() => null);
  // The session may still be open: it says so, and the button is there to try again.
  if (!signedOut(response)) { button.disabled = false; button.textContent = T.frame.logoutFailed; return; }
  forget();
  sign("");
  location.assign(PAGES.home);
}

function person(root, signal) {
  const menus = $$("[data-ok-who]", root);
  // The one of Mi perfil comes off from the server: here it already works.
  for (const button of $$("[data-ok-logout]", root)) button.disabled = false;
  const look = document.documentElement.dataset, LOOK = "[data-ok-mode-set], [data-ok-theme-set]", chosen = ({ dataset: { okModeSet: mode, okThemeSet: theme } }) => (theme ? { theme } : { mode });
  const mark = () => { for (const button of $$(LOOK, root)) { const { theme, mode } = chosen(button); button.setAttribute("aria-pressed", String(theme ? theme === look.okTheme : mode === look.okMode)); } };
  document.addEventListener("click", (event) => {
    const set = event.target.closest(LOOK), out = event.target.closest("[data-ok-logout]");
    if (set && root.contains(set)) globalThis.oiksysTheme?.set(chosen(set));
    if (out && root.contains(out)) leave(out);
    for (const menu of menus) if (menu.open && !menu.contains(event.target)) menu.open = false;
  }, { signal });
  document.addEventListener("keydown", (event) => {
    const open = event.key === "Escape" && menus.find((menu) => menu.open);
    if (open) { open.open = false; $("summary", open).focus(); }
  }, { signal });
  document.addEventListener("oiksys:theme", mark, { signal });
  mark();
}

// «/» and Ctrl or ⌘+K open the search, never while the person writes somewhere else.
const typing = (node) => Boolean(node?.isContentEditable) || /^(INPUT|TEXTAREA|SELECT)$/.test(node?.tagName ?? "");
function search(root, source, signal, own) {
  const box = $("[data-ok-search]", root), input = box && $("[data-ok-search-input]", box);
  if (!box || source.search === false) return box?.remove();
  if (/Mac|iPhone|iPad/.test(navigator.platform)) $("[data-ok-search-keys]", box).textContent = "⌘K";
  const open = () => { box.setAttribute("data-open", ""); input.focus(); };
  $("[data-ok-search-open]", box).addEventListener("click", open);
  const start = (event) => import("./search.js").then((module) => module.startSearch(box, { from: event.relatedTarget, own, catalogue: source.catalogue ?? [], sheets: source.guides === true, menu: Promise.resolve({ catalogue: source.catalogue ?? [] }), groups: T.all.groups }), () => input.addEventListener("focus", start, { once: true }));
  input.addEventListener("focus", start, { once: true });
  addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.altKey || (typing(event.target) && event.target !== input)) return;
    if (event.key === "/" ? !event.ctrlKey && !event.metaKey && !typing(event.target) : event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); open(); }
  }, { signal });
}

/**
 * Nothing of one person is left for the next. A page the browser keeps to go back to is kept empty, and asked again
 * when somebody comes back to it. When somebody signs out or another person signs in, the pages that were open are
 * emptied at once: the browser tells them, and each one looks before it is seen, without waiting for the server.
 *
 * Whoever comes back to their own tab sees what they had in front, and what has been taken from them leaves when it is
 * read again. After more than `AWAY` out of sight, nothing of before is seen and the page is loaded again (`reopen`).
 */
const AWAY = 60_000;
export function guard(signal) {
  const id = PREVIEW ? null : data.person?.id, again = () => {
    // Whoever comes back after their session ended by itself finds what they had half written.
    if (whose() !== ENDED) forget();
    blank();
  };
  if (id) sign(id);
  // Where the browser keeps nothing, only the server knows: nothing is seen until it answers.
  const own = id ?? whose(), known = whose() === own;
  addEventListener("pagehide", (event) => { if (event.persisted) document.body.hidden = true; }, { signal });
  addEventListener("pageshow", (event) => { if (event.persisted) blank(); }, { signal });
  addEventListener("storage", (event) => { if (event.key === WHO && (event.newValue ?? "") !== own) again(); }, { signal });
  let since = 0, timer;
  for (const [on, what] of [[globalThis, "focus"], [document, "visibilitychange"]]) on.addEventListener(what, () => {
    clearTimeout(timer);
    // Covered while nobody looks, there is no first image to be late for. A phone stops the clock: it is seen on coming back.
    if (document.hidden) { since ||= Date.now(); timer = setTimeout(cover, AWAY, true); return; }
    if (known && whose() !== own) return again();
    const long = since > 0 && Date.now() - since > AWAY;
    if (!known || long) cover(long);
    since = 0;
    look();
  }, { signal });
  addEventListener("online", () => covered && look(), { signal });
}

// The name of what is open is in the title too. While it may not be seen, what a page writes there is only kept.
let named = "";
const hold = () => { if (document.title !== "OikSys") { named = document.title; document.title = "OikSys"; } }, titles = new MutationObserver(hold);
const untitle = () => { named = document.title; hold(); titles.observe($("title"), { childList: true }); };
/** Nothing of this page is seen again, its title included: the server is asked for the page that goes here now. */
function blank() { turn++; document.body.hidden = true; untitle(); location.reload(); }

let covered = null, turn = 0, whole = false;
/** What the page had read is not seen; its frame is. What was being written stays where it was, and so does the focus. */
function cover(long = false) {
  if (covered) covered.long ||= long;
  if (covered || !$(".ok-stage")) return;
  const note = Object.assign(document.createElement("p"), { className: "ok-covered", textContent: T.loading });
  note.setAttribute("role", "status");
  covered = { note, long, focus: document.activeElement, dialogs: $$("dialog[open]") };
  untitle();
  document.body.setAttribute("data-ok-covered", "");
  (document.querySelector("dialog[open]") ?? document.body).append(note);
}
function uncover() {
  const { note, focus } = covered;
  covered = null;
  note.remove();
  document.body.removeAttribute("data-ok-covered");
  titles.disconnect();
  if (document.title === "OikSys") document.title = named;
  if (focus?.isConnected && document.activeElement === document.body) focus.focus({ preventScroll: true });
}

// What is only on this page and would go with it: what somebody has written in a form, until it is saved or left, and what
// is shown once ([data-ok-once]). A form or a field that keeps in the tab what is written in it says so ([data-ok-kept]).
let wrote = null, waits;
document.addEventListener("input", ({ target }) => { const form = target.closest("form"); if (form && !target.closest("[data-ok-kept]") && target.type !== "search") wrote = { form, sent: false }; });
document.addEventListener("submit", ({ target }) => { if (target === wrote?.form) wrote.sent = true; }, true);
// Sent and without a problem beside it, it has been saved: a form of a panel stays there with what it says.
const unsaved = ({ form, sent }) => form.isConnected && [...form.elements].some(({ value }) => value) && !(sent && !$(".ok-problem, [aria-invalid=true]", form.closest("dialog, .ok-panel") ?? form));
// And the question that saving it has opened.
const held = () => [...new Set([...$$("[data-ok-once]"), ...(wrote && unsaved(wrote) ? [wrote.form] : [])].map((one) => one.closest("dialog") ?? one).concat($$("dialog[open]").filter((one) => !covered.dialogs.includes(one))))];
/**
 * Back after more than a minute: the page is asked for again, whichever it is. So a new page needs nothing for it, each
 * part is there as soon as it has been read, and one that does not answer says it alone. What is held stays by itself on
 * the page, with nothing else of before, until it is saved or left; what is on its way to be saved arrives first.
 */
function reopen() {
  clearTimeout(waits);
  const { note, leave } = covered, own = leave ? [] : held(), alone = own.length > 0;
  if (!alone && !sending()) { spot(); return location.reload(); }
  for (const one of $$("[data-ok-apart]")) if (!own.includes(one)) one.removeAttribute("data-ok-apart");
  for (const one of own) one.setAttribute("data-ok-apart", "");
  if (covered.alone !== alone) {
    covered.alone = alone;
    note.classList.toggle("is-apart", alone);
    note.textContent = alone ? T.frame.apart : T.loading;
    if (alone) note.append(Object.assign(document.createElement("button"), { type: "button", textContent: T.frame.leave, onclick: () => { covered.leave = true; reopen(); } }));
  }
  if (!note.isConnected) document.body.append(note);
  waits = setTimeout(reopen, 500);
}
// Where each part was scrolled to: the page on a phone, and on a computer its work, or the list and what is open beside
// it. Each one comes back there as soon as it is long enough, unless a finger is first.
const SPOT = "ok:spot", parts = () => [document.scrollingElement, $(".ok-stage"), $(".ok-split > .ok-list-area"), $(".ok-split > .ok-panel")];
function spot() { try { sessionStorage.setItem(SPOT, JSON.stringify([location.href, parts().map((one) => one?.scrollTop ?? 0)])); } catch { /* private mode */ } }
function land() {
  let at, left;
  try { [at, left] = JSON.parse(sessionStorage.getItem(SPOT)) ?? []; sessionStorage.removeItem(SPOT); } catch { /* private mode */ }
  if (at !== location.href || !left?.some(Boolean)) return;
  const over = new AbortController(), put = () => {
    parts().forEach((one, i) => { if (left[i] && one && one.scrollHeight - one.clientHeight >= left[i]) { one.scrollTop = left[i]; left[i] = 0; } });
    if (!left.some(Boolean)) over.abort();
  };
  const drawn = new MutationObserver(put), grown = new ResizeObserver(put);
  over.signal.addEventListener("abort", () => { drawn.disconnect(); grown.disconnect(); });
  for (const first of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(first, () => over.abort(), { passive: true, signal: over.signal });
  drawn.observe(document.body, { childList: true, subtree: true });
  grown.observe(document.body);
  // A picture that comes makes its part longer, and nothing else tells it.
  addEventListener("load", put, { capture: true, signal: over.signal });
}

const returns = new Set();
/** Somebody is back: whether it is still theirs, and then what they may see now. Of two at once, the last one counts. */
async function look() {
  const mine = ++turn;
  clearTimeout(waits);
  try {
    if (await (covered ? theirs() : ended()) || mine !== turn) return;
    if (whole && covered?.long) return reopen();
    await Promise.all([...returns].map((tell) => tell()));
    if (covered && mine === turn) uncover();
  } catch {
    if (!covered || mine !== turn) return;
    const retry = Object.assign(document.createElement("button"), { type: "button", textContent: T.retry });
    retry.addEventListener("click", () => { covered.note.textContent = T.loading; look(); });
    covered.alone = null;
    covered.note.replaceChildren(T.frame.unread, retry);
  }
}
/**
 * What a page reads again when somebody comes back to it, so that what was taken from them leaves without waiting for them
 * to do anything. It says when it has ended. After more than a minute nobody is told: the page is loaded again.
 * @param {() => Promise<unknown> | void} tell
 */
export const returned = (tell) => { returns.add(tell); };

// The menu, the catalogue and what the page may ask for are written by the server. When it would write them otherwise now,
// because somebody has changed what this person may open, the page is loaded again: where it was is in its address, and
// what was half written, in the tab. So it is when this page is not for them any more. When the server does not answer, or
// fails, nobody knows, and it stays.
const written = (from) => from.querySelector("#ok-data")?.textContent;
// With the server slow the page comes without the tools or the order of this person, and says so: only alike ones are compared.
const without = (data) => (data ? String(JSON.parse(data).partial ?? "") : "");
async function renew() {
  const answer = await fetch(location.pathname, { credentials: "same-origin", cache: "no-store" }).catch(() => null), taken = [403, 404].includes(answer?.status);
  if (!taken && (!answer?.ok || answer.redirected)) return;
  const text = taken ? "" : await answer.text().catch(() => null), now = written(document);
  if (text === null) return;
  // The page of a guest has none of it.
  const next = written(new DOMParser().parseFromString(text, "text/html"));
  // It does not end: nothing is to be seen again before it is loaded.
  if (next !== now && (!next || without(next) === without(now))) { location.reload(); return closed; }
}

/** The band of the page: the number beside the title, the numbers of the views, the main action and the way back. */
export function band({ onAction, onView, onBack } = {}) {
  const views = $$("[data-ok-view]"), action = $("[data-ok-action]"), back = $("[data-ok-back]"), number = $("[data-ok-count]"), plain = (event) => !(event.metaKey || event.ctrlKey || event.shiftKey || event.button);
  for (const view of views) view.addEventListener("click", (event) => { if (plain(event) && onView) { event.preventDefault(); onView(view.dataset.okView); } });
  action?.addEventListener("click", () => onAction?.(action.dataset.okAction));
  back?.addEventListener("click", (event) => { if (plain(event) && onBack) { event.preventDefault(); onBack(); } });
  return {
    // The page may have been emptied meanwhile, because the session ended: what is still being read finds no band.
    count: (n) => { number.textContent = n == null ? "" : n; },
    view: (id, counts = {}) => { for (const view of views) { view.dataset.okView === id ? view.setAttribute("aria-current", "true") : view.removeAttribute("aria-current"); $("[data-ok-view-count]", view).textContent = counts[view.dataset.okView] || ""; } },
    offer: (on) => { if (action) action.hidden = !on; },
    /** A page is open over the list: where there is no room for both, the band shows the way back (work.css). */
    open: (on) => { if (back) back.hidden = !on; document.body.toggleAttribute("data-ok-open", on); },
  };
}

// The keyboard of a phone covers the page and does not make it shorter, so what is at the bottom stays under it, and what
// is at the top can be dragged out of sight. While it is open the document says which part is seen, for work.css.
const KEYBOARD = 120;
// On its side it leaves less than two buttons: from 72 to 76 px in Safari on an iPhone 17, which says 62, or 34 when it has
// just been turned, and 126 in the installed application.
const LOW = 160;
function keyboard(signal) {
  const seen = globalThis.visualViewport, root = document.documentElement;
  if (!seen) return;
  let height = 0, side = false, late;
  const FIELDS = "input, select, textarea", isSide = () => root.dataset.okKeyboard === "low";
  /** While the keyboard comes up, Safari moves the form by itself or forgets where it was put, and says nothing: it is put
      there again once, unless a finger has moved it meanwhile. */
  const twice = (field, form, put) => {
    const on = isSide();
    clearTimeout(late);
    put();
    late = setTimeout(() => { if (document.activeElement === field && isSide() === on) put(); }, 500);
    form.addEventListener("touchmove", () => clearTimeout(late), { once: true, passive: true, signal });
  };
  /** On its side: a field, in the first line of its form. work.css has it there, unless it is inside a group. It is measured
      against the form, because Safari moves what is seen and says so later. A field of the page is left to Safari. */
  const bring = (field) => {
    const form = field.matches(FIELDS) && field.closest(".ok-writes, .ok-writes-in");
    if (form) twice(field, form, () => { form.scrollTop += field.getBoundingClientRect().top - form.getBoundingClientRect().top - (parseFloat(getComputedStyle(form).scrollPaddingTop) || 0); });
  };
  /** Upright: the form from its beginning, or as little further as shows the field. */
  const settle = (field, form) => twice(field, form, () => { form.scrollTop = 0; field.scrollIntoView({ block: "nearest" }); });
  const tell = () => {
    // Brought closer with two fingers, less is seen as well: there the browser moves the page by itself.
    const open = seen.scale < 1.05 && root.clientHeight - seen.height > KEYBOARD, field = document.activeElement === document.body ? null : document.activeElement;
    // What is searched for has its own place, with the results under it.
    const low = open && seen.height < LOW && !field?.closest(".ok-search-box");
    open ? root.setAttribute("data-ok-keyboard", low ? "low" : "") : root.removeAttribute("data-ok-keyboard");
    for (const [name, value] of [["--ok-seen", seen.height], ["--ok-seen-top", Math.max(0, seen.offsetTop)]]) open ? root.style.setProperty(name, `${value}px`) : root.style.removeProperty(name);
    const changes = open && seen.height !== height, opens = open && (!height || side), was = side;
    height = open ? seen.height : 0;
    side = low;
    // It opens, or the phone is turned with it open. After that, the finger decides what is seen.
    if (changes) clearTimeout(late);
    if (changes && low && field) bring(field);
    else if (changes && field?.closest(".ok-writes")) opens ? settle(field, field.closest(".ok-writes")) : field.scrollIntoView({ block: "nearest" });
    // Back in its place in the page, which has not moved with it.
    if (was && !low) document.querySelector(".ok-writes-in")?.scrollIntoView({ block: "center" });
  };
  for (const change of ["resize", "scroll"]) seen.addEventListener(change, tell, { signal });
  addEventListener("focusin", ({ target }) => { if (!root.hasAttribute("data-ok-keyboard")) return; tell(); if (isSide()) bring(target); }, { signal });
  // A button that is pressed takes the focus from the field before it is told so: the keyboard closes, on its side the
  // whole form moves, and the press falls outside the button. So the field keeps the focus until the press has arrived.
  const pressed = ({ target }) => isSide() && target.closest?.(":is(.ok-writes, .ok-writes-in) button");
  addEventListener("mousedown", (event) => { if (pressed(event)) event.preventDefault(); }, { signal });
  addEventListener("click", (event) => { if (pressed(event)) document.activeElement?.blur(); }, { signal, capture: true });
  // The filter of a list has already filtered: there its key only puts the keyboard away.
  addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing && !event.defaultPrevented && root.hasAttribute("data-ok-keyboard") && event.target.matches?.('input[type="search"]')) { event.preventDefault(); event.target.blur(); }
  }, { signal });
}

// On a phone an offline navigation can leave the page in place without any feedback.
// Keep the current work visible and explain what the menu needs, including in a module.
function menuConnection(root, signal) {
  let notice, timer;
  const clear = () => { clearTimeout(timer); notice?.remove(); };
  root.addEventListener("click", event => {
    if (navigator.onLine !== false || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!event.target.closest(".ok-menu a[href], .ok-bar a[href], .ok-all-group a[href], a.ok-brand[href], .ok-who a[href]")) return;
    event.preventDefault();
    clear();
    notice = Object.assign(document.createElement("div"), { className: "ok-done-place", role: "alert" });
    notice.append(Object.assign(document.createElement("p"), { className: "ok-done", textContent: T.frame.offline }));
    (root === document ? document.body : root).append(notice);
    timer = setTimeout(clear, 6000);
  }, { signal });
  addEventListener("online", clear, { signal });
  signal?.addEventListener("abort", clear, { once: true });
}

// A module is another application behind the same proxy: when it does not answer (a 5xx, no network or more than five
// seconds) its entry says so. A 401 or a 403 is not being down. Each one is asked once on each page.
function health(root) {
  for (const path of new Set($$("[data-ok-health]", root).map((link) => link.dataset.okHealth))) fetch(path, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(5_000) }).then((response) => response.status >= 500, () => true).then((down) => {
    if (down) for (const link of $$("[data-ok-health]", root)) if (link.dataset.okHealth === path) link.append(Object.assign(document.createElement("small"), { textContent: T.frame.entryDown }));
  });
}

/** @param {{ own?: () => { title: string, url: string, context: string }[] }} [o]  what this page has in its own list, for the search box */
// A module brings the same menu and search catalogue after its document, through the bridge.
export function startFrame({ root = document, source = data, signal, own } = {}) {
  openSession(over);
  if (!PREVIEW && ![PAGES.guias, PAGES.all].includes(location.pathname)) drafts.set(LAST, location.pathname);
  person(root, signal);
  search(root, source, signal, own);
  // A tool in its box keeps its own work: there only the frame is read again.
  whole = root === document && !document.documentElement.hasAttribute("data-ok-frame");
  if (whole) land();
  if (root === document) { guard(signal); returned(renew); keyboard(signal); }
  menuConnection(root, signal);
  health(root);
}
export { PAGES, T };
