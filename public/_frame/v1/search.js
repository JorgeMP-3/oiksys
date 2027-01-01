// OikSys frame v1 · the search, in the layer that «Buscar», «/» and Ctrl or ⌘+K open over any page (search-open.js asks for this
// file the first time). One list, where each thing has its picture, its name and a line with what it is and of whom: the pages
// that the person can open, found here without the network; the clients, contacts, answers, tools and people that they may see,
// from GET /api/bff/v1/buscar (oiksys-busqueda.v1); what waits for them (search-waiting.js), and the answers of Ayuda
// (search-help.js). It follows the WAI-ARIA combobox pattern: the focus stays in the field, and the one in hand is its
// aria-activedescendant.
import T from "./es.js";
import { el, read } from "./dom.js";
import { ask } from "./session.js";
import { lookOf } from "./search-look.js";
import { noMatch } from "./search-empty.js";
import PAGES from "./pages.js";
import { mostOf, namesOf, seen, shareOf } from "./search-words.js";
import { MOST, PAGES_GROUP, TIMEOUT, WAIT, byTurns, clientsOf, count, fill, inHelp, inPlace, isNothing, noteOf, pagesFor, pagesOf, queryOf, resultsOf, retryDelay, searchUrl, step, together, withoutPages } from "./search-model.js";

const t = T.search;
// How long the first list waits for the clients, and for the applications the second look and, in the first one, what only speaks of what was written, in ms.
const WAITS = 600;

/**
 * Gives life to the layer the build left in the bar.
 * @param {Element} box  the [data-ok-search] element
 * @param {{ layer?: HTMLDialogElement, menu?: Promise<object>, groups?: object, sheets?: boolean, work?: { data: object, read: Function, send: Function, drafts: object, session: Function, returned: Function } }} [o]  menu: this person's menu,
 *   once known (menuReady of shell.js); groups: the titles of the menu's groups; work: what the server wrote for this person and the reads
 *   of the page, for what waits for them and for the help; a page that the server did not write has neither;
 *   sheets: false where the installation has no sheets nor guides, so none of them is found.
 * @returns {{ opened: () => void }}  to say that the layer has just been opened
 */
export function startSearch(box, { layer: mounted = null, menu = null, groups = {}, sheets = true, work = null } = {}) {
  const part = (name) => (mounted ?? box).querySelector(`[data-ok-search-${name}]`);
  // A page opened before an update has no place for what is said before the results: they are shown without it.
  const input = part("input"), note = part("note"), lead = part("lead") ?? {}, list = part("list"), layer = mounted ?? part("layer");
  // timer: the wait after the last key, or before the one retry of a 429 (never both: there is one timer);
  // flight: the request in the air; shown: the query the BFF's results on screen answer (null: none, they were
  // kept from an older query or could not be asked).
  // here: the pages found for what the field holds, always the first ones, but for the second look, that has one order for everything; there: the groups under them, and
  // answered: the last answer of the BFF whole, before the pages took out what they already show (null: none on screen).
  // alone: nothing had all the words of that query, and what is on screen, or on its way, was looked for with this one alone. Empty: with all of them.
  // eager: Enter came before any result; the first one that arrives is opened.
  let timer = 0, flight = null, options = [], active = -1, shown = null, here = [], there = [], answered = null, alone = "", eager = false;
  // chosen: the person has moved to the one in hand. Until then it is the first, whichever it is.
  // drawn: the groups the list has now, each as text and with its links; placed: their order while the same text is looked for.
  // own and help: what looks through what waits for this person and through Ayuda, once their scripts are here; late: whether some of it has not answered yet.
  let chosen = false, drawn = [], placed = [], own = null, help = null, late = false;
  // patience: until it ends, what only speaks of what was written waits for the ones that have not answered; held: whether something is waiting so.
  let patience = 0, held = false;
  // The options that open over this page.
  const pieces = new WeakSet();
  const waiting = () => Boolean(timer || flight);
  // Until the menu is known it finds the sheets and the guides; with it, also what this person's menu has. Where the server wrote
  // the page, search-help.js finds them better, by what they say.
  const addresses = sheets && !work ? PAGES : { perfil: PAGES.perfil, all: PAGES.all, ...(sheets ? { conexiones: PAGES.conexiones } : {}) };
  let known = null, guides = null, pages = pagesOf(null, addresses, t, groups);
  // With nothing to look for yet, the clients of this person, and then what they have first in their menu. `first`: those clients,
  // read each time it opens, because they may have lost one; null, that they have not come, and nothing moves under whoever is about to press.
  let first = work ? null : [], directory = null, empty = null;
  const find = (query) => (query ? pagesFor(pages, query) : first ? [...first, ...pages].slice(0, MOST) : []);
  function clients() {
    if (!work) return;
    first = null;
    const mine = directory = work.read("/api/bff/v1/my-clients").catch(() => null);
    Promise.race([mine, new Promise((done) => { setTimeout(done, WAITS, null); })]).then((body) => {
      if (directory !== mine) return;
      first = clientsOf(body, PAGES.clients, t);
      if (layer.open && !queryOf(input.value)) typed();
    });
  }
  // The person may have typed before the menu or the titles arrived: what the field holds is looked up again with them.
  // The one in hand stays in hand, and the line only counts again when it was counting this same text.
  function refresh() {
    pages = pagesOf(known, addresses, t, groups, guides);
    if (!layer.open) return;
    const query = queryOf(input.value), found = alone ? [] : find(query);
    if (found.length === here.length && found.every((page, i) => page.url === here[i].url)) return;
    const counts = answered && shown === query && !waiting();
    here = found;
    keeping(() => {
      if (counts) return showAnswer();
      paint(there);
      if (query && here.length && waiting()) say(t.searching, true);
    });
  }
  /** The one the person chose is still in hand after `draw`; if they have not, the first that answers what the field holds. */
  function keeping(draw) {
    const inHand = chosen ? options[active]?.getAttribute("href") : null;
    draw();
    const at = inHand ? options.findIndex((option) => option.getAttribute("href") === inHand) : -1;
    chosen = at >= 0;
    mark(chosen ? at : here.length || (options.length && shown === queryOf(input.value)) ? 0 : -1);
  }
  // A source that was late has answered. It counts if what is on screen is still the answer to what the field holds. `heard`: the second look waits for it.
  let heard = null;
  const came = () => { heard?.(); if (layer.open && answered && shown === queryOf(input.value) && !waiting()) keeping(showAnswer); };
  const nothing = (what) => ({ groups: [], failed: [], partial: [], more: [], pending: [], ...what });
  const NOTYET = { own: nothing({ pending: [t.groups.inicio] }), help: { found: [], pending: true, failed: false } };
  if (work) {
    // Without its script nobody has looked there, and it says so.
    import("./search-waiting.js").then(({ createWaiting }) => { own = createWaiting({ ...work, pages: PAGES, changed: came }); }, () => { own = { refresh() {}, find: () => nothing({ failed: [t.groups.inicio] }) }; }).then(came);
    import("./search-help.js").then(({ createHelp }) => { help = createHelp({ ...work, page: PAGES.guias, changed: came }); }, () => { help = { find: () => ({ found: [], pending: false, failed: true }) }; }).then(came);
  }
  // unread: how many of these two have not come. Until then nobody knows that no page has what was looked for.
  let unread = 0;
  const brings = (from, keep) => { unread++; from.then((it) => { unread--; keep(it); refresh(); }, () => { unread--; }).then(came); };
  if (menu) brings(menu, (mine) => { known = mine; });
  // The titles of Guías, once per page and only when the person searches; without them, the rest.
  if (sheets && !work) brings(read("/guias/titles.json"), (titles) => { guides = titles; });

  function mark(index) {
    options[active]?.setAttribute("aria-selected", "false");
    active = index;
    const option = options[active];
    if (!option) return input.removeAttribute("aria-activedescendant");
    option.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", option.id);
    if (chosen) option.scrollIntoView?.({ block: "nearest" });
  }
  function say(text, quiet = false) {
    note.textContent = text;
    note.classList.toggle("ok-sr", quiet);
  }
  // What was found: the pages first, then the rest, one under another. With nothing, only the line that says why. `before`: what is read first.
  function paint(found = [], before = "", askHere = false) {
    if (!askHere) { empty?.remove(); empty = null; }
    else empty ??= noMatch(work, list, shown, answered.known);
    there = found;
    lead.textContent = before;
    const all = [...(here.length ? [{ id: PAGES_GROUP, items: here }] : []), ...there].map((group) => ({ group, text: JSON.stringify(group) }));
    // What comes late and changes nothing leaves the same links there, up to the first group that is another: one of them may be under a finger.
    const same = all.findIndex(({ text }, i) => text !== drawn[i]?.text), kept = same < 0 ? all.length : same;
    for (const { node } of drawn.splice(kept)) node.remove();
    options = drawn.flatMap((one) => one.options);
    for (const { group, text } of all.slice(kept)) {
      const links = group.items.map((item, i) => el("a", { class: "ok-search-option", role: "option", id: `ok-search-o-${options.length + i}`, href: item.url, tabindex: "-1", "aria-selected": "false", ...(item.out ? { target: "_blank", rel: "noopener" } : {}) },
        lookOf(item.look), el("span", {}, el("b", { text: item.title }), item.context ? el("small", { text: item.context }) : null)));
      for (const [i, item] of group.items.entries()) if (item.row) { pieces.add(links[i]); links[i].addEventListener("click", (event) => large(event, item)); }
      const node = el("div", { role: "presentation" }, ...links);
      list.append(node);
      drawn.push({ text, node, options: links });
      options.push(...links);
    }
    input.setAttribute("aria-expanded", String(options.length > 0));
  }
  // Everything that has answered, under the pages and without repeating them, and the line that counts it all.
  function showAnswer() {
    const text = alone || shown, order = alone ? shareOf(shown) : undefined, mine = alone ? find(alone) : here;
    const all = work ? together(answered, own ? own.find(text, answered.mark, order) : NOTYET.own, help ? help.find(text, order) : NOTYET.help, { page: PAGES.guias, t }) : answered;
    const found = withoutPages(all, mine), most = !alone && !unread && isNothing(found) && queryOf(mostOf(shown, first?.map(({ title }) => title)));
    if (most) return void look(shown, { word: most });
    const offer = inHelp(found, text, PAGES.guias, t), whole = !patience || !found.pending?.length;
    const ordered = offer ? [{ id: "offer", items: [offer] }] : alone ? byTurns([{ id: PAGES_GROUP, items: mine }, ...found.groups].filter(({ items }) => items.length), placed, order) : inPlace(found.groups, placed, namesOf(seen(text)), whole);
    held = !whole && ordered.length < found.groups.length;
    const line = noteOf(held ? { ...found, total: count(ordered) + mine.length } : found, t);
    placed = offer ? [] : ordered.map((group) => group.ids ?? group.id);
    late = Boolean(found.pending?.length);
    // Ayuda is still the last option. The places to ask are never themselves search hits, even for Enter.
    const askHere = work && !unread && offer && isNothing(found) && !found.more.length && answered.directory;
    paint(ordered, alone && found.total ? fill(t.fewer, { word: alone }) : "", askHere);
    // The title above the places to ask has already announced the empty result.
    say(askHere ? "" : line.text, line.quiet);
    // Nothing else is on its way: what comes another time does not open by itself. And an offer is not what was looked for.
    if (eager && options[0] && !offer) go(options[0]);
    if (!late) eager = false;
  }
  /**
   * A piece opens over this page, in large (layer.js, where the document says). Without that, or for whoever presses for another tab, its link leads to its application.
   * It was found a while ago: its application says first whether it is still theirs. If it is not, the list is asked for again; if nobody says, its link leads there.
   */
  async function large(event, { url, row }) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const query = input.value;
    list.setAttribute("aria-busy", "true");
    try {
      const { openLayer, stillTheirs } = await import(box.dataset.okPiece), still = await stillTheirs(row);
      // They have closed it, or are looking for something else.
      if (!layer.open || input.value !== query) return;
      if (still === false) return again(true);
      layer.close();
      if (still) await openLayer({ series: [row] }); else location.assign(url);
    } catch { location.assign(url); }
  }
  /** What was found may not be theirs any more: it is asked for again, and what is on screen gives way. With `sure`, nothing stays meanwhile. */
  function again(sure = false) {
    if (!layer.open) return;
    const query = queryOf(input.value);
    settle();
    empty?.remove(); empty = null;
    clients();
    if (!query) return;
    own?.refresh();
    shown = null;
    if (sure) { answered = null; paint(); }
    list.setAttribute("aria-busy", "true");
    return look(query);
  }
  work?.returned?.(again);
  /** What opens over this page, or beside it in another program, is pressed. */
  const go = (option) => (option.getAttribute("target") || pieces.has(option) ? option.click() : location.assign(option.getAttribute("href")));
  function settle() {
    clearTimeout(timer);
    clearTimeout(patience);
    timer = patience = 0;
    flight?.abort();
    flight = null;
    list.removeAttribute("aria-busy");
  }

  // What was found may not be theirs, or not be there, when it opens again: nothing of it stays, and it is asked again.
  layer.addEventListener("close", () => {
    settle();
    shown = answered = null;
    alone = "";
    eager = chosen = false;
    here = [];
    directory = null;
    input.value = "";
    paint();
    mark(-1);
    say("");
  });

  // `again`: this is the one retry of a query the BFF answered 429 to. `word`: the second look, with that word of it alone, when nothing has them all.
  // It is one request more for each query, and no other after it: a 429 is not asked again, and Enter does not open by itself what was not asked for.
  async function look(query, { again = false, word = "" } = {}) {
    const mine = flight = new AbortController(), end = setTimeout(() => mine.abort(), TIMEOUT), text = word || query;
    timer = 0;
    alone = word;
    here = word ? [] : find(text);
    if (word) { shown = null; eager = false; list.setAttribute("aria-busy", "true"); if (!options.length) say(t.searching); }
    own?.ask?.(text);
    try {
      const response = await ask(searchUrl(text, word && query), { signal: mine.signal });
      // A newer key or a closed layer took this request back: its answer is not shown.
      if (flight !== mine) return;
      // Too many searches at once (429) is not a failure to show: the results on screen stay and the query is
      // asked once more after Retry-After. A key meanwhile takes this wait back, as it does any other.
      if (response.status === 429) {
        eager = false;
        if (!again && !word) { timer = setTimeout(() => look(query, { again: true }), retryDelay(response.headers?.get("Retry-After"))); return; }
        // Again 429: one quiet line, and the list that was there, which is not the answer to what the field holds.
        shown = null;
        return say(t.busy);
      }
      if (!response.ok) throw new Error("http_" + response.status);
      const body = await response.json(), found = resultsOf(body, { clients: PAGES.clients }, t, word ? shareOf(query) : null);
      const searched = (id) => body.fuentes.some((source) => source?.fuente === id && source.estado === "ok");
      found.directory = searched("clientes");
      found.known = searched("respuestas");
      // What has more of the question goes first, whoever finds it: the ones that are about to answer are waited for, a moment.
      if (word && own && help && flight === mine) await new Promise((done) => {
        const late = setTimeout(done, WAITS);
        heard = () => { if (flight === mine && (own.find(word, found.mark).pending.length || help.find(word).pending)) return; clearTimeout(late); done(); };
        heard();
      });
      if (flight !== mine) return;
      flight = null;
      shown = query;
      answered = found;
      placed = [];
      clearTimeout(patience);
      patience = work && !word ? setTimeout(() => { patience = 0; if (held) came(); }, WAITS) : 0;
      keeping(showAnswer);
    } catch {
      if (flight !== mine) return;
      shown = answered = null;
      keeping(paint);
      say(t.failed);
    } finally {
      clearTimeout(end);
      if (flight === mine) flight = null;
      // While the retry of a 429 waits, the list is still on its way.
      if (!waiting()) list.removeAttribute("aria-busy");
    }
  }
  // What the field holds changed: wait for the person to stop, and take back what was being asked.
  function typed() {
    settle();
    alone = "";
    const query = queryOf(input.value);
    here = find(query);
    eager = chosen = false;
    if (!query) { shown = answered = null; keeping(paint); return say(input.value.trim() ? t.short : ""); }
    own?.refresh();
    shown = null;
    // The pages found are shown at once, above what the BFF had answered, which stays while the new answer comes.
    const before = there.filter(({ id }) => id !== "offer");
    keeping(() => paint(before));
    part("panel").scrollTop = 0;
    list.setAttribute("aria-busy", "true");
    // With pages found, the line of the last answer no longer counts what is on screen: it gives way, for who
    // cannot see the list. With nothing on screen it says the search is on its way.
    if (here.length) say(t.searching, true);
    else if (!options.length) say(t.searching);
    timer = setTimeout(() => look(query), WAIT);
  }

  input.addEventListener("input", typed);
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!options.length) return;
      chosen = true;
      return mark(step(active, options.length, event.key === "ArrowDown" ? 1 : -1));
    }
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    // The pages found answer what the field holds from the first moment. The rest does not while it is being replaced: none of it is taken then.
    const option = waiting() && active >= here.length ? null : options[active];
    if (option) go(option);
    else eager = !alone && (waiting() || late);
  });
  part("close").addEventListener("click", () => layer.close());
  // A press outside closes it. Not a text that is being selected and ends outside.
  let outside = false;
  layer.addEventListener("pointerdown", (event) => { outside = event.target === layer; });
  layer.addEventListener("click", (event) => { if (outside && event.target === layer) layer.close(); });
  // The mouse on the list does not take the focus out of the field.
  part("panel").addEventListener("mousedown", (event) => { if (!event.target.closest(".ok-search-empty")) event.preventDefault(); });
  // What is found on this same page takes them there, and the layer is not left over it.
  addEventListener("hashchange", () => layer.open && layer.close());

  return { opened: () => { if (layer.open) { clients(); typed(); } } };
}
