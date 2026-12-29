// OikSys frame v1 · what every page inside the frame shares: drawer, theme, who you are, sign-out and menu.
// A page of the shell imports this and calls startFrame(); a page of a module gets it through mount.js.
// The menu comes from the session and the role matrix (menu-model.js). No inline code: CSP.
import { onePress } from "./twice.js";
import T from "./es.js";
import ICONS from "./icons.js";
import PAGES from "./pages.js";
import { halves, menuFor, readableApps } from "./menu-model.js";
import { menuWithView, toolPathsOf, toolsNeeded } from "./views-model.js";
import { forget, keepPlace, openSession } from "./session.js";
import { sessionProblem, signedOut } from "./session-model.js";
import { el, icon, read } from "./dom.js";

const t = T.frame, root = document.documentElement, $ = (selector) => document.querySelector(selector);
const HOME = PAGES.home;
let rail, scrim, opener, main, current, pageTitle, working = false;
// The server has already written the menu, the name and the search box of this page (src/frame-person.mjs): what is
// left to do here is what they do, and that is in work-frame.js.
const written = document.body?.classList?.contains?.("ok-work") === true;

// The drawer (narrow screens): focus goes into it, the page behind is inert, Escape closes and focus returns.
function drawer(open, { focus = true } = {}) {
  rail.toggleAttribute("data-open", open);
  scrim.hidden = !open;
  main.inert = open;
  opener.setAttribute("aria-expanded", String(open));
  if (focus) (open ? rail.querySelector("a[href]:not([data-ok-skip]), button") : opener)?.focus();
}
// Theme and mode: the person's choice, kept in this browser by pre.js.
function markTheme() {
  for (const b of document.querySelectorAll("[data-ok-theme-set]")) b.setAttribute("aria-pressed", String(b.dataset.okThemeSet === root.dataset.okTheme));
  for (const b of document.querySelectorAll("[data-ok-mode-set]")) b.setAttribute("aria-pressed", String(b.dataset.okModeSet === root.dataset.okMode));
}

// The search box of the top bar (search.js). It stays hidden until the session says search is on, and nothing of
// it is requested until the person uses it: the first focus (a click, the button of narrow screens or the
// shortcut all end there) asks for its script.
let search = null;
const searchInput = () => search.querySelector("[data-ok-search-input]");
function openSearch() {
  // On a narrow screen the input is over the bar only while the box is open.
  search.setAttribute("data-open", "");
  searchInput().focus();
}
// «/» and Ctrl or ⌘+K go to the box: not while the person types in another field, nor when the bar is not on
// screen (the box is off, or the page hides the bar).
const typing = (node) => Boolean(node?.isContentEditable) || /^(INPUT|TEXTAREA|SELECT)$/.test(node?.tagName ?? "");
function asksSearch(event) {
  if (!search || event.defaultPrevented || event.altKey || !search.getClientRects().length) return false;
  if (typing(event.target) && event.target !== searchInput()) return false;
  return event.key === "/" ? !event.ctrlKey && !event.metaKey && !typing(event.target) : event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey);
}
function showSearch(session) {
  const box = $("[data-ok-search]");
  if (!box) return;
  search = box;
  box.hidden = false;
  if (/Mac|iPhone|iPad/.test(navigator.platform)) box.querySelector("[data-ok-search-keys]").textContent = "⌘K";
  box.querySelector("[data-ok-search-open]").addEventListener("click", openSearch);
  const input = searchInput();
  // A script that did not arrive is asked again the next time the person comes to the box.
  const start = (event) => import("./search.js").then((module) => module.startSearch(box, { from: event.relatedTarget, menu: menuReady, groups: t.groups, sheets: !Object.values(session.installed ?? {}).includes(false) }), () => input.addEventListener("focus", start, { once: true }));
  input.addEventListener("focus", start, { once: true });
}

// Runs once the frame's markup is in the document: the build put it there, or mount.js just did.
// `signal` takes back the listeners that outlive the rail (window, document, media query): the bridge aborts it
// when the frame cannot start.
function wire(signal) {
  // The title the page was built with: a page may name a client in it.
  pageTitle = document.title;
  rail = $("#ok-rail"); scrim = $(".ok-scrim"); opener = $("[data-ok-rail-open]"); main = $(".ok-main");
  current = document.body.dataset.okCurrent ?? $("[data-ok-frame]")?.dataset.okCurrent ?? "";
  // Wider than the drawer's breakpoint (frame.css) the rail is always there and the menu button is hidden:
  // an open drawer is closed without sending focus to that hidden button, so the page is never left inert.
  matchMedia("(min-width: 60.0625rem)").addEventListener("change", (event) => { if (event.matches && rail.hasAttribute("data-open")) drawer(false, { focus: false }); }, { signal });
  opener.addEventListener("click", () => drawer(!rail.hasAttribute("data-open")));
  scrim.addEventListener("click", () => drawer(false));
  // «Skip to content»: the focus goes to the page's <main>, whoever wrote it (the build or a module).
  rail.querySelector("[data-ok-skip]")?.addEventListener("click", (event) => {
    const target = document.querySelector("main");
    if (!target) return;
    event.preventDefault();
    target.tabIndex = -1;
    target.focus();
  });
  addEventListener("keydown", (event) => {
    if (rail.hasAttribute("data-open")) return void (event.key === "Escape" && drawer(false));
    if (asksSearch(event)) { event.preventDefault(); openSearch(); }
  }, { signal });

  document.addEventListener("click", (event) => {
    const b = event.target.closest("[data-ok-theme-set],[data-ok-mode-set]");
    if (!b) return;
    globalThis.oiksysTheme?.set(b.dataset.okThemeSet ? { theme: b.dataset.okThemeSet } : { mode: b.dataset.okModeSet });
  }, { signal });
  // pre.js announces every change (a click here, the console, the system going dark): the switches follow it.
  document.addEventListener("oiksys:theme", markTheme, { signal });
  onePress(signal);
  markTheme();
}

// A module is another application behind the same proxy. When its health does not answer (a 5xx, no network or more than
// five seconds) its entry says so. Any other answer, a 404 included, is not being down. Each one is asked once on each page.
const healthReads = new Map();
function isDown(path) {
  if (!healthReads.has(path)) healthReads.set(path, fetch(path, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(5_000) }).then((response) => response.status >= 500, () => true));
  return healthReads.get(path);
}
// The entry of this page: the one it names or, in a module or a tool that names none, the one its address starts with.
const isCurrent = (item) => (current ? item.id === current : !item.out && !item.href.startsWith(HOME) && location.pathname.startsWith(item.href));
// A link that leaves the portal (Plane) opens beside it, so the person does not lose their place.
function link(item) {
  const entry = el("a", { href: item.href, "aria-current": isCurrent(item) ? "page" : null, target: item.out ? "_blank" : null, rel: item.out ? "noopener" : null }, icon(ICONS[item.icon]), el("span", { text: item.label }));
  if (item.health) isDown(item.health).then((down) => { if (down) entry.append(el("small", { class: "ok-badge", text: t.entryDown })); });
  return el("li", {}, entry);
}
const list = (items, labelledby = null) => el("ul", { class: "ok-nav", "aria-labelledby": labelledby }, ...items.map(link));
// An area of the menu: its title and its applications under it.
function group(id, items, label = t.groups[id]) {
  if (!items.length) return [];
  const heading = el("p", { class: "ok-nav-group ok-label", id: `ok-g-${id}`, text: label });
  return [heading, list(items, heading.id)];
}

// The place of the page's content. Inside <body>: /_shell/v1/pre.js marks <html> with that attribute as well.
const sheetOf = () => $("#ok-main") ?? document.body.querySelector("[data-ok-frame]");
// On a page of the shell the notice takes the place of the content; on a module's page it goes above it, because
// that content is the module's and may still be of use.
function stop(title, text, action) {
  const sheet = sheetOf(), notice = el("div", { class: "ok-state is-center", role: "alert" }, el("b", { text: title }), text && el("p", { text }), action);
  sheet.hasAttribute("data-ok-frame") ? sheet.prepend(notice) : sheet.replaceChildren(notice);
}
// The session ended, before this page started or while a person was working in it: nothing of theirs stays, and what is
// left is the way to sign in again, which comes back to this address. The server only takes the path back, so the rest
// of the address (a client, a filter) waits in this tab until pre.js puts it again.
function sessionEnded() {
  if (rail.hasAttribute("data-open")) drawer(false, { focus: false });
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  // What the person typed or read is taken out, not hidden: the search box with its results, and the dialogs, which keep
  // their text when they are closed. Before anybody was working the dialogs are of the module, whose content stays.
  for (const node of document.querySelectorAll(working ? "[data-ok-search], dialog" : "[data-ok-search]")) node.remove();
  for (const node of document.querySelectorAll("[data-ok-menu], [data-ok-menu-foot], [data-ok-name], [data-ok-role], [data-ok-initials], [data-ok-top-initials]")) node.replaceChildren();
  for (const node of document.querySelectorAll("[data-ok-me], [data-ok-top-me], [data-ok-rail-open]")) node.hidden = true;
  if (pageTitle) document.title = pageTitle;
  const { pathname, search: query = "" } = location;
  if (pathname !== HOME) keepPlace();
  const again = el("a", { class: "ok-btn is-primary", href: pathname + query, text: t.again });
  if (working) clearModule();
  stop(t.noSession, null, again);
  if (working) again.focus();
}
// What a module has drawn is of the person too. It is taken out of the page, not hidden: a module that draws again does
// it where nobody sees it. With the bridge that content is beside the place of the notice; with mount.js, inside it.
function clearModule() {
  const own = sheetOf();
  if (!own.hasAttribute("data-ok-frame")) return;   // a page of the shell: the notice takes the place of its content
  own.replaceChildren();
  if (own.classList.contains("ok-bridge-notice")) for (const node of [...own.parentElement.children]) if (node !== own && !node.classList.contains("ok-bridge")) node.remove();
}
const unavailable = () => stop(t.down[0], t.down[1], el("a", { class: "ok-btn", href: location.href, text: t.retry }));

// The role matrix of the installation, read once per page; a failure is not remembered, so a retry asks again.
let matrixRead;
export const roles = () => (matrixRead ??= read("/roles.json").catch((error) => { matrixRead = null; throw error; }));

// The menu of this person, once it is known: Inicio draws one block per area from it, so the panel and the rail
// always show the same structure. It stays pending while the menu cannot be read (the rail offers the retry).
let menuKnown;
export const menuReady = new Promise((resolve) => { menuKnown = resolve; });

// The person's view (oiksys-views.v1), read once per page and only when the session says Views are on
// (`views: true`, as `search`): with them off no page asks for it. `on`: the read answered. Without them, or when the
// read fails, the menu and Inicio are the frame's own.
let viewRead, viewsOn = false, ownMenu, menuSource, previewed = "";
export const activeView = () => (viewRead ??= !viewsOn ? Promise.resolve({ on: false, active: null })
  : read("/api/views/v1/active", { timeout: 8_000 }).then((active) => ({ on: true, active }), () => ({ on: false, active: null })));
// A view that puts a team tool on top names it by its stable ID: the catalogue says its address.
// Asked once per page, by the menu and by the shortcuts of Inicio; a failed read is not remembered.
let pathsRead;
export const toolPathsFor = async (active) => (toolsNeeded(active) ? (pathsRead ??= read("/api/views/v1/catalogue").then(toolPathsOf, () => { pathsRead = null; return {}; })) : {});
const withView = async (menu, active) => menuWithView(menu, active, await toolPathsFor(active));
// The menu of a written page after a change in My view: the server writes it again, and only the menu is taken.
async function writtenAgain() {
  const page = new DOMParser().parseFromString(await (await fetch(location.href, { credentials: "same-origin", cache: "no-store" })).text(), "text/html");
  for (const part of [".ok-menu:not(.is-foot)", ".ok-menu.is-foot", ".ok-bar"]) { const now = $(part), next = page.querySelector(part); if (now && next) now.replaceChildren(...next.childNodes); }
}
// «Ver como»: the entries another role would have, in the order of that role, in the menu and in the bar of the phone.
function writtenAs(menu, role) {
  const all = [...menu.top, ...menu.areas.flatMap((area) => area.items)], order = menuSource.matrix.roles.find((one) => one.id === role)?.menu, mine = order ? order.map((id) => all.find((item) => item.id === id)).filter(Boolean) : all;
  $(".ok-menu:not(.is-foot)").replaceChildren(el("ul", {}, ...mine.slice(0, 6).map((item) => link(item))));
  // «Todo» is everybody's, and always the last of the bar.
  const bar = $(".ok-bar ul"), manages = $(`.ok-menu.is-foot a[href="${ownMenu.foot.find(({ id }) => id === "administration")?.href}"]`);
  const inLines = (item) => { const own = link(item); own.querySelector("span").replaceChildren(...halves(item.label).flatMap((half) => [" ", el("span", { text: half })]).slice(1)); return own; };
  bar?.replaceChildren(...mine.slice(0, 4).map(inLines), bar.lastElementChild);
  if (manages) manages.parentElement.hidden = !menu.foot.some(({ id }) => id === "administration");
}
function drawMenu(menu) {
  if (written) return;
  const host = $("[data-ok-menu]");
  // Help is folded: its links are looked up now and then, not every day.
  const help = el("details", { class: "ok-nav-more", open: menu.help.some((item) => item.id === current) }, el("summary", {}, icon(ICONS.guides), el("span", { id: "ok-g-help", text: t.groups.help })), list(menu.help, "ok-g-help"));
  host.replaceChildren(list(menu.top), ...menu.areas.flatMap((area) => group(area.id, area.items, area.label)), ...group("tools", menu.tools), help);
  host.removeAttribute("aria-busy");
  // The links at the foot are a navigation of their own, named; with none (most people) there is no empty landmark.
  const foot = $("[data-ok-menu-foot]");
  foot.replaceChildren(list(menu.foot));
  for (const [name, value] of [["role", "navigation"], ["aria-label", t.navFoot]]) menu.foot.length ? foot.setAttribute(name, value) : foot.removeAttribute(name);
}
// Refresh the menu when the user changes the active view from their profile.
export async function applyView(active) {
  viewRead = Promise.resolve({ on: true, active });
  if (written) return writtenAgain();
  if (ownMenu && !previewed) drawMenu(await withView(ownMenu, active));
}

/**
 * Draws the menu of another role («Ver como» in My profile), or the person's own again with an empty `role`. It changes
 * what this page shows and nothing else: the person, their session and their permissions stay the same.
 * @returns {Promise<object | null>} the menu now on screen, or null while the person's own is not known
 */
export async function previewMenu(role) {
  if (!ownMenu) return null;
  previewed = role;
  if (!role && written) { await writtenAgain(); return ownMenu; }
  if (!role) { const { active } = await activeView(); if (!previewed) drawMenu(await withView(ownMenu, active)); return ownMenu; }
  // Who administers is a setting that this page cannot read for another role: the installation's own list stands for it.
  const manages = menuSource.matrix.administrators?.includes(role) === true;
  const menu = menuFor({ ...menuSource, user: { is_guest: false, role, can_manage_roles: manages }, tools: [], readable: undefined });
  written ? writtenAs(menu, role) : drawMenu(menu);
  return menu;
}

// A person without a role sees Anuncios, CRM and Tableros when their own grants let them read them. Only they ask,
// with a short limit: an answer that fails or is late leaves the menu as it is without those entries, never broken.
const readable = (user) => (user.role || user.is_guest ? Promise.resolve(undefined)
  : read("/api/bff/v1/my-permissions", { timeout: 4_000 }).then(readableApps, () => undefined));

// The menu fails alone: the rest of the frame keeps working, with a retry.
async function loadMenu(session) {
  const host = $("[data-ok-menu]"), user = session.user, grants = readable(user);
  let matrix;
  try { matrix = await roles(); } catch {
    if (written) return;
    const retry = el("button", { class: "ok-btn is-sm", type: "button", text: t.retry });
    retry.addEventListener("click", () => loadMenu(session));
    host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", { text: t.menuDown }), retry));
    return host.removeAttribute("aria-busy");
  }
  let tools = [];
  if (session.capabilities?.herramientas) tools = await read("/api/herramientas/v1", { timeout: 10_000 }).then((r) => r?.herramientas ?? [], () => []);
  const plane = written ? JSON.parse($("#ok-data")?.textContent ?? "{}").plane : host.dataset.okPlane, workspace = session.workspace?.slug;
  menuSource = { matrix, user, tools, installed: session.installed, issues: document.body.dataset.okIssues === "1", labels: { ...t.entries, ...t.help }, pages: PAGES,
    plane: plane && workspace ? `${plane}/${encodeURIComponent(workspace)}/` : "", readable: await grants,
    gallery: session.capabilities?.herramientas === true };
  const menu = menuFor(menuSource);
  ownMenu = menu;
  drawMenu(await withView(menu, (await activeView()).active));
  menuKnown(menu);
  if (!written) $("[data-ok-role]").textContent = matrix.roles.find((role) => role.id === user.role)?.label ?? "";
}

/**
 * Starts the frame of this page: drawer, theme, who you are, sign-out and the menu.
 * @param {{ session?: object, signal?: AbortSignal }} [o]  the session, when the caller has just read it (bridge.js):
 *   it is not asked twice; and a signal that takes back the page-wide listeners (bridge.js, when this rejects).
 * @returns the session of the person, or null when there is none to work with (the page then shows why).
 */
export async function startFrame({ session: known, signal } = {}) {
  if (written) {
    const frame = await import("./work-frame.js");
    // It knows who the person is and how this page is emptied when their session ends: session.js tells it.
    frame.startFrame();
  } else wire(signal);
  let session;
  try { session = known ?? await read("/auth/session"); } catch (error) { sessionProblem(error) === "ended" ? sessionEnded() : unavailable(); return null; }
  const user = session.user;
  if (!written) openSession(sessionEnded);
  working = true;
  // What another person left half written in this tab is theirs.
  forget(user.id);
  // A guest has a page of their own (guest.js), with none of this: the mark of the team is never left in their browser.
  if (user.is_guest) { location.replace("/"); return null; }
  // What a page says only where something is on for this session (the written guide: the search box, My view).
  for (const [name, on] of [["search", session.search === true], ["views", session.views === true]]) if (on) for (const node of document.querySelectorAll(`[data-ok-if="${name}"]`)) node.hidden = false;
  // Search is on only when the session says so (oiksys-busqueda.v1 is behind a flag of the BFF).
  if (!written && session.search === true) showSearch(session);

  const name = user.display_name || user.name || "";
  if (!written) $("[data-ok-name]").textContent = name;
  // The person is in two places: the foot of the rail and, where the rail is a drawer, the bar that stays at the top
  // (a page built before the bar had it simply has no such link).
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("");
  for (const node of [$("[data-ok-initials]"), $("[data-ok-top-initials]")]) if (node) node.textContent = initials;
  if (current === "perfil") for (const node of [$("[data-ok-me]"), $("[data-ok-top-me]")]) node?.setAttribute("aria-current", "page");
  // Only the profile page has a sign-out button. On a written page the frame does it (`leave` in work-frame.js), for
  // every button of the page.
  const logout = written ? null : $("[data-ok-logout]");
  logout?.addEventListener("click", async () => {
    const response = await fetch("/auth/logout", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-csrf-token": session.csrf_token } }).catch(() => null);
    // The session may still be open: say so and leave the button to try again.
    if (!signedOut(response)) return void (logout.textContent = t.logoutFailed);
    location.assign(HOME);
  });
  // The profile can be painted before the session and its CSRF token arrive.
  if (logout) logout.disabled = false;

  // Asked beside the role matrix, so the menu does not wait for one after the other.
  viewsOn = session.views === true;
  activeView();
  loadMenu(session);
  return session;
}
