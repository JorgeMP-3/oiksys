// OikSys frame v1 · Ayuda, drawn with lit-html: the list on the left and what is open beside it, as in Inicio and
// Clientes. What is read and remembered is in help-state.js, and what each thing means, in help-model.js.
import { better } from "./better.js";
import B from "./es-better.js";
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { keyed } from "./lib/directives/keyed.js";
import W from "./es-work.js";
import T from "./es-help.js";
import { blocks, accessOf, authorIn, inbox, nameOf } from "./issues-model.js";
import { addressOf, byMonth, groupOf, having, keyOf, kindName, MAP, matching, problemAt } from "./help-model.js";
import { problemText } from "./work-actions.js";
import { longDay, longMoment, shortDay, shortMoment } from "./work-dates.js";
import { ask, askEnd, because, button, detailPanel, detailRow, doneLine, empty, focusRow, icon, linkButton, loading, onNarrow, problemLine, walk } from "./work-controls.js";

const p = T.problems, a = T.admin, f = T.form;
// The line that says what has been done reads its reasons from the shared words.
Object.assign(W.needs, T.needs);
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
const text = (one) => (one.type === "code" ? html`<pre><code>${one.text}</code></pre>` : one.type === "ol" ? html`<ol>${one.items.map((item) => html`<li>${item}</li>`)}</ol>` : one.type === "ul" ? html`<ul>${one.items.map((item) => html`<li>${item}</li>`)}</ul>` : one.type === "h" ? html`<h4>${one.text}</h4>` : html`<p>${one.text}</p>`);

/** @param {Element} place  @param {{ help: object, about: object, news: object[], data: object, guides: () => object[], who: () => string, tell: (title?: string) => void, pages: object }} o */
export function mountHelp(place, { help, about, news, data, guides, who, tell, pages }) {
  const seen = { open: null, focus: null, problem: null }, ui = { person: null, grant: null, film: null, who: "", map: null };
  let question = null;
  const go = (change, how) => help.go(change, how), nowhere = { abrir: null };
  const at = (change) => addressOf(location.search, change) || location.pathname;
  const pageOf = (to) => { const [name, query] = to.split("?"); return /^(\/|https?:)/.test(to) ? to : pages[name] + (query ? "?" + query : ""); };
  const ref = (item) => `${help.nameOf(item.repo)} #${item.number}`;
  /** What went wrong, and what the module itself says of it. */
  const why = (problem) => [problemText(problem), problem.said].filter(Boolean).join(" ");
  const again = (click) => html`<button type="button" @click=${click}>${W.retry}</button>`;
  const denied = () => empty([p.denied[0], p.denied[1].replace("{who}", who())]);
  const mayNot = () => { const { me, list } = help.state(); return list.kind === "denied" || (me && !me.createRepos.length); };

  // ── The list ──────────────────────────────────────────────────────────────
  function row({ key, context = [], ...rest }) {
    const open = help.state().open === key;
    return detailRow({ ...rest, key, open, href: at({ abrir: key }), context: context.filter(Boolean).join(" · "), toggle: () => go({ abrir: open ? null : key }) });
  }
  const group = (id, name, n, rows, about_ = "", find = nothing) => html`<section aria-labelledby="ok-g-${id}"><h2 class="ok-group" id="ok-g-${id}">${name}${n ? html` <span>${n}</span>` : nothing}</h2>${about_ ? html`<p class="ok-list-note">${about_}</p>` : nothing}${find}<ul class="ok-rows">${rows}</ul></section>`;
  /** `?tipo=` comes from an address of before: it is kept, and it says so with the way back to everything. */
  const only = (name) => (!name ? nothing : html`<p class="ok-list-note is-only">${T.only(name)} <button type="button" @click=${() => go({ tipo: null })}>${T.all}</button></p>`);

  const field = (name, value, change) => html`<p class="ok-filter"><label><span class="ok-sr">${name}</span><input type="search" .value=${value} maxlength="80" placeholder=${name} autocomplete="off" spellcheck="false" enterkeyhint="search" @input=${(event) => change(event.target.value)}></label></p>`;
  const byAddress = (value) => go({ buscar: value }, { replace: true });
  // Nobody is sent to ask themselves.
  const administers = data.catalogue?.some((own) => own.items.some((item) => item.id === "administration"));
  function guidesList({ filter, kind, without }) {
    const all = guides(), name = kindName(kind, all, []), left = matching(all, filter, name ? kind : null), map = about.connections && having([T.connections], filter, (said) => said.join(" ")).length > 0, able = help.state().me?.createRepos.length > 0;
    return html`${field(T.filter, filter, byAddress)}
      ${without === "news" ? html`<p class="ok-list-note" role="status">${T.news.none}</p>` : nothing}
      ${only(name)}
      ${left.map((one) => group(one.id, one.name, 0, repeat(one.items, (guide) => guide.id, (guide) => row({ key: guide.id, sign: "guides", title: guide.title, context: [guide.about], when: guide.video ? clock(guide.video.seconds) : "" }))))}
      ${left.length || map ? nothing : empty([T.noMatch, able ? T.noMatchAbout : T.noMatchAsk], able ? button({ label: T.tell, needs: about.issues ? null : "problems", click: () => tell(filter) }) : nothing)}
      <div class="ok-help-end">${who() === p.anyone && administers ? nothing : html`<p><b>${T.ask}</b> ${who() === p.anyone ? T.askAnyone : T.askWho.replace("{who}", who())}</p>`}
      ${map ? inPage(MAP, html`${icon("connections")}<span><b>${T.connections[0]}</b><small>${T.connections[1]}</small></span>`) : nothing}</div>`;
  }
  const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  /** What went wrong beside what was pressed. With something open, its own page says it. */
  const wrong = (action, is) => { const { open, problem } = help.state(); return !open && problem?.action === action && is(problem.of) ? problemLine(why(problem)) : nothing; };
  function problemsList({ list, me, admin, adminDown, team, busy }) {
    if (list.kind === "loading") return loading();
    if (list.kind === "denied") return denied();
    if (list.kind === "down") return empty(p.down, button({ label: W.retry, click: () => help.load() }));
    const waiting = admin ? inbox(admin) : [], titleOf = (item) => list.items.find((one) => keyOf(one) === keyOf(item))?.title;
    // What waits to be shared is above: it is not said twice.
    const by = (state) => list.items.filter((item) => groupOf(item.state) === state && !waiting.some((one) => keyOf(one) === keyOf(item)));
    const some = (n) => (list.next != null ? T.least(n) : n);
    const problem = (item) => row({ key: keyOf(item), sign: "issues", title: item.title, context: [groupOf(item.state) === "other" ? p.states[item.state] : null, me.admin && about.issues ? ref(item) : null, item.reply?.text], when: shortMoment(item.updatedAt) });
    return html`
      ${me.createRepos.length ? nothing : html`<p class="ok-list-note">${p.readOnly.replace("{who}", who())}</p>`}
      ${list.part ? html`<p class="ok-list-note is-only" role="status">${p.part} ${again(() => help.load())}</p>` : nothing}
      ${waiting.length ? group("share", a.share, waiting.length, repeat(waiting, keyOf, (item) => row({ key: keyOf(item), sign: "later", title: titleOf(item) ?? ref(item), context: [nameOf(item.actor, admin, team ?? []), ref(item)], when: shortMoment(item.at),
        problem: wrong("share", (one) => keyOf(one) === keyOf(item)), does: button({ label: a.shareShort, disabled: busy === "share", click: () => help.share(item.actor, item, nameOf(item.actor, admin, team ?? [])) }) })), a.shareAbout) : nothing}
      ${Object.keys(p.groups).map((state) => { const items = by(state); return items.length ? group(state, p.groups[state], some(items.length), repeat(items, keyOf, problem)) : nothing; })}
      ${list.unread ? empty(p.down, button({ label: W.retry, click: () => help.load() })) : list.items.length || waiting.length ? nothing : empty(me.admin ? p.noneAdmin : about.issues ? p.noneShared : p.none)}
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
  const missing = (said) => html`<article class="ok-panel">${empty(said, button({ label: T.all, click: () => go(nowhere) }))}</article>`;

  /** A link to something else of Ayuda: it opens here, and in another tab as any link. */
  const inPage = (key, name) => html`<a href=${at({ abrir: key })} @click=${(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return; event.preventDefault(); go({ abrir: key }); }}>${name}</a>`;
  const TOLD = ["problema", "pedir"];
  /** «Cómo se conecta»: the build wrote it in the page. While it is open it is the same nodes: whoever reads it keeps their place. */
  const mapPage = () => panel({ kind: T.title, sign: "connections", title: T.connections[0] }, html`<div class="ok-net-all">${ui.map ??= document.importNode(document.querySelector("template[data-ok-connections]").content, true)}</div>`);
  function guidePage(id) {
    if (id === MAP && about.connections) return mapPage();
    const groups = guides(), own = groups.find((one) => one.items.some((guide) => guide.id === id)), guide = own?.items.find((one) => one.id === id);
    if (!guide) return missing(T.unknown);
    if (ui.film?.id !== id) ui.film = { id, part: null, down: false };
    const { video } = guide, film = ui.film;
    // The part that is being played, marked among the others.
    const playing = ({ target }) => { const part = video.chapters.findLast(({ at }) => at <= target.currentTime) ?? null; if (part !== film.part) { film.part = part; draw(); } };
    const seek = (event, to) => { const own = event.target.closest(".ok-panel").querySelector("video"); if (own.readyState >= 1) own.currentTime = to; else own.addEventListener("loadedmetadata", () => { own.currentTime = to; }, { once: true }); own.play().catch(() => {}); };
    const does = html`${guide.open ? linkButton({ label: guide.open[0], href: pageOf(guide.open[1]), out: guide.open[2] === true, variant: "primary" }) : nothing}${guide.href ? linkButton({ label: T.whole, href: guide.href, variant: guide.open ? undefined : "primary" }) : nothing}${id === "problema" && help.state().me?.createRepos.length ? button({ label: T.tell, needs: about.issues ? null : "problems", variant: "primary", click: () => tell() }) : nothing}${id === "pedir" && help.state().me?.createRepos.length ? button({ label: T.toolForm.open, needs: about.issues ? null : "problems", variant: "primary", click: () => tell("", "tool") }) : nothing}`;
    const list = guide.steps.map((step) => html`<li>${step}</li>`);
    return panel({ kind: own.name, sign: "guides", title: guide.title, does: guide.open || guide.href || TOLD.includes(id) ? does : nothing }, html`
      <p class="ok-panel-text">${guide.about}.</p>
      ${TOLD.includes(id) && mayNot() ? quiet(p.mayNot.replace("{who}", who())) : nothing}
      ${!guide.steps.length ? nothing : guide.points ? html`<ul class="ok-steps is-points">${list}</ul>` : html`<ol class="ok-steps">${list}</ol>`}
      ${video ? html`<figure class="ok-film"><video controls playsinline preload="none" @error=${() => { film.down = true; draw(); }} @timeupdate=${playing} poster="${video.src}.webp" src="${video.src}.mp4" aria-label=${guide.title}><track kind="captions" srclang="es" label=${T.captions} src="${video.src}.vtt" ?default=${!video.burned}></video>
        ${film.down ? problemLine(T.videoDown, again((event) => { const own = event.target.closest(".ok-film").querySelector("video"); film.down = false; draw(); own.load(); own.play().catch(() => {}); })) : nothing}
        ${guide.old ? html`<figcaption>${T.old} ${inPage("interfaz", T.oldNow)}</figcaption>` : nothing}
        ${video.chapters.length ? html`<ol class="ok-parts" aria-label=${T.chapters}>${video.chapters.map((part) => html`<li><button type="button" aria-current=${part === film.part ? "true" : nothing} @click=${(event) => seek(event, part.at)}><span>${clock(Math.round(part.at))}</span>${part.title}</button></li>`)}</ol>` : nothing}</figure>` : nothing}`);
  }
  function newsPage(id) {
    const item = news.find((one) => one.id === id), body = item && document.querySelector(`template[data-ok-news="${CSS.escape(id)}"]`);
    return !item ? missing(T.news.unknown) : panel({ kind: item.name ?? T.news.house, sign: item.app ? "news" : "notice", title: item.title }, html`<p class="ok-quiet ok-said-when">${longDay(item.date.slice(0, 10))}</p>${body ? keyed(id, html`<div class="ok-prose ok-help-text">${document.importNode(body.content, true)}</div>`) : nothing}`);
  }
  function problemPage(key) {
    const { item, admin, team, busy, problem, list } = help.state(), known = { ...list.items.find((one) => keyOf(one) === key), ...(item?.key === key && item.kind === "ready" ? item : {}) }, own = problemAt(key);
    if (!own || item?.kind === "gone") return missing(p.unknown);
    if (item?.kind === "down") return panel({ kind: ref(own), sign: "issues", title: known.title ?? ref(own) }, problemLine(p.unread, html`<button type="button" @click=${help.openItem}>${W.retry}</button>`));
    const author = authorIn(admin, known), shareWith = author && !author.grants.some((one) => keyOf(one) === key) ? author : null, solves = known.actions?.includes("solve");
    const does = html`${shareWith ? button({ label: a.shareWith(author.label), variant: "primary", disabled: busy === "share", click: () => help.share(author.id, own, author.label) }) : nothing}${solves ? button({ label: p.solve, needs: about.issues ? "problemSolve" : "problems", variant: shareWith ? undefined : "primary", click: () => solve(known) }) : nothing}`;
    const said = known.text === undefined ? null : blocks(known.text), mine = known.authorId && known.authorId === data.person?.id;
    return panel({ kind: about.issues ? ref(own) : p.one, sign: "issues", title: known.title ?? "\u00a0", does: shareWith || solves ? does : nothing }, html`
      <p class="ok-quiet">${known.state ? html`<b class="ok-state-word" data-state=${known.state}>${p.states[known.state] ?? p.states.unavailable}</b>` : nothing}${[mine ? p.mine : known.author ? p.by(known.author) : null, known.updatedAt ? p.updated(longMoment(known.updatedAt)) : null].filter(Boolean).map((one) => html`<span>${one}</span>`)}</p>
      ${problem && ["share", "solve"].includes(problem.action) ? problemLine(why(problem)) : nothing}
      ${known.reply ? html`<section class="ok-block-of" aria-label=${p.reply(known.reply.by)}><header><h3>${p.reply(known.reply.by)}</h3><span>${shortMoment(known.reply.at)}</span>${about.issues ? because("problemReply", W.needs.title, T.needs.problemReply) : nothing}</header><p class="ok-said-text">${known.reply.text}</p></section>` : nothing}
      ${said === null ? html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>` : said.length ? html`<div class="ok-prose ok-help-text">${said.map(text)}</div>` : quiet(p.noText)}`);
  }
  // What a person may tell and read.
  function personPage(id) {
    const { admin, busy, problem } = help.state(), user = help.userOf(id);
    if (!user) return missing(a.unknown);
    if (ui.person?.id !== id) ui.person = { id, active: user.active, repos: new Set(user.createRepos) }, ui.grant = { repo: admin.repositories[0], number: "", said: "" };
    const mine = ui.person, give = ui.grant;
    const save = (event) => { event.preventDefault(); help.allow(id, { active: mine.active, createRepos: admin.repositories.filter((repo) => mine.repos.has(repo)) }); };
    const asked = () => ({ repo: give.repo, number: Number(give.number) });
    const check = async () => { if (!give.number) { give.said = a.grantMissing; return draw(); } give.said = await help.peek(asked()) ?? p.unread; draw(); };
    const grant = async (event) => { event.preventDefault(); if (!give.number) { give.said = a.grantMissing; return draw(); } if (await help.grant(id, asked(), true)) Object.assign(give, { number: "", said: "" }); draw(); };
    return panel({ kind: a.person, sign: "profile", title: user.label }, html`
      ${problem ? problemLine(why(problem)) : nothing}
      <form class="ok-fill" @submit=${save}>
        <label class="ok-pick"><input type="checkbox" .checked=${mine.active} @change=${(event) => { mine.active = event.target.checked; draw(); }}><span>${a.active}</span></label>
        <fieldset><legend>${a.repos}</legend>${admin.repositories.map((repo) => html`<label class="ok-pick"><input type="checkbox" .checked=${mine.repos.has(repo)} @change=${(event) => { event.target.checked ? mine.repos.add(repo) : mine.repos.delete(repo); }}><span>${help.nameOf(repo)}</span></label>`)}</fieldset>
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
    return is === "ready" ? body() : is === "denied" ? missing(a.only) : html`<article class="ok-panel">${is === "loading" ? loading() : empty([a.down], button({ label: W.retry, click: () => help.load() }))}</article>`;
  }
  const opened = ({ view, open }) => (view === "guides" ? guidePage(open) : view === "news" ? newsPage(open) : open === "actividad" ? ofAdmin(activityPage) : open.startsWith("persona-") ? ofAdmin(() => personPage(open.slice(8))) : problemPage(open));

  // ── The questions ─────────────────────────────────────────────────────────
  /** Telling a problem: one line is enough. It comes from below on a phone, as every short form. */
  function form(close) {
    const own = help.state().form, repos = help.state().me?.createRepos ?? [];
    if (!own) return nothing;
    const f = own.kind === "tool" ? { ...T.form, ...T.toolForm } : T.form;
    // What fails is usually an application, and here only the places where problems are kept were offered.
    const named = repos.map((repo) => help.nameOf(repo)), apps = better("where") && own.kind !== "tool" ? (data.catalogue ?? []).flatMap((group) => (group.id === "pages" ? [] : group.items.map((item) => item.label))).filter((label) => !named.includes(label)) : [];
    // What was half written may name one that this person does not have any more.
    const app = apps.includes(own.app) ? own.app : null;
    // Whoever writes the name of one application has already said which: it is chosen in sight, until they choose another.
    const ofTitle = (title) => { if (own.app !== undefined && !own.guessed) return {}; const all = apps.filter((label) => ` ${title.replace(/[^\p{L}\p{N}]+/gu, " ")} `.includes(` ${label} `)); return all.length === 1 ? { app: all[0], repo: repos[0] ?? null, guessed: true } : own.guessed ? { app: undefined, guessed: false } : {}; };
    return html`<form class="ok-fill" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); help.submit([own.page && (own.withPage || !app) ? f.pageLine(own.page) : "", app ? B.where.line(app) : ""].filter(Boolean).join("\n"), f.said); }}>
      <label><span>${f.title}</span><input type="text" maxlength="200" autocomplete="off" enterkeyhint="next" placeholder=${f.titleHint} .value=${own.title} @input=${(event) => help.write({ title: event.target.value, ...ofTitle(event.target.value) })} aria-invalid=${own.problem === "missing" ? "true" : nothing} aria-describedby=${own.problem ? "ok-tell-problem" : nothing}></label>
      <label><span>${f.body}</span><textarea rows="4" maxlength="19000" placeholder=${f.bodyHint} .value=${own.body} @input=${(event) => help.write({ body: event.target.value })}></textarea></label>
      ${apps.length ? html`<label><span>${B.where.app}</span><span class="ok-select"><select @change=${(event) => { const [kind, id] = event.target.value.split(/:(.*)/s); help.write({ guessed: false, ...(kind === "app" ? { app: id, repo: repos[0] ?? null } : { app: null, repo: id || null }) }); }}>${(repos.length ? repos : [""]).map((repo, i) => html`<option value=${"repo:" + repo} .selected=${!app && repo === (own.repo ?? "")}>${i ? help.nameOf(repo) : B.where.unsure(repo ? help.nameOf(repo) : B.where.oiksys)}</option>`)}<optgroup label=${B.where.apps}>${apps.map((label) => html`<option value=${"app:" + label} .selected=${label === app}>${label}</option>`)}</optgroup></select></span></label>`
        : repos.length > 1 ? html`<label><span>${f.where}</span><span class="ok-select"><select @change=${(event) => help.write({ repo: event.target.value })}>${repos.map((repo) => html`<option value=${repo} .selected=${repo === own.repo}>${help.nameOf(repo)}</option>`)}</select></span></label>` : nothing}
      ${own.page ? html`<label class="ok-pick"><input type="checkbox" .checked=${own.withPage} @change=${(event) => help.write({ withPage: event.target.checked })}><span>${f.page(own.page)}</span></label>` : nothing}
      ${own.problem ? problemLine([f[own.problem], own.said].filter(Boolean).join(" "), nothing, "ok-tell-problem") : nothing}
      ${askEnd(close, button({ label: f.send, type: "submit", variant: "primary", needs: about.issues ? null : "problems", disabled: own.sending }))}
    </form>`;
  }
  function solve(item) {
    let said = "", still = false, wrong = null;
    // It closes when it has arrived: until then, what was written is only here.
    const send = async (event) => { event.preventDefault(); if (still) return; still = true; wrong = null; box.draw(); if (await help.solve(item, said)) return box.close(); still = false; wrong = help.state().problem; box.draw(); };
    const box = ask({ title: p.solveTitle, text: p.solveText, body: (close) => html`<form class="ok-fill" @submit=${send}>
      <label><span>${p.solveLabel}</span><textarea rows="3" maxlength="2000" ?readonly=${still} @input=${(event) => { said = event.target.value; }}></textarea></label>${wrong ? problemLine(why(wrong)) : nothing}${askEnd(close, button({ label: p.solve, type: "submit", variant: "primary", needs: about.issues ? "problemSolve" : "problems", disabled: still }))}</form>` });
    return box;
  }
  function addPerson() {
    const read = async () => { await help.loadTeam(); box.draw(); };
    const box = ask({ title: a.addTitle, body: (close) => {
      const { team } = help.state(), left = team?.filter((one) => !help.userOf(one.id));
      return !team ? problemLine(a.teamDown, again(read)) : !left.length ? quiet(a.teamAll) : html`<ul class="ok-choices-list">${left.map((one) => html`<li><button type="button" @click=${async () => { close(); if (await help.add(one)) go({ abrir: `persona-${one.id}` }); }}>${one.display_name || one.id}</button></li>`)}</ul>`;
    } });
    if (!help.state().team) read();
  }

  // ── The page ──────────────────────────────────────────────────────────────
  function draw() {
    const state = help.state(), { view, open, done, focus } = state, opens = open !== seen.open, key = `${view} ${open}`;
    if (opens) ui.person = ui.film = ui.map = null;
    if (!state.form && question) { question.close(); question = null; }
    render(html`<div class="ok-split is-help" ?data-side=${Boolean(open)}>
      <section class="ok-list-area" aria-label=${T.views[view]} aria-busy=${view === "problems" && state.list.kind === "loading" ? "true" : nothing} @keydown=${walk}>${view === "guides" ? guidesList(state) : view === "news" ? newsList(state) : problemsList(state)}</section>
      ${keyed(key, open ? opened(state) : nothing)}
      ${doneLine({ done, name: done && p.did[done.action], undo: null, dismiss: help.dismiss })}
    </div>`, place);
    if (opens && open) place.querySelector(".ok-panel-title")?.focus({ preventScroll: true });
    if (focus && focus !== seen.focus && !open) focusRow(focus.key);
    Object.assign(seen, { open, focus });
    if (state.form) {
      if (question) question.draw();
      else question = ask({ title: state.form.kind === "tool" ? T.toolForm.open : T.tell, text: state.form.kind === "tool" ? T.toolForm.text : T.formText, body: form, closed: () => { if (help.state().form) help.closeForm(); } });
      if (state.form.problem && state.form.problem !== seen.problem) document.querySelector(".ok-ask input")?.focus();
    }
    seen.problem = state.form?.problem ?? null;
  }
  help.subscribe(draw);
  onNarrow(draw);
  draw();
  return { draw };
}
