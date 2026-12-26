// OikSys frame v1 · Inicio, drawn with lit-html. What the rows are is in home-model.js, what a person has chosen in
// home-state.js and what a button does in work-actions.js: here there are no requests, no permissions and no rules.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import T from "./es-work.js";
import { addressOf, fitting, flat, laterDays } from "./home-model.js";
import { clientPageOf } from "./client-id.js";
import PAGES from "./pages.js";
import { problemText, wayOut } from "./work-actions.js";
import { editTodo } from "./todo-edit.js";
import { datedDay, longDay, longMoment, namedDay, shortDay, shortMoment } from "./work-dates.js";
import { ask, askEnd, button, closeButton, dayField, doneLine, empty, enter, facts, focusRow, icon, linkButton, loading, menu, onNarrow, plain, problemLine, heights, settling, walk } from "./work-controls.js";
import { together } from "./together.js";

const t = T.home, a = T.actions, NEW = "new-todo";
const SOURCE_ICON = { tasks: "task", todos: "task", "todo-notices": "notice", pieces: "piece", reception: "chat", ads: "ads", offers: "signal", notifications: "notice", agents: "agent", clients: "clients", ready: "piece" };
// The first of these a row admits is its button in the list; the panel has them all.
const FIRST = ["done", "review", "seen", "see", "open", "openPlane"];
// The height of a row, at least (work.css, .ok-row).
const ROW = 68;
const dueAt = ({ due, hour }) => [longDay(due), hour].filter(Boolean).join(", ");
const names = (people) => people.map((person) => person.name).join(", ");

/**
 * @param {Element} place
 * @param {{ home: object, data: object, read: (url: string) => Promise<any>, notes?: { id: string, href?: string, what?: string, close?: () => void }[], seen?: boolean }} o  seen: with what was already seen in sight
 */
export function mountHome(place, { home, data, read, notes = [], seen: older = false }) {
  const left = settling(place), at = heights(), writes = Boolean(data.sources?.includes("todos") && data.can?.includes("todos"));
  // What is only of this screen: who there is to give something to, their clients, and the to-do that is being saved.
  const ui = { people: null, clients: null, tried: false, older, saving: false, problem: "", closed: new Set() }, seen = { open: null, focus: null, asked: false, rows: 0 };
  const set = (change) => { Object.assign(ui, change); draw(); };

  // Where nothing sends rows yet: this company has none of the applications that would.
  // Their agents only bring notices.
  const bare = () => Object.entries(home.state().sources).every(([id, { kind }]) => id === "agents" || kind === "absent");
  // With something to list, the clients are only asked for by whoever may register the first one or write a to-do, and for
  // the name of the one an open row is of, when its application says only which one.
  const unnamed = () => { const { open } = home.state(), row = open && home.find(open); return Boolean(row?.client && !row.client.name); };
  const wanted = () => bare() || writes || data.can?.includes("clients") || unnamed();
  // Each list that has not been read, null, is asked for again; with `all`, both are, and what this person may not see any more leaves.
  const none = (name) => (error) => { if ([403, 404].includes(error?.status)) set({ [name]: [] }); };
  const readLists = (all = false) => wanted() && Promise.all([
    !writes || (ui.people && !all) ? null : read("/api/work/v1/people").then((body) => set({ people: (body.people ?? []).map((one) => ({ ...one, client_ids: Array.isArray(one.client_ids) ? one.client_ids : [] })) }), none("people")),
    ui.clients && !all ? null : read("/api/bff/v1/my-clients").then((body) => set({ clients: (body.clients ?? []).map(({ id, name }) => ({ id, name })) }), none("clients")),
  ]).then(() => set({ tried: true }));
  // The application of the installation a source is: its name and its address.
  const appOf = (id) => data.catalogue?.flatMap((group) => group.items).find((item) => "app:" + item.id === id);
  const named = (ids) => new Intl.ListFormat("es").format([...new Set(ids.map((id) => t.missingNames[id === "signals" ? "ads" : id] ?? appOf(id)?.label))]);
  const labelOf = (row) => row.label ?? t.sources[row.source], iconOf = (row) => icon(row.icon ?? SOURCE_ICON[row.source]);

  // ── The list ──────────────────────────────────────────────────────────────
  const laterItems = (row) => [...laterDays().map(({ id, until }) => ({ id, label: t.when[id], hint: datedDay(until), run: () => home.act("later", row.key, { until }) })),
    { id: "other", label: t.when.other, run: () => otherDay(row) }];
  function otherDay(row) {
    const [{ until: first }] = laterDays();
    ask({ title: t.otherDay, body: (shut) => html`<form class="ok-fill" @submit=${(event) => { event.preventDefault(); const { value: until } = event.currentTarget.querySelector("input"); shut(); home.act("later", row.key, { until }); }}>
      <label><span class="ok-sr">${t.otherDay}</span><input type="date" required min=${first} .value=${first}></label>${askEnd(shut, button({ label: a.later, type: "submit", variant: "primary" }))}</form>` });
  }

  /** The button of a row in the list. A decision and a signal open; the rest is done there and then. */
  function rowButton(row, view, disabled) {
    if (view === "later") return button({ label: a.back, about: row.title, disabled, click: () => home.act("back", row.key) });
    // What another person has is theirs to do: here it only opens.
    const id = row.sent ? null : FIRST.find((one) => row.actions.includes(one));
    if (!id) return nothing;
    if (["review", "see"].includes(id)) return button({ label: a[id], about: row.title, click: () => home.go({ view, open: row.key }) });
    if (id === "openPlane" || id === "open") return row.href ? linkButton({ label: a.open, href: row.href, out: row.out }) : nothing;
    return button({ label: row.completion?.label ?? a[id], about: row.title, disabled, click: () => home.act(id, row.key) });
  }
  function problemOfRow(row, problem) {
    const way = wayOut(problem);
    return problemLine(problemText(problem), way === "retry" ? html`<button type="button" @click=${() => home.act(problem.action, row.key, problem.input)}>${T.retry}</button>`
      : way === "check" ? html`<button type="button" @click=${() => home.check(row.key)}>${a.check}</button>` : nothing);
  }
  function rowOf(row, view, open) {
    const state = home.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), late = row.urgency === "late";
    const when = view === "later" ? shortDay(row.until) : row.due ? shortDay(row.due) : row.at ? shortMoment(row.at) : "";
    return html`<li class="ok-row" data-key=${row.key} ?data-open=${open} ?data-busy=${busy} ?data-new=${row.unread}>
      <span class="ok-row-source" title=${labelOf(row)}>${iconOf(row)}</span>
      <a class="ok-row-main" href=${addressOf(location.search, { view, open: row.key }) || location.pathname} aria-current=${open ? "true" : nothing} @click=${(event) => { if (plain(event)) { event.preventDefault(); home.go({ view, open: open ? null : row.key }); } }}>
        <b>${together(row.title)}</b>
        <span class="ok-row-context">${/* «Con retraso» already says why. */ row.urgent && !late ? html`<span data-warn>${t.urgent}</span> ` : nothing}${row.context ? html`<span>${row.context}</span>` : nothing}${row.shared ? html`<span class="ok-row-whose">${t.team}</span>` : nothing}${when ? html`<span class="ok-row-when-in" ?data-late=${late}>${when}</span>` : nothing}</span>
      </a>
      ${when ? html`<span class="ok-row-when" ?data-late=${late} aria-hidden="true">${when}</span>` : nothing}
      <span class="ok-row-do">${view !== "later" && row.actions.includes("later") ? html`<span class="ok-row-wait">${menu({ title: a.later, items: laterItems(row), trigger: { label: a.later, about: row.title, icon: "later", only: true, variant: "quiet", disabled: busy } })}</span>` : nothing}${rowButton(row, view, busy)}</span>
      ${problem && !open ? problemOfRow(row, problem) : nothing}
    </li>`;
  }
  /** What this person has finished, at the end of what is theirs to do and only when it is asked for. */
  function finished({ finished: known, busy }) {
    const w = t.finished;
    return html`<button class="ok-older" type="button" aria-expanded=${String(Boolean(known))} @click=${() => home.finished(!known)}>${w.show}</button>
      ${!known ? nothing : known.kind === "loading" ? loading() : known.kind === "down" ? problemLine(w.down, html`<button type="button" @click=${() => home.finished()}>${T.retry}</button>`)
        : !known.rows.length ? html`<p class="ok-list-note" role="status">${w.none}</p>`
        : html`<ul class="ok-rows" aria-label=${w.name}>${repeat(known.rows, (row) => row.key, (row) => html`<li class="ok-client is-archived" ?data-busy=${busy.has(row.key)}><span><b>${together(row.title)}</b><small>${row.context ? `${row.context} · ` : ""}${shortMoment(row.at)}</small></span>${row.reopens ? button({ label: w.back, about: row.title, disabled: busy.has(row.key), click: () => home.reopen(row) }) : nothing}</li>`)}</ul>`}`;
  }
  /** What a company that has just started has not done yet: only for whoever can do it, and while there is nothing else to see. */
  function start() {
    const page = data.catalogue?.flatMap((group) => group.items).find((item) => item.id === "clients")?.href;
    if (!page || !data.can?.includes("clients") || !ui.clients || ui.clients.length) return nothing;
    const steps = [["client", page], ...(writes ? [["todo", addressOf(location.search, { view: "mine", form: true }), () => home.go({ view: "mine", form: true })]] : [])];
    return html`<section aria-labelledby="ok-g-start"><h2 class="ok-group" id="ok-g-start">${t.start.name}</h2><ul class="ok-rows">${steps.map(([id, href, run]) => html`<li class="ok-client"><a class="ok-row-main" href=${href} @click=${(event) => { if (run && plain(event)) { event.preventDefault(); run(); } }}><b>${t.start[id][0]}</b><span class="ok-row-context"><span>${t.start[id][1]}</span></span></a></li>`)}</ul></section>`;
  }
  const listProblem = (said, retry) => html`<p class="ok-problem is-list" role="alert"><span>${said}</span><button type="button" @click=${retry}>${T.retry}</button></p>`;
  function list(view, open) {
    const state = home.state(), lists = home.lists(), sources = Object.entries(state.sources), of = (kind) => sources.filter(([, source]) => source.kind === kind).map(([id]) => id);
    const { missing, partial, more: further, again } = home.lacks(), none = !flat(lists, view).length, mine = view === "mine", late = home.late();
    // With no rows to come, the page has their clients and not only a sentence. Until they have been read there is nothing to say of them.
    const instead = mine && bare(), unread = instead && !ui.clients, waiting = of("loading").length > 0 || (unread && !ui.tried);
    const rows = (items) => html`<ul class="ok-rows">${repeat(items, (row) => row.key, (row) => rowOf(row, view, row.key === open))}</ul>`;
    // What applications send and does not fit is said above the list, where it is seen without going down, and where it is missing.
    const { groups, more } = fitting(mine ? lists.mine : [{ id: view, rows: flat(lists, view) }], { keep: [open, state.focus?.key] }), wrong = sources.filter(([, source]) => source.wrong);
    const inApp = ({ source, n }, said) => { const app = appOf(source); return app ? said(n, app) : nothing; };
    const above = (said) => (one) => inApp(one, (n, app) => html`<p class="ok-own-note" role="status"><span>${said(n, app.label)}</span><a href=${app.href}>${t.openApp(app.label)}</a></p>`);
    const drawn = ({ rows: items, more: rest }) => html`${rows(items)}${rest.map((one) => inApp(one, (n, app) => html`<a class="ok-older" href=${app.href}>${t.moreOf(n, app.label)}</a>`))}`;
    // What is for today goes after what is late: when that fills the screen, today would not be seen.
    const today = groups.find(({ id }) => id === "today"), before = groups.find(({ id }) => id === "late")?.rows.length ?? 0;
    const group = (id, name, count, content, late = false) => html`<section aria-labelledby="ok-g-${id}"><h2 class="ok-group" id="ok-g-${id}" ?data-late=${late}>${name} <span>${count}</span></h2>${content}</section>`;
    // It moves no row. In «Te toca» it lies over the name of a group, so it goes after the notices; the other views have no
    // groups, and there it would cover the first row: it is at the end, and stays in sight at the foot.
    const held = late ? html`<p class="ok-own-note is-late" ?data-foot=${!mine} role="status"><span>${t.held[view](late)}</span><button type="button" @click=${home.show}>${a.see}</button></p>` : nothing;
    // What this person can put right about their own account: one line above the list, with where it is done.
    const gone = state.gone ? html`<p class="ok-own-note" role="status"><span>${state.gone.unsure ? t.unsure : state.gone.badly ? t.badly : state.gone.doubt ? t.doubt : state.gone.outcome ? t.resolved(state.gone.outcome, longMoment(state.gone.outcome.at)) : t.gone(state.gone.who)}</span><button type="button" class="ok-note-close" aria-label=${T.close} @click=${home.dismiss}>${icon("close")}</button></p>` : nothing;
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
      ${mine ? wrong.map(([source, { wrong: n }]) => above(t.wrong)({ source, n })) : nothing}${more.map(above(t.over))}
      ${mine && further.length ? html`<p class="ok-own-note" role="status"><span>${further.length > 1 ? t.moreOfAll(new Intl.ListFormat("es").format(further.map(({ id }) => t.moreNames[id]))) : t.moreIn[further[0].id][0]}</span>${further.map(({ id, href }) => (href ? html`<a href=${href} target=${/^https?:/.test(href) ? "_blank" : nothing} rel=${/^https?:/.test(href) ? "noopener" : nothing}>${t.moreIn[id][1]}</a>` : nothing))}</p>` : nothing}
      ${mine && today?.rows.length && before * ROW > innerHeight ? html`<p class="ok-own-note"><span>${t.today(today.all)}</span><a href="#ok-g-today" @click=${(event) => { event.preventDefault(); focusRow(today.rows[0].key); }}>${t.seeToday}</a></p>` : nothing}
      ${mine ? held : nothing}
      ${mine ? repeat(groups, ({ id }) => id, (one) => group(one.id, t.groups[one.id], one.all, drawn(one), one.id === "late")) : none ? nothing : drawn(groups[0])}
      ${!none ? nothing : waiting ? loading() : again.length || (mine && (wrong.length || further.length || sources.some(([, source]) => source.next))) ? nothing : unread ? listProblem(t.noClients, () => readLists()) : html`${empty(t.empty[mine && writes ? "mineNew" : view === "arrived" && !data.sources?.includes("agents") ? "arrivedTeam" : view])}${mine ? start() : nothing}`}
      ${instead && ui.clients?.length
        ? group("clients", t.clients, ui.clients.length, html`<ul class="ok-rows">${ui.clients.map((one) => html`<li class="ok-client"><a class="ok-row-main" href=${clientPageOf(one.id, PAGES.clients)}><b>${one.name}</b></a></li>`)}</ul>`) : nothing}
      ${view !== "arrived" || !lists.seen.length ? nothing : ui.older ? group("seen", t.seen, lists.seen.length, rows(lists.seen)) : html`<button class="ok-older" type="button" @click=${() => set({ older: true })}>${t.seen} <span>${lists.seen.length}</span></button>`}
      ${mine ? sources.map(([id, source]) => (!source.next ? nothing : source.failed ? listProblem(t.olderDown, () => home.load(id, true)) : html`<button class="ok-older" type="button" @click=${() => home.load(id, true)}>${t.older(source.beyond)}</button>`)) : nothing}
      ${mine && home.finished ? finished(state) : nothing}
      ${view === "arrived" ? sources.map(([, { all, beyond }]) => (all ? html`<a class="ok-older" href=${all} target="_blank" rel="noopener">${t.allInPlane(beyond)}</a>` : nothing)) : nothing}
      ${mine ? nothing : held}
    </section>`;
  }

  // ── The open item ─────────────────────────────────────────────────────────
  const askApprove = (row) => ask({ title: t.confirm.title(row.name), text: t.confirm.text, body: (shut) => askEnd(shut, button({ label: t.confirm.action, variant: "primary", click: () => { shut(); home.act("approve", row.key); } })) });
  // Who may be given something of this client: whoever sees it. The server says it person by person, and checks it again.
  const able = (client) => (ui.people ?? []).filter((person) => !client || person.client_ids.includes(client));
  function panel(row, view) {
    const state = home.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), has = (id) => row.actions.includes(id), later = Boolean(row.until);
    const main = later ? "back" : ["done", "approve", "seen"].find(has), page = clientPageOf(row.client?.id, PAGES.clients), owner = row.client && { ...row.client, name: row.client.name || ui.clients?.find((one) => one.id === row.client.id)?.name }, clientOf = (one) => { const href = clientPageOf(one?.id, PAGES.clients); return href ? html`<a href=${href}>${one.name}</a>` : one?.name; }, close = () => home.go({ view, open: null }), said = row.source === "reception" || row.kind === "notice";
    const rest = [
      ...(!later && has("openPlane") && row.href ? [{ id: "plane", label: a.openPlane, icon: "out", href: row.href, out: true }] : []),
      ...(has("assign") ? able(row.client?.id).filter((person) => !row.people.some((one) => one.id === person.id)).map((person) => ({ id: "to-" + person.id, label: a.assignTo(person.name), icon: "profile", run: () => home.act("assign", row.key, { person: person.id, people: [person], name: person.name }) })) : []),
      ...(has("edit") ? [{ id: "edit", label: a.edit, icon: "edit", run: () => editTodo(row, { people: ui.people, clients: ui.clients, latest: () => home.find(row.key), save: async (change) => (await home.act("edit", row.key, change) ? null : home.state().problems.get(row.key) ?? { kind: "gone" }) }) }] : []),
      ...(has("delete") ? [{ id: "delete", label: a.delete, icon: "trash", run: () => home.act("delete", row.key) }] : []),
    ];
    const own = [
      main ? button({ label: row.completion?.label ?? a[main], variant: row.sent ? undefined : "primary", disabled: busy, click: main === "approve" ? () => askApprove(row) : () => home.act(main, row.key) }) : nothing,
      has("see") && page ? linkButton({ label: a.openClient, href: page, variant: "primary" }) : nothing,
      has("see") ? linkButton({ label: a.openSummary, href: row.href, variant: page ? undefined : "primary" }) : nothing,
      has("open") && row.href ? linkButton({ label: a.open, href: row.href }) : nothing,
      // What a notice of a to-do is about: the to-do itself, while it waits; when it is finished, the way to reopen it.
      row.about?.done && row.about.actions.includes("done") ? button({ label: t.finished.back, disabled: busy, click: () => { close(); home.reopen(row.about); } })
        : row.about && home.find(row.about.key) ? button({ label: t.seeTodo, click: () => home.go({ view: "mine", open: row.about.key }) }) : nothing,
      !later && has("later") ? menu({ title: a.later, items: laterItems(row), trigger: { label: a.later, disabled: busy } }) : nothing,
    ];
    // «…» alone does not say what can be done: with no other button, the first of what it had is the button.
    const alone = own.every((one) => one === nothing) ? rest.shift() : null;
    return html`<article class="ok-panel" aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${iconOf(row)}${labelOf(row)}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1">${together(row.title)}</h2>
      <div class="ok-panel-do">
        ${own}
        ${!alone ? nothing : alone.href ? linkButton(alone) : button({ label: alone.label, disabled: busy, click: alone.run })}
        ${rest.length ? menu({ title: T.more, items: rest, trigger: { label: T.more, icon: "dots", only: true } }) : nothing}
      </div>
      ${problem ? problemOfRow(row, problem) : nothing}
      ${row.blocked && problem?.kind !== row.blocked ? html`<p class="ok-note">${T.problems[row.blocked]}</p>` : nothing}
      ${facts([
        [t.facts.client, owner?.name && (row.proposed ? t.proposed(owner.name) : clientOf(owner))], [t.facts.due, row.due && (row.urgency === "late" ? t.late(dueAt(row)) : dueAt(row)), row.urgency === "late"],
        [t.facts.who, names(row.people) || (row.shared ? t.theTeam : row.kind === "work" ? t.nobody : "")], [t.facts.author, row.author], [t.facts.format, row.format], [row.kind === "signal" ? t.facts.from_ : t.facts.since, row.since && (longDay(row.since) || longMoment(row.since))],
        [t.facts.from, row.sender], [t.facts.channel, row.source === "reception" && row.channel], [t.facts.received, said ? longMoment(row.at) : ""], [t.facts.code, row.code],
      ])}
      ${!row.body ? nothing : said ? html`<blockquote class="ok-said-text">${together(row.body)}</blockquote>` : html`<p class="ok-panel-text">${together(row.body)}</p>`}
      ${row.ads?.length ? html`<ul class="ok-panel-list">${row.ads.map((ad) => html`<li><b>${together(ad.name)}</b>${ad.about || ad.client || ad.since ? html`<small>${[ad.client && row.client?.id !== ad.client.id ? clientOf(ad.client) : "", ad.about, ad.since && t.sinceDay(longDay(ad.since) || longMoment(ad.since))].filter(Boolean).map((part) => html`<span>${part}</span>`)}</small>` : nothing}</li>`)}</ul>` : nothing}
    </article>`;
  }

  // «Nuevo pendiente»: a short form in the place of the open item. What is half written stays in this tab (home.draft)
  // until it is saved, also if the person changes page or the server does not answer.
  function newTodo() {
    const w = T.todo, me = data.person ?? {}, written = JSON.parse(home.draftOf(NEW) || "{}"), form = { title: "", client_id: "", due: "", assignee_id: me.id ?? "", ...written }, close = () => home.go({ view: home.state().view });
    const change = (name) => (event) => { ui.problem = ""; home.draft(NEW, JSON.stringify({ ...written, [name]: event.target.value })); };
    // Until it is known who there is, this person. Whoever was chosen stays chosen: if they cannot see the client, it says so
    // and it is not saved, because nobody would find out that it has reached no one.
    const who = ui.people ? able(form.client_id) : [me], chosen = form.assignee_id && (ui.people ?? [me]).find((person) => person.id === form.assignee_id), unable = Boolean(chosen) && !who.includes(chosen);
    const people = unable ? [...who, chosen] : who;
    // What was chosen and is in no list keeps its place: that list could not be read, or it is not there any more. Nothing
    // is sent without it, because the to-do would be saved for nobody.
    const away = { who: Boolean(form.assignee_id) && !chosen, client: Boolean(form.client_id) && !ui.clients?.some((one) => one.id === form.client_id) }, lost = away.who ? "who" : away.client ? "client" : "";
    const choose = (name, nobody, all, bad = false, gone = "") => html`<span class="ok-select"><select @change=${change(name)} aria-invalid=${bad ? "true" : nothing} aria-describedby=${bad ? "ok-new-problem" : nothing}><option value="" .selected=${!form[name]}>${nobody}</option>${gone ? html`<option value=${form[name]} .selected=${true}>${gone}</option>` : nothing}${all.map((one) => html`<option value=${one.id} .selected=${one.id === form[name]}>${one.name}</option>`)}</select></span>`;
    const save = async (event) => {
      event.preventDefault();
      if (!form.title.trim()) { set({ problem: w.missing }); return place.querySelector(".ok-new input").focus(); }
      if (unable) return place.querySelector(".ok-new select[aria-invalid]").focus();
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
        <div class="ok-fill-end"><span class="ok-writes-phone ok-writes-back">${button({ label: T.titles.home, icon: "back", variant: "quiet", click: close })}</span><span class="ok-writes-wide">${drop}</span>${button({ label: w.save, type: "submit", variant: "primary", disabled: ui.saving })}</div>
        <p class="ok-writes-phone">${drop}</p>
      </form>
    </article>`;
  }

  const doneName = ({ action, to, past, free }) => past ?? (free != null ? a.did.free(free) : ["given", "givenNew"].includes(action) ? a.did.given(to) : action === "later" ? a.did.until(namedDay(to)) : a.did[action]);

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    const state = home.state(), { view, form, focus, done } = state, lists = home.lists(), found = state.open ? home.find(state.open) : null;
    const row = found && { ...found, ...[...flat(lists, "mine"), ...lists.later].find((one) => one.key === found.key) };
    const open = form ? NEW : row ? row.key : null, opened = open !== seen.open;
    if (opened) Object.assign(ui, { saving: false, problem: "" });
    render(html`<div class="ok-split" ?data-side=${Boolean(open)}>
      ${list(view, state.open)}
      ${keyed(open, form ? newTodo() : row ? panel(row, view) : nothing)}
      ${doneLine({ done, name: done && doneName(done), undo: done?.undo && home.undo, dismiss: home.dismiss, left: t.left(home.left()) })}
    </div>`, place);
    const rows = flat(lists, view).length;
    // Another view is another list: nothing comes up under the finger there.
    if (view !== seen.view) left(false); else if (rows < seen.rows) left();
    Object.assign(seen, { rows, view });
    // The focus: to what has just opened; after an action, to the next row, or to the title when none is left.
    if (opened) open ? at.opened() : at.closed();
    if (opened && open) place.querySelector(form ? ".ok-new input" : ".ok-panel-title")?.focus({ preventScroll: true });
    if (focus !== seen.focus && focus && !state.open && !form) focusRow(focus.key, opened);
    Object.assign(seen, { open, focus });
    // Who there is and their clients, once the rows are in sight. That nothing sends rows may be known later, with a slow source.
    if (!state.together || seen.asked || !wanted()) return;
    seen.asked = true;
    readLists();
  }
  home.subscribe(draw);
  enter(place);
  for (const change of ["online", "offline"]) addEventListener(change, draw);
  onNarrow(draw);
  draw();
  return { again: () => seen.asked && readLists(true) };
}
