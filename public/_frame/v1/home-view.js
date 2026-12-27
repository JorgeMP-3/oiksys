// OikSys frame v1 · Inicio, drawn with lit-html. What the rows are is in home-model.js, what a person has chosen in
// home-state.js and what a button does in work-actions.js: here there are no requests, no permissions and no rules.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import T from "./es-work.js";
import { addressOf, clientsIn, countOf, fitting, flat, laterDays, onlyOf } from "./home-model.js";
import { clientPageOf } from "./client-id.js";
import PAGES from "./pages.js";
import { needsOf, problemText, wayOut } from "./work-actions.js";
import { editTodo } from "./todo-edit.js";
import { datedDay, longDay, longMoment, namedDay, shortDay, shortMoment } from "./work-dates.js";
import { ask, askEnd, button, closeButton, dayField, doneLine, empty, enter, facts, focusRow, icon, kept, label, linkButton, loading, menu, narrow, onNarrow, plain, problemLine, heights, reach, settling, walk } from "./work-controls.js";
import { together } from "./together.js";
import { better } from "./better.js";
import B from "./es-better.js";

const t = T.home, a = T.actions, NEW = "new-todo";
const SOURCE_ICON = { tasks: "task", todos: "task", pieces: "piece", reception: "chat", ads: "ads", offers: "signal", notifications: "notice", agents: "agent", clients: "clients", ready: "piece" };
// The first of these a row admits is its button in the list; the panel has them all.
const FIRST = ["done", "review", "classify", "seen", "see", "back", "open", "openPlane"];
// The height of a row, at least (work.css, .ok-row).
const ROW = 68;
// With fewer things to do than these, they are all in sight and choosing a client is one more thing to read.
const MANY = 6;
const dueAt = ({ due, hour }) => [longDay(due), hour].filter(Boolean).join(", ");
const names = (people) => people.map((person) => person.name).join(", ");

/**
 * @param {Element} place
 * @param {{ home: object, data: object, read: (url: string) => Promise<any>, sheet: () => typeof import("./piece-sheet.js") | null, notes?: { id: string, href?: string }[], seen?: boolean }} o  seen: with what was already seen in sight; sheet: what is drawn of a piece before it is approved; it is there once there are pieces
 */
export function mountHome(place, { home, data, read, sheet, notes = [], seen: older = false, counted }) {
  const left = settling(place), at = heights();
  const appOf = id => data.catalogue?.flatMap(group => group.items).find(item => "app:" + item.id === id);
  const missingName = id => t.missingNames[id === "signals" ? "ads" : id] ?? appOf(id)?.label;
  const named = (ids) => new Intl.ListFormat("es").format([...new Set(ids.map(missingName))]);
  // What is only of this screen: who there is to assign to, and what is half chosen in the open item.
  const ui = { people: null, clients: null, tried: false, older, writing: false, aside: new Set(), client: "", only: "", saving: false, problem: "", closed: new Set() }, seen = { open: null, focus: null, front: null, together: false, rows: 0 };
  const set = (change) => { Object.assign(ui, change); draw(); };
  // At a glance only on a phone, where few rows fit: a computer has room for them all with their buttons.
  const glances = () => better("rows") && narrow();
  // Who there is to assign to, and which clients. Each one that has not been read, null, is asked for again; with
  // `all`, both are, and what this person may not see any more leaves.
  const none = (name) => (error) => { if ([403, 404].includes(error?.status)) set({ [name]: [] }); };
  const readLists = (all = false) => Promise.all([
    (ui.people && !all) || !data.sources?.some((id) => ["tasks", "todos"].includes(id)) ? null : read("/api/work/v1/people").then((body) => set({ people: (body.people ?? []).map((one) => ({ ...one, client_ids: Array.isArray(one.client_ids) ? one.client_ids : [] })) }), none("people")),
    ui.clients && !all ? null : read("/api/bff/v1/my-clients").then((body) => set({ clients: (body.clients ?? []).map(({ id, name }) => ({ id, name })) }), none("clients")),
  ]).then(() => set({ tried: true }));

  // ── The list ──────────────────────────────────────────────────────────────
  const laterItems = (row) => [...laterDays().map(({ id, until }) => ({ id, label: t.when[id], hint: datedDay(until), needs: needsOf("later", row), run: () => home.act("later", row.key, { until }) })),
    { id: "other", label: t.when.other, needs: needsOf("later", row), run: () => otherDay(row) }];
  function otherDay(row) {
    const [{ until: first }] = laterDays();
    ask({ title: t.otherDay, body: (shut) => html`<form class="ok-fill" @submit=${(event) => { event.preventDefault(); const { value: until } = event.currentTarget.querySelector("input"); shut(); home.act("later", row.key, { until }); }}>
      <label><span class="ok-sr">${t.otherDay}</span><input type="date" required min=${first} .value=${first}></label>${askEnd(shut, button({ label: a.later, type: "submit", variant: "primary" }))}</form>` });
  }

  /** The button of a row in the list. A decision and a signal open; the rest is done there and then. */
  function rowButton(row, view, disabled) {
    if (view === "later") return button({ label: a.back, about: row.title, needs: needsOf("back", row), disabled, click: () => home.act("back", row.key) });
    const id = FIRST.find((one) => row.actions.includes(one));
    if (!id) return nothing;
    if (["review", "classify", "see"].includes(id)) return button({ label: a[id], about: row.title, needs: needsOf(id, row), click: () => home.go({ view, open: row.key }) });
    if (id === "openPlane" || id === "open") return row.href ? linkButton({ label: a.open, href: row.href, out: row.out }) : nothing;
    return button({ label: row.completion?.label ?? a[id], about: row.title, needs: needsOf(id, row), disabled, click: () => home.act(id, row.key) });
  }
  function problemOfRow(row, problem) {
    const way = wayOut(problem);
    return problemLine(problemText(problem), way === "retry" ? html`<button type="button" @click=${() => home.act(problem.action, row.key, problem.input)}>${T.retry}</button>`
      : way === "check" ? html`<button type="button" @click=${() => home.check(row.key)}>${a.check}</button>` : nothing);
  }
  function rowOf(row, view, open) {
    const state = home.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), late = row.urgency === "late";
    const when = view === "later" ? shortDay(row.until) : row.due ? shortDay(row.due) : row.at ? shortMoment(row.at) : "";
    return html`<li class="ok-row" data-key=${row.key} ?data-open=${open} ?data-busy=${busy} ?data-new=${row.unread} ?data-app=${row.source.startsWith("app:")}>
      <span class="ok-row-source" title=${row.label ?? t.sources[row.source]}>${icon(row.icon ?? SOURCE_ICON[row.source] ?? "apps")}</span>
      <a class="ok-row-main" href=${addressOf(location.search, { view, open: row.key }) || location.pathname} aria-current=${open ? "true" : nothing} @click=${(event) => { if (plain(event)) { event.preventDefault(); home.go({ view, open: open ? null : row.key }); } }}>
        <b>${together(row.title)}</b>
        <span class="ok-row-context">${/* «Con retraso» already says why. */ row.urgent && !late ? html`<span data-warn>${t.urgent}</span> ` : nothing}${row.source === "pieces" ? sheet().markOf(row) : nothing}${row.context ? html`<span>${row.context}</span>` : nothing}${row.shared ? html`<span class="ok-row-whose">${t.team}</span>` : nothing}${when ? html`<span class="ok-row-when-in" ?data-late=${late}>${when}</span>` : nothing}</span>
      </a>
      ${when ? html`<span class="ok-row-when" ?data-late=${late} aria-hidden="true">${when}</span>` : nothing}
      <span class="ok-row-do">${view !== "later" && row.actions.includes("later") ? html`<span class="ok-row-wait">${menu({ title: a.later, items: laterItems(row), trigger: { label: a.later, about: row.title, icon: "later", only: true, variant: "quiet", disabled: busy } })}</span>` : nothing}${rowButton(row, view, busy)}</span>
      ${problem && !open ? problemOfRow(row, problem) : nothing}
    </li>`;
  }
  /**
   * The same row, to be read at a glance: a box to finish it at the left, the picture of a piece, and no button that only
   * opens what the row already opens. In «Hoy» nobody needs to be told that it is for today.
   */
  function glance(row, view, open, group) {
    const state = home.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), late = row.urgency === "late", ticks = view === "mine" && row.actions.includes("done") && !row.completion;
    const when = view === "later" ? shortDay(row.until) : row.due ? (group === "today" ? row.hour : [shortDay(row.due), row.hour].filter(Boolean).join(", ")) : row.at ? shortMoment(row.at) : "";
    const does = view === "later" || row.completion || (view === "arrived" && row.actions.includes("seen"));
    const picture = row.source === "pieces" && row.preview?.src && ui.lost !== row.key;
    return html`<li class="ok-row is-glance" data-key=${row.key} ?data-open=${open} ?data-busy=${busy} ?data-new=${row.unread} ?data-app=${row.source.startsWith("app:")}>
      ${ticks ? html`<button type="button" class="ok-tick" ?data-needs=${Boolean(needsOf("done", row))} ?disabled=${busy} aria-label="${a.done}: ${row.title}" title=${a.done} @click=${() => home.act("done", row.key)}>${icon("check")}</button>`
        : html`<span class="ok-row-source" ?data-picture=${picture} title=${row.label ?? t.sources[row.source]}>${picture ? html`<img src=${row.preview.src} alt="" loading="lazy" decoding="async" @error=${() => { ui.lost = row.key; draw(); }}>` : icon(row.icon ?? SOURCE_ICON[row.source] ?? "apps")}</span>`}
      <a class="ok-row-main" href=${addressOf(location.search, { view, open: row.key }) || location.pathname} aria-current=${open ? "true" : nothing} @click=${(event) => { if (plain(event)) { event.preventDefault(); home.go({ view, open: open ? null : row.key }); } }}>
        <b>${together(row.title)}</b>
        <span class="ok-row-context">${row.urgent && !late ? html`<span data-warn>${t.urgent}</span>` : nothing}${row.source === "pieces" ? sheet().markOf(row) : nothing}${row.context ? html`<span>${row.context}</span>` : nothing}${row.shared ? html`<span class="ok-row-whose">${t.team}</span>` : nothing}${when ? html`<span class="ok-row-when-in" ?data-late=${late}>${when}</span>` : nothing}</span>
      </a>
      ${when ? html`<span class="ok-row-when" ?data-late=${late} aria-hidden="true">${when}</span>` : nothing}
      <span class="ok-row-do">${view !== "later" && row.actions.includes("later") ? html`<span class="ok-row-wait">${menu({ title: a.later, items: laterItems(row), trigger: { label: a.later, about: row.title, icon: "later", only: true, variant: "quiet", disabled: busy } })}</span>` : nothing}${does ? rowButton(row, view, busy) : nothing}</span>
      ${problem && !open ? problemOfRow(row, problem) : nothing}
    </li>`;
  }
  /** What this person has finished, at the end of what is theirs to do and only when it is asked for. */
  function finished({ finished: known, busy }) {
    const w = t.finished;
    return html`<button class="ok-older" type="button" aria-expanded=${String(Boolean(known))} @click=${() => home.finished(!known)}>${w.show}</button>
      ${!known ? nothing : known.kind === "loading" ? loading() : known.kind === "down" ? problemLine(w.down, html`<button type="button" @click=${() => home.finished()}>${T.retry}</button>`)
        : !known.rows.length ? html`<p class="ok-list-note" role="status">${w.none}</p>`
        : html`<ul class="ok-rows" aria-label=${w.name}>${repeat(known.rows, (row) => row.key, (row) => html`<li class="ok-client is-archived" ?data-busy=${busy.has(row.key)}><span><b>${row.title}</b><small>${row.context ? `${row.context} · ` : ""}${shortMoment(row.at)}</small></span>${row.reopens ? button({ label: w.back, about: row.title, needs: needsOf("done", row), disabled: busy.has(row.key), click: () => home.reopen(row) }) : nothing}</li>`)}</ul>`}`;
  }
  // What comes a moment later joins the list by itself while nobody has touched anything: there is no finger to surprise.
  let touched = false;
  if (glances()) for (const first of ["pointerdown", "keydown", "scroll"]) addEventListener(first, () => { touched = true; }, { once: true, capture: true, passive: true });
  const listProblem = (said, retry) => html`<p class="ok-problem is-list" role="alert"><span>${said}</span><button type="button" @click=${retry}>${T.retry}</button></p>`;
  function list(view, open) {
    const state = home.state(), lists = home.lists(), sources = Object.entries(state.sources), of = (kind) => sources.filter(([, source]) => source.kind === kind).map(([id]) => id);
    const { missing, partial, more: further, again } = home.lacks(), none = !flat(lists, view).length, mine = view === "mine";
    // Where nothing sends rows yet, the page has their clients and not only a sentence. Until they have been read there is nothing to say of them.
    // Their agents only bring notices, and what is not installed or not theirs brings nothing.
    const instead = mine && !sources.some(([id, source]) => id !== "agents" && source.kind !== "absent"), unread = instead && !ui.clients, waiting = of("loading").length > 0 || (unread && !ui.tried);
    const rows = (items, group) => html`<ul class="ok-rows">${repeat(items, (row) => row.key, (row) => (glances() ? glance : rowOf)(row, view, row.key === open, group))}</ul>`;
    // Of one client alone, when somebody asks for it. The last thing of that client done, the list is whole again.
    // Which ones there are, also of what came late: whoever chooses one asks for all that is theirs.
    const known = ui.clients ?? [], whole = better("filter") ? home.lists(true).mine : [], whose = mine ? clientsIn(whole, known) : [], asked = ui.only && (whose.find(({ id }) => id === ui.only) ?? whose.find(({ name }) => name === ui.only));
    const chosen = asked && onlyOf(lists.mine, asked.id, known), only = chosen?.length ? asked : null, theirs = only && new Set(onlyOf(whole, only.id, known).flatMap((group) => group.rows.map((row) => row.key)));
    // The last thing of theirs is done: the list is whole again, and what comes later of that client does not choose by itself.
    if (mine && ui.only && !only && !home.waits()) ui.only = "";
    const total = only ? countOf({ mine: chosen }) : null, shared = only ? chosen.find(({ id }) => id === "shared")?.rows.length ?? 0 : 0;
    counted?.(total);
    // What applications send and does not fit is said above the list, where it is seen without going down, and where it is missing.
    const { groups, more } = fitting(only ? chosen : mine ? lists.mine : [{ id: view, rows: flat(lists, view) }], { keep: [open, state.focus?.key] }), wrong = sources.filter(([, source]) => source.wrong);
    const inApp = ({ source, n }, said) => { const app = appOf(source); return app ? said(n, app) : nothing; };
    const above = (said) => (one) => inApp(one, (n, app) => html`<p class="ok-own-note" role="status"><span>${said(n, app.label)}</span><a href=${app.href}>${t.openApp(app.label)}</a></p>`);
    const drawn = ({ id, rows: items, more: left }) => html`${rows(items, id)}${left.map((one) => inApp(one, (n, app) => html`<a class="ok-older" href=${app.href}>${t.moreOf(n, app.label)}</a>`))}`;
    // What is for today goes after what is late: when that fills the screen, today would not be seen.
    const today = groups.find(({ id }) => id === "today"), before = groups.find(({ id }) => ["late", "first"].includes(id))?.rows.length ?? 0;
    const group = (id, name, count, content, late = false, beside = nothing) => html`<section aria-labelledby="ok-g-${id}"><h2 class="ok-group" id="ok-g-${id}" ?data-late=${late}>${name} <span>${count}</span></h2>${beside}${content}</section>`;
    // Whose, in the line of the first group: it takes no room of its own.
    const choose = !only && (whose.length < 2 || countOf(lists) <= MANY) ? nothing : html`<label class="ok-whose" ?data-on=${Boolean(only)}><span aria-hidden="true">${only?.name ?? B.filter.all}</span><select aria-label=${B.filter.label} @change=${(event) => { ui.only = event.target.value; home.show(false); }}><option value="" .selected=${!only}>${B.filter.all}</option>${whose.map(({ id, name, n }) => html`<option value=${id} .selected=${id === only?.id}>${name}${n ? ` (${n})` : ""}</option>`)}</select></label>`;
    // While something has not answered, what goes first is not known yet, nor how many there are of one client: it says so in that place.
    const beside = !only && home.waits() && (better("first") || choose !== nothing) ? html`<p class="ok-whose is-reading" role="status"><span>${B.reading}</span></p>` : choose;
    // Of one client, only what is theirs is said to have come: it is at the foot, because its name is in the line of the group.
    const late = only ? theirs.size - chosen.reduce((sum, group) => sum + group.rows.length, 0) : home.late(), foot = !mine || Boolean(only);
    // It moves no row. In «Te toca» it lies over the name of a group, so it goes after the notices; the other views have no
    // groups, and there it would cover the first row: it is at the end, and stays in sight at the foot.
    const held = late ? html`<p class="ok-own-note is-late" ?data-foot=${foot} role="status"><span>${t.held[view](late)}</span><button type="button" @click=${() => home.show(true, (row) => !only || theirs.has(row.key))}>${a.see}</button></p>` : nothing;
    // What this person can put right about their own account: one line above the list, with where it is done.
    const gone = state.gone ? html`<p class="ok-own-note" role="status"><span>${state.gone.unsure ? t.unsure : state.gone.badly ? t.badly : state.gone.doubt ? t.doubt : state.gone.outcome ? t.resolved(state.gone.outcome, longMoment(state.gone.outcome.at)) : t.gone(state.gone.who)}${kept(state.gone.text)}</span><button type="button" class="ok-note-close" aria-label=${T.close} @click=${home.dismiss}>${icon("close")}</button></p>` : nothing;
    const own = mine ? notes.filter(({ id }) => !ui.closed.has(id)).map(({ id, href, what, close }) => {
      const [said, way, shut] = what ? t.notes[id](what) : t.notes[id];
      // The button that had the focus goes with its line: the title of the page takes it.
      if (close) return html`<p class="ok-own-note"><span>${said} <a href=${href}>${way}</a></span><button type="button" class="ok-note-close" aria-label=${shut} @click=${() => { close(); ui.closed.add(id); draw(); focusRow(null); }}>${icon("close")}</button></p>`;
      return html`<p class="ok-own-note"><span>${said}</span>${href ? html`<a href=${href}>${way}</a>` : nothing}</p>`;
    }) : nothing;
    if (!state.together) return html`<section class="ok-list-area" aria-label=${t.views[view]} aria-busy="true">${gone}${own}${loading()}</section>`;
    return html`<section class="ok-list-area" aria-label=${t.views[view]} aria-busy=${String(waiting)} @keydown=${walk}>
      ${gone}${own}
      ${!navigator.onLine && state.read ? html`<p class="ok-problem is-list" role="status"><span>${t.offline(shortMoment(state.read))}</span></p>` : again.length ? listProblem([missing.length && t.missing(named(missing)), partial.length && t.partial(named(partial))].filter(Boolean).join(" "), () => again.forEach((id) => home.load(id))) : nothing}
      ${wrong.map(([source, { wrong: n }]) => above(t.wrong)({ source, n }))}${more.map(above(t.over))}${mine && further.length ? html`<p class="ok-own-note" role="status"><span>${further.length > 1 ? t.moreOfAll(new Intl.ListFormat("es").format(further.map(({ id }) => t.moreNames[id]))) : t.moreIn[further[0].id][0]}</span>${further.map(({ id, href }) => (href ? html`<a href=${href} target=${/^https?:/.test(href) ? "_blank" : nothing} rel=${/^https?:/.test(href) ? "noopener" : nothing}>${t.moreIn[id][1]}</a>` : nothing))}</p>` : nothing}
      ${today?.rows.length && before * ROW > innerHeight ? html`<p class="ok-own-note"><span>${t.today(today.all)}</span><a href="#ok-g-today" @click=${(event) => { event.preventDefault(); focusRow(today.rows[0].key); }}>${t.seeToday}</a></p>` : nothing}
      ${foot ? nothing : held}
      ${shared && shared < total ? html`<p class="ok-list-note ok-whose-sum" role="status">${B.filter.sum(total, total - shared, shared)}</p>` : nothing}
      ${mine ? repeat(groups, ({ id }) => id, (one, i) => group(one.id, t.groups[one.id] ?? B.groups[one.id], one.all, drawn(one), one.id === "late" || (one.id === "first" && one.rows.some((row) => row.urgency === "late")), i ? nothing : beside)) : none ? nothing : drawn(groups[0])}
      ${!none ? nothing : waiting ? loading() : again.length || wrong.length || (mine && (further.length || sources.some(([, source]) => source.next))) ? nothing : unread ? listProblem(t.noClients, () => readLists()) : empty(t.empty[view])}
      ${instead && ui.clients?.length
        ? group("clients", t.clients, ui.clients.length, html`<ul class="ok-rows">${ui.clients.map((one) => html`<li class="ok-client"><a class="ok-row-main" href=${clientPageOf(one.id, PAGES.clients)}><b>${one.name}</b></a></li>`)}</ul>`) : nothing}
      ${view !== "arrived" || !lists.seen.length ? nothing : ui.older ? group("seen", t.seen, lists.seen.length, rows(lists.seen)) : html`<button class="ok-older" type="button" @click=${() => set({ older: true })}>${t.seen} <span>${lists.seen.length}</span></button>`}
      ${mine ? sources.map(([id, source]) => (!source.next ? nothing : source.failed ? listProblem(t.olderDown, () => home.load(id, true)) : html`<button class="ok-older" type="button" @click=${() => home.load(id, true)}>${t.older(source.beyond)}</button>`)) : nothing}
      ${mine && home.finished ? finished(state) : nothing}
      ${view === "arrived" ? sources.map(([, { all, beyond }]) => (all ? html`<a class="ok-older" href=${all} target="_blank" rel="noopener">${t.allInPlane(beyond)}</a>` : nothing)) : nothing}
      ${foot ? held : nothing}
    </section>`;
  }

  // ── The open item ─────────────────────────────────────────────────────────
  // An image that does not come: the piece may have been resolved meanwhile, so the list is read again.
  const lost = (key) => { if (ui.lost !== key) { set({ lost: key }); home.load("pieces"); } };
  const preview = ({ key, preview: image, name, format }) => (!image?.src ? nothing : ui.lost === key ? html`<p class="ok-note">${t.noPreview}</p>` : html`<figure class="ok-shot"><img .style=${image.width && image.height ? `--ok-w: ${image.width}px; --ok-ratio: ${image.width / image.height}` : ""} @error=${() => lost(key)} src=${image.src} width=${image.width ?? nothing} height=${image.height ?? nothing} alt=${name}><figcaption><span>${format}</span><details><summary>${label("preview", t.preview)}</summary><p>${T.needs.preview}</p></details></figcaption></figure>`);

  function changes(row) {
    // Whoever may not ask for changes any more can still copy what they had written.
    const text = home.draftOf(row.key), may = row.actions.includes("changes"), submit = (event) => { event.preventDefault(); if (text.trim()) home.act("changes", row.key, { text: text.trim() }); else event.currentTarget.querySelector("textarea").focus(); };
    return html`<form class="ok-fill ok-writes-in" @submit=${submit}>
      <label><span>${t.draft}</span><textarea rows="4" maxlength="2000" ?readonly=${!may || home.state().busy.has(row.key)} .value=${text} @input=${(event) => home.draft(row.key, event.target.value)}></textarea></label>
      <p class="ok-fill-note">${may ? t.draftHint : t.draftKept}</p>
      <div class="ok-fill-end">${button({ label: may ? T.cancel : t.discard, click: () => { if (may && better("write")) ui.aside.add(row.key); else home.draft(row.key, ""); set({ writing: false }); } })}${may ? button({ label: a.changes, type: "submit", variant: "primary", needs: needsOf("changes", row) }) : nothing}</div>
    </form>`;
  }
  // Who may be given something of this client: whoever sees it. The server says it person by person, and checks it again.
  const able = (client) => (ui.people ?? []).filter((person) => !client || person.client_ids?.includes(client));
  // The button is with the others of the panel; what it still needs, here, and it says so when it is pressed without it.
  const classifyAs = (row) => { if (ui.client) return home.act("classify", row.key, { client: ui.client, name: ui.clients?.find((one) => one.id === ui.client)?.name }); if (ui.clients) set({ problem: t.pickClient }); place.querySelector(".ok-pick input")?.focus(); };
  const classify = () => html`<div class="ok-fill">
      <fieldset aria-describedby=${ui.problem ? "ok-pick-problem" : nothing}><legend>${t.classify}</legend>${ui.problem ? problemLine(ui.problem, nothing, "ok-pick-problem") : nothing}${!ui.clients && ui.tried ? problemLine(t.noClients, html`<button type="button" @click=${() => readLists()}>${T.retry}</button>`) : nothing}${ui.clients?.map((one) => html`<label class="ok-pick"><input type="radio" name="client" value=${one.id} .checked=${ui.client === one.id} @change=${() => set({ client: one.id, problem: "" })}><span>${one.name}</span></label>`)}</fieldset>
      <p class="ok-fill-note">${t.pickUnknown}</p>
    </div>`;

  function panel(row, view, newer = null) {
    const state = home.state(), busy = state.busy.has(row.key) || Boolean(newer), problem = state.problems.get(row.key), has = (id) => row.actions.includes(id), later = view === "later";
    const main = later ? "back" : ["done", "approve", "classify", "seen"].find(has), page = clientPageOf(row.client?.id, PAGES.clients), owner = row.client && { ...row.client, name: row.client.name || ui.clients?.find((one) => one.id === row.client.id)?.name }, clientOf = (one) => { const href = clientPageOf(one?.id, PAGES.clients); return href ? html`<a href=${href}>${one.name}</a>` : one?.name; }, close = () => home.go({ view, open: null }), piece = row.source === "pieces", said = row.source === "reception" || row.kind === "notice";
    const approve = () => sheet().askApprove(row, () => home.act("approve", row.key, { approval: row.approval }));
    const write = () => { ui.aside.delete(row.key); set({ writing: true }); reach(place.querySelector(".ok-fill textarea")); };
    const give = has("assign") ? able(row.client?.id).filter((person) => !row.people.some((one) => one.id === person.id)).map((person) => ({ id: "to-" + person.id, label: better("who") && person.role ? `${a.assign} a ${person.name} · ${person.role}` : `${a.assign} a ${person.name}`, icon: "profile", needs: needsOf("assign", row), run: () => home.act("assign", row.key, { person: person.id, people: [person], name: person.name }) })) : [];
    const rest = [
      ...(!later && has("openPlane") && row.href ? [{ id: "plane", label: a.openPlane, icon: "out", href: row.href, out: true }] : []),
      ...give,
      ...(has("edit") ? [{ id: "edit", label: a.edit, icon: "edit", needs: needsOf("edit", row), run: () => editTodo(row, { people: ui.people, clients: ui.clients, save: async (change) => (await home.act("edit", row.key, change) ? null : home.state().problems.get(row.key) ?? { kind: "gone" }) }) }] : []),
      ...(has("delete") ? [{ id: "delete", label: a.delete, icon: "trash", needs: needsOf("delete", row), run: () => home.act("delete", row.key) }] : []),
    ];
    const ownerIs = names(row.people) || (row.shared ? t.theTeam : row.kind === "work" ? t.nobody : "");
    const own = [
      main ? button({ label: row.completion?.label ?? a[main], variant: ui.writing || row.completion?.undoes ? undefined : "primary", needs: needsOf(main, row), disabled: busy, click: main === "approve" ? approve : main === "classify" ? () => classifyAs(row) : () => home.act(main, row.key) }) : nothing,
      has("changes") && !ui.writing ? button({ label: a.changes, needs: needsOf("changes", row), disabled: busy, click: write }) : nothing,
      has("see") && page ? linkButton({ label: a.openClient, href: page, variant: "primary" }) : has("see") && (row.source === "ready" || !row.ads?.some((ad) => ad.client)) ? linkButton({ label: a.open, href: row.href, variant: "primary" }) : nothing,
      has("open") && row.href ? linkButton({ label: a.open, href: row.href }) : nothing,
      !later && has("later") ? menu({ title: a.later, items: laterItems(row), trigger: { label: a.later, needs: needsOf("later", row), disabled: busy } }) : nothing,
    ];
    // «…» alone does not say what can be done: with no other button, the first of what it had is the button.
    const alone = own.every((one) => one === nothing) ? rest.shift() : null;
    return html`<article class="ok-panel" aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${icon(row.icon ?? SOURCE_ICON[row.source] ?? "apps")}${piece ? sheet().kindOf(row) : row.label ?? t.sources[row.source]}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1">${together(row.title)}</h2>
      ${piece ? html`${sheet().newerOf(newer, () => { seen.front = null; draw(); })}${sheet().newsOf(row)}` : nothing}
      <div class="ok-panel-do">
        ${own}
        ${!alone ? nothing : alone.href ? linkButton(alone) : button({ label: alone.label, needs: alone.needs, disabled: busy, click: alone.run })}
        ${rest.length ? menu({ title: T.more, items: rest, trigger: { label: T.more, icon: "dots", only: true } }) : nothing}
      </div>
      ${problem ? problemOfRow(row, problem) : nothing}
      ${row.blocked && problem?.kind !== row.blocked ? html`<p class="ok-note">${t.notMine[row.blocked] ?? t.notMine.author}</p>` : nothing}
      ${ui.writing && (has("changes") || home.draftOf(row.key)) ? changes(row) : nothing}
      ${/* What was asked to change goes before the picture: it is what there is to do. */ piece && row.kind === "work" && row.body ? html`<blockquote class="ok-said-text">${together(row.body)}</blockquote>` : nothing}
      ${preview(row)}
      ${piece && row.kind !== "work" && row.body ? html`<p class="ok-panel-text">${together(row.body)}</p>` : nothing}
      ${facts([
        [t.facts.client, owner?.name && (row.proposed ? t.proposed(owner.name) : clientOf(owner))], [t.facts.due, row.due && (row.urgency === "late" ? t.late(dueAt(row)) : dueAt(row)), row.urgency === "late"],
        [t.facts.who, ownerIs && better("who") && give.length ? html`<span class="ok-owner">${menu({ title: a.assign, items: give, trigger: { label: ownerIs, about: B.who.change, disabled: busy } })}</span>` : ownerIs], [t.facts.author, row.author], [row.kind === "signal" ? t.facts.from_ : t.facts.since, row.since && (longDay(row.since) || longMoment(row.since))],
        [t.facts.from, row.sender], [t.facts.channel, row.source === "reception" && row.channel], [t.facts.received, said ? longMoment(row.at) : ""], [t.facts.code, row.code],
      ])}
      ${!row.body || piece ? nothing : said ? html`<blockquote class="ok-said-text">${together(row.body)}</blockquote>` : html`<p class="ok-panel-text">${together(row.body)}</p>`}
      ${row.ads?.length ? html`<ul class="ok-panel-list">${row.ads.map((ad) => html`<li><b>${together(ad.name)}</b>${ad.about || ad.client || ad.since ? html`<small>${[ad.client && row.client?.id !== ad.client.id ? clientOf(ad.client) : "", ad.about, ad.since && t.sinceDay(longDay(ad.since) || longMoment(ad.since))].filter(Boolean).map((part) => html`<span>${part}</span>`)}</small>` : nothing}</li>`)}</ul>` : nothing}
      ${has("classify") ? classify() : nothing}
    </article>`;
  }

  // «Nuevo pendiente»: a short form in the place of the open item. What is half written stays in this tab (home.draft)
  // until it is saved, also if the person changes page or the server does not answer.
  function newTodo() {
    const w = T.todo, me = data.person ?? {}, kept = JSON.parse(home.draftOf(NEW) || "{}"), form = { title: "", client_id: "", due: "", assignee_id: me.id ?? "", ...kept }, close = () => home.go({ view: home.state().view });
    const change = (name) => (event) => { ui.problem = ""; home.draft(NEW, JSON.stringify({ ...kept, [name]: event.target.value })); };
    // Until it is known who there is, this person. Whoever was chosen stays chosen: if they cannot see the client, it says so
    // and it is not saved, because nobody would find out that it has reached no one.
    const who = ui.people ? able(form.client_id) : [me], chosen = form.assignee_id && (ui.people ?? [me]).find((person) => person.id === form.assignee_id), unable = Boolean(chosen) && !who.includes(chosen);
    const people = unable ? [...who, chosen] : who;
    // What was chosen and is in no list keeps its place: that list could not be read, or it is not there any more. Nothing
    // is sent without it, because the to-do would be saved for nobody.
    const away = { who: Boolean(form.assignee_id) && !chosen, client: Boolean(form.client_id) && !ui.clients?.some((one) => one.id === form.client_id) }, lost = away.who ? "who" : away.client ? "client" : "";
    const choose = (name, nobody, all, bad = false, gone = "") => html`<span class="ok-select"><select @change=${change(name)} aria-invalid=${bad ? "true" : nothing} aria-describedby=${bad ? "ok-new-problem" : nothing}><option value="" .selected=${!form[name]}>${nobody}</option>${gone ? html`<option value=${form[name]} .selected=${true}>${gone}</option>` : nothing}${all.map((one) => html`<option value=${one.id} .selected=${one.id === form[name]}>${better("who") && one.role ? `${one.name} · ${one.role}` : one.name}</option>`)}</select></span>`;
    const save = async (event) => {
      event.preventDefault();
      if (!form.title.trim()) { set({ problem: w.missing }); return place.querySelector(".ok-fill input").focus(); }
      if (unable) return place.querySelector(".ok-fill select[aria-invalid]").focus();
      if (ui.saving) return;
      if (lost) {
        const known = () => (lost === "who" ? ui.people : ui.clients);
        if (known()) return place.querySelector(".ok-new select[aria-invalid]").focus();
        set({ saving: true, problem: "" });
        await readLists();
        set({ saving: false, problem: known() ? "" : w.unread[lost] });
        // With the list here, the same press goes on.
        if (known()) place.querySelector(".ok-new")?.requestSubmit();
        return;
      }
      set({ saving: true, problem: "" });
      const problem = await home.create({ title: form.title.trim(), client_id: form.client_id || null, due: form.due || null, assignee_id: form.assignee_id || null }, NEW);
      set({ saving: false, problem: problem && home.state().form ? problemText(problem) : "" });
    };
    const missing = { who: away.who && ui.people !== null, client: away.client && ui.clients !== null };
    const wrong = unable ? w.unable(chosen.name) : missing.who ? w.away.who : missing.client ? w.away.client : ui.problem;
    const drop = button({ label: T.cancel, click: () => { home.draft(NEW, ""); close(); } });
    return html`<article class="ok-panel ok-writes" aria-labelledby="ok-new-title" @keydown=${(event) => { if (event.key === "Escape") close(); }}>
      <header class="ok-panel-top"><h2 class="ok-panel-title" id="ok-new-title">${w.new}</h2>${closeButton(close)}</header>
      <form class="ok-fill ok-new" novalidate @submit=${save}>
        <label><span>${w.title}</span><input type="text" maxlength="200" enterkeyhint="done" .value=${form.title} @input=${change("title")} aria-invalid=${ui.problem === w.missing ? "true" : nothing} aria-describedby=${ui.problem ? "ok-new-problem" : nothing}></label>
        <label><span>${w.client}</span>${choose("client_id", w.none, ui.clients ?? [], missing.client, away.client && w.chosen.client)}</label>
        <div class="ok-fill-pair">
          <label><span>${w.due}</span>${dayField(form.due, change("due"))}</label>
          <label><span>${w.who}</span>${choose("assignee_id", t.nobody, people, unable || missing.who, away.who && w.chosen.who)}</label>
        </div>
        ${wrong ? problemLine(wrong, nothing, "ok-new-problem") : nothing}
        ${data.plane ? html`<p class="ok-fill-note">${w.stays}</p>` : nothing}
        <div class="ok-fill-end"><span class="ok-writes-phone ok-writes-back">${button({ label: T.titles.home, icon: "back", variant: "quiet", click: close })}</span><span class="ok-writes-wide">${drop}</span>${button({ label: w.save, type: "submit", variant: "primary", needs: "todos", disabled: ui.saving })}</div>
        <p class="ok-writes-phone">${drop}</p>
      </form>
    </article>`;
  }

  const doneName = ({ action, to, past, free }) => past ?? (free != null ? a.did.free(free) : action === "given" || action === "givenNew" ? a.did.given(to) : action === "later" ? a.did.until(namedDay(to)) : action === "classify" && to ? a.did.classifiedIn(to) : a.did[action]);

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    if (glances() && !touched && home.late()) return home.show(false);
    const state = home.state(), { view, form, focus, done } = state, lists = home.lists(), found = state.open ? home.find(state.open) : null;
    const row = found && { ...found, ...[...flat(lists, "mine"), ...lists.later].find((one) => one.key === found.key) };
    const open = form ? NEW : row ? row.key : null, opened = open !== seen.open;
    // The piece as the person has it in front: a version that arrives meanwhile is offered, and does not take its place.
    const newer = !opened && row?.version?.n > seen.front?.version?.n ? row.version.n : null, front = newer ? seen.front : row;
    if (opened) Object.assign(ui, { writing: Boolean(row && home.draftOf(row.key)) && !ui.aside.has(row.key), client: "", saving: false, problem: "" });
    render(html`<div class="ok-split" ?data-side=${Boolean(open)}>
      ${list(view, state.open)}
      ${keyed(open, form ? newTodo() : row ? panel(front, view, newer) : nothing)}
      ${doneLine({ done, name: done && doneName(done), undo: done?.undo && home.undo, dismiss: home.dismiss, left: t.left(home.left()), way: better("said") && done?.action === "classify" && !done.problem && done.undo && clientPageOf(done.client, PAGES.clients) ? { label: B.said.page, href: clientPageOf(done.client, PAGES.clients) } : null })}
    </div>`, place);
    const rows = flat(lists, view).length;
    // Another view is another list: nothing comes up under the finger there.
    if (view !== seen.view) left(false); else if (rows < seen.rows) left();
    Object.assign(seen, { rows, view });
    // The focus: to what has just opened; after an action, to the next row, or to the title when none is left.
    if (opened) open ? at.opened() : at.closed();
    if (opened && open) place.querySelector(form ? ".ok-fill input" : ".ok-panel-title")?.focus({ preventScroll: true });
    if (focus !== seen.focus && focus && !state.open && !form) focusRow(focus.key, opened);
    Object.assign(seen, { open, focus, front });
    // Who there is to assign to and which clients there are, once the rows are in sight: only the buttons need them.
    if (!state.together || seen.together) return;
    seen.together = true;
    readLists();
  }
  home.subscribe(draw);
  enter(place);
  for (const change of ["online", "offline"]) addEventListener(change, draw);
  onNarrow(draw);
  draw();
  return { again: () => seen.together && readLists(true) };
}
