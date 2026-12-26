// OikSys frame v1 · the search box of the top bar: the pages the
// person can open, found here without the network and shown first, then clients and tools the person may see,
// from GET /api/bff/v1/buscar (oiksys-busqueda.v1). shell.js asks for this file the
// first time the person uses the box, so a page that is only read never requests it. The box follows the WAI-ARIA
// combobox pattern: focus stays in the input and the result in hand is its aria-activedescendant.
import T from "./es.js";
import { el, read } from "./dom.js";
import { ask } from "./session.js";
import PAGES from "./pages.js";
import { better } from "./better.js";
import { anyRecent, recents } from "./recent.js";
import B from "./es-better.js";
import W from "./es-work.js";
import { PAGES_GROUP, PAGES_MAX, TIMEOUT, WAIT, noteOf, pagesFor, pagesOf, queryOf, resultsOf, retryDelay, searchUrl, step, withMore, withoutPages, SOURCES } from "./search-model.js";

const early = better("find") ? { recent: B.find.recent, make: B.find.do } : {};
const t = { ...T.search, groups: { ...T.search.groups, ...early } };

/**
 * Gives life to the box the build left in the top bar.
 * @param {Element} box  the [data-ok-search] element
 * @param {{ from?: Element | null, menu?: Promise<object>, groups?: object, sheets?: boolean, own?: () => object[] }} [o]  from: where the focus was before it came to the box, to give it back on
 *   Escape; menu: this person's menu, once known (menuReady of shell.js); groups: the titles of the menu's groups;
 *   own: what the page itself has on screen, found before anything else;
 *   catalogue: what this person may open, that says whether there are pieces and people to find;
 *   can, who: what this person may do and who they are, for what is offered before anything is written;
 *   sheets: false where the installation has no sheets nor guides, so none of them is found.
 */
export function startSearch(box, { from = null, menu = null, groups = {}, sheets = true, own = () => [], catalogue = [], can = [], who = "" } = {}) {
  const part = (name) => box.querySelector(`[data-ok-search-${name}]`);
  const input = part("input"), panel = part("panel"), note = part("note"), list = part("list"), opener = part("open");
  // timer: the wait after the last key, or before the one retry of a 429 (never both: there is one timer);
  // flight: the request in the air; shown: the query the BFF's results on screen answer (null: none, they were
  // kept from an older query or could not be asked).
  // here: the pages found for what the box holds, always the first options; there: the BFF's groups on screen, and
  // answered: its last answer whole, before the pages took out what they already show (null: none on screen).
  // eager: Enter came before any result; the first one that arrives is opened.
  let timer = 0, flight = null, options = [], active = -1, shown = null, here = [], there = [], answered = null, eager = false;
  // drawn: the groups the list has now, as text.
  let drawn = "[]";
  // over: whether there were more than the ones shown, as with the many rows of an application: then the line says it.
  let over = false;
  const find = (query) => { const found = pagesFor([...own(), ...pages], query, PAGES_MAX + 1); over = found.length > PAGES_MAX; return found.slice(0, PAGES_MAX); };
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
    const inHand = options[active]?.getAttribute("href"), counts = answered && shown === query && !waiting();
    here = found;
    if (counts) showAnswer();
    else { paint(there); if (here.length && waiting()) say(t.searching, true); }
    if (inHand) mark(options.findIndex((option) => option.getAttribute("href") === inHand));
  }
  menu?.then((mine) => { known = mine; refresh(); }, () => {});
  // The titles of Guías, once per page and only when the person comes to the box; without them, the rest.
  if (sheets) read("/guias/titles.json").then((list) => { guides = list; refresh(); }, () => {});

  // The pieces and the people: asked for once, with the first search. What comes later joins what is on screen.
  let extra = null;
  function askMore() {
    if (extra || !catalogue.length) return;
    const joined = () => {
      if (panel.hidden || !answered || waiting()) return;
      const inHand = options[active]?.getAttribute("href");
      showAnswer();
      if (inHand) mark(options.findIndex((option) => option.getAttribute("href") === inHand));
    };
    // Until it is known what else there is, something is on its way.
    extra = [{ id: "" }];
    import("./search-more.js").then(({ moreOf }) => {
      extra = moreOf(catalogue, t).map((one) => {
        const kept = { id: one.id };
        one.rows().then((rows) => { kept.rows = rows ?? []; }, () => { kept.failed = true; }).then(joined);
        return kept;
      });
    }).catch(() => { extra = []; }).then(joined);
  }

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
  /** Before anything is written: the last things they opened, and what they may make. Only what is known that they may. */
  function offers() {
    const items = catalogue.flatMap((group) => group.items), of = (id) => items.find((item) => item.id === id);
    const make = [can.includes("todos") && { title: B.find.todo, url: `${PAGES.home}?nuevo=1` }, can.includes("clients") && { title: W.clients.new, url: `${PAGES.clients}?nuevo=1` },
      of("administration") && { title: B.find.person, url: `${of("administration").href}?invitar=1` }, of("incidencias") && { title: B.find.problem, url: of("incidencias").href }].filter(Boolean);
    return (recent) => [{ id: "recent", items: recent.slice(0, 4) }, { id: "make", items: make }].filter((group) => group.items.length);
  }
  // Both come out together, so that nothing moves under a finger: what was opened is not said until it is known that it may
  // still be seen, and without an answer in a moment, only the rest.
  let offered = 0;
  async function offer() {
    const mine = ++offered, make = offers(), here = anyRecent(who);
    paint([]);
    if (here) say(t.searching, true);
    const recent = here ? await Promise.race([recents(who, catalogue).catch(() => []), new Promise((late) => setTimeout(late, 1_500, []))]) : [];
    if (mine !== offered || panel.hidden || queryOf(input.value)) return;
    const before = make(recent);
    paint(before);
    say(t.short, before.length > 0);
  }
  // The groups of results, each under its title: the pages first, then what the BFF answered. With none, only
  // the line that says why.
  function paint(found = []) {
    there = found;
    const all = [...(here.length ? [{ id: PAGES_GROUP, items: here }] : []), ...there], now = JSON.stringify(all);
    // What comes late and changes nothing leaves the same links there: one of them may be under a finger.
    if (now === drawn) return mark(-1);
    drawn = now;
    options = [];
    list.replaceChildren(...all.map((group) => {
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
  // What the BFF answered, under the pages and without repeating them, and the line that counts it all.
  function showAnswer() {
    const found = withoutPages(withMore(answered, extra ?? [], queryOf(input.value), here), here, over), line = noteOf(found, t), coming = extra?.some((one) => !one.rows && !one.failed);
    paint(found.groups);
    // Nothing yet, with a list on its way, is not «nothing exists».
    if (coming && !found.total) say(t.searching); else say(line.text, line.quiet);
    if (eager && options[0]) location.assign(options[0].getAttribute("href"));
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
      showAnswer();
    } catch {
      if (flight !== mine) return;
      // The server does not answer: what the lists of this person find is still shown, and the line says what is missing.
      shown = null;
      eager = false;
      answered = { groups: [], failed: SOURCES, more: [], total: 0, down: true };
      showAnswer();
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
    if (!query) { shown = ""; answered = null; if (better("find")) return offer(); paint([]); return say(t.short); }
    // The pages found are shown at once, above what the BFF had answered, which stays while the new answer
    // comes. None is in hand.
    paint(there);
    list.setAttribute("aria-busy", "true");
    askMore();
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
    // With nothing written there is no first result: only the one that has been chosen.
    if (active < 0 && !queryOf(input.value)) return;
    const sure = active < 0 ? (here.length || shown === queryOf(input.value) ? 0 : -1) : active;
    const option = waiting() && sure >= here.length ? null : options[sure];
    if (option) location.assign(option.getAttribute("href"));
    else eager = waiting();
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
