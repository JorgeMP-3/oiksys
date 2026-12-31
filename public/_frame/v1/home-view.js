// OikSys frame v1 · Inicio, drawn with lit-html: the one that leads, large, with what can be done about it; the list of what waits
// beside it; and around them what home-beside.js draws. What the rows are is in home-model.js, what a person has chosen in
// home-state.js and what a button does in work-actions.js: here there are no requests, no permissions and no rules.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import T from "./es-work.js";
import I from "./es-home.js";
import { asking } from "./admins-model.js";
import { activeIn, countOf, flat, addressOf, listed, notedBy, pageOf } from "./home-model.js";
import { clientPageOf, refsOf } from "./client-id.js";
import PAGES from "./pages.js";
import { problemText, wayOut } from "./work-actions.js";
import { agoMoment, forDay, longDay, longMoment, namedDay, shortMoment } from "./work-dates.js";
import { button, doneLine, empty, facts, focusRow, goingOn, heights, icon, inField, isStacked, linkButton, loading, menu, onNarrow, plain, problemLine, settling, unmoved } from "./work-controls.js";
import { momentsOf } from "./later.js";
import { agentFace, face } from "./faces.js";
import { shot } from "./wall.js";
import { vars } from "./set-vars.js";
import { beside, clientMark } from "./home-beside.js";
import { together } from "./together.js";

const t = T.home, a = T.actions;
const SOURCE_ICON = { tasks: "task", reception: "chat", ads: "ads", offers: "signal", notifications: "notice", agents: "agent", clients: "clients", ready: "piece", problems: "issues" };
// Of what nobody has confirmed, the oldest: some old answers do not bury the rest, and no button is there to show only one more.
const FEW = 5;
// After a decision the buttons do nothing for a moment: the second of two quick presses is not for what has come under it.
const CALM = 600;
// How much of a row has to be in sight to have been read.
const SEEN = 0.75;
// How many logos are where another row has its picture.
const MARKS = 4;
const names = (people) => people.map((person) => person.name).join(", ");
const daysTo = (row) => Math.round((Date.parse(row.due + "T12:00:00Z") - Date.parse(row.today + "T12:00:00Z")) / 86_400_000);
const monthOf = new Intl.DateTimeFormat("es-ES", { month: "short", timeZone: "UTC" }), wholeMonth = new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" }), weekday = new Intl.DateTimeFormat("es-ES", { weekday: "long", timeZone: "UTC" });
const nameOf = (row) => row.shows?.name || row.title;

/**
 * @param {Element} place
 * @param {{ home: object, data: object, read: (url: string) => Promise<any>, notes?: { id: string, href?: string, what?: string, close?: () => void }[], panels?: Record<string, { panel: (row: object) => unknown, follow: () => void, whole?: boolean }>,
 *   decisions: ReturnType<typeof import("./decisions.js").createDecisions>, later: ReturnType<typeof import("./later.js").createLater>, told: ReturnType<typeof import("./withdrawn.js").createTold>, open: (series: object[], key: string) => unknown }} o
 *   panels: the sources whose rows have a panel of their own, on a sheet beside the name or, with `whole`, in all the place of the lead; `open`: a piece in large
 */
export function mountHome(place, { home, data, read, notes = [], panels = {}, administrators = async () => null, decisions, later, told, open, people = null }) {
  const left = settling(place), at = heights(isStacked);
  // What is only of this screen: their clients, where nothing sends rows yet or none is registered.
  const ofPlane = ({ id }) => ["connect_plane", "connect_ask"].includes(id), unlinked = notes.some(ofPlane);
  const ui = { clients: null, registered: null, apart: false, tried: false, older: false, pending: false, closed: new Set(), said: null }, seen = { open: null, focus: null, asked: false, rows: 0, came: 0, front: null };
  const set = (change) => { Object.assign(ui, change); draw(); };
  let calm = 0;
  const resting = (event) => performance.now() < calm || event?.detail > 1;

  // Where nothing sends rows yet: this company has none of the applications that would.
  // Their agents only bring notices, and what people ask or tell each other comes from no application.
  const bare = () => Object.entries(home.state().sources).every(([id, { kind }]) => ["agents", "changes", "requests", "context", "unconfirmed", "proposed", "problems", "handed"].includes(id) || kind === "absent");
  const whom = asking({ names: administrators, anyone: T.clients.another, tell: () => draw() });
  let reading = 0;
  /**
   * Their clients, and with none of them, for whoever registers them, how many there are (`registered`): only the registry
   * knows whether there is any. It is asked apart: a name that is no longer theirs does not wait for its answer to leave.
   * With `sure`, nothing stays that could not be read again.
   */
  async function readClients(sure = false) {
    const mine = ++reading, late = () => mine !== reading;
    const found = await read("/api/bff/v1/my-clients").then(({ clients, plane_membership_known: known }) => ({ clients: clients.map(({ id, name, logo }) => ({ id, name, logo })), known }))
      .catch((error) => ({ clients: [403, 404].includes(error?.status) ? [] : null, failed: true }));
    if (late()) return;
    const asks = !found.failed && !found.clients.length && data.can?.includes("clients");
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
  const pageOfClient = (client) => clientPageOf(client?.id, PAGES.clients);
  const key = (name) => html`<kbd aria-hidden="true">${name}</kbd>`;

  // ── What each one says ────────────────────────────────────────────────────
  const dayOf = (row) => (row.due ? forDay(row.due, row.today) : ""), isPast = (row) => home.lists().past.some((one) => one.key === row.key);
  /** Whose an appointment is, when it is not of whoever looks. */
  const noted = (row) => { const name = notedBy(row, data.person)?.name; return name ? I.noted(I.given(name)) : ""; };
  /** Who withdrew what waited for them, and at what time of today, where the company is. */
  const clock = new Intl.DateTimeFormat("es-ES", { timeZone: data.time_zone, hour: "numeric", minute: "2-digit" }), isGone = (row) => row.kind === "withdrawn";
  const withdrew = (row, name) => I.withdrew(name, clock.format(new Date(row.at)));
  /** The line under its name: who is waiting and for when, or what is known of it. */
  function lineOf(row) {
    if (isGone(row)) return withdrew(row, row.shows.person?.name && I.given(row.shows.person.name));
    const { person, asks, hour, back } = row.shows ?? {}, day = dayOf(row), days = row.due ? daysTo(row) : 0, late = row.urgency === "late", app = row.out ? T.home.sources.notifications : "";
    if (hour && day) return [(isPast(row) ? I.wasAt : I.at)(I.for(namedDay(row.due, row.today) || day), hour), noted(row)].filter(Boolean).join(" · ");
    // What has to be changed, and not only that something has.
    if (back) return I.words(I.asks(person?.name ? I.given(person.name) : "", asks), back);
    if (person?.name && asks) return row.due ? I.needs(I.given(person.name), days, day) : I.asks(I.given(person.name), asks);
    if (late) return html`<em data-late>${I.expired(day)}</em>${app ? `, en ${app}` : ""}`;
    const said = [row.urgent ? I.urgent : "", day && row.source !== "handed" ? I.for(day) : "", row.kind === "work" ? "" : besides(row), row.kind === "notice" ? agoMoment(row.at) : "", row.shared ? t.team : ""].filter(Boolean);
    return said.length ? html`${said.map((one, i) => html`${i ? " · " : ""}${i || !row.urgent ? one : html`<em data-warn>${one}</em>`}`)}` : null;
  }
  // Its client is beside it already, with its logo and its name in words.
  const besides = ({ context, client }) => (client?.name ? context.split(" · ").filter((part) => part !== client.name).join(" · ") : context);
  const leaf = (row) => { const date = new Date(row.due + "T12:00:00Z"); return html`<span class="ok-date" ?data-late=${row.urgency === "late"} aria-hidden="true"><i>${monthOf.format(date)}</i><strong>${date.getUTCDate()}</strong></span>`; };
  /** Who asks or answers, with their photo where the row says who it is (`face`). Of the rest there is only a name. */
  const signOf = (row, name = row.author || row.sender) => face(row.face?.id && people ? people.of(row.face) : { name: row.face?.display_name || name }, "l");
  /** What is seen of it in the list: the work itself, the face of who waits, its day or, of a list of changes, whose they are. */
  function thumb(row) {
    const { picture, person } = row.shows ?? {}, whose = [...new Map((row.list?.parts ?? []).filter(({ client }) => client).map(({ client }) => [client.id, client])).values()];
    if (whose.length > 1) return html`<span class="ok-turn-see is-many">${whose.slice(0, whose.length > MARKS ? MARKS - 1 : MARKS).map(mark)}${whose.length > MARKS ? html`<span class="ok-client-mark">+${whose.length - MARKS + 1}</span>` : nothing}</span>`;
    if (picture) return html`<span class="ok-turn-see">${shot({ ...picture, alt: "" })}${person?.name ? face(person, "s") : nothing}</span>`;
    if (row.proposal || row.prepared) return html`<span class="ok-turn-see">${agentFace(data.person, "l")}</span>`;
    if (row.due && !isGone(row)) return html`<span class="ok-turn-see">${leaf(row)}</span>`;
    return html`<span class="ok-turn-see">${person?.name ? face(person, "l") : row.face || row.author || row.sender ? signOf(row) : iconOf(row)}</span>`;
  }
  // Two clients with the same name are told apart by the end of their reference. What comes with only that name is of neither.
  const refOf = ({ id, name }) => { if (!id) return ui.clients?.filter((one) => one.name === name).length > 1 ? t.which.unsure : nothing; const ref = refsOf(ui.clients ?? []).get(id); return ref ? html` <small class="ok-ref">${t.which.ref(ref)}</small>` : nothing; };
  // Its logo, when it has one, is with the clients of this person: until they are read, its first letter.
  const logoOf = (client) => ui.clients?.find(({ id }) => id === client?.id)?.logo ?? null;
  const mark = (client) => (client?.name ? clientMark({ ...client, logo: logoOf(client) }) : nothing);

  // ── The list ──────────────────────────────────────────────────────────────
  function problemOfRow(row, problem) {
    const way = wayOut(problem);
    return problemLine(problemText(problem), way === "retry" ? html`<button type="button" @click=${() => (problem.action === "answer" || problem.action === "finish" ? decisions.again(row.key) : home.act(problem.action, row.key))}>${T.retry}</button>`
      : way === "check" ? html`<button type="button" @click=${() => home.check(row.key)}>${a.check}</button>` : nothing);
  }
  /** The one that already leads does what its large button does. With the mouse only when that opens something: the second press of a double click ends no work, and keeps it in front. */
  function choose(row, view, mouse = false) {
    const main = place.querySelector("[data-ok-main]");
    if (home.front() === row.key && !isStacked()) return mouse && main?.dataset.okMain === "does" ? keep(row) : main?.click();
    home.go({ view, open: row.key }, { replace: !isStacked() });
  }
  function rowOf(row, view, front, isLater = false) {
    const state = home.state(), problem = state.problems.get(row.key), on = row.key === front, until = isLater ? later.until(row.key) : null, line = until ? comesBack(until) : lineOf(row), whose = row.client?.name && !row.proposed ? html`${row.client.name}${refOf(row.client)}` : null;
    return html`<li class="ok-row ok-turn" data-key=${row.key} ?data-open=${on} ?data-busy=${state.busy.has(row.key)} ?data-new=${row.unread} ?data-later=${isLater}>
      ${thumb(row)}
      <a class="ok-row-main" href=${addressOf(location.search, { view, open: row.key }) || location.pathname} aria-current=${on ? "true" : nothing} @click=${(event) => { if (plain(event)) { event.preventDefault(); choose(row, view, event.detail > 0); } }}>
        <b>${together(nameOf(row))}</b>
        <span class="ok-row-context"><span>${line ?? whose}</span>${line && whose ? html`<span class="ok-sr"> · ${whose}</span>` : nothing}</span>
      </a>
      ${mark(row.client)}
      ${problem && !on ? problemOfRow(row, problem) : nothing}
    </li>`;
  }
  const moment = (until) => [namedDay(dateOf(until), new Date()), new Intl.DateTimeFormat("es-ES", { hour: "numeric", minute: "2-digit" }).format(until)], dateOf = (date) => new Intl.DateTimeFormat("sv-SE").format(date);
  const comesBack = (until) => I.comesBack(...moment(until));
  /** What a company that has just started has not done yet: only for whoever can do it, and while there is nothing else to see. */
  function start() {
    const { registered: n, apart } = ui, own = data.can?.includes("own_permissions"), page = pageOf(data, "clients");
    if (!Number.isInteger(n) || !page) return nothing;
    const [name, text, href] = n ? [T.clients.unseen(n), whom(T.clients.lacking(n, { own, apart })), pageOf(data, "permissions") ?? page] : [...t.start.client, page];
    return html`<section aria-labelledby="ok-g-start"><h3 class="ok-group" id="ok-g-start">${t.start.name}</h3><ul class="ok-rows"><li class="ok-client"><a class="ok-row-main" href=${href}><b>${name}</b><span class="ok-row-context"><span>${text}</span></span></a></li></ul></section>`;
  }
  const listProblem = (said, retry) => html`<p class="ok-problem is-list" role="alert"><span>${said}</span><button type="button" @click=${retry}>${T.retry}</button></p>`;
  /** With an empty list: whether it is still being read, and whether it is known that nothing waits. Nobody is told so with something missing. */
  function doubt() {
    const lacks = home.lacks(), sources = Object.values(home.state().sources), unread = bare() && (!ui.clients || ["loading", "down"].includes(ui.registered));
    return { unread, reading: sources.some(({ kind }) => kind === "loading") || (unread && (!ui.tried || ui.registered === "loading")), unsure: unread || unlinked || Boolean(lacks.again.length || lacks.more.length || sources.some(({ next }) => next)) };
  }
  function list(view, front) {
    const state = home.state(), lists = home.lists(), sources = Object.entries(state.sources), of = (kind) => sources.filter(([, source]) => source.kind === kind).map(([id]) => id);
    const { missing, partial, more: further, again } = home.lacks(), isApp = (id) => id.startsWith("app:"), parts = partial.filter((id) => !isApp(id)), apps = partial.filter(isApp), mine = view === "mine", late = home.late();
    const all = flat(lists, view), away = mine ? home.later() : [], none = !all.length;
    const quiet = doubt(), unread = mine && quiet.unread, waiting = mine ? quiet.reading : of("loading").length > 0;
    // How many are left without confirming is said below, with what becomes of them.
    const far = state.sources.unconfirmed?.beyond ?? 0, above = further.filter(({ id }) => id !== "unconfirmed");
    // What nobody has confirmed is never many: the rest comes when somebody asks for it.
    const pending = mine ? all.filter((row) => row.source === "unconfirmed") : [];
    ui.pending ||= pending.slice(FEW).some((row) => row.key === front);
    const hidden = new Set(ui.pending || pending.length <= FEW + 1 ? [] : pending.slice(FEW).map((row) => row.key)), shown = listed(lists, view).filter((row) => !hidden.has(row.key)), rest = hidden.size + (mine ? far : 0);
    const rows = (items, isLater) => html`<ul class="ok-rows">${repeat(items, (row) => row.key, (row) => rowOf(row, view, front, isLater))}</ul>`;
    const held = late ? html`<p class="ok-own-note is-late" data-foot role="status"><span ?data-late=${home.overdue() > 0}>${t.held[view](late, home.overdue(), home.urgent())}</span><button type="button" @click=${home.show}>${a.see}</button></p>` : nothing;
    // What this person can put right about their own account: one line above the list, with where it is done.
    // Without the link with Plane an empty list is not that there is nothing: that line is said then in «Avisos» too.
    const own = mine || (none && !waiting && unlinked) ? notes.filter((one) => !ui.closed.has(one.id) && (mine || ofPlane(one))).map(({ id, href, what, close }) => {
      const [said, way, shut] = what ? t.notes[id](what) : t.notes[id];
      // The button that had the focus goes with its line: the title of the page takes it.
      if (close) return html`<p class="ok-own-note"><span>${said} <a href=${href}>${way}</a></span><button type="button" class="ok-note-close" aria-label=${shut} @click=${() => { close(); ui.closed.add(id); draw(); focusRow(null); }}>${icon("close")}</button></p>`;
      return html`<p class="ok-own-note"><span>${said}</span>${href ? html`<a href=${href}>${way}</a>` : nothing}</p>`;
    }) : nothing;
    const count = countOf(lists) + (mine ? home.beyond().mine : 0), unseen = lists.arrived.length + home.beyond().arrived;
    const heading = html`<header class="ok-turns-top"><h2 id="ok-turns">${!state.together ? I.reading : mine ? (none && waiting ? I.reading : none && !count && quiet.unsure ? I.waitsName : I.waits(count)) : I.arrived(unseen)}</h2>${mine ? nothing : html`<a href=${addressOf(location.search, { view: "mine" }) || location.pathname} @click=${(event) => { if (plain(event)) { event.preventDefault(); home.go({ view: "mine" }); } }}>${I.back}</a>`}</header>`;
    if (!state.together) return html`<section class="ok-list-area ok-turns" aria-labelledby="ok-turns" aria-busy="true">${heading}${own}${loading()}</section>`;
    return html`<section class="ok-list-area ok-turns" aria-labelledby="ok-turns" aria-busy=${String(waiting)}>
      ${heading}${own}
      ${!navigator.onLine && state.read ? html`<p class="ok-problem is-list" role="status"><span>${t.offline(shortMoment(state.read))}</span></p>` : again.length ? listProblem([missing.length && t.missing(named(missing)), parts.length && t.partial(named(parts)), apps.length && t.incomplete(named(apps))].filter(Boolean).join(" "), () => again.forEach((id) => home.load(id))) : nothing}
      ${mine && above.length ? html`<p class="ok-own-note" role="status"><span>${above.length > 1 ? t.moreOfAll(new Intl.ListFormat("es").format(above.map(({ id }) => t.moreNames[id]))) : t.moreIn[above[0].id][0]}</span>${above.map(({ id, href }) => (href ? html`<a href=${href} target=${/^https?:/.test(href) ? "_blank" : nothing} rel=${/^https?:/.test(href) ? "noopener" : nothing}>${t.moreIn[id][1]}</a>` : nothing))}</p>` : nothing}
      ${shown.length ? rows(shown) : nothing}
      ${hidden.size ? html`<button class="ok-older" type="button" @click=${() => { set({ pending: true }); focusRow(pending[FEW].key, true); }}>${t.unconfirmed.more} <span>${t.unconfirmed.left(rest)}</span></button>` : rest ? html`<p class="ok-list-note">${t.unconfirmed.rest(rest)}</p>` : nothing}
      ${!none ? nothing : waiting ? loading() : again.length || (mine && (further.length || sources.some(([, source]) => source.next))) ? nothing : unread ? listProblem(t.noClients, () => readClients()) : html`${unlinked || away.length || (shown.length && !home.lacking().length) || (mine && (lists.coming.length || lists.past.length)) ? nothing : empty(mine ? ["", (home.lacking().length ? t.unseen(named(home.lacking())) : t.empty.mine)[1]] : t.empty[view])}${mine ? start() : nothing}`}
      ${mine && lists.past.length ? html`<h3 class="ok-turns-later">${I.pastName}</h3>${rows(lists.past)}` : nothing}
      ${away.length ? html`<h3 class="ok-turns-later">${I.laterName}</h3>${rows(away, true)}` : nothing}
      ${view !== "arrived" || !lists.seen.length ? nothing : ui.older ? html`<section aria-labelledby="ok-g-seen"><h3 class="ok-turns-later" id="ok-g-seen">${t.seen}</h3>${rows(lists.seen)}</section>` : html`<button class="ok-older" type="button" @click=${() => set({ older: true })}>${t.seen} <span>${lists.seen.length}</span></button>`}
      ${mine ? sources.map(([id, source]) => (!source.next ? nothing : source.failed ? listProblem(t.olderDown, () => home.load(id, true)) : html`<button class="ok-older" type="button" @click=${() => home.load(id, true)}>${t.older(source.beyond)}</button>`)) : nothing}
      ${view === "arrived" ? sources.map(([, { all: link, beyond }]) => (link ? html`<a class="ok-older" href=${link} target="_blank" rel="noopener">${t.allInPlane(beyond)}</a>` : nothing)) : nothing}
      ${held}
      ${shown.length > 1 && !late ? html`<p class="ok-turns-foot">${key("↑")}${key("↓")}<span>${I.walk}</span></p>` : nothing}
    </section>`;
  }

  // ── The one that leads ────────────────────────────────────────────────────
  /**
   * The one that led by itself, once somebody has done something with it, is as if they had opened it: when it goes by itself, it is said.
   */
  function keep(row) { const { view, open } = home.state(); if (!isStacked() && open !== row.key) home.go({ view, open: row.key }, { replace: true }); }
  /** What is answered here can be taken back for six seconds (decisions.js). It leaves the list at once, and the next one comes. */
  function finish(row) {
    const { finish: how } = row;
    keep(row);
    if (!decisions.hold({ key: row.key, action: "finish", title: nameOf(row), past: how.past, press: how })) return;
    calm = performance.now() + CALM;
  }
  function putOff(row, until) {
    later.put(row, until);
    calm = performance.now() + CALM;
    const next = home.state().open === row.key;
    home.again();
    if (next) home.go({ open: null }, { replace: true });
    say({ name: I.put(...moment(until)), title: nameOf(row), undo: () => { later.back(row.key); home.again(); home.go({ open: row.key }, { replace: true }); say(null); } });
  }
  function bring(row) {
    later.back(row.key);
    home.again();
    say({ name: I.brought, title: nameOf(row) });
  }
  let hush;
  function say(one) { clearTimeout(hush); set({ said: one }); if (one) hush = setTimeout(() => set({ said: null }), 6_000); }

  const series = () => flat(home.lists(), home.state().view).filter((row) => row.shows?.picture);
  const openPieces = (list, key, back) => open(list.map((one) => (one.client ? { ...one, client: { ...one.client, logo: logoOf(one.client) } } : one)), key, back);
  const line = (sign, words, small) => html`<li>${sign}<p>${words}${small ? html`<small>${small}</small>` : nothing}</p></li>`;
  /** Who has said what, as a person would tell it. */
  function talk(row) {
    const { person, asks, since, before, back } = row.shows ?? {}, me = data.person ?? {}, out = [];
    if (isGone(row)) out.push(line(face(person, "l"), withdrew(row, person?.name), ""));
    if (before) out.push(line(face(before.person ?? null, "l"), html`<q>${before.text}</q>`, before.person?.id === me.id ? I.yourWords(agoMoment(before.at)) : I.theirWords(before.person?.name, agoMoment(before.at))));
    if (back) out.push(line(face(person, "l"), html`<q>${back}</q>`, [I.asks(person?.name ?? "", asks), agoMoment(since)].filter(Boolean).join(" · ")));
    else if (person?.name && asks) out.push(line(face(person, "l"), I.asks(person.name, asks), since ? I.since(agoMoment(since)) : ""));
    if (noted(row)) out.push(line(face(person, "l"), I.noted(person.name), ""));
    if (row.proposal) out.push(line(agentFace(me, "l"), row.proposal.program, row.at ? I.since(agoMoment(row.at)) : ""));
    // Whose turn it is in a question that is being talked about.
    else if (panels[row.source]?.turn?.(row)) { const [sign, whose, more] = panels[row.source].turn(row); out.push(line(sign, html`<strong>${whose}</strong>`, more)); }
    else if (panels[row.source] && row.context) out.push(line(row.prepared ? agentFace(me, "l") : signOf(row, row.author || row.context.split(" · ").at(-1)), row.context.split(" · ").slice(row.client ? 1 : 0).join(" · ") || row.context, row.at ? I.since(agoMoment(row.at)) : ""));
    return out.length ? html`<ul class="ok-lead-talk">${out}</ul>` : nothing;
  }
  /** The leaf of a calendar, or the hour: what a thing without a picture has to be seen. */
  function day(row) {
    const date = new Date(row.due + "T12:00:00Z"), hour = row.shows?.hour;
    return html`<div class="ok-lead-leaf" ?data-late=${row.urgency === "late"} aria-hidden="true"><b>${hour ? namedDay(row.due, row.today) : wholeMonth.format(date)}</b><strong ?data-hour=${Boolean(hour)}>${hour || date.getUTCDate()}</strong><span>${weekday.format(date)}</span></div>`;
  }
  /** What is known of a thing that opens somewhere else: the text, the adverts, who has it. */
  function known(row) {
    const said = row.source === "reception" || row.kind === "notice", clientOf = (one) => { const href = pageOfClient(one); return href ? html`<a href=${href}>${one.name}</a>` : one?.name; };
    const about = facts([
      [t.facts.client, row.proposed && t.proposed(row.client.name)], [t.facts.who, names(row.people) || (row.shared ? t.theTeam : row.kind === "work" ? t.nobody : "")], [t.facts.author, row.author], [t.facts.format, row.format], [row.kind === "signal" ? t.facts.from_ : t.facts.since, row.since && (longDay(row.since) || longMoment(row.since))],
      [t.facts.from, row.sender], [t.facts.channel, row.source === "reception" && row.channel], [t.facts.received, said ? longMoment(row.at) : ""], [t.facts.code, row.code],
    ]);
    const list = row.ads?.length ? html`<ul class="ok-panel-list">${row.ads.map((ad) => html`<li><b>${together(ad.name)}</b>${ad.about || ad.client || ad.since ? html`<small>${[ad.client && row.client?.id !== ad.client.id ? clientOf(ad.client) : "", ad.about, ad.since && t.sinceDay(longDay(ad.since) || longMoment(ad.since))].filter(Boolean).map((part) => html`<span>${part}</span>`)}</small>` : nothing}</li>`)}</ul>` : nothing;
    const words = !row.body ? nothing : said ? html`<blockquote class="ok-said-text">${together(row.body)}</blockquote>` : html`<p class="ok-panel-text">${together(row.body)}</p>`;
    return { any: Boolean(row.body || row.ads?.length || about !== nothing), all: html`${words}${list}${about}` };
  }
  function see(row) {
    const { picture, before } = row.shows ?? {}, own = panels[row.source]?.panel;
    if (picture) {
      const was = before?.picture, tall = picture.height > picture.width;
      return html`<a class="ok-lead-sheets" href=${row.href} ?data-two=${Boolean(was)} ?data-wide=${!tall} ${vars({ "--r": (picture.width / picture.height).toFixed(4) })} aria-label=${`${I.big}: ${nameOf(row)}`} @click=${(event) => { if (plain(event)) { event.preventDefault(); if (!resting(event)) openPieces(series(), row.key); } }}>
        ${was ? html`<img class="is-old" src=${was.small} width=${was.width} height=${was.height} alt="" decoding="async">` : nothing}${keyed(picture.src, html`<img class="is-first" src=${picture.small} width=${picture.width} height=${picture.height} alt=""><img class="is-new" src=${picture.src} width=${picture.width} height=${picture.height} alt=${picture.alt} decoding="async">`)}</a>`;
    }
    if (own) return html`<div class="ok-lead-paper">${own(row, home.state().view)}</div>`;
    if (isGone(row)) return html`<div class="ok-lead-sign">${iconOf(row)}</div>`;
    const { any, all } = known(row);
    return any && !(row.due && !row.body && !row.ads?.length) ? html`<div class="ok-lead-paper"><div class="ok-panel">${all}</div></div>` : row.due ? day(row) : html`<div class="ok-lead-sign">${iconOf(row)}</div>`;
  }
  const mainButton = (label, click, does = false, disabled = false, about = "") => html`<button type="button" class="ok-btn is-primary" data-ok-main=${does ? "does" : ""} title=${about || nothing} ?disabled=${disabled} @click=${(event) => { if (!resting(event)) click(event); }}>${label}${key(I.enter)}</button>`;
  const mainLink = (label, href, out = false) => html`<a class="ok-btn is-primary" data-ok-main href=${href} target=${out ? "_blank" : nothing} rel=${out ? "noopener" : nothing}>${label}${key(I.enter)}</a>`;
  /** What puts it off until another moment, or brings back what was put off. */
  const whenLater = (row) => (later.until(row.key) && home.later().some((one) => one.key === row.key) ? button({ label: I.bring, click: () => bring(row) })
    : row.shows?.hour ? nothing
    : html`<span class="ok-lead-later">${menu({ title: I.when, trigger: { label: html`${I.later}${key("M")}` }, items: momentsOf(row).map(({ id, until }) => ({ id, label: I.moments[id][0], hint: I.moments[id][1], run: () => putOff(row, until) })) })}</span>`);
  function does(row) {
    const state = home.state(), busy = state.busy.has(row.key), has = (id) => row.actions.includes(id), page = pageOfClient(row.client), picture = row.shows?.picture, out = [], wait = busy || !decisions.can();
    if (picture) out.push(mainButton(I.big, () => openPieces(series(), row.key)));
    else if (row.answering) out.push(mainButton(I.answer, () => openPieces([row], row.key)));
    if (has("finish")) out.push(out.length ? button({ label: row.finish.label, disabled: wait, click: (event) => { if (!resting(event)) finish(row); } }) : mainButton(row.finish.label, () => finish(row), true, wait, row.finish.about));
    if (has("seen")) out.push(mainButton(a.seen, () => home.act("seen", row.key), true, busy));
    if (!panels[row.source]) {
      if (has("see") && page) out.push(mainLink(a.openClient, page));
      // What opens in another program says so.
      if (has("openPlane") && row.href) out.push(out.length ? linkButton({ label: a.openPlane, href: row.href, out: true }) : mainLink(a.openPlane, row.href, true));
      if (has("open") && row.href && !picture) out.push(out.length ? linkButton({ label: a.open, href: row.href }) : mainLink(a.open, row.href));
    }
    if (row.kind !== "notice" && !isGone(row)) {
      const one = whenLater(row);
      if (one !== nothing) out.push(one);
    }
    return html`<div class="ok-lead-do">${out}</div>`;
  }
  function lead(row) {
    // One that has the whole place draws it up to its edges, with its own name and its own buttons, and is given what only is known here.
    if (panels[row.source]?.whole) return html`<div class="ok-lead is-whole">${panels[row.source].panel(row, home.state().view, { logoOf, later: row.kind === "notice" ? nothing : whenLater(row) })}</div>`;
    const state = home.state(), problem = state.problems.get(row.key), page = pageOfClient(row.client), { hour } = row.shows ?? {}, day_ = row.due ? (hour ? I.at(namedDay(row.due, row.today) || dayOf(row), hour).replace(/^, /, "") : dayOf(row)) : "", name = nameOf(row), said = I.lead(name, row.kind === "notice" || isGone(row) ? "" : day_);
    const kicker = row.client?.name && !row.proposed ? html`${mark(row.client)}${page ? html`<a href=${page}>${row.client.name}</a>` : html`<span>${row.client.name}</span>`}${refOf(row.client)}` : html`<span class="ok-lead-kind">${iconOf(row)}${labelOf(row)}</span>`;
    return html`<article class="ok-lead" data-long=${said.length > 90 ? "very" : said.length > 42 ? "" : nothing} data-kind=${row.shows?.picture ? "picture" : panels[row.source] ? "panel" : "day"} aria-labelledby="ok-lead-title">
      <div class="ok-lead-say">
        <p class="ok-lead-of">${kicker}</p>
        <h2 class="ok-lead-title" id="ok-lead-title" tabindex="-1">${together(said)}</h2>
        ${talk(row)}
        ${problem ? problemOfRow(row, problem) : nothing}
        ${row.blocked && problem?.kind !== row.blocked ? html`<p class="ok-lead-note">${T.problems[row.blocked]}</p>` : nothing}
        ${does(row)}
      </div>
      ${see(row)}
    </article>`;
  }
  /** Nothing waits, or nothing has been chosen: what comes next, and otherwise one quiet sentence. */
  function calmLead(view, state) {
    // The appointment that somebody else noted leads for them, and not for whoever only sees it.
    const next = home.lists().coming.find((row) => !notedBy(row, data.person));
    if (!state.together) return html`<div class="ok-lead is-quiet is-coming"><p class="ok-lead-text">${I.reading}</p></div>`;
    if (view === "mine" && next) return lead(home.row(next.key));
    // The list says the rest: here is only the first line of it.
    const lists = home.lists(), { reading, unsure } = doubt();
    // On a phone it holds the page until there is something, however long it takes.
    const coming = view === "mine" && reading && !home.later().length;
    const [title, text] = view === "mine" ? [reading ? I.reading : unsure ? I.unsure : home.later().length ? I.apart : (home.lacking().length ? t.unseen("") : t.empty.mine)[0], ""] : [I.arrived(lists.arrived.length + home.beyond().arrived), lists.arrived.length ? I.choose : ""];
    return html`<div class=${coming ? "ok-lead is-quiet is-coming" : "ok-lead is-quiet"}><div class="ok-lead-say"><h2 class="ok-lead-title" id="ok-lead-title" tabindex="-1">${title}</h2>${text ? html`<p class="ok-lead-text">${text}</p>` : nothing}</div></div>`;
  }

  // ── The page ──────────────────────────────────────────────────────────────
  const around = beside({ home, data, read, draw: () => draw(), clients: () => ui.clients, openPieces });
  /** One line for what is being sent, what has just been done and what was left for later. */
  function last() {
    const { done, gone } = home.state(), held = decisions.held(), now = decisions.last();
    if (held || now?.kind === "sending") return { done: { title: (held ?? now).title }, name: held?.action === "finish" || now?.action === "finish" ? I.sendingDone : I.sending, ...(held ? { undo: takeBack } : {}), dismiss: () => decisions.flush() };
    if (ui.said) return { done: { title: ui.said.title }, name: ui.said.name, undo: ui.said.undo, dismiss: () => say(null) };
    if (now?.kind === "refused" && home.state().problems.get(now.key)) return { done: { title: now.title }, name: problemText(home.state().problems.get(now.key)), dismiss: decisions.dismiss };
    return { done: done ?? gone, name: done ? done.past ?? a.did[done.action] : gone?.unsure ? t.unsure : t.gone, dismiss: home.dismiss, left: done && !unlinked ? t.left(home.left()) : "" };
  }
  function takeBack() {
    const one = decisions.undo();
    if (!one) return;
    home.go({ view: "mine", open: one.key }, { replace: true });
    if (one.action === "answer") openPieces(series(), one.key, one);
    else say({ name: I.still, title: one.title });
  }
  /** What is done in the panel of the one that leads has an end to be read there: from the first press it stays in front, as if it had been opened. */
  const stays = { capture: true, handleEvent(event) {
    const row = home.row(home.front());
    if (row && !home.state().open && panels[row.source] && !isStacked() && event.target.closest(".ok-panel button")) home.go({ view: home.state().view, open: row.key }, { replace: true });
  } };
  // What was withdrawn is told once: which of its rows are in sight, or open.
  const eye = new IntersectionObserver((some) => { for (const { target, intersectionRatio } of some) told.sight(target.dataset.key, intersectionRatio >= SEEN); }, { threshold: SEEN });
  function tell(lists, open) {
    for (const { key } of lists.withdrawn) { const row = place.querySelector(`.ok-turns [data-key="${CSS.escape(key)}"]`); if (row) eye.observe(row); if (key === open) told.opened(key); }
  }
  // What comes by itself is not drawn under a finger.
  const draw = unmoved(place, () => {
    const state = home.state(), { view, focus } = state, lists = home.lists(), front = home.front(), row = home.row(front);
    const open = row && state.open === front ? front : null, opened = open !== seen.open, night = Boolean(row?.proposal);
    document.body.toggleAttribute("data-ok-night", night);
    render(html`<div class="ok-home" ?data-open=${Boolean(open)} ?data-night=${night}>
      <div class="ok-home-lead" @click=${stays}>${keyed(row ? row.key : view, row ? lead(row) : calmLead(view, state))}</div>
      ${list(view, front)}
      <div class="ok-home-under">${around.draw()}</div>
      ${/* What became of what they had in front is said in the same place, always in sight: the list may be scrolled far from its top. */ doneLine(last())}
    </div>`, place);
    // What is missing is said over the rows, and it comes and goes by itself.
    const rows = listed(lists, view).length, lacking = home.lacks().again.join(" ");
    // Another view is another list: nothing comes up under the finger there.
    if (view !== seen.view) left(false); else if (rows < seen.rows || state.came !== seen.came || lacking !== seen.lacking) left();
    Object.assign(seen, { rows, view, came: state.came, lacking });
    // The focus: on a phone, to what has just opened, that takes the place of the list; after an action, to the next row, or to the title when none is left.
    if (opened) open ? at.opened() : at.closed();
    if (opened && open && isStacked()) place.querySelector(".ok-lead-title, .ok-lead.is-whole .ok-panel-title")?.focus({ preventScroll: true });
    if (focus !== seen.focus && focus && (!state.open || !isStacked()) && (document.activeElement === document.body || !document.activeElement?.closest("dialog"))) focusRow(focus.key, true);
    if (front !== seen.front && front && !isStacked()) place.querySelector(`[data-key="${CSS.escape(front)}"]`)?.scrollIntoView({ block: "nearest" });
    Object.assign(seen, { open, focus, front });
    tell(lists, open);
    for (const own of Object.values(panels)) own.follow();
    around.follow();
    // Their clients, once the rows are in sight. That nothing sends rows may be known later, with a slow source.
    if (!state.together || seen.asked) return;
    seen.asked = true;
    readClients();
  });

  // ── The keyboard ──────────────────────────────────────────────────────────
  const goesOn = goingOn();
  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.altKey || inField(event.target) || document.querySelector("dialog[open]")) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") { if (decisions.held() || ui.said?.undo) { event.preventDefault(); decisions.held() ? takeBack() : ui.said.undo(); } return; }
    if (event.ctrlKey || event.metaKey || event.target.closest?.(".ok-topbar, .ok-crown, .ok-bar, [role=menu]")) return;
    // Whoever has just sent an answer with Intro may be going on with it. What they answered may have left the list, and the next one has the focus: it is not for that one either.
    if (goesOn()) { if ([" ", "Enter"].includes(event.key) && event.target.closest?.("a, button, summary")) event.preventDefault(); return; }
    const { view } = home.state(), step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[event.key], inList = event.target.closest?.(".ok-turns");
    if (step && (inList || scrollY < 160)) {
      const links = [...place.querySelectorAll(".ok-turns .ok-row-main")].filter((one) => one.closest("[data-key]")), now = links.findIndex((one) => one.closest("[data-key]").dataset.key === (isStacked() ? document.activeElement?.closest("[data-key]")?.dataset.key : home.front())), next = links[now + step] ?? (now < 0 ? links[0] : null);
      if (!next) return;
      event.preventDefault();
      next.focus({ preventScroll: true });
      if (!isStacked()) home.go({ view, open: next.closest("[data-key]").dataset.key }, { replace: true });
      else next.scrollIntoView({ block: "nearest" });
      return;
    }
    if (event.key === "Escape" && home.state().open && isStacked()) { event.preventDefault(); return home.go({ view, open: null }); }
    if (event.key.toLowerCase() === "m" && !event.shiftKey) { const later_ = place.querySelector(".ok-lead-later button"); if (later_) { event.preventDefault(); later_.click(); } return; }
    if (event.key === "Enter" && !event.repeat && !event.target.closest?.("a, button, summary")) { const main = place.querySelector("[data-ok-main]"); if (main) { event.preventDefault(); main.click(); } }
  });
  home.subscribe(draw);
  decisions.subscribe(draw);
  for (const change of ["online", "offline"]) addEventListener(change, draw);
  onNarrow(draw);
  draw();
  return { draw, again: (sure) => seen.asked && readClients(sure), readClients };
}
