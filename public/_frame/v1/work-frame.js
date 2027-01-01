// OikSys frame v1 · what every page of the application shares once it is on screen: the person's menu, light and dark,
// the search box, signing out, and not leaving anything of one person for the next. The menu, the name and the title
// are already in the document (src/frame-person.mjs); nothing here draws them again.
import { onePress } from "./twice.js";
import PAGES from "./pages.js";
import { read as get } from "./dom.js";
import { ask, clearBadge, draftsOf, forget, keepPlace, openSession } from "./session.js";
import { signedOut } from "./session-model.js";
import { sender } from "./work-actions.js";
import { opensSearch } from "./search-open.js";
import { todayParts } from "./work-dates.js";
import T from "./es-work.js";

const $ = (selector, from = document) => from.querySelector(selector), $$ = (selector) => [...document.querySelectorAll(selector)];
const dataOf = (from) => { try { return JSON.parse($("#ok-data", from)?.textContent ?? "{}"); } catch { return {}; } };
/** What the server wrote for this person and this page. An answer of an older server has none: the page then asks. */
export const data = dataOf(document);
/** On a page of a module it comes afterwards, with its frame (mount.js), and again when the menu of this person changes. */
export function adopt(page) {
  const next = $("#ok-data", page), old = $("#ok-data");
  for (const key of Object.keys(data)) delete data[key];
  Object.assign(data, dataOf(page));
  old ? old.replaceWith(next) : document.body.append(next);
}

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
// What is on its way: whoever loads the page again after a question lets it arrive (`wait`).
const going = new Set();
const noted = (doing) => { const over = () => going.delete(doing); going.add(doing); doing.then(over, over); return doing; };
// Mi perfil and the first Inicio already ask for the connections, and any other page when its menu is opened. An empty activity log alone would tell us nothing.
let connections = 0;
async function markAgent(answer) {
  const turn = ++connections;
  const body = await answer.catch(() => null);
  if (!body || turn !== connections) return;
  const model = await import("./agents-model.js").catch(() => null);
  if (!model) return;
  const view = model.agentsView({ status: 200, body });
  if (turn !== connections || view.kind !== "ready") return;
  for (const menu of $$(".ok-agent-menu")) {
    menu.toggleAttribute("data-ok-unconnected", !view.connected.length);
    const link = $(".ok-who-menu a", menu);
    if (link) link.textContent = !view.connected.length && view.may ? T.frame.agentConnect : T.frame.agentMore;
  }
}
function reading(...asked) {
  const answer = noted(get(...asked));
  if (asked[0] === "/api/bff/v1/agents") markAgent(answer);
  return answer;
}
export const read = (...asked) => reading(...asked).catch(async (error) => {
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
export const send = async (...asked) => { const answer = await noted(write(...asked)); return answer.status === 401 && await ended() ? closed : answer; };

const mine = (key) => draftsOf(data.person?.id ?? "") + key;
/** The last page of this person that was not asking for help: Ayuda says its name with a problem (help.js). */
export const LAST = "last";
/** What is half written, in this tab until it is sent: of this person only, and gone when they sign out. */
export const drafts = {
  get: (key) => { try { return sessionStorage.getItem(mine(key)); } catch { return null; } },
  set: (key, value) => { try { value ? sessionStorage.setItem(mine(key), value) : sessionStorage.removeItem(mine(key)); } catch { /* private mode */ } },
};

// Who is signed in in this browser, as each page notes it: the others know at once, without asking anybody, also a page
// that nobody is looking at. Empty when they have left, and `null` where the browser keeps nothing.
const WHO = "ok:person", ENDED = "ended";
const whose = () => { try { return localStorage.getItem(WHO) ?? ""; } catch { return null; } };
const sign = (id) => { try { localStorage.setItem(WHO, id); } catch { /* private mode: it is asked on coming back */ } };

// Only an installed window keeps counting while it is behind. No page asks for anything extra on opening.
export const HOME_REFRESH = 120_000;
let badgeTimer, lastBadge;
export async function showBadge(home) {
  if (!badgeTimer || !home.state().together) return;
  const count = home.mine();
  if (count === lastBadge || (!count && home.left() === null)) return;
  lastBadge = count;
  try { if (count) await navigator.setAppBadge(count); else await clearBadge(); } catch { /* Optional, even when present. */ }
}
function watchBadge() {
  if (!data.person?.id || !data.sources || !navigator.setAppBadge || !navigator.clearAppBadge || !matchMedia("(display-mode: standalone)").matches) return;
  let reading = false;
  badgeTimer = setInterval(async () => {
    if (!document.hidden || reading) return;
    reading = true;
    try {
      const { backgroundHome } = await import("./home-badge.js");
      if (!document.hidden || !badgeTimer) return;
      const home = await backgroundHome({ data, read, pages: PAGES });
      if (document.hidden) showBadge(home);
    } catch { /* A missed read leaves the last count alone. */ }
    finally { reading = false; }
  }, HOME_REFRESH);
}
function stopBadge() {
  clearInterval(badgeTimer);
  badgeTimer = null;
  clearBadge();
}

/** What could still be undone (`flush`, `drop`): it is sent with their session, before they sign out, or never. */
export const leaving = new Set();
/**
 * What was being decided as a page is left is sent then (`sentOnLeaving`, decisions.js). With the server busy it arrives when the next page of
 * this tab has already read, and that one would go on asking for what is decided. So it looks again twice, as when somebody comes back to it.
 */
const LEFT = "ok:left", RECENT = 15_000, AGAIN = [2_000, 6_000];
function arrivesLate() {
  addEventListener("pagehide", () => { if ([...leaving].some((one) => one.pending?.())) try { sessionStorage.setItem(LEFT, String(Date.now())); } catch { /* private mode: it is seen on the next visit */ } });
  let left = 0;
  try { left = Number(sessionStorage.getItem(LEFT)); sessionStorage.removeItem(LEFT); } catch { /* private mode */ }
  if (left && Date.now() - left < RECENT) for (const ms of AGAIN) setTimeout(look, ms);
}
const dropped = () => { for (const one of leaving) one.drop(); };
async function leave(button) {
  button.disabled = true;
  await Promise.allSettled([...leaving].map((one) => one.flush()));
  const token = await csrf().catch(() => null);
  const response = await fetch("/auth/logout", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-csrf-token": token ?? "" } }).catch(() => null);
  // The session may still be open: it says so, and the button is there to try again.
  if (!signedOut(response)) { button.disabled = false; button.textContent = T.frame.logoutFailed; return; }
  stopBadge();
  dropped();
  forget();
  sign("");
  location.assign(PAGES.home);
}

function person() {
  // Asked each time: on the page of a module the server's menus take the place of the ones that were there (mount.js).
  const menus = () => $$("[data-ok-who], [data-ok-drop]");
  // The one of Mi perfil comes off from the server: here it already works.
  for (const button of $$("[data-ok-logout]")) button.disabled = false;
  const look = document.documentElement.dataset, LOOK = "[data-ok-mode-set], [data-ok-theme-set]", chosen = ({ dataset: { okModeSet: mode, okThemeSet: theme } }) => (theme ? { theme } : { mode });
  const mark = () => { for (const button of $$(LOOK)) { const { theme, mode } = chosen(button); button.setAttribute("aria-pressed", String(theme ? theme === look.okTheme : mode === look.okMode)); } };
  document.addEventListener("click", (event) => {
    const set = event.target.closest(LOOK), out = event.target.closest("[data-ok-logout]");
    if (set) globalThis.oiksysTheme?.set(chosen(set));
    if (out) leave(out);
    for (const menu of menus()) if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    const open = event.key === "Escape" && menus().find((menu) => menu.open);
    if (open) { open.open = false; $("summary", open).focus(); }
  });
  // An application may replace the whole bar. Each opening gets its own list, so a late answer cannot reach another one.
  document.addEventListener("toggle", async ({ target }) => {
    if (!target.matches?.(".ok-agent-menu")) return;
    const list = $("ul", target);
    if (!list) return;
    if (!target.open) { list.replaceWith(list.cloneNode(false)); return; }
    // Whoever has none connected reads here how to do it. A page that has asked for them already does not ask again.
    if (!connections) read("/api/bff/v1/agents").catch(() => {});
    // It may be on its way when the page is left. Below it there is always the way to the whole record.
    const menu = await import("./agent-menu.js").catch(() => null);
    if (menu && list.isConnected && target.open) await menu.showLatest(list, read);
  }, true);
  document.addEventListener("oiksys:theme", mark);
  mark();
}

// The search of any page (search-open.js), with what the server wrote for this person.
function search() {
  const box = $("[data-ok-search]");
  if (!box || data.search === false) return box?.remove();
  // Keep the same input, results and keyboard shortcuts when the window changes size.
  const phone = matchMedia("(max-width: 59.99rem)"), band = box.parentElement, layer = $("[data-ok-search-layer]", box);
  const place = () => {
    if (!box.isConnected) return; // A new frame may have replaced it while a draft is open.
    const foot = $("[data-ok-find]");
    if (phone.matches && foot) foot.append(box);
    else band.prepend(box);
  };
  place();
  phone.addEventListener("change", place);
  addEventListener("keydown", opensSearch(box, () => ({ layer, work: { data, read, send, drafts, session, returned }, sheets: data.guides === true, menu: Promise.resolve({ catalogue: data.catalogue ?? [], news: data.news === true }), groups: T.all.groups })));
  // Moving an open dialog out of the document takes it out of the top layer. Only the button changes bars.
  document.body.append(layer);
}

/**
 * Nothing of one person is left for the next. A page the browser keeps to go back to is kept empty, and asked again
 * when somebody comes back to it. When somebody signs out or another person signs in, the pages that were open are
 * emptied at once: the browser tells them, and each one looks before it is seen, without waiting for the server.
 *
 * Whoever comes back to their own tab sees what they had in front, and what has been taken from them leaves when it is
 * read again. After more than `AWAY` out of sight, nothing is seen until that has been read.
 */
const AWAY = 60_000;
export function guard(signal) {
  const id = data.person?.id, again = () => {
    // Whoever comes back after their session ended by itself finds what they had half written.
    if (whose() !== ENDED) forget();
    blank();
  };
  // What somebody else left half written in this tab is theirs: it goes when another person comes in.
  if (id) { sign(id); forget(id); }
  // Where the browser keeps nothing, only the server knows: nothing is seen until it answers.
  const own = id ?? whose(), known = whose() === own;
  addEventListener("pagehide", (event) => { if (event.persisted) document.body.hidden = true; }, { signal });
  addEventListener("pageshow", (event) => { if (event.persisted) blank(); }, { signal });
  addEventListener("storage", (event) => { if (event.key === WHO && (event.newValue ?? "") !== own) again(); }, { signal });
  let since = 0, timer;
  for (const [on, what] of [[globalThis, "focus"], [document, "visibilitychange"]]) on.addEventListener(what, () => {
    clearTimeout(timer);
    // Covered while nobody looks, there is no first image to be late for. A phone stops the clock: it is seen on coming back.
    if (document.hidden) { since ||= Date.now(); timer = setTimeout(cover, AWAY); return; }
    if (known && whose() !== own) return again();
    if (!known || (since && Date.now() - since > AWAY)) cover();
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
function blank() { stopBadge(); dropped(); turn++; document.body.hidden = true; untitle(); location.reload(); }

let covered = null, turn = 0;
/** What the page had read is not seen; its frame is. What was being written stays where it was, and so does the focus. */
function cover() {
  if (covered || !$(".ok-stage")) return;
  const note = Object.assign(document.createElement("p"), { className: "ok-covered", textContent: T.loading });
  note.setAttribute("role", "status");
  covered = { note, focus: document.activeElement };
  untitle();
  document.body.setAttribute("data-ok-covered", "");
  (document.querySelector("dialog[open]") ?? document.body).append(note);
}
function uncover() {
  const { note, focus } = covered;
  covered = null;
  note.remove();
  document.body.removeAttribute("data-ok-covered");
  if (!waiting) {
    titles.disconnect();
    if (document.title === "OikSys") document.title = named;
  }
  if (focus?.isConnected && document.activeElement === document.body) focus.focus({ preventScroll: true });
}
const returns = new Set();
/** Somebody is back: whether it is still theirs, and then what they may see now. Of two at once, the last one counts. */
async function look() {
  const mine = ++turn;
  try {
    if (await (covered ? theirs() : ended()) || mine !== turn) return;
    await Promise.all([...returns].map((tell) => tell(Boolean(covered))));
    if (covered && mine === turn) uncover();
  } catch {
    if (!covered || mine !== turn) return;
    const retry = Object.assign(document.createElement("button"), { type: "button", textContent: T.retry });
    retry.addEventListener("click", () => { covered.note.textContent = T.loading; look(); });
    covered.note.replaceChildren(T.frame.unread, retry);
  }
}
/**
 * What a page reads again when somebody comes back to it, so that what was taken from them leaves without waiting for them
 * to do anything. It says when it has ended; `sure`, that nothing may stay that could not be read again.
 * @param {(sure: boolean) => Promise<unknown> | void} tell
 */
export const returned = (tell) => { returns.add(tell); };

// The menu, the catalogue and what the page may ask for are written by the server. When it would write them otherwise now,
// because somebody has changed what this person may open, the page is loaded again: where it was is in its address, and
// what was half written, in the tab. So it is when this page is not for them any more. When the server does not answer,
// or fails, nobody knows, and it stays.
// While something is being written in a question (`ask`, work-controls.js), it waits for that question to close.
const written = (from) => from.querySelector("#ok-data")?.textContent;
// With the server slow the page comes without the tools or the order of this person, and says so: only alike ones are compared.
const without = (data) => (data ? String(JSON.parse(data).partial ?? "") : "");
/** Whether the server writes something else for this person now than what this document has. */
export const changed = (page) => { const now = written(document), next = written(page); return next !== now && !(next && without(next) !== without(now)); };
async function renew() {
  const answer = await fetch(location.pathname, { credentials: "same-origin", cache: "no-store" }).catch(() => null), taken = [403, 404].includes(answer?.status);
  if (!taken && (!answer?.ok || answer.redirected)) return;
  const text = taken ? "" : await answer.text().catch(() => null);
  if (text === null) return;
  // The page of a guest has none of it.
  const page = new DOMParser().parseFromString(text, "text/html"), asked = $("dialog[open][data-ok-written]");
  if (!changed(page)) return;
  if (written(page) && asked) return wait(asked, page);
  // It does not end: nothing is to be seen again before it is loaded.
  location.reload();
  return closed;
}
const SAVED = 5_000;
let waiting = false;
/**
 * The question stays as it is, with the keyboard where it was. Behind it, in place of everything this page had, goes what
 * the server has just written for them: the menu they have now and nothing read. So no row, no name and nothing the search
 * had found is left of what they may no longer see. Once it closes, the page is loaded again.
 */
function wait(asked, page) {
  for (const own of [...document.body.children]) if (own !== asked) own.remove();
  asked.before(...page.body.children);
  if (waiting) return;
  waiting = true;
  if (!covered) untitle();
  asked.addEventListener("close", async () => {
    cover();
    // What it has saved may still be reading the list, to open what is new in it (that goes in the address) or to say that
    // it is not in it.
    const from = location.href, limit = Date.now() + SAVED;
    while (going.size && location.href === from && Date.now() < limit) await new Promise((done) => { setTimeout(done, 50); });
    try { sessionStorage.setItem(SAID, JSON.stringify({ who: data.person?.id, page: location.pathname, what: saying() })); } catch { /* private mode: it is not said */ }
    location.reload();
  }, { once: true });
}
// What the page was saying of what had just been done is said by the one that takes its place: once, and to nobody else.
const SAID = "ok:said";
let saying = () => null;
const before = (() => { try { const said = JSON.parse(sessionStorage.getItem(SAID)); sessionStorage.removeItem(SAID); return said; } catch { return null; } })();
/**
 * @param {() => unknown} say  what this page is saying now, as JSON can keep it
 * @returns {any}  what it was saying when it was loaded again after a question, or null
 */
export function said(say) {
  saying = say;
  return before?.who === data.person?.id && before?.page === location.pathname ? before.what : null;
}

/** Where the views do not fit, the open one is in sight. The page does not move. */
const shown = (view) => { if (!view) return; const strip = view.parentElement, { left, right } = view.getBoundingClientRect(), box = strip.getBoundingClientRect(); if (right > box.right || left < box.left) strip.scrollLeft += right > box.right ? right - box.right + 16 : left - box.left - 16; };
/** The band of the page: the number beside the title, the numbers of the views, the main action and the way back. */
export function band({ onAction, onView, onBack } = {}) {
  // The bell leads to Inicio. In other pages it is not a tab of that page.
  const views = $("[data-ok-home]") ? $$("[data-ok-view]") : $$(".ok-views [data-ok-view]");
  const action = $("[data-ok-action]"), back = $("[data-ok-back]"), number = $("[data-ok-count]"), plain = (event) => !(event.metaKey || event.ctrlKey || event.shiftKey || event.button);
  for (const view of views) view.addEventListener("click", (event) => { if (plain(event) && onView) { event.preventDefault(); onView(view.dataset.okView); } });
  action?.addEventListener("click", () => onAction?.(action.dataset.okAction));
  back?.addEventListener("click", (event) => { if (plain(event) && onBack) { event.preventDefault(); onBack(); } });
  return {
    // The page may have been emptied meanwhile, because the session ended: what is still being read finds no band.
    count: (n) => { if (number) number.textContent = n == null ? "" : n; },
    view: (id, counts = {}) => {
      for (const badge of $$("[data-ok-arrived]")) badge.textContent = counts.arrived || "";
      for (const note of $$("[data-ok-notices]")) note.textContent = counts.arrived ? T.frame.notices(counts.arrived) : "";
      for (const note of $$("[data-ok-problem-update]")) note.textContent = counts.problemUpdate || "";
      for (const view of views) { view.dataset.okView === id ? view.setAttribute("aria-current", "true") : view.removeAttribute("aria-current"); $("[data-ok-view-count]", view).textContent = counts[view.dataset.okView] || ""; } shown($(".ok-views [aria-current]")); },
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
    const low = open && seen.height < LOW && !field?.closest("[data-ok-search-layer]");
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
  // A button that is pressed takes the focus from the field before it is told so: the keyboard closes, the
  // whole form moves, and the press falls outside the button. So the field keeps the focus until the press has arrived.
  const pressed = ({ target }) => root.hasAttribute("data-ok-keyboard") && target.closest?.(isSide() ? ":is(.ok-writes, .ok-writes-in) button" : ".ok-ask.ok-writes button");
  addEventListener("mousedown", (event) => { if (pressed(event)) event.preventDefault(); }, { signal });
  addEventListener("click", (event) => { if (pressed(event)) document.activeElement?.blur(); }, { signal, capture: true });
  // The filter of a list has already filtered: there its key only puts the keyboard away.
  addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing && !event.defaultPrevented && root.hasAttribute("data-ok-keyboard") && event.target.matches?.('input[type="search"]')) { event.preventDefault(); event.target.blur(); }
  }, { signal });
}

// On a phone an offline navigation can leave the page in place without any feedback.
// Keep the current work visible and explain what the menu needs. A browser may say that it is offline with the server of the
// company beside it, where nothing goes out to the internet. So the server has the last word: if it answers, the page opens.
function menuConnection() {
  let notice, timer, presses = 0;
  const clear = () => { clearTimeout(timer); notice?.remove(); };
  document.addEventListener("click", async event => {
    if (navigator.onLine !== false || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest(".ok-topbar a[href], .ok-bar a[href], .ok-all-group a[href], a.ok-brand[href], .ok-who a[href]");
    // Another window says it by itself.
    if (!link || link.target === "_blank") return;
    event.preventDefault();
    clear();
    const press = ++presses, there = await theirs().then(() => true, () => false);
    if (press !== presses) return;
    if (there) { left = performance.now(); location.assign(link.href); return; }
    notice = Object.assign(document.createElement("div"), { className: "ok-done-place", role: "alert" });
    notice.append(Object.assign(document.createElement("p"), { className: "ok-done", textContent: T.frame.offline }));
    document.body.append(notice);
    timer = setTimeout(clear, 6000);
  });
  addEventListener("online", clear);
}

// A module is another application behind the same proxy: when it does not answer (a 5xx, no network or more than five
// seconds) its entry says so. A 401 or a 403 is not being down. Each one is asked once on each page.
function health() {
  for (const path of new Set($$("[data-ok-health]").map((link) => link.dataset.okHealth))) fetch(path, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(5_000) }).then((response) => response.status >= 500, () => true).then((down) => {
    if (down) for (const link of $$("[data-ok-health]")) if (link.dataset.okHealth === path) link.append(Object.assign(document.createElement("small"), { textContent: T.frame.entryDown }));
  });
}

/** The day that the bar at the top says, in a page that stays open until the next one. */
function day() {
  if ($("[data-ok-day]")) setInterval(() => { const place = $("[data-ok-day]"), { date, name, day: of } = todayParts(new Date(), data.time_zone); if (place && place.dateTime !== date) { place.dateTime = date; $("b", place).textContent = name; $("span", place).textContent = of; } }, 60_000);
}

/**
 * @param {{ back?: () => Promise<unknown> | void }} [o]  `back`: what is done when somebody comes back to it, where the portal has
 *   not written the page (mount.js)
 */
export function startFrame({ back = renew } = {}) {
  openSession(over); person(); search(); guard(); arrivesLate(); menuConnection(); health(); returned(back); keyboard(); onePress(); day(); watchBadge();
  if (location.pathname !== PAGES.all && !location.pathname.startsWith(PAGES.guias)) drafts.set(LAST, location.pathname);
}
export { PAGES, T };
