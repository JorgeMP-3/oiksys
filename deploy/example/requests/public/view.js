// The screen of Peticiones: the shared list, the answers already given and one request read as a thread.
import { ask, askEnd, because, button, clientPageOf, detailPanel, detailRow, doneLine, empty, enter, facts, focusRow, heights, html, icon, keyed, loading, longDay, longMoment, nothing, onNarrow, PAGES, problemLine, reach, render, repeat, shortDay, shortMoment, walk } from "./frame.js";
import { again, act, current, draw, go, hrefOf, readGuides, state } from "./store.js";
import { alike, answers, areaOf, asking, ballWords, before, clientName, doing, events, first, groups, rowWords, search, written } from "./model.js";
import { draftOf, forget, newRequest, replyForm, sendApart } from "./forms.js";
import { agentView } from "./my-agent.js";
import { together } from "./words.js";
import T from "./texts.js";

const SIGNS = { question: "chat", assignment: "task", problem: "issues" };
const close = () => go({ view: state.place.view });
const place = heights();
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());
/** What came as text is shown as text: its line breaks, each number with its sign, and nothing else of it. */
export const quote = (text, struck = false) => html`<p class="rq-text" ?data-old=${struck}>${together(text)}</p>`;
/** Beside the name of an agent, when no real one has done it. */
function origin(who) {
  const by = written(who);
  return by === "real" ? nothing : because(null, by === "acted" ? T.simulated : T.sample, T.thread[by]);
}
const sheetOf = (sheet) => (sheet ? html`<details class="rq-sheet"><summary>${T.thread.sheet}</summary>${quote(sheet.text)}</details>` : nothing);
const sourceOf = (one) => (one.source ? html`<div class="rq-source"><p><span>${T.thread.source}</span> ${together(one.source)}</p>${sheetOf(one.sheet)}</div>` : nothing);
const day = (iso) => shortDay(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date(iso)));
export const validity = (answer) => html`<span class="rq-holds" data-holds=${String(answer.holds_today)}>${T.holds[answer.holds_today].short}</span>`;

// ── The lists ──
const rowHref = (row) => hrefOf({ view: state.place.view, open: row.id });
const openRow = (row) => () => (state.place.open === row.id ? close() : go({ view: state.place.view, open: row.id }));
function row(one, does = nothing, context = rowWords(one, state.board, state.mine), title = one.subject) {
  const { board, place: { open } } = state;
  return detailRow({ key: one.id, sign: SIGNS[one.kind], title: together(title), href: rowHref(one), open: open === one.id, toggle: openRow(one),
    context: together([context, board.clients.length > 1 ? clientName(board, one.client_id) : null].filter(Boolean).join(" · ")), when: one.due && one.state !== "closed" ? T.row.due(shortDay(one.due), one.due < today()) : shortMoment(one.updated_at ?? one.created_at), does, late: Boolean(one.due && one.due < today() && one.next_action) });
}
const go_ = { answer: T.row.answer, approve: T.row.approve, close: T.row.close };
const does = (one, name) => (state.place.open ? nothing : button({ label: name, about: one.subject, click: openRow(one) }));
function openList() {
  const shown = groups(state.board).filter(({ rows }) => rows.length);
  if (!shown.length) return empty(T.empty.open, noneMore());
  return shown.map(({ id, rows }) => html`<section aria-label=${T.groups[id]}><h2 class="ok-group">${T.groups[id]} <span>${rows.length}</span></h2>
    <ul class="ok-rows">${repeat(rows, (one) => one.id, (one) => row(one, id === "mine" ? does(one, go_[one.next_action]) : id === "changed" ? does(one, T.row.open) : nothing, ...(id === "changed" ? [T.row.changed(first(one.answer.author.name)), one.replaces?.subject] : [])))}</ul></section>`);
}
const noneMore = () => (state.board.grants.ask.length ? html`<div class="ok-none-do">${button({ label: T.new, click: () => go({ view: "open", form: "1" }) })}</div>` : nothing);
function savedList() {
  const { board, q } = state;
  if (!answers(board).length) return empty(T.empty.saved, noneMore());
  const found = search(board, q), split = [["today", found.filter((one) => one.answer.holds_today)], ["before", found.filter((one) => !one.answer.holds_today)]];
  return html`<p class="ok-filter"><label><span class="ok-sr">${T.search}</span><input type="search" .value=${q} maxlength="80" placeholder=${T.search} autocomplete="off" spellcheck="false" enterkeyhint="search" @input=${(event) => { state.q = event.target.value; draw(); }}></label></p>
    <p class="ok-sr" role="status">${q ? T.found(found.length) : ""}</p>
    ${found.length ? split.filter(([, rows]) => rows.length).map(([id, rows]) => html`<section aria-label=${T.savedGroups[id]}><h2 class="ok-group">${T.savedGroups[id]} <span>${rows.length}</span></h2>
      <ul class="ok-rows">${repeat(rows, (one) => one.id, (one) => detailRow({ key: one.id, sign: SIGNS[one.kind], title: together(one.subject), href: rowHref(one), open: state.place.open === one.id, toggle: openRow(one), context: together(one.answer.text), when: day(one.answer.last_confirmed_at) }))}</ul></section>`)
      : empty(T.empty.none, noneMore())}`;
}

// ── One request ──
const mark = (who) => html`<span class="rq-mark" ?data-agent=${who?.agent} aria-hidden="true">${who?.agent ? icon("agent") : (who?.name ?? "").split(" ").map((part) => part[0]).slice(0, 2).join("")}</span>`;
/** An answer with everything that lets somebody trust it: from where, who said it and whether it holds. */
const answerCard = (answer, { title, old = false, more = nothing, about = nothing } = {}) => html`<section class="rq-card" ?data-old=${old}><header><h3>${together(title)}</h3>${validity(answer)}</header>
  ${about}${quote(answer.text, old)}
  <p class="rq-by">${T.said(first(answer.author.name), day(answer.created_at))}${answer.confirmed_by && answer.last_confirmed_at !== answer.created_at ? html` ${T.confirmedBy(first(answer.confirmed_by.name), day(answer.last_confirmed_at))}` : nothing}</p>
  ${sourceOf(answer)}${more}</section>`;

/**
 * Whoever approves has in front what they approve and what it takes the place of, in the same sight as the buttons: it is
 * the first thing of the request, and the thread below does not repeat it.
 */
function proposalCard(one, { correcting }) {
  const t = T.decide, like = alike(state.board, one), old = one.reference?.answer ?? one.rounds.at(-1)?.answer ?? like?.answer;
  return html`<section class="rq-card rq-proposal" data-proposal><h3>${ballWords(one, state.board, state.mine)}</h3>
    ${correcting ? replyForm(one, { correcting: true }) : html`${quote(one.draft.text)}${sourceOf(one.draft)}`}
    ${old ? html`<div class="rq-instead"><p class="rq-by">${old === like?.answer ? t.alike : t.instead} · ${T.said(first(old.author.name), day(old.created_at))}</p>${quote(old.text)}
      ${one.reference ? html`<div class="rq-card-do">${still(one, one.reference)}${button({ label: t.apart, disabled: state.busy, click: correcting ? sendApart : () => decide(one, approval(one), { done: "approved" }, { apart: true }) })}</div>` : nothing}</div>` : nothing}</section>`;
}

function threadOf(one) {
  const t = T.thread, { board } = state, cited = one.previous_id ? (["answered", "closed"].includes(one.state) ? one.replaces ?? one.reference : one.reference) ?? one.cites : null;
  const list = events(one), decided = list.findLast((event) => ["approved", "corrected", "answered"].includes(event.what));
  const line = { asked: () => t.asks[one.kind], prepared: (event) => (event.hidden ? t.preparedHidden : t.prepared), approved: () => t.approved, corrected: () => t.corrected, answered: () => t.answered, confirms: () => t.confirms, back: () => t.back, closed: () => t.closed };
  return html`<section class="rq-thread" aria-label=${t.name}><ol>${list.map((event, index) => {
    const proposal = one.next_action === "approve" && index === list.length - 1, shownAbove = proposal || (event === decided && ["answered", "closed"].includes(one.state));
    // The same words are not read twice: when a person approves them as they are, they are where they were approved.
    const repeated = event.what === "prepared" && list[index + 1]?.what === "approved" && list[index + 1].text === event.text;
    return html`<li data-what=${event.what}>${mark(event.who)}<div>
      <p class="rq-line"><b>${event.who?.name ?? T.someone}</b> ${line[event.what](event)}${origin(event.who)}</p>${event.at ? html`<time datetime=${event.at}>${longMoment(event.at)}</time>` : nothing}
      ${event.text && !repeated && !shownAbove ? html`<div class="rq-said">${quote(event.text)}${sourceOf(event)}</div>` : nothing}
      ${event.replaces ? html`<p class="rq-note">${t.replaces} «${together(event.replaces.answer.text)}»</p>` : nothing}
      ${event.what === "asked" && cited && cited.id !== one.id ? citedCard(one, cited, board) : nothing}
    </div></li>`;
  })}</ol></section>`;
}
/** The saved answer a request is about. Whoever answers by hand can say from here that it still holds. */
function citedCard(one, cited) {
  const can = one.next_action === "answer" && one.reference?.id === cited.id;
  return answerCard(cited.answer, { title: can ? T.decide.saved : T.thread.cites, old: cited.answer.holds_today === false,
    more: can ? html`<div class="rq-card-do">${still(one, cited)}</div>` : nothing });
}
const approval = (one) => ({ action: "approve", id: one.id, draft_id: one.draft.id });
const still = (one, cited) => button({ label: T.decide.still, disabled: state.busy, click: () => act({ ...(one.next_action === "approve" ? approval(one) : { action: "answer", id: one.id }), confirms: cited.id }, { done: "confirmed" }) });

/**
 * What a decision does to the answer there was. When a question points to it, it takes its place, unless the person says
 * that it is another thing (`apart`). When only the words match, they say which of the two it is: nobody loses an answer
 * because two texts look alike.
 */
export function decide(one, command, how, { apart = false } = {}) {
  const found = alike(state.board, one), choice = apart ? "separate" : "replaces";
  const run = (id) => act({ ...command, ...(id ? { [choice]: id } : {}) }, apart ? { ...how, more: T.done.both } : how).then((value) => { if (value) { draftOf("answer:" + one.id).clear(); fromTheTop(); } return value; });
  if (!found) return run(one.reference?.id);
  const sent = (shut, id) => async () => { shut(); await run(id); };
  ask({ title: T.decide.swapTitle, text: T.decide.swapNote, body: (shut) => html`${answerCard(found.answer, { title: found.subject })}
    <div class="ok-ask-end">${button({ label: T.decide.swapNo, click: sent(shut) })}${button({ label: T.decide.swapYes, variant: "primary", click: sent(shut, found.id) })}</div>` });
}

/** Asking again about an answer that nobody has confirmed today: what it is about is already written. */
export function askStill(saved) {
  let text = T.still.text, sending = false;
  const area = areaOf(state.board, saved.to);
  const box = ask({ title: T.still.title, text: T.still.to(area.name, first(area.lead)), body: (shut) => html`<form class="ok-fill" @submit=${async (event) => {
    event.preventDefault();
    if (!text.trim() || sending) return;
    sending = true; box.draw();
    shut();
    await act({ action: "ask", client_id: saved.client_id, to: saved.to, kind: "question", subject: saved.subject, text: text.trim(), previous_id: saved.id, due: today() }, { done: "asked", open: true, view: "open" });
  }}><label><span>${T.form.text}</span><textarea rows="4" maxlength="4000" .value=${text} @input=${(event) => { text = event.target.value; }}></textarea></label>
    ${askEnd(shut, button({ label: T.send, variant: "primary", type: "submit", disabled: sending }))}</form>` });
}
const mayAsk = (one) => state.board.grants.ask.includes(one.client_id) && one.to !== state.board.actor.area && areaOf(state.board, one.to).clients?.includes(one.client_id);
/** Below a saved answer: whether it can be asked again, or somebody already has. */
function stillLine(one) {
  const other = asking(state.board, one.id);
  return other && other.id !== one.id ? html`<p class="ok-note rq-already">${T.still.waiting} <a href=${hrefOf({ view: "open", open: other.id })} @click=${(event) => { event.preventDefault(); go({ view: "open", open: other.id }); }}>${T.still.see}</a></p>` : nothing;
}

const inPanel = () => document.querySelector(".ok-panel")?.scrollTo?.(0, 0);
/** What has just been written is far down: how the request is now is said at its beginning. */
const fromTheTop = () => { inPanel(); if (matchMedia("(max-width: 44.99rem)").matches) scrollTo(0, 0); };
/** The buttons of whoever has the ball. The rest only reads. */
function actionsOf(one, { changed, saved, forms }) {
  const { busy } = state, t = T.decide;
  // What is being written has its own buttons beside it.
  if (forms.more || forms.reply) return nothing;
  if (one.next_action === "approve") return html`${button({ label: one.kind === "assignment" ? t.approveReply : t.approve, variant: "primary", disabled: busy, click: () => decide(one, approval(one), { done: "approved" }) })}${button({ label: t.correct, disabled: busy, click: () => put(one, "reply") })}`;
  if (one.next_action === "answer") return button({ label: t.answer, variant: "primary", disabled: busy, click: () => put(one, "reply") });
  if (one.next_action === "close") return html`${button({ label: T.close.yes, variant: "primary", disabled: busy, click: () => finish(one, changed) })}${button({ label: T.close.more, disabled: busy, click: () => put(one, "more") })}`;
  if (changed) return button({ label: T.changed.seen, variant: "primary", disabled: busy, click: () => seen(one) });
  if (saved && one.answer.holds_today === null && mayAsk(one) && !asking(state.board, one.id)) return button({ label: T.still.button, variant: "primary", disabled: busy, click: () => askStill(one) });
  return nothing;
}
const acknowledge = (one, undo) => ({ action: "acknowledge", id: one.id, revision: one.answer.revision, ...(undo ? { undo } : {}) });
const seen = (one) => act(acknowledge(one), { done: "seen", undo: () => act(acknowledge(one, true)) });
/** Whoever closes has read the answer: the notice about it leaves with it. */
async function finish(one, changed) {
  if (changed && !await act(acknowledge(one))) return;
  await act({ action: "close", id: one.id }, { done: "closed", more: T.done.kept });
}

// The form that is open in a request: { id, name }. What is written in it is in its draft.
let form = null;
function put(one, name) {
  form = name ? { id: one.id, name } : null;
  if (name === "reply") readGuides();
  draw();
  reach(document.querySelector(`[data-rq-form="${name}"] textarea`));
}
/** The buttons of what is written inside a request. On a phone the frame puts them over the field, which is where Safari
 * leaves room when the keyboard opens (work.css, `ok-writes-in`). */
export const formEnd = (one, label) => html`<div class="ok-fill-end">${button({ label: T.cancel, click: () => put(one, null) })}${button({ label, type: "submit", variant: "primary", disabled: state.busy })}</div>`;

function problemOf() {
  const { problem } = state;
  return problem ? problemLine(T.problems[problem], nothing) : nothing;
}
function requestPanel() {
  const one = current(), { board, mine } = state;
  if (!one) return state.extra?.row === null ? detailPanel({ section: "request", kind: T.title, sign: "tray", title: T.gone[0], body: html`<p>${T.gone[1]}</p>`, close }) : detailPanel({ section: "request", kind: T.title, sign: "tray", title: "", body: loading(), close });
  const changed = board.changes.some((row) => row.id === one.id), area = areaOf(board, one.to), superseded = one.answer?.holds_today === false && one.reference;
  const settled = ["answered", "closed"].includes(one.state), saved = settled && one.answer && !one.reference && !superseded, own = form?.id === one.id && (form.name === "more" ? one.next_action === "close" : ["answer", "approve"].includes(one.next_action)) ? form.name : null;
  const forms = { reply: own === "reply", more: own === "more" }, old = before(one), now = superseded ? one.reference.answer : one.answer;
  const href = clientPageOf(one.client_id, PAGES.clients), name = clientName(board, one.client_id);
  return detailPanel({ section: "request", kind: T.kinds[one.kind], sign: SIGNS[one.kind], title: together(one.subject), close, actions: actionsOf(one, { changed, saved, forms }), body: html`
    ${problemOf()}
    ${one.next_action === "approve" ? proposalCard(one, { correcting: forms.reply }) : superseded || (saved && one.state === "closed") ? nothing : html`<p class="rq-ball" ?data-mine=${Boolean(one.next_action)} data-doing=${doing(one, mine) ?? nothing}>${ballWords(one, board, mine)}</p>`}
    ${changed && old ? html`<section class="rq-change"><h3>${T.changed.title}</h3>${one.next_action ? nothing : html`<p class="rq-by">${T.changed.why}</p>`}
        <dl><div><dt>${T.changed.before}</dt><dd>${quote(old.text, true)}</dd></div><div><dt>${T.changed.now}</dt><dd>${quote(one.answer.text)}</dd></div></dl>
        <p class="rq-by">${T.said(first(one.answer.author.name), day(one.answer.created_at))}</p>${sourceOf(one.answer)}</section>`
      : settled && now ? answerCard(now, { title: superseded ? T.answerNow : T.answerTitle, more: superseded ? nothing : stillLine(one) }) : nothing}
    ${superseded ? html`<p class="ok-note">${T.holds.false.long()} ${one.reference ? html`<a href=${hrefOf({ view: "saved", open: one.reference.id })} @click=${(event) => { event.preventDefault(); go({ view: state.place.view, open: one.reference.id }); }}>${T.thread.latest}</a>` : nothing}</p>` : nothing}
    ${forms.more ? moreForm(one) : nothing}
    ${facts([[T.facts.client, name ? (href ? html`<a href=${href}>${name}</a>` : name) : null], [T.facts.to, [area.name, area.lead].filter(Boolean).join(" · ")], [T.facts.due, one.due && one.state !== "closed" ? longDay(one.due) : null, one.due < today()]])}
    ${one.kind === "assignment" ? html`<div class="rq-order"><p class="ok-note">${T.noOrder.note(first(area.lead))}</p>${because(null, T.noOrder.name, T.noOrder.why)}</div>` : nothing}
    ${threadOf(one)}
    ${forms.reply && one.next_action === "answer" ? replyForm(one, { correcting: false }) : nothing}` });
}
function moreForm(one) {
  const draft = draftOf("more:" + one.id);
  return html`<form class="ok-fill ok-writes-in rq-form" data-rq-form="more" novalidate @submit=${async (event) => {
    event.preventDefault();
    const text = event.target.elements.text.value.trim();
    if (!text) return event.target.elements.text.focus();
    if (await act({ action: "answer", id: one.id, feedback: text }, { done: "returned" })) { draft.clear(); put(one, null); fromTheTop(); }
  }}><label><span>${T.close.moreTitle}</span><textarea name="text" rows="4" maxlength="4000" .value=${draft.get().text ?? ""} @input=${(event) => draft.put({ text: event.target.value })}></textarea></label>${formEnd(one, T.close.moreSend)}</form>`;
}

// ── The page ──
export function mountPage(root) {
  let shown = null;
  const list = () => ({ open: openList, saved: savedList, agent: () => agentView() })[state.place.view]();
  function body() {
    const { kind, stale, place: { open, form: writing, view } } = state;
    if (kind === "loading") return html`<div class="ok-split"><div class="ok-list-area">${loading()}</div></div>`;
    if (kind === "denied") return empty(T.denied);
    if (kind === "down") return html`<div class="ok-split"><div class="ok-list-area">${html`<div class="ok-problem is-list" role="alert"><span>${T.down}</span><button type="button" @click=${again}>${T.retry}</button></div>`}</div></div>`;
    const beside = writing ? newRequest({ close, ask: askStill }) : open ? requestPanel() : null;
    return html`<div class="ok-split" ?data-side=${Boolean(beside)}>
      <div class="ok-list-area" @keydown=${walk}>${stale ? html`<div class="ok-problem is-list" role="status"><span>${T.offline}</span><button type="button" @click=${again}>${T.retry}</button></div>` : nothing}${!beside ? problemOf() : nothing}${keyed(view, html`${list()}`)}</div>
      ${beside ? keyed(open ?? "new", html`${beside}`) : nothing}
      ${doneLine({ done: state.done && { title: state.done.more }, name: state.done?.name, undo: state.done?.undo, dismiss: () => { state.done = null; draw(); } })}
    </div>`;
  }
  enter(root);
  let last = null;
  onNarrow(draw);
  return { draw() {
    const { place: { open: at, form: new_, view } } = state, where = [view, at, new_].join();
    if (last !== where) { last = where; forget(); if (form && form.id !== at) form = null; }
    render(body(), root);
    const { open, form: writing } = state.place, now = state.kind === "ready" ? open ?? (writing ? "new" : null) : shown;
    if (now === shown) return;
    const from = shown;
    shown = now;
    if (now) { place.opened(); inPanel(); if (now !== "new") document.querySelector(".ok-panel-title")?.focus({ preventScroll: true }); } else { place.closed(); focusRow(from, true); }
  } };
}
