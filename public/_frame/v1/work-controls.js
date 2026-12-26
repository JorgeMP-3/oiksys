// OikSys frame v1 · the controls of the screens drawn with lit-html (home-view.js, clients-view.js): a button, a question,
// a menu that is a sheet on the phone, an empty list and what has just been done. Nothing here knows what a row or a
// client is. The menu of the computer is Basecoat's: this file only gives it its markup and its place.
import { html, nothing, render } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { unsafeSVG } from "./lib/directives/unsafe-svg.js";
import "./lib/basecoat.js";
import "./lib/dropdown-menu.js";
import ICONS from "./work-icons.js";
import T from "./es-work.js";
import { problemText, simulated } from "./work-actions.js";
import { together } from "./together.js";

/** An icon of the frame. Its shapes are the repository's own markup, never data. */
export const icon = (name) => html`<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true">${unsafeSVG(ICONS[name] ?? ICONS.apps)}</svg>`;
/** A label, underlined with dots when what it does is only simulated here (work-actions.js → simulated). */
export const label = (needs, text) => (simulated(needs) ? html`<span class="ok-needs">${text}</span>` : text);

/** @param {{ label: string, click?: (event: Event) => void, variant?: "primary" | "quiet", icon?: string, only?: boolean, needs?: string | null, type?: string, disabled?: boolean, popup?: string, about?: string }} o  `only`: the icon alone, with the label for who cannot see it; `about`: which row it is of, for who hears the button without its row */
export const button = ({ label: name, click, variant, icon: sign, only = false, needs = null, type = "button", disabled = false, popup, about }) => html`<button
  class="ok-btn ${variant ? "is-" + variant : ""} ${only ? "is-icon" : ""}" type=${type} ?disabled=${disabled} aria-label=${about ? `${name}: ${about}` : only ? name : nothing} title=${only ? name : nothing} aria-haspopup=${popup ?? nothing}
  @click=${click}>${sign ? icon(sign) : nothing}${only ? nothing : label(needs, name)}</button>`;
export const linkButton = ({ label: name, href, out = false, variant }) => html`<a class="ok-btn ${variant ? "is-" + variant : ""}" href=${href} target=${out ? "_blank" : nothing} rel=${out ? "noopener" : nothing}>${name}</a>`;

/** A click that the page takes; with a key pressed, or with another button, the browser opens the link as always. */
export const plain = (event) => !(event.metaKey || event.ctrlKey || event.shiftKey || event.button);
/** The arrows, and j and k, go from one row to the next. */
export function walk(event) {
  const step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[event.key], own = event.target.closest(".ok-row-main");
  if (!step || !own || event.altKey || event.ctrlKey || event.metaKey) return;
  const links = [...event.currentTarget.querySelectorAll(".ok-row-main")], next = links[links.indexOf(own) + step];
  if (next) { event.preventDefault(); next.focus(); }
}
/** The first arrow, before anything has the focus, enters the list. */
export const enter = (place) => document.addEventListener("keydown", (event) => {
  if (!["ArrowDown", "j"].includes(event.key) || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || document.querySelector("dialog[open]") || !(document.activeElement === document.body || document.activeElement?.matches(".ok-band-title"))) return;
  const first = place.querySelector(".ok-list-area .ok-row-main");
  if (first) { event.preventDefault(); first.focus(); }
});
const TWICE = 500, SEEN = 250, FINGER = 40;
/**
 * When a row leaves, the next one comes up under the finger, and a press there may not be for it. Two of them do nothing:
 * the second of two quick ones in the same place, and any in the list before anybody has seen that it moved. From then on
 * they are for what is under them, however long the server took to answer the first.
 * @param {Element} place
 * @returns {(on?: boolean) => void}  to be called when a row leaves; with false, when the list is another one
 */
export function settling(place) {
  let moved = -Infinity, last = null;
  place.addEventListener("click", (event) => {
    // The keyboard goes to what has the focus, which does not change place by itself.
    if (!event.detail) return;
    const { timeStamp: at, clientX: x, clientY: y } = event, again = last && moved > last.at && at - last.at < TWICE && Math.hypot(x - last.x, y - last.y) < FINGER;
    if ((again || at - moved < SEEN) && event.target.closest(".ok-rows, .ok-todos")) { event.preventDefault(); event.stopPropagation(); } else last = { at, x, y };
  }, { capture: true });
  return (on = true) => { moved = on ? performance.now() : -Infinity; };
}
/**
 * To a field that has just appeared: the focus and the sight, because its button may be far from it, as in the bar of a
 * phone. With `preventScroll`, Safari on an iPhone would leave the field under the keyboard.
 */
export function reach(field) {
  field?.focus();
  field?.scrollIntoView({ block: "center" });
}
/** To a row by its key, or to the title of the page when it is no longer there. `still`: a row in sight stays where it is. */
export function focusRow(key, still = false) {
  const row = key && document.querySelector(`[data-key="${CSS.escape(key)}"] .ok-row-main`);
  (row || document.querySelector(".ok-band-title"))?.focus({ preventScroll: !row || (still && inSight(row)) });
}
const inSight = (row) => { const { top, bottom } = row.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; };

let asked = 0;
/** What gets the focus after a finger or the mouse needs no ring (work.css); the first key brings it back. */
const touched = (event) => document.documentElement.toggleAttribute("data-ok-touched", event.type === "pointerdown");
for (const type of ["pointerdown", "keydown"]) addEventListener(type, touched, true);
// What opens the keyboard of a phone: a day or a choice do not.
const TYPED = ':is(textarea, input:is(:not([type]), [type="text"], [type="search"], [type="email"], [type="tel"], [type="url"], [type="number"], [type="password"])):not([readonly])';
/**
 * A question or a short form: in the middle of a wide screen, and on a phone from below, or on the whole of it when there
 * is something to type (work.css, «Writing on a phone»). The browser gives the focus back to what had it; when that is
 * gone, it goes to the title. `body` is drawn again with `draw()` of what this returns.
 *
 * Only a touch that starts and ends on the dark ground closes it: neither its own empty space nor a selection that is let
 * go outside. With something written, the cross, Escape and the ground ask before losing it; «Cancelar» does not. A form
 * that keeps what is written in it says so with [data-ok-kept], and what is shown only once with [data-ok-once].
 * @param {{ title: string, text?: string, body: (close: () => void) => unknown, giveBack?: () => boolean, closed?: () => void }} o
 */
export function ask({ title, text = "", body, giveBack = () => true, closed }) {
  const box = document.createElement("dialog"), id = `ok-ask-${++asked}`, close = () => box.close();
  const typed = new Map(), written = () => [...typed].some(([field, before]) => field.isConnected && field.value !== before && !field.closest("[data-ok-kept]"));
  const outside = ({ target, clientX: x, clientY: y }) => { const { left, right, top, bottom } = box.getBoundingClientRect(); return target === box && (x < left || x > right || y < top || y > bottom); };
  // On a phone, what is written in takes the whole screen (work.css gives it its own ground): around it nothing dark is seen.
  const whole = () => box.classList.contains("ok-writes") && getComputedStyle(box).getPropertyValue("--ok-paper") !== "";
  let started = false, leaving = false;
  const leave = () => { if (!written()) return close(); leaving = true; draw(); box.scrollTo(0, 0); };
  box.className = "ok-ask";
  box.setAttribute("aria-labelledby", id);
  if (text) box.setAttribute("aria-describedby", `${id}-text`);
  box.addEventListener("pointerdown", (event) => { started = outside(event); });
  box.addEventListener("click", (event) => { if (started && outside(event) && !whole() && !box.querySelector("[data-ok-once]")) leave(); });
  box.addEventListener("focusin", ({ target }) => { if (target.matches(TYPED) && target.type !== "search" && !typed.has(target)) typed.set(target, target.value); });
  box.addEventListener("input", () => { if (leaving) { leaving = false; draw(); } });
  // A second Escape closes a dialog whatever is said to `cancel`: the key is stopped before.
  const stay = (event) => { if (!event.defaultPrevented && !event.isComposing && written()) { event.preventDefault(); leave(); } };
  box.addEventListener("keydown", (event) => event.key === "Escape" && stay(event));
  box.addEventListener("cancel", (event) => event.target === box && stay(event));
  box.addEventListener("close", () => {
    box.remove();
    closed?.();
    if (giveBack() && document.activeElement === document.body) (document.querySelector(".ok-panel-title") ?? document.querySelector(".ok-band-title"))?.focus({ preventScroll: true });
  });
  const draw = () => {
    render(html`<h2 class="ok-ask-title" id=${id}>${title}</h2>${text ? html`<p class="ok-ask-text" id="${id}-text">${text}</p>` : nothing}${leaving ? problemLine(T.leave.lost, html`<button type="button" @click=${close}>${T.leave.yes}</button>`) : nothing}${body(close)}
      <span class="ok-ask-close">${button({ label: T.close, icon: "close", only: true, variant: "quiet", click: leave })}</span>`, box);
    // It stays so: while it is being saved, its fields are only to be read.
    if (box.querySelector(TYPED)) box.classList.add("ok-writes");
  };
  draw();
  document.body.append(box);
  box.showModal();
  return { draw, close };
}
/** A line opening a detail panel. A real destination keeps the browser's link behavior. */
export function detailRow({ key, sign, title, href, open, toggle, context, when, does = nothing, problem = nothing, busy = false, late = false }) {
  const follow = (event) => { if (toggle && plain(event)) { event.preventDefault(); toggle(); } };
  return html`<li class="ok-row" data-key=${key} ?data-open=${open} ?data-busy=${busy}>
    <span class="ok-row-source">${icon(sign)}</span>
    <a class="ok-row-main" href=${href} aria-current=${open ? "true" : nothing} @click=${follow}>
      <b>${together(title)}</b>${context || when ? html`<span class="ok-row-context">${context ? html`<span ?data-late=${late}>${context}</span>` : nothing}${when ? html`<span class="ok-row-when-in">${when}</span>` : nothing}</span>` : nothing}
    </a>
    ${when ? html`<span class="ok-row-when" aria-hidden="true">${when}</span>` : nothing}
    <span class="ok-row-do">${does}</span>${problem}
  </li>`;
}

/** Keep Escape available to the control being edited or played. */
export function detailPanel({ section, kind, sign, title, actions = nothing, body, close }) {
  const id = "ok-" + section + "-title";
  function escape(event) {
    if (event.key === "Escape" && !event.defaultPrevented && !event.target.closest("input, select, textarea, video")) close();
  }
  return html`<article class="ok-panel is-${section}" ?data-do=${actions !== nothing} aria-labelledby=${id} @keydown=${escape}>
    <header class="ok-panel-top"><p class="ok-panel-kind">${icon(sign)}${kind}</p>${closeButton(close)}</header>
    <h2 class="ok-panel-title" id=${id} tabindex="-1">${together(title)}</h2>
    ${actions === nothing ? nothing : html`<div class="ok-panel-do">${actions}</div>`}
    ${body}
  </article>`;
}

/** The cross of an open item, where there is room for it: on a phone the band has the way back. */
export const closeButton = (click) => html`<span class="ok-panel-close">${button({ label: T.close, icon: "close", only: true, variant: "quiet", click })}</span>`;
/** What is known of an open item, one line each: [name, value, late?]. What is not known has no line. */
export function facts(items) {
  const known = items.filter(([, value]) => value);
  return known.length ? html`<dl class="ok-about">${known.map(([name, value, late]) => html`<div><dt>${name}</dt><dd ?data-late=${late}>${value}</dd></div>`)}</dl>` : nothing;
}
/** Something said beside what it is about, and why when it is pressed: `needs`, that it is only simulated (work-actions.js). Without that, only its name. */
export const because = (needs, name, why) => !simulated(needs) ? html`<span>${name}</span>` : html`<details class="ok-simulated"><summary>${label(needs, name)}</summary><p>${why}</p></details>`;
/** What somebody had written for something that is no longer theirs: to be copied, with one press that chooses it all. */
export const kept = (text) => (text ? html`<span class="ok-kept">${T.written}<q>${text}</q></span>` : nothing);
/** A day that may be left out. Without one it says so: on an iPhone an empty date is a blank box. */
export const dayField = (value, change, disabled = false) => html`<span class="ok-day" data-none=${value ? nothing : T.todo.undated}><input type="date" ?disabled=${disabled} .value=${value} @change=${change}></span>`;
export const askEnd = (close, yes) => html`<div class="ok-ask-end">${button({ label: T.cancel, click: close })}${yes}</div>`;

const narrow = matchMedia("(max-width: 45rem)");
/**
 * On a phone what opens takes the place of the list. It starts at its beginning, wherever the list was, and the list comes
 * back where it was. The browser is told not to do it as well, because it would leave one at the height of the other.
 * Its height is noted while it moves: when something opens, the page is already another one, and shorter.
 * @returns {{ opened: () => void, closed: () => void }}  to be called once it is drawn
 */
export function heights() {
  let list = 0;
  history.scrollRestoration = "manual";
  addEventListener("scroll", () => { if (!document.body.hasAttribute("data-ok-open")) list = scrollY; }, { passive: true });
  const to = (y) => { if (narrow.matches) scrollTo(0, y); };
  return { opened: () => to(0), closed: () => to(list) };
}
/** Tells whoever draws that the screen went from phone to computer or back: a menu is not the same in both. */
export const onNarrow = (tell) => narrow.addEventListener("change", tell);

const inside = (item) => html`${item.icon ? icon(item.icon) : nothing}${label(item.needs, item.label)}${item.hint ? html`<small>${item.hint}</small>` : nothing}`;
const entry = (item, role, choose) => (item.href
  ? html`<a role=${role ?? nothing} href=${item.href} target=${item.out ? "_blank" : nothing} rel=${item.out ? "noopener" : nothing}>${inside(item)}</a>`
  : html`<button type="button" role=${role ?? nothing} tabindex=${role ? "-1" : nothing} @click=${() => choose(item)}>${inside(item)}</button>`);

// Basecoat opens its list inside the row, where the page would cut it: it goes over the page, and above the button when
// it does not fit below. If the page moves under it, it closes.
document.addEventListener("basecoat:popover", ({ detail: { source } }) => {
  const [opener, list] = source.children;
  if (!list.matches(":popover-open")) list.showPopover();
  queueMicrotask(() => {
    const from = opener.getBoundingClientRect(), { height, width } = list.getBoundingClientRect();
    list.style.top = `${from.bottom + height + 8 > innerHeight ? Math.max(8, from.top - height - 4) : from.bottom + 4}px`;
    list.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, from.left))}px`;
  });
});
document.addEventListener("scroll", (event) => { for (const root of document.querySelectorAll(".dropdown-menu:has(> [aria-expanded='true'])")) if (!root.contains(event.target)) root.close(false); }, { capture: true, passive: true });

/**
 * A button that opens a list of things to do. `items`: { id, label, hint?, icon?, needs?, href?, out?, run }.
 * What is chosen runs when the list has closed and has given the focus back.
 * @param {{ title: string, items: object[], trigger: Parameters<typeof button>[0] }} o
 */
export function menu({ title, items, trigger }) {
  if (narrow.matches) {
    const open = () => {
      let chosen = null;
      ask({ title, giveBack: () => !chosen, body: (close) => html`<ul class="ok-choices-list">${items.map((item) => html`<li>${entry(item, null, (one) => { chosen = one; close(); one.run(); })}</li>`)}</ul>` });
    };
    return button({ ...trigger, popup: "dialog", click: open });
  }
  return html`<div class="dropdown-menu">${button({ ...trigger, popup: "menu" })}<div data-popover popover="manual" aria-hidden="true"><div role="menu" class="ok-menu-list" aria-label=${title}>${items.map((item) => entry(item, "menuitem", (one) => setTimeout(one.run)))}</div></div></div>`;
}

export const loading = () => html`<div class="ok-wait" aria-hidden="true">${[0, 1, 2, 3, 4].map(() => html`<span><i></i><i></i></span>`)}</div>`;
export const empty = ([title, text], more = nothing) => html`<div class="ok-none"><b>${title}</b>${text ? html`<p>${text}</p>` : nothing}${more}</div>`;
export const problemLine = (text, way = nothing, id = nothing) => html`<p class="ok-problem" role="alert" id=${id}><span>${text}</span>${way}</p>`;

/**
 * What has just been done, with the way back. It stays until the person closes it or does something else. It is one line:
 * the word that needs something that does not exist yet has the dots, and says what when it is pressed. Of an approval,
 * what is missing is taking it back: the dots are under «Deshacer», and what it says comes once it is done.
 */
export const doneLine = ({ done, name, undo, dismiss, left = "" }) => {
  const back = simulated(done?.needs) && done.needs === "undo" && done.action === "approve", why = simulated(done?.needs) && !back;
  const tell = ({ currentTarget: word }) => word.setAttribute("aria-expanded", String(word.getAttribute("aria-expanded") !== "true"));
  return html`<div role="status" class="ok-done-place">${done ? keyed(`${done.key ?? ""} ${done.action ?? ""} ${done.title ?? ""}`, html`<div class="ok-done">
  <p>${why ? html`<button type="button" class="ok-done-why" aria-expanded="false" aria-label=${T.needs.ask(name)} @click=${tell}><b>${label(done.needs, name)}</b></button>` : html`<b>${name}</b>`}${done.title && done.free == null ? html`<span>${together(done.title)}</span>` : nothing}</p>
  ${done.problem ? html`<p class="ok-done-problem">${problemText(done.problem)}</p>` : nothing}
  <div>${undo ? html`<button type="button" @click=${undo}>${label(back ? "undo" : null, T.undo)}</button>` : nothing}<button type="button" class="ok-done-close" aria-label=${T.close} @click=${dismiss}>${icon("close")}</button></div>
  ${why ? html`<p class="ok-done-needs">${T.needs[done.needs]}</p>` : nothing}
  ${left ? html`<span class="ok-sr">${left}</span>` : nothing}</div>`) : nothing}</div>`;
};
