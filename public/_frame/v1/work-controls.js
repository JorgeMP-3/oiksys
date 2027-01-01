// OikSys frame v1 · the controls of the screens drawn with lit-html (home-view.js, clients-view.js): a button, a question,
// a menu that is a sheet on the phone, an empty list and what has just been done. Nothing here knows what a row or a
// client is. The menu of the computer is Basecoat's: this file only gives it its markup and its place.
import { html, nothing, render } from "./lib/lit-html.js";
import { Directive, directive } from "./lib/directive.js";
import { keyed } from "./lib/directives/keyed.js";
import { repeat } from "./lib/directives/repeat.js";
import { unsafeSVG } from "./lib/directives/unsafe-svg.js";
import "./lib/basecoat.js";
import "./lib/dropdown-menu.js";
import ICONS from "./work-icons.js";
import T from "./es-work.js";
import { problemText } from "./work-actions.js";
import { together } from "./together.js";

/** An icon of the frame. Its shapes are the repository's own markup, never data. */
export const icon = (name) => html`<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true">${unsafeSVG(ICONS[name] ?? ICONS.apps)}</svg>`;
/** A program without a drawing uses its first letter. The two familiar link names have drawings of their own. */
export function programIcon(sign, label) {
  if (sign !== "apps" && Object.hasOwn(ICONS, sign)) return icon(sign);
  const name = String(label ?? "").trim(), word = name.toLocaleLowerCase("es");
  for (const [key, title] of Object.entries(T.programSigns)) if (title.toLocaleLowerCase("es") === word) return icon(key);
  return name ? html`<span class="ok-program-letter" aria-hidden="true">${[...name][0].toLocaleUpperCase("es")}</span>` : icon("apps");
}
/** @param {{ label: string, click?: (event: Event) => void, variant?: "primary" | "quiet", icon?: string, only?: boolean, type?: string, disabled?: boolean, popup?: string, about?: string, name?: string, keys?: string }} o  `only`: the icon alone, with the label for who cannot see it; `about`: which row it is of, for who hears the button without its row; `keys`: the letter that also presses it, which is drawn in the label, and then `name` is the label without it */
export const button = ({ label: name, click, variant, icon: sign, only = false, type = "button", disabled = false, popup, about, name: heard = name, keys }) => html`<button
  class="ok-btn ${variant ? "is-" + variant : ""} ${only ? "is-icon" : ""}" type=${type} ?disabled=${disabled} aria-label=${about ? `${heard}: ${about}` : only ? name : nothing} aria-keyshortcuts=${keys ?? nothing} title=${only ? name : nothing} aria-haspopup=${popup ?? nothing}
  @click=${click}>${sign ? icon(sign) : nothing}${only ? nothing : name}</button>`;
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
 * @param {string} [rows]  the lists it is for
 * @returns {(on?: boolean) => void}  to be called when a row leaves; with false, when the list is another one
 */
export function settling(place, rows = ".ok-rows") {
  let moved = -Infinity, last = null;
  place.addEventListener("click", (event) => {
    // The keyboard goes to what has the focus, which does not change place by itself.
    if (!event.detail) return;
    const { timeStamp: at, clientX: x, clientY: y } = event, again = last && moved > last.at && at - last.at < TWICE && Math.hypot(x - last.x, y - last.y) < FINGER;
    if ((again || at - moved < SEEN) && event.target.closest(rows)) { event.preventDefault(); event.stopPropagation(); } else last = { at, x, y };
  }, { capture: true });
  return (on = true) => { moved = on ? performance.now() : -Infinity; };
}
const PRESS = 1_000, CLICK = 350;
/**
 * What arrives while something is pressed is drawn once it is released. If it came in at once, what is under the finger
 * could move away, and the browser gives a press that ends on something else to neither of them: nothing would open.
 * @param {Element} place
 * @param {() => void} draw
 * @returns {() => void}  the same `draw`, which waits for the press, never longer than `PRESS` since the last one began
 */
export function unmoved(place, draw) {
  let pressed = false, owed = false, timer;
  const free = () => { pressed = false; if (owed) { owed = false; draw(); } }, within = (ms) => { clearTimeout(timer); timer = setTimeout(free, ms); };
  place.addEventListener("pointerdown", () => { pressed = true; within(PRESS); });
  // The click comes after the finger is up, on a phone a little later. A press that becomes a scroll has none.
  addEventListener("pointerup", () => pressed && within(CLICK));
  addEventListener("pointercancel", () => pressed && within(0));
  // What the click itself does is drawn at once.
  addEventListener("click", () => { if (pressed) { pressed = false; within(0); } }, { capture: true });
  return () => { if (pressed) owed = true; else { owed = false; draw(); } };
}
const HELD = ":is(a, button, input, select, textarea, summary, .ok-known):hover";
/**
 * What a person has in hand stays where it is on the screen when something arrives over it: the field they write in, what is under the
 * mouse, what has the focus or, without them, the first of `parts` in sight. The page goes down as much as it was pushed. Safari does
 * nothing like it, and the others only from the first line that is seen, which may not be what is about to be pressed (`overflow-anchor`).
 * @param {Element} place
 * @param {string} parts
 * @returns {() => void}  to be called once it is drawn
 */
export function inHand(place, parts) {
  const { activeElement: focus } = document, topOf = (one) => one.getBoundingClientRect().top, sees = (one) => { const { top, bottom } = one.getBoundingClientRect(); return bottom > 0 && top < innerHeight; };
  // A phone can keep :hover at the last tap, even after its button is gone.
  const hovered = matchMedia("(hover: hover)").matches && [...place.querySelectorAll(HELD)].at(-1);
  const one = [inField(focus) && focus, hovered, focus].find((each) => each && place.contains(each) && sees(each)) ?? [...place.querySelectorAll(parts)].find((each) => { const top = topOf(each); return top >= 0 && top < innerHeight; });
  const was = one && topOf(one);
  return () => {
    const pushed = one?.isConnected ? topOf(one) - was : 0;
    if (Math.abs(pushed) < 1) return;
    let box = one.parentElement;
    // What is fixed in its place moves only by itself: there is nothing to scroll.
    while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) { if (/sticky|fixed/.test(getComputedStyle(box).position)) return; box = box.parentElement; }
    (box ?? document.scrollingElement).scrollTop += pushed;
  };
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
/** Where somebody writes. */
export const inField = (node) => Boolean(node?.closest?.("input, textarea, select, [contenteditable]"));
const STOPPED = 2000;
/**
 * For a page where a letter alone does something. Whoever was writing goes on when the field is no longer there: they pressed Intro where they
 * wanted another line, or somebody else decided meanwhile what they had open. From a field on, no letter is for the page until they press something
 * that is no part of a sentence, or have stopped. The clock begins with what closes a field, or with the first letter outside: of a field that went by
 * itself they may not have seen it. The page is marked meanwhile (`data-ok-typing`), so that the keys on its buttons say whether they are heard.
 * @returns {() => boolean}  whether what is pressed now may be of a sentence
 */
export function goingOn() {
  let typing = false, stops = null;
  function types(is, stopping = false) {
    clearTimeout(stops);
    if (is && stopping) stops = setTimeout(() => types(inField(document.activeElement)), STOPPED);
    typing = is;
    document.documentElement.toggleAttribute("data-ok-typing", is);
  }
  document.addEventListener("focusin", ({ target }) => { if (inField(target)) types(true); });
  document.addEventListener("pointerdown", ({ target }) => types(inField(target)), true);
  document.addEventListener("keydown", ({ key, shiftKey, target }) => {
    if (key === "Tab") types(false);
    else if (inField(target)) types(true, key === "Escape" || (key === "Enter" && !shiftKey));
    else if (typing) types(!/^(Escape|Arrow|Page)/.test(key), true);
  }, true);
  return () => typing;
}
// What opens the keyboard of a phone: a day or a choice do not.
const TYPED = ':is(textarea, input:is(:not([type]), [type="text"], [type="search"], [type="email"], [type="tel"], [type="url"], [type="number"], [type="password"])):not([readonly])';
/**
 * A question or a short form: in the middle of a wide screen, and on a phone from below, or on the whole of it when there
 * is something to type (work.css, «Writing on a phone»). The browser gives the focus back to what had it; when that is
 * gone, it goes to the title. `body` is drawn again with `draw()` of what this returns, and so is a `title` that is a function.
 *
 * Only a touch that starts and ends on the dark ground closes it: neither its own empty space nor a selection that is let
 * go outside. With something written, the cross, Escape and the ground ask before losing it; «Cancelar» does not. A form
 * that keeps what is written in it says so with [data-ok-kept], and what is shown only once with [data-ok-once].
 * @param {{ title: string | (() => string), text?: string | (() => string), portrait?: () => unknown, body: (close: () => void) => unknown, giveBack?: () => boolean, closed?: () => void }} o
 */
export function ask({ title, text = "", portrait, body, giveBack = () => true, closed }) {
  const box = document.createElement("dialog"), id = `ok-ask-${++asked}`, close = () => box.close();
  const typed = new Map(), written = (kept = false) => [...typed].some(([field, before]) => field.isConnected && field.value !== before && (kept || !field.closest("[data-ok-kept]")));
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
  // Whether something is being written here, kept or not: the page is not loaded again under it (work-frame.js).
  box.addEventListener("input", () => { box.toggleAttribute("data-ok-written", written(true)); if (leaving) { leaving = false; draw(); } });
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
    render(html`<header class="ok-ask-heading">${portrait?.()}<div>
      <h2 class="ok-ask-title" id=${id}>${typeof title === "function" ? title() : title}</h2>
      ${text ? html`<p class="ok-ask-text" id="${id}-text">${typeof text === "function" ? text() : text}</p>` : nothing}
    </div></header>
      ${leaving ? problemLine(T.leave.lost, html`<button type="button" @click=${close}>${T.leave.yes}</button>`) : nothing}${body(close)}
      <span class="ok-ask-close">${button({ label: T.close, icon: "close", only: true, variant: "quiet", click: leave })}</span>`, box);
    // It stays so: while it is being saved, its fields are only to be read.
    if (box.querySelector(TYPED)) box.classList.add("ok-writes");
  };
  draw();
  document.body.append(box);
  box.showModal();
  return { draw, close, open: () => box.open };
}
/** The cross of an open item, where there is room for it: on a phone the band has the way back. */
export const closeButton = (click) => html`<span class="ok-panel-close">${button({ label: T.close, icon: "close", only: true, variant: "quiet", click })}</span>`;
/** A line opening a detail panel. A real destination keeps the browser's link behavior. */
export function detailRow({ key, sign, title, href, open, toggle, context, when, does = nothing, problem = nothing, busy = false, late = false }) {
  const follow = (event) => { if (toggle && plain(event)) { event.preventDefault(); toggle(); } };
  return html`<li class="ok-row" data-key=${key} ?data-open=${open} ?data-busy=${busy}>
    <span class="ok-row-source">${icon(sign)}</span>
    <a class="ok-row-main" href=${href} aria-current=${open ? "true" : nothing} @click=${follow}>
      <b>${title}</b>${context || when ? html`<span class="ok-row-context">${context ? html`<span ?data-late=${late}>${context}</span>` : nothing}${when ? html`<span class="ok-row-when-in">${when}</span>` : nothing}</span>` : nothing}
    </a>
    ${when ? html`<span class="ok-row-when" aria-hidden="true">${when}</span>` : nothing}
    <span class="ok-row-do">${does}</span>${problem}
  </li>`;
}

/** Keep Escape available to the control being edited or played. */
export function detailPanel({ section, kind, sign, title, actions = nothing, body, close, tabs, statement = nothing }) {
  const id = "ok-" + section + "-title";
  function escape(event) {
    if (event.key === "Escape" && !event.defaultPrevented && !event.target.closest("input, select, textarea, video")) close();
  }
  const follow = go => event => { if (plain(event)) { event.preventDefault(); go?.(); } };
  return html`<article class="ok-panel is-${section}" ?data-tabs=${Boolean(tabs)} ?data-do=${actions !== nothing} aria-labelledby=${id} @keydown=${escape}>
    ${tabs ? html`<nav class="ok-panel-tabs" aria-label=${tabs.label}>
      <a href=${tabs.back} @click=${follow(close)}>${tabs.text}</a>
      <h2 class="ok-panel-title" id=${id} tabindex="-1"><a href=${tabs.current} aria-current="page" @click=${follow(tabs.here)}>${title}</a></h2>
    </nav>` : html`<header class="ok-panel-top"><p class="ok-panel-kind">${icon(sign)}${kind}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id=${id} tabindex="-1">${title}</h2>`}
    ${statement}
    ${actions === nothing ? nothing : html`<div class="ok-panel-do">${actions}</div>`}
    ${body}
  </article>`;
}

/** What is known of an open item, one line each: [name, value, late?]. What is not known has no line. */
export function facts(items) {
  const known = items.filter(([, value]) => value);
  return known.length ? html`<dl class="ok-about">${known.map(([name, value, late]) => html`<div><dt>${name}</dt><dd ?data-late=${late}>${value}</dd></div>`)}</dl>` : nothing;
}
// Keep the way out first for initial focus, especially when confirming a deletion. The primary action is drawn on the left.
export const askEnd = (close, yes, label = T.cancel) => html`<div class="ok-ask-end">${button({ label, variant: "quiet", click: close })}${yes}</div>`;

const narrow = matchMedia("(max-width: 45rem)");
/** Whether this is a screen of one column, as a phone has. */
export const isNarrow = () => narrow.matches;
const stacked = matchMedia("(max-width: 59.99rem)");
/** Whether what opens in Inicio takes the page: the list and the one that leads do not fit side by side (home.css). */
export const isStacked = () => stacked.matches;
/**
 * On a phone what opens takes the place of the list. It starts at its beginning, wherever the list was, and the list comes
 * back where it was. The browser is told not to do it as well, because it would leave one at the height of the other.
 * Its height is noted while it moves: when something opens, the page is already another one, and shorter.
 * @param {() => boolean} [alone]  whether what opens takes that place now
 * @returns {{ opened: () => void, closed: () => void }}  to be called once it is drawn
 */
export function heights(alone = isNarrow) {
  let list = 0;
  history.scrollRestoration = "manual";
  addEventListener("scroll", () => { if (!document.body.hasAttribute("data-ok-open")) list = scrollY; }, { passive: true });
  const to = (y) => { if (alone()) scrollTo(0, y); };
  return { opened: () => to(0), closed: () => to(list) };
}
/** Tells whoever draws that the screen went from phone to computer or back: a menu is not the same in both. */
export const onNarrow = (tell) => { for (const one of [narrow, stacked]) one.addEventListener("change", tell); };

const inside = (item) => html`${item.icon ? icon(item.icon) : nothing}${item.label}${item.hint ? html`<small>${item.hint}</small>` : nothing}`;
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
 * What a menu offers on a computer. While it is open nothing in it changes place: what arrives meanwhile, as what the card of a client
 * allows, goes after what was there, and to its own place once it has closed. Above it, a press would choose another thing.
 */
const offers = directive(class extends Directive {
  update({ parentNode }, [items]) {
    const root = parentNode.closest(".dropdown-menu"), open = Boolean(root?.querySelector(":scope > [aria-expanded='true']"));
    const there = open ? this.ids.flatMap((id) => items.filter((item) => item.id === id)) : [], all = [...there, ...items.filter((item) => !there.includes(item))];
    this.ids = all.map(({ id }) => id);
    // Basecoat looks at its entries when it opens: so that the mouse marks the new ones too.
    if (open && all.length > there.length) queueMicrotask(() => root.refresh?.());
    return this.render(all);
  }
  render(items) { return repeat(items, ({ id }) => id, (item) => entry(item, "menuitem", (one) => setTimeout(one.run))); }
});

/**
 * A button that opens a list of things to do. `items`: { id, label, hint?, icon?, href?, out?, run }.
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
  return html`<div class="dropdown-menu">${button({ ...trigger, popup: "menu" })}<div data-popover popover="manual" aria-hidden="true"><div role="menu" class="ok-menu-list" aria-label=${title}>${offers(items)}</div></div></div>`;
}

export const loading = () => html`<div class="ok-wait" aria-hidden="true">${[0, 1, 2, 3, 4].map(() => html`<span><i></i><i></i></span>`)}</div>`;
export const empty = ([title, text], more = nothing) => html`<div class="ok-none">${title ? html`<b>${title}</b>` : nothing}${text ? html`<p>${text}</p>` : nothing}${more}</div>`;
export const problemLine = (text, way = nothing, id = nothing) => html`<p class="ok-problem" role="alert" id=${id}><span>${text}</span>${way}</p>`;

/** What has just been done, with the way back. It stays until the person closes it or does something else. */
export const doneLine = ({ done, name, problem, undo, dismiss, left = "", more = "" }) => html`<div role="status" class="ok-done-place">${done ? html`<div class="ok-done">
  <p><b>${name}</b>${done.title ? html`<span>${together(done.title)}</span>` : nothing}</p>
  ${done.problem ? html`<p class="ok-done-problem">${problem ?? problemText(done.problem)}</p>` : nothing}
  <div>${undo ? html`<button type="button" @click=${undo}>${T.undo}</button>` : nothing}<button type="button" class="ok-done-close" aria-label=${T.close} @click=${dismiss}>${icon("close")}</button></div>
  ${more ? html`<p class="ok-done-more">${more}</p>` : nothing}
  ${left ? html`<span class="ok-sr">${left}</span>` : nothing}</div>` : nothing}</div>`;
