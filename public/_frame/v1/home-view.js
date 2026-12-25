// OikSys frame v1 · Inicio, drawn with lit-html. What the rows are is in home-model.js, what a person has chosen in
// home-state.js and what a button does in work-actions.js: here there are no requests, no permissions and no rules.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import T from "./es-work.js";
import { flat, addressOf } from "./home-model.js";
import { clientPageOf } from "./client-id.js";
import PAGES from "./pages.js";
import { problemText, wayOut } from "./work-actions.js";
import { longDay, longMoment, shortDay, shortMoment } from "./work-dates.js";
import { ask, askEnd, button, closeButton, doneLine, empty, enter, facts, focusRow, icon, linkButton, loading, menu, onNarrow, plain, problemLine, heights, settling, walk } from "./work-controls.js";

const t = T.home, a = T.actions;
const SOURCE_ICON = { tasks: "task", pieces: "piece", reception: "chat", ads: "ads", offers: "signal", notifications: "notice", agents: "agent", clients: "clients", ready: "piece" };
// The first of these a row admits is its button in the list; the panel has them all.
const FIRST = ["review", "seen", "see", "open", "openPlane"];
const names = (people) => people.map((person) => person.name).join(", ");

/**
 * @param {Element} place
 * @param {{ home: object, data: object, read: (url: string) => Promise<any>, notes?: { id: string, href?: string }[] }} o
 */
export function mountHome(place, { home, data, read, notes = [] }) {
  const left = settling(place), at = heights();
  // What is only of this screen: their clients, where nothing sends rows yet or none is registered.
  const ui = { clients: null, older: false }, seen = { open: null, focus: null, together: false, rows: 0 };
  const set = (change) => { Object.assign(ui, change); draw(); };

  // Where nothing sends rows yet: this company has none of the applications that would.
  const bare = () => Object.values(home.state().sources).every(({ kind }) => kind === "absent");
  // With something to list, the clients are only asked for by whoever may register the first one.
  const wanted = () => bare() || data.can?.includes("clients");
  const readClients = () => wanted() && read("/api/bff/v1/my-clients").then((body) => set({ clients: (body.clients ?? []).map(({ id, name }) => ({ id, name })) }), (error) => { if ([403, 404].includes(error?.status)) set({ clients: [] }); });

  // ── The list ──────────────────────────────────────────────────────────────
  /** The button of a row in the list. A decision and a signal open; the rest is done there and then. */
  function rowButton(row, view, disabled) {
    const id = FIRST.find((one) => row.actions.includes(one));
    if (!id) return nothing;
    if (["review", "see"].includes(id)) return button({ label: a[id], about: row.title, click: () => home.go({ view, open: row.key }) });
    if (id === "openPlane" || id === "open") return row.href ? linkButton({ label: a.open, href: row.href, out: row.out }) : nothing;
    return button({ label: a[id], about: row.title, disabled, click: () => home.act(id, row.key) });
  }
  function problemOfRow(row, problem) {
    const way = wayOut(problem);
    return problemLine(problemText(problem), way === "retry" ? html`<button type="button" @click=${() => home.act(problem.action, row.key)}>${T.retry}</button>`
      : way === "check" ? html`<button type="button" @click=${() => home.check(row.key)}>${a.check}</button>` : nothing);
  }
  function rowOf(row, view, open) {
    const state = home.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), late = row.urgency === "late";
    const when = row.due ? shortDay(row.due) : row.at ? shortMoment(row.at) : "";
    return html`<li class="ok-row" data-key=${row.key} ?data-open=${open} ?data-busy=${busy} ?data-new=${row.unread}>
      <span class="ok-row-source" title=${t.sources[row.source]}>${icon(SOURCE_ICON[row.source])}</span>
      <a class="ok-row-main" href=${addressOf(location.search, { view, open: row.key }) || location.pathname} aria-current=${open ? "true" : nothing} @click=${(event) => { if (plain(event)) { event.preventDefault(); home.go({ view, open: open ? null : row.key }); } }}>
        <b>${row.title}</b>
        <span class="ok-row-context">${row.context ? html`<span>${row.context}</span>` : nothing}${when ? html`<span class="ok-row-when-in" ?data-late=${late}>${when}</span>` : nothing}</span>
      </a>
      ${when ? html`<span class="ok-row-when" ?data-late=${late} aria-hidden="true">${when}</span>` : nothing}
      <span class="ok-row-do">${rowButton(row, view, busy)}</span>
      ${problem && !open ? problemOfRow(row, problem) : nothing}
    </li>`;
  }
  /** What a company that has just started has not done yet: only for whoever can do it, and while there is nothing else to see. */
  function start() {
    const page = data.catalogue?.flatMap((group) => group.items).find((item) => item.id === "clients")?.href;
    if (!page || !data.can?.includes("clients") || !ui.clients || ui.clients.length) return nothing;
    return html`<section aria-labelledby="ok-g-start"><h2 class="ok-group" id="ok-g-start">${t.start.name}</h2><ul class="ok-rows"><li class="ok-client"><a class="ok-row-main" href=${page}><b>${t.start.client[0]}</b><span class="ok-row-context"><span>${t.start.client[1]}</span></span></a></li></ul></section>`;
  }
  function list(view, open) {
    const state = home.state(), lists = home.lists(), sources = Object.entries(state.sources), of = (kind) => sources.filter(([, source]) => source.kind === kind).map(([id]) => id);
    const waiting = of("loading").length > 0, down = of("down"), none = !flat(lists, view).length, mine = view === "mine", late = home.late();
    const rows = (items) => html`<ul class="ok-rows">${repeat(items, (row) => row.key, (row) => rowOf(row, view, row.key === open))}</ul>`;
    const group = (id, name, count, content, late = false) => html`<section aria-labelledby="ok-g-${id}"><h2 class="ok-group" id="ok-g-${id}" ?data-late=${late}>${name} <span>${count}</span></h2>${content}</section>`;
    // What this person can put right about their own account: one line above the list, with where it is done.
    const gone = state.gone ? html`<p class="ok-own-note" role="status"><span>${state.gone.unsure ? t.unsure : t.gone}</span><button type="button" class="ok-note-close" aria-label=${T.close} @click=${home.dismiss}>${icon("close")}</button></p>` : nothing;
    const own = mine ? notes.map(({ id, href, what }) => { const [said, way] = what ? t.notes[id](what) : t.notes[id]; return html`<p class="ok-own-note"><span>${said}</span>${href ? html`<a href=${href}>${way}</a>` : nothing}</p>`; }) : nothing;
    if (!state.together) return html`<section class="ok-list-area" aria-label=${t.views[view]} aria-busy="true">${gone}${own}${loading()}</section>`;
    return html`<section class="ok-list-area" aria-label=${t.views[view]} aria-busy=${String(waiting)} @keydown=${walk}>
      ${late ? html`<p class="ok-own-note is-late" role="status"><span>${t.held[view](late)}</span><button type="button" @click=${home.show}>${a.see}</button></p>` : nothing}
      ${gone}${own}
      ${!navigator.onLine && state.read ? html`<p class="ok-problem is-list" role="status"><span>${t.offline(shortMoment(state.read))}</span></p>` : down.length ? html`<p class="ok-problem is-list" role="alert"><span>${t.missing(new Intl.ListFormat("es").format(down.map((id) => t.missingNames[id])))}</span><button type="button" @click=${() => down.forEach((id) => home.load(id))}>${T.retry}</button></p>` : nothing}
      ${mine ? repeat(lists.mine, ({ id }) => id, ({ id, rows: items }) => group(id, t.groups[id], items.length, rows(items), id === "late")) : none ? nothing : rows(flat(lists, view))}
      ${!none ? nothing : waiting ? loading() : down.length ? nothing : html`${empty(t.empty[view])}${mine ? start() : nothing}`}
      ${/* With no rows to come, the page has their clients and not only a sentence. */ mine && bare() && ui.clients?.length
        ? group("clients", t.clients, ui.clients.length, html`<ul class="ok-rows">${ui.clients.map((one) => html`<li class="ok-client"><a class="ok-row-main" href=${clientPageOf(one.id, PAGES.clients)}><b>${one.name}</b></a></li>`)}</ul>`) : nothing}
      ${view !== "arrived" || !lists.seen.length ? nothing : ui.older ? group("seen", t.seen, lists.seen.length, rows(lists.seen)) : html`<button class="ok-older" type="button" @click=${() => set({ older: true })}>${t.seen} <span>${lists.seen.length}</span></button>`}
      ${mine ? sources.map(([id, source]) => (source.next ? html`<button class="ok-older" type="button" @click=${() => home.load(id, true)}>${t.older}</button>` : nothing)) : nothing}
      ${view === "arrived" ? sources.map(([, { all }]) => (all ? html`<a class="ok-older" href=${all} target="_blank" rel="noopener">${t.allInPlane}</a>` : nothing)) : nothing}
    </section>`;
  }

  // ── The open item ─────────────────────────────────────────────────────────
  const askApprove = (row) => ask({ title: t.confirm.title(row.name), text: t.confirm.text, body: (shut) => askEnd(shut, button({ label: t.confirm.action, variant: "primary", click: () => { shut(); home.act("approve", row.key); } })) });
  function panel(row, view) {
    const state = home.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), has = (id) => row.actions.includes(id);
    const main = ["approve", "seen"].find(has), page = clientPageOf(row.client?.id, PAGES.clients), clientOf = (one) => { const href = clientPageOf(one?.id, PAGES.clients); return href ? html`<a href=${href}>${one.name}</a>` : one?.name; }, close = () => home.go({ view, open: null }), said = row.source === "reception" || row.kind === "notice";
    const rest = has("openPlane") && row.href ? [{ id: "plane", label: a.openPlane, icon: "out", href: row.href, out: true }] : [];
    const own = [
      main ? button({ label: a[main], variant: "primary", disabled: busy, click: main === "approve" ? () => askApprove(row) : () => home.act(main, row.key) }) : nothing,
      has("see") && page ? linkButton({ label: a.openClient, href: page, variant: "primary" }) : has("see") && (row.source === "ready" || !row.ads?.some((ad) => ad.client)) ? linkButton({ label: a.open, href: row.href, variant: "primary" }) : nothing,
      has("open") && row.href ? linkButton({ label: a.open, href: row.href }) : nothing,
    ];
    // «…» alone does not say what can be done: with no other button, the first of what it had is the button.
    const alone = own.every((one) => one === nothing) ? rest.shift() : null;
    return html`<article class="ok-panel" aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${icon(SOURCE_ICON[row.source])}${t.sources[row.source]}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1">${row.title}</h2>
      <div class="ok-panel-do">
        ${own}
        ${alone ? linkButton(alone) : nothing}
        ${rest.length ? menu({ title: T.more, items: rest, trigger: { label: T.more, icon: "dots", only: true } }) : nothing}
      </div>
      ${problem ? problemOfRow(row, problem) : nothing}
      ${facts([
        [t.facts.client, row.client && clientOf(row.client)], [t.facts.due, row.due && (row.urgency === "late" ? t.late(longDay(row.due)) : longDay(row.due)), row.urgency === "late"],
        [t.facts.who, row.kind === "work" ? names(row.people) || t.nobody : names(row.people)], [t.facts.author, row.author], [t.facts.format, row.format], [row.kind === "signal" ? t.facts.from_ : t.facts.since, row.since && (longDay(row.since) || longMoment(row.since))],
        [t.facts.from, row.sender], [t.facts.channel, row.source === "reception" && row.channel], [t.facts.received, said ? longMoment(row.at) : ""],
      ])}
      ${!row.body ? nothing : said ? html`<blockquote class="ok-said-text">${row.body}</blockquote>` : html`<p class="ok-panel-text">${row.body}</p>`}
      ${row.ads?.length ? html`<ul class="ok-panel-list">${row.ads.map((ad) => html`<li><b>${ad.name}</b>${ad.about || ad.client || ad.since ? html`<small>${[ad.client && row.client?.id !== ad.client.id ? clientOf(ad.client) : "", ad.about, ad.since && t.sinceDay(longDay(ad.since) || longMoment(ad.since))].filter(Boolean).map((part) => html`<span>${part}</span>`)}</small>` : nothing}</li>`)}</ul>` : nothing}
    </article>`;
  }

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    const state = home.state(), { view, focus, done } = state, lists = home.lists(), found = state.open ? home.find(state.open) : null;
    const row = found && { ...found, ...flat(lists, "mine").find((one) => one.key === found.key) };
    const open = row ? row.key : null, opened = open !== seen.open;
    render(html`<div class="ok-split" ?data-side=${Boolean(open)}>
      ${list(view, state.open)}
      ${keyed(open, row ? panel(row, view) : nothing)}
      ${doneLine({ done, name: done && a.did[done.action], dismiss: home.dismiss, left: t.left(flat(lists, view)?.length ?? 0) })}
    </div>`, place);
    const rows = flat(lists, view).length;
    // Another view is another list: nothing comes up under the finger there.
    if (view !== seen.view) left(false); else if (rows < seen.rows) left();
    Object.assign(seen, { rows, view });
    // The focus: to what has just opened; after an action, to the next row, or to the title when none is left.
    if (opened) open ? at.opened() : at.closed();
    if (opened && open) place.querySelector(".ok-panel-title")?.focus({ preventScroll: true });
    if (focus !== seen.focus && focus && !state.open) focusRow(focus.key, opened);
    Object.assign(seen, { open, focus });
    // Their clients, once the rows are in sight.
    if (!state.together || seen.together) return;
    seen.together = true;
    readClients();
  }
  home.subscribe(draw);
  enter(place);
  for (const change of ["online", "offline"]) addEventListener(change, draw);
  onNarrow(draw);
  draw();
  return { again: () => seen.together && readClients() };
}
