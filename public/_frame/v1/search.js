// OikSys frame v1 · the search box of the top bar: the pages the
// person can open, found here without the network and shown first, then clients, tools and answers the person may see,
// from GET /api/bff/v1/buscar (oiksys-busqueda.v1), and what waits for them (search-waiting.js). shell.js asks for this file the
// first time the person uses the box, so a page that is only read never requests it. The box follows the WAI-ARIA
// combobox pattern: focus stays in the input and the result in hand is its aria-activedescendant.
import T from "./es.js";
import { el, read } from "./dom.js";
import { ask } from "./session.js";
import PAGES from "./pages.js";
import { PAGES_GROUP, TIMEOUT, WAIT, inPlace, noteOf, pagesFor, pagesOf, queryOf, resultsOf, retryDelay, searchUrl, step, together, withoutPages } from "./search-model.js";

const t = T.search;

/**
 * Gives life to the box the build left in the top bar.
 * @param {Element} box  the [data-ok-search] element
 * @param {{ from?: Element | null, menu?: Promise<object>, groups?: object, sheets?: boolean, work?: { data: object, read: Function } }} [o]  from: where the focus was before it came to the box, to give it back on
 *   Escape; menu: this person's menu, once known (menuReady of shell.js); groups: the titles of the menu's groups;
 *   work: what the server wrote for this person and the read of the page, to look through what waits for them; a page that the
 *   server did not write has neither;
 *   sheets: false where the installation has no sheets nor guides, so none of them is found.
 */
export function startSearch(box, { from = null, menu = null, groups = {}, sheets = true, work = null } = {}) {
  const part = (name) => box.querySelector(`[data-ok-search-${name}]`);
  const input = part("input"), panel = part("panel"), note = part("note"), list = part("list"), opener = part("open");
  // timer: the wait after the last key, or before the one retry of a 429 (never both: there is one timer);
  // flight: the request in the air; shown: the query the BFF's results on screen answer (null: none, they were
  // kept from an older query or could not be asked).
  // here: the pages found for what the box holds, always the first options; there: the BFF's groups on screen, and
  // answered: its last answer whole, before the pages took out what they already show (null: none on screen).
  // eager: Enter came before any result; the first one that arrives is opened.
  let timer = 0, flight = null, options = [], active = -1, shown = null, here = [], there = [], answered = null, eager = false;
  // drawn: the groups the list has now, each as text and with its links; placed: their order while the same text is looked for.
  // own: what looks through what waits for this person, once its script is here; late: whether some of it has not answered yet.
  let drawn = [], placed = [], own = null, late = false;
  const find = (query) => pagesFor(pages, query);
  const waiting = () => Boolean(timer || flight);
  // Until the menu is known the box finds the sheets and the guides; with it, also what this person's menu has.
  const addresses = sheets ? PAGES : { perfil: PAGES.perfil, all: PAGES.all };
  let known = null, guides = null, pages = pagesOf(null, addresses, t, groups);
  // The person may have typed before the menu or the titles arrived: what the box holds is looked up again with them.
  // The result in hand stays in hand, and the line only counts again when it was counting this same text.
  function refresh() {
    pages = pagesOf(known, addresses, t, groups, guides);
    const query = queryOf(input.value), found = find(query);
    if (found.length === here.length && found.every((page, i) => page.url === here[i].url)) return;
    const counts = answered && shown === query && !waiting();
    here = found;
    keeping(() => {
      if (counts) return showAnswer();
      paint(there);
      if (here.length && waiting()) say(t.searching, true);
    });
  }
  /** The result in hand is still the one in hand after `draw`. */
  function keeping(draw) {
    const inHand = options[active]?.getAttribute("href");
    draw();
    if (inHand) mark(options.findIndex((option) => option.getAttribute("href") === inHand));
  }
  // A source that was late has answered. It counts if what is on screen is still the answer to what the box holds.
  const came = () => { if (answered && shown === queryOf(input.value) && !waiting() && !panel.hidden) keeping(showAnswer); };
  if (work) import("./search-waiting.js").then(({ createWaiting }) => { own = createWaiting({ ...work, pages: PAGES, changed: came }); }, () => {
    // Without its script nobody has looked there, and it says so.
    own = { refresh() {}, find: () => ({ groups: [], failed: [t.mine], partial: [], more: [], pending: [] }) };
  }).then(came);
  const NOTYET = { groups: [], failed: [], partial: [], more: [], pending: [t.mine] };
  menu?.then((mine) => { known = mine; refresh(); }, () => {});
  // The titles of Guías, once per page and only when the person comes to the box; without them, the rest.
  if (sheets) read("/guias/titles.json").then((list) => { guides = list; refresh(); }, () => {});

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
    there = found;
    const all = [...(here.length ? [{ id: PAGES_GROUP, items: here }] : []), ...there].map((group) => ({ group, text: JSON.stringify(group) }));
    mark(-1);
    // What comes late and changes nothing leaves the same links there, up to the first group that is another: one of them may be under a finger.
    const same = all.findIndex(({ text }, i) => text !== drawn[i]?.text), kept = same < 0 ? all.length : same;
    for (const { node } of drawn.splice(kept)) node.remove();
    options = drawn.flatMap((one) => one.options);
    for (const { group, text } of all.slice(kept)) {
      const title = el("p", { class: "ok-label ok-search-group", id: `ok-search-g-${group.id}`, role: "presentation", text: group.title ?? t.groups[group.id] }), links = group.items.map((item, i) =>
        el("a", { class: "ok-search-option", role: "option", id: `ok-search-o-${options.length + i}`, href: item.url, tabindex: "-1", "aria-selected": "false" },
          el("span", { text: item.title }), item.context ? el("span", { class: "ok-meta", text: item.previous ? t.previous(item.context) : item.context }) : null));
      // What is of somebody has whose it is under it: beside it there would be no room.
      const node = el("div", { role: "group", class: group.title || group.id === "respuestas" ? "ok-search-lines" : null, "aria-labelledby": title.id }, title, ...links);
      list.append(node);
      drawn.push({ text, node, options: links });
      options.push(...links);
    }
  }
  // What the BFF answered and what waits for this person, under the pages and without repeating them, and the line that counts it all.
  function showAnswer() {
    const found = withoutPages(work ? together(answered, own ? own.find(shown, answered.mark) : NOTYET) : answered, here), groups = inPlace(found.groups, placed), line = noteOf(found, t);
    placed = groups.map((group) => group.id);
    late = Boolean(found.pending?.length);
    paint(groups);
    say(line.text, line.quiet);
    if (eager && options[0]) location.assign(options[0].getAttribute("href"));
    // Nothing else is on its way: what comes another time does not open by itself.
    if (!late) eager = false;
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
    // What was found may not be theirs, or not be there, when the box opens again: nothing of it stays, and it is asked again.
    if (waiting() || there.length || answered) { shown = answered = null; paint(); say(""); }
    settle();
    eager = false;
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
  async function look(query, again = false) {
    const mine = flight = new AbortController(), late = setTimeout(() => mine.abort(), TIMEOUT);
    timer = 0;
    try {
      const response = await ask(searchUrl(query), { signal: mine.signal });
      // A newer key or a closed box took this request back: its answer is not shown.
      if (flight !== mine) return;
      // Too many searches at once (429) is not a failure to show: the results on screen stay and the query is
      // asked once more after Retry-After. A key meanwhile takes this wait back, as it does any other.
      if (response.status === 429) {
        eager = false;
        if (!again) { timer = setTimeout(() => look(query, true), retryDelay(response.headers?.get("Retry-After"))); return; }
        // Again 429: one quiet line, and the list that was there, which is not the answer to what the box holds.
        shown = null;
        return say(t.busy);
      }
      if (!response.ok) throw new Error("http_" + response.status);
      const found = resultsOf(await response.json(), { clients: PAGES.clients });
      if (flight !== mine) return;
      shown = query;
      answered = found;
      placed = [];
      showAnswer();
    } catch {
      if (flight !== mine) return;
      shown = answered = null;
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
    here = find(query);
    eager = false;
    if (!query) { shown = ""; answered = null; paint(); return say(t.short); }
    own?.refresh();
    // The pages found are shown at once, above what the BFF had answered, which stays while the new answer
    // comes. None is in hand.
    paint(there);
    list.setAttribute("aria-busy", "true");
    // With pages found, the line of the last answer no longer counts what is on screen: it gives way, for who
    // cannot see the list. With nothing on screen it says the search is on its way.
    if (here.length) say(t.searching, true);
    else if (!options.length) say(t.searching);
    timer = setTimeout(() => look(query), WAIT);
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
    else eager = waiting() || late;
  });
  // The mouse on the panel does not take the focus out of the input, so the list stays open while it is used.
  panel.addEventListener("mousedown", (event) => event.preventDefault());
  // On a phone, closing the keyboard takes the focus nowhere: what was found stays, with the whole screen for it, until
  // the person presses outside.
  const touch = matchMedia("(hover: none)");
  box.addEventListener("focusout", (event) => { if (!box.contains(event.relatedTarget) && (event.relatedTarget || !touch.matches)) close(); });
  document.addEventListener("pointerdown", (event) => { if (touch.matches && !panel.hidden && !event.composedPath().includes(box)) close(); });
  part("close").addEventListener("click", () => close({ back: true }));

  // The person was already in the box when this file arrived, and may have typed meanwhile.
  if (document.activeElement === input) focused();
}
