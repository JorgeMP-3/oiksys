// OikSys frame v1 · Mi perfil, drawn with lit-html: each thing with what it is now, and beside it the one that is open, as
// in Inicio and Clientes. What is read and remembered is in profile-state.js, and what it means, in profile-rows.js.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import W from "./es-work.js";
import T from "./es-profile.js";
import { noticePreference } from "./profile-notices.js";
import { apart, lacksMail, LINES, mayDo, missing, serverName, when } from "./agents-model.js";
import { quoted, twins } from "./agent-reads.js";
import { named } from "./agent-record.js";
import { recordView } from "./agent-record-view.js";
import D from "./es-agent-record.js";
import { DEPARTMENT_OPTIONS, ROLE_OPTIONS, roleState, storedOf } from "./profile-model.js";
import { connectHref, planeProjectCount } from "./plane-link.js";
import { addressOf, IN_BAR, keysOf, orderOf, placesOf, postOf, roleMenu, untilOf } from "./profile-rows.js";
import { longMoment, shortMoment } from "./work-dates.js";
import { ask, askEnd, button, detailPanel, detailRow, doneLine, empty, focusRow, icon, linkButton, loading, menu as list, onNarrow, problemLine, walk } from "./work-controls.js";

const m = T.menu, c = T.can, k = T.keys, g = T.agent, d = g.door, r = T.post;
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
const labelOf = (options, id) => options.find(([key]) => key === id)?.[1] ?? id;

/** @param {Element} place  @param {{ profile: object, about: object, data: object, who: () => string, inMenu: () => string[], role: string, source: Element | null }} o */
export function mountProfile(place, { profile, about, data, who, inMenu, role, source, looksOf }) {
  const seen = { open: null, focus: null }, ui = { post: null, role: null, copied: false, program: Object.keys(LINES)[0] }, { go } = profile;
  const at = (open) => addressOf(location.search, open) || location.pathname, asked = (text) => text.replace("{who}", who());
  const retry = (click) => html`<button type="button" @click=${click}>${W.retry}</button>`;
  const user = () => profile.state().session?.user ?? null, roleName = (id) => about.roles.find((one) => one.id === id)?.label ?? labelOf(ROLE_OPTIONS, id);

  const record = recordView({ redraw: () => draw(), ...looksOf(() => draw()) });

  // ── The list ──────────────────────────────────────────────────────────────
  /** One thing: its name, what it is now, and what can be done without opening it. */
  function row({ key, now, href, ...rest }) {
    const open = profile.state().open === key;
    return detailRow({ ...rest, key, open, href: href ?? at(key), context: now || "\u00a0", toggle: href ? null : () => go(open ? null : key) });
  }
  const set = (sign, title, name, options, now, choose) => html`<li class="ok-row is-set"><span class="ok-row-source">${icon(sign)}</span><b class="ok-set-name">${title}</b>
    <span class="ok-modes" role="group" aria-label=${name}>${options.map(([id, text, sign_]) => html`<button type="button" aria-pressed=${String(id === now)} @click=${() => choose(id)}>${sign_ ? icon(sign_) : nothing}${text}</button>`)}</span></li>`;
  const group = (id, rows) => html`<section aria-labelledby="ok-g-${id}"><h2 class="ok-group" id="ok-g-${id}">${T.groups[id]}</h2><ul class="ok-rows">${rows}</ul></section>`;

  function menuNow() { const names = inMenu(); return names.slice(0, 3).join(", ") + (names.length > 3 ? ` y ${names.length - 3} más` : ""); }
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
  function canNow(state) {
    const { clients } = state;
    if (clients.kind === "loading") return "";
    const { open, tools } = places(state), all = open.length + tools.length;
    return [c.places(all), clients.kind === "ready" ? c.clients(clients.items.length, clientsName) : null].filter(Boolean).join(" · ");
  }
  const linked = ({ session }) => session?.plane_connected === true;
  const notices = noticePreference(draw);
  const keysNow = ({ keys }) => { if (keys.kind !== "ready") return keys.kind === "loading" ? "" : T.unread; const { active } = keysOf(keys.items); return active.length ? `${k.active(active.length)} · ${k.until(untilOf(active[0].expires_at)).toLocaleLowerCase("es")}` : k.none; };

  function area(state) {
    const { oiksysTheme: theme } = globalThis, look = theme?.get() ?? {}, { session, ready } = state, mode = look.mode ?? document.documentElement.dataset.okMode;
    const prefs = about.preferences.filter((one) => data.catalogue?.some((own) => own.items.some((item) => item.id === one.id)));
    const free = session?.user && postOf(session.user, state.profile).free === true;
    return html`
      <h2 class="ok-sr">${T.me}</h2><ul class="ok-rows is-me">${row({ key: "puesto", sign: "profile", title: data.person?.name || r.title, now: postNow(state) || role, late: free, does: free ? button({ label: r.choose, variant: "primary", click: () => go("puesto") }) : html`<button class="ok-btn" type="button" data-ok-logout>${T.out}</button>` })}</ul>
      <ul class="ok-rows">${notices(session, set)}</ul>
      ${group("look", html`
        ${set(mode === "dark" ? "moon" : "sun", T.look.title, T.look.mode, [["light", T.look.light, "sun"], ["dark", T.look.dark, "moon"]], mode, (id) => theme.set({ mode: id }))}
        ${about.themes ? set("piece", T.look.theme, T.look.theme, about.themes.map((id) => [id, T.look.themes[id]]), look.theme, (id) => theme.set({ theme: id })) : nothing}
        ${row({ key: "menu", sign: "all", title: m.title, now: menuNow() })}
        ${prefs.map((one) => row({ key: `pref-${one.id}`, sign: one.icon, title: one.label, now: T.look.opens(one.name), href: one.href }))}`)}
      ${!ready ? loading() : html`
      ${session?.down ? problemLine(T.unreadLong, retry(profile.start)) : nothing}
      ${group("can", html`
        ${row({ key: "permisos", sign: "task", title: c.title, now: canNow(state) })}
        ${about.roles.length ? row({ key: "puestos", sign: "team", title: T.posts.title, now: T.posts.about }) : nothing}
        ${about.local ? nothing : !session || session.down ? row({ key: "plane", sign: "plane", title: T.plane.title, now: session ? T.unread : "" }) : row({ key: "plane", sign: "plane", title: T.plane.title, now: linked(state) ? T.plane.on(planeProjectCount(session)) : T.plane.off, late: !linked(state), does: !linked(state) && session.plane_connectable ? linkButton({ label: T.plane.connect, href: connectHref("/auth/plane/connect"), variant: "primary" }) : nothing })}`)}
      ${state.keys.kind === "off" && !canConnect(state) && !hasRecord(state) ? nothing : group("connected", html`
        ${canConnect(state) ? row({ key: "agente", sign: "agent", title: g.title, now: state.whatsapp?.action === "opt_in" ? g.asks : agentsNow(state) }) : nothing}
        ${hasRecord(state) ? row({ key: "registro", sign: "administration", title: D.own.title, now: recordNow(state) }) : nothing}
        ${state.keys.kind === "off" ? nothing : row({ key: "claves", sign: "vault", title: k.title, now: keysNow(state) })}`)}
      ${group("more", html`
        ${session?.login_propio === true && about.second ? row({ key: "segundo", sign: "vault", title: T.second.title, now: T.second.about, href: about.second }) : nothing}
        ${row({ key: "guardado", sign: "source", title: T.stored.title, now: storedNow(state) })}`)}
      ${free ? html`<p class="ok-profile-out"><button class="ok-btn" type="button" data-ok-logout>${T.out}</button></p>` : nothing}${source ? html`<p class="ok-profile-out">${source}</p>` : nothing}`}`;
  }
  // Where the door is open, or the company has the guides to connect one.
  const canConnect = ({ agents }) => Boolean(about.guides) || agents.kind !== "off";
  const agentsNow = (state) => ({ ready: () => g.now(state.agents.connected.length), loading: () => "", down: () => T.unread }[state.agents.kind]?.() ?? g.about);
  // What theirs did stays when it is closed. Whoever has never had one is not told that it did nothing.
  const actsIn = ({ lines = [], asked, changes }) => [...lines, ...(asked?.lines ?? []), ...(changes?.lines ?? [])], agentsIn = (reads) => actsIn(reads).map((one) => one.agent);
  const hasRecord = (state) => actsIn(state.agentReads).length > 0 || (state.agentReads.kind === "ready" ? state.agents.connected?.length > 0 || state.agents.ended?.length > 0 : state.agentReads.kind === "down" && canConnect(state));
  function recordNow({ agentReads }) {
    const last = Math.max(...actsIn(agentReads).map((one) => Date.parse(one.at)));
    return agentReads.kind === "down" ? T.unread : Number.isFinite(last) ? D.own.last(longMoment(new Date(last).toISOString())) : D.own.nothing;
  }
  const chosen = ({ profile: own }) => (storedOf(own.value) ?? []).filter((one) => one.values.length);
  const storedNow = (state) => (state.profile.kind === "ready" ? (chosen(state).length ? T.stored.some(chosen(state).length) : T.stored.nothing) : state.profile.kind === "down" ? T.unread : "");

  // ── What is open ──────────────────────────────────────────────────────────
  // Over its title, the group it is in: the page is already named in the way back and beside it.
  const GROUP = { menu: "look", puesto: "can", permisos: "can", puestos: "can", plane: "can", agente: "connected", registro: "connected", claves: "connected", guardado: "more" };
  const panel = ({ sign, title, does }, body) =>
    detailPanel({ section: "profile", kind: T.groups[GROUP[profile.state().open]], sign, title, actions: does, body, close: () => go(null) });
  const block = (title, body, id = title) => html`<section class="ok-block-of" aria-label=${id}><header><h3>${title}</h3></header>${body}</section>`;
  const wrong = (state, actions, texts, way = nothing) => (state.problem && actions.includes(state.problem.action) ? problemLine(texts[state.problem.kind] ?? texts.failed ?? texts.down, way) : nothing);
  const waits = html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`;

  // Tu menú: the order, and what is only in Todo. The order is saved when the person says so.
  function menuPart(state) {
    const own = state.menu;
    if (own.kind === "loading") return panel({ sign: "all", title: m.title }, waits);
    if (own.kind !== "ready") return panel({ sign: "all", title: m.title }, own.kind === "off" ? quiet(m.off) : html`<p class="ok-problem" role="alert"><span>${m.down.join(". ")}</span>${retry(profile.readMenu)}</p>`);
    const { on, off, changed } = orderOf(own.entries, own.order, own.saved), busy = Boolean(state.busy), from = m.sources[own.source === "builtin" && user()?.role ? "role" : own.source]?.(own.view.name);
    const step = (id, by, event) => { const { key } = event.currentTarget.dataset; profile.step(id, by); const next = place.querySelector(`[data-menu="${CSS.escape(id)}"] [data-key="${key}"]`); (next?.disabled ? next.parentElement.querySelector("button:not(:disabled)") : next)?.focus(); };
    const does = html`${button({ label: m.save, variant: "primary", disabled: !changed || busy, click: () => profile.saveMenu() })}${own.source === "chosen" ? button({ label: m.reset, disabled: busy, click: () => profile.useMenu(null, "") }) : nothing}`;
    return panel({ sign: "all", title: m.title, does }, html`
      ${wrong(state, ["menu", "reset", "use", "copy", "rename", "share", "unshare", "remove"], m.problems, state.problem?.kind === "conflict" ? html`<button type="button" @click=${() => profile.saveMenu({ over: own.now })}>${m.problems.over}</button>` : nothing)}
      ${from ? quiet(from) : nothing}
      ${own.mine && own.view.shared ? html`<p class="ok-note">${m.team}</p>` : nothing}
      <ol class="ok-order" aria-label=${m.order}>${repeat(on, (one) => one.id, (one, i) => html`
        ${i === IN_BAR ? html`<li class="ok-order-line" aria-hidden="true">${m.bar}</li>` : nothing}
        <li data-menu=${one.id}><b>${one.title}</b>${one.id === "home" ? quiet(m.fixed) : html`<span>
          <button type="button" class="ok-btn is-icon is-quiet is-up" data-key="up" aria-label=${m.up(one.title)} ?disabled=${i < 2} @click=${(event) => step(one.id, -1, event)}>${icon("down")}</button>
          <button type="button" class="ok-btn is-icon is-quiet" data-key="down" aria-label=${m.lower(one.title)} ?disabled=${i === on.length - 1} @click=${(event) => step(one.id, 1, event)}>${icon("down")}</button>
          <button type="button" class="ok-btn is-icon is-quiet" data-key="drop" aria-label=${m.drop(one.title)} @click=${() => profile.put(one.id, false)}>${icon("close")}</button></span>`}</li>`)}</ol>
      ${off.length ? block(m.rest, html`<ul class="ok-order">${repeat(off, (one) => one.id, (one) => html`<li><b>${one.title}</b><button type="button" class="ok-btn is-quiet" aria-label=${m.putOne(one.title)} @click=${() => profile.put(one.id, true)}>${icon("plus")}${m.put}</button></li>`)}</ul>`) : nothing}
      ${own.own.length || own.shared.length ? html`<details class="ok-more-of"><summary>${m.others} <span>${own.own.length + own.shared.length}</span></summary><ul class="ok-todos">
        ${[...own.own.map((view) => ({ view, mine: true })), ...own.shared.map((view) => ({ view, mine: false }))].map(({ view, mine }) => savedMenu(view, mine, own, busy))}</ul></details>` : nothing}`);
  }
  function savedMenu(view, mine, own, busy) {
    const used = own.view.id === view.id && own.source === "chosen", changes = mine || user()?.can_manage_roles === true;
    const items = [{ id: "copy", label: m.copy, run: () => profile.copyMenu(view) }, ...(changes ? [{ id: "rename", label: m.rename, run: () => rename(view) }, { id: "share", label: view.shared ? m.unshare : m.share, run: () => profile.changeMenu(view.shared ? "unshare" : "share", view, { shared: !view.shared }) }, { id: "remove", label: m.remove, run: () => remove(view) }] : [])];
    return html`<li><span><b>${view.name}</b><small>${[used ? m.inUse : null, mine ? (view.shared ? m.shared : null) : view.author ? m.by(view.author.name) : m.noAuthor, view.description].filter(Boolean).map((text) => html`<span>${text}</span>`)}</small></span>
      <span class="ok-pair">${used ? nothing : button({ label: m.use, disabled: busy, click: () => profile.useMenu(view.id, view.name) })}${list({ title: view.name, items, trigger: { label: m.actions(view.name), icon: "dots", only: true, variant: "quiet" } })}</span></li>`;
  }
  function rename(view) {
    let { name, description = "" } = view;
    ask({ title: m.rename, body: (close) => html`<form class="ok-fill" @submit=${(event) => { event.preventDefault(); if (!name.trim()) return; close(); profile.changeMenu("rename", view, { name: name.trim(), description: description.trim() }); }}><label><span>${m.name}</span><input type="text" maxlength="60" required .value=${name} @input=${(event) => { name = event.target.value; }}></label><label><span>${m.description}</span><textarea rows="2" maxlength="280" .value=${description} @input=${(event) => { description = event.target.value; }}></textarea></label>${askEnd(close, button({ label: m.save, type: "submit", variant: "primary" }))}</form>` });
  }
  const remove = (view) => ask({ title: m.removeAsk(view.name), text: m.removeText, body: (close) => askEnd(close, button({ label: m.remove, variant: "primary", click: () => { close(); profile.removeMenu(view); } })) });

  // Tu puesto: the one that is confirmed, and the one they ask for.
  function postPart(state) {
    if (state.profile.kind === "down") return panel({ sign: "profile", title: r.title }, problemLine(T.unreadLong, retry(profile.readProfile)));
    if (state.profile.kind === "loading" || !user()) return panel({ sign: "profile", title: r.title }, waits);
    const now = roleState(user(), state.profile.value);
    ui.post ??= { role: now.role ?? now.confirmed ?? "", department: now.department ?? "" };
    const mine = ui.post, same = mine.role === (now.role ?? now.confirmed ?? "") && mine.department === (now.department ?? "");
    const select = (name, options, key) => html`<label><span>${name}</span><span class="ok-select"><select @change=${(event) => { mine[key] = event.target.value; draw(); }}><option value="" .selected=${!mine[key]}>${r.empty}</option>${options.map(([id, text]) => html`<option value=${id} .selected=${id === mine[key]}>${text}</option>`)}</select></span></label>`;
    const form = html`<form class="ok-fill" @submit=${async (event) => { event.preventDefault(); if (await profile.askPost(mine, labelOf(ROLE_OPTIONS, mine.role) || r.none)) { ui.post = null; draw(); } }}>
        ${select(r.role, ROLE_OPTIONS, "role")}${select(r.department, DEPARTMENT_OPTIONS, "department")}
        <div>${button({ label: now.confirmed ? r.save : r.saveFirst, type: "submit", variant: "primary", disabled: same || state.busy === "post" })}</div>
      </form>`;
    return panel({ sign: "profile", title: r.title }, html`
      <p class="ok-panel-text">${now.confirmed ? r.now(roleName(now.confirmed)) : ""} ${now.pending ? asked(r.waits(labelOf(ROLE_OPTIONS, now.role))) : now.confirmed ? "" : asked(r.asks)}</p>
      ${wrong(state, ["post"], r)}
      ${now.confirmed ? html`<details class="ok-more-of" ?open=${now.pending}><summary>${r.other}</summary>${form}</details>` : form}
      ${quiet(`${r.note}${about.local ? "" : ` ${T.posts.plane}`}`)}`);
  }

  // «Qué puedes ver»: whom to ask, first; then the clients, and each place with what may be done in it.
  const names = (all, unnamed = 0) => { const said = [...all, ...(unnamed ? [c.unnamed(unnamed)] : [])]; return said.length <= 8 ? html`<p>${T.list(said)}.</p>` : html`<p>${said.slice(0, 6).join(", ")}…</p><details class="ok-more-of"><summary>${c.moreClients(said.length)}</summary><p>${T.list(said)}.</p></details>`; };
  function canPart(state) {
    const { can, clients } = state, { open, tools, missing } = places(state);
    // One that does not answer says so in its place; of several, one notice with one button.
    const down = [["clients", clients], ["can", can], ["tools", can.tools]].filter(([, one]) => one?.kind === "down").map(([id]) => c.parts[id]), several = down.length > 1;
    const line = (one) => html`<li><span><b>${one.href ? html`<a href=${one.href} target=${one.out ? "_blank" : nothing} rel=${one.out ? "noopener" : nothing}>${one.label}</a>` : one.label}</b>${one.text ?? one.about ? html`<small>${one.text ?? one.about}</small>` : nothing}
      ${one.clients ? html`<details class="ok-more-of"><summary>${c.which}</summary><p>${T.list([...one.clients.names, ...(one.clients.unnamed ? [c.unnamed(one.clients.unnamed)] : [])])}.</p></details>` : nothing}</span></li>`;
    return panel({ sign: "task", title: c.title }, html`
      <p class="ok-panel-text"><b>${c.ask}</b> ${owner && desk ? html`${c.askYou} <a href=${desk.href}>${desk.label}</a>.` : asked(c.askWho)}</p>
      ${several ? problemLine(c.silent(down), retry(profile.readCan)) : nothing}
      ${several && clients.kind === "down" ? nothing : block(clients.kind === "ready" && clients.items.length ? html`${clientsName} <span class="ok-quiet">${clients.items.length}</span>` : clientsName, clients.kind === "loading" ? waits : clients.kind === "down" ? problemLine(T.unreadLong, retry(profile.readCan)) : clients.items.length ? names(clients.items.map((one) => one.name)) : quiet(c.noClients), clientsName)}
      ${!open.length && (several || can.kind !== "down") ? nothing : block(c.open, html`${can.kind === "down" && !several ? problemLine(c.down, retry(profile.readCan)) : nothing}<ul class="ok-todos is-places">${open.map(line)}</ul>${can.kind === "loading" ? waits : nothing}`)}
      ${tools.length ? block(c.tools, html`<ul class="ok-todos is-places">${tools.map(line)}</ul>`) : can.tools?.kind === "down" && !several ? block(c.tools, problemLine(c.toolsDown, retry(profile.readCan))) : nothing}
      ${missing.length ? block(c.not, html`<p>${T.list(missing)}.</p>`) : nothing}`);
  }

  function planePart({ session }) {
    if (!session || session.down) return panel({ sign: "plane", title: T.plane.title }, session ? problemLine(T.unreadLong, retry(profile.start)) : waits);
    const p = T.plane, on = session.plane_connected === true, n = planeProjectCount(session), way = data.catalogue?.flatMap((own) => own.items).find((item) => item.id === "plane")?.href;
    const does = on ? (way ? linkButton({ label: p.open, href: way, out: true, variant: "primary" }) : nothing) : session.plane_connectable ? linkButton({ label: p.connect, href: connectHref("/auth/plane/connect"), variant: "primary" }) : nothing;
    return panel({ sign: "plane", title: on ? p.on(null) : p.off, does }, html`<p class="ok-panel-text">${on ? (n === null ? p.unknown : n ? p.ready(n) : asked(p.none)) : p.why}</p>${!on && !session.plane_connectable ? html`<p class="ok-panel-text">${asked(p.ask)}</p>` : nothing}`);
  }

  // «Claves de acceso»: one press makes one, and it is shown once.
  function keysPart(state) {
    const { keys, secret, busy, problem } = state, sign = "vault";
    if (keys.kind === "loading") return panel({ sign, title: k.title }, waits);
    if (keys.kind !== "ready") return panel({ sign, title: k.title }, keys.kind === "down" ? problemLine(T.unreadLong, retry(profile.readKeys)) : quiet(k.denied));
    const { active, old } = keysOf(keys.items), copy = async () => { ui.copied = await navigator.clipboard.writeText(secret).then(() => true, () => false); if (!ui.copied) getSelection().selectAllChildren(place.querySelector(".ok-secret code")); draw(); };
    const enter = problem?.kind === "again" ? html`<a class="ok-btn" href="/auth/oidc/login?reauth=1&next=${encodeURIComponent(location.pathname)}">${k.enter}</a>`
      : problem?.kind === "factor" && about.second ? html`<a class="ok-btn" href=${about.second}>${k.addFactor}</a>` : nothing;
    return panel({ sign, title: k.title, does: button({ label: k.create, variant: secret ? undefined : "primary", disabled: busy === "create", click: () => { ui.copied = false; profile.createKey(); } }) }, html`
      ${secret ? html`<section class="ok-secret" aria-label=${k.fresh}><b>${k.fresh}</b><code tabindex="0">${secret}</code><p>${k.once}</p>${button({ label: ui.copied ? k.copied : k.copy, variant: "primary", click: copy })}</section>` : html`<p class="ok-panel-text">${k.about}</p>`}
      ${wrong(state, ["create", "withdraw", "more"], k, enter)}
      ${active.length ? block(k.list, html`<ul class="ok-todos">${repeat(active, (one) => one.id, (one) => html`<li><span><b><code>${one.prefix}…</code></b><small><span>${k.until(untilOf(one.expires_at))}</span></small></span>${button({ label: k.withdraw, disabled: busy === "withdraw", click: () => profile.withdrawKey(one) })}</li>`)}</ul>`) : nothing}
      ${old.length || keys.next ? html`<details class="ok-more-of"><summary>${k.old} <span>${old.length}</span></summary><ul class="ok-panel-list">${old.map((one) => html`<li><code>${one.prefix}…</code> · ${one.revoked_at ? k.withdrawn : k.expired}</li>`)}</ul>${keys.next ? html`<button class="ok-older is-flush" type="button" @click=${() => profile.more("tokens")}>${k.more}</button>` : nothing}</details>` : nothing}
      ${keys.log.length ? html`<details class="ok-more-of"><summary>${k.log}</summary><ul class="ok-panel-list">${keys.log.map((one) => html`<li>${k.actions[one.action] ?? one.action}${one.capability ? ` · ${one.capability}` : ""}${one.status >= 400 ? ` · ${k.refused}` : ""} <span class="ok-quiet">${one.prefix}… · ${shortMoment(one.at)}</span></li>`)}</ul>${keys.logNext ? html`<button class="ok-older is-flush" type="button" @click=${() => profile.more("audit")}>${k.more}</button>` : nothing}</details>` : nothing}`);
  }

  /** What their agents have done. Whoever administers reads the same, and it says so. */
  function recordPart(state) {
    const l = D.own, { agentReads, agents } = state, known = [...(agents.connected ?? []), ...(agents.ended ?? [])], all = agentsIn(agentReads);
    const alike = twins(all, (id) => { const own = known.find((one) => one.id === id); return own ? when(own.since) : ""; });
    return panel({ sign: "agent", title: l.title }, html`${canConnect(state) ? nothing : html`<p class="ok-panel-text">${l.closed}</p>`}
      ${agentReads.kind === "loading" ? waits : agentReads.kind !== "ready" ? problemLine(l.down, retry(() => profile.readAgentReads())) : !all.length ? quiet(l.none)
        : record(agentReads, { own: { id: user()?.id, name: data.person?.name ?? "" }, apart: named(all), called: (agent) => W.agentName(quoted(agent.program), alike.get(agent.id)) })}`);
  }

  /** Connecting an agent, the ones there are and how each one is disconnected. It is said that one has ended only when the server has. */
  function doorPart({ agents, busy, problem }) {
    if (agents.kind === "loading") return waits;
    /** What one press could not give, by its name. It is said in its group and, if nothing of that group is offered any more, above. */
    const leftOf = ({ left, some }) => problemLine(some || left.length === 1 ? d.left(T.list(left.map((purpose) => `«${purpose}»`)), some) : d.leftAll);
    const inGroup = (one, { proposal, disabled }) => problem?.kind === "left" && problem.agent === one.id && problem.proposal === Boolean(proposal) && !disabled;
    const look = () => profile.readAgents(), wrong = problem?.kind === "left" ? leftOf(problem) : ["allowRead", "allowAll", "stopRead"].includes(problem?.action) ? problemLine(d.readFailed, retry(look)) : problem?.action === "end" ? problemLine(d[problem.kind](problem.title), problem.kind === "unknown" ? retry(look) : nothing) : nothing;
    if (agents.kind === "down") return wrong === nothing || problem.kind === "left" ? problemLine(d.down, retry(look)) : wrong;
    const { connected, ended, may, address } = agents, end = (one) => ask({ title: d.ask(one.program), text: d.askText, body: (close) => askEnd(close, button({ label: d.end, variant: "primary", click: () => { close(); profile.endAgent(one); } })) });
    // While it is being kept no button can be pressed, and the one that was loses the focus: it has it again.
    const press = (one, read) => async ({ currentTarget }) => { await profile.readAccess(one, read); if (currentTarget.isConnected && document.activeElement === document.body) currentTarget.focus({ preventScroll: true }); };
    /** The button of a group goes when nothing is left to give: who pressed it with a key goes on from the name of the group. */
    const pressAll = (one, reads) => async ({ currentTarget }) => {
      const group = currentTarget.closest(".ok-let");
      await profile.allowAll(one, reads);
      if (document.activeElement === document.body) (currentTarget.isConnected ? currentTarget : group.querySelector("h4"))?.focus({ preventScroll: true });
    };
    /** One permission: what it is for, in the words of its application, whether it is given, and its button. */
    const permit = (one, rows) => (read) => {
      const label = read.allowed ? d.stopRead : d.allowRead, note = lacksMail(read, one.reads) ? d.lacksMail : rows.length > 1 && apart(read) && !read.allowed && !read.disabled ? d.apart : null;
      // Among others that are given, one that is not says so. With none given there is nothing to tell apart.
      const says = [!read.allowed && rows.some((other) => other.allowed) && d.notGiven, note].filter(Boolean);
      return html`<li><span><b>${read.purpose}</b>${read.allowed ? html`<small class=${read.disabled ? nothing : "ok-let-on"}><span>${icon("check")}${d.allowed}</span></small>` : nothing}${says.length ? html`<small>${says.map((text) => html`<span>${text}</span>`)}</small>` : nothing}</span>
        <button type="button" class="ok-btn ${read.allowed ? "is-quiet" : ""}" aria-label=${label + " · " + read.purpose} ?disabled=${!!busy} @click=${press(one, read)}>${label}</button></li>`;
    };
    /** `give`: what one press gives of these, each one as with its own button. Whoever only hears the button hears what they are too. */
    const permits = (one, title, rows, note, give = []) => {
      if (!rows.length) return nothing;
      const name = d.allowAll(give.length);
      return html`<div class="ok-let" role="group" aria-label=${title}>
        <div class="ok-let-head"><h4 tabindex="-1">${title}</h4>${give.length ? html`<button type="button" class="ok-btn is-primary" aria-label=${name + " · " + title} aria-description=${give.map((read) => read.purpose).join(". ")} ?disabled=${!!busy} @click=${pressAll(one, give)}>${name}</button>` : nothing}</div>
        ${note ? html`<p class="ok-quiet">${note}</p>` : nothing}${inGroup(one, rows[0]) ? leftOf(problem) : nothing}<ul class="ok-todos">${rows.map(permit(one, rows))}</ul></div>`;
    };
    /** What reads apart from what prepares a change, and first what the company has turned off. Of several agents, only the first one has it unfolded. */
    const lets = (one, i) => {
      if (!one.reads) return nothing;
      const off = [...new Set(one.reads.map((read) => read.disabled).filter(Boolean))], on = one.reads.filter((read) => !read.disabled), given = one.reads.filter((read) => read.allowed).length;
      // What goes apart is the last one, out of what the button of its group has under it.
      const toRead = on.filter((read) => !read.proposal).sort((a, b) => apart(a) - apart(b)), toPrepare = on.filter((read) => read.proposal);
      const all = html`<div class="ok-lets">${off.map((name) => permits(one, d.programOff(name), one.reads.filter((read) => read.disabled === name)))}
        ${permits(one, d.toRead, toRead, d.stays, missing(toRead))}${permits(one, d.toPrepare, toPrepare, d.proposalNote, missing(toPrepare))}</div>`;
      return html`<p><b>${d.given(given, one.reads.length)}</b>${given || i ? nothing : ` ${d.giveOne}`}</p>${i ? html`<details class="ok-more-of"><summary>${d.permits}</summary>${all}</details>` : all}`;
    };
    const line = (one, i) => html`<li data-key=${one.id}><span><b>${one.program}</b><small><span>${d.since(when(one.since))}</span><span>${one.used === null ? d.never : d.used(when(one.used))}</span></small><small><span>${one.goesTo ? d.from(one.goesTo) : d.device}</span>${one.verified ? nothing : html`<span>${d.unverified}</span>`}</small></span>
      <button type="button" class="ok-btn" aria-label=${d.endOf(one.program, when(one.since))} ?disabled=${busy === "end"} @click=${() => end(one)}>${d.end}</button>
      <p>${mayDo(one, may)}</p>${lets(one, i)}</li>`;
    const first = connected.slice(0, 5), rest = connected.slice(5);
    return html`${connected.some((one) => one.reads?.some((read) => inGroup(one, read))) ? nothing : wrong}
      ${connected.length ? block(d.list, html`<ul class="ok-todos is-agents">${repeat(first, (one) => one.id, line)}</ul>${rest.length ? html`<details class="ok-more-of"><summary>${d.more(rest.length)}</summary><ul class="ok-todos is-agents">${repeat(rest, (one) => one.id, (one) => line(one, 1))}</ul></details>` : nothing}${connected.some((one) => one.reads) ? quiet(d.readNote) : nothing}${connected.some((one) => !one.verified) ? quiet(d.unverifiedNote) : nothing}`) : nothing}
      ${!may ? html`<p class="ok-note">${owner && desk ? html`${d.deniedYou} <a href=${desk.href}>${desk.label}</a>.` : asked(d.denied)}</p>` : connected.length ? html`<details class="ok-more-of"><summary>${d.another}</summary>${connectPart(address, problem)}</details>` : block(d.connect, connectPart(address, problem))}
      ${ended.length ? html`<details class="ok-more-of"><summary>${d.ended} <span>${ended.length}</span></summary><ul class="ok-panel-list">${ended.map((one) => html`<li>${one.program} <span class="ok-quiet">${[d.endedBy[one.by] ?? d.endedOther, one.ended !== null && when(one.ended)].filter(Boolean).join(", ")}</span></li>`)}</ul></details>` : nothing}`;
  }
  function connectPart(address, problem) {
    const [label, lineOf] = LINES[ui.program];
    const copy = async (event) => { const code = event.target.closest(".ok-secret").querySelector("code"); ui.copied = await navigator.clipboard.writeText(code.textContent).then(() => true, () => false); if (!ui.copied) getSelection()?.selectAllChildren(code); draw(); };
    return html`<div class="ok-connect"><div class="ok-modes" role="group" aria-label=${d.which}>${Object.entries(LINES).map(([id, [text]]) => html`<button type="button" aria-pressed=${String(id === ui.program)} @click=${() => { Object.assign(ui, { program: id, copied: false }); draw(); }}>${text}</button>`)}</div>
      <ol><li>${d.paste(label)}<div class="ok-secret"><code tabindex="0">${lineOf(serverName(about.company), address)}</code>${button({ label: ui.copied ? d.copied : d.copy, click: copy })}</div></li>${d.steps.map((text) => html`<li>${text}</li>`)}</ol>
      ${button({ label: d.check, click: () => profile.readAgents({ asked: true }) })}<p role="status" class="ok-quiet">${problem?.action === "look" ? d.notYet : nothing}</p></div>`;
  }
  // Tu agente: the ones connected, how one is connected, what is installed for the role, and the one of WhatsApp.
  function agentPart(state) {
    const { whatsapp, busy } = state, own = about.plugins?.roles[user()?.role] ?? { install: [], pending: [] };
    return panel({ sign: "agent", title: g.title }, html`${state.agents.connected?.length ? nothing : html`<p class="ok-panel-text">${state.agents.kind === "off" ? `${g.about}. ${g.text}` : d.text}</p>`}
      ${state.agents.kind === "off" ? nothing : doorPart(state)}
      ${wrong(state, ["opt_in", "revoke"], g)}
      ${!whatsapp ? nothing : block(g.whatsapp, html`<ul class="ok-todos"><li><span><b>${g.number(whatsapp.lastFour)}</b><small>${g.reads}</small></span>${button({ label: whatsapp.action === "opt_in" ? g.accept : g.revoke, variant: whatsapp.action === "opt_in" ? "primary" : undefined, disabled: busy === whatsapp.action, click: () => profile.whatsapp(whatsapp) })}</li></ul>`)}
      ${!about.guides ? nothing : block(g.connect, html`<ul class="ok-todos is-places">${about.guides.map((one) => html`<li><span><b><a href=${one.href}>${one.title}</a></b><small>${one.text}</small></span></li>`)}</ul>`)}
      ${own.install.length || own.pending.length ? block(g.plugins, html`${own.install.length ? html`<p>${T.list(own.install)}. <a href=${about.plugins.href} target="_blank" rel="noopener">${g.how}</a></p>${user()?.role === "studio" ? quiet(g.studio) : nothing}` : nothing}${own.pending.length ? quiet(`${g.soon}: ${T.list(own.pending)}.`) : nothing}`) : nothing}`);
  }

  function postsPart() {
    const p = T.posts, id = ui.role ?? user()?.role ?? about.roles[0].id, one = about.roles.find((role) => role.id === id) ?? about.roles[0];
    // Who administers prepares what each role needs, also outside OikSys.
    const { install = [], pending = [] } = (desk && about.plugins?.roles[one.id]) || {};
    const menuOf = roleMenu(one.menu, data.catalogue, W.titles.clients);
    return panel({ sign: "team", title: p.title }, html`
      <div class="ok-fill"><label><span>${p.pick}</span><span class="ok-select"><select @change=${(event) => { ui.role = event.target.value; draw(); }}>${about.roles.map((role) => html`<option value=${role.id} .selected=${role.id === one.id}>${role.label}</option>`)}</select></span></label></div>
      <dl class="ok-about">
        ${menuOf.length ? html`<div><dt>${p.menu}</dt><dd>${T.list(menuOf)}</dd></div>` : nothing}
        ${one.full.length ? html`<div><dt>${p.opens}</dt><dd>${T.list(one.full)}</dd></div>` : nothing}
        ${one.partial.length ? html`<div><dt>${p.part}</dt><dd>${one.partial.map(([name, part]) => html`<p>${name}${part ? html`<small>${part}</small>` : nothing}</p>`)}</dd></div>` : nothing}
        ${one.none.length ? html`<div><dt>${p.not}</dt><dd>${T.list(one.none)}</dd></div>` : nothing}
        ${install.length || pending.length ? html`<div><dt>${p.plugins}</dt><dd>${install.length ? T.list(install) : ""}${pending.length ? html`<small>${g.soon}: ${T.list(pending)}</small>` : nothing}</dd></div>` : nothing}
      </dl>${quiet(`${p.note}${about.local ? "" : ` ${p.plane}`}`)}`);
  }

  function storedPart(state) {
    const s = T.stored, sign = "source";
    if (state.profile.kind !== "ready") return panel({ sign, title: s.title }, state.profile.kind === "down" ? problemLine(T.unreadLong, retry(profile.readProfile)) : waits);
    const rows = chosen(state), forget = () => ask({ title: s.ask, text: s.text, body: (close) => askEnd(close, button({ label: s.remove, variant: "primary", click: () => { close(); ui.post = null; profile.forget(); } })) });
    if (!state.profile.value) return panel({ sign, title: s.title }, quiet(s.none));
    return panel({ sign, title: s.title, does: button({ label: s.remove, disabled: state.busy === "forget", click: forget }) }, html`${wrong(state, ["forget"], s)}<p class="ok-panel-text">${s.about}</p>${rows.length ? html`<dl class="ok-about">${rows.map((one) => html`<div><dt>${s.rows[one.id]}</dt><dd>${T.list(one.values)}</dd></div>`)}</dl>` : nothing}`);
  }

  const parts = { menu: menuPart, puesto: postPart, permisos: canPart, plane: planePart, claves: keysPart, agente: agentPart, registro: recordPart, puestos: postsPart, guardado: storedPart };
  // An address of something this company does not have: it says so, with the way back.
  const has = (open, state) => (open === "plane" ? !about.local : open === "claves" ? state.keys.kind !== "off" : open === "agente" ? canConnect(state) : open === "registro" ? hasRecord(state) || ["loading", "down"].includes(state.agentReads.kind) : open === "puestos" ? about.roles.length > 0 : true);
  /** The permissions of a press, by their names. Of more than three, how many and of which group: the rows are there to read them. */
  const whichOf = (reads) => (reads.length > 3 ? d.those(reads.length, reads[0].proposal ? d.toPrepare : d.toRead) : T.list(reads.map((read) => `«${read.purpose}»`)));
  const did = { menu: m.saved, ...m.did, post: r.did, forget: T.stored.did, create: k.did.create, withdraw: k.did.withdraw, ...g.did, ...d.did };

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    const state = profile.state(), { open, done, focus } = state, opens = open !== seen.open;
    if (opens) Object.assign(ui, { post: null, role: null, copied: false });
    render(html`<div class="ok-split is-profile" ?data-side=${Boolean(open)} ?data-record=${open === "registro"} ?data-held=${Boolean(state.busy || state.problem)}>
      <section class="ok-list-area" aria-label=${T.title} aria-busy=${state.ready ? nothing : "true"} @keydown=${walk}>${area(state)}</section>
      ${keyed(open, !open ? nothing : has(open, state) ? parts[open](state) : html`<article class="ok-panel">${empty(T.unknown, button({ label: W.close, click: () => go(null) }))}</article>`)}
      ${doneLine({ done, name: done && (done.action === "post" && postOf(user(), state.profile).kind !== "waiting" ? r.kept : did[done.action]), undo: null, dismiss: profile.dismiss, more: done?.reads ? whichOf(done.reads) : "" })}
    </div>`, place);
    if (opens && open) place.querySelector(".ok-panel-title")?.focus({ preventScroll: true });
    if (focus && focus !== seen.focus && !open) focusRow(focus.key);
    Object.assign(seen, { open, focus });
  }
  profile.subscribe(draw);
  onNarrow(draw);
  document.addEventListener("oiksys:theme", draw);
  draw();
  return { draw };
}
