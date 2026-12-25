// OikSys frame v1 · the search box of the top bar (docs/contracts/oiksys-frame-v1.md, «Search»): the pages the
// person can open, found here without the network and shown first, then clients and tools the person may see,
// from GET /api/bff/v1/buscar (oiksys-busqueda.v1). shell.js asks for this file the
// first time the person uses the box, so a page that is only read never requests it. The box follows the WAI-ARIA
// combobox pattern: focus stays in the input and the result in hand is its aria-activedescendant.
import T from "./es.js";
import { el, read } from "./dom.js";
import PAGES from "./pages.js";
import { PAGES_GROUP, TIMEOUT, WAIT, noteOf, pagesFor, pagesOf, queryOf, resultsOf, retryDelay, searchUrl, step, withoutPages } from "./search-model.js";

const t = T.search;

/**
 * Gives life to the box the build left in the top bar.
 * @param {Element} box  the [data-ok-search] element
 * @param {{ ended?: () => void, from?: Element | null, menu?: Promise<object>, groups?: object }} [o]  ended: what the
 *   frame does when the BFF answers 401; from: where the focus was before it came to the box, to give it back on
 *   Escape; menu: this person's menu, once known (menuReady of shell.js); groups: the titles of the menu's groups.
 */
export function startSearch(box, { ended, from = null, menu = null, groups = {} } = {}) {
  const part = (name) => box.querySelector(`[data-ok-search-${name}]`);
  const input = part("input"), panel = part("panel"), note = part("note"), list = part("list"), opener = part("open");
  // timer: the wait after the last key, or before the one retry of a 429 (never both: there is one timer);
  // flight: the request in the air; shown: the query the BFF's results on screen answer (null: none, they were
  // kept from an older query or could not be asked).
  // here: the pages found for what the box holds, always the first options; there: the BFF's groups on screen.
  let timer = 0, flight = null, options = [], active = -1, shown = null, here = [], there = [];
  const waiting = () => Boolean(timer || flight);
  // Until the menu is known the box finds the sheets and the guides; with it, also what this person's menu has.
  let known = null, videos = null, pages = pagesOf(null, PAGES, t, groups);
  // Whoever types fast has written before the pages are known: what they bring is looked up again for that text.
  const refresh = () => {
    pages = pagesOf(known, PAGES, t, groups, videos);
    const query = queryOf(input.value), found = pagesFor(pages, query);
    if (panel.hidden || !query || found.map((page) => page.url).join() === here.map((page) => page.url).join()) return;
    here = found;
    paint(there);
  };
  menu?.then((mine) => { known = mine; refresh(); }, () => {});
  // The titles of the videos of Guías, once per page and only when the person comes to the box; without them, the rest.
  read("/guias/videos.json").then((list) => { videos = list; refresh(); }, () => {});

  function mark(index) {
    options[active]?.setAttribute("aria-selected", "false");
    active = index;
    const option = options[active];
    if (!option) return input.removeAttribute("aria-activedescendant");
    option.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView?.({ block: "nearest" });
  }
  function say(text, quiet = false) {
    note.textContent = text;
    note.classList.toggle("ok-sr", quiet);
  }
  // The groups of results, each under its title: the pages first, then what the BFF answered. With none, only
  // the line that says why.
  function paint(found = []) {
    options = [];
    there = found;
    list.replaceChildren(...[...(here.length ? [{ id: PAGES_GROUP, items: here }] : []), ...there].map((group) => {
      const title = el("p", { class: "ok-label ok-search-group", id: `ok-search-g-${group.id}`, role: "presentation", text: t.groups[group.id] });
      return el("div", { role: "group", "aria-labelledby": title.id }, title, ...group.items.map((item) => {
        const option = el("a", { class: "ok-search-option", role: "option", id: `ok-search-o-${options.length}`, href: item.url, tabindex: "-1", "aria-selected": "false" },
          el("span", { text: item.title }), item.context ? el("span", { class: "ok-meta", text: item.context }) : null);
        options.push(option);
        return option;
      }));
    }));
    mark(-1);
  }
  function settle() {
    clearTimeout(timer);
    timer = 0;
    flight?.abort();
    flight = null;
    list.removeAttribute("aria-busy");
  }

  function open() {
    box.setAttribute("data-open", "");
    panel.hidden = false;
    input.setAttribute("aria-expanded", "true");
    opener.setAttribute("aria-expanded", "true");
  }
  function close({ back = false } = {}) {
    // A search left half-way is asked again when the person comes back.
    if (waiting()) shown = null;
    settle();
    mark(-1);
    panel.hidden = true;
    box.removeAttribute("data-open");
    input.setAttribute("aria-expanded", "false");
    opener.setAttribute("aria-expanded", "false");
    if (!back) return;
    // The focus goes back where it was; on a narrow screen that is the button that opened the box.
    input.blur();
    (from?.isConnected && from !== input ? from : opener).focus();
  }

  // `again`: this is the one retry of a query the BFF answered 429 to.
  async function ask(query, again = false) {
    const mine = flight = new AbortController(), late = setTimeout(() => mine.abort(), TIMEOUT);
    timer = 0;
    try {
      const response = await fetch(searchUrl(query), { credentials: "same-origin", cache: "no-store", signal: mine.signal });
      // A newer key or a closed box took this request back: its answer is not shown.
      if (flight !== mine) return;
      if (response.status === 401) { close(); return void ended?.(); }
      // Too many searches at once (429) is not a failure to show: the results on screen stay and the query is
      // asked once more after Retry-After. A key meanwhile takes this wait back, as it does any other.
      if (response.status === 429) {
        if (!again) { timer = setTimeout(() => ask(query, true), retryDelay(response.headers?.get("Retry-After"))); return; }
        // Again 429: one quiet line, and the list that was there, which is not the answer to what the box holds.
        shown = null;
        return say(t.busy);
      }
      if (!response.ok) throw new Error("http_" + response.status);
      const found = withoutPages(resultsOf(await response.json(), { clients: PAGES.clients }), here);
      if (flight !== mine) return;
      shown = query;
      paint(found.groups);
      const line = noteOf(found, t);
      say(line.text, line.quiet);
    } catch {
      if (flight !== mine) return;
      shown = null;
      paint();
      say(t.failed);
    } finally {
      clearTimeout(late);
      // While the retry of a 429 waits, the list is still on its way.
      if (flight === mine) { flight = null; if (!timer) list.removeAttribute("aria-busy"); }
    }
  }
  // What the box holds changed: wait for the person to stop, and take back what was being asked.
  function typed() {
    settle();
    open();
    const query = queryOf(input.value);
    here = pagesFor(pages, query);
    if (!query) { shown = ""; paint(); return say(t.short); }
    // The pages found are shown at once, above what the BFF had answered, which stays while the new answer
    // comes. None is in hand.
    paint(there);
    list.setAttribute("aria-busy", "true");
    // With pages found, the line of the last answer no longer counts what is on screen: it gives way, for who
    // cannot see the list. With nothing on screen it says the search is on its way.
    if (here.length) say(t.searching, true);
    else if (!options.length) say(t.searching);
    timer = setTimeout(() => ask(query), WAIT);
  }
  // The focus is in the box: show what there is, or ask if the text is not the one the list answers.
  function focused() {
    open();
    if (queryOf(input.value) !== shown && !waiting()) typed();
  }

  input.addEventListener("input", typed);
  input.addEventListener("focus", (event) => {
    if (event.relatedTarget && !box.contains(event.relatedTarget)) from = event.relatedTarget;
    focused();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (panel.hidden) return;
      event.preventDefault();
      return close({ back: true });
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (panel.hidden) return focused();
      return mark(step(active, options.length, event.key === "ArrowDown" ? 1 : -1));
    }
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    // Enter goes to the result in hand, or to the first one. The pages found answer what the box holds from the
    // first moment. The BFF's results do not while they are being replaced: none of them is taken then. Kept
    // from an older query (shown is not this text), only one the person chose, never «the first one».
    const sure = active < 0 ? (here.length || shown === queryOf(input.value) ? 0 : -1) : active;
    const option = waiting() && sure >= here.length ? null : options[sure];
    if (option) location.assign(option.getAttribute("href"));
  });
  // The mouse on the panel does not take the focus out of the input, so the list stays open while it is used.
  panel.addEventListener("mousedown", (event) => event.preventDefault());
  box.addEventListener("focusout", (event) => { if (!box.contains(event.relatedTarget)) close(); });
  part("close").addEventListener("click", () => close({ back: true }));

  // The person was already in the box when this file arrived, and may have typed meanwhile.
  if (document.activeElement === input) focused();
}
