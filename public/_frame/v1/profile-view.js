// OikSys frame v1 · Mi perfil, drawn with lit-html: each thing with what it is now, and beside it the one that is open, as
// in Inicio and Clientes. What is read and remembered is in profile-state.js, and what it means, in profile-rows.js.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import W from "./es-work.js";
import T from "./es-profile.js";
import L from "./es-clients-list.js";
import { noticePreference } from "./profile-notices.js";
import { connections } from "./profile-connect.js";
import { when } from "./agents-model.js";
import { quoted, twins } from "./agent-reads.js";
import { kindOf } from "./es-proposals.js";
import { grantView, programSign, inGroup, leftOf } from "./profile-grants.js";
import { highlights } from "./profile-activity.js";
import { profileCard } from "./profile-card.js";
import { choosePhoto, savePhoto } from "./profile-photo.js";
import F from "./es-profile-photo.js";
import { leaving } from "./work-frame.js";
import { clientPageOf, refsOf } from "./client-id.js";
import pages from "./pages.js";
import { vars } from "./set-vars.js";
import { face, logo, agentFace } from "./faces.js";
import { consulted, named, saidOf } from "./agent-record.js";
import { recordView } from "./agent-record-view.js";
import D from "./es-agent-record.js";
import { DEPARTMENT_OPTIONS, ROLE_OPTIONS, roleState, storedOf } from "./profile-model.js";
import { connectHref, planeProjectCount } from "./plane-link.js";
import { addressOf, canDo, directoryOf, keysOf, placesOf, postOf, readSummary, roleMenu, untilOf, usesOf } from "./profile-rows.js";
import { longMoment, shortMoment } from "./work-dates.js";
import { ask, askEnd, button, doneLine, empty, icon, inHand, linkButton, plain, problemLine } from "./work-controls.js";

const c = T.can, k = T.keys, g = T.agent, d = g.door, r = T.post;
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
const labelOf = (options, id) => options.find(([key]) => key === id)?.[1] ?? id;

/** @param {Element} place  @param {{ profile: object, about: object, data: object, people: object, who: () => string, contact: () => object | null, role: string, source: Element | null }} o */
export function mountProfile(place, { profile, about, data, people, who, contact, role, source, looksOf }) {
  const seen = { open: null, focus: null, agent: false, held: false }, ui = { post: null, role: null, copied: false }, { go } = profile;
  const at = (open) => addressOf(location.search, open) || location.pathname, asked = (text) => text.replace("{who}", who());
  const retry = (click) => html`<button type="button" @click=${click}>${W.retry}</button>`;
  const user = () => profile.state().session?.user ?? null, roleName = (id) => about.roles.find((one) => one.id === id)?.label ?? labelOf(ROLE_OPTIONS, id);

  const looks = looksOf(draw), record = recordView({ redraw: draw, ...looks, details: profileCard(profile, looks.client), collapse: profile.closeCard }), grants = grantView(profile, draw);
  const notices = noticePreference(draw), connect = connections({ profile, about, draw });
  const jump = key => event => { if (plain(event)) { event.preventDefault(); go(key); } };
  const link = (key, text) => html`<a data-part=${key} href=${at(key)} @click=${jump(key)}>${text}</a>`;
  const set = (sign, title, name, options, now, choose) => html`<li class="ok-row is-set"><b class="ok-set-name">${title}</b>
    <span class="ok-modes" role="group" aria-label=${name}>${options.map(([id, text]) => html`<button type="button" aria-pressed=${String(id === now)} @click=${() => choose(id)}>${text}</button>`)}</span></li>`;
  // Removing a photo and discarding a proposal have a short undo period, before the irreversible request.
  let pending = null, localDone = null;
  function defer(name, work) {
    if (pending || profile.state().busy) return;
    profile.dismiss();
    localDone = null;
    const drop = () => { clearTimeout(timer); leaving.delete(job); pending = null; draw(); };
    const flush = async () => {
      if (job.started || pending !== job) return;
      job.started = true;
      draw();
      localDone = await work();
      drop();
    };
    const timer = setTimeout(flush, 6000), job = { name, flush, drop };
    pending = job;
    leaving.add(job);
    draw();
  }
  function initials() {
    const before = data.person.photo.src;
    defer(F.removing, async () => await savePhoto(data.person, before, null).catch(() => F.failed) ?? F.removed);
  }
  function identity(state) {
    const { session } = state, me = data.person, photo = me?.photo, mode = document.documentElement.dataset.okMode;
    const longest = Math.max(1, ...(me?.name ?? "").split(/\s+/).map(word => word.length * 0.77));
    const team = session?.user?.is_guest === false, account = T.account;
    const prefs = about.preferences.filter(one => data.catalogue?.some(own => own.items.some(item => item.id === one.id)));
    return html`<aside class="ok-profile-me" aria-label=${T.me}>
      ${face(me, "l")}<h2 ${vars({ "--n": longest.toFixed(2) })}>${me?.name || T.title}</h2>
      ${link("puesto", postNow(state) || role || r.title)}
      ${team ? html`<div class="ok-my-photo">
        ${button({ label: photo ? F.change : F.add, disabled: !!pending, click: () => choosePhoto({ person: me, saved: draw }) })}
        ${photo ? button({ label: F.remove, disabled: !!pending, click: initials }) : nothing}<small>${F.team}</small></div>` : nothing}
      <div class="ok-modes" role="group" aria-label=${T.look.mode}>${["light", "dark"].map(id => html`<button type="button" aria-pressed=${String(id === mode)} data-ok-mode-set=${id}>${icon(id === "light" ? "sun" : "moon")}${T.look[id]}</button>`)}</div>
      <ul class="ok-my-notices">${notices(session, set)}</ul>
      <div class="ok-my-account">
        ${prefs.map(one => html`<a href=${one.href}>${one.label}</a>`)}
        ${session?.login_propio && about.second ? html`<a href=${about.second}>${T.second.title}</a>` : nothing}
        <button type="button" data-ok-logout>${T.out}</button>
        ${source ? html`<a class="ok-profile-code" href=${source.getAttribute("href")} download>${account.code}</a>` : nothing}
      </div></aside>`;
  }
  function postNow({ session, profile: own }) {
    if (!session || session.down) return "";
    const { kind, role: post } = postOf(session.user, own);
    return { waiting: () => r.waiting(labelOf(ROLE_OPTIONS, post)), confirmed: () => roleName(post), none: () => r.none, unread: () => T.unread, loading: () => "" }[kind]();
  }
  // Each company calls them its own way («clientes», «pacientes», «socios»): the word is the one of its menu.
  const clientsName = data.catalogue?.flatMap((own) => own.items).find((item) => item.id === "clients")?.label ?? "";
  // An owner does not ask for it: they are told where it is changed. Whoever else administers cannot give it to themselves.
  const owner = data.can?.includes("own_permissions") === true;
  const desk = data.catalogue?.flatMap((own) => own.items).find((item) => item.id === "administration") ?? null;
  const places = ({ can, clients }) => placesOf({ catalogue: data.catalogue, partial: data.partial, sections: about.sections, view: can, of: clients.items?.length ?? 0 });
  // A grant's origin belongs to the action, not the whole application. Keep different scopes separate.
  function why({ cells = [] }, clientCount = 0) {
    const grants = cells.filter(cell => cell.origin);
    if (!grants.length) return nothing;
    const reason = ({ kind, at, by }) => {
      if (kind !== "personal") return c[kind];
      const day = longMoment(at).split(",")[0];
      return clientCount ? c.clientsFrom(clientCount, by, day) : c.personal(by, day);
    };
    const reasons = [...new Set(grants.map(cell => reason(cell.origin)))];
    if (reasons.length === 1) return html`<small>${reasons[0]}</small>`;
    const personal = grants.filter(cell => cell.origin.kind === "personal");
    const base = T.list([...new Set(grants.filter(cell => cell.origin.kind !== "personal").map(cell => reason(cell.origin)))]);
    const actors = new Set(personal.map(cell => cell.origin.by));
    const label = cell => cell.label ?? c.actions[cell.action] ?? cell.action;
    const action = base && personal.length === 1 ? c.exception(personal[0].action, label(personal[0])) : null;
    const summary = personal.length ? c.mixed(base, action, actors.size === 1 && personal[0].origin.by) : base;
    return html`<details class="ok-more-of"><summary>${summary}</summary>${grants.map(cell => html`<p>${label(cell)} · ${reason(cell.origin)}</p>`)}</details>`;
  }
  function help(missing = []) {
    return html`<p class="ok-profile-ask">${!owner && contact() ? face(contact(), "l") : nothing}<span>${missing.length ? html`<b>${c.missing(missing)}</b><br>${c.ask} ` : html`<b>${c.ask}</b><br>`}${owner && desk ? html`${c.askYou} <a href=${desk.href}>${desk.label}</a>.` : asked(c.askWho)}</span></p>`;
  }
  const officeLinks = (offices) => offices.length ? html`<div class="ok-profile-links">${offices.map(one => html`<a href=${clientPageOf(one.id, pages.clients)}>${one.name}</a>`)}</div>` : nothing;
  function access(state) {
    const { clients, can, keys, session } = state, { open, tools } = places(state);
    const { list, offices } = directoryOf(clients), refs = refsOf(list), apps = data.catalogue?.find(group => group.id === "applications")?.items ?? [];
    const line = item => {
      const plane = ["plane", "plane-tasks"].includes(item.id) && data.notes?.includes("connect_plane") && session?.plane_connected === false;
      const line = html`${programSign(item.id, item.label, item.icon)}<span><b>${item.label}</b>
        <small>${plane ? T.plane.off : canDo(item, list.length)}</small></span>`;
      return html`<li><a href=${plane ? pages.all + "#sin-conectar" : item.href} target=${!plane && item.out ? "_blank" : nothing} rel="noopener">${line}</a>${why(item)}</li>`;
    };
    const available = [...open.filter(one => apps.some(app => app.id === one.id)), ...tools];
    return html`<aside class="ok-profile-access" aria-label=${c.open}>
      ${clients.kind === "ready" ? html`<h2>${list.length ? c.count(list.length) : L.empty}</h2>
        <div class="ok-profile-clients">${list.map(one => {
          const label = refs.has(one.id) ? one.name + " · " + refs.get(one.id) : one.name;
          return html`<a href=${clientPageOf(one.id, pages.clients)} aria-label=${label} title=${label}>${logo(one)}</a>`;
        })}</div>${list.length ? why(can.rows?.find(one => one.id === "clientes") ?? {}, list.length) : nothing}${officeLinks(offices)}` : clients.kind === "loading" ? waits : problemLine(T.unreadLong, retry(profile.readCan))}
      ${available.length ? html`<h2>${c.and}</h2><ul class="ok-profile-apps">${available.map(line)}</ul>` : nothing}
      ${can.kind === "down" || can.tools?.kind === "down" ? problemLine(can.kind === "down" ? c.down : c.toolsDown, retry(profile.readCan)) : nothing}
      ${help()}
      <div class="ok-profile-links">${link("permisos", c.detail)}
        ${!desk && about.roles.length ? link("puestos", T.posts.title) : nothing}
        ${about.local ? nothing : link("plane", T.plane.title)}
        ${keys.kind === "off" ? nothing : link("claves", k.title)}</div>
      <h2>${T.stored.title}</h2>
      <ul class="ok-profile-stored"><li>${T.account.saved}</li>
        ${session?.user?.is_guest === false ? html`<li>${data.person?.photo ? F.stored : F.none}</li>` : nothing}
        <li>${T.account.mode}</li>${hasRecord(state) ? html`<li>${T.account.activity}</li>` : nothing}
        ${state.profile.value ? html`<li>${link("guardado", T.stored.previous)}</li>` : nothing}</ul>
      ${state.profile.kind === "down" ? problemLine(T.unreadLong, retry(profile.readProfile)) : nothing}
    </aside>`;
  }
  // Where the door is open, or the company has the guides to connect one.
  const canConnect = ({ agents }) => Boolean(about.guides) || agents.kind !== "off";
  // What theirs did stays when it is closed. Whoever has never had one is not told that it did nothing.
  const actsIn = ({ lines = [], asked, changes }) => [...lines, ...(asked?.lines ?? []), ...(changes?.lines ?? [])], agentsIn = (reads) => actsIn(reads).map((one) => one.agent);
  const hasRecord = (state) => actsIn(state.agentReads).length > 0 || (state.agentReads.kind === "ready" ? state.agents.connected?.length > 0 || state.agents.ended?.length > 0 : state.agentReads.kind === "down" && canConnect(state));
  const chosen = ({ profile: own }) => (storedOf(own.value) ?? []).filter((one) => one.values.length);
  // ── What is open ──────────────────────────────────────────────────────────
  // The seven second pages all have the same way back. Keep Escape for the field being edited.
  function panel({ title, lead, does = nothing }, body) {
    const back = event => {
      if (event.key === "Escape" && !event.defaultPrevented && !event.target.closest("input, select, textarea, video")) go(null);
    };
    return html`<article class="ok-panel is-profile" ?data-do=${does !== nothing} aria-labelledby="ok-profile-title" @keydown=${back}>
      <nav class="ok-profile-tabs" aria-label=${T.title}>
        <a href=${at(null)} @click=${jump(null)}>${T.title}</a>
        <h2 class="ok-panel-title" id="ok-profile-title" tabindex="-1"><a href=${at(profile.state().open)} aria-current="page" @click=${jump(profile.state().open)}>${title}</a></h2>
      </nav>
      ${lead ? html`<h3 class="ok-profile-statement">${lead}</h3>` : nothing}
      ${does === nothing ? nothing : html`<div class="ok-panel-do">${does}</div>`}
      ${body}
    </article>`;
  }
  const block = (title, body, id = title) => html`<section class="ok-block-of" aria-label=${id}><header><h3>${title}</h3></header>${body}</section>`;
  const wrong = (state, actions, texts, way = nothing) => (state.problem && actions.includes(state.problem.action) ? problemLine(texts[state.problem.kind] ?? texts.failed ?? texts.down, way) : nothing);
  const waits = html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`;

  // Tu puesto: the one that is confirmed, and the one they ask for.
  function postPart(state) {
    if (state.profile.kind === "down") return panel({ title: r.title }, problemLine(T.unreadLong, retry(profile.readProfile)));
    if (state.profile.kind === "loading" || !user()) return panel({ title: r.title }, waits);
    const now = roleState(user(), state.profile.value);
    ui.post ??= { role: now.role ?? now.confirmed ?? "", department: now.department ?? "" };
    const mine = ui.post, same = mine.role === (now.role ?? now.confirmed ?? "") && mine.department === (now.department ?? "");
    const select = (name, options, key) => html`<label><span>${name}</span><span class="ok-select"><select @change=${(event) => { mine[key] = event.target.value; draw(); }}><option value="" .selected=${!mine[key]}>${r.empty}</option>${options.map(([id, text]) => html`<option value=${id} .selected=${id === mine[key]}>${text}</option>`)}</select></span></label>`;
    const form = html`<form class="ok-fill" @submit=${async (event) => { event.preventDefault(); if (await profile.askPost(mine, labelOf(ROLE_OPTIONS, mine.role) || r.none)) { ui.post = null; draw(); } }}>
        ${select(r.role, ROLE_OPTIONS, "role")}${select(r.department, DEPARTMENT_OPTIONS, "department")}
        <div>${button({ label: now.confirmed ? r.save : r.saveFirst, type: "submit", variant: "primary", disabled: same || state.busy === "post" })}</div>
      </form>`;
    const current = now.confirmed && roleName(now.confirmed);
    const lead = now.pending ? r.requested(labelOf(ROLE_OPTIONS, now.role)) : current ? r.now(current) : r.ask;
    return panel({ title: r.title, lead }, html`
      ${now.pending || !current ? html`<p class="ok-panel-text">${asked(now.pending ? r.waits(current) : r.asks)}</p>` : nothing}
      ${wrong(state, ["post"], r)}
      ${now.confirmed ? html`<details class="ok-more-of" ?open=${now.pending}><summary>${r.other}</summary>${form}</details>` : form}
      ${quiet(`${r.note}${about.local ? "" : ` ${T.posts.plane}`}`)}`);
  }

  // A program is counted only if it has a door in the catalogue. A grant without a door still has its own explanation.
  function canPart(state) {
    const { can, clients } = state, { open, tools, missing } = places(state);
    const { list, offices } = directoryOf(clients), refs = refsOf(list);
    const apps = data.catalogue?.find(group => group.id === "applications")?.items ?? [];
    const programs = open.filter(one => apps.some(app => app.id === one.id));
    const rest = open.filter(one => one.id !== "clientes" && !programs.includes(one));
    const scope = open.find(one => one.id === "clientes");
    const down = [["clients", clients], ["can", can], ["tools", can.tools]].filter(([, one]) => one?.kind === "down").map(([id]) => c.parts[id]);
    const line = one => {
      const uses = clients.kind === "ready" ? usesOf(one, list.length) : [{ line: one.text || one.about }];
      const text = html`<b>${one.label}</b>`;
      const inside = ["mcp", "context"].includes(one.id);
      return html`<li ?data-inside=${inside}>${inside ? nothing : programSign(one.id, one.label, one.icon)}
        <div>${one.href ? html`<a href=${one.href} target=${one.out ? "_blank" : nothing} rel="noopener">${text}</a>` : text}
          ${uses.map(({ line, subset, names, end }) => subset ? html`<details class="ok-my-scope">
            <summary>${line} <u>${subset}</u>${end}</summary><p>${T.list(names)}.</p>
          </details>` : line ? html`<small>${line}</small>` : nothing)}</div>
        ${why(one)}</li>`;
    };
    const rows = items => html`<ul class="ok-my-programs is-places">${items.map(line)}</ul>`;
    return panel({ title: c.detail }, html`
      ${down.length ? problemLine(down.length > 1 ? c.silent(down) : clients.kind === "down" ? T.unreadLong : can.kind === "down" ? c.down : c.toolsDown, retry(profile.readCan)) : nothing}
      <div class="ok-my-access">
        <section>
          ${clients.kind === "loading" ? waits : clients.kind !== "ready" ? nothing : html`
            <h3>${list.length ? c.count(list.length) : clientsName}</h3>
            <div class="ok-my-reason">${list.length ? why(scope ?? {}, list.length) : c.noClients}${officeLinks(offices)}</div>
            <div class="ok-my-clients">${list.map(one => html`<a href=${clientPageOf(one.id, pages.clients)}>${logo(one)}<b>${refs.has(one.id) ? one.name + " · " + refs.get(one.id) : one.name}</b></a>`)}</div>`}
          ${rest.length ? html`<h4>${c.inside}</h4>${rows(rest)}` : nothing}
        </section>
        <section>
          ${programs.length ? html`<h3>${c.programs(programs.length)}</h3>${rows(programs)}` : nothing}
          ${can.kind === "loading" ? waits : nothing}
          ${tools.length ? html`<h4>${c.tools}</h4>${rows(tools)}` : nothing}
          ${help(missing)}
        </section>
      </div>`);
  }

  function planePart({ session }) {
    if (!session || session.down) return panel({ title: T.plane.title }, session ? problemLine(T.unreadLong, retry(profile.start)) : waits);
    const p = T.plane, on = session.plane_connected === true, n = planeProjectCount(session), way = data.catalogue?.flatMap((own) => own.items).find((item) => item.id === "plane")?.href;
    const does = on ? (way ? linkButton({ label: p.open, href: way, out: true, variant: "primary" }) : nothing) : session.plane_connectable ? linkButton({ label: p.connect, href: connectHref("/auth/plane/connect"), variant: "primary" }) : nothing;
    return panel({ title: p.title, lead: on ? p.active : p.inactive, does }, html`<p class="ok-panel-text">${on ? (n === null ? p.unknown : n ? p.ready(n) : asked(p.none)) : p.why}</p>${!on && !session.plane_connectable ? html`<p class="ok-panel-text">${asked(p.ask)}</p>` : nothing}`);
  }

  // «Claves de acceso»: one press makes one, and it is shown once.
  function keysPart(state) {
    const { keys, secret, busy, problem } = state;
    if (keys.kind === "loading") return panel({ title: k.title }, waits);
    if (keys.kind !== "ready") return panel({ title: k.title }, keys.kind === "down" ? problemLine(T.unreadLong, retry(profile.readKeys)) : quiet(k.denied));
    const { active, old } = keysOf(keys.items), copy = async () => { ui.copied = await navigator.clipboard.writeText(secret).then(() => true, () => false); if (!ui.copied) getSelection().selectAllChildren(place.querySelector(".ok-secret code")); draw(); };
    const enter = problem?.kind === "again" ? html`<a class="ok-btn" href="/auth/oidc/login?reauth=1&next=${encodeURIComponent(location.pathname)}">${k.enter}</a>`
      : problem?.kind === "factor" && about.second ? html`<a class="ok-btn" href=${about.second}>${k.addFactor}</a>` : nothing;
    // The list is paginated. Do not promise a total until the last page and any write have arrived.
    const lead = keys.next || ["create", "withdraw"].includes(busy) ? null : k.count(active.length);
    return panel({ title: k.title, lead, does: button({ label: k.create, variant: secret ? undefined : "primary", disabled: busy === "create", click: () => { ui.copied = false; profile.createKey(); } }) }, html`
      ${secret ? html`<section class="ok-secret" aria-label=${k.fresh}><b>${k.fresh}</b><code tabindex="0">${secret}</code><p>${k.once}</p>${button({ label: ui.copied ? k.copied : k.copy, variant: "primary", click: copy })}</section>` : html`<p class="ok-panel-text">${k.about}</p>`}
      ${wrong(state, ["create", "withdraw", "more"], k, enter)}
      ${active.length ? block(k.list, html`<ul class="ok-todos">${repeat(active, (one) => one.id, (one) => html`<li><span><b><code>${one.prefix}…</code></b><small><span>${k.until(untilOf(one.expires_at))}</span></small></span>${button({ label: k.withdraw, disabled: busy === "withdraw", click: () => profile.withdrawKey(one) })}</li>`)}</ul>`) : nothing}
      ${old.length || keys.next ? html`<details class="ok-more-of"><summary>${k.old} <span>${old.length}</span></summary><ul class="ok-panel-list">${old.map((one) => html`<li><code>${one.prefix}…</code> · ${one.revoked_at ? k.withdrawn : k.expired}</li>`)}</ul>${keys.next ? html`<button class="ok-older is-flush" type="button" @click=${() => profile.more("tokens")}>${k.more}</button>` : nothing}</details>` : nothing}
      ${keys.log.length ? html`<details class="ok-more-of"><summary>${k.log}</summary><ul class="ok-panel-list">${keys.log.map((one) => html`<li>${k.actions[one.action] ?? one.action}${one.capability ? ` · ${one.capability}` : ""}${one.status >= 400 ? ` · ${k.refused}` : ""} <span class="ok-quiet">${one.prefix}… · ${shortMoment(one.at)}</span></li>`)}</ul>${keys.logNext ? html`<button class="ok-older is-flush" type="button" @click=${() => profile.more("audit")}>${k.more}</button>` : nothing}</details>` : nothing}`);
  }

  /** What their agents have done. Only here can a proposal open. */
  function recordPart(state) {
    const l = D.own, { agentReads, agents } = state, known = [...(agents.connected ?? []), ...(agents.ended ?? [])], all = agentsIn(agentReads);
    const alike = twins(all, (id) => { const own = known.find((one) => one.id === id); return own ? when(own.since) : ""; });
    const lead = agentReads.kind === "ready" ? readSummary(consulted(agentReads)) : null;
    return panel({ title: l.title, lead }, html`${canConnect(state) ? nothing : html`<p class="ok-panel-text">${l.closed}</p>`}
      ${state.cards?.kind === "down" ? problemLine(T.card.unavailable, retry(profile.readCards)) : nothing}
      ${agentReads.kind === "loading" ? waits : agentReads.kind !== "ready" ? problemLine(l.down, retry(() => profile.readAgentReads())) : !all.length ? quiet(l.none)
        : record(agentReads, { own: { id: user()?.id, name: data.person?.name ?? "" }, apart: named(all), called: (agent) => W.agentName(quoted(agent.program), alike.get(agent.id)) })}`);
  }

  // A proposal opens where it can be read in full and approved. No second way to approve it.
  const stopped = row => row.list?.disabled && d.program(row.list.operation.split(".")[0], row.list.leaves ?? kindOf(row.list.operation).app);
  function activity(row) {
    const off = stopped(row), time = html`<time datetime=${row.at} title=${longMoment(row.at)}>${shortMoment(row.at)}</time>`;
    const program = row.list?.operation.split(".")[0] ?? row.app?.id ?? row.source;
    const client = row.client && profile.state().clients.items?.find(one => one.id === row.client.id);
    const mark = row.face ? face(people.of(row.face)) : client && !row.list ? logo(client) : programSign(program, off || row.app?.name || row.label || row.title, row.icon);
    if (row.key) {
      const title = html`<span><b>${row.title}</b><small>${off ? d.notNow(off, untilOf(Date.parse(row.at) + 86400000)) : [row.context, d.yes].filter(Boolean).join(" · ")}</small></span>`;
      return off ? html`<li data-off>${time}${mark}${title}${button({ label: d.discard, disabled: !!pending, click: () => defer(d.discarding, async () => { await profile.discard(row); return null; }) })}</li>`
        : html`<li><a href=${row.href}>${time}${mark}${title}</a></li>`;
    }
    const change = row.change && saidOf(row, longMoment);
    const title = change ? change.what : row.source === "known" ? W.frame.agentRead(row.client.name, row.known, row.questions)
      : W.frame.agentAsked(row.app.name, row.read ? [] : row.clients.map(one => one.name));
    const about = change?.result;
    return html`<li>${link("registro", html`${time}${mark}<span><b>${title}</b><small>${[about, quoted(row.agent.program)].filter(Boolean).join(" · ")}</small></span>`)}</li>`;
  }
  function lead(state) {
    const { agents, pending: proposals, agentReads } = state, connected = agents.connected ?? [], [one] = connected, several = connected.length > 1;
    const off = [...new Set([...connected.flatMap(agent => agent.reads?.map(read => read.disabled && d.program(read.id?.split(".")[0], read.disabled)) ?? []), ...proposals.rows.map(stopped)].filter(Boolean))];
    const count = proposals.rows.length, rows = highlights(proposals, agentReads);
    const fresh = one && !several && one.reads?.length && !one.reads.some(choice => choice.allowed);
    const newAgent = agents.kind === "ready" && agents.may && !one;
    const title = off.length ? d.stopped(off, several) : count ? d.proposes(count, several) : agents.kind !== "ready" ? g.title : fresh ? d.fresh : one ? d.connected(connected.length) : newAgent ? connect.title : d.none;
    const since = one && !several ? [quoted(one.program), one.used === null ? d.never : d.used(when(one.used)), d.since(when(one.since))].join(". ") + "." : null;
    return html`<header class="ok-profile-lead" ?data-new=${newAgent}>
      ${agentFace(data.person, "l")}
      <div><h2 tabindex="-1">${title}</h2>
        ${off.length ? html`<p>${d.byCompany}</p>` : nothing}
        ${since || !one && agents.kind === "ready" ? html`<p>${since || (newAgent ? d.intro : d.text)}</p>` : nothing}
        ${fresh ? html`<p>${d.first}</p>` : nothing}
        ${agents.kind === "off" ? html`<p>${about.guides ? g.about + ". " + g.text : hasRecord(state) ? D.own.closed : g.unavailable}</p>` : nothing}</div>
      ${newAgent ? connect.view(agents.address, state.problem, false) : nothing}
      ${rows.length ? html`<ul class="ok-agent-now">${rows.map(activity)}</ul>` : nothing}
      ${hasRecord(state) ? link("registro", html`<span><b>${d.seeAll}</b><small>${d.record}</small></span>`) : nothing}
      ${count > 3 || proposals.more ? html`<a href=${pages.home}>${d.seeMore}</a>` : nothing}
      ${proposals.failed ? problemLine(d.proposalsDown, retry(profile.readPending)) : nothing}
      ${wrong(state, ["discard"], { unknown: d.uncertain }, retry(profile.readPending))}
    </header>`;
  }
  function doorPart(state) {
    const { agents, problem } = state;
    if (agents.kind === "loading") return waits;
    const look = () => profile.readAgents(), wrong = problem?.kind === "left" ? leftOf(problem) : ["allowRead", "allowAll", "stopRead"].includes(problem?.action) ? problemLine(d.readFailed, retry(look)) : problem?.action === "end" ? problemLine(d[problem.kind](problem.title), problem.kind === "unknown" ? retry(look) : nothing) : nothing;
    if (agents.kind === "down") return wrong === nothing || problem.kind === "left" ? problemLine(d.down, retry(look)) : wrong;
    const { connected, ended, may, address } = agents, first = connected.slice(0, 5), rest = connected.slice(5);
    return html`${connected.some(one => one.reads?.some(read => inGroup(problem, one, !!read.proposal))) ? nothing : wrong}
      ${repeat(first, one => one.id, (one, index) => grants.section(one, index, state))}
      ${rest.length ? html`<details class="ok-more-of"><summary>${d.more(rest.length)}</summary>${repeat(rest, one => one.id, one => grants.section(one, 1, state))}</details>` : nothing}
      ${!may ? html`<p class="ok-note">${owner && desk ? html`${d.deniedYou} <a href=${desk.href}>${desk.label}</a>.` : asked(d.denied)}</p>` : connected.length ? html`<details class="ok-more-of"><summary>${d.another}</summary>${connect.view(address, problem, true)}</details>` : nothing}
      ${ended.length ? html`<details class="ok-more-of"><summary>${d.ended} <span>${ended.length}</span></summary><ul class="ok-panel-list">${ended.map((one) => html`<li>${one.program} <span class="ok-quiet">${[d.endedBy[one.by] ?? d.endedOther, one.ended !== null && when(one.ended)].filter(Boolean).join(", ")}</span></li>`)}</ul></details>` : nothing}`;
  }
  // Tu agente: the ones connected, how one is connected, what is installed for the role, and the one of WhatsApp.
  function agentPart(state) {
    const { whatsapp, busy } = state, own = about.plugins?.roles[user()?.role] ?? { install: [], pending: [] };
    return html`<section class="ok-profile-agent" aria-label=${g.title}>
      ${lead(state)}
      ${state.agents.kind === "off" ? nothing : doorPart(state)}
      ${wrong(state, ["opt_in", "revoke"], g)}
      ${!whatsapp ? nothing : block(g.whatsapp, html`<ul class="ok-todos"><li><span><b>${g.number(whatsapp.lastFour)}</b><small>${g.reads}</small></span>${button({ label: whatsapp.action === "opt_in" ? g.accept : g.revoke, variant: whatsapp.action === "opt_in" ? "primary" : undefined, disabled: busy === whatsapp.action, click: () => profile.whatsapp(whatsapp) })}</li></ul>`)}
      ${!about.guides ? nothing : block(g.connect, html`<ul class="ok-todos is-places">${about.guides.map((one) => html`<li><span><b><a href=${one.href}>${one.title}</a></b><small>${one.text}</small></span></li>`)}</ul>`)}
      ${own.install.length || own.pending.length ? block(g.plugins, html`${own.install.length ? html`<p>${T.list(own.install)}. <a href=${about.plugins.href} target="_blank" rel="noopener">${g.how}</a></p>${user()?.role === "studio" ? quiet(g.studio) : nothing}` : nothing}${own.pending.length ? quiet(`${g.soon}: ${T.list(own.pending)}.`) : nothing}`) : nothing}</section>`;
  }

  function postsPart() {
    const p = T.posts, id = ui.role ?? user()?.role ?? about.roles[0].id, one = about.roles.find((role) => role.id === id) ?? about.roles[0];
    // Who administers prepares what each role needs, also outside OikSys.
    const { install = [], pending = [] } = (desk && about.plugins?.roles[one.id]) || {};
    const menuOf = roleMenu(one.menu, data.catalogue, W.titles.clients);
    const entries = data.catalogue?.flatMap(group => group.items) ?? [];
    const programs = new Map(about.sections.filter(([key]) => key !== "clients").map(([key, name]) => [name, key]));
    const count = [...one.full, ...one.partial.map(([name]) => name)].filter(name => programs.has(name)).length;
    const marks = items => html`<ul class="ok-role-doors">${items.map(item => {
      const [name, note] = Array.isArray(item) ? item : [item];
      const entry = entries.find(app => app.label === name);
      return html`<li>${programSign(entry?.id ?? programs.get(name), name, entry?.icon)}<span>${name}${note ? html`<small>${note}</small>` : nothing}</span></li>`;
    })}</ul>`;
    return panel({ title: p.title, lead: p.count(one.label, count) }, html`
      <div class="ok-fill"><label><span>${p.pick}</span><span class="ok-select"><select @change=${(event) => { ui.role = event.target.value; draw(); }}>${about.roles.map((role) => html`<option value=${role.id} .selected=${role.id === one.id}>${role.label}</option>`)}</select></span></label></div>
      <dl class="ok-about ok-role-access">
        ${menuOf.length ? html`<div><dt>${p.menu}</dt><dd>${marks(menuOf)}</dd></div>` : nothing}
        ${one.full.length ? html`<div><dt>${p.opens}</dt><dd>${marks(one.full)}</dd></div>` : nothing}
        ${one.partial.length ? html`<div><dt>${p.part}</dt><dd>${marks(one.partial)}</dd></div>` : nothing}
        ${one.none.length ? html`<div><dt>${p.not}</dt><dd>${marks(one.none)}</dd></div>` : nothing}
        ${install.length || pending.length ? html`<div><dt>${p.plugins}</dt><dd>${install.length ? T.list(install) : ""}${pending.length ? html`<small>${g.soon}: ${T.list(pending)}</small>` : nothing}</dd></div>` : nothing}
      </dl>${quiet(`${p.note}${about.local ? "" : ` ${p.plane}`}`)}`);
  }

  function storedPart(state) {
    const s = T.stored;
    if (state.profile.kind !== "ready") return panel({ title: s.previous }, state.profile.kind === "down" ? problemLine(T.unreadLong, retry(profile.readProfile)) : waits);
    const rows = chosen(state), forget = () => ask({ title: s.ask, text: s.text, body: (close) => askEnd(close, button({ label: s.remove, variant: "primary", click: () => { close(); ui.post = null; profile.forget(); } })) });
    return panel({ title: s.previous, lead: s.count(rows.length) }, !state.profile.value ? nothing : html`
      ${wrong(state, ["forget"], s)}
      <p class="ok-panel-text">${s.about}</p>
      ${rows.length ? html`<dl class="ok-about">${rows.map(one => html`<div><dt>${s.rows[one.id]}</dt><dd>${T.list(one.values)}</dd></div>`)}</dl>` : nothing}
      <div>${button({ label: s.remove, disabled: state.busy === "forget", click: forget })}</div>`);
  }

  const parts = { puesto: postPart, permisos: canPart, plane: planePart, claves: keysPart, registro: recordPart, puestos: postsPart, guardado: storedPart };
  // An address of something this company does not have: it says so, with the way back.
  const has = (open, state) => (open === "plane" ? !about.local : open === "claves" ? state.keys.kind !== "off" : open === "agente" ? canConnect(state) : open === "registro" ? hasRecord(state) || ["loading", "down"].includes(state.agentReads.kind) : open === "puestos" ? about.roles.length > 0 : true);
  /** The permissions of a press, by their names. Of more than three, how many and of which group: the rows are there to read them. */
  const whichOf = (reads) => (reads.length > 3 ? d.those(reads.length, reads[0].proposal ? d.toPrepare : d.toRead) : T.list(reads.map((read) => `«${read.purpose}»`)));
  const did = { discard: d.discarded, post: r.did, forget: T.stored.did, create: k.did.create, withdraw: k.did.withdraw, ...g.did, ...d.did };

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    const now = profile.state(), state = pending ? { ...now, busy: now.busy ?? "pending" } : now;
    const { open, done, focus } = state, opens = open !== seen.open;
    const side = open === "agente" ? null : open, agent = open === "agente" || canConnect(state) || hasRecord(state);
    const held = !!(state.busy || state.problem || done || pending || localDone);
    const restore = !opens && (held || seen.held) && (grants.hold() ?? inHand(place, ".ok-let[open] .ok-grant, .ok-let summary, .ok-profile-lead"));
    const arrived = done?.action === "arrived" && done !== seen.done && connect.finish();
    if (opens) Object.assign(ui, { post: null, role: null, copied: false });
    if (opens || state.busy || done) localDone = null;
    const action = done && (done.action === "post" && postOf(user(), state.profile).kind !== "waiting" ? r.kept : did[done.action]);
    render(html`<div class="is-profile ok-profile" ?data-side=${!!side} ?data-record=${open === "registro"}
        ?data-held=${held} aria-busy=${state.ready ? nothing : "true"}>
      ${identity(state)}
      ${side ? keyed(side, has(side, state) ? parts[side](state) : html`<article class="ok-panel">${empty(T.unknown, button({ label: W.close, click: () => go(null) }))}</article>`)
        : html`${state.session?.down ? problemLine(T.unreadLong, retry(profile.start)) : agent ? agentPart(state) : nothing}${access(state)}`}
      ${doneLine({ done: pending || localDone ? {} : done, name: pending?.name ?? localDone ?? action, undo: pending && !pending.started ? pending.drop : null,
        dismiss: pending?.flush ?? (() => { localDone = null; profile.dismiss(); }), more: done?.reads ? whichOf(done.reads) : "" })}
    </div>`, place);
    if (restore) restore();
    if (opens && side) place.querySelector(".ok-panel-title")?.focus();
    // When the previous row collapses above this one, keep the new decision and its words together in view.
    const expanded = state.card?.kind === "ready" ? state.card.id : null;
    if (expanded && expanded !== seen.card) place.querySelector(".ok-rec-asked li[data-open]")?.scrollIntoView({ block: "nearest" });
    seen.card = expanded;
    if (open === "agente" && state.ready && !seen.agent) {
      place.querySelector(".ok-profile-agent")?.scrollIntoView({ block: "start" });
      seen.agent = true;
    } else if (open !== "agente") seen.agent = false;
    if (focus && focus !== seen.focus && !open) place.querySelector(`[data-part="${focus.key}"]`)?.focus();
    // After setup, take the person to the new connection's own permissions, even when two have the same name.
    if (arrived && !side) {
      const first = state.agents.connected.length === 1;
      const target = place.querySelector(first ? ".ok-profile-agent" : `.ok-lets[data-key="${CSS.escape(done.agent)}"]`);
      const more = target?.closest("details");
      if (more) more.open = true;
      target?.querySelector(first ? "h2" : "h3")?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "start" });
    }
    Object.assign(seen, { open, focus, held, done });
  }
  profile.subscribe(draw);
  document.addEventListener("oiksys:theme", draw);
  draw();
  return { draw };
}
