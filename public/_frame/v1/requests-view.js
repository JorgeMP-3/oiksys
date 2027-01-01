// OikSys frame v1 · a question about a client, drawn: its panel in Inicio, for whoever answers it, and what whoever asks has in
// the page of that client. What became of each thing is decided before (requests.js).
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-work.js";
import { isCompany } from "./known-topics.js";
import Client from "./es-client.js";
import { ago, callsOf } from "./client-model.js";
import { face } from "./faces.js";
import Q, { shownNames } from "./es-requests.js";
import L from "./es-talk.js";
import PAGES from "./pages.js";
import { ask, askEnd, button, closeButton, facts, icon, linkButton, loading, problemLine } from "./work-controls.js";
import { clientPageOf } from "./client-id.js";
import { momentOf } from "./clients-context.js";
import { frontOf, lineOf, sourceOf, titleOf } from "./requests.js";
import { capital, replyPaper } from "./reply-paper.js";
import { lastOf } from "./talk.js";
import { talkView } from "./talk-view.js";
import { unkept } from "./yours.js";

export const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
const box = (name, { title, text }, more = nothing) => html`<div class="ok-known-before">${name ? html`<span class="ok-quiet">${name}</span>` : nothing}<b>${title}</b><span class="ok-known-text">${text}</span>${more}</div>`;
export const retry = (click) => html`<button type="button" @click=${click}>${T.retry}</button>`;
const wordsOf = (words, over) => (typeof words === "function" ? words(over) : words);
// What the head of the page, and the bar of a phone with what has just been done over it, may cover.
const COVERED = 150;
/** Puts the focus where the last thing done left something to read. */
function lookAt(id) {
  const place = document.getElementById(id ?? ""), changed = id === "ok-changed", at = document.activeElement;
  // What changes by itself does not take the focus from whoever is somewhere else.
  if (!changed || !at || at === document.body || at.closest(".ok-panel")) place?.focus({ preventScroll: true });
  // What is in sight already stays where it is.
  const { top = 0, bottom = 0 } = place?.getBoundingClientRect() ?? {};
  if (place && (top < COVERED || bottom > innerHeight - COVERED)) place.scrollIntoView({ block: changed ? "start" : "center" });
}
/** A form of the page that is open while its state says so. `shown`: the last thing it said, to go on drawing it while it closes. */
export function dialog({ form, title, fields, closed }) {
  let box_ = null, shown = null, said = null;
  return () => {
    const now = form();
    if (now) {
      shown = now;
      if (box_) box_.draw();
      else { const own = box_ = ask({ title: () => title(shown), body: (close) => fields(shown, close), closed: () => { if (box_ === own) { box_ = null; closed(); } } }); }
      // What is missing is said beside the field, and the field is where they go on.
      if (now.problem && now.problem !== said) { const place = document.querySelector(".ok-ask[open]"); (place?.querySelector("[aria-invalid]") ?? place?.querySelector("[data-ok-said]"))?.focus(); }
      said = now.problem;
    } else if (box_) { const own = box_; box_ = said = null; own.close(); }
  };
}
const saidIn = (text, changed = false) => html`<div class=${changed ? "ok-changed" : nothing} data-ok-said tabindex="-1">${problemLine(text, nothing, "ok-said")}</div>`;
// What they had in front is another thing: the second of two quick presses is not for it either (`ok-changed`, twice.js).
const CHANGED = ["draft", "written", "dropped", "context", "said"];
const NOTHING = { draft: false, discard: false, approve: { new: false, replaces: false, still_right: false } };

/**
 * The panel of a question in Inicio.
 * @param {{ answers: ReturnType<typeof import("./requests.js").createAnswers>, me: string, name?: string, timeZone?: string, people?: object, close: () => void }} o  `people`: who has a photo
 * @returns {{ panel: (row: object) => unknown, inside: (row: object) => unknown, talk: ReturnType<typeof talkView>, turn: (row: object) => [unknown, string, string] | null, follow: () => void }}  `inside`: without its name nor whose turn it is. `follow`, after drawing the page
 */
export function answersView({ answers, me, name, timeZone, people, close, inPage = false }) {
  const when = (iso) => momentOf(iso, Date.now(), timeZone), whoOf = (person) => person?.display_name || Q.someone, talk = talkView({ answers, me, name, timeZone, people,
    // What was said is what will be kept, to be corrected before anybody reads it.
    end: (text) => { const { request, front } = answers.state(); answers.write(front, { title: titleOf(request.question), text }); } });

  /** What has changed since they had it in front, and the way to say that they have read it. It is above all of it, far from where they pressed: whoever goes on pressing there says nothing, and approves nothing. */
  function differs({ request, problem, changed }) {
    if (!CHANGED.includes(problem)) return nothing;
    const words = problem === "said" ? L.changed(talk.call(lastOf(request)?.by, request)) : Q.acted[problem], mine = request.drafted_by?.id === me;
    return html`<div class="ok-changed" id="ok-changed" tabindex="-1">${problemLine(typeof words !== "function" ? words : !mine ? words() : request.drafted_program ? words(Q.acted.agent) : Q.acted.own)}
      ${changed ? html`<div class="ok-known-do">${button({ label: Q.kept.read, variant: "primary", click: () => answers.accept(frontOf(request)) })}</div>` : nothing}</div>`;
  }
  /** What is wrong with what they pressed, beside it. */
  const told = ({ problem, changed }) => (changed ? quiet(Q.kept.above) : problem && !CHANGED.includes(problem) ? problemLine(Q.acted[problem] ?? Q.acted.down) : nothing);
  /** The way to say that a note already answers, under its words. */
  const answersIt = (one, { busy, front }) => html`<span class="ok-known-do">${button({ label: busy === one.id ? Q.kept.approving : Q.known.answers, about: one.title, disabled: Boolean(busy), click: () => answers.approve({ choice: "still_right", text_id: one.id }, front) })}</span>`;
  function known({ client, review, may }, state) {
    const texts = review?.texts ?? [];
    if (!review) return nothing;
    if (!texts.length) return quiet(isCompany(client.name) ? Q.known.office : Q.known.none);
    return html`<section class="ok-block-of" aria-labelledby="ok-already"><header><h3 id="ok-already">${Q.known.name}</h3></header>
      ${texts.map((one) => box("", one, may.approve.still_right ? answersIt(one, state) : nothing))}
      ${may.draft ? nothing : quiet(Q.known.only)}</section>`;
  }
  /** The note that the answer comes from, as it is now, and who confirmed it. Without one nothing is said. `way`: its words, and the way to answer with them. */
  function from(client, source, way = nothing) {
    const text = source?.text;
    if (!text?.id) return nothing;
    const { by, at } = text.confirmed ?? {};
    return html`<p class="ok-kept-from">${Q.kept.from} <a href=${clientPageOf(client.id, PAGES.clients, text)}>${text.title}</a>. ${!at ? Q.kept.unsure : by?.id === me ? Q.kept.yourself(when(at)) : Q.kept.sure(whoOf(by), when(at))}${source.changed ? html` <b>${Q.kept.moved}</b>` : nothing}</p>${way}`;
  }
  /** On a computer «Aprobar» is always in sight, and where the answer goes may be further down: whoever has not said it is taken there. On a phone it is over the button, and nothing moves under the finger. */
  const shows = (approve) => {
    const choice = approve.closest(".ok-panel").querySelector(".ok-fill");
    choice?.querySelector("details")?.setAttribute("open", "");
    if (getComputedStyle(approve.parentElement).position === "sticky") choice?.querySelector("legend").scrollIntoView({ block: "center" });
  };
  // The draft whose notes are unfolded because one was chosen: choosing another thing after that moves nothing under the finger.
  let unfolded = null, reviewId = null, readyAt = 0;
  /** Where it goes: one more text, or in place of one that there is. The note that it comes from is in sight, and its words are above (`from`). The others are one line. */
  function placed(request, approve, { busy, place, front }) {
    const { draft, review: { texts } } = request, source = sourceOf(request), others = texts.filter((one) => one !== source);
    const on = (choice, id = null) => place?.choice === choice && place.text_id === id, chosen = others.find(({ id }) => on("replaces", id));
    const pick = (choice, one, words) => html`<label class="ok-pick"><input type="radio" name="ok-where" .checked=${on(choice, one?.id)} ?disabled=${Boolean(busy)} @change=${() => answers.choose(choice, one?.id, front)}><span>${words}${one && one !== source ? html`<small class="ok-known-text">${Q.kept.now} ${one.text}</small>` : nothing}</span></label>`;
    const instead = (one) => pick("replaces", one, Q.kept.instead(one.title));
    if (!place || chosen) unfolded = draft.id;
    return html`<div class="ok-fill"><fieldset><legend>${Q.kept.place}</legend>${approve.new ? pick("new", null, Q.kept.another) : nothing}${source ? instead(source) : nothing}
      ${approve.new && others.length ? html`<details class="ok-pick-more" ?open=${unfolded === draft.id}><summary>${Q.kept.others(chosen?.title)}</summary>${others.map(instead)}</details>` : others.map(instead)}</fieldset></div>`;
  }
  /** What will be kept, word by word, whose it is, who will read it and what is already there: all of it before the button. */
  function drafted(request, state) {
    const { client, draft, drafted_by: author, drafted_at: at, drafted_program: program, may: could, review } = request, said = Boolean(request.messages?.length);
    const { busy, place, front, changed } = state, own = answers.half(request.id), may = changed ? NOTHING : could, several = review?.texts.length > 0 && may.approve.replaces;
    // With the very words of the note that it comes from there is nothing to write, nor to choose.
    const already = !changed && place?.choice === "still_right" ? sourceOf(request) : null, approving = busy === "approving" || Boolean(already && busy === already.id);
    const office = inPage && !said && isCompany(client.name);
    // The preview and the final button can occupy exactly the same place. Even a second Enter must let the review be seen first.
    if (office && reviewId !== draft.id) { reviewId = draft.id; readyAt = performance.now() + 500; }
    const answer = office ? Client.office.answer(callsOf([whoOf(request.asked_by)])(whoOf(request.asked_by))) : Q.kept.approve;
    const note = several && !already ? sourceOf(request) : null, source = from(client, draft.source, note ? html`<div class="ok-kept-note"><p class="ok-known-text">${Q.kept.now} ${note.text}</p>${may.approve.still_right ? answersIt(note, state) : nothing}</div>` : nothing);
    const simple = office && !own && !changed && !draft.source && !program && author?.id === me && place?.choice === "new" && may.approve.new && review;
    const change = () => {
      answers.write(front, null, Boolean(simple));
      if (simple) document.querySelector(".ok-office-reply input")?.focus();
    };
    const acts = [
      (may.approve.new || may.approve.replaces) && button({ label: said ? (approving ? L.kept.approving : L.kept.approve) : approving ? Q.kept.approving : answer, variant: "primary", disabled: Boolean(busy), click: ({ target }) => { if (office && performance.now() < readyAt) return; answers.approve(undefined, front); if (several && !place) shows(target); } }),
      may.draft && button({ label: said ? L.change : Q.kept.change, disabled: Boolean(busy), click: change }),
      may.discard && button({ label: busy === "discarding" ? Q.kept.discarding : Q.kept.discard, variant: "quiet", disabled: Boolean(busy), click: () => askDiscard(draft, front) }),
      talk.opens(request, state, "quiet"),
    ].filter(Boolean);
    // A reply just written here adds a text. Choosing another destination brings back the full review.
    if (simple) return html`<div class="ok-office-preview">
      <section id="ok-kept" tabindex="-1" aria-label=${Q.kept.name}><h4>${draft.title}</h4><p class="ok-known-text">${draft.text}</p>
        <div>${face(people.of(author), "s")}${Client.office.sign}</div></section>
      ${told(state)}
      <div class="ok-known-do">${acts.slice(0, 2)}</div>
      <p>${Q.kept.readers(review.readers)} ${Client.office.keeps}</p>
      ${several || acts.length > 2 ? html`<details><summary>${Client.office.options}</summary>
        ${several ? placed(request, may.approve, state) : nothing}<div class="ok-known-do">${acts.slice(2)}</div></details>` : nothing}
    </div>`;
    const kept = said ? html`${talk.keeps(request)}${source}` : html`<h3 id="ok-kept" tabindex="-1">${Q.kept.name}</h3>
        <div class="ok-kept-text"><b>${draft.title}</b><p class="ok-known-text">${draft.text}</p></div>
        ${quiet(author?.id === me ? Q.kept.yours(when(at), program) : Q.kept.wrote(whoOf(author), when(at), program))}
        ${source}
        ${review ? html`<p>${Q.kept.where(client.name, review.readers)}${office ? " " + Client.office.keeps : nothing}</p>` : nothing}`, rest = own ? mine(request, state, own) : html`
      ${already ? html`<p>${Q.kept.already(already.title)}</p>` : several ? placed(request, may.approve, state) : known({ client, review, may: { ...may, draft: true } }, state)}
      ${could.approve.new || could.approve.replaces ? nothing : quiet(Q.kept.stuck)}
      ${/* What is wrong goes with the buttons, which stay in sight in the sheet of Inicio (home.css). */ acts.length ? html`<div class="ok-known-do">${told(state)}${acts}</div>` : told(state)}`;
    return said ? html`<section class="ok-talk-paper is-kept" aria-labelledby="ok-kept">${kept}${rest}</section>` : html`<section class="ok-kept" aria-labelledby="ok-kept">${kept}</section>${rest}`;
  }
  /** They have half written another answer, in this page or in another one. The one that there is waits until they say what becomes of theirs. */
  function mine(request, state, own) {
    const { busy, front, changed } = state, doing = Boolean(busy);
    return html`<section class="ok-known-before" id="ok-yours" aria-label=${Q.mine.name}><span class="ok-quiet">${Q.mine.name}</span>${own.title.trim() ? html`<b>${own.title}</b>` : nothing}${own.text.trim() ? html`<span class="ok-known-text">${own.text}</span>` : nothing}</section>
      ${unkept(answers.unkept(request.id), () => answers.keep(request.id))}${told(state)}
      <div class="ok-known-do">${request.may.draft && !changed ? button({ label: Q.resume, variant: "primary", disabled: doing, click: () => answers.write(front) }) : nothing}${button({ label: Q.mine.drop, variant: "quiet", disabled: doing, click: () => answers.drop() })}</div>`;
  }
  const askDiscard = (draft, front) => ask({ title: Q.discard.title, text: Q.discard.text, body: (shut) => html`${box("", draft)}${askEnd(shut, button({ label: Q.discard.yes, variant: "primary", click: () => { shut(); answers.discard(front); } }))}` });
  function waiting(request, state) {
    const { busy, front, changed, box } = state, may = changed ? { ...NOTHING, draft: request.may.draft } : request.may;
    const said = Boolean(request.messages?.length), ready = Boolean(box?.ready && !box.beside), ends = talk.closes(request, state);
    // What their agent wrote goes before the answer, and from their own reply it is kept with its words (talk-view.js).
    const acts = [may.draft && !changed && !(said && (ready || ends) && !answers.half(request.id)) && button({ label: answers.half(request.id) ? Q.resume : said ? L.keep : Q.write, variant: ready || said ? undefined : "primary", disabled: Boolean(busy), click: () => answers.write(front) }), talk.opens(request, state)].filter(Boolean);
    if (!said) return html`${known({ ...request, may }, state)}
      ${told(state)}
      ${acts.length ? html`<div class="ok-panel-do">${acts}</div>` : nothing}`;
    // After a conversation, what is already written is looked at only by whoever wants to.
    const there = request.review?.texts.length ? html`<details class="ok-talk-known"><summary>${Q.known.name}</summary>${known({ ...request, may }, state)}</details>` : nothing, wrong = told(state);
    return acts.length || there !== nothing || wrong !== nothing ? html`${wrong}${acts.length ? html`<div class="ok-talk-do">${acts}</div>` : nothing}${there}` : nothing;
  }
  function answered({ client, answer: { by, at, choice, text, deleted } }) {
    const href = clientPageOf(client.id, PAGES.clients);
    return html`${text ? html`<div class="ok-kept-text"><b>${text.title}</b><p class="ok-known-text">${text.text}</p></div>` : nothing}
      ${quiet((choice === "still_right" ? Q.answer.still_right : Q.answer.new)(whoOf(by), when(at)))}
      ${deleted ? quiet(Q.answer.deleted(whoOf(deleted.by), when(deleted.at))) : nothing}
      ${href ? html`<div class="ok-panel-do">${linkButton({ label: Q.answer.open(client.name), href, variant: "primary" })}</div>` : nothing}`;
  }
  /** What there is of it, under its name: what was said, what waits to be sent, and the answer. */
  function inside(state) {
    const { kind, request } = state;
    if (kind === "loading") return loading();
    if (kind === "gone") return html`${quiet(Q.gone)}${talk.lost(state, L.away)}`;
    if (!request) return problemLine(Q.down, retry(() => answers.look()));
    const said = talk.thread(request, state), talked = Boolean(request.messages?.length), drafts = Boolean(request.draft);
    if (request.state === "answered") return html`${talk.lost(state, L.over)}${answered(request)}${said}`;
    // What their agent prepared to say goes before the answer. Without it, the answer there is goes first.
    return html`${differs(state)}${said}${drafts && !state.box?.ready ? html`${drafted(request, state)}${talk.box(request, state)}` : talked && !drafts ? talk.box(request, state, waiting(request, state)) : html`${talk.box(request, state)}${drafts ? drafted(request, state) : waiting(request, state)}`}`;
  }
  /** Over what waits in Inicio, the answer to a question of theirs is only that: its words, and what was said before them. */
  const over = (reply, view, request) => Boolean(reply) && view === "mine" && request?.state === "answered";
  function panel(row, view) {
    const state = answers.open(row.id), { request } = state, talked = Boolean(request?.messages?.length);
    if (over(row.reply, view, request)) return html`<article class="ok-panel ok-left is-reply" data-of=${row.id} aria-label=${row.reply}>${replyPaper(row, request, { when, whoOf, seen: (person) => (people ? people.of(person) : { name: whoOf(person) }) })}${talked ? talk.whole(request) : nothing}</article>`;
    return html`<article class="ok-panel is-request" data-of=${request ? row.id : nothing} ?data-talk=${talked} aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${icon(row.icon)}${row.label}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1">${row.title}</h2>
      ${talked && request.state !== "answered" ? talk.turn(request) : nothing}
      ${request && lineOf(request.question) !== request.question.trim() ? html`<p class="ok-panel-text">${request.question}</p>` : nothing}
      ${/* Its client is over the name of what leads, with its page. */ facts([[Q.by, request && row.kind !== "notice" && !talked && Q.asked(whoOf(request.asked_by), when(request.asked_at), request.asked_program)]])}
      ${inside(state)}
    </article>`;
  }

  // ── The form ──
  function fields({ request, form: { title, text, problem, changed }, busy }, shut) {
    const saving = busy === "drafting", bad = (...kinds) => (kinds.includes(problem?.kind) ? "true" : nothing), next = (event) => { if (event.key !== "Enter" || event.isComposing) return; event.preventDefault(); event.target.form.querySelector("textarea").focus(); };
    return html`<form class="ok-fill" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); answers.draft(); }}>
      ${!request ? nothing : request.messages?.length ? talk.whole(request) : html`<blockquote class="ok-said-text">${request.question}</blockquote>`}
      <label><span>${Q.form.name}</span><input type="text" autocomplete="off" enterkeyhint="next" ?autofocus=${!title} ?readonly=${saving} .value=${title} aria-invalid=${bad("noTitle", "longTitle")} aria-describedby=${problem ? "ok-said" : nothing} @keydown=${next} @input=${(event) => answers.type({ title: event.target.value })}></label>
      <label><span>${Q.form.text}</span><textarea id="ok-answer" rows="6" ?autofocus=${Boolean(title)} ?readonly=${saving} .value=${text} placeholder=${Q.form.example} aria-invalid=${bad("noText", "longText")} aria-describedby=${problem ? "ok-said" : nothing} @input=${(event) => answers.type({ text: event.target.value })}></textarea></label>
      ${problem ? saidIn(problem.kind === "draft" ? (request.drafted_by?.id !== me ? Q.problems.draft(whoOf(request.drafted_by)) : request.drafted_program ? Q.problems.draft(Q.agent) : Q.problems.own) : wordsOf(Q.problems[problem.kind] ?? Q.problems.down, problem.over), CHANGED.includes(problem.kind)) : nothing}
      ${problem?.kind === "draft" && request?.draft ? box("", request.draft, changed ? html`<span class="ok-known-do">${button({ label: Q.kept.read, click: () => answers.accept(frontOf(request)) })}</span>` : nothing) : nothing}
      <p class="ok-quiet">${request ? Q.form.about : nothing} ${Q.form.keeps}</p>
      ${unkept(answers.unkept(answers.state().id), () => answers.keep(answers.state().id))}
      ${askEnd(shut, request ? button({ label: saving ? Q.form.looking : Q.form.look, type: "submit", variant: "primary", disabled: saving || changed }) : nothing, T.close)}
    </form>`;
  }
  // Without the question, that is out of their reach, only what they wrote is there.
  const form = dialog({ form: () => { const now = answers.state(); return now?.form && !now.form.inline ? { ...now, problem: now.form.problem } : null; }, title: ({ request }) => (request ? Q.form.title(whoOf(request.asked_by)) : Q.form.yours), fields, closed: answers.close });
  return { panel, inside: ({ id }) => inside(answers.open(id)), talk,
    /** Of the one that is open, once something was said: the face of whom they speak with, whose turn it is and since when. For whoever draws its name. */
    turn({ id, reply }, view) { const { request } = answers.state() ?? {}; if (over(reply, view, request) && request.id === id) return [face(people.of({ id: me, display_name: name }), "l"), Q.reply.asked, capital(when(request.asked_at))]; return request?.id === id && request.turn && request.messages.length ? [talk.faceOf(talk.otherOf(request), "l"), ...talk.turnOf(request)] : null; },
    follow: () => { form(); lookAt(answers.eyes()); talk.follow(); } };
}

export const namesOf = (people, nobody) => Q.ask.names(people.map(({ display_name: name }) => name), nobody);
// A face only for a name that is shown and identifies one person. Do not guess which of two namesakes it is.
export function facesOf(list = [], portrait) {
  if (!portrait) return nothing;
  const shown = shownNames(list.map((one) => one.display_name));
  const named = shown.map((name) => list.filter((one) => one.display_name === name)).filter((same) => same.length === 1 && same[0].id);
  return named.length ? html`<span class="ok-whom-faces" aria-hidden="true">${named.map(([person]) => portrait(person))}</span>` : nothing;
}
/** What is asked and to whom, to send it. `acts`: whoever keeps it (`type`, `areas`, `submit`). `words`: its problems and its button. */
export const questionForm = (acts, words, { actions, portrait } = {}) => ({ question, areas, area, busy, problem }, shut) => {
  const none = areas.kind === "ready" && !areas.list.length, away = areas.kind === "away";
  function whom() {
    if (areas.kind === "loading") return html`<p class="ok-quiet" role="status">${Q.ask.reading}</p>`;
    if (areas.kind === "down") return problemLine(Q.ask.areasDown, retry(() => acts.areas()));
    if (none) return quiet(Q.ask.none);
    return areas.list.map((one) => html`<label class="ok-pick"><input type="radio" name="ok-whom" .checked=${one.id === area} ?disabled=${busy} @change=${() => acts.type({ area: one.id })}><span><strong>${namesOf(one.people ?? [], one.name)}</strong>${one.people?.some(({ display_name: name }) => name) ? html`<small>${one.name}</small>` : nothing}</span>
      ${facesOf(one.people, portrait)}</label>`);
  }
  // Inside the search the one recipient already chosen is named in the heading. A choice lost since a draft still needs a press.
  const choosing = areas.kind !== "ready" || areas.list.length > 1 || (areas.list.length === 1 && !area);
  const send = away ? nothing : button({ label: busy ? words.sending : words.send, type: "submit", variant: "primary", disabled: busy || none });
  return html`<form class="ok-fill" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); if (!none) acts.submit(); }}>
    <label><span class=${actions ? "ok-sr" : nothing}>${Q.ask.question}</span><textarea rows=${actions ? 3 : 4} autofocus ?readonly=${busy} .value=${question} placeholder=${Q.ask.example} aria-invalid=${["noQuestion", "longQuestion"].includes(problem?.kind) ? "true" : nothing} aria-describedby=${problem ? "ok-said" : nothing} @input=${(event) => acts.type({ question: event.target.value })}></textarea></label>
    ${away || (actions && !choosing) ? nothing : html`<fieldset><legend>${Q.ask.whom}</legend>${whom()}</fieldset>`}
    ${problem ? saidIn(wordsOf(words.problems[problem.kind] ?? words.problems.down, problem.over)) : nothing}
    ${away || actions ? nothing : html`<p class="ok-quiet">${Q.ask.about}</p>`}
    ${actions ? actions(send, busy, none) : askEnd(shut, send, T.close)}
  </form>`;
};

/**
 * Asking from the page of a client, and what became of what one asked.
 * @param {{ asking: ReturnType<typeof import("./requests.js").createAsking>, me?: string, name?: string, timeZone?: string, people?: object, nameOf: (client: string) => string, alone: () => string, administration?: string | null }} o
 *   alone: how it is solved that nobody else can answer, in words. administration: where, for the owner
 */
export function askingView({ asking, me = "", name = "", timeZone, people, nameOf, alone, administration = null }) {
  const when = (iso) => momentOf(iso, Date.now(), timeZone), whoOf = (person) => person?.display_name || Q.someone;
  // The same question as in Inicio, open here in its place.
  const here = answersView({ inPage: true, answers: asking.answers, me, name, timeZone, people, close: () => {} }), C = L.client;
  const under = (text, client) => asking.of(client).answered.filter(({ answered }) => answered.text_id === text.id).map((one) => (one.last ? recalled(client, one) : html`<p class="ok-quiet" data-ok-answer=${one.id}>${Q.own.answers(lineOf(one.question))}</p>`));
  // An answer counts as read when it has been in sight, and not because the page has it further down.
  const read = globalThis.IntersectionObserver && new IntersectionObserver((lines) => { const ids = lines.filter((one) => one.isIntersecting).map(({ target }) => target.dataset.okAnswer); if (ids.length) asking.told(ids); }, { threshold: 0.5 }), watched = new WeakMap();
  function watch() {
    for (const line of document.querySelectorAll("[data-ok-answer]")) {
      const id = line.dataset.okAnswer;
      if (watched.get(line) === id) continue;
      // The same line may be drawn again for another answer.
      watched.set(line, id);
      if (read) { read.unobserve(line); read.observe(line); } else asking.told([id]);
    }
  }
  /** What was said before that text was kept, folded under it. It is read when somebody opens it. */
  function recalled(client, one) {
    const { kind, request } = asking.recalled(one.id) ?? {}, who = one.answered.by;
    return html`<details class="ok-talk-recalled" data-ok-answer=${one.id} @toggle=${(event) => { if (event.target.open) asking.recall(one.id); }}><summary>${who ? C.with(here.talk.call(who, one)) : C.of}</summary>
      ${kind === "ready" ? html`${here.talk.whole(request)}${quiet(C.who)}` : kind === "down" ? problemLine(C.down, retry(() => asking.recall(one.id, true))) : quiet(C.reading)}</details>`;
  }
  const taken = (client, one) => { const busy = asking.busy(one.id); return button({ label: busy ? Q.own.withdrawing : Q.own.withdraw, about: lineOf(one.question), variant: "quiet", disabled: busy, click: () => withdraw(client, one) }); };
  /** What is being talked about that client: before what is known, because what is agreed ends there. Whole the one that is open, and of the others the last thing said. */
  function talks(client) {
    const { talks: all = [], open, lost } = asking.of(client);
    if (!all.length && !lost) return nothing;
    return html`<div class="ok-saids">${all.map((one) => {
      const own = one.asked_by.id === me, whole = open === one.id, read = whole ? asking.answers.state()?.request : null, now = read?.turn ? read : one, other = here.talk.otherOf(now), [whose, more] = here.talk.turnOf(now, true), problem = asking.problem(one.id), seeing = asking.busy(one.id) === "seen";
      const turns = one.turn === "asker" ? own : one.your_turn, sees = own && turns && one.last, shut = button({ label: C.shut, about: lineOf(one.question), variant: "quiet", click: () => asking.show(client, one.id) });
      const opens = (label, variant) => button({ label, about: lineOf(one.question), variant, click: () => asking.show(client, one.id, true) });
      return html`<section class="ok-said" ?data-mine=${turns} aria-labelledby="ok-q-${one.id}" aria-busy=${asking.busy(one.id) ? "true" : nothing}>
        <header>${here.talk.faceOf(other, "l")}<div><h4 id="ok-q-${one.id}" tabindex="-1">${one.question}</h4><p class="ok-talk-turn"><strong>${whose}.</strong> <small>${more}</small></p></div></header>
        ${whole ? html`<div class="ok-said-whole">${here.inside(one)}</div>` : one.last && one.last.by.id !== me ? html`<p class="ok-talk-answer">${one.last.text}</p>` : nothing}
        ${problem ? problemLine(Q.own.acted[problem] ?? L.problems[problem]) : nothing}
        <div class="ok-known-do">${whole ? shut : sees ? html`${button({ label: seeing ? L.seeing : L.saw, about: lineOf(one.question), variant: here.talk.asksBack(one.last) ? undefined : "primary", disabled: seeing, click: () => asking.saw(client, one) })}${opens(C.answer, here.talk.asksBack(one.last) ? "primary" : undefined)}` : opens(turns ? C.answer : C.read, turns ? "primary" : undefined)}${own && whole ? taken(client, one) : nothing}</div>
      </section>`; })}
      ${lost ? html`<section class="ok-said"><div class="ok-said-whole">${here.inside({ id: lost })}</div><div class="ok-known-do">${button({ label: C.shut, variant: "quiet", click: () => asking.show(client, lost) })}</div></section>` : nothing}</div>`;
  }
  function own(client) {
    const { kind, more, waiting, answered } = asking.of(client), gone = answered.filter(({ answered: { text_id: id } }) => id === null);
    return html`${kind === "down" ? problemLine(Q.own.down, retry(() => asking.load(client))) : nothing}
      ${waiting.map((one) => { const problem = asking.problem(one.id), busy = asking.busy(one.id); return html`<article class="ok-known ok-asked" aria-labelledby="ok-q-${one.id}" aria-busy=${busy ? "true" : nothing}>
        <header><h4 id="ok-q-${one.id}" tabindex="-1">${one.question}</h4><span class="ok-known-state">${icon("waits")}${one.state === "drafted" ? Q.own.drafted : Q.own.waiting}</span></header>
        ${quiet(`${Q.own.said(when(one.asked_at), one.asked_program)} ${!one.can_answer ? "" : one.can_answer.length ? Q.own.who(namesOf(one.can_answer)) : Q.own.nobody}`)}
        ${problem ? problemLine(Q.own.acted[problem]) : nothing}
        <div class="ok-known-do">${button({ label: L.add, about: lineOf(one.question), variant: "quiet", click: () => asking.show(client, one.id, true) })}${taken(client, one)}</div>
      </article>`; })}
      ${gone.map(({ id, question, answered: { by } }) => html`<p class="ok-quiet" data-ok-answer=${id}>${Q.own.deleted(lineOf(question), by?.display_name || Q.someone)}</p>`)}
      ${more ? quiet(Q.own.more(more)) : nothing}`;
  }
  const withdraw = (client, one) => ask({ title: Q.withdraw.title, text: Q.withdraw.text, body: (shut) => html`<div class="ok-known-before"><span class="ok-known-text">${one.question}</span></div>${askEnd(shut, button({ label: Q.withdraw.yes, variant: "primary", click: () => { shut(); asking.withdraw(client, one); } }))}` });

  // ── The form ──
  const fields = questionForm(asking, Q.ask, { portrait: people && ((person) => face(people.of(person))) });
  const form = dialog({ form: asking.form, title: ({ client }) => Q.ask.title(nameOf(client)), fields, closed: asking.close });
  // Only an actual, visible question reserves a place for its answer. The agent's unsent suggestions are elsewhere.
  function first(client) {
    const { waiting, open } = asking.of(client), theirs = asking.questions(client);
    const question = theirs.find(one => one.id === open) ?? waiting[0] ?? theirs[0];
    if (!question) return nothing;
    const person = question.asked_by, who = callsOf([person.display_name])(person.display_name) || Q.someone;
    return html`<div class="ok-office-space">${face(people.of(person), "l")}<span><b>${titleOf(question.question) || lineOf(question.question)}</b>
      <small>${person.id === me ? Client.office.mine : Client.office.waits(who)}</small></span></div>`;
  }
  return { under, own, talks, first, office: officeQuestions(asking, here, people, when), waits: (client) => { const { waiting, talks: all } = asking.of(client); return waiting.length + all.length > 0; }, follow: () => { form(); lookAt(asking.eyes()); here.follow(); watch(); },
    /** `first`: there is nothing else to do there. With nobody else to answer there is no button, but for what was already half written. */
    button: (client, first = false, words = "", label = null) => {
      if (asking.alone(client) && !asking.half(client)) return null;
      const { waiting, talks } = asking.of(client);
      return button({ label: asking.half(client) ? Q.resume : label ?? (waiting.length + talks.length ? Q.ask.more : Q.ask.open),
        variant: first ? "primary" : undefined, click: () => asking.ask(client, words) });
    },
    /** Said where they would press, before they write: that nobody else can answer, and how it is solved. */
    alone: (client) => !asking.alone(client) ? nothing : html`<details class="ok-known-alone"><summary>${Q.alone.name}</summary>${quiet(alone(client))}${administration ? linkButton({ label: Q.alone.open, href: administration }) : nothing}</details>` };
}
/** A fresh question is answered beside what is already known. The same draft, review and approval as in Inicio. */
function officeQuestions(asking, here, people, when) {
  const t = Client.office, { answers } = asking;
  function reply({ id, form, busy }, who) {
    if (!form?.inline) return html`<div class="ok-panel is-request">${here.inside({ id })}</div>`;
    const send = (event) => {
      event.preventDefault();
      if (answers.state()?.id !== id) return;
      if (!answers.state().form?.text.trim()) return event.target.closest("form").querySelector("textarea").focus();
      answers.draft();
    };
    return html`<form class="ok-office-reply" data-ok-kept @submit=${send}>
      ${form.base || form.mine.title || !form.title ? html`<input aria-label=${Q.form.name} placeholder=${Q.form.name} .value=${form.title} ?readonly=${busy}
        @input=${(event) => { if (answers.state()?.id === id) answers.type({ title: event.target.value }); }}>` : nothing}
      <textarea rows="3" placeholder=${t.reply(who)} aria-label=${t.reply(who)} .value=${form.text} ?readonly=${busy}
        @input=${(event) => { if (answers.state()?.id === id) answers.type({ text: event.target.value }); }}
        @keydown=${(event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing && matchMedia("(hover: hover)").matches) send(event); }}></textarea>
      ${button({ label: busy ? Q.form.looking : html`${Q.form.look}<kbd aria-hidden="true">${t.enter}</kbd>`, type: "submit", variant: "primary", disabled: Boolean(busy), keys: "Enter" })}
      <p>${t.keeps}</p>
      ${unkept(answers.unkept(id), () => answers.keep(id))}
    </form>`;
  }
  return (client) => {
    const { open } = asking.of(client), questions = asking.questions(client), one = questions.find(q => q.id === open), state = answers.state();
    const call = callsOf(questions.map(q => q.asked_by?.display_name)), whoOf = q => call(q.asked_by?.display_name) || Q.someone;
    const rest = questions.filter(q => q !== one).map(q => button({ label: t.answer(whoOf(q)), about: q.question, click: () => asking.show(client, q.id) }));
    if (!one || state?.id !== one.id || state.kind === "gone") return { rest };
    if (!state.request) return { rest, lead: here.inside(one) };
    const { request } = state, who = whoOf(request);
    if (request.client.id !== client || request.turn !== "area" || request.to_send) return { rest };
    return { rest, lead: html`<section class="ok-cl-lead ok-office-question" aria-labelledby="ok-lead"><div class="ok-cl-say">
      <p class="ok-cl-ask">${face(people.of(request.asked_by), "l")}<span>${t.asked(who)}<small><time datetime=${request.asked_at} title=${when(request.asked_at)}>${ago(request.asked_at, when)}</time></small></span></p>
      <h3 id="ok-lead">${request.question}</h3>
      ${reply(state, who)}
    </div></section>` };
  };
}
