// The list, the open version and its independent previews. Each preview has a real viewport of its own.
// Replacing a frame instead of navigating it keeps moving between versions out of the browser's Back stack.
import { html, nothing, render } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { repeat } from "./lib/directives/repeat.js";
import { button, closeButton, doneLine, empty, focusRow, icon, loading, menu, onNarrow, plain, problemLine, walk } from "./work-controls.js";
import { PAGES, T } from "./work-frame.js";
import { longMoment, shortMoment } from "./work-dates.js";
import { DECISIONS, formatBytes, grouped, matching, previewUrl, stateOf, unsure, waiting } from "./webs-model.js";
import { forms } from "./webs-forms.js";
import { administration, identity, storage } from "./webs-admin.js";
import W from "./es-webs.js";

const t = W.view, guide = PAGES["guia-webs"];
const moment = (when) => html`<time datetime=${when} title=${longMoment(when)}>${shortMoment(when)}</time>`;
const stateName = (v) => (unsure(v) ? html`<span class="ok-web-state">${W.unsureState}</span>` : html`<span class="ok-web-state" data-state=${v.state}>${W.states[v.state] ?? W.unknownState}</span>`);
const versionNote = (v) => v.source?.type === "upload" ? v.source.ref : [W.source[v.source?.type], v.source?.ref].filter(Boolean).join(" · ");
const select = (run) => (event) => { if (plain(event)) { event.preventDefault(); run(); } };
/** Whose it is. Whoever owns the company also sees those of clients they are not in, and the session does not name them. */
const project = (web, projects) => (!web.project_id || projects === undefined ? "" : projects === null ? W.unreadClient : projects.find((p) => p.id === web.project_id)?.name ?? W.otherClient);
const mode = (title, items, selected, pick) => html`<div class="ok-modes" role="group" aria-label=${title}>
  ${items.map(([id, name]) => html`<button type="button" aria-pressed=${String(id === selected)} @click=${() => pick(id)}>${name}</button>`)}</div>`;

export function mountWebs(host, webs, data) {
  const { state, open } = webs, ask = forms(webs, data), admin = administration(webs);
  const closePanel = () => open();
  let size = matchMedia("(max-width: 44.99rem)").matches ? "phone" : "computer", path = "", last = null, viewed = null, large = false;
  const scale = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      const frame = target.querySelector("iframe");
      if (frame && contentRect.width) frame.style.transform = "scale(" + contentRect.width / Number(frame.width) + ")";
    }
  });
  const href = (web, version, compare) => ({ web: web.slug, version: version?.label, compare: compare?.label });
  const retry = button({ label: T.retry, click: webs.start });
  /** What was sent and got no answer, until it is known: also once whoever sent it has closed its form. */
  const looking = new Set();
  function doubt(text, key, look) {
    const run = async () => { looking.add(key); draw(); await look(); looking.delete(key); draw(); };
    return problemLine(text, button({ label: T.actions.check, disabled: looking.has(key), click: run }));
  }
  const doubts = (web) => [
    ...(web.all ?? []).filter((version) => version.sent?.open).map((version) => doubt(W.unsure.decision(version.label), version, () => ask.look.decision(web, version))),
    ...(web.lost ?? []).map((one) => doubt(W.unsure.upload(one.label), one, () => ask.look.upload(web, one))),
    web.keyLost ? problemLine(W.unsure.key, web.caps.can_publish ? button({ label: W.key.title, click: () => ask.key(web) }) : nothing) : nothing,
  ];
  const newDoubts = () => state.lost.map((one) => doubt(W.unsure.web(one.name), one, () => ask.look.web(one)));

  function row(web) {
    const status = stateOf(web), latest = web.versions?.[0], current = state.place.web === web.slug;
    const review = web.caps.can_decide && status === "propuesta", upload = web.caps.can_upload && ["empty", "descartada"].includes(status);
    const where = href(web), context = [status === "unsure" ? W.unsureState : web.late && latest ? W.states[status] : "", project(web, state.projects), latest?.label].filter(Boolean).join(" · ");
    return html`<li class="ok-row" data-key=${web.slug} ?data-open=${current} ?data-new=${review}>
      <span class="ok-row-source">${icon("webs")}</span>
      <a class="ok-row-main" href=${webs.href(where)} aria-current=${current ? "true" : nothing} @click=${select(() => open(where))}>
        <b>${web.name}</b>
        <span class="ok-row-context"><span>${status === "reading" ? T.loading : status === "unread" ? W.unread : context || W.noVersions}</span>
          ${latest ? html`<span class="ok-row-when-in">${moment(latest.created_at)}</span>` : nothing}</span>
      </a>
      <span class="ok-row-when">${latest ? moment(latest.created_at) : nothing}</span>
      <span class="ok-row-do">${status === "unread" ? retry : upload ? button({ label: W.acts.upload, disabled: !!web.checking, click: () => ask.upload(web) })
        : button({ label: review ? W.acts.review : W.open, click: () => open(where) })}</span>
    </li>`;
  }

  function list() {
    const { kind, caps, webs: all, filter } = state;
    if (kind === "loading") return html`<section class="ok-list-area" aria-busy="true">${loading()}</section>`;
    if (kind !== "ready") return html`<section class="ok-list-area">${kind === "down" ? newDoubts() : nothing}${empty(W[kind], kind === "down" ? retry : nothing)}</section>`;
    const shown = matching(all, filter), groups = grouped(shown), { held, more } = waiting(shown);
    // What waits for whoever decides is not left at the end because it took long or is new. It is said over the name of those that
    // already wait for them; if the list begins with others, at the foot, so that none of them seems to be it. It moves no row.
    const first = groups[0]?.id === "propuesta", note = held.length ? html`<p class="ok-own-note is-late" ?data-foot=${!first} role="status"><span>${W.held(held.length, more)}</span><button type="button" @click=${() => { webs.settle(); focusRow(held[0].slug); }}>${T.actions.see}</button></p>` : nothing;
    return html`<section class="ok-list-area" aria-label=${W.list} @keydown=${walk}>
      ${newDoubts()}
      ${all.filter((web) => web.late !== "new").length > 4 || filter ? html`<p class="ok-filter"><input type="search" aria-label=${W.filter} placeholder=${W.filter} maxlength="120" spellcheck="false"
        .value=${filter} @input=${(e) => { state.filter = e.target.value; draw(); }}></p>` : nothing}
      ${first ? note : nothing}
      ${repeat(groups, (group) => group.id, ({ id, webs: items }) => html`
        <h2 class="ok-group">${id === "propuesta" && caps.can_decide ? W.mine : W.groups[id]}<span>${items.length}</span></h2>
        <ul class="ok-rows">${repeat(items, (web) => web.slug, row)}</ul>`)}
      ${groups.length ? nothing : all.length ? html`<p class="ok-list-note" role="status">${W.noMatch}</p>` : empty(caps.can_add ? W.emptyNew : W.empty)}
      <footer class="ok-list-foot">
        ${caps.can_admin ? html`<a href=${webs.href({ admin: true })} @click=${select(() => open({ admin: true }))}>${W.admin}</a>` : nothing}
        <a href=${guide}>${W.guide}</a>${caps.can_admin && state.admin !== undefined ? storage(state.admin) : nothing}
      </footer>
      ${first ? nothing : note}
    </section>`;
  }

  function said(item, label) {
    const mine = item.actor_id === data.person?.id, who = mine ? W.saidYou[item.to_state] : W.said[item.to_state]?.(W.who.someone(item.actor_id));
    return html`<blockquote class="ok-said-text"><p class="ok-quiet">${who} ${label ? W.saidOf(label) : ""} · ${moment(item.created_at)}</p><p>${item.comment}</p>${mine || !item.actor_id ? nothing : identity(item.actor_id)}</blockquote>`;
  }

  function actions(web, version) {
    const upload = web.caps.can_upload, decide = web.caps.can_decide && version;
    const decisions = decide ? DECISIONS.filter((action) => version.state !== action) : [];
    if (!upload && !decide) return version?.state === "propuesta" ? html`<p class="ok-quiet">${W.waits}</p>` : nothing;
    return html`<div class="ok-panel-do">
      ${decisions.map((action) => button({ label: W.acts[action], variant: action === "aprobada" ? "primary" : "quiet",
        disabled: !webs.settled(web, version), click: () => ask.decide(web, version, action) }))}
      ${upload && !decide ? button({ label: W.acts.upload, variant: "primary", disabled: !!web.checking, click: () => ask.upload(web) }) : nothing}
    </div>`;
  }

  function tools(web, version) {
    const url = version && previewUrl(web, version, path, data.vista), items = [];
    if (web.caps.can_upload && web.caps.can_decide && version && !web.checking) items.push({ label: W.acts.upload, icon: "plus", run: () => ask.upload(web) });
    if (url) items.push(
      { label: t.apart, href: url, out: true, icon: "out" },
      { label: t.link, hint: t.linkHint, run: async () => { try { await navigator.clipboard.writeText(url); webs.done("link"); } catch { webs.done("notCopied", url); } } },
      { label: t.path, run: () => ask.path(web, version, path, (value) => { path = value; draw(); }) });
    if (web.caps.can_publish) items.push({ label: W.key.title, icon: "vault", run: () => ask.key(web) });
    return items.length ? menu({ title: web.name, items, trigger: { label: T.more, icon: "dots", only: true, variant: "quiet" } }) : nothing;
  }

  function frame(web, item) {
    const url = previewUrl(web, item, path, data.vista), phone = size === "phone";
    if (!url) return problemLine(t.invalid);
    return keyed(url, html`<div class="ok-web-viewport" data-size=${size}>
      <iframe src=${url} title=${t.frame(web.name, item.label, t.sizes[size])} referrerpolicy="no-referrer"
        sandbox=${data.vista ? "allow-scripts" : nothing} width=${phone ? 390 : 1440} height=${phone ? 844 : 900}></iframe></div>`);
  }

  function viewer(web, version, compare) {
    const other = compare ?? web.versions[web.versions.indexOf(version) + 1] ?? web.versions.find((item) => item !== version);
    const change = (item) => open(href(web, item, version), true);
    const sizes = mode(t.size, [["phone", t.phone], ["computer", t.computer]], size, (next) => { size = next; draw(); });
    const apart = previewUrl(web, version, path, data.vista), pair = compare ? [compare, version].sort((a, b) => web.versions.indexOf(b) - web.versions.indexOf(a)) : [version];
    const toggle = () => {
      large = !large;
      draw();
      if (large) host.querySelector(".ok-web-large").showModal();
      else host.querySelector("[data-enlarge]")?.focus({ preventScroll: true });
    };
    const screen = html`<div class="ok-web-preview" ?data-compare=${!!compare}>
      <div class="ok-web-controls">${sizes}
        ${other && !large ? button({ label: compare ? t.stop : t.compareShort, click: () => open(href(web, version, compare ? null : other)) }) : nothing}
        <button class="ok-btn is-icon is-quiet" data-enlarge type="button" title=${large ? T.close : t.large} aria-label=${large ? T.close : t.large} @click=${toggle}>
          ${large ? icon("close") : html`<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6"/></svg>`}
        </button>
      </div>
      ${path ? html`<p class="ok-quiet">${W.path} · /${path} ${button({ label: T.close, variant: "quiet", icon: "close", only: true, click: () => { path = ""; draw(); } })}</p>` : nothing}
      ${compare ? html`<div class="ok-web-choose">${mode(t.which, pair.map((v) => [v.label, v.label]), version.label, (label) => { if (version.label !== label) change(compare); })}</div>` : nothing}
      <div class="ok-web-frames">${repeat(pair, (v) => v.label, (v) => html`
        <div class="ok-web-column" ?data-chosen=${version === v}>
          ${compare ? html`<div class="ok-web-caption"><b>${v.label}</b> ${stateName(v)}
            ${version === v ? html`<span class="ok-quiet">${W.current}</span>` : button({ label: W.open, click: () => change(v) })}</div>` : nothing}
          ${frame(web, v)}
        </div>`)}</div>
      ${apart ? html`<p class="ok-quiet">${t.blank} <a href=${apart} target="_blank" rel="noopener">${t.apart}</a></p>` : nothing}
    </div>`;
    return large ? html`<dialog class="ok-ask ok-web-large" aria-label=${t.name} @cancel=${toggle}>${screen}</dialog>` : screen;
  }

  function history(web, version, compare) {
    return html`<section class="ok-web-history"><h3>${W.versions}</h3>
      <ul>${web.versions.map((v) => html`<li>
        <div class="ok-web-caption"><b>${v.label}</b>${stateName(v)}<span class="ok-quiet">${moment(v.created_at)} · ${formatBytes(v.size_bytes)}</span>
          ${v === version ? html`<span class="ok-quiet">${W.current}</span>` : html`<span class="ok-pair">
            ${v !== compare ? button({ label: t.compareShort, click: () => open(href(web, version, v)) }) : nothing}
            ${button({ label: W.open, click: () => open(href(web, v)) })}</span>`}
        </div>
        ${v !== version && versionNote(v) ? html`<p class="ok-quiet">${versionNote(v)}</p>` : nothing}
        ${v === version ? v.decisions?.slice(0, -1).reverse().map((d) => said(d)) : nothing}
      </li>`)}</ul></section>`;
  }

  function panel(web) {
    const version = webs.chosen(), latest = web.versions?.[0], { place } = state;
    const compare = web.versions?.find((v) => v.label === place.compare && v !== version);
    const previous = version && web.versions[web.versions.indexOf(version) + 1];
    const quote = version?.decisions?.at(-1), before = !quote && version?.state === "propuesta" && previous?.decisions?.at(-1);
    const meta = [project(web, state.projects), web.source?.repository].filter(Boolean).join(" · ");
    return html`<article class="ok-panel ok-web-panel" ?data-do=${Boolean(web.versions && (web.caps.can_upload || (web.caps.can_decide && version)))} aria-labelledby="ok-web-title" aria-busy=${web.checking ? "true" : nothing}>
      <header class="ok-client-top"><h2 class="ok-panel-title" id="ok-web-title" tabindex="-1">${web.name}</h2>
        ${tools(web, version)}${closeButton(closePanel)}</header>
      ${doubts(web)}
      ${web.reading || (web.checking && !web.versions) ? loading() : !web.versions ? problemLine(W.unread, retry) : html`
        <div class="ok-web-summary">
          ${meta ? html`<span class="ok-quiet">${meta}</span>` : nothing}
          ${version ? html`<b>${version.label}</b>${stateName(version)}<span class="ok-quiet">${moment(version.created_at)}</span>` : W.noVersions}
        </div>
        ${place.version && version?.label !== place.version && !web.checking ? problemLine(W.unknownVersion) : nothing}
        ${version !== latest ? html`<p class="ok-note">${W.newer(latest.label)} ${button({ label: W.seeNewer, variant: "quiet", click: () => open(href(web)) })}</p>` : nothing}
        ${actions(web, version)}
        ${!version ? nothing : html`
          ${versionNote(version) ? html`<p class="ok-panel-text">${versionNote(version)}</p>` : nothing}
          ${version.failed && !version.sent?.open ? problemLine(W.getHistory, button({ label: T.retry, click: () => webs.detail(web, version) })) : nothing}
          ${quote ? said(quote) : before ? said(before, previous.label) : nothing}
          ${viewer(web, version, compare)}
          ${history(web, version, compare)}
        `}
      `}
    </article>`;
  }

  function draw() {
    const { place, caps, kind, done } = state, web = webs.current(), side = place.kind !== "list" && kind === "ready";
    const id = side ? place.web ?? "@admin" : null, changed = last !== id;
    if (changed) { path = ""; large = false; }
    if (kind === "ready" && !(place.kind === "admin" && caps.can_admin)) admin.left();
    scale.disconnect();
    render(html`<div class="ok-split is-webs" ?data-side=${side}>${list()}
      ${keyed(id, !side ? nothing : place.kind === "admin" && caps.can_admin ? admin.page(closePanel) : web ? panel(web)
        : html`<article class="ok-panel">${empty(place.kind === "admin" ? W.noAdmin : W.unknown, button({ label: W.list, click: closePanel }))}</article>`)}
      ${doneLine({ done, name: done && W.did[done.action], dismiss: webs.dismiss })}
    </div>`, host);
    for (const box of host.querySelectorAll(".ok-web-viewport")) scale.observe(box);
    const version = webs.chosen();
    if (id && (changed || (viewed !== version && !place.compare && !large))) {
      host.querySelector(".ok-panel")?.scrollTo(0, 0);
      host.querySelector(".ok-panel-title")?.focus({ preventScroll: true });
      if (matchMedia("(max-width: 59.99rem)").matches) window.scrollTo(0, 0);
    }
    if (changed && !side && kind === "ready") focusRow(last);
    viewed = version;
    last = id;
  }
  onNarrow(draw);
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && last && !e.defaultPrevented && !document.querySelector("dialog[open], [aria-expanded=true], details[open]")) closePanel();
  });
  return { draw, close: ask.close, create: ask.create };
}
