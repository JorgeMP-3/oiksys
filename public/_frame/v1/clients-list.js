// The list of clients. The choice here is a preview. Only opening it loads the full page and all of its blocks.
import { html, nothing } from "./lib/lit-html.js";
import { guard } from "./lib/directives/guard.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import { face, logo, agentFace } from "./faces.js";
import { shot } from "./wall.js";
import { button, icon, linkButton, loading, plain, problemLine, doneLine } from "./work-controls.js";
import { addressOf, notedBy } from "./home-model.js";
import { leadOf, marked, says, wordsOf } from "./client-model.js";
import { besideFirst, clientPageOf, directoryOf, FILTER_MAX, similarClients } from "./clients-model.js";
import { refsOf } from "./client-id.js";
import { isCompany } from "./known-topics.js";
import { dayIn, momentOf } from "./clients-context.js";
import { namedDay, shortDay, todayParts } from "./work-dates.js";
import { createLater } from "./later.js";
import { clean } from "./typed.js";
import { LIMITS } from "./problems-model.js";
import { together } from "./together.js";
import PAGES from "./pages.js";
import T from "./es-work.js";
import L from "./es-clients-list.js";
import I from "./es-home.js";

const t = T.clients;
const phone = "(max-width: 51.25rem)";
const mark = (text, words) => words.length ? marked(text, words).map(([part, found]) => found ? html`<mark>${part}</mark>` : part) : text;
const first = (name) => name?.trim().split(/\s+/)[0] || L.someone;
const key = (name) => html`<kbd aria-hidden="true">${name}</kbd>`;
// The card and lead count only what waits. Otherwise both preview the client's activity.
const workOf = ({ waits, rows }) => waits.length ? waits : rows;
const visiting = ({ row, due, today }) => row.shows?.hour && due === today;
const byVisit = (a, b) => Number(Boolean(visiting(b))) - Number(Boolean(visiting(a)));
const titleOf = ({ row, title, due, today }) => row.shows?.hour ? L.visit(namedDay(due, today), row.shows.hour) : together(title);
const more = (n) => n > 1 ? html`, <span>${L.more(n - 1)}</span>` : nothing;

export function directoryView({ place, clients, blocks, data, manages, people, decided, open, named, refOf, formProblem, draw, pending, drafts, recipients }) {
  const me = data.person ?? {}, day = (at) => dayIn(at, Date.now(), data.time_zone);
  const later = createLater({ person: me.id ?? "" });
  addEventListener("storage", (event) => { if (later.changed(event.key) && clients.state().chosen.kind === "list") draw(); });
  const when = (at) => html`<time datetime=${at} title=${momentOf(at, Date.now(), data.time_zone)}>${day(at)}</time>`;
  const ui = { group: "all", selected: null, preview: null, rows: [], focused: null };
  const field = () => place.querySelector(".ok-directory-search input");
  const select = (id) => { ui.selected = id; draw(); };
  const visit = (id) => { ui.selected = id; clients.open(id); };
  const go = (event, id) => { if (plain(event)) { event.preventDefault(); visit(id); } };
  const respond = (event, id) => {
    if (!plain(event)) return;
    if (matchMedia(phone).matches || event.detail !== 1) return go(event, id);
    event.preventDefault();
    select(id);
  };
  const inFlight = () => ["held", "sending"].includes(pending.last()?.kind);
  const recover = (one) => { if (!inFlight()) pending.hold({ key: "recover", title: one.name, one }); };
  const restore = (one, primary = false) => html`<button type="button" class="ok-btn" data-restore ?disabled=${inFlight() || !pending.can() || clients.state().busy.has(one.id)} @click=${() => recover(one)}>${L.recover}${primary ? key(L.enter) : nothing}</button>`;
  const start = (name = "") => {
    if (!location.hash.startsWith("#nuevo")) history.pushState(null, "", "#nuevo" + (name ? "=" + encodeURIComponent(name) : ""));
    clients.ask("create", null, name);
  };
  function group(id) {
    ui.selected = null;
    ui.group = id;
    if ((id === "archive") !== location.hash.startsWith("#archivados")) {
      const search = clients.state().filter;
      const hash = [id === "archive" && "archivados", search && "q=" + encodeURIComponent(search)].filter(Boolean);
      history.replaceState(null, "", location.pathname + location.search + (hash.length ? "#" + hash.join("&") : ""));
    }
    if (id === "archive" || clients.state().archived) clients.archived(id === "archive");
    draw();
    if (!matchMedia(phone).matches) field()?.focus({ preventScroll: true });
  }
  function filter(text) {
    ui.selected = null;
    clients.filter(text);
  }
  const cancel = () => {
    if (inFlight()) return;
    clients.closeForm();
    if (location.hash.startsWith("#nuevo")) history.replaceState(null, "", location.pathname + location.search);
  };
  function keys(event) {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || document.querySelector("dialog[open], [popover]:popover-open")) return;
    const { target, key: pressed } = event, { form, chosen, filter: query } = clients.state();
    if (chosen.kind !== "list") return;
    if (form?.kind === "create" && pressed === "Escape") { event.preventDefault(); cancel(); return; }
    if (form || !field() || !(place.contains(target) || target === document.body) || target.closest("textarea, select, [contenteditable]")) return;
    const current = target.closest("[data-client-row]");
    if (pressed === "/" && target === field() && !query) {
      const opener = document.querySelector("[data-ok-search-open]");
      if (opener) { event.preventDefault(); opener.click(); }
      return;
    }
    if (pressed === "Escape" && query) { event.preventDefault(); filter(""); field()?.focus(); return; }
    if (pressed === "ArrowDown" || pressed === "ArrowUp") {
      const row = ui.rows[ui.rows.indexOf(ui.current) + (pressed === "ArrowDown" ? 1 : -1)];
      if (!row) return;
      event.preventDefault();
      select(row);
      const item = place.querySelector('[data-client-row="' + CSS.escape(row) + '"]');
      item?.scrollIntoView({ block: "nearest" });
      if (current) item?.querySelector(".ok-row-main")?.focus({ preventScroll: true });
    } else if (pressed === "Enter" && (target === field() || target === document.body)) {
      event.preventDefault();
      if (!event.repeat) (ui.rows.length ? place.querySelector("[data-visit], .ok-directory-lead [data-restore]") : place.querySelector(".ok-directory-miss a"))?.click();
    } else if (pressed.length === 1 && /[\p{L}\d]/u.test(pressed) && target !== field()) field().focus();
  }
  document.addEventListener("keydown", keys);

  // The wall of the selected client alone, with the rows of Inicio first. A key held down does not ask for each client it passes.
  const gallery = blocks.find((block) => block.id === "app:campaigns");
  function pictures({ client, rows, latest }) {
    const pieces = new Map();
    for (const { row } of rows) if (row.shows?.picture) pieces.set(row.key, row);
    if (gallery) for (const piece of clients.said(client.id, gallery.id)?.work ?? []) {
      const key = gallery.id + ":" + piece.id;
      if (piece.picture && !pieces.has(key)) pieces.set(key, { ...piece, key, client, label: gallery.label });
    }
    for (const piece of latest) if (piece.picture && !pieces.has(piece.key)) pieces.set(piece.key, { ...piece, client, label: piece.app });
    return [...pieces.values()];
  }
  function large(event, entry, which) {
    if (!plain(event)) return;
    event.preventDefault();
    const id = entry.client.id;
    const find = (key) => clients.rowsOf(id).find((one) => one.key === key && one.place === "mine")?.row ?? null;
    const there = (key) => clients.state().list.clients.some((one) => one.id === id) && pictures({ client: entry.client, rows: clients.rowsOf(id), latest: clients.recent().get(id) ?? [] }).some((piece) => piece.key === key);
    open(pictures(entry), which, { find, there });
  }
  const image = (piece) => piece.shows?.picture ?? piece.picture;
  function wall(client, entry) {
    const all = entry ? pictures(entry).slice(0, 8) : [];
    return html`<div class="ok-directory-art" data-many=${Math.min(3, all.length)}>${all.length ? all.map((piece) => html`<a href=${piece.href} title=${piece.name ?? piece.title} @click=${(e) => large(e, entry, piece.key)}>${shot(image(piece), { whole: matchMedia("(min-width: 137.5rem)").matches })}</a>`)
      : html`<span>${client.logo ? logo(client) : [...client.name][0]?.toUpperCase()}</span>`}</div>`;
  }
  function visual({ row, today, due, late }) {
    const by = row.shows?.person ?? row.face ?? notedBy(row, me), picture = row.shows?.picture;
    if (picture) return html`${shot(picture)}${by?.name ? face(by, "s") : nothing}`;
    if (row.source === "proposed" || row.prepared || row.proposal) return agentFace(me, "l");
    if (due) {
      const hour = row.shows?.hour, [year, month, day] = due.split("-");
      return html`<time datetime=${due} title=${namedDay(due, today)} class="ok-directory-date" ?data-late=${late}><span>${hour && due === today ? shortDay(due, today) : new Intl.DateTimeFormat("es", { month: "short", timeZone: "UTC" }).format(new Date(year + "-" + month + "-01"))}</span>${hour && due === today ? hour : Number(day)}</time>`;
    }
    return by ? face(people.of(by), "l") : icon(row.icon);
  }
  const clock = new Intl.DateTimeFormat("sv-SE", { timeZone: data.time_zone, hour: "2-digit", minute: "2-digit" });
  const minutes = (hour) => Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3));
  // The card is the only preview on a phone. Say who noted the visit there as well as in the lead.
  function visitLine(one, when) {
    const by = notedBy(one.row, me);
    return by?.name ? html`${when} · ${I.noted(I.given(by.name))}` : when;
  }
  function previewOf(one) {
    const { hour, name } = one.row.shows ?? {};
    if (!hour) return titleOf(one);
    return visitLine(one, html`${titleOf(one)}${name && name !== hour ? html` · ${together(name)}` : nothing}`);
  }
  function appointment(one) {
    const now = new Date();
    if (one.due !== todayParts(now, data.time_zone).date) return titleOf(one);
    const left = minutes(one.row.shows.hour) - minutes(clock.format(now));
    return left > 0 ? L.until(Math.floor(left / 60), left % 60) : titleOf(one);
  }
  const workLink = (one) => one.href ?? one.row.href ?? PAGES.home + addressOf("", { view: one.place, open: one.key });
  function work(entry, one) {
    const { row } = one, lead = leadOf(one, one.today), visit = row.shows?.hour;
    return html`<a href=${workLink(one)} @click=${lead.picture ? (e) => large(e, entry, one.key) : nothing}>
      <span class="ok-directory-visual">${visual(one)}</span><span><b>${together(visit ? lead.name : lead.title)}</b>
      <small>${visit ? visitLine(one, appointment(one)) : lead.asks}</small></span></a>`;
  }
  const contactOf = (one, words) => html`<p>${face(one, "l")}<span><b>${mark(one.name, words)}</b>${one.role ? html`<small>${mark(one.role, words)}</small>` : nothing}</span>
    ${one.phone ? html`<a href=${"tel:" + one.phone.replace(/[^+0-9]/g, "")}>${one.phone}</a>` : one.email ? html`<a class="is-email" href=${"mailto:" + one.email}>${one.email}</a>` : nothing}</p>`;
  function lead(entry, words) {
    if (!entry) return nothing;
    const { client: one, people, contact } = entry, ordered = workOf(entry), next = ordered[0];
    const visit = entry.waits.length && entry.rows.find(visiting);
    const state = clients.state(), hour = next && visiting(next) ? L.at(next.row.shows.hour) : next?.late ? L.late : "";
    const href = clients.href(one.id), follow = (e) => go(e, one.id);
    const list = contact ? [contact, ...people.filter((item) => item !== contact)] : people;
    const complete = !state.list.missing && clients.hasWork() && !clients.workReading() && !clients.workDown() && !clients.workUnclear(one) && !clients.workMore() && !clients.workUnseen(one.id).length;
    return html`<div class="ok-directory-say">
      <span class="ok-directory-logo">${logo(one, "l")}</span>
      <h2 class="ok-directory-title">${one.name}${refOf(one.id)}${hour ? html`, <span>${hour}</span>` : nothing}</h2>
      ${one.line ? html`<p>${one.line}</p>` : nothing}
      ${visit ? html`<p><a href=${workLink(visit)}>${previewOf(visit)}</a></p>` : nothing}
      ${ordered.length ? html`<div class="ok-directory-work">${ordered.slice(0, 3).map((item) => work(entry, item))}${ordered.length > 3 ? html`<a class="ok-directory-more" href=${href} @click=${follow}>${t.andMore(ordered.length - 3)}</a>` : nothing}</div>`
        : clients.workUnclear(one) ? html`<p>${T.home.which.unsure}</p>` : complete ? html`<p>${L.noWork}</p>` : nothing}
      ${gallery && clients.said(one.id, gallery.id)?.kind === "down" ? problemLine(L.piecesDown, button({ label: T.retry, click: () => clients.preview(one, gallery.id) })) : nothing}
      <div class="ok-directory-people">${list.length ? list.map((person) => contactOf(person, words)) : state.contacts.kind === "ready" ? html`<span>${L.noContact} ${state.contacts.writes.has(one.id) ? html`<a href=${href} @click=${follow}><u>${L.write}</u></a>` : nothing}</span>` : nothing}</div>
      <div class="ok-directory-buttons"><a class="ok-btn" href=${href} data-visit @click=${follow}>${L.open} ${key(L.enter)}</a>${manages ? button({ label: t.archive, variant: "quiet", disabled: inFlight() || !pending.can() || state.busy.has(one.id),
        click: () => pending.hold({ key: "archive", one, title: one.name, version: clients.versionOf(one.id).catch(() => null) }) }) : nothing}</div>
    </div>${wall(one, entry)}`;
  }
  function office(one, texts, words, answer) {
    const [main, ...more] = texts, link = (text) => clientPageOf(one.id, PAGES.clients, text);
    return html`<section class="ok-directory-office" aria-label=${L.office}>
      <a href=${link()} class="ok-directory-office-title">${logo(one)}<span><b>${one.name}</b><small>${one.line || L.officeLine}</small></span></a>
      ${main ? html`<a href=${link(main)} class="ok-directory-latest">${face(people.of(main.written_by), "l")}<span>
        <b>${mark(main.title, words)}</b><span>${mark(main.text, words)}</span><small>${L.written(main.written_by?.id === me.id ? "" : first(main.written_by?.display_name), day(main.written_at))}</small></span></a>
        <ul>${more.slice(0, 3).map((item) => html`<li><a href=${link(item)}>${mark(item.title, words)}</a></li>`)}</ul>`
        : answer?.kind === "down" ? problemLine(t.blockDown(L.office), button({ label: T.retry, click: clients.office })) : answer?.kind === "ready" ? html`<a href=${link()}>${L.officeEmpty}</a>` : nothing}
      ${linkButton({ label: L.officeOpen, href: link() })}</section>`;
  }
  function card(entry, style, words, pair = false) {
    const { client: one, contact, people, latest, waits } = entry, first = workOf(entry)[0], person = contact || people[0];
    const search = style === "match", big = search || style === "waiting", compact = style === "others";
    const pieces = big ? pictures(entry).map(image) : [], shown = pair ? besideFirst(pieces) : pieces.slice(0, search ? 3 : 1);
    const detail = contact && !big ? html`${mark(contact.name, words)} ${contact.phone}` : first ? html`<span>${previewOf(first)}</span>${more(waits.length)}` : latest[0]?.name || one.line;
    return html`<li class="ok-client" data-client-row=${one.id} data-key=${one.id}>
      <a class="ok-row-main" href=${clients.href(one.id)} aria-current=${ui.current === one.id ? "true" : nothing} @click=${(e) => respond(e, one.id)}>
        ${big ? html`<span class="ok-directory-picture">${shown.length ? shown.map((picture) => shot(picture)) : one.logo ? logo(one, "l") : html`<span class="ok-directory-initial">${[...one.name][0]}</span>`}</span>`
          : html`<span class="ok-directory-visual">${compact || words.length ? logo(one) : first ? visual(first) : latest[0]?.picture ? visual({ row: { shows: latest[0] } }) : logo(one)}</span>`}
        <span class="ok-directory-name">${big ? logo(one, "s") : nothing}<b>${mark(one.name, words)}${refOf(one.id)}</b></span>
        ${search && person ? html`<span class="ok-directory-tel">${mark(person.name, words)} <strong>${person.phone}</strong></span>` : nothing}
        ${detail ? html`<small class=${first ? "is-work" : ""} ?data-late=${first?.late}>${detail}</small>` : nothing}
      </a></li>`;
  }

  function archive(rows, words) {
    const refs = refsOf(rows), label = (one) => html`${mark(one.name, words)}${refs.has(one.id) ? T.home.which.ref(refs.get(one.id)) : nothing}`;
    const one = rows.find((row) => row.id === ui.selected) ?? rows[0], past = one?.archived;
    ui.rows = rows.map((row) => row.id);
    ui.current = one?.id;
    const ready = clients.state().archived?.kind;
    return {
      lead: one ? html`<div class="ok-directory-say"><h2 class="ok-directory-title">${label(one)}</h2>
          <div class="ok-directory-work"><p>${past ? face(people.of(past.by), "l") : logo(one)}
            <span><b>${past ? L.archivedBy(past.by.id === me.id ? "" : first(past.by.display_name), day(past.at)) : L.archivedOne}</b><small>${L.archivedNote}</small></span></p></div>
          <div class="ok-directory-buttons">${restore(one, true)}</div></div>${wall(one)}` : nothing,
      title: ready === "ready" ? L.archived(rows.length) : t.archived.name,
      result: ready === "down" ? problemLine(t.archived.down, button({ label: T.retry, click: () => clients.archived(true) })) : ready !== "ready" ? loading()
        : !rows.length ? words.length ? html`<p>${t.noMatch}</p>` : nothing
        : html`<ul class="ok-directory-archive">${repeat(rows, (row) => row.id, (row) => html`<li data-client-row=${row.id}>
          <button type="button" class="ok-row-main" @click=${() => select(row.id)} aria-current=${row === one ? "true" : nothing}>
            ${logo(row)}<b>${label(row)}</b>${row.archived ? html`<span>${face(people.of(row.archived.by))}<span>${first(row.archived.by.display_name)}, ${when(row.archived.at)}</span></span>` : nothing}
          </button>${restore(row)}</li>`)}</ul>`,
    };
  }
  function newClient(own, notice) {
    const name = own.name.trim() || L.example, draft = { name }, similar = similarClients(own.name, own.similar ?? []), refs = refsOf(own.similar ?? []);
    const waiting = own.saving || inFlight(), existing = clients.state().list.clients;
    return html`<div class="ok-directory">
      <section class="ok-directory-lead"><div class="ok-directory-say"><span class="ok-directory-logo">${logo(draft)}</span>
        <h2 class="ok-directory-title" ?data-example=${!own.name.trim()}>${name}</h2><p>${own.line}</p>
        <div class="ok-directory-detail">${face(me, "l")}${L.details}</div></div>${wall(draft)}</section>
      <form class="ok-directory-new ok-writes-in" autocomplete="off" @submit=${(e) => {
        e.preventDefault();
        if (waiting) return;
        if (!own.name.trim()) return clients.save();
        pending.hold({ key: "create", title: own.name.trim(), form: own.id });
      }}><h2>${L.new}</h2>
        <label>${L.name}<input type="text" name="name" maxlength="200" aria-label=${t.form.name} aria-invalid=${own.problem ? "true" : nothing} placeholder=${L.example} .value=${own.name} ?readOnly=${waiting} @input=${(e) => clients.type(e.target.value)}></label>
        <div aria-live="polite">${!similar.length ? nothing : html`<h3>${similar.length === 1 ? L.similar : L.several}</h3>
          ${similar.map((row) => {
            const found = existing.find((client) => client.id === row.id), archived = row.state === "archived";
            return html`<div class="ok-directory-similar">${logo(found ?? row)}<span><b>${row.name}${refs.has(row.id) ? T.home.which.ref(refs.get(row.id)) : nothing}</b>
              <small>${archived ? row.archived ? L.since(day(row.archived.at)) : L.archivedOne : found?.line}</small></span>
              ${archived ? restore(row) : found ? button({ label: L.existing, disabled: waiting, click: () => visit(row.id) }) : nothing}</div>`;
          })}`}</div>
        <label>${L.line}<input type="text" name="line" maxlength="100" placeholder=${L.description} .value=${own.line} ?readOnly=${waiting} @input=${(e) => clients.type(own.name, e.target.value)}></label>
        ${notice}
        ${own.similar === null && !own.problem ? problemLine(t.archived.down, button({ label: T.retry, click: () => clients.ask("create", null, own.name) })) : nothing}
        ${own.problem ? problemLine(L[own.problem.kind] ?? formProblem(own.problem)) : nothing}
        <div class="ok-directory-buttons ok-fill-end">
          <button class="ok-btn is-primary" type="submit" ?disabled=${waiting || !pending.can()}>${own.problem?.kind === "repeated" ? t.form.another : t.form.create} ${key(L.enter)}</button>
          <button class="ok-btn" type="button" ?disabled=${waiting} @click=${cancel}>${L.cancel} ${key(L.escape)}</button>
        </div></form></div>`;
  }

  // This goes to the same people and to the same place in Inicio as a request for help.
  const requestKey = "clients:access";
  let request, names;
  function message(name) {
    if (!request) {
      try { request = JSON.parse(drafts.get(requestKey)); } catch { /* No draft in this tab. */ }
      request ??= { id: crypto.randomUUID(), text: L.message(name) };
    }
    return request;
  }
  function empty(office, notices) {
    if (!names) {
      names = [];
      recipients().then((list) => { names = list; draw(); });
    }
    const name = names.length === 1 ? first(names[0]) : "", own = message(name), channel = data.can?.includes("problems");
    const company = document.querySelector(".ok-brand-company")?.textContent?.trim();
    if (!own.changed && !drafts.get(requestKey)) own.text = L.message(name);
    const sent = pending.of("request")?.kind === "done", locked = sent || inFlight();
    const apps = data.catalogue?.find(({ id }) => id === "applications")?.items ?? [];
    const save = (text) => { ui.copied = false; own.changed = true; own.text = text; drafts.set(requestKey, JSON.stringify(own)); };
    return html`<div class="ok-directory-empty">
      <section><div><h2 class="ok-directory-title">${sent ? L.sent : L.empty}</h2><p>${sent ? L.sentDetail : L.givenBy(names)}</p>${sent || !names.length ? nothing : html`<small>${L.administers(names.length > 1, company)}</small>`}${notices}</div>
        <div class="ok-directory-paper">${names.slice(0, 2).map((name) => face({ name }, "l"))}
          <div><b>${sent ? L.sent : L.ask(name)}</b> <span>${sent ? L.sentDetail : channel ? L.reaches(names.length === 1) : L.manually}</span>
          <textarea aria-label=${L.text} rows="4" maxlength=${LIMITS.text} ?readOnly=${locked} .value=${own.text} @input=${(e) => save(e.target.value)}></textarea>
          ${sent ? nothing : html`<div class="ok-directory-buttons">
            ${!channel ? button({ label: ui.copied ? L.copied : L.copy, variant: "primary", click: async () => {
              try { await navigator.clipboard.writeText(own.text); ui.copied = true; draw(); } catch { place.querySelector(".ok-directory-paper textarea").select(); }
            } }) : button({ label: L.send(name), disabled: locked || !pending.can(), variant: "primary", click: () => {
              if (!own.text.trim()) return place.querySelector(".ok-directory-paper textarea").focus();
              save(own.text);
              pending.hold({ key: "request", title: L.requested, body: { request_id: own.id, kind: "problem", title: L.requested, text: own.text.trim(), page: T.titles.clients, device: null, picture: null } });
            } })}${button({ label: L.change, disabled: locked, click: () => place.querySelector(".ok-directory-paper textarea").focus() })}</div>`}
          ${pending.of("request")?.kind === "refused" ? problemLine(L.failed) : nothing}</div>
        </div></section>
      <aside><h2>${L.meanwhile}</h2>${office}
        ${apps.slice(0, 3).map((app) => html`<a href=${app.href}>${icon(app.icon)}<b>${app.label}</b></a>`)}
        <a href=${PAGES.perfil}>${face(me, "l")}<span><b>${me.photo ? L.profile : L.photo}</b>${me.photo ? nothing : html`<small>${L.initial}</small>`}</span></a>
        ${data.guides ? html`<a href=${PAGES.perfil + "?ver=agente"}>${agentFace(me, "l")}<span><b>${L.agent}</b><small>${L.agentAbout}</small></span></a>` : nothing}
      </aside></div>`;
  }

  function show(state, notices, figures, noClients) {
    const { list, contacts, archived } = state;
    const query = clean(state.filter), words = wordsOf(query), archiveOn = ui.group === "archive", officeClient = list.clients.find((item) => isCompany(item.name));
    const known = officeClient && clients.said(officeClient.id, "context");
    const texts = [...known?.texts ?? []].sort((a, b) => Date.parse(b.written_at) - Date.parse(a.written_at));
    const officeWords = words.filter((word) => word.length > 2);
    const found = officeWords.length && !archiveOn ? texts.filter((item) => says(item, officeWords)) : [];
    const strip = officeClient ? office(officeClient, found.length ? found : texts, found.length ? officeWords : [], known) : nothing;
    const all = list.clients.filter((one) => !isCompany(one.name));
    // Keep the sticky message inside the whole list, so it can be seen before reaching the figures.
    const late = state.together && state.chosen.kind === "list" && clients.workReading() && clients.hasWork()
      ? html`<p class="ok-own-note is-late" data-foot role="status"><span>${t.workReading}</span></p>` : nothing;
    if (!all.length && !manages && !list.missing && !list.old) return empty(strip, html`${notices}${late}`);
    const rowsOf = (id) => {
      const rows = clients.rowsOf(id).filter((one) => !decided(one.key) && !(one.pending && later.is(one.row)));
      const visit = state.coming?.of?.get(id);
      if (visit && !rows.some((row) => row.key === visit.key)) rows.push(visit);
      return rows.sort(byVisit);
    };
    // On a phone the pictures would push every name off the screen. Keep search available while the
    // first batch of work comes in, up to the same limit as Inicio. Searches never wait for the batch.
    const grouping = all.length > 0 && !query && ui.group === "all" && !ui.selected && !state.together && clients.workReading() && matchMedia(phone).matches;
    const groups = directoryOf(grouping ? [] : all, query, rowsOf, contacts.of, clients.recent());
    const { waiting, active, others } = groups, showAll = ui.group === "all";
    const rows = query ? groups.results.filter((one) => showAll || one.group === ui.group) : showAll ? [...waiting, ...active, ...others] : groups[ui.group] ?? [];
    // Most rows only have a name, line and logo. The replies about work must not repaint hundreds of them.
    const entries = (items, style) => {
      const columns = style === "waiting" ? groups.waitingColumns : null;
      return html`<ul class="ok-directory-grid is-${style}" data-count=${Math.min(items.length, 5)} data-few=${columns ?? nothing}>
        ${repeat(items, ({ client }) => client.id, (entry) => style === "others"
          ? guard([entry.client, ui.current === entry.client.id, location.search], () => card(entry, style, words))
          : card(entry, style, words, columns === 2))}</ul>`;
    };
    if (!rows.some((item) => item.client.id === ui.selected) && !archiveOn) ui.selected = null;
    const prior = ui.preview && all.find((item) => item.id === ui.preview.id);
    // Keep the last selection beside a search with no clients. Its work and permissions may have changed.
    const selected = rows.find((item) => item.client.id === ui.selected) ?? rows[0] ??
      (query && prior && !archiveOn ? directoryOf([prior], "", rowsOf, contacts.of, clients.recent()).results[0] : null);
    ui.current = selected?.client.id;
    ui.rows = rows.map((item) => item.client.id);
    ui.preview = selected?.client;
    const past = archiveOn && archive((archived?.rows ?? []).filter((row) => says({ title: row.name, text: "" }, words)), words);
    const title = past ? past.title : query ? L.results(rows.length) : ui.group === "active" ? L.going(active.length)
      : clients.workReading() && !waiting.length ? T.titles.clients : L.pending(waiting.length);
    const match = rows.length > 0 && rows.length < 5;
    const missing = () => html`<p class="ok-directory-miss" role="status">${found.length ? html`${L.found}<a href=${clientPageOf(officeClient.id, PAGES.clients, found[0])}>${L.officeMatch(found[0].title)}</a>.`
      : contacts.kind !== "ready" ? contacts.kind === "loading" ? T.loading : nothing
      : manages ? html`${L.none} <button type="button" @click=${() => start(query)}>${L.create(query)}</button>` : named(L.notMine)}</p>`;
    return html`<div class="ok-directory">
      <section class="ok-directory-lead" aria-label=${L.chosen}>${keyed(ui.current, past ? past.lead : lead(selected, words))}</section>
      <section class="ok-directory-side" ?data-search=${Boolean(query) || archiveOn}>
        <div class="ok-directory-main">
          <div class="ok-directory-head"><h2 aria-live="polite">${title}</h2><div>
            ${["all", "waiting", "active", ...(manages ? ["archive"] : [])].map((id) => html`<button type="button" aria-pressed=${String(ui.group === id)} @click=${() => group(id)}>${id === "archive" ? t.archived.name : L[id]}</button>`)}
          </div></div>
          <div class="ok-directory-search"><label>${icon("search")}<input type="search" aria-label=${t.filter} placeholder=${L.search} maxlength=${FILTER_MAX} .value=${state.filter} autocomplete="off" spellcheck="false" @input=${(e) => filter(e.target.value)}></label>
          ${manages ? button({ label: t.new, icon: "plus", variant: "primary", click: () => start() }) : nothing}</div>
          ${strip}
          <div class="ok-directory-first" aria-busy=${String(grouping)}>
            ${grouping ? loading() : past ? past.result : query ? rows.length ? entries(rows, match ? "match" : "active") : missing()
              : !all.length ? noClients : ui.group === "active" ? entries(active, "active") : waiting.length ? entries(waiting, "waiting") : nothing}
          </div>
          ${!query && showAll && active.length ? html`<h3>${L.active}</h3>${entries(active, "active")}` : nothing}
          ${!query && showAll && others.length ? html`<h3>${L.others} <small>${L.alphabet(others.length)}</small></h3>${entries(others, "others")}` : nothing}
          <div class="ok-directory-foot">
            ${notices}${state.coming?.kind === "down" ? problemLine(L.calendarDown, button({ label: T.retry, click: clients.readCalendar })) : nothing}
            ${contacts.kind === "down" ? problemLine(L.contactsDown, button({ label: T.retry, click: clients.readDirectory })) : nothing}
            ${figures && rows.length ? html`<details @toggle=${(e) => { ui.figures = e.target.open; draw(); }}><summary>${L.figures}</summary>${ui.figures ? figures(rows.map(({ client }) => client)) : nothing}</details>` : nothing}
          </div>
        </div>
        ${late}
      </section>
    </div>`;
  }
  let timer, last, minute;
  function follow() {
    const { chosen, form } = clients.state(), list = chosen.kind === "list";
    if (list && !form && location.hash.startsWith("#nuevo") && clients.state().done) history.replaceState(null, "", location.pathname + location.search);
    const input = list && (form?.kind === "create" ? place.querySelector(".ok-directory-new input") : field());
    if (input && input !== ui.focused && !matchMedia(phone).matches && !form?.of && !place.contains(document.activeElement)) input.focus({ preventScroll: true });
    ui.focused = input;
    clearTimeout(minute);
    if (list && !form) {
      const wake = later.next(), clock = ui.preview && clients.rowsOf(ui.preview.id).some(visiting);
      if (wake || clock) minute = setTimeout(draw, Math.min(wake ? wake - Date.now() : Infinity, clock ? 60_000 - Date.now() % 60_000 : Infinity));
    }
    const one = list && !form && gallery && ui.preview;
    if (last !== one) {
      last = one;
      clearTimeout(timer);
      if (one) timer = setTimeout(() => clients.preview(one, gallery.id), 130);
    }
  }
  function sending() {
    const one = pending.last();
    if (!inFlight()) return null;
    const text = one.key === "create" ? L.creating(one.title) : one.key === "recover" ? L.recovering(one.title) : one.key === "archive" ? L.archiving(one.title) : L.sending;
    return doneLine({ done: { title: "" }, name: text, undo: one.kind === "held" ? pending.undo : null, dismiss: pending.flush });
  }
  function route() {
    if (clients.state().chosen.kind !== "list") return;
    const hash = new URLSearchParams(location.hash.slice(1));
    ui.selected = hash.get("cl");
    if (manages && hash.has("nuevo")) { ui.group = "all"; start(hash.get("nuevo").slice(0, 200)); return; }
    if (manages && hash.has("archivados")) group("archive");
    else if (ui.group === "archive") group("all");
  }
  return { show, follow, sending, route, newClient };
}
