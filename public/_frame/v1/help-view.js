// OikSys frame v1 · Ayuda, drawn with lit-html: the list on the left and what is open beside it, as in Inicio and
// Clientes. What is read and remembered is in help-state.js, and what each thing means, in help-model.js. The problems that the
// portal keeps are drawn by problems-view.js; the ones here are those of the module Incidencias.
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import W from "./es-work.js";
import T from "./es-help.js";
import { blocks, accessOf, authorIn, canRead, inbox, nameOf } from "./issues-model.js";
import { addressOf, byMonth, groupOf, having, keyOf, kindName, MAP, matching, problemAt, VIEWS } from "./help-model.js";
import { agentFace, face } from "./faces.js";
import { problemViews } from "./problems-view.js";
import { problemText } from "./work-actions.js";
import { longDay, longMoment, shortDay, shortMoment } from "./work-dates.js";
import { ask, askEnd, button, detailPanel, detailRow, doneLine, empty, focusRow, heights, icon, isStacked, linkButton, loading, onNarrow, problemLine, walk } from "./work-controls.js";

const p = T.problems, a = T.admin, f = T.form;
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
const text = (one) => (one.type === "code" ? html`<pre><code>${one.text}</code></pre>` : one.type === "ol" ? html`<ol>${one.items.map((item) => html`<li>${item}</li>`)}</ol>` : one.type === "ul" ? html`<ul>${one.items.map((item) => html`<li>${item}</li>`)}</ul>` : one.type === "h" ? html`<h4>${one.text}</h4>` : html`<p>${one.text}</p>`);

/** @param {Element} place  @param {{ help: object, problems: object | null, portraits: ReturnType<typeof import("./people.js").createPeople>, about: object, news: object[], data: object, guides: () => object[], who: () => string | null, reach: () => string[] | null, tell: (title?: string) => void, pages: object }} o */
export function mountHelp(place, { help, problems, portraits, about, news, data, guides, who, reach, tell, check, pages }) {
  const seen = { open: null, focus: null, problem: null }, ui = { grant: null, film: null, who: "", map: null }, height = heights(isStacked);
  const contact = document.querySelector("[data-ok-help-contact]");
  let question = null, adding = null, unanswered = "";
  const portrait = (person) => person?.name ? face(portraits.of(person)) : nothing;
  // The list of administrators only gives names, so nobody is identified by matching a name to a photo.
  const recipient = () => {
    const names = reach();
    return names?.length === 1 ? face({ name: names[0] }, "l") : nothing;
  };
  const go = (change, how) => help.go(change, how), nowhere = { abrir: null };
  const at = (change) => addressOf(location.search, change) || location.pathname;
  const pageOf = (to) => { const [name, query] = to.split("?"); return /^(\/|https?:)/.test(to) ? to : pages[name] + (query ? "?" + query : ""); };
  const ref = (item) => `${help.nameOf(item.repo)} #${item.number}`;
  /** What went wrong, and what the module itself says of it. */
  const why = (problem) => { const said = problem.unread ? (problem.mine ? a.mineUnread : a.unread) : problem.mine ? a.mine : problem.action === "person" && problem.kind === "changed" ? a.changed : [problemText(problem), problem.said].filter(Boolean).join(" "); return problem.earlier ? a.ofEarlier(said) : said; };
  const again = (click) => html`<button type="button" @click=${click}>${W.retry}</button>`;
  const notDone = (problem) => problemLine(why(problem), problem.unread ? again(() => help.loadAdmin()) : nothing);
  const whom = (sentence) => sentence.replace("{who}", () => who() ?? p.anyone), denied = () => empty(who() === null ? [p.denied[0]] : p.denied.map(whom));
  // Who administers the problems lets themselves tell them, and an owner who is alone has nobody to ask: nobody is sent to
  // ask themselves.
  const access = (said) => [said, help.state().me?.admin ? p.give.own : who() === null ? "" : whom(p.give.ask)].filter(Boolean).join(" ");
  /** Whether this person may tell one. `null` until the module has said it. */
  const able = () => { if (problems) return problems.mayTell(); const { me, list } = help.state(); return list.kind === "denied" ? false : me && me.createRepos.length > 0; };

  // ── The list ──────────────────────────────────────────────────────────────
  function row({ key, context = [], ...rest }) {
    const open = help.state().open === key;
    return detailRow({ ...rest, key, open, href: at({ abrir: key }), context: context.filter(Boolean).join(" · "), toggle: () => go({ abrir: open ? null : key }) });
  }
  const group = (id, name, n, rows, about_ = "", find = nothing) => html`<section aria-labelledby="ok-g-${id}"><h2 class="ok-group" id="ok-g-${id}">${name}${n ? html` <span>${n}</span>` : nothing}</h2>${about_ ? html`<p class="ok-list-note">${about_}</p>` : nothing}${find}<ul class="ok-rows">${rows}</ul></section>`;
  /** `?tipo=` comes from an address of before: it is kept, and it says so with the way back to everything. */
  const only = (name) => (!name ? nothing : html`<p class="ok-list-note is-only">${T.only(name)} <button type="button" @click=${() => go({ tipo: null })}>${T.all}</button></p>`);

  const field = (name, value, change, hint = name) => html`<p class="ok-filter"><label>${icon("search")}<span class="ok-sr">${name}</span><input type="search" .value=${value} maxlength="80" placeholder=${hint} autocomplete="off" spellcheck="false" enterkeyhint="search" @input=${(event) => change(event.target.value)}></label></p>`;
  // Some answers wait for the session to say that they are for this person: until it has, nobody is told that the list is
  // whole, that there is nothing with those words or that one is gone. `null`: it could not be read.
  const waits = () => about.asked !== true && about.asked !== null;
  // The server writes the page without the tools when they take long (`partial`): then nobody knows of the answer about them.
  const noTools = data.partial?.includes("tools") === true, ofTools = (id) => [T.answers[id][4]?.when ?? []].flat().includes("tool");
  const unread = (id) => about.asked !== true || (noTools && (!id || ofTools(id)));
  const unasked = () => empty(T.unasked, button({ label: W.retry, click: noTools ? () => location.reload() : check }));
  const byAddress = (value) => go({ buscar: value }, { replace: true });
  function guidesList({ filter, kind, without }) {
    const all = guides(), name = kindName(kind, all, []), left = matching(all, filter, name ? kind : null), map = about.connections && having([T.connections], filter, (said) => said.join(" ")).length > 0, may = able();
    if (!left.length && !map && !unread() && may) unanswered = filter;
    return html`${field(T.filter, filter, byAddress, T.examples)}
      ${without ? html`<p class="ok-list-note" role="status">${T.news.none}</p>` : nothing}
      ${only(name)}
      ${left.length ? html`<div class="ok-help-groups">${left.map((one) => group(one.id, one.name, 0, repeat(one.items, (guide) => guide.id, (guide) => row({ key: guide.id, sign: "guides", title: guide.title, context: [guide.about], when: guide.video ? clock(guide.video.seconds) : "" }))))}</div>` : nothing}
      ${left.length || map ? nothing : waits() ? loading() : unread() ? unasked() : empty([T.noMatch, may ? T.noMatchAbout : T.noMatchAsk], may ? button({ label: T.tell, variant: "primary", click: () => tell(filter) }) : nothing)}
      ${map ? html`<div class="ok-help-map">${inPage(MAP, html`${icon("connections")}<span><b>${T.connections[0]}</b><small>${T.connections[1]}</small></span>`)}</div>` : nothing}`;
  }
  const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  /** What went wrong beside what was pressed. With something open, its own page says it. */
  const wrong = (action, is) => { const { open, problem } = help.state(); return !open && problem?.action === action && is(problem.of) ? notDone(problem) : nothing; };
  function problemsList({ list, me, admin, adminDown, team, busy }) {
    if (list.kind === "loading") return loading();
    if (list.kind === "denied") return denied();
    if (list.kind === "down") return empty(p.down, button({ label: W.retry, click: () => help.load() }));
    // Until the administration is read, nobody knows whether something waits to be shared: that there is nothing is not said yet.
    const unread = me.admin && !admin, waiting = admin ? inbox(admin) : [], titleOf = (item) => list.items.find((one) => keyOf(one) === keyOf(item))?.title;
    // What waits to be shared is above: it is not said twice.
    const by = (state) => list.items.filter((item) => groupOf(item.state) === state && !waiting.some((one) => keyOf(one) === keyOf(item)));
    const some = (n) => (list.next != null ? T.least(n) : n);
    const problem = (item) => row({ key: keyOf(item), sign: "issues", title: item.title, context: [groupOf(item.state) === "other" ? p.states[item.state] : null, me.admin ? ref(item) : null], when: shortMoment(item.updatedAt) });
    return html`
      ${me.createRepos.length ? nothing : html`<p class="ok-list-note">${access(p.readOnly)}</p>`}
      ${list.part ? html`<p class="ok-list-note is-only" role="status">${p.part} ${again(() => help.load())}</p>` : nothing}
      ${waiting.length ? group("share", a.share, waiting.length, repeat(waiting, keyOf, (item) => row({ key: keyOf(item), sign: "later", title: titleOf(item) ?? ref(item), context: [nameOf(item.actor, admin, team ?? []), titleOf(item) ? ref(item) : null], when: shortMoment(item.at),
        problem: wrong("share", (one) => keyOf(one) === keyOf(item)), does: button({ label: a.shareShort, disabled: busy === "share", click: () => help.share(item.actor, item, nameOf(item.actor, admin, team ?? [])) }) })), a.shareAbout) : nothing}
      ${Object.keys(p.groups).map((state) => { const items = by(state); return items.length ? group(state, p.groups[state], some(items.length), repeat(items, keyOf, problem)) : nothing; })}
      ${list.unread ? empty(p.down, button({ label: W.retry, click: () => help.load() })) : list.items.length || waiting.length ? nothing : unread ? (adminDown ? nothing : loading()) : empty(!me.admin ? p.noneShared : admin?.activity.some((entry) => entry.action === "issue.created") ? p.noneLeft : p.noneAdmin)}
      ${list.next != null ? html`<button class="ok-older" type="button" @click=${help.more}>${p.more}</button>` : nothing}
      ${adminDown ? html`<p class="ok-list-note is-only" role="status">${a.down} ${again(help.loadAdmin)}</p>` : nothing}
      ${admin?.repositories?.length ? people(admin, busy) : nothing}`;
  }
  // The people that fit on a screen are found with the eyes.
  const FEW = 8;
  // Who administers the problems: who may tell and read them, what was left without an account, and what happened.
  const could = (one) => [one.createRepos?.length ? a.could(one.createRepos.map(help.nameOf).join(", ")) : null, one.grants?.length ? a.didRead(one.grants.map(ref).join(", ")) : null].filter(Boolean).join(" · ") || a.access.none;
  const can = (user) => { const kind = accessOf(user); return kind === "create" ? a.access.create(user.createRepos.map(help.nameOf).join(", ")) : a.access[kind]; };
  const people = (admin, busy) => html`
    ${group("people", a.people, 0, html`${repeat(having(admin.users, ui.who, (user) => user.label), (user) => user.id, (user) => row({ key: `persona-${user.id}`, sign: "profile", title: user.label, context: [can(user), a.reads(user.grants.length)] }))}
      <li class="ok-row is-plain"><button class="ok-older" type="button" @click=${addPerson}>${a.add}</button></li>`, "", admin.users.length > FEW || ui.who ? html`${field(a.filter, ui.who, (value) => { ui.who = value; draw(); })}${having(admin.users, ui.who, (user) => user.label).length ? nothing : html`<p class="ok-list-note" role="status">${a.noMatch}</p>`}` : nothing)}
    ${admin.pending.length ? group("pending", a.pending, admin.pending.length, admin.pending.map((one) => html`<li class="ok-row is-plain"><span class="ok-row-source">${icon("profile")}</span><span class="ok-row-main"><b>${one.email}</b><span class="ok-row-context"><span>${a.pendingWhy[one.motivo] ?? a.pendingOther} · ${could(one)}</span></span></span><span class="ok-row-do">${button({ label: a.drop, disabled: busy === "drop", click: () => help.drop(one.email) })}</span>${wrong("drop", ({ email }) => email === one.email)}</li>`), a.pendingAbout) : nothing}
    ${group("activity", a.activity, 0, row({ key: "actividad", sign: "later", title: a.activity, context: [admin.activity[0] ? happened(admin.activity[0], admin) : ""] }))}`;
  function happened(one, admin) {
    const name = (id) => nameOf(id, admin, help.state().team ?? []), did = Object.hasOwn(a.actions, one.action) ? a.actions[one.action](name(one.actor), one.action === "pending.dropped" ? one.target : name(one.target)) : `${name(one.actor)}: ${one.action}`;
    return one.repo ? `${did} · ${one.number ? ref(one) : help.nameOf(one.repo)}` : did;
  }
  // With news of one application only, there is nothing to look for.
  const kinds = new Set(news.map((item) => item.app)).size, saidOf = (item) => `${item.title} ${item.name ?? T.news.house}`;
  const newsList = ({ kind, filter }) => { const name = kindName(kind, [], news), left = byMonth(having(news, filter, saidOf), name ? kind : null); return html`${kinds > 1 || filter ? field(T.news.filter, filter, byAddress) : nothing}${only(name)}${left.length ? nothing : empty(T.news.noMatch)}${left.map((month) => group(month.key, month.name, 0, repeat(month.items, (item) => item.id, (item) => row({ key: item.id, sign: item.app ? "news" : "notice", title: item.title, context: [item.name ?? T.news.house], when: shortDay(item.date.slice(0, 10)) }))))}`; };

  // ── What is open ──────────────────────────────────────────────────────────
  const panel = ({ kind, sign, title, does }, body) =>
    detailPanel({ section: "help", kind, sign, title, actions: does, body, close: () => go(nowhere) });
  const waiting = () => html`<article class="ok-panel" aria-busy="true">${loading()}</article>`;
  const missing = (said, more = nothing) => html`<article class="ok-panel">${empty(said, html`${more}${button({ label: T.all, click: () => go(nowhere) })}`)}</article>`;

  /** A link to something else of Ayuda: it opens here, and in another tab as any link. */
  const inPage = (key, name) => html`<a href=${at({ abrir: key })} @click=${(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return; event.preventDefault(); go({ abrir: key }); }}>${name}</a>`;
  const TOLD = ["problema", "pedir"];
  /** «Cómo se conecta»: the build wrote it in the page. While it is open it is the same nodes: whoever reads it keeps their place. */
  const mapPage = () => panel({ kind: T.title, sign: "connections", title: T.connections[0] }, html`<div class="ok-net-all">${ui.map ??= document.importNode(document.querySelector("template[data-ok-connections]").content, true)}</div>`);
  function guidePage(id) {
    if (id === MAP && about.connections) return mapPage();
    const groups = guides(), own = groups.find((one) => one.items.some((guide) => guide.id === id)), guide = own?.items.find((one) => one.id === id);
    if (!guide && Object.hasOwn(T.answers, id) && unread(id)) return waits() ? waiting() : html`<article class="ok-panel">${unasked()}</article>`;
    if (!guide) return missing(T.unknown);
    if (ui.film?.id !== id) ui.film = { id, part: null, down: false };
    const { video } = guide, film = ui.film;
    // The part that is being played, marked among the others.
    const playing = ({ target }) => { const part = video.chapters.findLast(({ at }) => at <= target.currentTime) ?? null; if (part !== film.part) { film.part = part; draw(); } };
    const seek = (event, to) => { const own = event.target.closest(".ok-panel").querySelector("video"); if (own.readyState >= 1) own.currentTime = to; else own.addEventListener("loadedmetadata", () => { own.currentTime = to; }, { once: true }); own.play().catch(() => {}); };
    const does = html`${guide.open ? linkButton({ label: guide.open[0], href: pageOf(guide.open[1]), out: guide.open[2] === true, variant: "primary" }) : nothing}${guide.href ? linkButton({ label: T.whole, href: guide.href, variant: guide.open ? undefined : "primary" }) : nothing}${id === "problema" && able() ? button({ label: T.tell, variant: "primary", click: () => tell() }) : nothing}${id === "pedir" && able() ? button({ label: T.toolForm.open, variant: "primary", click: () => tell("", "tool") }) : nothing}`;
    // Whoever may not tell a problem is told so, and not how: the button it begins with is not there.
    // The last points of the guide to the bar carry the marks it explains. Earlier points vary by company.
    const marks = T.answers[id]?.[4]?.marks?.(about.wide) ?? [];
    const list = guide.steps.map((step, index) => {
      const mark = marks[index - (guide.steps.length - marks.length)];
      return html`<li>${mark ? html`<span class="ok-step-mark">${mark === "agent" ? agentFace(data.person) : mark === "person" ? face(data.person) : icon(mark)}</span>` : nothing}<span>${id === "baja" && index === guide.steps.length - 1 && about.departure ? about.departure + " " : nothing}${step}</span></li>`;
    });
    const barred = TOLD.includes(id) && able() === false;
    return panel({ kind: own.name, sign: "guides", title: guide.title, does: guide.open || guide.href || TOLD.includes(id) ? does : nothing }, html`
      <p class="ok-panel-text">${guide.about}.</p>
      ${barred ? quiet(access(p.mayNot)) : nothing}
      ${barred || !list.length ? nothing : guide.points ? html`<ul class="ok-steps is-points">${list}</ul>` : html`<ol class="ok-steps">${list}</ol>`}
      ${video ? html`<figure class="ok-film"><video controls playsinline preload="none" @error=${() => { film.down = true; draw(); }} @timeupdate=${playing} poster="${video.src}.webp" src="${video.src}.mp4" aria-label=${guide.title}><track kind="captions" srclang="es" label=${T.captions} src="${video.src}.vtt" ?default=${!video.burned}></video>
        ${film.down ? problemLine(T.videoDown, again((event) => { const own = event.target.closest(".ok-film").querySelector("video"); film.down = false; draw(); own.load(); own.play().catch(() => {}); })) : nothing}
        ${guide.old ? html`<figcaption>${T.old} ${inPage("sitios", T.oldNow)}</figcaption>` : nothing}
        ${video.chapters.length ? html`<ol class="ok-parts" aria-label=${T.chapters}>${video.chapters.map((part) => html`<li><button type="button" aria-current=${part === film.part ? "true" : nothing} @click=${(event) => seek(event, part.at)}><span>${clock(Math.round(part.at))}</span>${part.title}</button></li>`)}</ol>` : nothing}</figure>` : nothing}`);
  }
  function newsPage(id) {
    const item = news.find((one) => one.id === id), body = item && document.querySelector(`template[data-ok-news="${CSS.escape(id)}"]`);
    return !item ? missing(T.news.unknown) : panel({ kind: item.name ?? T.news.house, sign: item.app ? "news" : "notice", title: item.title }, html`<p class="ok-quiet ok-said-when">${longDay(item.date.slice(0, 10))}</p>${body ? keyed(id, html`<div class="ok-prose ok-help-text">${document.importNode(body.content, true)}</div>`) : nothing}`);
  }
  function problemPage(key) {
    const { item, admin, team, busy, problem, list } = help.state(), known = { ...list.items.find((one) => keyOf(one) === key), ...(item?.key === key && item.kind === "ready" ? item : {}) }, own = problemAt(key);
    if (!own || item?.kind === "gone") return missing(p.unknown);
    if (item?.kind === "down") return panel({ kind: known.title ? ref(own) : T.views.problems, sign: "issues", title: known.title ?? ref(own) }, problemLine(p.unread, html`<button type="button" @click=${help.openItem}>${W.retry}</button>`));
    const author = authorIn(admin, known), shareWith = author && !author.grants.some((one) => keyOf(one) === key) ? author : null;
    const does = shareWith ? button({ label: a.shareWith(author.label), variant: "primary", disabled: busy === "share", click: () => help.share(author.id, own, author.label) }) : nothing;
    const said = known.text === undefined ? null : blocks(known.text), mine = known.authorId && known.authorId === data.person?.id;
    return panel({ kind: ref(own), sign: "issues", title: known.title ?? "\u00a0", does }, html`
      <p class="ok-quiet">${known.state ? html`<b class="ok-state-word" data-state=${known.state}>${p.states[known.state] ?? p.states.unavailable}</b>` : nothing}${[mine ? p.mine : known.author ? p.by(known.author) : null, known.updatedAt ? p.updated(longMoment(known.updatedAt)) : null].filter(Boolean).map((one) => html`<span>${one}</span>`)}</p>
      ${problem?.action === "share" ? notDone(problem) : nothing}
      ${said === null ? html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>` : said.length ? html`<div class="ok-prose ok-help-text">${said.map(text)}</div>` : quiet(p.noText)}`);
  }
  // What a person may tell and read.
  function personPage(id) {
    const { admin, adminDown, busy, problem } = help.state(), user = help.userOf(id);
    if (!user) return missing(a.unknown);
    if (ui.grant?.id !== id) ui.grant = { id, repo: admin.repositories[0], number: "", said: "" };
    const give = ui.grant, save = (event) => { event.preventDefault(); help.allow(id); };
    const asked = () => ({ repo: give.repo, number: Number(give.number) });
    const check = async () => { if (!give.number) { give.said = a.grantMissing; return draw(); } give.said = await help.peek(asked()) ?? p.unread; draw(); };
    const grant = async (event) => { event.preventDefault(); if (!give.number) { give.said = a.grantMissing; return draw(); } if (await help.grant(id, asked(), true)) Object.assign(give, { number: "", said: "" }); draw(); };
    return panel({ kind: a.person, sign: "profile", title: user.label }, html`
      ${problem ? notDone(problem) : nothing}
      ${adminDown && !problem?.unread ? problemLine(a.down, again(() => help.loadAdmin())) : nothing}
      <form class="ok-fill" @submit=${save}>
        <label class="ok-pick"><input type="checkbox" .checked=${help.ticked(id)} @change=${(event) => help.pick(id, event.target.checked)}><span>${a.active}</span></label>
        <fieldset><legend>${a.repos}</legend>${admin.repositories.map((repo) => html`<label class="ok-pick"><input type="checkbox" .checked=${help.ticked(id, repo)} @change=${(event) => help.pick(id, event.target.checked, repo)}><span>${help.nameOf(repo)}</span></label>`)}</fieldset>
        <div>${button({ label: a.save, type: "submit", variant: "primary", disabled: busy === "person" })}</div>
      </form>
      <section class="ok-block-of"><header><h3>${a.readsTitle}</h3></header>
        ${user.grants.length ? html`<ul class="ok-todos">${user.grants.map((item) => html`<li><span><b>${ref(item)}</b></span><button class="ok-btn" type="button" aria-label=${a.revokeOne(ref(item))} ?disabled=${busy === "revoke"} @click=${() => help.grant(id, item, false)}>${a.revoke}</button></li>`)}</ul>` : quiet(a.noReads)}
        <form class="ok-fill" @submit=${grant}><div class="ok-fill-pair">
          <label><span>${a.grantProject}</span><span class="ok-select"><select @change=${(event) => { give.repo = event.target.value; give.said = ""; draw(); }}>${admin.repositories.map((repo) => html`<option value=${repo} .selected=${repo === give.repo}>${help.nameOf(repo)}</option>`)}</select></span></label>
          <label><span>${a.grantNumber}</span><input type="number" min="1" step="1" inputmode="numeric" .value=${give.number} @input=${(event) => { give.number = event.target.value; give.said = ""; draw(); }}></label></div>
          ${give.said ? html`<p class="ok-quiet" role="status">${give.said}</p>` : nothing}
          <div class="ok-help-pair">${button({ label: a.grantSave, type: "submit", disabled: busy === "grant" })}${button({ label: a.grantCheck, variant: "quiet", click: check })}</div></form>
      </section>`);
  }
  function activityPage() {
    const { admin } = help.state();
    return panel({ kind: T.views.problems, sign: "later", title: a.activity }, html`<ul class="ok-panel-list">
      ${admin.requests.map((one) => html`<li>${a.sending(one.status === "pending", nameOf(one.person, admin, help.state().team ?? []), help.nameOf(one.repo))} <span class="ok-quiet">${shortMoment(one.created)}</span></li>`)}
      ${admin.activity.map((one) => html`<li>${happened(one, admin)} <span class="ok-quiet">${shortMoment(one.at)}</span></li>`)}</ul>`);
  }
  /** What only who administers opens: with nothing of it here yet, why. */
  function ofAdmin(body) {
    const is = help.administers();
    return is === "ready" ? body() : is === "denied" ? missing(a.only) : is === "loading" ? waiting() : html`<article class="ok-panel">${empty([a.down], button({ label: W.retry, click: () => help.load() }))}</article>`;
  }
  const own = problems && problemViews({ problems, me: data.person?.id, administers: data.catalogue?.some((one) => one.items.some((item) => item.id === "administration")), reach, ui: { row, group, panel, missing, portrait, draw } });
  const opened = ({ view, open }) => (view === "guides" ? guidePage(open) : view === "news" ? newsPage(open) : own ? own.page(open) : open === "actividad" ? ofAdmin(activityPage) : open.startsWith("persona-") ? ofAdmin(() => personPage(open.slice(8))) : problemPage(open));

  // ── The questions ─────────────────────────────────────────────────────────
  /** Why it has not been sent, or that nobody knows, and what can be done: seeing the one that did arrive, or sending one more. */
  function notSent({ problem, said, before }, f, submit) {
    const { me } = help.state();
    if (problem === "unsure") return [me?.admin ? f.unsure.own : whom(f.unsure.ask), html`<button type="button" @click=${() => submit(true)}>${f.another}</button>`];
    if (problem !== "arrived") return [[f[problem], said].filter(Boolean).join(" "), nothing];
    const see = before.number && canRead(me, before), open = () => { help.closeForm(); go({ ver: VIEWS.problems, abrir: keyOf(before), buscar: null, tipo: null }); };
    return [f.arrived(before.name, see ? "" : p.sent), see ? html`<button type="button" @click=${open}>${f.see}</button>` : nothing];
  }
  /** Telling a problem: one line is enough. It comes from below on a phone, as every short form. */
  function form(close) {
    const own = help.state().form, repos = help.state().me?.createRepos ?? [];
    if (!own) return nothing;
    const f = own.kind === "tool" ? { ...T.form, ...T.toolForm } : T.form, submit = (another) => help.submit(own.page ? f.pageLine(own.page) : "", f.said, another);
    return html`<form class="ok-fill" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); submit(); }}>
      <label><span>${f.title}</span><input type="text" maxlength="200" autocomplete="off" enterkeyhint="next" placeholder=${f.titleHint} .value=${own.title} ?readonly=${own.sending} @input=${(event) => help.write({ title: event.target.value })} aria-invalid=${own.problem === "missing" ? "true" : nothing} aria-describedby=${own.problem ? "ok-tell-problem" : nothing}></label>
      <label><span>${f.body}</span><textarea rows="4" maxlength="19000" placeholder=${f.bodyHint} .value=${own.body} ?readonly=${own.sending} @input=${(event) => help.write({ body: event.target.value })}></textarea></label>
      ${repos.length > 1 ? html`<label><span>${f.where}</span><span class="ok-select"><select ?disabled=${own.sending} @change=${(event) => help.write({ repo: event.target.value })}>${repos.map((repo) => html`<option value=${repo} .selected=${repo === own.repo}>${help.nameOf(repo)}</option>`)}</select></span></label>` : nothing}
      ${own.page ? html`<label class="ok-pick"><input type="checkbox" .checked=${own.withPage} ?disabled=${own.sending} @change=${(event) => help.write({ withPage: event.target.checked })}><span>${f.page(own.page)}</span></label>` : nothing}
      ${own.problem ? problemLine(...notSent(own, f, submit), "ok-tell-problem") : nothing}
      ${askEnd(close, button({ label: own.problem === "arrived" ? f.another : f.send, type: "submit", variant: "primary", disabled: own.sending }))}
    </form>`;
  }
  function addPerson() {
    const read = async () => { await help.loadTeam(); box.draw(); };
    const box = adding = ask({ title: a.addTitle, closed: () => { adding = null; }, body: (close) => {
      const { team } = help.state(), left = team?.filter((one) => !help.userOf(one.id));
      return !team ? problemLine(a.teamDown, again(read)) : !left.length ? quiet(a.teamAll) : html`<ul class="ok-choices-list">${left.map((one) => html`<li><button type="button" @click=${() => { close(); help.add(one); }}>${one.display_name || one.id}</button></li>`)}</ul>`;
    } });
    if (!help.state().team) read();
  }

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    const state = help.state(), { view, open, focus } = state, { form: telling, done, list: { kind: listed } } = (problems ?? help).state(), opens = open !== seen.open, key = `${view} ${open}`;
    if (opens) ui.grant = ui.film = ui.map = null;
    if (!telling && question) { question.close(); question = null; }
    // Choosing whom to add is of who administers: the names go with the rest of it.
    if (adding && help.administers() !== "ready") adding.close();
    unanswered = "";
    render(who() === null ? nothing : html`${recipient()}<p><b>${T.ask}</b> <span>${whom(T.askWho)}</span></p>`, contact);
    render(html`<div class="ok-split is-help" data-view=${view} ?data-side=${Boolean(open)}>
      <section class="ok-list-area" aria-label=${T.views[view]} aria-busy=${(view === "guides" ? waits() : view === "problems" && (listed === "loading" || (state.me?.admin && !state.admin && !state.adminDown))) ? "true" : nothing} @keydown=${walk}>${view === "guides" ? guidesList(state) : view === "news" ? newsList(state) : own ? own.list() : problemsList(state)}</section>
      ${keyed(key, open ? opened(state) : nothing)}
      ${doneLine(own ? { done, ...(done && own.said(done)), undo: null, dismiss: problems.dismiss } : { done, name: done && (done.problem ? a.asked[done.action] : done.earlier && done.action === "person" ? a.earlier : p.did[done.action]), problem: done?.problem && why(done.problem), undo: null, more: done?.action === "tell" ? p.sent : "", dismiss: help.dismiss })}
    </div>`, place);
    // On a phone what opens starts at its beginning, and the list comes back where it was. Inside the map there are links
    // to its own places, and going back from one of them is the browser's to do.
    if (opens) { open ? height.opened() : height.closed(); history.scrollRestoration = open === MAP ? "auto" : "manual"; }
    if (opens && open) place.querySelector(".ok-panel-title")?.focus({ preventScroll: true });
    if (focus && focus !== seen.focus && !open) focusRow(focus.key, opens);
    Object.assign(seen, { open, focus });
    if (telling) {
      if (question) question.draw();
      else {
        const tool = telling.kind === "tool";
        const mine = question = ask({ title: tool ? T.toolForm.open : T.tell, portrait: own && !tool ? recipient : undefined,
          text: tool ? T.toolForm.text : own?.goes ?? T.formText, body: own?.form ?? form,
          closed: () => { if (question === mine) (problems ?? help).closeForm(); } });
      }
      // What is said of a picture is not put right in the title.
      if (telling.problem && telling.problem !== seen.problem && (!own || telling.problem === "missing")) document.querySelector(".ok-ask input")?.focus();
    }
    seen.problem = telling?.problem ?? null;
  }
  help.subscribe(draw);
  problems?.subscribe(draw);
  onNarrow(draw);
  draw();
  return { draw, unanswered: () => unanswered };
}
