// OikSys frame v1 · Inicio, drawn with lit-html. What the rows are is in home-model.js, what a person has chosen in
// home-state.js and what a button does in work-actions.js: here there are no requests, no permissions and no rules.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import T from "./es-work.js";
import { asking } from "./admins-model.js";
import { activeIn, clientsIn, countOf, flat, addressOf, pageOf } from "./home-model.js";
import { clientPageOf } from "./client-id.js";
import PAGES from "./pages.js";
import { problemText, wayOut } from "./work-actions.js";
import { longDay, longMoment, shortDay, shortMoment } from "./work-dates.js";
import { ask, askEnd, button, closeButton, doneLine, empty, enter, facts, focusRow, icon, isNarrow, linkButton, loading, menu, onNarrow, plain, problemLine, heights, settling, unmoved, walk } from "./work-controls.js";
import { together } from "./together.js";

const t = T.home, a = T.actions;
const SOURCE_ICON = { tasks: "task", pieces: "piece", reception: "chat", ads: "ads", offers: "signal", notifications: "notice", agents: "agent", clients: "clients", ready: "piece", problems: "issues" };
// The first of these a row admits is its button in the list; the panel has them all.
const FIRST = ["review", "seen", "see", "open", "openPlane"];
// With no more than these, one look is enough and nobody chooses whose they are.
const MANY = 6;
// Of what nobody has confirmed, the oldest: some old answers do not bury the rest, and no button is there to show only one more.
const FEW = 5;
const dueAt = ({ due, hour, today }) => [longDay(due, today), hour].filter(Boolean).join(", ");
const names = (people) => people.map((person) => person.name).join(", ");

/**
 * @param {Element} place
 * @param {{ home: object, data: object, read: (url: string) => Promise<any>, notes?: { id: string, href?: string, what?: string, close?: () => void }[], panels?: Record<string, { panel: (row: object) => unknown, follow: () => void }> }} o
 *   panels: the sources whose rows have a panel of their own
 */
export function mountHome(place, { home, data, read, notes = [], panels = {}, administrators = async () => null }) {
  const left = settling(place), at = heights();
  // What is only of this screen: their clients, where nothing sends rows yet or none is registered.
  const ofPlane = ({ id }) => ["connect_plane", "connect_ask"].includes(id), unlinked = notes.some(ofPlane);
  const ui = { clients: null, registered: null, apart: false, tried: false, older: false, pending: false, closed: new Set() }, seen = { open: null, focus: null, asked: false, rows: 0, came: 0 };
  const set = (change) => { Object.assign(ui, change); draw(); };

  // Where nothing sends rows yet: this company has none of the applications that would.
  // Their agents only bring notices, and what people ask or tell each other comes from no application.
  const bare = () => Object.entries(home.state().sources).every(([id, { kind }]) => ["agents", "proposals", "requests", "context", "unconfirmed", "problems", "handed"].includes(id) || kind === "absent");
  // Whether the list can be of one client: with little, one look is enough.
  const several = () => clientsIn(home.lists(true).mine, home.state().clients).length > 1 && countOf(home.lists()) > MANY;
  // With something to list, the clients are asked for by whoever may register the first one, and to choose one of them.
  const wanted = () => bare() || data.can?.includes("clients") || Boolean(home.state().only) || several();
  const whom = asking({ names: administrators, anyone: T.clients.another, tell: () => draw() });
  let reading = 0;
  /**
   * Their clients, and with none of them, for whoever registers them, how many there are (`registered`): only the registry
   * knows whether there is any. It is asked apart: a name that is no longer theirs does not wait for its answer to leave.
   * With `sure`, nothing stays that could not be read again.
   */
  async function readClients(sure = false) {
    const mine = ++reading, late = () => mine !== reading;
    const found = await read("/api/bff/v1/my-clients").then(({ clients, plane_membership_known: known }) => ({ clients: clients.map(({ id, name }) => ({ id, name })), known }))
      .catch((error) => ({ clients: [403, 404].includes(error?.status) ? [] : null, failed: true }));
    if (late()) return;
    const asks = !found.failed && !found.clients.length && data.can?.includes("clients");
    if (found.clients || sure) home.know(found.failed ? null : found.clients);
    // The clients that were there stay. That there was none does not: it is no longer known.
    set({ tried: true, clients: found.clients ?? (!sure && ui.clients?.length ? ui.clients : null), apart: Boolean(data.plane) && found.known === false,
      registered: !asks ? null : Number.isInteger(ui.registered) ? ui.registered : "loading" });
    if (!asks) return;
    const registered = await read("/api/admin/client-registry").then((body) => activeIn(body.clients)).catch(() => "down");
    if (!late()) set({ registered });
  }
  // A source that is an application of the installation is said by the name that the company reads in the menu.
  const appOf = (id) => data.catalogue?.flatMap((group) => group.items).find((item) => "app:" + item.id === id);
  const named = (ids) => new Intl.ListFormat("es").format([...new Set(ids.map((id) => t.missingNames[id === "signals" ? "ads" : id] ?? appOf(id)?.label))]);
  const labelOf = (row) => row.label ?? t.sources[row.source], iconOf = (row) => icon(row.icon ?? SOURCE_ICON[row.source]);

  // ── The list ──────────────────────────────────────────────────────────────
  /**
   * The button of a row in the list. A decision and a signal open; the rest is done there and then. On a phone the whole row
   * already opens, and its room is for more rows: only what is done there has a button.
   */
  function rowButton(row, view, disabled) {
    const id = FIRST.find((one) => row.actions.includes(one));
    if (!id || (isNarrow() && id !== "seen")) return nothing;
    if (["review", "see"].includes(id)) return button({ label: a[id], about: row.title, click: () => home.go({ view, open: row.key }) });
    if (id === "openPlane" || id === "open") return row.href ? linkButton({ label: a.open, href: row.href, out: row.out }) : nothing;
    return button({ label: a[id], about: row.title, disabled, click: () => home.act(id, row.key) });
  }
  function problemOfRow(row, problem) {
    const way = wayOut(problem);
    return problemLine(problemText(problem), way === "retry" ? html`<button type="button" @click=${() => home.act(problem.action, row.key)}>${T.retry}</button>`
      : way === "check" ? html`<button type="button" @click=${() => home.check(row.key)}>${a.check}</button>` : nothing);
  }
  function rowOf(row, view, open, group) {
    const state = home.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), late = row.urgency === "late", low = isNarrow();
    // «Hoy» is already the name of its group.
    const when = low && group === "today" && row.due === row.today ? "" : row.due ? shortDay(row.due, row.today) : row.at ? shortMoment(row.at) : "";
    const what = rowButton(row, view, busy);
    return html`<li class="ok-row ${low ? "is-low" : ""}" data-key=${row.key} ?data-open=${open} ?data-busy=${busy} ?data-new=${row.unread}>
      <span class="ok-row-source" title=${labelOf(row)}>${iconOf(row)}</span>
      <a class="ok-row-main" href=${addressOf(location.search, { view, open: row.key }) || location.pathname} aria-current=${open ? "true" : nothing} @click=${(event) => { if (plain(event)) { event.preventDefault(); home.go({ view, open: open ? null : row.key }); } }}>
        <b>${together(row.title)}</b>
        <span class="ok-row-context">${/* Why it cannot wait. What is late says it in words too, and not only in red. */ late ? html`<span data-warn data-late>${t.lateMark}</span> ` : row.urgent ? html`<span data-warn>${t.urgent}</span> ` : nothing}${row.context ? html`<span>${row.context}${row.proposal ? html`<span class="ok-row-agent">${row.proposal.program}</span>` : nothing}</span>` : nothing}${row.shared ? html`<span class="ok-row-whose">${t.team}</span>` : nothing}${when ? html`<span class="ok-row-when-in" ?data-late=${late}>${when}</span>` : nothing}</span>
      </a>
      ${when ? html`<span class="ok-row-when" ?data-late=${late} aria-hidden="true">${when}</span>` : nothing}
      ${low && what === nothing ? nothing : html`<span class="ok-row-do">${what}</span>`}
      ${problem && !open ? problemOfRow(row, problem) : nothing}
    </li>`;
  }
  /** What a company that has just started has not done yet: only for whoever can do it, and while there is nothing else to see. */
  function start() {
    const { registered: n, apart } = ui, own = data.can?.includes("own_permissions"), page = pageOf(data, "clients");
    if (!Number.isInteger(n) || !page) return nothing;
    const [name, text, href] = n ? [T.clients.unseen(n), whom(T.clients.lacking(n, { own, apart })), pageOf(data, "permissions") ?? page] : [...t.start.client, page];
    return html`<section aria-labelledby="ok-g-start"><h2 class="ok-group" id="ok-g-start">${t.start.name}</h2><ul class="ok-rows"><li class="ok-client"><a class="ok-row-main" href=${href}><b>${name}</b><span class="ok-row-context"><span>${text}</span></span></a></li></ul></section>`;
  }
  /**
   * Whose things are seen, in the line of the first group: with many of several clients, the list can be only of one. Until
   * every source has answered nobody knows how many each one has, and what the line says is that the rest is still coming.
   */
  function whose() {
    const { only, clients } = home.state(), all = clientsIn(home.lists(true).mine, clients), chosen = all.find(({ id }) => id === only), reading = html`<p class="ok-whose is-reading" role="status">${t.reading}</p>`;
    if (!chosen && home.waits()) return reading;
    if (!only && !several()) return nothing;
    // Which of two with the same name each one is, and whose is what comes with a name alone, only the list of their clients knows.
    if (!chosen && !ui.tried) return reading;
    // What is of the chosen one could not be read. Its name is said while this person is known to have that client.
    const name = chosen?.name ?? (only ? clients?.find(({ id }) => id === only)?.name ?? t.which.unread : t.which.all);
    const which = (one) => (one.unsure ? t.which.unsure : one.ref ? t.which.ref(one.ref) : "");
    return html`<label class="ok-whose" ?data-on=${Boolean(only)}><span aria-hidden="true">${name}</span>${chosen && which(chosen) ? html`<span aria-hidden="true">${which(chosen)}</span>` : nothing}<select aria-label=${t.which.label} @change=${(event) => home.choose(event.target.value)}><option value="" .selected=${!only}>${t.which.all}</option>${only && !chosen ? html`<option value=${only} .selected=${true}>${name}</option>` : nothing}${all.map((one) => html`<option value=${one.id} .selected=${one.id === only}>${one.name}${which(one)} (${one.n})</option>`)}</select></label>`;
  }
  const listProblem = (said, retry) => html`<p class="ok-problem is-list" role="alert"><span>${said}</span><button type="button" @click=${retry}>${T.retry}</button></p>`;
  function list(view, open) {
    const state = home.state(), lists = home.lists(), sources = Object.entries(state.sources), of = (kind) => sources.filter(([, source]) => source.kind === kind).map(([id]) => id);
    const { missing, partial, more: further, again } = home.lacks(), isApp = (id) => id.startsWith("app:"), parts = partial.filter((id) => !isApp(id)), apps = partial.filter(isApp), none = !flat(lists, view).length, mine = view === "mine", late = home.late();
    // With no rows to come, the page has their clients and not only a sentence. Until they have been read there is nothing to say of them.
    const instead = mine && bare(), unread = instead && (!ui.clients || ["loading", "down"].includes(ui.registered)), waiting = of("loading").length > 0 || (unread && (!ui.tried || ui.registered === "loading"));
    // Those of every client say below how many are left and what becomes of them. Of one alone, that there are more is said above.
    const far = state.only ? 0 : (state.sources.unconfirmed?.beyond ?? 0), above = further.filter(({ id }) => id !== "unconfirmed" || state.only);
    function unconfirmed(items) {
      ui.pending ||= items.slice(FEW).some((row) => row.key === open);
      const all = ui.pending || items.length <= FEW + 1, some = all ? items : items.slice(0, FEW), left = items.length - some.length + far;
      return html`${rows(some, "unconfirmed")}${!all ? html`<button class="ok-older" type="button" @click=${() => { set({ pending: true }); focusRow(items[FEW].key, true); }}>${t.unconfirmed.more} <span>${t.unconfirmed.left(left)}</span></button>` : left ? html`<p class="ok-list-note">${t.unconfirmed.rest(left)}</p>` : nothing}`;
    }
    const rows = (items, id) => html`<ul class="ok-rows">${repeat(items, (row) => row.key, (row) => rowOf(row, view, row.key === open, id))}</ul>`;
    const group = (id, name, count, content, late = false, beside = nothing) => html`<section aria-labelledby="ok-g-${id}"><h2 class="ok-group" id="ok-g-${id}" ?data-late=${late}>${name} <span>${count}</span></h2>${beside}${content}</section>`;
    // It moves no row. In «Te toca» it lies over the name of a group, so it goes after the notices; «Avisos» has no groups,
    // and there it would cover the first row: it is at the end, and stays in sight at the foot.
    const held = late ? html`<p class="ok-own-note is-late" ?data-foot=${!mine} role="status"><span ?data-late=${home.overdue() > 0}>${t.held[view](late, home.overdue(), home.urgent())}</span><button type="button" @click=${home.show}>${a.see}</button></p>` : nothing;
    // What this person can put right about their own account: one line above the list, with where it is done.
    // Without the link with Plane an empty list is not that there is nothing: that line is said then in «Avisos» too.
    const own = mine || (none && !waiting && unlinked) ? notes.filter((one) => !ui.closed.has(one.id) && (mine || ofPlane(one))).map(({ id, href, what, close }) => {
      const [said, way, shut] = what ? t.notes[id](what) : t.notes[id];
      // The button that had the focus goes with its line: the title of the page takes it.
      if (close) return html`<p class="ok-own-note"><span>${said} <a href=${href}>${way}</a></span><button type="button" class="ok-note-close" aria-label=${shut} @click=${() => { close(); ui.closed.add(id); draw(); focusRow(null); }}>${icon("close")}</button></p>`;
      return html`<p class="ok-own-note"><span>${said}</span>${href ? html`<a href=${href}>${way}</a>` : nothing}</p>`;
    }) : nothing;
    if (!state.together) return html`<section class="ok-list-area" aria-label=${t.views[view]} aria-busy="true">${own}${loading()}</section>`;
    return html`<section class="ok-list-area" aria-label=${t.views[view]} aria-busy=${String(waiting)} @keydown=${walk}>
      ${own}
      ${!navigator.onLine && state.read ? html`<p class="ok-problem is-list" role="status"><span>${t.offline(shortMoment(state.read))}</span></p>` : again.length ? listProblem([missing.length && t.missing(named(missing)), parts.length && t.partial(named(parts)), apps.length && t.incomplete(named(apps))].filter(Boolean).join(" "), () => again.forEach((id) => home.load(id))) : nothing}
      ${mine && above.length ? html`<p class="ok-own-note" role="status"><span>${above.length > 1 ? t.moreOfAll(new Intl.ListFormat("es").format(above.map(({ id }) => t.moreNames[id]))) : t.moreIn[above[0].id][0]}</span>${above.map(({ id, href }) => (href ? html`<a href=${href} target=${/^https?:/.test(href) ? "_blank" : nothing} rel=${/^https?:/.test(href) ? "noopener" : nothing}>${t.moreIn[id][1]}</a>` : nothing))}</p>` : nothing}
      ${mine ? held : nothing}
      ${mine && state.only && none ? html`<section aria-labelledby="ok-g-only"><h2 class="ok-group" id="ok-g-only">${t.which.one}</h2>${whose()}</section>` : nothing}
      ${mine ? repeat(lists.mine, ({ id }) => id, ({ id, rows: items }, i) => group(id, t.groups[id], items.length + (id === "unconfirmed" ? far : 0), id === "unconfirmed" ? unconfirmed(items) : rows(items, id), id === "first" && items.some((row) => row.urgency === "late"), i ? nothing : whose())) : none ? nothing : rows(flat(lists, view))}
      ${!none ? nothing : waiting ? loading() : again.length || (mine && (further.length || sources.some(([, source]) => source.next))) ? nothing : unread ? listProblem(t.noClients, () => readClients()) : html`${unlinked ? nothing : empty(mine && home.lacking().length ? t.unseen(named(home.lacking())) : t.empty[view])}${mine ? start() : nothing}`}
      ${instead && ui.clients?.length
        ? group("clients", t.clients, ui.clients.length, html`<ul class="ok-rows">${ui.clients.map((one) => html`<li class="ok-client"><a class="ok-row-main" href=${clientPageOf(one.id, PAGES.clients)}><b>${one.name}</b></a></li>`)}</ul>`) : nothing}
      ${view !== "arrived" || !lists.seen.length ? nothing : ui.older ? group("seen", t.seen, lists.seen.length, rows(lists.seen)) : html`<button class="ok-older" type="button" @click=${() => set({ older: true })}>${t.seen} <span>${lists.seen.length}</span></button>`}
      ${mine ? sources.map(([id, source]) => (!source.next ? nothing : source.failed ? listProblem(t.olderDown, () => home.load(id, true)) : html`<button class="ok-older" type="button" @click=${() => home.load(id, true)}>${t.older(source.beyond)}</button>`)) : nothing}
      ${view === "arrived" ? sources.map(([, { all, beyond }]) => (all ? html`<a class="ok-older" href=${all} target="_blank" rel="noopener">${t.allInPlane(beyond)}</a>` : nothing)) : nothing}
      ${mine ? nothing : held}
    </section>`;
  }

  // ── The open item ─────────────────────────────────────────────────────────
  /**
   * What they say yes to is what they saw when they were asked (`seen`). If the page has lost the row since then, it is read
   * again first, and until it can be the question stays and says so. Closed meanwhile, nothing is sent.
   */
  function askFirst(action, row, seen, { title, text, label, unread }) {
    let said = null;
    async function yes() {
      if (said === "reading") return;
      said = "reading";
      question.draw();
      const found = await home.reach(row.key);
      if (!question.open()) return;
      if (found === "unread") { said = found; return question.draw(); }
      question.close();
      if (found === "here") home.act(action, row.key, seen);
    }
    const question = ask({ title, text, body: (shut) => html`${said === "unread" ? problemLine(unread) : said ? html`<p class="ok-ask-text" role="status">${T.loading}</p>` : nothing}${askEnd(shut, button({ label, variant: "primary", click: yes }))}` });
  }
  const askApprove = (row) => askFirst("approve", row, home.approvalOf(row.key), { title: t.confirm.title(row.name), text: t.confirm.text, label: t.confirm.action, unread: t.confirm.unread });
  /** What an application finishes from here is of everybody and does not come back: it is asked first. */
  const askFinish = (row) => askFirst("finish", row, row.finish, { title: t.finish.title(row.finish.label, row.title), text: [row.finish.about, t.finish.text].filter(Boolean).join(" "), label: row.finish.label, unread: t.finish.unread });
  function panel(row, view) {
    const state = home.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), has = (id) => row.actions.includes(id);
    const main = ["approve", "seen", "finish"].find(has), page = clientPageOf(row.client?.id, PAGES.clients), clientOf = (one) => { const href = clientPageOf(one?.id, PAGES.clients); return href ? html`<a href=${href}>${one.name}</a>` : one?.name; }, close = () => home.go({ view, open: null }), said = row.source === "reception" || row.kind === "notice";
    const rest = has("openPlane") && row.href ? [{ id: "plane", label: a.openPlane, icon: "out", href: row.href, out: true }] : [];
    const own = [
      main ? button({ label: main === "finish" ? row.finish.label : a[main], variant: "primary", disabled: busy, click: main === "approve" ? () => askApprove(row) : main === "finish" ? () => askFinish(row) : () => home.act(main, row.key) }) : nothing,
      has("see") && page ? linkButton({ label: a.openClient, href: page, variant: "primary" }) : nothing,
      has("see") ? linkButton({ label: a.openSummary, href: row.href, variant: page ? undefined : "primary" }) : nothing,
      has("open") && row.href ? linkButton({ label: a.open, href: row.href }) : nothing,
    ];
    // «…» alone does not say what can be done: with no other button, the first of what it had is the button.
    const alone = own.every((one) => one === nothing) ? rest.shift() : null;
    return html`<article class="ok-panel" aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${iconOf(row)}${labelOf(row)}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1">${together(row.title)}</h2>
      <div class="ok-panel-do">
        ${own}
        ${alone ? linkButton(alone) : nothing}
        ${rest.length ? menu({ title: T.more, items: rest, trigger: { label: T.more, icon: "dots", only: true } }) : nothing}
      </div>
      ${problem ? problemOfRow(row, problem) : nothing}
      ${row.blocked && problem?.kind !== row.blocked ? html`<p class="ok-note">${T.problems[row.blocked]}</p>` : nothing}
      ${facts([
        [t.facts.client, row.client?.name && (row.proposed ? t.proposed(row.client.name) : clientOf(row.client))], [t.facts.due, row.due && (row.urgency === "late" ? t.late(dueAt(row)) : dueAt(row)), row.urgency === "late"],
        [t.facts.who, names(row.people) || (row.shared ? t.theTeam : row.kind === "work" ? t.nobody : "")], [t.facts.author, row.author], [t.facts.format, row.format], [row.kind === "signal" ? t.facts.from_ : t.facts.since, row.since && (longDay(row.since) || longMoment(row.since))],
        [t.facts.from, row.sender], [t.facts.channel, row.source === "reception" && row.channel], [t.facts.received, said ? longMoment(row.at) : ""], [t.facts.code, row.code],
      ])}
      ${!row.body ? nothing : said ? html`<blockquote class="ok-said-text">${together(row.body)}</blockquote>` : html`<p class="ok-panel-text">${together(row.body)}</p>`}
      ${row.ads?.length ? html`<ul class="ok-panel-list">${row.ads.map((ad) => html`<li><b>${together(ad.name)}</b>${ad.about || ad.client || ad.since ? html`<small>${[ad.client && row.client?.id !== ad.client.id ? clientOf(ad.client) : "", ad.about, ad.since && t.sinceDay(longDay(ad.since) || longMoment(ad.since))].filter(Boolean).map((part) => html`<span>${part}</span>`)}</small>` : nothing}</li>`)}</ul>` : nothing}
    </article>`;
  }

  // ── The page ──────────────────────────────────────────────────────────────
  // What comes by itself is not drawn under a finger.
  const draw = unmoved(place, () => {
    const state = home.state(), { view, focus, done, gone } = state, lists = home.lists(), found = state.open ? home.find(state.open) : null;
    const row = found && { ...found, ...flat(home.lists(true), "mine").find((one) => one.key === found.key) };
    const open = row ? row.key : null, opened = open !== seen.open;
    render(html`<div class="ok-split" ?data-side=${Boolean(open)}>
      ${list(view, state.open)}
      ${keyed(open, row ? (panels[row.source]?.panel ?? panel)(row, view) : nothing)}
      ${/* What became of what they had in front is said in the same place, always in sight: the list may be scrolled far from its top. */ doneLine({ done: done ?? gone, name: done ? done.past ?? a.did[done.action] : gone?.unsure ? t.unsure : t.gone, dismiss: home.dismiss, left: done && !unlinked ? t.left(home.left()) : "" })}
    </div>`, place);
    // What is missing is said over the rows, and it comes and goes by itself.
    const rows = flat(lists, view).length, lacking = home.lacks().again.join(" ");
    // Another view is another list: nothing comes up under the finger there.
    if (view !== seen.view) left(false); else if (rows < seen.rows || state.came !== seen.came || lacking !== seen.lacking) left();
    Object.assign(seen, { rows, view, came: state.came, lacking });
    // The focus: to what has just opened; after an action, to the next row, or to the title when none is left.
    if (opened) open ? at.opened() : at.closed();
    if (opened && open) place.querySelector(".ok-panel-title")?.focus({ preventScroll: true });
    if (focus !== seen.focus && focus && !state.open) focusRow(focus.key, opened);
    Object.assign(seen, { open, focus });
    for (const own of Object.values(panels)) own.follow();
    // Their clients, once the rows are in sight. That nothing sends rows may be known later, with a slow source.
    if (!state.together || seen.asked || !wanted()) return;
    seen.asked = true;
    readClients();
  });
  home.subscribe(draw);
  enter(place);
  for (const change of ["online", "offline"]) addEventListener(change, draw);
  onNarrow(draw);
  draw();
  return { draw, again: (sure) => seen.asked && readClients(sure) };
}
